// The first color is the outer sleeve and the second is the inner band.
import { ACE_162_ITEMS } from './aceInventory.js';

const colors = new Map([
  ['GearArmSleeve_NikeProDriFitSleeve2_Black', ['black', 'primary']],
  ['GearArmSleeve_NikeProDriFitSleeve2a_Black', ['black', 'secondary']],
  ['GearArmSleeve_NikeProDriFitSleeve2_TeamColor', ['primary', 'secondary']],
  ['GearArmSleeve_NikeProDriFitSleeve2_SecondaryColor', ['secondary', 'primary']],
  ...ACE_162_ITEMS.filter(item => item.itemName.includes('_DoubleSleeve_')).map(item =>
    [item.itemName, item.itemName.toLowerCase().split('_').slice(-2)])
]);
const assets = new Map([...colors].map(([asset, pair]) => [pair.join(':'), asset]));
const orderedById = new Map([...colors].map(([asset, pair]) => [asset.toLowerCase(), pair]));
const teamColors = new Set(['primary', 'secondary']);

export const doubleSleeveColors = asset => orderedById.get(String(asset ?? '').toLowerCase());
export const isTeamOuterDoubleSleeve = asset => teamColors.has(doubleSleeveColors(asset)?.[0]);

export function doubleSleeveVariant(asset, color, { singleColor, teamOuterOnly } = {}) {
  const [outer, inner] = doubleSleeveColors(asset) ?? [];
  if (!outer || teamOuterOnly && !teamColors.has(color)) return null;
  if (singleColor) return assets.get(color + ':' + color) ?? null;
  if (outer === color) return assets.get(outer + ':' + inner);
  // Keep the other color. When it already equals the requested color, swap the layers.
  return assets.get(color + ':' + (color === inner ? outer : inner)) ?? null;
}
