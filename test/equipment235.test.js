import test from 'node:test';
import assert from 'node:assert/strict';
import {rollUnlockedMouthpiece} from '../src/main/tools/equipment/core/globalFixes.js';
import {ACE_235_ITEMS,ACE_235_POOLS} from '../src/main/tools/equipment/aceInventory.js';
import {SPECTER_ITEMS} from '../src/main/tools/equipment/specterInventory.js';
import {equipmentItem,UNLOCKED_POOLS} from '../src/main/tools/equipment/catalog.js';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';
import {normalizeEquipmentOptions} from '../src/main/tools/equipment/runner.js';
import {quickstartSettings} from '../src/main/tools/equipmentQuickstart/runner.js';
const active={usingUnlockedMod:true,usingAceEquipmentMod:true,usingSpecterMod:true};
const mods={ace:true,unlocked:true,specter:true,specterPool:true,confirmed:true};
import {applyModdedRandomizerEquipment} from '../src/main/tools/equipment/core/patcher.js';
import {modPoolDefinitions} from '../src/main/tools/equipment/core/modPools.js';
function roll(asset,position='LT',extra=[]){
 const defs=modPoolDefinitions(active);
 const modPools=Object.fromEntries(['ace','unlocked','specter'].map(source=>[source,Object.fromEntries(defs[source].map(group=>[group.id,group.items.some(i=>i.itemName===asset)?{chance:100,items:[asset]}:{chance:0,items:[]}]))]));
 const loadout={loadoutType:'PlayerOnField',loadoutElements:[{slotType:'HeadWear',itemAssetName:'GearHelmet_Speed_Flex'},...extra]};
 applyModdedRandomizerEquipment([loadout],{position,branding:'Nike'},()=>0,0,undefined,{...active,modPools});
 return loadout.loadoutElements.some(e=>e.itemAssetName===asset)
}
test('catalog sources and approved automatic rates',()=>{
 const lib=mapperCatalog(mods),stock=mapperCatalog({confirmed:true,unlocked:true});
 assert.equal(ACE_235_ITEMS.length,54);
 for(const item of [...ACE_235_ITEMS,...SPECTER_ITEMS.slice(0,12)]){
   for(const slot of item.slots)assert.ok(lib.items.some(i=>i.asset===item.itemName&&i.slot===slot&&i.copyable!==false),item.itemName);
   assert.ok(!stock.items.some(i=>i.asset===item.itemName));
 }
 for(const p of [quickstartSettings(mods).randomizer,normalizeEquipmentOptions(active,true)]){
   assert.equal(p.modPools.specter.curry.chance,0.5);
   for(const [k,def] of Object.entries(ACE_235_POOLS))assert.equal(p.modPools.ace[k].chance,def.defaultChance);
 }
 assert.equal(quickstartSettings({...mods,specterPool:false}).randomizer.modPools.specter.curry.chance,0);
});
test('QB-only Curry and line-only elbow supports respect outfit fit',()=>{
 for(const item of SPECTER_ITEMS.filter(i=>i.curry)){
   assert.ok(roll(item.itemName,'QB'));
   assert.ok(!roll(item.itemName,'WR'));
 }
 for(const item of ACE_235_ITEMS.filter(i=>i.poolCategory)){
   const k=item.itemName;
   assert.ok(roll(k,item.poolCategory==='logoElbowTee'?'WR':'LT'),k);
   if(!k.startsWith('ElbowGear'))continue;
   assert.equal(roll(k,'WR'),item.poolCategory==='teamBrandDoubleBands');
   assert.ok(roll(k,'DT'));
   for(const [asset,allowed] of [['G_CompressionT_Crew_LongSleeve_NikeHQ_B_GLD',false],['G_CompressionT_Crew_ShortSleeve_Basic_WHI',true],['GearArmSleeve_Ace_TeamShooter_Black',false],['GearArmSleeve_Ace_Shortest_Black',true]]){
    const slots=asset.startsWith('G_')?['InnerShirt']:['LeftArmWear','RightArmWear'];
    assert.equal(roll(k,'LT',slots.map(slotType=>({slotType,itemAssetName:asset}))),allowed,k+' '+asset);
   }
 }
});
test('OL rolls only use the eight non-hanging styles and skip masks',()=>{
 const pool=[...UNLOCKED_POOLS.standardPacifiers,...UNLOCKED_POOLS.mouthguards];
 const seen=new Set();
 for(let n=0;n<100;n++){
   let index=0;
   const result=rollUnlockedMouthpiece('OL',()=>((n*(++index===1?1:7))%100)/100,true,100);
   seen.add(result.item.itemName);
 }
 assert.deepEqual(seen,new Set(pool.map(i=>i.itemName)));
 assert.equal(rollUnlockedMouthpiece('OL',()=>0,true,100,true).item,null);
});
test('Randomizer OL uses the configured pool chance with non-hanging substitutes',()=>{
 const allowed=[...UNLOCKED_POOLS.standardPacifiers,...UNLOCKED_POOLS.mouthguards].map(i=>i.itemName);
 for(const position of ['LT','LG','C','RG','RT'])for(const chance of [0,100]){
  const options=normalizeEquipmentOptions({usingUnlockedMod:true,modPools:{unlocked:{mouthpieces:{chance}}}},true);
  const loadout={loadoutType:'PlayerOnField',loadoutElements:[]};
  applyModdedRandomizerEquipment([loadout],{position,branding:'Nike'},()=>0.55,0,undefined,options);
  const mouth=loadout.loadoutElements.find(e=>e.slotType==='MouthWear');
  if(chance)assert.ok(allowed.includes(mouth?.itemAssetName),position);
  else assert.equal(mouth,undefined);
 }
});

import {generatedItemConflict} from '../src/main/tools/equipment/core/generatedCompatibility.js';
import {enforceArmSleeveCompatibility} from '../src/main/tools/equipment/core/compatibility.js';
test('both Jamo lengths and Elbow Tees reject either sleeve in either roll order, without blocking tape',()=>{
 const sleeves=['GearArmSleeve_Ace_TeamShooter_Black','GearArmSleeve_Ace_Shortest_Black'];
 const shirts=['WHI','BLA','PRI','SEC'].map(c=>'G_CompressionT_Crew_ShortSleeve_BasicJ_'+c)
   .concat(ACE_235_ITEMS.filter(i=>['logoElbowTee','shortJamoSleeves'].includes(i.poolCategory)).map(i=>i.itemName));
 assert.equal(shirts.length,12);
 for(const asset of shirts){
  const shirt={slotType:'InnerShirt',itemAssetName:asset};
  for(const side of ['Left','Right'])for(const sleeve of sleeves){
   const arm={slotType:side+'ArmWear',itemAssetName:sleeve};
   assert.match(generatedItemConflict([arm],equipmentItem(asset),['InnerShirt'],'WR',active),/Jamo/);
   assert.match(generatedItemConflict([shirt],equipmentItem(sleeve),[arm.slotType],'WR',active),/Jamo/);
   const outfit=[{...shirt},{...arm}];
   enforceArmSleeveCompatibility(outfit,active);
   assert.equal(outfit.find(e=>e.slotType===arm.slotType).itemAssetName,'ArmSleeve_None');
  }
  const tape={slotType:'LeftArmWear',itemAssetName:'GearArmSleeve_Quarter_armTape_normal_Black'};
  assert.equal(generatedItemConflict([tape],equipmentItem(asset),['InnerShirt'],'WR',active),null);
 }
});
test('all Elbow Tee colors are restricted to WR and defensive backs',()=>{
 for(const i of ACE_235_ITEMS.filter(i=>i.poolCategory==='logoElbowTee')){
  for(const p of ['WR','CB','FS','SS','DB'])assert.ok(roll(i.itemName,p),p);
  for(const p of ['QB','TE','HB','LB','LT','DT','K','P'])assert.ok(!roll(i.itemName,p),p);
 }
});
