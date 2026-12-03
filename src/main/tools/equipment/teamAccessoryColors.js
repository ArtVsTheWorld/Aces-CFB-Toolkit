import fs from 'node:fs';
import {teamBackgroundColor} from '../../services/teamColors.js';
import {sf} from './openSave.js';

// SDK/game head 4340124. First Current Official home jersey in TeamVisuals:
// use the jersey's ItemPalette when present, otherwise resolve Team_PaletteSlot.
const normalizeAsset = value => String(value ?? '').trim().toLowerCase();
const csv = fs.readFileSync(new URL('./stockHomeAccessoryColors.csv', import.meta.url), 'utf8');
const stockHomeColors = new Map(csv.trim().split(/\r?\n/).slice(1).map(line => {
  const [index, asset, primary, secondary] = line.split(',');
  return [normalizeAsset(asset), {index:Number(index),primary:'#'+primary.toLowerCase(),secondary:'#'+secondary.toLowerCase()}];
}));

export function accessoryOklab(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex ?? '')) return null;
  const [r,g,b] = hex.slice(1).match(/../g).map(byte => {
    const value = parseInt(byte,16)/255;
    return value <= .04045 ? value/12.92 : ((value+.055)/1.055)**2.4;
  });
  const l = Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b);
  const m = Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b);
  const s = Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  const lightness = .2104542553*l+.7936177850*m-.0040720468*s;
  const chroma = Math.hypot(1.9779984951*l-2.4285922050*m+.4505937099*s,
    .0259040371*l+.7827717662*m-.8086757660*s);
  return {lightness,chroma};
}

export function accessoryNeutral(hex) {
  const color = accessoryOklab(hex);
  if (!color) return null;
  if (color.lightness <= .375 && color.chroma <= .020) return 'black';
  if (color.lightness >= .855 && color.chroma <= .028) return 'white';
  return null;
}

export function neutralAccessorySlots(palette) {
  return {primary:accessoryNeutral(palette?.primary),secondary:accessoryNeutral(palette?.secondary)};
}

export function accessoryColorSlot(color, neutrals) {
  if (color !== 'black' && color !== 'white') return color;
  return ['primary','secondary'].find(slot => neutrals[slot] === color) ?? color;
}

export function accessorySwatches(record) {
  const teamBuilder = [true, 1, 'true', '1'].includes(sf(record, 'IsTeamBuilder'));
  const uniform = normalizeAsset(sf(record, 'UniformAssetName'));
  const team = normalizeAsset(sf(record, 'AssetName'));
  const stock = stockHomeColors.get(uniform || team);
  if (!teamBuilder && stock?.index === Number(sf(record, 'TeamIndex')) && (!uniform || !team || uniform === team)) {
    return {primary:stock.primary,secondary:stock.secondary,source:'stock-home',stockAsset:uniform || team};
  }
  return {
    primary:teamBackgroundColor(record),
    secondary:teamBackgroundColor(record,'2'),
    source:teamBuilder ? 'teambuilder' : 'save-fallback',
  };
}
