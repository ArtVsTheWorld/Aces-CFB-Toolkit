import MapperEditor from '../../../shared/mapperEditor.cjs';
import { RETIRED_EQUIPMENT_ITEMS } from './catalog.js';

const invalidItemName = value => typeof value !== 'string' || !/^[A-Za-z0-9_.:/-]+$/.test(value) || /^Removed:/i.test(value) ||
  RETIRED_EQUIPMENT_ITEMS.has(value) || Boolean(MapperEditor.hiddenEquipmentAssignmentMessage(value));

// Unknown IDs with the game's identifier syntax can come from a custom donor
// or an alternate game build. Preserve those and existing historical gear.
// Reject new labels, retired assets and menu props in the frozen write plan.
export function assertEquipmentAssetWrites(assignments) {
  const invalidEntries = raw => {
    const entries = new Map();
    for (const loadout of JSON.parse(raw)?.loadouts ?? []) {
      for (const element of loadout?.loadoutElements ?? []) {
        if (!element || !Object.hasOwn(element, 'itemAssetName') || !invalidItemName(element.itemAssetName)) continue;
        const key = JSON.stringify([loadout.loadoutType, loadout.loadoutCategory,
          element.slotType ?? element.slot, element.itemAssetName]);
        entries.set(key, (entries.get(key) ?? 0) + 1);
      }
    }
    return entries;
  };
  for (const change of assignments) {
    if (change.table !== 'visuals' || change.field !== 'RawData') continue;
    const after = invalidEntries(change.newValue);
    if (!after.size) continue;
    const before = invalidEntries(change.oldValue);
    for (const [key, count] of after) {
      if (count <= (before.get(key) ?? 0)) continue;
      const [, , slot, asset] = JSON.parse(key);
      throw Error('The outfit for equipment record ' + change.row + ' would write a non-playable item in ' +
        (slot ?? 'an unnamed slot') + ' (' + String(asset) + '). Your save has not been written.');
    }
  }
}
