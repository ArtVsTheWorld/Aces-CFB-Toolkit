import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import TattooFrequency from '../src/shared/tattooFrequency.cjs';
import { QuickstartMemory } from '../src/main/services/quickstartMemory.js';
import { ReportService } from '../src/main/services/reports.js';
import { applyGlobalEquipmentFixes } from '../src/main/tools/equipment/core/globalFixes.js';
import {
  hasUnlockedBodyTattoo, planPositionTattoos, tattooPositionGroup,
} from '../src/main/tools/equipment/core/tattoos.js';
import { normalizeEquipmentOptions, runEquipmentPatcher, runFreshmanEquipment } from '../src/main/tools/equipment/runner.js';
import { loadEquipmentTables, snapshotVisualRawData } from '../src/main/tools/equipment/shared.js';
import { quickstartSettings, runEquipmentQuickstart } from '../src/main/tools/equipmentQuickstart/runner.js';
import { takePlan } from '../src/main/tools/jersey/planStore.js';

const rawData = (existing = false) => JSON.stringify({ loadouts: [
  { loadoutType: 'PlayerOnField', loadoutElements: [{ slotType: 'HeadWear', itemAssetName: 'Helmet_SpeedFlex' }] },
  ...(existing ? [{ loadoutType: 'Base', loadoutElements: [{ slotType: 'LeftArmTattoo', itemAssetName: 'CujoMatty_ArmTats_35' }] }] : []),
] });
const row = (index, position, teamIndex = 1, existing = false) => ({ visualsRow: index, position, teamIndex, rawData: rawData(existing) });

test('new tattoo settings match across tools while saved flat zero and fill settings are preserved', () => {
  const defaults = TattooFrequency.normalize();
  assert.deepEqual(defaults.rates, { QB:10, HB:25, FB:15, WR:25, TE:25, OL:15, EDGE:30, DT:30, LB:30, DB:25, K:2, P:2 });
  assert.equal(defaults.mode, 'position');
  assert.equal(defaults.fill, false);
  assert.deepEqual(quickstartSettings({ unlocked: true }).patcher.tattooFrequency, defaults);
  const patcher = normalizeEquipmentOptions({ unlockedTattooCap: 0, fillFrequencies: { tattoos: false } }, false);
  assert.deepEqual(patcher.tattooFrequency, { ...defaults, mode: 'one', rate: 0, fill: false });
  assert.deepEqual(normalizeEquipmentOptions({}, true).modPools.ace.tattoos.tattooFrequency, defaults);
  const randomizer = normalizeEquipmentOptions({ modPools: { ace: { tattoos: { chance: 0 } } } }, true);
  assert.deepEqual(randomizer.modPools.ace.tattoos.tattooFrequency, { ...defaults, mode: 'one', rate: 0, fill: true });
  assert.deepEqual(normalizeEquipmentOptions(randomizer, true).modPools.ace.tattoos.tattooFrequency, randomizer.modPools.ace.tattoos.tattooFrequency);
  const values = { 'unlocked-tattoo-cap': '0', 'frequency-fill-tattoos': false };
  TattooFrequency.migratePatcherControls(values);
  assert.equal(values['patcher-tattoo-mode'], 'one');
  assert.equal(values['patcher-tattoo-fill'], false);
});

test('position aliases share rates, a true zero never rolls, and both specialists can hit 2% as single-player groups', () => {
  assert.deepEqual(['CB', 'FS', 'SS', 'LE', 'RE', 'DE', 'LEDG', 'REDG', 'RG', 'RB', 'MIKE', 'PK', 'Punter'].map(tattooPositionGroup),
    ['DB', 'DB', 'DB', 'EDGE', 'EDGE', 'EDGE', 'EDGE', 'EDGE', 'OL', 'HB', 'LB', 'K', 'P']);
  const entries = ['CB', 'FS', 'SS', 'K', 'P'].map((position, index) => row(index, position));
  const frequency = TattooFrequency.normalize({ rates: { DB: 0 } });
  const plan = chance => planPositionTattoos(entries, frequency, () => chance).plans;
  assert.deepEqual([...plan(.019).keys()], [3, 4]);
  assert.equal(plan(.02).size, 0);
});

test('Fill to Frequency pools teams by position and preserves existing tattoos', () => {
  const entries = Array.from({ length: 50 }, (_, index) => row(index, 'K', index < 25 ? 1 : 2));
  const frequency = TattooFrequency.normalize({ fill: true });
  assert.equal(planPositionTattoos(entries, frequency, () => .01).plans.size, 1);
  entries[49] = row(49, 'K', 2, true);
  const result = planPositionTattoos(entries, frequency, () => .01);
  assert.equal(result.plans.size, 0);
  assert.deepEqual(result.audit.rows.find(stat => stat.group === 'K'), { group: 'K', rate: 2, eligible: 50, existing: 1, added: 0 });
});

test('positional Patcher tattoos respect protect, scope and shared visual rows', () => {
  const ref = (table, index) => table.toString(2).padStart(15, '0') + index.toString(2).padStart(17, '0');
  const players = [0, 1, 2, 3, 3].map((index, row) => ({
    FirstName: 'Player', LastName: String(row), TeamIndex: 1, Position: 'K', OverallRating: 75,
    SchoolYear: 'Junior', CharacterVisuals: ref(10, index), isEmpty: false,
  }));
  const visuals = [0, 1, 2, 3].map(() => ({ isEmpty: false, RawData: rawData() }));
  const result = applyGlobalEquipmentFixes(players, visuals, 10, {
    unlockedTattooFix: true, tattooFrequency: TattooFrequency.normalize({ rates: { K: 100 } }),
    activePlayerRows: new Set([0, 1, 3]), protectedTattoos: new Set([0]), teamNames: new Map([[1, 'Team']])
  });
  assert.deepEqual(visuals.map(visual => hasUnlockedBodyTattoo(JSON.parse(visual.RawData))), [false, true, false, false]);
  assert.equal(result.tattooAudit.rows.find(stat => stat.group === 'K').eligible, 1);
});

const fixture = path.resolve('../EXAMPLE SAVES VANILLA GAME/DYNASTY-LSUTESTSAVEPRESZN');
const schemaPath = path.resolve('resources/engine-data/C27_486_6.gz');
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const maxSpecialists = TattooFrequency.normalize({ rates: { K: 100, P: 100, DB: 0 } });
for (const [name, run, options] of [
  ['Quickstart', runEquipmentQuickstart, { unlocked: true, ace: true, tattooFrequency: maxSpecialists }],
  ['Patcher', runEquipmentPatcher, { usingUnlockedMod: true, unlockedTattooFix: true, tattooFrequency: maxSpecialists }],
  ['Randomizer', runFreshmanEquipment, { usingUnlockedMod: true, usingAceEquipmentMod: true, classes: [], randomizeDonors: true,
    modPools: { ace: { tattoos: { tattooFrequency: maxSpecialists } } } }],
]) {
  test(name + ' tattoo audit matches backed-up Apply and reopened storage', { timeout: 120000, skip: !fs.existsSync(fixture) }, async t => {
    const parent = path.resolve(os.tmpdir());
    const directory = fs.mkdtempSync(path.join(parent, 'cfb-positional-tattoos-'));
    t.after(() => {
      assert.equal(path.dirname(directory), parent);
      assert.match(path.basename(directory), /^cfb-positional-tattoos-/);
      fs.rmSync(directory, { recursive: true, force: true });
    });
    const savePath = path.join(directory, 'DYNASTY-TATTOO-TEST');
    const reports = new ReportService(path.join(directory, 'reports'));
    const quickstartMemory = new QuickstartMemory(path.join(directory, 'memory.json'));
    fs.copyFileSync(fixture, savePath);
    const original = hash(fixture);
    const loaded = await loadEquipmentTables(savePath, schemaPath);
    const before = snapshotVisualRawData(loaded.visuals.records);
    const context = { savePath, schemaPath, reports, quickstartMemory };
    const preview = await run({ ...context, mode: 'preview', options: {
      ...options, includedTeams: ['LSU'], protectOriginalEaPlayers: false, positions: ['K', 'P', 'CB'],
    } });
    assert.equal(hash(savePath), original);
    const writes = new Map(takePlan(preview.planId).assignments.map(assignment => [assignment.row, assignment.newValue]));
    const audit = new Map(preview.details.tattooFrequency.rows.map(stat => [stat.group, stat]));
    const gained = audit.get('K').added + audit.get('P').added;
    assert.ok(gained > 0, 'Specialists got new tattoos');
    assert.ok(audit.get('DB').eligible > 0);
    assert.equal(audit.get('DB').added, 0);
    const actualAdds = [...writes].filter(([index, after]) => !hasUnlockedBodyTattoo(JSON.parse(before.get(index))) && hasUnlockedBodyTattoo(JSON.parse(after))).length;
    assert.equal(actualAdds, gained);
    const applied = await run({ ...context, mode: 'apply', options: { planId: preview.planId } });
    assert.equal(hash(applied.backupPath), original);
    assert.equal(hash(fixture), original);
    assert.deepEqual(applied.details.tattooFrequency, preview.details.tattooFrequency);
    const reopened = await loadEquipmentTables(savePath, schemaPath);
    for (const [index, value] of before) {
      if (typeof value !== 'string') continue;
      if (writes.has(index)) assert.deepEqual(JSON.parse(reopened.visuals.records[index].RawData), JSON.parse(writes.get(index)));
      else assert.equal(reopened.visuals.records[index].RawData, value);
    }
    t.diagnostic('Specialist additions: ' + gained);
  });
}
