import fs from 'node:fs';
import {parseRef, sf} from './openSave.js';

const {assets} = JSON.parse(fs.readFileSync(
  new URL('../../data/realCfbPlayerTattoos.json', import.meta.url), 'utf8'));
const protectedAssets = new Set(assets);

export function realTattooPlayer(player) {
  const asset = String(sf(player, 'PLYR_ASSETNAME') ?? '').trim().toLowerCase();
  return protectedAssets.has(asset);
}

export function protectedTattooVisualRows(loaded, installedSources) {
  const rows = new Set();
  if (installedSources?.realTattoos !== true) return rows;
  for (const player of loaded.players.records) {
    if (!player || player.isEmpty || !realTattooPlayer(player)) continue;
    const ref = parseRef(sf(player, 'CharacterVisuals'));
    if (ref?.tableId === loaded.visuals.header.tableId) rows.add(ref.row);
  }
  return rows;
}

export const isTattooSlot = slot => /Tattoo$/i.test(String(slot ?? ''));
export const isTattooElement = element => isTattooSlot(element?.slotType) ||
  /^(?:ArmTattoo_|LegTattoo_|CujoMatty_ArmTats_)/i.test(element?.itemAssetName ?? '');

export function tattooLayers(document) {
  return (document.loadouts ?? []).flatMap(loadout => {
    if (!Array.isArray(loadout?.loadoutElements)) return [];
    const elements = loadout.loadoutElements.filter(isTattooElement);
    if (!elements.length) return [];
    const {loadoutElements, ...layer} = loadout;
    return [{layer, elements}];
  });
}
