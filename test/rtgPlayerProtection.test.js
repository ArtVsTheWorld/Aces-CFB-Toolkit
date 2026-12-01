import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadEquipmentTables, buildRosterTeamNames } from '../src/main/tools/equipment/shared.js';
import { parseRef } from '../src/main/tools/equipment/openSave.js';
import { inspectSaveSchema } from '../src/main/services/save.js';
import { ReportService } from '../src/main/services/reports.js';
import { getToolHandler } from '../src/main/tools/handlers.js';
import { takePlan } from '../src/main/tools/jersey/planStore.js';
import { verifyProtectedPlayers, snapshotProtectedPlayers } from '../src/main/tools/rosterGenerator/safety.js';
import { planRosterDepthCharts } from '../src/main/tools/rosterGenerator/depthCharts.js';

const fixture = process.env.CFB_TOOLKIT_TEST_RTG;
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const ref = (table, row) => table.toString(2).padStart(15, '0') + row.toString(2).padStart(17, '0');

test('roster reordering retains the RTG player in the same depth-chart slot', async () => {
  const data = {
    '8:0': { name: 'DepthChart', columns: ['WR', 'LockedEntries'], row: { WR: ref(9, 0) } },
    '9:0': { name: 'Player[]', columns: ['Player0', 'Player1', 'Player2'], row: { arraySize: 3, Player0: ref(10, 1), Player1: ref(10, 2), Player2: ref(10, 3) } },
  };
  const tables = Object.entries(data).map(([key, { name, row, columns }]) => ({
    header: { tableId: Number(key.split(':')[0]) }, name, records: [row], readRecords: async () => {},
    offsetTable: columns.map(name => ({ name })),
  }));
  const player = (row, rating) => ({ row, position: 'WR', fields: { FirstName: 'Test', LastName: String(row), OverallRating: rating } });
  const loaded = { kind: 'road-to-glory', players: { header: { tableId: 10 } },
    teams: { records: [{ TeamIndex: 1, DepthChart: ref(8, 0) }] }, franchise: { tables } };
  const roster = { team: { name: 'Test Team', teamIndex: 1, protectedPlayers: [player(2, 65)] },
    summary: { settings: { reorderDepthChart: true } }, players: [player(1, 75), player(3, 95)] };
  const [plan] = await planRosterDepthCharts(loaded, [roster]);
  assert.equal(plan.status, 'reordered');
  assert.deepEqual(plan.slots[0].players.map(player => player.row), [3, 2, 1]);
  assert.deepEqual(plan.changes.map(change => change.field), ['Player0', 'Player2']);
});

test('all three tools protect the human player across backed-up Apply on native RTG copies', {
  skip: fixture ? false : 'Set CFB_TOOLKIT_TEST_RTG to a supported, rostered RTG save.',
  timeout: 240000,
}, async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cfb-rtg-players-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const sourceHash = hash(fixture);
  const schema = inspectSaveSchema(fixture, path.resolve('resources/engine-data'));
  assert.equal(schema.supported, true);
  const schemaPath = schema.path;
  for (const toolId of ['nil-toggle', 'dealbreaker-fixer', 'roster-generator']) {
    const savePath = path.join(directory, 'RTG-' + toolId.toUpperCase());
    fs.copyFileSync(fixture, savePath);
    const context = { savePath, schemaPath, reports: new ReportService(path.join(directory, toolId)) };
    let before = await loadEquipmentTables(savePath, schemaPath, true, false);
    const protectedRows = before.userProtection.playerRows;
    const [human] = protectedRows;
    assert.ok(protectedRows.size > 0, 'native career player identified');
    if (toolId === 'dealbreaker-fixer') {
      // This fixture can already have valid dealbreakers. Give the protected
      // player and a teammate the same eligible starting value on the copy.
      const rosterTeams = buildRosterTeamNames(before.players, before.teams, before.rosters);
      const teammate = [...rosterTeams].find(([row, team]) => team === rosterTeams.get(human) && !protectedRows.has(row))?.[0];
      assert.ok(Number.isInteger(teammate));
      for (const row of [human, teammate]) before.players.records[row].RecruitingDealbreaker = 'Invalid';
      await before.franchise.save();
      before = await loadEquipmentTables(savePath, schemaPath, true, false);
    }
    const copyStart = hash(savePath);
    const preserved = snapshotProtectedPlayers(before.players,
      new Set(before.players.records.map((_, row) => row).filter(row => !protectedRows.has(row))));
    const visuals = new Map([...before.userProtection.visualRows].map(row => [row, before.visuals.records[row].RawData]));
    const stats = await protectedStatistics(before, protectedRows);
    const team = buildRosterTeamNames(before.players, before.teams, before.rosters).get(human);
    const handler = getToolHandler(toolId);
    const ready = await handler.prepare(context);
    assert.equal(ready.protectedRtgPlayers, protectedRows.size);
    if (ready.players) assert.ok(ready.players.every(player => !protectedRows.has(Number(player.value))));
    const options = toolId === 'nil-toggle' ? { teams: [team], targetValue: !before.players.records[human].IsNIL }
      : toolId === 'dealbreaker-fixer' ? {} : { teams: [team], reorderDepthChart: true };
    const result = await handler.run({ ...context, mode: 'preview', options });
    assert.equal(hash(savePath), copyStart);
    assert.equal(result.details.protectedRtgPlayers, protectedRows.size);
    const plan = takePlan(result.planId);
    assert.ok(plan.previewRows.every(row => !protectedRows.has(row.row)));
    if (toolId === 'roster-generator') {
      assert.equal(result.details.fileKind, 'road-to-glory');
      assert.equal(ready.teams.find(candidate => candidate.name === team).rosterSize, plan.previewRows.length);
      assert.ok(plan.rosters.every(roster => roster.players.every(player => !visuals.has(player.visualRow))));
      assert.ok(plan.statisticsReset.changes.every(change => change.players.every(row => !protectedRows.has(row))));
    } else assert.ok(plan.assignments.every(change => !protectedRows.has(change.row)));
    const applied = await handler.run({ ...context, mode: 'apply', options: { planId: result.planId, confirmRegeneration: true } });
    assert.equal(applied.status, 'completed', toolId);
    assert.equal(hash(applied.backupPath), copyStart);
    assert.notEqual(hash(savePath), copyStart);
    const reopened = await loadEquipmentTables(savePath, schemaPath, true, false);
    verifyProtectedPlayers(preserved, reopened.players);
    assert.deepEqual(reopened.userProtection.playerRows, protectedRows);
    for (const [row, raw] of visuals) assert.equal(reopened.visuals.records[row].RawData, raw);
    assert.deepEqual(await protectedStatistics(reopened, protectedRows), stats);
    assert.equal(hash(fixture), sourceHash);
    t.diagnostic(toolId + ': backed-up Apply with ' + plan.previewRows.length + ' reviewed players');
  }
});

async function protectedStatistics(loaded, rows) {
  const snapshot = new Map();
  async function read(value) {
    const location = parseRef(value);
    const table = location && loaded.franchise.tables.find(candidate => candidate.header.tableId === location.tableId);
    if (!table) return;
    const key = location.tableId + ':' + location.row;
    if (snapshot.has(key)) return;
    await table.readRecords();
    const record = table.records[location.row];
    if (!record || record.isEmpty) return;
    snapshot.set(key, Buffer.from(record.hexData));
    if (table.name === 'SeasonStats[]') {
      for (const field of table.offsetTable.filter(field => field.isReference).slice(0, Number(record.arraySize))) await read(record[field.name]);
    }
  }
  for (const row of rows) {
    const player = loaded.players.records[row];
    await read(player.CareerStats);
    await read(player.SeasonStats);
  }
  return snapshot;
}
