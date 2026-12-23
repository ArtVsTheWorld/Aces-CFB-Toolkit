import { POSITION_GROUPS, positionGroup } from "../../../../shared/positionGroups.js";
import { EQUIPMENT_ITEMS, equipmentItem } from "../catalog.js";
import { SPECTER_ITEMS } from '../specterInventory.js';

// Exact player ItemInfo families. F7 Pro and Zero 2 Trench share broad tags
// with other variants, so their mask subsets must be resolved explicitly.
const definitions = [
  ["GearHelmet_Speed_Flex", "Riddell Speedflex Facemasks"],
  ["GearHelmet_Axiom", "Riddell Axiom Facemasks"],
  ["GearHelmet_SchuttF7", "Schutt Facemasks", /^GearFaceMask_F7(?!Pro)/],
  ["GearHelmet_SchuttF7Pro", "Schutt Facemasks", /^GearFaceMask_F7Pro/],
  ["GearHelmet_LightGladiator", "LightGladiatorFacemasks"],
  ["GearHelmet_VicisZero1", "Vicis Zero1 Facemasks"],
  ["GearHelmet_VicisZero2", "Vicis Zero2 Facemasks", /^(?!.*Trench)/],
  ["GearHelmet_VicisZero2Trench", "Vicis Zero2 Facemasks", /Trench/],
  ["GearHelmet_Revolution", "Riddell Revo Facemasks"],
  ["GearHelmet_RevolutionSpeed", "Riddell Speed Facemasks"],
  ["GearHelmet_AirXP", "AirXP"],
  ["GearHelmet_Schutt", "AirXP"],
  ["GearHelmet_Standard", "AirXP"],
  ["GearHelmet_RiddellTK", "Vintage Facemasks"]
];

// Keep the old BASICSTART additions available for migrating saved pool choices.
const observedFacemasks = {
  GearHelmet_Axiom: [
    "GearFaceMask_SpeedflexRobotJagged",
    "GearFaceMask_VicisZero2BAR"
  ],
  GearHelmet_SchuttF7: [
    "GearFaceMask_F7ProRobot",
    "GearFaceMask_Speedflex2Bar_WR",
    "GearFaceMask_SpeedflexRobot",
    "GearFaceMask_SpeedflexRobotJagged",
    "GearFaceMask_VengeanceKicker"
  ],
  GearHelmet_SchuttF7Pro: [
    "GearFaceMask_F72Bar",
    "GearFaceMask_F7FullCage",
    "GearFaceMask_F7JRCross",
    "GearFaceMask_F7Kicker",
    "GearFaceMask_F7Robot",
    "GearFaceMask_F7RobotJagged",
    "GearFaceMask_F7RobotJagged2"
  ],
  GearHelmet_Speed_Flex: [
    "GearFaceMask_3BarRB",
    "GearFaceMask_Axiom3BarLBJagged",
    "GearFaceMask_F7RobotJagged",
    "GearFaceMask_Revospeed2BarWR"
  ],
  GearHelmet_VicisZero2Trench: [
    "GearFaceMask_VicisZero1Robot",
    "GearFaceMask_VicisZero2_RobotJagged",
    "GearFaceMask_VicisZero23BARLB",
    "GearFaceMask_VicisZero2BAR",
    "GearFaceMask_VicisZero2Robot",
    "GearFaceMask_VicisZero2RobotRB"
  ]
};
// Only the exact stock observations within the same equipment families apply.
const sharedFacemaskFamilies = [
  ['GearHelmet_SchuttF7', 'GearHelmet_SchuttF7Pro'],
  ['GearHelmet_VicisZero2', 'GearHelmet_VicisZero2Trench']
];
const barlessAxiomMasks = new Set([
  "GearFaceMask_Axiom2barsingle",
  "GearFaceMask_Axiom3BarJagged",
  "GearFaceMask_Axiom3BarLBJagged",
  "GearFaceMask_Axiom3BarLBSingle",
  "GearFaceMask_Axiom3BarSingle",
  "GearFaceMask_AxiomCage",
  "GearFaceMask_AxiomVenom"
]);
export const isBarlessAxiomMask = mask => barlessAxiomMasks.has(mask);
export const OAKLEY_CLEAR_VISOR = 'GearVisor_visorOakley_clear';
export const AXIOM_VISOR_REASON = 'An Axiom facemask without a top bar requires a clear Oakley visor.';
export const requiresAxiomVisor = (helmet,mask) => isBarlessAxiomMask(mask) &&
  (helmet === 'GearHelmet_Axiom' || helmetModel(helmet)?.baseHelmet === 'GearHelmet_Axiom');

export function fitAxiomVisor(elements) {
  const helmet=elements.find(element=>element.slotType==='HeadWear')?.itemAssetName;
  const mask=elements.find(element=>element.slotType==='FaceMask' || !element.slotType && /^GearFaceMask_/i.test(element.itemAssetName))?.itemAssetName;
  if (!requiresAxiomVisor(helmet,mask)) return null;
  const index=elements.findIndex(element=>element.slotType==='Visor');
  const oldItem=elements[index]?.itemAssetName ?? 'GearVisor_None';
  if (oldItem===OAKLEY_CLEAR_VISOR) return null;
  const visor={slotType:'Visor',itemAssetName:OAKLEY_CLEAR_VISOR};
  if (index<0) elements.push(visor); else elements[index]=visor;
  return {slot:'Visor',oldItem,newItem:OAKLEY_CLEAR_VISOR,reason:AXIOM_VISOR_REASON};
}
// The Axiom menu art shows these dense cage designs under names without "Cage".
const axiomCageStyles = new Set(["GearFaceMask_AxiomGrid","GearFaceMask_AxiomSnowflake","GearFaceMask_AxiomSpyder","GearFaceMask_AxiomWeb"]);
const cageMasks = new Set(EQUIPMENT_ITEMS.filter(item=>item.category==='Facemask'
  && (/cage/i.test(item.displayName)||axiomCageStyles.has(item.itemName))).map(item=>item.itemName));
export const isCageFacemask = mask => cageMasks.has(mask);
export const facemaskPositionAllowed = (mask,positions) => !isCageFacemask(mask)||positions.every(position=>positionGroup(position)==='OL');
const rareMaskChance=.01;
export function chooseFacemaskWithRareStyles(pool,rng,chooseRegular) {
  let roll=rng(), available=1;
  const rareGroups=[pool.filter(isBarlessAxiomMask),pool.filter(mask=>isCageFacemask(mask)&&!isBarlessAxiomMask(mask))];
  for (const styles of rareGroups) {
    if (!styles.length) continue;
    if (roll<rareMaskChance) return styles[Math.min(styles.length-1,Math.floor(roll/rareMaskChance*styles.length))];
    roll-=rareMaskChance;
    available-=rareMaskChance;
  }
  return chooseRegular(roll/available);
}
export const isRareFacemask = mask => isCageFacemask(mask) || isBarlessAxiomMask(mask);
const nativeMasks = new Map(definitions.map(([id, tag, pattern]) => [id, EQUIPMENT_ITEMS
  .filter(mask => mask.category === 'Facemask' && mask.tags.includes(tag) && (!pattern || pattern.test(mask.itemName)))
  .map(mask => mask.itemName)]));
const nativeSiblings = id => sharedFacemaskFamilies.find(family => family.includes(id)) ?? [];
const defaultRollMasks = new Map();
export const HELMET_POSITIONS = POSITION_GROUPS;
export const helmetPosition = positionGroup;
export const HELMET_MODELS = Object.freeze(definitions.map(([id]) => {
  const item = equipmentItem(id);
  const familyMasks = nativeMasks.get(id);
  if (!item || !familyMasks.length) throw new Error(`Incomplete helmet catalog: ${id}`);
  const accepted = (observedFacemasks[id] ?? []).filter(mask => nativeSiblings(id).some(sibling => nativeMasks.get(sibling)?.includes(mask)));
  const rollMasks = [...new Set([...familyMasks.filter(mask => equipmentItem(mask).defaultSelected !== false || isBarlessAxiomMask(mask)), ...accepted])];
  const regularMasks = rollMasks.filter(mask => !/Kicker|Trench/i.test(mask));
  defaultRollMasks.set(id, rollMasks);
  const masks = [...new Set([...familyMasks, ...accepted])];
  return Object.freeze({ id, label: item.displayName, masks: Object.freeze(masks), guardianCap: item.tags.includes("GuardianCap"), hangingMouthpiece: item.tags.includes("HangingMouthpiece"),
    positions: HELMET_POSITIONS, observedMasks: Object.freeze(accepted), defaultMasks: Object.freeze([...new Set([...(regularMasks.length ? regularMasks : familyMasks), ...accepted])]) });
}));
const byId = new Map(HELMET_MODELS.map(model => [model.id, model]));
const specterModels = Object.freeze(SPECTER_ITEMS.filter(item => item.baseHelmet).map(item => {
  const base = byId.get(item.baseHelmet);
  defaultRollMasks.set(item.itemName, defaultRollMasks.get(base.id));
  return Object.freeze({...base,id:item.itemName,label:item.displayName,baseHelmet:item.baseHelmet,requiresSpecter:true,manualOnly:item.manualOnly,specterPending:Boolean(item.specterPending)});
}));
for (const model of specterModels) byId.set(model.id, model);
export const helmetModelsFor = (usingSpecterMod = false) => usingSpecterMod
  ? [...HELMET_MODELS, ...specterModels.filter(model => !model.manualOnly&&!model.specterPending)] : HELMET_MODELS;
export const helmetModel = id => byId.get(id);
export const helmetAllowed = (id, position) => Boolean(byId.get(id)?.positions.includes(helmetPosition(position)));
export function helmetAllowedInMix(configuration, id, position) {
  const key = helmetPosition(position);
  return helmetAllowed(id, key) && (configuration.positions[key] ?? configuration.global)[id] > 0;
}
export const facemaskFitsHelmet = (mask, helmet) => Boolean(byId.get(helmet)?.masks.includes(mask));
export const conflictingFacemask = (mask, helmet) => Boolean(byId.has(helmet) && equipmentItem(mask)?.category === 'Facemask' && !facemaskFitsHelmet(mask, helmet));
export const DEFAULT_HELMET_WEIGHTS = Object.freeze(Object.fromEntries(HELMET_MODELS.map(model => [model.id, ({ GearHelmet_Speed_Flex: 70, GearHelmet_Axiom: 10, GearHelmet_SchuttF7: 10, GearHelmet_SchuttF7Pro: 10 })[model.id] ?? 0])));

function normalizeWeights(input, label, usingSpecterMod) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error(`${label}: enter helmet percentages totaling 100%.`);
  for (const id of Object.keys(input)) if (!byId.has(id)) throw new Error(`${label}: unknown helmet model ${id}.`);
  const values = Object.entries(input).map(([id,weight])=>[byId.get(id),Number(weight)]);
  if (values.some(([,value]) => !Number.isInteger(value) || value < 0 || value > 100)) throw new Error(`${label}: helmet percentages must be whole numbers from 0 to 100.`);
  if (values.reduce((sum, [, value]) => sum + value, 0) !== 100) throw new Error(`${label}: helmet percentages must total 100%.`);
  if (values.some(([model,value]) => model.specterPending && value>0)) throw Error('This Specter helmet still needs an in-game check.');
  const weights = Object.fromEntries(helmetModelsFor(usingSpecterMod).map(model => [model.id,0]));
  for (const [model,value] of values) if(value) weights[!usingSpecterMod && model.requiresSpecter ? model.baseHelmet : model.id]+=value;
  return weights;
}
export function normalizeHelmetDistribution(input, usingSpecterMod = false) {
  if (input === undefined || input === null || input.mode === "default") return null; // Preserve old presets and their exact legacy draws.
  if (input.mode !== "custom") throw new Error("Choose Default or Custom helmet distribution.");
  const global = normalizeWeights(input.global, "Default mix", usingSpecterMod), positions = {}, grouped = {};
  if (input.positions !== undefined && (!input.positions || typeof input.positions !== "object" || Array.isArray(input.positions))) throw new Error("Invalid helmet position settings.");
  for (const [position, values] of Object.entries(input.positions ?? {})) {
    const key = helmetPosition(position);
    if (!HELMET_POSITIONS.includes(key)) throw new Error(`Unknown helmet position group ${position}.`);
    const weights = normalizeWeights(values, `${key} mix`, usingSpecterMod);
    (grouped[key] ??= []).push({ position, weights });
  }
  for (const [key, entries] of Object.entries(grouped)) {
    const explicit = entries.find(entry => entry.position === key);
    if (explicit) { positions[key] = explicit.weights; continue; }
    const ids = Object.keys(global), scaled = ids.map(id => entries.reduce((sum, entry) => sum + entry.weights[id], 0) / entries.length), whole = scaled.map(Math.floor);
    const order = scaled.map((value, index) => ({ index, remainder: value - whole[index] })).sort((a, b) => b.remainder - a.remainder || a.index - b.index);
    for (let n = 0, remaining = 100 - whole.reduce((sum, value) => sum + value, 0); n < remaining; n++) whole[order[n].index]++;
    positions[key] = Object.fromEntries(ids.map((id, index) => [id, whole[index]]));
  }
  return { mode: "custom", global, positions };
}
export function effectiveHelmetWeights(configuration, position) {
  const key = helmetPosition(position), source = configuration.positions[key] ?? configuration.global;
  const allowed = Object.fromEntries(Object.entries(source).filter(([id]) => helmetAllowed(id, key)));
  const total = Object.values(allowed).reduce((sum, value) => sum + value, 0);
  if (!total) throw new Error(`The helmet mix has no available helmets for ${key}. Add a compatible helmet or set a position override.`);
  return Object.fromEntries(Object.entries(allowed).map(([id, weight]) => [id, weight * 100 / total]));
}
export function rollCustomHelmet(configuration, positions, rng) {
  // Shared rows can only receive a model allowed by every linked position.
  const mixes = positions.map(position => effectiveHelmetWeights(configuration, position));
  const weights = Object.entries(mixes[0]).filter(([id, weight]) => weight > 0 && mixes.every(mix => mix[id] > 0));
  if (!weights.length) throw new Error("A shared equipment record has no helmet allowed by every linked player's helmet mix. Narrow the Player Pool or change the mixes.");
  let roll = rng() * weights.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [id, weight] of weights) { roll -= weight; if (roll < 0) return id; }
  return weights.at(-1)[0];
}
function normalizeMaskGroup(input, label, complete, usingSpecterMod) {
  if (typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid facemask pools.");
  if (!input) throw new Error("Invalid facemask pools.");
  for (const id of Object.keys(input)) if (!byId.has(id)) throw new Error(`Unknown helmet in facemask pools: ${id}.`);
  return Object.fromEntries(helmetModelsFor(usingSpecterMod).filter(model => complete || Object.hasOwn(input, model.id)).map(model => {
    const pool = input[model.id] ?? model.defaultMasks;
    const prior = observedFacemasks[model.id] ?? [];
    if (!Array.isArray(pool) || !pool.length || pool.some(mask => !model.masks.includes(mask) && !prior.includes(mask) && !isBarlessAxiomMask(mask))) throw new Error(`${label} / ${model.label}: select at least one compatible facemask.`);
    const valid = pool.filter(mask => model.masks.includes(mask));
    return [model.id, [...new Set(valid.length ? valid : model.defaultMasks)]];
  }));
}
export function normalizeFacemaskPools(input, usingSpecterMod = false) {
  if (input == null) return null;
  // Old presets remain global pools; new presets override each helmet separately.
  if (!Object.hasOwn(input, "global") && !Object.hasOwn(input, "positions")) return normalizeMaskGroup(input, "All Positions", true, usingSpecterMod);
  for (const key of Object.keys(input)) if (!["global", "positions"].includes(key)) throw new Error(`Unknown facemask setting: ${key}.`);
  const global = normalizeMaskGroup(input.global ?? {}, "All Positions", true, usingSpecterMod), positions = {};
  if (input.positions != null && (typeof input.positions !== "object" || Array.isArray(input.positions))) throw new Error("Invalid facemask position settings.");
  for (const [position, values] of Object.entries(input.positions ?? {})) {
    const group = helmetPosition(position);
    if (!HELMET_POSITIONS.includes(group)) throw new Error(`Unknown facemask position group ${position}.`);
    const pool = normalizeMaskGroup(values, group, false, usingSpecterMod);
    if (positions[group] && position !== group && !Object.hasOwn(input.positions, group)) throw new Error(`Use one facemask override for the ${group} position group.`);
    if (!positions[group] || position === group) positions[group] = pool;
  }
  return { global, positions };
}
export function facemaskPoolForPosition(helmet, position, selections = null) {
  const model = byId.get(helmet);
  if (!model) throw new Error(`No verified facemask pool for ${helmet}.`);
  const key = helmetPosition(position);
  if (selections) {
    const selected=selections.positions?.[key]?.[helmet] ?? selections.global?.[helmet] ?? selections[helmet] ?? model.defaultMasks;
    const enabled=selected.filter(mask=>facemaskPositionAllowed(mask,[key]));
    return enabled.length ? enabled : facemaskPoolForPosition(helmet,key);
  }
  const available = defaultRollMasks.get(helmet).filter(mask=>facemaskPositionAllowed(mask,[key]));
  const filtered = available.filter(mask => key === "K/P" ? /Kicker/i.test(mask) : !/Kicker|Trench/i.test(mask));
  return filtered.length ? filtered : available;
}
export function facemaskAllowedForPositions(mask, helmet, positions, selections = null) {
  return facemaskFitsHelmet(mask, helmet) && facemaskPositionAllowed(mask,positions)
    && (!selections || positions.every(position => facemaskPoolForPosition(helmet, position, selections).includes(mask)));
}
export function rollCompatibleFacemask(helmet, position, rng, selections = null) {
  const positions = Array.isArray(position) ? position : [position];
  const pools = positions.map(value => facemaskPoolForPosition(helmet, value, selections));
  const pool = (pools[0] ?? []).filter(mask => pools.every(values => values.includes(mask)));
  if (!pool.length) throw new Error(`${byId.get(helmet)?.label ?? helmet}: no compatible facemask is allowed by every linked player's position group. Select an overlapping pool for those groups.`);
  const regular=pool.filter(mask=>!isRareFacemask(mask));
  const fallback=regular.length ? regular : facemaskPoolForPosition(helmet,positions[0]).filter(mask=>!isRareFacemask(mask));
  if(!fallback.length)return "GearFaceMask_None";
  return chooseFacemaskWithRareStyles(pool,rng,roll=>fallback[Math.min(fallback.length-1,Math.floor(roll*fallback.length))]);
}
