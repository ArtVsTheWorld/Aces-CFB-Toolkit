import { positionGroup } from '../../../../shared/positionGroups.js';
import { cleatCatalog, cleatCatalogItem, SHOE_MODEL_SLOTS } from '../cleatCatalog.js';
import { normalBrand } from '../catalog.js';
import { parseRef, sf } from '../openSave.js';

const lowOnly = {low:100};
const skill = {low:95,mid:5};
const defensiveLine = {low:85,mid:12,high:3};
const offensiveLine = {mid:75,high:25};
export const CLEAT_VARIETY_THRESHOLD = .12;
const positions = {
  DB:lowOnly, CB:lowOnly, S:lowOnly, FS:lowOnly, SS:lowOnly, SAFETY:lowOnly, WR:lowOnly, 'K/P':lowOnly,
  QB:skill, HB:skill, FB:skill, TE:skill, LB:skill, ILB:skill, OLB:skill,
  EDGE:defensiveLine, DT:defensiveLine, DL:defensiveLine, LEDGE:defensiveLine, REDGE:defensiveLine,
  OL:offensiveLine, IOL:offensiveLine, OT:offensiveLine, OG:offensiveLine
};
export const cleatHeightWeights = position => positions[positionGroup(String(position ?? '').trim())] ?? {};
const heightFor = (candidates, weights, random) => {
  const available = new Set(candidates.map(item=>item.height));
  const weighted = Object.entries(weights).filter(([height,weight])=>available.has(height)&&weight>0);
  let roll = random() * weighted.reduce((sum,[,weight])=>sum+weight,0);
  return weighted.find(([,weight])=>(roll-=weight)<0)?.[0];
};
const choose = (items, random) => items.length ? items[Math.floor(random()*items.length)] : undefined;
export function cleatEligible(item, target) {
  return Boolean(item?.automatic && item.brand === normalBrand(target.branding) &&
    cleatHeightWeights(target.position)[item.height]);
}
export function chooseAutomaticCleat(items, target, random, usage) {
  const available = items.filter(item=>cleatEligible(item,target));
  if (!available.length) return undefined;
  const height = heightFor(available,cleatHeightWeights(target.position),random);
  return chooseByUsage(available.filter(item=>item.height===height),random,usage);
}
function chooseByUsage(items,random,usage) {
  if (!usage) return choose(items,random);
  const least = Math.min(...items.map(item=>usage.count(item.family)));
  return choose(items.filter(item=>usage.count(item.family)===least),random);
}

const shoe = (elements,slot) => elements.find(item=>item.slotType===slot);
function existingPair(elements,options) {
  const pair = SHOE_MODEL_SLOTS.map(slot=>shoe(elements,slot));
  const items = pair.map(element=>cleatCatalogItem(element?.itemAssetName,options));
  if (!items[0] || !items[1] || items[0].family!==items[1].family || items[0].height!==items[1].height) return null;
  return {item:items[0],items,pair};
}
export const keepExistingCleats = (elements, options) => SHOE_MODEL_SLOTS.some(slot=>{
  const item = cleatCatalogItem(shoe(elements,slot)?.itemAssetName,options);
  return item?.height === 'review' || Boolean(item?.assignmentIssue);
});
const catalogPair = item => SHOE_MODEL_SLOTS.map(slotType=>({slotType,itemAssetName:item.itemName}));
export function setCleatPair(elements,pair) {
  for (const incoming of pair) {
    const index = elements.findIndex(element=>element.slotType===incoming.slotType);
    if (index===-1) elements.push(structuredClone(incoming));
    else elements[index]=structuredClone(incoming);
  }
}

export function createCleatOutfitter(options) {
  const donorCache = new WeakMap(), catalogs = new Map();
  function forPosition(target) {
    const key = normalBrand(target.branding)+'|'+target.position;
    if (!catalogs.has(key)) catalogs.set(key,cleatCatalog(options).filter(item=>cleatEligible(item,target)));
    return catalogs.get(key);
  }
  const donorPair = (donor,index) => {
    if (!donorCache.has(donor)) donorCache.set(donor, donor.visuals.loadouts.map(({loadoutElements})=>existingPair(loadoutElements,options)));
    return donorCache.get(donor)[index];
  };
  function outfit(loadouts,target,candidates,preferred,random,usage) {
    const audits = [], donors = new Set(), catalog = forPosition(target);
    if (!catalog.length) return {audits,donors};
    for (const [index,{loadoutElements:elements}] of loadouts.entries()) {
      if (keepExistingCleats(elements,options)) continue;
      const height = heightFor(catalog,cleatHeightWeights(target.position),random);
      const allowed = item => item?.height===height && cleatEligible(item,target);
      const pairs = list => [...new Set(list)].flatMap(donor=>{
        const found = donorPair(donor,index);
        return found?.items.every(allowed) ? [{...found,donor,family:found.item.family}] : [];
      });
      const favorite = pairs(preferred)[0];
      const alternatives = favorite && (!usage || !usage.common(favorite.family)) ? []
        : pairs(candidates).filter(choice=>!favorite||choice.family!==favorite.family && usage.count(choice.family)<usage.count(favorite.family));
      const choice = chooseByUsage(alternatives,random,usage) ?? favorite;
      let reason;
      let pair = choice?.pair;
      if (pair) {
        donors.add(choice.donor);
        reason = favorite && choice !== favorite ? 'Less-used same-brand donor cleats for team variety' : 'Compatible donor cleats';
      } else {
        const original = existingPair(elements,options);
        if (original?.items.every(allowed)) continue;
        const candidate = chooseByUsage(catalog.filter(item=>item.height===height),random,usage);
        if (!candidate) continue;
        pair = catalogPair(candidate);
        reason = 'Verified same-brand catalog fallback';
      }
      for (const element of pair) {
        const oldItem = shoe(elements,element.slotType)?.itemAssetName;
        if (oldItem !== element.itemAssetName) audits.push({loadout:index,slot:element.slotType,
          oldItem:oldItem??'Missing',newItem:element.itemAssetName,reason,
          ...(choice ? {donorRow:choice.donor.row} : {})});
      }
      setCleatPair(elements,pair);
    }
    return {audits,donors};
  }
  return outfit;
}

export function projectedCleatUsage(players,visuals,visualsTableId,options) {
  const teams = new Map(), byVisual = new Map();
  const keyFor = (row,record) => options.cleatTeamNames?.get(row) ?? sf(record,'TeamIndex');
  const getTeam = key => {
    if (!teams.has(key)) teams.set(key,{total:0,families:new Map()});
    return teams.get(key);
  };
  const adjust = (team,families,step) => {
    for (const family of families) {
      team.total += step;
      team.families.set(family,(team.families.get(family)??0)+step);
    }
  };
  const familiesOf = loadouts => loadouts.flatMap(({loadoutElements})=>{
    const main = SHOE_MODEL_SLOTS.map(slot=>shoe(loadoutElements,slot)?.itemAssetName).find(Boolean);
    return main ? [cleatCatalogItem(main,options)?.family ?? main] : [];
  });
  for (const [row, record] of players.entries()) {
    if (!record || record.isEmpty || options.cleatRosterRows && !options.cleatRosterRows.has(row)) continue;
    const ref = parseRef(sf(record,'CharacterVisuals'));
    if (ref?.tableId!==visualsTableId) continue;
    if (!byVisual.has(ref.row)) {
      let outfits;
      try {outfits=JSON.parse(sf(visuals[ref.row],'RawData'))?.loadouts;} catch {}
      const onField = outfits?.filter(item=>item?.loadoutType==='PlayerOnField'&&Array.isArray(item.loadoutElements)) ?? [];
      byVisual.set(ref.row,familiesOf(onField));
    }
    adjust(getTeam(keyFor(row,record)),byVisual.get(ref.row),1);
  }
  return (row,record,visualRow) => {
    const team = getTeam(keyFor(row,record)), originals = byVisual.get(visualRow) ?? [];
    return {
      count:family=>team.families.get(family)??0,
      common:family=>(team.families.get(family)??0)>=Math.max(1,team.total*CLEAT_VARIETY_THRESHOLD),
      update(loadouts) {
        adjust(team,originals,-1);
        adjust(team,familiesOf(loadouts),1);
      }
    };
  };
}
