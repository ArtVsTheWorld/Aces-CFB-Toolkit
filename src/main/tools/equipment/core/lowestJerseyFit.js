import { ACE_ULTRA_TIGHT_SLEEVES } from '../aceInventory.js';
import { UNLOCKED_ROLLED_HOODIE, equipmentItem } from '../catalog.js';
import { relaxedTeeJerseyConflict, relaxedTeeNeckwearConflict, sleeveUndershirtConflict } from './compatibility.js';
import { CUTOFF_JERSEYS, STANDARD_LOWEST_JERSEYS, isCutoffPants, stockSleevelessConflict, compatibleSleevelessShirt, hasNoUndershirt, uniformItem } from './uniformCompatibility.js';
import { shuffledFrequencyCandidates } from './frequency.js';

export const LOWEST_JERSEYS = new Set([...STANDARD_LOWEST_JERSEYS, ACE_ULTRA_TIGHT_SLEEVES]);
export { hasNoUndershirt } from './uniformCompatibility.js';
export const LOWEST_UNTUCKED = 'Gear_JerseyStyle_RolledLowest_Untucked';
export const isSleevelessHoodie = asset => /hoodie/i.test(asset ?? '');
const whiteCompressionTee = 'G_CompressionT_Crew_ShortSleeve_Basic_WHI';
const whiteBaseLayer = 'Gear_Undershirt_Ace_Compression_White';
const fieldOutfits = parsed => parsed.loadouts.filter(outfit => outfit.loadoutType === 'PlayerOnField' && Array.isArray(outfit.loadoutElements));

export function lowestJerseyFit(elements, jersey, options = {}) {
  if (!options.usingAceEquipmentMod && isCutoffPants(uniformItem(elements, 'OuterPants')) && !CUTOFF_JERSEYS.has(jersey)) return null;
  const original = uniformItem(elements, 'InnerShirt');
  const alreadyWorn = jersey === uniformItem(elements, 'OuterShirt');
  if (!alreadyWorn && isSleevelessHoodie(original)
    && (jersey === LOWEST_UNTUCKED || !options.usingAceEquipmentMod && !options.allowLowestHoodie)) return null;
  const bare = hasNoUndershirt(original);
  let shirt = original;
  let addedCompressionTee = false;
  if (!bare && stockSleevelessConflict(shirt, jersey)) {
    shirt = compatibleSleevelessShirt(shirt, jersey, options.usingAceEquipmentMod);
  } else if (!bare && !equipmentItem(shirt, options)?.slots.includes('InnerShirt') && jersey !== uniformItem(elements, 'OuterShirt')) {
    // An unknown active item cannot be verified on a different jersey.
    return null;
  }
  // Unlocked recoloring swaps this stock Relaxed T Shirt to a variant
  // that clips with Lowest unless AEA supplies the mesh fix.
  if (hasNoUndershirt(shirt) || !options.usingAceEquipmentMod && shirt === 'Undershirt_Untucked'
    || relaxedTeeJerseyConflict(shirt, jersey, options)
    || ['NeckWear', 'Neckpad', 'FaceWear'].some(slot => relaxedTeeNeckwearConflict(shirt, uniformItem(elements, slot), options))) {
    const teeFits = ['LeftArmWear', 'RightArmWear'].every(slot => !sleeveUndershirtConflict(uniformItem(elements, slot), whiteCompressionTee, options));
    addedCompressionTee = options.usingAceEquipmentMod === true && options.preferLowestCompressionTee === true && teeFits;
    if (options.usingAceEquipmentMod) shirt = addedCompressionTee ? whiteCompressionTee : whiteBaseLayer;
    else if (teeFits) shirt = whiteCompressionTee;
    else if (options.allowLowestHoodie && jersey !== LOWEST_UNTUCKED) shirt = UNLOCKED_ROLLED_HOODIE;
    else return null;
  }
  return { original, shirt, bare, addedCompressionTee };
}

export function fitLowestLoadouts(loadouts, jersey, options) {
  const fits = [];
  for (const [index,{loadoutElements:elements}] of loadouts.entries()) {
    const fit = lowestJerseyFit(elements,jersey,options);
    if (!fit) return null;
    fits.push({...fit,index,jersey});
  }
  return fits;
}

export function putLowestUndershirt(elements, fit) {
  if (fit.original === fit.shirt) return;
  const index = elements.findIndex(element => element.slotType === 'InnerShirt');
  const shirt = { slotType: 'InnerShirt', itemAssetName: fit.shirt };
  if (index === -1) elements.push(shirt);
  else elements[index] = shirt;
}

// Coverage is fitted first. Only the final accepted outfits can earn a rare
// exception, and only a shirt added over an empty slot can be taken back off.
export function allowRareMidriffs(entries, { read, write, rng, usingAceEquipmentMod }) {
  const groups = new Map();
  const byRow = new Map();
  for (const { row, bodyType, fits } of entries) {
    const entry = byRow.get(row) ?? { row, bodyType, fits: new Map() };
    byRow.set(row, entry);
    for (const fit of fits) {
      const key = `${fit.index}:${fit.jersey}`;
      if (!entry.fits.has(key)) entry.fits.set(key, fit);
    }
  }
  for (const { row, bodyType, fits } of byRow.values()) {
    const type = String(bodyType).trim().toLowerCase();
    if (type !== 'standard' && type !== 'muscular') continue;
    const raw = read(row);
    if (!raw) continue;
    const field = fieldOutfits(JSON.parse(raw));
    const lowest = field.flatMap(({ loadoutElements: elements }, index) => {
      const jersey = uniformItem(elements, 'OuterShirt');
      const fit = fits.get(`${index}:${jersey}`);
      return fit ? [{ elements, fit, shirt: uniformItem(elements, 'InnerShirt') }] : [];
    });
    if (!lowest.length) continue;
    const group = groups.get(type) ?? { total: 0, alreadyBare: 0, candidates: [] };
    groups.set(type, group);
    group.total++;
    if (lowest.some(({ shirt }) => hasNoUndershirt(shirt))) {
      group.alreadyBare++;
      continue;
    }
    if (lowest.every(({ elements, fit }) => fit.bare && (usingAceEquipmentMod || !isCutoffPants(uniformItem(elements, 'OuterPants'))))) {
      group.candidates.push({ row, indexes:lowest.map(({fit})=>fit.index) });
    }
  }
  const bareRows = new Set();
  for (const { total, alreadyBare, candidates } of groups.values()) {
    const remaining = Math.max(0, Math.floor(total * 2 / 100) - alreadyBare);
    for (const { row, indexes } of shuffledFrequencyCandidates(candidates, rng).slice(0, remaining)) {
      const parsed = JSON.parse(read(row));
      const outfits = fieldOutfits(parsed);
      for (const index of indexes) {
        const outfit = outfits[index];
        outfit.loadoutElements = outfit.loadoutElements.filter(element => element.slotType !== 'InnerShirt');
      }
      write(row, JSON.stringify(parsed));
      bareRows.add(row);
    }
  }
  return bareRows;
}
