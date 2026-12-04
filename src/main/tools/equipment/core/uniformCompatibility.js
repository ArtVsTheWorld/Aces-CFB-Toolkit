import {positionGroup} from '../../../../shared/positionGroups.js';
import {UNDERSHIRT_ASSETS} from './passSettings.js';
import {isAceThinCalfBand} from '../aceInventory.js';

// Exact ItemName values checked against live ItemInfo display-name records.
export const CUTOFF_PANTS = "GearPants_Cutoff";
export const ACE_MID_LENGTH_CUTOFF = "GearPants_AceCutoff";
export const isCutoffPants = asset => asset === CUTOFF_PANTS || asset === ACE_MID_LENGTH_CUTOFF;
const skillUniformPositions = new Set(['QB','HB','WR','TE','LB','CB','FS','SS']);
export const isSkillUniformPosition = position => skillUniformPositions.has(positionGroup(position));
export const isMidLengthCutoffPosition = isSkillUniformPosition;
export function isLowestJerseyPosition(position) {
  const group = positionGroup(position);
  return skillUniformPositions.has(group) || group === 'EDGE' || group === 'FB' || String(position).toUpperCase() === 'K';
}
export const KNEE_BRACE_SLOTS = ["LeftKneeBrace", "RightKneeBrace"];
export const NO_KNEE_BRACE = "GearKneeBrace_None";
// AEA calf bands use these save slots but sit below the knee, including on cutoff outfits.
export const isCutoffKneeBrace = asset => Boolean(asset) && !/(?:^|_)None$/i.test(asset) && !isAceThinCalfBand(asset);
export const CUTOFF_KNEE_BRACE_CONFLICT = "Knee braces cannot be worn with cutoff pants";
export const ABOVE_KNEE_PANTS = "GearPants_AboveKnee";
export const STANDARD_PANTS = "GearPants_Standard";
export const CUTOFF_TOWEL_CONFLICT = "Towels cannot be worn with cutoff pants";
export const LOWER_JERSEY_REPLACEMENTS = Object.freeze({
  Gear_Low_TuckedUndershirt: "Gear_JerseyStyle_RolledLowest",
  Gear_JerseyStyle_RolledLow: "Gear_JerseyStyle_RolledLowest_Untucked"
});
export const STANDARD_LOWEST_JERSEYS = Object.freeze(Object.values(LOWER_JERSEY_REPLACEMENTS));
export const uniformItem = (elements, slot) => elements.find(element => element.slotType === slot)?.itemAssetName;
export const hasNoUndershirt = shirt => !shirt || shirt === 'Body_UpperBody' || /(?:^|_)None$/i.test(shirt);
export const STOCK_SLEEVELESS_JERSEYS = new Set(['Gear_JerseyStyle_RolledLow','Gear_JerseyStyle_Rolled']);
export const STOCK_SLEEVELESS_CONFLICT = 'Sleeveless Compression Undershirts only fit Rolled Jersey and Rolled Jersey Low';
const baseLayers = new Map(['black','white','primary','secondary'].map(color => [
  UNDERSHIRT_ASSETS[color], 'Gear_Undershirt_Ace_Compression_'+color[0].toUpperCase()+color.slice(1)
]));
export const stockSleevelessConflict = (shirt,jersey) => baseLayers.has(shirt)&&!STOCK_SLEEVELESS_JERSEYS.has(jersey);
export function compatibleSleevelessShirt(shirt,jersey,usingAceEquipmentMod){
  if(!stockSleevelessConflict(shirt,jersey))return shirt;
  return usingAceEquipmentMod ? baseLayers.get(shirt) : 'Undershirt_None';
}
export function repairStockSleeveless(elements,{usingAceEquipmentMod=false}={}){
  const jersey=elements.find(item=>item.slotType==='OuterShirt'),shirt=elements.find(item=>item.slotType==='InnerShirt');
  if(!stockSleevelessConflict(shirt?.itemAssetName,jersey?.itemAssetName))return [];
  if(!usingAceEquipmentMod&&isCutoffPants(uniformItem(elements,'OuterPants'))&&jersey){
    const oldItem=jersey.itemAssetName,newItem='Gear_JerseyStyle_RolledLow';
    jersey.itemAssetName=newItem;
    return [{kind:'stock-sleeveless-jersey',slot:'OuterShirt',oldItem,newItem,reason:STOCK_SLEEVELESS_CONFLICT}];
  }
  const oldItem=shirt.itemAssetName,newItem=compatibleSleevelessShirt(oldItem,jersey?.itemAssetName,usingAceEquipmentMod);
  shirt.itemAssetName=newItem;
  return [{kind:'stock-sleeveless-jersey',slot:'InnerShirt',oldItem,newItem,reason:STOCK_SLEEVELESS_CONFLICT}];
}
export const CUTOFF_JERSEYS = new Set(["Gear_JerseyStyle_RolledLowest_Untucked", "Gear_JerseyStyle_RolledLow", "Gear_JerseyStyle_SleeveTight_Untucked", "Gear_JerseyStyle_Rolled"]);
const activeTowel = element => element.slotType === 'Towel' && typeof element.itemAssetName === 'string' && !/(?:^|_)None$/i.test(element.itemAssetName);
export function removeCutoffKneeBraces(elements) {
  if (!isCutoffPants(uniformItem(elements, "OuterPants"))) return [];
  const changes = [];
  for (const element of elements) {
    if (!KNEE_BRACE_SLOTS.includes(element.slotType) || !isCutoffKneeBrace(element.itemAssetName)) continue;
    changes.push({ kind: "cutoff-knee-brace", slot: element.slotType, oldItem: element.itemAssetName, newItem: NO_KNEE_BRACE, reason: CUTOFF_KNEE_BRACE_CONFLICT });
    element.itemAssetName = NO_KNEE_BRACE;
  }
  return changes;
}
export function cutoffTowelConflict(elements) {
  return isCutoffPants(uniformItem(elements,'OuterPants')) && elements.some(activeTowel) ? CUTOFF_TOWEL_CONFLICT : null;
}
export function removeCutoffTowels(elements) {
  if(!isCutoffPants(uniformItem(elements,'OuterPants')))return [];
  return elements.filter(activeTowel).map(element=>{
    const oldItem=element.itemAssetName;element.itemAssetName='Towel_None';
    return {kind:'cutoff-towel',slot:'Towel',oldItem,newItem:'Towel_None',reason:CUTOFF_TOWEL_CONFLICT};
  });
}
export function deleteCutoffTowelEntries(elements) {
  if (!isCutoffPants(uniformItem(elements, 'OuterPants'))) return [];
  const changes = [];
  for (let index = elements.length - 1; index >= 0; index--) {
    const element = elements[index];
    if (element.slotType !== 'Towel') continue;
    elements.splice(index, 1);
    changes.push({kind:'cutoff-towel',type:'cutoff-outfit',slot:'Towel',oldItem:element.itemAssetName ?? 'Not Equipped',newItem:'Not Equipped',reason:CUTOFF_TOWEL_CONFLICT});
  }
  return changes;
}
export function cutoffPantsConflict(elements, {allowTowels=false}={}) {
  const shirt = uniformItem(elements, "InnerShirt");
  if (hasNoUndershirt(shirt)) return "Cutoff pants require an undershirt";
  if (stockSleevelessConflict(shirt,uniformItem(elements,'OuterShirt'))) return STOCK_SLEEVELESS_CONFLICT;
  if (!CUTOFF_JERSEYS.has(uniformItem(elements, "OuterShirt"))) return "Cutoff pants require a compatible untucked jersey";
  if(!allowTowels && elements.some(activeTowel)) return CUTOFF_TOWEL_CONFLICT;
  return null;
}
export function enforceCutoffPantsCompatibility(elements, deferTowels = false) {
  const pants = elements.find(element => element.slotType === "OuterPants");
  if(!isCutoffPants(pants?.itemAssetName))return [];
  const reason = cutoffPantsConflict(elements, {allowTowels:true});
  if (!reason) return deferTowels ? [] : removeCutoffTowels(elements);
  const oldItem = pants.itemAssetName;
  pants.itemAssetName = ABOVE_KNEE_PANTS;
  return [{ kind: "cutoff-pants", slot: "OuterPants", oldItem, newItem: ABOVE_KNEE_PANTS, reason }];
}
