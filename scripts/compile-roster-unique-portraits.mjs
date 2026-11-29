import fs from 'node:fs';
import zlib from 'node:zlib';
import {openCfb27Save,readTables,PLAYER_TABLE_UID,TEAM_TABLE_UID} from '../src/main/services/save.js';
import {VISUALS_TABLE_UID,ROSTER_TABLE_UID,buildRosterPlayerRows} from '../src/main/tools/equipment/shared.js';
import {sf} from '../src/main/tools/equipment/openSave.js';
import {unpackRosterContainer} from '../src/main/tools/equipment/rosterCodec.js';
import {decodeRosterTdf} from '../src/main/tools/equipment/rosterTdf.js';

// Run with the same native sources as the head audit, and the publisher's
// Play Now roster. Additional Play Now files can supply conflicting evidence.
// This collects save observations without replacing the shipped stock asset map.
const [schema,official,...otherSaves]=process.argv.slice(2);
if(!schema||!official||!otherSaves.some(file=>/(?:^|[/\\])DYNASTY-/i.test(file))){
  throw Error('Pass the schema, official Play Now roster, and one or more native Dynasty saves. Other Play Now saves are optional.');
}

const library='library_icons_brt';
const observations=new Map();
function observe(head,id,presentationId,asset,source,validLibrary){
  const suffix=/^Unique_[A-Za-z0-9_'-]+_(\d+)$/.exec(head)?.[1];
  if(!suffix)return;
  const rows=observations.get(head)??[];
  const owned=Number(suffix)===presentationId&&Number(asset?.split('_').at(-1))===presentationId;
  rows.push({id,source,owned,validLibrary});
  observations.set(head,rows);
}
for(const file of [official,...otherSaves]){
  if(/(?:^|[/\\])DYNASTY-/i.test(file)){
    const {franchise}=await openCfb27Save(file,schema);
    const {players,teams,rosters}=await readTables(franchise,{players:PLAYER_TABLE_UID,teams:TEAM_TABLE_UID,rosters:ROSTER_TABLE_UID},
      {players:['GenericHeadAssetName','PLYR_PORTRAIT','PortraitSwappableLibraryPath','PortraitForceSilhouette','PresentationId','PLYR_ASSETNAME','TeamIndex']});
    for(const row of buildRosterPlayerRows(players,teams,rosters)){
      const p=players.records[row];
      observe(sf(p,'GenericHeadAssetName'),sf(p,'PLYR_PORTRAIT'),sf(p,'PresentationId'),sf(p,'PLYR_ASSETNAME'),'dynasty',
        sf(p,'PortraitSwappableLibraryPath')===library&&sf(p,'PortraitForceSilhouette')===false);
    }
  }else{
    const {document:{value:roster}}=unpackRosterContainer(fs.readFileSync(file));
    const blobs=new Map(roster.BLOB.BLOB.find(entry=>(entry.OTID??0)===0).BLBM);
    for(const player of roster.PLAY){
      const blob=blobs.get(player.PGID);
      if(blob)observe(decodeRosterTdf(zlib.gunzipSync(blob)).CHVI?.GENR,player.PSXP,player.POID,player.PEPS,file===official?'official':'roster',true);
    }
  }
  global.gc?.();
}

const candidates=[];
for(const [head,rows] of observations){
  const [{id}]=rows;
  if(!Number.isInteger(id)||id<1||id>65535||!rows.every(row=>row.id===id&&row.validLibrary))continue;
  if(!rows.some(row=>row.source==='official'&&row.owned)||!rows.some(row=>row.source==='dynasty'&&row.owned))continue;
  candidates.push([head,id]);
}
const usage=new Map();
for(const [,id] of candidates)usage.set(id,(usage.get(id)??0)+1);
const portraits=candidates.filter(([,id])=>usage.get(id)===1).sort(([a],[b])=>a<b?-1:a>b?1:0);
if(!portraits.length)throw Error('No matching portrait evidence in the source saves.');
const evidence='Exact native head and portrait agreement between the official Play Now roster (CHVI.GENR and PLAY.PSXP) and active Dynasty records with the built-in portrait library and silhouettes off.';
const outputDirectory=new URL('../outputs/roster-portrait-observations/',import.meta.url);
fs.mkdirSync(outputDirectory,{recursive:true});
const destination=new URL('unique-portraits.json.gz',outputDirectory);
fs.writeFileSync(destination,zlib.gzipSync(JSON.stringify({version:1,library,evidence,portraits}),{level:9}));
console.log(`Verified ${portraits.length} exact head-to-portrait mappings.`);
