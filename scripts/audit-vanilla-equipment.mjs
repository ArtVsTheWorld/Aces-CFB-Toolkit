import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {EQUIPMENT_ITEMS} from '../src/main/tools/equipment/catalog.js';
import {loadEquipmentTables} from '../src/main/tools/equipment/shared.js';
import {sf} from '../src/main/tools/equipment/openSave.js';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';
import MapperEditor from '../src/shared/mapperEditor.cjs';

const [exportPath, ...saves] = process.argv.slice(2);
if (!exportPath || !saves.length) {
  throw Error('Usage: node scripts/audit-vanilla-equipment.mjs <decoded ItemInfo JSON> <stock save> [stock save ...]');
}
const stock = JSON.parse(fs.readFileSync(exportPath, 'utf8'))['catalog-stock.ebx'];
if (!stock?.sha256 || !Object.keys(stock.labels ?? {}).length) throw Error('The stock ItemInfo section is missing.');

const schemaPath = fileURLToPath(new URL('../resources/engine-data/C27_486_6.gz', import.meta.url));
const observed = new Map();
const fixtures = [];
const fileHash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
for (const save of saves) {
  const sha256 = fileHash(save);
  const {visuals} = await loadEquipmentTables(save, schemaPath, true, false);
  let outfits = 0;
  for (const record of visuals.records) {
    if (!record || record.isEmpty) continue;
    const raw = sf(record, 'RawData');
    if (typeof raw !== 'string') continue;
    for (const loadout of JSON.parse(raw)?.loadouts ?? []) {
      if (loadout?.loadoutType !== 'PlayerOnField' || !Array.isArray(loadout.loadoutElements)) continue;
      outfits++;
      for (const {itemAssetName, slotType} of loadout.loadoutElements) {
        if (!itemAssetName) continue;
        const key = itemAssetName.toLowerCase();
        const item = observed.get(key) ?? {asset: itemAssetName, slots: {}};
        const slot = slotType || 'Implicit';
        item.slots[slot] = (item.slots[slot] ?? 0) + 1;
        observed.set(key, item);
      }
    }
  }
  if (sha256 !== fileHash(save)) throw Error('The input changed during the audit.');
  fixtures.push({name: path.basename(save), sha256, outfits});
}

const installedBase = mapperCatalog({confirmed: true});
const baseIds = new Set(installedBase.groups.filter(group => !group.legacyEmpty).flatMap(group => group.variantIds));
const baseItems = new Map();
for (const item of installedBase.items) {
  if (!item.asset || !baseIds.has(item.id) || item.legacy || item.copyable === false) continue;
  const key = item.asset.toLowerCase();
  const choices = baseItems.get(key) ?? [];
  choices.push({name: item.name, slot: item.slot});
  baseItems.set(key, choices);
}
const existing = new Map(EQUIPMENT_ITEMS.map(item => [item.itemName.toLowerCase(), item]));
const isSaveControl = (asset, slots) => slots.length > 0 &&
  (slots.every(slot => slot.endsWith('Override') || slot === 'CharacterBodyType') ||
   asset === 'Body_UpperBody' || slots.every(slot => MapperEditor.emptyAsset(asset, slot)));
// ItemInfo has no picker visibility or slot eligibility data. This prefix scan
// makes likely gear candidates easy to review without treating names as proof.
const looksLikeWearable = /^(?:Gear(?:_|[A-Z])|G_|ArmTattoo|LegTattoo|FaceMarks|Handwarmer|Waist_PlaycallSheet|Socks_|Towel_)/;
const sdkKeys = new Set(Object.keys(stock.labels).map(id => id.toLowerCase()));
const entries = Object.entries(stock.labels).map(([asset, label]) => {
  const key = asset.toLowerCase(), native = observed.get(key), known = existing.get(key), choices = baseItems.get(key);
  const nativeSlots = Object.keys(native?.slots ?? {});
  let status;
  if (choices) status = 'base-picker';
  else if (isSaveControl(asset, nativeSlots)) status = 'native-default-or-control';
  else if (known) status = 'known-outside-base-picker';
  else if (native) status = 'unclassified-native';
  else status = looksLikeWearable.test(asset) ? 'iteminfo-only-gear-candidate' : 'other-iteminfo';
  return {asset, label, status, ...(choices ? {choices} : {}),
    ...(known ? {catalogOrigin: known.origin, catalogSlots: known.slots} : {}), ...(native ? {nativeSlots: native.slots} : {})};
}).sort((left, right) => left.asset.localeCompare(right.asset));
const totals = {};
for (const {status} of entries) totals[status] = (totals[status] ?? 0) + 1;
const outsideSdk = [...observed].filter(([id]) => !sdkKeys.has(id)).map(([, item]) => item);
console.log(JSON.stringify({
  stockSha256: stock.sha256, itemInfoCount: entries.length, fixtures, observedAssets: observed.size, totals,
  observedOutsideItemInfo: outsideSdk, entries
}, null, 2));
