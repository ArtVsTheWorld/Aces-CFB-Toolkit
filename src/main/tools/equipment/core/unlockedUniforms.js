import { POSITION_GROUPS, positionGroup } from "../../../../shared/positionGroups.js";
import { selectFrequencyCandidates, shuffledFrequencyCandidates } from './frequency.js';
import { ABOVE_KNEE_PANTS, CUTOFF_PANTS, ACE_MID_LENGTH_CUTOFF, isCutoffPants, isMidLengthCutoffPosition, STANDARD_PANTS, LOWER_JERSEY_REPLACEMENTS, CUTOFF_JERSEYS, cutoffPantsConflict, uniformItem, removeCutoffTowels, removeCutoffKneeBraces, stockSleevelessConflict } from "./uniformCompatibility.js";
import { relaxedTeeJerseyConflict, RELAXED_TEE_REPLACEMENTS } from "./compatibility.js";
import {LOWEST_JERSEYS, LOWEST_UNTUCKED, hasNoUndershirt, isSleevelessHoodie, lowestJerseyFit, putLowestUndershirt} from './lowestJerseyFit.js';
export { LOWEST_JERSEYS } from './lowestJerseyFit.js';

export const DEFAULT_LOWER_JERSEY_CAPS = Object.freeze(Object.fromEntries(POSITION_GROUPS.map(group => [group, ["OL", "DT"].includes(group) ? 0 : 100])));
export const DEFAULT_CUTOFF_PANTS_CAPS = Object.freeze({ QB: 0, HB: 5, FB: 0, WR: 10, TE: 5, OL: 0, EDGE: 5, DT: 0, LB: 5, CB: 10, FS: 10, SS: 10, 'K/P': 20 });
export const DEFAULT_MID_LENGTH_PERCENT = 75;
export function normalizeMidLengthPercent(value = DEFAULT_MID_LENGTH_PERCENT) {
  if(!Number.isInteger(value)||value<0||value>100)throw Error('Mid Length share must be a whole percentage from 0 through 100.');
  return value;
}
export function normalizeUniformCaps(value, defaults, label) {
  if (value !== undefined && (!value || typeof value !== "object" || Array.isArray(value))) throw new Error(`${label}: invalid position caps.`);
  for (const group of Object.keys(value ?? {})) if (!POSITION_GROUPS.includes(group)) throw new Error(`${label}: unknown position group ${group}.`);
  return Object.fromEntries(POSITION_GROUPS.map(group => {
    const number = value?.[group] ?? defaults[group];
    if (!Number.isInteger(number) || number < 0 || number > 100 || value?.[group] === null) throw new Error(`${label}: use whole percentages from 0 through 100.`);
    return [group, number];
  }));
}
const fieldOutfits = raw => { try { return JSON.parse(raw).loadouts.filter(outfit => outfit.loadoutType === "PlayerOnField" && Array.isArray(outfit.loadoutElements)); } catch { return []; } };
const has = (outfits, slot, assets) => outfits.some(outfit => assets.has(uniformItem(outfit.loadoutElements, slot)));
const cutoffStyle = new Set([CUTOFF_PANTS,ACE_MID_LENGTH_CUTOFF]);
const compatibleJersey = 'Gear_JerseyStyle_RolledLowest_Untucked';
const sleevelessShirt = 'Gear_Undershirt_CompressionTCrewSleeveless';
const lowestReplacement = (asset, needsCutoffFit) => {
  const replacement = LOWER_JERSEY_REPLACEMENTS[asset];
  return replacement && needsCutoffFit ? compatibleJersey : replacement;
};
function adjustCutoffOutfit(elements, fallbackJersey) {
  const changes = [];
  const set = (slot, newItem) => {
    const element = elements.find(item => item.slotType === slot), oldItem = element?.itemAssetName;
    if (element) element.itemAssetName = newItem;
    else elements.push({ slotType: slot, itemAssetName: newItem });
    changes.push({ type: "cutoff-outfit", slot, oldItem: oldItem ?? "Not Equipped", newItem });
  };
  const oldJersey=uniformItem(elements,'OuterShirt'),oldShirt=uniformItem(elements,'InnerShirt');
  let jersey=CUTOFF_JERSEYS.has(oldJersey)?oldJersey:fallbackJersey;
  const shirt=hasNoUndershirt(oldShirt)?sleevelessShirt:
    relaxedTeeJerseyConflict(oldShirt,jersey)?RELAXED_TEE_REPLACEMENTS[oldShirt]:oldShirt;
  if(jersey===LOWEST_UNTUCKED && jersey!==oldJersey && isSleevelessHoodie(shirt))jersey='Gear_JerseyStyle_RolledLow';
  if(stockSleevelessConflict(shirt,jersey))jersey='Gear_JerseyStyle_RolledLow';
  if(jersey!==oldJersey)set('OuterShirt',jersey);
  if(shirt!==oldShirt)set('InnerShirt',shirt);
  return changes;
}
const needsCutoff = (style, options) => style === ABOVE_KNEE_PANTS || options.replaceStandardWithCutoff && style === STANDARD_PANTS;
function projectedCutoffConflict(outfit, options, lowering) {
  if (options.adjustOutfitForCutoff) return false;
  const elements = structuredClone(outfit.loadoutElements);
  const jersey = elements.find(element => element.slotType === 'OuterShirt');
  const next = lowering ? lowestReplacement(jersey?.itemAssetName, false) : null;
  if (next || options.rolledJerseyFix && LOWEST_JERSEYS.has(jersey?.itemAssetName)) {
    const fit = lowestJerseyFit(elements, next ?? jersey.itemAssetName, options);
    if (fit) {
      putLowestUndershirt(elements, fit);
      if (next) jersey.itemAssetName = next;
    }
  }
  return Boolean(cutoffPantsConflict(elements,{allowTowels:true}));
}
// Includes protected players in the chosen population, but never selects them.
// Single-owner rows only: a capped addition must not silently affect siblings.
export function buildUniformStylePlan(entries, options, rng, selectedLower) {
  const lowerCaps = normalizeUniformCaps(options.lowerJerseyCaps, DEFAULT_LOWER_JERSEY_CAPS, "Lower Rolled Jersey");
  const pantsCaps = normalizeUniformCaps(options.cutoffPantsCaps, DEFAULT_CUTOFF_PANTS_CAPS, "Cutoff Pants");
  const lower = selectedLower ?? new Set(), pants = new Map(), stats = [];
  const groups = new Map(), positionTeams = new Map();
  for (const entry of entries) {
    const group = positionGroup(entry.position); if (!POSITION_GROUPS.includes(group)) continue;
    const outfits = fieldOutfits(entry.raw); if (!outfits.length) continue;
    const key = JSON.stringify([entry.cohort, entry.teamIndex ?? null, group]), values = groups.get(key) ?? [];
    values.push({ ...entry, outfits }); groups.set(key, values);
  }
  for (const [key, values] of groups) {
    const [cohort, teamIndex, group] = JSON.parse(key), total = values.length;
    const existingLower = values.filter(entry => has(entry.outfits, "OuterShirt", LOWEST_JERSEYS)).length;
    const existingCutoff = values.filter(entry => has(entry.outfits, "OuterPants", cutoffStyle)).length;
    const lowerTarget = Math.floor(total * lowerCaps[group] / 100);
    if (options.lowerRolledJerseyFix && !selectedLower) {
      const lowerCandidates = values.filter(entry => entry.editable && !has(entry.outfits, "OuterShirt", LOWEST_JERSEYS) && entry.outfits.some(({loadoutElements:elements})=>{
        const jersey=lowestReplacement(uniformItem(elements,'OuterShirt'),!options.usingAceEquipmentMod&&isCutoffPants(uniformItem(elements,'OuterPants')));
        return jersey&&lowestJerseyFit(elements,jersey,options);
      }));
      for (const entry of selectFrequencyCandidates(lowerCandidates, Math.max(0, lowerTarget - existingLower), lowerCaps[group], options.fillFrequencies?.lowerJersey, rng)) lower.add(entry.visualsRow);
    }
    const candidates = [], standards = [];
    let incompatible = 0;
    if (options.cutoffPantsFix) {
      for (const entry of values) {
        if (!entry.editable || has(entry.outfits, "OuterPants", cutoffStyle)) continue;
        const pants = outfit => uniformItem(outfit.loadoutElements, "OuterPants");
        const applicable = entry.outfits.filter(outfit => needsCutoff(pants(outfit),options));
        if (!applicable.length) continue;
        if (!options.usingAceEquipmentMod && applicable.some(outfit => projectedCutoffConflict(outfit,options,lower.has(entry.visualsRow)))) {
          incompatible++;
          continue;
        }
        (applicable.some(outfit => pants(outfit) === STANDARD_PANTS) ? standards : candidates).push(entry);
      }
    }
    const row={ scope: "team", teamIndex, team: values[0].team ?? `Team ${teamIndex ?? "Unknown"}`, cohort, group, total, lowerCap: lowerCaps[group], existingLower, lowerTarget, lowerSelected: values.filter(entry => lower.has(entry.visualsRow)).length, cutoffCap: pantsCaps[group], existingCutoff, cutoffTarget: 0, cutoffSelected: 0, standardReplacements: standards.length, incompatible, protectedPlayers: values.filter(entry => !entry.editable).length };
    stats.push(row);
    if(options.cutoffPantsFix){
      const teams=positionTeams.get(group)??[];
      teams.push({row,candidates,standards,allocated:0});
      positionTeams.set(group,teams);
    }
  }
  const selected=[];
  for(const [group,teams] of positionTeams){
    const chance=pantsCaps[group];
    const target=Math.round(teams.reduce((sum,team)=>sum+team.row.total,0)*chance/100);
    const wornOrForced=teams.reduce((sum,team)=>sum+team.row.existingCutoff+team.standards.length,0);
    const seats=[];
    for(const team of teams){
      const quota=team.row.total*chance,credited=team.row.existingCutoff+team.standards.length;
      const room=Math.min(team.candidates.length,Math.ceil(quota/100)-credited);
      for(let i=0;i<room;i++)seats.push({team,priority:quota-(credited+i)*100});
    }
    // Allocate the position's remaining slots to teams furthest below their
    // share. Shuffle equal claims so team ordering never decides the rounding.
    const ordered=shuffledFrequencyCandidates(seats,rng).sort((a,b)=>b.priority-a.priority);
    for(let i=0;i<Math.min(ordered.length,target-wornOrForced);i++)ordered[i].team.allocated++;
    for(const team of teams){
      const additions=selectFrequencyCandidates(team.candidates,team.allocated,chance,options.fillFrequencies?.cutoffPants,rng);
      const winners=[...team.standards,...additions];
      team.row.cutoffTarget=Math.min(Math.ceil(team.row.total*chance/100),team.row.existingCutoff+team.standards.length+team.allocated);
      team.row.cutoffSelected=winners.length;
      selected.push(...winners);
    }
  }
  for(const entry of selected)pants.set(entry.visualsRow,CUTOFF_PANTS);
  if(options.usingAceEquipmentMod){
    const eligible=selected.filter(entry=>isMidLengthCutoffPosition(entry.position));
    const count=Math.round(eligible.length*normalizeMidLengthPercent(options.cutoffMidLengthPercent)/100);
    for(const entry of shuffledFrequencyCandidates(eligible,rng).slice(0,count))pants.set(entry.visualsRow,ACE_MID_LENGTH_CUTOFF);
  }
  return { lower, pants, stats };
}
export function applyUniformStylePlan(loadouts, originalPantsStyles, visualsRow, plan, options, lowestFits = []) {
  const changes = [];
  const restrictFit = !options.usingAceEquipmentMod;
  loadouts.forEach((outfit, index) => {
    if (restrictFit && options.cutoffPantsFix) changes.push(...removeCutoffTowels(outfit.loadoutElements).map(change => ({...change,type:'cutoff-outfit'})));
    const elements = outfit.loadoutElements;
    const outer = elements.find(element => element.slotType === 'OuterShirt');
    const oldJersey = outer?.itemAssetName;
    const willWearCutoffs = isCutoffPants(uniformItem(elements,'OuterPants'))
      || options.adjustOutfitForCutoff && plan.pants.has(visualsRow) && needsCutoff(originalPantsStyles[index],options);
    const next = plan.lower.has(visualsRow) ? lowestReplacement(oldJersey,restrictFit&&willWearCutoffs) : null;
    if (next || options.repairLowestUndershirts && LOWEST_JERSEYS.has(oldJersey)) {
      const jersey = next ?? oldJersey;
      const fit = lowestJerseyFit(elements,jersey,options);
      if (fit) {
        lowestFits.push({index,jersey,bare:fit.bare,addedCompressionTee:fit.addedCompressionTee});
        if (next) {
          outer.itemAssetName = next;
          changes.push({ type:'lower', slot:'OuterShirt', oldItem:oldJersey, newItem:next });
        }
        if (fit.original !== fit.shirt) {
          putLowestUndershirt(elements,fit);
          changes.push({ type:next?'lower':'rolled-undershirt', slot:'InnerShirt', oldItem:fit.original??'Undershirt_None', newItem:fit.shirt, ...(fit.bare?{midriffCoverage:true}:{}) });
        }
      }
    }
    if (options.cutoffPantsFix) changes.push(...removeCutoffKneeBraces(outfit.loadoutElements).map(change => ({...change,type:'cutoff-outfit'})));
    if (!plan.pants.has(visualsRow)) return;
    const original = originalPantsStyles[index];
    if (!needsCutoff(original,options)) return;
    const element = outfit.loadoutElements.find(element => element.slotType === "OuterPants");
    if (!element || ![ABOVE_KNEE_PANTS, STANDARD_PANTS].includes(element.itemAssetName)) return;
    if (restrictFit && options.adjustOutfitForCutoff) changes.push(...adjustCutoffOutfit(outfit.loadoutElements, options.cutoffOutfitJersey ?? compatibleJersey));
    if (restrictFit && cutoffPantsConflict(outfit.loadoutElements,{allowTowels:true})) return;
    const oldItem = element.itemAssetName, newItem = plan.pants.get(visualsRow);
    element.itemAssetName = newItem;
    changes.push({ type: "cutoff", slot: "OuterPants", oldItem, newItem, originalItem: original });
    changes.push(...removeCutoffKneeBraces(outfit.loadoutElements).map(change => ({...change,type:'cutoff-outfit'})));
    if (restrictFit) changes.push(...removeCutoffTowels(outfit.loadoutElements).map(change => ({...change,type:'cutoff-outfit'})));
  });
  return changes;
}
