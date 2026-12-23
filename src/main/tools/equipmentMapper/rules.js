import MapperEditor from '../../../shared/mapperEditor.cjs';
import {mapperDigest,mapperElements,mapperContext,mapperRuleLoadouts,mapperTattooItem} from './library.js';
import {equipmentSemantics,equipmentAssetIdentity} from '../equipment/catalog.js';
import {BRAND_SLOTS,isBrandCompatibleItem} from '../equipment/core/brandCompatibility.js';
import {cleatCatalogItem,SHOE_MODEL_SLOTS} from '../equipment/cleatCatalog.js';
import {cleatEligible} from '../equipment/core/cleatPolicy.js';
export const pairedMapperSlot=MapperEditor.pairedSlot;
export function handMatches(player,rule){
  if(!rule.qbHand)return true;
  const hand=String(player.handedness).toLowerCase();
  if(player.position!=='QB'||!['left','right'].includes(hand))return false;
  const left=(hand==='left')===(rule.qbHand==='dominant');
  return rule.handSlot?.startsWith(left?'Left':'Right');
}
export function expandMapperRules(rules,items){
  return rules.flatMap((rule,index)=>{
    const replacement=items.get(rule.replacementId),source=items.get(rule.sourceId),pair=rule.pairSides===true;
    const base={...rule,reportRule:index+1,pairSides:false};
    const additions=(rule.action==='copy'?rule.additionalAssignments??[]:[]).map(replacementId=>({...base,replacementId}));
    if(!pair)return [base,...additions];
    const slot=pairedMapperSlot(replacement?.slot),partner=items.get(rule.replacementPairId),sourcePartner=items.get(rule.sourcePairId);
    if(!slot||!partner||partner.slot!==slot||partner.copyable===false)throw new Error('Select the other side of the replacement pair, or turn off paired copying.');
    if(rule.action==='replace'&&(!sourcePartner||sourcePartner.copyable===false||sourcePartner.slot!==pairedMapperSlot(source?.slot)||sourcePartner.slot!==partner.slot))throw new Error('Select the other side of the existing item pair. Each side must stay in its own slot.');
    return [{...base,handSlot:replacement.slot},{...base,handSlot:partner.slot,replacementId:partner.id,sourceId:sourcePartner?.id},...additions];
  });
}
export function mapperMatches(elements,source,rule,resolution,sameColorFamily){
  if(!source)return [];
  const identity=asset=>equipmentAssetIdentity(asset,source.slot);
  if(source.emptySelection||source.catalog&&MapperEditor.empty(source)){
    const entries=elements.filter(element=>element?.slotType===source.slot);
    return entries.every(element=>MapperEditor.emptyAsset(element.itemAssetName,source.slot))?[source.slot]:[];
  }
  if(source.categorySelection)return elements.filter(element=>element?.slotType===source.slot&&source.memberAssets.some(asset=>identity(asset)===identity(element.itemAssetName))).map(element=>element.slotType);
  if(MapperEditor.nonePlaceholder(source.asset)&&!elements.some(element=>element.slotType===source.slot)){
    const implicit={slotType:source.slot,itemAssetName:source.asset};
    if(rule.matchMode!=='exact'||mapperDigest({element:implicit,context:mapperContext(elements,source.slot,resolution)})===source.id)return [source.slot];
  }
  return elements.filter(element=>element?.slotType===source.slot&&(rule.matchMode==='exact'&&!source.catalog?mapperDigest({element,context:mapperContext(elements,element.slotType,resolution)})===source.id:identity(element.itemAssetName)===identity(source.asset)||rule.matchMode==='item'&&sameColorFamily(element.itemAssetName,source.asset))).map(element=>element.slotType);
}

export function validateMapperSelections(rule,parts,items) {
  for(const {id} of MapperEditor.conditions(rule)){
    if(!items.has(id)||items.get(id).copyable===false)throw Error('A Wearing Item filter is unavailable in the selected equipment catalog. Check your mods and reselect the item.');
  }
  const claimed=new Set(),layers=new Set();
  for(const part of parts){
    const replacement=items.get(part.replacementId),source=items.get(part.sourceId);
    if(!replacement||part.action==='replace'&&!source)throw Error('An item in this mapping is unavailable in the selected equipment catalog. Check your mods and reselect items from older saved rules.');
    if(replacement.assignmentIssue)throw Error(replacement.assignmentIssue);
    if(replacement.copyable===false||part.action==='replace'&&source.copyable===false)throw Error('This item is browse-only because its equipment slot or player layer cannot be verified.');
    if(part.action==='replace'&&source.slot!==replacement.slot)throw Error('Source and replacement must use the same exact equipment slot. Left and right slots cannot be interchanged.');
    if(replacement.emptySelection&&!MapperEditor.removalAllowed(replacement.slot))throw Error(MapperEditor.removalRestriction);
    if(!rule.additionalAssignments?.length)continue;
    layers.add(mapperTattooItem(replacement)?'tattoo':'outfit');
    for(const slot of new Set([replacement.slot,...(replacement.linkedLegs?['RightLegTattoo']:[]),...Object.keys(replacement.context??{}),...(replacement.emptySelection&&replacement.slot==='WaistWear'?['WaistWearOverride']:[])])){
      if(claimed.has(slot))throw Error(`Choose one assignment for ${slot.replace(/([a-z])([A-Z])/g,'$1 $2')} in this rule.`);
      claimed.add(slot);
    }
  }
  if(layers.size>1)throw Error('Tattoos apply to every outfit. Put tattoo assignments in a separate rule.');
}

function matchingLoadouts(raw,part,items,resolution,sameColorFamily){
  return mapperRuleLoadouts(raw,items.get(part.action==='copy'?part.replacementId:part.sourceId)).filter(loadout=>
    mapperWearingMatches(raw,loadout,part,items,resolution,sameColorFamily)&&
    (part.action==='copy'||mapperMatches(mapperElements(loadout.loadoutElements,resolution),items.get(part.sourceId),part,resolution,sameColorFamily).length));
}

export function mapperRuleMatches(raw,parts,items,resolution,sameColorFamily){
  const matches=part=>matchingLoadouts(raw,part,items,resolution,sameColorFamily).length>0;
  return parts[0].additionalAssignments?.length ? parts.every(matches) : parts.some(matches);
}

// Allocate one catalog item per selected player, then reuse it for every outfit.
// Stable shuffled rounds keep each eligible item's count within one of its peers.
export function mapperCategoryAssignments(players,rules,items,selections,resolution,sameColorFamily,context){
  const assignments=new Map();
  for(const rule of rules){
    const pool=items.get(rule.replacementId);if(!pool?.categorySelection)continue;
    const groups=new Map(),picks=new Map();assignments.set(rule,picks);
    for(const player of players){
      if(!handMatches(player,rule)||!selections.get(rule.reportRule).has(player.row))continue;
      let raw;try{raw=JSON.parse(player.rawData);}catch{continue;}
      const loadout=matchingLoadouts(raw,rule,items,resolution,sameColorFamily)[0];
      if(!loadout)continue;
      const current=mapperElements(loadout.loadoutElements??[],resolution).find(e=>e.slotType===pool.slot),colors=equipmentSemantics(current?.itemAssetName,context)?.colors??[];
      const eligible=pool.memberIds.map(id=>items.get(id)).filter(item=>item&&!item.assignmentIssue&&
        (!BRAND_SLOTS.has(pool.slot)||isBrandCompatibleItem(pool.slot,item.asset,player.branding,context))&&
        (!SHOE_MODEL_SLOTS.includes(pool.slot)||cleatEligible(cleatCatalogItem(item.asset,context),player))&&
        (!rule.preserveColor||!colors.length||JSON.stringify(item.colors)===JSON.stringify(colors)));
      if(!eligible.length){picks.set(player.row,null);continue;}
      const key=JSON.stringify(eligible.map(i=>i.asset).sort());
      if(!groups.has(key))groups.set(key,{eligible,players:[]});groups.get(key).players.push(player);
    }
    const source=items.get(rule.sourceId),seed=[rule.reportRule,pool.category,source?.categorySelection?source.category:source?.asset??'',rule.frequency??rule.replacementCap??100];
    for(const {eligible,players:group}of groups.values()){
      const order=eligible.map(item=>({item,key:mapperDigest([...seed,item.asset])})).sort((a,b)=>a.key.localeCompare(b.key)),ordered=group.map(player=>({player,key:mapperDigest([...seed,player.row,player.player])})).sort((a,b)=>a.key.localeCompare(b.key));
      ordered.forEach(({player},index)=>picks.set(player.row,order[index%order.length].item));
    }
  }
  return assignments;
}
export function mapperRuleCaps(players,rules,items,resolution,inScope,sameColorFamily,canChange=()=>true){
  const selections=new Map(),matches=new Map(),allocations=[];
  for(const number of new Set(rules.map(rule=>rule.reportRule))){
    const parts=rules.filter(rule=>rule.reportRule===number),rule=parts[0],frequency=rule.frequency,cap=frequency??rule.replacementCap??100,teams=new Map();
    if(rule.fillToFrequency!==undefined&&typeof rule.fillToFrequency!=='boolean')throw Error('Fill to Frequency must be on or off.');
    if(!Number.isInteger(cap)||cap<0||cap>100)throw new Error('Replacement caps must be whole percentages from 0 to 100.');
    for(const player of players){
      const scoped=parts.filter(part=>inScope(player,part));
      if(!scoped.length)continue;
      let raw;try{raw=JSON.parse(player.rawData);if(!Array.isArray(raw?.loadouts))throw new Error();}catch{if(cap>0&&cap<100)throw new Error(`Cannot evaluate a replacement cap because ${player.player}'s equipment is unreadable. The save was not changed.`);continue;}
      const matched=mapperRuleMatches(raw,scoped,items,resolution,sameColorFamily);
      if(!matched)continue;
      const teamKey=Number.isInteger(player.teamIndex)?player.teamIndex:player.team;if(!teams.has(teamKey))teams.set(teamKey,{name:player.team,index:player.teamIndex,candidates:[]});teams.get(teamKey).candidates.push(player);
    }
    const selected=new Set(frequency===undefined&&cap===100&&!MapperEditor.conditions(rule).length&&!rule.additionalAssignments?.length?players.filter(player=>parts.some(part=>inScope(player,part))).map(player=>player.row):[]);
    const key=JSON.stringify(parts.map(part=>[part.action,part.sourceId,part.replacementId,part.matchMode]));
    for(const team of teams.values()){
      team.quota=team.candidates.length*cap;
      team.ranked=team.candidates.map(player=>({player,key:mapperDigest([key,team.name,player.row,player.player])})).sort((a,b)=>a.key.localeCompare(b.key));
      const selectable=frequency>0&&frequency<100?team.ranked.filter(item=>canChange(item.player,parts)):team.ranked;
      team.eligible=frequency===undefined||rule.fillToFrequency?selectable:selectable.filter(item=>
        parseInt(mapperDigest(['chance',key,team.name,item.player.row]).slice(0,12),16)/0x1000000000000<cap/100);
      team.limit=Math.floor(team.quota/100);
    }
    if(frequency!==undefined){
      let remaining=Math.round([...teams.values()].reduce((sum,team)=>sum+team.quota,0)/100);
      for(const team of teams.values()){
        team.limit=Math.min(team.eligible.length,team.limit);
        remaining-=team.limit;
      }
      const claims=[...teams.values()].filter(team=>team.limit<Math.ceil(team.quota/100)&&team.limit<team.eligible.length)
        .map(team=>({team,priority:team.quota-team.limit*100,tie:mapperDigest([key,team.name,team.index])}))
        .sort((a,b)=>b.priority-a.priority||a.tie.localeCompare(b.tie));
      for(const {team} of claims.slice(0,remaining))team.limit++;
    }
    for(const {name:team,index:teamIndex,candidates,eligible,limit}of teams.values()){
      const picks=eligible.slice(0,limit);
      for(const item of picks)selected.add(item.player.row);
      allocations.push({rule:number,team,teamIndex,percentage:cap,fillToFrequency:rule.fillToFrequency===true,matchedPlayers:candidates.length,selectedPlayers:picks.length,limit});
    }
    matches.set(number,new Set([...teams.values()].flatMap(team=>team.candidates.map(player=>player.row))));
    selections.set(number,selected);
  }
  return {selections,matches,allocations};
}

export function countMapperAllocationChanges(allocations,changes){
  const key=(rule,team,index)=>JSON.stringify([rule,Number.isInteger(index)?index:team]);
  const counts=new Map();
  for(const player of changes)for(const number of new Set(player.edits.map(edit=>edit.rule).filter(Number.isInteger))){
    const bucket=key(number,player.team,player.teamIndex);
    counts.set(bucket,(counts.get(bucket)??0)+1);
  }
  for(const row of allocations)row.changedPlayers=counts.get(key(row.rule,row.team,row.teamIndex))??0;
}

// Gear conditions must match the outfit being edited. Body tattoos live in a
// shared Base layer, so a tattoo condition applies to the player's outfits.
export function mapperWearingMatches(raw,loadout,rule,items,resolution,sameColorFamily){
  const conditions=MapperEditor.conditions(rule);
  if(!conditions.length)return true;
  const matches=(candidate,item,matchMode)=>candidate&&mapperMatches(mapperElements(candidate.loadoutElements??[],resolution),item,{matchMode},resolution,sameColorFamily).length>0;
  function matchesOutfit(candidate) {
    const matchesCondition = ({id,matchMode,negated}) => {
      const item = items.get(id);
      if (!item || !candidate && !mapperTattooItem(item)) return false;
      const wearing = mapperTattooItem(item)
        ? mapperRuleLoadouts(raw,item).some(layer => matches(layer,item,matchMode))
        : matches(candidate,item,matchMode);
      return negated ? !wearing : wearing;
    };
    return rule.wearingOperator === 'any' ? conditions.some(matchesCondition) : conditions.every(matchesCondition);
  }
  if(loadout?.loadoutCategory==='Base'&&loadout?.loadoutType!=='PlayerOnField'){
    if(conditions.every(({id})=>mapperTattooItem(items.get(id))))return matchesOutfit(null);
    const outfits=mapperRuleLoadouts(raw,null);
    return outfits.length ? outfits.some(matchesOutfit) : matchesOutfit(null);
  }
  return matchesOutfit(loadout);
}
