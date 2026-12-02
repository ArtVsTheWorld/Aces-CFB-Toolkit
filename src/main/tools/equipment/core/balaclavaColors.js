import { isDeepStrictEqual } from 'node:util';
import { equipmentColorVariant, equipmentItem } from '../catalog.js';
import { enforceEquipmentCompatibility } from './compatibility.js';

const slotOf = element => element.slotType ?? element.slot;
export const isRecolorableBalaclava = asset => /^FaceGear_Balaclava(?:OverNose|UnderLip)(?:_|$)/i.test(asset ?? '');

export function matchWornBalaclavas(loadouts, options) {
  if (!options.usingUnlockedMod) return;
  for (const { loadoutElements: elements } of loadouts) {
    const shirt = elements.find(element => slotOf(element) === 'InnerShirt');
    const colors = equipmentItem(shirt?.itemAssetName, options)?.semantic.colors;
    if (colors?.length !== 1) continue;
    const edits = elements.flatMap((element, index) => {
      if (slotOf(element) !== 'FaceWear' || !isRecolorableBalaclava(element.itemAssetName)) return [];
      const asset = equipmentColorVariant(element.itemAssetName, colors[0], options);
      const variant = equipmentItem(asset, options);
      return asset && asset !== element.itemAssetName && variant?.slots.includes('FaceWear') &&
        variant.semantic.colors.length === 1 && variant.semantic.colors[0] === colors[0] ? [{index, asset}] : [];
    });
    if (!edits.length) continue;
    const before = enforceEquipmentCompatibility(structuredClone(elements), options);
    const proposed = structuredClone(elements);
    for (const { index, asset } of edits) proposed[index].itemAssetName = asset;
    const after = enforceEquipmentCompatibility(proposed, options);
    if (after.some(issue => !before.some(existing => isDeepStrictEqual(existing, issue)))) continue;
    for (const { index, asset } of edits) elements[index].itemAssetName = asset;
  }
}
