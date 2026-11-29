import fs from 'node:fs';
import {stripSuffix} from '../commentary/matcher.js';

const additions=JSON.parse(fs.readFileSync(new URL('./data/standard-name-additions.json',import.meta.url),'utf8'));

export function allowedGeneratedSurname(value) {
  return !String(value??'').split(/[-\u2010-\u2015]/u).some(part=>stripSuffix(part).toLowerCase()==='gooch');
}

for(const [kind,maxBytes] of [['first',17],['last',21]]){
  const names=additions[kind];
  if(!Array.isArray(names)||!names.length||new Set(names.map(name=>name.toLowerCase())).size!==names.length||
    names.some(name=>!/^\p{L}+(?:['’-]\p{L}+)*$/u.test(name)||Buffer.byteLength(name,'utf8')>maxBytes||
      (kind==='last'&&!allowedGeneratedSurname(name))))throw Error('Invalid approved Standard roster names.');
  Object.freeze(names);
}
export const STANDARD_NAME_ADDITIONS=Object.freeze(additions);
