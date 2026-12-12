import fs from 'node:fs';
import {randomBytes} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import {equipmentPreviewChanges} from './preview.js';
import {cleanModOutfit, cleanupSources, cleanupNames} from './selectiveCleanup.js';
import {buildRosterPlayerApparel, buildRosterTeamNames, applyEquipmentPlan, loadEquipmentTables, EQUIPMENT_SETTINGS_FIELDS} from './shared.js';
import {parseRef, sf} from './openSave.js';
import {createVisualDraft, finalizeVisualDraft} from './visualDraft.js';
import {mulberry32} from './core/patcher.js';
import {fitAxiomVisor} from './core/helmets.js';
import {isTattooElement, protectedTattooVisualRows} from './realTattooProtection.js';
import {assertEquipmentUserProtection} from './userProtection.js';
import {originalEaIdentity} from '../../services/originalEaPlayers.js';
import {saveFingerprint, storePlan} from '../jersey/planStore.js';
import {displayPosition} from '../../../shared/localization.js';

const toolId = 'equipment-reset', toolName = 'Equipment Reset';
// Reference checked against the native official 2026 roster. Other snapshots
// require independent verification before their gear can be called vanilla.
const officialRoster = '0482f37a389496fafac5f928ca5e0ecbbc5afe3db43b7cb1876e0412250b410a';
const onField = loadout => loadout?.loadoutType === 'PlayerOnField';
const identityKey = player => String(sf(player, 'PLYR_ASSETNAME') ?? '').trim();
const name = player => `${sf(player,'FirstName')} ${sf(player,'LastName')}`;
const wearable = element => element?.slotType !== 'CharacterBodyType' && !isTattooElement(element);

let vanillaRoster;
function readVanillaRoster() {
  if (vanillaRoster) return vanillaRoster;
  const file = new URL('../../data/vanillaEquipmentReference.json.gz',import.meta.url);
  const reference = JSON.parse(gunzipSync(fs.readFileSync(file),{maxOutputLength:48*1024*1024}));
  if (reference.version !== 1 || reference.officialHash !== officialRoster || reference.players?.length !== 11730) {
    throw Error('The bundled vanilla equipment reference could not be verified.');
  }
  const byAsset = new Map(), byPosition = new Map(), byTeamPosition = new Map();
  for (const donor of reference.players) {
    if (donor.asset) byAsset.set(donor.asset, byAsset.has(donor.asset) ? null : donor);
    if (!byPosition.has(donor.position)) byPosition.set(donor.position, []);
    byPosition.get(donor.position).push(donor);
    const teamPosition = `${donor.team}|${donor.position}`;
    if (!byTeamPosition.has(teamPosition)) byTeamPosition.set(teamPosition, []);
    byTeamPosition.get(teamPosition).push(donor);
  }
  return vanillaRoster = {byAsset, byPosition, byTeamPosition};
}

function replaceOutfits(before, donor, protectTattoos) {
  const document = structuredClone(before);
  const outfits = document.loadouts.filter(onField);
  if (!outfits.length || outfits.some(outfit=>!Array.isArray(outfit.loadoutElements))) return null;
  // Keep each recipient layer and its body metadata. Native alternates use
  // the same donor's primary gear when there is no corresponding outfit.
  for (const [index, outfit] of outfits.entries()) {
    const retained = outfit.loadoutElements.filter(element=>!wearable(element));
    outfit.loadoutElements = [...structuredClone(donor.outfits[index] ?? donor.outfits[0]), ...retained];
    fitAxiomVisor(outfit.loadoutElements);
  }
  if (!protectTattoos) for (const loadout of document.loadouts) {
    if (Array.isArray(loadout?.loadoutElements)) {
      loadout.loadoutElements = loadout.loadoutElements.filter(element=>!isTattooElement(element));
    }
  }
  return document;
}

export async function runEquipmentReset(context) {
  if (context.mode === 'apply') return applyEquipmentPlan({...context,toolId});
  if (context.mode !== 'preview') throw Error('Choose Preview or Apply.');
  const {savePath, schemaPath, options = {}, reports} = context;
  const cleanup = cleanupSources(options);
  const source = cleanup ? null : readVanillaRoster();
  const fingerprint = saveFingerprint(savePath);
  const loaded = await loadEquipmentTables(savePath,schemaPath,true,true,EQUIPMENT_SETTINGS_FIELDS);
  const protectedTattoos = protectedTattooVisualRows(loaded,options.installedSources);
  const draft = createVisualDraft(loaded.visuals,protectedTattoos);
  const teams = buildRosterTeamNames(loaded.players,loaded.teams,loaded.rosters);
  const brands = cleanup?.has('unlocked') ? buildRosterPlayerApparel(loaded.players,loaded.teams,loaded.rosters) : null;
  const rowOf = player => {
    const ref = parseRef(sf(player,'CharacterVisuals'));
    return ref?.tableId === loaded.visuals.header.tableId ? ref.row : null;
  };
  const owners = new Map();
  for (const player of loaded.players.records) {
    if (!player || player.isEmpty) continue;
    const visual = rowOf(player);
    if (visual !== null) owners.set(visual,(owners.get(visual) ?? 0) + 1);
  }
  const seed = randomBytes(4).readUInt32LE();
  const random = mulberry32(seed);
  const proposals = new Map(), skipped = [];
  let restored = 0, randomized = 0, fallback = 0, unchanged = 0;
  for (const [row, player] of loaded.players.records.entries()) {
    if (!player || player.isEmpty || !sf(player,'FirstName') || !sf(player,'LastName')) continue;
    const visual = rowOf(player);
    const info = {row, player:name(player), team:teams.get(row) ?? 'Not on an active roster',
      position:displayPosition(sf(player,'Position')), overall:sf(player,'OverallRating'),
      classYear:sf(player,'SchoolYear'), redshirtStatus:sf(player,'RedshirtStatus')};
    const skip = reason => skipped.push({...info,reason});
    if (loaded.userProtection.blockedPlayerRows.has(row) || loaded.userProtection.visualRows.has(visual)) {
      skip('Road to Glory player protected');
      continue;
    }
    const record = loaded.visuals.records[visual];
    if (!record || record.isEmpty) {
      if (teams.has(row)) skip('Active player has no readable equipment record');
      continue;
    }
    if (owners.get(visual) !== 1) {
      skip('Equipment record is shared');
      continue;
    }
    if (cleanup) {
      const original = sf(record,'RawData'), tattoosProtected = protectedTattoos.has(visual);
      let before;
      try { before = JSON.parse(original); } catch { skip('Unreadable equipment record'); continue; }
      if (!Array.isArray(before?.loadouts) || before.loadouts.some(layer=>!layer ||
          (layer.loadoutElements != null && (!Array.isArray(layer.loadoutElements) || layer.loadoutElements.some(el=>!el))))) {
        skip('Unrecognized equipment record'); continue;
      }
      const {after, method, reason} = cleanModOutfit(before,cleanup,{
        position:sf(player,'Position'), branding:brands?.get(row), tattoosProtected
      });
      if (reason) { skip(reason); continue; }
      if (!after) { unchanged++; continue; }
      draft.table.records[visual].RawData = JSON.stringify(after);
      proposals.set(visual,{...info,original,visual,tattoosProtected,method});
      continue;
    }
    const ea = originalEaIdentity(player);
    const originalDonor = ea.status === 'original' ? source.byAsset.get(identityKey(player)) : null;
    const exact = originalDonor?.name.trim().toLowerCase() === name(player).trim().toLowerCase();
    const position = sf(player,'Position');
    let donor = exact ? originalDonor : null;
    if (!donor) {
      const pool = source.byTeamPosition.get(`${sf(player,'TeamIndex')}|${position}`) ?? source.byPosition.get(position) ?? [];
      if (!pool.length) {
        skip('No vanilla donor for this position');
        continue;
      }
      donor = pool[Math.floor(random() * pool.length)];
    }
    try {
      const original = sf(record,'RawData'), before = JSON.parse(original);
      const tattoosProtected = protectedTattoos.has(visual);
      const after = replaceOutfits(before,donor,tattoosProtected);
      if (!after) { skip('No verified on-field outfit'); continue; }
      if (isDeepStrictEqual(before,after)) { unchanged++; continue; }
      draft.table.records[visual].RawData = JSON.stringify(after);
      proposals.set(visual,{...info,original,visual,exact,eaFallback:(ea.status==='original'||ea.status==='conflict')&&!exact,tattoosProtected,donor:donor.name,donorPosition:displayPosition(donor.position)});
    } catch { skip('Equipment data could not be read safely'); }
  }
  const {assignments,skippedRows} = finalizeVisualDraft(draft, undefined, cleanup ? proposals : undefined);
  assertEquipmentUserProtection(loaded,assignments);
  for (const visual of skippedRows) {
    const {row,team,player,position} = proposals.get(visual);
    skipped.push({row,team,player,position,reason:'The revised equipment could not be stored safely'});
  }
  const rows = assignments.map(assignment=>{
    const {original,visual,exact,eaFallback,...info} = proposals.get(assignment.row);
    if (cleanup) return {...info, changes:equipmentPreviewChanges(original,assignment.newValue,{usingAceEquipmentMod:true})};
    if (exact) restored++; else if (eaFallback) fallback++; else randomized++;
    return {...info, method:exact ? 'Restore original outfit' : eaFallback ? 'Copy vanilla outfit for unmatched EA player' : 'Copy vanilla outfit',
      changes:equipmentPreviewChanges(original,assignment.newValue)};
  });
  if (saveFingerprint(savePath) !== fingerprint) throw Error('The save changed during Preview. Run Preview again.');
  const report = {prefix:cleanup?'equipment-cleanup-report':'equipment-reset-report',toolId,toolName,
    headings:['Player Row','Team','Player','Position','Method','Vanilla Donor','Donor Position','Tattoos Protected','Reason','Before','After','Seed'],
    rows:[...rows.map((info,index)=>{
      const assignment = assignments[index];
      return [info.row,info.team,info.player,info.position,info.method,info.donor ?? '',info.donorPosition ?? '',info.tattoosProtected,'',assignment.oldValue,assignment.newValue,seed];
    }),...skipped.map(info=>[info.row,info.team,info.player,info.position,'Skipped','','','',info.reason,'','',seed])]};
  const summary = cleanup ? [{label:'Players cleaned up',value:rows.length},
    {label:'No selected gear',value:unchanged},{label:'Players skipped',value:skipped.length}]
    : [{label:'Original EA outfits restored',value:restored},{label:'Vanilla outfits copied',value:randomized},
    {label:'EA players given a vanilla fallback',value:fallback},{label:'Already unchanged',value:unchanged},{label:'Players skipped',value:skipped.length},
    {label:'Tattoo-protected equipment records',value:protectedTattoos.size}];
  const result = {resultKind:toolId,mode:'preview',status:'preview',savePath,backupPath:null,summary,historySummary:summary,
    reportPath:reports.create(report),details:{...(cleanup ? {cleanupMods:cleanupNames(cleanup),cleanupSkipped:skipped.length} : {}),canApply:rows.length > 0,totalPreviewRows:rows.length,changes:rows.slice(0,100),
      warnings:skipped.length ? [cleanup
        ? `${skipped.length.toLocaleString()} players skipped. See the report for names and reasons.`
        : 'Some players could not be reset safely. See the report for the names and reasons.'] : []}};
  if (saveFingerprint(savePath) !== fingerprint) throw Error('The save changed while writing the review. Run Preview again.');
  return {...result,planId:storePlan({toolId,toolName,savePath,saveFingerprint:fingerprint,needsVisuals:true,assignments,report,result,
    previewRows:rows})};
}
