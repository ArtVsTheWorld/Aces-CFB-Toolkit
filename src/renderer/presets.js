// Preserve the user's protection intent, including the inverse old jersey
// "Allow NIL Changes" checkbox. Never reinterpret a stored false as a default.
function migrateOriginalEaProtectionSettings(values) {
  delete values['quickstart-noDrip']; // Quickstart now always includes No Drip.
  if(Object.hasOwn(values,'equipment-skip-nil')){values['equipment-protect-ea']??=values['equipment-skip-nil'];delete values['equipment-skip-nil'];}
  if(Object.hasOwn(values,'renumber-nil')){values['jersey-protect-ea']??=!values['renumber-nil'];delete values['renumber-nil'];}
  return values;
}
function migrateRemovalSettings(values){
  const removal=document.getElementById('equipment-remove-items');
  if(removal&&Array.isArray(values['equipment-remove-items'])){const retired=typeof MapperEditor==='undefined'?'':values['equipment-remove-items'].map(MapperEditor.retiredItemMessage).find(Boolean);if(retired&&typeof toast==='function')toast(retired);const allowed=new Set([...removal.options].map(option=>option.value));values['equipment-remove-items']=values['equipment-remove-items'].filter(id=>allowed.has(id));if(!values['equipment-remove-items'].length)values['fix-remove-equipment']=false;}
  return values;
}
function presetHasPlayerSelections(configuration) {
  if (Object.entries(configuration.teamSelections ?? {}).some(([id, values]) => isPlayerRowSetting(id) && values.length)) return true;
  if (Object.entries(configuration.values ?? {}).some(([id, values]) => isPlayerRowSetting(id) && id !== 'equipment-donor-players' && Array.isArray(values) && values.length)) return true;
  const donors = configuration.values?.['equipment-donor-players'];
  if (donors?.length && !configuration.values?.['equipment-donor']?.trim()) return true;
  try {
    const jersey = JSON.parse(configuration.values?.['jersey-custom-json'] ?? '{}');
    const mapper = JSON.parse(configuration.values?.['mapper-rules'] ?? '[]');
    return Boolean(jersey.lockedRows?.length || mapper.some(rule => rule.playerRows?.length));
  } catch { return true; }
}

function presetSourceRequirements(toolId) {
  const installed = installedEquipmentSources();
  if (toolId === 'equipment-mapper') return Object.fromEntries(ToolkitInstalledEquipmentSources.catalogSources.map(({ key }) => [key, installed[key]]));
  if (toolId !== 'equipment-patcher') return undefined;
  const relevant = ToolkitInstalledEquipmentSources.formControls[toolId];
  return Object.fromEntries(ToolkitInstalledEquipmentSources.sources.filter(({key}) => Object.hasOwn(relevant, key)).map(({key}) => [key, installed[key]]));
}

function retiredPatcherRemovalNotes(configuration, requirements) {
  if (state.page !== 'equipment-patcher' || configuration.values['fix-remove-equipment'] !== true) return [];
  const prepared = state.prepared.get(`equipment-patcher|${state.activeSave?.path}`);
  const selected = configuration.values['equipment-remove-items'];
  if (!Array.isArray(selected)) return [];
  return ['raw', 'eljax'].flatMap(key => requirements[key] === true ? selected.flatMap(id => {
    const alias = prepared?.retiredRemovalAliases?.[key]?.[id];
    return alias ? [`${alias.previous} (${ToolkitInstalledEquipmentSources.retired[key]}) shares a saved item ID with ${alias.current}. Keeping this removal clears either style when the saved ID matches.`] : [];
  }) : []);
}

async function reviewPresetForLoad(configuration, { current = () => true } = {}) {
  const toolId = state.page;
  const setup = ToolkitInstalledEquipmentSources;
  const requirements = setup.presetRequirements(toolId, configuration);
  const retired = Object.keys(setup.retired).filter(key => requirements[key] === true);
  let revised = configuration;
  if (retired.length) {
    const names = retired.map(key => setup.retired[key]).join(', ');
    const explanation = toolId === 'equipment-mapper'
      ? 'Check the affected queue items after loading and choose replacements before Preview.'
      : 'Load the other settings with those choices turned off.';
    const notes = retiredPatcherRemovalNotes(configuration, requirements);
    const message = [`${names} ${retired.length === 1 ? 'is' : 'are'} unavailable. ${explanation} Your original preset will be kept.`, ...notes].join('\n');
    const accept = await appConfirm('Review Unavailable Choices', message, toolId === 'equipment-mapper' ? 'Load for Review' : 'Omit and Load', '');
    if (!accept || !current()) return null;
    revised = setup.omitRetiredPresetSources(toolId, configuration, requirements);
    if (toolId === 'equipment-mapper') {
      const prepared = state.prepared.get(`${toolId}|${state.activeSave?.path}`);
      revised.values['mapper-rules'] = reviewMapperSourceChoices(revised.values['mapper-rules'], requirements, prepared, { force: true });
    }
  }
  const status = presetCompatibility(revised);
  if (status.messages.length) {
    const review = await appConfirm('Preset Needs Review', status.messages.join('\n'), status.sourceMessages.length ? 'Manage Mods' : 'Done', '');
    if (review && current() && status.sourceMessages.length) openInstalledEquipmentSettings();
    return null;
  }
  return { configuration: revised, values: status.values, reviewedRetired: retired.length > 0 };
}

function presetConfiguration() {
  captureToolSettings();
  const values = { ...(state.toolSettings.get(state.page) ?? {}) }, teamSelections = {};
  for (const id of Object.keys(values)) if (/^preset-|search|filter|^tape-team-color-|^accessory-team-color-|^cleat-team-color-/.test(id)) delete values[id];
  for (const select of content.querySelectorAll("select[id]")) {
    if (select.closest(".config-presets") || select.hasAttribute("data-cleat-team") || !saveSpecificSetting(select.id)) continue;
    if (select.id === "equipment-donor-players" && document.getElementById("equipment-donor")?.value.trim()) continue; // A source fingerprint makes donor rows stable, without storing thousands of labels.
    teamSelections[select.id] = [...select.selectedOptions].map(option => option.textContent.trim());
    delete values[select.id];
  }
  const configuration = {
    version: 1, values, teamSelections, cleatColors: teamCleatColorOptions(), tapeColors: teamTapeOptions(),
    accessoryColors: teamAccessoryOptions(), jerseyMode: state.page === 'jersey-renumber' ? state.jerseyMode : undefined,
    sourceRequirements: presetSourceRequirements(state.page),
  };
  if (presetHasPlayerSelections(configuration)) {
    const scope = activeToolPreferencesScope();
    if (!scope) throw new Error('Select a verified save before saving these individual players in a preset.');
    configuration.saveScope = scope;
  }
  ToolkitInstalledEquipmentSources.presetRequirements(state.page, configuration);
  return configuration;
}

function presetValues(configuration) {
  const values = typeof ToolkitInstalledEquipmentSources === 'undefined' ? { ...configuration.values } : ToolkitInstalledEquipmentSources.presetCompatibleValues(state.page, configuration);
  if(typeof migrateMouthpieceLimitSettings==='function')migrateMouthpieceLimitSettings(values);
  migrateOriginalEaProtectionSettings(values);
  migrateRemovalSettings(values);
  if (typeof TattooFrequency !== 'undefined') TattooFrequency.migratePatcherControls(values);
  if(typeof migrateEquipmentPoolSettings==='function')migrateEquipmentPoolSettings(values);
  if(typeof NoDrip!=='undefined')NoDrip.migrateSettings(values);
  if(document.getElementById("equipment-donor-sources-json"))values["equipment-donor-sources-json"]??="{}";
  if (typeof migrateRedshirtFilterSettings === 'function') migrateRedshirtFilterSettings(values);
  delete values['roster-seed']; // Older Roster Generator presets cannot pin a new run's seed.
  if(typeof rosterMigrateTalentValues==='function')rosterMigrateTalentValues(values,configuration.teamSelections?.['roster-teams']);
  const external = values["equipment-donor"]?.trim(), donorRows = values["equipment-donor-players"];
  if (external && Array.isArray(donorRows)) {
    const catalog = equipmentDonorCatalogs.get(external), allowed = new Set(catalog?.donorPlayers.map(player => player.value) ?? []);
    if (!values['equipment-donor-fingerprint'] || !catalog || values['equipment-donor-fingerprint'] !== catalog.donorFingerprint || donorRows.some(row => !allowed.has(String(row)))) throw new Error("Preset not loaded: selected donors are unavailable in this file. Reload donors and save a new preset.");
  }
  const teamSelections = { ...configuration.teamSelections }, includedControl = document.getElementById("equipment-included");
  if (includedControl && teamSelections["equipment-excluded"] && !document.getElementById("equipment-excluded")) {
    const excluded = new Set(teamSelections["equipment-excluded"].map(label => label.toLowerCase()));
    const included = teamSelections["equipment-included"]?.length ? teamSelections["equipment-included"] : [...includedControl.options].map(option => option.textContent.trim());
    if (excluded.size) { teamSelections["equipment-included"] = included.filter(label => !excluded.has(label.toLowerCase())); if (!teamSelections["equipment-included"].length) throw new Error("Preset not loaded: its older team settings exclude every team. Choose teams manually."); }
    delete teamSelections["equipment-excluded"];
  }
  for (const [id, originalLabels] of Object.entries(teamSelections)) {
    const labels=id==="equipment-remove-items"?originalLabels.filter(label=>[...document.getElementById(id)?.options??[]].some(option=>option.textContent.trim().toLowerCase()===label.toLowerCase())):originalLabels;
    if(id==="equipment-remove-items"&&!labels.length)values["fix-remove-equipment"]=false;
    const select = document.getElementById(id);
    if (!select) throw new Error(`This preset's team settings (${id}) are not available in this tool. Reopen the tool or choose a matching preset.`);
    const wanted = labels.map(label => label === "Choose Specific Players from Active Dynasty" ? "choose specific players from donor source" : label.toLowerCase()), donorPath = configuration.values?.["equipment-donor"]?.trim(), catalog = id === "equipment-donor-players" && donorPath ? equipmentDonorCatalogs.get(donorPath) : null, options = catalog ? catalog.donorPlayers.map(player => ({ value: player.value, textContent: player.label })) : [...select.options];
    const missing = labels.filter((label, index) => !options.some(option => option.textContent.trim().toLowerCase() === wanted[index]));
    if (missing.length) throw new Error(`Preset not loaded: these ${id === "equipment-donor-players" ? "eligible donor players" : "teams"} are not in this save: ${missing.join(", ")}. Choose a matching save or save a new preset for this one.`);
    if ((id === "equipment-donor-players" || /players$/.test(id)) && wanted.some(label => options.filter(option => option.textContent.trim().toLowerCase() === label).length !== 1)) throw new Error("Preset not loaded: a name matches multiple players. Choose these players manually.");
    const selected = wanted.map(label => options.find(option => option.textContent.trim().toLowerCase() === label).value);
    values[id] = select.multiple ? selected : selected[0] ?? "";
  }
  if(document.getElementById('cleat-color-mode'))values['cleat-color-mode']??='leave';
  for(const input of content.querySelectorAll('[data-cleat-team]'))values[input.id]=configuration.cleatColors?.[input.dataset.cleatTeam]??[...input.options].find(option=>option.defaultSelected)?.value??'unchanged';
  // Team names, not row indexes, make tape settings portable between saves.
  for (const input of content.querySelectorAll("[data-tape-team][data-tape-color]")) {
    const mix = configuration.tapeColors?.[input.dataset.tapeTeam];
    if (mix === undefined) continue;
    values[input.id] = typeof mix === "string" ? (mix === input.dataset.tapeColor ? "100" : "0") : String(mix[input.dataset.tapeColor]);
  }
  for (const input of content.querySelectorAll("[data-accessory-team][data-accessory-team-color]")) {
    const mix = configuration.accessoryColors?.[input.dataset.accessoryTeam]; if (mix === undefined) continue;
    values[input.id] = typeof mix === "string" ? (mix === input.dataset.accessoryTeamColor ? "100" : "0") : String(mix[input.dataset.accessoryTeamColor]);
  }
  return values;
}

function installToolPreset(toolId, configuration, values, { renderPage = true } = {}) {
  state.toolSettings.set(toolId, values);
  scopedSettingsProblems.delete(toolId);
  scopedLastUseSelections.delete(toolId);
  if (toolId === 'equipment-mapper' && renderPage) resetMapperSession();
  if (toolId === 'jersey-renumber') {
    state.jerseyMode = configuration.jerseyMode === 'no-duplicates' ? 'no-duplicates' : 'standard';
    state.jerseyPreviews.clear();
  }
  for (const cache of [state.equipmentPreviews, state.equipmentWizard, state.genericPreviews, state.forceWinPreviews, state.dealbreakerPreviews]) cache.delete(toolId);
  const selections = {};
  for (const [id, labels] of Object.entries(configuration.teamSelections ?? {})) {
    const picker = document.getElementById(id);
    const rows = Array.isArray(values[id]) ? values[id] : [values[id]].filter(Boolean);
    selections[id] = picker?.options ? rows.map(row => pickerIdentity(picker, row) ?? '') : labels;
  }
  const donor = values['equipment-donor']?.trim();
  if (donor && values['equipment-donor-players']?.length) {
    const players = equipmentDonorCatalogs.get(donor)?.donorPlayers ?? [];
    selections['equipment-donor-players'] = values['equipment-donor-players'].map(row => {
      const player = players.find(candidate => candidate.value === row);
      return player?.name && player.team ? player.name + ' · ' + player.team : player?.label ?? '';
    });
  }
  persistToolLastUsed(toolId, values, selections);
  if (renderPage) render();
}

function addPresetControls() {
  const tool = state.bootstrap?.registry?.tools?.find(item => item.id === state.page);
  if (!tool || !state.activeSave?.exists || document.querySelector(".config-presets") || state.commentaryReview) return;
  if (tool.id === "jersey-renumber" && (!content.querySelector("#jersey-custom-json") || !content.querySelector("#selection-mode-jersey-skipped") || !content.querySelector('[data-other-tool-flow="jersey-renumber"]'))) return;
  const actions = toolCommandActions(), controls = content.querySelectorAll("input[id],select[id],textarea[id]");
  if (!actions || ![...controls].some(control => !control.id.includes("filter") && !control.dataset.previewFacet)) return;
  const panel = document.createElement("section");
  panel.className = "config-presets";
  panel.setAttribute("aria-label", "Config Presets");
  panel.innerHTML = `<div class="preset-toolbar">
    <span class="preset-toolbar-title"><span class="preset-caption">Config Presets</span> ${modelHelpButton('Config Presets', 'Save and reuse this tool’s settings. Load checks compatibility and clears the old preview. Presets are stored on this computer.')}</span>
    <select id="preset-choice" aria-label="Saved preset" data-preset-control></select>
    <button class="button secondary" id="preset-load" data-preset-control type="button" disabled>Load</button>
    <button class="button secondary" id="preset-save" data-preset-control type="button">Save Preset</button>
    <button class="button secondary" type="button" aria-label="More preset actions" popovertarget="preset-overflow">⋯</button>
  </div><div class="preset-overflow" id="preset-overflow" popover><button class="button secondary" id="preset-delete" data-preset-control type="button" disabled>Delete Preset</button></div>`;
  actions.before(panel);
  bindModelHelp(panel);
  const choice = panel.querySelector("#preset-choice");
  const menu = panel.querySelector("#preset-overflow");
  const trigger = panel.querySelector('[popovertarget]');
  trigger.addEventListener('click', () => {
    const bounds = trigger.getBoundingClientRect();
    menu.style.setProperty('--preset-menu-top', bounds.bottom + 4 + 'px');
    menu.style.setProperty('--preset-menu-bottom', innerHeight - bounds.top + 4 + 'px');
    menu.style.setProperty('--preset-menu-right', Math.max(8, innerWidth - bounds.right) + 'px');
    menu.classList.toggle('opens-up', innerHeight - bounds.bottom < bounds.top);
  });
  menu.addEventListener('click', event => { if (event.target.closest('button')) menu.hidePopover(); });
  const list = () => (state.bootstrap.settings.toolPresets ?? []).filter(preset => preset.toolId === tool.id).sort((a, b) => a.name.localeCompare(b.name));
  const sync = id => {
    const available = list();
    choice.innerHTML = `<option value="">${available.length ? 'Choose a preset' : 'No presets yet'}</option>` + available.map(preset => `<option value="${escapeHtml(preset.id)}">${escapeHtml(preset.name)}</option>`).join("");
    choice.value = id ?? "";
    panel.querySelector("#preset-load").disabled = panel.querySelector("#preset-delete").disabled = !choice.value;
  };
  sync();
  choice.addEventListener("change", () => { const preset = list().find(item => item.id === choice.value); panel.querySelector("#preset-load").disabled = panel.querySelector("#preset-delete").disabled = !preset; });
  const busy = async action => {
    panel.querySelectorAll("button").forEach(button => { button.disabled = true; });
    try { await action(); } catch (error) { toast(readableError(error).message); }
    finally { if (panel.isConnected) { panel.querySelectorAll('button').forEach(button => button.disabled = false); panel.querySelector("#preset-load").disabled = panel.querySelector("#preset-delete").disabled = !choice.value; } }
  };
  panel.querySelector("#preset-save").addEventListener("click", async () => {
    const active = state.activeSave;
    const draft = await promptPresetName();
    if (!draft || !panel.isConnected || state.activeSave !== active) return;
    await busy(async () => {
    const { name: entered, personalDefault } = draft;
    const existing = list().find(preset => preset.name.toLowerCase() === entered.toLowerCase());
    if (existing && !await appConfirm("Replace Preset?", `Replace the saved preset "${existing.name}" with your current settings?`)) return;
    const configuration = presetConfiguration();
    if (tool.id === "equipment-patcher" && configuration.values["fix-unlocked-recolor"] && configuration.values["tape-color-mode"] !== "accessory" && [...content.querySelectorAll("[data-tape-color]")].some(input => input.getAttribute("aria-invalid") === "true")) throw new Error("Balance each team's Tape Color to whole percentages totaling 100% before saving this preset.");
    if (tool.id === "equipment-patcher" && configuration.values["fix-unlocked-recolor"] && configuration.values["unlocked-color-theme"] === "team" && [...content.querySelectorAll("[data-accessory-team-color]")].some(input => input.getAttribute("aria-invalid") === "true")) throw new Error("Balance each team\'s Accessory Color to whole percentages totaling 100% before saving this preset.");
    const saved = await window.cfbToolkit.savePreset({ toolId: tool.id, name: entered, id: existing?.id, configuration });
    state.bootstrap.settings.toolPresets = [...(state.bootstrap.settings.toolPresets ?? []).filter(preset => preset.id !== saved.id), saved];
    sync(saved.id);
    if (personalDefault) {
      try {
        const settings = await window.cfbToolkit.setToolDefault({ toolId: tool.id, configuration });
        state.bootstrap.settings.toolDefaults = settings.toolDefaults;
        const loadDefault = menu.querySelector('[data-preset-previous-default]');
        if (loadDefault) loadDefault.hidden = false;
      } catch (error) { throw new Error('Preset saved. Could not set it as the default. ' + readableError(error).message); }
    }
    toast(personalDefault ? "Preset and default saved" : "Preset saved");
    });
  });
  panel.querySelector("#preset-load").addEventListener("click", () => busy(async () => {
    const active = state.activeSave;
    const preset = list().find(item => item.id === choice.value); if (!preset) throw new Error("Choose a preset to load.");
    const donorPath = preset.configuration.values?.["equipment-donor"]?.trim();
    if (tool.id === "freshman-equipment" && donorPath) {
      const catalog = await window.cfbToolkit.prepareEquipmentDonors({ savePath: donorPath });
      const expected = preset.configuration.values?.["equipment-donor-fingerprint"];
      if (expected && expected !== catalog.donorFingerprint) throw new Error("Preset not loaded: the donor file has changed. Reload the file and save a new preset.");
      equipmentDonorCatalogs.set(donorPath, catalog);
    }
    if (state.page !== tool.id || state.activeSave !== active || !panel.isConnected) return;
    const current = () => state.page === tool.id && state.activeSave === active && panel.isConnected;
    const reviewed = await reviewPresetForLoad(preset.configuration, { current });
    if (!reviewed || !current()) return;
    if (!reviewed.reviewedRetired && !await appConfirm('Load Preset?', `Load "${preset.name}"? This replaces the current settings and clears this tool’s preview.`)) return;
    if (!current()) return;
    installToolPreset(tool.id, reviewed.configuration, reviewed.values);
    toast('Loaded ' + preset.name + '. Run a new Preview when ready.');
  }));
  panel.querySelector("#preset-delete").addEventListener("click", () => busy(async () => {
    const preset = list().find(item => item.id === choice.value); if (!preset || !await appConfirm("Delete Preset?", `Delete the saved preset "${preset.name}"?`)) return;
    state.bootstrap.settings.toolPresets = await window.cfbToolkit.deletePreset({ toolId: tool.id, id: preset.id });
    sync(); toast("Preset deleted");
  }));
}


function promptPresetName() {
  const dialog = createConfigurationDialog({ title: 'Save Preset', saveLabel: 'Save Preset', className: 'preset-save-dialog' });
  if (!dialog) return Promise.resolve(null);
  const body = dialog.querySelector('.configuration-body');
  body.innerHTML = `<label for="preset-name">Preset Name</label>
    <input class="input" id="preset-name" data-preset-control required maxlength="80" autofocus>
    <label class="check-row"><input type="checkbox" data-preset-personal-default> Save as My Default</label><small class="muted">Find Load My Default in the preset menu. Each launch starts with Toolkit defaults.</small>`;
  dialog.querySelector('[data-config-reset]').hidden = true;
  dialog.querySelector('[data-config-dirty]').textContent = '';
  const name = body.querySelector('#preset-name');
  const personalDefault = body.querySelector('[data-preset-personal-default]');
  return new Promise(resolve => {
    const close = dialog.closeEditor;
    dialog.closeEditor = () => { close(); resolve(null); };
    const save = () => {
      name.setCustomValidity(name.value.trim() ? '' : 'Enter a preset name.');
      if (!name.reportValidity()) return;
      const result = { name: name.value.trim(), personalDefault: personalDefault.checked };
      close();
      resolve(result);
    };
    name.addEventListener('input', () => name.setCustomValidity(''));
    name.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); save(); } });
    dialog.querySelector('[data-config-save]').onclick = save;
    dialog.showModal();
    name.focus();
  });
}
