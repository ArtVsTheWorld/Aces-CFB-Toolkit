const settingsPreviewActions = '#preview,#jersey-preview,#equipment-preview,#mapper-preview,#force-preview,#db-preview,#analyze-commentary,#commentary-preview,#roster-preview';
const modDependentToolIds = ToolkitInstalledEquipmentSources.equipmentTools;
const scopedLastUseSelections = new Map();
const scopedSettingsProblems = new Map();
const lastUsedSignatures = new Map();
let saveSettingsNeedRefresh = null;
let equipmentModsConfirmedThisLaunch = false;
const activeToolPreferencesScope = () => state.activeSave?.preferencesScope ?? null;
const installedEquipmentSetup = () => ToolkitInstalledEquipmentSources.setupStatus(state.bootstrap?.settings?.installedEquipmentSources);
const installedEquipmentSources = () => installedEquipmentSetup().active;
const installedEquipmentSourceNames = () => {
  const installed = installedEquipmentSources();
  return ToolkitInstalledEquipmentSources.sources.filter(({ key }) => installed[key]).map(({ name }) => name);
};

function equipmentInstallationStatusMarkup(installed) {
  return `<span class="equipment-installation-status" ${installed ? 'data-installed' : ''}>${installed ? 'Installed' : 'Not Installed'}</span>`;
}

function installedSourceSummaryMarkup({ summary = true } = {}) {
  const names = installedEquipmentSourceNames();
  const setup = installedEquipmentSetup();
  return `<div class="configuration-entry installed-source-summary"><div><strong>Installed Equipment Mods</strong>${summary ? `<p>${!setup.confirmed ? 'Confirmation required' : names.length ? escapeHtml(names.join(' · ')) : 'Base-game equipment only'}</p>` : ''}</div><button type="button" class="button secondary" data-open-installed-equipment>Manage Mods</button></div>`;
}

function needsEquipmentConfirmation() {
  return !equipmentModsConfirmedThisLaunch || !installedEquipmentSetup().confirmed;
}

function gateEquipmentNavigation(toolId) {
  if (!modDependentToolIds.includes(toolId) || !needsEquipmentConfirmation()) return false;
  const tool = state.bootstrap.registry.tools.find(entry => entry.id === toolId);
  openInstalledEquipmentSettings({ tool });
  return true;
}

function confirmEquipmentDirectory() {
  if (needsEquipmentConfirmation()) openInstalledEquipmentSettings({ confirmDirectory: true });
}

function openInstalledEquipmentSettings({ tool, confirmDirectory = false } = {}) {
  if (document.querySelector('dialog[open]')) return;
  const setup = installedEquipmentSetup();
  const dialog = createConfigurationDialog({
    title: 'Installed Mods',
    description: 'Choose the equipment mods installed in your game. All equipment tools share this setup. Choose which pools to use inside each tool.',
    eyebrow: tool?.name ?? 'Toolkit Settings',
    className: 'installed-mods-dialog',
  });
  if (!dialog) return;
  const before = setup.active;
  const body = dialog.querySelector('.configuration-body');
  body.innerHTML = '<div class="ui-option-group" data-installed-rows></div><p class="notice warning section" data-equipment-collisions role="status" hidden></p>';
  if (setup.removed.length) {
    const message = document.createElement('p');
    message.className = 'notice warning section';
    message.setAttribute('role', 'status');
    message.textContent = `Reconfirm your setup. Your previous selection included ${setup.removed.map(key => ToolkitInstalledEquipmentSources.retired[key]).join(', ')}. Review any saved choices that require those sources before Preview.`;
    body.prepend(message);
  }
  if (setup.needsAceConfirmation) {
    const message = document.createElement('p');
    message.className = 'notice warning section';
    message.setAttribute('role', 'status');
    message.textContent = `Confirm that Ace’s Equipment Additions v${EquipmentCollisions.aceVersion}+ and Unlocked v1.0+ are installed. If you use an earlier version, clear its checkbox.`;
    body.prepend(message);
  }
  const rows = body.querySelector('[data-installed-rows]');
  dialog.querySelector('[data-config-dirty]').textContent = '';
  const controls = new Map();
  for (const { key, name, help, version } of ToolkitInstalledEquipmentSources.sources) {
    const control = document.createElement('input');
    control.type = 'checkbox';
    control.id = 'installed-equipment-' + key;
    control.checked = before[key];
    controls.set(key, control);
    rows.append(ToolkitUI.choice(control, { title: name + (version ? ' ' + version : ''), help }));
  }
  const read = () => Object.fromEntries([...controls].map(([key, control]) => [key, control.checked]));
  const warning = body.querySelector('[data-equipment-collisions]');
  const save = dialog.querySelector('[data-config-save]');
  const error = dialog.querySelector('[data-config-error]');
  function refresh() {
    const draft = read();
    const ace = controls.get('ace');
    ace.disabled = !draft.unlocked && !draft.ace;
    showAceModDependency(ace);
    const dependency = draft.ace && !draft.unlocked ? EquipmentCollisions.dependencyMessage : '';
    error.textContent = dependency;
    error.hidden = !dependency;
    save.disabled = Boolean(dependency);
    const chosen = Object.values(draft).some(Boolean);
    save.textContent = tool ? (chosen ? 'Confirm & Open Tool' : 'Use Base Game Only & Continue')
      : confirmDirectory ? (chosen ? 'Confirm Mods' : 'Use Base Game Only & Continue')
      : chosen ? 'Save Mods' : 'Use Base Game Only';
    showEquipmentCollisionWarning(warning, draft);
  }
  body.addEventListener('change', refresh);
  dialog.querySelector('[data-config-reset]').remove();
  save.onclick = async () => {
    save.disabled = true;
    try {
      const previous = state.bootstrap.settings.installedEquipmentSources;
      const installed = await window.cfbToolkit.setInstalledEquipmentSources(read());
      if (setup.removed.length) state.bootstrap.settings.previousEquipmentInstallation ??= previous;
      state.bootstrap.settings.installedEquipmentSources = installed;
      equipmentModsConfirmedThisLaunch = true;
      if (!setup.confirmed || Object.keys(installed).some(key => installed[key] !== before[key])) {
        for (const tool of modDependentToolIds) {
          state.equipmentPreviews.delete(tool);
          state.genericPreviews.delete(tool);
          state.prepared.delete(tool + '|' + state.activeSave?.path);
        }
        for (const key of Object.values(ToolkitInstalledEquipmentSources.formControls['equipment-patcher'])) {
          delete state.toolSettings.get('equipment-patcher')?.[key];
        }
        rememberMapperDraft();
      }
      dialog.closeEditor();
      ToolkitWorkspace.updateContext(state.activeSave);
      if (tool) { navigate(tool.id); return; }
      if (modDependentToolIds.includes(state.page) || state.page === 'settings' || state.page === 'tools') render();
      toast('Installed mods saved on this computer.');
    } catch (exception) {
      error.textContent = readableError(exception).message;
      error.hidden = false;
      save.disabled = false;
    }
  };
  refresh();
  dialog.showModal();
}

function isSourceOnlyControl(toolId, id) {
  return toolId === 'equipment-mapper' && (id === 'mapper-mods' || id.startsWith('mapper-mod-'))
    || toolId === 'equipment-patcher' && Object.values(ToolkitInstalledEquipmentSources.formControls[toolId]).includes(id);
}

function syncInstalledSourceControls(toolId) {
  if (!modDependentToolIds.includes(toolId)) return;
  const installed = installedEquipmentSources();
  if (toolId === 'equipment-mapper') {
    const mods = document.getElementById('mapper-mods');
    if (mods) mods.value = JSON.stringify(ToolkitInstalledEquipmentSources.mapperMods(installed));
    return;
  }
  const form = ToolkitInstalledEquipmentSources.formControls[toolId];
  if (!form) return;
  const remembered = state.toolSettings.get(toolId) ?? {};
  for (const [key, id] of Object.entries(form)) {
    const control = document.getElementById(id);
    if (!control) continue;
    if (Object.hasOwn(ToolkitInstalledEquipmentSources.retired, key)) {
      hideRetiredEquipmentControl(control);
      if (toolId === 'equipment-patcher') control.checked = false;
      continue;
    }
    if (toolId === 'equipment-patcher' || (toolId === 'equipment-quickstart' && !Object.hasOwn(remembered, id) && !control.dataset.sessionRestored)) {
      const before = control.checked;
      control.checked = installed[key];
      if (before !== control.checked) control.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (toolId !== 'equipment-patcher') {
      if (!installed[key]) {
        control.disabled = !control.checked;
        control.title = 'Enable this source in Installed Equipment Mods.';
      } else if (control.title === 'Enable this source in Installed Equipment Mods.') {
        control.disabled = false;
        control.removeAttribute('title');
      }
    }
  }
  const bears = document.getElementById('fix-bears-pads');
  if (bears) hideRetiredEquipmentControl(bears);
}

function hideRetiredEquipmentControl(control) {
  control.disabled = true;
  const row = control.closest('.ui-option-row,.toggle-card,label');
  if (row) { row.dataset.retiredEquipmentControl = ''; row.hidden = true; }
}

function unavailableToolSourceChoices(toolId) {
  const controls = ToolkitInstalledEquipmentSources.formControls[toolId] ?? {};
  const ids = Object.entries(controls).filter(([key]) => Object.hasOwn(ToolkitInstalledEquipmentSources.retired, key));
  if (toolId === 'equipment-patcher') ids.push(['bears', 'fix-bears-pads']);
  return ids.filter(([, id]) => document.getElementById(id)?.checked);
}

function isSettingControl(control) {
  return control.id && !control.dataset.configOriginal && control.dataset.presetControl === undefined
    && control.dataset.previewFacet === undefined && control.dataset.ephemeralSetting === undefined
    && !control.closest('.standard-preview-workspace,.configuration-draft,dialog,[data-run-results]')
    && !/^(?:preset-|tutorial-|mapper-catalog-|win-check-|preview-)|result-filter|review-filter|^roster-seed$/.test(control.id)
    && (control.id === 'team-search' || !/(?:^|-)search(?:-|$)/.test(control.id))
    && !['file', 'button', 'submit'].includes(control.type) && !control.hasAttribute('data-option-sort');
}

const isPlayerRowSetting = id => /^(?:(?:boost|commentary|nil|dna)-players|db-protected-players|equipment-donor-players)$/.test(id);
const isScopedLastUsedSetting = id => saveSpecificSetting(id) || id === 'mapper-rules' || id === 'force-week' || id === 'force-game';

function copySettingsProblem(toolId, id, message) {
  const issues = scopedSettingsProblems.get(toolId) ?? new Map();
  if (message) issues.set(id, message);
  else issues.delete(id);
  if (issues.size) scopedSettingsProblems.set(toolId, issues);
  else scopedSettingsProblems.delete(toolId);
}

function reportPreferenceControlEdit(control) {
  if (!isSettingControl(control) || toolSettingsRestoreDepth) return;
  copySettingsProblem(state.page, control.id, null);
  scopedLastUseSelections.get(state.page)?.delete(control.id);
  refreshToolPreferencesNotice();
}

function pickerIdentity(control, value) {
  const option = [...control.options].find(candidate => candidate.value === value);
  return option?.dataset.preferenceIdentity ?? option?.textContent.trim();
}

function restoreVerifiedToolSelection(toolId, control, value) {
  if (!isScopedLastUsedSetting(control.id) || !control.options) return { value };
  const oldLabels = scopedLastUseSelections.get(toolId)?.get(control.id);
  if (!oldLabels) return { value };
  const wanted = (Array.isArray(value) ? value : [value]).filter(Boolean).map(String);
  const rebuilt = [], missing = [];
  for (const [index, id] of wanted.entries()) {
    const label = oldLabels[index];
    const current = pickerIdentity(control, id);
    // Early focused-preview NIL settings used the whole display label.
    // The verified row, player name and team must all still agree.
    const legacyNilLabel = control.id === 'nil-players' && current && label?.startsWith(current + ' · ');
    if (label && (current === label || legacyNilLabel)) { rebuilt.push(id); continue; }
    if (isPlayerRowSetting(control.id)) { missing.push(label ?? id); continue; }
    const matching = [...control.options].filter(option => (option.dataset.preferenceIdentity ?? option.textContent.trim()) === label);
    if (matching.length === 1) rebuilt.push(matching[0].value);
    else missing.push(label ?? id);
  }
  if (!missing.length) return { value: control.multiple ? rebuilt : rebuilt[0] ?? value };
  // Placeholder options on late-mounted pickers cannot verify a saved ID yet.
  if (!control.options.length || control.multiple && ![...control.options].some(option => !option.disabled)) return { pending: true };
  const errors = `Check the saved selections for ${control.labels?.[0]?.textContent.trim() || control.id}. Unavailable: ${missing.slice(0, 3).join(', ')}.`;
  copySettingsProblem(toolId, control.id, errors);
  return { value: control.multiple ? rebuilt : control.value, unresolved: true };
}

function seedToolLastUsed() {
  const saved = state.bootstrap?.settings?.toolLastUsed ?? {};
  const scopeKey = activeToolPreferencesScope();
  scopedLastUseSelections.clear();
  scopedSettingsProblems.clear();
  for (const [toolId, entry] of Object.entries(saved)) {
    const scoped = scopeKey && entry.scopes?.[scopeKey];
    const common = entry.configuration ?? {};
    const labels = new Map(Object.entries(scoped?.teamSelections ?? {}));
    scopedLastUseSelections.set(toolId, labels);
    const values = { ...state.toolSettings.get(toolId), ...common.values, ...scoped?.values };
    state.toolSettings.set(toolId, values);
    if (toolId === 'jersey-renumber') state.jerseyMode = common.jerseyMode === 'no-duplicates' ? 'no-duplicates' : 'standard';
  }
}

function persistToolLastUsed(toolId, values, labels = {}) {
  if (!window.cfbToolkit.saveToolLastUsed || !state.activeSave?.exists || state.saveLoading) return;
  const scopeKey = activeToolPreferencesScope();
  const scoped = { version: 1, values: {}, teamSelections: {}, saveScope: scopeKey };
  const configuration = { version: 1, values: {} };
  if (toolId === 'jersey-renumber') configuration.jerseyMode = state.jerseyMode;
  const previous = scopeKey && state.bootstrap.settings.toolLastUsed?.[toolId]?.scopes?.[scopeKey];
  scopedLastUseSelections.set(toolId, new Map([...scopedLastUseSelections.get(toolId) ?? [], ...Object.entries(labels)]));
  const issues = scopedSettingsProblems.get(toolId);
  for (const [id, value] of Object.entries(values)) {
    if (isSourceOnlyControl(toolId, id)) continue;
    if (isScopedLastUsedSetting(id)) {
      if (scopeKey) {
        if (issues?.has(id) && previous && Object.hasOwn(previous.values, id)) {
          scoped.values[id] = previous.values[id];
          if (previous.teamSelections?.[id]) scoped.teamSelections[id] = previous.teamSelections[id];
        } else {
          scoped.values[id] = value;
          if (labels[id] || previous?.teamSelections?.[id]) scoped.teamSelections[id] = labels[id] ?? previous.teamSelections[id];
        }
      }
    } else {
      configuration.values[id] = value;
    }
  }
  const request = { toolId, configuration, scopeKey, scoped: scopeKey ? scoped : null };
  const signature = JSON.stringify(request);
  if (lastUsedSignatures.get(toolId) === signature) return;
  lastUsedSignatures.set(toolId, signature);
  window.cfbToolkit.saveToolLastUsed(request).then(entry => {
    if (lastUsedSignatures.get(toolId) !== signature) return;
    (state.bootstrap.settings.toolLastUsed ??= {})[toolId] = entry;
  }).catch(error => {
    if (lastUsedSignatures.get(toolId) !== signature) return;
    lastUsedSignatures.delete(toolId);
    toast(readableError(error).message);
  });
}

function toolModRequirementMessages(toolId) {
  const values = {};
  for (const [key, id] of Object.entries(ToolkitInstalledEquipmentSources.formControls[toolId] ?? {})) {
    const control = document.getElementById(id);
    if (control && toolId !== 'equipment-patcher') values[id] = control.checked;
  }
  if (toolId === 'equipment-patcher') {
    for (const id of [...ToolkitInstalledEquipmentSources.unlockedPasses, 'fix-bears-pads']) {
      if (document.getElementById(id)?.checked) values[id] = true;
    }
  }
  if (toolId === 'equipment-quickstart' && document.getElementById('quickstart-specter-pool')?.checked) values['quickstart-specter-pool'] = true;
  try {
    const requirements = ToolkitInstalledEquipmentSources.presetRequirements(toolId, { values });
    return ToolkitInstalledEquipmentSources.requirementMessages(requirements, installedEquipmentSources());
  } catch (error) { return [readableError(error).message]; }
}

function preferenceNoticeMessages() {
  const stale = saveSettingsNeedRefresh?.path === state.activeSave?.path && Boolean(saveSettingsNeedRefresh);
  return [...(stale ? [saveSettingsNeedRefresh.reason === 'worker' ? 'The background tool stopped. Refresh this save to load its choices again.' : 'The active save changed. Refresh player and team choices before previewing.'] : []), ...toolModRequirementMessages(state.page), ...[...scopedSettingsProblems.get(state.page)?.values() ?? []]];
}

async function omitRetiredToolChoices() {
  const toolId = state.page;
  const active = state.activeSave;
  const choices = unavailableToolSourceChoices(toolId);
  if (!choices.length) return;
  const names = choices.map(([key]) => ToolkitInstalledEquipmentSources.retired[key]).join(', ');
  if (!await appConfirm('Omit Unavailable Choices?', `${names} will be turned off for these tool settings. The saved preset and your game save are kept.`, 'Omit Unavailable Choices', '')) return;
  if (state.page !== toolId || state.activeSave !== active) return;
  for (const [, id] of choices) {
    const control = document.getElementById(id);
    if (control) control.checked = false;
  }
  for (const [, id] of choices) document.getElementById(id)?.dispatchEvent(new Event('change', { bubbles: true }));
  captureToolSettings({ persist: true });
  refreshToolPreferencesNotice();
}

function refreshToolPreferencesNotice() {
  const actions = toolCommandActions();
  const stale = saveSettingsNeedRefresh?.path === state.activeSave?.path && Boolean(saveSettingsNeedRefresh);
  if (!actions && !stale) return;
  const messages = preferenceNoticeMessages();
  const previous = content.querySelector('[data-tool-preferences-notice]');
  const key = JSON.stringify(messages);
  if (!messages.length) { previous?.remove(); return; }
  if (previous?.dataset.noticeKey === key) return;
  previous?.remove();
  const notice = document.createElement('div');
  notice.dataset.toolPreferencesNotice = '';
  notice.dataset.noticeKey = key;
  notice.className = 'notice warning section';
  notice.setAttribute('role', 'status');
  const unavailable = unavailableToolSourceChoices(state.page);
  const needsMods = toolModRequirementMessages(state.page).some(message => /Installed Equipment Mods/.test(message));
  notice.innerHTML = `<strong>Review settings before Preview</strong><ul>${messages.map(message => '<li>' + escapeHtml(message) + '</li>').join('')}</ul>${stale ? '<button type="button" class="button" data-refresh-active-save-settings>Refresh Save</button>' : ''}${needsMods ? '<button type="button" class="button secondary" data-open-installed-equipment>Manage Mods</button>' : ''}${unavailable.length ? '<button type="button" class="button secondary" data-omit-retired-equipment>Review Unavailable Choices</button>' : ''}${scopedSettingsProblems.get(state.page)?.size ? '<button type="button" data-accept-updated-selection class="button secondary">Use Available Selections</button>' : ''}`;
  notice.querySelector('[data-omit-retired-equipment]')?.addEventListener('click', omitRetiredToolChoices);
  notice.querySelector('[data-accept-updated-selection]')?.addEventListener('click', () => {
    const available = scopedSettingsProblems.get(state.page);
    for (const id of available.keys()) scopedLastUseSelections.get(state.page)?.delete(id);
    scopedSettingsProblems.delete(state.page);
    captureToolSettings({ persist: true });
    refreshToolPreferencesNotice();
  });
  notice.querySelector('[data-refresh-active-save-settings]')?.addEventListener('click', refreshActiveSaveSettings);
  if (stale || !actions) {
    content.prepend(notice);
    content.querySelectorAll('.dedicated-preview-header .eyebrow').forEach(label => { label.textContent = 'Preview needs refresh'; });
  } else actions.before(notice);
}

function validSettingsSnapshot() {
  if (preferenceNoticeMessages().length) return false;
  const edited = [...content.querySelectorAll('input[id],select[id],textarea[id]')].filter(control => isSettingControl(control)
    && !control.disabled && (!control.closest('[hidden]') || control.closest('.configuration-source')));
  if (edited.some(control => control.validity?.valid === false || control.getAttribute('aria-invalid') === 'true')) return false;
  for (const mode of edited.filter(control => control.id.startsWith('selection-mode-') && control.value === 'selected')) {
    if (document.getElementById(mode.id.slice('selection-mode-'.length))?.selectedOptions?.length === 0) return false;
  }
  if (state.page === 'freshman-equipment') {
    const cross = Number(document.getElementById('equipment-cross-percent')?.value);
    const multiple = Number(document.getElementById('equipment-multiple-percent')?.value);
    if (cross + multiple > 100) return false;
  }
  return true;
}

function clearSaveToolPreviews() {
  for (const cache of [state.prepared, state.jerseyPreviews, state.equipmentPreviews, state.genericPreviews, state.forceWinPreviews, state.dealbreakerPreviews]) cache.clear();
}

async function refreshActiveSaveSettings() {
  const old = state.activeSave;
  if (!old || state.saveLoading || !discardReviewAllowed()) return;
  rememberMapperDraft();
  captureToolSettings();
  resetSeasonLinesState();
  state.saveLoading = true;
  render();
  try {
    const next = await window.cfbToolkit.setActiveSave(old.path);
    if (next.preferencesScope !== old.preferencesScope) {
      resetMapperSession();
      for (const [toolId, values] of state.toolSettings) {
        state.toolSettings.set(toolId, Object.fromEntries(Object.entries(values).filter(([id]) => !isScopedLastUsedSetting(id))));
      }
    }
    state.activeSave = next;
    seedToolLastUsed();
    saveSettingsNeedRefresh = null;
    state.commentaryReview = null;
    clearSaveToolPreviews();
    updateActiveSave();
    await refreshHomeContext();
    toast('Active save refreshed. Review your selections before Preview.');
  } catch (error) {
    toast(readableError(error).message);
  } finally {
    state.saveLoading = false;
    render();
    if (state.page === 'season-lines' && !saveSettingsNeedRefresh) void loadSeasonLines();
  }
}

function bindSaveSettingsFreshness() {
  window.cfbToolkit.onSaveNeedsRefresh?.((savePath, reason) => {
    if (!savePath || savePath !== state.activeSave?.path || state.saveLoading) return;
    saveSettingsNeedRefresh = { path: savePath, reason };
    clearSaveToolPreviews();
    resetSeasonLinesState();
    if (state.page === 'home') refreshHomeMatchupResults();
    const apply = content.querySelector('#apply,#jersey-apply,#equipment-apply,#mapper-apply,#commentary-apply,#roster-apply,#force-apply,#db-apply');
    if (apply) apply.disabled = true;
    refreshToolPreferencesNotice();
  });
  window.cfbToolkit.onToolApplied?.((result, request) => {
    const updated = result.appliedSaveInfo;
    if (!updated || request.savePath !== state.activeSave?.path) return;
    const previousMapperKey = mapperSaveKey(state.activeSave);
    Object.assign(state.activeSave, updated);
    const nextMapperKey = mapperSaveKey(state.activeSave);
    if (previousMapperKey !== nextMapperKey && mapperSaveSessions.has(previousMapperKey)) {
      mapperSaveSessions.set(nextMapperKey, mapperSaveSessions.get(previousMapperKey));
      mapperSaveSessions.delete(previousMapperKey);
    }
    clearSaveToolPreviews();
    resetSeasonLinesState();
    if (state.page === 'home') void ensureHomeLines();
    else if (state.page === 'season-lines') void loadSeasonLines();
  });
}

document.addEventListener('click', event => {
  if (event.target.closest('[data-open-installed-equipment]')) openInstalledEquipmentSettings();
});
