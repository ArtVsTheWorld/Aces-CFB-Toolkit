import {CLEAT_COLOR_OVERRIDES,defaultTeamCleatColor,normalizeCleatColorMode,normalizeTeamCleatColors} from './core/cleatColors.js';
import installedEquipmentSources from '../../../shared/installedEquipmentSources.cjs';
import donorSources from '../../../shared/donorSources.cjs';
import EquipmentCollisions from '../../../shared/equipmentCollisions.cjs';
import SecondaryAccessoryTheme from '../../../shared/secondaryAccessoryTheme.cjs';
import { accessoryThemePreview } from './core/secondaryAccessoryTheme.js';
import {assertEquipmentUserProtection,equipmentUserProtectionAudit} from './userProtection.js';
import {playerSkinToneReader} from '../playerSkinTone.js';
import NoDrip from '../../../shared/noDrip.cjs';
import {removalCatalog,retiredRemovalAliases,normalizeRemovalItems} from './core/removal.js';
import {progressRange} from '../../services/toolProgress.js';
import {originalEaProtectionEnabled,originalEaProtectionAudit,originalEaIdentity,isOriginalEaPlayer} from '../../services/originalEaPlayers.js';
import { CROSS_DONOR_GROUPS, DEFAULT_CROSS_DONOR_GROUPS, normalizeCrossDonorGroups } from './core/donorGroups.js';
import fs from 'node:fs';
import path from 'node:path';
import { quickstartPlayerKey, equipmentDynastyId } from '../../services/quickstartMemory.js';
import { takePlan } from '../jersey/planStore.js';
import { normalizeFillFrequencies } from './core/frequency.js';
import { aceItem } from './aceInventory.js';
import { normalizeTattooChances } from './core/tattoos.js';
import { saveFingerprint } from '../jersey/planStore.js';
import { DEFAULT_MOUTHPIECE_LIMITS, normalizeMouthpieceLimits, DEFAULT_MOUTHPIECE_POSITIONS, normalizeMouthpiecePositions } from './core/mouthpieceSettings.js';
import { loadEquipmentDonorSource } from './donorSource.js';
import { mulberry32, patchFreshmanEquipment, randomizerLowestEntries } from "./core/patcher.js";
import { applyGlobalEquipmentFixes, omitUnwornLowestCoverage, APPROVED_SKILL_HELMETS, HELMET_FAMILY_DISTRIBUTION_LABEL, SOCK_DISTRIBUTION_LABEL, UNDERSHIRT_DISTRIBUTION_LABEL } from "./core/globalFixes.js";
import { applyEquipmentPlan, buildFcsTeamIndexes, buildRosterPlayerRows, buildTeamApparel, buildTeamNames, cacheEquipmentPlan, loadEquipmentSettingsTables, loadEquipmentTables, makeEligible, normalizeEquipmentPlayerFilters, prepareEquipment, resolveTeamIndexes, snapshotVisualRawData, splitList, validateTable } from "./shared.js";
import { equipmentPreviewChanges, groupPatcherPreviewRows, limitEquipmentPreview, summarizeVisualChanges } from "./preview.js";
import { parseRef, sf } from "./openSave.js";
import { displayPosition } from "../../../shared/localization.js";
import { equipmentDisplayValue, mouthpieceDisplayValue } from "./catalog.js";
import { accessoryColorSlot, neutralAccessorySlots } from "./teamAccessoryColors.js";
import { defaultTeamAccessoryWeights, defaultTeamTapeWeights, normalizeAccessoryColorWeights, normalizeTeamTapeColors, normalizeTeamAccessoryColors } from "./core/recolor.js";
import { buildRosterPlayerApparel, buildRosterTeamNames, equipmentTeamColors } from "./shared.js";
import TattooFrequency from '../../../shared/tattooFrequency.cjs';
import { finalizeTattooPositionAudit, addRandomizerAceTattoos, normalizeTattooSelection, UNLOCKED_TATTOO_POOL, ACE_TATTOO_POOL } from "./core/tattoos.js";
import { equipmentSkipReporting, modAddedFcsPlayerRows } from "./skipReporting.js";
import { createVisualDraft, finalizeVisualDraft, finalizeRandomizedVisualDraft, allowAcceptedLowestMidriffs, sortVisualAssignments, retainRandomizerResults, retainPatcherResults } from './visualDraft.js';
import {protectedTattooVisualRows} from './realTattooProtection.js';
import {equipmentSettingsDonors} from './preparationData.js';
import { DEFAULT_LOWER_JERSEY_CAPS, DEFAULT_CUTOFF_PANTS_CAPS, DEFAULT_MID_LENGTH_PERCENT, normalizeMidLengthPercent, normalizeUniformCaps } from "./core/unlockedUniforms.js";
import { DEFAULT_VISOR_FREQUENCIES, DEFAULT_UNDERSHIRT_WEIGHTS, normalizeUndershirtWeights, normalizeVisorFrequencies } from "./core/passSettings.js";
import { equipmentDisplayName } from "./catalog.js";
import { modPoolEditorCatalog, normalizeModPools } from "./core/modPools.js";
import { normalizeFacemaskPools, helmetModelsFor, HELMET_POSITIONS, DEFAULT_HELMET_WEIGHTS, normalizeHelmetDistribution } from "./core/helmets.js";
import { CLEAT_BALANCE_PASS, planCleatBalance } from './core/balanceCleats.js';

const FRESHMAN_ID = "freshman-equipment", PATCHER_ID = "equipment-patcher";
const names = Object.freeze({ [FRESHMAN_ID]: "Equipment Randomizer", [PATCHER_ID]: "Equipment Patcher" });
function percentage(value, fallback, label) { const number = value === undefined ? fallback : Number(value); if (value === "" || !Number.isInteger(number) || number < 0 || number > 100) throw new Error(`${label} must be a whole percentage from 0 through 100.`); return number; }
function normalize(options, freshman) {
  const usingAceEquipmentMod=EquipmentCollisions.validateAce(options?.usingAceEquipmentMod,options?.usingUnlockedMod);
  if(options?.usingSpecterMod!==undefined&&typeof options.usingSpecterMod!=="boolean")throw Error("Choose Specter’s Helmets & Visors using its checkbox.");
  const usingSpecterMod=options?.usingSpecterMod===true;
  const helmetDistribution = normalizeHelmetDistribution(!freshman && options?.helmetFix ? options?.helmetDistribution : undefined,usingSpecterMod);
  const bearsPadsReplacement = options?.bearsPadsReplacement ?? "shooter";
  if (options?.bearsPadsSleeveFix && !["shooter", "none", "mixed"].includes(bearsPadsReplacement)) throw new Error("Choose a replacement style for Bear’s Pads sleeves.");
  const donorMode = freshman ? String(options?.donorMode ?? "top") : "top";
  if (!["top", "selected"].includes(donorMode)) throw new Error("Choose top-rated donors or selected players.");
  const donorRows = donorMode === "selected" ? [...new Set(splitList(options?.donorRows).map(value => /^\d+$/.test(value) ? Number(value) : NaN))] : undefined;
  if (donorRows && (!donorRows.length || donorRows.some(row => !Number.isSafeInteger(row) || row < 0))) throw new Error("Select at least one eligible donor player from the donor source.");
  if (freshman && options?.forceCrossPosition && options?.disableCrossPosition) throw new Error("Disable cross-position mixing and forced mixing cannot both be enabled.");
  const crossPositionPercent = percentage(options?.crossPositionPercent, options?.forceCrossPosition ? 100 : options?.disableCrossPosition ? 0 : 10, "Cross-position mixing chance");
  const multipleDonorPercent = percentage(options?.multipleDonorPercent, options?.forceCrossPosition ? 0 : 30, "Multiple-donor chance");
  if (freshman && crossPositionPercent + multipleDonorPercent > 100) throw new Error("Cross-position mixing and multiple-donor chances must total no more than 100%. The remainder uses one donor.");
  const expandedEquipmentPercent = percentage(options?.expandedEquipmentPercent, 10, "Unlocked Equipment Pool chance");
  const noDripPercentages = NoDrip.normalize(options?.noDripPercentages);
  const top = donorMode === "selected" ? 30 : Number(options?.top ?? 30); if (freshman && (!Number.isInteger(top) || top < 1)) throw new Error("Top donor count must be a positive integer.");
  const undershirtColor = String(options?.undershirtColor ?? "weighted"); if (!["weighted", "custom", "primary", "secondary", "white", "black"].includes(undershirtColor)) throw new Error("Unknown rolled-jersey undershirt color.");
  const unlockedColorTheme = String(options?.unlockedColorTheme ?? "team"); if (!["weighted", "team", "primary", "secondary", "black", "white", "random"].includes(unlockedColorTheme)) throw new Error("Unknown unlocked accessory color theme.");
  const tapeColorMode = String(options?.tapeColorMode ?? "accessory");
  if (!["distribution", "accessory"].includes(tapeColorMode)) throw new Error("Choose a team tape distribution or match player accessory color.");
  const cleatColorMode = !freshman && options?.unlockedRecolorFix ? normalizeCleatColorMode(options?.cleatColorMode) : 'leave';
  const teamCleatColors = normalizeTeamCleatColors(cleatColorMode === 'override' ? options?.teamCleatColors : undefined);
  const brandedMouthpieceFrequency = percentage(options?.brandedMouthpieceFrequency, 75, "Branded mouthpiece frequency");
  const accessoryColorWeights = normalizeAccessoryColorWeights(options?.unlockedRecolorFix && unlockedColorTheme === "weighted" ? options?.accessoryColorWeights : undefined), teamTapeColors = normalizeTeamTapeColors(options?.unlockedRecolorFix && tapeColorMode === "distribution" ? options?.teamTapeColors : undefined);
  const teamAccessoryColors = normalizeTeamAccessoryColors(options?.unlockedRecolorFix && unlockedColorTheme === "team" ? options?.teamAccessoryColors : undefined);
  const fillFrequencies = normalizeFillFrequencies(options?.fillFrequencies, { cutoffPants: !freshman, tattoos: !freshman });
  const legacyTattooCap = options?.unlockedTattooCap === undefined || options.unlockedTattooCap === ''
    ? undefined : Number(options.unlockedTattooCap);
  const tattooFrequency = TattooFrequency.normalize(options?.tattooFrequency, legacyTattooCap, fillFrequencies.tattoos);
  fillFrequencies.tattoos = tattooFrequency.fill;
  const unlockedTattooCap = tattooFrequency.rate;
  if (options?.clearTattoos && options?.unlockedTattooFix) throw new Error('Clear Tattoos and Add Tattoos cannot both be enabled. Choose one tattoo pass.');
  const unlockedTattooSelection = normalizeTattooSelection(options?.unlockedTattooFix ? options?.unlockedTattooSelection : undefined,usingAceEquipmentMod);
  const playerFilters = normalizeEquipmentPlayerFilters(options, !freshman);
  return { tattooFrequency, secondaryAccessoryTheme: SecondaryAccessoryTheme.normalize(options?.secondaryAccessoryTheme), ...(options?.installedSources ? {installedSources:installedEquipmentSources.normalize(options.installedSources)} : {}), ...(usingAceEquipmentMod?{usingAceEquipmentMod}:{}),...(usingSpecterMod?{usingSpecterMod}:{}),cleatColorMode, teamCleatColors, donorSources: freshman?donorSources.normalize(options?.donorSources):{}, removeEquipment: !freshman && Boolean(options?.removeEquipment), removeEquipmentItems: !freshman && options?.removeEquipment ? normalizeRemovalItems(options?.removeEquipmentItems??[]) : [], protectPreviouslyRandomized: options?.protectPreviouslyRandomized !== false, randomizeDonors: options?.randomizeDonors === true, fillFrequencies, tattooChances: normalizeTattooChances(options?.tattooChances), lowerRolledJerseyFix: !freshman && Boolean(options?.lowerRolledJerseyFix), cutoffPantsFix: !freshman && Boolean(options?.cutoffPantsFix), replaceStandardWithCutoff: !freshman && Boolean(options?.replaceStandardWithCutoff), adjustOutfitForCutoff: !freshman && !usingAceEquipmentMod && options?.adjustOutfitForCutoff !== false, lowerJerseyCaps: normalizeUniformCaps(options?.lowerJerseyCaps, DEFAULT_LOWER_JERSEY_CAPS, "Lower Rolled Jersey"), cutoffPantsCaps: normalizeUniformCaps(options?.cutoffPantsCaps, DEFAULT_CUTOFF_PANTS_CAPS, "Cutoff Pants"), cutoffMidLengthPercent:normalizeMidLengthPercent(options?.cutoffMidLengthPercent), crossDonorGroups: normalizeCrossDonorGroups(options?.crossDonorGroups), mouthpiecePositions: normalizeMouthpiecePositions(options?.mouthpiecePositions), mouthpieceLimits: normalizeMouthpieceLimits(options?.mouthpieceLimits), donorFingerprint: String(options?.donorFingerprint ?? ""), modPools: normalizeModPools(options?.modPools, expandedEquipmentPercent, options), unlockedSocksFix: Boolean(options?.unlockedSocksFix), visorFrequencies: normalizeVisorFrequencies(options?.visorFrequencies), undershirtWeights: normalizeUndershirtWeights(options?.undershirtWeights), facemaskPools: normalizeFacemaskPools(options?.facemaskPools,usingSpecterMod), helmetDistribution, bearsPadsReplacement, bearsPadsSleeveFix: Boolean(options?.bearsPadsSleeveFix), removeHandwarmers: Boolean(options?.removeHandwarmers), tapeColorMode, brandedMouthpieceFrequency, allowVicisZero2: Boolean(options?.allowVicisZero2), balanceExistingHelmets: Boolean(options?.balanceExistingHelmets), rerollExistingMouthpieces: Boolean(options?.unlockedMouthpieceFix && (options?.rerollExistingMouthpieces ?? options?.randomizeExistingMouthpieceColors)), seed: Math.floor(Math.random() * 0x100000000), top, crossPositionPercent, multipleDonorPercent, expandedEquipmentPercent, noDripPercentages, donorMode, donorRows, disableCrossPosition: freshman && crossPositionPercent === 0, donorSave: String(options?.donorSave ?? "").trim(), excludedTeams: splitList(options?.excludedTeams), includedTeams: splitList(options?.includedTeams), ...playerFilters, protectOriginalEaPlayers: originalEaProtectionEnabled(options), pantsFix: Boolean(options?.pantsFix), helmetFix: Boolean(options?.helmetFix), rolledJerseyFix: Boolean(options?.rolledJerseyFix), sockFix: Boolean(options?.sockFix), sleeveCompatibilityFix: Boolean(options?.sleeveCompatibilityFix), nikeThighPads: Boolean(options?.nikeThighPads), visorFix: Boolean(options?.visorFix), oakleyVisorFix: Boolean(options?.oakleyVisorFix), forceCrossPosition: freshman && crossPositionPercent === 100, usingVanillaPool: freshman && options?.usingVanillaPool !== false, usingUnlockedMod: Boolean(options?.usingUnlockedMod || !freshman && (options?.unlockedMouthpieceFix || options?.unlockedTattooFix || options?.cutoffPantsFix || options?.unlockedSocksFix)), usingRawAccessoriesMod: Boolean(options?.usingRawAccessoriesMod), usingEquipmentTruckMod: Boolean(options?.usingEquipmentTruckMod), noDripProfile: Boolean(options?.noDripProfile ?? freshman), unlockedRecolorFix: Boolean(options?.unlockedRecolorFix), unlockedMouthpieceFix: Boolean(options?.unlockedMouthpieceFix), allowRandomMouthpieceColors: Boolean(options?.allowRandomMouthpieceColors), randomizeExistingMouthpieceColors: Boolean(options?.unlockedMouthpieceFix && options?.randomizeExistingMouthpieceColors), clearTattoos: !freshman && Boolean(options?.clearTattoos), unlockedTattooFix: Boolean(options?.unlockedTattooFix), unlockedTattooCap, unlockedTattooSelection, unlockedColorTheme, accessoryColorWeights, teamAccessoryColors, teamTapeColors, undershirtColor };
}
export const normalizeEquipmentOptions = normalize;
export async function prepareEquipmentTool({ savePath, schemaPath, toolId, quickstartMemory, options }) {
  const needsDonors=toolId!==PATCHER_ID;
  const loaded = await loadEquipmentSettingsTables(savePath, schemaPath, needsDonors), prepared = prepareEquipment(loaded.teams.records);
  const teamColors = equipmentTeamColors(loaded.teams.records);
  const teamColorSlots = Object.fromEntries(Object.entries(teamColors).map(([team, palette]) => {
    const neutrals = neutralAccessorySlots(palette);
    return [team, {white:accessoryColorSlot('white', neutrals),black:accessoryColorSlot('black', neutrals)}];
  }));
  const equipmentMemoryCount=toolId===FRESHMAN_ID&&quickstartMemory?quickstartMemory.snapshot(await equipmentDynastyId(loaded.franchise),{savePath,players:loaded.players}).keys.size:null;
  const donorPlayers = needsDonors ? [...equipmentSettingsDonors(loaded)]
    .sort((a, b) => a.team.localeCompare(b.team) || a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName) || a.row - b.row)
    .map(player => ({ value: String(player.row), position: player.position, overall: player.overall, team: player.team, name: `${player.firstName} ${player.lastName}`, label: `${player.firstName} ${player.lastName} · ${player.team} · ${displayPosition(player.position)} · ${player.classYear} · #${player.jersey} · ${player.overall} OVR` })) : [];
  return { ...prepared, ...(toolId===PATCHER_ID ? {removalCatalog: removalCatalog(options), retiredRemovalAliases: retiredRemovalAliases(options?.installedSources)} : {removalCatalog: []}), cleatColorOverrides: CLEAT_COLOR_OVERRIDES, cleatColorDefaults: Object.fromEntries(prepared.teams.map(team=>[team.name.toLowerCase(),defaultTeamCleatColor(team.name)])), ...(loaded.userProtection.playerRows.size?{rtgProtection:equipmentUserProtectionAudit(loaded)}:{}), equipmentMemoryCount, defaultLowerJerseyCaps: DEFAULT_LOWER_JERSEY_CAPS, defaultCutoffPantsCaps: DEFAULT_CUTOFF_PANTS_CAPS, defaultCutoffMidLengthPercent:DEFAULT_MID_LENGTH_PERCENT, crossDonorGroups: CROSS_DONOR_GROUPS, defaultCrossDonorGroups: DEFAULT_CROSS_DONOR_GROUPS, defaultMouthpiecePositions: DEFAULT_MOUTHPIECE_POSITIONS, defaultMouthpieceLimits: DEFAULT_MOUTHPIECE_LIMITS, modPoolCategories: modPoolEditorCatalog(options), donorPlayers, defaultVisorFrequencies: DEFAULT_VISOR_FREQUENCIES, defaultUndershirtWeights: DEFAULT_UNDERSHIRT_WEIGHTS, helmetModels: helmetModelsFor(true).map(model => ({ ...model, facemasks: model.masks.map(id => ({ value: id, label: equipmentDisplayName(id,options) })) })), helmetPositions: HELMET_POSITIONS, defaultHelmetWeights: DEFAULT_HELMET_WEIGHTS, defaultRepairHelmetIds: APPROVED_SKILL_HELMETS, tattooPool: [...UNLOCKED_TATTOO_POOL,...ACE_TATTOO_POOL].map(item => ({...item,label:equipmentDisplayName(item.value,options)})), tapeColorDefaults: Object.fromEntries(prepared.teams.map(team => [team.name.toLowerCase(), defaultTeamTapeWeights(team.name, teamColors[team.name.toLowerCase()])])), accessoryColorDefaults: Object.fromEntries(prepared.teams.map(team => [team.name.toLowerCase(), defaultTeamAccessoryWeights(team.name, teamColors[team.name.toLowerCase()])])), teamColors, teamColorSlots, undershirtDistribution: UNDERSHIRT_DISTRIBUTION_LABEL, sockDistribution: SOCK_DISTRIBUTION_LABEL, helmetDistribution: HELMET_FAMILY_DISTRIBUTION_LABEL };
}
function donorDetail(change, options) {
  const grouped = new Map();
  for (const use of change.donorUses) {
    const key = `${use.donor.team}|${use.donor.row}`;
    const entry = grouped.get(key) ?? { donor: use.donor, groups: [] };
    entry.groups.push(use.group); grouped.set(key, entry);
  }
  const entries = [...grouped.values()];
  const vanilla = (change.vanillaChanges ?? []).map(item => `${item.category}: ${item.displayName}`);
  const unlocked = (change.unlockedChanges ?? []).map(item => `${item.category}: ${item.displayName}`);
  const raw = (change.rawChanges ?? []).map(item => `${item.category}: ${item.displayName}`);
  const truck = (change.equipmentTruckChanges ?? []).map(item => `${item.category}: ${item.displayName}`);
  const ace = (change.aceChanges ?? []).map(item => `${item.category}: ${item.displayName}`);
  const noDrip = change.noDrip ? `; No Drip — ${(change.noDripChanges ?? []).map(item => item.category).join(", ") || "already compatible"}` : "";
  const paint = (change.facePaint ?? []).map(item => `Facepaint: ${equipmentDisplayValue(item.asset,options)} (${item.source})`).join("; ");
  const brand = (change.brandCorrections ?? []).map(item => `${item.slot}: ${equipmentDisplayValue(item.oldItem, options)} → ${equipmentDisplayValue(item.newItem, options)} (${item.reason})`).join("; ");
  return {
    mode: change.crossPositionMixed ? "Cross-position mixed" : change.mixed ? "Multiple/mixed" : "Single donor",
    teams: [...new Set(entries.map(item => item.donor.team))].join("; "),
    players: `${entries.map(({ donor, groups }) => `${donor.firstName} ${donor.lastName} (${displayPosition(donor.position)}, ${donor.team}) — ${groups.join(" + ")}`).join("; ")}${vanilla.length ? `; CFB 27 Equipment Pool — ${vanilla.join("; ")}` : ""}${unlocked.length ? `; Unlocked Equipment Pool — ${unlocked.join("; ")}` : ""}${raw.length ? `; RAW Accessories Equipment Pool — ${raw.join("; ")}` : ""}${truck.length ? `; ELJAX’s Equipment Truck Pool — ${truck.join("; ")}` : ""}${ace.length ? `; Ace’s Equipment Additions — ${ace.join("; ")}` : ""}${noDrip}${paint ? `; ${paint}` : ""}${brand ? `; Brand protection — ${brand}` : ""}${change.fallbackNotes?.length ? `; Fallbacks — ${change.fallbackNotes.join("; ")}` : ""}`
  };
}
function visualAudit(row, players, oldRaw, newRaw) {
  const ref = parseRef(sf(players.records[row], "CharacterVisuals"));
  const before = ref ? oldRaw.get(ref.row) : undefined;
  const after = ref ? newRaw.get(ref.row) : undefined;
  return [ref?.row ?? "", summarizeVisualChanges(before, after), before ?? "", after ?? ""];
}

async function analyze(context, freshman) {
  const toolId = freshman ? FRESHMAN_ID : PATCHER_ID;
  const fingerprint = saveFingerprint(context.savePath);
  const options = normalize(context.options, freshman);
  if (!freshman && context.options?.balanceCleats === true) {
    const mode = context.options.cleatBalanceMode ?? 'balance';
    if (mode !== 'balance' && mode !== 'repair') throw new Error('Choose Balance Variety or Repair Only for cleats.');
    options.cleatBalanceMode = mode;
  }
  const loaded = await loadEquipmentTables(context.savePath, context.schemaPath);
  const skinToneOf = options.skinToneGroups.length ? playerSkinToneReader(loaded.visuals) : undefined;
  const protectedTattoos = protectedTattooVisualRows(loaded, options.installedSources);
  const draft = createVisualDraft(loaded.visuals, protectedTattoos); loaded.visuals = draft.table;
  validateTable(loaded.players, ["FirstName", "LastName", "Position", "SchoolYear", "RedshirtStatus", "CharacterBodyType", "CharacterVisuals", "PLYR_ASSETNAME"], "Player");
  validateTable(loaded.visuals, ["RawData"], "CharacterVisuals");
  validateTable(loaded.teams, ["TeamApparel"], "Team");
  const teamNames = buildTeamNames(loaded.teams.records);
  const teamApparel = buildTeamApparel(loaded.teams.records);
  const fcs = buildFcsTeamIndexes(loaded.teams.records);
  const excluded = resolveTeamIndexes(loaded.teams.records, options.excludedTeams);
  const included = resolveTeamIndexes(loaded.teams.records, options.includedTeams);
  const tracking = freshman && context.quickstartMemory ? context.quickstartMemory.snapshot(await equipmentDynastyId(loaded.franchise),{savePath:context.savePath,players:loaded.players}) : null;
  const playerRows = new Map(loaded.players.records.map((record,row)=>[record,row]));
  const playerKeys = new Map(tracking ? loaded.players.records.filter(record=>record&&!record.isEmpty).map(record=>[record,quickstartPlayerKey(record,playerRows.get(record))]) : []);
  const recolorTeamNames = !freshman ? buildRosterTeamNames(loaded.players, loaded.teams, loaded.rosters) : null;
  const rosterTeamOf = recolorTeamNames ? record => recolorTeamNames.get(playerRows.get(record)) : undefined;
  const filterEligible = makeEligible(options, teamNames, included, skinToneOf, rosterTeamOf);
  const unprotectedScope=makeEligible({...options,protectOriginalEaPlayers:false},teamNames,included,skinToneOf,rosterTeamOf);
  const eligiblePlayer = record => !loaded.userProtection.blockedPlayerRows.has(playerRows.get(record)) && filterEligible(record) && !(freshman && options.protectPreviouslyRandomized && tracking?.keys.has(playerKeys.get(record)));
  const activePlayerRows = buildRosterPlayerRows(loaded.players, loaded.teams, loaded.rosters);
  const oldRaw = snapshotVisualRawData(loaded.visuals.records);
  let reportRows, details, assignments, fullPreviewRows, donorDecisions, storageSkipped = 0;
  if (freshman) {
    let donor = loaded;
    if (!options.donorSave && options.donorFingerprint) throw new Error("Switch to Active Dynasty and choose donors again.");
    if (options.donorMode === "selected" && options.donorSave && !options.donorFingerprint) throw new Error("Reload your donor file before selecting players.");
    if (options.donorSave) {
      const canonicalPath = file => { const resolved = fs.realpathSync(file); return process.platform === 'win32' ? resolved.toLowerCase() : resolved; };
      if (canonicalPath(options.donorSave) === canonicalPath(loaded.savePath)) {
        const fingerprint = saveFingerprint(loaded.savePath);
        if (options.donorFingerprint && options.donorFingerprint !== fingerprint) throw new Error('The donor file changed since you chose players. Reload the donor file and choose players again.');
        // Browsing to the active file must preserve the same donor protection
        // as Use Active, rather than treating its players as an external copy.
        donor = { ...loaded, donorKind: 'active', donorFingerprint: fingerprint };
      } else donor = await loadEquipmentDonorSource(options.donorSave, context.schemaPath, options.donorFingerprint);
      validateTable(donor.players, ["FirstName", "LastName", "Position", "SchoolYear", "CharacterBodyType", "CharacterVisuals"], "Donor Player"); validateTable(donor.visuals, ["RawData"], "Donor CharacterVisuals"); validateTable(donor.teams, ["TeamApparel"], "Donor Team");
    }
    if (options.donorSave) options.donorFingerprint = donor.donorFingerprint;
    const donorNames = buildTeamNames(donor.teams.records), donorApparel = buildTeamApparel(donor.teams.records), recipientRosterRows = activePlayerRows, donorRosterRows = buildRosterPlayerRows(donor.players, donor.teams, donor.rosters);
    const result = progressRange(25, 82, () => patchFreshmanEquipment(loaded.players.records, loaded.visuals.records, loaded.visuals.header.tableId, { teamNames, teamApparel, playerApparel: buildRosterPlayerApparel(loaded.players, loaded.teams, loaded.rosters), donorPlayerApparel: buildRosterPlayerApparel(donor.players, donor.teams, donor.rosters), donorPlayerRecords: donor.players.records, donorVisualRecords: donor.visuals.records, donorVisualsTableId: donor.visuals.header.tableId, donorTeamNames: donorNames, donorTeamApparel: donorApparel, recipientRosterRows, cleatTeamNames:buildRosterTeamNames(loaded.players,loaded.teams,loaded.rosters), donorRosterRows, excludedDonorPlayerRows:donor.userProtection?.blockedPlayerRows, donorFcsTeamIndexes: buildFcsTeamIndexes(donor.teams.records), crossDonorGroups: options.crossDonorGroups, donorSources:options.donorSources, fcsTeamIndexes: fcs, excludedRecipientTeamIndexes: excluded, eligiblePlayer, randomizeDonors: options.randomizeDonors, top: options.top, mixedChance: options.multipleDonorPercent / 100, crossMixedChance: options.crossPositionPercent / 100, modPools: options.modPools, unlockedItemChance: options.expandedEquipmentPercent / 100, noDripPercentages: options.noDripPercentages, donorRows: options.donorRows, disableCrossPosition: options.disableCrossPosition, forceCrossPosition: options.forceCrossPosition, installedSources:options.installedSources, usingSpecterMod:options.usingSpecterMod, usingAceEquipmentMod:options.usingAceEquipmentMod, usingVanillaPool: options.usingVanillaPool, usingUnlockedMod: options.usingUnlockedMod, usingRawAccessoriesMod: options.usingRawAccessoriesMod, usingEquipmentTruckMod: options.usingEquipmentTruckMod, noDripProfile: options.noDripProfile, protectOriginalEaPlayers: options.protectOriginalEaPlayers, seed: options.seed, deferLowestMidriff:true, apply: true }));
    const tattooAudit = options.usingAceEquipmentMod ? addRandomizerAceTattoos(result.changes.filter(change=>!protectedTattoos.has(change.visualsRow)), loaded.visuals.records, options.modPools.ace.tattoos, mulberry32((options.seed ^ 0x7A770015) >>> 0)) : null;
    const storage = progressRange(82,94,()=>finalizeRandomizedVisualDraft(draft,result.changes,options,mulberry32(options.seed^0x484f4f44)));
    retainRandomizerResults(result,storage.skippedRows); storageSkipped = result.storageSkipped;
    allowAcceptedLowestMidriffs(storage.assignments,loaded.visuals.records,randomizerLowestEntries(result.changes),{rng:mulberry32((options.seed^0x4d494452)>>>0),usingAceEquipmentMod:options.usingAceEquipmentMod});
    for (const change of result.changes) change.newRawData = sf(loaded.visuals.records[change.visualsRow], 'RawData');
    assignments = storage.assignments;
    const sleeveReviews = new Map(result.changes.map(change => [change.target.row,
      accessoryThemePreview(null,change.newRawData,
        [...(change.accessoryColors?.sleeveNotes ?? []), ...(change.lowestSleeveNotes ?? [])])]));
    donorDecisions = result.changes.map(change => ({ donors: change.donorUses, sleeveColorNote: sleeveReviews.get(change.target.row)?.note, fallbackNotes: change.fallbackNotes ?? [], brandAssignments: change.brandAssignments ?? [], brandCorrections: change.brandCorrections ?? [], modPoolAdditions: { vanilla: change.vanillaChanges ?? [], unlocked: change.unlockedChanges ?? [], raw: change.rawChanges ?? [], eljax: change.equipmentTruckChanges ?? [], ...(options.usingAceEquipmentMod?{ace:change.aceChanges??[]}: {}),...(options.usingSpecterMod?{specter:change.specterChanges??[]}: {}) } }));
    reportRows = result.changes.map(change => { const donor = donorDetail(change), before = oldRaw.get(change.visualsRow); return [donor.mode, change.target.team, `${change.target.firstName} ${change.target.lastName}`, displayPosition(change.target.position), change.target.classYear, change.target.redshirtStatus, change.target.overall, donor.teams, [donor.players, sleeveReviews.get(change.target.row)?.note].filter(Boolean).join('; '), change.visualsRow, summarizeVisualChanges(before, change.newRawData), before ?? "", change.newRawData]; });
    const previewChanges = result.changes.map(change => { const donor = donorDetail(change, options); return { row: change.target.row, accessoryTheme: sleeveReviews.get(change.target.row), team: change.target.team, player: `${change.target.firstName} ${change.target.lastName}`, position: displayPosition(change.target.position), classYear: change.target.classYear, redshirtStatus: change.target.redshirtStatus, overall: change.target.overall, currentValue: donor.mode, proposedValue: donor.mode, donor: donor.players, donorUses: change.donorUses, noDrip: change.noDrip ?? false, facePaint: (change.facePaint ?? []).map(item => ({...item, displayName: equipmentDisplayValue(item.asset,options)})), modPoolAdditions: { vanilla: change.vanillaChanges ?? [], unlocked: change.unlockedChanges ?? [], raw: change.rawChanges ?? [], eljax: change.equipmentTruckChanges ?? [], ...(options.usingAceEquipmentMod?{ace:change.aceChanges??[]}: {}),...(options.usingSpecterMod?{specter:change.specterChanges??[]}: {}) }, fallbackNotes: change.fallbackNotes, brandAssignments: (change.brandAssignments ?? []).map(item => ({ ...item, oldItem: equipmentDisplayValue(item.oldItem, options), newItem: equipmentDisplayValue(item.newItem, options) })), brandCorrections: (change.brandCorrections ?? []).map(item => ({ ...item, oldItem: equipmentDisplayValue(item.oldItem, options), newItem: equipmentDisplayValue(item.newItem, options) })), changes: equipmentPreviewChanges(oldRaw.get(change.visualsRow), change.newRawData, options) }; }).sort((a, b) => a.team.localeCompare(b.team) || a.player.localeCompare(b.player) || a.position.localeCompare(b.position) || a.row - b.row);
    fullPreviewRows = previewChanges;
    details = { tattooFrequency: finalizeTattooPositionAudit(tattooAudit, storage.assignments), protectOriginalEaPlayers:options.protectOriginalEaPlayers, trackingScope: tracking ? 'dynasty' : null, leagueId: tracking?.dynastyId ?? null, playerIdentityVersion: 2, protectPreviouslyRandomized: options.protectPreviouslyRandomized, randomizeDonors: options.randomizeDonors, previouslyRandomized: tracking ? [...activePlayerRows].filter(row=>tracking.keys.has(playerKeys.get(loaded.players.records[row]))).length : 0, donorSources:options.donorSources, crossDonorGroups: options.crossDonorGroups, mouthpiecePositions: options.mouthpiecePositions, modPools: options.modPools, seed: options.seed, crossPositionPercent: options.crossPositionPercent, multipleDonorPercent: options.multipleDonorPercent, expandedEquipmentPercent: options.expandedEquipmentPercent, noDripPercentages: options.noDripPercentages, top: options.donorMode === "top" ? options.top : null, donorMode: options.donorMode, donorRows: options.donorRows ?? null, disableCrossPosition: options.disableCrossPosition, forceCrossPosition: options.forceCrossPosition, donorSave: options.donorSave || null, donorFingerprint: donor.donorFingerprint ?? null, donorKind: donor.donorKind ?? "active", donorSourceWarnings: donor.warnings ?? [], usingAceEquipmentMod:options.usingAceEquipmentMod, usingVanillaPool: options.usingVanillaPool, usingUnlockedMod: options.usingUnlockedMod, usingRawAccessoriesMod: options.usingRawAccessoriesMod, usingEquipmentTruckMod: options.usingEquipmentTruckMod, noDripProfile: options.noDripProfile, ...equipmentSkipReporting(result.skipped, modAddedFcsPlayerRows(loaded.players, loaded.teams, loaded.rosters)), fcsChanged: result.fcsChanged, donorPositions: result.donorPositions, sleeveCompatibilityCorrections: result.sleeveCompatibilityCorrections, vanillaPlayersChanged: result.vanillaPlayersChanged ?? 0, unlockedPlayersChanged: result.unlockedPlayersChanged ?? 0, rawPlayersChanged: result.rawPlayersChanged ?? 0, equipmentTruckPlayersChanged: result.equipmentTruckPlayersChanged ?? 0, noDripPlayers: result.noDripPlayers ?? 0, facePaintPools: result.facePaintPools, brandCorrections: result.brandCorrections, totalPreviewRows: previewChanges.length, changes: limitEquipmentPreview(previewChanges) };
  }
  else {
    let cleats, cleatOnlyDrafts;
    if (options.cleatBalanceMode) {
      const rosterBrands = buildRosterPlayerApparel(loaded.players, loaded.teams, loaded.rosters);
      cleats = planCleatBalance(loaded.players.records, loaded.visuals.records, loaded.visuals.header.tableId, {
        options, rosterRows: activePlayerRows,
        teamFor: (player, row) => recolorTeamNames.get(row) ?? teamNames.get(Number(sf(player, 'TeamIndex'))) ?? 'Unknown team',
        brandFor: (player, row) => rosterBrands.has(row) ? rosterBrands.get(row) : teamApparel.get(Number(sf(player, 'TeamIndex'))),
        inScope: player => !excluded.has(Number(sf(player, 'TeamIndex'))) && unprotectedScope(player),
        protectedPlayer: (player, row) => loaded.userProtection.blockedPlayerRows.has(row) ||
          (options.protectOriginalEaPlayers && isOriginalEaPlayer(player)),
      });
      cleatOnlyDrafts = new Map([...cleats.rows].map(row => [row, draft.pending.get(row)]));
    }
    const fixes = progressRange(25, 82, () => applyGlobalEquipmentFixes(loaded.players.records, loaded.visuals.records, loaded.visuals.header.tableId, { ...options, protectedTattoos, deferLowestMidriff:true, teamNames, accessoryPalettes: equipmentTeamColors(loaded.teams.records), recolorTeamNames, fcsTeamIndexes: fcs, excludedTeamIndexes: excluded, activePlayerRows, eligiblePlayer }));
    const preservePlaceholders = cleatOnlyDrafts && new Set([...cleatOnlyDrafts].filter(([row, raw]) => draft.pending.get(row) === raw).map(([row]) => row));
    const storage = progressRange(82,94,()=>finalizeVisualDraft(draft, undefined, preservePlaceholders));
    storageSkipped = loaded.players.records.filter(record => { const ref = parseRef(sf(record,'CharacterVisuals')); return record && !record.isEmpty && ref?.tableId === loaded.visuals.header.tableId && storage.skippedRows.has(ref.row); }).length;
    const bareRows=allowAcceptedLowestMidriffs(storage.assignments,loaded.visuals.records,fixes.lowestEntries,fixes.lowestMidriffOptions);
    omitUnwornLowestCoverage(fixes,bareRows);
    retainPatcherResults(fixes,loaded.players.records,loaded.visuals.header.tableId,storage.skippedRows,storage.assignments);
    assignments = [];
    for (const [row, oldValue] of oldRaw) {
      if (typeof oldValue !== "string") continue;
      const newValue = sf(loaded.visuals.records[row], "RawData");
      if (newValue !== oldValue) assignments.push({ table: "visuals", row, field: "RawData", oldValue, newValue });
    }
    sortVisualAssignments(assignments,storage.assignments);
    const cleatBalance = cleats?.audit(new Map(assignments.map(change => [change.row, change.newValue])));
    const hasAceTattoo=change=>change.tattooAsset?.split(", ").some(asset=>aceItem(asset));
    const groups = [
      ["pants", fixes.pantsChanges],
      ["helmet", fixes.helmetChanges],
      ["helmet accessory compatibility", fixes.helmetAccessoryChanges ?? []],
      ["Bear’s Pads sleeve fit", fixes.bearsPadsChanges ?? []],
      ["Remove handwarmers", fixes.handwarmerChanges ?? []],
      ["rolled jersey", fixes.rolledJerseyChanges],
      ["socks", fixes.sockChanges],
      ["CFB27 Unlocked socks", fixes.unlockedSockChanges],
      ["Lower Rolled Jersey", fixes.lowerJerseyChanges],
      ["Cutoff Pants", fixes.cutoffPantsChanges],
      ["equipment compatibility", fixes.sleeveCompatibilityChanges],
      ["Nike thigh pads", fixes.nikeThighPadChanges],
      ["visor", fixes.visorChanges],
      ["Oakley visor replacement", fixes.oakleyVisorChanges ?? []],
      ["CFB27 Unlocked mouthpiece", fixes.unlockedMouthpieceChanges],
      ["CFB27 Unlocked mouthpiece reroll", fixes.existingMouthpieceColorChanges.filter(change => !change.repairInvalid)],
      ["CFB27 Unlocked mouthpiece repair", fixes.existingMouthpieceColorChanges.filter(change => change.repairInvalid)],
      ["Accessory recolor", fixes.unlockedRecolorChanges],
      ["Cleat color override", fixes.cleatColorChanges],
      ["CFB27 Unlocked tattoo", fixes.unlockedTattooChanges.filter(change=>!hasAceTattoo(change))],
      ["Add tattoos", fixes.unlockedTattooChanges.filter(hasAceTattoo)],
      ["Clear tattoos", fixes.clearedTattooChanges],
      ["Remove Specific Item(s)", fixes.removeEquipmentChanges]
    ];
    const slotLabel = change => change.slot ? (({ LeftArmWear: "Left Arm", RightArmWear: "Right Arm", WaistWear: "Waist Gear", OuterShirt: "Jersey", InnerShirt: "Undershirt" })[change.slot] ?? change.slot) + ": " : "";
    const oldValue = (type, change) => slotLabel(change) + (type.includes("mouthpiece") ? mouthpieceDisplayValue(change.oldItem, options) : equipmentDisplayValue(type === "helmet" ? `${change.oldHelmet}${change.oldFacemask ? ` / ${change.oldFacemask}` : ""}` : change.oldItem, options));
    const newValue = (type, change) => slotLabel(change) + equipmentDisplayValue(type === "helmet" ? `${change.newHelmet} / ${change.newFacemask}` : change.newItem, options);
    const previewChanges = groups.flatMap(([type, changes]) => changes.map(change => ({ row: change.row, type, team: change.team, player: `${change.firstName} ${change.lastName}`, position: displayPosition(change.position), classYear: change.classYear, redshirtStatus: change.redshirtStatus, overall: change.overall, currentValue: oldValue(type, change), proposedValue: newValue(type, change) }))).sort((a, b) => a.team.localeCompare(b.team) || a.player.localeCompare(b.player) || a.type.localeCompare(b.type) || a.row - b.row);
    const newRaw = snapshotVisualRawData(loaded.visuals.records);
    const themeRows = fixes.accessoryThemeChanges.map(change => ({
      ...change, player: `${change.firstName} ${change.lastName}`, position: displayPosition(change.position),
      accessoryTheme: accessoryThemePreview(change.theme, newRaw.get(change.visualsRow)),
    }));
    const writes = new Map(assignments.map(change => [change.row, change]));
    const reviewed = new Map(groupPatcherPreviewRows(previewChanges, themeRows).map(player => [player.row, player]));
    const removals = new Map();
    for (const change of fixes.removeEquipmentChanges) {
      if (!removals.has(change.row)) removals.set(change.row, []);
      removals.get(change.row).push(change);
    }
    fullPreviewRows = loaded.players.records.flatMap((record, row) => {
      if (!record || record.isEmpty) return [];
      const ref = parseRef(sf(record, "CharacterVisuals"));
      const write = ref?.tableId === loaded.visuals.header.tableId ? writes.get(ref.row) : null;
      const prior = reviewed.get(row);
      if (!write) return prior?.accessoryTheme?.note ? [{ ...prior, changes: [] }] : [];
      const player = prior ?? {
        row, team: recolorTeamNames.get(row) ?? teamNames.get(Number(sf(record, "TeamIndex"))) ?? "Unknown team",
        player: [sf(record, "FirstName"), sf(record, "LastName")].filter(Boolean).join(" "),
        position: displayPosition(sf(record, "Position")), classYear: sf(record, "SchoolYear"),
        redshirtStatus: sf(record, "RedshirtStatus"), overall: sf(record, "OverallRating"),
      };
      let changes = equipmentPreviewChanges(write.oldValue, write.newValue, options, removals.get(row));
      const correctionPasses = [...new Set(prior?.changes.map(change => change.type) ?? [])];
      const shoeChanges = cleatBalance?.changes.get(row);
      if (shoeChanges?.length) {
        correctionPasses.push(CLEAT_BALANCE_PASS);
        changes = changes.filter(change => !['Left Cleat', 'Right Cleat', '10', '11'].includes(change.type));
        const label = key => key ? equipmentDisplayValue(key, options) : 'Missing';
        for (const change of shoeChanges) {
          const sides = change.before.map(side => side.length ? side.map(label).join(' + ') : 'Missing');
          const sameLabel = sides.every(value => value === label(change.after));
          changes.push({
            type: CLEAT_BALANCE_PASS,
            displayLabel: shoeChanges.length > 1 ? `Cleats · Outfit ${change.index + 1}` : 'Cleat pair',
            currentValue: sameLabel ? change.before.map(side => side.map(key => `${label(key)} (${key})`).join(' + ')).join(' / ')
              : sides[0] === sides[1] ? sides[0] : `Left: ${sides[0]} · Right: ${sides[1]}`,
            proposedValue: sameLabel ? `${label(change.after)} (${change.after})` : label(change.after),
            reason: change.reasons.join(' · '),
          });
        }
      }
      return [{ ...player, changes, correctionPasses }];
    }).sort((a, b) => a.team.localeCompare(b.team) || a.player.localeCompare(b.player) || a.row - b.row);
    reportRows = fullPreviewRows.map(player => {
      const proposed = player.changes.map(change => `${change.type}: ${change.proposedValue}${change.reason ? ' (' + change.reason + ')' : ''}`);
      if (player.accessoryTheme) {
        proposed.push(SecondaryAccessoryTheme.describe(player.accessoryTheme));
        if (player.accessoryTheme.note) proposed.push(player.accessoryTheme.note);
      }
      return [(player.correctionPasses?.length ? player.correctionPasses : player.changes.map(change => change.type)).join("; "), player.team, player.player, player.position, player.classYear, player.redshirtStatus, player.overall, player.changes.map(change => `${change.type}: ${change.currentValue}`).join("; "), proposed.join("; "), ...visualAudit(player.row, loaded.players, oldRaw, newRaw)];
    });
    details = {
      ...(cleatBalance ? { cleatBalance: cleatBalance.summary } : {}),
      removeEquipmentPlayersChanged: new Set((fixes.removeEquipmentChanges??[]).map(change=>change.row)).size,
      lowerRolledJerseyFix: options.lowerRolledJerseyFix, cutoffPantsFix: options.cutoffPantsFix, replaceStandardWithCutoff: options.replaceStandardWithCutoff, adjustOutfitForCutoff: options.adjustOutfitForCutoff, usingAceEquipmentMod: options.usingAceEquipmentMod === true, usingSpecterMod: options.usingSpecterMod === true,
      lowerJerseyCaps: options.lowerJerseyCaps, cutoffPantsCaps: options.cutoffPantsCaps, uniformPopulation: fixes.uniformPopulation,
      lowerJerseyPlayersChanged: new Set(fixes.lowerJerseyChanges.map(change => change.row)).size,
      cutoffPantsPlayersChanged: new Set(fixes.cutoffPantsChanges.map(change => change.row)).size,
      seed: options.seed,
      visualsChanged: writes.size,
      helmetFix: options.helmetFix,
      visorFix: options.visorFix, rolledJerseyFix: options.rolledJerseyFix, unlockedMouthpieceFix: options.unlockedMouthpieceFix,
      helmetMixExcludesZero: Boolean(options.helmetDistribution),
      helmetDistribution: options.helmetDistribution,
      bearsPadsPlayersChanged: new Set(fixes.bearsPadsChanges.map(change => change.row)).size,
      handwarmerPlayersChanged: new Set(fixes.handwarmerChanges.map(change => change.row)).size,
      pantsPlayersChanged: fixes.pantsPlayersChanged,
      helmetPlayersChanged: fixes.helmetPlayersChanged,
      rolledJerseyPlayersChanged: fixes.rolledJerseyPlayersChanged,
      sockPlayersChanged: fixes.sockPlayersChanged,
      unlockedSockPlayersChanged: fixes.unlockedSockPlayersChanged,
      sleeveCompatibilityPlayersChanged: fixes.sleeveCompatibilityPlayersChanged,
      nikeThighPadPlayersChanged: fixes.nikeThighPadPlayersChanged,
      visorPlayersChanged: fixes.visorPlayersChanged,
      oakleyVisorPlayersChanged: fixes.oakleyVisorPlayersChanged ?? 0,
      unlockedMouthpiecePlayersChanged: fixes.unlockedMouthpiecePlayersChanged,
      existingMouthpieceColorsChanged: fixes.existingMouthpieceColorsChanged,
      invalidMouthpiecesRepaired: fixes.existingMouthpieceColorChanges.filter(change => change.repairInvalid).length,
      randomizeExistingMouthpieceColors: options.randomizeExistingMouthpieceColors,
      rerollExistingMouthpieces: options.rerollExistingMouthpieces,
      brandedMouthpieceFrequency: options.brandedMouthpieceFrequency,
      mouthpiecePositions: options.mouthpiecePositions, mouthpieceLimits: options.mouthpieceLimits,
      visorFrequencies: options.visorFrequencies, undershirtWeights: options.undershirtWeights, facemaskPools: options.facemaskPools,
      allowVicisZero2: options.allowVicisZero2,
      balanceExistingHelmets: options.balanceExistingHelmets,
      helmetPopulation: fixes.helmetPopulation,
      helmetBalance: fixes.helmetBalance,
      cleatColorPlayersChanged: fixes.cleatColorPlayersChanged,
      unlockedRecolorPlayersChanged: fixes.unlockedRecolorPlayersChanged,
      recolorSettings: options.unlockedRecolorFix ? { cleatColorMode: options.cleatColorMode, teamCleatColors: options.teamCleatColors, tapeColorMode: options.tapeColorMode, colorTheme: options.unlockedColorTheme, accessoryColorWeights: options.accessoryColorWeights, teamAccessoryColors: options.teamAccessoryColors, teamTapeColors: options.teamTapeColors, secondaryAccessoryTheme: options.secondaryAccessoryTheme } : null,
      clearTattoos: options.clearTattoos,
      clearedTattooPlayers: fixes.clearedTattooPlayers,
      tattooSelection: options.unlockedTattooFix ? options.unlockedTattooSelection : null,
      unlockedTattooPlayersChanged: fixes.unlockedTattooPlayersChanged,
      unlockedTattooPlayersRepaired: fixes.unlockedTattooPlayersRepaired,
      unlockedTattooPopulation: fixes.unlockedTattooPopulation,
      tattooFrequency: finalizeTattooPositionAudit(fixes.tattooAudit, storage.assignments),
      populationSafeguards: fixes.populationSafeguards,
      totalCorrectionActions: fullPreviewRows.reduce((total, player) => total + player.changes.length, 0),
      totalPreviewRows: fullPreviewRows.length,
      changes: limitEquipmentPreview(fullPreviewRows)
    };
  }
  details.storageSkipped = storageSkipped;
  details.skipped = (details.skipped??0)+storageSkipped;
  if(freshman)details.reportedSkipped = (details.reportedSkipped??0)+storageSkipped;
  if(storageSkipped) details.warnings = [...(details.warnings??[]),`${storageSkipped.toLocaleString()} players skipped.`];
  const scopedPlayers=loaded.players.records.filter((record,row)=>record&&!record.isEmpty&&activePlayerRows.has(row)&&!excluded.has(Number(record.TeamIndex))&&unprotectedScope(record));
  details.protection=originalEaProtectionAudit(scopedPlayers,options.protectOriginalEaPlayers);
  assertEquipmentUserProtection(loaded,assignments);
  if(loaded.userProtection.playerRows.size){details.rtgProtection=equipmentUserProtectionAudit(loaded);details.warnings=[...(details.warnings??[]),"Your RTG player is protected and will not be changed."];}
  const identityRows=fullPreviewRows.map(row=>originalEaIdentity(loaded.players.records[row.row]));
  const auditHeadings = ["CharacterVisualsRow", "ChangedSlotsAndMetadata", "BeforeRawData", "AfterRawData"];
  const report = { prefix: "equipment-report", headings: [...(freshman ? ["ChangeType", "Team", "Player", "Position", "ClassYear", "RedshirtStatus", "Overall", "OldOrDonorTeam", "NewOrDonorPlayerAndEquipmentGroups"] : ["ChangeType", "Team", "Player", "Position", "ClassYear", "RedshirtStatus", "Overall", "OldGearItem", "NewGearItem"]), ...auditHeadings, "Seed", "ResolvedOptionsJSON", "HelmetDistributionAuditJSON", "DonorSourceAuditJSON", "DonorDecisionAuditJSON", "UniformPopulationAuditJSON", "PopulationCapsAuditJSON","EAIdentity","IdentityReason","OriginalEAProtectionAuditJSON"], rows: reportRows.map((row, index) => [...row, options.seed, index === 0 ? JSON.stringify(options) : "", index === 0 ? JSON.stringify({ balance: details.helmetBalance ?? null, population: details.helmetPopulation ?? null }) : "", index === 0 && freshman ? JSON.stringify({ source: details.donorSave, kind: details.donorKind, fingerprint: details.donorFingerprint, warnings: details.donorSourceWarnings }) : "", freshman ? JSON.stringify(donorDecisions[index]) : "", index === 0 && !freshman ? JSON.stringify(details.uniformPopulation) : "", index === 0 && !freshman ? JSON.stringify({ scope: "team", tattoos: details.unlockedTattooPopulation, equipment: details.populationSafeguards }) : "",identityRows[index]?.label??"Unknown",identityRows[index]?.reason??"",index===0?JSON.stringify(details.protection):""]) };
  const result = {
    status: "preview",
    mode: "preview",
    savePath: loaded.savePath,
    backupPath: null,
    reportPath: context.reports.create({ ...report, toolId, toolName: names[toolId] }),
    summary: freshman
      ? [{ label: "Players Changed", value: details.totalPreviewRows }, { label: "Eligible Players Skipped", value: details.reportedSkipped ?? details.skipped }, { label: "FCS Players Changed", value: details.fcsChanged }, { label: "Compatibility Corrections", value: details.sleeveCompatibilityCorrections }, ...(details.usingVanillaPool ? [{ label: "CFB 27 Pool Additions", value: details.vanillaPlayersChanged }] : []), ...(details.usingUnlockedMod ? [{ label: "Unlocked Pool Additions", value: details.unlockedPlayersChanged }] : []), ...(details.usingRawAccessoriesMod ? [{ label: "RAW Accessories Pool Additions", value: details.rawPlayersChanged }] : []), ...(details.usingEquipmentTruckMod ? [{ label: "Equipment Truck Pool Additions", value: details.equipmentTruckPlayersChanged }] : []), ...(details.noDripProfile ? [{ label: "No Drip Players", value: details.noDripPlayers }] : [])]
      : [...(options.removeEquipment?[{label:"Players with Equipment Removed",value:details.removeEquipmentPlayersChanged}]:[]), { label: "Equipment Records Changed", value: details.visualsChanged }, { label: "Players with Pants Changes", value: details.pantsPlayersChanged }, { label: "Players with Helmet Changes", value: details.helmetPlayersChanged }, { label: "Lower Rolled Jerseys", value: details.lowerJerseyPlayersChanged }, { label: "Cutoff Pants", value: details.cutoffPantsPlayersChanged }, { label: "Other Equipment Changes", value: details.rolledJerseyPlayersChanged + details.sockPlayersChanged + details.unlockedSockPlayersChanged + details.sleeveCompatibilityPlayersChanged + details.nikeThighPadPlayersChanged + details.visorPlayersChanged + details.oakleyVisorPlayersChanged + details.bearsPadsPlayersChanged + details.handwarmerPlayersChanged }, ...(options.unlockedMouthpieceFix ? [{ label: "CFB27 Unlocked Mouthpieces", value: details.unlockedMouthpiecePlayersChanged }, ...(options.rerollExistingMouthpieces ? [{ label: "Existing Mouthpieces Rerolled", value: details.existingMouthpieceColorsChanged - details.invalidMouthpiecesRepaired }] : []), ...(details.invalidMouthpiecesRepaired ? [{ label: "Invalid Mouthpiece Slots Repaired", value: details.invalidMouthpiecesRepaired }] : [])] : []), ...(options.unlockedRecolorFix ? [{ label: "Accessory Recolors", value: details.unlockedRecolorPlayersChanged }, ...(options.cleatColorMode === "override" ? [{label:"Players with Cleat Color Overrides",value:details.cleatColorPlayersChanged}] : [])] : []), ...(options.clearTattoos ? [{ label: "Players with Tattoos Cleared", value: details.clearedTattooPlayers }] : []), ...(options.unlockedTattooFix ? [{ label: "CFB27 Unlocked Tattoos Added", value: details.unlockedTattooPlayersChanged }, { label: "Tattoo Equipment Layers Repaired", value: details.unlockedTattooPlayersRepaired }] : [])],
    historySummary: [{ label: freshman ? "Players changed" : "Visual rows changed", value: freshman ? details.totalPreviewRows : details.visualsChanged }],
    resultKind: toolId,
    details
  };
  return { ...result, planId: cacheEquipmentPlan({
    dnaRecipients:freshman ? [...new Set(fullPreviewRows.map(row=>String(row.row)))] : null, randomizerTracking: tracking ? {...tracking,keys:fullPreviewRows.map(row=>playerKeys.get(loaded.players.records[row.row])).filter(Boolean)} : null, donorSource: freshman && options.donorSave ? { path: options.donorSave, fingerprint: options.donorFingerprint } : null, toolId, toolName: names[toolId], savePath: loaded.savePath, saveFingerprint: fingerprint, assignments, previewRows: fullPreviewRows, report, result, needsVisuals: true }) };
}
export async function runFreshmanEquipment(context) {
  if(context.mode==='preview')return analyze(context,true);
  if(context.mode!=='apply')throw Error('Run mode must be preview or apply.');
  const memory=context.quickstartMemory;
  if(!memory)return applyEquipmentPlan({...context,toolId:FRESHMAN_ID});
  return memory.exclusive(async()=>{
    const plan=takePlan(context.options?.planId);
    if(plan.toolId!==FRESHMAN_ID||path.resolve(plan.savePath)!==path.resolve(context.savePath)||!plan.randomizerTracking)throw Error('Run a new Randomizer preview before applying.');
    const stage=memory.stage(plan.randomizerTracking.dynastyId,plan.randomizerTracking.keys,plan.randomizerTracking.revision,plan.randomizerTracking);
    try {
      const result=await applyEquipmentPlan({...context,toolId:FRESHMAN_ID});
      try { const count=stage.commit();return {...result,details:{...result.details,trackingSaved:true,rememberedAfter:count}}; }
      catch(error){stage.cancel();return {...result,details:{...result.details,trackingSaved:false,warnings:[...(result.details.warnings??[]),'Equipment was applied, but player tracking could not be saved. Resolve the tracking-file problem before rerunning.'],trackingError:String(error.message)}};}
    }catch(error){stage.cancel();throw error;}
  });
}
export async function runEquipmentPatcher(context) { if (context.mode === "apply") return applyEquipmentPlan({ ...context, toolId: PATCHER_ID }); if (context.mode !== "preview") throw new Error("Run mode must be preview or apply."); return analyze(context, false); }
