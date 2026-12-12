import { cleatCatalog, cleatCatalogItem, SHOE_MODEL_SLOTS, SHOE_MODEL_SLOT_IDS } from '../cleatCatalog.js';
import { normalBrand } from '../catalog.js';
import { sf, parseRef } from '../openSave.js';
import { chooseAutomaticCleat, cleatEligible, cleatHeightWeights, CLEAT_VARIETY_THRESHOLD } from './cleatPolicy.js';
import { mulberry32 } from './patcher.js';

export const CLEAT_BALANCE_PASS = 'Balance Cleats';
const shoeSlot = element => {
  const slot = element?.slotType ?? element?.slot;
  return SHOE_MODEL_SLOTS.find(name => slot === name || String(slot) === String(SHOE_MODEL_SLOT_IDS[name]));
};
const asset = element => {
  const value = element.itemAssetName;
  return typeof value === 'string' && value && !/^(?:None|GearFootwear_(?:shoe_?)?None)$/i.test(value) ? value : null;
};

function outfits(raw, options) {
  try {
    return (JSON.parse(raw)?.loadouts ?? []).flatMap((loadout, index) => {
      if (loadout?.loadoutType !== 'PlayerOnField' || !Array.isArray(loadout.loadoutElements)) return [];
      const sides = SHOE_MODEL_SLOTS.map(slot => loadout.loadoutElements.filter(element => shoeSlot(element) === slot));
      const keys = sides.map(side => side.map(asset));
      const worn = keys.flat().filter(Boolean);
      const first = worn[0];
      const items = worn.map(key => cleatCatalogItem(key, options));
      return [{ index, keys, items, family: first ? items[0]?.family ?? first : null }];
    });
  } catch { return []; }
}

function adjust(team, oldFamily, newFamily) {
  if (oldFamily === newFamily) return;
  if (oldFamily) team.counts.set(oldFamily, team.count(oldFamily) - 1);
  if (newFamily) team.counts.set(newFamily, team.count(newFamily) + 1);
  team.total += Number(Boolean(newFamily)) - Number(Boolean(oldFamily));
}

function topThree(counts, total) {
  const top = [...counts.values()].sort((a, b) => b - a).slice(0, 3).reduce((sum, count) => sum + count, 0);
  return total ? Number((100 * top / total).toFixed(1)) : null;
}

function writePair(outfit, key) {
  const elements = outfit.loadout.loadoutElements;
  for (const [index, slot] of SHOE_MODEL_SLOTS.entries()) {
    const sides = outfit.sides[index];
    if (!sides.length) {
      elements.push({ slotType: slot, itemAssetName: key });
      continue;
    }
    sides[0].itemAssetName = key;
    for (const duplicate of sides.slice(1)) elements.splice(elements.indexOf(duplicate), 1);
  }
}

function repairReasons(outfit, target) {
  const { keys, items } = outfit;
  const reasons = [];
  if (keys.some(side => side.length !== 1 || !side[0]) || keys[0][0] !== keys[1][0]) {
    reasons.push('Pair repair');
  }
  if (items.some(item => item.brand !== normalBrand(target.branding))) reasons.push('Team brand');
  if (items.some(item => !cleatHeightWeights(target.position)[item.height])) reasons.push('Position fit');
  return reasons;
}

export function planCleatBalance(players, visuals, tableId, {
  options, rosterRows, teamFor, brandFor, inScope, protectedPlayer
}) {
  const teams = new Map(), owners = new Map(), edits = new Map(), candidates = new Map();
  const counters = {
    scoped: new Set(), protected: new Set(), shared: new Set(), noOutfit: new Set(),
    legacy: new Set(), noRepair: new Set(), limitedVariety: new Set(),
  };
  const byPlayer = new Map();
  const getTeam = name => {
    if (!teams.has(name)) {
      const counts = new Map();
      teams.set(name, { name, counts, count: family => counts.get(family) ?? 0, total: 0, scoped: false, outfits: [] });
    }
    return teams.get(name);
  };
  for (const [row, player] of players.entries()) {
    if (!player || player.isEmpty) continue;
    const ref = parseRef(sf(player, 'CharacterVisuals'));
    if (ref?.tableId === tableId) owners.set(ref.row, (owners.get(ref.row) ?? 0) + 1);
    if (!rosterRows.has(row)) continue;
    const visual = ref?.tableId === tableId ? ref.row : null;
    const eligible = inScope(player);
    const team = getTeam(teamFor(player, row));
    const equipped = outfits(visual === null ? null : sf(visuals[visual], 'RawData'), options);
    const entry = { row, player, visual, team, equipped };
    byPlayer.set(row, entry);
    for (const outfit of equipped) adjust(team, null, outfit.family);
    if (!eligible) continue;
    team.scoped = true;
    counters.scoped.add(row);
    if (protectedPlayer(player, row)) counters.protected.add(row);
    else if (!equipped.length) counters.noOutfit.add(row);
    else team.outfits.push(entry);
  }
  for (const team of teams.values()) {
    team.before = topThree(team.counts, team.total);
    team.beforePairs = team.total;
  }
  function propose(entry, outfit, choice, reasons) {
    const rows = edits.get(entry.visual) ?? [];
    if (!edits.has(entry.visual)) edits.set(entry.visual, rows);
    if (!outfit.edit) {
      outfit.edit = { index: outfit.index, before: outfit.keys, reasons: [] };
      rows.push(outfit.edit);
    }
    outfit.edit.after = choice.itemName;
    outfit.edit.reasons.push(...reasons);
    adjust(entry.team, outfit.family, choice.family);
    outfit.family = choice.family;
    outfit.item = choice;
  }
  const catalog = cleatCatalog(options);
  for (const team of teams.values()) {
    const legalPairs = [];
    for (const entry of team.outfits) {
      if (owners.get(entry.visual) !== 1) {
        counters.shared.add(entry.row);
        continue;
      }
      const target = { position: sf(entry.player, 'Position'), branding: brandFor(entry.player, entry.row) };
      const key = normalBrand(target.branding) + '|' + target.position;
      if (!candidates.has(key)) candidates.set(key, catalog.filter(item => cleatEligible(item, target)));
      const available = candidates.get(key);
      for (const [number, outfit] of entry.equipped.entries()) {
        if (outfit.items.some(item => !item?.automatic)) {
          counters.legacy.add(entry.row);
          continue;
        }
        const reasons = repairReasons(outfit, target);
        if (reasons.length) {
          const usage = { count: team.count };
          const random = mulberry32((options.seed ^ 0x434c4658 ^ entry.row ^ (number << 16)) >>> 0);
          const usableSide = outfit.items.find(item => cleatEligible(item, target));
          const retainedHeight = available.filter(item => outfit.items.some(old => old.height === item.height));
          const choice = usableSide ?? chooseAutomaticCleat(retainedHeight.length ? retainedHeight : available, target, random, usage);
          if (!choice) {
            counters.noRepair.add(entry.row);
            continue;
          }
          propose(entry, outfit, choice, reasons);
        } else {
          outfit.item = outfit.items[0];
        }
        if (options.cleatBalanceMode === 'balance') {
          const alternatives = available.filter(item => item.height === outfit.item.height && item.family !== outfit.family);
          legalPairs.push({ entry, outfit, alternatives });
        }
      }
    }
    if (options.cleatBalanceMode !== 'balance') continue;
    const limit = Math.max(1, Math.floor(team.total * CLEAT_VARIETY_THRESHOLD));
    legalPairs.sort((a, b) => team.count(b.outfit.family) - team.count(a.outfit.family) ||
      a.alternatives.length - b.alternatives.length || a.entry.row - b.entry.row || a.outfit.index - b.outfit.index);
    for (const { entry, outfit, alternatives } of legalPairs) {
      if (team.count(outfit.family) <= limit) continue;
      const choice = alternatives.reduce((best, item) => team.count(item.family) < limit &&
        (!best || team.count(item.family) < team.count(best.family)) ? item : best, null);
      if (choice) propose(entry, outfit, choice, ['Team variety']);
      else counters.limitedVariety.add(entry.row);
    }
  }
  for (const entry of byPlayer.values()) {
    const changes = edits.get(entry.visual);
    if (!changes) continue;
    const parsed = JSON.parse(sf(visuals[entry.visual], 'RawData'));
    for (const change of changes) {
      const loadout = parsed.loadouts[change.index];
      writePair({ loadout, sides: SHOE_MODEL_SLOTS.map(slot => loadout.loadoutElements.filter(element => shoeSlot(element) === slot)) }, change.after);
    }
    visuals[entry.visual].RawData = JSON.stringify(parsed);
  }

  return {
    rows: new Set(edits.keys()),
    audit(accepted) {
      const changes = new Map(), pairsByTeam = new Map();
      const repaired = new Set(), balanced = new Set(), storage = new Set();
      for (const entry of byPlayer.values()) {
        if (!entry.team.scoped) continue;
        const planned = edits.get(entry.visual);
        const after = planned && accepted.has(entry.visual) ? outfits(accepted.get(entry.visual), options) : entry.equipped;
        const population = pairsByTeam.get(entry.team) ?? { counts: new Map(), total: 0 };
        if (!pairsByTeam.has(entry.team)) pairsByTeam.set(entry.team, population);
        for (const outfit of after) {
          // Planning mutates the projected family, so read the original slot keys for unchanged records.
          const first = outfit.keys.flat().find(Boolean);
          const family = first && (cleatCatalogItem(first, options)?.family ?? first);
          if (!family) continue;
          population.counts.set(family, (population.counts.get(family) ?? 0) + 1);
          population.total++;
        }
        if (!planned) continue;
        if (!accepted.has(entry.visual)) {
          storage.add(entry.row);
          continue;
        }
        // Adding a tattoo Base layer can move every raw loadout index. Match
        // the same on-field outfit by ordinal, and still verify both shoe IDs.
        const written = planned.filter(change => {
          const ordinal = entry.equipped.findIndex(outfit => outfit.index === change.index);
          return after[ordinal]?.keys.every(side => side.length === 1 && side[0] === change.after);
        });
        if (!written.length) continue;
        changes.set(entry.row, written);
        if (written.some(change => change.reasons.some(reason => reason !== 'Team variety'))) repaired.add(entry.row);
        if (written.some(change => change.reasons.includes('Team variety'))) balanced.add(entry.row);
      }
      return {
        changes,
        summary: {
          mode: options.cleatBalanceMode, ...Object.fromEntries(Object.entries(counters).map(([key, rows]) => [key, rows.size])),
          changed: changes.size, repaired: repaired.size, balanced: balanced.size, storageSkipped: storage.size,
          teams: [...pairsByTeam].map(([team, after]) => ({
            team: team.name, before: team.before, after: topThree(after.counts, after.total),
            beforePairs: team.beforePairs, afterPairs: after.total,
          })).sort((a, b) => a.team.localeCompare(b.team)),
        },
      };
    },
  };
}
