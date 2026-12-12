import fs from "node:fs";
import TattooFrequency from '../../../../shared/tattooFrequency.cjs';
import { positionGroup } from '../../../../shared/positionGroups.js';
import { shuffledFrequencyCandidates } from './frequency.js';
import {ACE_TATTOOS,aceItem,ACE_LEG_TATTOO_SLOTS,isAceLegTattoo} from '../aceInventory.js';
const offlineInventory = JSON.parse(fs.readFileSync(new URL("../equipmentOfflineInventory.json", import.meta.url), "utf8"));

const BODY_TATTOO_SLOTS = Object.freeze([
  "LeftArmTattoo",
  "RightArmTattoo",
  "LeftLegTattoo",
  "RightLegTattoo"
]);

const BODY_TATTOO_SLOT_SET = new Set(BODY_TATTOO_SLOTS);
const DEFAULT_TATTOO_ASSETS = Object.freeze({
  LeftArmTattoo: "ArmTattoo_None",
  RightArmTattoo: "ArmTattoo_None",
  LeftLegTattoo: "LegTattoo_None",
  RightLegTattoo: "LegTattoo_None"
});

export const UNLOCKED_TATTOO_ELIGIBLE_POSITIONS = new Set([
  "QB", "FB", "WR", "HB", "TE", "LT", "LG", "C", "RG", "RT", "LE", "RE", "DT", "MLB", "CB", "FS", "LOLB", "ROLB", "SS"
]);

// Exact ItemNames and arm slots are cross-checked against the user's Unlocked
// prefab export and the Unlocked 95 manifest. Style/coverage labels describe the
// source asset names, not unverified artwork motifs. These styles are opt-in.
const OPTIONAL_ARM_TATTOOS = Object.freeze([
  ["ArmTattoo_Tattoos_Japanese_01_FullSleeveR", "Japanese full-arm sleeve — design 01"],
  ["ArmTattoo_Tattoos_Japanese_01_FullSleeveR2", "Japanese full-arm sleeve — design 01, alternate"],
  ["ArmTattoo_Tattoos_Japanese_02_FullSleeveL", "Japanese full-arm sleeve — design 02"],
  ["ArmTattoo_Tattoos_Japanese_02_FullSleeveL2", "Japanese full-arm sleeve — design 02, alternate"],
  ["ArmTattoo_Tattoos_Japanese_03_ForearmHalfSleeve", "Japanese forearm half-sleeve — design 03"],
  ["ArmTattoo_Tattoos_Japanese_03_ForearmHalfSleeve2", "Japanese forearm half-sleeve — design 03, alternate"],
  ["ArmTattoo_Tattoos_Japanese_07_ArmSleeve_v02", "Japanese arm sleeve — design 07"],
  ["ArmTattoo_Tattoos_Japanese_07_ArmSleeve_v03", "Japanese arm sleeve — design 07, alternate"],
  ["ArmTattoo_Tattoos_Japanese_08_ArmSleeve_v01", "Japanese arm sleeve — design 08"],
  ["ArmTattoo_Tattoos_Japanese_08_ArmSleeve_v02", "Japanese arm sleeve — design 08, alternate"],
  ["ArmTattoo_Tattoos_Japanese_09_ArmFloating_v02", "Japanese floating arm design 09"],
  ["ArmTattoo_Tattoos_Japanese_10_ArmFloating_v01", "Japanese floating arm design 10"],
  ["ArmTattoo_Tattoos_Japanese_ArmFloating_v01", "Japanese floating arm design — alternate"],
  ["ArmTattoo_Tattoos_Japanese_12_Arm_v02", "Japanese arm design 12"],
  ["ArmTattoo_Tattoos_Polynesian_Hawaiian_Arm", "Polynesian Hawaiian I"],
  ["ArmTattoo_Tattoos_Polynesian_Hawaiian_Arm_v02", "Polynesian Hawaiian II"],
  ["ArmTattoo_Tattoos_Polynesian_Maori_Arm_A", "Polynesian Māori I"],
  ["ArmTattoo_Tattoos_Polynesian_Maori_Arm_B", "Polynesian Māori II"],
  ["ArmTattoo_Tattoos_Polynesian_Samoan_StickerA", "Polynesian Samoan I — sticker design"],
  ["ArmTattoo_Tattoos_Polynesian_Samoan_StickerB", "Polynesian Samoan II — sticker design"],
  ["ArmTattoo_Tattoos_Polynesian_Samoan_Arm_v01", "Polynesian Samoan III"],
  ["ArmTattoo_Tattoos_Polynesian_Tongan_Arm_A", "Polynesian Tongan I"],
  ["ArmTattoo_Tattoos_Polynesian_Tongan_Arm_B", "Polynesian Tongan II"],
  ["ArmTattoo_Tattoos_Polynesian_Tongan_Arm_C_v01", "Polynesian Tongan III"],
  ["ArmTattoo_Tattoos_Polynesian_Tongan_Arm_C_v02", "Polynesian Tongan IV"]
].concat(offlineInventory.tattoos.map(item => [item.asset, item.label])).map(([asset, label]) => Object.freeze({ asset, label, weight: 1, defaultSelected: false, group: asset.includes("Japanese") ? "Japanese arm designs (off by default)" : "Polynesian arm designs (off by default)" })).sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label, undefined, { numeric: true })));

const ARM_TATTOOS = Object.freeze([
  { asset: "CujoMatty_ArmTats_35", weight: 4, label: "Arm Tattoo 35" },
  { asset: "CujoMatty_ArmTats_37", weight: 4, label: "Arm Tattoo 37" },
  { asset: "CujoMatty_ArmTats_22", weight: 2, label: "Arm Tattoo 22" },
  { asset: "CujoMatty_ArmTats_26", weight: 2, label: "Arm Tattoo 26" },
  { asset: "CujoMatty_ArmTats_36", weight: 2, label: "Arm Tattoo 36" },
  { asset: "CujoMatty_ArmTats_38", weight: 2, label: "Arm Tattoo 38" },
  { asset: "CujoMatty_ArmTats_21", weight: 1, label: "Arm Tattoo 21" },
  { asset: "CujoMatty_ArmTats_23", weight: 1, label: "Arm Tattoo 23" },
  { asset: "CujoMatty_ArmTats_40", weight: 1, label: "Arm Tattoo 40" },
  { asset: "CujoMatty_ArmTats_41", weight: 1, label: "Arm Tattoo 41" },
  // Additional item resources verified in CFB27 Unlocked 95's mod manifest.
  ...[24, 25, 27, 28, 29, 30, 31, 32, 33, 34, 39].map(number => ({ asset: `CujoMatty_ArmTats_${number}`, weight: 1, label: `Arm Tattoo ${number}` }))
].map(item => Object.freeze({ ...item, label: `CujoMatty custom arm design ${item.asset.split("_").at(-1)}`, group: "CujoMatty custom arm designs", defaultSelected: true })).concat(OPTIONAL_ARM_TATTOOS));

const LEG_TATTOOS = Object.freeze([
  { asset: "LegTattoo_Three", weight: 4, label: "Custom leg design 3" },
  { asset: "LegTattoo_Four", weight: 4, label: "Custom leg design 4" },
  { asset: "LegTattoo_Five", weight: 4, label: "Custom leg design 5" },
  { asset: "LegTattoo_One", weight: 2, label: "Custom leg design 1" },
  { asset: "LegTattoo_Two", weight: 1, label: "Custom leg design 2" }
]);

export const UNLOCKED_TATTOO_POOL = Object.freeze([
  ...ARM_TATTOOS.filter(item => item.defaultSelected).map(item => ({ value: item.asset, label: item.label, type: "arm", group: item.group, defaultSelected: true })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true })),
  ...LEG_TATTOOS.map(item => ({ value: item.asset, label: item.label, type: "leg", group: "Custom leg designs", defaultSelected: true })),
  ...OPTIONAL_ARM_TATTOOS.map(item => ({ value: item.asset, label: item.label, type: "arm", group: item.group, defaultSelected: false }))
].map(Object.freeze));
export const DEFAULT_UNLOCKED_TATTOO_SELECTION = Object.freeze(UNLOCKED_TATTOO_POOL.filter(item => item.defaultSelected).map(item => item.value));
export const ACE_TATTOO_POOL=Object.freeze(ACE_TATTOOS.map(item=>({
  value:item.itemName,label:item.displayName,type:item.tattoo,
  group:'Ace’s Equipment Additions · '+(item.tattoo==='leg'?'Leg Designs':'Arm Designs'),defaultSelected:true,origin:'ace'
})));
const ACE_ARMS=ACE_TATTOOS.filter(item=>item.tattoo==='arm').map(item=>({asset:item.itemName,label:item.displayName,weight:1,slots:item.slots}));
const ACE_LEGS=ACE_TATTOOS.filter(item=>item.tattoo==='leg').map(item=>({asset:item.itemName,label:item.displayName,weight:1,placement:item.placement}));
export function normalizeTattooSelection(selection,usingAce=false) {
  if (selection === undefined) return [...DEFAULT_UNLOCKED_TATTOO_SELECTION,...(usingAce?ACE_TATTOO_POOL.map(item=>item.value):[])];
  const available=usingAce?[...UNLOCKED_TATTOO_POOL,...ACE_TATTOO_POOL]:UNLOCKED_TATTOO_POOL;
  if (!Array.isArray(selection) || selection.some(value => !available.some(item => item.value === value))) throw new Error("Choose tattoos from the available tattoo pool.");
  return [...new Set(selection)];
}

const BODY_TATTOO_SLOT = /^(Left|Right)(Arm|Leg)Tattoo$/;
const isHeadLoadout = loadout => loadout?.loadoutType === "Head" || loadout?.loadoutCategory === "Head";
const isPlayerOnFieldLoadout = loadout => loadout?.loadoutType === "PlayerOnField" || loadout?.loadoutCategory === "PlayerOnField";
const slotOf = element => String(element?.slotType ?? "");
const isNoneTattoo = asset => !asset || /(?:^|_)None$/i.test(String(asset));

function weightedChoice(items, rng) {
  let roll = rng() * items.reduce((sum, item) => sum + item.weight, 0);
  for (const item of items) {
    roll -= item.weight;
    if (roll < 0) return item;
  }
  return items.at(-1);
}

function setSlot(elements, slot, asset) {
  const existing = elements.find(element => slotOf(element) === slot);
  if (existing) existing.itemAssetName = asset;
  else elements.push({ slotType: slot, itemAssetName: asset });
}

export function hasUnlockedBodyTattoo(parsed) {
  for (const loadout of parsed?.loadouts ?? []) {
    for (const element of loadout?.loadoutElements ?? []) {
      if (aceItem(element?.itemAssetName)?.tattoo || BODY_TATTOO_SLOT.test(slotOf(element)) && !isNoneTattoo(element.itemAssetName)) return true;
    }
  }
  return false;
}

// Clear tattoo slots only. Never reconstruct the Base/Head/on-field layers or
// touch sleeves, socks, skin, faces, and other equipment sharing those layers.
export function clearPlayerTattoos(parsed) {
  const removed = [];
  for (const loadout of parsed?.loadouts ?? []) {
    if (!Array.isArray(loadout?.loadoutElements)) continue;
    loadout.loadoutElements = loadout.loadoutElements.filter(element => {
      const slot = slotOf(element);
      if (!/Tattoo$/i.test(slot) || isNoneTattoo(element.itemAssetName)) return true;
      removed.push({ slot, asset: element.itemAssetName });
      if (DEFAULT_TATTOO_ASSETS[slot]) {
        if (isAceLegTattoo(element.itemInstanceTag)) delete element.itemInstanceTag;
        element.itemAssetName = DEFAULT_TATTOO_ASSETS[slot];
        return true;
      }
      // Unnamed/future tattoo designs need no asset guess: an omitted tattoo
      // slot uses no tattoo. Preserve the containing layer and its metadata.
      return false;
    });
  }
  return removed.length ? { oldItem: removed.map(item => `${item.slot}: ${item.asset}`).join(', '), newItem: 'No Tattoos', removed } : null;
}

export function hasPlayerOnFieldEquipment(parsed) {
  return (parsed?.loadouts ?? []).some(loadout => isPlayerOnFieldLoadout(loadout) && Array.isArray(loadout.loadoutElements));
}

function ensureBodyTattooLoadout(parsed) {
  if (!Array.isArray(parsed.loadouts)) parsed.loadouts = [];
  const bodyElements = new Map();
  let tattooLoadout = parsed.loadouts.find(loadout =>
    !isHeadLoadout(loadout)
    && !isPlayerOnFieldLoadout(loadout)
    && Array.isArray(loadout?.loadoutElements)
    && loadout.loadoutElements.some(element => BODY_TATTOO_SLOT.test(slotOf(element)))
  );

  for (const loadout of parsed.loadouts) {
    if (!Array.isArray(loadout?.loadoutElements)) continue;
    const kept = [];
    for (const element of loadout.loadoutElements) {
      const slot = slotOf(element);
      if (BODY_TATTOO_SLOT_SET.has(slot)) {
        if (!bodyElements.has(slot)) bodyElements.set(slot, element);
      } else kept.push(element);
    }
    loadout.loadoutElements = kept;
  }

  if (!tattooLoadout) {
    tattooLoadout = { loadoutCategory: "Base", loadoutElements: [] };
    const gearIndex = parsed.loadouts.findIndex(isPlayerOnFieldLoadout);
    if (gearIndex < 0) parsed.loadouts.push(tattooLoadout);
    else parsed.loadouts.splice(gearIndex, 0, tattooLoadout);
  }

  // The game identifies its tattoo layer by category. A synthetic loadoutType
  // named "loadoutElements" can make the whole on-field outfit render as defaults.
  tattooLoadout.loadoutCategory = "Base";
  if (tattooLoadout.loadoutType === "loadoutElements") delete tattooLoadout.loadoutType;

  const preserved = Array.isArray(tattooLoadout.loadoutElements) ? tattooLoadout.loadoutElements : [];
  tattooLoadout.loadoutElements = [
    ...preserved,
    ...BODY_TATTOO_SLOTS.map(slot => bodyElements.get(slot) ?? { slotType: slot, itemAssetName: DEFAULT_TATTOO_ASSETS[slot] })
  ];
  return tattooLoadout.loadoutElements;
}

function normalizeOnFieldLoadouts(parsed) {
  let changed = false;
  for (const loadout of parsed?.loadouts ?? []) {
    if (loadout?.loadoutType !== "PlayerOnField" || !["GearOnly", "PlayerOnField"].includes(loadout.loadoutCategory)) continue;
    // A tattoo Base layer can coexist with a type-only PlayerOnField outfit.
    // Keeping a second category here makes some outfits render as game defaults.
    delete loadout.loadoutCategory;
    changed = true;
  }
  return changed;
}

export function repairUnlockedTattooLoadout(parsed) {
  const hasBodyTattoo = hasUnlockedBodyTattoo(parsed);
  if (!hasBodyTattoo || !hasPlayerOnFieldEquipment(parsed)) return false;
  const malformedLayer = (parsed.loadouts ?? []).some(loadout =>
    !isHeadLoadout(loadout)
    && loadout?.loadoutElements?.some(element => BODY_TATTOO_SLOT_SET.has(slotOf(element)))
    && (loadout.loadoutCategory !== "Base" || loadout.loadoutType === "loadoutElements")
  );
  const malformedGear = (parsed.loadouts ?? []).some(loadout =>
    loadout?.loadoutType === "PlayerOnField" && ["GearOnly", "PlayerOnField"].includes(loadout.loadoutCategory)
  );
  if (!malformedLayer && !malformedGear) return false;
  ensureBodyTattooLoadout(parsed);
  normalizeOnFieldLoadouts(parsed);
  return true;
}

export const DEFAULT_TATTOO_CHANCES = Object.freeze({arm:80,leg:12,both:8,doubleArm:40,differentArms:35,leftArm:50});
export function normalizeTattooChances(value = {}) {
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!(key in DEFAULT_TATTOO_CHANCES)))throw Error('Invalid tattoo placement settings.');
  const result={...DEFAULT_TATTOO_CHANCES,...value};
  if(Object.values(result).some(n=>!Number.isInteger(n)||n<0||n>100))throw Error('Tattoo chances must be whole percentages from 0 through 100.');
  if(result.arm+result.leg+result.both!==100)throw Error('Arm Only, Leg Only and Arms & Legs must total 100%.');
  return result;
}
export function rollUnlockedTattoo(rng, parsed, selection, settings, usingAce=false) {
  const chances=normalizeTattooChances(settings);
  const selected = new Set(normalizeTattooSelection(selection,usingAce));
  const arms = (usingAce?[...ARM_TATTOOS,...ACE_ARMS]:ARM_TATTOOS).filter(item => selected.has(item.asset));
  const legs = (usingAce?[...LEG_TATTOOS,...ACE_LEGS]:LEG_TATTOOS).filter(item => selected.has(item.asset));
  // Tattoos are a separate Base layer. Sleeves may hide them visually but do
  // not prevent assignment; never remove or recolor sleeves to expose tattoos.
  const allowedOnSide = (item, side) => {
    const slots=item.slots??offlineInventory.tattooSlots[item.asset];
    return !slots||slots.includes(`${side === "left" ? "Left" : "Right"}ArmTattoo`);
  };
  const availableArms = ["left", "right"].filter(side => arms.some(item => allowedOnSide(item, side)));
  const canArm = availableArms.length > 0 && arms.length > 0, canLeg = legs.length > 0;
  if (!canArm && !canLeg) return null;
  const kind = canArm
    ? weightedChoice([{ value: "arm", weight: chances.arm }, { value: "leg", weight: chances.leg }, { value: "both", weight: chances.both }].filter(item => (item.value === "arm" || canLeg) && item.weight>0), rng)?.value
    : "leg";
  if(!kind)return null;
  const plan = { kind, arms: {}, legs: null };
  if (kind === "arm" || kind === "both") {
    const preferred = rng()*100<chances.doubleArm ? 'both' : rng()*100<chances.leftArm ? 'left' : 'right';
    const sides = preferred === "both" && availableArms.length === 2
      ? ["left", "right"]
      : [availableArms.includes(preferred) ? preferred : availableArms[Math.floor(rng() * availableArms.length)]];
    const first = weightedChoice(arms.filter(item => allowedOnSide(item, sides[0])), rng);
    plan.arms[sides[0]] = first;
    if (sides.length === 2) {
      const different = rng()*100 < chances.differentArms;
      const right = arms.filter(item => allowedOnSide(item, "right"));
      const alternatives = right.filter(item => item.asset !== first.asset);
      plan.arms.right = different && alternatives.length
        ? weightedChoice(alternatives, rng)
        : allowedOnSide(first, "right") ? first : weightedChoice(right, rng);
    }
  }
  if (kind === "leg" || kind === "both") plan.legs = weightedChoice(legs, rng);
  return plan;
}

export function buildUnlockedTattooPopulationPlan(entries, capPercentage, rng, selection, settings = {}, fill = false, usingAce=false) {
  const teams = new Map(), plans = new Map(), teamStats = [];
  for (const entry of entries) {
    const key = entry.teamIndex ?? null;
    if (!teams.has(key)) teams.set(key, []);
    teams.get(key).push(entry);
  }
  for (const [teamIndex, players] of teams) {
    const result = buildTeamTattooPlan(players, capPercentage, rng, selection, settings, fill,usingAce);
    for (const [row, plan] of result.plans) plans.set(row, plan);
    teamStats.push({ teamIndex, team: players[0].team ?? `Team ${teamIndex ?? "Unknown"}`, ...result.stats });
  }
  const sum = field => teamStats.reduce((total, stats) => total + stats[field], 0);
  const eligiblePlayers = sum("eligiblePlayers"), projectedTattooPlayers = sum("projectedTattooPlayers");
  return { plans, stats: {
    scope: "team", capPercentage, capCount: sum("capCount"), eligiblePlayers,
    existingTattooPlayers: sum("existingTattooPlayers"), addedTattooPlayers: sum("addedTattooPlayers"),
    projectedTattooPlayers, projectedPrevalence: eligiblePlayers ? projectedTattooPlayers / eligiblePlayers : 0,
    existingAboveCap: teamStats.some(stats => stats.existingAboveCap), teams: teamStats
  } };
}

export function tattooPositionGroup(position) {
  const code = String(position ?? '').trim().toUpperCase();
  if (code === 'K' || code === 'P') return code;
  if (code === 'PK' || code === 'KICKER') return 'K';
  if (code === 'PUNTER') return 'P';
  const group = positionGroup(code);
  return ['CB', 'FS', 'SS', 'S', 'SAFETY', 'DB'].includes(group) ? 'DB'
    : ['ILB', 'OLB'].includes(group) ? 'LB'
    : Object.hasOwn(TattooFrequency.defaults, group) ? group : undefined;
}

export function tattooPositionEligible(position, frequency) {
  return frequency?.mode === 'position' ? Boolean(tattooPositionGroup(position))
    : UNLOCKED_TATTOO_ELIGIBLE_POSITIONS.has(String(position ?? '').toUpperCase());
}

function tattooPositionEntries(entries, frequency) {
  return entries.flatMap(entry => {
    const position = entry.player?.position ?? entry.position;
    const group = tattooPositionGroup(position);
    if (!group || !tattooPositionEligible(position, frequency)) return [];
    let parsed;
    try { parsed = JSON.parse(entry.rawData); } catch { return []; }
    if (!hasPlayerOnFieldEquipment(parsed)) return [];
    return [{ ...entry, group, parsed, existing: hasUnlockedBodyTattoo(parsed) }];
  });
}

export function planPositionTattoos(entries, frequency, rng, selection, settings, usingAce) {
  const candidates = tattooPositionEntries(entries, frequency);
  const plans = new Map();
  for (const [group, rate] of Object.entries(frequency.rates)) {
    if (!rate) continue;
    const groupEntries = candidates.filter(entry => entry.group === group);
    const open = groupEntries.filter(entry => !entry.existing);
    let limit = frequency.fill ? Math.max(0, Math.floor(groupEntries.length * rate / 100) - (groupEntries.length - open.length)) : Infinity;
    if (!limit) continue;
    const ordered = frequency.fill ? shuffledFrequencyCandidates(open, rng) : open;
    for (const { visualsRow, parsed } of ordered) {
      if (!limit) break;
      if (!frequency.fill && rng() * 100 >= rate) continue;
      const plan = rollUnlockedTattoo(rng, parsed, selection, settings, usingAce);
      if (plan) {
        plans.set(visualsRow, plan);
        limit -= 1;
      }
    }
  }
  return { plans, audit: makeTattooPositionAudit(candidates, frequency, plans) };
}

function makeTattooPositionAudit(entries, frequency, plans) {
  const rows = Object.entries(frequency.rates)
    .filter(([group]) => frequency.mode === 'position' || !['K', 'P'].includes(group))
    .map(([group, rate]) => ({
      group, rate: frequency.mode === 'one' ? frequency.rate : rate,
      eligible: 0, existing: 0, added: 0
    }));
  const byGroup = new Map(rows.map(row => [row.group, row]));
  const planned = new Map();
  for (const entry of entries) {
    const row = byGroup.get(entry.group);
    row.eligible++;
    if (entry.existing) row.existing++;
    else if (plans.has(entry.visualsRow)) planned.set(entry.visualsRow, row);
  }
  return { mode: frequency.mode, fill: frequency.fill, rows, planned };
}

export function auditFlatTattoos(entries, frequency, plans) {
  return makeTattooPositionAudit(tattooPositionEntries(entries, frequency), frequency, plans);
}

export function finalizeTattooPositionAudit(audit, assignments) {
  if (!audit) return null;
  const rows = new Map(audit.rows.map(row => [row.group, { ...row }]));
  for (const { row, newValue } of assignments) {
    const group = audit.planned.get(row)?.group;
    if (group && hasUnlockedBodyTattoo(JSON.parse(newValue))) rows.get(group).added++;
  }
  return { mode: audit.mode, fill: audit.fill, rows: [...rows.values()] };
}

function buildTeamTattooPlan(entries, capPercentage, rng, selection, settings, fill,usingAce) {
  const selected = normalizeTattooSelection(selection,usingAce);
  const eligible = [];
  const existing = [];
  for (const entry of entries) {
    let parsed;
    try { parsed = JSON.parse(entry.rawData); } catch { continue; }
    if (!hasPlayerOnFieldEquipment(parsed)) continue;
    if (hasUnlockedBodyTattoo(parsed)) existing.push(entry);
    else eligible.push(entry);
  }

  const eligiblePlayers = eligible.length + existing.length;
  const capCount = Math.floor(eligiblePlayers * capPercentage / 100);
  const additionsAllowed = Math.max(0, capCount - existing.length);
  for (let index = eligible.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    [eligible[index], eligible[swap]] = [eligible[swap], eligible[index]];
  }
  const plans = new Map();
  for (const entry of eligible) {
    if (plans.size >= additionsAllowed) break;
    if(!fill && rng()*100>=capPercentage)continue;
    const plan = rollUnlockedTattoo(rng, JSON.parse(entry.rawData), selected, settings,usingAce);
    if (plan) plans.set(entry.visualsRow, plan);
  }
  const projectedTattooPlayers = existing.length + plans.size;
  return {
    plans,
    stats: {
      capPercentage,
      capCount,
      eligiblePlayers,
      existingTattooPlayers: existing.length,
      addedTattooPlayers: plans.size,
      projectedTattooPlayers,
      projectedPrevalence: eligiblePlayers ? projectedTattooPlayers / eligiblePlayers : 0,
      existingAboveCap: existing.length > capCount
    }
  };
}

export function applyUnlockedTattooPlan(parsed, plan, {preserveLegLayers=false}={}) {
  if (!plan || hasUnlockedBodyTattoo(parsed)) return null;
  const gearLoadouts = (parsed?.loadouts ?? []).filter(loadout => isPlayerOnFieldLoadout(loadout) && Array.isArray(loadout.loadoutElements));
  if (!gearLoadouts.length) return null;
  const tattooElements = ensureBodyTattooLoadout(parsed);
  normalizeOnFieldLoadouts(parsed);

  const aceLegs = isAceLegTattoo(plan.legs?.asset);
  if (plan.legs) {
    for (const slot of ACE_LEG_TATTOO_SLOTS) {
      setSlot(tattooElements, slot, plan.legs.asset);
      if (aceLegs) tattooElements.find(element => element.slotType === slot).itemInstanceTag = plan.legs.asset;
    }
    if(!preserveLegLayers&&!aceLegs)for (const loadout of gearLoadouts) {
      setSlot(loadout.loadoutElements, "InnerPants", "BottomBase_None");
    }
  }
  for (const [side, item] of Object.entries(plan.arms)) {
    const title = side === "left" ? "Left" : "Right";
    setSlot(tattooElements, `${title}ArmTattoo`, item.asset);
  }
  const label = item => item.label + (aceItem(item.asset) ? " (Ace’s Equipment Additions)" : "");
  const parts = [
    ...Object.entries(plan.arms).map(([side, item]) => `${side} arm: ${label(item)}`),
    ...(plan.legs ? [`${plan.legs.placement??"both legs"}: ${label(plan.legs)}; ${preserveLegLayers||aceLegs?"leg layers retained":"bare legs"}`] : [])
  ];
  return {
    oldItem: "No body tattoo",
    newItem: parts.join(" · "),
    tattooKind: plan.kind,
    tattooAsset: [...Object.values(plan.arms).map(item => item.asset), ...(plan.legs ? [plan.legs.asset] : [])].join(", "),
    tattooSides: [...Object.keys(plan.arms), ...(plan.legs ? [plan.legs.placement??"both legs"] : [])].join(", ")
  };
}

export function addRandomizerAceTattoos(changes, visualsRecords, category, rng) {
  if (!category) return null;
  const frequency = TattooFrequency.normalize(category.tattooFrequency, category.chance);
  const entries = changes
    .filter(change => tattooPositionEligible(change.target.position, frequency))
    .map(change => ({ visualsRow: change.visualsRow, rawData: visualsRecords[change.visualsRow].RawData,
      position: change.target.position, teamIndex: change.target.teamIndex, team: change.target.team }));
  const selection = category.items.length
    ? [...UNLOCKED_TATTOO_POOL.filter(item => item.defaultSelected && item.type === "arm").map(item => item.value), ...category.items]
    : [];
  const result = frequency.mode === 'position'
    ? planPositionTattoos(entries, frequency, rng, selection, {}, true)
    : buildUnlockedTattooPopulationPlan(entries, frequency.rate, rng, selection, {}, frequency.fill, true);
  const { plans } = result;
  for (const [row, plan] of plans) {
    const visual = visualsRecords[row], parsed = JSON.parse(visual.RawData);
    if (applyUnlockedTattooPlan(parsed, plan, {preserveLegLayers:true})) visual.RawData = JSON.stringify(parsed);
  }
  return result.audit ?? auditFlatTattoos(entries, frequency, plans);
}
