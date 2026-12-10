import { isDeepStrictEqual } from 'node:util';
import { equipmentColorVariant, equipmentDisplayName, equipmentItem, isRawJamoItem, rawStockOriginal } from '../catalog.js';
import { enforceEquipmentCompatibility, relaxedTeeNeckwearConflict } from './compatibility.js';
import { EVEN_ACCESSORY_COLOR_WEIGHTS, isArmTape, isWristTape, legLayerColorVariant, recolorPlayerAccessories } from './recolor.js';
import SecondaryAccessoryTheme from '../../../../shared/secondaryAccessoryTheme.cjs';
import { isRecolorableBalaclava } from './balaclavaColors.js';
import { accessoryColorSlot, neutralAccessorySlots } from '../teamAccessoryColors.js';
import { undershirtSleeveMatcher } from './undershirtSleeves.js';

const allowedAccents = {
  white: ['primary', 'secondary'],
  black: ['primary', 'secondary'],
  primary: ['white', 'secondary'],
  secondary: ['white', 'primary'],
};
const worn = asset => typeof asset === 'string' && asset !== '' && !/(?:^|_)None$/i.test(asset) && asset !== 'Undershirt_Untucked';
const slotOf = element => element.slotType ?? element.slot;
const pickIndex = (size, random) => Math.floor(random() * size);
function pickWeightedGroup(candidates, random) {
  let roll = random() * candidates.reduce((total, candidate) => total + candidate.weight, 0);
  const index = candidates.findIndex(candidate => (roll -= candidate.weight) < 0);
  return candidates.splice(index === -1 ? candidates.length - 1 : index, 1)[0];
}
const sleeveFallbacks = [
  'GearArmSleeve_NikeProDriFitSleeve_White',
  'GearArmSleeve_Half_sleeveLongUnderarmor_normal_White',
  'GearArmSleeve_Shooter_sleeveLongUnderarmor_normal_White',
  'GearArmSleeve_Full_sleeveLongUnderarmor_normal_White'
];

export function createAccessoryThemeRecolorer(options = {}) {
  const settings = SecondaryAccessoryTheme.normalize(options.secondaryAccessoryTheme);
  const sleeveMatcher = undershirtSleeveMatcher(options);
  const variants = new Map();
  function variant(piece, color, asset = piece.element.itemAssetName, singleColor = false) {
    const key = [piece.slot, asset, color, singleColor].join('\0');
    if (!variants.has(key)) {
      const value = piece.slot === 'InnerPants' ? legLayerColorVariant(asset, color, options)
        : equipmentColorVariant(asset, color, options, { singleColor });
      const item = equipmentItem(value, options);
      variants.set(key, item?.origin !== 'unverified' && item?.slots.includes(piece.slot) &&
        item.semantic.colors.includes(color) && (!singleColor || item.semantic.colors.length === 1) ? value : null);
    }
    return variants.get(key);
  }
  const isTurtleneck = piece => ['NeckWear', 'Neckpad'].includes(piece.slot) &&
    /turtle/i.test(equipmentItem(piece.element.itemAssetName, options)?.displayName ?? piece.element.itemAssetName);
  const clothCover = piece => isTurtleneck(piece) || piece.slot === 'FaceWear' && isRecolorableBalaclava(piece.element.itemAssetName);
  function groupOf(piece) {
    const { slot, element: { itemAssetName: asset } } = piece;
    const stock = options.usingRawAccessoriesMod ? rawStockOriginal(asset) : asset;
    if (isWristTape(stock, slot) || isArmTape(stock, slot) && !isRawJamoItem(asset)) return null;
    if (slot === 'InnerShirt') return 'undershirt';
    if (slot === 'InnerPants') return 'legs';
    if (/^(Left|Right)HandWear$/.test(slot)) {
      const item = equipmentItem(asset, options);
      return item?.category === 'Gloves' || !item && /glove/i.test(asset) ? 'gloves' : null;
    }
    if (/^(Left|Right)WristWear$/.test(slot)) return 'wrist';
    if (/^(Left|Right)(Elbow|Bicep)Wear$/.test(slot)) return 'elbow';
    if (/^(Left|Right)ArmWear$/.test(slot)) {
      const item = equipmentItem(asset, options);
      if (!item || isRawJamoItem(asset) || (/sleeve/i.test(item.displayName) && !/tape/i.test(item.displayName))) return 'sleeves';
    }
    return null;
  }

  function plan(pieces, color) {
    const edits = pieces.map(piece => ({ ...piece, asset: variant(piece, color) }));
    return edits.every(edit => edit.asset) ? edits : null;
  }

  function compatible(loadouts, plan) {
    const edits = new Map();
    for (const edit of plan) {
      if (edit.element.itemAssetName === edit.asset) continue;
      if (!edits.has(edit.loadout)) edits.set(edit.loadout, new Map());
      edits.get(edit.loadout).set(edit.element, edit.asset);
    }
    for (const [index, changes] of edits) {
      const elements = loadouts[index].loadoutElements;
      const baseline = enforceEquipmentCompatibility(structuredClone(elements), options);
      const proposed = elements.map(element => ({ ...element, itemAssetName: changes.get(element) ?? element.itemAssetName }));
      if (enforceEquipmentCompatibility(proposed, options).some(issue => !baseline.some(old => isDeepStrictEqual(old, issue)))) return false;
    }
    return true;
  }
  const apply = changes => { for (const { element, asset } of changes) element.itemAssetName = asset; };
  const evidence = changes => changes.map(({ loadout, slot, asset }) => ({ loadout, slot, asset }));

  function sleevePairPlan(loadouts, pair, color) {
    const original = pair.map(piece => variant(piece, color, piece.original, true));
    const choices = pair.map((piece, side) => [...new Set([
      original[side],
      ...[...sleeveFallbacks, original[1-side]].filter(Boolean).map(asset => variant(piece, color, asset, true))
    ].filter(Boolean))]);
    const [left, right] = choices;
    // Try both current models, then preserve either model before trying replacements on both sides.
    const candidates = left.flatMap(a => right.map(b => [a,b])).sort((a,b) =>
      Number(b[0] === original[0]) + Number(b[1] === original[1]) -
      Number(a[0] === original[0]) - Number(a[1] === original[1]));
    for (const assets of candidates) {
      const edits = pair.map((piece, side) => ({...piece, asset: assets[side]}));
      if (compatible(loadouts, edits)) return edits;
    }
    return null;
  }

  return (loadouts, mainChoice, tapeChoice, tapeSlots, random, explicitItems = new Set(), palette, accentWeights = EVEN_ACCESSORY_COLOR_WEIGHTS) => {
    const neutrals = neutralAccessorySlots(palette);
    const mainColor = accessoryColorSlot(mainChoice,neutrals);
    const appearance = color => neutrals[color] ?? color;
    const mainAppearance = appearance(mainColor);
    const tapeColor = accessoryColorSlot(tapeChoice,neutrals);
    const tapeSlotColors = Object.fromEntries(Object.entries(tapeSlots).map(([slot,color])=>[slot,accessoryColorSlot(color,neutrals)]));
    const pieces = loadouts.flatMap((loadout, index) => loadout.loadoutElements
      .filter(element => typeof element?.itemAssetName === 'string')
      .map(element => ({ loadout: index, element, slot: slotOf(element), original: element.itemAssetName })));
    const pairs = [], coupled = new Set(), chosen = new Set(), pairingChanges = [];
    const sleevePairs = [], sleeveNotes = [], pairedSleeves = new Set();
    const linkedSleeves = new Set(loadouts.flatMap(({loadoutElements}) => sleeveMatcher.linked(loadoutElements)));
    for (const piece of pieces) if (explicitItems.has(piece.original)) chosen.add(piece.element);
    if (options.pairArmSleeves) {
      for (const [index] of loadouts.entries()) {
        const sleeves = pieces.filter(piece => piece.loadout === index && !linkedSleeves.has(piece.element) && worn(piece.original) &&
          groupOf(piece) === 'sleeves' && equipmentItem(piece.original, options));
        if (sleeves.length !== 2 || sleeves[0].slot === sleeves[1].slot) continue;
        sleevePairs.push(sleeves);
        for (const piece of sleeves) pairedSleeves.add(piece.element);
      }
    }
    for (const [index, loadout] of loadouts.entries()) {
      if (!loadout.loadoutElements.some(element => slotOf(element) === 'InnerShirt' && worn(element.itemAssetName))) continue;
      const shirts = pieces.filter(piece => piece.loadout === index && piece.slot === 'InnerShirt' && worn(piece.original));
      const necks = pieces.filter(piece => piece.loadout === index && worn(piece.original) && clothCover(piece));
      if (!necks.length || shirts.some(shirt => necks.some(neck => relaxedTeeNeckwearConflict(shirt.original, neck.original, options)))) continue;
      const pair = { shirts, pieces: [...shirts, ...necks], matched: false };
      pairs.push(pair);
      for (const piece of pair.pieces) coupled.add(piece.element);
    }
    recolorPlayerAccessories(loadouts, mainColor, tapeColor, tapeSlotColors, options,
      new Set([...coupled, ...chosen, ...pairedSleeves, ...linkedSleeves]),mainAppearance);

    for (const pair of pairs) {
      const colors = Object.keys(allowedAccents);
      // If the main roll cannot be shared, match the color the shirt already
      // has before considering an accent. Keep the existing outfit if neither fits.
      const current = colors.find(color => pair.shirts.every(shirt => variant(shirt, color) === shirt.original));
      const locked = pair.pieces.filter(piece => chosen.has(piece.element));
      const selectedColor = locked.length ? colors.find(color => locked.every(piece => variant(piece, color) === piece.original)) : null;
      for (const color of new Set([selectedColor, mainColor, current].filter(Boolean))) {
        const edits = plan(pair.pieces, color);
        if (!edits || !compatible(loadouts, edits)) continue;
        apply(edits);
        for (const edit of edits) {
          if (!chosen.has(edit.element) || edit.asset === edit.original) continue;
          const from = equipmentDisplayName(edit.original, options);
          const to = equipmentDisplayName(edit.asset, options);
          pairingChanges.push({ loadout: edit.loadout, slot: edit.slot, asset: edit.asset,
            note: `${from} changed to ${to} so the ${clothGroupLabel(pair.pieces).toLowerCase()} share a compatible color.` });
        }
        pair.matched = true;
        break;
      }
    }

    for (const pair of sleevePairs) {
      const edits = sleevePairPlan(loadouts, pair, mainColor);
      if (edits) apply(edits);
      else sleeveNotes.push({pieces:evidence(pair.map(piece => ({...piece,asset:piece.original}))),
        note:'Arm sleeves kept their colors because no verified matching pair fit the outfit in the main color.'});
    }

    const groups = new Map();
    let accentColor = null;
    const wornGroups = new Map();
    if (accentWeights && settings.enabled && settings.chance > 0) {
      for (const piece of pieces) {
        if (!worn(piece.original) || linkedSleeves.has(piece.element)) continue;
        const group = coupled.has(piece.element) ? 'undershirt' : groupOf(piece);
        if (!(settings.weights[group] > 0)) continue;
        if (!wornGroups.has(group)) wornGroups.set(group, []);
        wornGroups.get(group).push(piece);
      }
    }
    const accentChoices = wornGroups.size ? availableAccentColors(mainColor, palette, neutrals, accentWeights) : [];
    if (accentChoices.length && random() * 100 < settings.chance) {
      const color = accentChoices[pickIndex(accentChoices.length, random)];
      const candidates = [];
      for (const [id, pieces] of wornGroups) {
        if (pieces.some(piece => chosen.has(piece.element))) continue;
        let edits;
        if (id === 'sleeves' && sleevePairs.length) {
          const pairEdits = sleevePairs.map(pair => sleevePairPlan(loadouts, pair, color));
          const singles = plan(pieces.filter(piece => !pairedSleeves.has(piece.element)), color);
          if (singles && pairEdits.every(Boolean)) edits = [...pairEdits.flat(), ...singles];
          else sleeveNotes.push({pieces:evidence(pieces.map(piece => ({...piece, asset:piece.element.itemAssetName}))),
            note:'The arm sleeves kept their main-theme result because the accent could not be matched on both sides.'});
        } else edits = plan(pieces, color);
        if (edits?.some(edit => edit.asset !== edit.element.itemAssetName) && compatible(loadouts, edits)) {
          candidates.push({ id, edits, weight: settings.weights[id] });
        }
      }
      const count = candidates.length ? 1 + pickIndex(Math.min(3, candidates.length), random) : 0;
      while (candidates.length && groups.size < count) {
        const { id, edits } = pickWeightedGroup(candidates, random);
        if (!compatible(loadouts, edits)) continue;
        apply(edits);
        groups.set(id, evidence(edits));
        if (id === 'undershirt') for (const pair of pairs) pair.matched = true;
      }
      if (groups.size) accentColor = color;
    }

    sleeveNotes.push(...sleeveMatcher.match(loadouts).notes);
    const replacements = new Map();
    const edits = [];
    for (const { loadout, slot, original, element } of pieces) {
      if (element.itemAssetName === original) continue;
      replacements.set(original, element.itemAssetName);
      edits.push({ loadout, slot, oldItem: original, newItem: element.itemAssetName });
    }
    const unmatchedPairs = pairs.filter(pair => !pair.matched).map(pair =>
      evidence(pair.pieces.map(piece => ({ ...piece, asset: piece.original }))));
    return { replacements, tapeColor, tapeSlotColors, theme: { mainColor, accentColor, groups: Object.fromEntries(groups), unmatchedPairs, pairingChanges, sleeveNotes, edits } };
  };
}

function availableAccentColors(mainColor, palette, neutrals, weights) {
  const appearance = color => neutrals[color] ?? color;
  const shade = color => neutrals[color] ?? palette?.[color]?.toLowerCase() ?? color;
  const mainAppearance = appearance(mainColor);
  const positiveSlots = new Set(Object.entries(weights)
    .filter(([, weight]) => weight > 0).map(([color]) => accessoryColorSlot(color, neutrals)));
  const options = [...allowedAccents[mainAppearance]];
  const vanderbiltCharcoal = palette?.stockAsset === 'vander' && mainColor === 'primary' &&
    neutrals.primary === 'white' && neutrals.secondary === 'black';
  if (mainAppearance === 'black' && neutrals.primary === 'black') options.push('white');
  const shades = new Set([shade(mainColor)]);
  return options.map(color => accessoryColorSlot(color, neutrals)).filter(color => {
    const visibleShade = shade(color);
    if (!positiveSlots.has(color) || shades.has(visibleShade) ||
        (mainAppearance === 'black' && appearance(color) === 'white' && neutrals.primary !== 'black') ||
        (appearance(color) === 'black' && !(vanderbiltCharcoal && color === 'secondary'))) return false;
    shades.add(visibleShade);
    return true;
  });
}

// Later fixes can remove gear. Describe only accent groups and unmatched
// pairs that still exist in the exact outfit accepted by the save planner.
function clothGroupLabel(pieces) {
  const covers = [];
  if (pieces.some(piece => ['NeckWear', 'Neckpad'].includes(piece.slot))) covers.push('turtleneck');
  if (pieces.some(piece => piece.slot === 'FaceWear')) covers.push('balaclava');
  return covers.length ? 'Undershirt and ' + covers.join(' and ') : 'Undershirt';
}

export function accessoryThemePreview(theme, raw, extraSleeveNotes = []) {
  if (!theme && !extraSleeveNotes.length) return null;
  const plannedGroups = Object.entries(theme?.groups ?? {});
  const pairingChanges = theme?.pairingChanges ?? [];
  const unmatchedPairs = theme?.unmatchedPairs ?? [];
  const sleeveNotes = [...(theme?.sleeveNotes ?? []), ...extraSleeveNotes];
  if (!plannedGroups.length && !unmatchedPairs.length && !pairingChanges.length && !sleeveNotes.length) return { mainColor: theme.mainColor, accentColor: null, groups: [] };
  const loadouts = (JSON.parse(raw ?? 'null')?.loadouts ?? []).filter(loadout => loadout?.loadoutType === 'PlayerOnField' && Array.isArray(loadout.loadoutElements));
  const remains = pieces => pieces.every(({ loadout, slot, asset }) => loadouts[loadout]?.loadoutElements
    .some(element => slotOf(element) === slot && element.itemAssetName === asset));
  const groups = plannedGroups.filter(([, pieces]) => remains(pieces)).map(([id, pieces]) =>
    id === 'undershirt' ? clothGroupLabel(pieces) : SecondaryAccessoryTheme.groups[id]);
  const notes = [];
  for (const pair of unmatchedPairs.filter(remains)) notes.push(`${clothGroupLabel(pair)} kept their colors because a verified shared cloth color could not be applied.`);
  notes.push(...new Set(sleeveNotes.filter(({pieces}) => remains(pieces)).map(({note}) => note)));
  notes.push(...new Set(pairingChanges.filter(piece => remains([piece])).map(piece => piece.note)));
  if (!theme && !notes.length) return null;
  return {
    mainColor: theme?.mainColor ?? null, accentColor: groups.length ? theme.accentColor : null, groups,
    ...(notes.length ? { note: notes.join(' ') } : {}),
  };
}
