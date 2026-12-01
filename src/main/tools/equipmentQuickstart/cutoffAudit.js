import {parseRef, sf} from '../equipment/openSave.js';
import {ACE_MID_LENGTH_CUTOFF, CUTOFF_PANTS, uniformItem} from '../equipment/core/uniformCompatibility.js';
import {POSITION_GROUPS, positionGroup} from '../../../shared/positionGroups.js';

const newCounts = () => ({outfits:0, regular:{before:0,after:0,gained:0}, midLength:{before:0,after:0,gained:0}});
const styles = {regular:CUTOFF_PANTS, midLength:ACE_MID_LENGTH_CUTOFF};
function pantsByOutfit(raw) {
  try {
    return JSON.parse(raw).loadouts.filter(outfit => outfit.loadoutType === 'PlayerOnField' &&
      Array.isArray(outfit.loadoutElements)).map(outfit => uniformItem(outfit.loadoutElements,'OuterPants'));
  } catch { return []; }
}
function countOutfit(counts, before, after) {
  counts.outfits++;
  for (const [cut, asset] of Object.entries(styles)) {
    if (before === asset) counts[cut].before++;
    if (after === asset) {
      counts[cut].after++;
      if (before !== asset) counts[cut].gained++;
    }
  }
}
function addShares(counts) {
  for (const cut of Object.keys(styles)) counts[cut].finalShare = counts.outfits ? counts[cut].after / counts.outfits : 0;
  return counts;
}

// Read the stored, accepted draft after capacity checks. Donor-protected,
// remembered and otherwise unchanged players still count in the final share.
export function quickstartCutoffAudit(players, visuals, visualsTableId, recipients, original, options) {
  const total = newCounts(), positions = new Map();
  for (const row of recipients) {
    const player = players[row], ref = parseRef(sf(player,'CharacterVisuals'));
    if (ref?.tableId !== visualsTableId) continue;
    const beforeRaw = original.get(ref.row), afterRaw = sf(visuals[ref.row],'RawData');
    const before = pantsByOutfit(beforeRaw), after = beforeRaw === afterRaw ? before : pantsByOutfit(afterRaw);
    const group = positionGroup(sf(player,'Position'));
    if (!positions.has(group)) positions.set(group,newCounts());
    for (const [index, asset] of after.entries()) {
      countOutfit(total,before[index],asset);
      countOutfit(positions.get(group),before[index],asset);
    }
  }
  return {
    ...addShares(total), targets:options.cutoffPantsFix ? options.cutoffPantsCaps : null,
    midLengthTarget:options.usingAceEquipmentMod ? options.cutoffMidLengthPercent : null,
    positions:POSITION_GROUPS.filter(position => positions.has(position)).map(position => ({
      position, ...addShares(positions.get(position))
    }))
  };
}
