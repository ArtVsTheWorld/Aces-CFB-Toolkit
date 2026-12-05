import {isDeepStrictEqual} from 'node:util';
import {mapperCompatibilityIssue} from './core.js';
import {mapperDigest,mapperElements,resolveMapperSlot,mapperItemPresentation} from './library.js';
import {equipmentItem,equipmentDisplayName,equipmentSemantics,equipmentModContext} from '../equipment/catalog.js';
import {RELAXED_TEE_REPLACEMENTS,relaxedTeeJerseyConflict,relaxedTeeNeckwearConflict,sleeveUndershirtConflict,armAccessoryRestrictions,equippedMask,isHangingMouthpiece} from '../equipment/core/compatibility.js';
import {isCutoffPants,CUTOFF_JERSEYS,CUTOFF_TOWEL_CONFLICT,CUTOFF_KNEE_BRACE_CONFLICT,KNEE_BRACE_SLOTS,removeCutoffKneeBraces,compatibleSleevelessShirt,stockSleevelessConflict} from '../equipment/core/uniformCompatibility.js';
import {introducedMapperConflicts} from './compatibilityFacts.js';
import {QA_NECKLACE_CONFLICT} from '../equipment/core/generatedCompatibility.js';
import {AXIOM_VISOR_REASON,facemaskAllowedForPositions,facemaskPoolForPosition,helmetModel,isBarlessAxiomMask,isCageFacemask,OAKLEY_CLEAR_VISOR} from '../equipment/core/helmets.js';

const clone=structuredClone,empty=asset=>!asset||/(?:^|_)None$/i.test(asset)||asset==='FaceGear_BalaclavaNone';
const itemAt=(elements,slot,resolution)=>elements.find(e=>resolveMapperSlot(e,resolution)===slot);
const choices=new Set(['fix','skip','anyway','brand']);
const libraryIndexes=new WeakMap();
function indexFor(library){
  if(!libraryIndexes.has(library))libraryIndexes.set(library,new Map(library.items.filter(i=>i.copyable!==false&&!i.assignmentIssue).map(i=>[i.slot+'|'+i.asset,i])));
  return libraryIndexes.get(library);
}
// A mod can repurpose a mask ID for a different design. Compare the visible
// styles from the selected equipment catalog and keep the entire suffix.
function facemaskStyle(asset,options){
  const name=equipmentItem(asset,options) ? equipmentDisplayName(asset,options) : null;
  return name?.replace(/^(?:Schutt F7 Pro|Schutt F7|SpeedFlex|Axiom|Light|Vicis Zero ?2|Vicis Trench|Vicis|Revo Speed|Revo|Vintage)\s+/i,'').trim().toLowerCase().replace(/fullcage/g,'full cage');
}
function closeFacemaskRank(before,after,options,available){
  if(!before||!after||isCageFacemask(before)!==isCageFacemask(after)||
      isBarlessAxiomMask(before)!==isBarlessAxiomMask(after))return Infinity;
  if(!isDeepStrictEqual(equipmentSemantics(before,options)?.colors??[],equipmentSemantics(after,options)?.colors??[]))return Infinity;
  const style=facemaskStyle(before,options);
  if(style&&style===facemaskStyle(after,options))return 0;
  // The reviewed F7 open-bar fallback is appropriate when no competing
  // 3 Bar variant is available. An exact 3 Bar RB always ranks first.
  if(before==='GearFaceMask_F73BarRB'&&after==='GearFaceMask_F7Pro2Bar'&&
      !available.has('GearFaceMask_F7Pro3BarLB'))return 1;
  return Infinity;
}
function safeNeighbors(elements,locked,library,reason,position,options){
  const resolution=library.resolution??{},index=indexFor(library),get=slot=>itemAt(elements,slot,resolution)?.itemAssetName,actions=[];
  const put=(slot,asset)=>{if(!locked.has(slot)&&asset&&get(slot)!==asset&&index.has(slot+'|'+asset)&&elements.filter(e=>resolveMapperSlot(e,resolution)===slot).length<=1)actions.push({slot,asset});};
  const clear=slot=>{if(!empty(get(slot)))put(slot,library.items.find(i=>i.slot===slot&&!i.emptySelection&&i.asset&&empty(i.asset)&&i.copyable!==false)?.asset);};
  const sleeveless=()=>{
    const color=equipmentSemantics(get('InnerShirt'),options)?.colors?.[0]??'white',suffix=({black:'_Black',primary:'',secondary:'_Secondary',white:'_White'})[String(color).toLowerCase()]??'_White';
    const stock=RELAXED_TEE_REPLACEMENTS[get('InnerShirt')]??'Gear_Undershirt_CompressionTCrewSleeveless'+suffix;
    put('InnerShirt',compatibleSleevelessShirt(stock,get('OuterShirt'),options.usingAceEquipmentMod));
    if(stockSleevelessConflict(stock,get('OuterShirt'))&&!locked.has('OuterShirt'))put('InnerShirt',stock);
  };
  if(!options.usingAceEquipmentMod&&isCutoffPants(get('OuterPants'))){
    if(String(reason)===CUTOFF_TOWEL_CONFLICT)clear('Towel');
    else if(/cutoff pants/i.test(reason)){
      put('OuterPants','GearPants_AboveKnee');
      if(empty(get('InnerShirt')))sleeveless();
      if(!CUTOFF_JERSEYS.has(get('OuterShirt')))put('OuterShirt','Gear_JerseyStyle_RolledLowest_Untucked');
      put('OuterShirt','Gear_JerseyStyle_RolledLow');
    }
  }
  if(stockSleevelessConflict(get('InnerShirt'),get('OuterShirt'))){
    const cutoffsNeedShirt=!options.usingAceEquipmentMod&&isCutoffPants(get('OuterPants'));
    if(!cutoffsNeedShirt)put('InnerShirt',compatibleSleevelessShirt(get('InnerShirt'),get('OuterShirt'),options.usingAceEquipmentMod));
    put('OuterShirt','Gear_JerseyStyle_RolledLow');
    if(cutoffsNeedShirt&&locked.has('OuterShirt'))put('OuterPants','GearPants_AboveKnee');
  }
  if(/Relaxed tees.*jersey/i.test(reason)&&relaxedTeeJerseyConflict(get('InnerShirt'),get('OuterShirt'),options)){sleeveless();put('OuterShirt','Gear_JerseyStyle_SleeveStandard');}
  if(/Relaxed tees.*(?:turtleneck|neckwear|mask)/i.test(reason)){
    for(const slot of ['NeckWear','Neckpad','FaceWear'])if(relaxedTeeNeckwearConflict(get('InnerShirt'),get(slot),options))clear(slot);
    sleeveless();
  }
  if(/sleeve|wrist|elbow|undershirt covers/i.test(reason)){
    for(const side of ['Left','Right']){
      const arm=side+'ArmWear',wrist=side+'WristWear',elbow=side+'ElbowWear',blocked=armAccessoryRestrictions(get(arm),get(wrist),get('InnerShirt'),options);
      if(sleeveUndershirtConflict(get(arm),get('InnerShirt'),options)){clear(arm);sleeveless();}
      if(blocked.wrist&&!empty(get(wrist))){clear(wrist);clear(arm);sleeveless();}
      const elbowBlocked=equipmentSemantics(get(elbow),options)?.bodyRegion==='wrist'?blocked.wrist:blocked.elbow;
      if(elbowBlocked&&!empty(get(elbow))){clear(elbow);clear(arm);sleeveless();}
      if(!empty(get(wrist))&&equipmentSemantics(get(elbow),options)?.bodyRegion==='wrist'){clear(elbow);clear(wrist);}
    }
  }
  if(/Masks and balaclavas require/i.test(reason)){
    clear('MouthWear');for(const slot of ['NeckWear','Neckpad','FaceWear'])if(get(slot)===equippedMask(mapperElements(elements,resolution),options.usingUnlockedMod))clear(slot);
  }
  if(/backplates.*flak jacket/i.test(reason)){clear('FlakJacket');clear('BackPlate');}
  if(/Overlapping neckwear|Existing neckwear occupies/i.test(reason)){
    for(const slot of ['NeckWear','Neckpad','FaceWear','HeadBand','HelmetAccessory'])if(equipmentItem(get(slot),options))clear(slot);
  }
  if(reason===QA_NECKLACE_CONFLICT){clear('NeckWear');clear('Neckpad');}
  if(reason===AXIOM_VISOR_REASON)put('Visor',OAKLEY_CLEAR_VISOR);
  else if(/helmet|facemask|hanging mouthpiece|guardian cap/i.test(reason)){
    if(/hanging mouthpiece/i.test(reason))clear('MouthWear');
    if(/helmet accessory|guardian cap/i.test(reason)){clear('GuardianCap');clear('HelmetAccessory');}
    const model=helmetModel(get('HeadWear'));
    if(model&&!locked.has('FaceMask')&&!facemaskAllowedForPositions(get('FaceMask'),model.id,[position])){
      const candidates=new Set([...facemaskPoolForPosition(model.id,position),...model.masks]
        .filter(mask=>facemaskAllowedForPositions(mask,model.id,[position])&&index.has('FaceMask|'+mask)));
      const rank=mask=>closeFacemaskRank(get('FaceMask'),mask,options,candidates);
      for(const mask of [...candidates].sort((a,b)=>rank(a)-rank(b)||a.localeCompare(b)))put('FaceMask',mask);
    }
    const needsCap=!empty(get('HelmetAccessory'))||/^GuardianCap_GuardianXT/.test(get('GuardianCap')??''),needsMouth=isHangingMouthpiece(get('MouthWear'));
    const helmets=library.items.filter(i=>i.slot==='HeadWear'&&helmetModel(i.asset));
    const matchesMask=i=>facemaskAllowedForPositions(get('FaceMask'),i.asset,[position]);
    const fits=i=>(!locked.has('FaceMask')||matchesMask(i))&&(!needsCap||helmetModel(i.asset).guardianCap)&&(!needsMouth||helmetModel(i.asset).hangingMouthpiece);
    const helmet=helmets.find(i=>fits(i)&&matchesMask(i))??helmets.find(fits);if(helmet)put('HeadWear',helmet.asset);
  }
  const seen=new Set();return actions.filter(a=>{const key=a.slot+'|'+a.asset;if(seen.has(key))return false;seen.add(key);return true;}).map(({slot,asset})=>{
    const result=clone(elements),old=itemAt(result,slot,resolution);
    if(old)old.itemAssetName=asset;else result.push({slotType:slot,itemAssetName:asset});return result;
  });
}
const slotDiff=(before,after,resolution)=>[...new Set([...before,...after].map(e=>resolveMapperSlot(e,resolution)).filter(Boolean))].filter(slot=>!isDeepStrictEqual(itemAt(before,slot,resolution)??null,itemAt(after,slot,resolution)??null));
function sameRequest(actual,expected){
  if(!actual||!expected)return actual===expected||empty(actual?.itemAssetName)&&empty(expected?.itemAssetName);
  return isDeepStrictEqual(actual,expected);
}
function fitEdit(start,solved,slot,loadout,resolution,automaticFitReason){
  return {rule:null,loadout,slot,before:clone(itemAt(start,slot,resolution)??null),
    after:clone(itemAt(solved,slot,resolution)??null),compatibilityFix:true,
    ...(automaticFitReason?{automaticFitReason}:{})};
}

function proposeAutomaticFit(player,library){
  const resolution=library.resolution??{},options=equipmentModContext(library.mods);
  const original=JSON.parse(player.rawData),raw=JSON.parse(player.newRawData),extras=[];
  for(const loadout of new Set(player.edits.map(edit=>edit.loadout))){
    const start=raw.loadouts[loadout].loadoutElements;
    const before=mapperElements(original.loadouts[loadout]?.loadoutElements??[],resolution);
    const mapped=mapperElements(start,resolution);
    const slots=player.edits.filter(edit=>edit.loadout===loadout).map(edit=>edit.slot);
    const locks=(player.requestedSlots??[]).filter(claim=>claim.loadout===loadout);
    const locked=new Set(locks.map(claim=>claim.slot));
    const issue=mapperCompatibilityIssue(mapped,slots,player,before,options,[...locked]);
    if(!issue)continue;
    if(issue.blocking||issue.editOrSkip)return null;
    const helmet=issue.requiresVerifiedFix&&slots.includes('HeadWear');
    const visor=issue.reason===AXIOM_VISOR_REASON&&empty(itemAt(mapped,'Visor',resolution)?.itemAssetName);
    if(!helmet&&!visor)return null;
    const slot=helmet?'FaceMask':'Visor';
    const neighbors=safeNeighbors(start,locked,library,issue.reason,player.position,options)
      .filter(candidate=>slotDiff(start,candidate,resolution)[0]===slot)
      .map(candidate=>({candidate,elements:mapperElements(candidate,resolution)}));
    const asset=elements=>itemAt(elements,slot,resolution)?.itemAssetName;
    const available=new Set(neighbors.map(({elements})=>asset(elements)));
    const verified=neighbors.filter(({elements})=>
      locks.every(claim=>sameRequest(itemAt(elements,claim.slot,resolution)??null,claim.element))&&
      !mapperCompatibilityIssue(elements,[...slots,slot],player,before,options,[...locked]))
      .map(entry=>({...entry,rank:helmet?closeFacemaskRank(asset(mapped),asset(entry.elements),options,available):0}))
      .filter(entry=>Number.isFinite(entry.rank));
    verified.sort((a,b)=>a.rank-b.rank||asset(a.elements).localeCompare(asset(b.elements)));
    const best=verified[0];
    if(!best)return null;
    const tied=verified.filter(entry=>entry.rank===best.rank);
    if(helmet&&tied.some(entry=>facemaskStyle(asset(entry.elements),options)!==facemaskStyle(asset(best.elements),options)))return null;
    const reason=helmet?`Facemask changed to fit the ${mapperItemPresentation(library,'HeadWear',itemAt(mapped,'HeadWear',resolution)?.itemAssetName).name}.`
      :'Clear Oakley visor added for the barless Axiom facemask.';
    extras.push(fitEdit(start,best.candidate,slot,loadout,resolution,reason));
    raw.loadouts[loadout].loadoutElements=best.candidate;
  }
  if(!extras.length||new Set(extras.map(edit=>edit.slot)).size!==1)return null;
  return {...player,newRawData:JSON.stringify(raw),edits:[...player.edits,...extras]};
}

export function includeAutomaticMapperFits(preview,library,progress=()=>{}){
  const warnings=new Map(preview.compatibilityWarnings.map(warning=>[warning.row,warning]));
  const fixed=new Set();
  let done=0;
  const changes=preview.changes.map(player=>{
    const warning=warnings.get(player.row);
    if(!warning||warning.editOrSkip||(!warning.requiredFit&&!warning.requiresVerifiedFix))return player;
    progress(++done,warnings.size);
    const fit=proposeAutomaticFit(player,library);
    if(fit)fixed.add(player.row);
    return fit??player;
  });
  return {...preview,changes,compatibilityWarnings:preview.compatibilityWarnings.filter(warning=>!fixed.has(warning.row))};
}

export function proposeMapperFix(player,library){
  const resolution=library.resolution??{},options=equipmentModContext(library.mods),original=JSON.parse(player.rawData),raw=JSON.parse(player.newRawData),requested=player.requestedSlots??player.edits.map(e=>({loadout:e.loadout,slot:e.slot,element:e.after})),extras=[];
  for(const loadout of new Set(player.edits.map(e=>e.loadout))){
    const start=raw.loadouts[loadout]?.loadoutElements,before=original.loadouts[loadout]?.loadoutElements??[];
    if(!Array.isArray(start))return {available:false,reason:'This outfit cannot be safely adjusted.'};
    const beforeElements=mapperElements(before,resolution);
    const baseSlots=player.edits.filter(e=>e.loadout===loadout).map(e=>e.slot);
    const mayNeedBraceFix=isCutoffPants(itemAt(start,'OuterPants',resolution)?.itemAssetName)&&
      baseSlots.some(slot=>slot==='OuterPants'||KNEE_BRACE_SLOTS.includes(slot));
    let initial=start,braceFixes=[];
    if(mayNeedBraceFix&&introducedMapperConflicts(mapperElements(start,resolution),beforeElements,player.position,options).includes(CUTOFF_KNEE_BRACE_CONFLICT)){
      initial=clone(start);
      braceFixes=removeCutoffKneeBraces(initial);
    }
    const locks=requested.filter(r=>r.loadout===loadout);
    if(braceFixes.some(fix=>locks.some(claim=>claim.slot===fix.slot))){
      return {available:false,reason:'The cutoff outfit would remove a knee brace assigned by your rule.'};
    }
    const locked=new Set(locks.map(r=>r.slot));
    if(braceFixes.length)locked.add('OuterPants');
    const lockedSlots=[...locked];
    const queue=[initial],seen=new Set([mapperDigest(initial)]);let solved,lastIssue;
    for(let cursor=0;cursor<queue.length&&cursor<96;cursor++){
      const candidate=queue[cursor];
      if(!locks.every(r=>sameRequest(itemAt(mapperElements(candidate,resolution),r.slot,resolution)??null,r.element)))return {available:false,reason:'The requested item cannot be preserved safely.'};
      const issue=mapperCompatibilityIssue(mapperElements(candidate,resolution),[...new Set([...baseSlots,...slotDiff(start,candidate,resolution)])],player,beforeElements,options,lockedSlots);
      if(!issue){solved=candidate;break;}if(issue.editOrSkip)return {available:false,reason:issue.reason};
      if(issue.blocking)continue;
      lastIssue=issue;
      for(const next of safeNeighbors(candidate,locked,library,issue.reason??issue,player.position,options)){
        const key=mapperDigest(next);if(!seen.has(key)&&queue.length<192){seen.add(key);queue.push(next);}
      }
    }
    if(!solved)return {
      available:false,
      reason:lastIssue?.requiresVerifiedFix
        ?'The supported catalog has no verified facemask for this helmet and position.'
        :'The available outfit adjustments cannot preserve every requested item.',
      detail:lastIssue?.reason??lastIssue??''
    };
    for(const slot of slotDiff(start,solved,resolution))extras.push(fitEdit(start,solved,slot,loadout,resolution));
    raw.loadouts[loadout].loadoutElements=solved;
  }
  return {available:true,newRawData:JSON.stringify(raw),edits:extras};
}
// Presentation identity ignores outfit positions and repeated edits. The exact
// per-player/loadout edits remain in fixes and are the only data used to apply
// a review choice. Different visible slots/items and unavailable fixes stay distinct.
function visibleFixChanges(edits,library){
  const changes=new Map();
  for(const edit of edits){
    const before=mapperItemPresentation(library,edit.slot,edit.before?.itemAssetName);
    const after=mapperItemPresentation(library,edit.slot,edit.after?.itemAssetName);
    const change={slot:edit.slot,before:before.name,after:after.name,beforeSource:before.source,afterSource:after.source};
    changes.set(JSON.stringify([change.slot,before,after]),change);
  }
  return [...changes].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,change])=>change);
}
export function createMapperReviewSource(preview,library,progress=()=>{}){
  const groups=new Map(),variants=new Map(),fixes=new Map(),players=new Map(preview.changes.map(p=>[p.row,p]));
  let completed=0;
  for(const warning of preview.compatibilityWarnings){
    progress(++completed,preview.compatibilityWarnings.length);
    const player=players.get(warning.row);if(!player)continue;
    const fix=warning.brandOverride ? {available:false,reason:'Choose Use Requested Brand to keep these items.'} :
      warning.editOrSkip ? {available:false,reason:'The requested items cannot be kept together.'} : proposeMapperFix(player,library);
    fixes.set(player.row,fix);
    const mustResolve=warning.requiresVerifiedFix||warning.requiredFit||warning.editOrSkip||!fix.available;
    const id=mapperDigest(['mapper-conflict',Boolean(mustResolve),warning.reason,...(warning.brandOverride ? [warning.brandOverride] : [])]).slice(0,20);
    if(!groups.has(id))groups.set(id,{id,reason:warning.reason,requiresVerifiedFix:Boolean(mustResolve),players:[],variants:[],...(warning.brandOverride ? {brandOverride:warning.brandOverride} : {})});
    const group=groups.get(id);
    const changes=visibleFixChanges(fix.edits??[],library),variantId=mapperDigest([fix.available,changes,fix.reason]).slice(0,20);
    let variant=variants.get(id+'|'+variantId);if(!variant){variant={id:variantId,available:fix.available,reason:fix.reason??'',changes,count:0};group.variants.push(variant);variants.set(id+'|'+variantId,variant);}variant.count++;
    const ruleIndexes=[...new Set((player.requestedSlots??player.edits).map(edit=>edit.rule).filter(Number.isInteger))].map(number=>number-1);
    group.players.push({row:player.row,player:player.player,team:player.team,position:player.position,variantId,ruleIndexes});
  }
  return {preview:clone(preview),groups:[...groups.values()],fixes,readyPlayers:preview.changes.length-fixes.size};
}
export function normalizeMapperReviewChoices(source,value={}){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Choose a conflict-review action for each group or player.');
  const knownGroups=new Set(source.groups.map(g=>g.id)),knownPlayers=new Set(source.groups.flatMap(g=>g.players.map(p=>String(p.row))));
  const result={groups:{},players:{}};
  for(const [key,known]of [['groups',knownGroups],['players',knownPlayers]]){
    const input=value[key]??{};if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length>30000)throw Error('Invalid conflict-review choices.');
    for(const [id,action]of Object.entries(input)){if(!known.has(id)||!choices.has(action))throw Error('The conflict-review choices no longer match this preview.');result[key][id]=action;}
  }
  for (const group of source.groups) {
    if (!group.brandOverride && group.players.some(player=>(result.players[player.row]??result.groups[group.id])==='brand')) {
      throw Error('Use Requested Brand is available only when team brand is the only mismatch.');
    }
  }
  for(const group of source.groups.filter(group=>group.requiresVerifiedFix)){
    if(group.players.some(player=>(result.players[player.row]??result.groups[group.id])==='anyway'))throw Error('This equipment change needs a verified fit. Use the proposed fix if available, skip the player, or edit the rule.');
  }
  return result;
}
export function applyMapperReviewChoices(source,value){
  const decisions=normalizeMapperReviewChoices(source,value),preview=clone(source.preview),actions=new Map(),summary={fixed:0,skipped:0,anyway:0};
  for(const group of source.groups)for(const p of group.players){
    const action=decisions.players[p.row]??decisions.groups[group.id];
    if(!action)throw Error(`Choose how to handle the equipment conflict for ${p.player}.`);
    if(action==='fix'&&!source.fixes.get(p.row)?.available)throw Error(`${p.player} has no verified fix that preserves the requested items. Skip this player or edit the rule.`);
    actions.set(p.row,action);const countKey=({fix:'fixed',skip:'skipped',anyway:'anyway',brand:'brand'})[action];summary[countKey]=(summary[countKey]??0)+1;
  }
  preview.changes=preview.changes.flatMap(player=>{
    const action=actions.get(player.row);if(action==='skip')return [];
    if(action==='fix'){const fix=source.fixes.get(player.row);return [{...player,newRawData:fix.newRawData,edits:[...player.edits,...clone(fix.edits)],conflictDecision:action}];}
    return [{...player,...(action?{conflictDecision:action}:{})}];
  });
  const brandOverrides = new Map(preview.compatibilityWarnings.filter(w=>actions.get(w.row)==='brand').map(w=>[w.row,w.brandOverride]));
  for (const player of preview.changes) if (brandOverrides.has(player.row)) player.brandOverride = brandOverrides.get(player.row);
  preview.compatibilityWarnings=preview.compatibilityWarnings.filter(w=>actions.get(w.row)==='anyway');
  preview.impact={...preview.impact,changing:preview.changes.length,unchanged:preview.impact.unchanged+summary.skipped,unchangedReasons:[...preview.impact.unchangedReasons,...(summary.skipped?[{reason:'Skipped during conflict review',players:summary.skipped}]:[])]};
  return {preview,decisions,summary,actions};
}
