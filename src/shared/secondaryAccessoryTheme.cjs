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
  const defaultChance = 10;
  const colors = { white: 'White', black: 'Black', primary: 'Team primary', secondary: 'Team secondary' };
  const describe = ({ mainColor, accentColor, groups }) => [
    colors[mainColor] + (accentColor ? ` + ${colors[accentColor]}` : ''),
    ...(groups?.length ? [groups.join(', ')] : []),
  ].join(' · ');
  function normalize(value = {}, enabledByDefault = false) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Choose valid Secondary Accessory Theme settings.');
    const { enabled = enabledByDefault, chance = defaultChance, groups: selected = Object.keys(groups) } = value;
    if (typeof enabled !== 'boolean') throw Error('Set Secondary Accessory Theme to On or Off.');
    if (!Number.isInteger(chance) || chance < 0 || chance > 100) throw Error('Secondary Accessory Theme chance must be a whole percentage from 0 to 100.');
    if (!Array.isArray(selected) || selected.some(id => typeof id !== 'string' || !Object.hasOwn(groups, id))) throw Error('Choose supported Secondary Accessory Theme groups.');
    return { enabled, chance, groups: [...new Set(selected)] };
  }
  return Object.freeze({ groups, defaultChance, normalize, describe });
});
