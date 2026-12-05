import test from 'node:test';
import assert from 'node:assert/strict';
import sources from '../src/shared/installedEquipmentSources.cjs';
import { ACE_171_ITEMS, ACE_180_DISPLAY_NAMES, ACE_TATTOOS } from '../src/main/tools/equipment/aceInventory.js';
import { equipmentColorVariant, equipmentItem } from '../src/main/tools/equipment/catalog.js';
import { canGenerateEquipment, createGeneratedEquipmentState, enforceGeneratedEquipmentCompatibility, generatedItemConflict, recordGeneratedEquipment } from '../src/main/tools/equipment/core/generatedCompatibility.js';
import { createAccessoryThemeRecolorer } from '../src/main/tools/equipment/core/secondaryAccessoryTheme.js';
import { modPoolDefinitions, normalizeModPools } from '../src/main/tools/equipment/core/modPools.js';
import { applyModdedRandomizerEquipment, mulberry32 } from '../src/main/tools/equipment/core/patcher.js';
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
      assert.equal(row?.name, ACE_180_DISPLAY_NAMES[item.itemName.toLowerCase()] ?? item.displayName);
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
  },{unlocked:true,ace:false}), /v1\.80/);
});

const target = {position:'WR', branding:'Nike', overall:90};
const rolled = (id, chance = 100) => ({chance, items:[kit[id]]});
const disabledAce = Object.fromEntries(modPoolDefinitions(ace).ace.map(({id}) => [id,{chance:0}]));
const pools = choices => normalizeModPools({_version:2, ace:{...disabledAce,...choices}, unlocked:{}},0,ace);
const run = (loadouts, choices, random = () => 0.5) =>
  applyModdedRandomizerEquipment(loadouts,target,random,0,undefined,{...ace,modPools:pools(choices)});

test('Quickstart and Randomizer share the approved defaults and preserve saved rates', () => {
  const expected = {calfSleeves:2,thinCalfBands:2,veryHighScrunchedSocks:1,longPantsStrings:1,detachedWristBands:3};
  for (const [id,chance] of Object.entries(expected)) {
    assert.equal(normalizeModPools(undefined,10,ace).ace[id].chance,chance,id);
    assert.equal(quickstartSettings({unlocked:true,ace:true}).randomizer.modPools.ace[id].chance,chance,id);
    assert.equal(normalizeModPools().ace[id],undefined);
  }
  const selected = {calfSleeves:rolled('calfSleeves',0), thinCalfBands:rolled('thinCalfBands',17)};
  const randomizer = normalizeModPools({ace:selected},10,ace);
  const quickstart = quickstartSettings({unlocked:true,ace:true,poolOverrides:{ace:selected}}).randomizer.modPools;
  for (const settings of [randomizer,quickstart]) {
    assert.deepEqual(settings.ace.calfSleeves,selected.calfSleeves);
    assert.deepEqual(settings.ace.thinCalfBands,selected.thinCalfBands);
    assert.equal(settings.ace.longPantsStrings.chance,1);
  }
});

test('each new pool works at its verified slot through both tools', () => {
  for (const [id,asset] of Object.entries(kit)) {
    const selected = {[id]:rolled(id)};
    for (const options of [
      { ...ace, modPools:pools(selected) },
      quickstartSettings({unlocked:true,ace:true,poolOverrides:{ace:selected}}).randomizer
    ]) {
      const loadout = outfit(element('OuterPants','GearPants_Cutoff'),
        element('InnerSocks','Gear_Socks_Mid'),element('WaistWearOverride','HandwarmerStyle_Back'));
      const result = applyModdedRandomizerEquipment([loadout],target,()=>0.5,0,undefined,options);
      assert.ok(result.ace.some(change => change.newItem === asset),id);
      assert.equal(equipmentItem(asset).slots.filter(slot => at(loadout,slot) === asset).length,1,id);
      assert.equal(at(loadout,'WaistWearOverride'),id === 'longPantsStrings' ? undefined : 'HandwarmerStyle_Back');
    }
  }
});

test('calf pools skip stock, Unlocked, AEA and modded tall socks without editing the worn socks', () => {
  for (const [slot,id] of [
    ['InnerSocks','Gear_Socks_High'],['InnerSocks','Socks_High'],
    ['InnerSocks',socks.toLowerCase()],['InnerSocks','Mod_Socks_VeryHigh_Ribbed'],
    ['InnerSocks','Mod_Socks_High_2'],['assetName',socks]
  ]) {
    const original = outfit({...element(slot,id),material:'unchanged'});
    const loadout = structuredClone(original);
    run([loadout],{calfSleeves:rolled('calfSleeves'),thinCalfBands:rolled('thinCalfBands')});
    assert.deepEqual(loadout,original,id);
  }
  const mixed = [outfit(element('InnerSocks','Gear_Socks_Low')),outfit(element('InnerSocks',socks))];
  const original = structuredClone(mixed);
  run(mixed,{calfSleeves:rolled('calfSleeves'),thinCalfBands:rolled('thinCalfBands')});
  assert.deepEqual(mixed,original);
});

test('thin bands skip occupied leg layers and neither calf pool bypasses the donor fit with a lower sock roll', () => {
  const thin = {thinCalfBands:rolled('thinCalfBands')};
  for (const layer of ['GearLegBase_Socks_Under_Both_White2',kit.calfSleeves,'Custom_LegLayer_Unclassified']) {
    const original = outfit(element('InnerSocks','Gear_Socks_Low'),element('InnerPants',layer));
    const loadout = structuredClone(original);
    run([loadout],thin);
    assert.deepEqual(loadout,original,layer);
  }
  const empty = outfit(element('InnerSocks','Gear_Socks_Low'),element('InnerPants','BottomBase_None'));
  assert.ok(run([empty],thin).ace.some(change=>change.newItem===band));
  const high = outfit(element('InnerSocks','Gear_Socks_High'));
  const result = run([high],{...thin,calfSleeves:rolled('calfSleeves'),lowLogoSocks:{chance:100}});
  assert.ok(result.ace.some(change=>change.category==='Low Socks with Logo Sweatbands'));
  assert.ok(result.ace.every(change=>change.newItem!==band && change.newItem!==kit.calfSleeves));
});

test('later sock and leg layer rolls cannot conflict with earlier AEA calf gear', () => {
  for (const id of ['calfSleeves','thinCalfBands']) {
    const outfitWithSocks = outfit(element('InnerSocks','Gear_Socks_Mid'));
    const result = run([outfitWithSocks],{[id]:rolled(id),veryHighScrunchedSocks:rolled('veryHighScrunchedSocks')});
    assert.ok(result.ace.some(change=>change.newItem===kit[id]));
    assert.equal(at(outfitWithSocks,'InnerSocks'),'Gear_Socks_Mid',id);
    assert.ok(result.ace.every(change=>change.newItem!==socks));
  }

  const unlocked = modPoolDefinitions(ace).unlocked;
  const leg = unlocked.find(pool=>pool.id==='legSleeves').items[0].itemName;
  const options = {...ace,modPools:normalizeModPools({ace:{...disabledAce,thinCalfBands:rolled('thinCalfBands')},
    unlocked:{legSleeves:{chance:100,items:[leg]},socks:{chance:100,items:['Socks_High']}}},0,ace)};
  const winners = new Set();
  for (let seed=1; seed<=50; seed++) {
    const loadouts = [outfit(element('InnerPants','BottomBase_None'),element('InnerSocks','Gear_Socks_Low'))];
    const state = createGeneratedEquipmentState(loadouts);
    const result = applyModdedRandomizerEquipment(loadouts,target,mulberry32(seed),0,state,options);
    const calfBand = result.ace.some(change=>change.newItem===band);
    const competingGear = result.unlocked.some(change=>change.newItem===leg || change.newItem==='Socks_High');
    assert.notEqual(calfBand,competingGear);
    assert.deepEqual(enforceGeneratedEquipmentCompatibility(loadouts,state,target.position),[]);
    winners.add(calfBand?'AEA':'Unlocked');
  }
  assert.equal(winners.size,2);
});

test('final validation restores only new gear and retains historical calf combinations', () => {
  const loadouts = [outfit(element('InnerPants','BottomBase_None'),element('InnerSocks','Gear_Socks_Low'))];
  const state = createGeneratedEquipmentState(loadouts);
  loadouts[0].loadoutElements[0].itemAssetName=kit.calfSleeves;
  loadouts[0].loadoutElements[1].itemAssetName=socks;
  recordGeneratedEquipment(state,['InnerPants'],kit.calfSleeves);
  assert.equal(enforceGeneratedEquipmentCompatibility(loadouts,state,target.position).length,1);
  assert.equal(at(loadouts[0],'InnerPants'),'BottomBase_None');
  assert.equal(at(loadouts[0],'InnerSocks'),socks);
  const old = outfit(element('InnerPants',kit.calfSleeves),element('LeftKneeBrace',band),element('InnerSocks',socks));
  const generated = createGeneratedEquipmentState([old]);
  recordGeneratedEquipment(generated,['InnerSocks'],socks);
  assert.deepEqual(enforceGeneratedEquipmentCompatibility([old],generated,target.position),[]);
  assert.deepEqual(old,generated.before[0]);
});

test('stock and AEA fit and tattoo protections still apply to the new pools', () => {
  const legTattoo = ACE_TATTOOS.find(item=>item.tattoo==='leg').itemName;
  const legacy = outfit(element('InnerSocks',legTattoo));
  const tape = rolled('detachedWristBands');
  const detached = equipmentItem(tape.items[0]);
  const longSleeve = outfit(element('InnerShirt','G_CompressionT_Crew_LongSleeve_NikeHQ_B_GLD'));
  assert.equal(canGenerateEquipment([longSleeve],detached,['RightWristWear'],'WR',ace),false);
  run([legacy],{veryHighScrunchedSocks:rolled('veryHighScrunchedSocks')});
  assert.equal(at(legacy,'InnerSocks'),legTattoo);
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
