import MapperEditor from '../../../shared/mapperEditor.cjs';
import {EQUIPMENT_ITEMS,RAW_314,equipmentSemantics,itemBrand,equipmentForSelectedMods,equipmentModContext,equipmentAssetIdentity,equipmentMenuLabel} from '../equipment/catalog.js';
import {REMOVAL_NAMED_ITEMS} from '../equipment/core/removalInventory.js';
import {MOD_FACE_PAINT_ITEMS,VANILLA_FACE_PAINT_OPTIONS} from '../equipment/core/facepaint.js';
import {UNLOCKED_TATTOO_POOL} from '../equipment/core/tattoos.js';
import {mapperBrandLabel,mapperCategoryLabel,mapperItemName,mapperDigest} from './library.js';
import EquipmentCollisions from '../../../shared/equipmentCollisions.cjs';
import {isAcePantsStrings,isAceLegTattoo} from '../equipment/aceInventory.js';

export function normalizeMapperMods(value){
 if(!value||value.confirmed!==true)throw Error('Choose the equipment mods you use before opening Equipment Mapper.');
 for(const key of ['unlocked','raw','eljax','gameday','specter','aceQa'])if(value[key]!==undefined&&typeof value[key]!=='boolean')throw Error('Choose equipment mods using the checkboxes.');
 if(value.eljax!==undefined&&value.gameday!==undefined&&value.eljax!==value.gameday)throw Error('GameDay Gear selections do not agree.');
 const ace=EquipmentCollisions.validateAce(value.ace,value.unlocked);
 if(value.aceQa&&!ace)throw Error('Enable Ace’s Equipment Additions to use its catalog.');
 return {confirmed:true,unlocked:value.unlocked===true,raw:value.raw===true,eljax:(value.eljax??value.gameday)===true,...(ace?{ace}: {}),...(value.specter===true?{specter:true}:{})};
}
const namedOrigin=item=>{
 const found=Object.entries(MOD_FACE_PAINT_ITEMS).find(([,items])=>items.includes(item.itemName));if(found)return found[0];
 if(VANILLA_FACE_PAINT_OPTIONS.includes(item.itemName))return 'vanilla';
 if(/raw/i.test(item.itemName))return 'raw';
 return 'unlocked';
};
// Preview may annotate its local catalog. Keep the worker's source copy private.
let lastCatalog;
export function mapperCatalog(selection){
 const mods=normalizeMapperMods(selection), key=JSON.stringify(mods);
 if(lastCatalog?.key!==key)lastCatalog={key,library:buildCatalog(mods)};
 return structuredClone(lastCatalog.library);
}
let retiredCatalog;
export function mapperRetiredChoices(mods, library) {
 const key = JSON.stringify(mods);
 if (retiredCatalog?.key === key) return retiredCatalog.choices;
 const current = new Map(MapperEditor.withCategories(library.items).map(item => [item.id, item]));
 const choices = Object.fromEntries(['raw', 'eljax'].map(source => {
  const previous = buildCatalog({...mods, [source]:true});
  const before = MapperEditor.withCategories(previous.items);
  const retiredIds = new Set(previous.items.filter(item => item.origin === source).map(item => item.id));
  const unavailable = before.filter(item => retiredIds.has(item.id) || item.categorySelection && item.memberIds.some(id => retiredIds.has(id)));
  const affected = unavailable.filter(item => {
   const replacement = current.get(item.id);
   if (!replacement || !item.categorySelection) return !replacement || replacement.origin !== item.origin;
   return item.memberIds.some(id => retiredIds.has(id));
  });
  return [source, Object.fromEntries(affected.map(item => [item.id, item.name]))];
 }));
 retiredCatalog = {key, choices};
 return choices;
}
function buildCatalog(mods){
 const context=equipmentModContext(mods);
 const catalog=new Map(EQUIPMENT_ITEMS.map(item=>[item.itemName,item]));
 for(const [itemName,slot,displayName]of [['Undershirt_None','InnerShirt','No Undershirt'],['BottomBase_None','InnerPants','No Leg Base Layer'],['NeckWear_None','NeckWear','No Neckwear'],['ArmTattoo_None','LeftArmTattoo','No Arm Tattoo'],['ArmTattoo_None','RightArmTattoo','No Arm Tattoo'],['LegTattoo_None','LeftLegTattoo','No Leg Tattoo'],['LegTattoo_None','RightLegTattoo','No Leg Tattoo']]){
  const category={InnerShirt:'Undershirt',InnerPants:'Leg Sleeves',NeckWear:'Turtlenecks'}[slot]??'Tattoo';
  const previous=catalog.get(itemName);catalog.set(itemName,{itemName,displayName,category,origin:'vanilla',slots:[...new Set([...(previous?.slots??[]),slot])]});
 }
 for(const item of REMOVAL_NAMED_ITEMS)if(!catalog.has(item.itemName))catalog.set(item.itemName,{...item,origin:namedOrigin(item)});
 if(mods.raw)for(const item of RAW_314.jamoItems)catalog.set(item.itemName,{...item,origin:'raw'});
 for(const tattoo of UNLOCKED_TATTOO_POOL)catalog.set(tattoo.value,{itemName:tattoo.value,displayName:tattoo.label,origin:'unlocked',category:'Tattoo',slots:tattoo.type==='leg'?['LeftLegTattoo','RightLegTattoo']:['LeftArmTattoo','RightArmTattoo']});
 const items=[],groups=[];
 for(const original of catalog.values()){
  const known=equipmentForSelectedMods(original,context);
  if(known.origin==='unverified'||known.specterPending||!known.slots?.length)continue;
  const required=['unlocked','raw','eljax','ace','specter'].includes(known.origin)?known.origin:null;if(required&&!mods[required])continue;
  if(known.origin==='ace'&&known.tattoo&&!known.verifiedPlacement)continue;
  const assignmentIssue=known.assignmentIssue || (known.colorMatchOnly ? 'This solid Double Sleeve is reserved for automatic color matching.' : '') ||
    MapperEditor.hiddenEquipmentAssignmentMessage(known.itemName) || (known.legacyAceNecklace ?
    known.displayName + ' now uses Neck Pad in Ace’s Equipment Additions. Choose the Neck Pad item for a new assignment.' : '');
  const oldCategory=mapperCategoryLabel(known.category),cap=/^GuardianCap_(?:GuardianXT|None$)/.test(known.itemName);
  const slots=cap?['GuardianCap']:[...new Set(known.slots)];
  const category=cap?'Guardian Caps':/^GuardianCap_RawLongDreadlocks/.test(known.itemName)?'Dreadlocks':/^GuardianCap_Raw.*SkullCap/.test(known.itemName)?'Skullcaps':oldCategory;
  const name=known.itemName==='GuardianCap_None'?'No Guardian Cap':equipmentMenuLabel(known.itemName,known.displayName??mapperItemName(known.itemName),context,known.origin),colors=equipmentSemantics(known.itemName,context)?.colors??[],brand=mapperBrandLabel(itemBrand(known)||'Universal'),variants=[];
  const footwear = known.category==='Cleats' && known.catalogId!==undefined ?
    {catalogId:known.catalogId,height:known.height,assetSource:known.assetSource} : {};
  const linkedLegs=isAceLegTattoo(known.itemName);
  for(const slot of slots){
   const id='catalog:'+slot+':'+known.itemName,element={slotType:slot,itemAssetName:known.itemName};
   const presentationOnly=linkedLegs&&slot!==slots[0];
   if(!presentationOnly)variants.push(id);
   if(linkedLegs)element.itemInstanceTag=known.itemName;
   const stockPlaycall=known.category==='Waist Playcall Band'&&known.origin==='vanilla';
   const dependent=isAcePantsStrings(known.itemName)||stockPlaycall?{WaistWearOverride:null}:{};
   items.push({id,slot,asset:known.itemName,name,category,brand,colors,...footwear,side:/^(Left|Right)/.exec(slot)?.[1]??'Center',element,context:dependent,catalog:true,origin:required??'vanilla',wearers:[],usage:0,copyable:!presentationOnly,locations:[],...(linkedLegs?{linkedLegs:true,placement:known.placement}:{}),...(presentationOnly||assignmentIssue?{legacy:true}:{}),...(assignmentIssue?{assignmentIssue}:{}),...(category!==oldCategory?{legacyCategories:[{category:oldCategory,slot}]}:{})});
  }
  if(mods.eljax&&known.category==='Waist Playcall Band'&&known.origin==='vanilla'){
   const canonical=items.find(item=>item.id==='catalog:WaistWear:'+known.itemName);
   items.push({...canonical,id:'catalog:HeadBand:'+known.itemName,slot:'HeadBand',element:{...canonical.element,slotType:'HeadBand'},
    context:{},origin:'eljax',legacy:true});
  }
  // Keep persisted IDs resolvable, but never offer the old incorrect slot.
  // Saved cap rules now target the verified GuardianCap slot.
  if(cap)for(const oldSlot of known.slots.filter(slot=>slot!=='GuardianCap')){
   const canonical=items.find(item=>item.id==='catalog:GuardianCap:'+known.itemName);
   items.push({...canonical,id:'catalog:'+oldSlot+':'+known.itemName,legacy:true,legacyCategories:[{category:oldCategory,slot:oldSlot}]});
  }
  // The old undershirt ID stays resolvable, but matching and writing both
  // use the verified neck pad slot. The legacy ID is hidden from Browse.
  if(known.itemName==='GearNeckpad_Untucked'){
   const canonical=items.find(item=>item.id==='catalog:Neckpad:'+known.itemName);
   items.push({...canonical,id:'catalog:InnerShirt:'+known.itemName,legacy:true});
  }
  const identity=equipmentAssetIdentity(known.itemName,slots[0]);
  // GameDay's verified save token is lower-case. Keep both historical IDs
  // resolvable while showing the enabled mod's entry once in the browser.
  const preferredAsset=identity==='Handwarmer_Standard_Logo'&&known.origin==='eljax'?identity.toLowerCase():identity;
  if(known.itemName!==preferredAsset&&catalog.has(preferredAsset)){
   for(const item of items.filter(item=>variants.includes(item.id))){
    item.legacy=true;
    item.legacyCategories??=[{category:oldCategory,slot:item.slot}];
   }
  }else if(!assignmentIssue)groups.push({id:mapperDigest(known.itemName),asset:known.itemName,assets:[known.itemName],name,category,brand,colors,slots:linkedLegs?slots.slice(0,1):slots,variantIds:variants,wearers:[],usage:0,copyable:true});
 }
 const emptyNames={InnerShirt:'Undershirt',InnerPants:'Leg Base Layer',NeckWear:'Neckwear',Neckpad:'Neck Pad',
  FaceWear:'Face Covering',WaistWear:'Waist Gear',MouthWear:'Mouthpiece',GuardianCap:'Guardian Cap'};
 for(const slot of new Set(items.map(item=>item.slot))){
  if(!MapperEditor.removalAllowed(slot)||slot.endsWith('Override'))continue;
  const name='No '+(emptyNames[slot]??slot.replace(/([a-z])([A-Z])/g,'$1 $2')),id='empty:'+slot;
  const empties=items.filter(item=>item.slot===slot&&item.origin==='vanilla'&&MapperEditor.empty(item));
  const preferred={InnerShirt:'Undershirt_None',InnerPants:'BottomBase_None',NeckWear:'NeckWear_None',
   Neckpad:'GearNeckpad_None',FaceWear:'FaceGear_BalaclavaNone',WaistWear:'Handwarmer_None'}[slot];
  const clearAsset=(empties.find(item=>item.asset===preferred)??empties[0])?.asset;
  const categories=[...new Set(items.filter(item=>item.slot===slot&&!item.legacy&&!MapperEditor.empty(item)).map(MapperEditor.categoryOf))].sort();
  if(!categories.length)continue;
  items.push({id,name,slot,asset:'None',element:null,context:{},category:categories[0],catalog:true,emptySelection:true,clearAsset,
   colors:[],copyable:true,origin:'vanilla',side:/^(Left|Right)/.exec(slot)?.[1]??'Center',wearers:[],locations:[],usage:0});
  for(const category of categories)groups.push({id:id+':'+category,name,category,slots:[slot],variantIds:[id],
   asset:'',assets:[],wearers:[],usage:0,copyable:true,emptySelection:true});
 }
 for(const group of groups)if(group.asset&&MapperEditor.emptyAsset(group.asset,group.slots[0]))group.legacyEmpty=true;
 const compare=(a,b)=>a.category.localeCompare(b.category)||a.name.localeCompare(b.name)||a.asset.localeCompare(b.asset);
 return {items:items.sort(compare),groups:groups.sort(compare),resolution:{},issues:[],mods,catalog:true};
}
