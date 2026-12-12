import test from 'node:test';import assert from 'node:assert/strict';
import{HEAVY_ONLY_FACE_CATALOG,PORTRAIT_REVIEWED_HEADS,portraitHeadFamily,createMixHeadHistory,rosterHeadEligible,selectPortraitReviewedAppearance,selectRosterAppearance,STOCK_GENERIC_HEADS,stockGenericPortraitId,UNIQUE_ROSTER_HEADS}from'../src/main/tools/rosterGenerator/appearanceHeads.js';
import{loadObservedCatalog}from'../src/main/tools/rosterGenerator/catalog.js';import{mulberry32}from'../src/main/tools/longSnap/core.js';
const catalog=loadObservedCatalog().catalog;
test('portrait-reviewed IDs are unique observed tone-4 heads covering all existing positions',()=>{
 assert.equal(PORTRAIT_REVIEWED_HEADS.length,424);assert.equal(new Set(PORTRAIT_REVIEWED_HEADS.map(portraitHeadFamily)).size,70);
 const observed=new Set(catalog.appearances.map(a=>a.fields.GenericHeadAssetName));for(const h of PORTRAIT_REVIEWED_HEADS){assert.ok(observed.has(h));assert.match(h,/_4_[1-4]$/);}
 for(const position of new Set(catalog.appearances.map(a=>a.position)))assert.ok(catalog.appearances.some(a=>a.position===position&&PORTRAIT_REVIEWED_HEADS.includes(a.fields.GenericHeadAssetName)),position);
});
test('mix selection spreads template families before reusing them and stays inside the supplied compatible pool',()=>{
 const chosen=[];for(const family of new Set(PORTRAIT_REVIEWED_HEADS.map(portraitHeadFamily)))chosen.push(...PORTRAIT_REVIEWED_HEADS.filter(h=>portraitHeadFamily(h)===family).slice(0,3));
 const pool=chosen.map(head=>({fields:{GenericHeadAssetName:head,CharacterBodyType:'Heavy'},sentinel:head})),history=createMixHeadHistory(),rng=mulberry32(42),families=[];
 for(let i=0;i<70;i++){const a=selectPortraitReviewedAppearance(pool,history,rng);assert.ok(pool.includes(a));families.push(portraitHeadFamily(a.fields.GenericHeadAssetName));}
 assert.equal(new Set(families).size,70);
 for(let i=0;i<200;i++)selectPortraitReviewedAppearance(pool,history,rng);
 assert.equal([...history.families.values()].reduce((a,b)=>a+b,0),270);assert.ok(Math.max(...history.families.values())-Math.min(...history.families.values())<=1);
});
test('small compatible pools keep working and unsupported appearances never become a fallback',()=>{
 const first=PORTRAIT_REVIEWED_HEADS.find(head=>rosterHeadEligible(head,'Standard'));
 const heads=PORTRAIT_REVIEWED_HEADS.filter(h=>portraitHeadFamily(h)===portraitHeadFamily(first)).slice(0,3),pool=heads.map(head=>({fields:{GenericHeadAssetName:head,CharacterBodyType:'Standard'}})),history=createMixHeadHistory(),rng=mulberry32(8);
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
 const bases=PORTRAIT_REVIEWED_HEADS.filter(head=>rosterHeadEligible(head,'Standard')).slice(0,2).map(id=>({fields:{GenericHeadAssetName:id,CharacterBodyType:'Standard',PLYR_PORTRAIT:'base-portrait'}}));
 const unique=UNIQUE_ROSTER_HEADS[4].filter(head=>rosterHeadEligible(head,'Standard')).slice(0,1),history=createMixHeadHistory(),rng=()=>0;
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
 const appearance={fields:{GenericHeadAssetName:PORTRAIT_REVIEWED_HEADS[0],CharacterBodyType:'Standard'}},history=createMixHeadHistory();
 const heads=STOCK_GENERIC_HEADS[5].filter(head=>rosterHeadEligible(head,'Standard')).slice(0,2);
 for(const id of heads){
  const selected=selectRosterAppearance([appearance],[],5,true,history,()=>0,heads);
  assert.equal(selected.appearance,appearance);
  assert.deepEqual(selected.face,{id,source:'generic',tone:5});
 }
 assert.deepEqual([...history.heads],heads);
});

test('all 109 shortlisted identities and their stock variants require the final Heavy body type',()=>{
 const {genericShapes,uniqueHeads}=HEAVY_ONLY_FACE_CATALOG;
 assert.equal(genericShapes.length,32);
 assert.equal(uniqueHeads.length,77);
 const observed=[...new Set([...catalog.appearances.map(item=>item.fields.GenericHeadAssetName),...Object.values(STOCK_GENERIC_HEADS).flat()])];
 const protectedGenerics=observed.filter(head=>genericShapes.includes(head.split('_')[3]));
 assert.deepEqual(new Set(protectedGenerics.map(head=>head.split('_')[3])),new Set(genericShapes));
 for(const head of [...observed,...Object.values(UNIQUE_ROSTER_HEADS).flat()]){
  const restricted=genericShapes.includes(head.split('_')[3])||uniqueHeads.includes(head);
  assert.equal(rosterHeadEligible(head,'Standard'),!restricted,head);
  assert.equal(rosterHeadEligible(head,'Heavy'),true,head);
 }
});

test('the Bentley face draws for Heavy but drops out of every non-Heavy build regardless of position or weight',()=>{
 const bentley='Unique_BentleyRyder_4123';
 const regular=UNIQUE_ROSTER_HEADS[1].find(head=>rosterHeadEligible(head,'Standard'));
 const bodyFace=catalog.appearances.find(item=>item.skinTone===1&&rosterHeadEligible(item.fields.GenericHeadAssetName,'Standard')).fields.GenericHeadAssetName;
 assert.equal(catalog.uniquePortraits[bentley],14127);
 for(const [position,Weight] of [['HB',174],['LT',320]]){
  for(const CharacterBodyType of ['Standard','Muscular','Heavy']){
   const body={position,fields:{GenericHeadAssetName:bodyFace,CharacterBodyType,Weight}};
   const result=selectRosterAppearance([body],[bentley,regular],1,false,createMixHeadHistory(),()=>0);
   assert.equal(result.appearance,body);
   assert.equal(result.face.id,CharacterBodyType==='Heavy'?bentley:regular);
   assert.equal(selectRosterAppearance([body],[regular],1,false,createMixHeadHistory(),()=>0).face.id,regular);
  }
 }
});

test('stock, portrait-reviewed and exhausted face paths keep the body and reject restricted heads',()=>{
 const restricted=PORTRAIT_REVIEWED_HEADS.find(head=>portraitHeadFamily(head)==='T0233');
 const regular=PORTRAIT_REVIEWED_HEADS.find(head=>rosterHeadEligible(head,'Standard'));
 const body={skinTone:4,fields:{GenericHeadAssetName:restricted,CharacterBodyType:'Standard'}};
 const heavy={...body,fields:{...body.fields,CharacterBodyType:'Heavy'}};
 const history=createMixHeadHistory();
 const result=selectRosterAppearance([body],[],4,true,history,()=>0,[restricted],{genericFallbacks:()=>[restricted,regular]});
 assert.equal(result.appearance,body);
 assert.deepEqual(result.face,{id:regular,source:'generic',tone:4});
 assert.deepEqual([...history.heads],[regular]);
 assert.equal(selectRosterAppearance([body],[],4,true,history,()=>0,[],{genericFallbacks:()=>[restricted,regular]}).face.id,regular);
 assert.throws(()=>selectRosterAppearance([body],[],4,true,history,()=>0,[restricted],{genericFallbacks:()=>[restricted]}),/same-tone face/);
 assert.equal(selectPortraitReviewedAppearance([body,heavy],createMixHeadHistory(),()=>0),heavy);
 assert.throws(()=>selectPortraitReviewedAppearance([body],createMixHeadHistory(),()=>0),/portrait-reviewed/);
 assert.equal(selectRosterAppearance([heavy],[],4,true,createMixHeadHistory(),()=>0,[restricted]).face.id,restricted);
 assert.equal(selectRosterAppearance([heavy],[],4,true,createMixHeadHistory(),()=>0,[regular]).face.id,regular);
});

test('Revamp resolves the effective face behind a stock preset and keeps the selected preset identity',()=>{
 const {genericShapes,genericRecipeOverrides:{revamp}}=HEAVY_ONLY_FACE_CATALOG;
 const shapes=new Set(genericShapes);
 const changed=Object.entries(revamp).filter(([preset])=>rosterHeadEligible(preset,'Standard')!==rosterHeadEligible(preset,'Standard','revamp'));
 assert.equal(Object.keys(revamp).length,128);
 assert.equal(changed.length,40);
 for(const [preset,recipe] of Object.entries(revamp))assert.equal(rosterHeadEligible(preset,'Standard','revamp'),!shapes.has(recipe));
 const preset='Generic_0113_P_T0006_H_4_1';
 const stockOnly=STOCK_GENERIC_HEADS[4].find(head=>!rosterHeadEligible(head,'Standard','revamp'));
 const regular=PORTRAIT_REVIEWED_HEADS.find(head=>rosterHeadEligible(head,'Standard'));
 const body={skinTone:4,fields:{GenericHeadAssetName:regular,CharacterBodyType:'Standard'}};
 const pick=(headRecipeProfile,stock)=>selectRosterAppearance([body],[],4,false,createMixHeadHistory(),()=>0,[stock],{headRecipeProfile});
 assert.equal(revamp[preset.toLowerCase()],'T0103');
 assert.equal(pick('stock',preset).face.id,regular);
 assert.equal(pick('revamp',preset).face.id,preset);
 assert.equal(stockGenericPortraitId(pick('revamp',preset).face.id),113);
 assert.equal(pick('revamp',stockOnly).face.id,regular);
 assert.equal(rosterHeadEligible('Unique_BentleyRyder_4123','Standard','revamp'),false);
});
