const QUICKSTART_MOD_CHOICES = Object.freeze([
  ['unlocked','quickstart-unlocked','Unlocked','Adds Unlocked accessories and fit corrections, including team accessory colors and matching tape.'],
  ['ace','quickstart-ace','Ace’s Equipment Additions','Adds compatible gear from Ace’s Equipment Additions. Requires Unlocked v1.0+.'],
  ['specter','quickstart-specter-pool','Specter’s Helmets & Visors','Adds compatible Specter helmets and expands the styles for new visors.'],
]);

function quickstartRecipientTeams() {
  const all = document.getElementById('selection-mode-quickstart-included-teams')?.value === 'all';
  return all ? [] : selected('#quickstart-included-teams');
}

function quickstartRecipientOptions() {
  return {
    includedTeams: quickstartRecipientTeams(),
    positions: selected('#quickstart-positions'),
    classes: selected('#quickstart-classes'),
    redshirtGroup: document.getElementById('quickstart-redshirt-group').value,
    trueFreshmenOnly: document.getElementById('quickstart-true-freshmen').checked,
    skinToneGroups: selected('#quickstart-skin-tone-groups'),
    minimumOverall: document.getElementById('quickstart-min').value,
    maximumOverall: document.getElementById('quickstart-max').value,
    protectOriginalEaPlayers: document.getElementById('quickstart-protect-ea').checked
  };
}

function quickstartFormOptions() {
  const specterPool = document.getElementById('quickstart-specter-pool').checked;
  const specter = installedEquipmentSources().specter || specterPool;
  const donorSave = document.getElementById('quickstart-donor-file').value;
  const donor = quickstartDonorChecks.get(donorSave);
  return {
    ...quickstartRecipientOptions(),
    ...(donorSave ? { donorSave, donorFingerprint: donor?.donorFingerprint } : {}),
    visorFrequencies: visorFrequencyOptions(),
    tattooFrequency: tattooFrequencyOptions(document, 'quickstart-tattoo'),
    secondaryAccessoryTheme: secondaryAccessoryThemeOptions(document, 'quickstart'),
    ...quickstartPoolOptions(document),
    ...Object.fromEntries(['unlocked','raw','gameday'].map(key => [key, document.getElementById('quickstart-'+key).checked])),
    ...(document.getElementById('quickstart-ace')?.checked ? { ace: true } : {}),
    ...(specter ? { specter: true, specterPool } : {}),
  };
}
function equipmentMemoryMarkup(id,count){return `<div class="tool-memory-row"><div><strong>Player Memory ${modelHelpButton('Dynasty Equipment Memory','Quickstart and Randomizer share player memory for this dynasty and its saved copies on this computer. Clearing it lets previously equipped players be randomized again. It does not undo equipment changes.')}</strong><span data-equipment-memory-count>${count==null?'Shared by Quickstart and Randomizer':Number(count).toLocaleString()+' players remembered'}</span></div><button type="button" class="button secondary" id="${id}" ${count===0?'disabled':''}>Clear Dynasty Memory</button></div>`;}
async function clearDynastyEquipmentMemory(button,refresh){
  const savePath=state.activeSave?.path,page=state.page;
  if(!await appConfirm('Clear Dynasty Equipment Memory?','This clears shared Quickstart and Randomizer tracking for this dynasty, including its saved copies. It does not undo equipment changes. Previously equipped players can be randomized again.','Clear Memory','Equipment memory is stored on this computer. Your save stays untouched.'))return;
  if(state.page!==page||state.activeSave?.path!==savePath||!button.isConnected)return;
  button.disabled=true;
  try{await window.cfbToolkit.clearQuickstartMemory();if(state.page!==page||state.activeSave?.path!==savePath)return;
    state.equipmentPreviews.delete('freshman-equipment');state.genericPreviews.delete('equipment-quickstart');
    for(const tool of ['freshman-equipment','equipment-quickstart']){const prepared=state.prepared.get(tool+'|'+savePath);if(prepared)prepared.equipmentMemoryCount=0;state.prepared.delete(tool+'|'+savePath);}
    document.querySelectorAll('#apply,#equipment-apply').forEach(node=>node.disabled=true);await refresh?.();toast('Equipment memory cleared for this dynasty.');
  }catch(error){if(state.page===page&&state.activeSave?.path===savePath){button.disabled=false;toast(readableError(error).message);}}
}
function updateQuickstartCounts(prepared) {
  for (const key of ['matchedPlayers','newPlayers','remembered','protectedPlayers','donorPlayersProtected']) {
    const element = document.querySelector('[data-quickstart-count="'+key+'"]');
    if (element) element.textContent = Number(prepared[key]).toLocaleString();
  }
  const eligible = content.querySelector('[data-quickstart-eligibility]');
  if (eligible) eligible.textContent = Number(prepared.newPlayers).toLocaleString() + ' eligible new players';
  const clear = document.getElementById('quickstart-clear');
  if (clear) clear.disabled = (prepared.rememberedTotal??prepared.remembered) === 0;
  const count=content.querySelector('[data-equipment-memory-count]');if(count)count.textContent=Number(prepared.rememberedTotal??prepared.remembered).toLocaleString()+' players remembered';
}
let quickstartCountsRequest=0;
async function refreshQuickstartCounts() {
  const savePath = state.activeSave?.path;
  const request = ++quickstartCountsRequest;
  const metrics = content.querySelector('[data-quickstart-metrics]');
  const recipients = quickstartRecipientOptions();
  const donorSave = content.querySelector('#quickstart-donor-file')?.value;
  const current = () => request === quickstartCountsRequest && metrics?.isConnected &&
    state.page === 'equipment-quickstart' && state.activeSave?.path === savePath;
  const status = content.querySelector('[data-quickstart-count-status]');
  metrics.hidden = true;
  const eligibility = content.querySelector('[data-quickstart-eligibility]');
  eligibility.textContent = 'Checking recipient eligibility…';
  status.textContent = '';
  try {
    const prepared = await window.cfbToolkit.prepareTool({
      toolId: 'equipment-quickstart', savePath,
      options: { includeRecipientCount: true, ...recipients, donorSave }
    });
    if (!current()) return;
    updateQuickstartCounts(prepared);
    metrics.hidden = false;
    status.textContent = '';
  } catch (error) {
    if (current()) {
      eligibility.textContent = 'Recipient counts unavailable';
      status.textContent = readableError(error).message;
    }
  }
}

function quickstartPoolEnabled(root, origin) {
  if (Object.hasOwn(ToolkitInstalledEquipmentSources.retired, origin) || origin === 'gameday') return false;
  return origin === 'vanilla' || configurationRead(root, origin === 'specter' ? 'quickstart-specter-pool' : 'quickstart-' + origin)?.checked === true;
}

function quickstartPoolOptions(root) {
  const overrides = {};
  for (const group of root.querySelectorAll('[data-quickstart-pool]')) {
    const { quickstartPool: origin, category } = group.dataset;
    if (!quickstartPoolEnabled(root, origin)) continue;
    const rate = group.querySelector('input[type="number"]');
    const picker = group.querySelector('select[multiple]');
    const changed = rate.value !== rate.defaultValue ||
      [...picker.options].some(option => option.selected !== option.defaultSelected);
    if (changed) (overrides[origin] ??= {})[category] = {
      chance: Number(rate.value), items: [...picker.selectedOptions].map(option => option.value)
    };
  }
  return Object.keys(overrides).length ? { poolOverrides: overrides } : {};
}

const quickstartDonorChecks = new Map();
const quickstartDonorDrafts = new WeakMap();

function syncQuickstartDonorDraft(root) {
  const field = configurationRead(root, 'quickstart-donor-file');
  if (!field) return;
  const status = root.querySelector('[data-quickstart-donor-status]');
  const activeButton = root.querySelector('[data-quickstart-active-donor]');
  const fileButton = root.querySelector('[data-quickstart-choose-donor]');
  const savePath = state.activeSave?.path;
  let draft = quickstartDonorDrafts.get(root);
  if (!draft) {
    draft = { path: null, pending: false, error: '' };
    quickstartDonorDrafts.set(root, draft);
    const update = () => field.dispatchEvent(new Event('change', { bubbles: true }));
    activeButton.addEventListener('click', () => { field.value = ''; update(); });
    fileButton.addEventListener('click', async () => {
      try {
        const chosen = await window.cfbToolkit.chooseSave('equipment-donor');
        if (!chosen || !root.isConnected || state.activeSave?.path !== savePath) return;
        draft.path = null;
        field.value = chosen;
        update();
      } catch (error) {
        if (root.isConnected) toast(readableError(error).message);
      }
    });
    draft.check = async (file, current) => {
      try {
        if (file.toLowerCase().replaceAll('\\', '/') === savePath?.toLowerCase().replaceAll('\\', '/')) {
          throw Error('Use Active Save, or choose a separate donor file.');
        }
        const donor = await window.cfbToolkit.prepareEquipmentDonors({ savePath: file });
        if (current()) quickstartDonorChecks.set(file, { donorFingerprint: donor.donorFingerprint, eligible: donor.donorPlayers.length });
      } catch (error) {
        if (current()) draft.error = readableError(error).message;
      } finally {
        if (current()) { draft.pending = false; update(); }
      }
    };
  }
  const file = field.value;
  if (draft.path !== file) {
    draft.path = file;
    draft.error = '';
    draft.pending = Boolean(file);
    const check = draft.checkToken = {};
    if (file) void draft.check(file, () => root.isConnected && draft.checkToken === check && field.value === file && state.activeSave?.path === savePath);
  }
  activeButton.setAttribute('aria-pressed', String(!file));
  fileButton.setAttribute('aria-pressed', String(Boolean(file)));
  activeButton.classList.toggle('active', !file);
  fileButton.classList.toggle('active', Boolean(file));
  const donor = quickstartDonorChecks.get(file);
  status.textContent = !file ? 'Outfits come from players in the active save.' : draft.pending ? 'Checking donor file…' :
    draft.error || `${file.split(/[\\/]/).at(-1)} · ${donor.eligible.toLocaleString()} eligible donors`;
}

function syncQuickstartPoolDraft(root) {
  syncQuickstartDonorDraft(root);
  syncSecondaryAccessoryTheme(root);
  syncTattooFrequency(root);
  const specter = configurationRead(root, 'quickstart-specter-pool');
  const specterInstalled = installedEquipmentSources().specter;
  specter.disabled = !specterInstalled && !specter.checked;
  if (specter.checked && specterInstalled) configurationRead(root, 'quickstart-specter').checked = true;
  for (const pool of root.querySelectorAll('[data-quickstart-pool-settings]')) {
    const source = pool.dataset.quickstartPoolSettings;
    pool.hidden = !quickstartPoolEnabled(root, source);
  }
  for (const section of root.querySelectorAll('[data-quickstart-pool]')) {
    const enabled = quickstartPoolEnabled(root, section.dataset.quickstartPool);
    section.hidden = !enabled;
    for (const control of section.querySelectorAll('input,select,button')) control.disabled = !enabled;
    const picker = section.querySelector('select[multiple]');
    const count = section.querySelector('[data-quickstart-item-count]');
    const label = `${picker.selectedOptions.length} of ${picker.options.length}`;
    if (count.textContent !== label) count.textContent = label;
  }
}

function quickstartPoolCategoryMarkup(prepared, source) {
  return (prepared.quickstartPoolCategories?.[source] ?? []).map(category => {
      const label = category.id === 'waistPlaycalls' ? `${category.label} · QBs only` : category.label;
      const id = `quickstart-pool-${source}-${category.id}`;
      return `<section class="quickstart-pool-category" data-quickstart-pool="${source}" data-category="${category.id}">
        <h3>${escapeHtml(label)}</h3>
        <label class="quickstart-rate">Chance <input class="input" id="${id}-chance" type="number" min="0" max="100" step="${category.rateStep ?? 1}" value="${category.defaultChance ?? 10}" aria-label="${escapeHtml(label)} chance in percent"><span>%</span></label>
        <details class="tactile-disclosure quickstart-item-list${category.items.length <= 12 ? ' quickstart-short-list' : ''}" name="quickstart-${source}-items">
          <summary aria-label="Choose items for ${escapeHtml(label)}">Choose Items <span class="muted" data-quickstart-item-count></span></summary>
          ${checkboxPicker(id + '-items', category.label, category.items, '', category.defaultItems)}
        </details>
      </section>`;
    }).join('');
}

function quickstartVisorMarkup(prepared) {
  const groups = Object.entries(prepared.defaultVisorFrequencies);
  const positionOptions = groups.map(([group]) => `<option>${group}</option>`).join('');
  return `<div data-quickstart-visor-settings>
    <p>Each percentage sets both the chance to add a visor and the cap for that position on each team. Existing visors stay.</p>
    <div class="quickstart-visor-rates">${groups.map(([group, value]) =>
      `<label class="quickstart-rate">${group}<input class="input" id="visor-frequency-${group.replace('/', '-')}" type="number" min="0" max="100" step="1" value="${value}" aria-label="${group} visor frequency in percent"><span>%</span></label>`
    ).join('')}</div>
    <div class="quickstart-visor-copy">
      <label>Copy From<select data-copy-source>${positionOptions}</select></label>
      <label>To<select data-quickstart-visor-target><option value="">Choose Position</option>${positionOptions}<option value="all">All Other Positions</option></select></label>
      <button type="button" class="button secondary" data-copy-run="visor">Copy Rate</button>
    </div>
    <p role="status" data-copy-status="visor"></p>
  </div>`;
}

function bindQuickstartVisorCopy(host) {
  const from = host.querySelector('[data-copy-source]');
  const to = host.querySelector('[data-quickstart-visor-target]');
  const button = host.querySelector('[data-copy-run]');
  const status = host.querySelector('[data-copy-status]');
  const rate = group => configurationRead(host, 'visor-frequency-' + group.replace('/', '-'));
  const refresh = () => { button.disabled = !to.value || from.value === to.value || !rate(from.value).value || !rate(from.value).validity.valid; };
  host.addEventListener('input', refresh);
  host.addEventListener('change', refresh);
  button.addEventListener('click', () => {
    const targets = to.value === 'all' ? [...from.options].map(option => option.value).filter(value => value !== from.value) : [to.value];
    for (const target of targets) rate(target).value = rate(from.value).value;
    host.dispatchEvent(new Event('input', { bubbles: true }));
    status.textContent = `Copied ${from.value}’s rate to ${to.value === 'all' ? 'all other positions' : to.value}.`;
  });
  refresh();
}

function quickstartCustomizeMarkup(prepared) {
  const installed = installedEquipmentSources();
  const pools = [['vanilla', null, 'Base Game Equipment'], ...QUICKSTART_MOD_CHOICES].map(([source, id, label, help]) => {
    const categories = quickstartPoolCategoryMarkup(prepared, source) + (source === 'unlocked'
      ? `<details class="tactile-disclosure"><summary>Accessory Colors</summary><div>${secondaryAccessoryThemeMarkup('quickstart', true)}</div></details>
        <details class="tactile-disclosure"><summary>Tattoo Frequency</summary><div>${tattooFrequencyMarkup('quickstart-tattoo')}</div></details>` : '');
    const title = id ? `<label><input type="checkbox" id="${id}" ${source !== 'specter' && installed[source] ? 'checked' : ''} ${!installed[source] ? 'disabled' : ''}><strong>${label}</strong></label>
      ${equipmentInstallationStatusMarkup(installed[source])}${modelHelpButton(label, help)}` :
      '<strong>Base Game Equipment</strong><span class="muted">Always on</span>';
    return `<section class="quickstart-pool-source"><div class="quickstart-mod-row">${title}</div>
      ${categories ? `<details class="tactile-disclosure" data-quickstart-pool-settings="${source}"><summary aria-label="${escapeHtml(label)} pool settings">Pool Settings</summary><div>${categories}</div></details>` : ''}</section>`;
  }).join('');
  return `<div id="quickstart-customize-source">
    <details class="ui-config-review" name="quickstart-customize" open><summary>Donor Source</summary><div>
      <input type="hidden" id="quickstart-donor-file" value="">
      <div class="view-toggle" role="group" aria-label="Donor source">
        <button type="button" data-quickstart-active-donor aria-pressed="true">Active Save</button>
        <button type="button" data-quickstart-choose-donor aria-pressed="false">Choose Donor File</button>
      </div>
      <p class="muted" data-quickstart-donor-status role="status"></p></div>
    </details>
    <details class="ui-config-review" name="quickstart-customize"><summary>Equipment Pools</summary><div>
      <p class="notice warning" data-equipment-collisions role="status" hidden></p>
      <input type="checkbox" id="quickstart-raw" hidden><input type="checkbox" id="quickstart-gameday" hidden>
      <input type="checkbox" id="quickstart-specter" ${installed.specter ? 'checked' : ''} hidden>
      <div class="quickstart-mod-list">${pools}</div></div>
    </details>
    <details class="ui-config-review" name="quickstart-customize"><summary>Visor Frequency</summary><div>
      ${quickstartVisorMarkup(prepared)}</div>
    </details>
  </div>`;
}

function mountFocusedQuickstartEditor(prepared) {
  const source = content.querySelector('#quickstart-customize-source');
  condenseConfiguration(source, {
    title: 'Customize Quickstart', action: 'Customize',
    className: 'quickstart-customize-dialog',
    syncDraft: syncQuickstartPoolDraft,
    summary: () => '',
    validate: root => {
      const donor = quickstartDonorDrafts.get(root);
      if (donor?.pending) return 'Checking the donor file.';
      if (donor?.error) return donor.error;
      const read = key => configurationRead(root, 'quickstart-' + key).checked;
      const warning = root.querySelector('[data-equipment-collisions]');
      showEquipmentCollisionWarning(warning, {
        unlocked: read('unlocked'), ace: read('ace'), specter: read('specter')
      });
      if (read('ace') && !read('unlocked')) return EquipmentCollisions.dependencyMessage;
      if (read('specter-pool') && !installedEquipmentSources().specter) return 'Turn off the Specter pool or enable Specter in Installed Mods.';
      return '';
    }
  });
  syncInstalledSourceControls('equipment-quickstart');
}

async function equipmentQuickstartPage(tool) {
  const request = ++quickstartCountsRequest;
  if (!state.activeSave?.exists) { content.innerHTML = toolHeader(tool) + inputCard(); bindCommon(); return; }
  const savePath = state.activeSave.path;
  const current = () => request === quickstartCountsRequest && state.page === tool.id && state.activeSave?.path === savePath;
  content.innerHTML = toolHeader(tool) + `<section class="card">${toolLoading('Checking players and Quickstart memory…')}</section>`;
  bindCommon();
  try {
    const saved = state.toolSettings.get(tool.id) ?? {};
    const prepared = await window.cfbToolkit.prepareTool({
      toolId: tool.id, savePath,
      options: { includeConfiguration: true, protectOriginalEaPlayers: saved['quickstart-protect-ea'] !== false, donorSave: saved['quickstart-donor-file'] }
    });
    if (!current()) return;
    state.prepared.set(`${tool.id}|${savePath}`,prepared);
    const scope = teamPicker('quickstart-included-teams', 'Recipient Teams', prepared.teams,
      'Choose the schools whose players can receive equipment. All Teams includes the full active roster.');
    const metrics = [
      ['matchedPlayers', 'Players in scope'],
      ['newPlayers', 'Eligible new players'],
      ['remembered', 'Already equipped'],
      ['protectedPlayers', 'Original EA players protected'],
      ['donorPlayersProtected', 'Donors protected']
    ].map(([key, label]) => `<div class="metric"><strong data-quickstart-count="${key}"></strong><small>${label}</small></div>`).join('');
    content.innerHTML = toolHeader(tool) + `<div class="standard-config-workspace quickstart-workspace tool-ui">
      <section class="ui-setup-flow" data-equipment-flow="quickstart">
        <div class="ui-flow-pages">
          ${ToolkitUI.section('Players to Refresh', `${scope}${equipmentPlayerFiltersMarkup(prepared,'quickstart',{trueFreshmenShortcut:true})}
            ${originalEaProtectionMarkup('quickstart-protect-ea')}
            <p class="muted" role="status" data-quickstart-count-status></p>`)}
          ${ToolkitUI.section('Equipment Setup', '<div class="compact-grid quickstart-setup-grid">' + quickstartCustomizeMarkup(prepared) + installedSourceSummaryMarkup({ summary: false }) + '</div>')}
          <details class="ui-config-review"><summary>Recipient Counts</summary><div class="metric-grid" data-quickstart-metrics>${metrics}</div></details>
          <details class="ui-section ui-config-review"><summary>Player Memory</summary><div>
            <p>Quickstart skips players remembered from earlier Quickstart and Randomizer runs in this dynasty.</p>
            ${equipmentMemoryMarkup('quickstart-clear', prepared.rememberedTotal)}
          </div></details>
          <div class="ui-presets-bar"><div class="tool-command-bar actions ui-tool-commands"></div></div>
        </div>
        <footer class="ui-flow-actions actions"><span class="ui-flow-status" data-quickstart-eligibility role="status"></span>
          <button type="button" class="button" id="preview">Preview Outfits</button></footer>
      </section>
    </div>${standardPreviewWorkspace('Review Outfit Changes', 'Review proposed changes to each outfit before applying.', 'apply')}`;
    const picker = content.querySelector('[data-team-picker="quickstart-included-teams"]');
    condenseConfiguration(picker, {
      title: 'Recipient Teams', action: 'Choose Teams',
      description: 'Choose the schools whose players can receive equipment. All Teams includes the full active roster.',
      summary: () => quickstartRecipientTeams().length ? selectedSummary('#quickstart-included-teams', 'All teams') : 'All teams'
    });
    const playerFilters = content.querySelector('.player-filter-group');
    condenseConfiguration(playerFilters, {
      title: 'Player Filters',
      description: 'Filters narrow the recipients on your selected teams. They do not change the donor pool.',
      summary: root => equipmentPlayerFilterSummary(root,'quickstart'),
      syncDraft: root => {
        const onlyFreshmen = configurationRead(root,'quickstart-true-freshmen').checked;
        configurationRead(root,'quickstart-classes').closest('.team-picker').hidden = onlyFreshmen;
        configurationRead(root,'quickstart-redshirt-group').closest('.redshirt-scope').hidden = onlyFreshmen;
      }
    });
    mountFocusedQuickstartEditor(prepared);
    bindCommon();
    restoreToolSettings();
    bindModelHelp(content);
    updateQuickstartCounts(prepared);
    bindRun(tool.id);
    let refreshQueued = false;
    const queueCountsRefresh = () => {
      if (refreshQueued) return;
      refreshQueued = true;
      queueMicrotask(() => {
        refreshQueued = false;
        if (playerFilters.isConnected && state.page === tool.id && state.activeSave?.path === savePath) void refreshQuickstartCounts();
      });
    };
    playerFilters.addEventListener('change',queueCountsRefresh);
    for (const id of ['quickstart-included-teams','quickstart-protect-ea','quickstart-donor-file']) {
      document.getElementById(id).addEventListener('change',queueCountsRefresh);
    }
    const recipients = quickstartRecipientOptions();
    if (recipients.includedTeams.length || recipients.positions.length || recipients.classes.length || recipients.redshirtGroup !== 'all' ||
        recipients.trueFreshmenOnly || recipients.skinToneGroups.length || recipients.minimumOverall || recipients.maximumOverall ||
        Boolean(saved['quickstart-donor-file']) !== Boolean(content.querySelector('#quickstart-donor-file').value)) queueCountsRefresh();
    const clear = content.querySelector('#quickstart-clear');
    clear.onclick = () => clearDynastyEquipmentMemory(clear, refreshQuickstartCounts);
    const cached = state.genericPreviews.get(tool.id);
    if (cached) {
      renderResult(content.querySelector('#run-output'), cached);
      content.querySelector('#apply').disabled = !cached.planId || cached.details.canApply === false;
      showStandardPreviewStage(true);
    }
  } catch (error) {
    if (current()) showError(readableError(error));
  }
}
function quickstartResults(result) {
  const donor = result.details?.donorSource;
  const noMatch = result.details?.donorSkipReasons?.['no compatible upperclassman donor in position pool'] ?? 0;
  const freshmanScope = result.details?.mods?.playerFilters?.trueFreshmenOnly;
  return `${freshmanScope ? '<p class="muted">Player filter: True Freshmen Only</p>' : ''}
    ${donor ? `<p class="muted">Donor file: ${escapeHtml(donor.name)} · ${donor.eligible.toLocaleString()} eligible donors</p>` : ''}
    ${noMatch ? `<p class="notice warning">${noMatch.toLocaleString()} players kept their outfits because no compatible donors were available for their positions.</p>` : ''}
    ${equipmentResults(result)}`;
}


function openQuickstartOutfit(change) {
  const dialog = createConfigurationDialog({
    title: 'Review Outfit', eyebrow: 'Equipment Quickstart',
    description: change.player + ' · ' + change.team + ' · ' + change.position,
    immediate: true, saveLabel: 'Back to Review'
  });
  if (!dialog) return;
  dialog.querySelector('.configuration-body').innerHTML = equipmentPlayerDetails(change, true);
  dialog.querySelector('[data-config-dirty]').textContent = 'Review the current and proposed equipment.';
  dialog.querySelector('[data-config-save]').onclick = () => dialog.closeEditor();
  dialog.showModal();
}
