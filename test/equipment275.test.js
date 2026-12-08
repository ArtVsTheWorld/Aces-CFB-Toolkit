import test from 'node:test';
import assert from 'node:assert/strict';
import { ACE_162_ITEMS, ACE_180_DISPLAY_NAMES, ACE_182_HEADBANDS, ACE_LEGACY_HEADBANDS } from '../src/main/tools/equipment/aceInventory.js';
import { equipmentColorVariant, equipmentItem } from '../src/main/tools/equipment/catalog.js';
import { doubleSleeveColors, isTeamOuterDoubleSleeve } from '../src/main/tools/equipment/doubleSleeves.js';
import { quickstartSettings } from '../src/main/tools/equipmentQuickstart/runner.js';
import { normalizeEquipmentOptions } from '../src/main/tools/equipment/runner.js';
import { modPoolDefinitions, normalizeModPools } from '../src/main/tools/equipment/core/modPools.js';
import { applyModdedRandomizerEquipment, applyUnlockedRandomizerEquipment, mulberry32, patchFreshmanEquipment } from '../src/main/tools/equipment/core/patcher.js';
import { sleeveUndershirtConflict, incompatibleArmAccessories } from '../src/main/tools/equipment/core/armFit.js';
import { generatedItemConflict } from '../src/main/tools/equipment/core/generatedCompatibility.js';
import { createAccessoryThemeRecolorer, accessoryThemePreview } from '../src/main/tools/equipment/core/secondaryAccessoryTheme.js';
import { matchWornBalaclavas } from '../src/main/tools/equipment/core/balaclavaColors.js';
import { mapperCatalog } from '../src/main/tools/equipmentMapper/catalog.js';
import { sameColorFamily } from '../src/main/tools/equipmentMapper/core.js';

const ace = {usingAceEquipmentMod: true, usingUnlockedMod: true};
const stock = {usingUnlockedMod: true};
const unPrimary = 'GearArmSleeve_NikeProDriFitSleeve2_TeamColor';
const unBlack = 'GearArmSleeve_NikeProDriFitSleeve2_Black';
const mixed = 'GearArmSleeve_Ace_DoubleSleeve_White_Primary';
const primaryWhite = 'GearArmSleeve_Ace_DoubleSleeve_Primary_White';
const solid = 'GearArmSleeve_Ace_DoubleSleeve_White_White';
const shortest = 'GearArmSleeve_Ace_Shortest_White';
const quarter = 'GearArmSleeve_Quarter_sleeveLongUnderarmor_normal_White';
const shirt = 'G_CompressionT_Crew_ShortSleeve_Basic_PRI';
const mask = 'FaceGear_BalaclavaUnderLip';
const element = (slotType, itemAssetName) => ({slotType, itemAssetName});
const outfit = (...loadoutElements) => ({loadoutType: 'PlayerOnField', loadoutElements});
const at = (outfit, slot) => outfit.loadoutElements.find(element => element.slotType === slot)?.itemAssetName;

test('AEA 1.62 exposes all 37 verified item labels and slots and reserves four hidden solids for color matching', () => {
  const withAce = mapperCatalog({confirmed:true, unlocked:true, ace:true});
  const noAce = mapperCatalog({confirmed:true, unlocked:true});
  for (const item of ACE_162_ITEMS) {
    for (const slot of item.slots) {
      const id = 'catalog:' + slot + ':' + item.itemName;
      const row = withAce.items.find(record => record.id === id);
      assert.ok(row, id);
      assert.ok(!noAce.items.some(record => record.id === id), id);
      assert.equal(row.name, ACE_180_DISPLAY_NAMES[item.itemName.toLowerCase()] ?? item.displayName);
      assert.equal(Boolean(row.assignmentIssue), Boolean(item.colorMatchOnly || item.assignmentIssue));
    }
  }
  assert.equal(ACE_162_ITEMS.filter(item => !item.colorMatchOnly).length, 37);
  assert.equal(ACE_162_ITEMS.filter(item => item.colorMatchOnly).length, 4);
});

test('AEA Double Sleeves and Unlocked share the verified ordered palette and fit rules only with AEA active', () => {
  assert.deepEqual(doubleSleeveColors(unBlack), ['black', 'primary']);
  assert.deepEqual(doubleSleeveColors(mixed), ['white', 'primary']);
  assert.equal(equipmentColorVariant(unBlack, 'white', ace), mixed);
  assert.equal(equipmentColorVariant(mixed, 'primary', ace), primaryWhite);
  assert.equal(equipmentColorVariant(unBlack, 'white', ace, {singleColor: true}), solid);
  assert.equal(equipmentColorVariant(unBlack, 'white', stock), null);
  assert.equal(equipmentColorVariant(mixed, 'primary', stock), null);
  assert.equal(equipmentColorVariant(unBlack, 'white', {...stock, installedSources:{unlocked:true,ace:true}}), null);
  assert.ok(sameColorFamily(unBlack, mixed, ace));
  assert.ok(!sameColorFamily(unBlack, mixed, stock));
  for (const [newAsset, existing] of [[shortest, quarter],[mixed, unPrimary]]) {
    assert.equal(incompatibleArmAccessories(newAsset, ace), incompatibleArmAccessories(existing, ace));
    assert.equal(sleeveUndershirtConflict(newAsset, shirt, ace), sleeveUndershirtConflict(existing, shirt, ace));
    assert.deepEqual(equipmentItem(newAsset).semantic.coverage, equipmentItem(existing).semantic.coverage);
  }
});

test('approved rates are shared by Quickstart and Randomizer and explicit zero survives', () => {
  const expected = {shortestSleeves:2,noseTape162:1,xenithBackplate:1,lowLogoSocks:1,teamLogoHeadbands:3,
    highRollPads:1,whiteFaceMarks:1,relaxedShortSleeve:0};
  for (const modPools of [quickstartSettings({unlocked:true,ace:true}).randomizer.modPools,
    normalizeEquipmentOptions(ace, true).modPools]) {
    assert.equal(modPools.unlocked.armSleeves.chance, 2);
    assert.equal(modPools.vanilla.armSleeves.chance, 10);
    for (const [group, rate] of Object.entries(expected)) assert.equal(modPools.ace[group].chance, rate);
  }
  assert.equal(normalizeModPools({unlocked:{armSleeves:{chance:0}}}, 10, ace).unlocked.armSleeves.chance, 0);
  assert.equal(normalizeModPools({unlocked:{armSleeves:{chance:17}}}, 10, ace).unlocked.armSleeves.chance, 17);
});

test('Randomizer sleeve rolls accept only Primary or Secondary outer doubles, including the new AEA variants', () => {
  for (const options of [stock, ace]) {
    const allowed = modPoolDefinitions(options).unlocked.find(entry => entry.id === 'armSleeves').items
      .map(item => item.itemName).filter(asset => doubleSleeveColors(asset));
    const selected = new Set();
    for (let seed = 0; seed < 45; seed++) {
      const loadout = outfit();
      applyUnlockedRandomizerEquipment([loadout], {position:'WR', branding:'Nike'}, mulberry32(seed), 0, undefined,
        {armSleeves:{chance:100, items:allowed}}, true, options);
      for (const slot of ['LeftArmWear','RightArmWear']) {
        const value = at(loadout, slot);
        assert.ok(isTeamOuterDoubleSleeve(value), value);
        selected.add(value);
      }
    }
    assert.equal(selected.size, options.usingAceEquipmentMod ? 6 : 2);
  }
});

test('full and mixed Randomizer donor copies cannot bring in a black- or white-outer Double Sleeve', () => {
  const allowed = 'GearArmSleeve_Ace_DoubleSleeve_Primary_White';
  const ref = row => (10).toString(2).padStart(15, '0') + row.toString(2).padStart(17, '0');
  const player = row => ({
    FirstName:'Test', LastName:String(row), Position:'WR', TeamIndex:1,
    OverallRating:95, CharacterVisuals:ref(row), CharacterBodyType:'Thin',
    SchoolYear:row ? 'Senior' : 'Freshman', RedshirtStatus:'Eligible'
  });
  for (const asset of [unBlack, mixed, allowed]) for (const mixedChance of [0,1]) {
    const players = [player(0), player(1)];
    const donor = outfit(element('LeftArmWear',asset));
    const visuals = [outfit(),donor].map(loadout => ({RawData:JSON.stringify({loadouts:[loadout]})}));
    const donorBefore = visuals[1].RawData;
    const result = patchFreshmanEquipment(players,visuals,10,{
      ...ace, mixedChance, crossMixedChance:0, eligiblePlayer:record=>record===players[0],
      donorOnlyPositions:['WR'], protectOriginalEaPlayers:false, apply:true
    });
    assert.equal(result.changes.length,1);
    const after = JSON.parse(visuals[0].RawData).loadouts[0];
    assert.equal(at(after,'LeftArmWear'),asset === allowed ? allowed : undefined);
    assert.equal(visuals[1].RawData,donorBefore);
  }
});

test('every new independent AEA category can apply a correct-slot item at 100%', () => {
  const cases = {shortestSleeves:'LeftArmWear',noseTape162:'FacePaint',xenithBackplate:'BackPlate',
    lowLogoSocks:'InnerSocks',teamLogoHeadbands:'FaceWear',highRollPads:'Shoulderpads',whiteFaceMarks:'FacePaint'};
  const definitions = modPoolDefinitions(ace).ace;
  for (const [id, slot] of Object.entries(cases)) {
    const category = definitions.find(entry => entry.id === id);
    const selected = category.items[0];
    // Fix side selection and roll paths so each category is tested independently.
    const modPools = {
      unlocked: Object.fromEntries(modPoolDefinitions().unlocked.map(entry => [entry.id,{chance:0,items:[]}])),
      ace: Object.fromEntries(definitions.map(entry => [entry.id,{chance:entry.id === id ? 100 : 0,items:entry.id === id ? [selected.itemName] : []}]))
    };
    const loadout = outfit(element('HeadWear','GearHelmet_Speed_Flex'),element('OuterShirt','Gear_JerseyStyle_SleeveTight'));
    applyModdedRandomizerEquipment([loadout], {position:'WR', branding:'Nike'}, () => 0, 0, undefined, {...ace, modPools});
    assert.equal(at(loadout, slot), selected.itemName, id);
  }
});

test('AEA relaxed short sleeve colors use the compression tee sleeve rules and High Roll Pads require a matching jersey', () => {
  const base = 'Gear_Undershirt_Ace_RelaxedShortSleeve';
  for (const suffix of ['', '_Black', '_Primary', '_Secondary']) {
    const item = equipmentItem(base + suffix, ace);
    assert.equal(sleeveUndershirtConflict(quarter, item.itemName, ace), sleeveUndershirtConflict(quarter, shirt, ace));
    assert.match(generatedItemConflict([element('LeftArmWear',quarter)], item, ['InnerShirt'], 'WR', ace), /Compression Tees/);
    assert.equal(generatedItemConflict([element('LeftArmWear','GearArmSleeve_None')], item, ['InnerShirt'], 'WR', ace), null);
  }
  const pads = equipmentItem('Ace_High_Roll_Pads', ace);
  for (const jersey of ['Gear_JerseyStyle_SleeveTight','Gear_JerseyStyle_Rolled','Gear_JerseyStyle_RolledLow','Gear_JerseyStyle_RolledLowest']) {
    assert.equal(generatedItemConflict([element('OuterShirt',jersey)],pads,['Shoulderpads'],'WR',ace), null);
  }
  for (const jersey of ['Gear_JerseyStyle_SleeveLong','Gear_JerseyStyle_SleeveStandard','Gear_Low_TuckedUndershirt']) {
    assert.match(generatedItemConflict([element('OuterShirt',jersey)],pads,['Shoulderpads'],'WR',ace), /compatible rolled or tight/);
  }
});

test('AEA 1.82 assigns new headbands through Facewear and retains the legacy removal IDs', () => {
  const legacy = 'GuardianCap_Ace_TeamLogoHeadband_black';
  const black = ACE_LEGACY_HEADBANDS[legacy];
  const library = mapperCatalog({confirmed:true,unlocked:true,ace:true});
  const noAce = mapperCatalog({confirmed:true,unlocked:true});
  for (const item of ACE_182_HEADBANDS) {
    for (const slot of item.slots) {
      const id = `catalog:${slot}:${item.itemName}`;
      assert.equal(library.items.find(row => row.id === id)?.name, item.displayName);
      assert.ok(!noAce.items.some(row => row.id === id));
    }
    assert.deepEqual(equipmentItem(item.itemName, ace).semantic.groups, ['head-underlayer']);
    assert.equal(equipmentColorVariant(item.itemName, 'black', ace), black);
  }
  assert.match(library.items.find(row => row.id === `catalog:GuardianCap:${legacy}`)?.assignmentIssue, /hidden in AEA 1.82/);
  assert.ok(!library.groups.some(group => group.asset === legacy));

  const saved = {chance:0,items:[legacy],rollGroups:[{chance:8,items:[legacy]}]};
  const migrated = normalizeModPools({_version:2,ace:{teamLogoHeadbands:saved}}, 10, ace);
  assert.deepEqual(migrated.ace.teamLogoHeadbands, {chance:0,items:[black],rollGroups:[{chance:8,items:[black]}]});
  const modPools = {
    unlocked: Object.fromEntries(modPoolDefinitions().unlocked.map(entry => [entry.id, {chance:0,items:[]}])),
    ace: Object.fromEntries(modPoolDefinitions(ace).ace.map(entry =>
      [entry.id, entry.id === 'teamLogoHeadbands' ? {chance:100,items:[black]} : {chance:0,items:[]}]))
  };
  const roll = (...items) => {
    const loadout = outfit(element('HeadWear', 'GearHelmet_Speed_Flex'), ...items);
    applyModdedRandomizerEquipment([loadout], {position:'WR',branding:'Nike'}, () => 0, 0, undefined, {...ace,modPools});
    return loadout;
  };
  const withNone = roll(element('FaceWear', 'FaceGear_BalaclavaNone'), element('NeckWear', 'NeckWear_Turtleneck_Tight'));
  assert.equal(at(withNone, 'FaceWear'), black);
  assert.equal(at(withNone, 'NeckWear'), 'NeckWear_Turtleneck_Tight');
  assert.equal(at(withNone, 'GuardianCap'), undefined);
  for (const slot of ['FaceWear', 'NeckWear']) {
    const asset = 'FaceGear_BalaclavaUnderLip';
    const occupied = roll(element(slot, asset));
    assert.equal(at(occupied, slot), asset);
    assert.ok(!occupied.loadoutElements.some(item => item.itemAssetName === black));
  }
  const olderOutfit = roll(element('GuardianCap', legacy));
  assert.equal(at(olderOutfit, 'GuardianCap'), legacy);
  assert.equal(at(olderOutfit, 'FaceWear'), undefined);
});

test('balaclavas track the final undershirt in recolor and preserve the worn style', () => {
  for (const [main, enabled, expected] of [['primary',false,'Primary'], ['primary',true,'White']]) {
    const loadout = outfit(element('InnerShirt',shirt),element('FaceWear',mask));
    const recolor = createAccessoryThemeRecolorer({...ace, secondaryAccessoryTheme:{enabled, chance:100, groups:['undershirt']}});
    const {theme} = recolor([loadout],main,'white',{},()=>0);
    assert.equal(at(loadout,'FaceWear'), mask + '_' + expected);
    assert.deepEqual(equipmentItem(at(loadout,'FaceWear')).semantic.colors, equipmentItem(at(loadout,'InnerShirt')).semantic.colors);
    if (enabled) assert.deepEqual(accessoryThemePreview(theme,JSON.stringify({loadouts:[loadout]})).groups, ['Undershirt and balaclava']);
  }
  const worn = outfit(element('InnerShirt',shirt),element('FaceWear','FaceGear_BalaclavaOverNose_White'));
  const empty = outfit(element('InnerShirt',shirt));
  matchWornBalaclavas([worn,empty],stock);
  assert.equal(at(worn,'FaceWear'),'FaceGear_BalaclavaOverNose_Primary');
  assert.equal(at(empty,'FaceWear'),undefined);
  const unavailable = outfit(element('InnerShirt',shirt),element('FaceWear',mask));
  matchWornBalaclavas([unavailable],{});
  assert.equal(at(unavailable,'FaceWear'),mask);
});
