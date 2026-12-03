import {mulberry32} from '../equipment/core/patcher.js';
import {sf} from '../equipment/openSave.js';
import MapperEditor from '../../../shared/mapperEditor.cjs';

const areaBySlot = {
  Visor: 'visor', FacePaint: 'face paint', MouthWear: 'mouthpiece', Towel: 'towel',
  FaceWear: 'neckwear', NeckWear: 'neckwear', Neckpad: 'neckwear',
  LeftArmWear: 'arm gear', RightArmWear: 'arm gear'
};
const optional = [
  ['FacePaint', 'FaceMarks_None'],
  ['Towel', 'Towel_None']
];
const occupied = asset => typeof asset === 'string' && asset.length > 0 && !MapperEditor.nonePlaceholder(asset)
  && asset !== 'FaceGear_BalaclavaNone';
const areas = elements => new Set(elements.filter(element => occupied(element?.itemAssetName))
  .map(element => areaBySlot[element.slotType]).filter(Boolean));
const onField = outfit => outfit?.loadoutType === 'PlayerOnField' && Array.isArray(outfit.loadoutElements);

// A donor visor stays on the outfit. Additions have to fit alongside the gear
// that is already there.
export function quickstartVisorFits(loadouts) {
  return loadouts.every(outfit => areas(outfit.loadoutElements).size < 3);
}

export function simplifyQuickstartAccessories({changes, visuals, originalVisuals, seed}) {
  const random = mulberry32((seed ^ 0x5354594c) >>> 0);
  for (const change of changes) {
    if (['K','P'].includes(change.target.position)) continue;
    const visual = visuals[change.visualsRow];
    if (!visual || visual.isEmpty) continue;
    const parsed = JSON.parse(sf(visual, 'RawData'));
    const outfits = parsed.loadouts.filter(onField);
    if (!outfits.some(outfit => areas(outfit.loadoutElements).size > 3)) continue;

    const oldRaw = originalVisuals?.get(change.visualsRow);
    const originals = oldRaw ? JSON.parse(oldRaw).loadouts.filter(onField) : [];
    // Leave some players with a busier look, and make room for players who
    // started with that many accessories.
    const allowance = random() < .35 ? 4 : 3;
    const edits = [];
    for (const [index, outfit] of outfits.entries()) {
      const present = areas(outfit.loadoutElements);
      if (present.size <= allowance) continue;
      const original = originals[index] ? areas(originals[index].loadoutElements) : new Set();
      const limit = Math.max(allowance, original.size);
      const choices = optional.slice().sort(([a], [b]) => Number(original.has(areaBySlot[a])) - Number(original.has(areaBySlot[b])));
      for (const [slot, empty] of choices) {
        if (present.size <= limit) break;
        if (!present.delete(areaBySlot[slot])) continue;
        for (const element of outfit.loadoutElements) {
          if (element.slotType !== slot || !occupied(element.itemAssetName)) continue;
          edits.push({loadout: index, slot, oldItem: element.itemAssetName, newItem: empty});
          element.itemAssetName = empty;
        }
        if (slot === 'FacePaint' && change.facePaint?.[index]) {
          change.facePaint[index] = {loadout: index, asset: empty, source: 'Quickstart simplified the outfit'};
        }
      }
    }
    if (edits.length) {
      visual.RawData = JSON.stringify(parsed);
      change.accessoryStyleCorrections = edits;
    }
  }
}
