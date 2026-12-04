import {loadPlayerSkinToneReader,matchesSkinTone,normalizeSkinToneGroups} from '../playerSkinTone.js';
import path from "node:path";
import { availableTeams } from "../../services/save.js";
import { createBackup } from "../../services/files.js";
import { completePlan, saveFingerprint, storePlan, takePlan } from "../jersey/planStore.js";
import { buildRosterTeamNames, buildTeamNames, loadEquipmentTables, VALID_CLASSES, VALID_POSITIONS } from "../equipment/shared.js";
import { verifiedRtgPlayerRows, RTG_PLAYER_NOTICE } from '../equipment/userProtection.js';
import { displayPosition } from "../../../shared/localization.js";

const TOOL_ID = "nil-toggle", TOOL_NAME = "NIL Toggle";
const redshirts = ["Eligible", "Current", "Previous"];
const settingsFields = {
  players: ['FirstName', 'LastName', 'TeamIndex', 'Position', 'SchoolYear', 'RedshirtStatus', 'OverallRating', 'IsNIL'],
  teams: ['TeamIndex', 'DisplayName', 'LongName', 'ShortName', 'Roster', 'AssetName', 'UniformAssetName', 'TEAM_PREFIX_NAME']
};
function selection(value, allowed, label) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some(item => !allowed.includes(item))) throw new Error(`Choose valid ${label}.`);
  return [...new Set(value)];
}
export function planNilToggle(records, options = {}, { activeRows, teamNames = new Map(), playerTeamNames = new Map(), protectedRtgRows = new Set(), skinToneOf } = {}) {
  if (typeof options.targetValue !== "boolean") throw new Error("Choose NIL = True or NIL = False.");
  const positions = selection(options.positions, VALID_POSITIONS, "positions"), classes = selection(options.classes, VALID_CLASSES, "class years"), statuses = selection(options.redshirtStatuses, redshirts, "redshirt statuses");
  const skinToneGroups = normalizeSkinToneGroups(options.skinToneGroups);
  if (options.teams !== undefined && (!Array.isArray(options.teams) || options.teams.some(team => typeof team !== "string" || ![...teamNames.values(), ...playerTeamNames.values()].includes(team)))) throw new Error("Choose teams from the Active Save.");
  if (options.playerRows !== undefined && (!Array.isArray(options.playerRows) || options.playerRows.some(row => !Number.isSafeInteger(Number(row)) || Number(row) < 0 || !records[Number(row)] || records[Number(row)].isEmpty || activeRows && !activeRows.has(Number(row))))) throw new Error("Choose players from the current active rosters.");
  const wantedPlayers = new Set((options.playerRows ?? []).map(Number)), rows = [];
  records.forEach((record, row) => {
    if (!record || record.isEmpty || protectedRtgRows.has(row) || activeRows && !activeRows.has(row)) return;
    if (!VALID_POSITIONS.includes(record.Position) || !record.FirstName || !record.LastName) return;
    const team = playerTeamNames.has(row) ? playerTeamNames.get(row) : teamNames.get(Number(record.TeamIndex));
    if (!team || (record.FirstName === "Omar" && record.LastName === "Omar" && record.Position === "QB")) return;
    if (wantedPlayers.size && !wantedPlayers.has(row) || options.teams?.length && !options.teams.includes(team) || positions.length && !positions.includes(record.Position) || classes.length && !classes.includes(record.SchoolYear) || statuses.length && !statuses.includes(record.RedshirtStatus)) return;
    if (!matchesSkinTone(record, skinToneGroups, skinToneOf)) return;
    if (typeof record.IsNIL !== "boolean") throw new Error(`Player row ${row} has an invalid NIL flag.`);
    rows.push({ row, team, player: `${record.FirstName} ${record.LastName}`.trim(), position: displayPosition(record.Position), classYear: record.SchoolYear, redshirtStatus: record.RedshirtStatus, overall: record.OverallRating, currentValue: record.IsNIL, proposedValue: options.targetValue, changed: record.IsNIL !== options.targetValue });
  });
  return rows.sort((a, b) => a.team.localeCompare(b.team) || a.player.localeCompare(b.player) || a.row - b.row);
}
async function load(savePath, schemaPath, settingsOnly=false) {
  const tables = await loadEquipmentTables(savePath, schemaPath, false, false, settingsOnly ? settingsFields : {});
  const protectedRtgRows = verifiedRtgPlayerRows(tables, TOOL_NAME);
  const activeRows = new Set();
  const playerTeamNames = buildRosterTeamNames(tables.players, tables.teams, tables.rosters, activeRows);
  const teamNames = buildTeamNames(tables.teams.records);
  if (!activeRows.size) throw new Error("This save does not expose active player rosters for NIL Toggle.");
  return { ...tables, activeRows, playerTeamNames, teamNames, protectedRtgRows };
}
export async function prepareNilToggle({ savePath, schemaPath }) {
  const loaded = await load(savePath, schemaPath,true), rows = planNilToggle(loaded.players.records, { targetValue: false }, loaded);
  return { protectedRtgPlayers: loaded.protectedRtgRows.size, teams: availableTeams(loaded.teams.records), positions: VALID_POSITIONS, classes: VALID_CLASSES, redshirtStatuses: redshirts, players: rows.map(player => ({ value: String(player.row), name: player.player, team: player.team, position: loaded.players.records[player.row].Position, overall: player.overall, label: `${player.player} · ${player.team} · ${player.position} · ${player.redshirtStatus === "Previous" ? "RS " : ""}${player.classYear} · ${player.overall} OVR` })) };
}
export async function runNilToggle(context) {
  if (context.mode === "apply") {
    const plan = takePlan(context.options?.planId);
    if (plan.toolId !== TOOL_ID || path.resolve(plan.savePath) !== path.resolve(context.savePath)) throw new Error("This preview does not belong to NIL Toggle and the Active Save.");
    if (saveFingerprint(plan.savePath) !== plan.saveFingerprint) throw new Error("The save changed after Preview. Run Preview again before Apply.");
    const loaded = await load(context.savePath, context.schemaPath);
    if (plan.assignments.some(change => loaded.protectedRtgRows.has(change.row))) throw Error(RTG_PLAYER_NOTICE + " Run Preview again.");
    for (const change of plan.assignments) if (!loaded.activeRows.has(change.row) || loaded.players.records[change.row]?.IsNIL !== change.oldValue) throw new Error("A player's NIL flag changed after Preview. Run Preview again.");
    let backupPath = null;
    if (plan.assignments.length) {
      if (saveFingerprint(plan.savePath) !== plan.saveFingerprint) throw new Error("The save changed before writing NIL flags.");
      backupPath = createBackup(loaded.savePath);
      context.recordBackup?.(backupPath);
      for (const change of plan.assignments) loaded.players.records[change.row].IsNIL = change.newValue;
      await loaded.franchise.save();
      const written = await load(context.savePath, context.schemaPath);
      if (plan.assignments.some(change => written.players.records[change.row]?.IsNIL !== change.newValue)) {
        throw new Error("The written NIL flags could not be verified. The original save is available in the backup.");
      }
    }
    const reportPath = context.reports.create({ ...plan.report, toolId: TOOL_ID, toolName: TOOL_NAME });
    completePlan(context.options.planId);
    return { ...plan.result, mode: "apply", status: plan.assignments.length ? "completed" : "no-changes", backupPath, reportPath, planId: context.options.planId };
  }
  if (context.mode !== "preview") throw new Error("Run mode must be preview or apply.");
  const fingerprint = saveFingerprint(context.savePath);
  const loaded = await load(context.savePath, context.schemaPath);
  const skinToneOf = await loadPlayerSkinToneReader(loaded.franchise, normalizeSkinToneGroups(context.options?.skinToneGroups));
  const rows = planNilToggle(loaded.players.records, context.options, {...loaded, skinToneOf}), changes = rows.filter(row => row.changed);
  const report = { prefix: "nil-toggle-report", headings: ["Row", "Team", "Player", "Position", "ClassYear", "RedshirtStatus", "CurrentIsNIL", "NewIsNIL", "Changed"], rows: rows.map(row => [row.row, row.team, row.player, row.position, row.classYear, row.redshirtStatus, row.currentValue, row.proposedValue, row.changed]) };
  const result = { resultKind: TOOL_ID, mode: "preview", status: "preview", savePath: loaded.savePath, backupPath: null, reportPath: context.reports.create({ ...report, toolId: TOOL_ID, toolName: TOOL_NAME }), summary: [{ label: "Players matched", value: rows.length }, { label: "NIL flags to change", value: changes.length }, { label: "Already at target", value: rows.length - changes.length }], historySummary: [{ label: "NIL flags changed", value: changes.length }], details: { ...(loaded.protectedRtgRows.size ? { warnings: [RTG_PLAYER_NOTICE], protectedRtgPlayers: loaded.protectedRtgRows.size } : {}), targetValue: context.options.targetValue, totalPreviewRows: rows.length, changes: rows.slice(0, 1000) } };
  if (saveFingerprint(loaded.savePath) !== fingerprint) throw new Error("The save changed while preparing NIL flags.");
  return { ...result, planId: storePlan({ toolId: TOOL_ID, toolName: TOOL_NAME, savePath: loaded.savePath, saveFingerprint: fingerprint, assignments: changes.map(row => ({ row: row.row, field: "IsNIL", oldValue: row.currentValue, newValue: row.proposedValue })), previewRows: rows, report, result }) };
}
