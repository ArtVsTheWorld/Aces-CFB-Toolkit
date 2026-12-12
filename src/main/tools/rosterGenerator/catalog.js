import fs from 'node:fs';
import zlib from 'node:zlib';
import {createHash} from 'node:crypto';
import {CATALOG_VERSION,RATING_FIELDS,CAP_BOUNDS,validateFootballProfile} from './contract.js';
import {formulaIndex,calculateOverall} from './ratings.js';
import {homeCityData,observedHomeReference} from './homeCities.js';
import {FBS_NAME_FREQUENCIES,STANDARD_NAME_ADDITIONS} from './namePoolData.js';
import {HEAVY_ONLY_FACE_CATALOG,STOCK_GENERIC_HEADS,UNIQUE_ROSTER_HEADS} from './appearanceHeads.js';
import {loadUniquePortraits} from './appearancePortraits.js';
import {rosterNameToneCatalog,validateRosterNameToneCatalog} from './nameToneCatalog.js';

let cached;
export function prepareObservedCatalog(catalog) {
  if(catalog?.version!==CATALOG_VERSION||JSON.stringify(catalog.ratingFields)!==JSON.stringify(RATING_FIELDS)||JSON.stringify(catalog.capBounds)!==JSON.stringify(CAP_BOUNDS))throw new Error('Unsupported Roster Generator observation catalog.');
  if(!catalog.profiles?.length||!catalog.appearances?.length||!catalog.names?.first?.length||!catalog.names?.last?.length)throw new Error('Incomplete Roster Generator observations.');
  if(!Array.isArray(catalog.sources)||catalog.sources.length<2||new Set(catalog.sources.map(source=>source.id)).size!==catalog.sources.length)throw new Error('Missing or duplicate observation sources.');
  const validSource=value=>Number.isInteger(value)&&value>=0&&value<catalog.sources.length;
  const formulas=formulaIndex(catalog.formulas),profiles=catalog.profiles.map(profile=>({...validateFootballProfile(profile),overall:calculateOverall(profile,formulas)}));
  const byPosition=new Map(),byId=new Map();
  for(const profile of profiles){if(byId.has(profile.id)||!validSource(profile.source))throw new Error('Duplicate or unproven football profile.');byId.set(profile.id,profile);if(!byPosition.has(profile.position))byPosition.set(profile.position,[]);byPosition.get(profile.position).push(profile);}
  for(const appearance of catalog.appearances){
    if(appearance.source!==undefined&&(!validSource(appearance.source)||appearance.source===0))throw new Error('Unproven generated appearance source.');
    if(appearance.firstToken!==undefined&&(!catalog.names.first.includes(appearance.firstToken)||Buffer.byteLength(appearance.firstToken,'utf8')>17))throw new Error('Unverified fictional first-name/appearance pairing.');
    if(!/^Generic_/.test(appearance.fields?.GenericHeadAssetName)||appearance.fields.PLYR_GENERICHEAD!=='NoHead'||!appearance.loadouts?.length)throw new Error(`Unverified generic appearance ${appearance.id}.`);
    if(appearance.loadouts.some(loadout=>loadout.loadoutType!=='PlayerOnField'||!Array.isArray(loadout.loadoutElements)))throw new Error('Invalid observed on-field loadout.');
  }
  if(catalog.styles.some(style=>!validSource(style.source)))throw new Error('Unproven playing-style source.');
  return {catalog,formulas,profiles,byPosition,byId};
}
export function loadObservedCatalog() {
  if(!cached){
    const bytes=fs.readFileSync(new URL('./data/observed-v1.json.gz',import.meta.url));
    const catalog=JSON.parse(zlib.gunzipSync(bytes));
    catalog.names.standardAdditions=STANDARD_NAME_ADDITIONS;
    catalog.uniqueHeads=UNIQUE_ROSTER_HEADS;
    catalog.stockGenericHeads=STOCK_GENERIC_HEADS;
    catalog.uniquePortraits=loadUniquePortraits();
    for(const profile of catalog.profiles){
      const reference=observedHomeReference(profile.home);
      if(reference)profile.home.nearestCity=reference;
      else if(profile.home)delete profile.home.nearestCity;
    }
    catalog.verifiedHometownReferences=true;
    catalog.evidence.hometowns=homeCityData.evidence;
    validateRosterNameToneCatalog(catalog);
    const nameTones=rosterNameToneCatalog(catalog);
    cached=prepareObservedCatalog(catalog);
    cached.sha256=createHash('sha256').update(bytes).update(JSON.stringify(homeCityData))
      .update(JSON.stringify(STANDARD_NAME_ADDITIONS)).update(JSON.stringify(UNIQUE_ROSTER_HEADS))
      .update(JSON.stringify(STOCK_GENERIC_HEADS)).update(JSON.stringify(catalog.uniquePortraits))
      .update(JSON.stringify(HEAVY_ONLY_FACE_CATALOG))
      .update(JSON.stringify(FBS_NAME_FREQUENCIES))
      .update(JSON.stringify([Array.from(nameTones.first),Array.from(nameTones.last)])).digest('hex');
  }
  return cached;
}
