(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./equipmentCollisions.cjs'));
  else root.ToolkitInstalledEquipmentSources = factory(root.EquipmentCollisions);
})(globalThis, EquipmentCollisions => {
  const sources = Object.freeze([
    { key: 'unlocked', name: 'Unlocked', version: 'v0.99+', help: 'CFB27 Unlocked v0.99 or later by Orckestra. Ace’s Equipment Additions v1.90 requires Unlocked v1.0 or later.' },
    { key: 'ace', name: 'Ace’s Equipment Additions', version: 'v' + EquipmentCollisions.aceVersion + '+', help: EquipmentCollisions.aceHelp },
    { key: 'specter', name: 'Specter’s Helmets & Visors', version: 'v' + EquipmentCollisions.specterVersion + '+', help: EquipmentCollisions.specterHelp },
    { key: 'realTattoos', name: 'Real CFB Player Tattoos', version: 'v23+', help: 'Protects the player identities verified from v23. It does not add an equipment pool.' },
  ].map(Object.freeze));
  const retired = Object.freeze({ raw: 'RAW Accessories', eljax: 'GameDay Gear', bears: 'Bear’s Pads' });
  const catalogSources = Object.freeze(sources.filter(source => source.key !== 'realTattoos'));
  const sourceNames = new Map([...sources.map(source => [source.key, source.key === 'ace' ? `${source.name} ${source.version}` : source.name]), ...Object.entries(retired)]);
  const legacyCatalogKeys = ['unlocked', 'ace', 'raw', 'eljax', 'specter'];
  function containsQaItem(value) {
    if (typeof value === 'string') {
      if (EquipmentCollisions.aceQaAsset(value)) return true;
      if (!/^\s*[\[{]/.test(value)) return false;
      try { return containsQaItem(JSON.parse(value)); } catch { return false; }
    }
    return Boolean(value && typeof value === 'object' && Object.values(value).some(containsQaItem));
  }
  const equipmentTools = Object.freeze(['equipment-quickstart', 'freshman-equipment', 'equipment-patcher', 'equipment-mapper', 'equipment-reset']);
  const formControls = Object.freeze({
    'equipment-quickstart': Object.freeze({ unlocked: 'quickstart-unlocked', ace: 'quickstart-ace', raw: 'quickstart-raw', eljax: 'quickstart-gameday', specter: 'quickstart-specter' }),
    'freshman-equipment': Object.freeze({ unlocked: 'equipment-unlocked', ace: 'equipment-ace', raw: 'equipment-raw-accessories', eljax: 'equipment-truck', specter: 'equipment-specter' }),
    'equipment-patcher': Object.freeze({ unlocked: 'patcher-uses-unlocked', ace: 'patcher-uses-ace', raw: 'patcher-uses-raw', specter: 'patcher-uses-specter' }),
  });
  const unlockedPasses = new Set([
    'fix-unlocked-mouthpieces', 'fix-unlocked-recolor', 'fix-unlocked-lower-jersey',
    'fix-unlocked-cutoff-pants', 'fix-unlocked-socks', 'fix-unlocked-tattoos',
  ]);
  const engineOptions = Object.freeze({ unlocked: 'usingUnlockedMod', ace: 'usingAceEquipmentMod', raw: 'usingRawAccessoriesMod', eljax: 'usingEquipmentTruckMod', specter: 'usingSpecterMod' });
  function normalize(value = {}, { partial = false } = {}) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Choose installed equipment mods using the checkboxes.');
    for (const [key, enabled] of Object.entries(value)) {
      const valid = key === 'aceCatalogVersion'
        ? typeof enabled === 'string' && /^\d+\.\d+(?:\.\d+)?$/.test(enabled)
        : (key === 'aceQa' || key === 'ace162Confirmed' || sourceNames.has(key)) && typeof enabled === 'boolean';
      if (!valid) throw new Error('Choose installed equipment mods using the checkboxes.');
    }
    EquipmentCollisions.validateAce(value.ace, value.unlocked);
    if (value.aceQa && value.ace !== true) throw new Error('Enable Ace’s Equipment Additions to use its catalog.');
    return Object.fromEntries([...sourceNames.keys()].filter(key => !partial || Object.hasOwn(value, key)).map(key => [key, value[key] === true]));
  }
  function setupStatus(value) {
    const active = Object.fromEntries(sources.map(({ key }) => [key, value?.[key] === true]));
    if (!active.unlocked) active.ace = false;
    const removed = Object.keys(retired).filter(key => value?.[key] === true || (key === 'eljax' && value?.gameday === true));
    if (value == null) return { active, removed, confirmed: false };
    try {
      const { gameday, ...previous } = value;
      if (gameday !== undefined) {
        if (previous.eljax !== undefined && previous.eljax !== gameday) return { active, removed, confirmed: false };
        previous.eljax = gameday;
      }
      normalize(previous);
      const needsAceConfirmation = previous.ace === true && previous.aceCatalogVersion !== EquipmentCollisions.aceVersion;
      return { active, removed, needsAceConfirmation, confirmed: !needsAceConfirmation && !removed.length && Object.keys(previous).length > 0 };
    } catch { return { active, removed, confirmed: false }; }
  }
  function confirmSetup(value) {
    const normalized = normalize(value);
    if (Object.keys(retired).some(key => normalized[key])) throw new Error('Choose from the currently supported equipment mods.');
    return Object.fromEntries(sources.map(({ key }) => [key, normalized[key]]));
  }
  function confirmedSetup(value) {
    const status = setupStatus(value);
    if (!status.confirmed) throw new Error('Confirm Installed Equipment Mods before using equipment tools.');
    return status.active;
  }
  function mapperMods(installed) {
    return { confirmed: true, ...Object.fromEntries(catalogSources.map(({ key }) => [key, installed[key] === true])) };
  }
  function presetRequirements(toolId, configuration) {
    const values = configuration.values ?? {};
    const requirements = {};
    if (toolId === 'equipment-mapper' && typeof values['mapper-mods'] === 'string') {
      let mods;
      try { mods = JSON.parse(values['mapper-mods']); }
      catch { throw new Error('This preset has invalid Mapper equipment sources.'); }
      if (!mods || typeof mods !== 'object' || Array.isArray(mods)) throw new Error('This preset has invalid Mapper equipment sources.');
      if (mods.eljax !== undefined && mods.gameday !== undefined && mods.eljax !== mods.gameday) throw new Error('GameDay Gear selections do not agree.');
      for (const key of legacyCatalogKeys) {
        const enabled = key === 'eljax' ? mods.eljax ?? mods.gameday : mods[key];
        if (enabled !== undefined && typeof enabled !== 'boolean') throw new Error('This preset has invalid Mapper equipment sources.');
        requirements[key] = enabled === true;
      }
      if (mods.aceQa === true) { requirements.ace = true; requirements.unlocked = true; }
    }
    for (const [key, id] of Object.entries(formControls[toolId] ?? {})) {
      const value = values[id];
      if (value !== undefined && typeof value !== 'boolean') throw new Error('This preset has invalid equipment sources.');
      if (value === true || (value === false && toolId === 'equipment-patcher')) requirements[key] = value;
    }
    if (toolId === 'equipment-patcher') {
      if ([...unlockedPasses].some(id => values[id] === true)) requirements.unlocked = true;
      if (values['fix-bears-pads'] === true) requirements.bears = true;
    }
    if (toolId === 'equipment-quickstart' && values['quickstart-specter-pool'] === true) requirements.specter = true;
    if (['equipment-mapper','equipment-quickstart','freshman-equipment','equipment-patcher'].includes(toolId) &&
        Object.values(values).some(containsQaItem)) {
      requirements.ace = true;
      requirements.unlocked = true;
    }
    const legacy = configuration.sourceRequirements ?? {};
    const declared = normalize(legacy.aceQa === true ? { ...legacy, ace: legacy.ace ?? true, unlocked: legacy.unlocked ?? true } : legacy, { partial: true });
    for (const [key, value] of Object.entries(declared)) {
      if (Object.hasOwn(requirements, key) && requirements[key] !== value) throw new Error('This preset contains conflicting equipment source requirements.');
      requirements[key] = value;
    }
    return normalize(requirements, { partial: true });
  }
  function presetCompatibleValues(toolId, configuration) {
    const values = { ...configuration.values };
    if (toolId === 'equipment-patcher') for (const id of Object.values(formControls[toolId])) delete values[id];
    if (toolId === 'equipment-mapper') delete values['mapper-mods'];
    return values;
  }
  function omitRetiredPresetSources(toolId, configuration, requirements) {
    const values = { ...configuration.values };
    const sourceRequirements = { ...configuration.sourceRequirements };
    for (const key of Object.keys(retired)) {
      if (requirements[key] !== true) continue;
      delete sourceRequirements[key];
      const id = formControls[toolId]?.[key];
      if (id) values[id] = false;
    }
    if (requirements.bears && toolId === 'equipment-patcher') values['fix-bears-pads'] = false;
    if (toolId === 'equipment-mapper' && typeof values['mapper-mods'] === 'string') {
      const mods = JSON.parse(values['mapper-mods']);
      values['mapper-mods'] = JSON.stringify({ ...mods, raw: false, eljax: false, gameday: false });
    }
    return { ...configuration, values, sourceRequirements };
  }
  function requirementMessages(requirements, installed) {
    return Object.entries(requirements).flatMap(([key, expected]) => {
      if (Object.hasOwn(retired, key) && expected) return [unavailableMessage(key)];
      if (Boolean(installed[key]) === expected) return [];
      const name = sourceNames.get(key);
      return [expected ? 'Install and enable ' + name + ' in Installed Equipment Mods.' : 'This configuration expects ' + name + ' to be off. Review Installed Equipment Mods before loading it.'];
    });
  }
  function unavailableMessage(key) {
    return retired[key] + (key === 'bears' ? ' is unavailable while still being assessed. Revise this choice before Preview.' : ' is unavailable with the current game build. Revise this choice before Preview.');
  }
  function requireInstalled(installed, key) {
    if (Object.hasOwn(retired, key)) throw new Error(unavailableMessage(key));
    if (!installed[key]) throw new Error('Enable ' + sourceNames.get(key) + ' in Installed Equipment Mods before using this option.');
  }
  function prepareOptions(toolId, options, installed) {
    if (toolId === 'equipment-mapper') return { ...options, mods: mapperMods(installed) };
    if (equipmentTools.includes(toolId)) return { ...options, installedSources: installed };
    return options;
  }
  function previewOptions(toolId, options, installed) {
    if (equipmentTools.includes(toolId) && containsQaItem(options)) requireInstalled(installed,'ace');
    if (toolId === 'equipment-mapper') {
      const canonical = mapperMods(installed);
      const requested = options.mods;
      if (requested?.raw === true || requested?.eljax === true || requested?.gameday === true) requireInstalled(installed, requested.raw ? 'raw' : 'eljax');
      if (requested && (requested.confirmed !== true || catalogSources.some(({ key }) => {
        const enabled = key === 'eljax' ? requested.eljax ?? requested.gameday : requested[key];
        return enabled !== undefined && typeof enabled !== 'boolean' || (enabled === true) !== canonical[key];
      }))) throw new Error('Installed equipment mods changed. Open the Equipment Mapper catalog and preview again.');
      return { ...options, mods: canonical, installedSources: confirmSetup(installed) };
    }
    if (toolId === 'equipment-quickstart') {
      for (const key of legacyCatalogKeys) if (options[key === 'eljax' ? 'gameday' : key] === true) requireInstalled(installed, key);
      if (options.specterPool === true) requireInstalled(installed, 'specter');
      if (options.poolOverrides?.raw || options.poolOverrides?.gameday || options.poolOverrides?.eljax) requireInstalled(installed, options.poolOverrides.raw ? 'raw' : 'eljax');
      return { ...options, installedSources: confirmSetup(installed) };
    }
    if (toolId === 'freshman-equipment') {
      for (const [key, option] of Object.entries(engineOptions)) if (options[option]) requireInstalled(installed, key);
      const modPools = options.modPools;
      const activePools = modPools && typeof modPools === 'object' && !Array.isArray(modPools)
        ? Object.fromEntries(Object.entries(modPools).filter(([key]) => !Object.hasOwn(retired, key))) : modPools;
      return { ...options, ...(modPools !== undefined ? {modPools:activePools} : {}), installedSources: confirmSetup(installed) };
    }
    if (toolId === 'equipment-patcher') {
      const patcher = { ...options, installedSources: confirmSetup(installed) };
      for (const [key, option] of Object.entries(engineOptions)) {
        const affectsPatcher = key !== 'eljax' && key !== 'raw';
        if (patcher[option] === true) requireInstalled(installed, key);
        patcher[option] = affectsPatcher && installed[key] === true;
      }
      if (['unlockedMouthpieceFix', 'unlockedRecolorFix', 'lowerRolledJerseyFix', 'cutoffPantsFix', 'unlockedSocksFix', 'unlockedTattooFix'].some(option => patcher[option])) requireInstalled(installed, 'unlocked');
      if (patcher.bearsPadsSleeveFix) requireInstalled(installed, 'bears');
      return patcher;
    }
    if (toolId === 'equipment-reset') return { ...options, installedSources: confirmSetup(installed) };
    return options;
  }
  return Object.freeze({ sources, catalogSources, retired, equipmentTools, formControls, unlockedPasses, normalize, setupStatus, confirmSetup, confirmedSetup, mapperMods, presetRequirements, presetCompatibleValues, omitRetiredPresetSources, requirementMessages, unavailableMessage, prepareOptions, previewOptions });
});
