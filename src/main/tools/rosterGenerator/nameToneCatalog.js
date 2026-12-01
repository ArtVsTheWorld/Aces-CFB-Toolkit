import { mixNamePools } from './appearanceMixes.js';
import { FBS_NAME_FREQUENCIES, nameKey, standardRosterNames } from './namePoolData.js';
import { stripSuffix } from '../commentary/matcher.js';

export const NAME_TONE_LABELS = Object.freeze({ light: 'Light', medium: 'Medium', dark: 'Dark', any: 'Any Tone' });
const tones = ['light', 'medium', 'dark'];
const mixes = ['latino', 'polynesian'];
const cache = new WeakMap();
const pools = new WeakMap();
const requestedNoLight = new Set(['andre', 'deandre', 'malik', 'tyrone', 'xavier']);
// These spellings have fewer observations but still occur on non-Light
// players in both generated cohorts and never occur on Light players.
const reviewedNoLight = new Set(['davon', 'deshawn', 'javon', 'trevon', 'tyrese']);

export function nameToneBucket(tone) {
  if (!Number.isInteger(tone) || tone < 1 || tone > 8) throw Error('Invalid skin tone for roster name selection.');
  return tone <= 3 ? 'light' : tone <= 5 ? 'medium' : 'dark';
}

const surnameParts = name => stripSuffix(name).split(/[-\u2010-\u2015]/u).map(part => part.trim());
const givenSpelling = name => nameKey(name).replace(/['\s\u002d\u2010-\u2015]/gu, '');

export function rosterNameToneCatalog(catalog) {
  if (cache.has(catalog)) return cache.get(catalog);
  const byKind = { first: new Map(), last: new Map() };
  const entriesByKind = { first: new Map(), last: new Map() };
  const givenSpellingCounts = new Map();
  function observation(kind, name, bucket, count) {
    const key = nameKey(name);
    if (!key) return;
    const counts = byKind[kind].get(key) ?? { light: 0, medium: 0, dark: 0 };
    counts[bucket] += count;
    byKind[kind].set(key, counts);
  }
  for (const appearance of catalog.appearances ?? []) {
    const {firstToken, skinTone, source} = appearance;
    if (!firstToken || !Number.isInteger(skinTone) || skinTone < 1 || skinTone > 8) continue;
    const bucket = nameToneBucket(skinTone);
    observation('first', firstToken, bucket, 1);
    const key = givenSpelling(firstToken);
    const evidence = givenSpellingCounts.get(key) ?? { light: 0, nonLight: 0, cohorts: new Map() };
    if (bucket === 'light') evidence.light++;
    else {
      evidence.nonLight++;
      if (Number.isInteger(source)) evidence.cohorts.set(source, (evidence.cohorts.get(source) ?? 0) + 1);
    }
    givenSpellingCounts.set(key, evidence);
  }
  // The historical surname totals put tone 5 in Dark. Our bundled legacy
  // observation cohort contains no tone-5 players. Drop ambiguous totals for
  // other cohorts rather than mislabel those surnames.
  const oldSurnameCountsUsable = catalog.names.lastByToneIncludesFive === true ||
    !(catalog.appearances ?? []).some(appearance => appearance.skinTone === 5);
  if (oldSurnameCountsUsable) for (const tone of tones) {
    for (const [name, count] of Object.entries(catalog.names.lastByTone?.[tone] ?? {})) observation('last', name, tone, count);
  }
  function lightEligibility(spelling) {
    const observed = givenSpellingCounts.get(spelling);
    const light = observed?.light ?? 0, nonLight = observed?.nonLight ?? 0;
    const cohortCounts = [...(observed?.cohorts.values() ?? [])];
    let reason = null;
    if (requestedNoLight.has(spelling)) reason = 'Requested No Light exclusion';
    else if (light === 0 && cohortCounts.length >= 2) {
      if (nonLight >= 14 && cohortCounts.filter(count => count >= 3).length >= 2)
        reason = 'At least 14 non-Light observations across two generated cohorts';
      else if (reviewedNoLight.has(spelling))
        reason = 'Reviewed non-Light observations from both generated cohorts';
    }
    return { light, nonLight, cohorts: cohortCounts.length, reason };
  }
  function entry(kind, name) {
    const key = nameKey(name);
    if (entriesByKind[kind].has(key)) return entriesByKind[kind].get(key);
    const counts = byKind[kind].get(key) ?? { light: 0, medium: 0, dark: 0 };
    const ordered = [...tones].sort((a, b) => counts[b] - counts[a]);
    const leading = ordered[0], total = tones.reduce((sum, tone) => sum + counts[tone], 0);
    // Dark is the largest group in these cohorts. Its automatic tag needs
    // more evidence so a small all-Dark sample does not decide eligibility.
    const supported = total >= (leading === 'dark' ? 16 : 8) &&
      counts[leading] / total >= (leading === 'dark' ? 0.95 : 0.90);
    const spelling = kind === 'first' ? givenSpelling(name) : null;
    const explicit = spelling === 'daquan';
    const lightRule = spelling ? lightEligibility(spelling) : null;
    const tag = explicit ? 'dark' : supported && !(leading === 'light' && lightRule?.reason) ? leading : 'any';
    const broad = total >= 8 && counts[ordered[1]] >= 3 && counts[ordered[1]] / total >= 0.15;
    const value = { name: key === 'daquan' && explicit ? 'DaQuan' : name, tag, review: tag === 'any' && !broad,
      evidence: explicit ? 'Explicit override' : supported ? 'Historical generated roster association'
        : broad ? 'Observed across tone groups' : 'Limited or uncertain historical evidence',
      counts, lightEligibility: lightRule,
      fbsCount: FBS_NAME_FREQUENCIES.national[kind][key]?.[1] ?? 0, mixes: {}, standard: false };
    entriesByKind[kind].set(key, value);
    return value;
  }
  for (const kind of ['first', 'last']) {
    for (const name of standardRosterNames(catalog, kind)) {
      entry(kind, name).standard = true;
      if (kind === 'last') for (const part of surnameParts(name)) entry(kind, part);
    }
  }
  // Existing optional appearance mixes generate tone 4 or 5. Their curated
  // name sets remain intact and carry their own visible eligibility tags.
  if (catalog.names.first?.length) for (const mix of mixes) {
    const optional = mixNamePools(catalog, mix);
    for (const kind of ['first', 'last']) for (const name of optional[kind]) {
      entry(kind, name).mixes[mix] = 'medium';
      if (kind === 'last') for (const part of surnameParts(name)) entry(kind, part).mixes[mix] = 'medium';
    }
  }
  cache.set(catalog, entriesByKind);
  return entriesByKind;
}

export function rosterNameEligible(catalog, kind, name, mix, tone) {
  const bucket = nameToneBucket(tone);
  const entries = rosterNameToneCatalog(catalog)[kind];
  const matches = value => {
    const entry = entries.get(nameKey(value));
    if (bucket === 'light' && entry?.lightEligibility?.reason) return false;
    const tag = mix === 'standard' ? entry?.tag : entry?.mixes[mix];
    return tag === 'any' || tag === bucket;
  };
  return matches(name) && (kind === 'first' || surnameParts(name).every(matches));
}

export function rosterToneNamePools(catalog, mix, tone) {
  const key = mix + ':' + nameToneBucket(tone);
  if (!pools.has(catalog)) pools.set(catalog, new Map());
  const byTone = pools.get(catalog);
  if (!byTone.has(key)) {
    const optional = mixNamePools(catalog, mix);
    const eligible = kind => (optional?.[kind] ?? standardRosterNames(catalog, kind))
      .filter(name => rosterNameEligible(catalog, kind, name, mix, tone));
    const first = eligible('first'), last = eligible('last');
    if (!first.length || !last.length) throw Error('No approved names match this roster appearance mix and skin tone.');
    byTone.set(key, { first: Object.freeze(first), last: Object.freeze(last) });
  }
  return byTone.get(key);
}

export function validateRosterNameToneCatalog(catalog) {
  for (const [mix, available] of [['standard', [1,2,3,4,5,6,7,8]], ...mixes.map(mix => [mix,[4,5]])]) {
    const optional = mixNamePools(catalog, mix);
    for (const kind of ['first','last']) for (const name of optional?.[kind] ?? standardRosterNames(catalog, kind)) {
      if (!available.some(tone => rosterNameEligible(catalog, kind, name, mix, tone)))
        throw Error('Roster name has no matching skin tone: ' + name);
    }
    for (const tone of available) {
      const { first, last } = rosterToneNamePools(catalog, mix, tone);
      if (first.length < 100 || last.length < 100) throw Error('A roster skin-tone bucket needs more eligible names.');
    }
  }
}
