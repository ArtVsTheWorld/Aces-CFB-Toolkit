// One draft window, with per-team tabs; no nested configuration dialogs.
const rosterSettingIds=[...rosterExtraSettingIds,'roster-caliber','roster-age','roster-potential','roster-talent-shares','roster-talent-mix','roster-talent-counts','roster-offense','roster-defense','roster-skin-tone','roster-reorder-depth','roster-makeup'];
const rosterSharedSettingIds=[...rosterSettingIds,'roster-head-profile'];
function rosterValuesToOptions(values){return {...rosterExtraOptions(values),preset:values['roster-caliber'],rosterAge:values['roster-age'],rosterPotential:values['roster-potential'],talentShares:values['roster-talent-shares']?JSON.parse(values['roster-talent-shares']):null,talentMix:values['roster-talent-mix']??(values['roster-talent-shares']?'custom':'balanced'),offensiveScheme:values['roster-offense'],defensiveScheme:values['roster-defense'],skinTonePreset:values['roster-skin-tone'],reorderDepthChart:values['roster-reorder-depth']!==false,rosterMakeup:values['roster-makeup']??'preserve'};}
function rosterAffectedSummary(){if(!document.getElementById('roster-caliber'))return 'Reading roster settings…';const options=rosterGeneratorOptions(),prepared=state.prepared.get(`roster-generator|${state.activeSave?.path}`),names=options.teams;return `${names.slice(0,3).join(', ')}${names.length>3?' +'+(names.length-3)+' more':''} · Every rostered player, including original EA roster players · `+names.slice(0,3).map(name=>{const config=options.teamConfigurations[name]??options;return `${name}: ${prepared?.presets.find(p=>p.id===config.preset)?.name??config.preset} · ${config.rosterAge} age · ${config.rosterPotential} potential${options.teamConfigurations[name]?' (Custom)':''}`;}).join(' | ');}

function readRosterSettings(id) {
  try {
    const value = JSON.parse(document.getElementById(id)?.value || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function writeRosterSettings(id, value) {
  const control = document.getElementById(id);
  const serialized = JSON.stringify(value);
  if (control.value === serialized) return;
  control.value = serialized;
  control.dispatchEvent(new Event('change', { bubbles: true }));
}

function rosterConfigurationValues(root, ids=rosterSettingIds) {
  return Object.fromEntries(ids.flatMap(id => {
    const field = configurationRead(root, id);
    return field ? [[id, configurationValue(field)]] : [];
  }));
}

function addRosterEditorFields(dialog, host, includeStrengthAndAge) {
  const sections=[['roster-build-config','Strength & Age'],['roster-scheme-config','Schemes'],['roster-strength-config','Talent'],['roster-appearance-config','Appearance & Names']];
  const prefix = 'roster-draft-' + configurationSequence + '-';
  const byId = new Map();
  const pages = sections.map(([id, title], index) => {
    const ids = index === 0 ? [...(includeStrengthAndAge ? [id] : []), 'roster-more-config'] : [id];
    return { title, nodes: ids.map(id => {
      const clone = document.getElementById(id).cloneNode(true);
      clone.hidden = false;
      if (!dialog.classList.contains('roster-shared-editor')) clone.querySelectorAll('[data-roster-shared-only]').forEach(field => field.remove());
      for (const field of [clone, ...clone.querySelectorAll('[id]')]) {
        const original = field.id;
        field.dataset.configOriginal = original;
        field.id = prefix + original;
        byId.set(original, field.id);
      }
      return clone;
    }) };
  });
  for (const node of pages.flatMap(page => page.nodes)) {
    for (const field of node.querySelectorAll('[for],[aria-labelledby],[aria-describedby],[aria-controls]')) {
      for (const attribute of ['for', 'aria-labelledby', 'aria-describedby', 'aria-controls']) {
        if (field.hasAttribute(attribute)) field.setAttribute(attribute, field.getAttribute(attribute).split(/\s+/).map(id => byId.get(id) ?? id).join(' '));
      }
    }
  }
  const [build, more] = includeStrengthAndAge ? pages[0].nodes : [null, pages[0].nodes[0]];
  for (const [index, key] of ['preset', 'age'].entries()) {
    const description = more.querySelector('[data-roster-' + key + '-description]');
    if (build) build.children[index].append(description);
    else description.remove();
  }
  addConfigurationPages(dialog, host, pages);
  sortToolkitDropdowns(host);
}

function rosterEditorError(root, names) {
  const schemeError = validateRosterSchemeDraft(root);
  if (schemeError) return schemeError;
  try {
    return RosterTalent.allocationError(rosterReadTalent(root), rosterTalentCounts(names, root));
  } catch {
    return 'Choose a valid talent mix or reset the position shares.';
  }
}

function updateRosterEditorError(dialog, message) {
  const error = dialog.querySelector('[data-config-error]');
  error.textContent = message;
  error.hidden = !message;
  dialog.querySelector('[data-config-save]').disabled = !!message;
}

function openRosterSharedConfiguration() {
  const dialog = createConfigurationDialog({
    title: 'Shared Settings',
    description: 'The face profile applies to every selected team. Team settings can override the other shared choices.',
    eyebrow: 'Roster Generator',
    className: 'roster-focused-editor roster-shared-editor',
    toolLayout: true,
    saveLabel: 'Save Shared Settings',
  });
  if (!dialog) return;
  const draft = document.createElement('div');
  draft.className = 'configuration-draft';
  dialog.querySelector('.configuration-body').append(draft);
  addRosterEditorFields(dialog, draft, false);
  const originals = rosterConfigurationValues(content, rosterSharedSettingIds);
  const controls = rosterSharedSettingIds.map(id => configurationRead(draft, id)).filter(Boolean).map(field => document.getElementById(field.dataset.configOriginal));
  const defaults = { ...rosterDepthDefaults(), 'roster-talent-shares': '', 'roster-talent-counts': '', 'roster-talent-mix': 'balanced' };
  const applyValues = values => controls.forEach(field => setConfigurationValue(configurationRead(draft, field.id), values[field.id]));
  const update = () => {
    syncRosterGeneratorDraft(draft);
    const message = validateConfigurationDraft(draft, { validate: root => rosterEditorError(root) });
    updateRosterEditorError(dialog, message);
    return !message;
  };
  applyValues(originals);
  draft.addEventListener('input', update);
  draft.addEventListener('change', update);
  dialog.querySelector('[data-config-reset]').addEventListener('click', () => {
    const initial = Object.assign({}, ...['roster-more-config','roster-scheme-config','roster-strength-config','roster-appearance-config'].map(id => configurationDefaults(document.getElementById(id))), defaults);
    applyValues(initial);
    update();
  });
  dialog.querySelector('[data-config-save]').addEventListener('click', () => {
    if (!update()) return;
    commitConfigurationDraft(controls, draft, originals, () => dialog.closeEditor());
  });
  update();
  dialog.showModal();
}

// Every team keeps its own unsaved draft while the list and tabs stay in place.
function mountRosterTeamEditor({ dialog, host, teams, shared, getOverride, isProtected }) {
  host.innerHTML = `<aside class="roster-team-sidebar"><p>${teams.length} selected ${teams.length === 1 ? 'team' : 'teams'}</p>
    <div class="roster-team-choices" role="group" aria-label="Selected teams">${teams.map((team, index) => `<button type="button" class="button secondary roster-team-choice" data-roster-edit-team="${index}" aria-pressed="false"><span>${escapeHtml(team.name)}</span><small></small></button>`).join('')}</div>
    ${teams.length > 1 ? '<button type="button" class="button secondary" data-roster-open-bulk>Bulk Team Editor →</button>' : ''}
    </aside><div class="roster-team-editor-panel"><header class="roster-team-editor-heading"><img data-roster-editor-logo alt=""><div><h3 data-roster-editor-title></h3><p data-roster-editor-status></p></div></header>
    <label class="toggle-card"><input type="checkbox" data-roster-custom><span>Use Custom Settings<small>Turn this off to use Shared Settings.</small></span></label>
    <div data-roster-team-content></div></div>`;
  const workspace = host.querySelector('[data-roster-team-content]');
  const custom = host.querySelector('[data-roster-custom]');
  const buttons = Array.from(host.querySelectorAll('[data-roster-edit-team]'));
  const drafts = { single: new Map(), bulk: new Map() };
  let pending = drafts.single;
  let current = teams[0].name;
  addRosterEditorFields(dialog, workspace, true);
  const status = () => {
    for (const [index, team] of teams.entries()) {
      const button = buttons[index];
      button.setAttribute('aria-pressed', String(team.name === current));
      button.querySelector('small').textContent = pending.has(team.name) ? 'Unsaved edits' : getOverride(team.name) ? 'Custom settings' : 'Shared settings';
    }
    const customState = custom.checked ? 'Custom settings' : 'Shared settings';
    const protection = teams.length < 2 ? '' : isProtected(current) ? ' · Excluded from Bulk Setup' : ' · Included in Bulk Setup';
    host.querySelector('[data-roster-editor-status]').textContent = customState + protection;
  };
  const validate = () => {
    if (!custom.checked) return '';
    return validateConfigurationDraft(workspace, { validate: root => rosterEditorError(root, [current]) });
  };
  const refresh = () => {
    for (const field of workspace.querySelectorAll('input,select')) field.disabled = !custom.checked;
    syncRosterGeneratorDraft(workspace);
    status();
    if (!host.hidden) {
      updateRosterEditorError(dialog, validate());
      dialog.querySelector('[data-config-dirty]').textContent = pending.has(current)
        ? 'Unsaved changes for this team.'
        : 'No unsaved changes for this team.';
    }
  };
  const load = () => {
    const team = teams.find(team => team.name === current);
    const draft = pending.get(current);
    const saved = getOverride(current);
    const values = { ...shared, ...saved, ...draft?.values };
    workspace.dataset.rosterTeam = current;
    for (const id of rosterSettingIds) setConfigurationValue(configurationRead(workspace, id), values[id]);
    custom.checked = draft?.custom ?? !!saved;
    host.querySelector('[data-roster-editor-title]').textContent = current;
    const logo = host.querySelector('[data-roster-editor-logo]');
    logo.dataset.teamLogo = '';
    logo.src = forceLogoUrl(team.name);
    bindTeamLogoFallbacks(host);
    refresh();
  };
  const change = () => {
    syncRosterGeneratorDraft(workspace);
    pending.set(current, { custom: custom.checked, values: rosterConfigurationValues(workspace) });
    refresh();
  };
  custom.addEventListener('change', change);
  workspace.addEventListener('input', change);
  workspace.addEventListener('change', change);
  for (const [index, button] of buttons.entries()) button.addEventListener('click', () => {
    current = teams[index].name;
    load();
  });
  return {
    open(name = current, context = 'single') { current = name; pending = drafts[context]; load(); },
    get current() { return current; },
    collect() {
      if (validate()) return undefined;
      const saved = getOverride(current);
      const next = custom.checked ? { ...saved, ...rosterConfigurationValues(workspace) } : null;
      if (next) delete next.batchSpending;
      return next;
    },
    discardPending(name) { if (name) pending.delete(name); else pending.clear(); },
  };
}
