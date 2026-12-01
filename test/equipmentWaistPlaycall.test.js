import assert from 'node:assert/strict';
import test from 'node:test';
import {patchFreshmanEquipment, mulberry32} from '../src/main/tools/equipment/core/patcher.js';
import {quickstartSettings} from '../src/main/tools/equipmentQuickstart/runner.js';
import {normalizeEquipmentOptions} from '../src/main/tools/equipment/runner.js';
import {removalCatalog} from '../src/main/tools/equipment/core/removal.js';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';

const whiteBand = 'Waist_PlaycallSheet_White';
const bandIds = [whiteBand, 'Waist_PlaycallSheet_Black', 'Waist_PlaycallSheet_TeamColor'];
const bandElements = elements => elements.filter(element => bandIds.includes(element.itemAssetName));
const ref = row => '000000000001010' + row.toString(2).padStart(17, '0');
const visual = elements => ({isEmpty: false, RawData: JSON.stringify({loadouts: [{loadoutType: 'PlayerOnField', loadoutElements: elements}]})});
const item = (slotType, itemAssetName) => ({slotType, itemAssetName});

test('stock bands use Waist Gear with real color tags and are available to Patcher without mods', () => {
  const catalog = mapperCatalog({confirmed: true});
  const removals = removalCatalog({});
  for (const [index, asset] of bandIds.entries()) {
    const choice = catalog.items.find(item => item.id === 'catalog:WaistWear:' + asset);
    assert.equal(choice.origin, 'vanilla');
    assert.deepEqual(choice.colors, [['white'], ['black'], ['primary']][index]);
    assert.ok(removals.some(item => item.value === asset));
  }
  assert.ok(!catalog.items.some(item => /^gear_y27_waistworncallsheet_/i.test(item.asset)));
});

test('Quickstart and Randomizer roll once per QB, honor 0%, and cannot copy a stock band from a donor', () => {
  const row = 0;
  const hit = Array.from({length: 500}, (_, index) => index + 1).find(seed => mulberry32(seed ^ 0x57414953 ^ row)() < .01);
  assert.ok(hit);
  const miss = hit === 1 ? 2 : 1;
  assert.ok(mulberry32(miss ^ 0x57414953 ^ row)() >= .01);
  for (const tool of ['Quickstart', 'Randomizer']) for (const [chance, seed, position, expected] of [
    [undefined, hit, 'QB', 1], [undefined, miss, 'QB', 0], [0, hit, 'QB', 0],
    [100, miss, 'QB', 1], [100, hit, 'WR', 0],
  ]) {
    const category = chance === undefined ? {} : {vanilla: {waistPlaycalls: {chance, items: [whiteBand]}}};
    const options = tool === 'Quickstart'
      ? quickstartSettings({poolOverrides: category}).randomizer
      : normalizeEquipmentOptions({usingVanillaPool: true, modPools: category}, true);
    if (chance === undefined) assert.equal(options.modPools.vanilla.waistPlaycalls.chance, 1);
    const players = [0, 1].map(row => ({
      FirstName: row ? 'Donor' : 'Recipient', LastName: 'Example', Position: position,
      SchoolYear: row ? 'Senior' : 'Freshman', RedshirtStatus: row ? 'Previous' : 'Eligible',
      CharacterBodyType: 'Thin', CharacterVisuals: ref(row), TeamIndex: 1, OverallRating: row ? 90 : 70, isEmpty: false,
    }));
    const gear = [item('HeadWear','GearHelmet_Speed_Flex'), item('FaceMask','GearFaceMask_Speedflex2Bar')];
    const visuals = [
      visual(gear),
      visual([...gear, item('WaistWear', whiteBand), item('WaistWearOverride', 'HandwarmerStyle_Back')]),
    ];
    const donorBefore = visuals[1].RawData;
    const result = patchFreshmanEquipment(players, visuals, 10, {
      ...options, seed, protectOriginalEaPlayers: false, noDripProfile: false,
      mixedChance: 0, crossMixedChance: 0, eligiblePlayer: record => record === players[0], apply: true,
    });
    assert.equal(result.changes.length, 1);
    const [outfit] = JSON.parse(visuals[0].RawData).loadouts;
    const bands = bandElements(outfit.loadoutElements);
    assert.equal(bands.length, expected, [tool,chance,seed,position].join(' '));
    assert.ok(bands.every(element => element.slotType === 'WaistWear'));
    assert.ok(!outfit.loadoutElements.some(element => element.slotType === 'WaistWearOverride'));
    assert.equal(visuals[1].RawData, donorBefore);
  }
});
