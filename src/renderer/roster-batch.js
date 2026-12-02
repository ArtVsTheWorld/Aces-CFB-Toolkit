/* Bulk setup and team edits share an isolated draft until Save Changes. */
function openRosterTeamConfiguration() {
  const names = selected('#roster-teams');
  if (!names.length) return;
  const prepared = rosterPrepared();
  const teams = prepared.teams.filter(team => names.includes(team.name)).sort((a, b) => a.name.localeCompare(b.name));
  if (!teams.length) return;
  const teamsByName = new Map(teams.map(team => [team.name, team]));
  const shared = rosterConfigurationValues(content);
  let savedBulk = readRosterSettings('roster-team-bulk-settings');
  let savedTeams = readRosterSettings('roster-team-settings');
  let drafts = structuredClone(savedTeams);
  const storedNames = key => Array.isArray(savedBulk[key]) ? savedBulk[key] : [];
  const overrides = new Map([
    ...storedNames('unskipped').map(name => [name, false]),
    ...storedNames('skipped').map(name => [name, true]),
  ]);
  const manual = new Set(Object.keys(savedTeams));
  const chosen = new Set();
  const fields = [
    ['caliber', 'Strength', 'roster-caliber', prepared.presets],
    ['age', 'Age', 'roster-age', prepared.agePresets],
    ['potential', 'Potential', 'roster-potential', prepared.potentialPresets],
    ['offense', 'Offense', 'roster-offense', prepared.offensiveSchemes],
    ['defense', 'Defense', 'roster-defense', prepared.defensiveSchemes],
    ['spending', 'Talent Mix', 'roster-talent-mix', [{ id: 'custom', name: 'Custom Mix' }, ...RosterTalent.spendingPresets]],
  ];
  const dialog = createConfigurationDialog({
    title: 'Team Settings',
    description: 'Change one team’s roster settings.',
    eyebrow: 'Roster Generator',
    className: 'roster-focused-editor roster-batch-dialog',
    saveLabel: 'Save Team Settings',
    toolLayout: true,
  });
  if (!dialog) return;
  const body = dialog.querySelector('.configuration-body');
  const title = dialog.querySelector('h2');
  title.tabIndex = -1;
  const description = dialog.querySelector('.configuration-description');
  const saveButton = dialog.querySelector('[data-config-save]');
  const dirtyStatus = dialog.querySelector('[data-config-dirty]');
  dialog.querySelector('[data-config-reset]').hidden = true;
  const backButton = document.createElement('button');
  backButton.type = 'button';
  backButton.className = 'button secondary roster-editor-back';
  backButton.setAttribute('aria-label', 'Back');
  backButton.innerHTML = '<span aria-hidden="true">←</span> Back';
  dialog.querySelector('.configuration-header').prepend(backButton);
  const option = (id, label) => `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`;
  const fieldOptions = ([, , key, items], team) => items.map(item => {
    let label = item.name;
    if (item.id === 'auto' && team) {
      const side = key === 'roster-offense' ? 'offense' : 'defense';
      const detected = prepared.nativeSchemes.find(scheme => scheme.enum === team.schemes?.[side]);
      label = detected?.scheme ?? item.name;
    }
    if (item.targetMode === 'existing') label += ' · Current team average';
    else if (item.targetAverage !== undefined) label += ' · ' + displayRating(item.targetAverage) + ' avg OVR';
    return option(item.id, label);
  }).join('');
  const poolFields = [['age', 'Ages', prepared.agePresets], ['potential', 'Potential', prepared.potentialPresets], ['spending', 'Talent Mixes', RosterTalent.spendingPresets]];
  body.innerHTML = `<div class="roster-bulk-view" data-roster-list-view hidden>
    <section class="roster-bulk-panel" aria-labelledby="roster-bulk-setup-title">
      <h3 id="roster-bulk-setup-title">Bulk Setup</h3>
      <div class="roster-bulk-start">
        <div><label for="batch-approach">Starting Configuration</label><select id="batch-approach" data-batch-mode data-order="preserve">
          <option value="identity">Keep Each Team Similar</option><option value="variety">Add Some Variety</option><option value="shuffle">Shuffle Everything</option>
        </select><p class="roster-bulk-hint" data-batch-description></p></div>
        <fieldset class="roster-bulk-overrides"><legend>Shared Overrides</legend>
          <div class="roster-bulk-chips">${fields.map(([id, label]) => `<label class="roster-bulk-chip"><input type="checkbox" data-batch-lock="${id}"><span>${label}</span></label>`).join('')}
            <label class="roster-bulk-chip"><input type="checkbox" data-batch-lock-all><span>Select All</span></label>
          </div>
        </fieldset>
      </div>
      <details class="roster-bulk-advanced" data-batch-pools><summary>Advanced Options</summary>
        <div class="roster-bulk-pools"><fieldset><legend>Strength Chances</legend>
        <p class="roster-bulk-hint">Used by Add Some Variety. Higher numbers make a choice more likely. Use 0 to leave it out. The total can exceed 100.</p>
        ${prepared.presets.map(preset => `<label><span>${escapeHtml(preset.name)}<small>${preset.targetMode === 'existing' ? 'Current team average' : displayRating(preset.targetAverage) + ' avg OVR'}</small></span><input type="number" min="0" max="100" step="1" data-batch-weight="${escapeHtml(preset.id)}" value="${RosterBatch.defaultCaliberWeights[preset.id] ?? 0}" aria-label="${escapeHtml(preset.name)} frequency"></label>`).join('')}</fieldset>
        ${poolFields.map(([key, label, items]) => `<fieldset><legend>Allowed ${label}</legend>${items.map(item => `<label class="roster-bulk-pool-choice"><input type="checkbox" data-batch-pool="${key}" value="${escapeHtml(item.id)}" ${key === 'age' && item.id === 'seniors' || key === 'potential' && ['dead-end', 'sky'].includes(item.id) ? '' : 'checked'}><span>${escapeHtml(item.name)}</span></label>`).join('')}</fieldset>`).join('')}
        </div>
      </details>
      <div class="roster-bulk-apply"><label class="roster-bulk-chip"><input type="checkbox" data-batch-protect checked><span>Preserve Customized Teams</span></label>
        <button type="button" class="button" data-batch-build>Apply Bulk Setup</button></div>
    </section>
    <section class="roster-bulk-panel roster-bulk-teams" aria-labelledby="roster-bulk-team-title">
      <header class="roster-bulk-team-header"><div><h3 id="roster-bulk-team-title">Team Settings</h3><p class="roster-bulk-hint" data-batch-status role="status"></p></div>
      <input type="search" class="input" data-batch-search placeholder="Find a team…" aria-label="Find a team"></header>
      <div class="roster-bulk-context" data-batch-context hidden>
        <div class="roster-bulk-context-actions"><strong data-batch-selection aria-live="polite"></strong>
          <button type="button" class="button secondary" data-batch-context-action="fields" aria-expanded="false" aria-controls="roster-bulk-fields">Edit Fields</button>
          <button type="button" class="button secondary" data-batch-context-action="copy" aria-expanded="false" aria-controls="roster-bulk-copy">Copy From</button>
          <button type="button" class="button secondary roster-bulk-more" data-batch-context-action="more" aria-label="More actions for selected teams" aria-expanded="false" aria-controls="roster-bulk-more">⋯</button>
        </div>
        <div class="roster-bulk-context-pane" id="roster-bulk-fields" data-batch-context-pane="fields" hidden>
          <div class="roster-bulk-edit-fields">${fields.map(field => {
            const [id, label] = field;
            return `<label>${label}<select data-batch-edit-field="${id}" data-order="preserve"><option value="">Leave unchanged</option>${fieldOptions(field)}</select></label>`;
          }).join('')}</div>
          <button type="button" class="button secondary" data-batch-edit-selected disabled>Apply Selected Fields</button>
        </div>
        <div class="roster-bulk-context-pane roster-bulk-inline" id="roster-bulk-copy" data-batch-context-pane="copy" hidden>
          <label>Copy Settings From<select data-batch-copy-source data-order="preserve"><option value="">Shared Settings</option>${teams.map(team => option(team.name, team.name)).join('')}</select></label>
          <button type="button" class="button secondary" data-batch-copy>Copy to Selected Teams</button>
        </div>
        <div class="roster-bulk-context-pane roster-bulk-context-actions" id="roster-bulk-more" data-batch-context-pane="more" hidden>
          <button type="button" class="button secondary" data-batch-selected-action="shared">Use Shared Settings</button>
          <button type="button" class="button secondary" data-batch-selected-action="exclude">Exclude from Bulk Setup</button>
          <button type="button" class="button secondary" data-batch-selected-action="include">Include in Bulk Setup</button>
          <button type="button" class="button secondary" data-batch-selected-action="default">Follow Bulk Setup Protection</button>
        </div>
      </div>
      <div class="roster-bulk-table" tabindex="0" role="region" aria-label="Team settings table"><table><thead><tr>
        <th scope="col"><input type="checkbox" data-batch-select-all aria-label="Select all visible teams"></th>
        <th scope="col">Team</th>${fields.map(([, label]) => `<th scope="col">${label}</th>`).join('')}
        <th scope="col"><span class="roster-detail-owner">Actions</span></th>
      </tr></thead><tbody data-batch-rows></tbody></table></div>
      <p data-batch-empty class="roster-bulk-hint" hidden>No teams match this search.</p>
    </section>
  </div><section class="roster-team-editor" data-roster-editor-view hidden></section>`;

  const list = body.querySelector('[data-roster-list-view]');
  const host = body.querySelector('[data-roster-editor-view]');
  const protect = list.querySelector('[data-batch-protect]');
  const mode = list.querySelector('[data-batch-mode]');
  const weights = [...list.querySelectorAll('[data-batch-weight]')];
  const locks = [...list.querySelectorAll('[data-batch-lock]')];
  const lockAll = list.querySelector('[data-batch-lock-all]');
  const pools = [...list.querySelectorAll('[data-batch-pool]')];
  const rows = list.querySelector('[data-batch-rows]');
  const table = list.querySelector('.roster-bulk-table');
  const search = list.querySelector('[data-batch-search]');
  const selectAll = list.querySelector('[data-batch-select-all]');
  const buildButton = list.querySelector('[data-batch-build]');
  const editFields = [...list.querySelectorAll('[data-batch-edit-field]')];
  const editSelected = list.querySelector('[data-batch-edit-selected]');
  let view = 'team';
  let rowMenu = '';
  let contextPane = '';
  let listScrollTop = 0;
  let returnRow = '';
  let lastIndividualTeam = teams[0].name;

  const isExcluded = name => overrides.get(name) ?? (protect.checked && manual.has(name));
  const effective = name => {
    const values = { ...shared, ...drafts[name] };
    return rosterRefreshTalentValues(values, rosterTeamPositionCounts(teamsByName.get(name), values));
  };
  const setOverride = (name, values) => {
    if (values) {
      drafts[name] = structuredClone(values);
      manual.add(name);
    } else {
      delete drafts[name];
      manual.delete(name);
    }
  };
  const settings = () => ({
    mode: mode.value,
    protect: protect.checked,
    locks: Object.fromEntries(locks.map(input => [input.dataset.batchLock, input.checked])),
    pools: Object.fromEntries(poolFields.map(([key]) => [key, pools.filter(input => input.dataset.batchPool === key && input.checked).map(input => input.value)])),
    caliberWeights: Object.fromEntries(weights.map(input => [input.dataset.batchWeight, Number(input.value)])),
    skipped: [...overrides].filter(([, excluded]) => excluded).map(([name]) => name),
    unskipped: [...overrides].filter(([name, excluded]) => !excluded && Object.hasOwn(drafts, name)).map(([name]) => name),
  });
  const normalizedSavedSettings = () => ({
    mode: savedBulk.mode ?? defaultSettings.mode,
    protect: savedBulk.protect ?? defaultSettings.protect,
    locks: { ...defaultSettings.locks, ...savedBulk.locks },
    pools: { ...defaultSettings.pools, ...savedBulk.pools },
    caliberWeights: { ...defaultSettings.caliberWeights, ...savedBulk.caliberWeights },
  });
  const defaultSettings = settings();
  const restored = normalizedSavedSettings();
  if ([...mode.options].some(item => item.value === restored.mode)) mode.value = restored.mode;
  protect.checked = restored.protect !== false;
  for (const input of locks) input.checked = restored.locks[input.dataset.batchLock] === true;
  for (const input of pools) {
    const allowed = restored.pools[input.dataset.batchPool];
    if (Array.isArray(allowed)) input.checked = allowed.includes(input.value);
  }
  for (const input of weights) {
    const value = restored.caliberWeights[input.dataset.batchWeight];
    if (Number.isInteger(value) && value >= 0 && value <= 100) input.value = value;
  }
  let savedControls = JSON.stringify(settings());
  const isDirty = () => JSON.stringify(drafts) !== JSON.stringify(savedTeams) ||
    JSON.stringify(settings()) !== savedControls || weights.some(input => !input.value || !input.checkValidity());
  const validateSetup = config => {
    if (weights.some(input => input.value === '' || !input.checkValidity())) {
      return 'Enter a whole number from 0 to 100 for each roster strength.';
    }
    if (config.mode === 'variety' && !config.locks.caliber && !Object.values(config.caliberWeights).some(weight => weight > 0)) {
      return 'Give at least one roster strength a chance above 0.';
    }
    if (config.mode !== 'identity') {
      for (const [key, label] of poolFields) {
        if (!config.locks[key] && !config.pools[key].length) return 'Select at least one option for ' + label.toLowerCase() + '.';
      }
    }
    return '';
  };
  const validate = () => {
    const setupError = validateSetup(settings());
    if (setupError) return setupError;
    for (const team of teams) {
      if (!drafts[team.name]) continue;
      const values = effective(team.name);
      const schemeError = validateRosterSchemeValues(values, [team.name]);
      if (schemeError) return schemeError;
      try {
        const shares = values['roster-talent-shares'] ? JSON.parse(values['roster-talent-shares']) : null;
        const error = RosterTalent.allocationError(shares, rosterTeamPositionCounts(team, values));
        if (error) return team.name + ': ' + error;
      } catch {
        return team.name + ': choose a valid talent mix.';
      }
    }
    return '';
  };
  const refreshStatus = () => {
    const error = validate();
    updateRosterEditorError(dialog, error);
    buildButton.disabled = !!validateSetup(settings()) || teams.every(team => isExcluded(team.name));
    dirtyStatus.textContent = isDirty() ? 'Unsaved changes. Cancel discards this draft.' : 'No unsaved changes.';
  };
  const visibleTeams = () => {
    const query = search.value.trim().toLowerCase();
    return teams.filter(team => team.name.toLowerCase().includes(query));
  };
  const showContext = () => {
    list.querySelector('[data-batch-context]').hidden = !chosen.size;
    list.querySelector('[data-batch-selection]').textContent = chosen.size + ' selected';
    for (const button of list.querySelectorAll('[data-batch-context-action]')) {
      button.setAttribute('aria-expanded', String(button.dataset.batchContextAction === contextPane));
    }
    for (const pane of list.querySelectorAll('[data-batch-context-pane]')) pane.hidden = pane.dataset.batchContextPane !== contextPane;
    const visible = visibleTeams();
    selectAll.checked = visible.length > 0 && visible.every(team => chosen.has(team.name));
    selectAll.indeterminate = !selectAll.checked && visible.some(team => chosen.has(team.name));
    selectAll.disabled = !visible.length;
    editSelected.disabled = editFields.every(control => !control.value);
  };
  const render = () => {
    const top = table.scrollTop;
    const left = table.scrollLeft;
    const visible = visibleTeams();
    rows.innerHTML = visible.map(team => {
      const index = teams.indexOf(team);
      const values = effective(team.name);
      const excluded = isExcluded(team.name);
      const expanded = rowMenu === team.name;
      const cells = fields.map(field => {
        const [id, label, key, items] = field;
        let current = items.find(item => item.id === values[key])?.name ?? 'Choose a value';
        if (values[key] === 'auto') {
          const side = id === 'offense' ? 'offense' : 'defense';
          current = prepared.nativeSchemes.find(scheme => scheme.enum === team.schemes?.[side])?.scheme ?? current;
        }
        return `<td><button type="button" class="roster-bulk-cell" data-batch-cell="${id}" aria-label="${escapeHtml(team.name + ' ' + label + ', ' + current)}">${escapeHtml(current)}</button></td>`;
      }).join('');
      return `<tr data-batch-team="${index}">
        <td><input type="checkbox" data-batch-select ${chosen.has(team.name) ? 'checked' : ''} aria-label="Select ${escapeHtml(team.name)}"></td>
        <th scope="row"><div class="roster-bulk-team"><img data-team-logo src="${forceLogoUrl(team.name)}" alt=""><div><strong>${escapeHtml(team.name)}</strong>
          <small>${drafts[team.name] ? 'Custom settings' : 'Shared settings'}${excluded ? ' · Excluded' : ''}</small></div></div></th>
        ${cells}<td><button type="button" class="button secondary roster-bulk-more" data-batch-row-action="menu" aria-label="Actions for ${escapeHtml(team.name)}" aria-expanded="${expanded}" aria-controls="roster-bulk-row-${index}">⋯</button></td>
      </tr><tr class="roster-bulk-row-menu" data-batch-team="${index}" id="roster-bulk-row-${index}" ${expanded ? '' : 'hidden'}><td colspan="9"><div class="roster-bulk-context-actions">
        <span class="roster-bulk-roster-count">${team.rosterSize} players · ${escapeHtml(displayRating(team.averageOverall, { digits: 1 }))} average OVR</span>
        <button type="button" class="button secondary" data-batch-row-action="edit">Edit Team</button>
        <button type="button" class="button secondary" data-batch-row-action="copy">Copy From</button>
        <button type="button" class="button secondary" data-batch-row-action="reroll" ${excluded ? 'disabled' : ''}>Apply Bulk Setup</button>
        <button type="button" class="button secondary" data-batch-row-action="shared">Use Shared Settings</button>
        <button type="button" class="button secondary" data-batch-row-action="${excluded ? 'include' : 'exclude'}">${excluded ? 'Include in Bulk Setup' : 'Exclude from Bulk Setup'}</button>
      </div></td></tr>`;
    }).join('');
    const custom = teams.filter(team => drafts[team.name]).length;
    const excluded = teams.filter(team => isExcluded(team.name)).length;
    const count = visible.length < teams.length ? `${visible.length} of ${teams.length} teams · ` : '';
    list.querySelector('[data-batch-status]').textContent = `${count}${teams.length - custom} shared · ${custom} custom · ${excluded} excluded`;
    list.querySelector('[data-batch-empty]').hidden = !!visible.length;
    showContext();
    bindTeamLogoFallbacks(rows);
    table.scrollTop = top;
    table.scrollLeft = left;
    refreshStatus();
  };
  const focusRow = (index, selector) => rows.querySelector(`[data-batch-team="${index}"] ${selector}`)?.focus();
  const applyFields = (name, edits) => {
    const next = { ...drafts[name], ...edits };
    if (next['roster-talent-mix'] === 'custom' && edits['roster-talent-mix']) {
      const previous = effective(name);
      next['roster-talent-shares'] = previous['roster-talent-shares'];
      next['roster-talent-counts'] = previous['roster-talent-counts'];
    }
    delete next.batchSpending;
    setOverride(name, next);
  };
  const copySettings = (source, targets) => {
    const values = source ? effective(source) : shared;
    for (const name of targets) {
      if (name === source) continue;
      setOverride(name, rosterRefreshTalentValues(structuredClone(values), rosterTeamPositionCounts(teamsByName.get(name), values)));
    }
  };
  const build = targets => {
    const config = settings();
    const error = validateSetup(config);
    if (error) return updateRosterEditorError(dialog, error);
    const available = targets.filter(team => !isExcluded(team.name));
    if (!available.length) return;
    try {
      Object.assign(drafts, RosterBatch.build({
        ...config,
        teams: available,
        shared,
        preserveExisting: false,
        presets: prepared.presets,
        schemes: prepared.nativeSchemes,
        countsFor: rosterTeamPositionCounts,
      }));
      render();
    } catch (problem) {
      updateRosterEditorError(dialog, problem.message);
    }
  };
  const describe = () => {
    const descriptions = {
      identity: 'Keep current strength and schemes where available. Use standard ages and potential and a balanced talent mix.',
      variety: 'Vary strength, ages, potential and talent mix using Advanced Options.',
      shuffle: 'Shuffle strength and schemes. Limit ages, potential and talent mix in Advanced Options.',
    };
    list.querySelector('[data-batch-description]').textContent = descriptions[mode.value];
    list.querySelector('[data-batch-pools]').hidden = mode.value === 'identity';
  };
  const syncLocks = () => {
    lockAll.checked = locks.every(input => input.checked);
    lockAll.indeterminate = !lockAll.checked && locks.some(input => input.checked);
  };

  const editor = mountRosterTeamEditor({
    dialog, host, teams, shared,
    getOverride: name => view === 'bulk-team' ? drafts[name] : savedTeams[name],
    isProtected: isExcluded,
  });
  const editTeam = (name, fromBulk = false, focus = true) => {
    view = fromBulk ? 'bulk-team' : 'team';
    if (fromBulk) {
      listScrollTop = body.scrollTop;
      returnRow = name;
    }
    list.hidden = true;
    host.hidden = false;
    const bulkButton = host.querySelector('[data-roster-open-bulk]');
    if (bulkButton) bulkButton.hidden = fromBulk;
    title.textContent = 'Team Settings';
    description.textContent = fromBulk ? 'Save these team edits to the bulk draft.' : 'Change one team’s roster settings.';
    saveButton.textContent = fromBulk ? 'Save Changes' : 'Save Team Settings';
    editor.open(name ?? lastIndividualTeam, fromBulk ? 'bulk' : 'single');
    body.scrollTop = 0;
    if (focus) host.querySelector('[data-roster-edit-team][aria-pressed="true"]').focus();
  };
  const showList = () => {
    view = 'bulk';
    host.hidden = true;
    list.hidden = false;
    title.textContent = 'Bulk Team Editor';
    description.textContent = 'Set up or edit multiple teams before saving.';
    saveButton.textContent = 'Save Changes';
    render();
    body.scrollTop = listScrollTop;
    title.focus({ preventScroll: true });
    if (returnRow) {
      focusRow(teams.indexOf(teamsByName.get(returnRow)), '[data-batch-row-action="menu"]');
      returnRow = '';
    }
  };
  host.querySelector('[data-roster-open-bulk]')?.addEventListener('click', () => {
    lastIndividualTeam = editor.current;
    showList();
  });
  backButton.addEventListener('click', () => {
    if (view === 'bulk-team') {
      editor.discardPending();
      showList();
    } else if (view === 'bulk') {
      listScrollTop = body.scrollTop;
      editTeam();
      if (isDirty()) dirtyStatus.textContent = 'The Bulk Team Editor still has unsaved changes.';
    }
    else dialog.closeEditor();
  });
  dialog.addEventListener('click', event => {
    if (view !== 'bulk-team' || !event.target.closest('.configuration-footer [data-config-cancel]')) return;
    event.stopPropagation();
    editor.discardPending();
    showList();
  }, { capture: true });

  list.addEventListener('input', event => {
    if (event.target === search) render();
    if (event.target.matches('[data-batch-weight]')) refreshStatus();
  });
  list.addEventListener('change', event => {
    const input = event.target;
    if (input === mode) { describe(); refreshStatus(); }
    if (input === lockAll) {
      locks.forEach(lock => { lock.checked = lockAll.checked; });
      syncLocks();
      refreshStatus();
    }
    if (input.matches('[data-batch-lock],[data-batch-pool]')) { syncLocks(); refreshStatus(); }
    if (input === protect) render();
    if (input === selectAll) {
      for (const { name } of visibleTeams()) {
        if (selectAll.checked) chosen.add(name);
        else chosen.delete(name);
      }
      render();
    }
    if (input.matches('[data-batch-select]')) {
      const { name } = teams[Number(input.closest('tr').dataset.batchTeam)];
      if (input.checked) chosen.add(name);
      else chosen.delete(name);
      if (!chosen.size) contextPane = '';
      showContext();
    }
    if (input.matches('[data-batch-edit-field]')) showContext();
  });
  buildButton.addEventListener('click', () => build(teams));
  list.addEventListener('click', event => {
    const toggle = event.target.closest('[data-batch-context-action]');
    if (toggle) {
      const next = toggle.dataset.batchContextAction;
      contextPane = contextPane === next ? '' : next;
      showContext();
      if (contextPane) list.querySelector(`[data-batch-context-pane="${contextPane}"] :is(select, button)`)?.focus();
    }
    const action = event.target.closest('[data-batch-selected-action]')?.dataset.batchSelectedAction;
    if (action) {
      for (const name of chosen) setTeamAction(name, action);
      render();
    }
  });
  editSelected.addEventListener('click', () => {
    const edits = Object.fromEntries(fields.flatMap(([, , key], index) => editFields[index].value ? [[key, editFields[index].value]] : []));
    for (const name of chosen) applyFields(name, edits);
    for (const select of editFields) select.value = '';
    render();
    list.querySelector('[data-batch-context-action="fields"]').focus();
  });
  const copySource = list.querySelector('[data-batch-copy-source]');
  list.querySelector('[data-batch-copy]').addEventListener('click', () => {
    copySettings(copySource.value, chosen);
    render();
  });
  function setTeamAction(name, action) {
    if (action === 'shared') setOverride(name, null);
    else if (action === 'default') overrides.delete(name);
    else overrides.set(name, action === 'exclude');
  }
  rows.addEventListener('click', event => {
    const trigger = event.target.closest('[data-batch-cell], [data-batch-row-action]');
    if (!trigger) return;
    const index = Number(trigger.closest('tr').dataset.batchTeam);
    const team = teams[index];
    const action = trigger.dataset.batchRowAction;
    if (action === 'edit') return editTeam(team.name, true);
    if (action === 'menu') {
      rowMenu = rowMenu === team.name ? '' : team.name;
      render();
      return focusRow(index, '[data-batch-row-action="menu"]');
    }
    if (action === 'copy') {
      chosen.clear();
      chosen.add(team.name);
      contextPane = 'copy';
      render();
      return copySource.focus();
    }
    if (action === 'reroll') build([team]);
    else if (action) setTeamAction(team.name, action);
    if (action) {
      rowMenu = '';
      render();
      return focusRow(index, '[data-batch-row-action="menu"]');
    }
    const field = fields.find(([id]) => id === trigger.dataset.batchCell);
    const [id, label, key] = field;
    const select = document.createElement('select');
    select.innerHTML = fieldOptions(field, team);
    select.value = effective(team.name)[key];
    select.setAttribute('aria-label', team.name + ' ' + label);
    trigger.replaceWith(select);
    select.focus();
    const restore = () => {
      if (select.isConnected) select.replaceWith(trigger);
    };
    select.addEventListener('blur', restore, { once: true });
    select.addEventListener('keydown', keyEvent => {
      if (keyEvent.key !== 'Escape') return;
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      restore();
      trigger.focus();
    });
    select.addEventListener('change', () => {
      if (select.value) applyFields(team.name, { [key]: select.value });
      render();
      focusRow(index, `[data-batch-cell="${id}"]`);
    });
  });
  saveButton.addEventListener('click', () => {
    if (view !== 'bulk') {
      const saved = editor.collect();
      if (saved === undefined) return;
      const name = editor.current;
      setOverride(name, saved);
      editor.discardPending(name);
      if (view === 'bulk-team') {
        showList();
        return;
      }
      if (saved) savedTeams[name] = structuredClone(saved);
      else delete savedTeams[name];
      writeRosterSettings('roster-team-settings', savedTeams);
      editor.open(name);
      dirtyStatus.textContent = 'Team settings saved. You can keep editing.';
      saveButton.focus({ preventScroll: true });
      return;
    }
    const error = validate();
    if (error) return updateRosterEditorError(dialog, error);
    savedTeams = structuredClone(drafts);
    for (const name of Object.keys(savedTeams)) manual.add(name);
    savedBulk = settings();
    savedControls = JSON.stringify(savedBulk);
    writeRosterSettings('roster-team-settings', savedTeams);
    writeRosterSettings('roster-team-bulk-settings', savedBulk);
    editTeam();
    dirtyStatus.textContent = 'Bulk changes saved. You can keep editing individual teams.';
  });

  describe();
  syncLocks();
  editTeam(undefined, false, false);
  dialog.showModal();
}
