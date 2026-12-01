import fs from 'node:fs';
import {stripSuffix} from '../commentary/matcher.js';

// Public aggregate counts are bundled so generation stays offline and seeded.
// SSA: https://www.ssa.gov/OACT/babynames/limits.html
// Census: https://www.census.gov/topics/population/genealogy/data/2020_names.html
export const NAME_FREQUENCIES=JSON.parse(fs.readFileSync(new URL('./data/name-frequencies.json',import.meta.url),'utf8'));
export const FBS_NAME_FREQUENCIES=JSON.parse(fs.readFileSync(new URL('./data/fbs-name-frequencies.json',import.meta.url),'utf8'));
export const nameKey = name => String(name ?? '').normalize('NFKD').replace(/\p{M}/gu,'')
  .replace(/[’ʼ]/gu,"'").trim().replace(/\s+/gu,' ').toLowerCase();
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

const standardPools = new WeakMap();
export function standardRosterNames(catalog, kind) {
  if (!standardPools.has(catalog)) standardPools.set(catalog, {});
  const stored = standardPools.get(catalog);
  if (stored[kind]) return stored[kind];
  const limit = kind === 'first' ? 17 : 21;
  const names = new Map();
  const sources = [
    Object.values(FBS_NAME_FREQUENCIES.national[kind]).map(([name]) => name),
    catalog.names[kind] ?? [],
    catalog.names.standardAdditions?.[kind] ?? [],
  ];
  for (const source of sources) for (const name of source) {
    const key = nameKey(name);
    if (key && !names.has(key) && Buffer.byteLength(name) <= limit &&
        (kind === 'first' || allowedGeneratedSurname(name))) names.set(key, name);
  }
  stored[kind] = Object.freeze([...names.values()].sort());
  return stored[kind];
}
