import test from 'node:test';import assert from 'node:assert/strict';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';import {buildMapperPreview} from '../src/main/tools/equipmentMapper/core.js';
const library=mapperCatalog({confirmed:true,unlocked:true}),a='GearWrist_wristTapedNormal_White',b='GearWrist_wristTapedNormal_Black',c='GearWrist_wristTapedNormal_TeamColor',slot='LeftWristWear';
const id=(asset,place=slot)=>{const item=library.items.find(i=>i.asset===asset&&i.slot===place);assert.ok(item,asset);return item.id;};
const player=(row,asset=a)=>({row,visualRow:row,team:'Test',teamIndex:1,player:'Test '+row,position:'WR',branding:'nike',rawData:JSON.stringify({loadouts:[{loadoutType:'PlayerOnField',loadoutElements:[{slotType:slot,itemAssetName:asset,keep:1}]}]})});
const copy=(asset,more={})=>({action:'copy',replacementId:id(asset),scope:'all',frequency:100,fillToFrequency:true,...more}),replace=(from,to,more={})=>({...copy(to),action:'replace',sourceId:id(from),matchMode:'asset',...more});
const read=change=>JSON.parse(change.newRawData).loadouts[0].loadoutElements.find(e=>e.slotType===slot).itemAssetName;
test('last matching assignment wins without mutating input',()=>{
 const players=[player(0)],before=structuredClone(players);
 for(const [first,last] of [[b,c],[c,b],[a,b]]){
  const preview=buildMapperPreview(players,library,[copy(first),copy(last)]);
  assert.equal(preview.blocked.length,0);
  assert.equal(read(preview.changes[0]),last);
  assert.deepEqual(players,before);
 }
});
test('later rules match the staged outfit, including frequency allocation',()=>{
 const forward=buildMapperPreview([player(0)],library,[replace(a,b),replace(b,c)]);
 assert.equal(read(forward.changes[0]),c);
 assert.equal(forward.allocations.at(-1).matchedPlayers,1);
 const reverse=buildMapperPreview([player(0)],library,[replace(b,c),replace(a,b)]);
 assert.equal(read(reverse.changes[0]),b);
});
test('QB paired rules select only the throwing or opposite wrist',()=>{
 for(const qbHand of ['dominant','nonDominant']){
  const players=['Left','Right',null].map((handedness,row)=>({...player(row),position:'QB',handedness}));
  const rule=copy(b,{pairSides:true,replacementPairId:id(b,'RightWristWear'),qbHand});
  const preview=buildMapperPreview([...players,player(3)],library,[rule]);
  assert.deepEqual(preview.changes.map(p=>p.edits.map(e=>e.slot)),qbHand==='dominant'?[[slot],['RightWristWear']]:[['RightWristWear'],[slot]]);
 }
});
test('identical duplicate assignments and disjoint player filters remain valid',()=>{
 const duplicate=buildMapperPreview([player(0)],library,[copy(b),copy(b)]);assert.equal(duplicate.blocked.length,0);assert.equal(duplicate.changes.length,1);assert.equal(duplicate.changes[0].edits.length,1);
 const players=[player(0),{...player(1),position:'CB'}],disjoint=buildMapperPreview(players,library,[copy(b,{positions:['WR']}),copy(c,{positions:['CB']})]);assert.equal(disjoint.blocked.length,0);assert.deepEqual(disjoint.changes.map(p=>[p.row,read(p)]),[[0,b],[1,c]]);
});

test('reversing a change does not write a reordered outfit',()=>{
 const qb=player(0);
 const raw=JSON.parse(qb.rawData);
 raw.loadouts[0].loadoutElements.push({slotType:'HeadWear',itemAssetName:'GearHelmet_Speed_Flex'});
 qb.rawData=JSON.stringify(raw);
 const result=buildMapperPreview([qb],library,[replace(a,b),replace(b,a)]);
 assert.equal(result.changes.length,0);
});
