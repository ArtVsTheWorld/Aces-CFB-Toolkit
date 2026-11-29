const styles = new Map();
for (const direction of ['North', 'NorthEast', 'East', 'SouthEast', 'South', 'SouthWest', 'West', 'NorthWest']) {
  const variants = {
    white: 'Towel_' + direction,
    ace: 'Ace_Towel_' + direction + '_Black',
    raw: 'Towel_RAW_Black_' + direction + '_V217'
  };
  for (const asset of Object.values(variants)) styles.set(asset, variants);
}
const stringTowel = {white:'Towel2_South',ace:'Ace_Towel2_South_Black'};
for (const asset of Object.values(stringTowel)) styles.set(asset, stringTowel);

export const isRecolorableTowel = asset => styles.has(asset);
export const towelColor = asset => styles.has(asset) ? (styles.get(asset).white === asset ? 'white' : 'black') : undefined;
export const towelTheme = theme => theme === 'black' ? 'black' : 'white';
export const sameTowelStyle = (asset, other) => styles.has(asset) && styles.get(asset) === styles.get(other);

export function towelColorVariant(asset, color, options = {}) {
  const variants = styles.get(asset);
  if (!variants) return null;
  if (color === 'white') return variants === stringTowel && !options.usingUnlockedMod && !options.usingAceEquipmentMod ? null : variants.white;
  if (color !== 'black') return null;
  const ace = options.usingAceEquipmentMod ? variants.ace : undefined;
  const raw = options.usingRawAccessoriesMod ? variants.raw : undefined;
  return asset === raw ? raw : ace ?? raw ?? null;
}
