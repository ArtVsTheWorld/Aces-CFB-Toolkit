import test from 'node:test';import assert from 'node:assert/strict';
import {equipmentItemsFor,equipmentItem} from '../src/main/tools/equipment/catalog.js';
import {enforceEquipmentCompatibility} from '../src/main/tools/equipment/core/compatibility.js';
import {ACE_MID_LENGTH_CUTOFF,CUTOFF_PANTS} from '../src/main/tools/equipment/core/uniformCompatibility.js';
import {canGenerateEquipment,createGeneratedEquipmentState} from '../src/main/tools/equipment/core/generatedCompatibility.js';
import {applyGlobalEquipmentFixes} from '../src/main/tools/equipment/core/globalFixes.js';
import {normalizeEquipmentOptions} from '../src/main/tools/equipment/runner.js';
import {applyModdedRandomizerEquipment,mulberry32} from '../src/main/tools/equipment/core/patcher.js';
import {modPoolDefinitions} from '../src/main/tools/equipment/core/modPools.js';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';
import {buildMapperPreview} from '../src/main/tools/equipmentMapper/core.js';
import {createMapperReviewSource,applyMapperReviewChoices} from '../src/main/tools/equipmentMapper/conflictReview.js';
const e=(slotType,itemAssetName)=>({slotType,itemAssetName,keep:'original metadata'});
const elements=(pants=CUTOFF_PANTS,towel='Towel_South')=>[e('OuterPants',pants),e('OuterShirt','Gear_JerseyStyle_RolledLow'),e('InnerShirt','Gear_Undershirt_CompressionTCrewSleeveless_White'),e('Towel',towel),e('LeftShoe','KeepCleats')];
const ace={usingUnlockedMod:true,usingAceEquipmentMod:true};
const activeTowels=equipmentItemsFor('Towel').filter(item=>item.itemName!=='Towel_None');
const at=(items,slot)=>items.find(e=>e.slotType===slot)?.itemAssetName;
test('compatibility leaves all base, Unlocked, RAW and unknown towels on cutoff pants',()=>{
 for(const towel of [...activeTowels.map(i=>i.itemName),'Future_Mod_Towel']){
  const items=elements(CUTOFF_PANTS,towel),before=structuredClone(items),corrections=enforceEquipmentCompatibility(items,ace);
  assert.deepEqual(corrections,[]);
  assert.deepEqual(items,before);
 }
});
test('both regular and cutoff pants can keep towels and leg gear',()=>{
 for(const pants of ['GearPants_AboveKnee','GearPants_Standard']){const items=elements(pants),before=structuredClone(items);assert.deepEqual(enforceEquipmentCompatibility(items),[]);assert.deepEqual(items,before);}
 const allowed=elements();allowed.push(e('InnerPants','GearLegsBase_LeftSleeve_White'));enforceEquipmentCompatibility(allowed,ace);assert.equal(at(allowed,'OuterPants'),CUTOFF_PANTS);assert.equal(at(allowed,'Towel'),'Towel_South');assert.equal(at(allowed,'InnerPants'),'GearLegsBase_LeftSleeve_White');
});
function patch(pants,towel,extra={}){
 const raw={unknown:'keep',loadouts:[{loadoutType:'Head',loadoutElements:[e('Towel','KeepHeadLayer')]},...[0,1].map(()=>({loadoutType:'PlayerOnField',loadoutElements:elements(pants,towel)}))]};
 const visuals=[{isEmpty:false,RawData:JSON.stringify(raw)}],players=[{isEmpty:false,FirstName:'Test',LastName:'Player',Position:'WR',SchoolYear:'Freshman',TeamIndex:1,CharacterVisuals:(10).toString(2).padStart(15,'0')+'0'.repeat(17)}];
 const options=normalizeEquipmentOptions({...ace,protectOriginalEaPlayers:false,cutoffPantsFix:true,cutoffPantsCaps:{WR:100},cutoffMidLengthPercent:0,fillFrequencies:{cutoffPants:true},sleeveCompatibilityFix:false,...extra},false);
 const result=applyGlobalEquipmentFixes(players,visuals,10,{...options,...(extra.eligiblePlayer?{eligiblePlayer:extra.eligiblePlayer}:{})});return {before:raw,after:JSON.parse(visuals[0].RawData),result};
}
test('cutoff conversion deletes the towel entry from every field outfit',()=>{
 for(const towel of activeTowels){const p=patch('GearPants_AboveKnee',towel.itemName);assert.equal(p.result.uniformPopulation[0].cutoffSelected,1);
  for(const outfit of p.after.loadouts)if(outfit.loadoutType==='PlayerOnField'){assert.equal(at(outfit.loadoutElements,'OuterPants'),CUTOFF_PANTS);assert.equal(at(outfit.loadoutElements,'Towel'),undefined);}
  assert.equal(p.after.unknown,'keep');assert.deepEqual(p.after.loadouts[0],p.before.loadouts[0]);
  assert.equal(p.result.cutoffPantsChanges.filter(c=>c.kind==='cutoff-towel'&&c.oldItem===towel.itemName).length,2);
 }
});
test('both existing cuts lose towels and skipped conversions keep them',()=>{
 for(const style of [CUTOFF_PANTS,ACE_MID_LENGTH_CUTOFF]){
  const existing=patch(style,'Towel2_South');assert.equal(existing.result.cutoffPantsChanges.filter(c=>c.kind==='cutoff-towel').length,2);
  for(const outfit of existing.after.loadouts.slice(1)){assert.equal(at(outfit.loadoutElements,'OuterPants'),style);assert.equal(at(outfit.loadoutElements,'Towel'),undefined);}
 }
 const skipped=patch('GearPants_AboveKnee','Towel_South',{eligiblePlayer:()=>false});assert.deepEqual(skipped.after,skipped.before);
 const zero=patch('GearPants_AboveKnee','Towel_South',{cutoffPantsCaps:{WR:0}});assert.equal(at(zero.after.loadouts[1].loadoutElements,'Towel'),'Towel_South');
 const standard=patch('GearPants_Standard','Towel_South');assert.equal(at(standard.after.loadouts[1].loadoutElements,'Towel'),'Towel_South');
});
test('base and modded towel pools equip towels on cutoff outfits only with Ace',()=>{
 const defs=modPoolDefinitions();
 for(const [origin,asset]of [['vanilla','Towel_South'],['unlocked','Towel2_South'],['raw','Towel_RAW_Black_South_V217']]){
  const pools={_version:2,...Object.fromEntries(Object.entries(defs).map(([o,cats])=>[o,Object.fromEntries(cats.map(c=>[c.id,{chance:0,items:[]}]))]))};pools[origin].towels={chance:100,items:[asset]};
  for(const pants of [CUTOFF_PANTS,'GearPants_AboveKnee'])for(const enabled of [false,true]){
   const mods={...ace,usingAceEquipmentMod:enabled};
   const allowed=enabled||pants!==CUTOFF_PANTS;
   const loadouts=[{loadoutType:'PlayerOnField',loadoutElements:elements(pants,'Towel_None')}],state=createGeneratedEquipmentState(loadouts);
   assert.equal(canGenerateEquipment(loadouts,equipmentItem(asset),['Towel'],'WR',mods),allowed);
   applyModdedRandomizerEquipment(loadouts,{position:'WR',branding:'nike'},mulberry32(22),1,state,{...mods,usingVanillaPool:true,usingRawAccessoriesMod:origin==='raw',modPools:pools});
   assert.equal(at(loadouts[0].loadoutElements,'Towel'),allowed?asset:'Towel_None');
  }
 }
});
test('Mapper can assign cutoff pants and a towel in either order without conflict review',()=>{
 const lib=mapperCatalog({confirmed:true,unlocked:true,raw:true,ace:true}),id=(slot,asset)=>lib.items.find(i=>i.slot===slot&&i.asset===asset).id;
 const player=pants=>({row:1,visualRow:1,team:'Team',player:'Test Player',position:'WR',classYear:'Junior',branding:'nike',rawData:JSON.stringify({keep:true,loadouts:[{loadoutType:'PlayerOnField',loadoutElements:elements(pants)}]})});
 const preview=buildMapperPreview([player('GearPants_AboveKnee')],lib,[{action:'copy',replacementId:id('OuterPants',CUTOFF_PANTS),scope:'all'}]);

 const clean=player(CUTOFF_PANTS);clean.rawData=clean.rawData.replace('Towel_South','Towel_None');
 const adding=buildMapperPreview([clean],lib,[{action:'copy',replacementId:id('Towel','Towel_South'),scope:'all'}]);
 for(const result of [preview,adding]){
  assert.equal(result.compatibilityWarnings.length,0);
  assert.equal(result.changes.length,1);
  const items=JSON.parse(result.changes[0].newRawData).loadouts[0].loadoutElements;
  assert.equal(at(items,'OuterPants'),CUTOFF_PANTS);
  assert.equal(at(items,'Towel'),'Towel_South');
  assert.equal(at(items,'LeftShoe'),'KeepCleats');
 }
 const unlocked=mapperCatalog({confirmed:true,unlocked:true,raw:true});
 const restricted=buildMapperPreview([player('GearPants_AboveKnee')],unlocked,[{action:'copy',replacementId:id('OuterPants',CUTOFF_PANTS),scope:'all'}]);
 assert.match(restricted.compatibilityWarnings[0].reason,/Towels cannot be worn with cutoff pants/);
 const review=createMapperReviewSource(restricted,unlocked);
 const reviewed=applyMapperReviewChoices(review,{groups:{[review.groups[0].id]:'fix'}}).preview;
 assert.equal(reviewed.compatibilityWarnings.length,0);
 const reviewedGear=JSON.parse(reviewed.changes[0].newRawData).loadouts[0].loadoutElements;
 assert.equal(at(reviewedGear,'OuterPants'),CUTOFF_PANTS);
 assert.equal(at(reviewedGear,'Towel'),'Towel_None');
 const cleaned=patch(CUTOFF_PANTS,'Towel_South',{usingAceEquipmentMod:false});
 assert.equal(at(cleaned.after.loadouts[1].loadoutElements,'Towel'),undefined);
});
