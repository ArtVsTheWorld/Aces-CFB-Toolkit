/* Presentation-only editors. Canonical controls stay in the tool form; windows
 * edit isolated clones and emit the existing change events only after Save. */
let configurationSequence = 0;
const configurationEntries = new WeakMap();

function createConfigurationDialog({ title, titleHelp = "", description = "", eyebrow = "Configuration", className = "", saveLabel = "Save Settings", immediate = false, toolLayout }) {
  if (document.querySelector("dialog.configuration-dialog[open]")) return null;
  const opener = document.activeElement, dialog = document.createElement("dialog"), token = `configuration-${++configurationSequence}`;
  dialog.className = `configuration-dialog ${className}${(toolLayout??Boolean(document.querySelector('[data-equipment-flow],[data-other-tool-flow],[data-ui-tool-review]'))) ? ' tool-ui-dialog' : ''}`;
  dialog.setAttribute("aria-labelledby", `${token}-title`);
  dialog.setAttribute("aria-describedby", `${token}-description`);
  dialog.innerHTML = `<header class="configuration-header"><div><div class="eyebrow">${escapeHtml(eyebrow)}</div><h2 id="${token}-title">${escapeHtml(title)}</h2></div><button type="button" class="button secondary" data-config-cancel aria-label="Close ${escapeHtml(title)}">×</button></header><p id="${token}-description" class="configuration-description">${escapeHtml(description)}</p><div class="configuration-body"></div><footer class="configuration-footer"><div><span data-config-dirty>${immediate ? "Changes are saved immediately on this computer." : "Save keeps these settings. Cancel discards the draft."}</span><p class="configuration-error" role="alert" data-config-error hidden></p></div><div class="configuration-footer-actions">${immediate ? "" : '<button type="button" class="button secondary" data-config-reset>Reset Defaults</button><button type="button" class="button secondary" data-config-cancel>Cancel</button>'}<button type="button" class="button" data-config-save>${escapeHtml(saveLabel)}</button></div></footer>`;
  document.body.append(dialog);
  if (titleHelp) { dialog.querySelector('h2').insertAdjacentHTML('beforeend', ' ' + modelHelpButton(title, titleHelp)); bindModelHelp(dialog); }
  dialog.closeEditor = () => { dialog.close(); dialog.remove(); if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  dialog.querySelectorAll("[data-config-cancel]").forEach(button => button.addEventListener("click", () => dialog.closeEditor()));
  dialog.addEventListener("cancel", event => { event.preventDefault(); dialog.closeEditor(); });
  ToolkitWorkspace.bindEditor(dialog);
  return dialog;
}
function closeConfigurationDialogs() { document.querySelectorAll("dialog.configuration-dialog").forEach(dialog => dialog.closeEditor()); }
function originalEaProtectionMarkup(id, description = 'Keep verified original EA players and players added by Real Players.') {
  return `<label class="toggle-card original-ea-protection">
    <input type="checkbox" role="switch" id="${id}" aria-labelledby="${id}-label" aria-describedby="${id}-description" checked>
    <span><strong id="${id}-label">Protect Original EA Roster Players</strong><small id="${id}-description">${escapeHtml(description)}</small></span>
    <span class="protection-state" aria-hidden="true"><span class="protection-on">On</span><span class="protection-off">Off</span></span>
  </label>`;
}
function configurationValue(control) { return control.multiple ? [...control.selectedOptions].map(option => option.value) : ["checkbox", "radio"].includes(control.type) ? control.checked : control.value; }
function setConfigurationValue(control, value) {
  if (control.multiple) { const chosen = new Set(value); [...control.options].forEach(option => option.selected = chosen.has(option.value)); }
  else if (["checkbox", "radio"].includes(control.type)) control.checked = Boolean(value);
  else control.value = value;
}
function configurationControls(root) { return [...root.querySelectorAll("input[id],select[id],textarea[id]")].filter(control => control.type !== "file" && control.type !== "search" && !(control.tagName !== "SELECT" && control.id.includes("search"))); }
function configurationDefaults(source) {
  return Object.fromEntries(configurationControls(source).map(control => [control.id, control.multiple ? [...control.options].filter(option => option.defaultSelected).map(option => option.value) : ["checkbox", "radio"].includes(control.type) ? control.defaultChecked : control.tagName === "SELECT" ? [...control.options].find(option => option.defaultSelected)?.value ?? control.options[0]?.value ?? "" : control.defaultValue]));
}
function configurationSelectionSummary(control, empty = multiSelectEmptyMeaning(control.id) === "All" ? "All allowed" : "None selected") {
  const chosen = [...control.selectedOptions], labels = chosen.map(option => option.textContent.trim() + (option.dataset?.user === "true" ? " (User)" : ""));
  return chosen.length ? `${chosen.length} of ${control.options.length} selected · ${labels.slice(0, 3).join(", ")}${labels.length > 3 ? ` +${labels.length - 3} more` : ""}` : empty;
}
function configurationRead(root, id) { return root.querySelector(`[data-config-original="${id}"]`) ?? root.querySelector(`#${id}`); }
function configurationLabel(root, id) { const control = configurationRead(root, id); return control?.selectedOptions?.[0]?.textContent.trim() ?? ""; }
function equipmentPlayerFilterSummary(root, prefix = 'equipment') {
  const parts = [];
  const trueFreshmenOnly = configurationRead(root, prefix + '-true-freshmen')?.checked;
  if (trueFreshmenOnly) parts.push('True Freshmen Only');
  for (const [id, label] of [['positions', 'Positions'], ['classes', 'Class Years'], ['bodies', 'Body Types']]) {
    if (id === 'classes' && trueFreshmenOnly) continue;
    const control = configurationRead(root, prefix + '-' + id);
    if (control?.selectedOptions.length && control.selectedOptions.length < control.options.length) {
      parts.push(label + ': ' + configurationSelectionSummary(control));
    }
  }
  const skinTone = skinToneScopeSummary(root, prefix);
  if (skinTone) parts.push(skinTone);
  const redshirtId = prefix + '-redshirt-group';
  const redshirt = configurationRead(root, redshirtId);
  if (!trueFreshmenOnly && redshirt?.value && redshirt.value !== 'all') parts.push(configurationLabel(root, redshirtId));
  const min = configurationRead(root, prefix + '-min').value;
  const max = configurationRead(root, prefix + '-max').value;
  if (min && max) parts.push(`OVR ${min}–${max}`);
  else if (min) parts.push(`OVR ${min}+`);
  else if (max) parts.push(`OVR ${max} or Lower`);
  return parts.join(' · ') || 'All Eligible Players';
}

function configurationNumber(root, id) { const control = configurationRead(root, id); return control?.value.trim() === "" ? NaN : Number(control?.value); }
const redshirtFilterIds = ['equipment-redshirt-group','quickstart-redshirt-group','commentary-redshirt','boost-redshirt','nil-redshirts','dna-redshirt'];
function redshirtScopeValue(value) {
  if (!Array.isArray(value)) return ['all','true','redshirt'].includes(value) ? value : 'all';
  if (!value.length || value.includes('Previous') && value.some(status => status !== 'Previous')) return 'all';
  return value.every(status => status === 'Previous') ? 'redshirt' : 'true';
}
function redshirtScopeStatuses(value) {
  return ({ all: [], true: ['Eligible','Current'], redshirt: ['Previous'] })[redshirtScopeValue(value)];
}
function redshirtScopeSummary(root, id) {
  return `Redshirt Scope: ${configurationLabel(root, id) || 'All Players'}`;
}
function redshirtScopeMarkup(id, value = 'all') {
  return `<div class="redshirt-scope"><label for="${id}">Redshirt Scope ${modelHelpButton('Redshirt Scope','All Players includes every redshirt status. True includes players who have not previously redshirted, including those currently redshirting. Redshirt includes players who previously redshirted. Combine this with Class Years to choose, for example, redshirt sophomores.')}</label><select id="${id}" data-order="preserve">${[['all','All Players'],['true','True'],['redshirt','Redshirt']].map(([key,label])=>`<option value="${key}" ${key===value?'selected':''}>${label}</option>`).join('')}</select></div>`;
}
function migrateRedshirtFilterSettings(values) {
  for (const id of redshirtFilterIds) if (Object.hasOwn(values,id)) values[id] = redshirtScopeValue(values[id]);
  return values;
}
// Pages move existing draft controls rather than recreating them. Selection,
// validation, Reset, Save and Cancel keep using the same isolated draft.
function addConfigurationPages(dialog, host, pages) {
  const available = pages.filter(page => page.nodes.length);
  if (available.length < 2) return;
  const nav = document.createElement('div'), panels = document.createElement('div');
  nav.className = 'configuration-page-tabs'; nav.setAttribute('role', 'tablist'); nav.setAttribute('aria-label', 'Configuration Pages');
  panels.className = 'configuration-pages';
  const token = `config-pages-${++configurationSequence}`;
  const activate = (index, focus = false) => {
    [...nav.children].forEach((button, i) => { button.setAttribute('aria-selected', String(i === index)); button.tabIndex = i === index ? 0 : -1; });
    [...panels.children].forEach((panel, i) => panel.hidden = i !== index);
    if (focus) nav.children[index].focus();
    dialog.dispatchEvent(new Event('toolkit-hide-help'));
    const scroller=dialog.querySelector('.configuration-body');if(scroller)scroller.scrollTop=0;
  };
  available.forEach((page, index) => {
    const button = document.createElement('button'), panel = document.createElement('section');
    button.type = 'button'; button.className = 'button secondary'; button.textContent = page.title;
    button.id = `${token}-tab-${index}`; button.setAttribute('role', 'tab'); button.setAttribute('aria-controls', `${token}-panel-${index}`);
    panel.id = `${token}-panel-${index}`; panel.className = 'configuration-page'; panel.dataset.configPage = '';
    panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', button.id);
    const fields = document.createElement('div'); fields.className = 'configuration-page-fields';
    page.nodes.forEach(node => fields.append(node)); panel.append(fields); panels.append(panel); nav.append(button);
    // A label and its input are one field, not separate rows in the page grid.
    for(const label of fields.querySelectorAll(':scope > label[for]')){
      const next=label.nextElementSibling;
      if(next?.id===label.htmlFor&&next.matches('input,select,textarea')){
        const field=document.createElement('div');field.className='configuration-field';label.before(field);field.append(label,next);
      }
    }
    button.addEventListener('click', () => activate(index));
    button.addEventListener('keydown', event => {
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? available.length - 1 : event.key === 'ArrowRight' ? (index + 1) % available.length : event.key === 'ArrowLeft' ? (index + available.length - 1) % available.length : null;
      if (next !== null) { event.preventDefault(); activate(next, true); }
    });
  });
  host.append(nav, panels); activate(0);
}
function skinToneScopeMarkup(prefix) {
  return multiSelect(prefix + '-skin-tone-groups', 'Skin Tone', [
    {value:'light', label:'Light (1–3)'},
    {value:'medium', label:'Medium (4–6)'},
    {value:'dark', label:'Dark (7–8)'}
  ], 'Choose one or more groups. Leave empty to include all skin tones.');
}
function playerScopeSummary(root, prefix, { equipmentRun = false, freshmenOnly = false } = {}) {
  const parts = [];
  for (const field of ['teams', 'positions', 'classes', 'players']) {
    if (field === 'players' && equipmentRun) {
      parts.push('Equipment run players');
      continue;
    }
    const control = configurationRead(root, prefix + '-' + field);
    const labels = Array.from(control?.selectedOptions ?? [], option => option.textContent.trim());
    if (!labels.length || labels.length === control.options.length) continue;
    const unit = field === 'classes' ? 'class years' : field;
    parts.push(labels.length <= 2 ? labels.join(', ') : labels.length.toLocaleString() + ' ' + unit);
  }
  const redshirt = configurationRead(root, prefix + (prefix === 'nil' ? '-redshirts' : '-redshirt'));
  if (freshmenOnly) parts.push('True freshmen only');
  else if (redshirt?.value && redshirt.value !== 'all') parts.push(redshirt.selectedOptions[0].textContent.trim());
  const tones = skinToneScopeSummary(root, prefix);
  if (tones) parts.push(tones);
  return parts.join(' · ') || 'All eligible players';
}
function skinToneScopeSummary(root, prefix) {
  const values = [...(configurationRead(root, prefix + '-skin-tone-groups')?.selectedOptions ?? [])];
  return values.map(option => option.textContent).join(', ');
}
function equipmentPlayerFiltersMarkup(prepared, prefix, {includeBodyTypes = false, trueFreshmenShortcut = false} = {}) {
  const positions = [...prepared.positions].sort(positionCompare).map(value => ({value,label:localizedPosition(value)}));
  const overall = (end, label) => `<div><label for="${prefix}-${end}">${label} Overall</label><input class="input" id="${prefix}-${end}" type="number" min="0" max="99" placeholder="Any"></div>`;
  return `<section class="player-pool-group player-filter-group"><div class="ops-subheading">Player Filters</div>
    <div class="compact-grid selector-grid player-filter-grid">
      ${multiSelect(prefix + '-positions', 'Positions', positions)}
      ${trueFreshmenShortcut ? ruleToggle(prefix + '-true-freshmen','True Freshmen Only','Includes freshmen who have never used a redshirt year.',false) : ''}
      ${multiSelect(prefix + '-classes','Class Years',prepared.classes)}
      ${includeBodyTypes ? multiSelect(prefix + '-bodies','Body Types',prepared.bodyTypes) : ''}
      ${redshirtScopeMarkup(prefix + '-redshirt-group')}
      ${skinToneScopeMarkup(prefix)}
    </div>
    <div class="compact-grid overall-range">${overall('min','Minimum')}${overall('max','Maximum')}</div></section>`;
}

function addPlayerFilterPages(dialog, root) {
  const read = id => configurationRead(root, id);
  const field = id => read(id)?.closest('.team-picker,.toggle-card,.redshirt-scope,.overall-range,.tool-player-condition');
  const page = (title, ids) => ({ title, nodes: [...new Set(ids.map(field).filter(Boolean))] });
  let pages;
  const equipmentPrefix = ['equipment','quickstart'].find(prefix => read(prefix + '-positions'));
  if (equipmentPrefix) {
    const prefix = equipmentPrefix;
    const positions = page('Positions', [prefix + '-positions']);
    const classes = page('Class & Redshirt', [prefix + '-true-freshmen',prefix + '-classes',prefix + '-redshirt-group']);
    pages = prefix === 'quickstart' ? [classes,positions] : [positions,classes];
    pages.push(page('Appearance & Overall', [prefix + '-bodies',prefix + '-skin-tone-groups',prefix + '-min']),
      page('Run Protections', ['equipment-protect-previous','equipment-randomize-donors']));
    root.querySelector('.ops-subheading')?.remove();
  } else if(read('db-protected-values')) {
    pages=[page('Dealbreakers',['db-protected-values']),page('Players',['db-protected-players'])];
  } else {
    const prefix = ['commentary','boost','nil','dna'].find(prefix => read(prefix + '-classes'));
    if (!prefix) return;
    pages = [page('Player Scope', ['player-scope']),page('Teams', [prefix + '-teams']), page('Positions', [prefix + '-positions']), page('Class & Redshirt', [prefix + '-classes',prefix + (prefix === 'nil' ? '-redshirts' : '-redshirt'),'freshmen-only']), page('Skin Tone', [prefix + '-skin-tone-groups']), page('Individual Players', [prefix + '-players'])];
  }
  addConfigurationPages(dialog, root, pages);
  if (root.querySelector('[data-config-page]')) {
    dialog.classList.add('player-filter-editor');
    root.querySelectorAll('[data-option-picker]').forEach(picker=>{
      const select=picker.querySelector('select[multiple]');
      if(select&&select.options.length<=8)picker.classList.add('small-choice-picker');
    });
    root.querySelectorAll('.compact-grid:empty').forEach(node => node.remove());
  }
}
function configurationControlActive(control) {
  if (control.disabled) return false;
  for (let node = control; node; node = node.parentElement) if (node.hidden && !node.hasAttribute('data-config-page')) return false;
  return true;
}
function addDonorSettingsPages(dialog,root){
  const read=id=>configurationRead(root,id),mode=read('equipment-donor-mode');if(!mode)return;
  const host=root.querySelector('.donor-settings-content');if(!host)return;
  const mixing=read('equipment-cross-percent').closest('.probability-grid'),mixNote=read('equipment-mixing-help'),cross=root.querySelector('[data-cross-receiver]').closest('section');
  const source=read('equipment-donor').closest('section'),label=mode.previousElementSibling,top=read('equipment-top-donors'),players=read('equipment-selected-donors');
  const donorPool = document.createElement('div');
  donorPool.className = 'donor-pool-choices configuration-stack';
  const poolField = document.createElement('div');
  poolField.className = 'configuration-field';
  poolField.append(label, mode);
  donorPool.append(poolField, top, players);
  if (read('equipment-donor').value.trim()) source.querySelector('[data-donor-file-choice="another"]').checked = true;
  mixing.classList.add('donor-mixing-settings');
  addConfigurationPages(dialog,host,[{title:'Donor Source & Players',nodes:[source,donorPool]},{title:'Mixing & Position Sources',nodes:[mixing,mixNote,cross]}]);
  dialog.classList.add('compact-donor-editor');
  dialog.querySelector('.configuration-description').hidden = true;
  top.querySelectorAll('p').forEach(note => {note.hidden = true;});
}
function commitConfigurationDraft(controls, draft, original, close) {
  const donor = configurationRead(draft, 'equipment-donor-players');
  if (donor) {
    const source = configurationRead(draft, 'equipment-donor-fingerprint');
    const catalog = equipmentDonorCatalogs.get(configurationRead(draft, 'equipment-donor').value.trim() || state.activeSave.path);
    if (catalog && source.value === catalog.donorFingerprint) {
      replaceDonorPicker(content, catalog, [...donor.selectedOptions].map(option => option.value));
      controls = controls.map(control => document.getElementById(control.id) ?? control);
      document.getElementById('equipment-donor-fingerprint').dataset.sourcePath = source.dataset.sourcePath ?? '';
      document.getElementById('equipment-donor-status').textContent = donorSourceStatus(catalog);
    }
  }
  const changed = controls.filter(control => JSON.stringify(configurationValue(configurationRead(draft, control.id))) !== JSON.stringify(original[control.id]));
  changed.forEach(control => setConfigurationValue(control, configurationValue(configurationRead(draft, control.id))));
  close();
  changed.forEach(control => control.dispatchEvent(new Event("change", { bubbles: true })));
  return changed.length;
}

function condenseConfiguration(element, specification) {
  if (!element || element.closest(".configuration-source") || configurationEntries.has(element)) return;
  const source = document.createElement("div"), entry = document.createElement("section");
  source.className = "configuration-source"; source.hidden = true;
  entry.className = "configuration-entry";
  entry.innerHTML = `<div><strong>${escapeHtml(specification.title)}</strong><p data-config-summary></p></div><button type="button" class="button secondary" data-config-open>${escapeHtml(specification.action ?? "Configure")}</button>`;
  element.before(entry, source); source.append(element);
  if (specification.dependencies?.length === 1) document.getElementById(specification.dependencies[0])?.closest(".toggle-card")?.after(entry);
  const defaults = { ...configurationDefaults(source), ...specification.defaults };
  const refresh = () => {
    entry.querySelector("[data-config-summary]").textContent = specification.summary?.(source) ?? "Customize these settings.";
    const enabled = specification.enabled ? Boolean(specification.enabled()) : true;
    entry.hidden = !enabled;
    entry.querySelector("button").disabled = !enabled;
  };
  configurationEntries.set(element, { source, entry, refresh });
  source.addEventListener("change", refresh);
  for (const id of specification.dependencies ?? []) document.getElementById(id)?.addEventListener("change", refresh);
  entry.querySelector("button").addEventListener("click", () => openConfigurationEditor(source, defaults, specification, refresh));
  refresh();
}

function openConfigurationEditor(source, defaults, specification, refresh) {
  const dialog = createConfigurationDialog({ title: specification.title, titleHelp: specification.titleHelp, description: specification.description, eyebrow: specification.eyebrow ?? state.bootstrap.registry.tools.find(tool => tool.id === state.page)?.name ?? "Toolkit Settings", className: specification.className ?? "" });
  if (!dialog) return;
  const draft = source.cloneNode(true), prefix = `draft-${configurationSequence}-`, controls = configurationControls(source), original = Object.fromEntries(controls.map(control => [control.id, configurationValue(control)]));
  draft.className = "configuration-draft"; draft.hidden = false;
  if (draft.firstElementChild) draft.firstElementChild.hidden = false;
  const identifiers = [...draft.querySelectorAll("[id]")].map(node => node.id);
  for (const node of [draft, ...draft.querySelectorAll("*")]) {
    delete node.dataset.bound; delete node.dataset.refinementBound; delete node.dataset.sessionRestored;
    for (const attribute of [...node.attributes]) {
      if (attribute.name === "id") { node.dataset.configOriginal = attribute.value; node.id = prefix + attribute.value; }
      else if (attribute.name === "name" && node.type === "radio") node.name = prefix + attribute.value;
      else if (["for", "aria-labelledby", "aria-describedby"].includes(attribute.name) || attribute.name.startsWith("data-")) {
        if (attribute.name !== "data-config-original" && identifiers.includes(attribute.value)) node.setAttribute(attribute.name, prefix + attribute.value);
      }
    }
    if (node.matches("input,select,textarea")) { node.dataset.presetControl = ""; node.setCustomValidity(""); }
  }
  for (const [id, value] of Object.entries(original)) setConfigurationValue(configurationRead(draft, id), value);
  dialog.querySelector(".configuration-body").append(draft);
  bindMultiSelectEnhancements(draft); bindTeamPickers(draft); bindTeamLogoFallbacks(draft); if (typeof addExplicitSelectionModes === "function") addExplicitSelectionModes(draft);
  addPlayerFilterPages(dialog, draft);
  addDonorSettingsPages(dialog,draft);
  paginateNoDripEditor(dialog,draft);
  const update = () => {
    syncConfigurationDraft(draft);
    specification.syncDraft?.(draft);
    const donorFile = configurationRead(draft, 'equipment-donor');
    if (donorFile) {
      const anotherFile = draft.querySelector('[data-donor-file-choice="another"]').checked;
      const fingerprint = configurationRead(draft, 'equipment-donor-fingerprint');
      const loaded = fingerprint.value && donorFile.value.trim() === fingerprint.dataset.sourcePath && draft.dataset.donorLoading !== 'true';
      draft.querySelector('[data-donor-file-controls]').hidden = !anotherFile;
      draft.querySelector('.donor-pool-choices').hidden = anotherFile && !loaded;
      configurationRead(draft, 'equipment-load-donor').disabled = !anotherFile || !donorFile.value.trim();
    }
    const error = validateConfigurationDraft(draft, specification), node = dialog.querySelector("[data-config-error]");
    node.textContent = error; node.hidden = !error; dialog.querySelector("[data-config-save]").disabled = Boolean(error);
    const dirty = Object.entries(original).some(([id, value]) => JSON.stringify(configurationValue(configurationRead(draft, id))) !== JSON.stringify(value));
    dialog.querySelector("[data-config-dirty]").textContent = dirty ? "Unsaved settings · Save to keep them, or Cancel to discard." : "Save keeps these settings. Cancel discards the draft.";
  };
  const updateFromControl = event => { if (!event.target.matches('[data-option-search]')) update(); };
  draft.addEventListener("input", updateFromControl); draft.addEventListener("change", updateFromControl);
  draft.querySelectorAll("[data-balance-tape],[data-balance-accessory-team]").forEach(button => button.addEventListener("click", () => { balanceTeamTapeWeights(button.closest("[data-tape-team-row],[data-accessory-team-row]")); update(); }));
  const loadDonor = async value => {
    const fingerprint = configurationRead(draft, 'equipment-donor-fingerprint');
    const load = loadDonorSelection(draft, value, { keepSelection: value === (fingerprint.dataset.sourcePath ?? '') });
    const request = draft.dataset.donorRequest;
    update();
    try { await load; }
    catch (error) {
      if (dialog.isConnected && draft.dataset.donorRequest === request) {
        fingerprint.value = '';
        configurationRead(draft, 'equipment-donor-status').textContent = readableError(error).message;
      }
    } finally {
      if (dialog.isConnected && draft.dataset.donorRequest === request) update();
    }
  };
  const anotherDonorFile = draft.querySelector('[data-donor-file-choice="another"]');
  if (anotherDonorFile) {
    const donorFile = configurationRead(draft, 'equipment-donor');
    const status = configurationRead(draft, 'equipment-donor-status');
    const updateFileStatus = () => {
      const value = donorFile.value.trim();
      const fingerprint = configurationRead(draft, 'equipment-donor-fingerprint');
      if (!value) status.textContent = 'Choose a read-only donor file.';
      else if (fingerprint.value && value === fingerprint.dataset.sourcePath) {
        const source = equipmentDonorCatalogs.get(value);
        if (source) status.textContent = donorSourceStatus(source);
      } else status.textContent = 'Load the file to verify which players can supply outfits.';
    };
    anotherDonorFile.addEventListener('change', updateFileStatus);
    donorFile.addEventListener('input', updateFileStatus);
    draft.querySelector('[data-donor-file-choice="active"]').addEventListener('change', () => {
      donorFile.value = '';
      void loadDonor('');
    });
    configurationRead(draft, 'browse-donor').addEventListener('click', async () => {
      if (!anotherDonorFile.checked) return;
      const value = await window.cfbToolkit.chooseSave("equipment-donor");
      if (value && dialog.isConnected && anotherDonorFile.checked) {
        donorFile.value = value;
        await loadDonor(value);
      }
    });
    configurationRead(draft, 'equipment-load-donor').addEventListener('click', () => loadDonor(donorFile.value.trim()));
  }
  const cleatSearch=configurationRead(draft,'cleat-team-search');
  cleatSearch?.addEventListener('input',()=>filterTeamCleatRows(draft,cleatSearch.value));
  const tapeSearch = configurationRead(draft, "tape-team-search");
  tapeSearch?.addEventListener("input", () => {
    const query = tapeSearch.value.trim().toLowerCase(); draft.querySelectorAll("[data-tape-team-row]").forEach(row => row.hidden = !row.dataset.tapeTeamRow.includes(query));
    configurationRead(draft, "tape-team-empty").hidden = [...draft.querySelectorAll("[data-tape-team-row]")].some(row => !row.hidden);
  });
  bindAccessoryTeamPresets(draft);
  dialog.querySelector("[data-config-reset]").addEventListener("click", () => {
    for (const [id, value] of Object.entries(defaults)) setConfigurationValue(configurationRead(draft, id), value);
    if (configurationRead(draft, 'equipment-donor')) {
      draft.dataset.donorRequest = String((Number(draft.dataset.donorRequest) || 0) + 1); draft.dataset.donorLoading = 'false';
      const active = state.prepared.get(`freshman-equipment|${state.activeSave.path}`);
      const catalog = { donorPlayers: active.donorPlayers, donorFingerprint: '', donorKind: 'active' };
      equipmentDonorCatalogs.set(state.activeSave.path, catalog); replaceDonorPicker(draft, catalog);
      configurationRead(draft, 'equipment-donor-fingerprint').dataset.sourcePath = '';
      configurationRead(draft, 'equipment-donor-status').textContent = donorSourceStatus(catalog);
      draft.querySelector('[data-donor-file-choice="active"]').checked = true;
    }
    draft.querySelectorAll("[data-option-picker]").forEach(picker => { sortDonorPicker(picker); filterCheckboxPicker(picker); syncCheckboxPicker(picker); });
    draft.querySelectorAll("[data-team-picker]").forEach(picker => syncTeamPicker(picker.dataset.teamPicker, draft));
    update();
  });
  configurationRead(draft, "db-reset")?.addEventListener("click", () => {
    for (const [id, value] of Object.entries(defaults)) setConfigurationValue(configurationRead(draft, id), value);
    update();
  });
  dialog.querySelector("[data-config-save]").addEventListener("click", () => {
    if (validateConfigurationDraft(draft, specification)) return;
    // Commit as a batch: no handler observes a half-updated configuration.
    commitConfigurationDraft(controls, draft, original, () => dialog.closeEditor());
    refresh(); captureToolSettings();
  });
  update(); if (typeof installPositionCopy === "function") installPositionCopy(dialog); if(typeof organizePatcherSettings==='function')organizePatcherSettings(dialog,draft);update();dialog.showModal();
}

function syncConfigurationDraft(root) {
  syncTeamCleatColors(root);
  if (configurationRead(root, 'db-total')) syncDealbreakerEligibility(root);
  if (typeof syncRosterGeneratorDraft === "function") syncRosterGeneratorDraft(root);
  syncAdvancedDraft(root); syncDonorMouthpieceDraft(root);
  if(typeof syncEquipmentPassSettings==='function')syncEquipmentPassSettings(root);
  const control = id => configurationRead(root, id), show = (id, visible) => { const node = control(id); if (node) node.hidden = !visible; };
  if(control('player-scope')&&control('player-scope-help'))control('player-scope-help').textContent=({all:'Includes all players who match your filters.','below-average':'Includes players below their own team’s position-room average.','above-average':'Includes players above their own team’s position-room average.'})[control('player-scope').value];
  if (control("equipment-donor-mode")) {
    const manual = control("equipment-donor-mode").value === "selected";
    show("equipment-top-donors", !manual); show("equipment-selected-donors", manual);
    control("equipment-top-donors").querySelectorAll("input,button").forEach(input => input.disabled = manual);
    const remaining = 100 - configurationNumber(root, "equipment-cross-percent") - configurationNumber(root, "equipment-multiple-percent");
    control("equipment-mixing-help").textContent = remaining >= 0 ? `${remaining}% single-donor chance. The two mixing chances must total no more than 100%.` : "Mixing chances must total no more than 100%.";
    control("donor-count-help").textContent = `Uses the top ${control("equipment-top").value} eligible players at each position.`;
  }
  if (control("unlocked-color-theme")) {
    show("accessory-color-weights", control("unlocked-color-theme").value === "weighted");
    show("accessory-team-distribution-settings", control("unlocked-color-theme").value === "team");
    control("accessory-team-distribution-settings").open = true;
    show("tape-distribution-settings", control("tape-color-mode").value !== "accessory");
    control("tape-distribution-settings").open = true;
    const total = [...root.querySelectorAll("[data-accessory-color]")].reduce((sum, input) => sum + Number(input.value), 0);
    control("accessory-color-total").textContent = `Total: ${total}% — must equal 100%.`;
    control("accessory-color-total").classList.toggle("invalid", total !== 100);
    root.querySelectorAll("[data-tape-team-row],[data-accessory-team-row]").forEach(syncTeamTapeWeights);
    syncAccessoryTeamEditor(root);
  }
  if (control("db-total")) {
    const total = [...root.querySelectorAll(".db-percent")].reduce((sum, input) => sum + Number(input.value), 0);
    control("db-total").textContent = `${Number(total.toFixed(3))}%`; control("db-total").classList.toggle("invalid", Math.abs(total - 100) > 1e-9);
  }
}
function validateConfigurationDraft(root, specification) {
  const control = id => configurationRead(root, id);
  for (const select of root.querySelectorAll("select[data-explicit-selection]")) if (configurationRead(root, "selection-mode-" + (select.dataset.configOriginal ?? select.id))?.value === "selected" && !select.selectedOptions.length) return "Select at least one team, or choose All / None explicitly.";
  const active = configurationControlActive;
  for (const input of root.querySelectorAll('input[type="number"]')) {
    if (!active(input) || input.value.trim() === "" && !input.hasAttribute("value")) continue;
    if (input.value.trim() === "" || !input.checkValidity()) return "Check the highlighted numbers. Use values within the shown range and step size.";
  }
  for (const prefix of ['equipment','quickstart']) {
    const minimum = control(prefix + '-min'), maximum = control(prefix + '-max');
    if (minimum?.value && maximum?.value && Number(minimum.value) > Number(maximum.value)) return "Minimum Overall cannot be greater than Maximum Overall.";
  }
  if (control("equipment-cross-percent") && configurationNumber(root, "equipment-cross-percent") + configurationNumber(root, "equipment-multiple-percent") > 100) return "Cross-position and multiple-donor chances must total no more than 100%.";
  if (control("unlocked-color-theme")?.value === "weighted" && [...root.querySelectorAll("[data-accessory-color]")].reduce((sum, input) => sum + Number(input.value), 0) !== 100) return "Accessory percentages must total 100%.";
  if (control("unlocked-color-theme")?.value === "team") {
    const invalid = [...root.querySelectorAll("[data-accessory-team-row]")].find(row => [...row.querySelectorAll("[data-accessory-team-color]")].some(input => !Number.isInteger(Number(input.value)) || input.value === "" || !input.checkValidity()) || [...row.querySelectorAll("[data-accessory-team-color]")].reduce((sum, input) => sum + Number(input.value), 0) !== 100);
    if (invalid) return `${invalid.querySelector(".tape-team-name strong").textContent}: Accessory Color must use whole percentages totaling 100%. Find this team or use Balance to 100%.`;
  }
  if (control("tape-color-mode")?.value === "distribution") {
    const invalid = [...root.querySelectorAll("[data-tape-team-row]")].find(row => [...row.querySelectorAll("[data-tape-color]")].some(input => !Number.isInteger(Number(input.value)) || input.value === "" || !input.checkValidity()) || [...row.querySelectorAll("[data-tape-color]")].reduce((sum, input) => sum + Number(input.value), 0) !== 100);
    if (invalid) return `${invalid.querySelector(".tape-team-name strong").textContent}: Tape Color must use whole percentages totaling 100%. Find this team or use Balance to 100%.`;
  }
  if (control("db-total") && Math.abs([...root.querySelectorAll(".db-percent")].reduce((sum, input) => sum + Number(input.value), 0) - 100) > 1e-9) return "Starting percentages must total exactly 100%.";
  if(control('tattoo-chance-arm')){
    const values=['arm','leg','both'].map(key=>Number(control('tattoo-chance-'+key).value));
    if(values.reduce((a,b)=>a+b,0)!==100)return 'Arm Only, Leg Only and Arms & Legs must total 100%.';
  }
  return (typeof validateAdvancedDraft === "function" ? validateAdvancedDraft(root) : "") || validateDonorMouthpieceDraft(root) || specification.validate?.(root) || "";
}

function bindConfigurationWindows() {
  const get = selector => content.querySelector(selector);
  const feature = (selector, specification) => condenseConfiguration(get(selector), specification);
  if (get("#equipment-wizard")) {
    installEquipmentFrequencySettings();
    for (const [field, toggle] of [["bears-pads-style-field", "fix-bears-pads"]]) get("#" + toggle)?.closest(".toggle-card")?.after(get("#" + field));
    feature(".player-filter-group", { title: "Player Filters", description: "These filters work together. Empty selections allow every option.", summary: equipmentPlayerFilterSummary });
    const donor = get('[data-equipment-panel="1"]:has(#equipment-donor-mode)');
    if (donor && !donor.querySelector(".configuration-entry")) {
      const group = document.createElement("div"); group.className = "donor-settings-content";
      [...donor.children].filter(node => !node.matches("header")).forEach(node => group.append(node)); donor.append(group);
      condenseConfiguration(group, { title: "Donor Settings", className: "donor-settings-dialog", description: "Choose whose outfits to copy and how to mix them.", summary: root => `${configurationRead(root, "equipment-donor").value.trim() ? "Donor file · read-only" : "Active save"} · ${configurationLabel(root, "equipment-donor-mode")} · ${configurationRead(root, "equipment-donor-mode").value === "selected" ? configurationRead(root, "equipment-donor-players").selectedOptions.length + " players" : configurationRead(root, "equipment-top").value + " per position"} · Cross-position ${configurationRead(root, "equipment-cross-percent").value}% · Multiple donors ${configurationRead(root, "equipment-multiple-percent").value}%` });
    }
    feature('#remove-equipment-field', {title:'Items to Remove',description:'Search the catalog and choose items to remove. Your player and team filters apply. Removal runs after your other selected changes.',dependencies:['fix-remove-equipment'],enabled:()=>get('#fix-remove-equipment')?.checked,summary:root=>configurationSelectionSummary(configurationRead(root,'equipment-remove-items'),'None selected')});
    feature('#cleat-balance-field', {
      title:'Balance Cleats',
      description:'Balance Variety also swaps overused models at the same height. Repair Only keeps compatible pairs.',
      dependencies:['fix-balance-cleats'], enabled:()=>get('#fix-balance-cleats')?.checked,
      summary:root=>configurationLabel(root,'cleat-balance-mode'),
    });
    feature("#equipment-no-drip-chances", { title: "No Drip Chances", description: "One chance per player to remove selected accessories. Set each position independently.", dependencies: ["equipment-no-drip"], enabled: () => get("#equipment-no-drip").checked, summary: root => noDripPositionSummary(root) });
    feature("#unlocked-mouthpiece-color-field", { title: "Mouthpiece Settings", description: "Set how common mouthpieces should be and which styles to add. Use one setting for everyone or customize positions. Existing mouthpieces count. Choose Custom Style Mix if you want QBs, kickers or punters included.", dependencies: ["fix-unlocked-mouthpieces"], enabled: () => get("#fix-unlocked-mouthpieces").checked, summary: root => `${configurationLabel(root, "unlocked-mouthpiece-colors")} · ${configurationRead(root, "mouthpiece-branded-frequency").value}% branded · ${mouthpieceLimitSummary(root)} · ${configurationRead(root, "randomize-existing-mouthpieces").checked ? "Reroll existing" : "Keep existing"}` });
    feature("#unlocked-color-field", { title: "Accessory, Tape & Cleat Colors", description: "Choose accessory colors and tape colors. With Unlocked, you can also set cleat colors by team; these overrides replace spats.", dependencies: ["fix-unlocked-recolor"], enabled: () => get("#fix-unlocked-recolor").checked, summary: root => `${configurationLabel(root, "unlocked-color-theme")} · ${configurationLabel(root, "tape-color-mode")}` });
    feature("#unlocked-tattoo-field", { title: "Tattoo Settings", description: "Choose tattoo rates, placement, and available designs.", dependencies: ["fix-unlocked-tattoos"], enabled: () => get("#fix-unlocked-tattoos").checked, summary: root => `${tattooFrequencySummary(root, "patcher-tattoo")} · ${[...configurationRead(root, "unlocked-tattoo-pool").selectedOptions].filter(option=>isActivePatcherTattooChoice(option.value)).length} designs selected` });
    if (get('[data-patcher-flow]')) feature('#bears-pads-style-field', { title: 'Sleeve Fit Settings', description: 'Choose how affected sleeves are replaced. Shooter sleeves keep the existing color where available.', dependencies: ['fix-bears-pads'], enabled: () => get('#fix-bears-pads').checked, summary: root => configurationLabel(root, 'bears-pads-style') });
  }
  if (state.page === "nil-toggle") feature('.standard-config-workspace .ops-section:nth-of-type(2) .ops-section-body', { title: "Player Scope", description: "Choose who can change. A player must match every filter you use. Leave all filters empty to include the whole active roster.", summary: root => playerScopeSummary(root, 'nil') });
  if (state.page === "dealbreaker-fixer") feature('.ops-section:nth-of-type(2) .ops-section-body', { title: "Starting Dealbreaker Mix", description: "Choose which dealbreakers should be common or rare. A bigger percentage makes one more likely, but each player’s situation still matters. None sets the minimum share of players who have no dealbreaker.", summary: root => [...root.querySelectorAll(".db-percent")].filter(input => Number(input.value)).map(input => `${dealbreakerLabels[input.dataset.value]} ${input.value}%`).join(" · ") });
  // Large selectors use the same searchable window. Small year/body lists stay
  // as compact checkbox choices, and selectors already inside an editor expand.
  for (const picker of content.querySelectorAll("[data-team-picker],[data-option-picker]")) {
    if (picker.closest(".configuration-source") || configurationEntries.has(picker)) continue;
    const select = picker.querySelector("select[multiple]");
    if (!select) continue;
    if (picker.hasAttribute("data-option-picker") && select.options.length <= 7) { picker.classList.add("compact-choice-picker"); continue; }
    const label = picker.querySelector("[data-base-label]").dataset.baseLabel;
    condenseConfiguration(picker, { title: label, action: "Select", description: picker.querySelector("p.muted")?.textContent ?? "Search and check the options you want.", summary: () => configurationSelectionSummary(select, select.id === "team-search" ? "No teams selected — choose at least one" : undefined), validate: root => ["team-search", "roster-teams"].includes(select.id) && !configurationRead(root, select.id).selectedOptions.length ? "Choose at least one team." : select.id === "boost-attributes" && !configurationRead(root, select.id).selectedOptions.length ? "Choose at least one attribute." : "" });
  }
  bindAdvancedPassWindows();
  bindModPoolWindows();
}
function settingsArtworkMarkup() {
  const teams = state.homeContext?.teams ?? [], selected = teams.find(team => team.name === state.selectedArtworkTeam) ?? teams[0], artwork = selected ? state.artwork[selected.name.trim().toLowerCase()] ?? {} : {};
  return `<div class="artwork-editor-layout">${selected ? `<div class="artwork-team-selector"><label for="settings-artwork-search">Find a Team</label><input class="input" id="settings-artwork-search" type="search" placeholder="Search teams…"><div class="artwork-team-list">${teams.map(team => `<button type="button" class="artwork-team-choice" data-artwork-team-choice="${escapeHtml(team.name)}" aria-pressed="${team.name === selected.name}"><img data-team-logo src="${forceLogoUrl(team.name)}" alt=""><span>${escapeHtml(team.name)}</span></button>`).join("")}</div><select id="settings-artwork-team" hidden aria-hidden="true"><option selected value="${escapeHtml(selected.name)}">${escapeHtml(selected.name)}</option></select></div><div class="settings-artwork-grid"><div class="settings-artwork-item"><strong>Team Logo</strong><div class="settings-logo-preview"><img data-team-logo src="${forceLogoUrl(selected.name)}" alt="${escapeHtml(selected.name)} logo"></div><p class="muted">Upload a 1024 × 1024 PNG, JPG, or WebP image.</p><div class="actions"><button class="button secondary" data-artwork-upload="logo">Upload Logo</button>${artwork.logo ? '<button class="button secondary" data-artwork-clear="logo">Use Default</button>' : ""}</div></div><div class="settings-artwork-item"><strong>Home Header</strong><div class="settings-header-preview"><img data-team-header src="${artwork.header || teamHeaderUrl(selected.name)}" alt="Header for ${escapeHtml(selected.name)}"></div><p class="muted">The included team header is used by default. Teams without one use the general football header. You can upload a custom image of any supported size.</p><div class="actions"><button class="button secondary" data-artwork-upload="header">Upload Header</button>${artwork.header ? '<button class="button secondary" data-artwork-clear="header">Use Default</button>' : ""}</div></div></div>` : `<div class="notice">Select a supported Dynasty save to choose a team's artwork.</div>`}</div>`;
}
function openTeamArtworkEditor() {
  const dialog = createConfigurationDialog({ title: "Team Artwork", description: "Choose a team, then upload a logo or Home header. Artwork is shared by saved copies of this dynasty. Uploads and Use Default are saved immediately on this computer; they do not edit your game save.", eyebrow: "Personal Settings", immediate: true, saveLabel: "Done", className: "artwork-editor" });
  if (!dialog) return;
  dialog.querySelector("[data-config-save]").addEventListener("click", () => dialog.closeEditor());
  refreshSettingsArtwork(); dialog.showModal();
}
function refreshSettingsArtwork() {
  const dialog = document.querySelector("dialog.artwork-editor");
  if (!dialog) { render(); return; }
  const body = dialog.querySelector(".configuration-body");
  body.innerHTML = settingsArtworkMarkup(); bindSettingsArtwork(); bindTeamLogoFallbacks(body);
  const summary = document.getElementById("artwork-summary"); if (summary) summary.textContent = `${Object.keys(state.artwork).length} teams with custom artwork · Defaults are used everywhere else.`;
}
