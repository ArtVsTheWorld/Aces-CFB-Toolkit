import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createBackup, validateSavePath } from '../../services/files.js';
import { importedRealPlayerAsset, isImportedRealPlayer, officialEaRosterEntry, originalEaIdentity, isVerifiedEaFiller } from '../../services/originalEaPlayers.js';
import { readTables, PLAYER_TABLE_UID } from '../../services/save.js';
import { validatePickedSaveName } from '../../services/savePicker.js';
import { toolProgress } from '../../services/toolProgress.js';
import { displayPosition } from '../../../shared/localization.js';
import { loadEquipmentTables, snapshotVisualRawData } from '../equipment/shared.js';
import { assertEquipmentAssetWrites } from '../equipment/assetWriteSafety.js';
import { parseRef, sf } from '../equipment/openSave.js';
import { equipmentPreviewChanges } from '../equipment/preview.js';
import { readVisualStorage } from '../equipment/visualStorage.js';
import { saveEquipmentCandidate, snapshotVisualsForVerification } from '../equipment/visualsSafety.js';
import { completePlan, saveFingerprint, storePlan, takePlan } from '../jersey/planStore.js';
import { playerSkinToneReader } from '../playerSkinTone.js';
import { NULL_REFERENCE } from '../playerDna/gameplay.js';
import { APPEARANCE_FIELDS, PORTRAIT_FIELDS, RATING_FIELDS, CAP_FIELDS, PHYSICAL_FIELDS, MENTAL_FIELDS, MENTAL_RANK_FIELDS, STYLE_FIELDS } from '../rosterGenerator/contract.js';
import { HEALTHY_FIELDS, ROSTER_HOME_FIELDS } from '../rosterGenerator/playerState.js';
import { OFFENSE, DEFENSE } from '../jersey/shared.js';
import { NULL_CITY_REFERENCE, observedHomeReference, portableObservedCityReference } from '../rosterGenerator/homeCities.js';
import { PRESENTATION_RANGE, presentationAssetName, rosterPresentations } from '../rosterGenerator/presentation.js';
import { snapshotProtectedPlayers, verifyProtectedPlayers } from '../rosterGenerator/safety.js';
import { readGenerationPlayerStrings, releaseGenerationSource } from '../rosterGenerator/sourceFields.js';
import { planRosterStatisticsReset } from '../rosterGenerator/statistics.js';
import { loadFbsRoster, normalizedRosterName, rosterNameParts, verifyFbsRosterPlayer } from './fbsRoster.js';
import { projectStockOutfits, withStockOutfits } from './stockOutfits.js';

const toolId = 'real-players', toolName = 'Real Players';
const read = (record, fields) => Object.fromEntries(fields.map(field => [field, sf(record, field)]));
const normalized = normalizedRosterName;
const playerName = player => [sf(player, 'FirstName'), sf(player, 'LastName')].map(value => String(value ?? '').trim()).join(' ');
const nameKey = player => [sf(player, 'FirstName'), sf(player, 'LastName')].map(normalized).join(':');
const nameFromAsset = asset => normalized(String(asset ?? '').replace(/^Unique_/i, '').replace(/_\d+$/, ''));
const nameInAssetOrder = player => normalized(sf(player, 'LastName')) + normalized(sf(player, 'FirstName'));
const nameMatchesAsset = (player, asset) => {
  const last = normalized(String(sf(player, 'LastName')).replace(/\s+(?:jr\.?|sr\.?|ii|iii|iv)$/i, ''));
  return [nameInAssetOrder(player), last + normalized(sf(player, 'FirstName'))].includes(nameFromAsset(asset));
};
export const REAL_PLAYERS_PROFILE_FIELDS = [...new Set(['OverallRating', 'PlayerType', 'TraitDevelopment', ...RATING_FIELDS, ...CAP_FIELDS,
  ...PHYSICAL_FIELDS, ...MENTAL_FIELDS, ...MENTAL_RANK_FIELDS])];
const sourceFields = ['FirstName', 'LastName', 'SchoolYear', 'RedshirtStatus', 'PLYR_HANDEDNESS',
  'PLYR_CONSECYEARSWITHTEAM', ...REAL_PLAYERS_PROFILE_FIELDS, ...STYLE_FIELDS,
  'Personality', 'RecruitingDealbreaker', 'IdealRecruitingPitch', 'ProspectStarRating',
  ...ROSTER_HOME_FIELDS.filter(field => field !== 'NearestCity'),
  ...APPEARANCE_FIELDS.filter(field => ['Height','Weight','CharacterBodyType'].includes(field))];
const bundledDonorName = 'Crew’s Roster Update';
const bundledDonorPath = fileURLToPath(new URL('../../data/crew-real-players.json.gz', import.meta.url));
const faceFields = ['GenericHeadAssetName', 'PLYR_GENERICHEAD', ...PORTRAIT_FIELDS];
const donorFields = [...new Set([...sourceFields, 'Position', 'TeamIndex', 'PresentationId', 'PLYR_ASSETNAME',
  ...faceFields, 'PLYR_COMMENT', 'JerseyNum'])];

function checkedDynastyPath(file) {
  return validateSavePath(validatePickedSaveName(file, toolId));
}

function uniqueMap(items, keyOf) {
  const index = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (key != null && key !== '') index.set(key, index.has(key) ? null : item);
  }
  return index;
}

function rosterIndex(loaded) {
  const memberships = new Map(), teams = [];
  for (const team of loaded.teams.records) {
    if (!team || team.isEmpty) continue;
    const ref = parseRef(sf(team, 'Roster'));
    if (ref?.tableId !== loaded.rosters.header.tableId) continue;
    const roster = loaded.rosters.records[ref.row], capacity = Number(roster?.arraySize);
    if (!roster || roster.isEmpty || !Number.isInteger(capacity) || capacity < 1 || capacity > 100) continue;
    const originalId = sf(team, 'TEAM_ORIGID'), asset = sf(team, 'AssetName'), teamIndex = sf(team, 'TeamIndex');
    const stock = sf(team, 'IsTeamBuilder') === false && Number.isInteger(originalId) && originalId > 0 &&
      Number.isInteger(teamIndex) && teamIndex < 255 && typeof asset === 'string' && asset.length > 0;
    const entry = { key: stock ? originalId + '|' + asset.toUpperCase() : null, teamIndex, name: sf(team, 'DisplayName'), depthChart: sf(team, 'DepthChart'), players: [], capacity };
    for (let slot = 0; slot < capacity; slot++) {
      const playerRef = parseRef(sf(roster, 'Player' + slot));
      const player = playerRef?.tableId === loaded.players.header.tableId && loaded.players.records[playerRef.row];
      if (!player || player.isEmpty) continue;
      const row = playerRef.row;
      entry.players.push({ row, player });
      memberships.set(row, (memberships.get(row) ?? 0) + 1);
    }
    teams.push(entry);
  }
  return { teams, memberships, byKey: uniqueMap(teams, team => team.key) };
}

function assertYearZero(loaded) {
  const season = loaded.seasonInfo.records.find(record => record && !record.isEmpty);
  if (loaded.userProtection.playerRows.size || sf(season, 'CurrentYear') !== 0 ||
      sf(season, 'CurrentSeasonYear') !== sf(season, 'BaseCalendarYear') ||
      !Number.isInteger(sf(season, 'BaseCalendarYear'))) {
    throw Error('Real Players requires a verified Year 0 Dynasty as the Active Save.');
  }
  return sf(season, 'CurrentStage') === 'PreSeason' && sf(season, 'CurrentWeekType') === 'PreSeason' &&
    sf(season, 'CurrentWeek') === 0;
}

function donorIdentity(player) {
  const official = officialEaRosterEntry(player), status = originalEaIdentity(player).status;
  if (status === 'original') return { official: true };
  const head = sf(player, 'GenericHeadAssetName'), asset = sf(player, 'PLYR_ASSETNAME');
  const presentationId = sf(player, 'PresentationId');
  const assetId = Number(/_(\d+)$/.exec(String(asset ?? ''))?.[1]);
  const exactName = nameMatchesAsset(player, asset);
  const exactHead = nameMatchesAsset(player, head);
  const uniqueHead = /^Unique_/i.test(head) && Number(sf(player, 'PLYR_PORTRAIT')) > 0;
  const nilValue = sf(player, 'BaseNILValue'), compensation = sf(player, 'CurrentNILCompensation');
  const shortAlias = official && (normalized(official.last) === normalized(sf(player, 'LastName')) ||
    normalized(official.first) === normalized(sf(player, 'FirstName')));
  if (shortAlias || (uniqueHead && official && assetId === presentationId && !exactName)) {
    return { blocked: true, evidence: 'This name may be an alias or edit of an existing EA player.' };
  }
  if (!official && uniqueHead && exactName && exactHead && assetId === presentationId && presentationId > 0) {
    return {};
  }
  if (uniqueHead && assetId > 0 && presentationId > 0 && assetId !== presentationId) {
    return { reusedHead: true };
  }
  if (uniqueHead || compensation > 0 || nilValue > 0) {
    return { blocked: true, evidence: 'The available donor fields do not reliably distinguish this player from an alias or edited record.' };
  }
  return null;
}

function hasNamedDonorAsset(player) {
  const asset = sf(player, 'PLYR_ASSETNAME'), presentation = sf(player, 'PresentationId');
  return Number.isInteger(presentation) && presentation > 0 &&
    Number(/_(\d+)$/.exec(String(asset))?.[1]) === presentation && nameMatchesAsset(player, asset);
}

function rosterNameOf(player) {
  return rosterNameParts(sf(player, 'FirstName'), sf(player, 'LastName'));
}

function donorOverall(player) {
  const value = sf(player, 'OverallRating');
  return Number.isInteger(value) && value >= 0 && value <= 99 ? value : null;
}

function legacyImport(source, player) {
  const id = sf(player, 'PresentationId');
  // Older imports allocated the donor-row seed and stored the ordinary generated asset name.
  // Require the exact legacy allocation and NIL state alongside the team/name/position checks below.
  return sf(player, 'IsNIL') === true && id === PRESENTATION_RANGE.first + source.row &&
    sf(player, 'PLYR_ASSETNAME') === presentationAssetName(sf(player, 'FirstName'), sf(player, 'LastName'), id);
}

function existingPlayerProposal(entry, match, identity, scan) {
  if (!match || !scan.preseason) return null;
  const { player, row, team } = match, donor = entry.player;
  const position = sf(donor, 'Position'), currentPosition = sf(player, 'Position');
  if (!team.key || team.key !== entry.team.key || scan.target.byKey.get(team.key) !== team ||
      scan.source.byKey.get(team.key) !== entry.team || scan.target.memberships.get(row) !== 1 ||
      scan.source.memberships.get(entry.row) !== 1 || scan.donorNames.get(nameKey(donor)) !== entry ||
      sf(player, 'TeamIndex') !== team.teamIndex || sf(donor, 'TeamIndex') !== entry.team.teamIndex ||
      nameKey(player) !== nameKey(donor) || position !== currentPosition) return null;
  const imported = isImportedRealPlayer(player), legacy = !imported && legacyImport(entry, player);
  const original = identity?.official && originalEaIdentity(player).status === 'original' &&
    sf(player, 'PLYR_ASSETNAME') === sf(donor, 'PLYR_ASSETNAME');
  if (!(legacy || scan.importExistingRatings && (imported || original))) return null;
  const fbsIdentity = verifyFbsRosterPlayer(scan.fbs, team.key, sf(donor, 'FirstName'), sf(donor, 'LastName'), position);
  if (!fbsIdentity.verified) return null;

  const before = read(player, REAL_PLAYERS_PROFILE_FIELDS), after = read(donor, REAL_PLAYERS_PROFILE_FIELDS);
  const ratingsValid = scan.importExistingRatings && entry.overall !== null &&
    REAL_PLAYERS_PROFILE_FIELDS.every(key => before[key] !== undefined && after[key] !== undefined && typeof before[key] === typeof after[key]) &&
    RATING_FIELDS.every(key => Number.isInteger(after[key]) && after[key] >= 0 && after[key] <= 99);
  const ratingChanges = ratingsValid ? REAL_PLAYERS_PROFILE_FIELDS.filter(key => !isDeepStrictEqual(before[key], after[key]))
    .map(field => ({ field, before: before[field], after: after[field] })) : [];
  if (!ratingChanges.length && !legacy) return null;
  const fields = Object.fromEntries(ratingChanges.map(change => [change.field, change.after]));
  if (legacy) fields.PLYR_ASSETNAME = importedRealPlayerAsset(sf(player, 'FirstName'), sf(player, 'LastName'), sf(player, 'PresentationId'));
  const item = { id: String(entry.row), slot: String(row), player: playerName(player), team: team.name,
    position: displayPosition(position), overall: ratingChanges.length ? entry.overall : donorOverall(player),
    previousOverall: donorOverall(player), status: ratingChanges.length ? 'Update existing ratings' : 'Enable EA protection',
    action: ratingChanges.length ? 'ratings' : 'protect', enablesProtection: legacy, available: true,
    reason: legacy ? 'The verified older import will be covered by Protect Original EA Roster Players.' : fbsIdentity.reason,
    fbsVerified: true, fbsPosition: fbsIdentity.listedPosition, ratingChanges };
  return { item, fields, original: read(player, Object.keys(fields)), row };
}

const jerseyNumber = value => Number.isInteger(value) && value >= 0 && value <= 99;
const oppositeSides = (a, b) => OFFENSE.has(a) && DEFENSE.has(b) || DEFENSE.has(a) && OFFENSE.has(b);

export function replacementJersey(donor, slot, team, claims) {
  const preferred = sf(donor, 'JerseyNum'), current = sf(slot.player, 'JerseyNum');
  const position = sf(donor, 'Position');
  const changesPosition = position !== sf(slot.player, 'Position');
  const canWear = number => {
    if (!jerseyNumber(number)) return false;
    const occupied = new Map(team.players.filter(other => other.row !== slot.row && sf(other.player, 'JerseyNum') === number)
      .map(({ row, player }) => [row, sf(player, 'Position')]));
    for (const [row, assignedPosition] of claims.get(number) ?? []) if (row !== slot.row) occupied.set(row, assignedPosition);
    return occupied.size <= 1 && [...occupied.values()].every(other => oppositeSides(other, position));
  };
  const claim = number => {
    if (!claims.has(number)) claims.set(number, new Map());
    claims.get(number).set(slot.row, position);
    return number;
  };
  if ((!changesPosition && preferred === current) || canWear(preferred)) return { number: claim(preferred) };
  const reason = jerseyNumber(preferred) ? `Crew’s #${preferred} is already claimed.` : 'The donor jersey number could not be verified.';
  if (!changesPosition || canWear(current)) return { number: claim(current), note: `${reason} Kept the outgoing player’s number.` };
  const alternative = Array.from({ length: 100 }, (_, number) => number).find(canWear);
  if (alternative === undefined) return { number: null };
  return { number: claim(alternative), note: `${reason} Assigned an available number for the new position.` };
}

const portableHeadAsset = /^(?:Unique|Generic)_[A-Za-z0-9_'-]+$/;
const headOverride = /^(?:Generic_\d{4}_P_T\d{4}_[A-Z]_[1-8]_[1-4]|Unique_[A-Za-z0-9_-]+)_item$/;

function portableHeadOverride(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const { slotType, itemAssetName, itemInstanceTag, blends, transforms, ...other } = item;
  const empty = value => value === undefined || Array.isArray(value) && value.length === 0;
  return slotType === 'PlusHead' && typeof itemAssetName === 'string' && headOverride.test(itemAssetName) &&
    (itemInstanceTag === undefined || itemInstanceTag === itemAssetName) &&
    empty(blends) && empty(transforms) && Object.keys(other).length === 0;
}

function donorHeadLayers(loadouts) {
  if (!Array.isArray(loadouts)) return null;
  const heads = loadouts.filter(layer => layer?.loadoutType === 'Head');
  if (heads.length === 0) return heads;
  if (heads.length !== 1) return null;
  const { loadoutType, loadoutCategory, loadoutElements, ...other } = heads[0];
  if (loadoutType !== 'Head' || loadoutCategory !== 'Head' || Object.keys(other).length) return null;
  if (loadoutElements !== undefined && (!Array.isArray(loadoutElements) ||
      loadoutElements.length > 1 || !loadoutElements.every(portableHeadOverride))) return null;
  return heads;
}

export function savedDonorAppearance(entry) {
  const fields = read(entry.player, faceFields);
  const { GenericHeadAssetName: head, PLYR_GENERICHEAD: legacy, PLYR_PORTRAIT: portrait,
    PortraitForceSilhouette: silhouette, PortraitSwappableLibraryPath: library } = fields;
  const { skinTone } = entry;
  const headLayers = donorHeadLayers(entry.headLayers);
  const hasHeadOverride = Boolean(headLayers?.[0]?.loadoutElements?.length);
  if (!headLayers || !Number.isInteger(skinTone) || skinTone < 1 || skinTone > 8 ||
      typeof head !== 'string' || (!portableHeadAsset.test(head) && !(head === 'NoHead' && hasHeadOverride)) ||
      typeof legacy !== 'string' || !/^[A-Za-z0-9_'-]+$/.test(legacy) ||
      !Number.isInteger(portrait) || portrait < 0 || portrait > 65535 ||
      typeof silhouette !== 'boolean' || typeof library !== 'string' ||
      (library !== '' && !/^library_[A-Za-z0-9_]+$/.test(library))) return null;
  return { fields, headLayers, skinTone };
}

function destinationKind(player) {
  if (isVerifiedEaFiller(player) && sf(player, 'IsNIL') === false) return 'fictional';
  const status = originalEaIdentity(player).status;
  return status === 'original' || status === 'imported' ? 'real' : null;
}

function destinationSlots(loaded, index) {
  const owners = new Map();
  for (const player of loaded.players.records) {
    if (!player || player.isEmpty) continue;
    const ref = parseRef(sf(player, 'CharacterVisuals'));
    if (ref?.tableId === loaded.visuals.header.tableId) owners.set(ref.row, (owners.get(ref.row) ?? 0) + 1);
  }
  for (const team of index.teams) {
    team.slots = team.players.flatMap(entry => {
      const { row, player } = entry;
      if (index.memberships.get(row) !== 1 || sf(player, 'TeamIndex') !== team.teamIndex ||
          sf(player, 'PLYR_ISCAPTAIN') !== false || sf(player, 'InjuryStatus') !== 'Uninjured') return [];
      const kind = destinationKind(player);
      if (!kind) return [];
      const appearance = parseRef(sf(player, 'CharacterVisuals'));
      if (appearance?.tableId !== loaded.visuals.header.tableId || owners.get(appearance.row) !== 1) return [];
      return [{ ...entry, kind, visualRow: appearance.row }];
    }).sort((a, b) => (donorOverall(a.player) ?? 100) - (donorOverall(b.player) ?? 100) || a.row - b.row);
  }
}

function readDestinationLook(loaded, slot) {
  if (slot.looks) return true;
  const raw = readVisualStorage(loaded.visuals.records[slot.visualRow]);
  if (typeof raw !== 'string') return false;
  let looks;
  try { looks = JSON.parse(raw); } catch { return false; }
  const onField = Array.isArray(looks?.loadouts) ? looks.loadouts.filter(loadout => loadout?.loadoutType === 'PlayerOnField') : [];
  if (!onField.length || onField.some(loadout => !Array.isArray(loadout.loadoutElements))) return false;
  Object.assign(slot,{ raw, looks });
  return true;
}

// A reserve can change position without changing a depth chart. Leave the
// depth lists, specialist assignments, and any manually locked chart intact.
async function depthChartPlayers(loaded, index, team) {
  if (!team.depthChart || index.teams.filter(other => other.depthChart === team.depthChart).length !== 1) return null;
  const reference = async (value, name) => {
    const ref = parseRef(value);
    const table = ref && loaded.franchise.tables.find(t => t.header.tableId === ref.tableId && t.name === name);
    if (!table) return null;
    await table.readRecords();
    const record = table.records[ref.row];
    return record && !record.isEmpty ? { table, record } : null;
  };
  const chart = await reference(team.depthChart, 'DepthChart');
  if (!chart) return null;
  const lockRef = sf(chart.record, 'LockedEntries');
  if (!/^[01]{32}$/.test(lockRef ?? '')) return null;
  if (parseRef(lockRef)) {
    const locks = await reference(lockRef, 'ForcedDepthChartEntry[]');
    if (!locks || locks.record.arraySize !== 0) return null;
  }
  const lineup = new Set(), roster = new Set(team.players.map(({ row }) => row));
  const columns = chart.table.offsetTable.filter(column => column.name !== 'LockedEntries');
  if (!columns.length) return null;
  for (const { name } of columns) {
    const list = await reference(sf(chart.record, name), 'Player[]');
    const size = list?.record.arraySize;
    if (!Number.isInteger(size) || size < 0 || size > 100) return null;
    for (let i = 0; i < size; ++i) {
      const player = parseRef(sf(list.record, `Player${i}`));
      if (!player || player.tableId !== loaded.players.header.tableId || !roster.has(player.row)) return null;
      lineup.add(player.row);
    }
  }
  return lineup;
}

async function planReplacementSlots(loaded, index, candidates) {
  const occupied = new Set(), depthByTeam = new Map();
  const positionOf = slot => sf(slot.player, 'Position');
  const assign = (candidate, slot, kind, alternative = false) => {
    candidate.replacement = { slot, kind, alternative };
    if (!alternative) occupied.add(slot.row);
  };
  for (const candidate of candidates) {
    const { team, position } = candidate;
    candidate.samePosition = team.slots.filter(slot => slot.kind === 'fictional' && positionOf(slot) === position && readDestinationLook(loaded,slot));
    const slot = candidate.samePosition.find(slot => !occupied.has(slot.row));
    if (slot) assign(candidate, slot, 'fictional');
  }
  for (const candidate of candidates.filter(candidate => !candidate.replacement)) {
    const { team, position } = candidate;
    const reserves = team.slots.filter(slot => slot.kind === 'fictional' && positionOf(slot) !== position &&
      !occupied.has(slot.row) && sf(slot.player, 'CharacterGameplay') === NULL_REFERENCE);
    if (!reserves.length) continue;
    if (!depthByTeam.has(team)) depthByTeam.set(team, await depthChartPlayers(loaded, index, team));
    const lineup = depthByTeam.get(team);
    const slot = lineup && reserves.find(slot => !lineup.has(slot.row) && readDestinationLook(loaded,slot));
    if (slot) assign(candidate, slot, 'out-of-position');
  }
  for (const candidate of candidates.filter(candidate => !candidate.replacement)) {
    const { team, position, overall, samePosition } = candidate;
    const slot = team.slots.find(slot => slot.kind === 'real' && positionOf(slot) === position && !occupied.has(slot.row) &&
      donorOverall(slot.player) !== null && donorOverall(slot.player) < overall && readDestinationLook(loaded,slot));
    if (slot) assign(candidate, slot, 'real-player');
    else if (samePosition.length) assign(candidate, samePosition[0], 'fictional', true);
  }
}

// The distributable reference carries verified roster fields and stock outfit
// elements. Donor-local links and the remainder of the dynasty stay in the save.
export async function projectRealPlayersDonor(file, schemaPath) {
  const donorPath = checkedDynastyPath(file);
  const sourceSha256 = saveFingerprint(donorPath);
  const loaded = await loadEquipmentTables(donorPath, schemaPath, true, false);
  if (loaded.userProtection.playerRows.size) throw Error('Select a Crew dynasty save. Road to Glory saves cannot be donors.');
  const { teams, memberships } = rosterIndex(loaded);
  const skinToneOf = playerSkinToneReader(loaded.visuals);
  const fbs = loadFbsRoster();
  const projectedTeams = await Promise.all(teams.filter(team => fbs.teams.has(team.key)).map(async team => ({
    ...team,
    players: await Promise.all(team.players.map(async ({row, player}) => {
      const fields = read(player, donorFields);
      const home = { town: fields.PLYR_HOME_TOWN, state: fields.PLYR_HOME_STATE };
      const identity = donorIdentity(player);
      const verified = verifyFbsRosterPlayer(fbs, team.key, fields.FirstName, fields.LastName, fields.Position).verified;
      let stockOutfits = [], headLayers = null;
      if (verified && !identity?.blocked && !isVerifiedEaFiller(player)) {
        const link = parseRef(sf(player, 'CharacterVisuals'));
        const record = link?.tableId === loaded.visuals.header.tableId && loaded.visuals.records[link.row];
        if (record && !record.isEmpty) {
          let visuals;
          try { visuals = JSON.parse(readVisualStorage(record)); } catch { /* An unreadable appearance blocks replacement. */ }
          if (visuals) {
            stockOutfits = projectStockOutfits(visuals);
            headLayers = donorHeadLayers(visuals.loadouts);
          }
        }
      }
      // A native city row reference is valid only inside its source dynasty.
      const nearestCity = await portableObservedCityReference(loaded.franchise, sf(player, 'NearestCity')) ??
        observedHomeReference(home) ?? NULL_CITY_REFERENCE;
      return { row, player: fields, identity, skinTone: skinToneOf(player), nearestCity, memberships: memberships.get(row),
        ...(headLayers ? { headLayers } : {}),
        ...(stockOutfits.length ? { stockOutfits } : {}) };
    }))
  })));
  if (saveFingerprint(donorPath) !== sourceSha256) throw Error('The donor file changed while building its roster reference.');
  return {
    version: 3, sourceSha256,
    playerCount: projectedTeams.reduce((total, team) => total + team.players.length, 0), teams: projectedTeams
  };
}

function donorIndex(snapshot, bundled = false) {
  const {teams, playerCount, version, sourceSha256} = snapshot;
  const valid = version === 3 && /^[a-f0-9]{64}$/.test(sourceSha256) && Array.isArray(teams) && teams.length > 0 &&
    playerCount === teams.reduce((n, team) => n + (team.players?.length ?? 0), 0) &&
    teams.every(team => typeof team.key === 'string' && Number.isInteger(team.teamIndex) &&
      Array.isArray(team.players) && team.players.every(entry => Number.isInteger(entry.row) && entry.player &&
        Number.isInteger(entry.memberships) && entry.memberships > 0 && /^[01]{32}$/.test(entry.nearestCity)));
  if (!valid) throw Error(bundled ? 'The bundled Crew roster is incomplete. Reinstall the Toolkit or select a donor file.' : 'The donor roster could not be verified.');
  return {teams, byKey: uniqueMap(teams, team => team.key),
    memberships: new Map(teams.flatMap(team => team.players.map(entry => [entry.row, entry.memberships])))};
}

async function buildCandidates(loaded, source, preseason, fbs, importExistingRatings) {
  const target = rosterIndex(loaded);
  const targets = target.teams.flatMap(team => team.players.map(entry => ({ ...entry, team })));
  const sources = source.teams.flatMap(team => team.players.map(entry => ({ ...entry, team, overall: donorOverall(entry.player) })));
  const targetNames = uniqueMap(targets, entry => nameKey(entry.player));
  const targetRosterNames = Map.groupBy(targets.map(entry => rosterNameOf(entry.player)).filter(Boolean), name => name.key);
  const targetAssets = uniqueMap(targets, entry => sf(entry.player, 'PLYR_ASSETNAME'));
  const targetPresentations = uniqueMap(targets, entry => sf(entry.player, 'PresentationId') || null);
  const donorNames = uniqueMap(sources, entry => nameKey(entry.player));
  const presentationValues = new Set(loaded.players.records.filter(record => record && !record.isEmpty).map(record => sf(record, 'PresentationId')));
  destinationSlots(loaded, target);
  const proposals = [], rows = [], replacementCandidates = [];
  const teamJerseyClaims = new Map();
  const existingScan = { preseason, fbs, importExistingRatings, target, source, donorNames };
  let alreadyPresent = 0;
  for (const entry of sources.sort((a, b) => (b.overall ?? -1) - (a.overall ?? -1) || a.row - b.row)) {
    const { row, player, team, overall, identity } = entry;
    if (isVerifiedEaFiller(player)) continue;
    const name = nameKey(player);
    const asset = sf(player, 'PLYR_ASSETNAME'), presentation = sf(player, 'PresentationId');
    if (identity?.official && targetAssets.has(asset)) {
      alreadyPresent++;
      const proposal = existingPlayerProposal(entry, targetAssets.get(asset), identity, existingScan);
      if (proposal) { proposals.push(proposal); rows.push(proposal.item); }
      continue;
    }
    if (targetNames.has(name)) {
      const match = targetNames.get(name);
      const proposal = existingPlayerProposal(entry, match, identity, existingScan);
      if (!identity && !proposal) continue;
      if (match) alreadyPresent++;
      else rows.push({ id: String(row), player: playerName(player), team: team.name, position: displayPosition(sf(player, 'Position')), overall, status: 'Ambiguous active roster', reason: 'More than one active player has this name.' });
      if (proposal) { proposals.push(proposal); rows.push(proposal.item); }
      continue;
    }
    const pos = sf(player, 'Position');
    const fbsIdentity = verifyFbsRosterPlayer(fbs, team.key, sf(player, 'FirstName'), sf(player, 'LastName'), pos);
    if (!identity && !(fbsIdentity.verified && hasNamedDonorAsset(player))) continue;
    const item = { id: String(row), player: playerName(player), team: String(team.name), position: displayPosition(pos), overall,
      status: fbsIdentity.status, reason: fbsIdentity.reason, fbsVerified: Boolean(fbsIdentity.verified),
      fbsPosition: fbsIdentity.listedPosition };
    rows.push(item);
    const teamTarget = target.byKey.get(team.key);
    if (!fbsIdentity.verified) continue;
    const fbsName = rosterNameOf(player);
    const possibleActive = targetRosterNames.get(fbsName.key)?.some(active => !active.suffix || !fbsName.suffix || active.suffix === fbsName.suffix);
    if (possibleActive) {
      item.status = 'Possible active duplicate';
      item.reason = 'This name already appears on an active roster with a different or missing name suffix.';
      continue;
    }
    if (identity?.blocked || source.memberships.get(row) !== 1 || !donorNames.get(name)) {
      item.status = 'Identity unresolved';
      item.reason = identity?.blocked ? identity.evidence : 'The donor file has multiple roster entries for this identity.';
      continue;
    }
    const presentationOwner = targetPresentations.get(presentation);
    const aliasInActive = presentationOwner && normalized(sf(presentationOwner.player, 'LastName')) === normalized(sf(player, 'LastName'));
    if (aliasInActive || (!identity?.reusedHead && targetAssets.has(asset))) {
      item.status = 'Identity conflict';
      item.reason = 'The asset or a player with the same surname and presentation ID already exists on the active roster.';
      continue;
    }
    if (!teamTarget || source.byKey.get(team.key) !== team || sf(player, 'TeamIndex') !== team.teamIndex ||
        teamTarget.players.length !== teamTarget.capacity) {
      item.status = 'Team unavailable';
      item.reason = 'The team does not have a uniquely matched stock roster with valid player links.';
      continue;
    }
    if (!preseason) {
      item.status = 'Replacement unavailable';
      item.reason = 'The active season has started. Replacing a player slot could carry over played statistics.';
      continue;
    }
    const appearance = savedDonorAppearance(entry);
    if (!appearance) {
      item.status = 'Donor likeness unavailable';
      item.reason = 'The donor’s head, face or portrait data could not be copied safely.';
      continue;
    }
    const fields = read(player, sourceFields);
    fields.FirstName = typeof fields.FirstName === 'string' ? fields.FirstName.trim() : '';
    fields.LastName = typeof fields.LastName === 'string' ? fields.LastName.trim() : '';
    if (!fields.FirstName || !fields.LastName || overall === null ||
        Object.values(fields).some(value => value === undefined) ||
        RATING_FIELDS.some(field => !Number.isInteger(fields[field]) || fields[field] < 0 || fields[field] > 99)) {
      item.status = 'Attributes unavailable';
      item.reason = 'One or more donor player fields could not be read safely.';
      continue;
    }
    replacementCandidates.push({ item, player, row, position:pos, overall, appearance, fields, entry, team:teamTarget });
  }
  await planReplacementSlots(loaded, target, replacementCandidates);
  for (const candidate of replacementCandidates) {
    const { item, player, row, position:pos, appearance, fields, entry, team:teamTarget, replacement } = candidate;
    if (!replacement) {
      item.status = 'No safe roster slot';
      item.reason = 'No eligible fictional slot or lower-rated real player at this position is available on this team.';
      continue;
    }
    const { slot, kind, alternative } = replacement;
    const originalPresentation = sf(slot.player, 'PresentationId');
    const permanent = rosterPresentations([{ row: slot.row, original: { PresentationId: originalPresentation } }], row, presentationValues).get(slot.row);
    presentationValues.add(permanent);
    if (!teamJerseyClaims.has(teamTarget.key)) teamJerseyClaims.set(teamTarget.key, new Map());
    const jersey = replacementJersey(player, slot, teamTarget, teamJerseyClaims.get(teamTarget.key));
    if (!jerseyNumber(jersey.number)) {
      item.status = 'No available jersey number';
      item.reason = 'This position change has no verified jersey number available on the team.';
      continue;
    }
    Object.assign(fields, {
      ...HEALTHY_FIELDS, ExperiencePoints: 0, SkillPoints: 0, PLYR_ISCAPTAIN: false, CaptainsPatch: 'None',
      JerseyNum: jersey.number,
      IsNIL: false, Position: pos, NearestCity: entry.nearestCity,
      ...appearance.fields, PresentationId: permanent,
      PLYR_ASSETNAME: importedRealPlayerAsset(fields.FirstName, fields.LastName, permanent),
      PLYR_COMMENT: entry.identity?.official && Number.isInteger(sf(player, 'PLYR_COMMENT')) ? sf(player, 'PLYR_COMMENT') : 0,
    });
    const gear = withStockOutfits(slot.looks, entry.stockOutfits, pos);
    const updatedLook = { ...slot.looks, skinTone: appearance.skinTone, loadouts: [...appearance.headLayers, ...gear.loadouts] };
    delete updatedLook.bodyType;
    delete updatedLook.jerseyName;
    item.appearance = 'Donor’s saved head and portrait';
    item.donorAppearance = { ...appearance.fields, skinTone: appearance.skinTone, headLayers: appearance.headLayers };
    item.equipment = gear.summary;
    if (gear.note) item.equipmentNote = gear.note;
    item.nilCost = sf(slot.player, 'CurrentNILCompensation');
    item.baseNilValue = sf(slot.player, 'BaseNILValue');
    item.outgoingJersey = sf(slot.player, 'JerseyNum');
    item.incomingJersey = jersey.number;
    item.donorJersey = sf(player, 'JerseyNum');
    if (jersey.note) item.jerseyNote = jersey.note;
    item.replaces = playerName(slot.player);
    item.outgoingOverall = donorOverall(slot.player);
    item.outgoingPosition = displayPosition(sf(slot.player, 'Position'));
    item.replacementKind = kind;
    item.outgoingArchetype = sf(slot.player, 'PlayerType');
    item.archetype = fields.PlayerType;
    item.slot = String(slot.row);
    item.available = true;
    item.action = 'replace';
    item.recommended = !alternative && kind !== 'real-player';
    if (kind === 'out-of-position') item.reason = 'Uses a fictional reserve at another position. The new player keeps their position and can be added to the depth chart in-game.';
    if (kind === 'real-player') item.reason = 'Replaces an existing real player at the same position. The incoming player has a higher overall.';
    const original = read(slot.player, Object.keys(fields));
    const raw = JSON.stringify(updatedLook);
    item.equipmentChanges = equipmentPreviewChanges(slot.raw, raw);
    proposals.push({ item, fields, original, row: slot.row, visualRow: slot.visualRow, beforeRaw: slot.raw, raw });
  }
  rows.sort((a, b) => Number(Boolean(b.available)) - Number(Boolean(a.available)) ||
    Number(b.action === 'replace') - Number(a.action === 'replace') ||
    (b.overall ?? -1) - (a.overall ?? -1) ||
    a.team.localeCompare(b.team) || a.player.localeCompare(b.player));
  return { rows, proposals, alreadyPresent };
}

function reportFor(rows) {
  return { prefix: 'real-players-report', toolId, toolName,
    headings: ['Player', 'Team', 'DonorPosition', 'DonorOverall', '2026FBSVerified', '2026FBSPosition', 'Status', 'IdentityEvidence', 'Replaces', 'Appearance',
      'Action', 'PreviousOverall', 'RatingAndArchetypeChanges', 'ImportedPlayerProtection', 'NewNILCost', 'InheritedBaseNILValue', 'OutgoingJersey', 'ImportedJersey', 'CrewJersey', 'JerseyNote',
      'EquipmentSource', 'EquipmentNote', 'EquipmentChanges', 'DonorAppearance', 'ReplacementKind', 'OutgoingPosition', 'OutgoingOverall'],
    rows: rows.map(row => [row.player, row.team, row.position, row.overall ?? '', row.fbsVerified ? 'Yes' : 'No',
      row.fbsPosition ?? '', row.status, row.reason, row.replaces ?? '', row.appearance ?? '', row.action ?? '',
      row.previousOverall ?? '', row.ratingChanges?.length ? JSON.stringify(row.ratingChanges) : '', row.action === 'replace' || row.enablesProtection ? 'Yes' : '', row.nilCost ?? '', row.baseNilValue ?? '', row.outgoingJersey ?? '', row.incomingJersey ?? '', row.donorJersey ?? '', row.jerseyNote ?? '',
      row.equipment ?? '', row.equipmentNote ?? '', row.equipmentChanges?.length ? JSON.stringify(row.equipmentChanges) : '',
      row.donorAppearance ? JSON.stringify(row.donorAppearance) : '', row.replacementKind ?? '', row.outgoingPosition ?? '', row.outgoingOverall ?? '']) };
}

async function preview(context) {
  const activePath = checkedDynastyPath(context.savePath);
  const bundled = !context.options?.donorSave;
  const donorPath = bundled ? bundledDonorPath : checkedDynastyPath(context.options.donorSave);
  if (bundled && !fs.existsSync(donorPath)) throw Error('The bundled Crew roster is missing. Reinstall the Toolkit or select a donor file.');
  if (!bundled && fs.realpathSync.native(activePath).toLowerCase() === fs.realpathSync.native(donorPath).toLowerCase()) {
    throw Error('Choose a separate Crew donor dynasty. The Active Save is the import destination.');
  }
  const activeFingerprint = saveFingerprint(activePath), donorFingerprint = saveFingerprint(donorPath);
  const loaded = await loadEquipmentTables(activePath, context.schemaPath);
  const preseason = assertYearZero(loaded);
  let snapshot;
  if (bundled) {
    try { snapshot = JSON.parse(gunzipSync(fs.readFileSync(donorPath))); }
    catch { throw Error('The bundled Crew roster could not be read. Reinstall the Toolkit or select a donor file.'); }
  } else snapshot = await projectRealPlayersDonor(donorPath, context.schemaPath);
  const source = donorIndex(snapshot, bundled);
  toolProgress(47, 'Comparing player identities and finding safe roster slots…');
  const fbs = loadFbsRoster();
  const importExistingRatings = context.options?.importExistingRatings === true;
  const { rows, proposals, alreadyPresent } = await buildCandidates(loaded, source, preseason, fbs, importExistingRatings);
  const ratingUpdates = proposals.filter(({ item }) => item.action === 'ratings').length;
  if (saveFingerprint(activePath) !== activeFingerprint || saveFingerprint(donorPath) !== donorFingerprint) {
    throw Error('The Active Save or donor file changed during Preview. Run Preview again.');
  }
  const report = reportFor(rows);
  const result = { status: 'preview', mode: 'preview', resultKind: toolId, savePath: activePath, backupPath: null,
    reportPath: context.reports.create(report),
    summary: [{ label: 'Ready for review', value: proposals.length }, { label: 'Already on active rosters', value: alreadyPresent },
      { label: 'Unavailable or ambiguous', value: rows.length - proposals.length },
      ...(importExistingRatings ? [{ label: 'Existing ratings updates', value: ratingUpdates }] : [])],
    details: { canApply: Boolean(proposals.length), donorName: bundled ? bundledDonorName : path.basename(donorPath), donorBundled: bundled,
      donorSourceSha256: snapshot.sourceSha256, fbsReference: fbs.metadata, importExistingRatings,
      totalPreviewRows: rows.length, changes: rows } };
  return { ...result, planId: storePlan({ toolId, savePath: activePath, saveFingerprint: activeFingerprint, donorPath, donorFingerprint, result, proposals }) };
}

async function apply(context) {
  const { planId, selectedIds, confirmedReplacementIds = [] } = context.options ?? {};
  const plan = takePlan(planId), activePath = checkedDynastyPath(context.savePath);
  if (plan.toolId !== toolId || path.resolve(plan.savePath) !== activePath) throw Error('This Preview does not belong to Real Players and the Active Save.');
  if (!Array.isArray(selectedIds) || !selectedIds.length || new Set(selectedIds).size !== selectedIds.length) throw Error('Select at least one reviewed player.');
  const byId = new Map(plan.proposals.map(proposal => [proposal.item.id, proposal]));
  const selected = selectedIds.map(id => byId.get(id));
  if (selected.some(proposal => !proposal)) throw Error('The selected players are unavailable in the reviewed Preview.');
  const replacements = selected.filter(proposal => proposal.item.action === 'replace');
  const confirmed = new Set(Array.isArray(confirmedReplacementIds) ? confirmedReplacementIds : []);
  if (confirmed.size !== replacements.length || replacements.some(proposal => !confirmed.has(proposal.item.id))) {
    throw Error('Confirm every reviewed roster replacement.');
  }
  const realReplacements = replacements.filter(proposal => proposal.item.replacementKind === 'real-player');
  const confirmedReal = new Set(context.options.confirmedRealReplacementIds ?? []);
  if (confirmedReal.size !== realReplacements.length || realReplacements.some(proposal => !confirmedReal.has(proposal.item.id))) {
    throw Error('Explicitly confirm every real player being replaced.');
  }
  const selectedRows = new Set(selected.map(proposal => proposal.row));
  if (selectedRows.size !== selected.length) throw Error('Choose only one player for each reviewed roster slot.');
  const checkDonor = () => {
    let fingerprint;
    try { fingerprint = saveFingerprint(plan.donorPath); } catch { /* A missing donor also invalidates the preview. */ }
    if (fingerprint !== plan.donorFingerprint) throw Error('The donor file changed after Preview. Run Preview again.');
  };
  if (saveFingerprint(activePath) !== plan.saveFingerprint) throw Error('The Active Save changed after Preview. Run Preview again.');
  checkDonor();
  const loaded = await loadEquipmentTables(activePath, context.schemaPath);
  if (!assertYearZero(loaded)) throw Error('Review player changes on a Year 0 preseason save before any games are played.');
  await readGenerationPlayerStrings(loaded.players);
  if (replacements.length) {
    const statistics = await planRosterStatisticsReset(loaded, replacements.map(proposal => proposal.row));
    if (statistics.changes.length) throw Error('A reviewed replacement slot already has player statistics. No players were replaced.');
  }
  const protectedPlayers = snapshotProtectedPlayers(loaded.players, selectedRows, new Map(selected.map(proposal => [proposal.row, Object.keys(proposal.fields)])));
  const before = snapshotVisualsForVerification(loaded.visuals, snapshotVisualRawData(loaded.visuals.records));
  const assignments = replacements.map(proposal => ({ table: 'visuals', row: proposal.visualRow, field: 'RawData',
    oldValue: proposal.beforeRaw, newValue: proposal.raw }));
  assertEquipmentAssetWrites(assignments);
  const cross = replacements.filter(proposal => proposal.item.replacementKind === 'out-of-position');
  if (cross.length) {
    const index = rosterIndex(loaded);
    const depthByTeam = new Map();
    for (const proposal of cross) {
      const team = index.teams.find(team => team.name === proposal.item.team && team.players.some(player => player.row === proposal.row));
      if (team && !depthByTeam.has(team)) depthByTeam.set(team, await depthChartPlayers(loaded, index, team));
      const lineup = depthByTeam.get(team);
      if (!lineup || lineup.has(proposal.row) || sf(loaded.players.records[proposal.row], 'CharacterGameplay') !== NULL_REFERENCE) {
        throw Error('A reviewed reserve is no longer safe to change positions. Run Preview again.');
      }
    }
  }
  for (const proposal of selected) {
    const player = loaded.players.records[proposal.row];
    const { item } = proposal;
    const real = item.replacementKind === 'real-player';
    const validTarget = real ? destinationKind(player) === 'real' && sf(player, 'Position') === proposal.fields.Position &&
      donorOverall(player) !== null && donorOverall(player) < proposal.fields.OverallRating : destinationKind(player) === 'fictional';
    if (!isDeepStrictEqual(read(player, Object.keys(proposal.original)), proposal.original) ||
        item.action === 'replace' && (!validTarget || before.get(proposal.visualRow) !== proposal.beforeRaw)) {
      throw Error('A reviewed roster slot changed after Preview. Run Preview again.');
    }
  }
  const status = { replace: 'Imported', ratings: 'Ratings updated', protect: 'EA protection enabled' };
  const rows = selected.map(proposal => ({ ...proposal.item, status: status[proposal.item.action], available: false }));
  const reportPath = context.reports.create(reportFor(rows));
  const backupPath = createBackup(activePath);
  for (const proposal of selected) {
    const player = loaded.players.records[proposal.row];
    for (const [field, value] of Object.entries(proposal.fields)) {
      if (!isDeepStrictEqual(player[field], value)) player[field] = value;
    }
    if (proposal.item.action === 'replace') loaded.visuals.records[proposal.visualRow].RawData = proposal.raw;
  }
  verifyProtectedPlayers(protectedPlayers, loaded.players);
  loaded.players.updateBuffer?.();
  await saveEquipmentCandidate(loaded, context.schemaPath, before, assignments, plan.saveFingerprint, async opened => {
    const { players } = await readTables(opened.franchise, { players: PLAYER_TABLE_UID });
    await readGenerationPlayerStrings(players);
    verifyProtectedPlayers(protectedPlayers, players);
    for (const proposal of selected) {
      for (const [field, value] of Object.entries(proposal.fields)) {
        if (!isDeepStrictEqual(sf(players.records[proposal.row], field), value)) {
          throw Error(`The reopened save did not retain ${field} for ${proposal.item.player}. The Active Save was kept unchanged.`);
        }
      }
    }
    checkDonor();
  }, { releaseSource: () => releaseGenerationSource(loaded) });
  completePlan(planId);
  const summary = [{ label: 'Players imported', value: replacements.length },
    { label: 'Real players replaced', value: realReplacements.length },
    { label: 'Existing players updated', value: selected.filter(proposal => proposal.item.action === 'ratings').length },
    { label: 'Older imports protected', value: selected.filter(proposal => proposal.item.enablesProtection).length }].filter(item => item.value);
  return { ...plan.result, mode: 'apply', status: 'completed', planId: null, backupPath, reportPath,
    summary, historySummary: summary,
    details: { ...plan.result.details, canApply: false, changes: rows, totalPreviewRows: rows.length } };
}

export async function runRealPlayers(context) {
  if (context.mode === 'preview') return preview(context);
  if (context.mode === 'apply') return apply(context);
  throw Error('Run mode must be Preview or Apply.');
}
