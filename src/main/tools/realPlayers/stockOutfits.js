import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { equipmentItem, RETIRED_EQUIPMENT_ITEMS } from '../equipment/catalog.js';
import { isTattooElement } from '../equipment/realTattooProtection.js';

const officialHash = '0482f37a389496fafac5f928ca5e0ecbbc5afe3db43b7cb1876e0412250b410a';
const onField = layer => layer?.loadoutType === 'PlayerOnField';
const body = element => element?.slotType === 'CharacterBodyType';
const slotOf = element => element.slotType ?? element.slot;
const requiredGroups = [['HeadWear', 'FaceMask'], ['OuterShirt'], ['OuterPants'], ['LeftShoe', 'RightShoe']];
const requiredSlots = new Set(requiredGroups.flat());
let stock;

function stockReference() {
  if (stock) return stock;
  const file = new URL('../../data/vanillaEquipmentReference.json.gz', import.meta.url);
  const source = JSON.parse(gunzipSync(fs.readFileSync(file), { maxOutputLength: 48 * 1024 * 1024 }));
  if (source.version !== 1 || source.officialHash !== officialHash || source.players?.length !== 11730) {
    throw Error('The bundled stock equipment reference could not be verified.');
  }
  const slotsByAsset = new Map(), palettes = new Set(), byPosition = new Map();
  for (const player of source.players) {
    if (!byPosition.has(player.position) && player.outfits[0]?.length) byPosition.set(player.position, player.outfits[0]);
    for (const outfit of player.outfits) for (const element of outfit) {
      const asset = element.itemAssetName;
      if (!slotsByAsset.has(asset)) slotsByAsset.set(asset, new Set());
      slotsByAsset.get(asset).add(slotOf(element));
      for (const palette of element.paletteMods ?? []) palettes.add(JSON.stringify([palette.paletteType, palette.paletteValue]));
    }
  }
  return stock = { slotsByAsset, palettes, byPosition };
}

function stockElement(element, reference) {
  const asset = element?.itemAssetName;
  if (typeof asset !== 'string' || !/^[a-z\d_.:/-]+$/i.test(asset) || isTattooElement(element) || RETIRED_EQUIPMENT_ITEMS.has(asset)) return null;
  const observed = reference.slotsByAsset.get(asset);
  const catalog = equipmentItem(asset, {});
  const menuSlots = catalog?.origin === 'vanilla' ? catalog.slots : [];
  const actualSlots = new Set([...(observed ?? []), ...menuSlots]);
  const slot = slotOf(element);
  if (slot ? !actualSlots.has(slot) : actualSlots.size !== 1) return null;
  const verified = { itemAssetName: asset };
  if (slot) verified.slotType = slot;
  const blends = (Array.isArray(element.blends) ? element.blends : []).filter(blend =>
    [blend?.baseBlend, blend?.barycentricBlend].every(value => Number.isFinite(value) && value >= 0 && value <= 1));
  if (blends.length) verified.blends = blends.map(({ baseBlend, barycentricBlend }) => ({ baseBlend, barycentricBlend }));
  const palettes = (Array.isArray(element.paletteMods) ? element.paletteMods : []).filter(palette =>
    reference.palettes.has(JSON.stringify([palette?.paletteType, palette?.paletteValue])));
  if (palettes.length) verified.paletteMods = palettes.map(({ paletteType, paletteValue }) => ({ paletteType, paletteValue }));
  return verified;
}

export function projectStockOutfits(document) {
  const reference = stockReference();
  return (Array.isArray(document?.loadouts) ? document.loadouts : []).filter(onField).flatMap(layer => {
    if (!Array.isArray(layer.loadoutElements)) return [];
    const gear = layer.loadoutElements.filter(element => !body(element));
    const checked = gear.map(element => stockElement(element, reference));
    const items = checked.filter(Boolean);
    const excludedSlots = [...new Set(gear.flatMap((element, index) => {
      const slot = element && slotOf(element);
      return !checked[index] && requiredSlots.has(slot) ? [slot] : [];
    }))];
    return [{ items, excluded: gear.length - items.length, ...(excludedSlots.length ? { excludedSlots } : {}) }];
  });
}

export function withStockOutfits(document, source, position) {
  const reference = stockReference();
  const outgoing = projectStockOutfits(document);
  const official = reference.byPosition.get(position);
  // Native alternate outfit layers may outnumber the donor's layers. Keep their
  // local metadata and copy the donor's primary equipment into any extra layer.
  let index = 0, imported = 0, excluded = 0, filled = 0;
  const loadouts = document.loadouts.filter(layer => layer?.loadoutType !== 'Head').map(layer => {
    if (!Array.isArray(layer?.loadoutElements)) return layer;
    const retained = layer.loadoutElements.filter(element => !isTattooElement(element));
    if (!onField(layer)) return { ...layer, loadoutElements: retained };
    const candidate = source?.[index] ?? source?.[0];
    const donorEntries = candidate?.items ?? [];
    const checked = donorEntries.map(element => stockElement(element, reference));
    const donor = checked.filter(Boolean);
    excluded += (candidate?.excluded ?? 0) + (candidate?.items?.length ?? 0) - donor.length;
    const makeSlot = item => slotOf(item) ?? (reference.slotsByAsset.get(item.itemAssetName)?.size === 1
      ? reference.slotsByAsset.get(item.itemAssetName).values().next().value : equipmentItem(item.itemAssetName, {})?.slots?.[0]);
    const outgoingLayer = outgoing[index++];
    const original = outgoingLayer?.items ?? [];
    let items = donor.slice();
    if (!items.length) items = original.length ? original.slice() : (official ?? []).map(element => stockElement(element, reference)).filter(Boolean);
    const removed = new Set(donor.length ? candidate?.excludedSlots : outgoingLayer?.excludedSlots);
    donorEntries.forEach((element, index) => { if (!checked[index] && element) removed.add(slotOf(element)); });
    for (const group of requiredGroups) {
      if (!group.some(slot => removed.has(slot))) continue;
      if (group.every(slot => items.some(item => makeSlot(item) === slot))) continue;
      const backup = [original, official ?? []].map(outfit => outfit.filter(item => group.includes(makeSlot(item))))
        .find(outfit => group.every(slot => outfit.some(item => makeSlot(item) === slot)));
      if (!backup) continue; // Some stock positions have native omitted equipment.
      items = items.filter(item => !group.includes(makeSlot(item))).concat(backup.map(element => stockElement(element, reference)).filter(Boolean));
    }
    imported += donor.filter(item => items.includes(item)).length;
    filled += items.filter(item => !donor.includes(item)).length;
    return { ...layer, loadoutElements: [...items, ...retained.filter(body)] };
  });
  const summary = imported ? 'Crew base-game equipment' : 'Verified base-game fallback';
  const note = [
    excluded ? `${excluded} unsupported equipment entr${excluded === 1 ? 'y skipped' : 'ies skipped'}.` : '',
    imported && filled ? 'Stock gear filled missing uniform slots.' : ''
  ].filter(Boolean).join(' ');
  return { loadouts, summary, note };
}
