import test from 'node:test';
import assert from 'node:assert/strict';
import {ACE_190_ITEMS, ACE_TATTOOS} from '../src/main/tools/equipment/aceInventory.js';
import {equipmentColorVariant, equipmentItem} from '../src/main/tools/equipment/catalog.js';
import {modPoolDefinitions, normalizeModPools} from '../src/main/tools/equipment/core/modPools.js';
import {applyModdedRandomizerEquipment} from '../src/main/tools/equipment/core/patcher.js';
import {quickstartSettings} from '../src/main/tools/equipmentQuickstart/runner.js';
import {normalizeEquipmentOptions} from '../src/main/tools/equipment/runner.js';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';
import {cleanModOutfit, cleanupOrigin, cleanupSources} from '../src/main/tools/equipment/selectiveCleanup.js';
import {facemaskAllowedForPositions, OAKLEY_CLEAR_VISOR} from '../src/main/tools/equipment/core/helmets.js';

const ace = {usingAceEquipmentMod:true, usingUnlockedMod:true};
const options = {unlocked:true,ace:true};
const gear = (slotType,itemAssetName) => ({slotType,itemAssetName});
const field = (...loadoutElements) => ({loadoutType:'PlayerOnField',loadoutElements});
const outfit = (...items) => ({loadouts:[field(...items)]});
const player = {position:'WR',branding:'Nike'};
const speed = 'GearHelmet_Speed_Flex';
const modHelmet = gear('HeadWear',speed+'_Oakley');
const baseMask = gear('FaceMask','GearFaceMask_Speedflex2Bar');
const cleanup = (data, sources=['specter'], extra={}) => cleanModOutfit(data,new Set(sources),{...player,...extra});

test('all nine AEA 1.90 entries require the mod, have a verified slot and can roll individually',()=>{
  const active = mapperCatalog({confirmed:true,...options});
  const inactive = mapperCatalog({confirmed:true,unlocked:true});
  assert.equal(ACE_190_ITEMS.length,9);
  for (const item of ACE_190_ITEMS) {
    const id = item.itemName;
    for (const slot of equipmentItem(id).slots) {
      const matches = row=>row.id==='catalog:'+slot+':'+id;
      assert.equal(active.items.find(matches)?.name,item.displayName,id);
      assert.ok(!inactive.items.some(matches),id);
    }
    const result = rollItem(item,100,0);
    assert.ok(result.loadoutElements.some(el=>el.itemAssetName===id && item.slots.includes(el.slotType)),id);
    assert.equal(cleanupOrigin(id),'ace');
  }
  assert.equal(equipmentColorVariant('GearArmSleeve_Ace_Relaxed_White','primary',ace),'GearArmSleeve_Ace_Relaxed_TeamColor');
});

function rollItem(item, chance, random, ...extras) {
  const definitions = modPoolDefinitions(ace);
  const modPools = Object.fromEntries(['ace','unlocked'].map(origin=>[origin,
    Object.fromEntries(definitions[origin].map(category=>[category.id, category.id===item.poolCategory
      ? {chance,items:[item.itemName]} : {chance:0,items:[]}]))]));
  const result = field(gear('HeadWear',speed),...extras);
  applyModdedRandomizerEquipment([result],player,()=>random,0,undefined,{...ace,modPools});
  return result;
}

test('one roll per family in both tools, including the 0.1% Rec Specs boundary and saved zero',()=>{
  const defaults = {oversizedSleeves:2,challengerSpecs:0.1,restrepoCross:1,compactPads:1,battleSkullCaps:2};
  for (const pools of [quickstartSettings(options).randomizer.modPools, normalizeEquipmentOptions(ace,true).modPools]) {
    const saved = normalizeModPools(JSON.parse(JSON.stringify(pools)),10,ace);
    for (const [category,rate] of Object.entries(defaults)) {
      assert.equal(saved.ace[category].chance,rate);
      assert.equal(saved.ace[category].items.length,ACE_190_ITEMS.filter(i=>i.poolCategory===category).length);
    }
  }
  for (const chance of [0,0.1,0.7,100]) {
    const custom = {ace:{challengerSpecs:{chance}}};
    assert.equal(quickstartSettings({...options,poolOverrides:custom}).randomizer.modPools.ace.challengerSpecs.chance,chance);
    assert.equal(normalizeEquipmentOptions({...ace,modPools:custom},true).modPools.ace.challengerSpecs.chance,chance);
  }
  assert.throws(()=>normalizeModPools({ace:{challengerSpecs:{chance:0.11}}},10,ace),/tenths/);
  const specs = ACE_190_ITEMS.find(item=>item.poolCategory==='challengerSpecs');
  const visor = (...args)=>rollItem(specs,...args).loadoutElements.find(el=>el.slotType==='Visor')?.itemAssetName;
  assert.equal(visor(0.1,0.00099),specs.itemName);
  assert.equal(visor(0.1,0.001),undefined);
  assert.equal(visor(0,0),undefined);
  assert.equal(visor(100,0,gear('Visor',OAKLEY_CLEAR_VISOR)),OAKLEY_CLEAR_VISOR);
});

test('cleanup is opt-in and scoped to exact save IDs, including case-sensitive Oakley mirrors',()=>{
  assert.equal(cleanupSources({}),null);
  for (const cleanupSourcesValue of [[],null,'ace',['other'],['specter','toString']])
    assert.throws(()=>cleanupSources({cleanupSources:cleanupSourcesValue}),/Select at least/);
  const lower = gear('Visor','GearVisor_visorOakley_mirror');
  const upper = gear('Visor','GearVisor_visorOakley_Mirror');
  const pads = gear('Shoulderpads','Ace_Compact_Pads');
  const other = gear('LeftArmWear','Unknown_Item');
  const original = outfit(lower,pads,other);
  const clone = structuredClone(original);
  const result = cleanup(original);
  assert.deepEqual(original,clone);
  assert.deepEqual(result.after,outfit(pads,other));
  assert.deepEqual(cleanup(result.after),{});
  assert.deepEqual(cleanup(outfit(upper)),{});
  assert.deepEqual(cleanup(outfit(upper),['unlocked']).after,outfit());
  assert.deepEqual(cleanup(original,['ace']).after,outfit(lower,gear('Shoulderpads','Medium_Pads'),other));
  assert.match(cleanup(outfit(lower,upper)).reason,/repeated/);
});

test('Unlocked face paint is removable only in FacePaint and retired AEA assets stay subject to protection',()=>{
  const paint = gear('FacePaint','FaceMarks_NoseTape_C7');
  const ink = gear('RightArmTattoo','ArmTattoo_Ace_Originals_Blackwater_Right');
  const stock = gear('LeftWristWear','SomeOtherAsset');
  const data = outfit(paint,ink,stock);
  assert.deepEqual(cleanup(data,['unlocked']).after,outfit(ink,stock));
  assert.deepEqual(cleanup(data,['ace','unlocked'],{tattoosProtected:true}).after,outfit(ink,stock));
  assert.deepEqual(cleanup(data,['ace','unlocked']).after,outfit(stock));
  assert.match(cleanup(outfit(gear('FaceWear',paint.itemAssetName)),['unlocked']).reason,/Unverified/);
});

test('Specter cleanup preserves compatible masks and previews a verified paired fix only when needed',()=>{
  assert.deepEqual(cleanup(outfit(modHelmet,baseMask)).after,outfit(gear('HeadWear',speed),baseMask));
  const data = outfit(modHelmet,gear('FaceMask','GearFaceMask_AxiomRobotJagged'));
  const result = cleanup(data);
  assert.match(result.method,/Facemask changed/);
  const [helmet,mask] = result.after.loadouts[0].loadoutElements;
  assert.equal(helmet.itemAssetName,speed);
  assert.ok(facemaskAllowedForPositions(mask.itemAssetName,speed,['WR']));
  assert.match(cleanup(data,['specter'],{position:null}).reason,/position/);
  assert.match(cleanup(outfit(modHelmet,gear('FaceMask','Unknown_Mask'))).reason,/pairing/);
  const axiom = cleanup(outfit(gear('HeadWear','GearHelmet_Axiom'),gear('FaceMask','GearFaceMask_AxiomVenom'),gear('Visor','GearVisor_visorSpectrum')));
  assert.equal(axiom.after.loadouts[0].loadoutElements[2].itemAssetName,OAKLEY_CLEAR_VISOR);
});

test('protected tattoos survive cleanup even when other AEA gear on the same player is removed',()=>{
  const ink = gear(ACE_TATTOOS[0].slots[0],ACE_TATTOOS[0].itemName);
  const before = outfit(gear('Visor','GearVisor_Ace_ChallengerXL'));
  before.loadouts.push({loadoutCategory:'Base',loadoutElements:[ink]});
  const kept = cleanup(before,['ace'],{tattoosProtected:true});
  assert.deepEqual(kept.after.loadouts[1],before.loadouts[1]);
  assert.equal(kept.after.loadouts[0].loadoutElements.length,0);
  assert.equal(cleanup(before,['ace']).after.loadouts[1].loadoutElements.length,0);
});
