import {EQUIPMENT_ITEMS,RAW_314,equipmentDisplayName,equipmentItem,equipmentModContext,equipmentMenuLabel,equipmentForSelectedMods} from '../catalog.js';
import {ACE_PREVIOUS_LABELS,ACE_LEGACY_HEADBANDS,ACE_PRIMARY_HOODIE,usesAceCatalog} from '../aceInventory.js';
import {UNLOCKED_TATTOO_POOL} from './tattoos.js';
import {isTattooElement} from '../realTattooProtection.js';
import {requiresAxiomVisor} from './helmets.js';
import {REMOVAL_NAMED_ITEMS,REMOVAL_DISPLAY_ALIASES} from './removalInventory.js';
import MapperEditor from '../../../../shared/mapperEditor.cjs';

const allItems=[...EQUIPMENT_ITEMS,...REMOVAL_NAMED_ITEMS,...RAW_314.jamoItems,...UNLOCKED_TATTOO_POOL.map(item=>({itemName:item.value,displayName:item.label,category:'Tattoo',slots:item.type==='leg'?['LeftLegTattoo','RightLegTattoo']:['LeftArmTattoo','RightArmTattoo']}))];
const isEmptyItem=item=>/(?:^|_)None$/i.test(item.itemName)||['FaceGear_BalaclavaNone','waistband_none_v36','LegTattoo_TEST'].includes(item.itemName);
const blocked=new Set(MapperEditor.protectedRemovalSlots);
const noneSlots=new Set(EQUIPMENT_ITEMS.filter(isEmptyItem).flatMap(item=>item.slots).filter(slot=>!blocked.has(slot)));
// These native None entries are used by the game's appearance codec and by the
// existing undershirt/tattoo passes, although not listed as wearable catalog items.
for(const slot of ['InnerShirt','InnerPants','NeckWear','LeftArmTattoo','RightArmTattoo','LeftLegTattoo','RightLegTattoo'])noneSlots.add(slot);
const catalog=new Map(allItems.filter(item=>!isEmptyItem(item)&&item.slots?.length&&item.slots.every(slot=>noneSlots.has(slot)&&!blocked.has(slot))&&!(item.origin==='ace'&&item.tattoo&&!item.verifiedPlacement)).map(item=>[item.itemName,item]));
const labels=new Map();
for(const item of allItems){const names=labels.get(item.itemName)??new Set();names.add(item.displayName||equipmentDisplayName(item.itemName));names.add(equipmentDisplayName(item.itemName,{usingUnlockedMod:false}));labels.set(item.itemName,names);}
labels.get(ACE_PRIMARY_HOODIE.itemName).add(ACE_PRIMARY_HOODIE.displayName);
export const removalCatalog = options => [...catalog.values()].filter(item=>!item.requiresAceQa||usesAceCatalog(options)).map(item => {
  const current = options ? equipmentForSelectedMods(item, options) : item;
  const label = equipmentMenuLabel(item.itemName, current.displayName, options, current.origin);
  const aliases = [...new Set([item.displayName, ACE_PREVIOUS_LABELS.get(item.itemName.toLowerCase()), ...labels.get(item.itemName), ...(REMOVAL_DISPLAY_ALIASES[item.itemName] ?? [])])];
  return {
    value: item.itemName,
    label: `${label} · ${item.category || 'Equipment'}${Object.hasOwn(ACE_LEGACY_HEADBANDS,item.itemName) ? ' · Legacy Guardian Cap' : ''}${current.origin === 'specter' ? ' · Specter’s Helmets & Visors' : ''}`,
    searchAliases: aliases.filter(alias => alias && alias !== label),
    group: item.category === 'Tattoos' ? 'Tattoo' : item.category || 'Equipment',
  };
}).sort((a,b)=>a.group.localeCompare(b.group)||a.label.localeCompare(b.label)||a.value.localeCompare(b.value));

export function retiredRemovalAliases(installed) {
  const active = equipmentModContext(installed);
  return Object.fromEntries(['raw', 'eljax'].map(source => {
    const previous = equipmentModContext({...installed, [source]: true});
    const reused = [];
    for (const asset of catalog.keys()) {
      const before = equipmentItem(asset, previous), after = equipmentItem(asset, active);
      if (before?.origin === source && after && ['vanilla', 'unlocked', 'ace', 'specter'].includes(after.origin)) {
        reused.push([asset, {previous: before.displayName, current: after.displayName}]);
      }
    }
    return [source, Object.fromEntries(reused)];
  }));
}
export function normalizeRemovalItems(items){
  if(Array.isArray(items)){const message=items.map(MapperEditor.retiredItemMessage).find(Boolean);if(message)throw Error(message);}
  if(!Array.isArray(items)||items.some(item=>typeof item!=='string'||!catalog.has(item)))throw Error('Choose removable items with a supported None option. '+MapperEditor.removalRestriction);
  return [...new Set(items)];
}
const eligibleSlot=element=>element?.slotType?noneSlots.has(element.slotType)&&!blocked.has(element.slotType):!catalog.get(element?.itemAssetName)?.requiresExplicitSlot;
// Keep object identity rather than array indices: tattoos may insert a Base
// layer or move an existing tattoo entry before the final removal pass.
export function captureRemovalItems(parsed,selected){
  const chosen=new Set(normalizeRemovalItems(selected)),originalItems=new WeakMap();
  for(const loadout of parsed.loadouts??[])for(const element of Array.isArray(loadout?.loadoutElements)?loadout.loadoutElements:[]){
    if(element&&chosen.has(element.itemAssetName)&&eligibleSlot(element))originalItems.set(element,element.itemAssetName);
  }
  return originalItems;
}
export function removeSelectedEquipment(parsed,selected,{originalItems,protectTattoos}={}){
  const chosen=new Set(normalizeRemovalItems(selected)),changes=[];
  // A known label can describe a backing clothing asset. Removal is allowed
  // only when its actual saved slot supports None; never clear required gear
  // merely because the same asset name appears in another layer or slot.
  const removable=element=>(chosen.has(element?.itemAssetName)||originalItems?.has(element))&&eligibleSlot(element)&&
    !blocked.has(element?.slotType)&&!(protectTattoos&&isTattooElement(element));
  for(const [index,loadout]of (parsed.loadouts??[]).entries()){
    if(!Array.isArray(loadout?.loadoutElements))continue;
    const equipped=slot=>loadout.loadoutElements.find(element=>element?.slotType===slot)?.itemAssetName;
    const mask=equipped('FaceMask')??loadout.loadoutElements.find(element=>!element?.slotType&&/^GearFaceMask_/i.test(element?.itemAssetName))?.itemAssetName;
    const keepVisor=requiresAxiomVisor(equipped('HeadWear'),mask);
    const canRemove=element=>removable(element)&&!(keepVisor&&element.slotType==='Visor');
    const removed=loadout.loadoutElements.filter(canRemove);
    const dependent=new Set(removed.filter(element=>['WaistWear','LeftShoe','RightShoe'].includes(element.slotType)).map(element=>element.slotType+'Override'));
    loadout.loadoutElements=loadout.loadoutElements.filter(element=>{
      if(blocked.has(element?.slotType)||(!canRemove(element)&&!dependent.has(element?.slotType)))return true;
      const originalItem=originalItems?.get(element);
      changes.push({loadout:index,slot:element.slotType,oldItem:element.itemAssetName,newItem:'Not Equipped',...(originalItem&&originalItem!==element.itemAssetName?{originalItem}:{})});return false;
    });
  }
  return changes;
}
