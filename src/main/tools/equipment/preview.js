import { equipmentDisplayName, equipmentItem, mouthpieceDisplayValue } from "./catalog.js";

import { aceItem } from "./aceInventory.js";
import { specterItem } from "./specterInventory.js";
import MapperEditor from "../../../shared/mapperEditor.cjs";

const equipmentSource = (asset, options) => specterItem(asset) ? "Specter’s Helmets & Visors" : options?.usingAceEquipmentMod && aceItem(asset) ? "Ace’s Equipment Additions" : undefined;

export const MAX_EQUIPMENT_PREVIEW_ROWS = 1000;

const SLOT_LABELS = Object.freeze({ HeadWear: "Helmet", FaceMask: "Facemask", FaceWear: "Face Covering", FacePaint: "Facepaint", MouthWear: "Mouthpiece", NeckWear: "Turtleneck", Neckpad: "Neckwear", InnerShirt: "Undershirt", OuterShirt: "Jersey", OuterPants: "Pants", InnerPants: "Leg Base Layer", InnerSocks: "Socks", WaistWear: "Waist Gear", WaistWearOverride: "Handwarmer Position", LeftArmWear: "Left Arm Sleeve", RightArmWear: "Right Arm Sleeve", LeftElbowWear: "Left Elbow Gear", RightElbowWear: "Right Elbow Gear", LeftHandWear: "Left Glove / Hand Gear", RightHandWear: "Right Glove / Hand Gear", LeftShoe: "Left Cleat", RightShoe: "Right Cleat", LeftThighWear: "Left Thigh Pad", RightThighWear: "Right Thigh Pad" });
const gearLabel = (asset, slot, options) => { const label = slot === "MouthWear" ? mouthpieceDisplayValue(asset, options) : equipmentDisplayName(asset, options); return label === asset && MapperEditor.nonePlaceholder(asset) ? "None" : label; };

// Presentation only. Exact saved IDs and complete blobs stay in the CSV audit.
export function equipmentPreviewChanges(beforeRaw, afterRaw, options, removals = []) {
  const describe = raw => {
    const entries = new Map(), counts = new Map();
    for (const loadout of JSON.parse(raw)?.loadouts ?? []) {
      // Tattoo repair normalizes these aliases without changing the outfit.
      // Compare like layers so unchanged gear isn't shown as removed and added.
      let { loadoutCategory: category = "", loadoutType: type = "" } = loadout;
      if (type === "PlayerOnField" && ["GearOnly", "PlayerOnField"].includes(category)) category = "";
      if (category === "Base" && type === "loadoutElements") type = "";
      const identity = `${category ?? ""}|${type ?? ""}`, number = (counts.get(identity) ?? 0) + 1;
      counts.set(identity, number);
      const slots = new Map();
      for (const element of loadout.loadoutElements ?? []) {
        const asset = element?.itemAssetName;
        if (typeof asset !== "string") continue;
        let slot = element.slotType ?? element.slot;
        if (!slot) {
          const knownSlots = equipmentItem(asset, options)?.slots;
          slot = knownSlots?.length === 1 ? knownSlots[0] : "Equipment";
        }
        const ordinal = (slots.get(slot) ?? 0) + 1;
        if (!MapperEditor.nonePlaceholder(asset)) slots.set(slot, ordinal);
        entries.set(JSON.stringify([identity, number, slot, ordinal]), { slot, asset });
      }
    }
    return entries;
  };
  try {
    const before = describe(beforeRaw), after = describe(afterRaw), changes = new Map();
    for (const key of new Set([...before.keys(), ...after.keys()])) {
      const oldItem = before.get(key), newItem = after.get(key);
      if (oldItem?.asset === newItem?.asset) continue;
      if ((!oldItem && MapperEditor.nonePlaceholder(newItem?.asset)) || (!newItem && MapperEditor.nonePlaceholder(oldItem?.asset))) continue;
      const slot = newItem?.slot ?? oldItem.slot;
      const currentSource = equipmentSource(oldItem?.asset,options), proposedSource = equipmentSource(newItem?.asset,options);
      const type = (slot === "NeckWear" && (currentSource || proposedSource) ? "Neckwear" : SLOT_LABELS[slot]) ?? slot.replace(/([a-z])([A-Z])/g, "$1 $2");
      const removed = !newItem && removals.some(removal => removal.slot === slot && (removal.originalItem ?? removal.oldItem) === oldItem.asset);
      const change = {
        type: removed ? "Remove Specific Item(s)" : type,
        currentValue: oldItem ? (removed ? type + ": " : "") + gearLabel(oldItem.asset, slot, options) : "Not Equipped",
        proposedValue: newItem ? gearLabel(newItem.asset, slot, options) : "Not Equipped",
        ...(currentSource ? { currentSource } : {}), ...(proposedSource ? { proposedSource } : {}),
      };
      // Collapse identical changes across duplicate on-field loadouts.
      changes.set(JSON.stringify(change), change);
    }
    return [...changes.values()];
  } catch { return []; }
}

export function limitEquipmentPreview(rows) {
  return rows.slice(0, MAX_EQUIPMENT_PREVIEW_ROWS);
}

export function groupPatcherPreviewRows(rows, themeRows = []) {
  const players = new Map();
  function playerFor(change) {
    let player = players.get(change.row);
    if (!player) {
      player = { row: change.row, team: change.team, player: change.player, position: change.position, classYear: change.classYear, redshirtStatus: change.redshirtStatus, overall: change.overall, changes: [] };
      players.set(change.row, player);
    }
    return player;
  }
  for (const change of rows) {
    const player = playerFor(change);
    player.changes.push({ type: change.type, currentValue: change.currentValue, proposedValue: change.proposedValue });
  }
  for (const change of themeRows) {
    if (players.has(change.row) || change.accessoryTheme.note) playerFor(change).accessoryTheme = change.accessoryTheme;
  }
  return [...players.values()];
}

// Keep exact source/target blobs in the CSV; this shorter column makes the
// affected gear slots scannable while also exposing loadout metadata changes.
export function summarizeVisualChanges(beforeRaw, afterRaw) {
  if (typeof beforeRaw !== "string" || typeof afterRaw !== "string") return "";
  try {
    const before = JSON.parse(beforeRaw), after = JSON.parse(afterRaw);
    const describe = parsed => {
      const entries = [], loadoutCounts = new Map();
      for (const loadout of parsed?.loadouts ?? []) {
        const identity = String(loadout?.loadoutType ?? loadout?.loadoutCategory ?? "Unnamed loadout");
        const number = (loadoutCounts.get(identity) ?? 0) + 1;
        loadoutCounts.set(identity, number);
        const prefix = `${identity} #${number}`;
        entries.push([`${prefix} category`, loadout?.loadoutCategory], [`${prefix} type`, loadout?.loadoutType]);
        const slotCounts = new Map();
        for (const element of loadout?.loadoutElements ?? []) {
          const slot = String(element?.slotType ?? "Unnamed slot");
          const slotNumber = (slotCounts.get(slot) ?? 0) + 1;
          slotCounts.set(slot, slotNumber);
          entries.push([`${prefix} ${slot} #${slotNumber}`, element?.itemAssetName]);
        }
      }
      return entries;
    };
    const oldEntries = describe(before), newEntries = describe(after);
    const oldByKey = new Map(oldEntries), newByKey = new Map(newEntries);
    const summary = [...new Set([...oldByKey.keys(), ...newByKey.keys()])]
      .filter(key => oldByKey.get(key) !== newByKey.get(key))
      .map(key => {
        const describeAsset = asset => {
          const item = specterItem(asset) ?? aceItem(asset);
          return item ? `${item.displayName} · ${equipmentSource(asset,{usingAceEquipmentMod:true})} [${asset}]` : asset ?? "∅";
        };
        return `${key}: ${describeAsset(oldByKey.get(key))} → ${describeAsset(newByKey.get(key))}`;
      })
      .join("; ");
    return summary || (beforeRaw !== afterRaw ? "Equipment item names unchanged; RawData structure, metadata, or formatting changed (see BeforeRawData / AfterRawData)" : "");
  } catch { return "RawData changed (unable to summarize slots)"; }
}
