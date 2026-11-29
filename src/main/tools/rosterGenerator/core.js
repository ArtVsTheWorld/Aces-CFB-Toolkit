import {createMixHeadHistory,selectRosterAppearance,stockGenericPortraitId} from './appearanceHeads.js';
import {builtInPortraitFields,matchedPortraitFields} from './appearancePortraits.js';
import {mixForPlayer} from './appearanceMixes.js';
import {toolProgressCount} from '../../services/toolProgress.js';
import {isOriginalEaPlayer} from '../../services/originalEaPlayers.js';
import {isGeneratedProfile} from './cohorts.js';
import {ALLOWED_DEALBREAKERS} from '../dealbreaker/core.js';
import {observedPlayerState,ROSTER_HOME_FIELDS,rosterHomeFields,rosterHomeOf} from './playerState.js';
import {rosterPresentations,presentationAssetName} from './presentation.js';
import {mulberry32,boundedNormal} from '../longSnap/core.js';
import {standardRosterNumbers,finishGeneratedRoster} from './finishing.js';
import {normalizeGenerationSettings,archetypeWeight,toneWeights,observedFirstNames,standardFirstNamePool,describeTalentBudget} from './settings.js';
import {positionGroup} from '../../../shared/positionGroups.js';
import {guardBrandEquipment,isBrandCompatibleItem,BRAND_SLOTS} from '../equipment/core/brandCompatibility.js';
import {enforceEquipmentCompatibility} from '../equipment/core/compatibility.js';
import {UNLOCKED_TATTOO_POOL} from '../equipment/core/tattoos.js';
import {RATING_FIELDS,CAP_FIELDS,PHYSICAL_FIELDS,MENTAL_FIELDS,MENTAL_RANK_FIELDS,STYLE_FIELDS,APPEARANCE_FIELDS,WRITE_FIELDS,BUILDING_BLOCKS,validateProposedFields,validateFootballProfile} from './contract.js';
import {calculateOverall} from './ratings.js';
import {createRosterStrata} from './sampling.js';
import {ATHLETICISM_PROFILES,athleticVariant,athleticProfilePool,appearancePoolForAthletics,appearancePoolForCaliber,potentialCandidates} from './athletics.js';
import {surnameVariant,makeSurname,validSurname,matchGeneratedNameCommentary,observedSurnamePool,createNameHistory,recordNameUsage,variedMixName,standardFirstNameChoices,usedSurnameOnTeam} from './names.js';
import {assignBackstories} from './backstories.js';
import {depthRoomTargets,depthMode,depthAudit} from './depthDistribution.js';
import {hasAthleticReferences,selectAthleticPackage,appearancePoolForPhysicalPackage,athleticSelectionSummary} from './athleticSelection.js';
import {generatedRecruitStars} from './recruiting.js';
import {planRosterHomes} from './geography.js';
import {rosterNilBudget,NIL_FIELDS} from './nilBudget.js';
import {planBrothers} from './brothers.js';

const KNOWN_UNLOCKED_ARM_TATTOOS=new Set(UNLOCKED_TATTOO_POOL.filter(item=>item.type==='arm').map(item=>item.value));
const originalDealbreaker=target=>ALLOWED_DEALBREAKERS.includes(target.original.RecruitingDealbreaker)?target.original.RecruitingDealbreaker:'Invalid';
const count=items=>{const out={};for(const item of items)out[item]=(out[item]??0)+1;return out;};
const mean=items=>items.reduce((a,b)=>a+b,0)/items.length;
const choose=(items,rng)=>{if(!items.length)throw new Error('No observed candidates are available.');return items[Math.floor(rng()*items.length)];};
const normalizedName=value=>String(value).normalize('NFKC').trim().toLocaleLowerCase('en-US');
function stream(seed,label){let hash=2166136261^seed;for(const character of label)hash=Math.imul(hash^character.charCodeAt(0),16777619);return mulberry32(hash>>>0);}
function shuffled(items,rng){const copy=[...items];for(let i=copy.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}return copy;}

export const allocateRosterNumbers=standardRosterNumbers;
function weightedChoice(items,weight,rng){const total=items.reduce((n,item)=>n+weight(item),0);if(!(total>0))throw new Error('No supported choices for this setting.');let roll=rng()*total;return items.find(item=>(roll-=weight(item))<0)??items.at(-1);}
function selectAppearance(model,position,branding,rng,athleticProfile='balanced',presetId='building-blocks',footballProfile=null,mix='standard',headHistory=null){
  const all=model.catalog.appearances.filter(item=>item.position===position),settings=model.settings??normalizeGenerationSettings(),weights=mix==='standard'?toneWeights(settings.skinTonePreset,position,all):{4:1},toneOf=item=>item.skinTone??Number(item.fields.GenericHeadAssetName.split('_').at(-2)),allowed=all.filter(item=>weights[toneOf(item)]>0),outlierSize=athleticProfile==='outlier'?(rng()<.5?'small':'large'):null;
  // Keep complete observed bodies. Small-caliber rosters favor the lower size
  // range; rare outliers deliberately use either tail of the position's range.
  const sized=athleticProfile==='outlier'?appearancePoolForAthletics(allowed,'outlier',outlierSize):appearancePoolForAthletics(appearancePoolForCaliber(allowed,presetId),athleticProfile),available=[...new Set(sized.map(toneOf))];
  // The optional mixes can use stock tone-5 faces even though the observed
  // body, equipment and fictional-name packages come from tone 4.
  const tone=mix!=='standard'&&model.catalog.stockGenericHeads?.[5]?.length
    ? weightedChoice([4,5],()=>1,rng) : weightedChoice(available,tone=>weights[tone],rng);
  const bodyTone=tone===5&&mix!=='standard'?4:tone;
  const matching=sized.filter(item=>toneOf(item)===bodyTone),branded=matching.filter(item=>item.branding===branding);
  const pool=appearancePoolForPhysicalPackage(model,branded.length?branded:matching,footballProfile,athleticProfile);
  const stockHeads=mix==='standard'||tone===5?model.catalog.stockGenericHeads?.[tone]:undefined;
  const selected=selectRosterAppearance(pool,model.catalog.uniqueHeads?.[tone]??[],tone,mix!=='standard',headHistory,rng,stockHeads);
  return {...selected,sameBrand:branded.length,tone,outlierSize};
}

function rosterAppearanceFields(catalog,{appearance,face}){
  return {
    ...Object.fromEntries(APPEARANCE_FIELDS.map(field=>[field,appearance.fields[field]])),
    GenericHeadAssetName:face.id,
    ...(catalog.stockGenericPortraits!==false&&face.source==='generic'&&face.id!==appearance.fields.GenericHeadAssetName
      ? builtInPortraitFields(stockGenericPortraitId(face.id)) : matchedPortraitFields(face,catalog.uniquePortraits))
  };
}

function sampleNear(pool,target,rng){const nearby=pool.filter(profile=>Math.abs(profile.overall-target)<=2);if(nearby.length)return choose(nearby,rng);const distance=Math.min(...pool.map(profile=>Math.abs(profile.overall-target)));return choose(pool.filter(profile=>Math.abs(profile.overall-target)===distance),rng);}
export function solveFootballProfiles(targets,model,seed,preset) {
  targets=[...targets].sort((a,b)=>a.row-b.row);
  const strata=createRosterStrata(targets,model,seed);
  const roomTargets=new Map();for(const position of new Set(targets.map(t=>t.position))){const room=targets.filter(t=>t.position===position),average=model.talentTargets?.[positionGroup(position)]??preset.targetAverage;for(const [row,target]of depthRoomTargets(room,average,preset.spread,stream(seed,`room:${position}`),model.settings))roomTargets.set(row,target);}
  const selected=targets.map(target=>{
    const pool=model.byPosition.get(target.position)??[],generated=pool.filter(isGeneratedProfile),base=generated.length?generated:pool,stratum=strata?.byRow.get(target.row),effectiveBase=stratum?base.filter(profile=>profile.classYear===stratum.classYear&&profile.redshirt===stratum.redshirt):base,athleticProfile=model.observedById?weightedChoice(ATHLETICISM_PROFILES,profile=>profile.weight,stream(seed,`athletic:${target.row}`)).id:'balanced';
    if(!effectiveBase.length)throw new Error(`No observed football profiles for ${target.position}.`);
    const rng=stream(seed,`football:${target.row}`),desired=roomTargets.get(target.row),settings=model.settings??normalizeGenerationSettings(),scheme=['QB','HB','FB','WR','TE','OL'].includes(positionGroup(target.position))?settings.offensiveScheme:settings.defensiveScheme;
    const selectionBase=athleticProfilePool(effectiveBase,athleticProfile),archetypes=[...new Set(selectionBase.map(profile=>profile.archetype))],archetype=scheme==='random'?null:weightedChoice(archetypes,type=>selectionBase.filter(profile=>profile.archetype===type).length*archetypeWeight(target.position,type,settings),rng);
    if(hasAthleticReferences(model)){
      const selected=selectAthleticPackage(model,selectionBase,desired,athleticProfile,rng,archetype);
      return {target,...selected,desired,athleticProfile,development:stratum?.development??selected.profile.development,fallbacks:[]};
    }
    const effective=athleticProfilePool(effectiveBase,athleticProfile).map(profile=>athleticVariant(model,profile,athleticProfile)),balancingPool=archetype?effective.filter(profile=>profile.archetype===archetype):effective,profile=sampleNear(balancingPool,desired,rng);
    return {target,profile,desired,athleticProfile,development:stratum?.development??profile.development,pool:balancingPool,fallbacks:generated.length?[]:['No generated-cohort examples for this position; used the EA cohort.']};
  });
  const targetSum=Math.round(preset.targetAverage*selected.length);let iterations=0;
  const order=shuffled(selected,stream(seed,'balance'));
  function balance(room,goalSum){
    let sum=room.reduce((n,item)=>n+item.profile.overall,0);
    for(let guard=0;guard<room.length*8&&sum!==goalSum;guard++){
      let best=null;
      for(const item of room)for(const candidate of item.pool){
        if(Math.abs(candidate.overall-item.profile.overall)>3)continue;
        if(depthMode(model.settings,item.target.position)!=='balanced'&&selected.some(peer=>peer!==item&&peer.target.position===item.target.position&&((peer.desired<item.desired&&peer.profile.overall>candidate.overall)||(peer.desired>item.desired&&peer.profile.overall<candidate.overall))))continue;
        const next=sum+candidate.overall-item.profile.overall,improvement=Math.abs(goalSum-sum)-Math.abs(goalSum-next);
        const cost=Math.abs(candidate.overall-item.desired)-Math.abs(item.profile.overall-item.desired)+(candidate.archetype===item.profile.archetype?0:5);
        if(improvement>0&&(!best||improvement>best.improvement||improvement===best.improvement&&cost<best.cost))best={item,candidate,next,improvement,cost};
      }
      if(!best)break;best.item.profile=best.candidate;sum=best.next;iterations++;
    }
  }
  if(Object.keys(model.talentTargets??{}).length)for(const group of new Set(order.map(item=>positionGroup(item.target.position)))){const room=order.filter(item=>positionGroup(item.target.position)===group);balance(room,Math.round(model.talentTargets[group]*room.length));}
  balance(order,targetSum);
  const sum=selected.reduce((n,item)=>n+item.profile.overall,0);
  return {selected,strata,iterations,targetSum,actualSum:sum,reachableMinimum:mean(selected.map(item=>Math.min(...item.pool.map(profile=>profile.overall)))),reachableMaximum:mean(selected.map(item=>Math.max(...item.pool.map(profile=>profile.overall))))};
}

function generateName(firstPool,unavailable,rng,surnamePool,localHistory,runHistory){
  const first=firstPool.names,last=surnamePool.names,variant=surnameVariant(last,rng);
  if(!first.length||!last.length)throw new Error('No names fit the supported schema lengths.');
  if(['latino','polynesian'].includes(surnamePool.bucket))return variedMixName(first,last,unavailable,rng,surnamePool.bucket,localHistory,runHistory,variant);
  const firstChoices=standardFirstNameChoices(firstPool,localHistory,runHistory,rng);
  for(let attempt=0;attempt<500;attempt++){
    const surname=makeSurname(last,rng,variant,surnamePool.counts);if(!surname)break;
    if(attempt<24&&usedSurnameOnTeam(surname,localHistory))continue;
    const f=choose(firstChoices,rng),key=normalizedName(f+' '+surname.value);
    if(!unavailable.has(key)){unavailable.add(key);return[f,surname.value,{parts:surname.parts,suffix:surname.suffix,pool:surnamePool.bucket}];}
  }
  for(const f of first)for(const l of last){const key=normalizedName(f+' '+l);if(!unavailable.has(key)){unavailable.add(key);return[f,l,{parts:[l],suffix:'',pool:surnamePool.bucket}];}}
  throw new Error('The available name combinations are exhausted.');
}

export function buildAppearancePreview(originalRaw,appearance,branding) {
  const parsed=typeof originalRaw==='string'?JSON.parse(originalRaw):structuredClone(originalRaw);
  if(!parsed||!Array.isArray(parsed.loadouts))throw new Error('Target has no valid appearance loadouts.');
  const tattooSlots=new Map([['LeftArmTattoo','ArmTattoo_None'],['RightArmTattoo','ArmTattoo_None'],['LeftLegTattoo','LegTattoo_None'],['RightLegTattoo','LegTattoo_None']]);
  // Unlocked's verified CujoMatty designs use a different asset prefix from
  // vanilla tattoos. They occupy the same Base tattoo slots and can be reset
  // for a newly generated player; unknown layers and metadata still block.
  const knownTattooAsset=(slot,asset)=>typeof asset==='string'&&(/^(ArmTattoo|LegTattoo)_/.test(asset)||/^(Left|Right)ArmTattoo$/.test(slot)&&KNOWN_UNLOCKED_ARM_TATTOOS.has(asset));
  // Native edited appearances can repeat the asset in an instance tag. A clear-
  // tattoos pass may leave that old known tag beside None; both are reset here.
  const knownTattoo=item=>item&&typeof item==='object'&&!Array.isArray(item)&&tattooSlots.has(item.slotType)&&knownTattooAsset(item.slotType,item.itemAssetName)&&Object.keys(item).every(key=>['itemAssetName','slotType','itemInstanceTag'].includes(key))&&(!Object.hasOwn(item,'itemInstanceTag')||item.itemInstanceTag===item.itemAssetName||item.itemAssetName===tattooSlots.get(item.slotType)&&knownTattooAsset(item.slotType,item.itemInstanceTag));
  const knownBase=loadout=>loadout.loadoutCategory==='Base'&&Object.keys(loadout).every(key=>['loadoutCategory','loadoutElements'].includes(key))&&(!loadout.loadoutElements||Array.isArray(loadout.loadoutElements)&&loadout.loadoutElements.every(knownTattoo));
  // These observed Head layers are either empty or a generic face override with
  // empty transform/blend placeholders. The new player already receives a
  // complete generic face through APPEARANCE_FIELDS; retaining an old override
  // would show the previous player's head. Custom/nonempty data stays blocked.
  const emptyPlaceholders=value=>Array.isArray(value)&&value.every(item=>item&&typeof item==='object'&&!Array.isArray(item)&&Object.keys(item).length===0);
  const knownHead=loadout=>loadout.loadoutCategory==='Head'&&loadout.loadoutType==='Head'&&Object.keys(loadout).every(key=>['loadoutCategory','loadoutType','loadoutElements'].includes(key))&&(loadout.loadoutElements===undefined||Array.isArray(loadout.loadoutElements)&&loadout.loadoutElements.length<=1&&loadout.loadoutElements.every(item=>item&&typeof item==='object'&&!Array.isArray(item)&&item.slotType==='PlusHead'&&/^Generic_\d{4}_P_T\d{4}_[A-Z]_[1-8]_[1-4]_item$/.test(item.itemAssetName)&&Object.keys(item).every(key=>['slotType','itemAssetName','itemInstanceTag','blends','transforms'].includes(key))&&(!Object.hasOwn(item,'itemInstanceTag')||item.itemInstanceTag===item.itemAssetName)&&['blends','transforms'].every(key=>!Object.hasOwn(item,key)||emptyPlaceholders(item[key]))));
  const unknownLayerDetails=parsed.loadouts.flatMap((loadout,index)=>loadout.loadoutType==='PlayerOnField'||knownBase(loadout)||knownHead(loadout)?[]:[{
    index,type:loadout.loadoutType??null,category:loadout.loadoutCategory??null,
    extraFields:Object.keys(loadout).filter(key=>!['loadoutCategory','loadoutElements'].includes(key)),
    items:Array.isArray(loadout.loadoutElements)?loadout.loadoutElements.filter(item=>!knownTattoo(item)).map(item=>item&&typeof item==='object'&&!Array.isArray(item)?{slot:item.slotType??null,asset:item.itemAssetName??null,extraFields:Object.keys(item).filter(key=>!['itemAssetName','slotType'].includes(key))}:{malformed:true,type:item===null?'null':typeof item}):[],
    ...(loadout.loadoutElements!==undefined&&!Array.isArray(loadout.loadoutElements)?{invalidElements:true}:{})
  }]);
  const unknownLayers=unknownLayerDetails.map(layer=>layer.type??layer.category??'[missing type]');
  const source=structuredClone(appearance.loadouts),brandCorrections=guardBrandEquipment(source,{branding},[]).filter(change=>change.oldItem!==change.newItem),compatibility=[];
  for(const loadout of source)compatibility.push(...enforceEquipmentCompatibility(loadout.loadoutElements));
  for(const loadout of source)for(const element of loadout.loadoutElements){if(BRAND_SLOTS.has(element.slotType)&&!/(?:^|_)None$/.test(element.itemAssetName)&&!isBrandCompatibleItem(element.slotType,element.itemAssetName,branding))throw new Error(`Unverified brand-sensitive generated item ${element.itemAssetName}.`);}
  // The generated cohort omits these overrides. Retaining the original skin or
  // build here would conflict with the newly selected generic appearance.
  const removedOverrides=['skinTone','bodyType','jerseyName'].filter(key=>Object.hasOwn(parsed,key));for(const key of removedOverrides)delete parsed[key];
  if(parsed.loadouts.some(knownHead))removedOverrides.push('Head loadout');
  const loadouts=[];let inserted=false;
  for(const loadout of parsed.loadouts){if(loadout.loadoutType==='PlayerOnField'){if(!inserted){loadouts.push(...source);inserted=true;}}else if(!knownHead(loadout))loadouts.push(knownBase(loadout)&&loadout.loadoutElements?{...loadout,loadoutElements:loadout.loadoutElements.map(item=>({...item,itemAssetName:tattooSlots.get(item.slotType),...(Object.hasOwn(item,'itemInstanceTag')?{itemInstanceTag:tattooSlots.get(item.slotType)}:{})}))}:loadout);}
  if(!inserted)throw new Error('Target has no PlayerOnField loadout.');parsed.loadouts=loadouts;
  return {raw:JSON.stringify(parsed),removedOverrides,unknownLayers,unknownLayerDetails,brandCorrections,compatibility};
}

export function rosterPlayerIssue(target,reason,details={}){
  const original=target.original??{},name=[original.FirstName,original.LastName].filter(Boolean).join(' ').trim();
  return {...details,row:target.row,visualRow:target.visualRow,player:name||`Player row ${target.row}`,position:original.Position??target.position,...(original.JerseyNum!==undefined?{jersey:original.JerseyNum}:{}),reason};
}

// Regeneration replaces the entire person. Build only approved appearance data
// rather than retaining unfamiliar overrides from the previous player's JSON.
// Shared rows/references and storage are guarded separately by the normal plan.
export function buildFreshAppearancePreview(originalRaw,appearance,branding,face=null){
  const original=typeof originalRaw==='string'?JSON.parse(originalRaw):structuredClone(originalRaw);
  if(!original||typeof original!=='object'||Array.isArray(original))throw new Error('The original appearance cannot be read as a player appearance. No save was written.');
  const fresh=buildAppearancePreview({loadouts:[{loadoutType:'PlayerOnField',loadoutElements:[]}]},appearance,branding);
  // The native unique face uses its observed skin tone. The body and player
  // identity still come from the generated player.
  if(face?.source==='unique')fresh.raw=JSON.stringify({...JSON.parse(fresh.raw),skinTone:face.tone});
  return {...fresh,removedOverrides:Object.keys(original).filter(key=>key!=='loadouts'),reset:{mode:'complete',discardedLayers:Array.isArray(original.loadouts)?original.loadouts.map(layer=>({type:layer?.loadoutType??null,category:layer?.loadoutCategory??null})):[],discardedRootFields:Object.keys(original).filter(key=>key!=='loadouts')}};
}

export function generateRosterPreview({team,targets,model,seed=1,preset=BUILDING_BLOCKS,unavailableNames=[],matchCommentary=()=>({id:0,method:'none'}),equipmentGenerator=null,reservedPresentationIds=[],nameHistory=null}) {
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw new Error('Seed must be a whole number from 0 through 4,294,967,295.');
  if(!team?.name||!Array.isArray(targets)||!targets.length)throw new Error('Select one populated team.');
  if(targets.length>100||new Set(targets.map(target=>target.row)).size!==targets.length)throw new Error('Duplicate or oversized target roster.');
  const ordered=[...targets].sort((a,b)=>a.row-b.row),solved=solveFootballProfiles(ordered,model,seed,preset),names=new Set(unavailableNames.map(normalizedName)),warnings=[...(solved.strata?.warnings??[])],blocking=[];
  const presentations=rosterPresentations(ordered,seed,reservedPresentationIds);
  const homePlan=planRosterHomes(ordered,model.catalog,team.geography,seed);
  const headHistory=createMixHeadHistory(),localNameHistory=createNameHistory(),runNameHistory=nameHistory??createNameHistory();
  const players=solved.selected.map((item,index)=>{
    toolProgressCount(index,solved.selected.length,'Generating '+team.name+' players…');
    const {target,profile}=item,appearanceMix=mixForPlayer(model.settings,target.row,seed),rng=stream(seed,`appearance:${target.row}`),selectedAppearance=selectAppearance(model,target.position,team.branding,rng,item.athleticProfile,preset.id,profile,appearanceMix,headHistory),{appearance,face,sameBrand,tone,outlierSize}=selectedAppearance;
    const firstPool=appearanceMix==='standard'?standardFirstNamePool(model.catalog,appearance):{names:observedFirstNames(model.catalog,appearance,appearanceMix)};
    const [firstName,lastName,surname]=generateName(firstPool,names,stream(seed,`name:${target.row}`),observedSurnamePool(model.catalog,appearance,appearanceMix),localNameHistory,runNameHistory);
    recordNameUsage(localNameHistory,firstName,surname);recordNameUsage(runNameHistory,firstName,surname);
    const potential=model.potentialByPosition?choose(potentialCandidates(model,target.position,profile.archetype,item.development),stream(seed,`potential:${target.row}`)):profile;
    const matched=matchGeneratedNameCommentary(firstName,lastName,surname,appearanceMix,matchCommentary),sameTypeStyles=model.catalog.styles.filter(candidate=>candidate.source===0&&candidate.position===target.position&&candidate.archetype===profile.archetype),samePositionStyles=model.catalog.styles.filter(candidate=>candidate.position===target.position),style=choose(sameTypeStyles.length?sameTypeStyles:samePositionStyles,stream(seed,`style:${target.row}`));
    const fields={...observedPlayerState(profile,homePlan.byRow.get(target.row)?.home),PresentationId:presentations.get(target.row),FirstName:firstName,LastName:lastName,IsNIL:false,PLYR_ASSETNAME:presentationAssetName(firstName,lastName,presentations.get(target.row)),PLYR_COMMENT:matched.id,PlayerType:profile.archetype,SchoolYear:profile.classYear,RedshirtStatus:profile.redshirt,TraitDevelopment:potential.development,OverallRating:profile.overall,ExperiencePoints:profile.progression[0],SkillPoints:profile.progression[1],Personality:profile.personality,RecruitingDealbreaker:originalDealbreaker(target),...Object.fromEntries(RATING_FIELDS.map((field,i)=>[field,profile.ratings[i]])),...Object.fromEntries(CAP_FIELDS.map((field,i)=>[field,potential.caps[i]])),...Object.fromEntries(PHYSICAL_FIELDS.map((field,i)=>[field,profile.physical[i]])),...Object.fromEntries(MENTAL_FIELDS.map((field,i)=>[field,profile.mental[i][0]])),...Object.fromEntries(MENTAL_RANK_FIELDS.map((field,i)=>[field,profile.mental[i][1]])),...Object.fromEntries(STYLE_FIELDS.map((field,i)=>[field,style.values[i]])),...rosterAppearanceFields(model.catalog,{appearance,face})};
    fields.Position=target.position;
    for(const field of NIL_FIELDS)fields[field]=0;
    fields.ProspectStarRating=generatedRecruitStars(fields,seed,target.row);
    validateProposedFields(fields);
    if(Object.values(fields).some(value=>value===undefined))throw new Error('Generated profile is missing a required field.');
    const visual=buildFreshAppearancePreview(target.rawData,appearance,team.branding,face),fallbacks=[...item.fallbacks];
    if(!item.selection&&item.pool.length<20)fallbacks.push(`Only ${item.pool.length} player profiles fit this position and class.`);
    if(item.selection?.fallbackLevel>=2)fallbacks.push('Used a broader set of observed players to match this position’s ratings.');
    if(item.selection&&Math.abs(profile.overall-item.selection.nativeOverall)>12)fallbacks.push('This position needed a larger skill adjustment to reach its target.');
    if(!sameTypeStyles.length)fallbacks.push('Used playing styles from another player at the same position.');
    if(!sameBrand)fallbacks.push('Brand-specific equipment was adjusted to match the team.');
    if(target.visualOwners?.some(row=>row!==target.row))blocking.push(rosterPlayerIssue(target,'This player shares appearance data with another player. Apply is blocked to protect both.'));
    if(visual.unknownLayers.length)blocking.push(rosterPlayerIssue(target,'This player has additional appearance layers that cannot yet be safely replaced.',{layers:visual.unknownLayers,layerDetails:visual.unknownLayerDetails}));
    return {row:target.row,position:target.position,visualRow:target.visualRow,before:Object.fromEntries(WRITE_FIELDS.map(field=>[field,target.original[field]])),beforeRawData:target.rawData,fields,rawData:visual.raw,provenance:{appearanceMix,football:profile.id,home:homePlan.byRow.get(target.row)??null,potential:potential.id,athleticProfile:item.athleticProfile,athleticSelection:item.selection??null,outlierSize,athleticName:ATHLETICISM_PROFILES.find(profile=>profile.id===item.athleticProfile)?.name??'Balanced',surname,appearance:appearance.id,face,style:style.id,sourceStoredOverall:profile.storedOverall,calculatedOverall:profile.overall,calibration:profile.calibration??null,commentary:matched.method,nameMethod:appearanceMix==='standard'?'observed and approved Standard name pool':'approved '+appearanceMix+' name pool',skinTone:tone,firstNamePool:firstPool.names,requestedPositionAverage:model.talentTargets?.[positionGroup(target.position)]??preset.targetAverage},fallbacks,appearanceAudit:{reset:visual.reset,removedOverrides:visual.removedOverrides,brandCorrections:visual.brandCorrections,compatibility:visual.compatibility,...(visual.unknownLayers.length?{unsupportedLayers:visual.unknownLayerDetails}:{})}};
  });
  const generatedFirstNames=new Set(players.map(player=>player.fields.FirstName.toLowerCase()));
  const familyNameExclusions=unavailableNames.filter(name=>generatedFirstNames.has(name.trim().split(' ')[0].toLowerCase()));
  const brothers=planBrothers(players,model,seed,familyNameExclusions);
  for(const player of players){
    const family=brothers.get(player.row);if(!family)continue;
    recordNameUsage(runNameHistory,null,player.provenance.surname,-1);recordNameUsage(runNameHistory,null,family.surname);
    player.provenance.familyOriginal={lastName:player.fields.LastName,surname:structuredClone(player.provenance.surname),home:rosterHomeOf(player.fields)};
    player.provenance.brother=family.siblingRow;
    player.fields.LastName=family.lastName;player.provenance.surname=family.surname;
    Object.assign(player.fields,rosterHomeFields(family.home));
    player.fields.PLYR_ASSETNAME=presentationAssetName(player.fields.FirstName,player.fields.LastName,player.fields.PresentationId);
    const matched=matchGeneratedNameCommentary(player.fields.FirstName,player.fields.LastName,player.provenance.surname,player.provenance.appearanceMix,matchCommentary);player.fields.PLYR_COMMENT=matched.id;player.provenance.commentary=matched.method;
  }
  const nilBudget=rosterNilBudget(players,targets,seed);
  for(const player of players)for(const field of NIL_FIELDS)player.fields[field]=nilBudget.byRow.get(player.row);
  const equipment=equipmentGenerator?.(players,seed,team);
  if(equipment)for(const player of players){const generated=equipment.byRow.get(player.row);if(!generated)throw new Error('Generated equipment is missing a player.');player.rawData=generated.rawData;player.appearanceAudit.randomizer=generated.audit;}
  const finishing=finishGeneratedRoster(players,team,seed,model.settings),backstories=assignBackstories(players,model,seed);
  for(const player of players)player.backstory=backstories.get(player.row);
  for(const player of players){validateProposedFields(player.fields);player.changes=Object.entries(player.fields).filter(([field,value])=>JSON.stringify(value)!==JSON.stringify(player.before[field])).map(([field,newValue])=>({field,oldValue:player.before[field],newValue}));}
  const oldAverage=mean(players.map(player=>player.before.OverallRating)),newAverage=mean(players.map(player=>player.fields.OverallRating)),targetAchieved=newAverage>=preset.minimumAverage&&newAverage<=preset.maximumAverage;
  if(!targetAchieved)blocking.push({reason:'This mix could not reach the target average using valid player profiles. Reduce extreme position-strength settings or generate another preview.',reachableMinimum:solved.reachableMinimum,reachableMaximum:solved.reachableMaximum});
  const generationNotes=['The OVR target is the average across your roster, not the game’s team rating.','Existing awards and roster links are kept.'];
  if(nilBudget.summary.unallocated)warnings.push(`${nilBudget.summary.unallocated} of the team's NIL budget will remain unspent.`);
  const deviations=Object.entries(model.talentTargets??{}).filter(([group,target])=>Math.abs(mean(players.filter(player=>positionGroup(player.position)===group).map(player=>player.fields.OverallRating))-target)>1);
  if(deviations.length)warnings.push(`Position averages differ from their targets: ${deviations.map(([group,target])=>`${group} ${mean(players.filter(player=>positionGroup(player.position)===group).map(player=>player.fields.OverallRating)).toFixed(1)} OVR (target ${target.toFixed(1)})`).join('; ')}.`);
  const originalEaReplacements=targets.filter(player=>isOriginalEaPlayer(player.original)).length;
  const preview={prototypeVersion:1,mode:'preview',canApply:false,team:structuredClone(team),seed,preset,catalog:{version:model.catalog.version,sha256:model.sha256??null,sources:model.catalog.sources},summary:{players:players.length,geography:homePlan.summary,oldAverage,newAverage,targetAchieved,positionCounts:count(players.map(player=>player.position)),classRedshirtCounts:count(players.map(player=>`${player.fields.SchoolYear}|${player.fields.RedshirtStatus}`)),developmentCounts:count(players.map(player=>player.fields.TraitDevelopment)),athleticismCounts:count(players.map(player=>player.provenance.athleticProfile)),originalEaReplacements,retiredNumbers:[],finishing,equipment:equipment?.summary??null,talentBudget:describeTalentBudget(targets,model.settings??normalizeGenerationSettings()),settings:model.settings??normalizeGenerationSettings(),positionStrength:Object.fromEntries([...new Set(players.map(player=>positionGroup(player.position)))].map(group=>[group,{target:model.talentTargets?.[group]??preset.targetAverage,actual:mean(players.filter(player=>positionGroup(player.position)===group).map(player=>player.fields.OverallRating)),players:players.filter(player=>positionGroup(player.position)===group).length}])),skinToneCounts:count(players.map(player=>player.provenance.skinTone)),sampling:solved.strata?{expectedDevelopment:solved.strata.expectedDevelopment,policy:solved.strata.policy}:null,solverIterations:solved.iterations,midpointResidual:(solved.actualSum-solved.targetSum)/players.length},warnings,blocking,players};
  preview.summary.appearanceMixCounts=count(players.map(p=>p.provenance.appearanceMix));
  preview.summary.depthDistribution=depthAudit(players,model.settings);
  preview.summary.athletics=athleticSelectionSummary(players);
  preview.summary.nilBudget=nilBudget.summary;
  preview.generationNotes=generationNotes;
  preview.familyNameExclusions=familyNameExclusions;
  preview.summary.brothers=[...brothers].filter(([row,family])=>row<family.siblingRow).map(([row,family])=>[row,family.siblingRow]);
  validateRosterPreview(preview,targets,model,equipmentGenerator,reservedPresentationIds);return preview;
}

export function validateRosterPreview(preview,targets,model,equipmentGenerator=null,reservedPresentationIds=[]) {
  if(preview.canApply!==false||preview.players.length!==targets.length)throw new Error('Invalid preview-only roster plan.');
  if(JSON.stringify(preview.summary.athletics)!==JSON.stringify(athleticSelectionSummary(preview.players)))throw new Error('Physical rating diagnostics changed after generation.');
  const homePlan=planRosterHomes(targets,model.catalog,preview.team.geography,preview.seed);
  const familyBase=preview.players.map(player=>{
    const original=player.provenance.familyOriginal;
    return original?{...player,fields:{...player.fields,LastName:original.lastName,...rosterHomeFields(original.home)},provenance:{...player.provenance,surname:original.surname}}:player;
  });
  const brothers=planBrothers(familyBase,model,preview.seed,preview.familyNameExclusions??[]);
  if(JSON.stringify(preview.summary.brothers)!==JSON.stringify([...brothers].filter(([row,family])=>row<family.siblingRow).map(([row,family])=>[row,family.siblingRow])))throw new Error('Generated brother pairs differ from the seeded family plan.');
  const nilBudget=rosterNilBudget(preview.players,targets,preview.seed);
  if(JSON.stringify(preview.summary.nilBudget)!==JSON.stringify(nilBudget.summary))throw new Error('The team NIL budget changed after generation.');
  if(JSON.stringify(preview.summary.geography)!==JSON.stringify(homePlan.summary))throw new Error('School hometown allocation differs from the validated geography plan.');
  const presentations=rosterPresentations(targets,preview.seed,reservedPresentationIds),byRow=new Map(targets.map(target=>[target.row,target])),names=new Set(),strata=createRosterStrata(targets,model,preview.seed),backstories=assignBackstories(preview.players,model,preview.seed);
  const replay=hasAthleticReferences(model)?new Map(solveFootballProfiles(targets,model,preview.seed,preview.preset).selected.map(item=>[item.target.row,item])):null;
  const expected=preview.players.map(player=>{const base=model.byId.get(player.provenance.football),source=replay?.get(player.row)?.profile??(base?athleticVariant(model,base,player.provenance.athleticProfile??'balanced'):null),target=byRow.get(player.row);if(!source||!target)throw new Error('Missing generation evidence.');return {row:player.row,position:player.position,fields:{...player.fields,...observedPlayerState(source,homePlan.byRow.get(player.row)?.home),LongSnapRating:source.ratings[RATING_FIELDS.indexOf('LongSnapRating')],RecruitingDealbreaker:originalDealbreaker(target)}};});
  const finishing=finishGeneratedRoster(expected,preview.team,preview.seed,model.settings);
  if(JSON.stringify(finishing.captains)!==JSON.stringify(preview.summary.finishing.captains))throw Error('Captain selections changed after generation.');
  // Family hometowns override only the seeded hometown of the two relatives.
  // All other health, eligibility, captain and finishing checks stay unchanged.
  const headHistory=createMixHeadHistory();
  for(const player of preview.players){
    const sibling=preview.players.find(other=>other.row===player.provenance.brother);
    const family=brothers.get(player.row);
    if(family){
      const plannedHome=rosterHomeFields(family.home);
      if(player.provenance.brother!==family.siblingRow||player.fields.LastName!==family.lastName||ROSTER_HOME_FIELDS.some(field=>player.fields[field]!==plannedHome[field]))throw new Error('Brother identity or hometown differs from its generation plan.');
      if(!sibling||sibling.row===player.row||sibling.provenance.brother!==player.row||sibling.provenance.skinTone!==player.provenance.skinTone||['LastName',...ROSTER_HOME_FIELDS].some(field=>sibling.fields[field]!==player.fields[field]))throw new Error('Invalid generated brother pairing.');
      Object.assign(expected.find(other=>other.row===player.row).fields,plannedHome);
    }else if(player.provenance.brother!==undefined||player.provenance.familyOriginal)throw new Error('Unplanned generated brother pairing.');
  }
  const finished=new Map(expected.map(player=>[player.row,player.fields]));
  // Replay in generation order. A face is eligible only until the earlier
  // players on this team have had their choices, even across appearance mixes.
  const verifiedAppearances=new Map();
  for(const player of [...preview.players].sort((a,b)=>a.row-b.row)){
    const target=byRow.get(player.row),observed=model.byId.get(player.provenance.football);
    const source=replay?.get(player.row)?.profile??(observed?athleticVariant(model,observed,player.provenance.athleticProfile??'balanced'):null);
    if(!target||!source)throw Error('Missing appearance evidence.');
    const athletic=model.observedById?weightedChoice(ATHLETICISM_PROFILES,profile=>profile.weight,stream(preview.seed,`athletic:${player.row}`)).id:'balanced';
    const mix=mixForPlayer(model.settings,player.row,preview.seed);
    const selected=selectAppearance(model,target.position,preview.team.branding,stream(preview.seed,`appearance:${player.row}`),athletic,preview.preset.id,source,mix,headHistory);
    const visual=buildFreshAppearancePreview(target.rawData,selected.appearance,preview.team.branding,selected.face);
    verifiedAppearances.set(player.row,{...selected,visual,athletic,mix});
  }
  const equipment=equipmentGenerator?.(preview.players.map(player=>({...player,fields:{...player.fields},rawData:verifiedAppearances.get(player.row).visual.raw})),preview.seed,preview.team);
  for(const player of preview.players){
    for(const field of NIL_FIELDS)if(player.fields[field]!==nilBudget.byRow.get(player.row))throw new Error(`Generated NIL compensation (${field}) differs from the validated team budget.`);
    if(JSON.stringify(player.provenance.home??null)!==JSON.stringify(homePlan.byRow.get(player.row)??null))throw new Error('Generated hometown differs from the seeded school geography plan.');
    if(JSON.stringify(player.backstory)!==JSON.stringify(backstories.get(player.row)))throw new Error('Player backstory differs from its eligible, validated generation plan.');
    const target=byRow.get(player.row),base=model.byId.get(player.provenance.football),source=replay?.get(player.row)?.profile??(base?athleticVariant(model,base,player.provenance.athleticProfile??'balanced'):null),potential=(model.potentialById??model.byId).get(player.provenance.potential??player.provenance.football);if(!target||target.position!==player.position||!source||source.position!==player.position)throw new Error('Roster position or source evidence changed.');
    if(player.provenance.familyOriginal){
      const original=rosterHomeFields(player.provenance.familyOriginal.home);
      const verified=observedPlayerState(source,homePlan.byRow.get(player.row)?.home);
      if(ROSTER_HOME_FIELDS.some(field=>original[field]!==verified[field]))throw new Error('Family original hometown evidence changed.');
    }
    if(player.visualRow!==target.visualRow||player.beforeRawData!==target.rawData||WRITE_FIELDS.some(field=>player.before[field]!==target.original[field]))throw new Error('Original player/appearance evidence changed.');
    if(replay){const selected=replay.get(player.row);if(selected.profile.id!==player.provenance.football||JSON.stringify(selected.selection)!==JSON.stringify(player.provenance.athleticSelection))throw new Error('Physical package differs from the seeded conditional selection.');}
    validateProposedFields(player.fields);validateFootballProfile(source);
    if(player.fields.Position!==player.position)throw new Error('Generated player position differs from its validated roster assignment.');
    if(player.fields.ProspectStarRating!==generatedRecruitStars(player.fields,preview.seed,player.row))throw new Error('Recruiting stars differ from the validated generation plan.');
    const stratum=strata?.byRow.get(player.row);if(stratum&&(player.fields.SchoolYear!==stratum.classYear||player.fields.RedshirtStatus!==stratum.redshirt||player.fields.TraitDevelopment!==stratum.development))throw new Error('Generated class/development differs from its planned distribution.');
    if(WRITE_FIELDS.some(field=>!Object.hasOwn(player.fields,field)))throw new Error('Generated profile has missing fields.');
    const vector=RATING_FIELDS.map(field=>player.fields[field]);if(JSON.stringify(vector)!==JSON.stringify(source.ratings.map((value,i)=>RATING_FIELDS[i]==='LongSnapRating'?finished.get(player.row).LongSnapRating:value))||player.fields.PlayerType!==source.archetype||calculateOverall(source,model.formulas)!==player.fields.OverallRating)throw new Error('Rating/archetype profile no longer matches its observed package.');
    for(const [fields,values]of [[PHYSICAL_FIELDS,source.physical],[MENTAL_FIELDS,source.mental.map(pair=>pair[0])],[MENTAL_RANK_FIELDS,source.mental.map(pair=>pair[1])]])if(JSON.stringify(fields.map(field=>player.fields[field]))!==JSON.stringify(values))throw new Error('Cap or ability package was modified independently of its observed profile.');
    if(!potential||potential.position!==player.position||player.fields.TraitDevelopment!==potential.development||JSON.stringify(CAP_FIELDS.map(field=>player.fields[field]))!==JSON.stringify(potential.caps)||(model.potentialByPosition&&!potentialCandidates(model,player.position,source.archetype,potential.development).some(item=>item.id===potential.id)))throw new Error('Development/caps differ from the selected potential package.');
    if(player.fields.SchoolYear!==source.classYear||player.fields.RedshirtStatus!==source.redshirt||player.fields.ExperiencePoints!==source.progression[0]||player.fields.SkillPoints!==source.progression[1])throw new Error('Eligibility/development/progression package differs from its observation.');
    const selected=verifiedAppearances.get(player.row),{appearance,face,athletic,mix:appearanceMix}=selected;
    if(player.provenance.athleticProfile!==athletic)throw new Error('Athleticism profile differs from the seeded generation plan.');
    if(player.provenance.appearanceMix!==appearanceMix)throw Error('Appearance mix differs from the seeded plan.');
    if(player.provenance.appearance!==appearance.id||player.provenance.outlierSize!==selected.outlierSize||player.provenance.skinTone!==selected.tone)throw new Error('Build or outlier direction differs from the selected caliber/profile plan.');
    if(player.provenance.face?.id!==face.id||player.provenance.face?.source!==face.source||player.provenance.face?.tone!==face.tone)throw Error('3D face differs from the verified selection.');
    const style=model.catalog.styles.find(item=>item.id===player.provenance.style);
    const expectedAppearance=rosterAppearanceFields(model.catalog,selected);
    if(appearance.position!==player.position||APPEARANCE_FIELDS.some(field=>player.fields[field]!==expectedAppearance[field]))throw new Error('Head, body or portrait differs from its verified selection.');
    if(!style||style.position!==player.position||STYLE_FIELDS.some((field,i)=>player.fields[field]!==style.values[i]))throw new Error('Animation package differs from its observed position.');
    if(player.fields.Personality!==source.personality||player.fields.IsNIL!==false||player.fields.PresentationId!==presentations.get(player.row)||player.fields.PLYR_ASSETNAME!==presentationAssetName(player.fields.FirstName,player.fields.LastName,presentations.get(player.row))||!Number.isSafeInteger(player.fields.PLYR_COMMENT)||player.fields.PLYR_COMMENT<0)throw new Error('Invalid generated identity/personality fields.');
    const firstPool=appearanceMix==='standard'?standardFirstNamePool(model.catalog,appearance).names:observedFirstNames(model.catalog,appearance,appearanceMix);
    const surnamePool=observedSurnamePool(model.catalog,appearance,appearanceMix);
    if(!firstPool.includes(player.fields.FirstName)||!validSurname(player.fields.LastName,player.provenance.surname,surnamePool.names)||Buffer.byteLength(player.fields.FirstName,'utf8')>17||Buffer.byteLength(player.fields.LastName,'utf8')>21)throw new Error('Generated name is not supported by its approved name pool/schema.');
    if([...Object.keys(observedPlayerState(source)),'LongSnapRating','RecruitingDealbreaker','JerseyNum'].some(field=>player.fields[field]!==finished.get(player.row)[field]))throw new Error('Generated finishing passes do not match the validated Standard jersey/long-snap/dealbreaker plan.');
    const name=normalizedName(`${player.fields.FirstName} ${player.fields.LastName}`);if(names.has(name))throw new Error('Duplicate generated name.');names.add(name);
    if(player.rawData!==(equipment?.byRow.get(player.row)?.rawData??selected.visual.raw))throw new Error('Generated visual data differs from its observed/compatibility-checked proposal.');
    const parsed=JSON.parse(player.rawData);if((face.source==='unique'?parsed.skinTone!==face.tone:Object.hasOwn(parsed,'skinTone'))||Object.hasOwn(parsed,'bodyType')||!parsed.loadouts?.some(loadout=>loadout.loadoutType==='PlayerOnField'))throw new Error('Conflicting appearance override in the preview.');
    byRow.delete(player.row);
  }
  if(byRow.size)throw new Error('A selected roster player was lost.');return true;
}
