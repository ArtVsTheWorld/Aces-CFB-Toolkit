import fs from 'node:fs';
import path from 'node:path';
import maddenPkg from 'madden-franchise';
import {resolveBundledSchemaForHeader,inspectSaveSchema} from './save.js';
import {readHomeContext,homeContextFromFranchise} from './homeContext.js';
import {equipmentDynastyId} from './quickstartMemory.js';
import {saveFingerprint} from '../tools/jersey/planStore.js';
import {isRosterContainer} from '../tools/equipment/rosterCodec.js';
import {toolProgress} from './toolProgress.js';
const Franchise=maddenPkg.default||maddenPkg;

// Only detached metadata is cached. Requests in a preparation share its
// before/after byte checks and can borrow its read-only Franchise instance.
export class SaveReader {
  constructor(){this.cache=new Map();}
  async read(savePath,schemaDirectory,{identityOnly=false,onParsed,preparation}={}){
    toolProgress(5,'Checking selected save…');
    if(preparation&&(preparation.savePath!==path.resolve(savePath)||path.dirname(preparation.schemaPath)!==path.resolve(schemaDirectory)))preparation=null;
    const fingerprint=preparation?.fingerprint??saveFingerprint(savePath),key=path.resolve(schemaDirectory)+'|'+fingerprint;
    const cached=this.cache.get(key);
    const schemaCovered = schemaPath => preparation && path.resolve(schemaPath)===preparation.schemaPath;
    const fingerprintSchema = schemaPath => schemaCovered(schemaPath) ? preparation.schemaFingerprint : saveFingerprint(schemaPath);
    const matchesSchema=!cached?.value.schema.supported||!preparation||fingerprintSchema(cached.value.schema.path)===cached.schemaFingerprint;
    if(cached&&matchesSchema&&(!cached.value.schema.supported||(!onParsed&&(identityOnly||cached.value.context!==undefined||cached.value.contextError))))return structuredClone(cached.value);
    const opened=await preparation?.opened;
    const header=Buffer.alloc(80);
    if(!opened){const descriptor=fs.openSync(savePath,'r');try{fs.readSync(descriptor,header,0,80,0);}finally{fs.closeSync(descriptor);}}
    let schema,schemaFingerprint=null,context,contextError,dynastyId=null,franchise;
    if(isRosterContainer(header)){
      schema=inspectSaveSchema(savePath,schemaDirectory);
      if(schema.supported){
        schemaFingerprint=fingerprintSchema(schema.path);
        if(!identityOnly)context=await readHomeContext(savePath,schema.path);
      }
    }else{
      try{
        // Constructor inflates once. Public settings + parse reuse that same
        // instance after checking the bundled schema, instead of opening again.
        franchise=opened?.franchise??new Franchise(savePath,{autoParse:false,saveOnChange:false});
        const meta=franchise.expectedSchemaVersion??{},match=resolveBundledSchemaForHeader(franchise.gameYear,meta.major,meta.minor);
        const part=value=>Number.isFinite(Number(value))?Number(value):'?';
        const detected=`C${part(franchise.gameYear)}_${part(meta.major)}_${part(meta.minor)}`;
        if(!match){schema={version:detected,supported:false,error:`Save Version: ${detected} · Unsupported. Ace's CFB Toolkit will not guess a schema or modify this save.`};}
        else{
          const schemaPath=path.join(schemaDirectory,`${match.version}.gz`);
          if(!fs.existsSync(schemaPath))throw Error(`The bundled ${match.version} schema is missing. Reinstall Ace's CFB Toolkit.`);
          schema={...match,saveHeader:detected,path:schemaPath,supported:true};
        }
      }catch(error){schema={version:'Unknown',supported:false,error:error.message};}
      if(schema.supported){
        schemaFingerprint=fingerprintSchema(schema.path);
        if(!opened){
          toolProgress(35,'Reading dynasty information…');
          franchise.settings={schemaDirectory,schemaOverride:{major:schema.major,minor:schema.minor,gameYear:schema.gameYear,path:schema.path}};
          await new Promise((resolve,reject)=>{franchise.once('ready',resolve);franchise.once('error',reject);try{franchise.parse();}catch(error){reject(error);}});
        }
        if(identityOnly){try{dynastyId=await equipmentDynastyId(franchise);}catch{}}
        else{
          toolProgress(65,'Reading teams and season…');
          try{context=await homeContextFromFranchise(franchise,{primeSettings:Boolean(onParsed)});dynastyId=context.dynastyId;}
          catch(error){contextError=error.message;try{dynastyId=await equipmentDynastyId(franchise);}catch{}}
        }
      }
    }
    toolProgress(92,'Verifying selected save…');
    if(!preparation&&saveFingerprint(savePath)!==fingerprint)throw Error('The save changed while loading. Select it again.');
    if(schema.supported&&!schemaCovered(schema.path)&&saveFingerprint(schema.path)!==schemaFingerprint)throw Error('The save schema changed while loading. Select the save again.');
    const value={schema,dynastyId,context,contextError,fingerprint};
    const remember=()=>{
      this.cache.set(key,{schemaFingerprint,value});
      while(this.cache.size>64)this.cache.delete(this.cache.keys().next().value);
    };
    if(preparation)preparation.onVerified(remember);
    else{
      if(franchise&&schema.supported)onParsed?.(savePath,schema.path,fingerprint,franchise,schemaFingerprint);
      remember();
    }
    return structuredClone(value);
  }
  cachedSchema(savePath,schemaDirectory){
    const key=path.resolve(schemaDirectory)+'|'+saveFingerprint(savePath);
    return this.cache.get(key)?.value.schema;
  }
}
