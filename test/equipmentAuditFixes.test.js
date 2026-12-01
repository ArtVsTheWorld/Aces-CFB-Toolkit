import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { equipmentColorVariant, equipmentDisplayName, recolorMouthpieceItem } from '../src/main/tools/equipment/catalog.js';
import { assertEquipmentAssetWrites } from '../src/main/tools/equipment/assetWriteSafety.js';
import { applyGlobalEquipmentFixes } from '../src/main/tools/equipment/core/globalFixes.js';
import { createAccessoryThemeRecolorer, accessoryThemePreview } from '../src/main/tools/equipment/core/secondaryAccessoryTheme.js';
import { finalGeneratedChanges } from '../src/main/tools/equipment/core/generatedCompatibility.js';
import { buildMapperPreview } from '../src/main/tools/equipmentMapper/core.js';
import { mapperCatalog } from '../src/main/tools/equipmentMapper/catalog.js';
import { equipmentPreviewChanges } from '../src/main/tools/equipment/preview.js';
import { quickstartSettings, runEquipmentQuickstart } from '../src/main/tools/equipmentQuickstart/runner.js';
import { runEquipmentPatcher } from '../src/main/tools/equipment/runner.js';
import { loadEquipmentTables, buildRosterTeamNames } from '../src/main/tools/equipment/shared.js';
import { createVisualDraft, finalizeVisualDraft } from '../src/main/tools/equipment/visualDraft.js';
import { parseRef } from '../src/main/tools/equipment/openSave.js';
import { storePlan, takePlan } from '../src/main/tools/jersey/planStore.js';
import { QuickstartMemory } from '../src/main/services/quickstartMemory.js';
import { ReportService } from '../src/main/services/reports.js';
import { parseCsv } from '../src/main/services/reportAudit.js';

const retired = 'GearArmSleeve_Bands_armTape_normal_OffWhite';
const relaxed = 'Undershirt_Untucked';
const wrist = 'GearWrist_wristBandNormal_White';
const neck = 'NeckWear_Turtleneck_Tight_Black';
const shirt = 'Gear_Undershirt_CompressionTCrewSleeveless_White';
const equipment = (slotType, itemAssetName) => ({ slotType, itemAssetName });
const outfit = (...loadoutElements) => ({ loadoutType: 'PlayerOnField', loadoutElements });
const raw = (...loadouts) => JSON.stringify({ loadouts });
const ref = row => (10).toString(2).padStart(15, '0') + row.toString(2).padStart(17, '0');
const read = (data, slot) => JSON.parse(data).loadouts.find(layer => layer.loadoutType === 'PlayerOnField')
  .loadoutElements.find(item => item.slotType === slot)?.itemAssetName;

test('retired labels stay in the UI and a frozen plan rejects newly introduced non-playable values', () => {
  assert.equal(equipmentDisplayName(retired), 'Removed: Arm Bands White');
  assert.equal(equipmentColorVariant(retired, 'black'), null);
  assert.equal(recolorMouthpieceItem(retired, 'white'), retired);
  const source = raw(outfit(equipment('LeftArmWear', retired)));
  const write = (before, after) => [{ table: 'visuals', row: 7, field: 'RawData', oldValue: before, newValue: after }];
  assert.doesNotThrow(() => assertEquipmentAssetWrites(write(source, raw(outfit(equipment('LeftArmWear', retired), equipment('LeftWristWear', wrist))))));
  for (const item of ['Removed: Arm Bands White', 'Removed:Label', retired, 'MainMenu_Helmet_Prop']) {
    assert.throws(() => assertEquipmentAssetWrites(write(raw(outfit()), raw(outfit(equipment('LeftArmWear', item))))), /non-playable/);
  }
});

test('Patcher applies and records a relaxed shirt recolor with or without another recolorable item', () => {
  const player = { FirstName: 'Test', LastName: 'Player', TeamIndex: 1, Position: 'WR', SchoolYear: 'Junior', CharacterVisuals: ref(0) };
  for (const inputs of [[], [equipment('LeftWristWear', wrist)]]) {
    const original = raw(outfit(equipment('InnerShirt', relaxed), equipment('LeftArmWear', retired), ...inputs));
    const visual = { isEmpty: false, RawData: original };
    const result = applyGlobalEquipmentFixes([player], [visual], 10, {
      usingUnlockedMod: true, unlockedRecolorFix: true, unlockedColorTheme: 'black', protectOriginalEaPlayers: false,
    });
    assert.equal(read(visual.RawData, 'LeftArmWear'), retired);
    assert.notEqual(read(visual.RawData, 'InnerShirt'), relaxed);
    assert.ok(result.unlockedRecolorChanges[0].oldItem.includes(equipmentDisplayName(relaxed)));
    assert.ok(equipmentPreviewChanges(original, visual.RawData).some(change => change.type === 'Undershirt'));
  }
});

test('Quickstart preserves a hand-picked color and uses it for a compatible turtleneck pair', () => {
  const settings = quickstartSettings({ unlocked: true, poolOverrides: { vanilla: { neckwear: { chance: 100, items: [neck] } } } });
  assert.deepEqual([...settings.explicitRecolorItems], [neck]);
  const recolor = createAccessoryThemeRecolorer({ usingUnlockedMod: true, secondaryAccessoryTheme: { enabled: true, chance: 100 } });
  for (const extras of [[], [equipment('OuterShirt', 'Gear_JerseyStyle_RolledLow'), equipment('InnerShirt', shirt)]]) {
    const loadouts = [outfit(equipment('NeckWear', neck), ...extras)];
    const { theme } = recolor(loadouts, 'white', 'white', {}, () => 0, settings.explicitRecolorItems);
    const after = raw(...loadouts);
    assert.equal(read(after, 'NeckWear'), neck);
    if (extras.length) assert.equal(read(after, 'InnerShirt'), equipmentColorVariant(shirt, 'black'));
    assert.equal(accessoryThemePreview(theme, after).accentColor, null);
    assert.equal(finalGeneratedChanges(loadouts, [{ slots: ['NeckWear'], newItem: neck }], {}, theme.edits)[0].newItem, neck);
  }
});

test('Quickstart names the selected item that had to change to match the undershirt', () => {
  const recolor = createAccessoryThemeRecolorer({ usingUnlockedMod: true, secondaryAccessoryTheme: { enabled: false } });
  const loadouts = [outfit(equipment('OuterShirt', 'Gear_JerseyStyle_RolledLow'), equipment('InnerShirt', shirt), equipment('NeckWear', neck))];
  const { theme } = recolor(loadouts, 'white', 'white', {}, () => 0, new Set([neck, shirt]));
  const final = raw(...loadouts);
  assert.equal(read(final, 'NeckWear'), equipmentColorVariant(neck, 'white'));
  assert.match(accessoryThemePreview(theme, final).note, /Turtleneck.*Black.*Turtleneck.*White.*compatible color/);
});

test('surviving recolored pool additions retain attribution per slot and alternate outfit', () => {
  const black = neck, white = equipmentColorVariant(black, 'white');
  const selected = [{ category: 'Turtleneck', slots: ['NeckWear'], newItem: black }];
  const alternate = [outfit(equipment('NeckWear', white)), outfit(equipment('NeckWear', black))];
  const edits = [{ loadout: 0, slot: 'NeckWear', oldItem: black, newItem: white }];
  assert.equal(finalGeneratedChanges(alternate, selected, {}, edits)[0].newItem, white + ' + ' + black);
  assert.deepEqual(finalGeneratedChanges([outfit(), outfit(equipment('NeckWear', white))], selected, {}, edits), []);
});

test('Mapper blocks assignments of hidden properties and superseded placements while matching old necklaces', () => {
  const mods = { confirmed: true, unlocked: true, ace: true };
  const library = mapperCatalog(mods);
  const hidden = 'MainMenu_Helmet_Prop';
  const legacy = 'GearNeckpad_OriginalDiamondTennis';
  const modern = 'GearNeckpad_Ace_NP_diamondtennis';
  const assign = replacementId => ({ action: 'copy', replacementId, scope: 'all' });
  const players = [{ row: 1, visualRow: 11, position: 'WR', team: 'Test Team', teamIndex: 1, player: 'Test Player',
    rawData: raw(outfit(equipment('NeckWear', legacy))) }];
  assert.ok(library.groups.every(group => ![hidden, legacy].includes(group.asset)));
  assert.throws(() => buildMapperPreview(players, library, [assign('catalog:HeadWear:' + hidden)]), /menu prop/);
  assert.throws(() => buildMapperPreview(players, library, [assign('catalog:NeckWear:' + legacy)]), /now uses Neck Pad/);
  const remove = buildMapperPreview(players, library, [{ action: 'replace', sourceId: 'catalog:NeckWear:' + legacy,
    replacementId: 'empty:NeckWear', scope: 'all' }]);
  assert.equal(remove.changes.length, 1);
  assert.notEqual(read(remove.changes[0].newRawData, 'NeckWear'), legacy);
  const clean = [{ ...players[0], rawData: raw(outfit()) }];
  assert.equal(buildMapperPreview(clean, library, [assign('catalog:Neckpad:' + modern)]).changes.length, 1);
});

const fixture = path.resolve('../EXAMPLE SAVES VANILLA GAME/DYNASTY-LSUTESTSAVEPRESZN');
const schemaPath = path.resolve('resources/engine-data/C27_486_6.gz');
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('copied native previews and backed-up Apply preserve exact equipment and review details', {
  skip: !fs.existsSync(fixture) || !fs.existsSync(schemaPath), timeout: 180000,
}, async t => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'cfb-equipment-audit-'));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const original = hash(fixture);
  const quickCopy = path.join(temporary, 'DYNASTY-AUDIT-QUICKSTART'), patchCopy = path.join(temporary, 'DYNASTY-AUDIT-PATCHER');
  for (const file of [quickCopy, patchCopy]) fs.copyFileSync(fixture, file);
  const reports = new ReportService(path.join(temporary, 'reports'));
  const quickstartMemory = new QuickstartMemory(path.join(temporary, 'memory.json'));
  const teamOptions = { includedTeams: ['LSU'], protectOriginalEaPlayers: false };
  const quick = await runEquipmentQuickstart({ savePath: quickCopy, schemaPath, reports, quickstartMemory, mode: 'preview', options: {
    ...teamOptions, unlocked: true, secondaryAccessoryTheme: { enabled: false, chance: 0 },
    poolOverrides: { vanilla: { neckwear: { chance: 100, items: [neck] } }, unlocked: { neckwear: { chance: 0, items: [] } } },
  } });
  assert.equal(hash(quickCopy), original);
  const quickPlan = takePlan(quick.planId);
  const pickups = quickPlan.previewRows.filter(player => player.modPoolAdditions.vanilla.some(item => item.category === 'Turtleneck'));
  assert.ok(pickups.length > 10);
  const quickAssignments = new Map(quickPlan.assignments.map(change => [change.row, change.newValue]));
  for (const player of pickups) {
    const planned = quickAssignments.get(player.visualRow);
    const items = player.modPoolAdditions.vanilla.filter(item => item.category === 'Turtleneck');
    assert.ok(items.every(item => item.newItem === neck));
    assert.ok(planned && JSON.parse(planned).loadouts.some(layer => layer.loadoutType === 'PlayerOnField' &&
      layer.loadoutElements.some(item => item.slotType === 'NeckWear' && item.itemAssetName === neck)));
  }
  const appliedQuick = await runEquipmentQuickstart({ savePath: quickCopy, schemaPath, reports, quickstartMemory,
    mode: 'apply', options: { planId: quick.planId } });
  assert.equal(hash(appliedQuick.backupPath), original);
  assert.match(fs.readFileSync(appliedQuick.reportPath, 'utf8'), /NeckWear_Turtleneck_Tight_Black/);
  const quickReopened = await loadEquipmentTables(quickCopy, schemaPath);
  for (const [row, expected] of quickAssignments) {
    assert.deepEqual(JSON.parse(quickReopened.visuals.records[row].RawData), JSON.parse(expected));
  }

  const loaded = await loadEquipmentTables(patchCopy, schemaPath);
  const selected = [...buildRosterTeamNames(loaded.players, loaded.teams, loaded.rosters)]
    .find(([row, team]) => team === 'LSU' && loaded.players.records[row].Position === 'WR')?.[0];
  const visualRow = parseRef(loaded.players.records[selected].CharacterVisuals).row;
  const draft = createVisualDraft(loaded.visuals);
  const seeded = JSON.parse(draft.table.records[visualRow].RawData);
  const originalOutfit = seeded.loadouts.find(layer => layer.loadoutType === 'PlayerOnField');
  const replacements = [equipment('LeftArmWear', retired), equipment('InnerShirt', relaxed), equipment('LeftWristWear', wrist)];
  originalOutfit.loadoutElements = [...originalOutfit.loadoutElements.filter(item => !replacements.some(replacement => replacement.slotType === item.slotType)), ...replacements];
  draft.table.records[visualRow].RawData = JSON.stringify(seeded);
  assert.equal(finalizeVisualDraft(draft).assignments.length, 1);
  await loaded.franchise.save();
  const startingPatch = hash(patchCopy);
  const patch = await runEquipmentPatcher({ savePath: patchCopy, schemaPath, reports, mode: 'preview', options: {
    ...teamOptions, usingUnlockedMod: true, unlockedRecolorFix: true, unlockedColorTheme: 'black',
  } });
  assert.equal(hash(patchCopy), startingPatch);
  const patchPlan = takePlan(patch.planId), assignment = patchPlan.assignments.find(change => change.row === visualRow);
  assert.equal(read(assignment.newValue, 'LeftArmWear'), retired);
  assert.notEqual(read(assignment.newValue, 'InnerShirt'), relaxed);
  const reviewed = patchPlan.previewRows.find(player => player.row === selected);
  assert.ok(reviewed.changes.some(change => change.type === 'Undershirt'));
  assert.ok(reviewed.changes.some(change => /Wrist/.test(change.type)));
  const rejected = JSON.parse(assignment.newValue);
  rejected.loadouts.find(layer => layer.loadoutType === 'PlayerOnField').loadoutElements
    .find(item => item.slotType === 'LeftArmWear').itemAssetName = equipmentDisplayName(retired);
  const invalidPlanId = storePlan({ ...patchPlan, assignments: [{ ...assignment, newValue: JSON.stringify(rejected) }] });
  await assert.rejects(runEquipmentPatcher({ savePath: patchCopy, schemaPath, reports, mode: 'apply',
    options: { planId: invalidPlanId } }), /non-playable.*Removed: Arm Bands White/);
  assert.equal(hash(patchCopy), startingPatch);
  const appliedPatch = await runEquipmentPatcher({ savePath: patchCopy, schemaPath, reports, mode: 'apply', options: { planId: patch.planId } });
  assert.equal(hash(appliedPatch.backupPath), startingPatch);
  const reopened = await loadEquipmentTables(patchCopy, schemaPath);
  assert.deepEqual(JSON.parse(reopened.visuals.records[visualRow].RawData), JSON.parse(assignment.newValue));
  const [columns, ...entries] = parseCsv(fs.readFileSync(appliedPatch.reportPath, 'utf8'));
  const entry = entries.find(row => Number(row[columns.indexOf('CharacterVisualsRow')]) === visualRow);
  assert.match(entry[columns.indexOf('OldGearItem')], /Undershirt: Relaxed T Shirt/);
  assert.equal(entry[columns.indexOf('AfterRawData')], assignment.newValue);
  assert.equal(hash(fixture), original);
});
