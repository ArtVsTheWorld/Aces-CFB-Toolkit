import { equipmentTags, equipmentColorVariant, recolorEquipmentItem, isRawJamoItem, rawStockOriginal } from "../catalog.js";
import { accessoryColorSlot, neutralAccessorySlots } from "../teamAccessoryColors.js";

// The recolor pass supports known mod families automatically. Pool toggles
// decide which new items may be generated, never how worn items are recolored.
export const ACCESSORY_RECOLOR_CONTEXT = Object.freeze({usingRawAccessoriesMod:true});

export const DEFAULT_ACCESSORY_COLOR_WEIGHTS = Object.freeze({ white: 65, black: 20, primary: 10, secondary: 5 });
export const EVEN_ACCESSORY_COLOR_WEIGHTS = Object.freeze({ white: 25, black: 25, primary: 25, secondary: 25 });
export const DEFAULT_TAPE_COLOR_WEIGHTS = Object.freeze({ white: 95, black: 5, primary: 0, secondary: 0 });
const STOCK_LEG_COLOR_FAMILIES = new Map([
  ["gearlegbase_socks_under_both", "GearLegBase_Socks_Under_Both_White"],
  ["gearlegsbase_leftsleeve", "GearLegsBase_LeftSleeve_White"],
  ["gearlegsbase_rightsleeve", "GearLegsBase_RightSleeve_White"],
]);
const key = name => String(name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const TAPE_DEFAULTS = new Map();
for (const [names, values] of [
  [["Alabama", "Alabama Crimson Tide", "Bama", "Georgia", "Georgia Bulldogs", "UGA", "Missouri", "Mizzou", "Nebraska", "Northwestern", "Penn State", "Penn St", "Penn State Nittany Lions", "Purdue", "USC", "Southern California", "USC Trojans", "Wake Forest", "Cincinnati", "Texas Tech", "UCF", "Central Florida", "Army", "Army West Point", "Southern Miss", "Southern Mississippi", "Oregon State", "Oregon St", "Oklahoma State", "Oklahoma St", "NIU", "Northern Illinois", "N. Illinois", "App State", "App St", "Appalachian State", "Appalachian St", "Kennesaw State", "Kennesaw St"], [0, 100, 0, 0]],
  [["Vanderbilt", "Ohio State", "Colorado"], [100, 0, 0, 0]],
  [["Michigan"], [0, 0, 100, 0]],
  [["Boston College", "Miami", "Miami (FL)", "Pitt", "Pittsburgh", "Iowa State"], [70, 30, 0, 0]],
  [["Florida State", "Syracuse"], [55, 25, 20, 0]],
  [["Houston"], [70, 0, 30, 0]]
]) for (const name of names) TAPE_DEFAULTS.set(key(name), Object.fromEntries(Object.keys(DEFAULT_TAPE_COLOR_WEIGHTS).map((color, index) => [color, values[index]])));
const baseTapeWeights = name => ({ ...(TAPE_DEFAULTS.get(key(name)) ?? DEFAULT_TAPE_COLOR_WEIGHTS) });
function moveNeutralWeights(weights, neutrals) {
  for (const color of ['black','white']) {
    const slot = accessoryColorSlot(color, neutrals);
    if (slot !== color) {
      weights[slot] += weights[color];
      weights[color] = 0;
    }
  }
  return weights;
}
export function defaultTeamTapeWeights(name, palette) {
  return moveNeutralWeights(baseTapeWeights(name), neutralAccessorySlots(palette));
}
const WHITE_ACCESSORY_TEAMS = new Set(["Alabama", "Alabama Crimson Tide", "Bama", "Georgia", "Georgia Bulldogs", "UGA", "Nebraska", "Nebraska Cornhuskers", "Penn State", "Penn St", "Penn State Nittany Lions", "USC", "Southern California", "USC Trojans"].map(key));
const NORTH_CAROLINA_TEAMS=new Set(['North Carolina','North Carolina Tar Heels','UNC','UNC Tar Heels','N. Carolina'].map(key));
const STOCK_ACCESSORY_OVERRIDES = {
  georga: {white:60, black:0, primary:40, secondary:0},
  lsutigers: {white:0, black:0, primary:90, secondary:10},
  ncarol: {white:0, black:0, primary:60, secondary:40},
  oklast: {white:0, black:40, primary:40, secondary:20},
  vander: {white:0, black:0, primary:50, secondary:50},
};
const STOCK_LIGHT_ACCENT_OVERRIDES = new Set(['northw','troyst','jvst']);

function stockAccessoryWeights(palette, {primary, secondary}) {
  const {stockAsset} = palette;
  if (Object.hasOwn(STOCK_ACCESSORY_OVERRIDES, stockAsset)) return {...STOCK_ACCESSORY_OVERRIDES[stockAsset]};
  if (primary === 'black') return {white:10, black:0, primary:70, secondary:20};
  if (primary === 'white') return {white:0, black:5, primary:80, secondary:15};
  if (secondary === 'white') return {white:0, black:10, primary:25, secondary:65};
  if (secondary === 'black') return STOCK_LIGHT_ACCENT_OVERRIDES.has(stockAsset)
    ? {white:60, black:0, primary:30, secondary:10}
    : {white:20, black:0, primary:40, secondary:40};
  return {white:55, black:5, primary:20, secondary:20};
}

export function defaultTeamAccessoryWeights(name, palette) {
  const neutrals = neutralAccessorySlots(palette);
  const {primary,secondary} = neutrals;
  let weights;
  if (palette?.source === 'stock-home') {
    weights = stockAccessoryWeights(palette, neutrals);
  } else if (palette?.source === 'teambuilder') {
    if (primary === 'black') return {white:0,black:0,primary:90,secondary:10};
    weights = secondary === 'black' ? {white:80,black:0,primary:10,secondary:10}
      : {white:75,black:5,primary:10,secondary:10};
  } else if (NORTH_CAROLINA_TEAMS.has(key(name))) {
    weights = {white:90,black:0,primary:10,secondary:0};
  } else {
    weights = WHITE_ACCESSORY_TEAMS.has(key(name)) ? {...DEFAULT_TAPE_COLOR_WEIGHTS} : baseTapeWeights(name);
  }
  return moveNeutralWeights(weights, neutrals);
}
export function defaultTeamTapeSlotColors(name) { return WHITE_ACCESSORY_TEAMS.has(key(name)) ? { LeftWristWear:"white", RightWristWear:"white", LeftSpat:"black", RightSpat:"black" } : {}; }
// Legacy callers may still request a single color; use the most likely default.
export function defaultTeamTapeColor(name, palette) { return Object.entries(defaultTeamTapeWeights(name, palette)).sort((a, b) => b[1] - a[1])[0][0]; }
export function normalizeAccessoryColorWeights(value = DEFAULT_ACCESSORY_COLOR_WEIGHTS) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Accessory color percentages must include White, Black, Team primary, and Team secondary.");
  const weights = Object.fromEntries(Object.keys(DEFAULT_ACCESSORY_COLOR_WEIGHTS).map(color => [color, Number(value[color])]));
  if (Object.values(weights).some(weight => !Number.isFinite(weight) || weight < 0 || weight > 100)) throw new Error("Accessory color percentages must be numbers from 0 through 100.");
  if (Math.abs(Object.values(weights).reduce((sum, weight) => sum + weight, 0) - 100) > 0.000001) throw new Error("Accessory color percentages must total 100%.");
  return weights;
}
export function normalizeTeamTapeColors(value = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Tape color percentages must be configured for each team.");
  return Object.fromEntries(Object.entries(value).map(([team, color]) => {
    try {
      if (typeof color === "string") {
        if (!Object.hasOwn(DEFAULT_TAPE_COLOR_WEIGHTS, color)) throw new Error("Choose White, Black, Primary, or Secondary.");
        color = Object.fromEntries(Object.keys(DEFAULT_TAPE_COLOR_WEIGHTS).map(name => [name, name === color ? 100 : 0]));
      }
      if (!color || typeof color !== "object" || Array.isArray(color) || Object.keys(DEFAULT_TAPE_COLOR_WEIGHTS).some(name => color[name] === null || color[name] === undefined || typeof color[name] === "boolean" || String(color[name]).trim() === "")) throw new Error("Enter all four percentages from 0 through 100.");
      const weights = normalizeAccessoryColorWeights(color);
      if (Object.values(weights).some(value => !Number.isInteger(value))) throw new Error("Use whole-number percentages. Balance to 100% can round your mix.");
      return [team.trim().toLowerCase(), weights];
    } catch (error) { throw new Error(`Tape color for ${team}: ${error.message.replaceAll("Accessory color", "Tape color")}`); }
  }));
}
export function normalizeTeamAccessoryColors(value = {}) {
  try { return normalizeTeamTapeColors(value); }
  catch (error) { throw new Error(error.message.replaceAll("Tape color", "Accessory color").replaceAll("Tape Color", "Accessory Color")); }
}
export function teamAccessoryWeights(name, overrides = {}, palette) {
  const team = String(name ?? "").trim().toLowerCase();
  return Object.hasOwn(overrides, team) ? normalizeTeamAccessoryColors({ [team]: overrides[team] })[team] : defaultTeamAccessoryWeights(name,palette);
}
export function teamTapeWeights(name, overrides = {}, palette) { const team = String(name ?? "").trim().toLowerCase(); return Object.hasOwn(overrides, team) ? normalizeTeamTapeColors({ [team]: overrides[team] })[team] : defaultTeamTapeWeights(name, palette); }
export function teamTapeColor(name, overrides = {}, palette) { return Object.entries(teamTapeWeights(name, overrides, palette)).sort((a, b) => b[1] - a[1])[0][0]; }
export function rollAccessoryColorTheme(rng, weights = DEFAULT_ACCESSORY_COLOR_WEIGHTS) {
  const roll = rng() * 100;
  let threshold = 0;
  for (const color of Object.keys(DEFAULT_ACCESSORY_COLOR_WEIGHTS)) { threshold += weights[color]; if (roll < threshold) return color; }
  return "secondary";
}
export function isWristTape(itemName, slot) { return ["LeftWristWear", "RightWristWear"].includes(slot) && (equipmentTags(itemName).includes("GearWrist_Tape") || /^(?:GearWrist_wristTaped(?:Lite|Normal|Max)_|G_WristTaped_Max_)/i.test(String(itemName))); }
export function isArmTape(itemName, slot) { return ["LeftArmWear", "RightArmWear"].includes(slot) && /^GearArmSleeve_(?:Undershirt|Quarter)_armTape_normal_(?:Black|OffWhite|TeamColor|SecondaryColor)$/i.test(String(itemName)); }
export function recolorTapeItem(itemName, color, slot, options) {
  if (!Object.hasOwn(DEFAULT_TAPE_COLOR_WEIGHTS, color)) throw new Error("Tape color must be White, Black, Primary, or Secondary.");
  const item = String(itemName ?? "");
  // GearSpats_override_* items control cleat colors; they are not ankle tape.
  const stock = options?.usingRawAccessoriesMod ? rawStockOriginal(item) : item;
  if (["LeftSpat", "RightSpat"].includes(slot) && /^GearSpats_spatThin_/i.test(stock)) return recolorEquipmentItem(item, color, options);
  if (!isWristTape(stock, slot) && !isArmTape(stock, slot)) return item;
  if (/^G_WristTaped_Max_/i.test(stock)) return recolorEquipmentItem("GearWrist_wristTapedMax_TeamColor", color, options);
  return recolorEquipmentItem(item, color, options);
}
export function legLayerColorVariant(asset, color, options) {
  // Native saves can use different capitalization. Only the three stock IDs
  // enter a new family. Already-colored items use their own catalog family.
  const unlockedVariant = STOCK_LEG_COLOR_FAMILIES.get(String(asset ?? "").toLowerCase());
  if (unlockedVariant && (options?.installedSources?.unlocked ?? options?.usingUnlockedMod) !== true) return null;
  return equipmentColorVariant(unlockedVariant ?? asset, color, options);
}
export function recolorPlayerAccessories(loadouts, theme, tapeColor, tapeSlotColors = {}, context = {}, protectedElements, towelColor = theme) {
  const options = {usingRawAccessoriesMod:context.usingRawAccessoriesMod===true,usingAceEquipmentMod:context.usingAceEquipmentMod===true};
  const replacements = new Map();
  for (const loadout of loadouts) for (const element of loadout.loadoutElements) {
    const slot = element.slotType ?? element.slot, oldItem = element.itemAssetName;
    if (slot === "MouthWear" || protectedElements?.has(element)) continue;
    const stock = options.usingRawAccessoriesMod ? rawStockOriginal(oldItem) : oldItem;
    const jamo = options.usingRawAccessoriesMod && isRawJamoItem(oldItem);
    const newItem = slot === "Towel" ? recolorEquipmentItem(oldItem, towelColor, context)
      : slot === "InnerPants" ? legLayerColorVariant(oldItem, theme, context) ?? oldItem
      : !jamo && (["LeftSpat", "RightSpat"].includes(slot) || isWristTape(stock, slot) || isArmTape(stock, slot))
      ? recolorTapeItem(oldItem, tapeSlotColors[slot] ?? tapeColor, slot, options) : recolorEquipmentItem(oldItem, theme, options);
    if (newItem !== oldItem) { element.itemAssetName = newItem; replacements.set(oldItem, newItem); }
  }
  return replacements;
}
