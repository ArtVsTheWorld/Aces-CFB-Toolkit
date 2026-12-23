import {finalGeneratedChanges} from '../equipment/core/generatedCompatibility.js';
import {finishAccessoryColors} from './accessoryColors.js';
import {assertEquipmentUserProtection,equipmentUserProtectionAudit} from '../equipment/userProtection.js';
import {progressRange} from '../../services/toolProgress.js';
import {randomBytes} from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import {validateSavePath} from '../../services/files.js';
import {validatePickedSaveName} from '../../services/savePicker.js';
import {collectDonorSourcePlayers,loadEquipmentDonorSource} from '../equipment/donorSource.js';
import {equipmentSkipReporting} from '../equipment/skipReporting.js';
import {isOriginalEaPlayer,originalEaProtectionAudit} from '../../services/originalEaPlayers.js';
import {quickstartPlayerKey,equipmentDynastyId} from '../../services/quickstartMemory.js';
import {saveFingerprint,takePlan} from '../jersey/planStore.js';
import {normalizeEquipmentOptions} from '../equipment/runner.js';
import {playerSkinToneReader} from '../playerSkinTone.js';
import {DEFAULT_CUTOFF_PANTS_CAPS} from '../equipment/core/unlockedUniforms.js';
import {quickstartCutoffAudit} from './cutoffAudit.js';
import {collectEquipmentDonors,patchFreshmanEquipment,randomizerLowestEntries,mulberry32} from '../equipment/core/patcher.js';
import {applyGlobalEquipmentFixes,omitUnwornLowestCoverage} from '../equipment/core/globalFixes.js';
import {applyEquipmentPlan,buildRosterPlayerRows,buildTeamNames,buildTeamApparel,buildRosterPlayerApparel,buildRosterTeamNames,buildFcsTeamIndexes,loadEquipmentTables,snapshotVisualRawData,cacheEquipmentPlan,equipmentTeamColors,matchEquipmentPlayerFilters,normalizeEquipmentPlayerFilters,REDSHIRT_FILTERS} from '../equipment/shared.js';
import {equipmentPreviewChanges,summarizeVisualChanges,limitEquipmentPreview} from '../equipment/preview.js';
import {sf} from '../equipment/openSave.js';
import {displayPosition} from '../../../shared/localization.js';
import {equipmentDisplayValue,equipmentModContext} from '../equipment/catalog.js';
import {applyQuickstartSpecialistFixes} from './specialistFixes.js';
import SecondaryAccessoryTheme from '../../../shared/secondaryAccessoryTheme.cjs';
import {accessoryThemePreview} from '../equipment/core/secondaryAccessoryTheme.js';
import {applyQuickstartSleeveStyling} from './sleeveStyling.js';
import {quickstartVisorFits,simplifyQuickstartAccessories} from './accessoryStyling.js';
import {applyQuickstartQbGloves,capQuickstartQbGloves} from './qbGloves.js';
import {limitQuickstartHangingMouthpieces} from './mouthpieces.js';
import {finalizeTattooPositionAudit} from '../equipment/core/tattoos.js';
import {createVisualDraft,finalizeVisualDraft,finalizeRandomizedVisualDraft,allowAcceptedLowestMidriffs,sortVisualAssignments,retainRandomizerResults,retainPatcherResults} from '../equipment/visualDraft.js';
import {protectedTattooVisualRows} from '../equipment/realTattooProtection.js';
import {equipmentSettingsDonors} from '../equipment/preparationData.js';
import {loadEquipmentSettingsTables,prepareEquipment} from '../equipment/shared.js';
import {DEFAULT_VISOR_FREQUENCIES} from '../equipment/core/passSettings.js';
import {modPoolDefinitions,modPoolEditorCatalog} from '../equipment/core/modPools.js';
import { ACE_171_POOLS, ACE_190_POOLS, ACE_235_POOLS, ACE_195_POOLS } from '../equipment/aceInventory.js';
import EquipmentCollisions from '../../../shared/equipmentCollisions.cjs';
import {DEFAULT_MOUTHPIECE_POSITIONS,QUICKSTART_MOUTHPIECE_LIMITS} from '../equipment/core/mouthpieceSettings.js';

export const QUICKSTART_ID='equipment-quickstart',QUICKSTART_NAME='Equipment Quickstart';
function memoryFor(context){if(!context.quickstartMemory)throw Error('Quickstart player tracking is unavailable. Your save has not been changed.');return context.quickstartMemory;}
export function quickstartOptions(input={}){
  for(const key of ['unlocked','raw','gameday','specter','specterPool','protectOriginalEaPlayers','trueFreshmenOnly'])if(input[key]!==undefined&&typeof input[key]!=='boolean')throw Error('Choose options using the Quickstart checkboxes.');
  const ace=EquipmentCollisions.validateAce(input.ace,input.unlocked);
  const includedTeams=input.includedTeams??[];
  if(!Array.isArray(includedTeams)||includedTeams.some(team=>typeof team!=='string'||!team.trim()))throw Error('Choose recipient teams from the current save.');
  if(input.specterPool&&!input.specter)throw Error('Select Specter’s Helmets & Visors before enabling its pool.');
  const trueFreshmenOnly = input.trueFreshmenOnly === true;
  const playerFilters = normalizeEquipmentPlayerFilters(trueFreshmenOnly
    ? {...input,classes:['Freshman'],redshirtStatuses:REDSHIRT_FILTERS.true}
    : input);
  return {unlocked:input.unlocked===true,raw:input.raw===true,gameday:input.gameday===true,...(ace?{ace}:{}),...(input.specter?{specter:true}:{}),...(input.specterPool?{specterPool:true}:{}),protectOriginalEaPlayers:input.protectOriginalEaPlayers!==false,...(includedTeams.length?{includedTeams:[...new Set(includedTeams)]}:{}),playerFilters:{...playerFilters,trueFreshmenOnly}};
}
const QUICKSTART_CUSTOM_POOLS = Object.freeze({
  vanilla: ['neckwear','facepaint','waistPlaycalls'],
  unlocked: ['neckwear','facepaint'],
  raw: ['neckwear','necklaces','facepaint'],
  ace: ['neckwear','facepaint','qaElbowGear','qaShoulderPads','shortestSleeves','noseTape162','xenithBackplate',
    'lowLogoSocks','teamLogoHeadbands',...Object.keys(ACE_171_POOLS),'highRollPads','relaxedShortSleeve','whiteFaceMarks',...Object.keys(ACE_190_POOLS),...Object.keys(ACE_195_POOLS),...Object.keys(ACE_235_POOLS)]
});
const QUICKSTART_POOL_CHANGE_KEYS = ['vanillaChanges','unlockedChanges','rawChanges','equipmentTruckChanges','aceChanges','specterChanges'];
const AEA_CUTOFF_CAPS = Object.freeze({
  ...DEFAULT_CUTOFF_PANTS_CAPS, CB:60, FS:60, SS:60, WR:60, HB:35, LB:35, QB:25, TE:25, FB:25
});
let quickstartCatalog;
function quickstartPoolCatalog(options) {
  if (!options && quickstartCatalog) return quickstartCatalog;
  const catalog = modPoolEditorCatalog(options);
  const pools = Object.fromEntries(Object.entries(QUICKSTART_CUSTOM_POOLS).map(([source, ids]) =>
    [source, catalog[source].filter(category => ids.includes(category.id) && category.items.length)]));
  if (!options) quickstartCatalog = pools;
  return pools;
}
function quickstartPoolOverrides(overrides, mods) {
  const specter = mods.specterPool ? { specter: { helmets: { chance: 10 } } } : mods.specter ? {specter:{curry:{chance:0}}} : {};
  if (overrides === undefined) return mods.specter ? specter : undefined;
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) throw Error('Choose Quickstart equipment pools by category.');
  for (const [source, categories] of Object.entries(overrides)) {
    if (!Object.hasOwn(QUICKSTART_CUSTOM_POOLS, source) || !categories || typeof categories !== 'object' || Array.isArray(categories) ||
      Object.keys(categories).some(key => !QUICKSTART_CUSTOM_POOLS[source].includes(key))) {
      throw Error('Choose a supported Quickstart pool category.');
    }
    if (source !== 'vanilla' && !mods[source]) throw Error('Activate this source in Quickstart before customizing its pool.');
  }
  return { _version: 2, ...overrides, ...specter };
}
export function quickstartSettings(input){
  const mods=quickstartOptions(input);
  const randomizer={...normalizeEquipmentOptions({installedSources:input?.installedSources,top:30,classes:[],redshirtGroup:'all',protectOriginalEaPlayers:mods.protectOriginalEaPlayers,noDripProfile:true,usingUnlockedMod:mods.unlocked,usingAceEquipmentMod:mods.ace,usingRawAccessoriesMod:mods.raw,usingEquipmentTruckMod:mods.gameday,usingSpecterMod:mods.specter,modPools:quickstartPoolOverrides(input?.poolOverrides,mods)},true),quickstartFinishesGear:true,donorOnlyPositions:['K','P'],allowDonorOnlyNoDrip:true,donorOnlyGlovesPositions:['QB']};
  const patcher={...normalizeEquipmentOptions({installedSources:input?.installedSources,protectOriginalEaPlayers:mods.protectOriginalEaPlayers,helmetFix:true,...(mods.ace?{usingUnlockedMod:true,usingAceEquipmentMod:true}:{}),usingRawAccessoriesMod:mods.raw,visorFix:true,visorFrequencies:input?.visorFrequencies,usingEquipmentTruckMod:mods.gameday,pantsFix:true,rolledJerseyFix:true,sleeveCompatibilityFix:true,unlockedTattooFix:mods.unlocked,tattooFrequency:input?.tattooFrequency,fillFrequencies:{cutoffPants:mods.unlocked},unlockedMouthpieceFix:mods.unlocked,mouthpiecePositions:DEFAULT_MOUTHPIECE_POSITIONS,mouthpieceLimits:QUICKSTART_MOUTHPIECE_LIMITS,unlockedRecolorFix:mods.unlocked,secondaryAccessoryTheme:SecondaryAccessoryTheme.normalize(input?.secondaryAccessoryTheme,true),unlockedColorTheme:'team',tapeColorMode:'accessory',cutoffPantsFix:mods.unlocked,unlockedSocksFix:mods.unlocked},false),cutoffOutfitJersey:"Gear_JerseyStyle_RolledLow",quickstartVisorStyles:true,usingSpecterMod:mods.specter,quickstartSpecterPool:mods.specterPool};
  if (mods.ace) {
    patcher.cutoffPantsCaps = {...AEA_CUTOFF_CAPS};
    patcher.cutoffMidLengthPercent = 90;
  }
  patcher.clearCutoffTowels = true;
  patcher.pairArmSleeves = true;
  const explicitRecolorItems = new Set();
  if (input?.poolOverrides) {
    const defaults = modPoolDefinitions(randomizer);
    for (const [source, categories] of Object.entries(input.poolOverrides)) for (const [category, requested] of Object.entries(categories)) {
      if (!Array.isArray(requested?.items)) continue;
      const items = randomizer.modPools[source][category].items;
      const defaultItems = defaults[source].find(entry => entry.id === category).defaultItems;
      if (items.length !== defaultItems.length || items.some(item => !defaultItems.includes(item))) {
        for (const item of items) explicitRecolorItems.add(item);
      }
    }
  }
  return {mods,randomizer,patcher,explicitRecolorItems};
}
export function sampleQuickstartDonors(donors,limit=30){
  const groups=new Map();
  for(const donor of donors){
    if(!groups.has(donor.position))groups.set(donor.position,[]);
    groups.get(donor.position).push(donor);
  }
  return [...groups.values()].flatMap(group=>{
    group.sort((a,b)=>b.overall-a.overall||a.row-b.row);
    if(group.length<=limit)return group;
    return Array.from({length:limit},(_,i)=>group[Math.floor((i+.5)*group.length/limit)]);
  });
}
async function scope(loaded,memory,savePath,{protectOriginalEaPlayers,includedTeams=[],playerFilters},settingsOnly=false,externalDonors=null){
  const roster=buildRosterPlayerRows(loaded.players,loaded.teams,loaded.rosters),snapshot=memory.snapshot(await equipmentDynastyId(loaded.franchise),{savePath,players:loaded.players}),keys=new Map(),pending=new Set();let protectedPlayers=0,remembered=0,donorPlayersProtected=0;
  const blockedRows=loaded.userProtection.blockedPlayerRows;
  const recipients=new Set();
  const selectedTeams=new Set(includedTeams);
  const rosterNames=selectedTeams.size?buildRosterTeamNames(loaded.players,loaded.teams,loaded.rosters):null;
  if(selectedTeams.size){
    const available=new Set(prepareEquipment(loaded.teams.records).teams.map(team=>team.name));
    const unknown=includedTeams.filter(team=>!available.has(team));
    if(unknown.length)throw Error(`Team selection changed. Choose from the current save: ${unknown.join(', ')}.`);
  }
  const teamNames=buildTeamNames(loaded.teams.records),teamApparel=buildTeamApparel(loaded.teams.records),playerApparel=buildRosterPlayerApparel(loaded.players,loaded.teams,loaded.rosters),fcs=buildFcsTeamIndexes(loaded.teams.records);
  const preparedDonors=sampleQuickstartDonors(externalDonors ?? (settingsOnly ? equipmentSettingsDonors(loaded) :
    collectEquipmentDonors(loaded.players.records,loaded.visuals.records,loaded.visuals.header.tableId,{excludedPlayerRows:blockedRows,rosterRows:roster,fcsTeamIndexes:fcs,teamNames,teamApparel,playerApparel})));
  const donorRows=new Set(externalDonors ? [] : preparedDonors.map(donor=>donor.row));
  const skinToneOf = playerFilters.skinToneGroups.length ? playerSkinToneReader(loaded.visuals) : undefined;
  const matchesFilters = matchEquipmentPlayerFilters(playerFilters,skinToneOf);
  for(const row of roster){
    const record=loaded.players.records[row];
    if(!record||record.isEmpty||selectedTeams.size&&!selectedTeams.has(rosterNames.get(row))||!matchesFilters(record))continue;
    recipients.add(row);
    if(blockedRows.has(row))continue;
    if(protectOriginalEaPlayers&&isOriginalEaPlayer(record)){protectedPlayers++;continue;}
    if(donorRows.has(row)){donorPlayersProtected++;continue;}
    const key=quickstartPlayerKey(record,row);
    keys.set(row,key);
    if(snapshot.keys.has(key))remembered++;
    else pending.add(row);
  }
  return {roster,recipients,snapshot,keys,pending,protectedPlayers,remembered,donorPlayersProtected,donorRows,teamNames,teamApparel,playerApparel,fcs,preparedDonors};
}
// One finishing policy for Quickstart and newly generated rosters. Callers own
// their eligibility/memory; this function only updates the supplied visual drafts.
export function finishQuickstartEquipment({players,visuals,visualsTableId,settings,changes,seed,rosterRows,processedRows=new Set(changes.map(change=>change.target.row)),teamNames,recolorTeamNames=teamNames,accessoryPalettes,fcsTeamIndexes=new Set(),donorRows=new Set(),dynastyId,originalVisuals,runCorrections=action=>action()}){
  const recordRows=new Map(players.map((record,row)=>[record,row]));
  const nonSpecialist=record=>!['K','P'].includes(String(sf(record,'Position')).toUpperCase());
  const explicitRecolorItemsByVisual = new Map();
  if (settings.explicitRecolorItems?.size) {
    for (const change of changes) {
      const items = QUICKSTART_POOL_CHANGE_KEYS.flatMap(key => change[key] ?? [])
        .flatMap(addition => addition.newItem.split(' + '))
        .filter(asset => settings.explicitRecolorItems.has(asset));
      if (items.length) explicitRecolorItemsByVisual.set(change.visualsRow, new Set(items));
    }
  }
  const fixes=runCorrections(()=>applyGlobalEquipmentFixes(players,visuals,visualsTableId,{...settings.patcher,deferAccessoryRecolor:true,explicitRecolorItemsByVisual,quickstartTapeDefaults:true,canAddVisor:quickstartVisorFits,teamNames,recolorTeamNames,accessoryPalettes,fcsTeamIndexes,activePlayerRows:rosterRows,uniformPopulationEligible:nonSpecialist,eligiblePlayer:record=>processedRows.has(recordRows.get(record))&&nonSpecialist(record)}));
  applyQuickstartSpecialistFixes({players,visuals,visualsTableId,settings,rosterRows,processedRows,teamNames,fcsTeamIndexes},fixes);
  simplifyQuickstartAccessories({changes,visuals,originalVisuals,seed});
  applyQuickstartSleeveStyling({changes,players,visuals,visualsTableId,dynastyId,donorRows,protectOriginalEaPlayers:settings.mods.protectOriginalEaPlayers,unlocked:settings.mods.unlocked,raw:settings.mods.raw,ace:settings.mods.ace,patcherLowestEntries:fixes.lowestEntries});
  applyQuickstartQbGloves({changes,players,visuals,visualsTableId,protectOriginalEaPlayers:settings.mods.protectOriginalEaPlayers});
  const qbGlovePopulation=capQuickstartQbGloves({changes,players,visuals,visualsTableId,seed,activePlayerRows:rosterRows,protectOriginalEaPlayers:settings.mods.protectOriginalEaPlayers});
  const {finalizeAccessoryRecolor} = fixes;
  delete fixes.finalizeAccessoryRecolor;
  Object.assign(fixes,finalizeAccessoryRecolor());
  finishAccessoryColors({players,visuals,visualsTableId,settings,changes,donorRows,processedRows});
  return {fixes,qbGlovePopulation};
}
export async function prepareEquipmentQuickstart(context){
  const options = quickstartOptions(context.options);
  const useExternalDonors = Boolean(context.options?.donorSave), skinTone = options.playerFilters.skinToneGroups.length > 0;
  const loaded = await loadEquipmentSettingsTables(context.savePath,context.schemaPath,!useExternalDonors||skinTone,{skinTone});
  const s = await scope(loaded,memoryFor(context),context.savePath,options,true,useExternalDonors ? [] : null);
  const configuration=context.options?.includeConfiguration
    ? {...prepareEquipment(loaded.teams.records),defaultVisorFrequencies:DEFAULT_VISOR_FREQUENCIES,quickstartPoolCategories:quickstartPoolCatalog(context.options)}
    : {};
  const recipientCount = context.options?.includeConfiguration || context.options?.includeRecipientCount
    ? {matchedPlayers:s.recipients.size}
    : {};
  return {...configuration,...recipientCount,...(loaded.userProtection.playerRows.size?{rtgProtection:equipmentUserProtectionAudit(loaded)}:{}),newPlayers:s.pending.size,remembered:s.remembered,rememberedTotal:s.snapshot.keys.size,protectedPlayers:s.protectedPlayers,donorPlayersProtected:s.donorPlayersProtected,memoryScope:'dynasty'};
}
async function preview(context){
  const memory=memoryFor(context),fingerprint=saveFingerprint(context.savePath),settings=quickstartSettings(context.options);
  const donorPath=context.options?.donorSave ? validateSavePath(validatePickedSaveName(context.options.donorSave,'equipment-donor')) : null;
  if (donorPath && fs.realpathSync.native(donorPath).toLowerCase() === fs.realpathSync.native(context.savePath).toLowerCase()) {
    throw Error('Use Active Save, or choose a separate donor file.');
  }
  const donor=donorPath ? await loadEquipmentDonorSource(donorPath,context.schemaPath,context.options?.donorFingerprint) : null;
  const externalDonors=donor ? collectDonorSourcePlayers(donor) : null;
  if (donor && !externalDonors.length) throw Error('This file has no eligible on-roster upperclassman equipment donors.');
  const loaded=await loadEquipmentTables(context.savePath,context.schemaPath);
  const s=await scope(loaded,memory,context.savePath,settings.mods,false,externalDonors),seed=randomBytes(4).readUInt32LE();
  settings.randomizer.seed=seed;settings.patcher.seed=seed;
  const protectedTattoos=protectedTattooVisualRows(loaded,context.options?.installedSources);
  settings.patcher.protectedTattoos=protectedTattoos;
  const draft=createVisualDraft(loaded.visuals,protectedTattoos);loaded.visuals=draft.table;
  const {teamNames,teamApparel,playerApparel,fcs,preparedDonors}=s,before=snapshotVisualRawData(loaded.visuals.records);
  const recolorTeamNames=buildRosterTeamNames(loaded.players,loaded.teams,loaded.rosters);
  // Donor outfits stay frozen and selected donors never become recipients.
  const recordRows=new Map(loaded.players.records.map((record,row)=>[record,row]));
  const randomized=progressRange(25, 55, () => patchFreshmanEquipment(loaded.players.records,loaded.visuals.records,loaded.visuals.header.tableId,{...settings.randomizer,clearCutoffTowels:true,deferAccessoryColors:true,deferLowestMidriff:true,seed,teamNames,teamApparel,playerApparel,donorPlayerRecords:donor?.players.records ?? loaded.players.records,preparedDonors,recipientRosterRows:null,cleatRosterRows:s.roster,cleatTeamNames:recolorTeamNames,eligiblePlayer:record=>s.pending.has(recordRows.get(record)),fcsTeamIndexes:fcs,top:settings.randomizer.top,mixedChance:.30,crossMixedChance:.10,unlockedItemChance:.10,apply:true}));
  const processed=new Set(randomized.changes.map(change=>change.target.row));
  let {fixes,qbGlovePopulation}=finishQuickstartEquipment({players:loaded.players.records,visuals:loaded.visuals.records,visualsTableId:loaded.visuals.header.tableId,settings:{...settings,patcher:{...settings.patcher,deferLowestMidriff:true}},changes:randomized.changes,seed,rosterRows:s.roster,processedRows:processed,teamNames,recolorTeamNames,accessoryPalettes:equipmentTeamColors(loaded.teams.records),fcsTeamIndexes:fcs,donorRows:s.donorRows,dynastyId:s.snapshot.dynastyId,originalVisuals:before,runCorrections:action=>progressRange(55,82,action)});
  const limitHanging=()=>limitQuickstartHangingMouthpieces({players:loaded.players.records,visuals:loaded.visuals.records,
    visualsTableId:loaded.visuals.header.tableId,changes:randomized.changes,rosterRows:s.roster,originalVisuals:before,seed,settings});
  let hangingMouthpiecePopulation=limitHanging();
  const storage=progressRange(82,94,()=>finalizeRandomizedVisualDraft(draft,randomized.changes,settings.randomizer,mulberry32(seed^0x484f4f44)));
  retainRandomizerResults(randomized,storage.skippedRows);
  if(storage.skippedRows.size){
    // Skipped QBs retain their original gloves and consume the existing-player
    // allowance. Recheck the accepted population before freezing Apply.
    qbGlovePopulation=capQuickstartQbGloves({changes:randomized.changes,players:loaded.players.records,visuals:loaded.visuals.records,visualsTableId:loaded.visuals.header.tableId,seed,activePlayerRows:s.roster,protectOriginalEaPlayers:settings.mods.protectOriginalEaPlayers});
    const rechecked=limitHanging();
    for(const [group,stats]of Object.entries(rechecked)) stats.adjusted+=hangingMouthpiecePopulation[group]?.adjusted??0;
    hangingMouthpiecePopulation=rechecked;
    const recapped=progressRange(90,94,()=>finalizeVisualDraft(draft));
    if(recapped.skippedRows.size)throw Error('The final equipment safeguards could not be stored safely. Your save has not been written.');
    for(const assignment of storage.assignments)assignment.newValue=sf(loaded.visuals.records[assignment.row],'RawData');
  }
  const bareRows=allowAcceptedLowestMidriffs(storage.assignments,loaded.visuals.records,[...randomizerLowestEntries(randomized.changes),...fixes.lowestEntries],fixes.lowestMidriffOptions);
  omitUnwornLowestCoverage(fixes,bareRows);
  retainPatcherResults(fixes,loaded.players.records,loaded.visuals.header.tableId,storage.skippedRows,storage.assignments);
  const acceptedPlayers=new Set(randomized.changes.map(change=>change.target.row));
  for(const row of [...processed])if(!acceptedPlayers.has(row))processed.delete(row);
  const assignments=[],rows=[],donorAudits=new Map();
  const accessoryThemes = new Map(fixes.accessoryThemeChanges.map(change => [change.row, change.theme]));
  const cutoffTowels = new Map();
  for (const removal of fixes.cutoffPantsChanges) {
    if (removal.kind !== 'cutoff-towel' || /(?:^|_)None$/i.test(removal.oldItem) || removal.oldItem === 'Not Equipped') continue;
    if (!cutoffTowels.has(removal.row)) cutoffTowels.set(removal.row, []);
    cutoffTowels.get(removal.row).push(removal);
  }
  const displayContext=equipmentModContext(settings.randomizer.installedSources??settings.mods);
  const displayBrands=items=>(items??[]).map(item=>({...item,oldItem:equipmentDisplayValue(item.oldItem,displayContext),newItem:equipmentDisplayValue(item.newItem,displayContext)}));
  for(const change of randomized.changes){
    const newRaw=sf(loaded.visuals.records[change.visualsRow],'RawData'),oldRaw=before.get(change.visualsRow);
    const finalLoadouts=JSON.parse(newRaw).loadouts.filter(l=>l.loadoutType==='PlayerOnField');
    const theme = accessoryThemes.get(change.target.row);
    const lateSleeveEdits = change.lowestSleeveEdits ?? [];
    const recolors = [...(theme?.edits ?? []).map(edit => {
      const late = lateSleeveEdits.find(candidate => candidate.loadout === edit.loadout &&
        candidate.slot === edit.slot && candidate.oldItem === edit.newItem);
      return late ? {...edit,newItem:late.newItem} : edit;
    }), ...lateSleeveEdits];
    for(const key of QUICKSTART_POOL_CHANGE_KEYS)change[key]=finalGeneratedChanges(finalLoadouts,change[key]??[],displayContext,recolors);
    const accessoryTheme = accessoryThemePreview(theme, newRaw,
      [...(change.accessoryColors?.sleeveNotes ?? []), ...(change.lowestSleeveNotes ?? [])]);
    const {newRawData,noDrip,noDripChanges,...audit}=change;
    const towelRemovals = cutoffTowels.get(change.target.row) ?? [];
    donorAudits.set(change.target.row, {...audit, ...(accessoryTheme ? {accessoryTheme} : {}),
      ...(towelRemovals.length ? {cutoffTowelRemovals:towelRemovals} : {})});
    const previewChanges = equipmentPreviewChanges(oldRaw,newRaw,displayContext);
    for (const removal of towelRemovals) {
      const name = equipmentDisplayValue(removal.oldItem,displayContext);
      if (!previewChanges.some(edit => edit.type === 'Towel' && edit.currentValue === name && edit.proposedValue === 'Not Equipped')) {
        const type = 'Towel left off cutoff outfit';
        if (!previewChanges.some(edit => edit.type === type && edit.currentValue === name)) {
          previewChanges.push({type,currentValue:name,proposedValue:'Not Equipped'});
        }
      }
    }
    if(newRaw!==oldRaw)assignments.push({table:'visuals',row:change.visualsRow,field:'RawData',oldValue:oldRaw,newValue:newRaw});
    rows.push({row:change.target.row,team:recolorTeamNames.get(change.target.row)??change.target.team,player:change.target.firstName+' '+change.target.lastName,position:displayPosition(change.target.position),classYear:change.target.classYear,redshirtStatus:change.target.redshirtStatus,overall:change.target.overall,...(accessoryTheme ? {accessoryTheme} : {}),currentValue:change.crossPositionMixed?'Cross-position mix':change.mixed?'Multiple donors':'Single donor',proposedValue:'Quickstart equipment',donor:change.donorUses.map(use=>`${use.donor.firstName} ${use.donor.lastName} (${use.donor.team}) — ${use.group}`).join('; '),donorUses:change.donorUses,facePaint:(change.facePaint??[]).map(item=>({...item,displayName:equipmentDisplayValue(item.asset,displayContext)})),brandAssignments:displayBrands(change.brandAssignments),brandCorrections:displayBrands(change.brandCorrections),modPoolAdditions:{vanilla:change.vanillaChanges??[],unlocked:change.unlockedChanges??[],raw:change.rawChanges??[],eljax:change.equipmentTruckChanges??[],...(settings.mods.ace?{ace:change.aceChanges??[]}: {}),...(settings.mods.specter?{specter:change.specterChanges??[]}: {})},changes:previewChanges,visualRow:change.visualsRow,oldRaw,newRaw,fallbackNotes:change.fallbackNotes??[]});
  }
  rows.sort((a,b)=>a.team.localeCompare(b.team)||a.player.localeCompare(b.player)||a.row-b.row);
  sortVisualAssignments(assignments,storage.assignments);
  assertEquipmentUserProtection(loaded,assignments);
  const keys=[...processed].map(row=>s.keys.get(row));
  if(keys.some(key=>!key))throw Error('Quickstart player tracking did not match the generated preview. No save was written.');
  if(saveFingerprint(context.savePath)!==fingerprint)throw Error('The save changed while building Quickstart. Generate a new preview.');
  const skippedCount=randomized.skipped.length+randomized.storageSkipped;
  if(donor && saveFingerprint(donorPath)!==donor.donorFingerprint)throw Error('The donor file changed while building Quickstart. Reload it and run Preview again.');
  const warnings=skippedCount?[`${skippedCount.toLocaleString()} players skipped.`]:[];
  const previewRows=rows.map(({oldRaw,newRaw,...row})=>row);
  const details={tattooFrequency:finalizeTattooPositionAudit(fixes.tattooAudit,storage.assignments),seed,protectOriginalEaPlayers:settings.mods.protectOriginalEaPlayers,mods:settings.mods,top:settings.randomizer.top,totalPreviewRows:rows.length,changes:limitEquipmentPreview(previewRows),newPlayers:s.pending.size,remembered:s.remembered,protectedPlayers:s.protectedPlayers,donorPlayersProtected:s.donorPlayersProtected,skipped:skippedCount,storageSkipped:randomized.storageSkipped,warnings,protection:originalEaProtectionAudit([...s.recipients].map(row=>loaded.players.records[row]),settings.mods.protectOriginalEaPlayers),qbGlovePopulation,populationSafeguards:fixes.populationSafeguards,unlockedTattooPopulation:fixes.unlockedTattooPopulation,canApply:processed.size>0};
  details.donorSource=donor ? {name:path.basename(donorPath),kind:donor.donorKind,eligible:externalDonors.length} : null;
  details.donorSkipReasons=equipmentSkipReporting(randomized.skipped,new Set()).skippedReasons;
  const changedPlayers=rows.filter(row=>row.oldRaw!==row.newRaw).length;
  details.matchedPlayers=s.recipients.size;
  details.eligiblePlayers=s.pending.size;
  details.changedPlayers=changedPlayers;
  details.unchangedPlayers=rows.length-changedPlayers;
  details.hangingMouthpiecePopulation=hangingMouthpiecePopulation;
  details.cutoffPopulation=quickstartCutoffAudit(loaded.players.records,loaded.visuals.records,
    loaded.visuals.header.tableId,s.recipients,before,settings.patcher);
  if(loaded.userProtection.playerRows.size){details.rtgProtection=equipmentUserProtectionAudit(loaded);warnings.push("Your RTG player is protected and will not be changed.");}
  const {noDripProfile,noDripPercentages,allowDonorOnlyNoDrip,...reportedRandomizerSettings}=settings.randomizer;
  const report={prefix:'equipment-quickstart-report',headings:['Team','Player','Position','ClassYear','RedshirtStatus','Overall','PlayerRow','CharacterVisualsRow','ChangedSlotsAndMetadata','BeforeRawData','AfterRawData','DonorAuditJSON','Seed','QuickstartOptionsJSON','RandomizerOptionsJSON','PatcherOptionsJSON','PopulationCapsAuditJSON','TrackingAuditJSON','SkippedPlayers'],rows:rows.map((row,i)=>[row.team,row.player,row.position,row.classYear,row.redshirtStatus,row.overall,row.row,row.visualRow,summarizeVisualChanges(row.oldRaw,row.newRaw),row.oldRaw,row.newRaw,JSON.stringify(donorAudits.get(row.row)),seed,i===0?JSON.stringify({...settings.mods,donorSource:details.donorSource}):'',i===0?JSON.stringify(reportedRandomizerSettings):'',i===0?JSON.stringify(settings.patcher):'',i===0?JSON.stringify({equipment:fixes.populationSafeguards,tattoos:fixes.unlockedTattooPopulation,qbGloves:qbGlovePopulation,hangingMouthpieces:hangingMouthpiecePopulation,cutoffPants:details.cutoffPopulation}):'',i===0?JSON.stringify({scope:'dynasty',leagueId:s.snapshot.dynastyId,playerIdentityVersion:2,alreadyRemembered:s.remembered,newPlayers:s.pending.size,playersToRemember:keys.length}):'',i===0?skippedCount:''])};
  const result={status:'preview',mode:'preview',resultKind:QUICKSTART_ID,savePath:loaded.savePath,backupPath:null,reportPath:context.reports.create({...report,toolId:QUICKSTART_ID,toolName:QUICKSTART_NAME}),summary:[{label:'Players with changes',value:changedPlayers},{label:'Matches in selected scope',value:s.recipients.size},{label:'Eligible new players',value:s.pending.size},{label:'Processed with no change',value:details.unchangedPlayers},{label:'Already equipped',value:s.remembered},{label:'Original EA players protected',value:s.protectedPlayers},{label:'Players skipped',value:skippedCount}],historySummary:[{label:'Players equipped',value:rows.length}],details};
  const planId=cacheEquipmentPlan({donorSource:donor ? {path:donorPath,fingerprint:donor.donorFingerprint} : null,dnaRecipients:[...processed].map(String),toolId:QUICKSTART_ID,toolName:QUICKSTART_NAME,savePath:loaded.savePath,saveFingerprint:fingerprint,assignments,previewRows,report,result,needsVisuals:true,quickstartTracking:{...s.snapshot,keys}});
  return {...result,planId};
}
export async function runEquipmentQuickstart(context){
  if(context.mode==='preview')return preview(context);
  if(context.mode!=='apply')throw Error('Run mode must be preview or apply.');
  const memory=memoryFor(context);
  return memory.exclusive(async()=>{
    const plan=takePlan(context.options?.planId);if(plan.toolId!==QUICKSTART_ID||!plan.quickstartTracking)throw Error('This preview does not belong to Equipment Quickstart.');
    if(path.resolve(plan.savePath)!==path.resolve(context.savePath))throw Error('This preview does not belong to the Active Save.');
    if(!plan.result.details.canApply)throw Error('There are no new players to equip.');
    const staged=memory.stage(plan.quickstartTracking.dynastyId,plan.quickstartTracking.keys,plan.quickstartTracking.revision,plan.quickstartTracking);
    try{
      const result=await applyEquipmentPlan({...context,toolId:QUICKSTART_ID});
      try{const count=staged.commit();return {...result,details:{...result.details,trackingSaved:true,rememberedAfter:count}};}
      catch(error){staged.cancel();return {...result,details:{...result.details,trackingSaved:false,trackingError:String(error.message),warnings:[...result.details.warnings,'Equipment was applied, but player memory could not be saved. Do not rerun Quickstart until the tracking-file problem is resolved.']}};}
    }catch(error){staged.cancel();throw error;}
  });
}
