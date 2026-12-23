import {isDeepStrictEqual} from 'node:util';
import MapperEditor from '../../../shared/mapperEditor.cjs';
import {equipmentItem,equipmentDisplayName,equipmentSemantics,itemBrand,normalBrand,equipmentColorVariant,equipmentModContext} from '../equipment/catalog.js';
import {introducedMapperConflicts} from './compatibilityFacts.js';
import {inferAccessoryColor} from '../equipment/core/accessoryColors.js';
import {BRAND_SLOTS,isBrandCompatibleItem} from '../equipment/core/brandCompatibility.js';
import { doubleSleeveColors } from '../equipment/doubleSleeves.js';
import {ACE_LEG_TATTOO_SLOTS,aceColorFamily,isAceLegTattoo} from '../equipment/aceInventory.js';
import {isRecolorableTowel,sameTowelStyle,towelTheme} from '../equipment/towelColors.js';
import {mapperLibrary,mapperBrandLabel,mapperDigest as digest,resolveMapperSlot,mapperElements,mapperContext,mapperRuleLoadouts,mapperTattooItem} from './library.js';
export {mapperLibrary} from './library.js';
import {handMatches,countMapperAllocationChanges,expandMapperRules,mapperMatches,mapperRuleCaps,mapperWearingMatches,mapperCategoryAssignments,validateMapperSelections} from './rules.js';
import {AXIOM_VISOR_REASON,conflictingFacemask,facemaskFitsHelmet,facemaskPositionAllowed,helmetModel,OAKLEY_CLEAR_VISOR,requiresAxiomVisor} from '../equipment/core/helmets.js';
const clone=value=>structuredClone(value);
const active=asset=>asset&&!/(?:^|_)none$/i.test(asset)&&asset!=='FaceGear_BalaclavaNone';
const itemAt=(elements,slot)=>elements.find(item=>item?.slotType===slot);
const scopeIndexes=new WeakMap();
const inScope=(player,rule)=>{
  if(!handMatches(player,rule))return false;
  if(!scopeIndexes.has(rule))scopeIndexes.set(rule,{teams:new Set(rule.teams??[]),positions:new Set(rule.positions??[]),rows:new Set((rule.playerRows??[]).map(Number))});const s=scopeIndexes.get(rule);return(!s.teams.size||s.teams.has(player.team))&&(!s.positions.size||s.positions.has(player.position))&&(!s.rows.size||s.rows.has(player.row));};

function compatible(elements,changedSlots,player,originalElements,options={},requestedSlots=changedSlots){
  const get=slot=>itemAt(elements,slot)?.itemAssetName;
  for(const slot of changedSlots){
    if(!slot.endsWith('Override')&&!MapperEditor.removalAllowed(slot)&&!active(get(slot)))return {blocking:true,reason:MapperEditor.removalRestriction};
    const element=itemAt(elements,slot);if(!element)continue;
    const retired=MapperEditor.retiredItemMessage(element.itemAssetName);if(retired)return {blocking:true,reason:retired};
    const item=equipmentItem(element.itemAssetName,options);
    if(item&&!item.slots.includes(slot.replace(/Override$/,'')))return {blocking:true,reason:`${equipmentDisplayName(element.itemAssetName,options)} does not fit ${slot}.`};
  }
  if(changedSlots.some(slot=>['HeadWear','FaceMask','Visor'].includes(slot))){
    const mask=get('FaceMask'), helmet=get('HeadWear');
    if(changedSlots.some(slot=>slot==='HeadWear'||slot==='FaceMask')){
      if(changedSlots.includes('HeadWear')&&!requestedSlots.includes('FaceMask')&&helmetModel(helmet)){
        const target=equipmentDisplayName(helmet,options);
        if(!facemaskFitsHelmet(mask,helmet))return {requiresVerifiedFix:true,reason:active(mask)
          ?`The equipped ${equipmentDisplayName(mask,options)} has no verified fit with ${target}. This helmet change needs a compatible facemask.`
          :`${target} needs a compatible facemask. This outfit has no equipped facemask.`};
        if(!facemaskPositionAllowed(mask,[player.position]))return {requiresVerifiedFix:true,reason:`The equipped ${equipmentDisplayName(mask,options)} is limited to offensive linemen. This helmet change needs a facemask allowed for this player’s position.`};
      }
      const explicitPair=requestedSlots.includes('HeadWear')&&requestedSlots.includes('FaceMask');
      const blockedPair=reason=>explicitPair?{editOrSkip:true,reason}:{blocking:true,reason};
      if(!facemaskPositionAllowed(mask,[player.position]))return blockedPair('Cage facemasks can only be assigned to offensive linemen.');
      if(conflictingFacemask(mask,helmet))return blockedPair(`${equipmentDisplayName(mask,options)} does not fit ${equipmentDisplayName(helmet,options)}. Choose a matching helmet and facemask.`);
    }
    if(requiresAxiomVisor(helmet,mask)&&get('Visor')!==OAKLEY_CLEAR_VISOR){
      return requestedSlots.includes('Visor')?{editOrSkip:true,reason:AXIOM_VISOR_REASON}:{requiredFit:true,reason:AXIOM_VISOR_REASON};
    }
  }
  const mismatches = changedSlots.flatMap(slot => {
    const asset = get(slot);
    if (!BRAND_SLOTS.has(slot) || !active(asset) || isBrandCompatibleItem(slot,asset,player.branding,options)) return [];
    return [{slot,asset,item:equipmentDisplayName(asset,options),brand:itemBrand(equipmentItem(asset,options))}];
  });
  const introduced=introducedMapperConflicts(elements,originalElements,player.position,options);
  if(introduced.length)return mismatches.length ? {editOrSkip:true,reason:introduced[0]} : introduced[0];
  if (!mismatches.length) return null;
  const team = normalBrand(player.branding);
  if (!['nike','jordan','adidas','underarmour','newbalance'].includes(team) || mismatches.some(item =>
      !item.brand || item.brand === 'generic' || !requestedSlots.includes(item.slot) || !isBrandCompatibleItem(item.slot,item.asset,item.brand,options))) {
    return {editOrSkip:true,reason:'The requested gear or the team apparel brand could not be verified.'};
  }
  const teamBrand = mapperBrandLabel(team);
  const names = [...new Set(mismatches.map(item => item.item))].join(' and ');
  return {reason:`Team brand mismatch for ${teamBrand} · ${names}.`,brandOverride:{teamBrand,items:mismatches}};
}

export function normalizeMapperRules(value){
  if(!Array.isArray(value)||!value.length||value.length>100)throw new Error('Queue between 1 and 100 equipment mappings.');
  return value.map((rule,index)=>{
    const retired=rule&&MapperEditor.retiredRuleMessage(rule);if(retired)throw Error(`Mapping ${index+1}: ${retired}`);
    if(!rule||!['replace','copy'].includes(rule.action)||typeof rule.replacementId!=='string'||(rule.action==='replace'&&typeof rule.sourceId!=='string'))throw new Error(`Mapping ${index+1} needs a source and replacement item.`);
    if(!['exact','asset','item'].includes(rule.matchMode??'exact'))throw new Error('Choose Exact Configuration or Item Only matching.');
    if(rule.scope!==undefined&&!['all','selected'].includes(rule.scope))throw new Error('Choose All Matching Players or Selected Targets.');
    for(const key of ['teams','positions','playerRows'])if(rule[key]!==undefined&&(!Array.isArray(rule[key])||rule[key].length>30000||rule[key].some(value=>typeof value!=='string'&&!(key==='playerRows'&&Number.isInteger(value)))))throw new Error('Invalid equipment targeting filters.');
    if((rule.action==='copy'||rule.scope==='selected')&&rule.scope!=='all'&&!rule.playerRows?.length&&!rule.teams?.length&&!rule.positions?.length&&!MapperEditor.conditions(rule).length)throw new Error('Choose targets, or explicitly select All Players.');
    if(rule.pairSides!==undefined&&typeof rule.pairSides!=='boolean')throw new Error('Choose whether to copy one side or a pair.');
    if(rule.wearingItemId!==undefined&&(typeof rule.wearingItemId!=='string'||!rule.wearingItemId))throw new Error('Choose a Wearing Item from the equipment catalog.');
    if(rule.wearingMatchMode!==undefined&&!['asset','item'].includes(rule.wearingMatchMode))throw new Error('Choose selected color or all colors for Wearing Item.');
    if(rule.wearingConditions!==undefined&&(!Array.isArray(rule.wearingConditions)||rule.wearingConditions.length>13||
      rule.wearingConditions.some(item=>!item||typeof item.id!=='string'||!item.id||!['asset','item'].includes(item.matchMode)||
        item.negated!==undefined&&typeof item.negated!=='boolean')))throw Error('Choose valid outfit conditions.');
    if(rule.wearingOperator!==undefined&&!['all','any'].includes(rule.wearingOperator))throw Error('Choose Match All or Match Any for outfit conditions.');
    if(rule.additionalAssignments!==undefined&&(!Array.isArray(rule.additionalAssignments)||rule.additionalAssignments.length>12||
      rule.additionalAssignments.some(id=>typeof id!=='string'||!id)))throw Error('Choose valid additional assignments.');
    if(rule.colorMode!==undefined&&!['selected','current','accessory'].includes(rule.colorMode))throw Error('Choose a supported color option.');
    return {...rule,matchMode:rule.matchMode??'exact',preserveColor:rule.colorMode===undefined?rule.preserveColor===true:rule.colorMode==='current',preserveSide:true};
  });
}
export function buildMapperPreview(players,library,inputRules){
  const resolution=library.resolution??{},originalRules=normalizeMapperRules(inputRules),items=new Map(MapperEditor.withCategories(library.items).map(item=>[item.id,item])),rules=expandMapperRules(originalRules,items),changes=[],blocked=[],compatibilityWarnings=[],statistics=originalRules.map((_,index)=>({rule:index+1,matched:0,changed:0}));
  const modContext=equipmentModContext(library.mods);
  const colorsMatch=(asset,other)=>sameColorFamily(asset,other,modContext);
  const bySlotAsset=new Map(library.items.map(item=>[item.slot+'|'+item.asset,item]));
  for(const [index,rule] of originalRules.entries()){
    if(rule.qbHand&&(!['dominant','nonDominant'].includes(rule.qbHand)||!rule.pairSides||! /^(Left|Right)(Arm|Elbow|Wrist|Hand)Wear$/.test(items.get(rule.replacementId)?.slot)))throw Error('Choose paired arm gear for QB handedness.');
    validateMapperSelections(rule,rules.filter(part=>part.reportRule===index+1),items);
    for(const [key,field]of [['teams','team'],['positions','position'],['playerRows','row']])if(rule[key]?.some(value=>!players.some(player=>String(player[field])===String(value))))throw new Error('A selected team, position, or player is no longer available. Review the mapping targets.');
    if(rule.playerRows?.length&&(!Array.isArray(rule.playerIdentities)||rule.playerRows.some(row=>!rule.playerIdentities.some(identity=>Number(identity.row)===Number(row)&&players.some(player=>player.row===Number(row)&&player.player===identity.player&&player.team===identity.team)))))throw new Error('Selected player identities changed. Reselect players before using this mapping in another save.');
  }
  const ruleIndexes=new Map(rules.map((rule,index)=>[rule,index]));
  function mapPlayer(player,activeRules,categoryAssignments,staging=false){
    let raw;try{raw=JSON.parse(player.rawData);}catch{return {problem:'Target equipment cannot be read. Narrow the scope or repair the original data before mapping.'};}
    if(!Array.isArray(raw?.loadouts)){return {problem:'Target equipment has no valid loadout array.'};}
    const originalRaw=clone(raw),audits=[],touched=new Set(),failure=[],outfitWarnings=[],claims=new Map(),palettes=new Map(),playerCounts=originalRules.map(()=>({matched:0,changed:0}));
    let input=originalRaw,lastRule;
    for(const rule of activeRules){
      if(lastRule!==rule.reportRule){
        if(lastRule!==undefined)input=clone(raw);
        lastRule=rule.reportRule;
        palettes.clear();
      }
      const ruleIndex=ruleIndexes.get(rule);
      if(categoryAssignments.has(rule)&&!categoryAssignments.get(rule).has(player.row)){
        if(rule.additionalAssignments?.length)failure.push(`Mapping ${rule.reportRule}: could not assign the full bundle.`);
        continue;
      }
      const source=items.get(rule.sourceId),selection=items.get(rule.replacementId),replacement=selection.categorySelection?categoryAssignments.get(rule)?.get(player.row):selection;
      if(!replacement){failure.push(`Mapping ${rule.reportRule}: this category has no supported item for the player's team brand and current colors. Choose another category or turn off Keep Current Colors.`);continue;}
      if(player.tattoosProtected&&(mapperTattooItem(source)||mapperTattooItem(replacement))){
        if(rule.additionalAssignments?.length)failure.push(`Mapping ${rule.reportRule}: Real CFB Player Tattoos protects part of this outfit bundle.`);
        continue;
      }
      const applicable=mapperRuleLoadouts(raw,replacement,!MapperEditor.empty(replacement)).filter(loadout=>raw.loadouts.includes(loadout));
      if(mapperTattooItem(replacement)&&applicable.length>1){failure.push('Multiple tattoo layers cannot be safely mapped.');continue;}
      for(const loadout of applicable){
        const loadoutIndex=raw.loadouts.indexOf(loadout);
        if(!mapperWearingMatches(input,input.loadouts[loadoutIndex]??loadout,rule,items,resolution,colorsMatch))continue;
        const elements=loadout.loadoutElements;
        if(elements.some(element=>!element||typeof element!=='object')){failure.push('Target equipment contains malformed slot entries.');continue;}
        // Both halves of a paired rule see the same input.
        const resolved=mapperElements(input.loadouts[loadoutIndex]?.loadoutElements??[],resolution);
        const matches=rule.action==='copy'?[replacement.slot]:mapperMatches(resolved,source,rule,resolution,colorsMatch);
        for(const matchedSlot of matches){
          playerCounts[rule.reportRule-1].matched++;
          const slot=matchedSlot;
          if(matchedSlot!==replacement.slot){failure.push(`Mapping ${ruleIndex+1}: source and target must use the same equipment slot.`);continue;}
          if(elements.filter(element=>resolveMapperSlot(element,resolution)===slot).length>1){failure.push(`Duplicate ${slot} entries cannot be safely mapped.`);continue;}
          let chosen=replacement,colorNote;const before=elements.find(element=>resolveMapperSlot(element,resolution)===matchedSlot),originalBefore=resolved.find(element=>element.slotType===matchedSlot),currentColors=equipmentSemantics(originalBefore?.itemAssetName,modContext)?.colors??[];
          if(rule.preserveColor&&currentColors.length&&!MapperEditor.empty(replacement)){
            const candidates=selection.categorySelection?selection.memberIds.map(id=>items.get(id)):library.items;
            const matchesColor=item=>item.copyable!==false&&!item.assignmentIssue&&item.slot===replacement.slot&&isDeepStrictEqual(item.colors,currentColors);
            const preferred=currentColors.length===1&&equipmentColorVariant(replacement.asset,currentColors[0],modContext);
            chosen=candidates.find(item=>item.asset===replacement.asset&&matchesColor(item))
              ??candidates.find(item=>item.asset===preferred&&matchesColor(item))
              ??candidates.find(item=>matchesColor(item)&&equipmentItem(item.asset)&&equipmentItem(replacement.asset)&&colorsMatch(item.asset,replacement.asset));
            if(!chosen){failure.push(`Mapping ${ruleIndex+1}: no matching color variant of the replacement is available in the selected catalog.`);continue;}
          }
          if(rule.colorMode==='accessory'&&!MapperEditor.empty(chosen)){
            if(!palettes.has(loadoutIndex))palettes.set(loadoutIndex,inferAccessoryColor(resolved,modContext,(slot,asset)=>bySlotAsset.get(slot+'|'+asset)));
            const palette=palettes.get(loadoutIndex);
            const color=palette&&isRecolorableTowel(chosen.asset)?towelTheme(palette):palette;
            const asset=color&&equipmentColorVariant(chosen.asset,color,modContext);
            const variant=asset&&bySlotAsset.get(slot+'|'+asset);
            if(variant&&variant.copyable!==false&&!variant.assignmentIssue&&variant.colors?.includes(color)&&
                (!selection.categorySelection||selection.memberIds.includes(variant.id)))chosen=variant;
            else if(!color||!chosen.colors?.includes(color))colorNote=color?'No matching color in the selected catalog. Used the selected color.':'No accessory color found. Used the selected color.';
          }
          const alreadyEmpty=chosen.emptySelection&&MapperEditor.emptyAsset(before?.itemAssetName,slot);
          const proposal=chosen.emptySelection?(alreadyEmpty?clone(before??null):chosen.clearAsset?{...clone(before??{}),slotType:slot,itemAssetName:chosen.clearAsset}:null):
            {...(chosen.catalog?clone(before??{}):{}),...clone(chosen.element),slotType:slot};
          const proposals=[[slot,proposal]];
          if(ACE_LEG_TATTOO_SLOTS.includes(slot)){
            if(proposal&&isAceLegTattoo(proposal.itemInstanceTag)&&!isAceLegTattoo(proposal.itemAssetName))delete proposal.itemInstanceTag;
            const partner=ACE_LEG_TATTOO_SLOTS.find(candidate=>candidate!==slot);
            const originalPartner=itemAt(resolved,partner);
            const replacingPair=isAceLegTattoo(originalBefore?.itemAssetName)&&originalPartner?.itemAssetName===originalBefore.itemAssetName;
            if(chosen.linkedLegs||replacingPair){
              if(elements.filter(element=>resolveMapperSlot(element,resolution)===partner).length>1){failure.push(`Duplicate ${partner} entries cannot be safely mapped.`);continue;}
              const otherAsset=proposal?.itemAssetName??'LegTattoo_None';
              const other={...clone(itemAt(elements,partner)??{}),slotType:partner,itemAssetName:otherAsset};
              if(chosen.linkedLegs)other.itemInstanceTag=otherAsset;
              else if(isAceLegTattoo(other.itemInstanceTag))delete other.itemInstanceTag;
              proposals.push([partner,other]);
            }
          }
          if(chosen.emptySelection&&slot==='WaistWear')proposals.push(['WaistWearOverride',null]);
          for(const [dependent,element]of Object.entries(chosen.context))proposals.push([dependent,element]);
          for(const [targetSlot,proposal]of proposals){
            const claimKey=`${loadoutIndex}|${targetSlot}`,claim=claims.get(claimKey);
            if(claim&&claim.rule===rule.reportRule&&!isDeepStrictEqual(claim.proposal,proposal)){
              failure.push(`Mappings ${claim.rule} and ${rule.reportRule} assign different equipment to ${targetSlot.replace(/([a-z])([A-Z])/g,'$1 $2')}. Choose one assignment or separate their player filters.`);
              continue;
            }
            claims.set(claimKey,{rule:rule.reportRule,proposal:clone(proposal)});
            const previous=elements.find(element=>resolveMapperSlot(element,resolution)===targetSlot);if(isDeepStrictEqual(previous??null,proposal))continue;
            if(previous)elements.splice(elements.indexOf(previous),1);if(proposal)elements.push(clone(proposal));
            audits.push({rule:rule.reportRule,loadout:loadoutIndex,slot:targetSlot,before:clone(previous??null),after:clone(proposal),sourceId:source?.id??null,replacementId:chosen.id,...(colorNote?{colorNote}:{})});touched.add(`${loadoutIndex}|${targetSlot}`);playerCounts[rule.reportRule-1].changed++;
          }
        }
      }
    }
    // A later rule can undo an earlier one. Ignore order-only changes and
    // empty placeholders when no equipment remains in the original slot.
    if(!staging&&activeRules.length>1){
      for(const key of touched){
        const [index,slot]=key.split('|');
        const elements=raw.loadouts[index].loadoutElements;
        const original=originalRaw.loadouts[index].loadoutElements;
        const inSlot=e=>resolveMapperSlot(e,resolution)===slot;
        const before=original.find(inSlot),after=elements.find(inSlot);
        if(!isDeepStrictEqual(before,after)&&!(before===undefined&&MapperEditor.emptyAsset(after?.itemAssetName,slot)))continue;
        touched.delete(key);
        if(after)elements.splice(elements.indexOf(after),1);
        if(before)elements.splice(original.indexOf(before),0,clone(before));
        for(let i=audits.length-1;i>=0;i--){
          const edit=audits[i];
          if(edit.loadout===Number(index)&&edit.slot===slot){
            playerCounts[edit.rule-1].changed--;
            audits.splice(i,1);
          }
        }
      }
    }
    if(!touched.size&&!failure.length)return {playerCounts};
    if(player.shared)failure.push('This player shares CharacterVisuals with another player. No shared row will be changed.');
    for(const [index,loadout]of (raw.loadouts??[]).entries()){
      const slots=[...touched].filter(key=>key.startsWith(`${index}|`)).map(key=>key.split('|')[1]);
      if(!staging&&slots.length){
        // Claims include explicit no-op assignments, which still lock the slot.
        const requestedSlots=[...claims.keys()].filter(key=>key.startsWith(`${index}|`)).map(key=>key.split('|')[1]);
        const issue=compatible(mapperElements(loadout.loadoutElements,resolution),slots,player,mapperElements(originalRaw.loadouts[index]?.loadoutElements??[],resolution),modContext,requestedSlots);
        if(issue?.blocking)failure.push(issue.reason);
        else if(issue)outfitWarnings.push(typeof issue==='string'?{reason:issue}:issue);
      }
    }
    if(failure.length)return {playerCounts,problem:[...new Set(failure)].join(' ')};
    if(isDeepStrictEqual(raw,originalRaw))return {playerCounts};
    const change={...player,newRawData:JSON.stringify(raw),edits:audits,
      requestedSlots:[...claims].map(([key,claim])=>({loadout:Number(key.split('|')[0]),slot:key.split('|')[1],rule:claim.rule,element:clone(claim.proposal)}))};
    const brandIssues = outfitWarnings.flatMap(issue => issue.brandOverride ? [issue.brandOverride] : []);
    const brandOverride = brandIssues.length && brandIssues.length === outfitWarnings.length ? {
      teamBrand:brandIssues[0].teamBrand,
      items:[...new Map(brandIssues.flatMap(issue=>issue.items).map(item=>[item.slot+'|'+item.asset,item])).values()]
        .sort((a,b)=>a.slot.localeCompare(b.slot)||a.asset.localeCompare(b.asset))
    } : null;
    const warning=outfitWarnings.length?{
      reason:[...new Set(outfitWarnings.map(issue=>issue.reason))].join(' '),
      requiresVerifiedFix:outfitWarnings.some(issue=>issue.requiresVerifiedFix),
      requiredFit:outfitWarnings.some(issue=>issue.requiredFit),
      editOrSkip:outfitWarnings.some(issue=>issue.editOrSkip) || Boolean(brandIssues.length && !brandOverride),
      ...(brandOverride ? {brandOverride} : {})
    }:null;
    return {playerCounts,change,warning};
  }

  const alreadyWearing=new Set(),preflightProblems=new Map();
  const selections=new Map(),matches=new Map(),assignments=new Map(),allocations=[];
  let staged=players;
  // Allocate each rule against the outfit produced by earlier rules. Replay
  // the plan on the original records below to audit the final outfit once.
  for(const number of new Set(rules.map(rule=>rule.reportRule))){
    const batch=rules.filter(rule=>rule.reportRule===number);
    const plan=allocate(batch,staged);
    selections.set(number,plan.selections.get(number));
    matches.set(number,plan.matches.get(number));
    allocations.push(...plan.allocations);
    for(const [part,picks] of plan.assignments)assignments.set(part,picks);
    if(number===originalRules.length)break;
    staged=staged.map(player=>{
      if(!selections.get(number).has(player.row))return player;
      const result=mapPlayer(player,batch.filter(part=>inScope(player,part)),assignments,true);
      return result.change?{...player,rawData:result.change.newRawData}:player;
    });
  }
  function allocate(batch,staged){
    const cappedCategories=batch.filter(rule=>rule.frequency>0&&rule.frequency<100&&items.get(rule.replacementId)?.categorySelection);
    const scopedCategories=cappedCategories.length?mapperRuleCaps(staged,batch.map(rule=>({...rule,frequency:100})),items,resolution,inScope,colorsMatch).matches:null;
    // Keep the same category candidate in the frequency check and in Preview.
    // This matters when its color or asset is already present on the player.
    const fixedCategories=scopedCategories?mapperCategoryAssignments(staged,cappedCategories,items,scopedCategories,resolution,colorsMatch,modContext):new Map();

    const {selections,matches,allocations}=mapperRuleCaps(staged,batch,items,resolution,inScope,colorsMatch,(player,parts)=>{
      const mapped=mapPlayer(player,parts.filter(part=>inScope(player,part)),fixedCategories);
      if(mapped.problem)preflightProblems.set(player.row,{row:player.row,player:player.player,team:player.team,reason:mapped.problem});
      else if(!mapped.change)alreadyWearing.add(player.row);
      return Boolean(mapped.change);
    });
    const assignments=mapperCategoryAssignments(staged,batch,items,selections,resolution,colorsMatch,modContext);
    // Balance selected category styles where that still changes every selected
    // outfit. Keep the verified preflight picks if balancing would restore a no-op.
    for(const number of new Set(cappedCategories.map(rule=>rule.reportRule))){
      const parts=batch.filter(rule=>rule.reportRule===number),selected=selections.get(number);
      if(staged.some(player=>selected.has(player.row)&&!mapPlayer(player,parts.filter(part=>inScope(player,part)),assignments).change)){
        for(const part of parts)if(fixedCategories.has(part))assignments.set(part,fixedCategories.get(part));
      }
    }
    return {selections,matches,allocations,assignments};
  }
  const visited=new Set();
  for(const player of players){
    const activeRules=rules.filter(rule=>inScope(player,rule)&&selections.get(rule.reportRule).has(player.row));
    if(!activeRules.length)continue;
    visited.add(player.row);
    const {playerCounts,change,warning,problem}=mapPlayer(player,activeRules,assignments);
    for(const [index,counts]of (playerCounts??[]).entries())statistics[index].matched+=originalRules[index].additionalAssignments?.length?Number(counts.matched>0):counts.matched;
    if(problem){blocked.push({row:player.row,player:player.player,team:player.team,reason:problem});continue;}
    if(!change)continue;
    for(const [index,counts]of playerCounts.entries())statistics[index].changed+=originalRules[index].additionalAssignments?.length?Number(counts.changed>0):counts.changed;
    changes.push(change);
    if(warning)compatibilityWarnings.push({row:player.row,player:player.player,team:player.team,...warning});
  }
  for(const problem of preflightProblems.values())if(!visited.has(problem.row))blocked.push(problem);
  countMapperAllocationChanges(allocations,changes);
  const matchingRows=new Set([...matches.values()].flatMap(rows=>[...rows])),selectedRows=new Set([...selections].flatMap(([number,rows])=>[...rows].filter(row=>matches.get(number).has(row)))),changedRows=new Set(changes.map(p=>p.row)),blockedRows=new Set(blocked.map(p=>p.row));
  const reasonCounts=new Map();
  for(const row of matchingRows)if(!changedRows.has(row)){
    const reason=blockedRows.has(row)?'Blocked by a rule conflict or unsafe player data':alreadyWearing.has(row)||selectedRows.has(row)?'Already has the requested equipment':'Not selected by the frequency setting';
    reasonCounts.set(reason,(reasonCounts.get(reason)??0)+1);
  }
  const impact={matching:matchingRows.size,changing:changes.length,unchanged:matchingRows.size-changes.length,unchangedReasons:[...reasonCounts].map(([reason,players])=>({reason,players}))};
  return {changes,blocked,compatibilityWarnings,statistics,allocations,impact};
}

// The catalog's explicit mappings include repurposed mod colors. Never infer a
// color by rewriting asset strings, or manufacture an item not found in the save.
import {recolorEquipmentItem} from '../equipment/catalog.js';
function sameColorFamily(asset,other,context){
  if(isRecolorableTowel(asset)||isRecolorableTowel(other))return sameTowelStyle(asset,other);
  const ace=context?.usingAceEquipmentMod===true;
  if (ace && doubleSleeveColors(asset) && doubleSleeveColors(other)) return true;
  const family=aceColorFamily(asset);
  const otherFamily=aceColorFamily(other);
  if(family||otherFamily)return ace&&Boolean(family)&&family===otherFamily;
  return ['white','black','primary','secondary'].some(theme=>recolorEquipmentItem(asset,theme)===other||recolorEquipmentItem(other,theme)===asset);
}
export {sameColorFamily};
export {compatible as mapperCompatibilityIssue};
