import { isDeepStrictEqual } from 'node:util';
import { equipmentColorVariant, equipmentDisplayName, equipmentItem, equipmentModContext, isRawJamoItem, rawStockOriginal } from '../catalog.js';
import { enforceEquipmentCompatibility } from './compatibility.js';
import { hasNoUndershirt } from './uniformCompatibility.js';

// Match the verified style stems, never display names or a generic sleeve slot.
const familyPattern = /^GearArmSleeve_(Quarter_sleeveLongUnderarmor_normal|Ace_Shortest|Ace_Relaxed|Undershirt_sleeveLongUnderarmor_normal|Baggy|Full_sleeveLongUnderarmor_normal|CompressionRolledUpShirt)_(?:Black|White|TeamColor|SecondaryColor|Secondary)$/i;
const slotOf = element => element.slotType ?? element.slot;
const colorNames = { white:'white', black:'black', primary:'Team primary', secondary:'Team secondary' };
const shirtsIn = elements => elements.filter(element => slotOf(element) === 'InnerShirt' && !hasNoUndershirt(element.itemAssetName));

function sleeveFamily(asset, mods) {
  if (mods.usingRawAccessoriesMod && isRawJamoItem(asset)) return null;
  const stock = mods.usingRawAccessoriesMod ? rawStockOriginal(asset) : asset;
  return familyPattern.exec(stock)?.[1].toLowerCase() ?? null;
}

export function undershirtSleeveMatcher(options = {}) {
  const mods = options.installedSources ? {...options, ...equipmentModContext(options.installedSources)}
    : {usingUnlockedMod:false,...options};
  const linked = elements => shirtsIn(elements).length ? elements.filter(element =>
    /^(Left|Right)ArmWear$/.test(slotOf(element)) && sleeveFamily(element.itemAssetName, mods)
  ) : [];
  const available = item => item?.origin === 'vanilla' || ({
    unlocked:mods.usingUnlockedMod, ace:mods.usingAceEquipmentMod, raw:mods.usingRawAccessoriesMod,
    eljax:mods.usingEquipmentTruckMod, specter:mods.usingSpecterMod
  })[item?.origin] === true;

  function match(loadouts) {
    const changes = [], notes = [];
    for (const [loadout, {loadoutElements:elements}] of loadouts.entries()) {
      const sleeves = linked(elements);
      if (!sleeves.length) continue;
      const shirts = shirtsIn(elements);
      const [shirt] = shirts, shirtItem = equipmentItem(shirt.itemAssetName, mods);
      const [color] = shirts.length === 1 && available(shirtItem) && shirtItem.semantic.colors?.length === 1
        ? shirtItem.semantic.colors : [];
      let before;
      for (const sleeve of sleeves) {
        const slot = slotOf(sleeve), oldItem = sleeve.itemAssetName;
        const current = equipmentItem(oldItem, mods);
        const newItem = color && equipmentColorVariant(oldItem, color, mods, {singleColor:true});
        const variant = newItem ? equipmentItem(newItem, mods) : null;
        let reason;
        if (!color) reason = 'the undershirt’s final color could not be verified';
        else if (!available(variant) || !variant.slots.includes(slot) || variant.semantic.colors.length !== 1 ||
            variant.semantic.colors[0] !== color || sleeveFamily(newItem, mods) !== sleeveFamily(oldItem, mods)) {
          reason = `no verified ${colorNames[color]} variant is available for the installed mods`;
        } else if (newItem !== oldItem) {
          before ??= enforceEquipmentCompatibility(structuredClone(elements), mods);
          const proposed = elements.map(element => element === sleeve ? {...element,itemAssetName:newItem} : {...element});
          if (enforceEquipmentCompatibility(proposed,mods).some(issue => !before.some(existing => isDeepStrictEqual(existing,issue)))) {
            reason = 'the matching variant would conflict with the outfit';
          } else {
            sleeve.itemAssetName = newItem;
            changes.push({loadout,slot,oldItem,newItem});
          }
        }
        if (reason) {
          const label = available(current) ? current.displayName : equipmentDisplayName(oldItem, mods);
          const side = slot === 'LeftArmWear' ? 'Left' : 'Right';
          const pieces = [sleeve,...shirts].map(element => ({loadout,slot:slotOf(element),asset:element.itemAssetName}));
          notes.push({pieces,note:`${side} sleeve kept ${label} because ${reason}.`});
        }
      }
    }
    return {changes,notes};
  }
  return {linked, match};
}
