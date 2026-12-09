import {toolProgress, toolProgressCount, progressRange} from '../../services/toolProgress.js';
import {isOriginalEaPlayer,originalEaProtectionEnabled} from '../../services/originalEaPlayers.js';
import path from "node:path";
import { createBackup } from "../../services/files.js";
import { openCfb27Save, readTables, PLAYER_TABLE_UID, TEAM_TABLE_UID, VISUALS_TABLE_UID, availableTeams } from "../../services/save.js";
import { completePlan, saveFingerprint, storePlan, takePlan } from "../jersey/planStore.js";
import { parseRef, sf } from "./openSave.js";
import { installVisualsWriteSafety, saveEquipmentCandidate, snapshotVisualsForVerification } from "./visualsSafety.js";
import { isVisualOverflowStorage } from "./visualStorage.js";
import { accessorySwatches } from "./teamAccessoryColors.js";
import {assertEquipmentAssetWrites} from "./assetWriteSafety.js";
import {buildEquipmentUserProtection,assertEquipmentUserProtection,EQUIPMENT_USER_TABLE_UID,EQUIPMENT_FRANCHISE_TABLE_UID} from './userProtection.js';
import {memoForPreparation} from '../../services/preparationSession.js';

import {matchesSkinTone, normalizeSkinToneGroups} from "../playerSkinTone.js";

export {VISUALS_TABLE_UID};
export const ROSTER_TABLE_UID = 461505069;
export const SEASON_INFO_TABLE_UID = 3123991521;
export const VALID_POSITIONS = ["QB", "HB", "FB", "WR", "TE", "LT", "LG", "C", "RG", "RT", "LE", "RE", "DT", "LOLB", "MLB", "ROLB", "CB", "FS", "SS", "K", "P"];
export const VALID_CLASSES = ["Freshman", "Sophomore", "Junior", "Senior"];
export const VALID_BODY_TYPES = ["Standard", "Lean", "Thin", "Muscular", "Heavy"];
export const REDSHIRT_FILTERS = Object.freeze({ true: ["Eligible", "Current"], redshirt: ["Previous"] });
// Retain season metadata for displays; equipment editing has no week/stage gate.
export function validateEquipmentSeason(record) {
  const type = String(sf(record, "CurrentWeekType") ?? ""), week = Number(sf(record, "CurrentWeek")), postWeeks = Number(sf(record, "PostSeasonNumWeeks"));
  return { currentWeekType: type, currentWeek: Number.isFinite(week)?week:null, postSeasonWeeks: Number.isFinite(postWeeks)?postWeeks:null };
}
// Settings pages do not use player ratings, abilities or history. Keep this
// limited read separate from the full tables used by every Preview and Apply.
export const EQUIPMENT_SETTINGS_FIELDS=Object.freeze({
  players:Object.freeze(['FirstName','LastName','Position','SchoolYear','RedshirtStatus','CharacterBodyType','CharacterVisuals','TeamIndex','OverallRating','JerseyNum','JerseyNumber','PLYR_ASSETNAME','PresentationId']),
  teams:Object.freeze(['TeamIndex','DisplayName','LongName','ShortName','TeamApparel','Roster','AssetName','UniformAssetName','IsTeamBuilder',...['','2'].flatMap(suffix=>['R','G','B'].map(channel=>'TEAM_BACKGROUNDCOLOR'+channel+suffix))]),
  seasonInfo:Object.freeze(['CurrentWeekType','CurrentWeek','PostSeasonNumWeeks'])
});
export const loadEquipmentSettingsTables=(savePath,schemaPath,visuals=true,{skinTone=false}={})=>loadEquipmentTables(
  savePath,schemaPath,visuals,true,skinTone
    ? {...EQUIPMENT_SETTINGS_FIELDS,players:[...EQUIPMENT_SETTINGS_FIELDS.players,'GenericHeadAssetName']}
    : EQUIPMENT_SETTINGS_FIELDS
);
export async function loadEquipmentTables(savePath, schemaPath, visuals = true, enforceSeason = true, fields = {}) {
  const opened=await openCfb27Save(savePath,schemaPath);
  const tables=await readTables(opened.franchise,{players:PLAYER_TABLE_UID,teams:TEAM_TABLE_UID,rosters:ROSTER_TABLE_UID,franchiseUsers:EQUIPMENT_USER_TABLE_UID,franchiseInfo:EQUIPMENT_FRANCHISE_TABLE_UID,...(enforceSeason?{seasonInfo:SEASON_INFO_TABLE_UID}:{}),...(visuals?{visuals:VISUALS_TABLE_UID}:{})},{...fields,franchiseUsers:['UserEntity'],franchiseInfo:['LeagueOwner']});
  const userProtection=buildEquipmentUserProtection(tables);
  const season=enforceSeason?validateEquipmentSeason(tables.seasonInfo.records.find(record=>record&&!record.isEmpty)):null;
  if(tables.visuals){
    const owners=new Set(tables.players.records.filter(record=>!record.isEmpty).map(record=>parseRef(sf(record,'CharacterVisuals'))).filter(ref=>ref?.tableId===tables.visuals.header.tableId).map(ref=>ref.row));
    installVisualsWriteSafety(tables.visuals,owners);
  }
  return {...opened,...tables,season,userProtection};
}
export function validateTable(table, fields, label) { const sample = table.records.find(record => record && !record.isEmpty); if (!sample || fields.some(field => sf(sample, field) === undefined)) throw new Error(`${label} table does not contain the expected fields.`); }
export function buildTeamNames(records) { const names = new Map(); records.forEach((record, row) => { if (!record || record.isEmpty) return; const name = String(sf(record, "DisplayName") || sf(record, "LongName") || sf(record, "ShortName") || `Team ${row}`); const index = Number(sf(record, "TeamIndex")); if (Number.isInteger(index)) names.set(index, name); if (!names.has(row)) names.set(row, name); }); return names; }
export function buildTeamApparel(records) {
  const map = new Map();
  // Player.TeamIndex is a game index, not a Team-table row. Explicit indexes
  // must win over every row-number fallback, including rows encountered later.
  for (const record of records) {
    if (!record || record.isEmpty) continue;
    const index = Number(sf(record, "TeamIndex")), brand = String(sf(record, "TeamApparel") ?? "").trim().toLowerCase();
    if (brand && Number.isInteger(index)) map.set(index, brand);
  }
  records.forEach((record, row) => {
    if (!record || record.isEmpty || map.has(row)) return;
    const brand = String(sf(record, "TeamApparel") ?? "").trim().toLowerCase();
    if (brand) map.set(row, brand);
  });
  return map;
}
export function buildRosterPlayerApparel(players, teams, rosters) {
  return memoForPreparation(teams?.records, 'roster-player-apparel', () => rosterPlayerApparel(players,teams,rosters),
    apparel => new Map(apparel));
}
function rosterPlayerApparel(players, teams, rosters) {
  const brands = new Map(), playerTableId = Number(players?.header?.tableId), rosterTableId = Number(rosters?.header?.tableId);
  if (!Number.isInteger(playerTableId) || !Number.isInteger(rosterTableId)) return brands;
  for (const team of teams?.records ?? []) {
    if (!team || team.isEmpty) continue;
    const brand = String(sf(team, "TeamApparel") ?? "").trim().toLowerCase(), rosterRef = parseRef(sf(team, "Roster"));
    if (!brand || rosterRef?.tableId !== rosterTableId) continue;
    const roster = rosters.records[rosterRef.row]; if (!roster || roster.isEmpty) continue;
    const size = Number.isInteger(Number(roster.arraySize)) ? Number(roster.arraySize) : Object.keys(roster._fields ?? {}).length;
    for (let index = 0; index < size; index++) {
      const ref = parseRef(sf(roster, `Player${index}`)); if (ref?.tableId !== playerTableId) continue;
      brands.set(ref.row, brands.has(ref.row) && brands.get(ref.row) !== brand ? null : brand);
    }
  }
  return brands;
}
export function buildFcsTeamIndexes(records) { const set = new Set(); records.forEach((record, row) => { if (!record || record.isEmpty || !/^FCS\b/i.test(String(sf(record, "DisplayName") ?? "").trim())) return; const index = Number(sf(record, "TeamIndex")); set.add(Number.isInteger(index) ? index : row); }); return set; }
export function resolveTeamIndexes(records, requested = []) { const set = new Set(), unmatched = []; for (const requestedName of requested) { const wanted = requestedName.trim().toLowerCase(); let matched = false; records.forEach((record, row) => { if (!record || record.isEmpty) return; const names = [sf(record, "DisplayName"), sf(record, "LongName"), sf(record, "ShortName")].filter(Boolean).map(value => String(value).trim().toLowerCase()); if (!names.includes(wanted)) return; matched = true; const index = Number(sf(record, "TeamIndex")); set.add(Number.isInteger(index) ? index : row); }); if (!matched) unmatched.push(requestedName); } if (unmatched.length) throw new Error(`Unknown team name(s): ${unmatched.join(", ")}. Use the exact team display name.`); return set; }
export function prepareEquipment(records) { return { teams: availableTeams(records), positions: VALID_POSITIONS, classes: VALID_CLASSES, bodyTypes: VALID_BODY_TYPES }; }
export function equipmentTeamColors(records) {
  const result = {};
  for (const record of records) {
    if (!record || record.isEmpty) continue;
    const name = String(sf(record, "DisplayName") || sf(record, "LongName") || sf(record, "ShortName") || "").trim().toLowerCase();
    if (name) result[name] = accessorySwatches(record);
  }
  return result;
}
export function buildRosterPlayerRows(players, teams, rosters) {
  const index = rosterPlayerIndex(players, teams, rosters);
  return new Set(index.rows);
}
export function buildRosterTeamNames(players, teams, rosters, activeRows) {
  const index = rosterPlayerIndex(players, teams, rosters);
  if (activeRows) for (const row of index.rows) activeRows.add(row);
  return new Map(index.names);
}
function rosterPlayerIndex(players, teams, rosters) {
  return memoForPreparation(teams?.records, 'roster-player-index', () => buildRosterPlayerIndex(players,teams,rosters));
}
function buildRosterPlayerIndex(players, teams, rosters) {
  const names = new Map(), rows = new Set();
  const playerTableId = Number(players?.header?.tableId), rosterTableId = Number(rosters?.header?.tableId);
  if (!Number.isInteger(playerTableId) || !Number.isInteger(rosterTableId)) return {names, rows};
  for (const team of teams?.records ?? []) {
    if (!team || team.isEmpty) continue;
    const name = String(sf(team, "DisplayName") || sf(team, "LongName") || sf(team, "ShortName") || "").trim(), rosterRef = parseRef(sf(team, "Roster"));
    if (rosterRef?.tableId !== rosterTableId) continue;
    const roster = rosters.records[rosterRef.row]; if (!roster || roster.isEmpty) continue;
    const size = Number.isInteger(Number(roster.arraySize)) ? Number(roster.arraySize) : Object.keys(roster._fields ?? {}).length;
    for (let index = 0; index < size; index++) {
      const playerRef = parseRef(sf(roster, `Player${index}`)); if (playerRef?.tableId !== playerTableId) continue;
      rows.add(playerRef.row);
      if (!name) continue;
      names.set(playerRef.row, names.has(playerRef.row) && names.get(playerRef.row) !== name ? null : name);
    }
  }
  return {names, rows};
}
export function snapshotVisualRawData(records) { return new Map(records.map((record, row) => [row, record && !record.isEmpty && !isVisualOverflowStorage(record) ? sf(record, "RawData") : undefined])); }
export function splitList(value) { return Array.isArray(value) ? value.map(String).map(v => v.trim()).filter(Boolean) : String(value ?? "").split(",").map(v => v.trim()).filter(Boolean); }
export function validateSeed(value) { const seed = Number(value); if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error("Random seed must be a whole number from 0 through 4,294,967,295."); return seed; }
export function normalizeEquipmentPlayerFilters(options = {}, includeBodyTypes = false) {
  const allowed = (key, valid, label) => {
    const lookup = new Map(valid.map(value => [value.toLowerCase(), value]));
    return splitList(options[key]).map(value => {
      const match = lookup.get(value.toLowerCase());
      if (!match) throw Error(`Invalid ${label}: ${value}.`);
      return match;
    });
  };
  const overall = (key, label) => {
    const value = options[key];
    if (value === '' || value === undefined) return null;
    const number = Number(value);
    if (!Number.isInteger(number) || number < 0 || number > 99) throw Error(`${label} overall must be a whole number from 0 through 99.`);
    return number;
  };
  const minimumOverall = overall('minimumOverall', 'Minimum'), maximumOverall = overall('maximumOverall', 'Maximum');
  if (minimumOverall !== null && maximumOverall !== null && minimumOverall > maximumOverall) throw Error('Minimum overall cannot be greater than maximum overall.');
  const group = String(options.redshirtGroup ?? 'all');
  const redshirtStatuses = options.redshirtStatuses !== undefined ? splitList(options.redshirtStatuses)
    : group === 'all' ? [] : Object.hasOwn(REDSHIRT_FILTERS,group) ? REDSHIRT_FILTERS[group] : null;
  if (!redshirtStatuses) throw Error('Redshirt group must be all, true, or redshirt.');
  if (redshirtStatuses.some(value => !['Eligible','Current','Previous'].includes(value))) throw Error('Invalid redshirt status.');
  return {
    positions: allowed('positions', VALID_POSITIONS, 'position'),
    classes: allowed('classes', VALID_CLASSES, 'class year'),
    bodyTypes: includeBodyTypes ? allowed('bodyTypes', VALID_BODY_TYPES, 'body type').map(value => value === 'Lean' ? 'Freshman' : value) : [],
    redshirtStatuses, minimumOverall, maximumOverall, skinToneGroups: normalizeSkinToneGroups(options.skinToneGroups)
  };
}

export function matchEquipmentPlayerFilters(options, skinToneOf) {
  const fields = [['Position',options.positions],['SchoolYear',options.classes],
    ['CharacterBodyType',options.bodyTypes],['RedshirtStatus',options.redshirtStatuses]];
  const selected = fields.filter(([, values]) => values.length)
    .map(([field, values]) => [field, new Set(values.map(value => value.toLowerCase()))]);
  return record => {
    if (!selected.every(([field, values]) => values.has(String(sf(record, field) ?? '').toLowerCase()))) return false;
    if (options.minimumOverall !== null || options.maximumOverall !== null) {
      const overall = Number(sf(record, 'OverallRating'));
      if (options.minimumOverall !== null && overall < options.minimumOverall) return false;
      if (options.maximumOverall !== null && overall > options.maximumOverall) return false;
    }
    return matchesSkinTone(record, options.skinToneGroups, skinToneOf);
  };
}

export function makeEligible(options, names, includedIndexes, skinToneOf, rosterTeamOf) {
  const includedNames = new Set(options.includedTeams.map(value => value.toLowerCase()));
  const matches = matchEquipmentPlayerFilters(options,skinToneOf);
  return record => {
    if (originalEaProtectionEnabled(options) && isOriginalEaPlayer(record)) return false;
    if (includedIndexes.size) {
      const team = rosterTeamOf ? rosterTeamOf(record) : names.get(Number(sf(record, 'TeamIndex')));
      if (!includedNames.has(String(team ?? '').toLowerCase())) return false;
    }
    return matches(record);
  };
}
export function cacheEquipmentPlan(plan) {
  if (saveFingerprint(plan.savePath) !== plan.saveFingerprint) {
    throw Error('The Active Save changed during Preview. Run Preview again.');
  }
  if (plan.donorSource && saveFingerprint(plan.donorSource.path) !== plan.donorSource.fingerprint) {
    throw Error('The donor file changed during Preview. Reload it and run Preview again.');
  }
  assertEquipmentAssetWrites(plan.assignments);
  return storePlan(plan);
}
export async function applyEquipmentPlan({ toolId, savePath, options, schemaPath, reports, recordBackup }) {
  const plan = takePlan(options?.planId);
  if (plan.toolId !== toolId || path.resolve(plan.savePath) !== path.resolve(savePath)) throw new Error("The preview does not belong to this tool and Active Save.");
  if (saveFingerprint(plan.savePath) !== plan.saveFingerprint) throw new Error("The save changed after Preview. Run Preview again before Apply.");
  const checkDonor = plan.donorSource ? () => {
    let fingerprint;
    try { fingerprint = saveFingerprint(plan.donorSource.path); } catch { /* A missing donor also invalidates the preview. */ }
    if (fingerprint !== plan.donorSource.fingerprint) throw new Error('The donor file changed after Preview. Reload donors and run Preview again before Apply.');
  } : undefined;
  checkDonor?.();
  assertEquipmentAssetWrites(plan.assignments);
  const loaded = await loadEquipmentTables(savePath, schemaPath, plan.needsVisuals);
  assertEquipmentUserProtection(loaded,plan.assignments);
  for (const change of plan.assignments) {
    const table = change.table === "players" ? loaded.players : loaded.visuals, record = table.records[change.row];
    if (!record || record.isEmpty || String(record[change.field]) !== String(change.oldValue)) throw new Error(`Source row ${change.row} changed after Preview. Run Preview again.`);
  }
  const reportPath = progressRange(25, 28, () => reports.create({ ...plan.report, toolId, toolName: plan.toolName }));
  let backupPath = null, appliedFingerprint;
  if (plan.assignments.length) {
    const before = loaded.visuals ? snapshotVisualsForVerification(loaded.visuals, snapshotVisualRawData(loaded.visuals.records)) : null;
    toolProgress(28, "Creating a backup…");
    backupPath = createBackup(loaded.savePath);
    recordBackup?.(backupPath);
    let written = 0;
    progressRange(30, 65, () => { for (const change of plan.assignments) { (change.table === "players" ? loaded.players : loaded.visuals).records[change.row][change.field] = change.newValue; toolProgressCount(++written, plan.assignments.length, "Encoding equipment changes…"); } });
    if (loaded.visuals) appliedFingerprint = await saveEquipmentCandidate(loaded, schemaPath, before, plan.assignments, plan.saveFingerprint, checkDonor);
    else await loaded.franchise.save();
  }
  completePlan(options.planId);
  // Only verified Apply results can hand off equipment recipients. The scope
  // comes from the full server plan, not from the current preview page.
  let dnaScope;
  if (appliedFingerprint && plan.dnaRecipients?.length && /^DYNASTY-/i.test(path.basename(loaded.savePath))) {
    const changedVisuals = new Set(plan.assignments.filter(change=>change.table==='visuals').map(change=>change.row));
    const rosterNames = buildRosterTeamNames(loaded.players, loaded.teams, loaded.rosters);
    const playerRows = plan.dnaRecipients.filter(row=>{
      const player = loaded.players.records[Number(row)], ref = parseRef(sf(player,'CharacterVisuals'));
      return rosterNames.get(Number(row)) && Number(sf(player,'TeamIndex'))!==255 &&
        sf(player,'FirstName') && sf(player,'LastName') && VALID_POSITIONS.includes(sf(player,'Position')) &&
        ref?.tableId===loaded.visuals.header.tableId && changedVisuals.has(ref.row) &&
        !(sf(player,'FirstName')==='Omar'&&sf(player,'LastName')==='Omar');
    });
    if (playerRows.length) dnaScope={playerRows,fingerprint:appliedFingerprint,
      protectOriginalEaPlayers:plan.result.details?.protectOriginalEaPlayers!==false};
  }
  return { ...plan.result, ...(dnaScope ? {dnaScope} : {}), status: plan.assignments.length ? "completed" : "no-changes", mode: "apply", backupPath, reportPath, planId: options.planId };
}
