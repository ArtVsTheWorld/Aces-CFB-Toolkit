import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {ReportService} from '../src/main/services/reports.js';
import {loadEquipmentTables, snapshotVisualRawData} from '../src/main/tools/equipment/shared.js';
import {mapperPlayers, runEquipmentMapper} from '../src/main/tools/equipmentMapper/runner.js';
import {takePlan} from '../src/main/tools/jersey/planStore.js';

const fixture = path.resolve(process.env.CFB_MAPPER_FIXTURE ?? '../EXAMPLE SAVES VANILLA GAME/DYNASTY-LSUTESTSAVEPRESZN');
const schemaPath = path.resolve('resources/engine-data/C27_486_6.gz');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const fileHash = file => digest(fs.readFileSync(file));
const whiteBand = 'Waist_PlaycallSheet_White';
const blackBand = 'Waist_PlaycallSheet_Black';
const hasWhiteBand = player => JSON.parse(player.rawData).loadouts.some(loadout => loadout.loadoutType === 'PlayerOnField' &&
  loadout.loadoutElements.some(item => item.slotType === 'WaistWear' && item.itemAssetName === whiteBand));

test('Mapper removes and replaces stock bands on non-QBs without mods on a copied dynasty', {timeout: 180000, skip: !fs.existsSync(fixture)}, async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cfb-waist-playcalls-'));
  t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
  const savePath = path.join(directory, 'DYNASTY-WAISTPLAYCALL');
  const originalHash = fileHash(fixture);
  fs.copyFileSync(fixture, savePath);
  const initial = await loadEquipmentTables(savePath, schemaPath, true, false);
  const candidates = mapperPlayers(initial).filter(player => player.position !== 'QB' && !player.shared && hasWhiteBand(player));
  const [remove, replace] = candidates;
  assert.ok(remove && replace, 'The fixture contains two uniquely owned non-QB playcall appearances');
  const visuals = snapshotVisualRawData(initial.visuals.records);
  const tableHashes = new Map(initial.franchise.tables.filter(table => table !== initial.visuals).map(table => [table.header.tableId, digest(table.data)]));
  const rules = [[remove, 'empty:WaistWear'], [replace, 'catalog:WaistWear:' + blackBand]].map(([target, replacementId]) => ({
    action: 'replace', sourceId: 'catalog:WaistWear:' + whiteBand, replacementId,
    scope: 'selected', playerRows: [target.row], playerIdentities: [{row: target.row, player: target.player, team: target.team}],
  }));
  const context = {savePath, schemaPath, reports: new ReportService(path.join(directory, 'reports'))};
  const preview = await runEquipmentMapper({...context, mode: 'preview', options: {mods: {confirmed: true}, rules, fingerprint: originalHash}});
  assert.equal(preview.details.canApply, true, JSON.stringify(preview.details.blocked));
  assert.equal(fileHash(savePath), originalHash);
  const plan = takePlan(preview.planId);
  const expected = new Map(plan.assignments.map(change => [change.row, change.newValue]));
  assert.deepEqual(new Set(expected.keys()), new Set([remove.visualRow, replace.visualRow]));
  for (const row of plan.previewRows) assert.ok(row.edits.every(edit => ['WaistWear', 'WaistWearOverride'].includes(edit.slot)));
  assert.ok(!hasWhiteBand({rawData: expected.get(remove.visualRow)}));
  assert.ok(JSON.parse(expected.get(replace.visualRow)).loadouts.some(loadout => loadout.loadoutElements.some(item =>
    item.slotType === 'WaistWear' && item.itemAssetName === blackBand)));
  const application = await runEquipmentMapper({...context, mode: 'apply', options: {planId: preview.planId}});
  assert.equal(application.status, 'completed');
  assert.equal(fileHash(application.backupPath), originalHash);
  const reopened = await loadEquipmentTables(savePath, schemaPath, true, false);
  for (const [row, value] of snapshotVisualRawData(reopened.visuals.records)) {
    if (typeof value === 'string') assert.deepEqual(JSON.parse(value), JSON.parse(expected.get(row) ?? visuals.get(row)));
  }
  for (const table of reopened.franchise.tables) {
    if (tableHashes.has(table.header.tableId)) assert.equal(digest(table.data), tableHashes.get(table.header.tableId), table.name);
  }
  assert.equal(fileHash(fixture), originalHash);
});
