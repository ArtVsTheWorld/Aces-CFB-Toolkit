import test from 'node:test';
import assert from 'node:assert/strict';
import {ACE_QA_ITEMS,ACE_QA_LEGACY_NECKLACES} from '../src/main/tools/equipment/aceInventory.js';
import {equipmentItem,equipmentColorVariant} from '../src/main/tools/equipment/catalog.js';
import {modPoolDefinitions,normalizeModPools} from '../src/main/tools/equipment/core/modPools.js';
import {applyModdedRandomizerEquipment} from '../src/main/tools/equipment/core/patcher.js';
import {generatedItemConflict,QA_NECKLACE_CONFLICT} from '../src/main/tools/equipment/core/generatedCompatibility.js';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';
import {buildMapperPreview} from '../src/main/tools/equipmentMapper/core.js';
import {removalCatalog} from '../src/main/tools/equipment/core/removal.js';
import {quickstartSettings} from '../src/main/tools/equipmentQuickstart/runner.js';
import sources from '../src/shared/installedEquipmentSources.cjs';

const mod={unlocked:true,ace:true};
const context={installedSources:mod,usingAceEquipmentMod:true,usingUnlockedMod:true};
const newChain='GearNeckpad_Ace_NP_diamondtennis',oldChain='GearNeckpad_OriginalDiamondTennis';
const pads='Ace_Low_Profile_Pads',paint='FaceMarks_Ace_castellanos',elbow='ElbowGear_Ace_FullLogo_Black';
const sourceId=slot=>`catalog:${slot}:${newChain}`;
const e=(slotType,itemAssetName)=>({slotType,itemAssetName});

test('one AEA v2.35+ source enables the full catalog and keeps Mapper IDs and menu names',()=>{
  assert.equal(ACE_QA_ITEMS.length,17);
  const old=mapperCatalog({confirmed:true,unlocked:true});
  const current=mapperCatalog({confirmed:true,...mod});
  for(const gear of ACE_QA_ITEMS)for(const slot of gear.slots){
    assert.equal(old.items.some(item=>item.asset===gear.itemName),false);
    const found=current.items.find(item=>item.id===`catalog:${slot}:${gear.itemName}`);
    assert.equal(found?.name,gear.displayName);
  }
  assert.equal(current.items.find(item=>item.asset===oldChain)?.legacy,true);
  assert.equal(current.groups.some(group=>group.asset===oldChain),false);
  const primaryElbow = 'ElbowGear_Ace_FullLogo_TeamColor';
  const primaryName = 'Full Elbow Sweat Band Team Logo Primary Color';
  assert.equal(equipmentColorVariant(elbow,'primary',context),primaryElbow);
  for (const slot of ['LeftElbowWear','RightElbowWear']) {
    assert.equal(current.items.find(item=>item.id==='catalog:'+slot+':'+primaryElbow)?.name,primaryName);
  }
  assert.ok(removalCatalog(context).some(item=>item.value===primaryElbow&&item.label.startsWith(primaryName)));
  assert.ok(removalCatalog(context).some(item=>item.value===newChain));
  assert.equal(removalCatalog({installedSources:{ace:false}}).some(item=>item.value===newChain),false);
  assert.throws(()=>sources.confirmSetup({unlocked:true,aceQa:true}),/Enable Ace/);
  assert.throws(()=>sources.previewOptions('equipment-mapper',{rules:[{replacementId:sourceId('Neckpad')}]},{ace:false,unlocked:true}),/Equipment Additions v2\.35/);
  assert.deepEqual(mapperCatalog({confirmed:true,...mod,aceQa:false}),current);
});

test('split AEA installations and preset requirements migrate to the unified source',()=>{
  const current=sources.confirmSetup(mod);
  assert.equal(Object.hasOwn(current,'aceQa'),false);
  assert.equal(sources.sources.find(source=>source.key==='ace').version,'v2.35+');
  assert.equal(sources.setupStatus({...mod,ace162Confirmed:true}).confirmed,false);
  assert.equal(sources.setupStatus({...mod,aceCatalogVersion:'1.71'}).needsAceConfirmation,true);
  assert.deepEqual(sources.setupStatus({...mod,aceCatalogVersion:'1.71'}).active,
    {...mod,specter:false,realTattoos:false});
  assert.equal(sources.setupStatus({...mod,aceCatalogVersion:'1.80'}).needsAceConfirmation,true);
  assert.equal(sources.setupStatus({...mod,aceCatalogVersion:'1.82'}).needsAceConfirmation,true);
  assert.equal(sources.setupStatus({...mod,aceCatalogVersion:'1.90'}).needsAceConfirmation,true);
  assert.equal(sources.setupStatus({...mod,aceCatalogVersion:'2.35'}).confirmed,true);
  assert.equal(sources.setupStatus({...mod,aceQa:false}).confirmed,false);
  assert.equal(sources.setupStatus({...mod,aceQa:false}).needsAceConfirmation,true);
  const values={'mapper-rules':JSON.stringify([{replacementId:sourceId('Neckpad')}])};
  assert.deepEqual(sources.presetRequirements('equipment-mapper',{values,sourceRequirements:{...mod,aceQa:true}}),mod);
  assert.deepEqual(sources.presetRequirements('equipment-mapper',{values:{},sourceRequirements:{...mod,aceQa:false}}),mod);
  assert.deepEqual(sources.previewOptions('equipment-mapper',{rules:[{replacementId:sourceId('Neckpad')}]},current).mods.ace,true);
});

test('QA pools preserve necklace chances and set the approved face paint, elbow band and shoulder pad defaults',()=>{
  const defaults=normalizeModPools(undefined,10,context);
  assert.equal(defaults.ace.neckwear.chance,normalizeModPools().ace.neckwear.chance);
  assert.equal(defaults.ace.neckwear.items.length,11);
  assert.ok(defaults.ace.neckwear.items.includes(newChain));
  assert.equal(defaults.ace.neckwear.items.includes(oldChain),false);
  assert.equal(defaults.ace.qaElbowGear.chance,2);
  assert.deepEqual(defaults.ace.facepaint,{chance:1,items:[paint]});
  assert.deepEqual(normalizeModPools().ace.facepaint,{chance:0,items:[]});
  const customFacePaint={chance:12,items:['FaceMarks_Ace_joker']};
  assert.deepEqual(normalizeModPools({ace:{facepaint:customFacePaint}},10,context).ace.facepaint,customFacePaint);
  assert.deepEqual(defaults.ace.qaShoulderPads,{chance:0,items:[pads]});
  const configured={chance:22,items:[oldChain],rollGroups:[{chance:13,items:[oldChain]}]};
  const migrated=normalizeModPools({_version:2,ace:{neckwear:configured}},10,context).ace.neckwear;
  assert.deepEqual(migrated,{chance:22,items:[newChain],rollGroups:[{chance:13,items:[newChain]}]});
  assert.equal(configured.items[0],oldChain);
  const quickstart=quickstartSettings({...mod,installedSources:mod,poolOverrides:{ace:{neckwear:{chance:0,items:[oldChain]}}}});
  assert.deepEqual(quickstart.randomizer.modPools.ace.neckwear,{chance:0,items:[newChain]});
  assert.deepEqual(quickstart.randomizer.modPools.ace.facepaint,defaults.ace.facepaint);
  assert.deepEqual(quickstart.randomizer.modPools.ace.qaElbowGear,defaults.ace.qaElbowGear);
  assert.equal(Object.keys(ACE_QA_LEGACY_NECKLACES).length,8);
  assert.ok(modPoolDefinitions(context).ace.find(category=>category.id==='neckwear').items.every(item=>item.slots[0]==='Neckpad'));
});

test('Neck Pad necklaces can layer with turtlenecks and Mapper detects a shadowed legacy necklace',()=>{
  const item=equipmentItem(newChain,context);
  const turtleneck=e('NeckWear','NeckWear_Turtleneck_Tight_Black');
  assert.equal(generatedItemConflict([turtleneck],item,item.slots,'WR',context),null);
  assert.equal(generatedItemConflict([e('NeckWear',oldChain)],item,item.slots,'WR',context),QA_NECKLACE_CONFLICT);
  const library=mapperCatalog({confirmed:true,...mod});
  const target=element=>({row:1,visualRow:1,team:'Test',player:'Test Player',position:'WR',rawData:JSON.stringify({
    loadouts:[{loadoutType:'PlayerOnField',loadoutElements:[element]}]
  })});
  const rule={action:'copy',replacementId:sourceId('Neckpad'),scope:'all'};
  assert.equal(buildMapperPreview([target(turtleneck)],library,[rule]).compatibilityWarnings.length,0);
  const shadowed=buildMapperPreview([target(e('NeckWear',oldChain))],library,[rule]);
  assert.match(shadowed.compatibilityWarnings[0]?.reason??'',/legacy Neck Wear/);
});

test('default generation rolls Castellanos at 1% and each elbow band family at 2%',()=>{
  const generated=roll=>{
    const loadout={loadoutType:'PlayerOnField',loadoutElements:[]};
    applyModdedRandomizerEquipment([loadout],{position:'WR',branding:'nike'},()=>roll,0,undefined,context);
    return loadout.loadoutElements.filter(item=>item.slotType==='FacePaint'||item.slotType.endsWith('ElbowWear'))
      .map(item=>item.itemAssetName);
  };
  assert.deepEqual(generated(0.005),[paint,elbow,'ElbowGear_Ace_DoubleBands_Black']);
  assert.deepEqual(generated(0.015),[elbow]);
  assert.deepEqual(generated(0.025),[]);
});
