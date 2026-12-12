import { applyGlobalEquipmentFixes } from '../equipment/core/globalFixes.js';
import { sf } from '../equipment/openSave.js';

// Specialists retain donor-only randomization and skip the general Quickstart
// corrections. K/P cutoff and positional tattoo settings can opt them in.
export function applyQuickstartSpecialistFixes({ players, visuals, visualsTableId, settings, rosterRows, processedRows, teamNames, fcsTeamIndexes }, fixes) {
  const { tattooFrequency } = settings.patcher;
  const addTattoos = settings.patcher.unlockedTattooFix && tattooFrequency?.mode === 'position' && fixes.tattooAudit;
  if (!settings.patcher.cutoffPantsFix && !settings.patcher.clearCutoffTowels && !addTattoos) return;
  const specialists = new Set([...rosterRows].filter(row => ['K', 'P'].includes(String(sf(players[row], 'Position')).toUpperCase())));
  if (![...specialists].some(row => processedRows.has(row))) return;
  const rows = new Map(players.map((record, row) => [record, row]));
  const result = applyGlobalEquipmentFixes(players, visuals, visualsTableId, {
    unlockedTattooFix: Boolean(addTattoos),
    tattooFrequency,
    unlockedTattooSelection: settings.patcher.unlockedTattooSelection,
    tattooChances: settings.patcher.tattooChances,
    protectedTattoos: settings.patcher.protectedTattoos,
    cutoffPantsFix: settings.patcher.cutoffPantsFix,
    clearCutoffTowels: settings.patcher.clearCutoffTowels,
    cutoffPantsCaps: settings.patcher.cutoffPantsCaps,
    usingAceEquipmentMod: settings.patcher.usingAceEquipmentMod,
    adjustOutfitForCutoff: settings.patcher.adjustOutfitForCutoff,
    cutoffOutfitJersey: settings.patcher.cutoffOutfitJersey,
    replaceStandardWithCutoff: settings.patcher.replaceStandardWithCutoff,
    fillFrequencies: settings.patcher.fillFrequencies,
    protectOriginalEaPlayers: settings.mods.protectOriginalEaPlayers,
    seed: settings.patcher.seed,
    teamNames, fcsTeamIndexes, activePlayerRows: specialists,
    uniformPopulationEligible: record => specialists.has(rows.get(record)),
    eligiblePlayer: record => specialists.has(rows.get(record)) && processedRows.has(rows.get(record))
  });
  if (result.tattooAudit) {
    const specialistStats = new Map(result.tattooAudit.rows.filter(row => ['K', 'P'].includes(row.group)).map(row => [row.group, row]));
    fixes.tattooAudit.rows = fixes.tattooAudit.rows.map(row => specialistStats.get(row.group) ?? row);
    for (const [row, stats] of result.tattooAudit.planned) fixes.tattooAudit.planned.set(row, stats);
    fixes.unlockedTattooChanges.push(...result.unlockedTattooChanges);
    fixes.unlockedTattooPlayersChanged += result.unlockedTattooPlayersChanged;
    fixes.unlockedTattooPlayersRepaired += result.unlockedTattooPlayersRepaired;
  }
  fixes.cutoffPantsChanges.push(...result.cutoffPantsChanges);
  fixes.uniformPopulation.push(...result.uniformPopulation);
  fixes.visualsChanged += result.visualsChanged;
}
