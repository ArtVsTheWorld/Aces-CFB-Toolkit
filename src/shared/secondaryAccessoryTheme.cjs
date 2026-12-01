(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SecondaryAccessoryTheme = api;
})(globalThis, () => {
  const groups = Object.freeze({
    undershirt: 'Undershirt and turtleneck',
    wrist: 'Wrist accessories',
    elbow: 'Elbow accessories',
    sleeves: 'Arm sleeves',
    legs: 'Leg base layer',
    gloves: 'Gloves',
  });
  const defaultChance = 30;
  const defaultWeights = Object.freeze({ gloves: 3, undershirt: 3, sleeves: 2, elbow: 2, wrist: 1, legs: 1 });
  const colors = { white: 'White', black: 'Black', primary: 'Team primary', secondary: 'Team secondary' };
  const describe = ({ mainColor, accentColor, groups }) => [
    colors[mainColor] + (accentColor ? ` + ${colors[accentColor]}` : ''),
    ...(groups?.length ? [groups.join(', ')] : []),
  ].join(' · ');
  function normalize(value = {}, enabledByDefault = false) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Choose valid Secondary Accessory Theme settings.');
    const { enabled = enabledByDefault, chance = defaultChance, groups: selected, weights = {} } = value;
    if (typeof enabled !== 'boolean') throw Error('Set Secondary Accessory Theme to On or Off.');
    if (!Number.isInteger(chance) || chance < 0 || chance > 100) throw Error('Secondary Accessory Theme chance must be a whole percentage from 0 to 100.');
    if (selected !== undefined && (!Array.isArray(selected) || selected.some(id => typeof id !== 'string' || !Object.hasOwn(groups, id)))) {
      throw Error('Choose supported Secondary Accessory Theme groups.');
    }
    if (!weights || typeof weights !== 'object' || Array.isArray(weights) ||
      Object.entries(weights).some(([id, weight]) => !Object.hasOwn(groups, id) || !Number.isSafeInteger(weight) || weight < 0)) {
      throw Error('Use non-negative whole numbers for supported Secondary Accessory Theme weights.');
    }
    return { enabled, chance, weights: Object.fromEntries(Object.entries(defaultWeights).map(([id, weight]) => [
      id, selected && !selected.includes(id) ? 0 : (weights[id] ?? weight),
    ])) };
  }

  function migrateControlValues(values) {
    for (const prefix of ['quickstart', 'patcher']) {
      for (const [group, weight] of Object.entries(defaultWeights)) {
        const legacyId = `${prefix}-secondary-accessory-${group}`;
        if (!Object.hasOwn(values, legacyId)) continue;
        const weightId = `${prefix}-secondary-accessory-weight-${group}`;
        if (!Object.hasOwn(values, weightId)) values[weightId] = values[legacyId] === false ? '0' : String(weight);
        delete values[legacyId];
      }
    }
  }
  return Object.freeze({ groups, defaultChance, defaultWeights, normalize, describe, migrateControlValues });
});
