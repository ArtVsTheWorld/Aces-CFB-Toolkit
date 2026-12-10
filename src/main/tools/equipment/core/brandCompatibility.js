import { equipmentItem, itemBrand, normalBrand } from "../catalog.js";
import {isEquipmentLineman,isQbGlove} from './positionRestrictions.js';
import {cleatCatalogItem,SHOE_MODEL_SLOTS} from '../cleatCatalog.js';
import {createCleatOutfitter} from './cleatPolicy.js';

export const BRAND_SLOTS = new Set(["LeftHandWear", "RightHandWear", "LeftShoe", "RightShoe", "LeftShoeOverride", "RightShoeOverride"]);
const GROUPS = [{ name: "gloves", slots: ["LeftHandWear", "RightHandWear"] }];
const baseSlot = slot => slot.replace(/Override$/, "");
const isShoe = slot => /Shoe/.test(slot);

export function isBrandCompatibleItem(slot, asset, teamBrand, options) {
  const brand = normalBrand(teamBrand), item = equipmentItem(asset,options);
  if (SHOE_MODEL_SLOTS.includes(slot)) {
    const cleat = options ? cleatCatalogItem(asset,options) : item;
    return Boolean(brand && cleat?.catalogId !== undefined && cleat.brand === brand && cleat.slots.includes(slot));
  }
  if (!brand || !item || !item.slots.includes(baseSlot(slot))) return false;
  if (isShoe(slot)) return item.category === "Cleats" && itemBrand(item) === brand && item.itemName.startsWith("GearFootwear_");
  if (item.category !== "Gloves") return false;
  return itemBrand(item) === brand || ["", "generic"].includes(itemBrand(item));
}

// This stage runs after every donor mode. Only shoe/hand fields need a branded
// source; helmets, sleeves, pants, and other universal gear retain donor variety.
export function assignCompatibleBrandEquipment(loadouts, target, candidates, preferred, rng, allowAsset=()=>true) {
  const audits = [], donorUses = [];
  if (!normalBrand(target.branding)) return { audits, donorUses };
  for (const group of GROUPS) {
    // QB gloves follow the copied outfit; do not fill bare hands from another donor.
    if(group.name==='gloves'&&String(target.position).toUpperCase()==='QB')continue;
    const canCopy=element=>allowAsset(element.itemAssetName)&&isBrandCompatibleItem(element.slotType,element.itemAssetName,target.branding);
    const usable = donor => donor.visuals.loadouts.some(loadout => loadout.loadoutElements.some(element => group.slots.includes(element.slotType) && canCopy(element)));
    const favorites = preferred.filter(usable), pool = favorites.length ? favorites : candidates.filter(usable);
    const donor = pool.length ? pool[Math.floor(rng() * pool.length)] : null;
    if (donor) donorUses.push({ group: `brand-compatible ${group.name}`, donor });
    loadouts.forEach((loadout, index) => {
      const source = donor?.visuals.loadouts[index]?.loadoutElements ?? [];
      if(group.name==='gloves'&&isEquipmentLineman(target.position)){
        const keep=loadout.loadoutElements.filter(element=>group.slots.includes(element.slotType)&&isQbGlove(element)&&canCopy(element));
        // Keep the recipient's set together if the donor provides only tape
        // or a bare hand on a side already protected by a compatible glove.
        if(keep.some(element=>!source.some(item=>item.slotType===element.slotType&&isQbGlove(item)&&canCopy(item))))return;
      }
      for (const slot of group.slots) {
        const element = source.find(item => item.slotType === slot);
        if (!element || !canCopy(element)) continue;
        const existing = loadout.loadoutElements.find(item => item.slotType === slot), oldItem = existing?.itemAssetName;
        if (existing) loadout.loadoutElements[loadout.loadoutElements.indexOf(existing)] = structuredClone(element);
        else loadout.loadoutElements.push(structuredClone(element));
        if (oldItem !== element.itemAssetName) audits.push({ slot, oldItem: oldItem ?? "Missing", newItem: element.itemAssetName, reason: "Compatible donor item", donorRow: donor.row });
      }
    });
  }
  return { audits, donorUses };
}

export function guardBrandEquipment(loadouts, target, originalLoadouts, {plannedCleats=false,mods={}}={}) {
  const audits = [], brand = normalBrand(target.branding);
  if (!brand) return audits;
  if (!plannedCleats) {
    const outfit = createCleatOutfitter(mods);
    for (const [index, {loadoutElements:elements}] of loadouts.entries()) {
      const shoes = elements.filter(item=>SHOE_MODEL_SLOTS.includes(item.slotType));
      if (!shoes.length || shoes.every(item=>isBrandCompatibleItem(item.slotType,item.itemAssetName,brand,mods))) continue;
      const original = originalLoadouts[index]?.loadoutElements.filter(item=>SHOE_MODEL_SLOTS.includes(item.slotType));
      if (original?.length) {
        for (const shoe of original) {
          const oldItem = shoes.find(item=>item.slotType===shoe.slotType)?.itemAssetName;
          if (oldItem!==shoe.itemAssetName) audits.push({slot:shoe.slotType,oldItem:oldItem??'Missing',newItem:shoe.itemAssetName,reason:'Restored original shoe',loadout:index});
        }
        loadouts[index].loadoutElements = elements.filter(item=>!SHOE_MODEL_SLOTS.includes(item.slotType)).concat(structuredClone(original));
      } else {
        const result = outfit([loadouts[index]],{...target,position:target.position??'HB'},[],[],()=>0);
        audits.push(...result.audits.map(audit=>({...audit,loadout:index})));
      }
    }
  }
  loadouts.forEach((loadout, index) => {
    for (const slot of BRAND_SLOTS) {
      if (SHOE_MODEL_SLOTS.includes(slot)) continue;
      if (plannedCleats && slot.endsWith('ShoeOverride')) continue;
      const element = loadout.loadoutElements.find(item => item.slotType === slot);
      if (!element || isBrandCompatibleItem(slot, element.itemAssetName, brand)) continue;
      const original = originalLoadouts[index]?.loadoutElements.find(item => item.slotType === slot);
      // Uncatalogued original custom gear is not evidence of an invalid item.
      // Retain it exactly, but never newly copy an unverified donor value.
      if (original?.itemAssetName === element.itemAssetName && !equipmentItem(element.itemAssetName)) continue;
      const oldItem = element.itemAssetName;
      if (original && isBrandCompatibleItem(slot, original.itemAssetName, brand)) loadout.loadoutElements[loadout.loadoutElements.indexOf(element)] = structuredClone(original);
      else if (slot.endsWith("Override")) loadout.loadoutElements.splice(loadout.loadoutElements.indexOf(element), 1);
      else {
        const replacement = "GearHand_None";
        if (!replacement || !isBrandCompatibleItem(slot, replacement, brand)) continue;
        element.itemAssetName = replacement;
      }
      audits.push({ slot, oldItem, newItem: loadout.loadoutElements.find(item => item.slotType === slot)?.itemAssetName ?? "Removed override", reason: "Blocked incompatible gear; restored compatible original or safe base item" });
    }
  });
  return audits;
}
