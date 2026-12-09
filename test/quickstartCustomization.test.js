import assert from 'node:assert/strict';
import test from 'node:test';
import { equipmentDisplayName, equipmentOrigin } from '../src/main/tools/equipment/catalog.js';
import { normalizeEquipmentOptions } from '../src/main/tools/equipment/runner.js';
import { quickstartSettings } from '../src/main/tools/equipmentQuickstart/runner.js';
import sources from '../src/shared/installedEquipmentSources.cjs';

test('installed sources resolve replacement labels without enabling randomizer or Quickstart pools', () => {
  const installed = sources.normalize({unlocked:true});
  const glove = 'GearHand_glove_NikeVaporJet5_Black';
  const normalized = normalizeEquipmentOptions(sources.previewOptions('freshman-equipment', {usingUnlockedMod:false}, installed), true);
  assert.equal(normalized.usingUnlockedMod, false);
  assert.equal(equipmentDisplayName(glove, normalized), 'Nike Vapor Jet 9 Glove Black');
  assert.equal(equipmentOrigin(glove, normalized), 'unlocked');
  assert.equal(equipmentDisplayName(glove, {usingUnlockedMod:false}), 'Nike Vapor Jet 5 Glove Black');

  const quickstart = quickstartSettings(sources.previewOptions('equipment-quickstart', {unlocked:false}, installed));
  assert.equal(quickstart.randomizer.usingUnlockedMod, false);
  assert.equal(quickstart.patcher.unlockedTattooFix, false);
  assert.equal(equipmentDisplayName(glove, quickstart.randomizer), 'Nike Vapor Jet 9 Glove Black');
});

test('Quickstart preserves explicit zero, empty item selections, and independent category frequencies', () => {
  const settings = quickstartSettings({
    visorFrequencies:{QB:0, WR:100},
    poolOverrides:{vanilla:{facepaint:{chance:0,items:[]}}},
  });
  const defaults = quickstartSettings({});
  assert.equal(settings.patcher.visorFrequencies.QB, 0);
  assert.equal(settings.patcher.visorFrequencies.WR, 100);
  assert.equal(settings.patcher.visorFrequencies.HB, defaults.patcher.visorFrequencies.HB);
  assert.deepEqual(settings.randomizer.modPools.vanilla.facepaint, {chance:0,items:[]});
  assert.deepEqual(settings.randomizer.modPools.vanilla.neckwear, defaults.randomizer.modPools.vanilla.neckwear);
  assert.ok(defaults.randomizer.modPools.vanilla.facepaint.items.length > 0);
});

test('Quickstart rejects disabled source overrides and unavailable categories or item IDs', () => {
  assert.throws(() => quickstartSettings({poolOverrides:{raw:{facepaint:{chance:0}}}}), /Activate this source/);
  assert.throws(() => quickstartSettings({poolOverrides:{vanilla:{notACategory:{chance:0}}}}), /supported Quickstart pool category/);
  assert.throws(() => quickstartSettings({poolOverrides:{vanilla:{facepaint:{chance:0, items:['not-an-item']}}}}), /supported pool/);
});

test('Quickstart exposes the existing AEA headband and companion pool defaults for per-run editing', () => {
  const options = { ace:true, unlocked:true };
  const factory = quickstartSettings(options).randomizer.modPools.ace;
  const rates = { shortestSleeves:2, noseTape162:1, xenithBackplate:1, lowLogoSocks:1, teamLogoHeadbands:3 };
  for (const [category, chance] of Object.entries(rates)) {
    assert.equal(factory[category].chance, chance);
    const configured = quickstartSettings({...options, poolOverrides:{ace:{[category]:{chance:0}}}})
      .randomizer.modPools.ace;
    assert.deepEqual(configured[category], {...factory[category], chance:0});
  }
});

test('Unlocked Custom7 and Custom10 are off by default and remain selectable in both tools', () => {
  const items = ['FaceMarks_NoseTape_C7', 'FaceMarks_NoseTape_C10'];
  const defaults = normalizeEquipmentOptions({ usingUnlockedMod:true }, true).modPools.unlocked.facepaint;
  assert.equal(defaults.chance, 10);
  assert.equal(defaults.items.length, 11);
  for (const item of items) assert.ok(!defaults.items.includes(item));
  assert.deepEqual(quickstartSettings({ unlocked:true }).randomizer.modPools.unlocked.facepaint, defaults);

  const unlocked = { facepaint: { chance:10, items } };
  assert.deepEqual(quickstartSettings({ unlocked:true, poolOverrides:{ unlocked } }).randomizer.modPools.unlocked.facepaint, unlocked.facepaint);
  assert.deepEqual(normalizeEquipmentOptions({ usingUnlockedMod:true, modPools:{ _version:2, unlocked } }, true)
    .modPools.unlocked.facepaint, unlocked.facepaint);
});
