import fs from 'node:fs';
import zlib from 'node:zlib';

const BUILT_IN_PORTRAIT_LIBRARY='library_icons_brt';

export function loadUniquePortraits(){
  const bytes=fs.readFileSync(new URL('./data/unique-portraits.json.gz',import.meta.url));
  const {version,library,portraits}=JSON.parse(zlib.gunzipSync(bytes));
  if(version!==1||library!==BUILT_IN_PORTRAIT_LIBRARY||!Array.isArray(portraits)||!portraits.length)throw Error('Invalid unique head portrait catalog.');
  const byHead=Object.create(null);
  const ids=new Set();
  for(const [head,id] of portraits){
    if(!/^Unique_[A-Za-z0-9_'-]+_\d+$/i.test(head)||!Number.isInteger(id)||id<1||id>65535||ids.has(id)||Object.hasOwn(byHead,head))throw Error('Invalid unique head portrait mapping.');
    byHead[head]=id;
    ids.add(id);
  }
  return Object.freeze(byHead);
}

export function matchedPortraitFields(face,portraits){
  const id=face.source==='unique'?portraits?.[face.id]:undefined;
  return id===undefined?null:builtInPortraitFields(id);
}

export function builtInPortraitFields(id){
  return {PLYR_PORTRAIT:id,PortraitForceSilhouette:false,PortraitSwappableLibraryPath:BUILT_IN_PORTRAIT_LIBRARY};
}
