import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {ReportService} from '../src/main/services/reports.js';
import {facemaskAllowedForPositions} from '../src/main/tools/equipment/core/helmets.js';
import {sf} from '../src/main/tools/equipment/openSave.js';
import {loadEquipmentTables, snapshotVisualRawData} from '../src/main/tools/equipment/shared.js';
import {mapperPlayers, runEquipmentMapper} from '../src/main/tools/equipmentMapper/runner.js';
import {saveFingerprint, takePlan} from '../src/main/tools/jersey/planStore.js';

test('reviewing Schutt F7 to F7 Pro updates the exact helmet and facemask plan before backed-up Apply', {timeout:180000}, async t => {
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
  const review = initial.details.conflictReview;
  assert.equal(initial.details.canApply, false);
  assert.equal(review.pending, true);
  assert.equal(review.readyPlayers, 1);
  assert.equal(review.groups.length, 1);
  const [group] = review.groups;
  assert.equal(group.requiresVerifiedFix, true);
  assert.deepEqual(group.players.map(player => player.row), [2, 29]);
  assert.match(group.reason, /Schutt F7 3 Bar RB.*Schutt F7 Pro/);
  assert.equal(group.variants[0].changes[0].slot, 'FaceMask');
  await assert.rejects(runEquipmentMapper({...context, mode:'apply', options:{planId:initial.planId}}), /Review the equipment conflicts/);
  await assert.rejects(runEquipmentMapper({...context, mode:'preview', options:{reviewPlanId:initial.planId,
    reviewDecisions:{groups:{[group.id]:'anyway'}}}}), /needs a verified facemask/);

  const reviewed = await runEquipmentMapper({...context, mode:'preview', options:{reviewPlanId:initial.planId,
    reviewDecisions:{players:{2:'fix',29:'skip'}}}});
  assert.notEqual(reviewed.planId, initial.planId);
  assert.equal(reviewed.details.conflictReview.pending, false);
  assert.equal(reviewed.details.canApply, true);
  assert.deepEqual(reviewed.details.changes.map(player => player.row), [2, 24]);
  assert.match(reviewed.details.changes[0].changes[0].proposedValue, /Schutt F7 Pro/);
  const fit = reviewed.details.changes[0].edits.find(edit => edit.slot === 'FaceMask');
  assert.ok(fit.compatibilityFix);
  assert.ok(facemaskAllowedForPositions(fit.after.itemAssetName, to, [players[0].position]));
  assert.ok(!reviewed.details.changes[1].edits.some(edit => edit.slot === 'FaceMask'));
  assert.equal(saveFingerprint(savePath), fingerprint, 'Neither preview wrote the save');

  const assignments = takePlan(reviewed.planId).assignments;
  const expected = new Map(assignments.filter(change => change.field === 'RawData').map(change => [change.row, change.newValue]));
  const applied = await runEquipmentMapper({...context, mode:'apply', options:{planId:reviewed.planId}});
  assert.equal(applied.status, 'completed');
  assert.equal(saveFingerprint(applied.backupPath), fingerprint, 'Backup matches the original copy');
  const reopened = await loadEquipmentTables(savePath, schemaPath);
  for (const [row, raw] of beforeVisuals) {
    if (typeof raw === 'string') assert.equal(sf(reopened.visuals.records[row], 'RawData'), expected.get(row) ?? raw);
  }
  assert.equal(saveFingerprint(source), fingerprint, 'The example fixture stays unchanged');
});
