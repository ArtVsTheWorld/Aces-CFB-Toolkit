import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {tableByUniqueId, VISUALS_TABLE_UID} from '../services/save.js';
import {parseRef, sf} from './equipment/openSave.js';
import {readVisualStorage} from './equipment/visualStorage.js';

const groups = ['light', 'medium', 'dark'];
const genericHead = /^Generic_\d{4}_P_T\d{4}_[A-Z]_([1-8])_[1-4](?:_item)?$/i;
const isTone = tone => Number.isInteger(tone) && tone >= 1 && tone <= 8;
let uniqueTones;

export function normalizeSkinToneGroups(values = []) {
  if (!Array.isArray(values) || values.some(value => !groups.includes(value))) throw Error('Choose valid skin tone groups.');
  return [...new Set(values)];
}

export function matchesSkinTone(record, selected, skinToneOf) {
  if (!selected?.length) return true;
  const tone = skinToneOf?.(record);
  if (!isTone(tone)) return false;
  return selected.includes(groups[tone <= 3 ? 0 : tone <= 6 ? 1 : 2]);
}

function recipeTone(asset) {
  if (typeof asset !== 'string') return undefined;
  const generic = genericHead.exec(asset);
  if (generic) return Number(generic[1]);
  if (!/^unique_/i.test(asset)) return undefined;
  if (!uniqueTones) {
    // Exact stock recipe IDs cover heads with no tone override in the save.
    const bytes = fs.readFileSync(new URL('../data/player-unique-skin-tones.json.gz', import.meta.url));
    const {headsByTone} = JSON.parse(gunzipSync(bytes));
    uniqueTones = new Map(Object.entries(headsByTone).flatMap(([tone, heads]) => heads.map(head => [head, Number(tone)])));
  }
  return uniqueTones.get(asset.toLowerCase());
}

function visualTone(raw) {
  if (isTone(raw.skinTone)) return raw.skinTone;
  // The save can point at an edited generic head in its Head loadout.
  const head = Array.isArray(raw.loadouts) && raw.loadouts.find(loadout => loadout?.loadoutType === 'Head');
  const editedHead = Array.isArray(head?.loadoutElements) && head.loadoutElements.find(element => element?.slotType === 'PlusHead');
  return editedHead ? recipeTone(editedHead.itemAssetName) : null;
}

export function playerSkinToneReader(visuals) {
  const perVisual = new Map();
  return player => {
    if (!player || player.isEmpty) return undefined;
    const ref = parseRef(sf(player, 'CharacterVisuals'));
    if (!ref || ref.tableId !== visuals.header.tableId) return undefined;
    if (!perVisual.has(ref.row)) {
      const visual = visuals.records[ref.row];
      let raw;
      try {
        if (visual && !visual.isEmpty) raw = JSON.parse(readVisualStorage(visual));
      } catch {
        // Without the appearance record an in-game override cannot be ruled out.
      }
      perVisual.set(ref.row, raw && typeof raw === 'object' && !Array.isArray(raw) ? visualTone(raw) : undefined);
    }
    const tone = perVisual.get(ref.row);
    return tone === null ? recipeTone(sf(player, 'GenericHeadAssetName')) : tone;
  };
}

export async function loadPlayerSkinToneReader(franchise, selected) {
  if (!selected?.length) return undefined;
  const visuals = tableByUniqueId(franchise, VISUALS_TABLE_UID);
  await visuals.readRecords();
  return playerSkinToneReader(visuals);
}
