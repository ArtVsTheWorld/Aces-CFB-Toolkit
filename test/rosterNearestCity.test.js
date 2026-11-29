import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import {planRosterHomes,readTeamGeography} from '../src/main/tools/rosterGenerator/geography.js';
import {nearestCityEvidence,observedHomeReference,portableObservedCityReference,resolveCityReference,stockCityFromReference} from '../src/main/tools/rosterGenerator/homeCities.js';

test('hometowns use reviewed localities and Census matches ahead of a conflicting observation',()=>{
  const seattle=observedHomeReference({town:'Seattle',state:'Washington'});
  for(const [town,name,method] of [
    ['Staten Island','Brooklyn','reviewed locality'],
    ['St. Albans','New York','reviewed locality'],
    ['Elmira','Ithaca','Census place'],
    ['Syracuse','Syracuse','exact game city']
  ]){
    const home={town,state:'NewYork',nearestCity:seattle};
    home.nearestCity=observedHomeReference(home);
    assert.deepEqual(nearestCityEvidence(home),{name,state:'NewYork',method});
  }
  assert.equal(observedHomeReference({town:'Invented Town',state:'NewYork',nearestCity:seattle}),null);
});

test('local addresses resolve within their source save before they become portable City assets',async()=>{
  const tableId=5,local=tableId.toString(2).padStart(15,'0')+'0'.repeat(17);
  const file=(name,state,tableName='City')=>({tables:[{name:tableName,header:{tableId},records:[{Name:name,State:state}],readRecords:async()=>{}}]});
  const first=file('Ithaca','NewYork'),second=file('Seattle','Washington');
  assert.equal((await resolveCityReference(first,local)).name,'Ithaca');
  assert.equal(stockCityFromReference(await portableObservedCityReference(first,local)).name,'Ithaca');
  assert.equal(stockCityFromReference(await portableObservedCityReference(second,local)).name,'Seattle');
  assert.equal(await portableObservedCityReference(file('Ithaca','NewYork','Player'),local),null);
  assert.equal(await portableObservedCityReference(file('Custom Venue','NewYork'),local),null);
  assert.equal(await portableObservedCityReference(first,'0'.repeat(32)),null);
  const stock=observedHomeReference({town:'Syracuse',state:'NewYork'});
  const geography=await readTeamGeography({franchise:{tables:[]},rosters:{name:'Player[]'}},{record:{City:stock}},
    {profiles:[]});
  assert.equal(geography.schoolState,'NewYork');
});

test('live generation skips hometown packages without a verified city',()=>{
  const verified={town:'Elmira',state:'NewYork',pipeline:'BigApple'};
  verified.nearestCity=observedHomeReference(verified);
  const unknown={town:'Invented Town',state:'NewYork',pipeline:'BigApple'};
  const catalog={profiles:[{home:verified},{home:unknown}],verifiedHometownReferences:true};
  const result=planRosterHomes([{row:1},{row:2}],catalog,{localState:'NewYork',pipelines:[]},47);
  assert.deepEqual([...result.byRow.values()].map(item=>item.home),[verified,verified]);
});

test('both bundled dynasty schemas leave the native NearestCity reference available',()=>{
  for(const version of ['C27_468_2','C27_486_6']){
    const schema=JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('../resources/engine-data/'+version+'.gz',import.meta.url))));
    for(const player of [schema.schemas.find(table=>table.name==='Player'),schema.schemaMap.Player]){
      const attributes=new Map(player.attributes.map(field=>[field.name,field]));
      assert.equal(attributes.get('NearestCity').type,'City');
      assert.equal(attributes.get('NearestCity').final,undefined);
      assert.equal(attributes.get('GetAbilityValue').final,'true');
      assert.equal(attributes.get('GetOverallGrade').final,'true');
    }
  }
});
