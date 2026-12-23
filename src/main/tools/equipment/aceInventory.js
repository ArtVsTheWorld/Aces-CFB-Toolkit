import fs from 'node:fs';

const inventory=JSON.parse(fs.readFileSync(new URL('./equipmentAceInventory.json',import.meta.url),'utf8'));
const qaInventory=JSON.parse(fs.readFileSync(new URL('./equipmentAceQaInventory.json',import.meta.url),'utf8'));
const release162 = JSON.parse(fs.readFileSync(new URL('./equipmentAce162Inventory.json', import.meta.url), 'utf8'));
const release171 = JSON.parse(fs.readFileSync(new URL('./equipmentAce171Inventory.json', import.meta.url), 'utf8'));
const release180 = JSON.parse(fs.readFileSync(new URL('./equipmentAce180Inventory.json', import.meta.url), 'utf8'));
const release182 = JSON.parse(fs.readFileSync(new URL('./equipmentAce182Inventory.json', import.meta.url), 'utf8'));
const release190 = JSON.parse(fs.readFileSync(new URL('./equipmentAce190Inventory.json', import.meta.url), 'utf8'));
const release235 = JSON.parse(fs.readFileSync(new URL('./equipmentAce235Inventory.json', import.meta.url), 'utf8'));
export const ACE_235_ITEMS = Object.freeze(release235.items.map(Object.freeze));
export const ACE_235_POOLS = Object.freeze(release235.pools);
const release195 = JSON.parse(fs.readFileSync(new URL('./equipmentAce195Inventory.json', import.meta.url), 'utf8'));
export const ACE_195_ITEMS = Object.freeze(release195.items.map(Object.freeze));
export const ACE_195_POOLS = Object.freeze({
  teamBrandSkullCaps: {label:'Team Brand Skull Caps',defaultChance:2},
  paisleyBandanas: {label:'Paisley Bandanas',defaultChance:1}
});
export const ACE_190_ITEMS = Object.freeze(release190.items.map(Object.freeze));
export const ACE_190_POOLS = Object.freeze({
  oversizedSleeves: {label:'Oversized Arm Sleeve',defaultChance:2},
  challengerSpecs: {label:'Challenger XL Rec Specs',defaultChance:0.1,rateStep:0.1},
  restrepoCross: {label:'Eye Paint Restrepo Cross',defaultChance:1},
  compactPads: {label:'Compact Pads',defaultChance:1},
  battleSkullCaps: {label:'Battle Skull Caps',defaultChance:2}
});
export const ACE_180_ITEMS = Object.freeze(release180.items.map(Object.freeze));
export const ACE_RELAXED_SHORT_SLEEVE_TEES = Object.freeze(ACE_180_ITEMS.filter(item =>
  item.colorFamily === 'aceRelaxedShortSleeveTee'
).map(item => item.itemName));
export const ACE_180_DISPLAY_NAMES = Object.freeze({...release180.displayNames,...release235.labels});
export const ACE_180_POOLS = Object.freeze({highRollPads:'High Roll Pads',relaxedShortSleeve:'Relaxed Short Sleeve Tee',whiteFaceMarks:'White Face Marks'});
export const ACE_ULTRA_TIGHT_SLEEVES = release180.legacyJersey.item;
export const ACE_LEGACY_JERSEY_FALLBACK = release180.legacyJersey.fallback;
export const ACE_182_HEADBANDS = Object.freeze(release182.items.map(Object.freeze));
export const ACE_LEGACY_HEADBANDS = Object.freeze(Object.fromEntries(ACE_182_HEADBANDS.map(({itemName}) => [
  itemName.replace(/^FaceGear_/, 'GuardianCap_'), itemName
])));
export const ACE_162_ITEMS = Object.freeze(release162.items.map(item => Object.freeze(Object.hasOwn(ACE_LEGACY_HEADBANDS, item.itemName) ? {
  ...item, displayOnly:true,
  assignmentIssue:'This Guardian Cap headband is hidden in AEA 1.82. Choose the Team Logo Headband in Facewear for a new assignment.'
} : item)));
export const ACE_171_ITEMS = Object.freeze(release171.items.map(Object.freeze));
export const ACE_171_POOLS = Object.freeze({
  calfSleeves: { label: 'Calf Sleeves', defaultChance: 2 },
  thinCalfBands: { label: 'Thin Calf Bands', defaultChance: 2 },
  veryHighScrunchedSocks: { label: 'Very High Scrunched Socks', defaultChance: 1 },
  longPantsStrings: { label: 'Long Pants Strings', defaultChance: 1 },
  detachedWristBands: { label: 'Wrist Band Detached', defaultChance: 3 }
});
export const ACE_PREVIOUS_LABELS = new Map([...inventory.items.map(item=>[item.itemName.toLowerCase(),item.displayName]),...Object.entries(release180.displayNames)]);
export const ACE_ITEMS = Object.freeze(inventory.items.map(item=>({...item,displayName:release235.labels[item.itemName.toLowerCase()]??item.displayName})).map(item => Object.freeze(item.itemName === ACE_ULTRA_TIGHT_SLEEVES ? {
  ...item,displayOnly:true,assignmentIssue:'Ultra Tight Sleeves was retired in AEA 1.80. Choose Unlocked’s Rolled Lowest for new assignments.'
} : item)));
export const ACE_QA_ITEMS=Object.freeze(qaInventory.items.map(Object.freeze));
export const ACE_QA_LEGACY_NECKLACES=Object.freeze(qaInventory.legacyNecklaces);
export const ACE_QA_NECKLACE='GearNeckpad_Ace_NP_';
export const usesAceCatalog=options=>(options?.installedSources?.ace ?? options?.usingAceEquipmentMod) === true;
const byName=new Map([...ACE_ITEMS,...ACE_QA_ITEMS,...ACE_162_ITEMS,...ACE_171_ITEMS,...ACE_180_ITEMS,...ACE_182_HEADBANDS,...ACE_190_ITEMS,...ACE_195_ITEMS,...ACE_235_ITEMS].map(item=>[item.itemName.toLowerCase(),item]));
export const aceItem=asset=>typeof asset==='string'?byName.get(asset.toLowerCase()):undefined;
export const isAceLegTattoo=asset=>aceItem(asset)?.tattoo==='leg';
export const ACE_LEG_TATTOO_SLOTS=Object.freeze(inventory.legSavePlacement.slots);
export const ACE_LONG_PANTS_STRINGS = 'Waist_Ace_LongPantsStrings';
export const isAcePantsStrings = asset => /^Waist_Ace_(?:Long)?PantsStrings$/i.test(asset ?? '');
export const isAceThinCalfBand = asset => aceItem(asset)?.colorFamily === 'aceThinCalfBand';
export const isAceCalfSleeve = asset => aceItem(asset)?.colorFamily === 'aceCalfSleeves';
export const isLegacyAceThinCalfBand = asset => /^CalfGear_Ace_ThinBand_White$/i.test(asset ?? '');
export const ACE_PRIMARY_HOODIE=Object.freeze(inventory.unlockedHoodie);
export const ACE_RETIRED_ITEMS=Object.freeze(inventory.retiredItems);
const colorFamilies=new Map(),colorItems=new Map();
for(const item of [...ACE_ITEMS,...ACE_QA_ITEMS,...ACE_162_ITEMS,...ACE_171_ITEMS,...ACE_180_ITEMS,...ACE_182_HEADBANDS,...ACE_190_ITEMS,...ACE_195_ITEMS,...ACE_235_ITEMS,ACE_PRIMARY_HOODIE]){
  if(!item.colorFamily)continue;
  if(!colorFamilies.has(item.colorFamily))colorFamilies.set(item.colorFamily,{});
  const family=colorFamilies.get(item.colorFamily);
  family[item.themeColors[0]]=item.itemName;
  colorItems.set(item.itemName.toLowerCase(),family);
}
// The two neutral Glove Taped Large variants belong to the base game.
Object.assign(colorFamilies.get('largeGloveTape'), {
  white:'GearWrist_gloveTapedLarge_White', black:'GearWrist_gloveTapedLarge_Black'
});
for (const asset of Object.values(colorFamilies.get('largeGloveTape'))) {
  colorItems.set(asset.toLowerCase(), colorFamilies.get('largeGloveTape'));
}
for(const family of colorFamilies.values())Object.freeze(family);
export const aceColorFamily=asset=>typeof asset==='string'?colorItems.get(asset.toLowerCase()):undefined;
export const ACE_HOODIE_COLORS=colorFamilies.get('sleevelessHoodie');
export const ACE_TATTOOS=Object.freeze(ACE_ITEMS.filter(item=>item.tattoo&&item.verifiedPlacement));
