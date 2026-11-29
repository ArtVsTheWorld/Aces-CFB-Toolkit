import test from 'node:test';import assert from 'node:assert/strict';
import{PORTRAIT_REVIEWED_HEADS,portraitHeadFamily,createMixHeadHistory,selectPortraitReviewedAppearance,selectRosterAppearance,STOCK_GENERIC_HEADS,stockGenericPortraitId,UNIQUE_ROSTER_HEADS}from'../src/main/tools/rosterGenerator/appearanceHeads.js';
import{loadObservedCatalog}from'../src/main/tools/rosterGenerator/catalog.js';import{mulberry32}from'../src/main/tools/longSnap/core.js';
const catalog=loadObservedCatalog().catalog;
test('portrait-reviewed IDs are unique observed tone-4 heads covering all existing positions',()=>{
 assert.equal(PORTRAIT_REVIEWED_HEADS.length,424);assert.equal(new Set(PORTRAIT_REVIEWED_HEADS.map(portraitHeadFamily)).size,70);
 const observed=new Set(catalog.appearances.map(a=>a.fields.GenericHeadAssetName));for(const h of PORTRAIT_REVIEWED_HEADS){assert.ok(observed.has(h));assert.match(h,/_4_[1-4]$/);}
 for(const position of new Set(catalog.appearances.map(a=>a.position)))assert.ok(catalog.appearances.some(a=>a.position===position&&PORTRAIT_REVIEWED_HEADS.includes(a.fields.GenericHeadAssetName)),position);
});
test('mix selection spreads template families before reusing them and stays inside the supplied compatible pool',()=>{
 const chosen=[];for(const family of new Set(PORTRAIT_REVIEWED_HEADS.map(portraitHeadFamily)))chosen.push(...PORTRAIT_REVIEWED_HEADS.filter(h=>portraitHeadFamily(h)===family).slice(0,3));
 const pool=chosen.map(head=>({fields:{GenericHeadAssetName:head},sentinel:head})),history=createMixHeadHistory(),rng=mulberry32(42),families=[];
 for(let i=0;i<70;i++){const a=selectPortraitReviewedAppearance(pool,history,rng);assert.ok(pool.includes(a));families.push(portraitHeadFamily(a.fields.GenericHeadAssetName));}
 assert.equal(new Set(families).size,70);
 for(let i=0;i<200;i++)selectPortraitReviewedAppearance(pool,history,rng);
 assert.equal([...history.families.values()].reduce((a,b)=>a+b,0),270);assert.ok(Math.max(...history.families.values())-Math.min(...history.families.values())<=1);
});
test('small compatible pools keep working and unsupported appearances never become a fallback',()=>{
 const heads=PORTRAIT_REVIEWED_HEADS.filter(h=>portraitHeadFamily(h)===portraitHeadFamily(PORTRAIT_REVIEWED_HEADS[0])).slice(0,3),pool=heads.map(head=>({fields:{GenericHeadAssetName:head}})),history=createMixHeadHistory(),rng=mulberry32(8);
 for(let i=0;i<3;i++)selectPortraitReviewedAppearance(pool,history,rng);assert.equal(history.heads.size,3);
 for(let i=0;i<100;i++)assert.ok(pool.includes(selectPortraitReviewedAppearance(pool,history,rng)));
 const unsupported={fields:{GenericHeadAssetName:'Generic_9999_P_T9999_M_4_1'}};assert.throws(()=>selectPortraitReviewedAppearance([unsupported],history,rng),/portrait-reviewed/);
 assert.equal(selectPortraitReviewedAppearance([unsupported,pool[0]],history,rng),pool[0]);
});

test('stock and observed heads cover verified recipes and keep unidentified complexions out of the tone bank',()=>{
 const heads=Object.values(UNIQUE_ROSTER_HEADS).flat();
 assert.equal(heads.length,21997);
 assert.equal(new Set(heads.map(id=>id.toLowerCase())).size,heads.length);
 assert.ok(heads.every(id=>/^unique_/i.test(id)));
 for(const list of Object.values(UNIQUE_ROSTER_HEADS))assert.ok(list.length>500);
 assert.ok(UNIQUE_ROSTER_HEADS[7].includes('Unique_SmithJeremiah_8726'));
 assert.ok(UNIQUE_ROSTER_HEADS[1].includes('unique_aamlandzach_21087'));
 for(const id of ['Unique_AlexanderJaire_25928','Unique_BullardJavon_25964','Unique_HanafinCharlie_202133','Unique_HiltonTY_25927'])assert.ok(!heads.includes(id));
 const portraits=catalog.uniquePortraits;
 assert.equal(new Set(Object.values(portraits)).size,22001);
 for(const id of heads)assert.ok(portraits[id],id);
 assert.deepEqual([
  portraits.Unique_SmithJeremiah_8726,portraits.unique_aamlandzach_21087,portraits.Unique_McLaurinJosiah_5723,
  portraits.Unique_StewartJaCorey_8894,portraits.Unique_TuitamaTaAvili_30675
 ],[9907,5098,18965,20058,19123]);
 const added=Object.values(STOCK_GENERIC_HEADS).flat();
 const observed=new Set(catalog.appearances.map(item=>item.fields.GenericHeadAssetName));
 assert.equal(added.length,829);
 assert.equal(STOCK_GENERIC_HEADS[5].length,560);
 assert.ok(added.every(head=>!observed.has(head)));
 assert.equal(new Set([...observed,...added].map(stockGenericPortraitId)).size,5040);
});

test('faces stay fresh across both sources and mixes until an eligible pool runs out',()=>{
 const bases=PORTRAIT_REVIEWED_HEADS.slice(0,2).map(id=>({fields:{GenericHeadAssetName:id,PLYR_PORTRAIT:'base-portrait'}}));
 const unique=UNIQUE_ROSTER_HEADS[4].slice(0,1),history=createMixHeadHistory(),rng=()=>0;
 const first=selectRosterAppearance(bases,unique,4,false,history,rng);
 assert.equal(first.face.id,unique[0]);
 assert.equal(first.appearance.fields.PLYR_PORTRAIT,'base-portrait');
 const second=selectRosterAppearance(bases,unique,4,true,history,rng);
 const third=selectRosterAppearance(bases,unique,4,false,history,rng);
 assert.deepEqual([first.face.source,second.face.source,third.face.source],['unique','generic','generic']);
 assert.equal(history.heads.size,3);
 assert.ok(bases.includes(selectRosterAppearance(bases,unique,4,true,history,rng).appearance));
});

test('stock tone-5 heads can use a tone-4 body and avoid repeats',()=>{
 const appearance={fields:{GenericHeadAssetName:PORTRAIT_REVIEWED_HEADS[0]}},history=createMixHeadHistory();
 const heads=STOCK_GENERIC_HEADS[5].slice(0,2);
 for(const id of heads){
  const selected=selectRosterAppearance([appearance],[],5,true,history,()=>0,heads);
  assert.equal(selected.appearance,appearance);
  assert.deepEqual(selected.face,{id,source:'generic',tone:5});
 }
 assert.deepEqual([...history.heads],heads);
});
