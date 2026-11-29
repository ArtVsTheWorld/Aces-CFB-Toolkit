import fs from 'node:fs';
import {parseRef,sf} from '../equipment/openSave.js';

export const homeCityData=JSON.parse(fs.readFileSync(new URL('./data/home-cities.json',import.meta.url),'utf8'));
export const NULL_CITY_REFERENCE='0'.repeat(32);
const normalize=value=>String(value??'').normalize('NFKD').toLowerCase()
  .replace(/\bst\.?\s+/g,'saint ').replace(/[^\p{L}\p{N}]/gu,'');
const key=(town,state)=>normalize(state)+'|'+normalize(town);
const cities=new Map(),exactCities=new Map(),cityReads=new WeakMap();
for(const [assetId,name,state,displayState] of homeCityData.cities){
  const city={assetId,name,state,displayState};
  cities.set(assetId,city);
  const homeKey=key(name,state);
  exactCities.set(homeKey,exactCities.has(homeKey)?null:city);
}

const binaryReference=value=>Number.isSafeInteger(value)&&value>=0x80000000&&value<=0xffffffff?value.toString(2):null;
export function stockCityFromReference(reference){
  return typeof reference==='string'&&/^1[01]{31}$/.test(reference)?cities.get(parseInt(reference,2))??null:null;
}

function observedCityEntry(home){
  if(!home?.town?.trim())return null;
  const homeKey=key(home.town,home.state);
  const exact=exactCities.get(homeKey);
  return exact?[exact.assetId,'exact game city']:homeCityData.towns[homeKey]??null;
}

export function observedHomeReference(home){
  return binaryReference(observedCityEntry(home)?.[0]);
}

export function nearestCityEvidence(home){
  const city=stockCityFromReference(home?.nearestCity),entry=observedCityEntry(home);
  return city&&entry?.[0]===city.assetId?{name:city.name,state:city.state,method:entry[1]}:null;
}

export async function resolveCityReference(franchise,value){
  if(typeof value!=='string'||!/^[01]{32}$/.test(value)||value===NULL_CITY_REFERENCE)return null;
  const isAsset=value[0]==='1',assetId=isAsset?parseInt(value,2):null;
  const asset=isAsset?(franchise.getReferenceFromAssetId?.(assetId)??franchise.getReferenceFromAssetId?.(assetId-0x80000000)):null;
  const ref=isAsset?(asset?{tableId:asset.tableId,row:asset.rowNumber}:null):parseRef(value);
  const table=ref&&franchise.tables.find(table=>table.header.tableId===ref.tableId&&table.name==='City'&&!table.header.isArray);
  if(table){
    if(!cityReads.has(table))cityReads.set(table,table.readRecords(['Name','State','CITY_STATE']));
    await cityReads.get(table);
    const record=table.records[ref.row];
    if(record&&!record.isEmpty)return {name:sf(record,'Name'),state:sf(record,'State'),displayState:sf(record,'CITY_STATE')};
  }
  return stockCityFromReference(value);
}

// Native table/row addresses are save-local. The catalog can only carry a
// static game asset, so resolve local records before matching a stock identity.
export async function portableObservedCityReference(franchise,value){
  const stock=stockCityFromReference(value);
  if(stock)return value;
  const city=await resolveCityReference(franchise,value);
  if(!city?.name?.trim())return null;
  const known=exactCities.get(key(city.name,city.state))??exactCities.get(key(city.name,city.displayState));
  return binaryReference(known?.assetId);
}
