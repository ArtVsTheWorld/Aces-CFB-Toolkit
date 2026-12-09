import fs from 'node:fs';
import path from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {createBackup} from '../../services/files.js';
import {isOriginalEaPlayer} from '../../services/originalEaPlayers.js';
import {openCfb27Save, readTables, PLAYER_TABLE_UID, TEAM_TABLE_UID} from '../../services/save.js';
import {validatePickedSaveName} from '../../services/savePicker.js';
import {validateSaveContainer, writeFixedSaveCandidate} from '../../services/saveContainer.js';
import {PLAYER_PICKER_FIELDS} from '../../services/settingsFields.js';
import {toolProgress} from '../../services/toolProgress.js';
import {formatHeight, formatWeight} from '../../../shared/playerMeasurements.js';
import {displayPosition} from '../../../shared/localization.js';
import {buildRosterTeamNames, ROSTER_TABLE_UID, VALID_POSITIONS} from '../equipment/shared.js';
import {parseRef} from '../equipment/openSave.js';
import {buildEquipmentUserProtection, EQUIPMENT_USER_TABLE_UID, EQUIPMENT_FRANCHISE_TABLE_UID} from '../equipment/userProtection.js';
import {matchesPlayerScope, normalizePlayerScope, playerScopeCatalog} from '../playerScope.js';
import {loadPlayerSkinToneReader} from '../playerSkinTone.js';
import {completePlan, saveFingerprint, storePlan, takePlan} from '../jersey/planStore.js';
import {equipmentDynastyId, quickstartPlayerKey} from '../../services/quickstartMemory.js';
import {animationSlotCounts, byAnimationPriority, currentGameplayAnimations, openPlayerAnimationStorage, planGameplay, poolForReference, writeGameplay} from './gameplay.js';
import {buildLabel, bodyTypeNeedsMeasurementReview, canRollBallCarryStyle, chooseBodyType, knownBuild, LOAF_OF_BREAD, rollAnimations} from './styles.js';

const ID = 'player-dna', NAME = 'Player DNA';
const fields = [...PLAYER_PICKER_FIELDS, 'CharacterGameplay', 'CharacterBodyType', 'Height', 'Weight', 'JerseyNum'];
const tableIds = {
  players:PLAYER_TABLE_UID, teams:TEAM_TABLE_UID, rosters:ROSTER_TABLE_UID,
  franchiseUsers:EQUIPMENT_USER_TABLE_UID, franchiseInfo:EQUIPMENT_FRANCHISE_TABLE_UID
};
const tableFields = {
  players:fields, teams:['TeamIndex','DisplayName','ShortName','LongName','Roster'],
  franchiseUsers:['UserEntity'], franchiseInfo:['LeagueOwner']
};
const hash = buffer => createHash('sha256').update(buffer).digest('hex');

async function animationTracking(context, loaded) {
  if (!context.animationMemory) return null;
  const id = await equipmentDynastyId(loaded.franchise).catch(() => null);
  return id === null ? null : context.animationMemory.snapshot(id);
}

function carryDistribution(loaded, gameplay) {
  const existing = new Map();
  let carriers = 0, alreadyLoaf = 0, unreadable = 0;
  for (const row of loaded.teamNames.keys()) {
    const player = loaded.players.records[row];
    if (!canRollBallCarryStyle(player.Position)) continue;
    carriers++;
    const reference = player.CharacterGameplay;
    if (!existing.has(reference)) existing.set(reference, currentGameplayAnimations(gameplay, reference));
    const animations = existing.get(reference);
    if (!animations) unreadable++;
    else if (animations.bcCarryStyle === LOAF_OF_BREAD) alreadyLoaf++;
  }
  // An unreadable record could already use this style. Reserve that room
  // rather than exceeding the save-wide cap without knowing it.
  const cap = Math.floor(carriers / 100);
  return {carriers, cap, alreadyLoaf, unreadable, added:0,
    remaining:Math.max(0,cap-alreadyLoaf-unreadable)};
}

async function load(context, readHead = false, settingsOnly = false) {
  validatePickedSaveName(context.savePath, ID);
  const opened = await openCfb27Save(context.savePath, context.schemaPath);
  const tables = await readTables(opened.franchise, tableIds, settingsOnly ? {...tableFields,players:PLAYER_PICKER_FIELDS} :
    readHead ? {...tableFields,players:[...fields,'GenericHeadAssetName']} : tableFields);
  let protectedRtgRows;
  try {
    protectedRtgRows = buildEquipmentUserProtection(tables).playerRows;
  } catch {
    throw Error('The saved Road to Glory player reference is unavailable. Player DNA requires a verified player reference.');
  }
  if (/^RTG-/i.test(path.basename(opened.savePath)) && !protectedRtgRows.size) {
    throw Error('Player DNA could not verify your Road to Glory player. Choose a supported Road to Glory save.');
  }
  const rosterNames = buildRosterTeamNames(tables.players, tables.teams, tables.rosters);
  const teamNames = new Map();
  for (const [row, name] of rosterNames) {
    const player = tables.players.records[row];
    if (!name || !player || player.isEmpty || protectedRtgRows.has(row) || Number(player.TeamIndex) === 255 ||
        !player.FirstName || !player.LastName || !VALID_POSITIONS.includes(player.Position) ||
        player.FirstName === 'Omar' && player.LastName === 'Omar') continue;
    teamNames.set(row, name);
  }
  if (!teamNames.size) throw Error('Player DNA could not identify eligible active players in this save.');
  return {...opened, ...tables, teamNames, protectedRtgRows};
}

export async function preparePlayerDna(context) {
  const loaded = await load(context,false,true);
  const tracking = await animationTracking(context, loaded);
  const teamNames = new Map([...loaded.teamNames].map(([row, name]) => [Number(loaded.players.records[row].TeamIndex), name]));
  const catalog = playerScopeCatalog(loaded.players.records, teamNames);
  const players = catalog.players.filter(player => loaded.teamNames.has(Number(player.value))).map(player => {
    const team = loaded.teamNames.get(Number(player.value));
    return {...player, team, label:`${player.name} · ${team} · ${displayPosition(player.position)}`};
  });
  return {...catalog, players, teams:[...new Set(loaded.teamNames.values())].sort(), protectedRtgPlayers:loaded.protectedRtgRows.size,
    animationMemoryCount:tracking?.keys.size ?? null};
}

function flags(options) {
  const result = {
    bodyTypes:options.bodyTypes ?? true,
    animationStyles:options.animationStyles ?? false,
    replaceExisting:options.replaceExisting ?? false,
    protectOriginalEaPlayers:options.protectOriginalEaPlayers ?? true
  };
  if (Object.values(result).some(value => typeof value !== 'boolean')) throw Error('Choose valid Player DNA options.');
  if (!result.bodyTypes && !result.animationStyles) throw Error('Choose Body Types, Animation Styles, or both.');
  return result;
}

async function preview(context) {
  const {options = {}} = context;
  const enabled = flags(options);
  const scope = normalizePlayerScope(options);
  const loaded = await load(context, scope.skinToneGroups.length > 0);
  const fingerprint = hash(loaded.franchise.packedFileContents);
  if (saveFingerprint(loaded.savePath) !== fingerprint) throw Error('The save changed while Preview was loading. Run Preview again.');
  if (options.equipmentFingerprint !== undefined &&
      (!scope.playerRows.length || options.equipmentFingerprint !== fingerprint)) {
    throw Error('The save changed since the equipment run. Clear the equipment scope and choose players again.');
  }
  const names = new Set(loaded.teamNames.values());
  if (scope.teams.some(team => !names.has(team)) || scope.playerRows.some(row => !loaded.teamNames.has(Number(row)))) {
    throw Error('Choose eligible teams and players from the active save.');
  }
  const isDynasty = /^DYNASTY-/i.test(path.basename(loaded.savePath));
  const gameplay = enabled.animationStyles ? await openPlayerAnimationStorage(loaded.franchise, loaded.players, isDynasty) : null;
  const tracking = gameplay && await animationTracking(context, loaded);
  const trackedKeys = [];
  let rememberedPlayers = 0;
  const carry = gameplay && carryDistribution(loaded,gameplay);
  const availableAnimationSlots = gameplay ? animationSlotCounts(gameplay).free : 0;
  const sharedAnimationPlayers = gameplay ? [gameplay, gameplay.extended].reduce((total, pool) =>
    total + [...(pool?.owners.values() ?? [])].reduce((sum, count) => sum + (count > 1 ? count : 0), 0), 0) : 0;
  const scopedRows = new Set(scope.playerRows.map(Number)), scopedTeams = new Set(scope.teams);
  const playerFilters = {...scope, teams:[], playerRows:[]};
  const skinToneOf = await loadPlayerSkinToneReader(loaded.franchise, scope.skinToneGroups);
  const assignments = [], rows = [];
  let matched = 0, protectedPlayers = 0, bodyChanges = 0, animationChanges = 0, skipped = 0, animationSlotsSkipped = 0;
  let animationSlotsAllocated = 0;
  const eligible = [];
  for (const [row, team] of loaded.teamNames) {
    const player = loaded.players.records[row];
    if (scopedRows.size && !scopedRows.has(row)) continue;
    if (scopedTeams.size && !scopedTeams.has(team)) continue;
    if (!matchesPlayerScope(player, row, playerFilters, undefined, skinToneOf)) continue;
    matched++;
    if (enabled.protectOriginalEaPlayers && isOriginalEaPlayer(player)) {
      protectedPlayers++;
      continue;
    }
    eligible.push({row, team, player});
  }
  const ordered = gameplay ? byAnimationPriority(eligible) : eligible.sort((left, right) => left.row - right.row);
  for (const {row, team, player} of ordered) {
    const before = player.CharacterBodyType, changes = [], notices = [];
    const measurementReview = enabled.bodyTypes && bodyTypeNeedsMeasurementReview(before, player.Height, player.Weight);
    const proposed = enabled.bodyTypes && knownBuild(before) && !measurementReview
      ? chooseBodyType(player.Height, player.Weight, player.Position) : null;
    const body = proposed !== before ? proposed : null;
    if (body) {
      changes.push({label:'Body Type', before:buildLabel(before), after:buildLabel(body)});
      bodyChanges++;
    } else if (measurementReview) {
      notices.push('Check this player’s height and weight. They suggest a much slimmer build, so the current body type was kept.');
    } else if (enabled.bodyTypes && !proposed) {
      notices.push('Body type left alone because the measurements or current build are unfamiliar.');
    }
    const reference = gameplay ? player.CharacterGameplay : null;
    const playerKey = tracking && quickstartPlayerKey(player,row);
    const remembered = playerKey && tracking.keys.has(playerKey);
    if (remembered) rememberedPlayers++;
    const animation = gameplay && planGameplay(gameplay, reference, current => rollAnimations(current, {
      position:player.Position, height:player.Height, weight:player.Weight, build:body ?? before
    }, enabled.replaceExisting, Math.random, {repairOnly:Boolean(remembered),assignLoaf:carry.remaining > carry.added}));
    if (animation?.proposal?.characterAnimations?.bcCarryStyle === LOAF_OF_BREAD &&
        animation.changes.some(change => change.label === 'Ball Carry Style')) carry.added++;
    if (playerKey && !remembered && animation && !animation.capacityExhausted && !animation.notice) trackedKeys.push(playerKey);
    if (animation?.capacityExhausted) {
      animationSlotsSkipped++;
      notices.push('No private animation slot was available. The player’s style was kept.');
    }
    else if (animation?.notice) notices.push(animation.notice);
    if (animation?.changes?.length) {
      changes.push(...animation.changes);
      animationChanges += animation.changes.length;
    }
    if (animation?.reference) animationSlotsAllocated++;
    if (changes.length) assignments.push({row, before, body, reference, animation:animation?.changes?.length ? animation : null});
    if (notices.length || animation?.capacityExhausted) skipped++;
    if (changes.length || notices.length) rows.push({
      row, team, player:`${player.FirstName} ${player.LastName}`, position:displayPosition(player.Position),
      classYear:player.SchoolYear, overall:player.OverallRating, jersey:player.JerseyNum, height:formatHeight(player.Height),
      weight:formatWeight(player.Weight), changes, notices
    });
  }
  const animationCapacity = gameplay ? {...animationSlotCounts(gameplay),
    availableBefore:availableAnimationSlots, skipped:animationSlotsSkipped} : null;
  const summary = [
    {label:'Players matched', value:matched}, {label:'Players changed', value:assignments.length},
    {label:'Body type changes', value:bodyChanges}, {label:'Animation changes', value:animationChanges},
    {label:'Original EA players protected', value:protectedPlayers}, {label:'Players with skipped changes', value:skipped},
    ...(animationCapacity ? [{label:'Animation slots used',value:animationCapacity.used},
      {label:'Animation slots available to Player DNA',value:animationCapacity.free},
      ...(animationCapacity.regularFree === undefined ? [] :
        [{label:'Regular slots left for in-game edits',value:animationCapacity.regularFree}]),
      {label:'Players skipped for animation space',value:animationCapacity.skipped},
      {label:'New Loaf of Bread styles',value:carry.added},
      {label:'Loaf of Bread players after Apply',value:carry.alreadyLoaf+carry.added},
      {label:'Loaf of Bread cap across the save',value:carry.cap},
      ...(tracking ? [{label:'Players in Animation Memory',value:rememberedPlayers}] : [])] : [])
  ];
  const report = {
    prefix:'player-dna-report', toolId:ID, toolName:NAME,
    headings:['Row','Team','Player','Position','Class','Jersey','Height','Weight','Setting','Before','After','Notice'],
    rows:rows.flatMap(({row,team,player,position,classYear,jersey,height,weight,changes,notices}) => [
      ...changes.map(change => [row,team,player,position,classYear,jersey,height,weight,change.label,change.before,change.after,'']),
      ...notices.map(notice => [row,team,player,position,classYear,jersey,height,weight,'','','',notice])
    ])
  };
  const warnings = [];
  if (loaded.protectedRtgRows.size) warnings.push('Your Road to Glory player is protected.');
  if (sharedAnimationPlayers) warnings.push(`${sharedAnimationPlayers.toLocaleString()} players already share animation records. An in-game style edit can affect every player on the same record.`);
  if (animationSlotsSkipped) warnings.push(`Kept animations for ${animationSlotsSkipped.toLocaleString()} ${animationSlotsSkipped===1?'player':'players'} because there was no private animation slot available.`);
  if (gameplay && animationCapacity.free === 0) warnings.push('The planned changes leave no free animation slots.');
  if (carry?.alreadyLoaf > carry?.cap) warnings.push('Existing Loaf of Bread styles already exceed the 1% cap. This run keeps those styles and adds no more.');
  const result = {
    resultKind:ID, mode:'preview', status:'preview', savePath:loaded.savePath, backupPath:null,
    reportPath:context.reports.create(report), summary, historySummary:summary.slice(1,4),
    details:{canApply:assignments.length > 0, animationCapacity, animationSlotsSkipped, animationSlotsAllocated,
      protectOriginalEaPlayers:enabled.protectOriginalEaPlayers,
      protectedRtgPlayers:loaded.protectedRtgRows.size, warnings, totalPreviewRows:rows.length, changes:rows.slice(0,100)}
  };
  return {...result, planId:storePlan({
    toolId:ID, savePath:loaded.savePath, saveFingerprint:fingerprint, equipmentScoped:options.equipmentFingerprint!==undefined, assignments, previewRows:rows, report, result,
    animationTracking:tracking ? {dynastyId:tracking.dynastyId,revision:tracking.revision,keys:trackedKeys} : null
  })};
}

async function writeVerifiedCandidate(loaded, context, plan, gameplay) {
  const temporary = path.join(path.dirname(loaded.savePath), `.ace-player-dna-${randomUUID()}.tmp`);
  // Both edited Player fields are fixed-width. Their setters update the
  // record bits directly; let the serializer preserve the existing tables.
  for (const change of plan.assignments) {
    const record = loaded.players.records[change.row];
    if (change.body) record.CharacterBodyType = change.body;
    if (!change.animation) continue;
    writeGameplay(gameplay, change.animation, change.reference);
    if (change.animation.reference) record.CharacterGameplay = change.animation.reference;
  }
  loaded.players.updateBuffer();
  const expected = new Map(loaded.franchise.tables.map(table => [table.header.tableId, hash(table.data)]));
  try {
    toolProgress(70, 'Writing and reopening the candidate…');
    await writeFixedSaveCandidate(loaded.franchise, temporary);
    validateSaveContainer(fs.readFileSync(temporary), loaded.franchise.packedFileContents.length);
    const reopened = await openCfb27Save(temporary, context.schemaPath);
    if (reopened.franchise.tables.length !== expected.size ||
        reopened.franchise.tables.some(table => hash(table.data) !== expected.get(table.header.tableId))) {
      throw Error('The saved tables differ from the reviewed changes. The original save was kept unchanged.');
    }
    const tables = await readTables(reopened.franchise, {players:PLAYER_TABLE_UID},
      {players:['CharacterBodyType','CharacterGameplay']});
    const savedGameplay = gameplay && await openPlayerAnimationStorage(reopened.franchise, tables.players, Boolean(gameplay.extended));
    for (const change of plan.assignments) {
      const player = tables.players.records[change.row], animation = change.animation;
      const reference = animation && parseRef(player.CharacterGameplay);
      const pool = animation && poolForReference(savedGameplay, reference);
      if (change.body && player.CharacterBodyType !== change.body ||
          animation && (player.CharacterGameplay !== (animation.reference ?? change.reference) ||
            pool?.owners.get(animation.row) !== 1 || pool.occupied.get(pool.pointers.get(animation.row)) !== 1 ||
            !isDeepStrictEqual(JSON.parse(pool.table.records[animation.row].RawData), animation.proposal))) {
        throw Error('A saved body type or animation differs from Preview. The original save was kept unchanged.');
      }
    }
    if (saveFingerprint(loaded.savePath) !== plan.saveFingerprint) throw Error('The save changed after Preview. The original save was kept unchanged.');
    toolProgress(96, 'Publishing the verified save…');
    const fingerprint = plan.equipmentScoped ? hash(reopened.franchise.packedFileContents) : undefined;
    fs.renameSync(temporary, loaded.savePath);
    return fingerprint;
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

async function apply(context) {
  const plan = takePlan(context.options?.planId);
  if (plan.toolId !== ID || path.resolve(plan.savePath) !== path.resolve(context.savePath)) {
    throw Error('This preview does not belong to Player DNA and the active save.');
  }
  if (saveFingerprint(plan.savePath) !== plan.saveFingerprint) throw Error('The save changed after Preview. Run Preview again.');
  const tracking = plan.animationTracking;
  const memory = context.animationMemory;
  if (tracking && (!memory || memory.snapshot(tracking.dynastyId).revision !== tracking.revision)) {
    throw Error('Animation Memory changed after Preview. Run Preview again.');
  }
  if (!plan.assignments.length) return {...plan.result, mode:'apply', status:'no-changes', planId:context.options.planId};
  const loaded = await load(context);
  const gameplay = plan.assignments.some(change => change.animation) ?
    await openPlayerAnimationStorage(loaded.franchise, loaded.players, /^DYNASTY-/i.test(path.basename(loaded.savePath))) : null;
  for (const change of plan.assignments) {
    const record = loaded.players.records[change.row];
    if (!loaded.teamNames.has(change.row) || record.CharacterBodyType !== change.before ||
        change.animation && record.CharacterGameplay !== change.reference) {
      throw Error('A player changed after Preview. Run Preview again.');
    }
  }
  if (saveFingerprint(plan.savePath) !== plan.saveFingerprint) throw Error('The save changed after Preview. Run Preview again.');
  const staged = tracking?.keys.length ? memory.stage(tracking.dynastyId,tracking.keys,tracking.revision) : null;
  try {
    const backupPath = createBackup(loaded.savePath);
    const equipmentFingerprint = await writeVerifiedCandidate(loaded, context, plan, gameplay);
    completePlan(context.options.planId);
    const details = {...plan.result.details};
    if (staged) {
      try { details.animationMemoryCount = staged.commit(); }
      catch {
        details.warnings = [...details.warnings, 'The save was updated, but Animation Memory could not be saved. Check the Toolkit settings folder before rerunning.'];
      }
    }
    const reportPath = context.reports.create(plan.report);
    return {...plan.result, details, ...(equipmentFingerprint ? {equipmentFingerprint} : {}), mode:'apply', status:'completed', backupPath, reportPath, planId:context.options.planId};
  } finally {
    staged?.cancel();
  }
}

export async function runPlayerDna(context) {
  validatePickedSaveName(context.savePath, ID);
  if (context.mode === 'preview') return preview(context);
  if (context.mode === 'apply') return context.animationMemory ? context.animationMemory.exclusive(() => apply(context)) : apply(context);
  throw Error('Run mode must be preview or apply.');
}
