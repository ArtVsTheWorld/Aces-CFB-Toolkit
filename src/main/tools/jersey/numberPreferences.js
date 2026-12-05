import RULES from './core/rules.js';

const preferences = new WeakMap();

export function normalizeNumberPreferences(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Choose valid new-number preferences.');
  for (const [position, weights] of Object.entries(value)) {
    if (!Object.hasOwn(RULES, position) || !Array.isArray(weights) || weights.length !== 10 ||
        weights.some(weight => !Number.isInteger(weight) || weight < 0 || weight > 100) || !weights.some(Boolean)) {
      throw Error('Custom position weights require ten whole numbers from 0 to 100 and at least one positive weight.');
    }
  }
  return Object.fromEntries(Object.entries(value).map(([position, weights]) => [position,[...weights]]));
}

export function applyNumberPreferences(players, value) {
  const configured = normalizeNumberPreferences(value);
  for (const player of players) preferences.set(player,configured[player.Position]);
}

export const hasNumberPreferences = player => preferences.has(player) && Boolean(preferences.get(player));

// Draw each eligible decade once. Keep saved number order within a decade and
// leave zero-weight decades available after the positive-weight decades.
export function preferredNewNumberOrder(player, eligible, random) {
  const weights = preferences.get(player);
  if (!weights || eligible.length < 2) return eligible;
  const buckets = Map.groupBy(eligible,number => Math.floor(number / 10));
  const active = [...buckets.keys()].filter(decade => weights[decade] > 0);
  const ordered = [];
  while (active.length) {
    let roll = active.length > 1 ? random() * active.reduce((sum,decade) => sum + weights[decade],0) : 0;
    const index = active.findIndex(decade => (roll -= weights[decade]) < 0);
    const [selected] = active.splice(index < 0 ? active.length-1 : index,1);
    ordered.push(...buckets.get(selected));
  }
  return [...ordered,...eligible.filter(number => !weights[Math.floor(number / 10)])];
}
