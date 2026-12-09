import {weightPounds} from '../../../shared/playerMeasurements.js';

// The save calls Lean "Freshman". This is the in-game visual order.
const builds = ['Freshman','Thin','Standard','Muscular','Heavy'];
export const buildLabel = value => value === 'Freshman' ? 'Lean' : value;
export const knownBuild = value => builds.includes(value);

function weighted(choices, random) {
  let roll = random() * choices.reduce((total, choice) => total + choice.weight, 0);
  for (const choice of choices) {
    roll -= choice.weight;
    if (roll <= 0) return choice.value;
  }
  return choices.at(-1)?.value;
}

export function bodyTypeOdds(height, storedWeight) {
  if (!Number.isInteger(height) || height < 60 || height > 90 || !Number.isInteger(storedWeight)) return [];
  const pounds = weightPounds(storedWeight);
  if (pounds === null || storedWeight > 255) return [];
  const adjustedWeight = pounds + 5 * (73 - height);
  const bands = [[172,16],[190,20],[224,30],[278,24]];
  for (const [index, [midpoint, width]] of bands.entries()) {
    const lower = midpoint - width / 2;
    if (adjustedWeight <= lower) return [{value:builds[index],weight:1}];
    if (adjustedWeight < lower + width) {
      const t = (adjustedWeight - lower) / width;
      const upperWeight = t * t * (3 - 2 * t);
      return [{value:builds[index],weight:1-upperWeight},{value:builds[index+1],weight:upperWeight}];
    }
  }
  return [{value:builds.at(-1),weight:1}];
}

export function chooseBodyType(height, storedWeight, position, random = Math.random) {
  return weighted(bodyTypeOdds(height, storedWeight), random) ?? null;
}

export function bodyTypeNeedsMeasurementReview(current, height, storedWeight) {
  const index = builds.indexOf(current);
  const candidates = bodyTypeOdds(height, storedWeight).filter(choice => choice.weight > 0);
  return index >= 0 && candidates.length > 0
    && candidates.every(choice => index - builds.indexOf(choice.value) >= 3);
}

const numbered = (prefix, first, last) => Array.from({length:last-first+1}, (_, index) => `${prefix} ${first+index}`);
// Labels are indexed by SAVE ID. Two holes are deliberately excluded from rolls.
export const animationStyles = {
  bcCarryStyle: {label:'Ball Carry Style', names:['Default','Traditional','High and Tight','Loosey Goosey','Loaf of Bread','Awkward']},
  bcLocomotionStyle: {label:'Run Style', names:['Default',null,'Heavy','Textbook','Athletic','Bruiser','Sprinter','Lanky','Agile','Generic','Short Stride']},
  qbShotgunStance: {label:'QB Shotgun Stance', names:['Default','Aggressive Lean','Slight Lean','Stoic','Chill','Alert','Captain','Here We Go','Fundamental','Offset Low Hands','Offset Short Clap','Offset Big Clap','Even Close','Even Low Hands','Even Short Clap','Even Big Clap','Laid Back','On Guard','Generic 2','Generic 3','Too Cool','Basic','Wide Hands','Balanced Clap','Right FF Clap']},
  qbUnderCenterStance: {label:'QB Under Center Stance', names:['Default','Classic','Lean In','On Go','Ready','Tall','Survey','Super Low','The General','Ready Set','Head Up','Balanced']},
  hb2PtStance: {label:'HB 2-Point Stance', names:['Default','Hands on Knees','Wide Base','Hands on Thighs','Straight Up']},
  wr2PtStance: {label:'WR 2-Point Stance', names:['Default','Low Hands','Low Fist','Low Hand Lean','Upright Hands on Thigh','Hands Crossed Lean','Slight Lean','Hands Out','Upright Low Fist','Old Skool','Stacked Hands','Upright Low Hands','Relaxed Lean','Upright Action','Upright Relaxed','Compact','All Pro','Hands Crossed Upright','Runner','Conventional','Unconventional']},
  lb2PtStance: {label:'LB 2-Point Stance', names:['Default','Mike','Wide Base','Low Wide Base','Hands on Thighs','Hands on Thighs Upright']},
  db2PtStance: {label:'CB 2-Point Stance', names:['Default','Locked In','Low Drive','Wide Base','Slight Lean']},
  qbThrowStyle: {label:'QB Throw Style', names:[
    'Default', ...numbered('Over the Top',1,5), ...numbered('Three Quarters',1,3), ...numbered('Lower Three Quarters',1,2),
    ...numbered('Over the Top',6,7), ...numbered('Three Quarters',4,5), 'Over The Top',null,'Low Three Quarters',
    ...numbered('Over the Top',8,10), ...numbered('High Three Quarters',1,2),'Low Three Quarters 1',
    ...numbered('High Three Quarters',3,5),'Over the Top 11', ...numbered('High Three Quarters',6,8),'Over the Top 12',
    ...numbered('High Three Quarters',9,10), ...numbered('Over the Top',13,15), ...numbered('High Three Quarters',11,12),
    ...numbered('Over the Top',16,17), ...numbered('High Three Quarters',13,14),'Low Three Quarters 2'
  ]}
};

const carriers = new Set(['QB','HB','FB','WR','TE','CB','FS','SS']);
export const canRollBallCarryStyle = position => carriers.has(position);
export const LOAF_OF_BREAD = 4;
const stances = {
  QB:['qbThrowStyle','qbShotgunStance','qbUnderCenterStance'], HB:['hb2PtStance'], WR:['wr2PtStance'],
  LOLB:['lb2PtStance'], MLB:['lb2PtStance'], ROLB:['lb2PtStance'], CB:['db2PtStance']
};
const linemen = new Set(['LT','LG','C','RG','RT','DT','LE','RE']);

function styleWeight(key, id, name, {position, height, build}) {
  if (id === 0) return 1;
  if (key === 'bcCarryStyle') return [1,12,15,2,0.5,0.5][id];
  if (key === 'bcLocomotionStyle') {
    const heavy = build === 'Heavy' || linemen.has(position);
    const power = build === 'Muscular' || position === 'FB';
    if (id === 2) return heavy ? 10 : 0.5;
    if (id === 5) return heavy || power ? 8 : 1;
    if (id === 6 || id === 8) return heavy ? 0.5 : power ? 2 : 8;
    if (id === 7) return height >= 76 && !heavy ? 7 : 0.5;
    if (id === 10) return height <= 71 ? 6 : 1;
    return 6;
  }
  if (key === 'qbThrowStyle') return /^(Low|Lower)/.test(name) ? 1 : 4;
  if (key === 'qbUnderCenterStance' && id === 5) return height >= 75 ? 6 : 1;
  if (/Too Cool|Unconventional|Super Low|Old Skool/.test(name)) return 1;
  return 4;
}

export function rollAnimations(current, player, replaceExisting, random = Math.random, {repairOnly = false, assignLoaf = false} = {}) {
  const keys = ['bcLocomotionStyle', ...(carriers.has(player.position) ? ['bcCarryStyle'] : []),
    ...(stances[player.position] ?? [])];
  const animations = {...current}, changes = [];
  for (const key of keys) {
    const {label, names} = animationStyles[key];
    const before = Object.hasOwn(current, key) ? current[key] : 0;
    const defaultAlias = key === 'qbThrowStyle' && before === 16;
    const known = Number.isInteger(before) && Boolean(names[before]);
    const runStyle = key === 'bcLocomotionStyle';
    const heavy = player.build === 'Heavy';
    const bruiser = (weightPounds(player.weight) ?? 0) >= 220;
    const runStyleAllowed = value => (value !== 2 || heavy) && (value !== 5 || bruiser) && (!heavy || value === 2 || value === 5);
    const repair = runStyle && known && !runStyleAllowed(before);
    if ((!known && !defaultAlias) || (!repair && (repairOnly || !replaceExisting && before !== 0))) continue;
    if (key === 'bcCarryStyle' && before === LOAF_OF_BREAD) continue;
    const choices = names.flatMap((name, value) => name && value !== 0 &&
      !(runStyle && !runStyleAllowed(value)) && !(key === 'bcCarryStyle' && value === LOAF_OF_BREAD)
      ? [{value, weight:styleWeight(key,value,name,player)}] : []);
    if (!runStyle || !heavy) {
      const total = choices.reduce((sum, choice) => sum + choice.weight, 0);
      choices.unshift({value:0,weight:total/9});
    }
    const next = key === 'bcCarryStyle' && assignLoaf ? LOAF_OF_BREAD : weighted(choices, random);
    if (next === before) continue;
    if (next === 0) delete animations[key];
    else animations[key] = next;
    changes.push({label, before:defaultAlias ? 'Default' : names[before], after:names[next]});
  }
  return {animations, changes};
}
