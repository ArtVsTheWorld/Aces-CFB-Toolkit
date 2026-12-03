import {SaveReader} from './saveReader.js';
import path from 'node:path';

// Worker-local, detached metadata only. A tool's read-only session may supply
// its current inputs before SaveReader publishes verified metadata.
const reader=new SaveReader();
export const readSaveMetadata=(savePath,schemaDirectory,options)=>reader.read(savePath,schemaDirectory,options);
export const cachedSaveSchema=(savePath,schemaDirectory)=>reader.cachedSchema(savePath,schemaDirectory);

export async function readToolHomeContext(savePath,schemaPath,preparation){
  const value=await readSaveMetadata(savePath,path.dirname(schemaPath),{preparation});
  if(!value.schema.supported)throw new Error(value.schema.error);
  if(!value.context)throw new Error(value.contextError||'Home information is unavailable for this save.');
  return value.context;
}
