import MapperEditor from '../../../../shared/mapperEditor.cjs';
import donorSources from '../../../../shared/donorSources.cjs';
import {toolProgressCount} from '../../../services/toolProgress.js';
import {isOriginalEaPlayer,originalEaProtectionEnabled} from '../../../services/originalEaPlayers.js';
import { parseRef, sf } from "../openSave.js";
import { UNLOCKED_ROLLED_HOODIE, RETIRED_EQUIPMENT_ITEMS, isRawJamoItem, brandedEquipmentItems, normalBrand, itemBrand, canGenerateItem, equipmentDisplayName, equipmentItem, isInvalidMouthpieceAsset, recolorEquipmentItem, recolorMouthpieceItem, UNLOCKED_POOLS, RAW_ACCESSORIES_POOLS, EQUIPMENT_TRUCK_POOLS } from "../catalog.js";
import { equippedMask, LONG_SLEEVE_UNDERSHIRTS, enforceArmSleeveCompatibility, isHangingMouthpiece } from "./compatibility.js";
import { canGenerateEquipment, createGeneratedEquipmentState, enforceGeneratedEquipmentCompatibility, finalGeneratedChanges, generatedItemConflict, recordGeneratedEquipment } from "./generatedCompatibility.js";
import { BRAND_SLOTS, assignCompatibleBrandEquipment, guardBrandEquipment } from "./brandCompatibility.js";
import { buildFacePaintPool, facePaintOptionsForPosition, MOD_FACE_PAINT_ITEMS, VANILLA_FACE_PAINT_OPTIONS } from "./facepaint.js";
import { configuredModItems, modCategoryChance, UNLOCKED_SPATS, defaultUnlockedElbowItem, modPoolDefinitions, POOL_OWNERSHIP } from "./modPools.js";
import {rollCompatibleItem,rollConfiguredItem} from './poolRoll.js';
import {premiumJewelryAllowed} from './premiumJewelry.js';
import {resolveModPoolRolls} from './modPoolArbitration.js';
import { configuredCrossPositions, normalizeCrossDonorGroups } from './donorGroups.js';
import { enforceRandomizerPositionRestrictions,isEquipmentLineman,isWaistPlaycallBand } from './positionRestrictions.js';
import NoDrip from '../../../../shared/noDrip.cjs';
import {createAccessoryColorCoordinator} from './accessoryColors.js';
import {aceItem,ACE_LEGACY_JERSEY_FALLBACK,ACE_ULTRA_TIGHT_SLEEVES,ACE_LONG_PANTS_STRINGS,isAcePantsStrings,usesAceCatalog} from '../aceInventory.js';
import { doubleSleeveColors, isTeamOuterDoubleSleeve } from '../doubleSleeves.js';
import { matchWornBalaclavas } from './balaclavaColors.js';
import {ACE_MID_LENGTH_CUTOFF,isMidLengthCutoffPosition,removeCutoffKneeBraces,uniformItem} from './uniformCompatibility.js';
import {LOWEST_JERSEYS,LOWEST_UNTUCKED,allowRareMidriffs,lowestJerseyFit,putLowestUndershirt,isSleevelessHoodie,fitLowestLoadouts} from './lowestJerseyFit.js';
import {makeLowestHoodiePlan,applyLowestPromotion,lowestHoodieAllowance} from './lowestHoodies.js';
import {conflictingFacemask,facemaskFitsHelmet,facemaskPositionAllowed,fitAxiomVisor,helmetModel,isRareFacemask,rollCompatibleFacemask} from './helmets.js';
import {elbowTeeAllowed} from './armFit.js';
import {specterItem} from '../specterInventory.js';
import {DEFAULT_VISOR_FREQUENCIES} from './passSettings.js';
import {cleatCatalog,SHOE_MODEL_SLOTS} from '../cleatCatalog.js';
import {chooseAutomaticCleat,cleatEligible,createCleatOutfitter,keepExistingCleats,projectedCleatUsage,setCleatPair} from './cleatPolicy.js';
import {positionGroup} from '../../../../shared/positionGroups.js';
export { rollFacePaint } from "./facepaint.js";

export const TRUE_FRESHMAN_REDSHIRT = new Set(["eligible", "current"]);
export const PROTECTED_BRAND_SLOTS = BRAND_SLOTS;
export const BODY_DEPENDENT_SLOTS = new Set(["InnerShirt", "OuterShirt"]);
const PERSONAL_SLOTS = new Set(["CharacterBodyType", "CustomHead", "PlusHead", "Face", "FaceTexture", "Hair", "FacialHair", "Eyebrow", "Eyes", "Ears", "Cheek", "Chin", "Jaw", "Mouth", "Nose", "LeftArmTattoo", "RightArmTattoo", "LeftLegTattoo", "RightLegTattoo", "NeckTattoo"]);
export const MOUTHGUARD_COLOR_WEIGHTS = Object.freeze(["Black", "White", "Primary", "Secondary"]);
export const TEAM_PRIMARY_MOUTHGUARD = "GearMouthpiece_PacifierDualHanging_TeamColor";
export const TEAM_SECONDARY_MOUTHGUARD = "GearMouthpiece_PacifierDualHanging_SecondaryColor";
const BROKEN_HOODIE_ASSET = "Gear_Undershirt_Hoodie";
const HOODIE_ASSET = "Gear_Undershirt_HoodieSleeveless";
const SLOT_GROUPS = new Map([
  ["helmet", new Set(["HeadWear", "FaceMask", "Visor", "MouthWear", "GuardianCap", "FaceWear", "FacePaint"])],
  ["upper body + arms", new Set(["OuterShirt", "InnerShirt", "Shoulderpads", "BackPlate", "FlakJacket", "Neckpad", "NeckWear", "LeftArmWear", "RightArmWear", "LeftElbowWear", "RightElbowWear", "LeftWristWear", "RightWristWear"])],
  ["lower body + waist", new Set(["OuterPants", "Towel", "WaistWear", "WaistWearOverride", "InnerPants", "InnerSocks", "KneeWear", "LeftThighWear", "RightThighWear", "LeftKneeBrace", "RightKneeBrace", "LeftCalfWear", "RightCalfWear", "LeftSpat", "RightSpat"])]]
);
const POSITION_FAMILIES = [
  new Set(["DT", "LE", "RE"]),
  new Set(["LOLB", "MLB", "ROLB", "LB"]),
  new Set(["CB", "FS", "SS", "SAFETY"]),
  new Set(["LT", "LG", "C", "RG", "RT"]),
  new Set(["K", "P"])
];
const CROSS_POSITION_POOLS = new Map([
  ["WR", ["CB", "FS", "SS", "HB"]],
  ["HB", ["CB", "FS", "SS", "WR"]],
  ["TE", ["LOLB", "MLB", "ROLB", "LB", "WR"]],
  ["LOLB", ["TE", "FS", "SS", "HB"]],
  ["MLB", ["TE", "FS", "SS", "HB"]],
  ["ROLB", ["TE", "FS", "SS", "HB"]],
  ["LB", ["TE", "FS", "SS", "HB"]],
  ["CB", ["WR", "HB"]],
  ["FS", ["WR", "HB", "LOLB", "MLB", "ROLB", "LB"]],
  ["SS", ["WR", "HB", "LOLB", "MLB", "ROLB", "LB"]],
  ["SAFETY", ["WR", "HB", "LOLB", "MLB", "ROLB", "LB"]]
]);

export function getBaseDonorPositions(position) {
  const family = POSITION_FAMILIES.find(positions => positions.has(position));
  return family ? [...family] : [position];
}

export function getCrossDonorPositions(position, configuration) {
  if (configuration) return configuredCrossPositions(position, configuration);
  return [...(CROSS_POSITION_POOLS.get(position) ?? [])];
}

export function rollEquipmentMode(rng, crossEligible, mixedChance = 0.30, crossMixedChance = 0.10) {
  const roll = rng();
  if (crossEligible && roll < crossMixedChance) return "cross";
  if (roll < mixedChance + (crossEligible ? crossMixedChance : 0)) return "mixed";
  return "full";
}

export function isTrueFreshman(record) {
  return String(sf(record, "SchoolYear") ?? "").toLowerCase() === "freshman"
    && TRUE_FRESHMAN_REDSHIRT.has(String(sf(record, "RedshirtStatus") ?? "").toLowerCase());
}

export function isPlaceholder(record) {
  return String(sf(record, "FirstName") ?? "").trim().toLowerCase() === "omar"
    && String(sf(record, "LastName") ?? "").trim().toLowerCase() === "omar";
}

export function mulberry32(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function preferLowestCompressionTee(seed, playerRow) {
  return mulberry32(seed ^ 0x54454520 ^ playerRow)() < .2;
}

function restoreUniformSlots(elements, original, slots) {
  for(const slot of slots){
    const at=elements.findIndex(element=>element.slotType===slot);
    const previous=original.find(element=>element.slotType===slot);
    if(at!==-1&&previous)elements[at]=structuredClone(previous);
    else if(at!==-1)elements.splice(at,1);
    else if(previous)elements.push(structuredClone(previous));
  }
}

export function normalizeMouthpieceColor(assetName, color) {
  if (typeof assetName !== "string" || /(?:^|_)none$/i.test(assetName)) return assetName;
  const theme = { Primary: "primary", Secondary: "secondary", Black: "black", White: "white" }[color];
  return recolorMouthpieceItem(assetName, theme);
}

function slotOf(element) {
  return element?.slotType || (/^GearFaceMask/i.test(element?.itemAssetName ?? "") ? "FaceMask" : "");
}

function setSlot(elements, slot, itemAssetName) {
  const existing = elements.find(element => slotOf(element) === slot);
  if (existing) existing.itemAssetName = itemAssetName;
  else elements.push({ slotType: slot, itemAssetName });
}

function setPairedSlot(elements, slots, itemAssetName) {
  for (const slot of slots) setSlot(elements, slot, itemAssetName);
}

const OFFENSIVE_LINE_POSITIONS = new Set(["LT", "LG", "C", "RG", "RT"]);
const DEFENSIVE_POSITIONS = new Set(["LE", "RE", "DT", "EDGE", "LOLB", "MLB", "ROLB", "LB", "CB", "FS", "SS", "SAFETY"]);
const DEFENSIVE_LINE_POSITIONS = new Set(["LE", "RE", "DT", "EDGE"]);

export function noDripChanceForPosition(position, percentages) {
  return NoDrip.chance(position,percentages);
}

export function unlockedElbowPoolForPosition(position) {
  const value = String(position ?? "").toUpperCase();
  if (["QB", "K", "P"].includes(value)) return [];
  const items = [...UNLOCKED_POOLS.elbowSweatbands, ...UNLOCKED_POOLS.bicepBands];
  if (OFFENSIVE_LINE_POSITIONS.has(value) || DEFENSIVE_LINE_POSITIONS.has(value)) items.push(...UNLOCKED_POOLS.elbowPadsAndBraces);
  if (DEFENSIVE_POSITIONS.has(value)) items.push(...UNLOCKED_POOLS.shoulderStabilizers);
  return items;
}

function currentSlotItems(loadouts, slots) {
  return [...new Set(loadouts.flatMap(loadout => slots.map(slot => loadout.loadoutElements.find(element => slotOf(element) === slot)?.itemAssetName).filter(Boolean)))];
}

function applyCatalogItem(loadouts, label, item, slots, changes, state, cleanAppearance = false) {
  if (!item) return;
  slots ??= item.slots;
  const oldItems = currentSlotItems(loadouts, slots);
  for (const loadout of loadouts) {
    if (item.category==='Cleats') setCleatPair(loadout.loadoutElements,slots.map(slotType=>({slotType,itemAssetName:item.itemName})));
    else setPairedSlot(loadout.loadoutElements, slots, item.itemName);
  }
  // Equipment Truck's game-written elements carry no palette or morph data.
  // Do not carry an old donor sleeve's appearance overrides into a new design.
  if (cleanAppearance) for (const loadout of loadouts) for (const element of loadout.loadoutElements) {
    if (!slots.includes(slotOf(element))) continue;
    delete element.paletteMods;
    delete element.blends;
  }
  recordGeneratedEquipment(state, slots, item.itemName);
  if (oldItems.length !== 1 || oldItems[0] !== item.itemName) changes.push({ category: label, slots, oldItems, newItem: item.itemName, displayName: item.displayName ?? equipmentDisplayName(item.itemName) });
}

function applyVanillaWaistPlaycall(loadouts, position, rng, configuration, state) {
  if (state.added.some(slots => slots.has('WaistWear'))) return [];
  const category = modPoolDefinitions().vanilla.find(entry => entry.id === 'waistPlaycalls');
  const key = category.id, slots = ['WaistWear'];
  const item = rollConfiguredItem(configuredModItems(category.items, configuration, key),
    candidate => canGenerateEquipment(loadouts, candidate, slots, position), rng,
    modCategoryChance(configuration, key, category.defaultChance / 100), configuration?.[key]);
  if (!item) return [];
  const changes = [];
  applyCatalogItem(loadouts, 'Waist playcall band', item, slots, changes, state, true);
  for (const loadout of loadouts) {
    loadout.loadoutElements = loadout.loadoutElements.filter(element => slotOf(element) !== 'WaistWearOverride');
  }
  return changes;
}

export function applyAsymmetricElbowGear(loadouts, pool, rng, changes, state, position, respectSelection = false, fitOptions={}) {
  if (!pool.length) return;
  let left;
  for (const side of ["Left", "Right"]) {
    const slot = `${side}ElbowWear`;
    const available = pool.filter(item => canGenerateEquipment(loadouts, item, [slot], position,fitOptions));
    if (!available.length) continue;
    let chosen = choose(available, rng);
    const bandTypes = ["bicep-band", "sweatband"];
    if (side === "Right" && bandTypes.includes(left?.semantic.actualType) && bandTypes.includes(chosen.semantic.actualType)) {
      const color = left.semantic.colors[0], coordinated = equipmentItem(recolorEquipmentItem(chosen.itemName, color));
      // Never invent a variant or fall back to independently colored bands.
      chosen = bandTypes.includes(coordinated?.semantic.actualType) && coordinated.semantic.colors[0] === color && (!respectSelection || pool.some(item => item.itemName === coordinated.itemName)) ? coordinated : left;
    }
    if (side === "Left") left = chosen;
    applyCatalogItem(loadouts, `${side} elbow wear`, chosen, [slot], changes, state);
  }
}

const categoryMaps=new WeakMap();
function categoryItemMap(category){if(!category)return new Map();if(!categoryMaps.has(category))categoryMaps.set(category,new Map(category.items.map(item=>[item.itemName,item])));return categoryMaps.get(category);}

export function applyUnlockedRandomizerEquipment(loadouts, target, rng, perCategoryChance = 0.10, state = createGeneratedEquipmentState(loadouts), configuration, allowGloves = true, fitOptions={}, origin="unlocked") {
  const changes = fitOptions.deferSharedPoolRolls?[]:rollSharedEquipment(loadouts,target,rng,perCategoryChance,state,
    {...fitOptions,usingUnlockedMod:origin==='unlocked'||fitOptions.usingUnlockedMod,modPools:{[origin]:configuration}},[origin])[origin]??[];
  if(state)state.options={...state.options,usingUnlockedMod:origin==='unlocked'||Boolean(fitOptions.usingUnlockedMod),usingRawAccessoriesMod:Boolean(fitOptions.usingRawAccessoriesMod)};
  const definitions = modPoolDefinitions(fitOptions)[origin];
  const installedUnlocked = fitOptions.installedSources?.unlocked ?? fitOptions.usingUnlockedMod;
  const installedRaw = fitOptions.installedSources?.raw ?? fitOptions.usingRawAccessoriesMod;
  const selected = (key, pool) => {
    const category=definitions.find(entry=>entry.id===key),allowed=categoryItemMap(category);
    const configured=new Set(configuration?.[key]?.items??category?.defaultItems??[]);
    if(origin==='vanilla'){const existing=new Set(pool.map(item=>item.itemName));pool=[...pool,...(category?.items??[]).filter(item=>POOL_OWNERSHIP.vanillaItems[item.itemName]?.newPoolEntry&&!existing.has(item.itemName))];}
    return pool.filter(item=>allowed.has(item.itemName)&&configured.has(item.itemName)&&!(origin==='vanilla'&&installedUnlocked&&(POOL_OWNERSHIP.replacements[item.itemName]||POOL_OWNERSHIP.vanillaItems[item.itemName]?.disabledWithUnlocked))&&!(origin==='vanilla'&&installedRaw&&isRawJamoItem(item.itemName))).map(item=>allowed.get(item.itemName));
  };
  const chance = key => modCategoryChance(configuration,key,perCategoryChance===0?0:["spats","balaclavas"].includes(key)?Math.min(perCategoryChance,.05):(definitions.find(c=>c.id===key)?.defaultChance??perCategoryChance*100)/100);
  const rollItem = (key, label, pool, slots) => {
    pool = selected(key, pool);
    const item=rollConfiguredItem(pool,item=>canGenerateEquipment(loadouts,item,slots??item.slots,target.position,fitOptions),rng,chance(key),configuration?.[key]);
    if(item)applyCatalogItem(loadouts,label,item,slots,changes,state);
  };
  const newDoubleSleeves = fitOptions.usingAceEquipmentMod && !fitOptions.quickstartFinishesGear && origin === 'unlocked'
    ? definitions.find(entry => entry.id === 'armSleeves').items.filter(item => item.origin === 'ace') : [];
  let sleeves = selected("armSleeves", [...UNLOCKED_POOLS.armSleeves, ...newDoubleSleeves])
    .filter(item => fitOptions.quickstartFinishesGear || !doubleSleeveColors(item.itemName) || isTeamOuterDoubleSleeve(item.itemName));
  const sleeveChoice=configuration?.armSleeves,groupedSleeves=Boolean(sleeveChoice?.rollGroups);
  const sleeveWinner=groupedSleeves?rollConfiguredItem(sleeves,item=>canGenerateEquipment(loadouts,item,/^GearArmSleeve_Baggy_/i.test(item.itemName)?['LeftArmWear','RightArmWear']:['LeftArmWear'],target.position,fitOptions),rng,chance('armSleeves'),sleeveChoice):null;
  if(groupedSleeves){const group=sleeveChoice.rollGroups.find(g=>g.items.includes(sleeveWinner?.itemName));sleeves=sleeves.filter(i=>group?.items.includes(i.itemName));}
  if (sleeves.length && (groupedSleeves?Boolean(sleeveWinner):rng() < chance("armSleeves"))) {
    const available=side=>sleeves.filter(item=>canGenerateEquipment(loadouts,item,/^GearArmSleeve_Baggy_/i.test(item.itemName)?['LeftArmWear','RightArmWear']:[side],target.position,fitOptions));
    const left = sleeveWinner??choose(available('LeftArmWear'), rng);
    const right = /^GearArmSleeve_Baggy_/i.test(left?.itemName??'') ? left : choose(available('RightArmWear'), rng);
    const paired = [left, right].find(item => /^GearArmSleeve_Baggy_/i.test(item?.itemName??''));
    if (paired) applyCatalogItem(loadouts, "Arm sleeves", paired, ["LeftArmWear", "RightArmWear"], changes, state);
    else {
      applyCatalogItem(loadouts, "Left arm sleeve", left, ["LeftArmWear"], changes, state);
      applyCatalogItem(loadouts, "Right arm sleeve", right, ["RightArmWear"], changes, state);
    }
  }
  const elbowPool = selected("elbowGear", unlockedElbowPoolForPosition(target.position)).filter(item=>configuration?.elbowGear?.items!==undefined||defaultUnlockedElbowItem(item));
  if(configuration?.elbowGear?.rollGroups){
    const winner=rollConfiguredItem(elbowPool,item=>['LeftElbowWear','RightElbowWear'].some(slot=>canGenerateEquipment(loadouts,item,[slot],target.position,fitOptions)),rng,chance('elbowGear'),configuration.elbowGear),group=configuration.elbowGear.rollGroups.find(g=>g.items.includes(winner?.itemName));
    if(winner)applyAsymmetricElbowGear(loadouts,elbowPool.filter(i=>group.items.includes(i.itemName)),rng,changes,state,target.position,true,fitOptions);
  }else if (elbowPool.length && rng() < chance("elbowGear")) applyAsymmetricElbowGear(loadouts, elbowPool, rng, changes, state, target.position, Boolean(configuration),fitOptions);
  const cleatContext = origin==='unlocked' && fitOptions.usingUnlockedMod===undefined ?
    {...fitOptions,usingUnlockedMod:true} : fitOptions;
  if (!loadouts.some(({loadoutElements})=>keepExistingCleats(loadoutElements,cleatContext))) {
    // A shared ID can be a different model under Unlocked. Resolve its
    // active provider before rolling, even for presets containing both IDs.
    const choices = new Set(configuration?.cleats?.items ?? definitions.find(entry=>entry.id==='cleats')?.defaultItems ?? []);
    const pool = cleatCatalog(cleatContext).filter(item=>item.origin===origin && choices.has(item.itemName));
    const cleats = rollConfiguredItem(pool,item=>cleatEligible(item,target),fitOptions.cleatRandom ?? rng,
      chance('cleats'),configuration?.cleats,(items,random)=>chooseAutomaticCleat(items,target,random,fitOptions.cleatUsage));
    if (cleats) applyCatalogItem(loadouts,'Cleats',equipmentItem(cleats.itemName,cleatContext),SHOE_MODEL_SLOTS,changes,state);
  }
  const brandedGloves = brandedEquipmentItems("Gloves", target.branding).filter(item => /^GearHand_(?!None)/i.test(item.itemName));
  const teamColorGloves = brandedGloves.filter(item => /_(?:TeamColor|SecondaryColor)$/i.test(item.itemName));
  if (allowGloves && target.position!=="QB") rollItem("gloves", "Gloves", configuration ? brandedGloves : teamColorGloves.length ? teamColorGloves : brandedGloves, ["LeftHandWear", "RightHandWear"]);
  if(!fitOptions.quickstartFinishesGear){
    const pool=configuration?[...UNLOCKED_POOLS.unlockedMouthpieces,...UNLOCKED_POOLS.colorfulHangingMouthpieces]:UNLOCKED_POOLS.unlockedMouthpieces;
    if(positionGroup(target.position)!=='OL')rollItem('mouthpieces','Mouthpiece',pool,['MouthWear']);
    else if(origin==='unlocked'&&!loadouts.some(l=>equippedMask(l.loadoutElements,true))){
      // The normal picker contains hanging designs. Keep its enabled rolls,
      // but draw the actual OL model from the eight verified alternatives.
      const slots=['MouthWear'];
      const allowed=[...UNLOCKED_POOLS.standardPacifiers,...UNLOCKED_POOLS.mouthguards]
        .filter(item=>canGenerateEquipment(loadouts,item,slots,target.position,fitOptions));
      if(allowed.length&&rollConfiguredItem(selected('mouthpieces',pool),()=>true,rng,chance('mouthpieces'),configuration?.mouthpieces)){
        applyCatalogItem(loadouts,'Mouthpiece',choose(allowed,rng),slots,changes,state);
      }
    }
  }
  rollItem("undershirts", "Undershirt", UNLOCKED_POOLS.undershirts, ["InnerShirt"]);
  rollItem("wristTape", "Wrist tape", UNLOCKED_POOLS.wristTape, ["LeftWristWear", "RightWristWear"]);
  rollItem("legSleeves", "Leg sleeve", UNLOCKED_POOLS.legSleeves, ["InnerPants"]);
  rollItem("balaclavas", "Balaclava", UNLOCKED_POOLS.balaclavas, ["FaceWear"]);
  rollItem("thighPads", "Thigh pads", UNLOCKED_POOLS.thighPads, ["LeftThighWear", "RightThighWear"]);
  rollItem("towels", "Towel", UNLOCKED_POOLS.towels, ["Towel"]);
  rollItem("socks", "Socks", UNLOCKED_POOLS.socks, ["InnerSocks"]);
  rollItem("spats", "Spats", UNLOCKED_SPATS, ["LeftSpat", "RightSpat"]);
  if(origin==='vanilla')for(const [key,label,slots]of [['jerseyStyles','Jersey style',['OuterShirt']],['neckPads','Neck roll',['Neckpad']],['wristGear','Wrist gear',['LeftWristWear','RightWristWear']],['guardianCaps','Guardian cap',['GuardianCap']]])rollItem(key,label,[],slots);
  return changes;
}

export function applyRawRandomizerEquipment(loadouts, rng, perCategoryChance = 0.10, state = createGeneratedEquipmentState(loadouts), position = "", configuration,fitOptions={}) {
  fitOptions={...fitOptions,usingRawAccessoriesMod:true};
  if (state) state.options = {...state.options, usingRawAccessoriesMod: true};
  const changes = fitOptions.deferSharedPoolRolls?[]:rollSharedEquipment(loadouts,{position,overall:fitOptions.recipientOverall},rng,perCategoryChance,state,{...fitOptions,modPools:{raw:configuration}},['raw']).raw??[];
  const roll=(category,pool,slots,fallback=perCategoryChance)=>rollConfiguredItem(configuredModItems(pool,configuration,category),item=>canGenerateEquipment(loadouts,item,slots??item.slots,position,fitOptions),rng,modCategoryChance(configuration,category,fallback),configuration?.[category]);
  const necklaceOptions=configuration?.necklaces??configuration?.neckwear;
  const necklaces=RAW_ACCESSORIES_POOLS.neckwear.filter(item=>item.slots.includes('Neckpad'));
  const necklace=rollConfiguredItem(configuredModItems(necklaces,{necklaces:necklaceOptions},'necklaces'),item=>premiumJewelryAllowed(item.itemName,fitOptions.recipientOverall)&&canGenerateEquipment(loadouts,item,item.slots,position,fitOptions),rng,modCategoryChance({necklaces:necklaceOptions},'necklaces',perCategoryChance),necklaceOptions);
  if(necklace)applyCatalogItem(loadouts,'Neckwear',necklace,null,changes,state);
  const caps=roll('skullcaps',RAW_ACCESSORIES_POOLS.skullcaps,['GuardianCap']);
  if(caps)applyCatalogItem(loadouts,'Skullcap',caps,['GuardianCap'],changes,state);
  const backplate=roll('backplates',RAW_ACCESSORIES_POOLS.backplates??[],['BackPlate']);
  if(backplate)applyCatalogItem(loadouts,'Backplate',backplate,['BackPlate'],changes,state);
  let sleeves = configuredModItems(RAW_ACCESSORIES_POOLS.armSleeves, configuration, 'armSleeves');
  const sleeveChoice=configuration?.armSleeves,winner=sleeveChoice?.rollGroups?rollConfiguredItem(sleeves,item=>canGenerateEquipment(loadouts,item,['LeftArmWear'],position,fitOptions),rng,0,sleeveChoice):null;
  if(sleeveChoice?.rollGroups){const group=sleeveChoice.rollGroups.find(g=>g.items.includes(winner?.itemName));sleeves=sleeves.filter(i=>group?.items.includes(i.itemName));}
  if (sleeves.length && (sleeveChoice?.rollGroups?Boolean(winner):rng() < modCategoryChance(configuration, 'armSleeves', 0))) {
    for (const side of ['Left', 'Right']) {
      const slots = [`${side}ArmWear`], available = sleeves.filter(item => canGenerateEquipment(loadouts, item, slots, position,fitOptions));
      if (available.length) applyCatalogItem(loadouts, `${side} RAW Jamo sleeve`, choose(available, rng), slots, changes, state);
    }
  }
  if(position!=='QB'&&!fitOptions.donorOnlyGlovesPositions?.includes(position)){
    const gloves=RAW_ACCESSORIES_POOLS.gloves.filter(item=>itemBrand(item)===normalBrand(fitOptions.branding)&&normalBrand(fitOptions.branding));
    const glove=roll('gloves',gloves,['LeftHandWear','RightHandWear']);
    if(glove)applyCatalogItem(loadouts,'RAW pink gloves',glove,['LeftHandWear','RightHandWear'],changes,state,true);
  }
  const towel=roll('towels',RAW_ACCESSORIES_POOLS.towels,['Towel'],Math.min(perCategoryChance,.01));
  if(towel)applyCatalogItem(loadouts,'RAW black towel',towel,['Towel'],changes,state,true);
  return changes;
}

export function applyEquipmentTruckRandomizerEquipment(loadouts, rng, perCategoryChance = 0.10, state = createGeneratedEquipmentState(loadouts), position = "", configuration,fitOptions={}) {
  const changes = [];
  for (const [category, label, slots] of [
    ["armSleeves", "Equipment Truck arm sleeves", ["LeftArmWear", "RightArmWear"]], ["visors", "Equipment Truck visor", ["Visor"]],
    ["chinCovers", "Brand logo chin cover", ["Reserved"]], ["waistPlaycalls", "Waist playcall band", ["HeadBand"]],
    ["handwarmers", "Standard logo handwarmer", ["WaistWear"]], ["thighPads", "Jersey number + cross thigh pads", ["LeftThighWear", "RightThighWear"]]
  ]) {
    if(category==='visors'&&fitOptions.quickstartFinishesGear)continue;
    const item=rollConfiguredItem(configuredModItems(EQUIPMENT_TRUCK_POOLS[category],configuration,category),item=>slots.every(slot=>item.slots.includes(slot))&&canGenerateEquipment(loadouts,item,slots,position,fitOptions),rng,modCategoryChance(configuration,category,category==='handwarmers'?0:perCategoryChance),configuration?.[category]);
    if(item)applyCatalogItem(loadouts,label,item,slots,changes,state,true);
  }
  return changes;
}

function rollSharedEquipment(loadouts,target,rng,baseChance,state,options,origins){
  const definitions=modPoolDefinitions(),changes={};
  for(const [key,label,slots,defaultChance] of [['neckwear','Turtleneck',['NeckWear'],2],['facepaint','Facepaint',['FacePaint'],10]]){
    const families=origins.flatMap(origin=>{
      const category=definitions[origin]?.find(entry=>entry.id===key);
      if(!category)return [];
      const choice=options.modPools?.[origin]?.[key];
      const selected=new Set(choice?.items??category.defaultItems);
      const groups=choice?.rollGroups??[{chance:choice?.chance??(baseChance===0?0:defaultChance),items:[...selected]}];
      return groups.filter(group=>group.chance>0&&group.items.length).map(group=>({origin,chance:group.chance,ids:new Set(group.items.filter(id=>selected.has(id))),items:category.items}));
    });
    if(!families.length)continue;
    // Custom source percentages share this same draw. A second enabled pool
    // adds choices to a default hit without adding another chance to hit.
    const roll=rng()*100,available=new Map();
    for(const {origin,chance,ids,items} of families){
      if(roll>=chance)continue;
      const matches=items.filter(item=>ids.has(item.itemName));
      const positionPaint=key==='facepaint'?new Set(facePaintOptionsForPosition(matches.map(item=>item.itemName),target.position)):null;
      for(const item of matches){
        if(!premiumJewelryAllowed(item.itemName,target.overall))continue;
        // Face paint choices come from the verified paint inventory, including
        // assets outside the regular equipment catalog. Apply its position rules.
        if(positionPaint?!positionPaint.has(item.itemName):!canGenerateEquipment(loadouts,item,slots,target.position,options))continue;
        available.set(item.itemName,{origin,item});
      }
    }
    if(!available.size)continue;
    const {origin,item}=choose([...available.values()],rng);
    applyCatalogItem(loadouts,label,item,slots,changes[origin]??=[],state,key==='facepaint');
  }
  return changes;
}

function rollLowestJerseys(loadouts,target,chance,state,options,lowestJerseyRng,lowestFits,results,alternate){
  if(!options.usingUnlockedMod)return;
  const definitions=modPoolDefinitions(options);
  for (const [origin, id, label] of [['ace','jerseys','Rolled Lowest (Legacy AEA)'], ['unlocked','lowestJerseys','Lowest rolled jersey']]) {
    if (!results[origin] || state.added.some(slots => slots.has('OuterShirt'))) continue;
    const category=definitions[origin].find(entry=>entry.id===id);
    const config=options.modPools?.[origin], slots=['OuterShirt'], choice=config?.[id];
    const rate=modCategoryChance(config,id,origin==='unlocked'&&chance===0?0:category.defaultChance/100);
    const pool=configuredModItems(category.items,config,id);
    const fitOptions=alternate?{...options,allowLowestHoodie:true}:options;
    const fitItem=(item,policy)=>{
      const fits=fitLowestLoadouts(loadouts,item.itemName,policy);
      if(!fits)return null;
      const planned=loadouts.map(outfit=>({...outfit,loadoutElements:[...outfit.loadoutElements]}));
      for(const fit of fits)putLowestUndershirt(planned[fit.index].loadoutElements,fit);
      return canGenerateEquipment(planned,item,slots,target.position,policy)?fits:null;
    };
    const item=rollConfiguredItem(pool,item=>fitItem(item,fitOptions),lowestJerseyRng,rate,choice);
    if(!item){
      if(alternate && (rate>0 || choice?.rollGroups?.some(group=>group.chance>0))){
        const spares=pool.filter(item=>(!choice?.rollGroups||choice.rollGroups.some(group=>group.chance>0&&group.items.includes(item.itemName)))&&fitItem(item,options));
        if(spares.length)alternate.spare=choose(spares,alternate.rng).itemName;
      }
      continue;
    }
    const fits=fitItem(item,fitOptions);
    if(alternate && fits.some(fit=>isSleevelessHoodie(fit.shirt))){
      alternate.request=item.itemName;
      continue;
    }
    loadouts.forEach(({loadoutElements},index)=>{
      const fit=fits[index];
      putLowestUndershirt(loadoutElements,fit);
      lowestFits.push({index,jersey:item.itemName,bare:fit.bare,addedCompressionTee:fit.addedCompressionTee});
      if(fit.original!==fit.shirt)state.added[index].delete('InnerShirt');
    });
    applyCatalogItem(loadouts,label,item,slots,results[origin],state,origin==='ace');
  }
}

export function applyModdedRandomizerEquipment(loadouts,target,rng,chance,state,options={},lowestJerseyRng=rng,lowestFits=[],alternate,waistRng=rng){
  state??=createGeneratedEquipmentState(loadouts);
  const fitOptions={...options,deferSharedPoolRolls:true};
  const providers=[
    ['vanilla',options.usingVanillaPool,(outfits,local)=>applyUnlockedRandomizerEquipment(outfits,target,rng,chance,local,options.modPools?.vanilla,!options.donorOnlyGlovesPositions?.includes(target.position),fitOptions,"vanilla")],
    ['unlocked',options.usingUnlockedMod,(outfits,local)=>applyUnlockedRandomizerEquipment(outfits,target,rng,chance,local,options.modPools?.unlocked,!options.donorOnlyGlovesPositions?.includes(target.position),fitOptions)],
    ['raw',options.usingRawAccessoriesMod,(outfits,local)=>applyRawRandomizerEquipment(outfits,rng,chance,local,target.position,options.modPools?.raw,{...fitOptions,branding:target.branding,recipientOverall:target.overall})],
    ['eljax',options.usingEquipmentTruckMod,(outfits,local)=>applyEquipmentTruckRandomizerEquipment(outfits,rng,chance,local,target.position,options.modPools?.eljax,fitOptions)],
    ['ace',options.usingAceEquipmentMod,(outfits,local)=>applyAceEquipment(outfits,target,rng,local,options)]
  ].filter(([,enabled])=>enabled);
  if(state)state.options={...state.options,usingRawAccessoriesMod:Boolean(options.usingRawAccessoriesMod),usingUnlockedMod:Boolean(options.usingUnlockedMod),usingAceEquipmentMod:Boolean(options.usingAceEquipmentMod)};
  const shared=rollSharedEquipment(loadouts,target,rng,chance,state,options,providers.map(([origin])=>origin).filter(origin=>['vanilla','unlocked','raw'].includes(origin)));
  let results;
  if(providers.length<2)results=Object.fromEntries(providers.map(([origin,,apply])=>[origin,apply(loadouts,state)]));
  else {
    const candidates=providers.map(([origin,,apply])=>{const outfits=structuredClone(loadouts),local=createGeneratedEquipmentState(outfits);local.options=state.options;return {origin,loadouts:outfits,state:local,changes:finalGeneratedChanges(outfits,apply(outfits,local),local.options)};});
    results=resolveModPoolRolls(loadouts,candidates,rng,state,target.position);
  }
  // Saves can carry a handwarmer position with an empty Waist Wear slot.
  // Remove it only after a Long Pants Strings roll wins the waist slot.
  for (const [index, added] of state.added.entries()) {
    if (added.get('WaistWear') === ACE_LONG_PANTS_STRINGS) {
      const loadout = loadouts[index];
      loadout.loadoutElements = loadout.loadoutElements.filter(element => slotOf(element) !== 'WaistWearOverride');
    }
  }
  if(options.usingSpecterMod) results.specter=applySpecterEquipment(loadouts,target,rng,state,options);
  rollLowestJerseys(loadouts,target,chance,state,options,lowestJerseyRng,lowestFits,results,alternate);
  if (options.usingVanillaPool && options.automaticWaistPlaycalls !== false && target.position === 'QB') {
    results.vanilla.push(...applyVanillaWaistPlaycall(loadouts,target.position,waistRng,options.modPools?.vanilla,state));
  }
  return Object.fromEntries(Object.entries(results).map(([origin,changes])=>[origin,[...finalGeneratedChanges(loadouts,shared[origin]??[],state.options),...changes]]));
}

function applySpecterEquipment(loadouts,target,rng,state,options){
  const changes=[],configuration=options.modPools?.specter;
  for(const category of modPoolDefinitions().specter){
    const {id,label}=category,choice=configuration?.[id];
    if(!choice || (!choice.chance&&!choice.rollGroups?.some(group=>group.chance>0)))continue;
    const curry=id==='curry';
    if(curry&&target.position!=='QB')continue;
    const visor=id==='visors',slot=curry?'MouthWear':visor?'Visor':'HeadWear',visorLimit=DEFAULT_VISOR_FREQUENCIES[positionGroup(target.position)]??0;
    if(visor&&(options.quickstartFinishesGear||visorLimit===0))continue;
    const eligible=item=>loadouts.every(({loadoutElements:elements})=>{
      const get=slot=>elements.find(element=>slotOf(element)===slot)?.itemAssetName;
      if(curry)return !equippedMask(elements,options.usingUnlockedMod)&&(!get('MouthWear')||/_None$/i.test(get('MouthWear')));
      if(visor)return !get('Visor')||/(?:^|_)None$/i.test(get('Visor'));
      const model=helmetModel(item.itemName);
      return facemaskFitsHelmet(get('FaceMask'),item.itemName)
        && (model.hangingMouthpiece||!isHangingMouthpiece(get('MouthWear')))
        && (model.guardianCap||!/^GuardianCap_GuardianXT/.test(get('GuardianCap')??''));
    });
    const chance=visor?Math.min(choice.chance,visorLimit):choice.chance;
    const rollGroups=visor?choice.rollGroups?.map(group=>({...group,chance:Math.min(group.chance,visorLimit)})):choice.rollGroups;
    const item=rollConfiguredItem(configuredModItems(category.items,configuration,id),eligible,rng,chance/100,{...choice,rollGroups});
    if(item)applyCatalogItem(loadouts,label,item,[slot],changes,state);
  }
  return changes;
}

function applyAceEquipment(loadouts,target,rng,state,options){
  const changes=[],configuration=options.modPools?.ace;
  const active=asset=>Boolean(asset)&&!/(?:^|_)None$/i.test(asset);
  let selectedAceFacePaint = false;
  // Roll elbow additions after the sleeves and shirts that constrain them.
  const elbows=['teamBrandDoubleBands','shortElbowSupport','nikeProCombatShort'];
  const ordered=[...modPoolDefinitions(options).ace].sort((a,b)=>Number(elbows.includes(a.id))-Number(elbows.includes(b.id)));
  for(const category of ordered){
    if(elbows.includes(category.id)&&category.id!=='teamBrandDoubleBands'&&!['OL','DT','EDGE','DL','LEDGE','REDGE'].includes(positionGroup(target.position)))continue;
    if (category.id === 'tattoos' || category.id === 'jerseys' || ['noseTape162','whiteFaceMarks','restrepoCross'].includes(category.id) && selectedAceFacePaint) continue;
    const choice=configuration?.[category.id];
    const chance=modCategoryChance(configuration,category.id,(category.defaultChance??10)/100);
    if ((category.id === 'qaShoulderPads' || category.requiresPositiveChance) && !chance && !choice?.rollGroups?.some(group => group.chance)) continue;
    const selected=choice?.items??category.defaultItems;
    const pool=category.items.filter(item=>selected.includes(item.itemName)&&premiumJewelryAllowed(item.itemName,target.overall));
    // Jerseys and pants do not have an empty slot. Face paint already has a
    // base roll, so the add-on's own roll can replace that selection.
    const canReplace = ['jerseys', 'pants', 'facepaint', 'qaShoulderPads', 'compactPads', 'oversizedSleeves', 'restrepoCross', 'highRollPads', 'whiteFaceMarks', 'shortestSleeves', 'noseTape162', 'lowLogoSocks', 'veryHighScrunchedSocks'].includes(category.id);
    const availableSlots=item=>item.slots.filter(slot=>{
      if(elbows.includes(category.id)&&loadouts.some(({loadoutElements:elements})=>{
        const get=key=>elements.find(e=>slotOf(e)===key)?.itemAssetName;
        const sleeve=get(slot.replace('Elbow','Arm'));
        return LONG_SLEEVE_UNDERSHIRTS.has(get('InnerShirt'))||
          (active(sleeve)&&/sleeve/i.test(equipmentDisplayName(sleeve))&&!/shortest|quarter/i.test(equipmentDisplayName(sleeve)));
      }))return false;
      const requiredFreeSlots=category.id === 'waistGear' ? [slot,'WaistWearOverride'] : [slot];
      if (category.id === 'highRollPads' && loadouts.some(({loadoutElements}) => !uniformItem(loadoutElements, 'OuterShirt'))) return false;
      if (['teamLogoHeadbands','battleSkullCaps','teamBrandHeadband','teamBrandSkullCaps','paisleyBandanas'].includes(category.id) && (slot !== 'FaceWear' || currentSlotItems(loadouts, ['HeadWear']).filter(active)
          .some(asset => !equipmentItem(asset, options)?.slots.includes('HeadWear') || MapperEditor.hiddenEquipmentAssignmentMessage(asset)))) return false;
      const current = currentSlotItems(loadouts, requiredFreeSlots);
      const occupied = !canReplace && current.some(asset => active(asset) && !(slot === 'FaceWear' && /^FaceGear_BalaclavaNone$/i.test(asset))) ||
        slot === 'InnerSocks' && current.some(asset => aceItem(asset)?.tattoo === 'leg');
      return !occupied&&canGenerateEquipment(loadouts,item,[slot],target.position,options,state.before);
    });
    const item=rollConfiguredItem(pool,item=>availableSlots(item).length,
      rng,chance,choice);
    if(!item)continue;
    if (['facepaint','noseTape162','whiteFaceMarks','restrepoCross'].includes(category.id)) selectedAceFacePaint = true;
    const slots=availableSlots(item),slot=slots.length===1?slots[0]:slots[Math.floor(rng()*slots.length)];
    applyCatalogItem(loadouts,category.label,item,[slot],changes,state,true);
    if(slot==='OuterPants')for(const loadout of loadouts)removeCutoffKneeBraces(loadout.loadoutElements);
  }
  return changes;
}

export function applyNoDripEquipment(loadouts, position) {
  const changes = [];
  const lineman=isEquipmentLineman(position);
  const replace = (label, slots, itemName, preserve = () => false) => {
    const oldItems = currentSlotItems(loadouts, slots).filter(item => !preserve(item));
    if (!oldItems.length) return;
    for (const loadout of loadouts) for (const slot of slots) {
      const current = loadout.loadoutElements.find(element => slotOf(element) === slot)?.itemAssetName;
      if (!preserve(current)) setSlot(loadout.loadoutElements, slot, itemName);
    }
    changes.push({ category: label, oldItems, newItem: itemName, displayName: equipmentDisplayName(itemName) });
  };
  replace("Arm sleeves", ["LeftArmWear", "RightArmWear"], "ArmSleeve_None", item => !item || /(?:^|_)None$/i.test(item));
  replace("Elbow wear", ["LeftElbowWear", "RightElbowWear"], "ElbowGear_None", item => !item || /(?:^|_)None$/i.test(item) || lineman && /brace/i.test(item));
  if(!lineman)replace("Gloves", ["LeftHandWear", "RightHandWear"], "GearHand_None", item => !item || /(?:^|_)None$/i.test(item) || /^GearHand_taped/i.test(item));
  replace("Towel", ["Towel"], "Towel_None", item => !item || /(?:^|_)None$/i.test(item));
  replace("Neckwear", ["Neckpad"], "GearNeckpad_None", item => !item || /(?:^|_)None$/i.test(item));
  replace("Turtleneck", ["NeckWear"], "NeckWear_None", item => !item || /(?:^|_)None$/i.test(item));
  replace("Balaclava", ["FaceWear"], "FaceGear_None", item => !item || /(?:^|_)None$/i.test(item) || !/Balaclava/i.test(item));
  replace("Socks", ["InnerSocks"], "Gear_Socks_Low", item => item === "Gear_Socks_Low"||aceItem(item)?.tattoo==='leg');
  const legSleeve = item => /^(?:GearLegsBase_(?:Left|Right)Sleeve|GearLegBase_Socks_Under_(?:Both|NFL))(?:_|$)/i.test(item);
  const legItems = currentSlotItems(loadouts, ["InnerPants"]).filter(legSleeve);
  if (legItems.length) {
    for (const loadout of loadouts) loadout.loadoutElements=loadout.loadoutElements.filter(e=>slotOf(e)!=='InnerPants'||!legSleeve(e.itemAssetName));
    changes.push({ category: "Leg sleeves", oldItems: legItems, newItem: "None", displayName: "None" });
  }
  return { position: String(position ?? ""), changes };
}

function finalizeEquipment(elements, rng, facePaintPool, position, usingUnlockedMod = false, fitOptions={}) {
  for (const element of elements) {
    if (slotOf(element) === "InnerShirt" && element.itemAssetName === BROKEN_HOODIE_ASSET) {
      element.itemAssetName = usingUnlockedMod ? UNLOCKED_ROLLED_HOODIE : HOODIE_ASSET;
    }
    if (slotOf(element) !== "MouthWear" || typeof element.itemAssetName !== "string" || /(?:^|_)none$/i.test(element.itemAssetName)) continue;
    element.itemAssetName = normalizeMouthpieceColor(element.itemAssetName, MOUTHGUARD_COLOR_WEIGHTS[Math.floor(rng() * MOUTHGUARD_COLOR_WEIGHTS.length)]);
  }
  return enforceArmSleeveCompatibility(elements, { ...fitOptions, usingUnlockedMod });
}

function playerOnFieldLoadouts(rawData) {
  const parsed = JSON.parse(rawData);
  if (!Array.isArray(parsed?.loadouts)) throw new Error("visuals JSON has no loadouts array");
  const loadouts = parsed.loadouts.filter(loadout => loadout?.loadoutType === "PlayerOnField");
  if (!loadouts.length || loadouts.some(loadout => !Array.isArray(loadout.loadoutElements))) throw new Error("visuals JSON has no valid PlayerOnField equipment loadout");
  return { parsed, loadouts };
}

function playerInfo(record, row, teamNames, teamApparel = new Map(), playerApparel = new Map()) {
  const teamIndex = Number(sf(record, "TeamIndex"));
  const branding = playerApparel.has(row) ? playerApparel.get(row) : teamApparel.get(teamIndex);
  return { row, teamIndex, branding: String(branding ?? "").trim().toLowerCase(), bodyType: String(sf(record, "CharacterBodyType") ?? "").trim().toLowerCase(), firstName: String(sf(record, "FirstName") ?? "").trim(), lastName: String(sf(record, "LastName") ?? "").trim(), team: teamNames.get(teamIndex) ?? `Team ${sf(record, "TeamIndex") ?? "?"}`, position: String(sf(record, "Position") ?? "Unknown"), classYear: String(sf(record, "SchoolYear") ?? "Unknown"), redshirtStatus: String(sf(record, "RedshirtStatus") ?? ""), jersey: sf(record, "JerseyNum") ?? sf(record, "JerseyNumber") ?? "?", overall: Number(sf(record, "OverallRating") ?? 0) };
}

function visualsFor(record, visualsTableId, visualsRecords) {
  const ref = parseRef(sf(record, "CharacterVisuals"));
  if (!ref || ref.tableId !== visualsTableId) throw new Error("missing or invalid CharacterVisuals reference");
  const visual = visualsRecords[ref.row];
  if (!visual || visual.isEmpty) throw new Error("referenced CharacterVisuals row is empty");
  const raw = sf(visual, "RawData");
  if (typeof raw !== "string" || !raw.trim()) throw new Error("CharacterVisuals RawData is empty");
  return { ref, visual, ...playerOnFieldLoadouts(raw) };
}

const choose = (items, rng) => items[Math.floor(rng() * items.length)];
const donorSummary = donor => ({ row: donor.row, firstName: donor.firstName, lastName: donor.lastName, team: donor.team, position: donor.position, classYear: donor.classYear, redshirtStatus: donor.redshirtStatus, jersey: donor.jersey, overall: donor.overall });

export function collectEquipmentDonors(playerRecords, visualsRecords, visualsTableId, { rosterRows = null, fcsTeamIndexes = new Set(), teamNames = new Map(), teamApparel = new Map(), playerApparel = new Map(), topPerPosition = null, excludedPlayerRows = new Set() } = {}) {
  if(topPerPosition!==null&&(!Number.isInteger(topPerPosition)||topPerPosition<1))throw Error('Donor validation count must be a positive whole number.');
  const donors = [];
  const counts=topPerPosition===null?null:new Map();
  const visit=(record, row) => {
    if (!record || record.isEmpty || excludedPlayerRows.has(row) || isPlaceholder(record) || (rosterRows && !rosterRows.has(row))) return;
    if (fcsTeamIndexes.has(Number(sf(record, "TeamIndex")))) return;
    if (!["sophomore", "junior", "senior"].includes(String(sf(record, "SchoolYear") ?? "").toLowerCase())) return;
    const position=String(sf(record,'Position')??'Unknown');
    if(counts&&(counts.get(position)??0)>=topPerPosition)return;
    try { donors.push({ record, ...playerInfo(record, row, teamNames, teamApparel, playerApparel), visuals: visualsFor(record, visualsTableId, visualsRecords) });if(counts)counts.set(position,(counts.get(position)??0)+1); }
    catch { /* Preserve the existing exclusion of unusable donor visuals. */ }
  };
  if(counts){
    // Quickstart settings only need its actual top donors. Validate in rating
    // order, falling through unusable outfits until each position is filled.
    [...playerRecords.entries()].sort(([a,first],[b,second])=>Number(sf(second,'OverallRating')??0)-Number(sf(first,'OverallRating')??0)||a-b).forEach(([row,record])=>visit(record,row));
  }else playerRecords.forEach(visit);
  return donors;
}

const donorModOptions={unlocked:'usingUnlockedMod',raw:'usingRawAccessoriesMod',eljax:'usingEquipmentTruckMod',ace:'usingAceEquipmentMod',specter:'usingSpecterMod'};
const modFacePaint=new Map();
for(const [origin,items] of Object.entries(MOD_FACE_PAINT_ITEMS))for(const asset of items){
  if(VANILLA_FACE_PAINT_OPTIONS.includes(asset))continue;
  const keys=modFacePaint.get(asset)??[];
  keys.push(donorModOptions[origin]);modFacePaint.set(asset,keys);
}
function canCopyDonorAsset(asset,options){
  if (MapperEditor.hiddenEquipmentAssignmentMessage(asset) || aceItem(asset)?.colorMatchOnly || aceItem(asset)?.assignmentIssue) return false;
  if (!options.quickstartFinishesGear && doubleSleeveColors(asset) && !isTeamOuterDoubleSleeve(asset)) return false;
  if(aceItem(asset)?.requiresAceQa&&(!options.usingAceEquipmentMod||!usesAceCatalog(options)))return false;
  if(specterItem(asset)?.specterPending)return false;
  const paint=modFacePaint.get(asset);
  if(paint)return paint.some(key=>options[key]===true);
  const origin=equipmentItem(asset,options)?.origin,required=donorModOptions[origin];
  return !required||options[required]===true;
}
function guardDonorHeadbands(loadouts, originals, position, options) {
  const corrections = [];
  for (const [index, loadout] of loadouts.entries()) {
    const elements = loadout.loadoutElements;
    const original = originals[index]?.loadoutElements ?? [];
    loadout.loadoutElements = elements.filter(element => {
      const asset = element.itemAssetName;
      const slot = slotOf(element);
      if (!/^FaceGear_Ace_(?:TeamLogoHeadband|BrandHeadband|SkullCap|TeamCap|Bandana)_/i.test(asset ?? '') || uniformItem(original, slot) === asset) return true;
      const item = equipmentItem(asset, options);
      const reason = generatedItemConflict(elements, item, [slot], position, options);
      if (!reason) return true;
      corrections.push({slot, oldItem:asset, newItem:'Not Equipped', reason});
      return false;
    });
  }
  return corrections;
}

function copySlots(targetElements, donorElements, allowedSlots = null, { preserveSlots = new Set(),mods,position,overall } = {}) {
  if (mods.usingAceEquipmentMod && mods.usingUnlockedMod) donorElements = donorElements.map(element => {
    if (slotOf(element) !== 'OuterShirt' || element.itemAssetName !== ACE_ULTRA_TIGHT_SLEEVES) return element;
    const replacement = {...element,itemAssetName:ACE_LEGACY_JERSEY_FALLBACK};
    if (replacement.itemInstanceTag === ACE_ULTRA_TIGHT_SLEEVES) replacement.itemInstanceTag = ACE_LEGACY_JERSEY_FALLBACK;
    return replacement;
  });
  // Stock playcall bands have their own QB roll. Donor kits cannot bypass it.
  const separateWaistPlaycalls = mods.automaticWaistPlaycalls !== false;
  const stockPlaycall = element => slotOf(element)==='WaistWear' && /^Waist_PlaycallSheet_/i.test(element.itemAssetName ?? '');
  const donorHasWaistPlaycall = separateWaistPlaycalls && donorElements.some(stockPlaycall);
  const retiredSlots = new Set(donorElements.filter(element=>{
    const item=aceItem(element.itemAssetName);
    const archivedHeadband = slotOf(element)==='HeadBand' && isWaistPlaycallBand(element.itemAssetName);
    return RETIRED_EQUIPMENT_ITEMS.has(element.itemAssetName)
      || (archivedHeadband && !mods.usingEquipmentTruckMod)
      || (!separateWaistPlaycalls && !mods.usingEquipmentTruckMod && stockPlaycall(element))
      || (slotOf(element)==='MouthWear'&&positionGroup(position)==='OL'&&isHangingMouthpiece(element.itemAssetName))
      || specterItem(element.itemAssetName)?.curry
      || specterItem(element.itemAssetName)?.manualOnly
      || /^GearSpats_AEA_|^Gear_JerseyStyle_Ace(?:PeekUntucked|Roll54)$/i.test(element.itemAssetName??'')
      || (item&&['shortElbowSupport','nikeProCombatShort'].includes(item.poolCategory)&&!['OL','DT','EDGE','DL','LEDGE','REDGE'].includes(positionGroup(position)))
      || !canCopyDonorAsset(element.itemAssetName,mods)
      || !elbowTeeAllowed(element.itemAssetName,position)
      || !premiumJewelryAllowed(element.itemAssetName,overall)
      || (element.itemAssetName===ACE_MID_LENGTH_CUTOFF&&!isMidLengthCutoffPosition(position))
      || (item&&(item.tattoo&&!item.verifiedPlacement||!item.slots.includes(slotOf(element))));
  }).flatMap(element=>slotOf(element)==='WaistWear'?['WaistWear','WaistWearOverride']:slotOf(element)==='HeadWear'?['HeadWear','FaceMask']:[slotOf(element)]));
  const protectedSocks=targetElements.some(element=>slotOf(element)==='InnerSocks'&&aceItem(element.itemAssetName)?.tattoo==='leg');
  const donorHasPants = donorElements.some(element => slotOf(element) === "OuterPants");
  const donorHasStrings=mods.usingAceEquipmentMod&&donorElements.some(element=>slotOf(element)==='WaistWear'&&isAcePantsStrings(element.itemAssetName));
  const donorHasInvalidMouthpiece = donorElements.some(element => slotOf(element) === "MouthWear" && isInvalidMouthpieceAsset(element.itemAssetName));
  const mustPreserve = slot => retiredSlots.has(slot) || preserveSlots.has(slot) || (slot==='InnerSocks'&&protectedSocks) || PROTECTED_BRAND_SLOTS.has(slot) || PERSONAL_SLOTS.has(slot) || (slot === "OuterPants" && !donorHasPants) || (slot === "MouthWear" && donorHasInvalidMouthpiece);
  const preserved = targetElements.filter(element => mustPreserve(slotOf(element)));
  const copied = donorElements.filter(element => {
    const slot = slotOf(element);
    return !(separateWaistPlaycalls && stockPlaycall(element)) &&
      !mustPreserve(slot) && (!allowedSlots || allowedSlots.has(slot)) &&
      !(slot==='WaistWearOverride'&&(donorHasStrings||donorHasWaistPlaycall));
  }).map(element => structuredClone(element));
  if (!allowedSlots) return [...copied, ...preserved.map(element => structuredClone(element))];
  const allowed = allowedSlots;
  return [...targetElements.filter(element => !allowed.has(slotOf(element)) || mustPreserve(slotOf(element))).map(element => structuredClone(element)), ...copied];
}

function shuffle(items, rng) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const swap = Math.floor(rng() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

export function patchFreshmanEquipment(playerRecords, visualsRecords, visualsTableId, options = {}) {
  const coordinateColors=options.deferAccessoryColors?null:createAccessoryColorCoordinator(options);
  const { teamNames = new Map(), teamApparel = new Map(), donorPlayerRecords = playerRecords, donorVisualRecords = visualsRecords, donorVisualsTableId = visualsTableId, donorTeamNames = teamNames, donorTeamApparel = teamApparel, recipientRosterRows = null, donorRosterRows = null, fcsTeamIndexes = new Set(), excludedRecipientTeamIndexes = new Set(), eligiblePlayer = () => true, top = 30, mixedChance = 0.30, crossMixedChance = 0.10, forceCrossPosition = false, usingUnlockedMod = false, noDripProfile = false, protectOriginalEaPlayers = originalEaProtectionEnabled(options), unlockedItemChance = 0.10, seed = 1, apply = false } = options;
  const sourceOverrides=donorSources.normalize(options.donorSources);
  const disableCrossPosition = options.disableCrossPosition === true;
  const crossDonorGroups = options.crossDonorGroups ? normalizeCrossDonorGroups(options.crossDonorGroups) : null;
  if (disableCrossPosition && forceCrossPosition) throw new Error("Disable cross-position mixing and forced mixing cannot both be enabled.");
  const selectedRows = options.donorRows === undefined ? null : new Set(options.donorRows);
  const playerApparel = options.playerApparel ?? new Map(), donorPlayerApparel = options.donorPlayerApparel ?? (donorPlayerRecords === playerRecords ? playerApparel : new Map());
  if (selectedRows && (!selectedRows.size || [...selectedRows].some(row => !Number.isInteger(row) || row < 0))) throw new Error("Select at least one eligible donor player.");
  const donorLimit = selectedRows ? Infinity : top;
  const rng = mulberry32(seed);
  const helmetRng = mulberry32((seed ^ 0x46414345)>>>0);
  // A jersey roll must not change the donor or accessory rolls.
  const lowestJerseyRng = mulberry32((seed ^ 0x4c4f5752)>>>0);
  const donorsByPosition = new Map();
  const skipped = [];
  const referenceCounts = new Map();
  for (const [row, record] of playerRecords.entries()) {
    if (!record || record.isEmpty) continue;
    if (recipientRosterRows && !recipientRosterRows.has(row)) continue;
    const ref = parseRef(sf(record, "CharacterVisuals"));
    if (ref?.tableId === visualsTableId) referenceCounts.set(ref.row, (referenceCounts.get(ref.row) ?? 0) + 1);
  }

  const availableDonors = (options.preparedDonors ?? collectEquipmentDonors(donorPlayerRecords, donorVisualRecords, donorVisualsTableId, { rosterRows: donorRosterRows, fcsTeamIndexes: options.donorFcsTeamIndexes ?? fcsTeamIndexes, teamNames: donorTeamNames, teamApparel: donorTeamApparel, playerApparel: donorPlayerApparel,excludedPlayerRows:options.excludedDonorPlayerRows })).filter(donor=>!options.excludedDonorPlayerRows?.has(donor.row));
  if (selectedRows && [...selectedRows].some(row => !availableDonors.some(donor => donor.row === row))) throw new Error("A selected donor is no longer eligible in this save. Choose donors again.");
  for (const donor of availableDonors) {
    if (selectedRows && !selectedRows.has(donor.row)) continue;
    const list = donorsByPosition.get(donor.position) ?? [];
    list.push(donor); donorsByPosition.set(donor.position, list);
  }
  for (const list of donorsByPosition.values()) list.sort((a, b) => b.overall - a.overall || a.row - b.row);
  const facePaintPool = buildFacePaintPool([], options);
  const donorMods={...options,usingUnlockedMod};
  const donorAssetAllowed=asset=>canCopyDonorAsset(asset,donorMods);
  const outfitCleats = createCleatOutfitter(donorMods);
  const cleatUsageFor = projectedCleatUsage(playerRecords,visualsRecords,visualsTableId,{
    ...donorMods,cleatRosterRows:options.cleatRosterRows ?? recipientRosterRows
  });
  let neededSources=null;
  if(Object.keys(sourceOverrides).length){
    neededSources=new Set();
    playerRecords.forEach((record,row)=>{
      if(!record||record.isEmpty||(protectOriginalEaPlayers&&isOriginalEaPlayer(record))||!eligiblePlayer(record)||(recipientRosterRows&&!recipientRosterRows.has(row))||excludedRecipientTeamIndexes.has(Number(sf(record,'TeamIndex'))))return;
      const position=String(sf(record,'Position')),rule=sourceOverrides[donorSources.groupFor(position)];
      const sources=rule?donorSources.expand(rule):[...(disableCrossPosition?[position]:getBaseDonorPositions(position)),...(disableCrossPosition?[]:getCrossDonorPositions(position,crossDonorGroups))];
      for(const source of sources)neededSources.add(source);
    });
  }
  const protectedDonorRecords = donorPlayerRecords === playerRecords && !options.randomizeDonors
    ? new Set([...donorsByPosition.values()].flatMap(list => list.slice(0, donorLimit).filter(donor=>!neededSources||neededSources.has(donor.position)).map(donor => donor.record)))
    : new Set();

  const changes = [];
  let sleeveCompatibilityCorrections = 0;
  playerRecords.forEach((record, row) => {
    toolProgressCount(row + 1, playerRecords.length, 'Randomizing player equipment…');
    if (!record || record.isEmpty || (protectOriginalEaPlayers && isOriginalEaPlayer(record)) || !eligiblePlayer(record)) return;
    if (recipientRosterRows && !recipientRosterRows.has(row)) return;
    const teamIndex = Number(sf(record, "TeamIndex"));
    const isFcs = fcsTeamIndexes.has(teamIndex);
    if (excludedRecipientTeamIndexes.has(teamIndex)) return;
    const target = playerInfo(record, row, teamNames, teamApparel, playerApparel);
    if (isPlaceholder(record)) { skipped.push({ ...target, isFcs, reason: "placeholder row" }); return; }
    if (protectedDonorRecords.has(record)) { skipped.push({ ...target, isFcs, reason: selectedRows ? "selected donor pool; original equipment preserved" : `top-${top} donor pool; original equipment preserved` }); return; }
    let targetVisuals;
    try { targetVisuals = visualsFor(record, visualsTableId, visualsRecords); }
    catch (error) { skipped.push({ ...target, isFcs, reason: error.message }); return; }
    if (referenceCounts.get(targetVisuals.ref.row) !== 1) { skipped.push({ ...target, isFcs, reason: "CharacterVisuals row is shared; skipped to protect other players" }); return; }
    const originalLoadouts = structuredClone(targetVisuals.loadouts);
    const candidatesFor = positions => positions.flatMap(position => (donorsByPosition.get(position) ?? []).slice(0, donorLimit))
      .filter(donor => donor.record !== record && donor.visuals.loadouts.length === targetVisuals.loadouts.length);
    const receiver=donorSources.groupFor(target.position),explicit=sourceOverrides[receiver];
    const samePositions=explicit?donorSources.expand(explicit.filter(group=>group===receiver)):null;
    const crossPositions = explicit ? donorSources.expand(explicit.filter(group=>group!==receiver)) : disableCrossPosition ? [] : getCrossDonorPositions(target.position, crossDonorGroups);
    const crossCandidates = candidatesFor(crossPositions);
    const baseCandidates = candidatesFor(explicit?samePositions:disableCrossPosition ? [target.position] : getBaseDonorPositions(target.position));
    const forceSources=forceCrossPosition || Boolean(explicit&&!baseCandidates.length&&crossCandidates.length);
    if (!baseCandidates.length && !(forceSources && crossCandidates.length)) { skipped.push({ ...target, isFcs, reason: "no compatible upperclassman donor in position pool" }); return; }
    const ownPositionCandidates = explicit?baseCandidates:candidatesFor([target.position]);
    const crossEligible = crossPositions.length > 0 && crossCandidates.length > 0 && (forceSources || ownPositionCandidates.length > 0);
    const equipmentMode = forceSources && crossEligible ? "cross" : rollEquipmentMode(rng, crossEligible, mixedChance, crossMixedChance);
    const crossPositionMixed = equipmentMode === "cross";
    const mixed = equipmentMode !== "full";
    const donorUses = [];
    const usedDonors = [];
    if (mixed) {
      let groupDonors;
      if (crossPositionMixed) {
        groupDonors = forceSources
          ? [...SLOT_GROUPS].map(() => choose(crossCandidates, rng))
          : shuffle([choose(ownPositionCandidates, rng), choose(crossCandidates, rng), choose([...baseCandidates, ...crossCandidates], rng)], rng);
      } else groupDonors = [...SLOT_GROUPS].map(() => choose(baseCandidates, rng));
      let groupIndex = 0;
      for (const [group, slots] of SLOT_GROUPS) {
        const donor = groupDonors[groupIndex++];
        usedDonors.push(donor);
        donorUses.push({ group, donor: donorSummary(donor) });
        const preserveSlots = donor.bodyType === target.bodyType ? new Set() : BODY_DEPENDENT_SLOTS;
        targetVisuals.loadouts.forEach((loadout, index) => { loadout.loadoutElements = copySlots(loadout.loadoutElements, donor.visuals.loadouts[index].loadoutElements, slots, { preserveSlots,mods:donorMods,position:target.position,overall:target.overall }); });
      }
    } else {
      const donor = choose(baseCandidates, rng);
      usedDonors.push(donor);
      donorUses.push({ group: "full kit", donor: donorSummary(donor) });
      const preserveSlots = donor.bodyType === target.bodyType ? new Set() : BODY_DEPENDENT_SLOTS;
      targetVisuals.loadouts.forEach((loadout, index) => { loadout.loadoutElements = copySlots(loadout.loadoutElements, donor.visuals.loadouts[index].loadoutElements, null, { preserveSlots,mods:donorMods,position:target.position,overall:target.overall }); });
    }
    const donorOnly=options.donorOnlyPositions?.includes(target.position)===true;
    const headbandCorrections = usingUnlockedMod && options.usingAceEquipmentMod
      ? guardDonorHeadbands(targetVisuals.loadouts, originalLoadouts, target.position, donorMods) : [];

    const brandCandidates = forceSources && crossEligible ? crossCandidates : crossPositionMixed ? [...baseCandidates, ...crossCandidates] : baseCandidates;
    const branded = assignCompatibleBrandEquipment(targetVisuals.loadouts, target, brandCandidates, usedDonors, rng,donorAssetAllowed);
    const cleatRandom = mulberry32((seed ^ 0x434c4541 ^ row) >>> 0);
    const cleatUsage = cleatUsageFor(row,record,targetVisuals.ref.row);
    const preferredCleatDonors = [...usedDonors].reverse();
    const footwear = outfitCleats(targetVisuals.loadouts,target,brandCandidates,preferredCleatDonors,cleatRandom,cleatUsage);
    branded.audits.push(...footwear.audits);
    for (const donor of footwear.donors) branded.donorUses.push({group:'brand-compatible cleats',donor});
    donorUses.push(...branded.donorUses.map(use => ({ group: use.group, donor: donorSummary(use.donor) })));
    const compatibilityOptions = {usingUnlockedMod,usingRawAccessoriesMod:options.usingRawAccessoriesMod===true,usingAceEquipmentMod:options.usingAceEquipmentMod===true,deferCutoffTowels:options.clearCutoffTowels===true};
    targetVisuals.loadouts.forEach(loadout => {
      sleeveCompatibilityCorrections += donorOnly?enforceArmSleeveCompatibility(loadout.loadoutElements,compatibilityOptions).length:finalizeEquipment(loadout.loadoutElements, rng, facePaintPool, target.position, usingUnlockedMod,compatibilityOptions).length;
    });
    const kickerJerseyPool = donorOnly && options.quickstartFinishesGear && usingUnlockedMod && target.position === 'K';
    const generated = kickerJerseyPool || !donorOnly && (options.usingVanillaPool || usingUnlockedMod || options.usingRawAccessoriesMod || options.usingEquipmentTruckMod || options.usingAceEquipmentMod || options.usingSpecterMod)
      ? createGeneratedEquipmentState(targetVisuals.loadouts) : null;
    const lowestFits=[];
    const lowestOptions=options.usingAceEquipmentMod?{...options,preferLowestCompressionTee:preferLowestCompressionTee(seed,target.row)}:options;
    const alternate=usingUnlockedMod&&!options.usingAceEquipmentMod?{rng:mulberry32(seed^0x484f4f44^target.row)}:undefined;
    const waistRng=target.position==='QB'&&options.usingVanillaPool&&options.automaticWaistPlaycalls!==false?mulberry32((seed^0x57414953^target.row)>>>0):rng;
    const pools=donorOnly?{}:applyModdedRandomizerEquipment(targetVisuals.loadouts,target,rng,unlockedItemChance,generated,
      {...lowestOptions,cleatRandom,cleatUsage},lowestJerseyRng,lowestFits,alternate,waistRng);
    if(kickerJerseyPool){
      pools.unlocked=[];
      generated.options=lowestOptions;
      rollLowestJerseys(targetVisuals.loadouts,target,unlockedItemChance,generated,lowestOptions,lowestJerseyRng,lowestFits,pools,alternate);
    }
    let vanillaChanges=pools.vanilla??[],unlockedChanges=pools.unlocked??[],rawChanges=pools.raw??[],equipmentTruckChanges=pools.eljax??[],aceChanges=pools.ace??[];
    const noDrip = (!donorOnly||options.allowDonorOnlyNoDrip===true)&&noDripProfile && rng() < noDripChanceForPosition(target.position, options.noDripPercentages);
    const noDripChanges = noDrip ? applyNoDripEquipment(targetVisuals.loadouts, target.position).changes : [];
    const brandCorrections = guardBrandEquipment(targetVisuals.loadouts, target, originalLoadouts,{plannedCleats:true});

    targetVisuals.loadouts.forEach(loadout => { sleeveCompatibilityCorrections += enforceArmSleeveCompatibility(loadout.loadoutElements, compatibilityOptions).length; });
    const generatedCorrections = [...headbandCorrections, ...enforceGeneratedEquipmentCompatibility(targetVisuals.loadouts, generated, target.position)];
    for(const [index,loadout] of targetVisuals.loadouts.entries()){
      const elements=loadout.loadoutElements,helmet=elements.find(element=>slotOf(element)==='HeadWear')?.itemAssetName;
      const mask=elements.find(element=>slotOf(element)==='FaceMask')?.itemAssetName;
      const cagePositionFit=facemaskPositionAllowed(mask,[target.position]);
      const newRare=isRareFacemask(mask)&&mask!==uniformItem(originalLoadouts[index]?.loadoutElements??[],'FaceMask');
      if (helmetModel(helmet) && (conflictingFacemask(mask,helmet)||!cagePositionFit||newRare)) {
        const replacement=rollCompatibleFacemask(helmet,target.position,helmetRng);
        if (replacement!==mask) {
          setSlot(elements,'FaceMask',replacement);
          generatedCorrections.push({slot:'FaceMask',oldItem:mask,newItem:replacement,
            reason:!cagePositionFit?'Cage masks are limited to offensive linemen':newRare?'This facemask style is rare':'Facemask must match the helmet family'});
        }
      }
      const visor=fitAxiomVisor(elements);
      if (visor) generatedCorrections.push(visor);
    }
    enforceRandomizerPositionRestrictions(targetVisuals.loadouts, target.position, sf(record,'PLYR_HANDEDNESS'));
    if(usingUnlockedMod)targetVisuals.loadouts.forEach(({loadoutElements:elements},index)=>{
      const jersey=uniformItem(elements,'OuterShirt');
      const original=originalLoadouts[index]?.loadoutElements??[];
      if(!LOWEST_JERSEYS.has(jersey)||lowestFits.some(fit=>fit.index===index&&fit.jersey===jersey))return;
      const oldJersey=uniformItem(original,'OuterShirt'), shirt=uniformItem(elements,'InnerShirt');
      if(oldJersey===jersey){
        if(jersey===LOWEST_UNTUCKED&&isSleevelessHoodie(shirt)&&!isSleevelessHoodie(uniformItem(original,'InnerShirt')))
          restoreUniformSlots(elements,original,['InnerShirt']);
        return;
      }
      const fit=lowestJerseyFit(elements,jersey,lowestOptions);
      if(!fit || isSleevelessHoodie(fit.shirt)&&(jersey===LOWEST_UNTUCKED||!options.usingAceEquipmentMod)){
        restoreUniformSlots(elements,original,['OuterShirt','InnerShirt']);
        return;
      }
      putLowestUndershirt(elements,fit);
      lowestFits.push({index,jersey,bare:fit.bare,addedCompressionTee:fit.addedCompressionTee});
    });
    sleeveCompatibilityCorrections += generatedCorrections.length;
    const colorAudit={vanillaChanges,unlockedChanges,rawChanges,equipmentTruckChanges,aceChanges};
    const accessoryColors=coordinateColors?.(targetVisuals.loadouts,colorAudit);
    if (!options.quickstartFinishesGear) matchWornBalaclavas(targetVisuals.loadouts, options);
    ({vanillaChanges,unlockedChanges,rawChanges,equipmentTruckChanges,aceChanges}=colorAudit);
    unlockedChanges = finalGeneratedChanges(targetVisuals.loadouts, unlockedChanges, generated?.options);
    rawChanges = finalGeneratedChanges(targetVisuals.loadouts, rawChanges, generated?.options);
    equipmentTruckChanges = finalGeneratedChanges(targetVisuals.loadouts, equipmentTruckChanges, generated?.options);
    aceChanges = finalGeneratedChanges(targetVisuals.loadouts, aceChanges, generated?.options);
    vanillaChanges = finalGeneratedChanges(targetVisuals.loadouts, vanillaChanges, generated?.options);
    const facePaint = targetVisuals.loadouts.map((loadout,index)=>{
      const asset=loadout.loadoutElements.find(element=>slotOf(element)==='FacePaint')?.itemAssetName;
      const origin=Object.entries({vanilla:vanillaChanges,unlocked:unlockedChanges,raw:rawChanges,eljax:equipmentTruckChanges,ace:aceChanges}).find(([,changes])=>changes.some(change=>change.slots.includes('FacePaint')&&change.newItem===asset))?.[0];
      return {loadout:index,asset,source:origin?({vanilla:'CFB 27 Equipment Pool',unlocked:'Unlocked Equipment Pool',raw:'RAW Accessories Equipment Pool',eljax:'Equipment Truck Pool',ace:'Ace Equipment Additions'})[origin]:'Copied from donor',...(origin?{origin}:{})};
    });
    const newRawData = JSON.stringify(targetVisuals.parsed);
    cleatUsage.update(targetVisuals.loadouts);
    branded.audits = branded.audits.filter(audit => audit.loadout === undefined || uniformItem(
      targetVisuals.loadouts[audit.loadout].loadoutElements,audit.slot) === audit.newItem);
    if (apply) targetVisuals.visual.RawData = newRawData;
    changes.push({ fallbackNotes: [...(!explicit&&!ownPositionCandidates.length ? ["Used position-family donors because no eligible same-position donor was available."] : []), ...(crossPositions.length && !crossEligible ? [explicit?"Other selected sources unavailable; used allowed own-position donors.":"Cross-position sources unavailable; used the normal donor pool."] : []), ...(usedDonors.some(donor => donor.bodyType !== target.bodyType) ? ["Kept body-dependent gear where donor and receiver builds differ."] : [])], target, donor: donorUses[0].donor, donorUses, mixed, crossPositionMixed, isFcs, visualsRow: targetVisuals.ref.row, newRawData, ...(accessoryColors?.color||accessoryColors?.sleeveNotes?.length?{accessoryColors}:{}), brandAssignments: branded.audits, brandCorrections, facePaint, ...(generatedCorrections.length ? { generatedCorrections } : {}), ...(options.usingVanillaPool ? { vanillaChanges } : {}), ...(usingUnlockedMod ? { unlockedChanges } : {}), ...(options.usingRawAccessoriesMod ? { rawChanges } : {}), ...(options.usingEquipmentTruckMod ? { equipmentTruckChanges } : {}), ...(options.usingAceEquipmentMod ? {aceChanges} : {}), ...(options.usingSpecterMod ? {specterChanges:finalGeneratedChanges(targetVisuals.loadouts,pools.specter??[],generated?.options)} : {}), ...(noDripProfile ? { noDrip, noDripChanges } : {}) });
    if (lowestFits.length) changes.at(-1).lowestFits = lowestFits;
    if(alternate?.request||alternate?.spare)changes.at(-1).lowestAlternate={request:alternate.request,spare:alternate.spare};
    if(alternate&&(lowestFits.length||alternate.request||alternate.spare)
      &&originalLoadouts.some(({loadoutElements})=>LOWEST_JERSEYS.has(uniformItem(loadoutElements,'OuterShirt'))))changes.at(-1).previouslyWoreLowest=true;
  });
  if(!options.deferLowestMidriff) {
    if(usingUnlockedMod&&!options.usingAceEquipmentMod){
      const plan=makeLowestHoodiePlan(changes,change=>change.newRawData,options,mulberry32(seed^0x484f4f44));
      for(const promotion of [...plan.regular.values(),...Array.from(plan.hoodies.values()).slice(0,lowestHoodieAllowance(plan.covered.size))]){
        applyLowestPromotion(promotion);
        promotion.change.newRawData=promotion.raw;
        if(apply)visualsRecords[promotion.change.visualsRow].RawData=promotion.raw;
      }
    }
    const byRow = new Map(changes.filter(change=>change.lowestFits).map(change=>[change.visualsRow,change]));
    allowRareMidriffs(randomizerLowestEntries(changes), {
      read:row=>byRow.get(row).newRawData,
      write:(row,raw)=>{byRow.get(row).newRawData=raw;if(apply)visualsRecords[row].RawData=raw;},
      rng:mulberry32((seed^0x4d494452)>>>0), usingAceEquipmentMod:options.usingAceEquipmentMod
    });
  }
  return { changes, skipped, facePaintPools: facePaintPool.diagnostics, brandCorrections: changes.reduce((sum, change) => sum + change.brandCorrections.length, 0), fcsChanged: changes.filter(change => change.isFcs).length, donorPositions: donorsByPosition.size, sleeveCompatibilityCorrections, ...(options.usingVanillaPool ? { vanillaPlayersChanged: changes.filter(change => change.vanillaChanges.length).length } : {}), ...(usingUnlockedMod ? { unlockedPlayersChanged: changes.filter(change => change.unlockedChanges.length).length } : {}), ...(options.usingRawAccessoriesMod ? { rawPlayersChanged: changes.filter(change => change.rawChanges.length).length } : {}), ...(options.usingEquipmentTruckMod ? { equipmentTruckPlayersChanged: changes.filter(change => change.equipmentTruckChanges.length).length } : {}), ...(noDripProfile ? { noDripPlayers: changes.filter(change => change.noDrip).length } : {}) };
}

export function randomizerLowestEntries(changes) {
  return changes.filter(change=>change.lowestFits).map(change=>({
    row:change.visualsRow, bodyType:change.target.bodyType, fits:change.lowestFits
  }));
}
