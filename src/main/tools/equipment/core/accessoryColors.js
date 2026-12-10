import {isDeepStrictEqual} from 'node:util';
import {equipmentColorVariant,equipmentItem,equipmentDisplayName,isRawJamoItem,isUnlockedRelaxedTee,UNLOCKED_ROLLED_HOODIE} from '../catalog.js';
import {isRecolorableTowel,towelColorVariant,towelTheme} from '../towelColors.js';
import {enforceEquipmentCompatibility} from './compatibility.js';
import {isArmTape,isWristTape} from './recolor.js';
import {modPoolDefinitions} from './modPools.js';
import { isRecolorableBalaclava } from './balaclavaColors.js';
import { undershirtSleeveMatcher } from './undershirtSleeves.js';

const colors=['white','black','primary','secondary'];
const slots=new Set(['InnerShirt','InnerPants','LeftArmWear','RightArmWear','LeftWristWear','RightWristWear','LeftElbowWear','RightElbowWear','LeftBicepWear','RightBicepWear','LeftHandWear','RightHandWear','LeftSpat','RightSpat','NeckWear','Neckpad','FaceWear','WaistWear','GuardianCap']);
const poolLists={vanilla:'vanillaChanges',unlocked:'unlockedChanges',raw:'rawChanges',eljax:'equipmentTruckChanges',ace:'aceChanges'};
const slotOf=e=>e.slotType??e.slot;
const isTape=(slot,asset,context)=>['LeftSpat','RightSpat'].includes(slot)||
  (!context.usingRawAccessoriesMod||!isRawJamoItem(asset))&&isArmTape(asset,slot)||isWristTape(asset,slot);
const activeOrigin=(item,context)=>item?.origin==='vanilla'||({
  unlocked:context.usingUnlockedMod,raw:context.usingRawAccessoriesMod,eljax:context.usingEquipmentTruckMod,ace:context.usingAceEquipmentMod
})[item?.origin]===true;

// Mapper reads the original outfit without recoloring it. The shared accessory
// slots and tape preference keep facepaint, cleats and tape from setting the look.
export function inferAccessoryColor(elements, context, mapperItem) {
  const votes=new Map(),tape=new Map(),seen=new Set();
  for(const element of elements){
    const slot=slotOf(element),asset=element.itemAssetName,key=slot+'\0'+asset;
    if(!slots.has(slot)||seen.has(key))continue;
    seen.add(key);
    const selected=mapperItem?.(slot,asset), item=equipmentItem(asset,context);
    const theme=selected?.colors??item?.semantic?.colors;
    if(!activeOrigin(selected??item,context)||!(selected?.slot===slot||item?.slots.includes(slot))||
        theme?.length!==1||!colors.includes(theme[0]))continue;
    const scores=isTape(slot,asset,context)?tape:votes;
    scores.set(theme[0],(scores.get(theme[0])??0)+1);
  }
  if(!votes.size&&!tape.size)return null;
  return [...colors].sort((a,b)=>(votes.get(b)??0)-(votes.get(a)??0)||(tape.get(b)??0)-(tape.get(a)??0))[0];
}

// A coordinator belongs to one run. Cache catalog lookups, never player outfits
// or random rolls. Fixed/custom colors, shoes, mouthpieces and facepaint stay put.
export function createAccessoryColorCoordinator(options={}){
  const context={usingUnlockedMod:options.usingUnlockedMod===true,usingRawAccessoriesMod:options.usingRawAccessoriesMod===true,usingEquipmentTruckMod:options.usingEquipmentTruckMod===true,usingAceEquipmentMod:options.usingAceEquipmentMod===true,restrictDoubleSleeves:!options.quickstartFinishesGear},cache=new Map();
  const sleeveMatcher = undershirtSleeveMatcher(options);
  const selected=new Map(),defaults=options.modPools?modPoolDefinitions(options):{};
  for(const [origin,categories]of Object.entries(options.modPools??{})){
    if(origin==='_version')continue;
    for(const [id,choice]of Object.entries(categories)){
      const definition=defaults[origin]?.find(c=>c.id===id),usual=definition?.defaultItems??definition?.items.map(i=>i.itemName)??[],items=new Set(choice.items??[]);
      // Default pool selections choose styles. Their verified color variants
      // may match the rest of the outfit. Preserve deliberate custom selections.
      if(items.size===usual.length&&usual.every(asset=>items.has(asset)))continue;
      for(const asset of items)selected.set(origin+'\0'+asset,items);
    }
  }
  const allowed=item=>activeOrigin(item,context);
  function variants(asset){
    if(cache.has(asset))return cache.get(asset);
    const item=equipmentItem(asset,context),choices=new Map();
    // The stock Relaxed T Shirt keeps its style. These verified variants
    // can match colors once worn even though they are outside the pools.
    if(allowed(item)&&asset!=='Undershirt_Untucked')for(const color of colors){
      const value=equipmentColorVariant(asset,color,context),target=equipmentItem(value,context);
      const verifiedColorOnly=isUnlockedRelaxedTee(value)||(context.usingAceEquipmentMod&&value===UNLOCKED_ROLLED_HOODIE);
      if(value&&allowed(target)&&(!target.displayOnly||verifiedColorOnly))choices.set(color,value);
    }
    cache.set(asset,choices);return choices;
  }
  return (loadouts,change={})=>{
    const onField=(Array.isArray(loadouts)?loadouts:[]).filter(l=>l?.loadoutType==='PlayerOnField'&&Array.isArray(l.loadoutElements)),pieces=[],towels=[],provenance=new Map();
    const linked = new Set(onField.flatMap(({loadoutElements}) => sleeveMatcher.linked(loadoutElements)));
    const finish = (color,changes=[]) => {
      const sleeves = sleeveMatcher.match(onField);
      changes.push(...sleeves.changes);
      updateAccessoryColorAudit(change,changes,context);
      return {color,changes,...(sleeves.notes.length ? {sleeveNotes:sleeves.notes} : {})};
    };
    for(const [origin,list]of Object.entries(poolLists))for(const addition of change[list]??[])for(const slot of addition.slots??[])for(const asset of addition.newItem.split(' + '))provenance.set(slot+'\0'+asset,origin);
    for(const [index,l]of onField.entries())for(const element of l.loadoutElements){
      const slot=slotOf(element),asset=element.itemAssetName;
      const origin=provenance.get(slot+'\0'+asset),selection=selected.get(origin+'\0'+asset);
      if(slot==='Towel'&&isRecolorableTowel(asset)){towels.push({index,element,slot,asset,selection});continue;}
      if (!slots.has(slot) || !asset || (isRecolorableBalaclava(asset) && l.loadoutElements.some(piece => slotOf(piece) === 'InnerShirt' && equipmentItem(piece.itemAssetName, context)?.semantic.colors.length === 1))) continue;
      const family=variants(asset);if(family.size<2)continue;
      const choices=new Map([...family].filter(([,value])=>value===asset||!selection||selection.has(value)));
      pieces.push({index,element,slot,asset,choices,tape:isTape(slot,asset,context)});
    }
    if(!pieces.length)return finish(null);
    // Prefer a color that can cover the most pieces. Within that, keep the
    // player's dominant accessory color; tape is only the tie-breaker/fallback.
    const unique=[...new Map(pieces.map(p=>[p.slot+'\0'+p.asset,p])).values()],voters=unique.some(p=>!p.tape)?unique.filter(p=>!p.tape):unique;
    const ranked=colors.map((color,index)=>({color,index,coverage:unique.filter(p=>p.choices.has(color)).length,votes:voters.filter(p=>p.choices.get(color)===p.asset).length,tapeVotes:unique.filter(p=>p.tape&&p.choices.get(color)===p.asset).length})).sort((a,b)=>b.coverage-a.coverage||b.votes-a.votes||b.tapeVotes-a.tapeVotes||a.index-b.index);
    let baseline;
    for(const {color}of ranked){
      const edits=pieces.filter(p=>!linked.has(p.element)&&p.choices.has(color)&&p.choices.get(color)!==p.asset).map(p=>({...p,newAsset:p.choices.get(color)}));
      for(const towel of towels){
        const newAsset=towelColorVariant(towel.asset,towelTheme(color),context);
        if(newAsset&&newAsset!==towel.asset&&(!towel.selection||towel.selection.has(newAsset)))edits.push({...towel,newAsset});
      }
      if(!edits.length)return finish(color);
      baseline??=onField.map(l=>enforceEquipmentCompatibility(structuredClone(l.loadoutElements),context));
      const proposed=onField.map(l=>structuredClone(l.loadoutElements));
      for(const p of edits)proposed[p.index][onField[p.index].loadoutElements.indexOf(p.element)].itemAssetName=p.newAsset;
      if(!proposed.every((elements,index)=>enforceEquipmentCompatibility(elements,context).every(issue=>baseline[index].some(old=>isDeepStrictEqual(old,issue)))))continue;
      const changes=edits.map(p=>({loadout:p.index,slot:p.slot,oldItem:p.asset,newItem:p.newAsset}));
      for(const p of edits)p.element.itemAssetName=p.newAsset;
      return finish(color,changes);
    }
    return finish(null);
  };
}

// Keep pool provenance attached when its color changes. Reports must describe
// the surviving item, rather than dropping an addition as though it was removed.
export function updateAccessoryColorAudit(change,corrections,context={}){
  for(const list of Object.values(poolLists))if(change[list])change[list]=change[list].map(addition=>{
    const names=[...new Set(addition.newItem.split(' + ').map(asset=>corrections.find(c=>c.oldItem===asset&&addition.slots.includes(c.slot))?.newItem??asset))];
    return names.join(' + ')===addition.newItem?addition:{...addition,newItem:names.join(' + '),displayName:names.map(asset=>equipmentItem(asset,context)?.displayName??equipmentDisplayName(asset,context)).join(' + ')};
  });
}
