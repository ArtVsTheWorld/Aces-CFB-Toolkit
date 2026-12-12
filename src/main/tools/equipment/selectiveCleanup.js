import fs from 'node:fs';
import {POSITION_GROUPS, positionGroup} from '../../../shared/positionGroups.js';
import {equipmentItem} from './catalog.js';
import {aceItem, ACE_RETIRED_ITEMS} from './aceInventory.js';
import {MOD_FACE_PAINT_ITEMS} from './core/facepaint.js';
import {specterItem} from './specterInventory.js';
import {isTattooElement} from './realTattooProtection.js';
import {cleatCatalog, SHOE_MODEL_SLOTS} from './cleatCatalog.js';
import {cleatEligible} from './core/cleatPolicy.js';
import {isCutoffPants, cutoffPantsConflict} from './core/uniformCompatibility.js';
import {isHangingMouthpiece} from './core/compatibility.js';
import {helmetModel, facemaskPoolForPosition, facemaskAllowedForPositions,
  requiresAxiomVisor, OAKLEY_CLEAR_VISOR} from './core/helmets.js';

// Exact additions in the compiled Unlocked 1.0 player menu minus the stock
// menu. Shared vanilla IDs can change artwork without changing the save.
// Oakley_Mirror and Oakley_mirror are different items.
const unlocked = new Set(JSON.parse(fs.readFileSync(new URL('./unlockedExclusive.json',import.meta.url),'utf8')));
const legacyUnlocked = new Set(['GearNeckpad_SkiWhite','GearNeckpad_SkiBlack','GearNeckpad_TurtleSmooth2',
  'GearNeckpad_Turtleneck_Smooth','GearNeckpad_TurtleneckWrinkle2','GearNeckpad_Turtleneck_Wrinkle',
  ...['Black','White','Primary','Secondary'].map(c=>'GearLegBase_Socks_Under_NFL_'+c)]);
const labels = {specter:'Specter',ace:'AEA',unlocked:'Unlocked'};
export function cleanupSources(options) {
  if (!Object.hasOwn(options,'cleanupSources')) return null;
  const sources = options.cleanupSources;
  if (!Array.isArray(sources) || !sources.length || sources.some(key=>typeof key!=='string'||!Object.hasOwn(labels,key))) {
    throw Error('Select at least one supported equipment mod to clean up.');
  }
  return new Set(sources);
}
export const cleanupNames = sources => [...sources].map(key=>labels[key]).join(', ');
export function cleanupOrigin(asset) {
  if (specterItem(asset)) return 'specter';
  if (asset && (aceItem(asset)?.itemName === asset || ACE_RETIRED_ITEMS.includes(asset))) return 'ace';
  if (unlocked.has(asset) || legacyUnlocked.has(asset)) return 'unlocked';
  return null;
}
const required = {
  OuterShirt:'Gear_JerseyStyle_SleeveTight', OuterPants:'GearPants_Standard',
  Shoulderpads:'Medium_Pads', InnerSocks:'Gear_Socks_Mid'
};
const slotOf = element => element.slotType ?? element.slot ??
  (/^GearFaceMask_/.test(element.itemAssetName) ? 'FaceMask' : undefined);

// Only reviewable, native slots can be cleared. Unknown or ambiguous records
// skip the player atomically rather than dropping part of a linked outfit.
export function cleanModOutfit(before, sources, {position, branding, tattoosProtected=false}) {
  const after = structuredClone(before);
  const cleaned = new Set(), reasons = new Set();
  let changes = 0, protectedInk = false;
  const skip = reason => ({reason});
  for (const layer of after.loadouts ?? []) {
    const elements = layer.loadoutElements;
    if (!Array.isArray(elements)) continue;
    const selected = elements.filter(el=>sources.has(cleanupOrigin(el?.itemAssetName)));
    if (!selected.length) continue;
    const inSlot = slot => elements.filter(el=>slotOf(el)===slot);
    const get = slot => inSlot(slot)[0]?.itemAssetName;
    const remove = new Set();
    const originalShoes = new Map(selected.map(el=>[el,el.itemAssetName]));
    const originalCutoffConflict = cutoffPantsConflict(elements);
    let helmetChanged = false, visorRemoved = false;
    for (const element of selected) {
      const asset = element.itemAssetName, source = cleanupOrigin(asset);
      const slot = slotOf(element), item = equipmentItem(asset);
      const ink = isTattooElement(element);
      if (tattoosProtected && ink) { protectedInk = true; continue; }
      if (layer.loadoutType !== 'PlayerOnField' && !(ink && layer.loadoutCategory === 'Base')) {
        return skip('Unverified equipment layer for '+asset);
      }
      const tattooSlot = ink && (/^ArmTattoo_|^CujoMatty_ArmTats_/.test(asset)
        ? ['LeftArmTattoo','RightArmTattoo'].includes(slot)
        : /^LegTattoo_/.test(asset) && ['LeftLegTattoo','RightLegTattoo'].includes(slot));
      // Face paint has its own catalog. Legacy gear is removable without
      // bringing the retired items back into the generation pools.
      const knownSlot = item?.slots.includes(slot) || tattooSlot ||
        (slot==='FacePaint' && MOD_FACE_PAINT_ITEMS.unlocked.includes(asset)) ||
        (slot==='OuterShirt' && asset==='Gear_JerseyStyle_AceModernLoose') ||
        (slot==='OuterPants' && asset==='GearPants_OnKnee');
      if (!slot || inSlot(slot).length !== 1 || !knownSlot) {
        return skip('Unverified or repeated slot for '+asset);
      }
      if (slot==='HeadWear') {
        const base = specterItem(asset)?.baseHelmet;
        if (!base || !helmetModel(base)) return skip('No verified base helmet for '+asset);
        element.itemAssetName = base;
        helmetChanged = true;
      } else if (SHOE_MODEL_SLOTS.includes(slot)) {
        if (!SHOE_MODEL_SLOTS.every(side=>selected.some(el=>slotOf(el)===side && originalShoes.get(el)===asset))) return skip('Unverified shoe pair');
        const shoe = cleatCatalog({}).find(candidate=>cleatEligible(candidate,{position,branding}));
        if (!shoe) return skip('No verified same-brand base cleat for this position');
        element.itemAssetName = shoe.itemName;
      } else if (Object.hasOwn(required,slot)) {
        element.itemAssetName = required[slot];
      } else {
        if (slot==='Visor') visorRemoved = true;
        remove.add(element);
      }
      cleaned.add(source);
      changes++;
    }
    if (helmetChanged) {
      if (!POSITION_GROUPS.includes(positionGroup(position))) return skip('Cannot verify facemask for this position');
      const helmet = get('HeadWear'), model = helmetModel(helmet);
      if ((!model.guardianCap && /^GuardianCap_GuardianXT/.test(get('GuardianCap')??'')) ||
          (!model.hangingMouthpiece && isHangingMouthpiece(get('MouthWear')))) {
        return skip('Base helmet conflicts with retained headgear');
      }
      const masks = inSlot('FaceMask');
      if (masks.length > 1) return skip('Ambiguous facemask slots');
      if (!facemaskAllowedForPositions(get('FaceMask'),helmet,[position])) {
        const replacement = facemaskPoolForPosition(helmet,position).find(mask=>
          !cleanupOrigin(mask) && !requiresAxiomVisor(helmet,mask) && facemaskAllowedForPositions(mask,helmet,[position]));
        if (!replacement || (masks.length && !equipmentItem(get('FaceMask')))) return skip('No verified facemask pairing');
        if (masks.length) masks[0].itemAssetName = replacement;
        else elements.push({slotType:'FaceMask',itemAssetName:replacement});
        reasons.add('Facemask changed to fit the base helmet.');
      }
    }
    if ((helmetChanged || visorRemoved) && requiresAxiomVisor(get('HeadWear'),get('FaceMask'))) {
      if (visorRemoved) {
        const visor = inSlot('Visor')[0];
        remove.delete(visor);
        visor.itemAssetName = OAKLEY_CLEAR_VISOR;
        reasons.add('The Axiom facemask requires a clear Oakley visor.');
      } else if (get('Visor') !== OAKLEY_CLEAR_VISOR) return skip('The base Axiom requires a clear Oakley visor');
    }
    layer.loadoutElements = elements.filter(element=>!remove.has(element));
    const remainingConflict = isCutoffPants(get('OuterPants')) && cutoffPantsConflict(layer.loadoutElements);
    if (remainingConflict && remainingConflict !== originalCutoffConflict) return skip('Cleanup would conflict with retained cutoff pants');
  }
  if (!changes) return protectedInk ? skip('Real CFB Player Tattoos protected') : {};
  if (protectedInk) reasons.add('Protected tattoos retained.');
  return {after, method:['Clean up '+cleanupNames(cleaned),...reasons].join(' · ')};
}
