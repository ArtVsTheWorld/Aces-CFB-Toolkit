import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import Editor from '../src/shared/mapperEditor.cjs';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';
import {buildMapperPreview} from '../src/main/tools/equipmentMapper/core.js';
import {mapperItemPresentation,resolveMapperSlot} from '../src/main/tools/equipmentMapper/library.js';

const vanilla=mapperCatalog({confirmed:true});
const unlocked=mapperCatalog({confirmed:true,unlocked:true});
const items=new Map(Editor.withCategories(unlocked.items).map(item=>[item.id,item]));
const neckShirt='GearNeckpad_Untucked',shirt='Undershirt_Untucked',neckRoll='GearNeckpad_ButterflyNeckRoll';
const stockJersey='Gear_JerseyStyle_RolledLow',bpJersey='Gear_JerseyStyle_LowTuckedBP';
const id=(slot,asset)=>'catalog:'+slot+':'+asset;
const neckId=id('Neckpad',neckShirt),oldNeckId=id('InnerShirt',neckShirt),shirtId=id('InnerShirt',shirt);
const bpId=id('OuterShirt',bpJersey);
const gear=(slotType,itemAssetName)=>({slotType,itemAssetName});
const player=(row,...loadoutElements)=>({row,visualRow:row,player:'Player '+row,team:'Team',position:'WR',
  rawData:JSON.stringify({loadouts:[{loadoutType:'PlayerOnField',loadoutElements}]})});
const view={scope:'all',frequency:100,fillToFrequency:true,matchMode:'asset'};
const mapping=(replacementId,sourceId)=>({...view,action:sourceId?'replace':'copy',replacementId,...(sourceId?{sourceId}:{})});
const contents=change=>JSON.parse(change.newRawData).loadouts[0].loadoutElements;

test('Unlocked Relaxed T Shirt uses one visible Neck Pad entry and the old ID still resolves',()=>{
  const group=unlocked.groups.filter(group=>group.asset===neckShirt);
  assert.equal(group.length,1);
  assert.deepEqual([group[0].name,group[0].category,group[0].variantIds],['Relaxed T Shirt','Neck Pad',[neckId]]);
  const neckPads=items.get('category:Neck%20Pad:Neckpad').memberAssets;
  for(const asset of [neckShirt,neckRoll,'GearNeckpad_CowboyCollarNeckRoll'])assert.ok(neckPads.includes(asset),asset);
  assert.equal(items.get(oldNeckId).legacy,true);
  assert.equal(items.get(oldNeckId).slot,'Neckpad');
  assert.equal(resolveMapperSlot({itemAssetName:neckShirt}),'Neckpad');
  assert.equal(items.get(shirtId).category,'Undershirt');
  const relaxedColors=[...items.values()].filter(item=>/^Relaxed Tee (Black|White|Primary|Secondary)$/.test(item.name));
  assert.equal(relaxedColors.length,4);
  assert.ok(relaxedColors.every(item=>item.slot==='InnerShirt'&&item.category==='Undershirt'));
  assert.ok(!vanilla.items.some(item=>item.asset===neckShirt));
  assert.deepEqual(mapperItemPresentation(unlocked,'Neckpad',neckShirt),{name:'Relaxed T Shirt',source:'Unlocked'});
});

test('assigning, replacing and removing the relaxed neck pad preserves a separate undershirt',()=>{
  const undershirt={...gear('InnerShirt',shirt),blends:[{unknown:0.25}]};
  const wearingNeck=player(1,undershirt,gear('Neckpad',neckShirt));
  const neckRollId=id('Neckpad',neckRoll);
  for(const [input,rule,after] of [
    [player(1,undershirt),mapping(oldNeckId),neckShirt],
    [player(1,undershirt,gear('Neckpad',neckRoll)),mapping(neckId,neckRollId),neckShirt],
    [wearingNeck,mapping(neckRollId,oldNeckId),neckRoll],
    [wearingNeck,mapping('empty:Neckpad',neckId),'GearNeckpad_None']
  ]){
    const preview=buildMapperPreview([input],unlocked,[rule]);
    assert.equal(preview.blocked.length,0);
    assert.equal(preview.compatibilityWarnings.length,0);
    assert.equal(preview.changes.length,1);
    assert.deepEqual(contents(preview.changes[0]),[undershirt,gear('Neckpad',after)]);
    assert.deepEqual(preview.changes[0].edits.map(edit=>edit.slot),['Neckpad']);
  }
});

test('old outfit conditions still work and cross-slot replacements stay queued for review',()=>{
  const rule={...mapping(id('OuterShirt','Gear_JerseyStyle_SleeveStandard')),
    wearingItemId:oldNeckId,wearingConditions:[{id:shirtId,matchMode:'asset'}]};
  const collar=gear('Neckpad',neckShirt),undershirt=gear('InnerShirt',shirt);
  const players=[player(1,collar,undershirt),player(2,collar),player(3,undershirt)];
  const result=buildMapperPreview(players,unlocked,[rule]);
  assert.deepEqual(result.changes.map(change=>change.row),[1]);
  assert.match(Editor.describe(rule,unlocked.items).condition,/Relaxed T Shirt \(Neck Pad\) and Relaxed T Shirt \(Undershirt\)/);
  const crossSlot=mapping(oldNeckId,shirtId),original=structuredClone(crossSlot);
  assert.throws(()=>buildMapperPreview(players,unlocked,[crossSlot]),/same exact equipment slot/);
  const context=vm.createContext({MapperEditor:Editor});
  vm.runInContext(fs.readFileSync(new URL('../src/renderer/equipment-mapper.js',import.meta.url),'utf8'),context);
  const issues=context.mapperRuleIssues(crossSlot,items,new Map(),{teams:[],positions:[]},new Map());
  assert.match(issues[0],/Undershirt.*Neck Pad.*same slot/);
  assert.deepEqual(crossSlot,original);
});

test('Low Rolled Tucked with BP has its own Unlocked jersey entry and works in all three Mapper roles',()=>{
  assert.ok(!vanilla.items.some(item=>item.id===bpId));
  assert.equal(items.get(bpId).name,'Low Rolled Tucked with BP');
  assert.equal(items.get(bpId).origin,'unlocked');
  assert.equal(items.get(bpId).category,'Jersey Style');
  assert.equal(items.get(id('OuterShirt',stockJersey)).name,'Rolled Jersey Low');
  assert.deepEqual(mapperItemPresentation(unlocked,'OuterShirt',bpJersey),{name:'Low Rolled Tucked with BP',source:'Unlocked'});
  const newStyle=gear('OuterShirt',bpJersey),oldStyle=gear('OuterShirt',stockJersey);
  for(const rule of [mapping(bpId),mapping(bpId,id('OuterShirt',stockJersey))]){
    const result=buildMapperPreview([player(1,oldStyle)],unlocked,[rule]);
    assert.deepEqual(contents(result.changes[0]),[newStyle]);
  }
  const filter={...mapping(neckId),wearingItemId:bpId};
  const result=buildMapperPreview([player(1,newStyle),player(2,oldStyle)],unlocked,[filter]);
  assert.deepEqual(result.changes.map(change=>change.row),[1]);
});
