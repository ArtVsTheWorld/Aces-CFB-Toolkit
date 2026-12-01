import test from'node:test';import assert from'node:assert/strict';
import{loadObservedCatalog}from'../src/main/tools/rosterGenerator/catalog.js';import{mixNamePools,USER_MIX_SURNAMES}from'../src/main/tools/rosterGenerator/appearanceMixes.js';
import{createNameHistory,recordNameUsage,variedMixName,validSurname,rosterSurnamePool,drawStandardRosterName}from'../src/main/tools/rosterGenerator/names.js';import{mulberry32}from'../src/main/tools/longSnap/core.js';
import{FBS_NAME_FREQUENCIES,STANDARD_NAME_ADDITIONS,allowedGeneratedSurname,nameKey,standardRosterNames}from'../src/main/tools/rosterGenerator/namePoolData.js';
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

test('Standard uses schema-safe FBS and approved names without narrowing the pool by skin tone',()=>{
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
