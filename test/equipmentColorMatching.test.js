import assert from 'node:assert/strict';
import test from 'node:test';
import {ACE_HOODIE_COLORS} from '../src/main/tools/equipment/aceInventory.js';
import {equipmentColorVariant,equipmentSemantics} from '../src/main/tools/equipment/catalog.js';
import {createAccessoryColorCoordinator} from '../src/main/tools/equipment/core/accessoryColors.js';
import {applyGlobalEquipmentFixes} from '../src/main/tools/equipment/core/globalFixes.js';
import {recolorPlayerAccessories} from '../src/main/tools/equipment/core/recolor.js';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';
import {buildMapperPreview} from '../src/main/tools/equipmentMapper/core.js';

const e = (slotType,itemAssetName) => ({slotType,itemAssetName});
const field = (...loadoutElements) => ({loadoutType:'PlayerOnField',loadoutElements});
const primary = 'GearArmSleeve_Quarter_sleeveLongUnderarmor_normal_TeamColor';
const black = 'GearArmSleeve_Quarter_sleeveLongUnderarmor_normal_Black';
const whiteTee = 'G_CompressionT_Crew_ShortSleeve_99Club_B_GOL';
const primaryTee = 'G_CompressionT_Crew_LongSleeve_99Club_B_GOL';
const primaryCompression = 'Gear_Undershirt_CompressionTCrewSleeveless';
const options = (ace,raw=false,unlocked=true) => ({usingUnlockedMod:unlocked,usingRawAccessoriesMod:raw,usingAceEquipmentMod:ace});
const get = (kit,slot) => kit.loadoutElements.find(item=>item.slotType===slot)?.itemAssetName;
const mapperAssign = (kit,library,slot,asset,colorMode) => {
  const player = {row:1,team:'Test',player:'Example Player',position:'WR',rawData:JSON.stringify({loadouts:[kit]})};
  return buildMapperPreview([player],library,[{action:'copy',replacementId:'catalog:'+slot+':'+asset,scope:'all',colorMode}]);
};

test('Mapper keeps an existing Primary color when assigning a Relaxed Tee with Ace enabled or disabled',()=>{
  for(const ace of [false,true]){
    const library=mapperCatalog({confirmed:true,unlocked:true,ace});
    const kit=field(e('InnerShirt',primaryCompression));
    const preview=mapperAssign(kit,library,'InnerShirt',whiteTee,'current');
    assert.equal(preview.blocked.length,0);
    assert.equal(preview.changes[0].edits[0].after.itemAssetName,primaryTee);
    const fallback=mapperAssign(field(),library,'InnerShirt',whiteTee,'accessory');
    assert.equal(fallback.changes[0].edits[0].after.itemAssetName,whiteTee);
  }
});

test('automatic matching can use Primary hoodies and color already-equipped Unlocked Relaxed Tees',()=>{
  for(const ace of [false,true]){
    const kit=field(e('InnerShirt',whiteTee),e('LeftArmWear',primary),e('RightArmWear',primary));
    assert.equal(createAccessoryColorCoordinator(options(ace))([kit]).color,'primary');
    assert.equal(get(kit,'InnerShirt'),primaryTee);
  }
  const kit=field(e('InnerShirt',ACE_HOODIE_COLORS.black),e('LeftArmWear',primary),e('RightArmWear',primary));
  createAccessoryColorCoordinator(options(true))([kit]);
  assert.equal(get(kit,'InnerShirt'),ACE_HOODIE_COLORS.primary);
  const noUnlocked=field(e('InnerShirt',whiteTee),e('LeftArmWear',primary),e('RightArmWear',primary));
  createAccessoryColorCoordinator(options(false,false,false))([noUnlocked]);
  assert.equal(get(noUnlocked,'InnerShirt'),whiteTee);
});

test('Patcher uses the active Ace display label in its recolor report',()=>{
  const players=[{isEmpty:false,FirstName:'Test',LastName:'Player',TeamIndex:1,Position:'WR',CharacterVisuals:(2*0x20000).toString(2).padStart(32,'0')}];
  const visuals=[{isEmpty:false,RawData:JSON.stringify({loadouts:[field(e('InnerShirt',ACE_HOODIE_COLORS.black))]})}];
  const result=applyGlobalEquipmentFixes(players,visuals,2,{
    ...options(true),protectOriginalEaPlayers:false,unlockedRecolorFix:true,unlockedColorTheme:'primary'
  });
  assert.equal(result.unlockedRecolorChanges[0].newItem,'Sleeveless Hoodie Primary');
  assert.equal(get(JSON.parse(visuals[0].RawData).loadouts[0],'InnerShirt'),ACE_HOODIE_COLORS.primary);
});

test('towel recolor preserves direction, uses the selected mods, and sends nonblack themes to white',()=>{
  for(const direction of ['North','NorthEast','East','SouthEast','South','SouthWest','West','NorthWest']){
    const white='Towel_'+direction, ace='Ace_Towel_'+direction+'_Black', raw='Towel_RAW_Black_'+direction+'_V217';
    for(const [asset,color] of [[white,'white'],[ace,'black'],[raw,'black']]){
      assert.deepEqual(equipmentSemantics(asset,options(true,true)).colors,[color]);
    }
    assert.equal(equipmentColorVariant(white,'black',options(false)),null);
    for(const [mods,expected] of [[options(false),white],[options(true),ace],[options(false,true),raw],[options(true,true),ace]]){
      const kit=field(e('Towel',white));
      recolorPlayerAccessories([kit],'black','white',{},mods);
      assert.equal(get(kit,'Towel'),expected);
      for(const theme of ['white','primary','secondary']){
        const colored=field(e('Towel',expected));
        recolorPlayerAccessories([colored],theme,'black',{},mods);
        assert.equal(get(colored,'Towel'),white);
      }
    }
    assert.equal(equipmentColorVariant(raw,'black',options(true,true)),raw);
  }
  assert.equal(equipmentColorVariant('Towel2_South','black',options(false,true)),null);
  assert.equal(equipmentColorVariant('Towel2_South','black',options(true)),'Ace_Towel2_South_Black');
  assert.equal(equipmentColorVariant('Ace_Towel2_South_Black','white',options(true)),'Towel2_South');
});

test('Mapper and automatic coordination apply the towel rule to the same outfit color',()=>{
  for(const [ace,raw,blackTowel] of [[false,false,'Towel_North'],[false,true,'Towel_RAW_Black_North_V217'],[true,false,'Ace_Towel_North_Black']]){
    const library=mapperCatalog({confirmed:true,unlocked:true,ace,raw});
    const blackOutfit=field(e('LeftArmWear',black),e('RightArmWear',black));
    const preview=mapperAssign(blackOutfit,library,'Towel','Towel_North','accessory');
    assert.equal(preview.changes[0].edits[0].after.itemAssetName,blackTowel);
    blackOutfit.loadoutElements.push(e('Towel','Towel_North'));
    assert.equal(createAccessoryColorCoordinator(options(ace,raw))([blackOutfit]).color,'black');
    assert.equal(get(blackOutfit,'Towel'),blackTowel);
    if(blackTowel==='Towel_North')continue;
    const primaryOutfit=field(e('LeftArmWear',primary),e('RightArmWear',primary));
    const white=mapperAssign(primaryOutfit,library,'Towel',blackTowel,'accessory');
    assert.equal(white.changes[0].edits[0].after.itemAssetName,'Towel_North');
    primaryOutfit.loadoutElements.push(e('Towel',blackTowel));
    assert.equal(createAccessoryColorCoordinator(options(ace,raw))([primaryOutfit]).color,'primary');
    assert.equal(get(primaryOutfit,'Towel'),'Towel_North');
  }
});
