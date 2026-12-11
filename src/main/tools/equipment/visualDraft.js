import { sf } from './openSave.js';
import {isDeepStrictEqual} from 'node:util';
import {isTattooElement, tattooLayers} from './realTattooProtection.js';
import { prepareVisualWrite, tryPreparedVisualWrite } from './visualStorage.js';
import { toolProgressCount } from '../../services/toolProgress.js';
import { allowRareMidriffs } from './core/lowestJerseyFit.js';
import { applyLowestPromotion, lowestHoodieAllowance, makeLowestHoodiePlan } from './core/lowestHoodies.js';
import MapperEditor from '../../../shared/mapperEditor.cjs';

export const isNonePlaceholder = element => MapperEditor.nonePlaceholder(element?.itemAssetName);
export function removeNonePlaceholders(parsed, protectTattoos = false) {
  let removed = 0;
  for (const loadout of parsed?.loadouts ?? []) {
    if (!Array.isArray(loadout?.loadoutElements)) continue;
    loadout.loadoutElements = loadout.loadoutElements.filter(element => {
      if (!isNonePlaceholder(element) || protectTattoos && isTattooElement(element)) return true;
      removed++; return false;
    });
  }
  return removed;
}

// Passes share drafts, not the fixed native pool. A player's complete proposed
// appearance is either accepted once or left entirely unchanged.
export function createVisualDraft(table, protectedTattoos = new Set()) {
  const pending = new Map();
  const records = table.records.map(record => !record ? record : new Proxy(record, {
    get(target, key) { return key === 'RawData' && pending.has(target.index) ? pending.get(target.index) : Reflect.get(target, key, target); },
    set(target, key, value) {
      if (key !== 'RawData') throw new Error('An equipment draft may only change appearance data.');
      pending.set(target.index, value); return true;
    }
  }));
  return { table: new Proxy(table, { get(target, key) { return key === 'records' ? records : Reflect.get(target, key, target); } }), original: table, pending, protectedTattoos };
}

export function finalizeVisualDraft(draft, lowestPlan, preservePlaceholders) {
  const proposals = [], skippedRows = new Set(), assignments = [];
  const deferred = [];
  let removed = 0, visited = 0;
  const checkTattoos = (row, before, after) => !draft.protectedTattoos.has(row) ||
    isDeepStrictEqual(tattooLayers(JSON.parse(before)), tattooLayers(after));
  for (const [row, raw] of draft.pending) {
    const promotion=lowestPlan?.regular.get(row), hoodie=lowestPlan?.hoodies.get(row);
    const parsed = JSON.parse(promotion?.raw??raw);
    if (!preservePlaceholders?.has(row)) removed += removeNonePlaceholders(parsed, draft.protectedTattoos.has(row));
    const value = JSON.stringify(parsed), record = draft.original.records[row], oldValue = sf(record, 'RawData');
    if (!checkTattoos(row, oldValue, parsed)) {
      skippedRows.add(row);
      draft.pending.delete(row);
      continue;
    }
    draft.pending.set(row, value);
    if (hoodie) deferred.push({row,record,oldValue,value,hoodie});
    else if (value !== oldValue) proposals.push({ ...prepareVisualWrite(record, value), oldValue, promotion });
    toolProgressCount(++visited, draft.pending.size, 'Checking equipment storage…');
  }
  // Release unneeded continuations before considering growing appearances.
  // Apply receives this same accepted order and never makes new skip decisions.
  proposals.sort((a, b) => a.delta - b.delta || a.record.index - b.record.index);
  visited = 0;
  let acceptedCovered=0;
  const accept = (proposal, promotion) => {
    const row = proposal.record.index;
    if (!tryPreparedVisualWrite(proposal)) return false;
    draft.pending.set(row,proposal.value);
    assignments.push({ table: 'visuals', row, field: 'RawData', oldValue: proposal.oldValue, newValue: proposal.value });
    if(promotion)applyLowestPromotion(promotion);
    return true;
  };
  const skip = row => { skippedRows.add(row); draft.pending.delete(row); };
  for (const proposal of proposals) {
    const row=proposal.record.index;
    if (!accept(proposal,proposal.promotion)) skip(row);
    else if (lowestPlan?.covered.has(row)) acceptedCovered++;
    toolProgressCount(++visited, proposals.length, 'Fitting equipment changes…');
  }
  let hoodieSlots=lowestHoodieAllowance(acceptedCovered);
  for(const {row,record,oldValue,value,hoodie} of deferred){
    if(hoodieSlots>0){
      const parsed=JSON.parse(hoodie.raw);removed+=removeNonePlaceholders(parsed,draft.protectedTattoos.has(row));
      if(checkTattoos(row,oldValue,parsed)&&accept({...prepareVisualWrite(record,JSON.stringify(parsed)),oldValue},hoodie)){
        hoodieSlots--;
        continue;
      }
    }
    if(value!==oldValue&&!accept({...prepareVisualWrite(record,value),oldValue}))skip(row);
  }
  return { skippedRows, assignments, placeholdersRemoved: removed };
}

export function finalizeRandomizedVisualDraft(draft, changes, options, rng) {
  const plan=options.usingUnlockedMod&&!options.usingAceEquipmentMod
    ? makeLowestHoodiePlan(changes,change=>draft.pending.get(change.visualsRow),options,rng)
    : undefined;
  return finalizeVisualDraft(draft,plan);
}

export function sortVisualAssignments(assignments, accepted) {
  const order = new Map(accepted.map((change, index) => [change.row, index]));
  return assignments.sort((a, b) => order.get(a.row) - order.get(b.row));
}

export function allowAcceptedLowestMidriffs(assignments, visuals, entries, options) {
  if (!entries.length) return new Set();
  const accepted = new Map(assignments.map(assignment => [assignment.row, assignment]));
  // Dropping an added shirt can only shrink an accepted record. Keep its
  // accepted write order and do not spend the allowance on capacity skips.
  return allowRareMidriffs(entries,{
    ...options,
    read:row=>accepted.get(row)?.newValue,
    write:(row,raw)=>{ accepted.get(row).newValue=raw; visuals[row].RawData=raw; }
  });
}

export function retainRandomizerResults(result, skippedRows) {
  const skipped = result.changes.filter(change => skippedRows.has(change.visualsRow));
  result.changes = result.changes.filter(change => !skippedRows.has(change.visualsRow));
  // Capacity skips are represented by a count, never individual player notices.
  result.storageSkipped = skipped.length;
  for (const [counter, predicate] of Object.entries({
    fcsChanged: change => change.isFcs, vanillaPlayersChanged: change => change.vanillaChanges?.length, unlockedPlayersChanged: change => change.unlockedChanges?.length,
    rawPlayersChanged: change => change.rawChanges?.length, equipmentTruckPlayersChanged: change => change.equipmentTruckChanges?.length,
    noDripPlayers: change => change.noDrip
  })) if (counter in result) result[counter] = result.changes.filter(predicate).length;
  result.brandCorrections = result.changes.reduce((sum, change) => sum + (change.brandCorrections?.length ?? 0), 0);
  return skipped;
}

export function retainPatcherResults(fixes, players, visualsTableId, skippedRows, assignments) {
  if (!skippedRows.size) return;
  const skippedPlayers = new Set(players.flatMap((record, row) => {
    if (!record || record.isEmpty) return [];
    const ref = record.CharacterVisuals;
    if (typeof ref !== 'string' || !/^[01]{32}$/.test(ref)) return [];
    return parseInt(ref.slice(0, 15), 2) === visualsTableId && skippedRows.has(parseInt(ref.slice(15), 2)) ? [row] : [];
  }));
  for (const [key, value] of Object.entries(fixes)) if (key.endsWith('Changes') && Array.isArray(value)) fixes[key] = value.filter(change => !skippedPlayers.has(change.row));
  const counters = { cleatColorPlayersChanged:'cleatColorChanges', pantsPlayersChanged:'pantsChanges', helmetPlayersChanged:'helmetChanges', rolledJerseyPlayersChanged:'rolledJerseyChanges', sockPlayersChanged:'sockChanges', unlockedSockPlayersChanged:'unlockedSockChanges', sleeveCompatibilityPlayersChanged:'sleeveCompatibilityChanges', nikeThighPadPlayersChanged:'nikeThighPadChanges', visorPlayersChanged:'visorChanges', oakleyVisorPlayersChanged:'oakleyVisorChanges', unlockedRecolorPlayersChanged:'unlockedRecolorChanges', unlockedMouthpiecePlayersChanged:'unlockedMouthpieceChanges', existingMouthpieceColorsChanged:'existingMouthpieceColorChanges', unlockedTattooPlayersChanged:'unlockedTattooChanges', clearedTattooPlayers:'clearedTattooChanges' };
  for (const [counter, list] of Object.entries(counters)) fixes[counter] = new Set((fixes[list] ?? []).map(change => change.row)).size;
  fixes.visualsChanged = assignments.length;
  // Pre-fit population projections no longer describe the accepted run.
  for (const key of ['populationSafeguards','unlockedTattooPopulation','helmetPopulation','helmetBalance']) fixes[key] = null;
  fixes.uniformPopulation = [];
}
