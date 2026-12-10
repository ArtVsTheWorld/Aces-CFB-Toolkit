import fs from 'node:fs';

const source = JSON.parse(fs.readFileSync(new URL('./cleatCatalog.json', import.meta.url), 'utf8'));
export const SHOE_MODEL_SLOTS = Object.freeze(['LeftShoe','RightShoe']);
export const SHOE_MODEL_SLOT_IDS = Object.freeze({LeftShoe:10,RightShoe:11});
const isUnlocked = options => (options?.installedSources?.unlocked ?? options?.usingUnlockedMod) === true;
const blockedLabel = label => /\bvintage\b|^pintos$/i.test(label);
// These player footwear items were previously verified as sneakers. They stay
// inspectable and manually selectable without entering football outfit rolls.
const casual = /AirMax90PlayLikeMad|AdidasAE1|AdidasUltraBoostMono/i;
const makeItem = (itemName, entry, origin, assetSource = origin) => {
  const automatic = entry.height !== 'review' && !blockedLabel(entry.displayName) && !casual.test(itemName);
  return Object.freeze({
    itemName, ...entry, family:entry.family ?? itemName, category:'Cleats', origin, assetSource,
    tags:[entry.brand], slots:SHOE_MODEL_SLOTS, automatic,
    ...(blockedLabel(entry.displayName) ? {assignmentIssue:'This footwear can be inspected or replaced on existing outfits only.'} : {})
  });
};

const vanilla = new Map(Object.entries(source.vanilla).map(([asset, entry]) => [asset,makeItem(asset,entry,'vanilla')]));
const additions = new Map(Object.entries(source.unlockedAdditions).map(([asset, entry]) => [asset,makeItem(asset,entry,'unlocked')]));
const unlocked = new Map([...vanilla, ...Object.entries(source.unlockedOverlays).map(([asset, overlay]) =>
  [asset,makeItem(asset,{...source.vanilla[asset],...overlay},'unlocked','vanilla')]), ...additions]);
export const ALL_CLEAT_SAVE_NAMES = Object.freeze([...vanilla.keys(),...additions.keys()]);
const stockItems = Object.freeze([...vanilla.values()]);
const unlockedItems = Object.freeze([...unlocked.values()]);
export const cleatCatalog = options => isUnlocked(options) ? unlockedItems : stockItems;
export const cleatCatalogItem = (asset, options) => (isUnlocked(options) ? unlocked : vanilla).get(asset);
export const cleatBaseItem = asset => vanilla.get(asset) ?? additions.get(asset);
