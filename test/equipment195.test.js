import test from 'node:test';
import assert from 'node:assert/strict';
import sources from '../src/shared/installedEquipmentSources.cjs';
import {ACE_195_ITEMS} from '../src/main/tools/equipment/aceInventory.js';
import {equipmentColorVariant} from '../src/main/tools/equipment/catalog.js';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';
import {cleanupOrigin} from '../src/main/tools/equipment/selectiveCleanup.js';
import {applyModdedRandomizerEquipment} from '../src/main/tools/equipment/core/patcher.js';
import {modPoolDefinitions} from '../src/main/tools/equipment/core/modPools.js';
import {recolorPlayerAccessories} from '../src/main/tools/equipment/core/recolor.js';
import {normalizeEquipmentOptions} from '../src/main/tools/equipment/runner.js';
import {quickstartSettings} from '../src/main/tools/equipmentQuickstart/runner.js';
import {realTattooPlayer} from '../src/main/tools/equipment/realTattooProtection.js';
import tattoos from '../src/main/data/realCfbPlayerTattoos.json' with {type:'json'};

const active={usingAceEquipmentMod:true,usingUnlockedMod:true};
const mods={ace:true,unlocked:true};
test('28.1 source labels and v25 tattoo protection include the leg-only player',()=>{
  assert.deepEqual(sources.sources.filter(s=>s.key!=='specter').map(s=>s.name+' '+s.version),
    ['Unlocked v1.01+','Ace Equipment Additions v2.35+','Real CFB Player Tattoos v25+']);
  assert.equal(tattoos.version,25);
  assert.equal(new Set(tattoos.assets).size,100);
  assert.ok(realTattooPlayer({PLYR_ASSETNAME:'LibmanMyles_34438'}));
});

test('all eight new menu assets are specific to Ace and recognized for selective cleanup',()=>{
  const on=mapperCatalog({confirmed:true,...mods}),off=mapperCatalog({confirmed:true,unlocked:true});
  assert.equal(ACE_195_ITEMS.length,8);
  for(const item of ACE_195_ITEMS){
    assert.equal(cleanupOrigin(item.itemName),'ace');
    assert.ok(!off.items.some(row=>row.asset===item.itemName));
    for(const slot of item.slots){
      const entry=on.items.find(row=>row.id==='catalog:'+slot+':'+item.itemName);
      assert.equal(entry?.name,item.displayName);
      assert.throws(()=>sources.previewOptions('equipment-mapper',{rules:[{replacementId:entry.id}]},{ace:false,unlocked:true}),/Equipment Additions v2\.35/);
    }
  }
});

test('new Ace pools roll once per family in Quickstart and Randomizer and preserve zero',()=>{
  const config={ace:{teamBrandSkullCaps:{chance:0},paisleyBandanas:{chance:0}}};
  for(const [pools,zero] of [
    [quickstartSettings(mods).randomizer.modPools,quickstartSettings({...mods,poolOverrides:config}).randomizer.modPools],
    [normalizeEquipmentOptions(active,true).modPools,normalizeEquipmentOptions({...active,modPools:config},true).modPools]
  ]){
    for(const [key,rate,count] of [['teamBrandSkullCaps',2,2],['paisleyBandanas',1,4]]){
      assert.equal(pools.ace[key].chance,rate);
      assert.equal(pools.ace[key].items.length,count);
      assert.equal(zero.ace[key].chance,0);
    }
    assert.ok(!pools.ace.largeGloveTape);
  }
  const defs=modPoolDefinitions(active);
  for(const item of ACE_195_ITEMS.filter(i=>i.poolCategory)){
    const modPools=Object.fromEntries(['ace','unlocked'].map(source=>[source,Object.fromEntries(defs[source].map(
      group=>[group.id,group.id===item.poolCategory?{chance:100,items:[item.itemName]}:{chance:0,items:[]}]
    ))]));
    for(const occupied of [true,false]){
      const gear=[{slotType:'HeadWear',itemAssetName:'GearHelmet_Speed_Flex'}];
      if(occupied)gear.push({slotType:'FaceWear',itemAssetName:'FaceGear_Ace_SkullCap_White'});
      const loadout={loadoutType:'PlayerOnField',loadoutElements:gear};
      applyModdedRandomizerEquipment([loadout],{position:'WR',branding:'Nike'},()=>0,0,undefined,{...active,modPools});
      assert.equal(loadout.loadoutElements.find(el=>el.slotType==='FaceWear')?.itemAssetName,
        occupied?'FaceGear_Ace_SkullCap_White':item.itemName);
      assert.ok(!loadout.loadoutElements.some(el=>el.slotType==='NeckWear' && el.itemAssetName===item.itemName));
    }
  }
});

test('Glove Taped Large uses dedicated tape color through repeat recolors, gated to Ace',()=>{
  const stem='GearWrist_gloveTapedLarge_';
  for(const side of ['Left','Right']){
    const slotType=side+'WristWear',entry={slotType,itemAssetName:stem+'White'};
    assert.equal(equipmentColorVariant(entry.itemAssetName,'primary',{usingUnlockedMod:true}),null);
    assert.equal(equipmentColorVariant(entry.itemAssetName,'secondary',{}),null);
    for(const [color,suffix] of [['primary','TeamColor'],['secondary','SecondaryColor'],['white','White'],['black','Black']]){
      recolorPlayerAccessories([{loadoutElements:[entry]}],'black',color,{},active);
      assert.deepEqual(entry,{slotType,itemAssetName:stem+suffix});
    }
  }
});
