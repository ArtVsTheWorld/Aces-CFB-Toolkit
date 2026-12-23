import fs from "node:fs";
import MapperEditor from "../../../shared/mapperEditor.cjs";
import equipmentCollisions from "../../../shared/equipmentCollisions.cjs";
import { fileURLToPath } from "node:url";
import { UNLOCKED_TATTOO_POOL } from "./core/tattoos.js";
import { GENERATION_METADATA, describeEquipment, uncataloguedEquipmentSemantics } from "./semantics.js";
import { doubleSleeveColors, doubleSleeveVariant } from './doubleSleeves.js';
import {ACE_162_ITEMS,ACE_171_ITEMS,ACE_180_ITEMS,ACE_180_DISPLAY_NAMES,ACE_182_HEADBANDS,ACE_190_ITEMS,ACE_235_ITEMS,ACE_195_ITEMS,ACE_ITEMS,ACE_PRIMARY_HOODIE,ACE_QA_ITEMS,ACE_QA_LEGACY_NECKLACES,ACE_QA_NECKLACE,ACE_RETIRED_ITEMS,aceColorFamily,aceItem,usesAceCatalog} from './aceInventory.js';
import unlocked101 from './equipmentUnlocked101.json' with {type:'json'};
import {SPECTER_ITEMS} from './specterInventory.js';
import {isRecolorableTowel,towelColor,towelColorVariant,towelTheme} from './towelColors.js';
import {ALL_CLEAT_SAVE_NAMES,cleatBaseItem,cleatCatalogItem} from './cleatCatalog.js';

// Retired after an in-game report; do not offer or introduce this broken asset.
export const RETIRED_EQUIPMENT_ITEMS = Object.freeze(new Set([...Object.keys(MapperEditor.retiredEquipment),...ACE_RETIRED_ITEMS]));

const poolOwnership = JSON.parse(fs.readFileSync(new URL("./equipmentPoolOwnership.json", import.meta.url), "utf8"));
const catalogPath = fileURLToPath(new URL("./equipmentCatalog.json", import.meta.url));
const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
const modInventory = JSON.parse(fs.readFileSync(new URL("./equipmentModInventory.json", import.meta.url), "utf8"));
const colorInventory = JSON.parse(fs.readFileSync(new URL("./equipmentColorInventory.json", import.meta.url), "utf8"));
const sourcedInventory = JSON.parse(fs.readFileSync(new URL("./equipmentSourcedInventory.json", import.meta.url), "utf8"));
const raw204Inventory = JSON.parse(fs.readFileSync(new URL("./equipmentRaw204Inventory.json", import.meta.url), "utf8"));
export const RAW_314 = JSON.parse(fs.readFileSync(new URL('./equipmentRaw314Inventory.json', import.meta.url), 'utf8'));
export const RAW_321 = JSON.parse(fs.readFileSync(new URL('./equipmentRaw321Inventory.json', import.meta.url), 'utf8'));
const rawStockOriginals = new Map(Object.entries(RAW_314.displacedStock).map(([original, alias]) => [alias, original]));
const mod191Inventory = JSON.parse(fs.readFileSync(new URL("./equipmentMod191Inventory.json", import.meta.url), "utf8"));
const unlocked097 = JSON.parse(fs.readFileSync(new URL("./equipmentUnlocked097Inventory.json", import.meta.url), "utf8"));
const unlockedLive210 = JSON.parse(fs.readFileSync(new URL("./equipmentUnlockedLive210Inventory.json", import.meta.url), "utf8"));
const equipmentTruck = JSON.parse(fs.readFileSync(new URL("./equipmentTruckInventory.json", import.meta.url), "utf8"));
const offlineInventory = JSON.parse(fs.readFileSync(new URL("./equipmentOfflineInventory.json", import.meta.url), "utf8"));
const offlineLabels = new Map(Object.entries(offlineInventory.displayNames).map(([id, label]) => [id.toLowerCase(), label]));
const liveFacemasks = JSON.parse(fs.readFileSync(new URL("./equipmentLiveFacemasks.json", import.meta.url), "utf8"));
const vanillaMenu = JSON.parse(fs.readFileSync(new URL("./equipmentVanillaMenuInventory.json", import.meta.url), "utf8"));
const vanillaMenuByName = new Map(vanillaMenu.items.map(item=>[item.itemName,item]));
const menuLabels = JSON.parse(fs.readFileSync(new URL("./equipmentMenuLabels.json", import.meta.url), "utf8"));

// Use catalog labels at display boundaries. Pool and compatibility rules keep
// their existing item definitions and stable IDs.
export function equipmentMenuLabel(asset, fallback, options, origin) {
  const cleat = cleatCatalogItem(asset,options) ?? cleatBaseItem(asset);
  if (cleat) return cleat.displayName;
  if (options?.installedSources) options = equipmentModContext(options.installedSources);
  const key = String(asset ?? '').toLowerCase();
  if (!(options?.usingAceEquipmentMod&&key===ACE_PRIMARY_HOODIE.itemName.toLowerCase())&&(options?.usingUnlockedMod||origin==='unlocked')&&unlocked101.labels[key]&&origin!=='ace')return unlocked101.labels[key];
  if (origin === 'ace' && options?.usingAceEquipmentMod && Object.hasOwn(ACE_180_DISPLAY_NAMES,key)) return ACE_180_DISPLAY_NAMES[key];
  if (options?.usingRawAccessoriesMod || options?.usingEquipmentTruckMod ||
      ['raw','eljax','specter','unverified'].includes(origin)) return fallback;
  if (options?.usingAceEquipmentMod || (options === undefined && origin === 'ace')) return ACE_180_DISPLAY_NAMES[key] ?? menuLabels.ace[key] ?? fallback;
  if (options?.usingUnlockedMod || ['ace','unlocked'].includes(origin)) return fallback;
  return menuLabels.stock[key] ?? fallback;
}

const resolvedStockItems = new Map();
const resolvedModItems = new Map();
const EXPLICIT_COLOR_LOOKUP = new Map(), VERIFIED_COLOR_LABELS = new Map();
export const EQUIPMENT_COLOR_THEMES = Object.freeze(["primary", "secondary", "black", "white"]);
const registerExplicitFamily = family => {
  const targets = new Map(Object.entries(family));
  for (const itemName of new Set(Object.values(family))) EXPLICIT_COLOR_LOOKUP.set(itemName, targets);
  // Only exact destination IDs establish colors. "base" entries and
  // one-way redirects are inputs and must not get a guessed label.
  for (const [theme, asset] of targets) if (EQUIPMENT_COLOR_THEMES.includes(theme)) {
    if (!VERIFIED_COLOR_LABELS.has(asset)) VERIFIED_COLOR_LABELS.set(asset, new Set());
    VERIFIED_COLOR_LABELS.get(asset).add(theme);
  }
};
raw204Inventory.colorFamilies.forEach(registerExplicitFamily);
RAW_314.colorFamilies.forEach(registerExplicitFamily);
// All four ItemInfo labels rechecked in the user's live Unlocked session on
// 2026-10-20 (repeated ItemName fields and DisplayName +56 agree).
registerExplicitFamily({white:'G_CompressionT_Crew_ShortSleeve_BasicJ_WHI',black:'G_CompressionT_Crew_ShortSleeve_BasicJ_BLA',primary:'G_CompressionT_Crew_ShortSleeve_BasicJ_PRI',secondary:'G_CompressionT_Crew_ShortSleeve_BasicJ_SEC'});
// GameDay Gear 2.0 has its own InnerShirt IDs, verified in the decoded mod
// definitions. Recolor existing sleeves only; do not add them to generation pools.
// Jersey Color is an input variant, not a fifth accessory-color target.
registerExplicitFamily({
  white: 'gear_undershirt_irishjamo_whi',
  black: 'gear_undershirt_irishjamo_bla',
  primary: 'gear_undershirt_irishjamo_pri',
  secondary: 'gear_undershirt_irishjamo_sec',
  base: 'gear_undershirt_irishjamo_jer'
});
registerExplicitFamily({
  white: "G_CompressionT_Crew_ShortSleeve_Basic_WHI",
  black: "G_CompressionT_Crew_ShortSleeve_Basic_BLA",
  secondary: "G_CompressionT_Crew_ShortSleeve_Basic_SEC",
  primary: "G_CompressionT_Crew_ShortSleeve_Basic_PRI"
});
const relaxedTeeColors = {
  primary: "G_CompressionT_Crew_LongSleeve_99Club_B_GOL",
  secondary: "G_CompressionT_Crew_LongSleeve_99Club_B_WHI",
  white: "G_CompressionT_Crew_ShortSleeve_99Club_B_GOL",
  black: "G_CompressionT_Crew_ShortSleeve_99Club_B_WHI"
};
registerExplicitFamily({...relaxedTeeColors,base:"Undershirt_Untucked"});
const relaxedTees = Object.entries(relaxedTeeColors).map(([color,itemName]) => ({
  itemName,displayName:sourcedInventory.displayNames[itemName],category:'Undershirt',
  origin:'unlocked',slots:['InnerShirt'],themeColors:[color],displayOnly:true
}));
const unlockedRelaxedTeeAssets = new Set(Object.values(relaxedTeeColors));
export const isUnlockedRelaxedTee = asset => unlockedRelaxedTeeAssets.has(asset);
registerExplicitFamily({
  white: "G_CompressionT_Crew_LongSleeve_NikeHQ_B_GLD",
  primary: "G_CompressionT_Crew_LongSleeve_NikeHQ_B_GRE",
  secondary: "G_CompressionT_Crew_LongSleeve_NikeHQ_B_BEI",
  black: "G_CompressionT_Crew_LongSleeve_NikeHQ_B_NAV"
});
registerExplicitFamily({
  white: "Gear_Undershirt_CompressionTCrewSleeveless_White",
  primary: "Gear_Undershirt_CompressionTCrewSleeveless",
  black: "Gear_Undershirt_CompressionTCrewSleeveless_Black",
  secondary: "Gear_Undershirt_CompressionTCrewSleeveless_Secondary"
});
// These numbered assets are named colors in the equipment menu. Nearby
// numbered mouthpiece IDs are custom colorways with different artwork.
registerExplicitFamily({
  white: "GearLegBase_Socks_Under_Both_White2",
  black: "GearLegBase_Socks_Under_Both_Black2",
  primary: "GearLegBase_Socks_Under_Both_Primary2",
  secondary: "GearLegBase_Socks_Under_Both_Secondary2"
});
for (const variant of [2, 3]) registerExplicitFamily({
  white: `GearMouthpiece_PacifierDualHanging_White${variant}`,
  black: `GearMouthpiece_PacifierDualHanging_Black${variant}`,
  primary: `GearMouthpiece_PacifierDualHanging_TeamColor${variant}`,
  secondary: `GearMouthpiece_PacifierDualHanging_SecondaryColor${variant}`
});
// These menus call the unsuffixed item Primary. Do not apply that convention
// to numbered mod assets or mouthpieces whose names can disguise other colors.
for (const base of colorInventory.primaryBaseFamilies) registerExplicitFamily({
  primary: base, secondary: `${base}_Secondary`, black: `${base}_Black`, white: `${base}_White`
});
// Unlocked alone supplies only these outer colors. When AEA is active,
// the combined catalog can choose across all the verified pairs.
registerExplicitFamily({
  black: "GearArmSleeve_NikeProDriFitSleeve2_Black",
  primary: "GearArmSleeve_NikeProDriFitSleeve2_TeamColor",
  secondary: "GearArmSleeve_NikeProDriFitSleeve2_SecondaryColor"
});
EXPLICIT_COLOR_LOOKUP.set("GearArmSleeve_NikeProDriFitSleeve2a_Black",
  EXPLICIT_COLOR_LOOKUP.get("GearArmSleeve_NikeProDriFitSleeve2_Black"));
// These legacy IDs have different slots in Unlocked (FaceWear vs Neckpad).
// They are not interchangeable black/white variants.
registerExplicitFamily({ black: "FaceGear_BalaclavaOverNose", white: "FaceGear_BalaclavaOverNose_White", primary: "FaceGear_BalaclavaOverNose_Primary", secondary: "FaceGear_BalaclavaOverNose_Secondary" });
registerExplicitFamily({ black: "FaceGear_BalaclavaUnderLip", white: "FaceGear_BalaclavaUnderLip_White", primary: "FaceGear_BalaclavaUnderLip_Primary", secondary: "FaceGear_BalaclavaUnderLip_Secondary" });
for (const family of sourcedInventory.partialColorFamilies) registerExplicitFamily(family);
// The menu calls this "Black", but CRASHTEST confirms blue/pink artwork.
// Only this legacy input is redirected; it must never be a safe-color target.
EXPLICIT_COLOR_LOOKUP.set("GearMouthpiece_PacifierDualHanging_Black4", new Map([
  ["primary", "GearMouthpiece_PacifierDualHanging_TeamColor5"], ["secondary", "GearMouthpiece_PacifierDualHanging_TeamColor9"],
  ["black", "GearMouthpiece_PacifierDualHanging_Black"], ["white", "GearMouthpiece_PacifierDualHanging_White"]
]));
// Black-logo shirts have no verified white-cloth/black-logo equivalent.
// Retain the exact item when its cloth color is unavailable.
registerExplicitFamily({ primary: "NeckWear_Turtleneck_Tight3" });
registerExplicitFamily({ primary: "NeckWear_Turtleneck_Tight5" });

const UNLOCKED_FIXED_COLORS = {
  GearNeckpad_VintageNeckRoll: ["black"],
  GearNeckpad_VintageSingleNeckRoll: ["white"],
  GearNeckpad_SkiWhite: ["white"],
  GearNeckpad_SkiBlack: ["black"]
};
const FIXED_MOUTHPIECE_COLORS = {
  GearMouthpiece_PacifierDualHanging_White4: ["black","green"],
  GearMouthpiece_PacifierDualHanging_White5: ["blue","pink"],
  GearMouthpiece_PacifierDualHanging_White6: ["peach"],
  GearMouthpiece_PacifierDualHanging_White7: ["blue","pink"],
  GearMouthpiece_PacifierDualHanging_White8: ["blue"],
  GearMouthpiece_PacifierDualHanging_White9: ["pink","green"],
  GearMouthpiece_PacifierDualHanging_White10: ["green"],
  GearMouthpiece_PacifierDualHanging_White11: ["gray"],
  GearMouthpiece_PacifierDualHanging_White12: ["purple","green"]
};
function catalogSemantics(item, overrides) {
  const semantic = {...describeEquipment(item), ...overrides};
  if (item.catalogId !== undefined && item.category === 'Cleats') Object.assign(semantic,{
    actualType:item.automatic ? 'football-cleat' : 'manual-footwear',
    bodyRegion:'feet', playerEligible:true, poolEligible:item.automatic, colors:[]
  });
  if (['battleSkullCaps','teamBrandHeadband','teamBrandSkullCaps','paisleyBandanas'].includes(item.poolCategory)) Object.assign(semantic,{actualType:'headband',groups:[]});
  if(item.origin==='ace'&&item.slots.includes('NeckWear')&&semantic.actualType!=='headband')semantic.groups=['neckwear'];
  if(item.itemName.startsWith(ACE_QA_NECKLACE)) Object.assign(semantic,{groups:['neck-pad-necklace'],bodyRegion:'neck'});
  if(item.requiresAceQa&&item.category==='Elbow Wear') Object.assign(semantic,{actualType:'sweatband',bodyRegion:'elbow'});
  const displaced=rawStockOriginals.get(item.itemName);
  const fixedColors=FIXED_MOUTHPIECE_COLORS[item.itemName]??(item.origin==='unlocked'?UNLOCKED_FIXED_COLORS[item.itemName]:null);
  if(displaced)semantic.colors=describeEquipment({...item,itemName:displaced}).colors;
  if(fixedColors)semantic.colors=[...fixedColors];
  if (doubleSleeveColors(item.itemName)) semantic.colors = [...new Set(doubleSleeveColors(item.itemName))];
  const verified = VERIFIED_COLOR_LABELS.get(item.itemName);
  if (!semantic.colors?.length && verified?.size===1) semantic.colors = [...verified];
  return Object.freeze(semantic);
}

const modItems = Object.entries(modInventory.mods).flatMap(([origin, mod]) => (mod.equipmentItems ?? []).map(item => ({ ...item, origin })));
export const UNLOCKED_ROLLED_HOODIE = ACE_PRIMARY_HOODIE.itemName;
const unlockedHoodie = {itemName:UNLOCKED_ROLLED_HOODIE, displayName:'Sleeveless Hoodie All Jerseys',
  origin:'unlocked', category:'Undershirt', slots:['InnerShirt'], tags:[], displayOnly:true};
const acePrimaryHoodie = {...unlockedHoodie,...ACE_PRIMARY_HOODIE};
acePrimaryHoodie.semantic=catalogSemantics(acePrimaryHoodie);
const mergedItems = new Map([...catalog.items, ...modItems, ...colorInventory.items, ...sourcedInventory.items, ...liveFacemasks.items, ...raw204Inventory.items, ...mod191Inventory.items, ...unlocked097.items, ...unlockedLive210.items, ...equipmentTruck.items, ...offlineInventory.items, ...RAW_314.items, ...RAW_321.items, ...relaxedTees, unlockedHoodie,...ACE_ITEMS,...ACE_QA_ITEMS,...ACE_162_ITEMS,...ACE_171_ITEMS,...ACE_180_ITEMS,...ACE_182_HEADBANDS,...ACE_190_ITEMS,...ACE_195_ITEMS,...ACE_235_ITEMS].map(item => [item.itemName, item]));
// Keep the published catalog order stable. The stock playcalls supersede their archived slot and source.
for(const item of vanillaMenu.items)if(!mergedItems.has(item.itemName)||item.category==='Waist Playcall Band')mergedItems.set(item.itemName,item);
for (const asset of ALL_CLEAT_SAVE_NAMES) mergedItems.set(asset,cleatBaseItem(asset));
for(const item of SPECTER_ITEMS){
  const base=mergedItems.get(item.baseHelmet);
  mergedItems.set(item.itemName,base?{...item,tags:[...base.tags]}:item);
}
export const EQUIPMENT_ITEMS = Object.freeze([...mergedItems.values()].filter(item=>!RETIRED_EQUIPMENT_ITEMS.has(item.itemName)).map(item => {
  if (item.catalogId !== undefined && item.category === 'Cleats') return Object.freeze({...item,semantic:catalogSemantics(item)});
  if (item.category === 'Cleats' && item.slots?.some(slot=>slot==='LeftShoe'||slot==='RightShoe')) {
    item = {...item,displayOnly:true,assignmentIssue:'This footwear has no verified player-menu entry. Replace it to remove it from an outfit.'};
  }
  const resolved = { ...item, displayName: sourcedInventory.displayNames[item.itemName] ?? item.displayName, ...GENERATION_METADATA.itemOverrides[item.itemName] };
  if (isRecolorableTowel(item.itemName)) resolved.themeColors = [towelColor(item.itemName)];
  if (unlocked097.cleatDisplayNames[item.itemName]) resolved.displayName = unlocked097.cleatDisplayNames[item.itemName];
  return Object.freeze({ ...resolved, semantic: catalogSemantics(resolved) });
}));
const BY_ITEM_NAME = new Map(EQUIPMENT_ITEMS.map(item => [item.itemName, item]));
const RAW_JAMO_ITEMS = RAW_314.jamoItems.map(item => { const semantic = {...describeEquipment(item), actualType: 'raw-jamo-sleeve'}; delete semantic.coverage; return Object.freeze({...item, semantic}); });
const RAW_JAMO_BY_NAME = new Map(RAW_JAMO_ITEMS.map(item => [item.itemName, item]));
const TATTOO_DISPLAY_NAMES = new Map(UNLOCKED_TATTOO_POOL.map(item => [item.value, item.label]));
export const equipmentItem = (itemName, options) => {
  if (options?.installedSources) options=equipmentModContext(options.installedSources);
  const name=String(itemName??''),item=(options?.usingRawAccessoriesMod?RAW_JAMO_BY_NAME.get(name):null)??BY_ITEM_NAME.get(name);
  return item&&options?equipmentForSelectedMods(item,options):item;
};
export const equipmentModContext = mods => ({
  usingUnlockedMod:mods?.unlocked===true, usingRawAccessoriesMod:mods?.raw===true,
  usingEquipmentTruckMod:mods?.eljax===true || mods?.gameday===true,usingAceEquipmentMod:mods?.ace===true,usingSpecterMod:mods?.specter===true
});
export const equipmentAssetIdentity = (asset,slot) => {
  const shared=equipmentCollisions.records.find(record=>record.slot===slot&&typeof asset==='string'&&record.asset.toLowerCase()===asset.toLowerCase());
  return shared?.asset??asset;
};
export const isRawJamoItem = itemName => RAW_JAMO_BY_NAME.has(itemName);
export const rawStockOriginal = itemName => rawStockOriginals.get(itemName) ?? itemName;
// Only reject positively catalogued wrong-slot items. Unknown custom mouthpiece
// assets are not sufficient evidence to remove gear from a modded save.
export function isInvalidMouthpieceAsset(asset) { const item = equipmentItem(asset); return Boolean(item && !item.specterPending && !item.slots.includes("MouthWear")); }
export function mouthpieceDisplayValue(value, options) { return String(value ?? "").split(/,\s*/).map(asset => isInvalidMouthpieceAsset(asset) ? `Invalid Mouthpiece (${equipmentDisplayName(asset, options)})` : equipmentDisplayName(asset, options)).join(", "); }
export const equipmentOrigin = (itemName, options) => equipmentItem(itemName, options)?.origin ?? "catalog";
export function equipmentSemantics(itemName, options) {
  const known = equipmentItem(itemName, options)?.semantic;
  if (known) return known;
  const inferred = uncataloguedEquipmentSemantics(itemName), verified = VERIFIED_COLOR_LABELS.get(itemName);
  return !inferred?.colors?.length && verified?.size===1 ? {...inferred, colors:[...verified]} : inferred;
}
export const canGenerateItem = item => item?.semantic.poolEligible === true;

export function equipmentDisplayName(itemName, options) {
  const value = String(itemName ?? "");
  if(RETIRED_EQUIPMENT_ITEMS.has(value))return MapperEditor.retiredItemLabel(value);
  const item = equipmentItem(value,options);
  const fallback = options && item ? item.displayName : TATTOO_DISPLAY_NAMES.get(value) || item?.displayName ||
    sourcedInventory.displayNames[value] || unlocked097.observedDisplayNames[value] ||
    FACEPAINT_DISPLAY_NAMES.get(value) || offlineLabels.get(value.toLowerCase()) || value;
  return equipmentMenuLabel(value, fallback, options, item?.origin);
}

const FACEPAINT_DISPLAY_NAMES = new Map([
  ["FaceMarks_None", "No Facepaint"], ["FaceMarks_EyePaint", "Eye Black"], ["FaceMarks_EyePaint2", "Eye Black — Style 2"],
  ["FaceMarks_EyePaint3", "Eye Black — Style 3"], ["FaceMarks_EyePaintCross", "Cross Eye Black"], ["FaceMarks_EyeTape", "Eye Tape"],
  ["FaceMarks_EyeTapeLeft", "Left Eye Tape"], ["FaceMarks_EyeTapeRight", "Right Eye Tape"], ["FaceMarks_NoseEyeTape", "Nose and Eye Tape"],
  ["FaceMarks_NoseTape", "Nose Tape"], ["FaceMarks_NoseTapeEyePaint", "Nose Tape and Eye Black"],
  ...Array.from({ length: 10 }, (_, index) => [`FaceMarks_NoseTape_C${index + 1}`, `Nose Tape Custom ${index + 1}`]),
  ["FaceMarks_NoseTape_G", "Nose Tape GABOS"], ["FaceMarks_NoseTape_KE", "Nose Tape Kill Everybody"], ["FaceMarks_NoseTape_T", "Nose Tape Trust God"],
  ["FaceMarks_NoseTape_DP", "Nose Tape — DP"], ["FaceMarks_RawNoseEyeTape", "Raw Nose and Eye Tape"],
  ...Object.entries({ dontblink: "Don't Blink", imfnopen: "I'm F'n Open", "1hitta": "1 Hitta", "540baby": "540 Baby", builtdiff: "Built Different", fearnone: "Fear None", john316: "John 3:16", killall: "Kill All", luke137: "Luke 1:37", nolove: "No Love", notsorry: "Not Sorry", sickem: "Sick 'Em", talkcrazy: "Talk Crazy", theproblem: "The Problem", watchme: "Watch Me" }).map(([key, label]) => [`FaceMarks_RawNoseTape_${key}`, `Nose and Eye Tape — ${label}`])
]);

// Exact verified styles can reuse an asset ID. Consumers with installed-mod
// information must use the matching label and requirement, not filename origin.
const cleatPresentations = new WeakMap();
export function equipmentForSelectedMods(item, options) {
  if (options?.installedSources) options=equipmentModContext(options.installedSources);
  if (item.catalogId !== undefined && item.category === 'Cleats') {
    const active = cleatCatalogItem(item.itemName,options) ?? cleatBaseItem(item.itemName);
    if (!cleatPresentations.has(active)) cleatPresentations.set(active,Object.freeze({...active,semantic:catalogSemantics(active)}));
    return cleatPresentations.get(active);
  }
  if (usesAceCatalog(options)&&Object.hasOwn(ACE_QA_LEGACY_NECKLACES,item.itemName)) return {...item,legacyAceNecklace:true};
  if(options?.usingAceEquipmentMod&&item.itemName===UNLOCKED_ROLLED_HOODIE)return acePrimaryHoodie;
  if(options?.usingRawAccessoriesMod&&RAW_JAMO_BY_NAME.has(item.itemName))return RAW_JAMO_BY_NAME.get(item.itemName);
  const collision=equipmentCollisions.records.find(entry=>item.slots?.includes(entry.slot)&&entry.asset.toLowerCase()===item.itemName.toLowerCase());
  if(collision){
    // Pick a catalog representation for the shared token. This does not
    // establish which resource wins in Frosty or in the game.
    const selected=collision.mods.find(mod=>mod.key==='eljax'?options?.usingEquipmentTruckMod:options?.usingUnlockedMod);
    if(selected)return {...item,displayName:selected.label,origin:selected.key};
  }
  if(options?.usingUnlockedMod===undefined)return item;
  const stock=poolOwnership.vanillaItems[item.itemName],mod=poolOwnership.unlockedItems[item.itemName];
  if(options?.usingUnlockedMod&&(stock?.disabledWithUnlocked||mod)){
    if(!resolvedModItems.has(item.itemName)){
      const resolved={...item,displayName:stock?.disabledWithUnlocked?stock.unlockedDisplayName:mod.displayName,origin:'unlocked'};
      if(UNLOCKED_FIXED_COLORS[item.itemName])resolved.semantic=catalogSemantics(resolved);
      resolvedModItems.set(item.itemName,Object.freeze(resolved));
    }
    return resolvedModItems.get(item.itemName);
  }
  if(stock){
    if(!resolvedStockItems.has(item.itemName)){
      const menu=vanillaMenuByName.get(item.itemName),resolved={...item,...menu,displayName:stock.displayName,origin:'vanilla'};
      resolvedStockItems.set(item.itemName,Object.freeze({...resolved,semantic:catalogSemantics(resolved,menu?.stockSemantic)}));
    }
    return resolvedStockItems.get(item.itemName);
  }
  if(mod)return {...item,displayName:mod.displayName,origin:'unlocked'};
  return item;
}

export function equipmentTags(itemName) {
  return [...(BY_ITEM_NAME.get(String(itemName ?? ""))?.tags ?? [])];
}

export function equipmentDisplayValue(value, options) {
  const text = String(value ?? "");
  if (BY_ITEM_NAME.has(text) || FACEPAINT_DISPLAY_NAMES.has(text)) return equipmentDisplayName(text, options);
  return text.replace(/[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+/g, token => equipmentDisplayName(token, options));
}

const COLOR_TOKEN = /_(TeamColor|SecondaryColor|Primary|Secondary|Black|White|OffWhite)(\d*)$/i;
const THEME_TOKENS = Object.freeze({
  primary: ["teamcolor", "primary"],
  secondary: ["secondarycolor", "secondary"],
  black: ["black"],
  white: ["white", "offwhite"]
});
const COLOR_FAMILIES = new Map();
for (const item of EQUIPMENT_ITEMS) {
  if (rawStockOriginals.has(item.itemName)) continue;
  const match = item.itemName.match(COLOR_TOKEN);
  if (!match) continue;
  const key = `${item.itemName.slice(0, match.index)}_#${match[2] || ""}`.toLowerCase();
  const family = COLOR_FAMILIES.get(key) ?? new Map();
  family.set(match[1].toLowerCase(), item.itemName);
  COLOR_FAMILIES.set(key, family);
}

export function recolorEquipmentItem(itemName, theme, options) {
  const color = isRecolorableTowel(itemName) ? towelTheme(theme) : theme;
  return equipmentColorVariant(itemName, color, options) ?? String(itemName ?? "");
}

// Return only verified variants. Callers that need to guarantee a specific
// color must be able to distinguish a missing variant from an unchanged item.
export function equipmentColorVariant(itemName, theme, options, { singleColor = false } = {}) {
  if (cleatBaseItem(itemName)) return null;
  const aceActive = options?.usingAceEquipmentMod === true;
  if (doubleSleeveColors(itemName) && aceActive) {
    return doubleSleeveVariant(itemName, theme, { singleColor, teamOuterOnly: options?.restrictDoubleSleeves });
  }
  if (doubleSleeveColors(itemName) && options?.restrictDoubleSleeves && !['primary', 'secondary'].includes(theme)) return null;
  if (RETIRED_EQUIPMENT_ITEMS.has(String(itemName ?? ""))) return null;
  if(isRecolorableTowel(itemName))return towelColorVariant(itemName,theme,options);
  if (/^Gear_Undershirt_HoodieSleeveless$/i.test(itemName)) {
    return aceActive ? aceColorFamily(UNLOCKED_ROLLED_HOODIE)?.[theme] ?? null : null;
  }
  if (/^GearWrist_gloveTapedLarge_(?:White|Black|TeamColor|SecondaryColor)$/i.test(itemName)) {
    if (!aceActive && (aceItem(itemName) || !['white','black'].includes(theme))) return null;
    return aceColorFamily(itemName)?.[theme] ?? null;
  }
  if(aceItem(itemName)||itemName===UNLOCKED_ROLLED_HOODIE){
    return aceActive ? aceColorFamily(itemName)?.[theme] ?? (aceItem(itemName)?.themeColors?.includes(theme) ? itemName : null) : null;
  }
  if (options?.usingRawAccessoriesMod) {
    if (RAW_JAMO_BY_NAME.has(itemName)) return RAW_314.jamoColors[theme] ?? null;
    const recolored = equipmentColorVariant(rawStockOriginal(itemName), theme);
    return recolored ? RAW_314.displacedStock[recolored] ?? recolored : null;
  }
  if (rawStockOriginals.has(itemName)) return null;
  const value = String(itemName ?? "");
  const explicit = EXPLICIT_COLOR_LOOKUP.get(value);
  if (explicit) return explicit.get(theme) ?? null;
  if (equipmentItem(value)?.displayOnly) return null;
  const match = value.match(COLOR_TOKEN);
  const tokens = THEME_TOKENS[theme];
  if (!match || !tokens) return null;
  const family = COLOR_FAMILIES.get(`${value.slice(0, match.index)}_#${match[2] || ""}`.toLowerCase());
  if (!family) return null;
  for (const token of tokens) if (family.has(token)) {
    const candidate=family.get(token),item=equipmentItem(candidate);
    // Numbered mouthpiece assets can have a fixed graphic or a two-color
    // finish unrelated to their internal "White" or "TeamColor" token.
    if(item?.category==="Mouthpiece"&&!item.semantic.colors.includes(theme))continue;
    return candidate;
  }
  return null;
}

const MOUTHPIECE_COLOR_TOKENS = Object.freeze({
  primary: ["teamcolor", "primary"], secondary: ["secondarycolor", "secondary"], black: ["black"], white: ["white", "offwhite"]
});
const MOUTHPIECE_THEME_DEFAULTS = Object.freeze({
  primary: "GearMouthpiece_PacifierDualHanging_TeamColor",
  secondary: "GearMouthpiece_PacifierDualHanging_SecondaryColor",
  black: "GearMouthpiece_PacifierDualHanging_Black",
  white: "GearMouthpiece_PacifierDualHanging_White"
});
const MOUTHPIECE_FAMILIES = new Map();
for (const item of EQUIPMENT_ITEMS.filter(item => item.category === "Mouthpiece")) {
  const match = item.itemName.match(/^(.*_)([^_]+?)(\d*)$/);
  if (!match) continue;
  const key = `${match[1]}#${match[3]}`.toLowerCase();
  const family = MOUTHPIECE_FAMILIES.get(key) ?? new Map();
  family.set(match[2].toLowerCase(), item.itemName);
  MOUTHPIECE_FAMILIES.set(key, family);
}

export function recolorMouthpieceItem(itemName, theme) {
  const value = String(itemName ?? "");
  if (RETIRED_EQUIPMENT_ITEMS.has(value)) return value;
  const explicit = EXPLICIT_COLOR_LOOKUP.get(value);
  if (explicit) return explicit.get(theme) ?? value;
  const match = value.match(/^(.*_)([^_]+?)(\d*)$/);
  const tokens = MOUTHPIECE_COLOR_TOKENS[theme];
  if (!match || !tokens) return value;
  const family = MOUTHPIECE_FAMILIES.get(`${match[1]}#${match[3]}`.toLowerCase());
  if (family) for (const token of tokens) {
    const candidate = family.get(token);
    if (candidate && isToolMouthpieceColor(candidate)) return candidate;
  }
  // A missing color is not permission to turn a regular pacifier or
  // mouthguard into a hanging one.
  return /PacifierDualHanging/i.test(value)&&BY_ITEM_NAME.has(value) ? MOUTHPIECE_THEME_DEFAULTS[theme] ?? value : value;
}

export function isToolMouthpieceColor(itemName) {
  const value = String(itemName ?? "");
  if (RETIRED_EQUIPMENT_ITEMS.has(value)) return false;
  const item = BY_ITEM_NAME.get(value);
  if (!item || item.category !== "Mouthpiece") return false;
  if (item.themeColors) return item.themeColors.every(color => EQUIPMENT_COLOR_THEMES.includes(color));
  return /(?: Black| White| Primary| Secondary Color| Team Color)$/i.test(item.displayName);
}

export const normalBrand = value => {
  const compact = String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (compact === "jordanbrand") return "jordan";
  if (compact === "underarmour") return "underarmour";
  if (compact === "newbalance") return "newbalance";
  return compact;
};

export function itemBrand(item) {
  for (const tag of item?.tags ?? []) {
    const brand = normalBrand(tag);
    if (["nike", "adidas", "jordan", "underarmour", "newbalance", "pony", "generic"].includes(brand)) return brand;
  }
  return "";
}

export function equipmentItemsFor(category, predicate = () => true) {
  return EQUIPMENT_ITEMS.filter(item => item.category === category && predicate(item));
}

const brandedItemCache = new Map();
export function brandedEquipmentItems(category, teamBrand) {
  const brand = normalBrand(teamBrand);
  if (!brand) return [];
  const key=JSON.stringify([category,brand]);
  if(!brandedItemCache.has(key)){
    brandedItemCache.set(key,equipmentItemsFor(category,item=>item.itemName.startsWith("Gear")&&itemBrand(item)===brand&&item.origin!=="unverified"));
    while(brandedItemCache.size>128)brandedItemCache.delete(brandedItemCache.keys().next().value);
  }
  // Callers receive their own array; filtering/sorting a pool must not change
  // another player's choices. Catalog items themselves are immutable.
  return [...brandedItemCache.get(key)];
}

export const UNLOCKED_POOLS = Object.freeze({
  wristTape: equipmentItemsFor("Wrist Wear", item => item.origin === "unlocked" && canGenerateItem(item)),
  undershirts: EQUIPMENT_ITEMS.filter(item=>item.origin==='unlocked'&&item.category==='Undershirt'&&canGenerateItem(item)),
  socks: equipmentItemsFor("Socks", item => item.origin === "unlocked" && canGenerateItem(item)),
  baggyArmSleeves: equipmentItemsFor("Arm Wear", item => /^GearArmSleeve_Baggy_/i.test(item.itemName)),
  armSleeves: equipmentItemsFor("Arm Wear", item => /^GearArmSleeve_(?:Baggy_|Elbow_armTape_normal_|NikeProDriFitSleeve2)/i.test(item.itemName)),
  bicepBands: equipmentItemsFor("Elbow Wear", item => /^GearBicepBand_/i.test(item.itemName)),
  elbowSweatbands: equipmentItemsFor("Elbow Wear", item => /^ElbowGear_(?:elbowSweatband|RubberBands)/i.test(item.itemName)),
  elbowPadsAndBraces: equipmentItemsFor("Elbow Wear", item => /^ElbowGear_(?:armBrace|elbowBrace|elbowpad)/i.test(item.itemName)),
  shoulderStabilizers: equipmentItemsFor("Elbow Wear", item => /ShoulderStabilizer/i.test(item.itemName)),
  legSleeves: equipmentItemsFor("Leg Sleeves", item => canGenerateItem(item) && (/^GearLegsBase_(?:Left|Right)Sleeve_/i.test(item.itemName) || item.origin === "unlocked")),
  unlockedMouthpieces: equipmentItemsFor("Mouthpiece", item => /^(?:Battle|NXTRND|Nike|Shock)\b/i.test(item.displayName) && isToolMouthpieceColor(item.itemName)),
  hangingMouthpieces: equipmentItemsFor("Mouthpiece", item => item.tags.includes("HangingMouthpiece") && isToolMouthpieceColor(item.itemName)),
  colorfulHangingMouthpieces: equipmentItemsFor("Mouthpiece", item => item.randomColorOnly || /^GearMouthpiece_PacifierDualHanging_(?:Yellow|Red|Orange|Green|Pink|Neon|Blue|LightBlue|Purple)(?:2|3)?$/.test(item.itemName) || /^GearMouthpiece_PacifierDualHanging_White(?:[4-9]|1[0-2])$/.test(item.itemName)),
  standardPacifiers: equipmentItemsFor("Mouthpiece", item => /^GearMouthpiece_PacifierDual_(?!Hanging)/i.test(item.itemName) && isToolMouthpieceColor(item.itemName)),
  mouthguards: equipmentItemsFor("Mouthpiece", item => /^GearMouthpiece_Mouthguard/i.test(item.itemName) && isToolMouthpieceColor(item.itemName)),
  // Deliberate allowlist: old neckpad IDs are repurposed by mods. Unknown styles
  // must not leak into generated neckwear. Balaclavas use their FaceWear pool.
  neckwear: EQUIPMENT_ITEMS.filter(item =>
    (item.category === "Neckwear" && item.origin === "unlocked" && (!colorInventory.unclassifiedNeckwear.includes(item.itemName) || Object.hasOwn(sourcedInventory.displayNames, item.itemName)))
    && canGenerateItem(item)),
  balaclavas: equipmentItemsFor("Face Wear", item => item.origin === "unlocked" && !item.displayOnly && /^FaceGear_Balaclava(?:OverNose|UnderLip)(?:_|$)/.test(item.itemName)),
  thighPads: equipmentItemsFor("Thigh Pads", item => item.origin === "unlocked" && !item.displayOnly),
  towels: equipmentItemsFor("Towel", item => item.origin === "unlocked" && !item.displayOnly)
});

export const RAW_ACCESSORIES_POOLS = Object.freeze({
  gloves: equipmentItemsFor('Gloves',item=>item.origin==='raw'&&canGenerateItem(item)),
  towels: equipmentItemsFor('Towel',item=>item.origin==='raw'&&canGenerateItem(item)),
  armSleeves: RAW_JAMO_ITEMS,
  backplates: equipmentItemsFor("Back Plate", item => item.origin === "raw" && canGenerateItem(item)),
  neckwear: EQUIPMENT_ITEMS.filter(item => item.origin === "raw" && ["Neckwear", "Neck Pad"].includes(item.category)),
  skullcaps: EQUIPMENT_ITEMS.filter(item => item.origin === "raw" && item.category === "Guardian Cap" && canGenerateItem(item))
});

export const EQUIPMENT_TRUCK_POOLS = Object.freeze({
  armSleeves: equipmentItemsFor("Arm Wear", item => item.origin === "eljax" && canGenerateItem(item)),
  visors: equipmentItemsFor("Visor", item => item.origin === "eljax" && canGenerateItem(item)),
  chinCovers: equipmentItemsFor("Chin Cover", item => item.origin === "eljax" && canGenerateItem(item)),
  // Archived GameDay items use HeadBand, even when the same ID is stock in WaistWear.
  waistPlaycalls: offlineInventory.items.filter(item=>item.category==='Waist Playcall Band')
    .map(item=>({...item,semantic:equipmentItem(item.itemName).semantic})),
  handwarmers: equipmentItemsFor("Handwarmer", item => item.origin === "eljax" && canGenerateItem(item)),
  thighPads: equipmentItemsFor("Thigh Pads", item => item.origin === "eljax" && canGenerateItem(item))
});

// Preserve the mouthpiece's form and brand when changing existing colors.
// Unknown custom assets stay untouched rather than guessing their variants.
export function mouthpieceColorVariants(itemName, allowRandomColors = false) {
  const current = equipmentItem(itemName);
  if (!current || current.category !== "Mouthpiece" || /(?:^|_)None$/i.test(itemName)) return [];
  const kind = value => /PacifierDualHanging/i.test(value) ? "hanging" : /PacifierDual_/i.test(value) ? "pacifier" : /Mouthguard/i.test(value) ? "mouthguard" : null;
  const brand = value => /^(Battle|NXTRND|Nike|Shock)\b/i.exec(value.displayName)?.[1]?.toLowerCase() ?? "generic";
  const type = kind(itemName); if (!type) return [];
  const allowed = new Set([...UNLOCKED_POOLS.hangingMouthpieces, ...UNLOCKED_POOLS.standardPacifiers, ...UNLOCKED_POOLS.mouthguards, ...(allowRandomColors ? UNLOCKED_POOLS.colorfulHangingMouthpieces : [])].map(item => item.itemName));
  return EQUIPMENT_ITEMS.filter(item => allowed.has(item.itemName) && kind(item.itemName) === type && brand(item) === brand(current));
}
