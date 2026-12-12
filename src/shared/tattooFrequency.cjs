(function (factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else globalThis.TattooFrequency = factory();
})(function () {
  const defaults = Object.freeze({
    QB: 10, HB: 25, FB: 15, WR: 25, TE: 25, OL: 15,
    EDGE: 30, DT: 30, LB: 30, DB: 25, K: 2, P: 2
  });
  const label = key => ({ EDGE: 'DE / EDGE', DB: 'DB (CB, FS, SS)' })[key] ?? key;
  const validRate = value => Number.isInteger(value) && value >= 0 && value <= 100;
  function normalize(value, legacyRate, legacyFill = true) {
    if (value !== undefined && (!value || typeof value !== 'object' || Array.isArray(value)
      || value.fill !== undefined && typeof value.fill !== 'boolean'
      || value.rates !== undefined && (!value.rates || typeof value.rates !== 'object' || Array.isArray(value.rates)))) {
      throw Error('Invalid tattoo frequency settings.');
    }
    const mode = value?.mode ?? (legacyRate === undefined ? 'position' : 'one');
    if (mode !== 'position' && mode !== 'one') throw Error('Choose By Position or One Rate for tattoos.');
    const rate = value?.rate === undefined ? (legacyRate ?? 30) : value.rate;
    const rates = { ...defaults, ...value?.rates };
    if (!validRate(rate) || Object.keys(rates).some(key => !Object.hasOwn(defaults, key) || !validRate(rates[key]))) {
      throw Error('Tattoo rates must be whole percentages from 0 to 100.');
    }
    return { mode, rate, rates, fill: value?.fill ?? (mode === 'one' && legacyFill) };
  }
  function migratePatcherControls(values) {
    if (values['patcher-tattoo-mode'] === undefined && values['unlocked-tattoo-cap'] !== undefined) {
      values['patcher-tattoo-mode'] = 'one';
      values['patcher-tattoo-fill'] = values['frequency-fill-tattoos'] ?? true;
    }
  }
  return { defaults, label, normalize, validRate, migratePatcherControls };
});
