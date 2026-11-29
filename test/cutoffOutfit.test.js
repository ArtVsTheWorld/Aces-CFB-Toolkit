import test from 'node:test';
import assert from 'node:assert/strict';
import { applyGlobalEquipmentFixes } from '../src/main/tools/equipment/core/globalFixes.js';
import { normalizeEquipmentOptions } from '../src/main/tools/equipment/runner.js';
import { quickstartSettings } from '../src/main/tools/equipmentQuickstart/runner.js';
import { DEFAULT_CUTOFF_PANTS_CAPS } from '../src/main/tools/equipment/core/unlockedUniforms.js';
import { CUTOFF_PANTS } from '../src/main/tools/equipment/core/uniformCompatibility.js';
import { enforceEquipmentCompatibility, RELAXED_TEE_REPLACEMENTS } from '../src/main/tools/equipment/core/compatibility.js';

const element = (slotType, itemAssetName) => ({ slotType, itemAssetName, keep: { metadata: true } });
const outfit = (jersey = 'Gear_JerseyStyle_SleeveTight', shirt = 'Undershirt_None', base = 'BottomBase_None', pants = 'GearPants_AboveKnee') => ({ loadoutType: 'PlayerOnField', loadoutCategory: 'Home', keep: true, loadoutElements: [element('OuterShirt', jersey), element('InnerShirt', shirt), element('InnerPants', base), element('OuterPants', pants), element('LeftArmWear', 'GearArmSleeve_Quarter_White')] });
const raw = (...outfits) => JSON.stringify({ keep: 'appearance', loadouts: [...outfits, { loadoutType: 'Base', loadoutElements: [element('RightArmTattoo', 'KeepTattoo')] }] });
const player = (row, team = 1) => ({ FirstName: 'Test', LastName: String(row), Position: 'WR', SchoolYear: 'Freshman', TeamIndex: team, IsNIL: false, CharacterBodyType: 'Standard', CharacterVisuals: (10).toString(2).padStart(15, '0') + row.toString(2).padStart(17, '0'), RedshirtStatus: 'Eligible', OverallRating: 70 });
const caps = value => Object.fromEntries(Object.keys(DEFAULT_CUTOFF_PANTS_CAPS).map(key => [key, value]));
const visual = (...outfits) => ({ isEmpty: false, RawData: raw(...outfits) });
const field = record => JSON.parse(record.RawData).loadouts.filter(loadout => loadout.loadoutType === 'PlayerOnField');
const item = (outfit, slot) => outfit.loadoutElements.find(element => element.slotType === slot)?.itemAssetName;
const options = extra => normalizeEquipmentOptions({ usingUnlockedMod:true, usingAceEquipmentMod:true, cutoffMidLengthPercent:0, cutoffPantsFix: true, cutoffPantsCaps: caps(100), fillFrequencies: { cutoffPants: true }, ...extra }, false);
const run = (players, visuals, extra = {}) => applyGlobalEquipmentFixes(players, visuals, 10, { ...options(extra), ...extra, seed: 201 });

test('saved outfit adjustment works without Ace and is ignored only with Ace selected', () => {
  for (const adjustOutfitForCutoff of [true, false]) {
    const saved = normalizeEquipmentOptions({ cutoffPantsFix: true, cutoffPantsCaps: { WR: 27 }, adjustOutfitForCutoff }, false);
    assert.equal(saved.cutoffPantsFix, true);
    assert.equal(saved.cutoffPantsCaps.WR, 27);
    assert.equal(saved.adjustOutfitForCutoff,adjustOutfitForCutoff);
    assert.equal(options({adjustOutfitForCutoff}).adjustOutfitForCutoff,false);
  }
  assert.equal(quickstartSettings({ unlocked: true }).patcher.cutoffPantsFix, true);
});

test('selected outfits change only pants and retain exact metadata and a pants-only audit', () => {
  const visuals = [visual(outfit()), visual(outfit())], before = structuredClone(visuals);
  const result = run([player(0), player(1)], visuals, { eligiblePlayer: p => p.LastName === '0' });
  const changed = field(visuals[0])[0];
  assert.equal(item(changed, 'OuterPants'), CUTOFF_PANTS);
  assert.equal(item(changed, 'OuterShirt'), 'Gear_JerseyStyle_SleeveTight');
  assert.equal(item(changed, 'InnerShirt'), 'Undershirt_None');
  assert.deepEqual(enforceEquipmentCompatibility(structuredClone(changed.loadoutElements),{usingAceEquipmentMod:true}), []);
  const expected = JSON.parse(before[0].RawData);
  expected.loadouts[0].loadoutElements.find(e => e.slotType === 'OuterPants').itemAssetName = CUTOFF_PANTS;
  assert.deepEqual(JSON.parse(visuals[0].RawData), expected);
  assert.deepEqual(visuals[1], before[1]);
  assert.deepEqual(result.cutoffPantsChanges.map(change => change.slot).sort(), ['OuterPants']);
});

test('tucked, untucked, and unknown jersey styles keep their existing undershirts', () => {
  const shirt = 'Gear_Undershirt_Ace_Compression_Black';
  for (const jersey of ['Gear_Low_TuckedUndershirt', 'Gear_JerseyStyle_RolledLowest_Untucked', 'UnknownJersey']) {
    const visuals = [visual(outfit(jersey, shirt))], result = run([player(0)], visuals), changed = field(visuals[0])[0];
    assert.equal(item(changed, 'OuterShirt'), jersey); assert.equal(item(changed, 'InnerShirt'), shirt);
    assert.equal(item(changed, 'OuterPants'), CUTOFF_PANTS); assert.equal(result.cutoffPantsChanges.length, 1);
    assert.deepEqual(enforceEquipmentCompatibility(structuredClone(changed.loadoutElements),{usingAceEquipmentMod:true}), []);
  }
});

test('Ace keeps relaxed tees with cutoff pants even during the compatibility pass', () => {
  for (const [tee, replacement] of Object.entries(RELAXED_TEE_REPLACEMENTS)) {
    const jersey = 'Gear_JerseyStyle_RolledLowest_Untucked';
    const visuals = [visual(outfit(jersey, tee))]; run([player(0)], visuals);
    const changed = field(visuals[0])[0];
    assert.equal(item(changed, 'OuterPants'), CUTOFF_PANTS);
    assert.equal(item(changed, 'OuterShirt'), jersey);
    assert.equal(item(changed, 'InnerShirt'), tee);
    enforceEquipmentCompatibility(changed.loadoutElements,{usingAceEquipmentMod:true});
    assert.equal(item(changed, 'InnerShirt'), tee);
    enforceEquipmentCompatibility(changed.loadoutElements,{usingAceEquipmentMod:false});
    assert.equal(item(changed, 'InnerShirt'), replacement);
    assert.equal(item(changed, 'OuterPants'), CUTOFF_PANTS);
  }
});

test('cutoff conversion keeps active and unknown leg layers', () => {
  for (const base of ['GearLegsBase_LeftSleeve_White', 'UnknownTights']) {
    const visuals = [visual(outfit(undefined, undefined, base))];
    const result = run([player(0)], visuals), changed = field(visuals[0])[0];
    assert.equal(item(changed, 'InnerPants'), base);
    assert.equal(item(changed, 'OuterPants'), CUTOFF_PANTS);
    assert.equal(result.uniformPopulation[0].cutoffAfter, 1);
  }
});

test('below-knee conversion alone cannot enable the cutoff pass', () => {
  const visuals = [visual(outfit(undefined, undefined, undefined, 'GearPants_Standard'))], before = structuredClone(visuals);
  assert.equal(run([player(0)], visuals, { cutoffPantsFix: false, replaceStandardWithCutoff: true }).cutoffPantsChanges.length, 0);
  assert.deepEqual(visuals, before);
});

test('only selected players change: team caps, protection, deterministic choice and repeat runs still hold', () => {
  const players = Array.from({ length: 40 }, (_, row) => player(row, row < 20 ? 1 : 2));
  const visuals = players.map(() => visual(outfit())), copy = structuredClone(visuals), before = structuredClone(visuals);
  const extra = { cutoffPantsCaps: caps(10), eligiblePlayer: p => !['0', '20'].includes(p.LastName) };
  run(players, visuals, extra); run(players, copy, extra); assert.deepEqual(visuals, copy);
  for (const start of [0, 20]) {
    const changed = visuals.slice(start, start + 20).filter((record, index) => record.RawData !== before[start + index].RawData);
    // 19 eligible players give the team two of the position group’s cutoff slots; excluded players stay untouched.
    assert.equal(changed.length, 2); assert.deepEqual(visuals[start], before[start]);
  }
  const after = structuredClone(visuals); assert.equal(run(players, visuals, extra).cutoffPantsChanges.length, 0); assert.deepEqual(visuals, after);
});

test('shared visuals and original EA protected players cannot be adjusted', () => {
  const shared = [player(0), { ...player(1), CharacterVisuals: player(0).CharacterVisuals }];
  const protectedPlayer = { ...player(2), IsNIL: true, PLYR_ASSETNAME: 'SmithJeremiah_8726' };
  const visuals = [visual(outfit()), visual(outfit()), visual(outfit())], before = structuredClone(visuals);
  run([...shared, protectedPlayer], visuals); assert.deepEqual(visuals, before);
});

test('original Standard Pants still need the explicit cap override when a leg layer is present', () => {
  for (const replaceStandardWithCutoff of [false, true]) {
    const visuals = [visual(outfit(undefined, undefined, undefined, 'GearPants_Standard')), visual(outfit(undefined, undefined, 'Tights', 'GearPants_Standard'))];
    const result = run([player(0), player(1)], visuals, { pantsFix: true, replaceStandardWithCutoff, cutoffPantsCaps: caps(0) });
    assert.equal(item(field(visuals[0])[0], 'OuterPants'), replaceStandardWithCutoff ? CUTOFF_PANTS : 'GearPants_AboveKnee');
    assert.equal(item(field(visuals[1])[0], 'OuterPants'), replaceStandardWithCutoff ? CUTOFF_PANTS : 'GearPants_AboveKnee');
    assert.equal(item(field(visuals[1])[0], 'OuterShirt'), 'Gear_JerseyStyle_SleeveTight');
    assert.equal(item(field(visuals[1])[0], 'InnerPants'), 'Tights');
    assert.equal(result.uniformPopulation[0].standardReplacements, replaceStandardWithCutoff ? 2 : 0);
  }
});

test('cutoff works across multiple outfits with missing shirts and independent jersey lowering', () => {
  const missing = outfit(); missing.loadoutElements = missing.loadoutElements.filter(e => !['OuterShirt', 'InnerShirt'].includes(e.slotType));
  const visuals = [visual(outfit('Gear_Low_TuckedUndershirt'), missing)];
  run([player(0)], visuals, { lowerRolledJerseyFix: true });
  const [tucked, noShirt] = field(visuals[0]);
  assert.equal(item(tucked, 'OuterPants'), CUTOFF_PANTS);
  assert.equal(item(tucked, 'OuterShirt'), 'Gear_JerseyStyle_RolledLowest');
  assert.equal(item(tucked, 'InnerShirt'), 'Gear_Undershirt_Ace_Compression_White');
  assert.equal(item(noShirt, 'OuterPants'), CUTOFF_PANTS);
  assert.equal(item(noShirt, 'OuterShirt'), undefined);
  assert.equal(item(noShirt, 'InnerShirt'), undefined);
});

test('above-knee conversion preserves cutoff pants worn in a different outfit', () => {
  const cutoff = outfit(undefined, undefined, undefined, CUTOFF_PANTS);
  const belowKnee = outfit(undefined, undefined, undefined, 'GearPants_Standard');
  const visuals = [visual(cutoff, belowKnee)];
  run([player(0)], visuals, { pantsFix: true });
  const [first, second] = field(visuals[0]);
  assert.deepEqual(first, cutoff);
  assert.equal(item(second, 'OuterPants'), 'GearPants_AboveKnee');
});

test('Unlocked alone still checks jersey and undershirt fit, and its saved adjustment can fit the outfit', () => {
  const options = {usingAceEquipmentMod:false};
  const untreated = [visual(outfit())];
  const skipped = run([player(0)], untreated, {...options,adjustOutfitForCutoff:false});
  assert.equal(skipped.uniformPopulation[0].incompatible,1);
  assert.equal(item(field(untreated[0])[0],'OuterPants'),'GearPants_AboveKnee');
  const fitted = [visual(outfit())];
  run([player(0)], fitted, options);
  const [changed] = field(fitted[0]);
  assert.equal(item(changed,'OuterPants'),CUTOFF_PANTS);
  assert.equal(item(changed,'OuterShirt'),'Gear_JerseyStyle_RolledLow');
  assert.equal(item(changed,'InnerShirt'),'Gear_Undershirt_CompressionTCrewSleeveless');
});
