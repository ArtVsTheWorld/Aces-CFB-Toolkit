import fs from 'node:fs';
import path from 'node:path';
import {saveFingerprint} from '../tools/jersey/planStore.js';

const tools=new Set(['freshman-equipment','equipment-quickstart','equipment-patcher','player-dna','jersey-renumber','jersey-no-duplicates','team-boost','nil-toggle','dealbreaker-fixer','automatic-force-win','roster-generator','commentary-id']);
// Only detached settings DTOs are retained. Preview/Apply never use this cache.
export class EquipmentSettingsCache {
  constructor(memoryFile,{maxEntries=tools.size,maxBytes=16*1024*1024}={}){
    this.memoryFile=memoryFile;this.maxEntries=maxEntries;this.maxBytes=maxBytes;this.entries=new Map();this.bytes=0;this.epoch=0;
  }
  clear(){this.entries.clear();this.bytes=0;this.epoch++;}
  signature(payload,preparation){
    return JSON.stringify([preparation?.savePath??path.resolve(payload.savePath),preparation?.fingerprint??saveFingerprint(payload.savePath),preparation?.schemaPath??path.resolve(payload.schemaPath),preparation?.schemaFingerprint??saveFingerprint(payload.schemaPath),this.memoryFile&&fs.existsSync(this.memoryFile)?saveFingerprint(this.memoryFile):null,payload.toolId,payload.options??{}]);
  }
  async read(payload,prepare,onHit=()=>{},preparation){
    // Analysis also depends on an external commentary map that can be edited in place.
    if(!tools.has(payload.toolId)||payload.toolId==='commentary-id'&&!payload.options?.scopeCatalogOnly)return prepare();
    const signature=this.signature(payload,preparation),cached=this.entries.get(signature);
    if(cached){this.entries.delete(signature);this.entries.set(signature,cached);onHit();return structuredClone(cached.value);}
    const epoch=this.epoch,value=await prepare();
    const after=this.signature(payload,preparation);
    // A first read can migrate tracking. Do not cache across any such change.
    if(after!==signature||epoch!==this.epoch)return value;
    const remember=()=>{
      if(epoch!==this.epoch)return;
      const copy=structuredClone(value),bytes=Buffer.byteLength(JSON.stringify(copy));
      if(bytes>this.maxBytes)return;
      this.bytes-=this.entries.get(signature)?.bytes??0;
      this.entries.set(signature,{value:copy,bytes});this.bytes+=bytes;
      while(this.entries.size>this.maxEntries||this.bytes>this.maxBytes){const key=this.entries.keys().next().value;this.bytes-=this.entries.get(key).bytes;this.entries.delete(key);}
    };
    if(preparation)preparation.onVerified(remember);
    else remember();
    return value;
  }
}
