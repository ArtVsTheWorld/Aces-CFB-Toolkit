import test from 'node:test';
import assert from 'node:assert/strict';
import sources from '../src/shared/installedEquipmentSources.cjs';
import { ACE_171_ITEMS, ACE_171_POOL_LABELS } from '../src/main/tools/equipment/aceInventory.js';
import { equipmentColorVariant, equipmentItem } from '../src/main/tools/equipment/catalog.js';
import { generatedItemConflict } from '../src/main/tools/equipment/core/generatedCompatibility.js';
import { createAccessoryThemeRecolorer } from '../src/main/tools/equipment/core/secondaryAccessoryTheme.js';
import { normalizeModPools } from '../src/main/tools/equipment/core/modPools.js';
import { applyModdedRandomizerEquipment } from '../src/main/tools/equipment/core/patcher.js';
import { removeCutoffKneeBraces } from '../src/main/tools/equipment/core/uniformCompatibility.js';
import { mapperCatalog } from '../src/main/tools/equipmentMapper/catalog.js';
import { quickstartSettings } from '../src/main/tools/equipmentQuickstart/runner.js';

const ace = {usingUnlockedMod:true, usingAceEquipmentMod:true};
const mods = {confirmed:true, unlocked:true, ace:true};
const legacyBand = 'CalfGear_Ace_ThinBand_White';
const band = 'GearKneeBrace_Ace_ThinCalfBand_White';
const strings = 'Waist_Ace_LongPantsStrings';
const socks = 'Gear_Socks_Ace_VeryHighScrunched';
const bandConflict = 'A legacy Thin Calf Band already occupies this leg';
const element = (slotType,itemAssetName) => ({slotType,itemAssetName});
const outfit = (...loadoutElements) => ({loadoutType:'PlayerOnField',loadoutElements});
const at = (outfit,slot) => outfit.loadoutElements.find(e => e.slotType === slot)?.itemAssetName;
const kit = {
  calfSleeves:'GearLegBase_Ace_CalfSleeves_Primary',
  thinCalfBands:band,
  veryHighScrunchedSocks:socks,
  longPantsStrings:strings,
  detachedWristBands:'GearWrist_Ace_WristBandDetached_TeamColor'
};

test('AEA 1.71 gear has exact Mapper slots, mod requirements, labels and color families', () => {
  assert.equal(ACE_171_ITEMS.length, 15);
  const installed = mapperCatalog(mods);
  const stock = mapperCatalog({confirmed:true,unlocked:true});
  for (const item of ACE_171_ITEMS) {
    const available = installed.groups.some(group => group.asset === item.itemName);
    assert.equal(available, item.itemName !== legacyBand);
    for (const slot of item.slots) {
      const id = 'catalog:' + slot + ':' + item.itemName;
      const row = installed.items.find(choice => choice.id === id);
      assert.equal(row?.name, item.displayName);
      assert.deepEqual(row.colors, item.themeColors ?? []);
      assert.equal(stock.items.some(choice => choice.id === id), false);
      assert.deepEqual(sources.presetRequirements('equipment-mapper', {
        values:{'mapper-rules':JSON.stringify([{replacementId:id}])}
      }), {unlocked:true,ace:true});
    }
    if (!item.colorFamily) continue;
    for (const color of ['white','black','primary','secondary']) {
      assert.equal(equipmentColorVariant(item.itemName,color,ace),
        ACE_171_ITEMS.find(target => target.colorFamily === item.colorFamily && target.themeColors[0] === color)?.itemName);
      assert.equal(equipmentColorVariant(item.itemName,color,{usingUnlockedMod:true}), null);
    }
  }
  const longStrings = installed.items.find(choice => choice.asset === strings);
  assert.deepEqual(longStrings.context,{WaistWearOverride:null});
  assert.ok(installed.items.find(choice => choice.asset === legacyBand).assignmentIssue);
  assert.throws(() => sources.previewOptions('equipment-mapper',{
    rules:[{replacementId:'catalog:WaistWear:' + strings}]
  },{unlocked:true,ace:false}), /v1\.71/);
});

test('all new AEA rolls start at 0 and require an explicit chance in Quickstart and Randomizer', () => {
  const randomizer = normalizeModPools(undefined,10,ace);
  const quickstart = quickstartSettings({unlocked:true,ace:true}).randomizer.modPools;
  for (const id of Object.keys(ACE_171_POOL_LABELS)) {
    for (const pools of [randomizer,quickstart]) assert.equal(pools.ace[id].chance,0);
    assert.equal(normalizeModPools().ace[id],undefined);
  }
  const base = { usingUnlockedMod:true, usingAceEquipmentMod:true };
  const cutoff = element('OuterPants','GearPants_Cutoff');
  const selected = Object.fromEntries(Object.entries(kit).map(([id,asset]) => [id,{chance:100,items:[asset]}]));
  const target = {position:'WR',branding:'Nike',overall:90};
  const starting = outfit(cutoff,element('InnerSocks','Gear_Socks_Mid'));
  applyModdedRandomizerEquipment([starting],target,()=>0,0,undefined,base);
  assert.ok(starting.loadoutElements.every(e => !Object.values(kit).includes(e.itemAssetName)));
  for (const options of [
    { ...base, modPools:normalizeModPools({ace:selected},0,ace) },
    quickstartSettings({unlocked:true,ace:true,poolOverrides:{ace:selected}}).randomizer
  ]) {
    const loadout = outfit(cutoff,element('InnerSocks','Gear_Socks_Mid'),element('WaistWearOverride','HandwarmerStyle_Back'));
    const result = applyModdedRandomizerEquipment([loadout],target,()=>0.5,0,undefined,options);
    assert.equal(at(loadout,'WaistWearOverride'),undefined);
    for (const [id,asset] of Object.entries(kit)) {
      assert.ok(result.ace.some(change => change.newItem === asset), id);
      const gear = equipmentItem(asset);
      assert.equal(gear.slots.filter(slot => at(loadout,slot) === asset).length,1,id);
    }
  }
});

test('calf bands keep their side and coexist with cutoffs while knee braces still get cleared', () => {
  const cutoff = element('OuterPants','GearPants_AceCutoff');
  const oldBand = element('LeftCalfWear',legacyBand);
  const kneeBrace = element('RightKneeBrace','GearKneeBrace_Standard');
  const newBand = element('LeftKneeBrace',band);
  assert.equal(generatedItemConflict([cutoff],equipmentItem(band),['LeftKneeBrace'],'WR',ace),null);
  assert.equal(generatedItemConflict([cutoff,oldBand],equipmentItem(band),['LeftKneeBrace'],'WR',ace),bandConflict);
  assert.equal(generatedItemConflict([cutoff,oldBand],equipmentItem(band),['RightKneeBrace'],'WR',ace),null);
  assert.match(generatedItemConflict([cutoff],equipmentItem(kneeBrace.itemAssetName),['RightKneeBrace'],'WR',ace),/Knee braces/);
  assert.deepEqual(removeCutoffKneeBraces([cutoff,newBand,kneeBrace]).map(change=>change.slot),['RightKneeBrace']);
  assert.equal(newBand.itemAssetName,band);
  assert.equal(kneeBrace.itemAssetName,'GearKneeBrace_None');
});

test('new pants strings do not roll onto a handwarmer or its waist override', () => {
  const options = {...ace,modPools:normalizeModPools({ace:{longPantsStrings:{chance:100,items:[strings]}}},10,ace)};
  const target = {position:'QB',branding:'Nike',overall:90};
  const player = outfit(element('WaistWear','Handwarmer_Standard'),
    element('WaistWearOverride','HandwarmerStyle_Back'));
  applyModdedRandomizerEquipment([player],target,()=>0,0,undefined,options);
  assert.equal(at(player,'WaistWear'),'Handwarmer_Standard');
  assert.equal(at(player,'WaistWearOverride'),'HandwarmerStyle_Back');
});


test('recolor keeps calf sleeves and detached wrist bands in the verified color families', () => {
  const stock = [
    element('InnerPants', 'GearLegBase_Ace_CalfSleeves_Black'),
    element('LeftKneeBrace', 'GearKneeBrace_Ace_ThinCalfBand_Black'),
    element('RightWristWear', 'GearWrist_Ace_WristBandDetached_Black')
  ];
  const main = outfit(...structuredClone(stock));
  createAccessoryThemeRecolorer(ace)([main],'white','black',{},()=>0);
  assert.equal(at(main,'InnerPants'),'GearLegBase_Ace_CalfSleeves_White');
  assert.equal(at(main,'LeftKneeBrace'),band);
  assert.equal(at(main,'RightWristWear'),'GearWrist_Ace_WristBandDetached_White');

  const accented = outfit(...structuredClone(stock));
  const recolor = createAccessoryThemeRecolorer({...ace,secondaryAccessoryTheme:{enabled:true,chance:100,groups:['legs','wrist']}});
  recolor([accented],'white','black',{},()=>0.99,undefined,undefined,{white:50,primary:50,secondary:0,black:0});
  assert.equal(at(accented,'InnerPants'),'GearLegBase_Ace_CalfSleeves_Primary');
  assert.equal(at(accented,'RightWristWear'),'GearWrist_Ace_WristBandDetached_TeamColor');
  assert.equal(at(accented,'LeftKneeBrace'),band);
});
