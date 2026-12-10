import { positionGroup } from '../../../../shared/positionGroups.js';
import { equipmentColorVariant, equipmentItem } from '../catalog.js';
import { inferAccessoryColor, updateAccessoryColorAudit } from './accessoryColors.js';
import { undershirtSleeveMatcher } from './undershirtSleeves.js';
import { shuffledFrequencyCandidates } from './frequency.js';
import { canGenerateEquipment } from './generatedCompatibility.js';
import { fitLowestLoadouts, isSleevelessHoodie, LOWEST_JERSEYS, putLowestUndershirt } from './lowestJerseyFit.js';
import { uniformItem } from './uniformCompatibility.js';

// H / (non-hooded + H) <= 2%, so each hoodie needs 49 non-hooded outfits.
export const lowestHoodieAllowance = covered => Math.floor(covered / 49);
const field = parsed => parsed.loadouts.filter(outfit => outfit.loadoutType === 'PlayerOnField' && Array.isArray(outfit.loadoutElements));

export function makeLowestHoodiePlan(changes, read, options, rng) {
  const covered = new Set(), regular = new Map(), hoodies = new Map();
  const sleeveMatcher = undershirtSleeveMatcher(options);
  const requests = [], spares = new Map();
  for (const change of changes) {
    if (change.previouslyWoreLowest || (!change.lowestFits?.length && !change.lowestAlternate)) continue;
    const raw = read(change);
    if (!raw) continue;
    const parsed = JSON.parse(raw), loadouts = field(parsed);
    const lowest = loadouts.filter(({loadoutElements})=>LOWEST_JERSEYS.has(uniformItem(loadoutElements,'OuterShirt')));
    if (lowest.length) {
      if (change.lowestFits?.some(fit=>uniformItem(loadouts[fit.index]?.loadoutElements??[],'OuterShirt')===fit.jersey)
        && lowest.every(({loadoutElements})=>!isSleevelessHoodie(uniformItem(loadoutElements,'InnerShirt')))) covered.add(change.visualsRow);
      continue;
    }
    if (!change.lowestAlternate) continue;
    const {request,spare}=change.lowestAlternate;
    const jersey=request??spare;
    const fitOptions={...options,allowLowestHoodie:Boolean(request)};
    const fits=fitLowestLoadouts(loadouts,jersey,fitOptions);
    const group=positionGroup(change.target.position);
    let proposal;
    if (fits?.length) {
      const oldItems=[...new Set(loadouts.map(({loadoutElements})=>uniformItem(loadoutElements,'OuterShirt')).filter(Boolean))];
      const color=change.accessoryColors?.color??inferAccessoryColor(loadouts.flatMap(outfit=>outfit.loadoutElements),options);
      for (const fit of fits) {
        if(color&&fit.shirt!==fit.original)fit.shirt=equipmentColorVariant(fit.shirt,color,options)??fit.shirt;
        putLowestUndershirt(loadouts[fit.index].loadoutElements,fit);
      }
      const item=equipmentItem(jersey,fitOptions);
      if (canGenerateEquipment(loadouts,item,['OuterShirt'],change.target.position,fitOptions)) {
        for (const {loadoutElements} of loadouts) {
          const outer=loadoutElements.find(element=>element.slotType==='OuterShirt');
          if (outer) outer.itemAssetName=jersey;
          else loadoutElements.push({slotType:'OuterShirt',itemAssetName:jersey});
        }
        const sleeveMatch = sleeveMatcher.match(loadouts);
        proposal={change,fits,sleeveMatch,options,raw:JSON.stringify(parsed),group,hoodie:fits.some(fit=>isSleevelessHoodie(fit.shirt)),
          addition:{category:'Lowest rolled jersey',slots:['OuterShirt'],oldItems,newItem:jersey,displayName:item.displayName}};
      }
    }
    if (request) requests.push({group,proposal});
    else if (proposal&&!proposal.hoodie) {
      const choices=spares.get(group)??[];
      choices.push(proposal);
      spares.set(group,choices);
    }
  }
  const demand = new Map();
  for (const {group,proposal} of shuffledFrequencyCandidates(requests,rng)) {
    if (proposal&&!proposal.hoodie) {
      regular.set(proposal.change.visualsRow,proposal);
      covered.add(proposal.change.visualsRow);
    } else {
      // Prefer a real hoodie candidate over a spare if its cap has room.
      if (proposal&&hoodies.size<Math.floor((covered.size+requests.length)/50)) hoodies.set(proposal.change.visualsRow,proposal);
      else demand.set(group,(demand.get(group)??0)+1);
    }
  }
  let remaining=0;
  const extras=[];
  for (const [group,choices] of spares) {
    const ordered=shuffledFrequencyCandidates(choices,rng), count=demand.get(group)??0;
    demand.delete(group);
    remaining+=Math.max(0,count-ordered.length);
    extras.push(...ordered.slice(count));
    for (const proposal of ordered.slice(0,count)) regular.set(proposal.change.visualsRow,proposal);
  }
  for (const count of demand.values()) remaining+=count;
  for (const proposal of shuffledFrequencyCandidates(extras,rng).slice(0,remaining)) regular.set(proposal.change.visualsRow,proposal);
  for (const row of regular.keys()) covered.add(row);
  return {covered,regular,hoodies};
}

export function applyLowestPromotion({change,fits,addition,sleeveMatch,options}) {
  change.lowestFits=fits;
  change.unlockedChanges.push(addition);
  if (sleeveMatch.changes.length) updateAccessoryColorAudit(change,sleeveMatch.changes,options);
  if (sleeveMatch.notes.length) change.lowestSleeveNotes = sleeveMatch.notes;
  if (sleeveMatch.changes.length) change.lowestSleeveEdits = sleeveMatch.changes;
}
