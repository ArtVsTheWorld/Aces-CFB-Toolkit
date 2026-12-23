import {elbowTeeAllowed} from './armFit.js';
import { isCutoffPants, isMidLengthCutoffPosition, isLowestJerseyPosition, ACE_MID_LENGTH_CUTOFF, STANDARD_LOWEST_JERSEYS, cutoffPantsConflict, cutoffTowelConflict, KNEE_BRACE_SLOTS, CUTOFF_KNEE_BRACE_CONFLICT, isCutoffKneeBrace, stockSleevelessConflict, STOCK_SLEEVELESS_CONFLICT } from "./uniformCompatibility.js";
import { canGenerateItem, equipmentItem, equipmentSemantics, equipmentDisplayName, equipmentTags } from "../catalog.js";
import { armAccessoryRestrictions, sleeveUndershirtConflict, relaxedTeeJerseyConflict, relaxedTeeNeckwearConflict, equippedMask, isMaskOrBalaclava, isHangingMouthpiece } from "./compatibility.js";
import {ACE_QA_LEGACY_NECKLACES,ACE_QA_NECKLACE,isAceCalfSleeve,isAceThinCalfBand,isLegacyAceThinCalfBand,usesAceCatalog} from '../aceInventory.js';

const active = value => typeof value === "string" && !/(?:^|_)None$/i.test(value) && value !== "FaceGear_BalaclavaNone";
const get = (elements, slot) => elements.find(element => element.slotType === slot)?.itemAssetName;
export const QA_NECKLACE_CONFLICT='A Neck Pad necklace and a legacy Neck Wear necklace overlap. Equip one necklace.';
const HIGH_ROLL_JERSEYS = new Set([
  'Gear_JerseyStyle_Rolled', 'Gear_JerseyStyle_RolledLow', 'Gear_JerseyStyle_RolledLowest',
  'Gear_JerseyStyle_SleeveTight', 'Gear_JerseyStyle_SleeveTight_Untucked'
]);


export function generatedItemConflict(elements, item, slots = item.slots, position = "", options={}) {
  if (!canGenerateItem(item)) return "Item is not eligible for pool generation";
  if(slots.includes('MouthWear')&&/^(OL|LT|LG|C|RG|RT)$/i.test(position)&&isHangingMouthpiece(item.itemName))return 'Offensive linemen use non-hanging mouthpieces';
  if(/^ElbowGear_aea(?:pro|supp)_/i.test(item.itemName)&&!/^(OL|LT|LG|C|RG|RT|DL|DT|LE|RE|DE|EDGE|LEDG|REDG|LEDGE|REDGE)$/i.test(position))return 'This elbow support is for offensive and defensive linemen';
  if(!elbowTeeAllowed(item.itemName,position))return 'Logo Elbow Tees are for wide receivers and defensive backs only';
  const semantic = item.semantic;
  const proposed=elements.filter(element=>!slots.includes(element.slotType)).concat(slots.map(slotType=>({slotType,itemAssetName:item.itemName})));
  const jersey = get(proposed, 'OuterShirt');
  if (item.itemName === 'Ace_High_Roll_Pads' && jersey && !HIGH_ROLL_JERSEYS.has(jersey)) {
    return 'High Roll Pads need a compatible rolled or tight jersey style';
  }
  if(usesAceCatalog(options)&&slots.some(slot=>slot==='Neckpad'||slot==='NeckWear')&&
    get(proposed,'Neckpad')?.startsWith(ACE_QA_NECKLACE)&&Object.hasOwn(ACE_QA_LEGACY_NECKLACES,get(proposed,'NeckWear')))return QA_NECKLACE_CONFLICT;
  if(slots.some(slot=>slot==='InnerShirt'||slot==='OuterShirt')&&stockSleevelessConflict(get(proposed,'InnerShirt'),get(proposed,'OuterShirt')))return STOCK_SLEEVELESS_CONFLICT;
  if (slots.some(slot => KNEE_BRACE_SLOTS.includes(slot)) && isCutoffKneeBrace(item.itemName) && isCutoffPants(get(proposed, 'OuterPants'))) return CUTOFF_KNEE_BRACE_CONFLICT;
  if (isAceThinCalfBand(item.itemName) && slots.some(slot => isLegacyAceThinCalfBand(get(proposed, slot.replace('KneeBrace', 'CalfWear'))))) {
    return 'A legacy Thin Calf Band already occupies this leg';
  }
  if(!options.usingAceEquipmentMod){
    if(slots.includes('Towel')){
      const conflict=cutoffTowelConflict(proposed);
      if(conflict)return conflict;
    }
    if(slots.some(slot=>slot==='OuterShirt'||slot==='InnerShirt')&&isCutoffPants(get(elements,'OuterPants'))&&cutoffPantsConflict(proposed))
      return 'Outfit conflicts with cutoff pants';
  }
  if(slots.some(slot=>['FaceWear','NeckWear','Neckpad','MouthWear'].includes(slot))){
    const mask=equippedMask(proposed,options.usingUnlockedMod),mouth=get(proposed,'MouthWear');
    if(mask&&active(mouth)&&!isHangingMouthpiece(mouth))return 'Masks and balaclavas require a hanging mouthpiece or no mouthpiece';
  }
  const helmet=get(proposed,'HeadWear');
  if(helmet&&slots.includes('MouthWear')&&isHangingMouthpiece(item.itemName)&&!equipmentTags(helmet).includes('HangingMouthpiece'))return 'This helmet does not support hanging mouthpieces';
  if(helmet&&slots.includes('GuardianCap')&&/^GuardianCap_GuardianXT/.test(item.itemName)&&!equipmentTags(helmet).includes('GuardianCap'))return 'This helmet does not support a guardian cap';

  const proposedShirt=slots.includes('InnerShirt')?item.itemName:get(elements,'InnerShirt');
  if (slots.some(slot => slot === 'OuterShirt' || slot === 'InnerShirt') && relaxedTeeJerseyConflict(proposedShirt, get(proposed,'OuterShirt'), options)) return 'Relaxed tees cannot be worn with this jersey style';
  if(slots.some(slot=>['InnerShirt','NeckWear','Neckpad','FaceWear'].includes(slot)))for(const slot of ['NeckWear','Neckpad','FaceWear'])if(relaxedTeeNeckwearConflict(proposedShirt,get(proposed,slot),options))return 'Relaxed tees cannot be worn with turtlenecks, ski masks or balaclavas';
  for(const side of ['Left','Right']){
    const armSlot=`${side}ArmWear`,sleeve=slots.includes(armSlot)?item.itemName:get(elements,armSlot),shirt=slots.includes('InnerShirt')?item.itemName:get(elements,'InnerShirt');
    if(slots.includes(armSlot)||slots.includes('InnerShirt')){
      const reason=sleeveUndershirtConflict(sleeve,shirt,options);if(reason)return reason;
      const blocked=armAccessoryRestrictions(sleeve,get(elements,`${side}WristWear`),shirt,options);
      for(const accessory of [`${side}WristWear`,`${side}ElbowWear`])if(!slots.includes(accessory)&&active(get(elements,accessory))){const wrist=accessory.endsWith('WristWear')||equipmentSemantics(get(elements,accessory))?.bodyRegion==='wrist';if(wrist?blocked.wrist:blocked.elbow)return 'Arm sleeve or undershirt conflicts with existing wrist/elbow gear';}
    }
    for(const slot of slots.filter(slot=>slot===`${side}WristWear`||slot===`${side}ElbowWear`)){
      const blocked=armAccessoryRestrictions(sleeve,item.itemName,shirt,options);
      if(slot.endsWith('WristWear')||semantic.bodyRegion==='wrist'?blocked.wrist:blocked.elbow)return 'Sleeve or undershirt covers the wrist/elbow gear';
      if(slot.endsWith('WristWear')&&equipmentSemantics(get(elements,`${side}ElbowWear`),options)?.bodyRegion==='wrist')return 'Existing elbow-slot wrist accessory occupies this region';
    }
  }
  if (semantic.actualType === "wrist-tape") {
    for (const slot of slots) {
      const side = slot.startsWith("Left") ? "Left" : "Right";
      if (armAccessoryRestrictions(get(elements, `${side}ArmWear`), item.itemName, get(elements, "InnerShirt"),options).wrist) return "Sleeve covers the wrist tape";
      if (equipmentSemantics(get(elements, `${side}ElbowWear`))?.bodyRegion === "wrist") return "Existing elbow-slot wrist accessory occupies this region";
    }
  }
  if (semantic.actualType === "raw-backplate") {
    const flak = get(elements, "FlakJacket");
    // Missing or the catalogued None means no jacket. Unknown active values
    // are not proof that the area is free; leave the donor's outfit alone.
    if (flak && flak !== "Flakjacket_None") return "RAW backplates cannot be added with a flak jacket";
  }
  if (semantic.excludedPositions.includes(String(position).toUpperCase())) return "Item is not generated for this position";
  if (semantic.groups.length) for (const element of elements) {
    if (slots.includes(element.slotType) || !active(element.itemAssetName)) continue;
    const other = equipmentSemantics(element.itemAssetName,options);
    if (other?.groups.some(group => semantic.groups.includes(group))) return "Overlapping neckwear, headwear or shoulder equipment";
    // Unknown donor neckwear is kept; do not assume that it is a free layer.
    if (semantic.groups.includes("neckwear") && ["NeckWear", "Neckpad"].includes(element.slotType) && !other) return "Existing neckwear occupies this region";
  }
  if (["bicep-band", "rubber-wristband"].includes(semantic.actualType)) {
    for (const slot of slots) {
      const side = slot.startsWith("Left") ? "Left" : "Right";

      if (semantic.bodyRegion === "wrist" && active(get(elements, `${side}WristWear`))) return "Existing wrist equipment occupies this region";
    }
  }
  return null;
}

// Pool-only targeting must not restrict deliberate Equipment Mapper edits.
export function allowedPoolPosition(item, position){
  if(!item)return false;const p=String(position).toUpperCase();
  if(!elbowTeeAllowed(item.itemName,p))return false;
  if(item.itemName===ACE_MID_LENGTH_CUTOFF&&!isMidLengthCutoffPosition(p))return false;
  if(STANDARD_LOWEST_JERSEYS.includes(item.itemName)&&!isLowestJerseyPosition(p))return false;
  if(item.allowedPositions&&!item.allowedPositions.includes(p))return false;
  if(/^GearWrist_gloveTapedLarge_/i.test(item.itemName)&&!['LT','LG','C','RG','RT','OL','LE','RE','LEDG','REDG','LEDGE','REDGE','EDGE','DT','DL','LB','MLB','MIKE','SAM','WILL','LOLB','ROLB','TE','FB'].includes(p))return false;
  if(['Towel2_South','Ace_Towel2_South_Black'].includes(item.itemName)&&!['WR','CB','FS','SS','S'].includes(p))return false;
  if(['LT','LG','C','RG','RT','OL','DT','K','P'].includes(p)){
    if(/balaclava|turtleneck|string towel/i.test(item.displayName??'')||item.itemName==='Towel2_South')return false;
    if(item.slots?.some(slot=>/^(Left|Right)HandWear$/.test(slot))){
      const tape=/^GearHand_tapedHand/i.test(item.itemName);if(!tape||['K','P'].includes(p))return false;
    }
  }
  return true;
}
const slotOf = element => element.slotType ?? element.slot;
const highSockName = value => typeof value === 'string' &&
  /(?:^|[^a-z])(?:high|veryhigh|highscrunched|veryhighscrunched|scrunchedhigh)(?=$|[^a-z])/i
    .test(value.replace(/([a-z])([A-Z])/g, '$1 $2'));
const highSock = (asset, options) => highSockName(asset) || highSockName(equipmentItem(asset, options)?.displayName);
const hasHighSocks = (elements, options) => elements.some(element => {
  const slot = slotOf(element), asset = element.itemAssetName;
  return (slot === 'InnerSocks' || slot === 'assetName' && /sock/i.test(asset ?? '')) && highSock(asset, options);
});
const hasThinCalfBands = elements => elements.some(element => {
  const slot = slotOf(element), asset = element.itemAssetName;
  return KNEE_BRACE_SLOTS.includes(slot) && isAceThinCalfBand(asset) ||
    /^(?:Left|Right)CalfWear$/.test(slot) && isLegacyAceThinCalfBand(asset);
});
const hasCalfSleeves = elements => elements.some(element => slotOf(element) === 'InnerPants' && isAceCalfSleeve(element.itemAssetName));
const hasLegBaseLayer = elements => elements.some(element => slotOf(element) === 'InnerPants' && element.itemAssetName && active(element.itemAssetName));

// These are pool fit rules. Existing or donor outfits and deliberate Mapper
// edits stay intact. Check both directions so a later pool cannot add a clash.
function calfPoolConflict(elements, asset, slot, options) {
  if (KNEE_BRACE_SLOTS.includes(slot) && isAceThinCalfBand(asset)) {
    if (hasLegBaseLayer(elements)) return 'Thin Calf Bands need an empty Leg Base Layer';
    if (hasHighSocks(elements, options)) return 'Thin Calf Bands do not fit with High or Very High socks';
  }
  if (slot === 'InnerPants' && asset && active(asset)) {
    if (hasThinCalfBands(elements)) return 'Leg base layers do not fit with Thin Calf Bands';
    if (isAceCalfSleeve(asset) && hasHighSocks(elements, options)) return 'Calf Sleeves do not fit with High or Very High socks';
  }
  if (slot === 'InnerSocks' && highSock(asset, options) && (hasThinCalfBands(elements) || hasCalfSleeves(elements))) {
    return 'High or Very High socks do not fit with Thin Calf Bands or Calf Sleeves';
  }
  return null;
}

function poolItemConflict(elements, item, slots, position, options, before = elements) {
  for (const slot of slots) {
    if (get(before, slot) === item.itemName) continue;
    const reason = calfPoolConflict(elements, item.itemName, slot, options) ??
      (before === elements ? null : calfPoolConflict(before, item.itemName, slot, options));
    if (reason) return reason;
  }
  return generatedItemConflict(elements, item, slots, position, options);
}

export const canGenerateEquipment = (loadouts, item, slots = item?.slots, position = "", options = {}, startingLoadouts) =>
  allowedPoolPosition(item, position) && loadouts.every((loadout, index) =>
    !poolItemConflict(loadout.loadoutElements, item, slots, position, options, startingLoadouts?.[index]?.loadoutElements));

// Provenance is local to one recipient, not stored in a global cache. Only new
// pool additions may be restored. Existing donor items are never removed here.
export function createGeneratedEquipmentState(loadouts) {
  return { before: structuredClone(loadouts), added: loadouts.map(() => new Map()) };
}
export function recordGeneratedEquipment(state, slots, itemName) {
  if (!state) return;
  for (const added of state.added) for (const slot of slots) added.set(slot, itemName);
}

export function enforceGeneratedEquipmentCompatibility(loadouts, state, position = "") {
  if (!state) return [];
  const corrections = [];
  loadouts.forEach((loadout, index) => {
    for (const [slot, asset] of state.added[index]) {
      const elements = loadout.loadoutElements;
      if (get(elements, slot) !== asset) continue;
      const item = equipmentItem(asset, state.options), reason = item && (!allowedPoolPosition(item, position) ? "Item is not generated for this position" : poolItemConflict(elements, item, [slot], position, state.options, state.before[index].loadoutElements));
      // A paired band/cleat shares a type on two sides but is not a conflict.
      if (!reason) continue;
      const at = elements.findIndex(element => element.slotType === slot);
      const old = state.before[index].loadoutElements.find(element => element.slotType === slot);
      if (old) elements[at] = structuredClone(old); else elements.splice(at, 1);
      corrections.push({ loadout: index, slot, oldItem: asset, newItem: old?.itemAssetName ?? "Removed generated item", reason });
    }
  });
  return corrections;
}

// Optional-pool descriptions must describe what survived No Drip and final
// compatibility checks, not earlier rolls that were subsequently removed.
export function finalGeneratedChanges(loadouts, changes, options, recolors = []) {
  return changes.flatMap(change => {
    const original = change.newItem.split(" + ");
    const names = new Set();
    for (const [index, loadout] of loadouts.entries()) for (const element of loadout.loadoutElements ?? []) {
      const slot = element.slotType ?? element.slot, asset = element.itemAssetName;
      if (!change.slots.includes(slot)) continue;
      if (original.includes(asset) || recolors.some(edit => edit.loadout === index && edit.slot === slot &&
          edit.newItem === asset && original.includes(edit.oldItem))) names.add(asset);
    }
    if (!names.size) return [];
    const surviving = [...names];
    return [{ ...change, newItem: surviving.join(" + "), displayName: surviving.length===1&&surviving[0]===change.newItem ? change.displayName : surviving.map(name => equipmentItem(name, options)?.displayName ?? equipmentDisplayName(name)).join(" + ") }];
  });
}
