import test from 'node:test';
import assert from 'node:assert/strict';
import PreviewPages from '../src/shared/previewPages.cjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {ReportService} from '../src/main/services/reports.js';
import {facemaskAllowedForPositions} from '../src/main/tools/equipment/core/helmets.js';
import {sf} from '../src/main/tools/equipment/openSave.js';
import {loadEquipmentTables, snapshotVisualRawData} from '../src/main/tools/equipment/shared.js';
import {mapperPlayers, runEquipmentMapper} from '../src/main/tools/equipmentMapper/runner.js';
import {saveFingerprint, takePlan} from '../src/main/tools/jersey/planStore.js';

test('Schutt F7 to F7 Pro includes verified closest fits in the first Preview and writes that exact plan', {timeout:180000}, async t => {
  const source = path.resolve('../EXAMPLE SAVES VANILLA GAME/DYNASTY-LSUTESTSAVEPRESZN');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mapper-helmet-review-'));
  t.after(() => fs.rmSync(directory, {recursive:true, force:true}));
  const savePath = path.join(directory, 'DYNASTY-TEST');
  const schemaPath = path.resolve('resources/engine-data/C27_486_6.gz');
  const fingerprint = saveFingerprint(source);
  fs.copyFileSync(source, savePath);
  const context = {savePath, schemaPath, reports:new ReportService(path.join(directory, 'reports'))};
  const before = await loadEquipmentTables(savePath, schemaPath);
  const beforeVisuals = snapshotVisualRawData(before.visuals.records);
  const playerRows = [2, 24, 29];
  const players = mapperPlayers(before).filter(player => playerRows.includes(player.row));
  assert.deepEqual(players.map(player => player.row), playerRows);
  assert.ok(players.every(player => !player.shared));
  const from = 'GearHelmet_SchuttF7', to = 'GearHelmet_SchuttF7Pro';
  const rules = [{action:'replace', scope:'selected', playerRows, matchMode:'asset',
    playerIdentities:players.map(({row, player, team}) => ({row, player, team})),
    sourceId:`catalog:HeadWear:${from}`, replacementId:`catalog:HeadWear:${to}`}];

  const initial = await runEquipmentMapper({...context, mode:'preview', options:{mods:{confirmed:true}, fingerprint, rules}});
  assert.equal(initial.details.canApply, true);
  assert.equal(initial.details.conflictReview, null);
  assert.equal(initial.details.automaticFits.players, 2);
  assert.equal(initial.details.automaticFits.groups.length, 1);
  assert.equal(initial.details.automaticFits.groups[0].players, 2);
  assert.deepEqual(initial.details.changes.map(player => player.row), playerRows);
  const [fitted, retained] = initial.details.changes;
  assert.match(fitted.changes[0].proposedValue, /Schutt F7 Pro/);
  const fit = fitted.edits.find(edit => edit.slot === 'FaceMask');
  assert.match(fit.automaticFitReason, /Facemask changed to fit the Schutt F7 Pro/);
  assert.equal(fit.after.itemAssetName,'GearFaceMask_F7Pro3BarRB');
  assert.ok(facemaskAllowedForPositions(fit.after.itemAssetName, to, [players[0].position]));
  const group=initial.details.automaticFits.groups[0];
  const page=PreviewPages.page(PreviewPages.createIndex(takePlan(initial.planId).previewRows),{filters:{automaticFit:group.id},size:1});
  assert.equal(page.totalMatches,2);
  assert.equal(page.previewPage.pages,2);
  assert.equal(page.totalPreviewRows,3);
  assert.equal(retained.edits.some(edit => edit.slot === 'FaceMask'),false);
  assert.equal(saveFingerprint(savePath), fingerprint, 'Preview did not write the save');

  const assignments = takePlan(initial.planId).assignments;
  const expected = new Map(assignments.filter(change => change.field === 'RawData').map(change => [change.row, change.newValue]));
  const applied = await runEquipmentMapper({...context, mode:'apply', options:{planId:initial.planId}});
  assert.equal(applied.status, 'completed');
  assert.equal(saveFingerprint(applied.backupPath), fingerprint, 'Backup matches the original copy');
  const reopened = await loadEquipmentTables(savePath, schemaPath);
  for (const [row, raw] of beforeVisuals) {
    if (typeof raw === 'string') assert.equal(sf(reopened.visuals.records[row], 'RawData'), expected.get(row) ?? raw);
  }
  assert.equal(saveFingerprint(source), fingerprint, 'The example fixture stays unchanged');
});
