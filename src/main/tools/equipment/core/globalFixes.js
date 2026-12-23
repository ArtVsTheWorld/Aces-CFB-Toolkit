import {normalizeCleatColorMode,normalizeTeamCleatColors,teamCleatColor,applyCleatColorOverride} from './cleatColors.js';
import {removeSelectedEquipment,normalizeRemovalItems,captureRemovalItems} from './removal.js';
import {toolProgressCount} from '../../../services/toolProgress.js';
import {isOriginalEaPlayer,originalEaProtectionEnabled} from '../../../services/originalEaPlayers.js';
import { shuffledFrequencyCandidates } from './frequency.js';
import { helmetPopulationAudit } from "./helmetPopulation.js";
import { parseRef, sf } from "../openSave.js";
import { EQUIPMENT_COLOR_THEMES, equipmentDisplayName, isInvalidMouthpieceAsset, mouthpieceColorVariants, UNLOCKED_POOLS, UNLOCKED_ROLLED_HOODIE } from "../catalog.js";
import { ACCESSORY_RECOLOR_CONTEXT, EVEN_ACCESSORY_COLOR_WEIGHTS, normalizeAccessoryColorWeights, normalizeTeamTapeColors, normalizeTeamAccessoryColors, teamAccessoryWeights, rollAccessoryColorTheme, teamTapeWeights, defaultTeamTapeSlotColors } from "./recolor.js";
import { createAccessoryThemeRecolorer } from './secondaryAccessoryTheme.js';
import { mulberry32, preferLowestCompressionTee } from "./patcher.js";
import { enforceArmSleeveCompatibility, enforceMouthpieceCompatibility, equippedMask } from "./compatibility.js";
import { applyUnlockedTattooPlan, buildUnlockedTattooPopulationPlan, clearPlayerTattoos, repairUnlockedTattooLoadout, planPositionTattoos, auditFlatTattoos, tattooPositionEligible } from "./tattoos.js";
import { buildHelmetBalancePlan, canUseVicis, helmetFamily, VICIS_HELMET } from "./helmetBalance.js";
import { chooseFacemaskWithRareStyles, conflictingFacemask, effectiveHelmetWeights, facemaskAllowedForPositions, facemaskPoolForPosition, facemaskPositionAllowed, fitAxiomVisor, helmetAllowed, helmetAllowedInMix, helmetModel, isRareFacemask, normalizeHelmetDistribution, OAKLEY_CLEAR_VISOR, rollCompatibleFacemask, rollCustomHelmet } from "./helmets.js";
import { SPECTER_ITEMS, specterBaseHelmet, specterItem } from '../specterInventory.js';
import { POSITION_GROUPS, UNDERSHIRT_ASSETS, normalizeUndershirtWeights, normalizeVisorFrequencies, positionGroup } from "./passSettings.js";
import { normalizeFacemaskPools } from "./helmets.js";
import { correctBearsPadsSleeves, removeHandwarmers } from "./targetedCorrections.js";
import { replaceUnlockedSocks } from "./unlockedSocks.js";
import { buildUniformStylePlan, applyUniformStylePlan, LOWEST_JERSEYS } from "./unlockedUniforms.js";
import { allowRareMidriffs, hasNoUndershirt, lowestJerseyFit } from "./lowestJerseyFit.js";
import { deleteCutoffTowelEntries, isCutoffPants, uniformItem } from "./uniformCompatibility.js";
import { mouthpieceProfile, normalizeMouthpiecePositions } from './mouthpieceSettings.js';

export const APPROVED_SKILL_HELMETS = ["GearHelmet_Axiom", "GearHelmet_SchuttF7", "GearHelmet_SchuttF7Pro", "GearHelmet_Speed_Flex"];
const APPROVED_HELMET_SET = new Set(APPROVED_SKILL_HELMETS);
const OFFENSIVE_LINE_POSITIONS = new Set(["LT", "LG", "C", "RG", "RT"]);
const VISOR_POSITIONS = new Set(["WR", "CB", "FS", "SS", "LOLB", "MLB", "ROLB", "LB", "TE", "HB", "RB", "LE", "RE", "DT", "EDGE"]);
export {OAKLEY_CLEAR_VISOR};
export const OAKLEY_VISOR_REPLACEMENTS = Object.freeze({ GearVisor_visorClear: OAKLEY_CLEAR_VISOR, GearVisor_visorClearReflective: "GearVisor_visorOakley_clearreflective", GearVisor_visorDark: "GearVisor_visorOakley_Dark", GearVisor_visorDarkLight: "GearVisor_visorOakley_DarkLight" });
export const GAMEDAY_CLEAR_VISORS=Object.freeze(['GearVisor_visorTeamOakley_clear','gearvisor_visorbrandvisors_clear']);
const QUICKSTART_GAMEDAY_VISORS=Object.freeze([OAKLEY_CLEAR_VISOR,...GAMEDAY_CLEAR_VISORS]);
const SPECTER_VISORS=SPECTER_ITEMS.filter(item=>item.category==='Visor'&&!item.manualOnly&&!item.specterPending).map(item=>item.itemName);
export function brandedVisorReplacement(item,usingGameDay,rng){
  if(usingGameDay&&[OAKLEY_CLEAR_VISOR,'GearVisor_visorClear'].includes(item))return GAMEDAY_CLEAR_VISORS[Math.floor(rng()*GAMEDAY_CLEAR_VISORS.length)];
  return Object.hasOwn(OAKLEY_VISOR_REPLACEMENTS,item)?OAKLEY_VISOR_REPLACEMENTS[item]:null;
}
export function visorChanceForPosition(position) { const value=String(position??"").toUpperCase(); if(value==="QB"||["LE","RE","DT","EDGE"].includes(value))return 0.20; if(["WR","CB"].includes(value))return 0.60; return VISOR_POSITIONS.has(value)?0.40:0; }
const BROKEN_HOODIE_ASSET = "Gear_Undershirt_Hoodie";
const HOODIE_ASSET = "Gear_Undershirt_HoodieSleeveless";
const ROLLED_JERSEY_UNDERSHIRTS = [
  [HOODIE_ASSET, 5],
  ["Gear_Undershirt_CompressionTCrewSleeveless_Secondary", 30],
  ["Gear_Undershirt_CompressionTCrewSleeveless", 25],
  ["Gear_Undershirt_CompressionTCrewSleeveless_White", 35],
  ["Gear_Undershirt_CompressionTCrewSleeveless_Black", 5]
];
const LARGE_BODY_ROLLED_JERSEY_UNDERSHIRTS = [
  [HOODIE_ASSET, 5],
  ["Gear_Undershirt_CompressionTCrewSleeveless_Secondary", 30],
  ["Gear_Undershirt_CompressionTCrewSleeveless", 25],
  ["Gear_Undershirt_CompressionTCrewSleeveless_White", 30],
  ["Gear_Undershirt_CompressionTCrewSleeveless_Black", 5],
  ["Undershirt_None", 5]
];
export const UNDERSHIRT_DISTRIBUTION_LABEL = "Most players: hoodie 5%, team secondary 30%, team primary 25%, white 35%, black 5%. Muscular/standard builds: hoodie 5%, team secondary 30%, team primary 25%, white 30%, black 5%, no undershirt 5%.";
const LARGE_BODY_TYPES = new Set(["muscular", "standard"]);
const SOCK_STYLE_MIX = [
  ["Gear_Socks_Low", 85],
  ["Gear_Socks_High", 14],
  ["Gear_Socks_Under", 1]
];
export const SOCK_DISTRIBUTION_LABEL = "Mid socks become low socks 85%, high socks 14%, or under socks 1%. Mid socks are retained when spats are worn on both feet.";
export const HELMET_FAMILY_DISTRIBUTION_LABEL = "Replacement helmets use SpeedFlex 70%, Axiom 10%, Schutt F7 10%, and Schutt F7 Pro 10%.";
export const UNDERSHIRT_COLOR_MODES = Object.freeze({
  primary: "Gear_Undershirt_CompressionTCrewSleeveless",
  secondary: "Gear_Undershirt_CompressionTCrewSleeveless_Secondary",
  white: "Gear_Undershirt_CompressionTCrewSleeveless_White",
  black: "Gear_Undershirt_CompressionTCrewSleeveless_Black"
});

const MASKS = {
  GearHelmet_VicisZero2: {
    qb: [["GearFaceMask_VicisZero2BAR", 65], ["GearFaceMask_VicisZero2Robot", 25], ["GearFaceMask_VicisZero2_Robot808", 10]],
    skill: [["GearFaceMask_VicisZero2BAR", 40], ["GearFaceMask_VicisZero23BARRB", 25], ["GearFaceMask_VicisZero2Robot", 20], ["GearFaceMask_VicisZero2_RobotJagged", 15]],
    lb: [["GearFaceMask_VicisZero23BARLB", 35], ["GearFaceMask_VicisZero2RobotLB", 30], ["GearFaceMask_VicisZero2_Robot808", 20], ["GearFaceMask_VicisZero2_RobotJagged", 15]]
  },
  GearHelmet_Axiom: {
    qb: [["GearFaceMask_Axiom2barsingle", 18], ["GearFaceMask_Axiom2BarJagged", 7], ["GearFaceMask_Axiom3BarSingle", 5], ["GearFaceMask_AxiomRobotStraight", 22], ["GearFaceMask_AxiomRobotRBStraight", 18], ["GearFaceMask_AxiomRobotJagged", 14], ["GearFaceMask_AxiomRobotRBJagged", 11], ["GearFaceMask_AxiomRobot808", 5]],
    skill: [["GearFaceMask_Axiom2barsingle", 15], ["GearFaceMask_Axiom2BarJagged", 6], ["GearFaceMask_Axiom3BarSingle", 4], ["GearFaceMask_AxiomRobotStraight", 20], ["GearFaceMask_AxiomRobotRBStraight", 20], ["GearFaceMask_AxiomRobotJagged", 15], ["GearFaceMask_AxiomRobotRBJagged", 15], ["GearFaceMask_AxiomRobot808", 5]],
    lb: [["GearFaceMask_Axiom2barsingle", 10], ["GearFaceMask_Axiom2BarJagged", 5], ["GearFaceMask_Axiom3BarLBSingle", 7], ["GearFaceMask_Axiom3BarLBJagged", 3], ["GearFaceMask_AxiomRobotStraight", 15], ["GearFaceMask_AxiomRobotRBStraight", 20], ["GearFaceMask_AxiomRobotJagged", 15], ["GearFaceMask_AxiomRobotRBJagged", 20], ["GearFaceMask_AxiomRobot808", 5]]
  },
  GearHelmet_SchuttF7: {
    qb: [["GearFaceMask_F72Bar", 50], ["GearFaceMask_F72BarJagged", 10], ["GearFaceMask_F73Bar", 5], ["GearFaceMask_F7Robot", 8], ["GearFaceMask_F7Robot808", 4], ["GearFaceMask_F7RobotJagged", 6], ["GearFaceMask_F7RobotJagged2", 4], ["GearFaceMask_F7RobotJagged3", 3], ["GearFaceMask_F7RobotRB", 5], ["GearFaceMask_F7RobotRB2", 5]],
    skill: [["GearFaceMask_F72Bar", 40], ["GearFaceMask_F72BarJagged", 10], ["GearFaceMask_F73BarRB", 10], ["GearFaceMask_F7Robot", 8], ["GearFaceMask_F7Robot808", 4], ["GearFaceMask_F7RobotJagged", 7], ["GearFaceMask_F7RobotJagged2", 5], ["GearFaceMask_F7RobotJagged3", 4], ["GearFaceMask_F7RobotRB", 6], ["GearFaceMask_F7RobotRB2", 6]],
    lb: [["GearFaceMask_F72Bar", 30], ["GearFaceMask_F72BarJagged", 10], ["GearFaceMask_F73Bar", 10], ["GearFaceMask_F73BarRB", 10], ["GearFaceMask_F7Robot", 7], ["GearFaceMask_F7Robot808", 4], ["GearFaceMask_F7RobotJagged", 7], ["GearFaceMask_F7RobotJagged2", 5], ["GearFaceMask_F7RobotJagged3", 4], ["GearFaceMask_F7RobotRB", 7], ["GearFaceMask_F7RobotRB2", 6]]
  },
  GearHelmet_SchuttF7Pro: {
    qb: [["GearFaceMask_F7Pro2Bar", 60], ["GearFaceMask_F7Pro3BarRB", 10], ["GearFaceMask_F7ProRobot", 10], ["GearFaceMask_F7ProRobotJagged", 7], ["GearFaceMask_F7ProRobotJagged2", 5], ["GearFaceMask_F7ProRobotJagged3", 3], ["GearFaceMask_F7ProRobotRB", 5]],
    skill: [["GearFaceMask_F7Pro2Bar", 50], ["GearFaceMask_F7Pro3BarRB", 10], ["GearFaceMask_F7Pro3BarLB", 5], ["GearFaceMask_F7ProRobot", 10], ["GearFaceMask_F7ProRobotJagged", 8], ["GearFaceMask_F7ProRobotJagged2", 6], ["GearFaceMask_F7ProRobotJagged3", 4], ["GearFaceMask_F7ProRobotRB", 7]],
    lb: [["GearFaceMask_F7Pro2Bar", 35], ["GearFaceMask_F7Pro3BarLB", 15], ["GearFaceMask_F7Pro3BarRB", 10], ["GearFaceMask_F7ProRobot", 10], ["GearFaceMask_F7ProRobotJagged", 9], ["GearFaceMask_F7ProRobotJagged2", 7], ["GearFaceMask_F7ProRobotJagged3", 5], ["GearFaceMask_F7ProRobotRB", 9]]
  },
  GearHelmet_Speed_Flex: {
    qb: [["GearFaceMask_Speedflex2BarQB", 50], ["GearFaceMask_Speedflex2Bar", 12], ["GearFaceMask_Speedflex2Bar_WR", 8], ["GearFaceMask_SpeedflexRobot", 8], ["GearFaceMask_SpeedflexRobot808", 5], ["GearFaceMask_SpeedflexRobot808Jagged", 4], ["GearFaceMask_SpeedflexRobotJagged", 7], ["GearFaceMask_SpeedflexRobotRB", 3], ["GearFaceMask_SpeedflexRobotRBJagged", 3]],
    skill: [["GearFaceMask_Speedflex2Bar_WR", 38], ["GearFaceMask_Speedflex2Bar", 17], ["GearFaceMask_Speedflex3BarRB", 8], ["GearFaceMask_Speedflex3BarRBJagged", 7], ["GearFaceMask_SpeedflexRobot", 7], ["GearFaceMask_SpeedflexRobot808", 4], ["GearFaceMask_SpeedflexRobot808Jagged", 4], ["GearFaceMask_SpeedflexRobotJagged", 6], ["GearFaceMask_SpeedflexRobotRB", 5], ["GearFaceMask_SpeedflexRobotRBJagged", 4]],
    lb: [["GearFaceMask_Speedflex2Bar", 30], ["GearFaceMask_Speedflex3BarLB", 15], ["GearFaceMask_Speedflex3Bar", 8], ["GearFaceMask_Speedflex3BarRBJagged", 7], ["GearFaceMask_SpeedflexRobot", 7], ["GearFaceMask_SpeedflexRobot808", 4], ["GearFaceMask_SpeedflexRobot808Jagged", 5], ["GearFaceMask_SpeedflexRobotJagged", 7], ["GearFaceMask_SpeedflexRobotRB", 9], ["GearFaceMask_SpeedflexRobotRBJagged", 8]]
  }
};

function slotOf(element) {
  return element?.slotType || (/^GearFaceMask/i.test(element?.itemAssetName ?? "") ? "FaceMask" : "");
}

function setSlot(elements, slot, itemAssetName) {
  const existing = elements.find(element => slotOf(element) === slot);
  if (existing) {
    existing.itemAssetName = itemAssetName;
    if (!existing.slotType && slot === "FaceMask") existing.slotType = "FaceMask";
  } else elements.push({ slotType: slot, itemAssetName });
}

function weightedChoice(options, rng) {
  let roll = rng() * options.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [value, weight] of options) {
    roll -= weight;
    if (roll < 0) return value;
  }
  return options.at(-1)[0];
}

export function rollApprovedHelmet(rng, allowVicis = false, position = "") {
  const roll = rng();
  if (allowVicis) {
    const weight = canUseVicis(position) ? 100 : 97;
    if (roll < 68 / weight) return "GearHelmet_Speed_Flex";
    if (roll < 75.5 / weight) return "GearHelmet_SchuttF7";
    if (roll < 83 / weight) return "GearHelmet_SchuttF7Pro";
    if (roll < 97 / weight) return "GearHelmet_Axiom";
    return VICIS_HELMET;
  }
  if (roll < 0.70) return "GearHelmet_Speed_Flex";
  if (roll < 0.80) return "GearHelmet_Axiom";
  if (roll < 0.90) return "GearHelmet_SchuttF7";
  return "GearHelmet_SchuttF7Pro";
}

export function rollFacemask(helmet, position, rng) {
  const group = position === "QB" ? "qb" : /^(?:LOLB|MLB|ROLB|LB)$/.test(position) ? "lb" : "skill";
  const normal = MASKS[specterBaseHelmet(helmet)]?.[group]?.filter(([mask])=>!isRareFacemask(mask));
  if (!normal?.length) return rollCompatibleFacemask(helmet, position, rng);
  const extra = helmetModel(helmet)?.observedMasks.filter(mask => !isRareFacemask(mask)&&!normal.some(([id])=>id===mask) && (!/Kicker/i.test(mask) || positionGroup(position)==='K/P')) ?? [];
  return chooseFacemaskWithRareStyles(facemaskPoolForPosition(helmet,position),rng,
    roll=>weightedChoice([...normal,...extra.map(mask=>[mask,5])],()=>roll));
}

export function rollRolledJerseyUndershirt(rng, colorMode = "weighted", bodyType = "", customWeights) {
  if (!["weighted", "custom"].includes(colorMode)) {
    const selected = UNDERSHIRT_COLOR_MODES[colorMode];
    if (!selected) throw new Error(`Unknown undershirt color mode: ${colorMode}`);
    return selected;
  }
  if (colorMode === "custom") {
    const mix = normalizeUndershirtWeights(customWeights)[LARGE_BODY_TYPES.has(String(bodyType).trim().toLowerCase()) ? "large" : "regular"];
    return weightedChoice(Object.entries(mix).map(([key, value]) => [UNDERSHIRT_ASSETS[key], value]), rng);
  }
  return weightedChoice(
    LARGE_BODY_TYPES.has(String(bodyType).trim().toLowerCase())
      ? LARGE_BODY_ROLLED_JERSEY_UNDERSHIRTS
      : ROLLED_JERSEY_UNDERSHIRTS,
    rng
  );
}

export function rollSockStyle(rng) {
  return weightedChoice(SOCK_STYLE_MIX, rng);
}

function hasSpatsOnBothFeet(elements) {
  return ["LeftSpat", "RightSpat"].every(slot => {
    const asset = elements.find(element => slotOf(element) === slot)?.itemAssetName;
    return Boolean(asset) && !/(?:^|_)none$/i.test(asset);
  });
}

export function visorPopulationGroup(position) {
  const group = positionGroup(position);
  return POSITION_GROUPS.includes(group) ? group : null;
}

function legitimateRosterPlayer(record, teamNames, fcsTeamIndexes) {
  if (!record || record.isEmpty) return false;
  const teamIndex = Number(sf(record, "TeamIndex"));
  const first = String(sf(record, "FirstName") ?? "").trim(), last = String(sf(record, "LastName") ?? "").trim();
  const position = String(sf(record, "Position") ?? "").trim().toUpperCase();
  return Number.isInteger(teamIndex) && teamIndex >= 0 && (teamIndex !== 255 || fcsTeamIndexes.has(teamIndex)) && (!teamNames.size || teamNames.has(teamIndex) || fcsTeamIndexes.has(teamIndex)) && first && last && position && !(first === "Omar" && last === "Omar" && position === "QB");
}

function onFieldLoadouts(raw) {
  try {
    const parsed = JSON.parse(raw);
    return (parsed?.loadouts ?? []).filter(loadout => loadout?.loadoutType === "PlayerOnField" && Array.isArray(loadout.loadoutElements));
  } catch { return []; }
}

function equippedVisor(loadouts) {
  return loadouts.some(loadout => { const asset = loadout.loadoutElements.find(element => slotOf(element) === "Visor")?.itemAssetName; return Boolean(asset) && !/(?:^|_)none$/i.test(asset); });
}

function equippedMouthpiece(loadouts) {
  return loadouts.some(loadout => { const asset = loadout.loadoutElements.find(element => slotOf(element) === "MouthWear")?.itemAssetName; return Boolean(asset) && !/(?:^|_)none$/i.test(asset); });
}

export function mouthpiecePopulationGroup(position) {
  const value = String(position ?? "").toUpperCase();
  if (["WR", "HB", "RB", "TE", "CB", "FS", "SS", "SAFETY", "LOLB", "MLB", "ROLB", "LB"].includes(value)) return "skill";
  if (OFFENSIVE_LINE_POSITIONS.has(value) || ["LE", "RE", "DT", "EDGE", "FB"].includes(value)) return "line";
  return null;
}

function rollHangingMouthpiece(rng, allowRandomMouthpieceColors, brandedOnly) {
  const pool = allowRandomMouthpieceColors
    ? [...UNLOCKED_POOLS.hangingMouthpieces, ...UNLOCKED_POOLS.colorfulHangingMouthpieces]
    : UNLOCKED_POOLS.hangingMouthpieces;
  const allowed = brandedOnly === undefined ? pool : pool.filter(item => isBrandedMouthpiece(item) === brandedOnly);
  return weightedChoice(allowed.map(item => {
    const branded = /^(?:Battle|NXTRND|Nike|Shock)\b/i.test(item.displayName);
    const pink = /(?:^|_)Pink(?:2|3)?$/i.test(item.itemName) || /\bPink\b/i.test(item.displayName);
    return [item, (branded ? 3 : 1) * (pink ? 0.15 : 1)];
  }), rng);
}

export const isBrandedMouthpiece = item => /^(?:Battle|NXTRND|Nike|Shock)\b/i.test(item?.displayName ?? "");
const groupMouthpiecesEnabled = (players, settings) => players.every(player => settings ? mouthpieceProfile(player.position, settings)?.enabled : mouthpiecePopulationGroup(player.position));

export function rollUnlockedMouthpiece(group, rng, allowRandomMouthpieceColors = false, brandedFrequency, masked = false, profile) {
  if(group==='OL')profile={enabled:true,standard:50,pacifier:50,...profile,hanging:0};
  if(profile&&!masked&&!profile.standard&&!profile.pacifier&&!profile.hanging)return {type:'none',item:null};
  if (profile) {
    if (!profile.enabled || masked && !profile.hanging) return { type: 'none', item: null };
    const type = masked ? 'hanging' : weightedChoice([['mouthguard', profile.standard], ['pacifier', profile.pacifier], ['hanging', profile.hanging]], rng);
    // Choose style first: verified branded gear exists only in the hanging pool.
    // Brand frequency is conditional on that pool, never a reason to override a user's style weights.
    if (type === 'hanging') return { type, item: rollHangingMouthpiece(rng, allowRandomMouthpieceColors, rng() < (brandedFrequency ?? 75) / 100) };
    const pool = type === 'pacifier' ? UNLOCKED_POOLS.standardPacifiers : UNLOCKED_POOLS.mouthguards;
    return { type, item: pool[Math.floor(rng() * pool.length)] };
  }
  if (brandedFrequency !== undefined) {
    const branded = rng() < brandedFrequency / 100;
    // All verified branded choices are hanging pacifiers. Never invent
    // branded standard pacifiers or mouthguards that are not in the catalog.
    if (branded || masked) return { type: "hanging", item: rollHangingMouthpiece(rng, allowRandomMouthpieceColors, branded) };
    const type = weightedChoice(group === "skill" ? [["hanging", 75], ["pacifier", 20], ["mouthguard", 5]] : [["pacifier", 60], ["mouthguard", 25], ["hanging", 15]], rng);
    if (type === "hanging") return { type, item: rollHangingMouthpiece(rng, allowRandomMouthpieceColors, false) };
    const pool = type === "pacifier" ? UNLOCKED_POOLS.standardPacifiers : UNLOCKED_POOLS.mouthguards;
    return { type, item: pool[Math.floor(rng() * pool.length)] };
  }
  const type = weightedChoice(group === "skill"
    ? [["hanging", 75], ["pacifier", 20], ["mouthguard", 5]]
    : [["pacifier", 60], ["mouthguard", 25], ["hanging", 15]], rng);
  if (type === "hanging") return { type, item: rollHangingMouthpiece(rng, allowRandomMouthpieceColors) };
  const pool = type === "pacifier" ? UNLOCKED_POOLS.standardPacifiers : UNLOCKED_POOLS.mouthguards;
  return { type, item: pool[Math.floor(rng() * pool.length)] };
}

export function randomizeExistingMouthpieceColors(loadouts, rng, allowRandomColors = false) {
  const replacements = new Map(), changes = [];
  for (const loadout of loadouts) for (const element of loadout.loadoutElements) {
    if (slotOf(element) !== "MouthWear" || typeof element.itemAssetName !== "string") continue;
    const oldItem = element.itemAssetName;
    if (!replacements.has(oldItem)) {
      const variants = mouthpieceColorVariants(oldItem, allowRandomColors);
      const chosen = variants.length ? weightedChoice(variants.map(item => [item, /\bPink\b/i.test(item.displayName) ? 0.15 : 1]), rng).itemName : oldItem;
      replacements.set(oldItem, chosen);
    }
    const newItem = replacements.get(oldItem);
    if (newItem !== oldItem) { element.itemAssetName = newItem; if (!changes.some(change => change.oldItem === oldItem)) changes.push({ oldItem, newItem }); }
  }
  return changes;
}

function noneUndershirt(loadouts) {
  return loadouts.some(loadout => hasNoUndershirt(uniformItem(loadout.loadoutElements,"InnerShirt")));
}

function planRolledJerseyUndershirts(loadouts, players, populationScopes, lowerPlanned, rng, options) {
  const bodyType = players.every(player => LARGE_BODY_TYPES.has(player.bodyType.trim().toLowerCase())) ? players[0].bodyType : "";
  const changes = [];
  for (const [index, loadout] of loadouts.entries()) {
    const elements = loadout.loadoutElements;
    const oldItem = uniformItem(elements, "InnerShirt") ?? "Undershirt_None";
    if (uniformItem(elements, "OuterShirt") !== "Gear_JerseyStyle_RolledLow"
      || (!hasNoUndershirt(oldItem) && oldItem !== BROKEN_HOODIE_ASSET)) continue;
    if (lowerPlanned && lowestJerseyFit(elements, "Gear_JerseyStyle_RolledLowest_Untucked", options)) continue;
    const rolled = oldItem === BROKEN_HOODIE_ASSET ? HOODIE_ASSET
      : rollRolledJerseyUndershirt(rng, options.undershirtColor, bodyType, options.undershirtWeights);
    const newItem = rolled === HOODIE_ASSET && options.usingUnlockedMod ? UNLOCKED_ROLLED_HOODIE : rolled;
    if (newItem === oldItem) continue;
    if (hasNoUndershirt(oldItem) && !hasNoUndershirt(newItem) && bodyType) {
      const otherNoneRemains = noneUndershirt(loadouts.filter((other, at) => at !== index));
      const blocked = populationScopes.filter(({entry,population}) => population.undershirts.none - (otherNoneRemains ? 0 : entry.largeBodyPlayers) < population.undershirts.floor);
      if (blocked.length) {
        for (const {population} of blocked) population.undershirts.limited = true;
        continue;
      }
      for (const {entry,population} of populationScopes) population.undershirts.none -= otherNoneRemains ? 0 : entry.largeBodyPlayers;
    }
    setSlot(elements, "InnerShirt", newItem);
    changes.push({ index, oldItem, newItem });
  }
  return changes;
}

// Settings use whole percentages. Multiply those integers before dividing to
// avoid flooring 50 * 0.58 to 28 (rather than the intended 29 players).
const populationCeilingCount = stats => Math.floor(stats.total * Math.round(stats.ceiling * 100) / 100);

export function equipmentPopulationState(playerRecords, visualsRecords, visualsTableId, teamNames = new Map(), fcsTeamIndexes = new Set(), activePlayerRows, visorFrequencies, mouthpiecePositions, mouthpieceLimits) {
  const createCohort = () => ({ visorGroups: new Map(), mouthpieceGroups: new Map(), undershirts: { total: 0, none: 0, floor: 0, limited: false } });
  const populations = { fbs: createCohort(), fcs: createCohort() }, teams = new Map();
  const populationByVisualRow = new Map();
  playerRecords.forEach((record, row) => {
    if (activePlayerRows instanceof Set && !activePlayerRows.has(row)) return;
    if (!legitimateRosterPlayer(record, teamNames, fcsTeamIndexes)) return;
    const ref = parseRef(sf(record, "CharacterVisuals"));
    if (!ref || ref.tableId !== visualsTableId) return;
    const visual = visualsRecords[ref.row], raw = visual && !visual.isEmpty ? sf(visual, "RawData") : null;
    if (typeof raw !== "string") return;
    const loadouts = onFieldLoadouts(raw); if (!loadouts.length) return;
    const cohortName = fcsTeamIndexes.has(Number(sf(record, "TeamIndex"))) ? "fcs" : "fbs";
    const cohort = populations[cohortName];
    const teamIndex = Number(sf(record, "TeamIndex"));
    if (!teams.has(teamIndex)) teams.set(teamIndex, { ...createCohort(), teamIndex, team: teamNames.get(teamIndex) ?? `Team ${teamIndex}`, cohort: cohortName });
    const team = teams.get(teamIndex);
    const group = visorPopulationGroup(sf(record, "Position"));
    const largeBody = LARGE_BODY_TYPES.has(String(sf(record, "CharacterBodyType") ?? "").trim().toLowerCase());
    const entry = populationByVisualRow.get(ref.row) ?? { cohorts: {}, teams: new Map() };
    const cohortEntry = entry.cohorts[cohortName] ?? { visorGroups: new Map(), mouthpieceGroups: new Map(), largeBodyPlayers: 0 };
    const teamEntry = entry.teams.get(teamIndex) ?? { visorGroups: new Map(), mouthpieceGroups: new Map(), largeBodyPlayers: 0 };
    const profile = mouthpieceProfile(sf(record, 'Position'), mouthpiecePositions);
    const mouthpieceEnabled=mouthpiecePositions?profile?.enabled:Boolean(mouthpiecePopulationGroup(sf(record,'Position')));
    const mouthpieceGroup=mouthpieceEnabled?(mouthpiecePositions||mouthpieceLimits?positionGroup(sf(record,'Position')):mouthpiecePopulationGroup(sf(record,'Position'))):null;
    for (const [population, linked] of [[cohort, cohortEntry], [team, teamEntry]]) {
      if (group) {
        const stats = population.visorGroups.get(group) ?? { total: 0, equipped: 0, ceiling: visorFrequencies ? visorFrequencies[positionGroup(sf(record, "Position"))] / 100 : visorChanceForPosition(sf(record, "Position")), limited: false };
        stats.total += 1; if (equippedVisor(loadouts)) stats.equipped += 1; population.visorGroups.set(group, stats);
        if (!equippedVisor(loadouts)) linked.visorGroups.set(group, (linked.visorGroups.get(group) ?? 0) + 1);
      }
      if (mouthpieceGroup) {
        const stats = population.mouthpieceGroups.get(mouthpieceGroup) ?? { total: 0, equipped: 0, ceiling: (mouthpieceLimits?.[mouthpieceGroup]?.populationCap??85)/100, applicationChance: mouthpieceLimits?.[mouthpieceGroup]?.applicationChance??85, limited: false };
        stats.total += 1; if (equippedMouthpiece(loadouts)) stats.equipped += 1; population.mouthpieceGroups.set(mouthpieceGroup, stats);
        if (!equippedMouthpiece(loadouts)) linked.mouthpieceGroups.set(mouthpieceGroup, (linked.mouthpieceGroups.get(mouthpieceGroup) ?? 0) + 1);
      }
      if (largeBody) { population.undershirts.total += 1; linked.largeBodyPlayers += 1; if (noneUndershirt(loadouts)) population.undershirts.none += 1; }
    }
    entry.cohorts[cohortName] = cohortEntry;
    entry.teams.set(teamIndex, teamEntry);
    populationByVisualRow.set(ref.row, entry);
  });
  for (const cohort of [...Object.values(populations), ...teams.values()]) cohort.undershirts.floor = Math.ceil(cohort.undershirts.total * 5 / 100);
  return { populations, teams, visorGroups: populations.fbs.visorGroups, mouthpieceGroups: populations.fbs.mouthpieceGroups, undershirts: populations.fbs.undershirts, populationByVisualRow };
}

export function isApprovedHelmetForPosition(helmet, position, allowVicis = false) {
  return OFFENSIVE_LINE_POSITIONS.has(position) || APPROVED_HELMET_SET.has(helmet) || (allowVicis && canUseVicis(position) && helmet === VICIS_HELMET);
}

export function applyGlobalEquipmentFixes(playerRecords, visualsRecords, visualsTableId, options = {}) {
  if (options.clearTattoos && options.unlockedTattooFix) throw new Error('Clear Tattoos and Add Tattoos cannot both be enabled. Choose one tattoo pass.');
  const { helmetFix = false, rolledJerseyFix = false, sockFix = false, sleeveCompatibilityFix = false, nikeThighPads = false, visorFix = false, unlockedRecolorFix = false, unlockedColorTheme = "team", unlockedMouthpieceFix = false, allowRandomMouthpieceColors = false, unlockedTattooFix = false, unlockedTattooCap = 40, undershirtColor = "weighted", pantsFix = false, protectOriginalEaPlayers = originalEaProtectionEnabled(options), seed = 1, teamNames = new Map(), fcsTeamIndexes = new Set(), excludedTeamIndexes = new Set(), activePlayerRows, eligiblePlayer = () => true } = options;
  const removalItems=options.removeEquipment?normalizeRemovalItems(options.removeEquipmentItems??[]):[];
  if(options.removeEquipment&&!removalItems.length)throw Error('Select at least one item for Remove Specific Item(s).');
  const removeEquipmentChanges=[],cleatColorChanges=[];
  const cleatColorMode=unlockedRecolorFix?normalizeCleatColorMode(options.cleatColorMode):'leave';
  const cleatColors=normalizeTeamCleatColors(cleatColorMode==='override'?options.teamCleatColors:undefined);
  const visorFrequencies = normalizeVisorFrequencies(options.visorFrequencies), facemaskPools = normalizeFacemaskPools(options.facemaskPools,options.usingSpecterMod);
  const rng = mulberry32((seed ^ 0xA5A5A5A5) >>> 0);
  const helmetDistribution = normalizeHelmetDistribution(helmetFix ? options.helmetDistribution : undefined,options.usingSpecterMod);
  const supported = (helmet, position) => {
    if (specterItem(helmet) && !options.usingSpecterMod) return false;
    return helmetDistribution ? helmetAllowed(helmet, position) : isApprovedHelmetForPosition(specterBaseHelmet(helmet), position, options.allowVicisZero2);
  };
  const approved = (helmet, position) => helmetDistribution ? helmetAllowedInMix(helmetDistribution, helmet, position) : supported(helmet, position);
  const bearsRng = mulberry32((seed ^ 0xBEA25001) >>> 0);
  const recolorRng = mulberry32((seed ^ 0xC010AACC) >>> 0), colorWeights = normalizeAccessoryColorWeights(unlockedRecolorFix && unlockedColorTheme === "weighted" ? options.accessoryColorWeights : undefined), tapeColors = normalizeTeamTapeColors(unlockedRecolorFix ? options.teamTapeColors : undefined);
  const accessoryTeamColors = normalizeTeamAccessoryColors(unlockedRecolorFix && unlockedColorTheme === "team" ? options.teamAccessoryColors : undefined);
  const tapeRng = mulberry32((seed ^ 0x7A9EC010) >>> 0);
  const recolorTheme = unlockedRecolorFix ? createAccessoryThemeRecolorer(options) : null;
  const mouthpieceColorRng = mulberry32((seed ^ 0x4D50434C) >>> 0);
  const brandedFrequency = options.brandedMouthpieceFrequency ?? 75;
  const mouthpiecePositions = normalizeMouthpiecePositions(options.mouthpiecePositions);
  const population = equipmentPopulationState(playerRecords, visualsRecords, visualsTableId, teamNames, fcsTeamIndexes, activePlayerRows, visorFrequencies, mouthpiecePositions, options.mouthpieceLimits);
  if (undershirtColor === "custom") for (const cohort of population.teams.values()) cohort.undershirts.floor = Math.ceil(cohort.undershirts.total * normalizeUndershirtWeights(options.undershirtWeights).large.none / 100);
  const playersByVisualRow = new Map();
  const allPlayerReferences = new Map();
  const uniformPlayers = [];
  playerRecords.forEach((record, row) => {
    if (!record || record.isEmpty) return;
    const ref = parseRef(sf(record, "CharacterVisuals"));
    if (!ref || ref.tableId !== visualsTableId) return;
    allPlayerReferences.set(ref.row, (allPlayerReferences.get(ref.row) ?? 0) + 1);
    if (activePlayerRows instanceof Set && !activePlayerRows.has(row)) return;
    const eligible = eligiblePlayer(record);
    const countUniform = (options.lowerRolledJerseyFix || options.cutoffPantsFix)
      && (eligible || options.uniformPopulationEligible?.(record));
    if(!eligible && !countUniform)return;
    const list = playersByVisualRow.get(ref.row) ?? [];
    const teamIndex = Number(sf(record, "TeamIndex"));
    const player={ record, row, position: String(sf(record, "Position") ?? ""), bodyType: String(sf(record, "CharacterBodyType") ?? ""), eaProtected: isOriginalEaPlayer(record), isFcs: fcsTeamIndexes.has(teamIndex), excluded: excludedTeamIndexes.has(teamIndex) };
    if(countUniform)uniformPlayers.push({visualsRow:ref.row,player,eligible});
    if(eligible){list.push(player);playersByVisualRow.set(ref.row,list);}
  });

  const uniformEntries = [];
  for (const {visualsRow,player,eligible} of uniformPlayers) {
    const visual = visualsRecords[visualsRow]; if (!visual || visual.isEmpty) continue;
    if (legitimateRosterPlayer(player.record, teamNames, fcsTeamIndexes)) {
      const teamIndex = Number(sf(player.record, "TeamIndex"));
      uniformEntries.push({ visualsRow, position: player.position, teamIndex, team: teamNames.get(teamIndex) ?? `Team ${teamIndex}`, cohort: player.isFcs ? "fcs" : "fbs", raw: sf(visual, "RawData"), editable: eligible && allPlayerReferences.get(visualsRow) === 1 && !(protectOriginalEaPlayers && player.eaProtected) && !player.excluded });
    }
  }
  const lowerJerseyChanges = [], cutoffPantsChanges = [];
  const helmetEntries = [], helmetAfter = new Map();
  if (helmetFix && helmetDistribution) for (const players of playersByVisualRow.values()) for (const player of players) {
    if (!(protectOriginalEaPlayers && player.eaProtected) && !player.excluded) effectiveHelmetWeights(helmetDistribution, player.position);
  }
  if (helmetFix) for (const [visualsRow, players] of playersByVisualRow) {
    // Balancing uses single-owner records only. The existing correction path
    // still protects shared rows if even one linked player is excluded.
    if (players.length !== 1 || allPlayerReferences.get(visualsRow) !== 1) continue;
    const player = players[0];
    if ((protectOriginalEaPlayers && player.eaProtected) || player.excluded || (!helmetDistribution && OFFENSIVE_LINE_POSITIONS.has(player.position))) continue;
    if (!legitimateRosterPlayer(player.record, teamNames, fcsTeamIndexes)) continue;
    const visual = visualsRecords[visualsRow], loadouts = visual && !visual.isEmpty ? onFieldLoadouts(sf(visual, "RawData")) : [];
    if (!loadouts.length) continue;
    const helmets = loadouts.map(loadout => loadout.loadoutElements.find(element => slotOf(element) === "HeadWear")?.itemAssetName);
    // Count actual supported models even at 0%, so Preview shows their real
    // before counts. Exclusion is a repair rule, not an unknown-model label.
    const families = new Set(helmets.map(helmet => supported(helmet, player.position) ? helmetDistribution ? helmet : helmetFamily(specterBaseHelmet(helmet), options.allowVicisZero2) : "Other / mixed"));
    helmetEntries.push({ visualsRow, position: player.position, helmet: helmets[0], family: families.size === 1 ? [...families][0] : "Other / mixed", team: options.recolorTeamNames?.get(player.row) ?? teamNames.get(Number(sf(player.record, "TeamIndex"))) ?? String(sf(player.record, "TeamIndex")), cohort: player.isFcs ? "fcs" : "fbs" });
  }
  const helmetBalance = helmetFix && options.balanceExistingHelmets ? buildHelmetBalancePlan(helmetEntries, { allowVicis: options.allowVicisZero2, seed, distribution: helmetDistribution }) : null;
  const helmetRng = helmetBalance ? mulberry32((seed ^ 0x4D41534B) >>> 0) : rng;

  const tattooEntries = { fbs: [], fcs: [] };
  if (unlockedTattooFix) for (const [visualsRow, players] of playersByVisualRow) {
    if (options.protectedTattoos?.has(visualsRow) || players.length !== 1 || allPlayerReferences.get(visualsRow) !== 1) continue;
    const player = players[0];
    if ((protectOriginalEaPlayers && player.eaProtected) || player.excluded) continue;
    if (activePlayerRows instanceof Set && !activePlayerRows.has(player.row)) continue;
    if (!tattooPositionEligible(player.position, options.tattooFrequency)) continue;
    const visual = visualsRecords[visualsRow];
    let rawData = null;
    try { rawData = visual && !visual.isEmpty ? sf(visual, "RawData") : null; } catch { continue; }
    if (typeof rawData !== "string") continue;
    const teamIndex = Number(sf(player.record, "TeamIndex"));
    tattooEntries[player.isFcs ? "fcs" : "fbs"].push({ visualsRow, player, rawData, teamIndex, team: teamNames.get(teamIndex) ?? `Team ${teamIndex}` });
  }
  const tattooRng = mulberry32((seed ^ 0x7A770015) >>> 0);
  const allTattooEntries = [...tattooEntries.fbs, ...tattooEntries.fcs];
  const tattooFrequency = options.tattooFrequency;
  const byPosition = unlockedTattooFix && tattooFrequency?.mode === 'position'
    ? planPositionTattoos(allTattooEntries, tattooFrequency, tattooRng, options.unlockedTattooSelection, options.tattooChances, options.usingAceEquipmentMod)
    : null;
  const legacyTattooPlan = entries => buildUnlockedTattooPopulationPlan(entries, unlockedTattooCap, tattooRng,
    options.unlockedTattooSelection, options.tattooChances, tattooFrequency?.fill ?? options.fillFrequencies?.tattoos, options.usingAceEquipmentMod);
  const tattooFbs = unlockedTattooFix && !byPosition ? legacyTattooPlan(tattooEntries.fbs) : null;
  const tattooFcs = unlockedTattooFix && !byPosition ? legacyTattooPlan(tattooEntries.fcs) : null;
  const tattooPlans = byPosition?.plans ?? new Map([...(tattooFbs?.plans ?? []), ...(tattooFcs?.plans ?? [])]);
  const tattooAudit = byPosition?.audit ?? (tattooFbs && tattooFrequency ? auditFlatTattoos(allTattooEntries, tattooFrequency, tattooPlans) : null);
  const uniformRng = mulberry32((seed ^ 0x20970101) >>> 0);
  const useActualRolledShirts = rolledJerseyFix && options.cutoffPantsFix && !options.adjustOutfitForCutoff && !options.usingAceEquipmentMod;
  let uniformPlan = buildUniformStylePlan(uniformEntries, useActualRolledShirts ? {...options,cutoffPantsFix:false} : options, uniformRng);
  const lowestEntries = [];
  const combineTattooStats = (fbs, fcs) => {
    const eligiblePlayers = fbs.eligiblePlayers + fcs.eligiblePlayers;
    const projectedTattooPlayers = fbs.projectedTattooPlayers + fcs.projectedTattooPlayers;
    return {
      scope: "team",
      capPercentage: unlockedTattooCap,
      capCount: fbs.capCount + fcs.capCount,
      eligiblePlayers,
      existingTattooPlayers: fbs.existingTattooPlayers + fcs.existingTattooPlayers,
      addedTattooPlayers: fbs.addedTattooPlayers + fcs.addedTattooPlayers,
      projectedTattooPlayers,
      projectedPrevalence: eligiblePlayers ? projectedTattooPlayers / eligiblePlayers : 0,
      existingAboveCap: fbs.existingAboveCap || fcs.existingAboveCap,
      teams: [...fbs.teams.map(team => ({ ...team, cohort: "fbs" })), ...fcs.teams.map(team => ({ ...team, cohort: "fcs" }))],
      fbs,
      fcs
    };
  };
  const unlockedTattooPopulation = tattooFbs ? combineTattooStats(tattooFbs.stats, tattooFcs.stats) : null;

  let pantsPlayersChanged = 0;
  let helmetPlayersChanged = 0;
  const changedVisualRows = new Set();
  const helmetChanges = [];
  const pantsChanges = [];
  const rolledJerseyChanges = [];
  const sleeveCompatibilityChanges = [];
  const nikeThighPadChanges = [];
  const sockChanges = [];
  const unlockedSockChanges = [];
  let unlockedSockPlayersChanged = 0;
  const visorChanges = [];
  const oakleyVisorChanges = [];
  const bearsPadsChanges = [], handwarmerChanges = [], helmetAccessoryChanges = [];
  let oakleyVisorPlayersChanged = 0;
  const unlockedRecolorChanges = [];
  const accessoryThemeChanges = [];
  const unlockedMouthpieceChanges = [];
  const unlockedTattooChanges = [];
  const clearedTattooChanges = [];
  let clearedTattooPlayers = 0;
  const sleeveCompatibilityPlayersChanged = new Set();
  let nikeThighPadPlayersChanged = 0;
  let sockPlayersChanged = 0;
  let visorPlayersChanged = 0;
  let unlockedRecolorPlayersChanged = 0;
  let unlockedMouthpiecePlayersChanged = 0;
  let existingMouthpieceColorsChanged = 0;
  const existingMouthpieceColorChanges = [];
  let unlockedTattooPlayersChanged = 0;
  let unlockedTattooPlayersRepaired = 0;
  const frequencyOrder = options.visorFix || options.unlockedMouthpieceFix || options.unlockedTattooFix || options.lowerRolledJerseyFix || options.cutoffPantsFix
    ? shuffledFrequencyCandidates(playersByVisualRow, mulberry32(seed ^ 0x5f3759df)) : playersByVisualRow;
  const canEditVisual = (row, players) => allPlayerReferences.get(row) === players.length
    && !players.some(player => (protectOriginalEaPlayers && player.eaProtected) || player.excluded)
    && new Set(players.map(player => player.isFcs)).size === 1;
  const populationScopesFor = row => [...(population.populationByVisualRow.get(row)?.teams ?? [])]
    .map(([teamIndex,entry]) => ({entry,population:population.teams.get(teamIndex)}));
  const plannedRolledShirts = new Map();
  if (useActualRolledShirts) {
    // With cutoff outfit adjustment off, use the real undershirt choices
    // before allocating slots. A rolled shirt may have rolled None or hit a floor.
    const projected = new Map();
    const shirtRng = mulberry32((seed ^ 0x524f4c4c) >>> 0);
    for (const [row, players] of frequencyOrder) {
      if (!canEditVisual(row, players)) continue;
      const visual = visualsRecords[row];
      const loadouts = visual && !visual.isEmpty ? onFieldLoadouts(sf(visual, "RawData")) : [];
      const changes = planRolledJerseyUndershirts(loadouts, players, populationScopesFor(row), uniformPlan.lower.has(row), shirtRng, options);
      if (!changes.length) continue;
      plannedRolledShirts.set(row, changes);
      projected.set(row, JSON.stringify({ loadouts }));
    }
    uniformPlan = buildUniformStylePlan(uniformEntries.map(entry => ({
      ...entry, raw:projected.get(entry.visualsRow) ?? entry.raw
    })), options, uniformRng, uniformPlan.lower);
  }
  const deferredRecolorRows = new Map();
  const deferRecolor = options.deferAccessoryRecolor && unlockedRecolorFix && !options.removeEquipment;
  function recolorFinalOutfits(loadouts, visualsRow, players) {
    if (!unlockedRecolorFix || allPlayerReferences.get(visualsRow) !== players.length ||
        (activePlayerRows instanceof Set && !players.every(player => activePlayerRows.has(player.row)))) {
      return {changed:false,cleatChanges:[]};
    }
    const recolorTeams = players.map(player => {
      if (options.recolorTeamNames?.has(player.row)) return options.recolorTeamNames.get(player.row);
      const teamIndex = sf(player.record, 'TeamIndex');
      return teamNames.get(Number(teamIndex)) ?? `Team ${teamIndex}`;
    });
    const [team] = recolorTeams;
    if (typeof team !== 'string' || !recolorTeams.every(name => name === team)) {
      return {changed:false,cleatChanges:[]};
    }
    const palette = options.accessoryPalettes?.[team.trim().toLowerCase()];
    const accentWeights = unlockedColorTheme === 'team' ? teamAccessoryWeights(team, accessoryTeamColors, palette)
      : unlockedColorTheme === 'weighted' ? colorWeights
      : unlockedColorTheme === 'random' ? EVEN_ACCESSORY_COLOR_WEIGHTS : null;
    const theme = unlockedColorTheme === 'random' ? EQUIPMENT_COLOR_THEMES[Math.floor(recolorRng() * EQUIPMENT_COLOR_THEMES.length)]
      : accentWeights ? rollAccessoryColorTheme(recolorRng, accentWeights) : unlockedColorTheme;
    const tapeColor = (options.tapeColorMode ?? 'accessory') === 'accessory' ? theme : rollAccessoryColorTheme(tapeRng, teamTapeWeights(team, tapeColors, palette));
    const tapeSlotColors = options.quickstartTapeDefaults === true && (options.tapeColorMode ?? 'accessory') === 'accessory'
      ? defaultTeamTapeSlotColors(team) : {};
    const accentRandom = mulberry32((seed ^ 0xACCE5705 ^ visualsRow) >>> 0);
    const explicitItems = options.explicitRecolorItemsByVisual?.get(visualsRow);
    const { replacements, tapeColor:appliedTapeColor, tapeSlotColors:appliedTapeSlots, theme:reviewedTheme } =
      recolorTheme(loadouts, theme, tapeColor, tapeSlotColors, accentRandom, explicitItems, palette, accentWeights);
    for (const player of players) accessoryThemeChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, {
      team, visualsRow, theme: reviewedTheme,
    }));
    if (replacements.size) {
      unlockedRecolorPlayersChanged += players.length;
      const names = {...ACCESSORY_RECOLOR_CONTEXT,usingAceEquipmentMod:options.usingAceEquipmentMod};
      const oldItem = [...replacements.keys()].map(item => equipmentDisplayName(item,names)).join(', ');
      const newItem = [...replacements.values()].map(item => equipmentDisplayName(item,names)).join(', ');
      for (const player of players) unlockedRecolorChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, {
        team, oldItem, newItem, colorTheme:reviewedTheme.mainColor, tapeColor:appliedTapeColor,
        ...(Object.keys(appliedTapeSlots).length ? {tapeSlotColors:appliedTapeSlots} : {}), displayValues:true
      }));
    }
    // Explicit cleat colors take priority over the regional tape colors.
    const cleatChanges = cleatColorMode === 'override' ? applyCleatColorOverride(loadouts,teamCleatColor(team,cleatColors)) : [];
    return {changed:replacements.size > 0 || cleatChanges.length > 0, cleatChanges};
  }
  function repairAccessoryFit(loadouts, players) {
    if (sleeveCompatibilityFix) {
      const corrections = loadouts.flatMap(loadout => enforceArmSleeveCompatibility(loadout.loadoutElements, {
        usingUnlockedMod: options.usingUnlockedMod || unlockedMouthpieceFix || unlockedTattooFix || options.cutoffPantsFix || options.unlockedSocksFix,
        usingRawAccessoriesMod: options.usingRawAccessoriesMod === true,
        usingAceEquipmentMod: options.usingAceEquipmentMod === true,
        deferCutoffTowels: options.cutoffPantsFix || options.clearCutoffTowels
      }));
      if (corrections.length) {
        for (const player of players) sleeveCompatibilityPlayersChanged.add(player.row);
        for (const player of players) for (const correction of corrections) {
          const details=correction.kind==='arm'
            ? {oldItem:`${correction.side}: ${correction.sleeve}`,newItem:loadouts.every(l=>[`${correction.side}WristWear`,`${correction.side}ElbowWear`].every(slot=>/(?:^|_)None$/i.test(l.loadoutElements.find(e=>e.slotType===slot)?.itemAssetName??'')))?'Wrist None + Elbow None':'Compatible arm gear'}
            : correction.kind==='mask-mouthpiece'
              ? {oldItem:correction.oldMouthpiece,newItem:correction.newMouthpiece??'GearMouthpiece_None'}
              : correction;
          sleeveCompatibilityChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, details));
        }
        return true;
      }
    }
    return false;
  }
  function finalizeAccessoryRecolor() {
    for (const [row,players] of deferredRecolorRows) {
      const record = visualsRecords[row], raw = sf(record,'RawData');
      let parsed;
      try { parsed = JSON.parse(raw); } catch { continue; }
      const loadouts = parsed?.loadouts?.filter(loadout => loadout?.loadoutType === 'PlayerOnField' && Array.isArray(loadout.loadoutElements)) ?? [];
      if (!loadouts.length) continue;
      const {changed,cleatChanges} = recolorFinalOutfits(loadouts,row,players);
      if (changed) {
        repairAccessoryFit(loadouts,players);
        record.RawData = JSON.stringify(parsed);
        changedVisualRows.add(row);
      }
      for (const correction of cleatChanges) for (const player of players) {
        cleatColorChanges.push(playerLogInfo(player,teamNames,fcsTeamIndexes,correction));
      }
    }
    deferredRecolorRows.clear();
    return {
      unlockedRecolorPlayersChanged,
      cleatColorPlayersChanged: new Set(cleatColorChanges.map(change => change.row)).size,
      sleeveCompatibilityPlayersChanged: sleeveCompatibilityPlayersChanged.size,
      visualsChanged: changedVisualRows.size,
    };
  }
  let progressRows = 0;
  for (const [visualsRow, players] of frequencyOrder) {
    toolProgressCount(++progressRows, playersByVisualRow.size, 'Checking equipment corrections…');
    // A shared record cannot be edited without also changing every player who
    // references it, so protect the whole row if any linked player is NIL or excluded.
    if (!canEditVisual(visualsRow, players)) continue;
    const visual = visualsRecords[visualsRow];
    if (!visual || visual.isEmpty || typeof sf(visual, "RawData") !== "string") continue;
    let parsed;
    try { parsed = JSON.parse(sf(visual, "RawData")); } catch { continue; }
    const loadouts = (parsed?.loadouts ?? []).filter(loadout => loadout?.loadoutType === "PlayerOnField" && Array.isArray(loadout.loadoutElements));
    if (!loadouts.length) continue;
    const originalRemovalItems=options.removeEquipment?captureRemovalItems(parsed,removalItems):undefined;
    const originalPantsStyles = uniformPlan.pants.has(visualsRow) ? loadouts.map(loadout => uniformItem(loadout.loadoutElements, "OuterPants")) : [];
    // Shared visual rows must fit every affected team's limit, not just the
    // first linked player's team. Protection checks above remain unchanged.
    const populationScopes = populationScopesFor(visualsRow);
    let changed = false;
    const pantsNeedingFix = loadouts.filter(loadout => {
      const pants = loadout.loadoutElements.find(element => slotOf(element) === "OuterPants");
      return !pants?.itemAssetName || pants.itemAssetName === "GearPants_Standard";
    });
    if (pantsFix && pantsNeedingFix.length) {
      const oldPants = [...new Set(pantsNeedingFix.map(loadout =>
        loadout.loadoutElements.find(element => slotOf(element) === "OuterPants")?.itemAssetName ?? "Missing (game default)"
      ))].join(", ");
      for (const loadout of pantsNeedingFix) setSlot(loadout.loadoutElements, "OuterPants", "GearPants_AboveKnee");
      pantsPlayersChanged += players.length;
      for (const player of players) pantsChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, { oldItem: oldPants, newItem: "GearPants_AboveKnee" }));
      changed = true;
    }

    const skillPlayers = helmetFix && (helmetDistribution || players.every(player => !OFFENSIVE_LINE_POSITIONS.has(player.position))) ? players : [];
    const currentHelmets = loadouts.map(loadout => loadout.loadoutElements.find(element => slotOf(element) === "HeadWear")?.itemAssetName);
    const invalidHelmet = currentHelmets.some(helmet => !skillPlayers.every(player => approved(helmet, player.position)));
    const linkedPositions = players.map(player => player.position);
    const currentMasks = loadouts.map(loadout=>loadout.loadoutElements.find(element=>slotOf(element)==='FaceMask')?.itemAssetName);
    const maskNeedsFix = currentMasks.map((mask,index) => {
      const helmet = currentHelmets[index];
      if(!helmetFix || !helmetModel(helmet))return false;
      return conflictingFacemask(mask,helmet) || !facemaskPositionAllowed(mask,linkedPositions)
        || Boolean(skillPlayers.length && (helmetDistribution || facemaskPools) && !facemaskAllowedForPositions(mask,helmet,linkedPositions,facemaskPools));
    });
    const plannedHelmet = helmetBalance?.plans.get(visualsRow);
    const replaceHelmet = skillPlayers.length && (plannedHelmet || invalidHelmet);
    if (replaceHelmet || maskNeedsFix.some(Boolean)) {
      const position = players[0].position;
      const helmet = replaceHelmet ? plannedHelmet ?? (helmetDistribution ? rollCustomHelmet(helmetDistribution, linkedPositions, helmetRng)
        : rollApprovedHelmet(helmetRng, options.allowVicisZero2, players.every(player => canUseVicis(player.position)) ? position : "")) : null;
      const roll = model => helmetDistribution || facemaskPools || new Set(linkedPositions.map(positionGroup)).size>1
        ? rollCompatibleFacemask(model, linkedPositions, helmetRng, facemaskPools) : rollFacemask(model, position, helmetRng);
      const replacementMask = helmet ? roll(helmet) : null;
      const oldHelmet = [...new Set(currentHelmets.filter(Boolean))].join(", ") || "None";
      const oldFacemask = [...new Set(currentMasks.filter(Boolean))].join(", ") || "None";
      const updatedMasks = new Set();
      for (const [index,loadout] of loadouts.entries()) {
        if (!helmet && !maskNeedsFix[index]) { if(currentMasks[index])updatedMasks.add(currentMasks[index]); continue; }
        if (helmet) setSlot(loadout.loadoutElements, "HeadWear", helmet);
        const mask = replacementMask ?? roll(currentHelmets[index]);
        setSlot(loadout.loadoutElements, "FaceMask", mask);
        updatedMasks.add(mask);
        if (helmet && (helmetDistribution || options.usingSpecterMod)) {
          const model = helmetModel(helmet);
          for (const element of loadout.loadoutElements) {
            const replacement = element.slotType === "GuardianCap" && !model.guardianCap && /^GuardianCap_GuardianXT/.test(element.itemAssetName) ? "GuardianCap_None"
              : element.slotType === "MouthWear" && !model.hangingMouthpiece && /PacifierDualHanging/i.test(element.itemAssetName) ? "GearMouthpiece_None" : null;
            if (!replacement) continue;
            for (const player of players) helmetAccessoryChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, { oldItem: element.itemAssetName, newItem: replacement }));
            element.itemAssetName = replacement;
          }
        }
      }
      helmetPlayersChanged += players.length;
      for (const player of players) {
        const record = player.record;
        const teamIndex = Number(sf(record, "TeamIndex"));
        helmetChanges.push({
          row: player.row,
          team: teamNames.get(teamIndex) ?? `Team ${teamIndex}`,
          firstName: String(sf(record, "FirstName") ?? "").trim(),
          lastName: String(sf(record, "LastName") ?? "").trim(),
          position: player.position,
          classYear: String(sf(record, "SchoolYear") ?? "Unknown"),
          redshirtStatus: String(sf(record, "RedshirtStatus") ?? ""),
          jersey: sf(record, "JerseyNum") ?? sf(record, "JerseyNumber") ?? "?",
          overall: Number(sf(record, "OverallRating") ?? 0),
          isFcs: fcsTeamIndexes.has(teamIndex),
          oldHelmet,
          oldFacemask,
          newHelmet: helmet ?? oldHelmet,
          newFacemask: [...updatedMasks].join(', ')
        });
      }
      changed = true;
    }
    if (rolledJerseyFix) {
      const edits = useActualRolledShirts ? plannedRolledShirts.get(visualsRow) ?? []
        : planRolledJerseyUndershirts(loadouts, players, populationScopes, uniformPlan.lower.has(visualsRow), rng, options);
      if (useActualRolledShirts) for (const {index,newItem} of edits) setSlot(loadouts[index].loadoutElements, "InnerShirt", newItem);
      if (edits.length) {
        const oldItem = [...new Set(edits.map(edit=>edit.oldItem))].join(", ");
        const newItem = [...new Set(edits.map(edit=>edit.newItem))].join(", ");
        for (const player of players) rolledJerseyChanges.push(playerLogInfo(player,teamNames,fcsTeamIndexes,{oldItem,newItem}));
        changed = true;
      }
    }
    if (sockFix && !options.unlockedSocksFix && players.every(player => !OFFENSIVE_LINE_POSITIONS.has(String(player.position).toUpperCase()))) {
      const midSockLoadouts = loadouts.filter(loadout =>
        loadout.loadoutElements.find(element => slotOf(element) === "InnerSocks")?.itemAssetName === "Gear_Socks_Mid" &&
        !hasSpatsOnBothFeet(loadout.loadoutElements)
      );
      if (midSockLoadouts.length) {
        const selectedSocks = new Set();
        for (const loadout of midSockLoadouts) {
          const socks = loadout.loadoutElements.find(element => slotOf(element) === "InnerSocks");
          socks.itemAssetName = rollSockStyle(rng);
          selectedSocks.add(socks.itemAssetName);
        }
        sockPlayersChanged += players.length;
        for (const player of players) sockChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, { oldItem: "Gear_Socks_Mid", newItem: [...selectedSocks].join(", ") }));
        changed = true;
      }
    }
    if (options.unlockedSocksFix) {
      const corrections = replaceUnlockedSocks(loadouts);
      if (corrections.length) {
        unlockedSockPlayersChanged += players.length;
        for (const player of players) for (const correction of corrections) unlockedSockChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, correction));
        changed = true;
      }
    }
    if (nikeThighPads) {
      const needsNike = loadouts.some(loadout => ["LeftThighWear", "RightThighWear"].some(slot =>
        loadout.loadoutElements.find(element => slotOf(element) === slot)?.itemAssetName !== "ThighPad_Nike"
      ));
      if (needsNike) {
        const oldItems = new Set();
        for (const loadout of loadouts) {
          for (const slot of ["LeftThighWear", "RightThighWear"]) {
            oldItems.add(loadout.loadoutElements.find(element => slotOf(element) === slot)?.itemAssetName ?? "Missing");
            setSlot(loadout.loadoutElements, slot, "ThighPad_Nike");
          }
        }
        nikeThighPadPlayersChanged += players.length;
        for (const player of players) nikeThighPadChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, { oldItem: [...oldItems].join(", "), newItem: "ThighPad_Nike" }));
        changed = true;
      }
    }
    if (options.oakleyVisorFix) {
      const replacements = new Map();
      for (const loadout of loadouts) for (const element of loadout.loadoutElements) {
        const replacement = slotOf(element) === "Visor" ? replacements.get(element.itemAssetName)??brandedVisorReplacement(element.itemAssetName,options.usingEquipmentTruckMod,rng) : null;
        if (replacement) { replacements.set(element.itemAssetName, replacement); element.itemAssetName = replacement; }
      }
      if (replacements.size) {
        oakleyVisorPlayersChanged += players.length;
        for (const player of players) oakleyVisorChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, { oldItem: [...replacements.keys()].join(", "), newItem: [...replacements.values()].join(", ") }));
        changed = true;
      }
    }
    if (visorFix) {
      const hasVisor = equippedVisor(loadouts);
      const chances = new Set(players.map(player => visorFrequencies[positionGroup(player.position)] / 100));
      const chance = chances.size === 1 ? [...chances][0] : 0;
      if (!hasVisor && chance > 0 && (options.canAddVisor?.(loadouts) ?? true) && (options.fillFrequencies?.visors || rng() < chance)) {
        const blocked = populationScopes.flatMap(({ entry, population }) => [...entry.visorGroups].map(([group, count]) => ({ stats: population.visorGroups.get(group), count }))).filter(({ stats, count }) => !stats || stats.equipped + count > populationCeilingCount(stats));
        if (!populationScopes.length || blocked.length) { for (const { stats } of blocked) if (stats) stats.limited = true; }
        else {
          const baseStyles=options.usingEquipmentTruckMod?(options.quickstartVisorStyles?QUICKSTART_GAMEDAY_VISORS:GAMEDAY_CLEAR_VISORS):[OAKLEY_CLEAR_VISOR];
          const styles=options.usingSpecterMod&&options.quickstartSpecterPool?[...baseStyles,...SPECTER_VISORS]:baseStyles;
          const addedVisor=styles.length>1?styles[Math.floor(rng()*styles.length)]:styles[0];
          for (const loadout of loadouts) setSlot(loadout.loadoutElements, "Visor", addedVisor);
          for (const { entry, population } of populationScopes) for (const [group, count] of entry.visorGroups) population.visorGroups.get(group).equipped += count;
          visorPlayersChanged += players.length;
          for (const player of players) visorChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, { oldItem: "GearVisor_None", newItem: addedVisor }));
          changed = true;
        }
      }
    }
    if (unlockedMouthpieceFix) {
      const groups = new Set(players.map(player => mouthpiecePositions ? mouthpieceProfile(player.position, mouthpiecePositions)?.enabled ? positionGroup(player.position) : null : mouthpiecePopulationGroup(player.position)));
      const group = groups.size === 1 ? [...groups][0] : null;
      const profile = mouthpiecePositions?.[group];
      if ((!mouthpiecePositions || group) && !options.rerollExistingMouthpieces && options.randomizeExistingMouthpieceColors && equippedMouthpiece(loadouts)) {
        const colors = randomizeExistingMouthpieceColors(loadouts, mouthpieceColorRng, allowRandomMouthpieceColors);
        if (colors.length) {
          existingMouthpieceColorsChanged += players.length;
          for (const player of players) for (const color of colors) existingMouthpieceColorChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, color));
          changed = true;
        }
      }
      const repairInvalid = loadouts.some(loadout => loadout.loadoutElements.some(element => slotOf(element) === "MouthWear" && isInvalidMouthpieceAsset(element.itemAssetName)));
      if ((options.rerollExistingMouthpieces || repairInvalid) && group && equippedMouthpiece(loadouts)) {
        const rolled = rollUnlockedMouthpiece(players.some(p=>positionGroup(p.position)==="OL")?"OL":group, mouthpieceColorRng, allowRandomMouthpieceColors, brandedFrequency, loadouts.some(loadout => equippedMask(loadout.loadoutElements, true)), profile);
        const oldItems = [...new Set(loadouts.map(loadout => loadout.loadoutElements.find(element => slotOf(element) === "MouthWear")?.itemAssetName ?? "GearMouthpiece_None"))];
        if (rolled.item && oldItems.some(item => item !== rolled.item.itemName)) {
          for (const loadout of loadouts) setSlot(loadout.loadoutElements, "MouthWear", rolled.item.itemName);
          existingMouthpieceColorsChanged += players.length;
          for (const player of players) existingMouthpieceColorChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, { oldItem: oldItems.join(", "), newItem: rolled.item.itemName, mouthpieceType: rolled.type, repairInvalid }));
          changed = true;
        }
      }
      const applicationChance=Math.min(...players.map(player=>options.mouthpieceLimits?.[positionGroup(player.position)]?.applicationChance??85));
      if (group && !equippedMouthpiece(loadouts) && applicationChance>0 && (options.fillFrequencies?.mouthpieces || rng() < applicationChance/100)) {
        const blocked = populationScopes.flatMap(({ entry, population }) => [...entry.mouthpieceGroups].map(([group, count]) => ({ stats: population.mouthpieceGroups.get(group), count }))).filter(({ stats, count }) => !stats || stats.equipped + count > populationCeilingCount(stats));
        if (!populationScopes.length || blocked.length) {
          for (const { stats } of blocked) if (stats) stats.limited = true;
        } else {
          const masked = loadouts.some(loadout => equippedMask(loadout.loadoutElements, true));
          const rolled = rollUnlockedMouthpiece(players.some(p=>positionGroup(p.position)==="OL")?"OL":group, rng, allowRandomMouthpieceColors, brandedFrequency, masked, profile);
          if (rolled.item) {
            for (const loadout of loadouts) setSlot(loadout.loadoutElements, "MouthWear", rolled.item.itemName);
            for (const { entry, population } of populationScopes) for (const [name, count] of entry.mouthpieceGroups) population.mouthpieceGroups.get(name).equipped += count;
            unlockedMouthpiecePlayersChanged += players.length;
            for (const player of players) unlockedMouthpieceChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, { oldItem: "GearMouthpiece_None", newItem: rolled.item.itemName, mouthpieceType: rolled.type }));
            changed = true;
          }
        }
      }
    }
    if (unlockedMouthpieceFix && groupMouthpiecesEnabled(players, mouthpiecePositions)) {
      const corrections = loadouts.flatMap(loadout => enforceMouthpieceCompatibility(loadout.loadoutElements, { usingUnlockedMod: true }));
      if (corrections.length) {
        changed = true; existingMouthpieceColorsChanged += players.length;
        for (const player of players) for (const correction of corrections) existingMouthpieceColorChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, { oldItem: correction.oldMouthpiece, newItem: 'GearMouthpiece_None', mouthpieceType: 'none', reason: 'Balaclava requires a hanging mouthpiece; no allowed hanging style.' }));
      }
    }
    // These opt-in corrections touch only the requested sleeve/waist items.
    if (options.bearsPadsSleeveFix) {
      const corrections = correctBearsPadsSleeves(loadouts, players.map(player => player.bodyType), options.bearsPadsReplacement ?? "shooter", bearsRng);
      for (const player of players) for (const correction of corrections) bearsPadsChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, correction));
      if (corrections.length) changed = true;
    }
    if (options.removeHandwarmers) {
      const corrections = removeHandwarmers(loadouts);
      for (const player of players) for (const correction of corrections) handwarmerChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, correction));
      if (corrections.length) changed = true;
    }
    const protectTattoos = options.protectedTattoos?.has(visualsRow);
    if (options.clearTattoos && !protectTattoos) {
      const correction = clearPlayerTattoos(parsed);
      if (correction) {
        clearedTattooPlayers += players.length;
        for (const player of players) clearedTattooChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, correction));
        changed = true;
      }
    }
    const tattooPlan = tattooPlans.get(visualsRow);
    if (tattooPlan) {
      const preserveLegLayers = uniformPlan.pants.has(visualsRow) ||
        loadouts.some(loadout => isCutoffPants(uniformItem(loadout.loadoutElements, "OuterPants")));
      const tattooChange = applyUnlockedTattooPlan(parsed, tattooPlan, {preserveLegLayers});
      if (tattooChange) {
        unlockedTattooPlayersChanged += players.length;
        for (const player of players) unlockedTattooChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, tattooChange));
        changed = true;
      }
    } else if (!protectTattoos && unlockedTattooFix && players.length === 1 && allPlayerReferences.get(visualsRow) === 1
      && (!activePlayerRows || activePlayerRows.has(players[0].row))
      && tattooPositionEligible(players[0].position, tattooFrequency)
      && repairUnlockedTattooLoadout(parsed)) {
      unlockedTattooPlayersRepaired += 1;
      unlockedTattooChanges.push(playerLogInfo(players[0], teamNames, fcsTeamIndexes, {
        oldItem: "Tattoo layer preventing equipment from displaying",
        newItem: "Tattoo layer repaired; equipment preserved"
      }));
      changed = true;
    }
    const repairLowestUndershirts = rolledJerseyFix && (options.usingUnlockedMod || options.lowerRolledJerseyFix)
      && players.length === 1 && allPlayerReferences.get(visualsRow) === 1;
    const lowestFits = [];
    const uniformChanges = options.lowerRolledJerseyFix || options.cutoffPantsFix || repairLowestUndershirts
      ? applyUniformStylePlan(loadouts, originalPantsStyles, visualsRow, uniformPlan, {
        ...options, repairLowestUndershirts,
        preferLowestCompressionTee:options.usingAceEquipmentMod && preferLowestCompressionTee(seed,players[0].row)
      }, lowestFits) : [];
    if(lowestFits.length)lowestEntries.push({row:visualsRow,bodyType:players[0].bodyType,fits:lowestFits});
    for (const correction of uniformChanges) for (const player of players) {
      const log = correction.type === 'lower' ? lowerJerseyChanges : correction.type === 'rolled-undershirt' ? rolledJerseyChanges : cutoffPantsChanges;
      log.push(playerLogInfo(player, teamNames, fcsTeamIndexes, correction.midriffCoverage ? {...correction,visualsRow} : correction));
    }
    if (uniformChanges.length) changed = true;
    // Gear-producing fixes and fit corrections complete before recoloring.
    if (!options.removeEquipment && repairAccessoryFit(loadouts, players)) changed = true;
    if (deferRecolor) {
      deferredRecolorRows.set(visualsRow,players);
    } else {
      const recolored = recolorFinalOutfits(loadouts, visualsRow, players);
      if (recolored.changed) changed = true;
      // Removal still matches both the original item and the recolored result.
      if(options.removeEquipment){
        const removals=removeSelectedEquipment(parsed,removalItems,{originalItems:originalRemovalItems,protectTattoos});
        for(const player of players)for(const removal of removals)removeEquipmentChanges.push(playerLogInfo(player,teamNames,fcsTeamIndexes,removal));
        if(removals.length)changed=true;
      }
      if ((recolored.changed || options.removeEquipment) && repairAccessoryFit(loadouts, players)) changed = true;
      // Only report overrides still present after explicitly requested removal.
      for(const correction of recolored.cleatChanges)if(loadouts[correction.loadout].loadoutElements.some(e=>slotOf(e)===correction.slot&&e.itemAssetName===correction.newItem))
        for(const player of players)cleatColorChanges.push(playerLogInfo(player,teamNames,fcsTeamIndexes,correction));
    }
    if (helmetFix || visorFix || options.oakleyVisorFix || options.removeEquipment) {
      for (const loadout of loadouts) {
        const correction=fitAxiomVisor(loadout.loadoutElements);
        if (!correction) continue;
        changed=true;
        for(const player of players)helmetAccessoryChanges.push(playerLogInfo(player,teamNames,fcsTeamIndexes,correction));
      }
    }
    if (options.cutoffPantsFix || options.clearCutoffTowels) {
      for (const [loadout, {loadoutElements}] of loadouts.entries()) {
        const removals = deleteCutoffTowelEntries(loadoutElements);
        if (removals.length) changed = true;
        for (const player of players) for (const removal of removals) {
          cutoffPantsChanges.push(playerLogInfo(player, teamNames, fcsTeamIndexes, {...removal,loadout}));
        }
      }
    }
    helmetAfter.set(visualsRow, loadouts[0]?.loadoutElements.find(element => slotOf(element) === 'HeadWear')?.itemAssetName);
    if (changed) {
      visual.RawData = JSON.stringify(parsed);
      changedVisualRows.add(visualsRow);
    }
  }
  const lowestMidriffOptions = { rng:mulberry32((seed^0x4d494452)>>>0), usingAceEquipmentMod:options.usingAceEquipmentMod };
  if (!options.deferLowestMidriff) {
    const bareRows = allowRareMidriffs(lowestEntries,{
      ...lowestMidriffOptions,
      read:row=>sf(visualsRecords[row],'RawData'),
      write:(row,raw)=>{visualsRecords[row].RawData=raw;}
    });
    omitUnwornLowestCoverage({lowerJerseyChanges,rolledJerseyChanges},bareRows);
  }
  const rolledJerseyPlayersChanged = new Set(rolledJerseyChanges.map(change=>change.row)).size;
  for (const stats of uniformPlan.stats) {
    const entries = uniformEntries.filter(entry => entry.teamIndex === stats.teamIndex && entry.cohort === stats.cohort && positionGroup(entry.position) === stats.group);
    const finalItems = (entry, slot) => onFieldLoadouts(sf(visualsRecords[entry.visualsRow], "RawData")).map(outfit => outfit.loadoutElements.find(element => element.slotType === slot)?.itemAssetName);
    stats.lowerAfter = entries.filter(entry => finalItems(entry, "OuterShirt").some(asset => LOWEST_JERSEYS.has(asset))).length;
    stats.cutoffAfter = entries.filter(entry => finalItems(entry, "OuterPants").some(isCutoffPants)).length;
  }
  const serializeCohort = cohort => ({
    visors: Object.fromEntries([...cohort.visorGroups].map(([group, stats]) => [group, { ...stats, ceilingCount: populationCeilingCount(stats), prevalence: stats.total ? stats.equipped / stats.total : 0 }])),
    mouthpieces: Object.fromEntries([...cohort.mouthpieceGroups].map(([group, stats]) => [group, { ...stats, ceilingCount: populationCeilingCount(stats), prevalence: stats.total ? stats.equipped / stats.total : 0 }])),
    undershirts: { ...cohort.undershirts, nonePercentage: cohort.undershirts.total ? cohort.undershirts.none / cohort.undershirts.total : 0 }
  });
  const teamSafeguards = [...population.teams.values()].map(team => ({ teamIndex: team.teamIndex, team: team.team, cohort: team.cohort, ...serializeCohort(team) }));
  // Aggregate already-rounded team limits for older review consumers. Rounding
  // an entire cohort here would incorrectly lend one team's allowance to another.
  const summarize = cohortName => {
    const values = teamSafeguards.filter(team => team.cohort === cohortName);
    const result = { visors: {}, mouthpieces: {}, undershirts: { total: 0, none: 0, floor: 0, limited: false } };
    for (const team of values) {
      for (const kind of ["visors", "mouthpieces"]) for (const [group, stats] of Object.entries(team[kind])) {
        const combined = result[kind][group] ??= { total: 0, equipped: 0, ceiling: stats.ceiling, ceilingCount: 0, limited: false };
        combined.total += stats.total; combined.equipped += stats.equipped; combined.ceilingCount += stats.ceilingCount; combined.limited ||= stats.limited;
        combined.prevalence = combined.total ? combined.equipped / combined.total : 0;
      }
      for (const key of ["total", "none", "floor"]) result.undershirts[key] += team.undershirts[key];
      result.undershirts.limited ||= team.undershirts.limited;
    }
    result.undershirts.nonePercentage = result.undershirts.total ? result.undershirts.none / result.undershirts.total : 0;
    return result;
  };
  const fbsSafeguards = summarize("fbs"), fcsSafeguards = summarize("fcs");
  const populationSafeguards = { scope: "team", teams: teamSafeguards, ...fbsSafeguards, fbs: fbsSafeguards, fcs: fcsSafeguards };
  return { ...(options.deferAccessoryRecolor?{finalizeAccessoryRecolor}:{}), ...(options.deferLowestMidriff?{lowestEntries,lowestMidriffOptions}:{}), cleatColorChanges, cleatColorPlayersChanged:new Set(cleatColorChanges.map(change=>change.row)).size, removeEquipmentChanges, lowerJerseyChanges, cutoffPantsChanges, uniformPopulation: uniformPlan.stats, clearedTattooPlayers, clearedTattooChanges, helmetPopulation: helmetFix ? helmetPopulationAudit(helmetEntries, helmetAfter, options) : null, unlockedSockPlayersChanged, unlockedSockChanges, bearsPadsChanges, handwarmerChanges, helmetAccessoryChanges, helmetBalance: helmetBalance?.diagnostics ?? null, oakleyVisorPlayersChanged, oakleyVisorChanges, pantsPlayersChanged, helmetPlayersChanged, rolledJerseyPlayersChanged, sockPlayersChanged, sleeveCompatibilityPlayersChanged:sleeveCompatibilityPlayersChanged.size, nikeThighPadPlayersChanged, visorPlayersChanged, unlockedRecolorPlayersChanged, unlockedMouthpiecePlayersChanged, existingMouthpieceColorsChanged, existingMouthpieceColorChanges, unlockedTattooPlayersChanged, unlockedTattooPlayersRepaired, visualsChanged:changedVisualRows.size, helmetChanges, pantsChanges, rolledJerseyChanges, sockChanges, sleeveCompatibilityChanges, nikeThighPadChanges, visorChanges, unlockedRecolorChanges, accessoryThemeChanges, unlockedMouthpieceChanges, unlockedTattooChanges, tattooAudit, unlockedTattooPopulation:removeEquipmentChanges.length?null:unlockedTattooPopulation, populationSafeguards:removeEquipmentChanges.length?null:populationSafeguards };
}

export function omitUnwornLowestCoverage(fixes,bareRows) {
  for(const changes of [fixes.lowerJerseyChanges,fixes.rolledJerseyChanges]){
    for(let index=changes.length-1;index>=0;index--){
      const change=changes[index];
      if(change.midriffCoverage&&bareRows.has(change.visualsRow))changes.splice(index,1);
    }
  }
  fixes.rolledJerseyPlayersChanged = new Set(fixes.rolledJerseyChanges.map(change=>change.row)).size;
}

function playerLogInfo(player, teamNames, fcsTeamIndexes, extra = {}) {
  const record = player.record;
  const teamIndex = Number(sf(record, "TeamIndex"));
  return {
    row: player.row,
    team: teamNames.get(teamIndex) ?? `Team ${teamIndex}`,
    firstName: String(sf(record, "FirstName") ?? "").trim(),
    lastName: String(sf(record, "LastName") ?? "").trim(),
    position: player.position,
    classYear: String(sf(record, "SchoolYear") ?? "Unknown"),
    redshirtStatus: String(sf(record, "RedshirtStatus") ?? ""),
    jersey: sf(record, "JerseyNum") ?? sf(record, "JerseyNumber") ?? "?",
    overall: Number(sf(record, "OverallRating") ?? 0),
    isFcs: fcsTeamIndexes.has(teamIndex),
    ...extra
  };
}
