import test from'node:test';import assert from'node:assert/strict';
import{loadObservedCatalog}from'../src/main/tools/rosterGenerator/catalog.js';import{mixNamePools,USER_MIX_SURNAMES}from'../src/main/tools/rosterGenerator/appearanceMixes.js';
import{createNameHistory,recordNameUsage,variedMixName,validSurname,rosterSurnamePool,drawStandardRosterName}from'../src/main/tools/rosterGenerator/names.js';import{mulberry32}from'../src/main/tools/longSnap/core.js';
import{FBS_NAME_FREQUENCIES,STANDARD_NAME_ADDITIONS,allowedGeneratedSurname,nameKey,standardRosterNames}from'../src/main/tools/rosterGenerator/namePoolData.js';
import {rosterNameEligible,rosterNameToneCatalog,rosterToneNamePools,validateRosterNameToneCatalog} from '../src/main/tools/rosterGenerator/nameToneCatalog.js';
import {planBrothers} from '../src/main/tools/rosterGenerator/brothers.js';
const catalog=loadObservedCatalog().catalog;
test('expanded theme lists use observed or explicitly approved tokens and fit the game fields',()=>{
 for(const mix of ['latino','polynesian']){const p=mixNamePools(catalog,mix);assert.ok(p.first.length>=110);assert.ok(p.last.length>=110);assert.equal(new Set(p.first).size,p.first.length);assert.equal(new Set(p.last).size,p.last.length);for(const n of p.first)assert.ok(catalog.names.first.includes(n)&&Buffer.byteLength(n)<=17);for(const n of p.last)assert.ok((catalog.names.last.includes(n)||USER_MIX_SURNAMES[mix].includes(n))&&Buffer.byteLength(n)<=21);}
});
for(const mix of ['latino','polynesian'])test(mix+' automatically spreads first names and root surnames across fourteen full rosters',()=>{
 const pool=mixNamePools(catalog,mix),run=createNameHistory(),unavailable=new Set(),all=[];
 for(let team=0;team<14;team++){
  const local=createNameHistory(),names=[];
  for(let row=0;row<85;row++){const [f,l,s]=variedMixName(pool.first,pool.last,unavailable,mulberry32(team*85+row),mix,local,run);recordNameUsage(local,f,s);recordNameUsage(run,f,s);assert.ok(validSurname(l,s,pool.last));names.push([f,l]);}
  assert.equal(new Set(names.map(n=>n[0])).size,85);assert.ok([...local.last.values()].every(n=>n<=1));all.push(...names.map(n=>n.join(' ')));
 }
 assert.equal(new Set(all).size,1190);
 const first=[...run.first.values()],last=[...run.last.values()];assert.ok(Math.max(...first)-Math.min(...first)<=1);assert.ok(Math.max(...last)-Math.min(...last)<=2);
});
test('unavailable combinations widen naturally and saturated pools retain supported suffixes',()=>{
 const local=createNameHistory(),run=createNameHistory(),blocked=new Set(['a x']);run.first.set('b',10);run.last.set('y',10);
 const result=variedMixName(['A','B'],['X','Y'],blocked,mulberry32(3),'latino',local,run,{hyphen:false,suffix:''});assert.notEqual(result[0]+' '+result[1],'A X');assert.equal(result[2].suffix,'');
 const saturated=new Set(['a x','a y','b x','b y']);const x=variedMixName(['A','B'],['X','Y'],saturated,mulberry32(9),'polynesian',createNameHistory(),createNameHistory(),{hyphen:false,suffix:''});assert.ok(x[2].suffix||x[2].parts.length===2);assert.ok(validSurname(x[1],x[2],['X','Y']));
});
test('the automatic name spreading is seeded and isolated from a previous run',()=>{
 const sample=()=>{const pool=mixNamePools(catalog,'polynesian'),local=createNameHistory(),run=createNameHistory(),used=new Set();return Array.from({length:85},(_,row)=>{const n=variedMixName(pool.first,pool.last,used,mulberry32(500+row),'polynesian',local,run);recordNameUsage(local,n[0],n[2]);recordNameUsage(run,n[0],n[2]);return n;});};assert.deepEqual(sample(),sample());
});

test('Standard starts with schema-safe FBS and approved names',()=>{
 assert.equal(FBS_NAME_FREQUENCIES.source.teams,138);
 assert.equal(FBS_NAME_FREQUENCIES.source.uniqueAthletes,15824);
 assert.equal(FBS_NAME_FREQUENCIES.benchmarks.samples,20700);
 for(const [kind,max]of [['first',17],['last',21]]){
   const names=standardRosterNames(catalog,kind), keys=new Set(names.map(nameKey));
   assert.equal(keys.size,names.length);
   assert.ok(names.every(name=>Buffer.byteLength(name,'utf8')<=max));
   for(const name of STANDARD_NAME_ADDITIONS[kind])assert.ok(keys.has(nameKey(name)),name);
   for(const name of Object.keys(FBS_NAME_FREQUENCIES.national[kind]))assert.ok(keys.has(name),name);
   const otherTone={...catalog,names:{...catalog.names,lastByTone:{light:{MadeUp:1000}}}};
   assert.deepEqual(standardRosterNames(otherTone,kind),names);
 }
});

test('every selectable name is classified and the optional Medium mixes retain all choices', () => {
 validateRosterNameToneCatalog(catalog);
 const entries=rosterNameToneCatalog(catalog);
 for(const mix of ['latino','polynesian'])for(const tone of [4,5]){
  assert.deepEqual(rosterToneNamePools(catalog,mix,tone),mixNamePools(catalog,mix));
 }
 assert.equal(entries.first.get('daquan').tag,'dark');
 assert.equal(entries.first.get('jack').review,true);
 assert.equal(entries.first.get('jack').tag,'any');
 assert.ok([...entries.last.values()].some(entry=>entry.review));
});

test('DaQuan is never eligible for light tones, including a forced fallback draw', () => {
 for(const tone of [1,2,3]){
  const {first,last}=rosterToneNamePools(catalog,'standard',tone);
  assert.ok(!first.some(name=>nameKey(name)==='daquan'));
  const given=first.filter(name=>['aiden','daquan'].includes(nameKey(name)));
  const eligibleSurnames=last.filter(name=>nameKey(name)==='smith');
  const fallback=drawStandardRosterName(given,eligibleSurnames,new Set(),()=>0,createNameHistory(),
    'Louisiana',{hyphen:true,suffix:''});
  assert.equal(nameKey(fallback[0]),'aiden');
  assert.equal(fallback[1],'Smith');
 }
 for(const tone of [6,7,8])assert.ok(rosterNameEligible(catalog,'first','DaQuan','standard',tone));
});

test('No Light applies to requested names and punctuation variants without banning Medium eligibility', () => {
 const names=['DeAndre',"De'Andre",'Andre','Malik','Xavier','Tyrone','DeShawn','Trevon','Javon'];
 for (const tone of [1,2,3]) {
  const {first,last}=rosterToneNamePools(catalog,'standard',tone);
  for (const name of names) assert.equal(rosterNameEligible(catalog,'first',name,'standard',tone),false,name);
  const given=first.filter(name=>['james',...names.map(nameKey)].includes(nameKey(name)));
  assert.deepEqual(given,['James']);
  const result=drawStandardRosterName(given,last.filter(name=>name==='Smith'),new Set(),()=>0,createNameHistory(),
    'Louisiana',{hyphen:true,suffix:''});
  assert.deepEqual(result.slice(0,2),['James','Smith']);
 }
 assert.equal(rosterNameToneCatalog(catalog).first.get('javon').tag,'any');
 for (const tone of [4,5,6,7,8]) assert.ok(rosterNameEligible(catalog,'first','Javon','standard',tone));
 assert.ok(rosterNameEligible(catalog,'first','Jordan','standard',1));
 assert.ok(rosterNameEligible(catalog,'first','Liam','standard',1));
});

test('No Light evidence joins spellings across two cohorts and leaves a sparse or mixed history eligible', () => {
 const appearances=Array.from({length:14},(_,index)=>({
  firstToken:index%2?'Testname':'Test-name',skinTone:index<7?4:7,source:index<7?1:2,
 }));
 const spellings=['Testname','Test-name'];
 const synthetic={...catalog,names:{...catalog.names,first:[...catalog.names.first,...spellings]},appearances};
 for(const name of spellings) {
  const entry=rosterNameToneCatalog(synthetic).first.get(nameKey(name));
  assert.equal(entry.tag,'any');
  assert.equal(entry.lightEligibility.nonLight,14);
  assert.equal(entry.lightEligibility.cohorts,2);
  assert.equal(rosterNameEligible(synthetic,'first',name,'standard',2),false);
  assert.equal(rosterNameEligible(synthetic,'first',name,'standard',4),true);
 }
 for(const limited of [
  appearances.map(entry=>({...entry,source:1})),
  [...appearances,{firstToken:'Test-name',skinTone:1,source:1}],
 ]) assert.equal(rosterNameEligible({...synthetic,appearances:limited},'first','Testname','standard',2),true);
});

test('a listed compound surname must also match the tags of both components', () => {
 const synthetic={names:{last:['Gray','King','Gray-King'],lastByTone:{dark:{Gray:40}}},appearances:[]};
 assert.equal(rosterNameToneCatalog(synthetic).last.get('gray-king').tag,'any');
 assert.equal(rosterNameEligible(synthetic,'last','Gray-King','standard',2),false);
 assert.equal(rosterNameEligible(synthetic,'last','Gray-King','standard',7),true);
});

test('brothers can share a compound surname only when both components fit', () => {
 const model={catalog:{names:{last:['Gray','King'],lastByTone:{dark:{Gray:40}}},appearances:[]}};
 const pair=tone=>['Gray-King','Smith'].map((surname,row)=>({
   row,fields:{FirstName:row?'Aaron':'James',LastName:surname,PLYR_HOME_TOWN:'Atlanta',
     PLYR_HOME_STATE:'Georgia',HomePipeline:'MetroAtlanta'},
   provenance:{skinTone:tone,appearanceMix:'standard',surname:{parts:surname.split('-'),suffix:''}},
 }));
 const seed=Array.from({length:250},(_,seed)=>seed).find(seed=>planBrothers(pair(7),model,seed).size===2);
 assert.ok(Number.isInteger(seed));
 assert.equal(planBrothers(pair(2),model,seed).size,0);
});

test('Gooch is blocked in stale weighted catalogs and in plain, hyphenated, and suffixed names',()=>{
 const obsolete=['Gooch','GOOCH Jr.','Blair-Gooch','Gooch–Blair III','Gooch Jr.-Blair'];
 for(const surname of obsolete){
   assert.equal(allowedGeneratedSurname(surname),false);
   assert.equal(validSurname(surname,{parts:[surname]},[surname]),false);
 }
 assert.equal(allowedGeneratedSurname('Goocher'),true);
 assert.ok(rosterSurnamePool(catalog).names.every(allowedGeneratedSurname));
 const stale={names:{last:[...obsolete,'Blair'],lastByTone:{light:{Gooch:500,'Blair-Gooch':500,Blair:1}}}};
 const pool=rosterSurnamePool(stale);
 assert.ok(pool.names.includes('Blair'));
 assert.ok(!pool.names.some(name=>obsolete.includes(name)));
});

test('FBS frequency favors observed names and changes with hometown region',()=>{
 const first=['Colton','Jack'], last=['Smith'], plain={hyphen:false,suffix:''};
 const draw=(state,history=createNameHistory())=>{
  const rng=mulberry32(7001);
  return Array.from({length:2500},()=>drawStandardRosterName(first,last,new Set(),rng,history,state,plain)[0]);
 };
 const texas=draw('Texas'), vermont=draw('Vermont');
 assert.ok(texas.filter(name=>name==='Colton').length>vermont.filter(name=>name==='Colton').length+100);
 assert.deepEqual(draw('TX'),texas);
 const used=createNameHistory();recordNameUsage(used,'Colton',{parts:[]});
 const repeated=draw('Texas',used).filter(name=>name==='Colton').length;
 assert.ok(repeated>0&&repeated<texas.filter(name=>name==='Colton').length);
 const rng=mulberry32(7001), uncommon=['James','Unobserved'];
 assert.ok(Array.from({length:2500},()=>drawStandardRosterName(uncommon,last,new Set(),rng,createNameHistory(),null,plain)[0])
  .filter(name=>name==='Unobserved').length<5);
});

test('Standard blocks already-used full names across case, spacing and accent variants',()=>{
 const blocked=new Set([nameKey('  JOSÉ   GARCÍA  ')]);
 const generated=drawStandardRosterName(['Jose'],['Garcia','Smith'],blocked,()=>0,createNameHistory(),null,{hyphen:false,suffix:''});
 assert.deepEqual(generated.slice(0,2),['Jose','Smith']);
 assert.equal(blocked.size,2);
});
