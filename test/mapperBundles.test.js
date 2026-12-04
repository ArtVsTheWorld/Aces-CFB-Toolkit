import test from 'node:test';
import assert from 'node:assert/strict';
import editor from '../src/shared/mapperEditor.cjs';
import collisions from '../src/shared/equipmentCollisions.cjs';
import {equipmentDisplayName, equipmentItem, equipmentModContext, UNLOCKED_ROLLED_HOODIE} from '../src/main/tools/equipment/catalog.js';
import {applyGlobalEquipmentFixes} from '../src/main/tools/equipment/core/globalFixes.js';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';
import {buildMapperPreview} from '../src/main/tools/equipmentMapper/core.js';
import {createMapperReviewSource, applyMapperReviewChoices} from '../src/main/tools/equipmentMapper/conflictReview.js';

const catalog=mapperCatalog({confirmed:true,unlocked:true});
const id=(slot,asset)=>'catalog:'+slot+':'+asset;
const e=(slotType,itemAssetName)=>({slotType,itemAssetName});
const outfit=(...loadoutElements)=>({loadoutType:'PlayerOnField',loadoutElements});
const player=(row,...loadouts)=>({row,player:'Player '+row,team:'Tulane',teamIndex:1,position:'WR',
  branding:'nike',visualRow:row,rawData:JSON.stringify({keep:1,loadouts})});
const jersey=e('OuterShirt','Gear_JerseyStyle_RolledLow');
const shirt=e('InnerShirt','Gear_Undershirt_CompressionTCrewSleeveless_White');
const shirtId=id(shirt.slotType,shirt.itemAssetName);
const wrist=(side,color)=>e(side+'WristWear','GearWrist_wristTapedNormal_'+color);
const wristId=(side,color)=>id(wrist(side,color).slotType,wrist(side,color).itemAssetName);
const rule={action:'copy',replacementId:shirtId,scope:'all',matchMode:'asset',frequency:100,fillToFrequency:true};
const after=result=>JSON.parse(result.changes[0].newRawData).loadouts;

test('empty selection matches absent and explicit empty gear and clears only optional slots',()=>{
  const input=[player(1,outfit()),player(2,outfit(e('InnerShirt','Undershirt_None'))),player(3,outfit(shirt))];
  const preview=buildMapperPreview(input,catalog,[{...rule,sourceId:'empty:InnerShirt',action:'replace'}]);
  assert.deepEqual(preview.changes.map(p=>p.row),[1,2]);
  const savedNone=buildMapperPreview(input,catalog,[{...rule,sourceId:id('InnerShirt','Undershirt_None'),action:'replace',matchMode:'exact'}]);
  assert.deepEqual(savedNone.changes.map(p=>p.row),[1,2]);
  const removal=buildMapperPreview(input,catalog,[{...rule,replacementId:'empty:InnerShirt'}]);
  assert.ok(catalog.groups.some(group=>group.variantIds.includes('empty:InnerShirt')&&group.category==='Undershirt'));
  assert.ok(!catalog.groups.some(group=>group.category==='Empty Slots'));
  assert.deepEqual(removal.changes.map(p=>p.row),[3]);
  assert.equal(after(removal)[0].loadoutElements[0].itemAssetName,'Undershirt_None');
  assert.ok(!catalog.items.some(i=>i.id==='empty:HeadWear'));
});

test('two original outfit conditions are ANDed per outfit and Fill counts the whole bundle once',()=>{
  const input=[player(1,outfit(jersey),outfit(jersey,shirt)),player(2,outfit(jersey)),
    player(3,outfit(jersey,shirt),outfit())];
  const bundle={...rule,wearingItemId:'empty:InnerShirt',wearingConditions:[{id:id(jersey.slotType,jersey.itemAssetName),matchMode:'asset'}],
    additionalAssignments:[wristId('Left','White')]};
  const result=buildMapperPreview(input,catalog,[bundle]);
  assert.deepEqual(result.changes.map(p=>p.row),[1,2]);
  assert.equal(result.statistics[0].matched,2);
  assert.equal(result.changes[0].edits.length,2);
  assert.deepEqual(after(result)[1],outfit(jersey,shirt));
  const half=buildMapperPreview(input,catalog,[{...bundle,frequency:50}]);
  assert.equal(half.allocations[0].matchedPlayers,2);
  assert.equal(half.allocations[0].selectedPlayers,1);
  assert.equal(half.changes[0].edits.length,2);
  assert.throws(()=>buildMapperPreview(input,catalog,[{...bundle,additionalAssignments:[shirtId]}]),/one assignment/);
});

test('bundled assignments use the same original accessory color and fall back to chosen colors',()=>{
  const input=[player(1,outfit(wrist('Left','Black'))),player(2,outfit())];
  const bundle={...rule,replacementId:wristId('Left','White'),additionalAssignments:[wristId('Right','White')],colorMode:'accessory'};
  const result=buildMapperPreview(input,catalog,[bundle]);
  // The left wrist already had the matching color, so only the right changes.
  assert.deepEqual(result.changes[0].edits.map(edit=>edit.after),[wrist('Right','Black')]);
  assert.equal(result.changes[1].edits.length,2);
  assert.ok(result.changes[1].edits.every(edit=>edit.colorNote.includes('Used the selected color')));
  assert.ok(result.changes[1].edits.every(edit=>edit.after.itemAssetName.endsWith('_White')));
});

test('verified Relaxed Tee colors match the outfit and supply its accessory color',()=>{
  const tees={
    primary:'G_CompressionT_Crew_LongSleeve_99Club_B_GOL',
    secondary:'G_CompressionT_Crew_LongSleeve_99Club_B_WHI',
    white:'G_CompressionT_Crew_ShortSleeve_99Club_B_GOL',
    black:'G_CompressionT_Crew_ShortSleeve_99Club_B_WHI'
  };
  for(const [color,asset] of Object.entries(tees)){
    assert.deepEqual(catalog.items.find(item=>item.id===id('InnerShirt',asset)).colors,[color]);
  }
  const input=[player(1,outfit(wrist('Left','White'))),player(2,outfit())];
  const result=buildMapperPreview(input,catalog,[{...rule,replacementId:id('InnerShirt',tees.black),colorMode:'accessory'}]);
  assert.deepEqual(result.changes.map(change=>change.edits[0].after.itemAssetName),[tees.white,tees.black]);
  const matchTee=buildMapperPreview([player(1,outfit(e('InnerShirt',tees.black)))],catalog,[{...rule,replacementId:wristId('Right','White'),colorMode:'accessory'}]);
  assert.equal(matchTee.changes[0].edits[0].after.itemAssetName,wrist('Right','Black').itemAssetName);
});

test('combined bundle conflicts keep requested slots locked and Skip leaves the whole bundle alone',()=>{
  const relaxed='G_CompressionT_Crew_ShortSleeve_99Club_B_GOL';
  const turtle='NeckWear_Turtleneck_Tight_White';
  const input=[player(1,outfit(e('NeckWear',turtle)))];
  const bundle={...rule,replacementId:id('InnerShirt',relaxed),additionalAssignments:[wristId('Right','White')]};
  const result=buildMapperPreview(input,catalog,[bundle]);
  assert.equal(result.changes.length,1);
  assert.equal(result.compatibilityWarnings.length,1);
  const source=createMapperReviewSource(result,catalog);
  assert.equal(applyMapperReviewChoices(source,{players:{1:'skip'}}).preview.changes.length,0);
  const fixed=applyMapperReviewChoices(source,{players:{1:'fix'}});
  const final=JSON.parse(fixed.preview.changes[0].newRawData).loadouts[0].loadoutElements;
  assert.ok(final.some(item=>item.itemAssetName===relaxed));
  assert.ok(final.some(item=>item.itemAssetName===wrist('Right','White').itemAssetName));
  assert.ok(!final.some(item=>item.itemAssetName===turtle));
});

test('shared mod assets use active labels and expose the verified overlap once',()=>{
  const asset='Handwarmer_Standard_Logo', off=equipmentModContext({}), on=equipmentModContext({eljax:true});
  assert.notEqual(equipmentItem(asset,off).origin,'eljax');
  assert.equal(equipmentItem(asset,on).origin,'eljax');
  assert.equal(equipmentItem('handwarmer_standard_logo',equipmentModContext({unlocked:true})).origin,'unlocked');
  assert.deepEqual(collisions.warnings({unlocked:true}),[]);
  const warnings=collisions.warnings({unlocked:true,eljax:true});
  assert.equal(warnings.length,1);
  assert.match(warnings[0],/Unlocked.*Handwarmer Standard Logo.*GameDay Gear.*Handwarmer Standard Logo.*load order/);
  assert.ok(catalog.items.some(i=>i.asset===UNLOCKED_ROLLED_HOODIE&&i.name==='Sleeveless Hoodie All Jerseys'));
  assert.ok(!mapperCatalog({confirmed:true}).items.some(i=>i.asset===UNLOCKED_ROLLED_HOODIE));
  assert.equal(equipmentDisplayName(UNLOCKED_ROLLED_HOODIE,equipmentModContext({unlocked:true})),'Sleeveless Hoodie All Jerseys');
});

test('rolled-jersey hoodie uses the verified token for the selected mod setup',()=>{
  for(const usingUnlockedMod of [false,true]){
    const records=[{isEmpty:false,FirstName:'Test',LastName:'Player',Position:'WR',TeamIndex:1,CharacterBodyType:'Thin',
      CharacterVisuals:(10).toString(2).padStart(15,'0')+'0'.repeat(17)}];
    const visuals=[{isEmpty:false,RawData:JSON.stringify({loadouts:[outfit(jersey,e('InnerShirt','Gear_Undershirt_Hoodie'))]})}];
    const result=applyGlobalEquipmentFixes(records,visuals,10,{rolledJerseyFix:true,usingUnlockedMod,protectOriginalEaPlayers:false});
    const expected=usingUnlockedMod?UNLOCKED_ROLLED_HOODIE:'Gear_Undershirt_HoodieSleeveless';
    assert.equal(result.rolledJerseyChanges[0].newItem,expected);
    assert.ok(JSON.parse(visuals[0].RawData).loadouts[0].loadoutElements.some(item=>item.itemAssetName===expected));
  }
});
