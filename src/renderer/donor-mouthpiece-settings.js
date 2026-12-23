const equipmentDonorCatalogs = new Map();
const donorCopyStatusTimers = new WeakMap();
function showDonorCopyStatus(root, message) {
  const status=root.querySelector('[data-donor-copy-status]');
  clearTimeout(donorCopyStatusTimers.get(status));
  status.textContent=message;
  donorCopyStatusTimers.set(status,setTimeout(()=>{status.textContent='';donorCopyStatusTimers.delete(status);},3000));
}
function migrateMouthpieceLimitSettings(values) {
  if (!document.getElementById('mouthpiece-limits-json')) return values;
  let previous={};try{previous=JSON.parse(values['mouthpiece-limits-json']??'{}')??{};}catch{return values;}
  const limits={};
  for (const section of content.querySelectorAll('[data-mouthpiece-group]')) {
    const group=section.dataset.mouthpieceGroup,prefix='mouthpiece-'+group.replace('/','-');
    const entry=previous[group]??{},frequency=entry.frequency??entry.populationCap??entry.applicationChance??Number(values[prefix+'-cap']??values[prefix+'-chance']??85);
    values[prefix+'-chance']=String(frequency);values[prefix+'-cap']=String(frequency);
    limits[group]={applicationChance:frequency,populationCap:frequency};
  }
  values['mouthpiece-limits-json']=JSON.stringify(limits);return values;
}
function mouthpieceLimitSummary(root) {
  const limits=JSON.parse(configurationRead(root,'mouthpiece-limits-json')?.value??'{}'),changed=Object.entries(limits).filter(([,entry])=>entry.applicationChance!==85||entry.populationCap!==85);
  return changed.length?changed.slice(0,3).map(([group,entry])=>`${group}: ${entry.populationCap}% frequency`).join(' · ')+(changed.length>3?` · +${changed.length-3} groups`:''):'85% frequency per group';
}
function crossDonorSummary() { const overrides=readJsonControl('equipment-donor-sources-json',{});if(Object.keys(overrides).length)return Object.entries(overrides).map(([g,s])=>`${ToolkitDonorSources.label(g)} ← ${s.map(ToolkitDonorSources.label).join('/')||'None'}${s.length===1?' only':''}`).join(' · '); const config = readJsonControl('equipment-cross-groups-json', {}); return Object.entries(config).map(([group, sources]) => `${group}: ${sources.join('/') || 'Off'}`).join(' · '); }
function mouthpiecePositionSummary() { const config = readJsonControl('mouthpiece-positions-json', null), limits=readJsonControl('mouthpiece-limits-json',{}),changed=Object.entries(limits).filter(([,entry])=>entry.applicationChance!==85||entry.populationCap!==85).map(([group,entry])=>`${group}: ${entry.populationCap}% frequency`);return (config ? Object.entries(config).map(([group, mix]) => `${group}: ${mix.enabled ? `${mix.standard}/${mix.pacifier}/${mix.hanging}` : 'Off'}`).join(' · ') + ' (Standard/Pacifier/Hanging)' : 'Current Defaults — QB and K/P disabled; brand first')+(changed.length?' · '+changed.join(' · '):' · 85% frequency per group'); }
function donorSourceStatus(source) {
  const donorKind = source.donorKind === 'active' ? 'Active save'
    : source.donorKind === 'roster' ? 'Other roster file (read-only)'
    : 'Other save file (read-only)';
  return `${donorKind} \u00b7 ${source.donorPlayers.length.toLocaleString()} eligible donors${source.warnings?.length ? ` \u00b7 ${source.warnings.length} unusable records excluded` : ''}`;
}

function donorFileSourceMarkup(prepared) {
  return `<section class="percentage-section donor-file-source">
    <fieldset class="donor-source-options">
      <legend>Donor Source</legend>
      <label class="toggle-card toolkit-choice donor-source-choice">
        <input type="radio" name="donor-file-choice" data-donor-file-choice="active" checked>
        <span><strong>Use Active Save</strong></span>
      </label>
      <label class="toggle-card toolkit-choice donor-source-choice">
        <input type="radio" name="donor-file-choice" data-donor-file-choice="another">
        <span><strong>Use Another File</strong></span>
      </label>
    </fieldset>
    <div class="donor-file-controls" data-donor-file-controls hidden>
      <label for="equipment-donor">Other File Path</label>
      <div class="input-row">
        <input class="input" id="equipment-donor" placeholder="Browse or enter a file path">
        <button type="button" class="button secondary" id="browse-donor">Browse</button>
        <button type="button" class="button secondary" id="equipment-load-donor">Load File</button>
      </div>
    </div>
    <input type="hidden" id="equipment-donor-fingerprint" value="" data-source-path="">
    <p class="donor-source-status" id="equipment-donor-status" role="status">${donorSourceStatus({ donorKind: 'active', donorPlayers: prepared.donorPlayers ?? [] })}</p>

  </section>`;
}

function crossDonorMarkup(prepared) {
  const groups=ToolkitDonorSources.groups;
  const options = groups.map(group => `<option value="${group}">${ToolkitDonorSources.label(group)}</option>`).join('');
  return `<section class="percentage-section donor-position-editor"><h3>Position Sources</h3>
    <input id="equipment-cross-groups-json" type="hidden" value="${escapeHtml(JSON.stringify(prepared.defaultCrossDonorGroups))}">
    <input id="equipment-donor-sources-json" type="hidden" value="{}">
    <div class="donor-position-fields"><label>Receiving position<select data-cross-receiver>${options}</select></label>
    <label>Add donor position<select data-add-donor><option value="">Choose a position</option>${options}</select></label></div>
    <div class="donor-chips" data-cross-sources aria-label="Allowed donor positions"></div>
    <details class="copy-position-settings donor-source-copy tactile-disclosure"><summary>Use these sources for other positions</summary>
      <div class="donor-chips">${groups.map(group=>`<label><input type="checkbox" data-donor-copy-target="${group}">${ToolkitDonorSources.label(group)}</label>`).join('')}</div>
      <div class="donor-copy-actions"><p role="status" data-donor-copy-status></p><button type="button" class="button secondary" data-donor-copy>Apply to selected positions</button></div>
    </details></section>`;
}
function mouthpiecePositionMarkup(prepared) {
  const limits=prepared.defaultMouthpieceLimits??Object.fromEntries(Object.keys(prepared.defaultMouthpiecePositions).map(group=>[group,{applicationChance:85,populationCap:85}]));
  return `<section class="percentage-section configuration-stack"><h3>Position Settings</h3>
    <input id="mouthpiece-positions-json" type="hidden" value="null"><input id="mouthpiece-limits-json" type="hidden" value="${escapeHtml(JSON.stringify(limits))}">
    <div class="configuration-field"><label for="mouthpiece-style-mode">Mouthpiece Style Mix</label><select id="mouthpiece-style-mode"><option value="legacy">Current Defaults — Brand First</option><option value="custom">Custom Style Mix — Style First</option></select><p class="muted" data-help-for="mouthpiece-style-mode">Use the usual mix, or choose your own mouthpiece styles by position. The usual mix does not add mouthpieces to QBs, kickers or punters. In Custom, the branding percentage affects hanging mouthpieces only.</p></div>
    <div class="configuration-field" data-mouthpiece-position-label><label for="mouthpiece-receiver">Position Group</label><select id="mouthpiece-receiver" data-mouthpiece-receiver>${Object.keys(prepared.defaultMouthpiecePositions).map(group=>`<option>${group}</option>`).join('')}</select></div>
    <div data-mouthpiece-custom>${Object.entries(prepared.defaultMouthpiecePositions).map(([group,mix])=>`<section class="percentage-section configuration-stack" data-mouthpiece-group="${group}">
      <input type="hidden" id="mouthpiece-${group.replace('/','-')}-chance" value="${limits[group].populationCap}"><div class="probability-grid two">${percentageControl(`mouthpiece-${group.replace('/','-')}-cap`,'Mouthpiece Frequency',limits[group].populationCap,'Chance per eligible player and maximum share for each team’s position group. Existing mouthpieces count first. Fill to Frequency skips the roll; compatibility and protection still apply.')}</div>
      <div class="configuration-stack" data-mouthpiece-style-controls><label class="toggle-card compact-toggle"><input type="checkbox" id="mouthpiece-enabled-${group.replace('/','-')}" ${mix.enabled?'checked':''} data-mouthpiece-enabled><span>${group} — Allow Mouthpieces</span></label><div class="probability-grid three">${['standard','pacifier','hanging'].map(style=>percentageControl(`mouthpiece-${group.replace('/','-')}-${style}`,style[0].toUpperCase()+style.slice(1),mix[style])).join('')}</div><div class="percentage-total"><strong data-mouthpiece-total></strong><button type="button" class="button secondary" data-mouthpiece-balance>Balance to 100%</button></div></div>
    </section>`).join('')}</div></section>`;
}
function syncDonorMouthpieceDraft(root) {
  const cross = configurationRead(root, 'equipment-cross-groups-json'), receiver = root.querySelector('[data-cross-receiver]');
  if (cross && receiver) {
    const saved=configurationRead(root,'equipment-donor-sources-json'),config=ToolkitDonorSources.normalize(JSON.parse(saved.value)),group=receiver.value;
    const sources=config[group]??ToolkitDonorSources.defaults(group,JSON.parse(cross.value),configurationRead(root,'equipment-cross-percent')?.value??10);
    const add = root.querySelector('[data-add-donor]');
    const chips = root.querySelector('[data-cross-sources]');
    function setSources(list) {
      const next = ToolkitDonorSources.normalize(JSON.parse(saved.value));
      next[receiver.value] = list;
      saved.value = JSON.stringify(next);
      saved.dispatchEvent(new Event('input',{bubbles:true}));
      syncDonorMouthpieceDraft(root);
    }
    add.onchange = () => { if (add.value) setSources([...sources,add.value]); };
    add.value = '';
    for (const option of add.options) option.disabled = sources.includes(option.value);
    chips.replaceChildren();
    if (!sources.length) chips.textContent = 'No donors selected. This position will be skipped.';
    for (const position of sources) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'button secondary';
      chip.textContent = position + ' ×';
      chip.setAttribute('aria-label','Remove ' + position + ' from allowed donor positions');
      chip.onclick = () => { setSources(sources.filter(value => value !== position)); add.focus(); };
      chips.append(chip);
    }
    for(const target of root.querySelectorAll('[data-donor-copy-target]')){
      target.disabled = target.dataset.donorCopyTarget === group;
      if(target.disabled) target.checked=false;
      target.closest('label').hidden=target.disabled;
    }
    const copy=root.querySelector('[data-donor-copy]');
    if(copy&&!copy.dataset.bound){copy.dataset.bound='true';copy.addEventListener('click',()=>{
      const current=ToolkitDonorSources.normalize(JSON.parse(saved.value)),chosen=current[receiver.value]??ToolkitDonorSources.defaults(receiver.value,JSON.parse(cross.value),configurationRead(root,'equipment-cross-percent')?.value??10),targets=[...root.querySelectorAll('[data-donor-copy-target]:checked')].filter(node=>!node.disabled).map(node=>node.dataset.donorCopyTarget);
      for(const target of targets)current[target]=[...chosen];saved.value=JSON.stringify(current);saved.dispatchEvent(new Event('input',{bubbles:true}));showDonorCopyStatus(root,targets.length?'Copied to '+targets.map(ToolkitDonorSources.label).join(', '):'Choose at least one receiving position.');syncDonorMouthpieceDraft(root);
    });}
    if (!receiver.dataset.bound) { receiver.dataset.bound = 'true'; receiver.addEventListener('change', () => syncDonorMouthpieceDraft(root)); }
  }
  const mode = configurationRead(root, 'mouthpiece-style-mode'), saved = configurationRead(root, 'mouthpiece-positions-json');
  if (mode && saved) {
    root.querySelector('[data-mouthpiece-custom]').hidden = false;
    const receiver = root.querySelector('[data-mouthpiece-receiver]'); root.querySelector('[data-mouthpiece-position-label]').hidden = false;
    if (!receiver.dataset.bound) { receiver.dataset.bound = 'true'; receiver.addEventListener('change', () => syncDonorMouthpieceDraft(root)); }
    const config = {},limits={};
    root.querySelectorAll('[data-mouthpiece-group]').forEach(section => {
      section.hidden = section.dataset.mouthpieceGroup !== receiver.value;
      const group = section.dataset.mouthpieceGroup, inputs = ['standard', 'pacifier', 'hanging'].map(style => configurationRead(root, `mouthpiece-${group.replace('/', '-')}-${style}`));
      if(group==='OL'){
        inputs[2].disabled=true;
        if(Number(inputs[2].value)>0){
          const total=Number(inputs[0].value)+Number(inputs[1].value);
          inputs[0].value=total?Math.round(100*Number(inputs[0].value)/total):50;
          inputs[1].value=100-Number(inputs[0].value);
          inputs[2].value=0;
        }
      }
      section.querySelector('[data-mouthpiece-style-controls]').hidden=mode.value!=='custom';
      const number=key=>{const value=configurationRead(root,`mouthpiece-${group.replace('/','-')}-${key}`).value;return value.trim()===''?null:Number(value);};
      configurationRead(root,`mouthpiece-${group.replace('/','-')}-chance`).value=configurationRead(root,`mouthpiece-${group.replace('/','-')}-cap`).value;
      limits[group]={applicationChance:number('cap'),populationCap:number('cap')};
      config[group] = { enabled: section.querySelector('[data-mouthpiece-enabled]').checked, ...Object.fromEntries(inputs.map((input, index) => [['standard', 'pacifier', 'hanging'][index], Number(input.value)])) };
      section.querySelector('[data-mouthpiece-total]').textContent = `Total: ${inputs.reduce((a, input) => a + Number(input.value), 0)}%`;
      const balance = section.querySelector('[data-mouthpiece-balance]'); if (!balance.dataset.bound) { balance.dataset.bound = 'true'; balance.addEventListener('click', () => { balanceWholeInputs(inputs.filter(input=>!input.disabled)); inputs[0].dispatchEvent(new Event('input', { bubbles: true })); }); }
    });
    saved.value = JSON.stringify(mode.value === 'custom' ? config : null);
    configurationRead(root,'mouthpiece-limits-json').value=JSON.stringify(limits);
  }
}
function validateDonorMouthpieceDraft(root) {
  const limits=configurationRead(root,'mouthpiece-limits-json');
  if(limits)for(const [group,entry]of Object.entries(JSON.parse(limits.value)))if(Object.values(entry).some(number=>!Number.isInteger(number)||number<0||number>100))return `${group}: mouthpiece frequency must be whole percentages from 0 through 100.`;
  const value = configurationRead(root, 'mouthpiece-positions-json');
  if (value?.value !== 'null' && value) for (const [group, mix] of Object.entries(JSON.parse(value.value))) {
    const weights = [mix.standard, mix.pacifier, mix.hanging];
    if (weights.some(number => !Number.isInteger(number) || number < 0 || number > 100) || weights.reduce((a, b) => a + b, 0) !== 100) return `${group}: mouthpiece styles must total 100% in whole numbers. Use Balance to 100%.`;
  }
  if (root.dataset.donorLoading === 'true') return 'Reading the donor file. Please wait.';
  const file = configurationRead(root, 'equipment-donor'), hash = configurationRead(root, 'equipment-donor-fingerprint');
  if (file && !file.value.trim() && hash?.value) return 'Use Active Save to switch back and clear donor-file selections.';
  if (root.querySelector('[data-donor-file-choice="another"]')?.checked && !file?.value.trim()) return 'Choose a read-only donor file, or select Use Active Save.';
  if (file?.value.trim() && (!hash?.value || file.value.trim() !== hash.dataset.sourcePath)) return 'Load the donor file before saving these settings.';
  if (configurationRead(root, 'equipment-donor-mode')?.value === 'selected' && !configurationRead(root, 'equipment-donor-players').selectedOptions.length) return 'Choose at least one donor player.';
  return '';
}
function replaceDonorPicker(root, prepared, selected = []) {
  const old = configurationRead(root, 'equipment-donor-players'), shell = old.closest('[data-option-picker]'), draft = Boolean(old.dataset.configOriginal), prefix = draft ? old.id.slice(0, -'equipment-donor-players'.length) : '';
  const holder = document.createElement('div'); holder.innerHTML = checkboxPicker('equipment-donor-players', 'Donor Players', prepared.donorPlayers, 'Eligible roster sophomores, juniors, and seniors in this source. Only checked players supply equipment.', selected);
  const picker = holder.firstElementChild;
  if (draft) for (const node of picker.querySelectorAll('[id],[for],[data-option-picker],[data-multi-label-for]')) {
    if (node.id) { node.dataset.configOriginal = node.id; node.id = prefix + node.id; }
    for (const attr of ['for', 'data-option-picker', 'data-multi-label-for']) if (node.hasAttribute(attr)) node.setAttribute(attr, prefix + node.getAttribute(attr));
  }
  if (draft) picker.dataset.optionPicker = prefix + 'equipment-donor-players';
  shell.replaceWith(picker); bindMultiSelectEnhancements(root);
  if (!draft) picker.querySelector('select[multiple]').addEventListener('change', () => { invalidateEquipment(state.page); const active = state.prepared.get(`freshman-equipment|${state.activeSave.path}`); if (active) updateEquipmentReview(state.page, active); });
}
async function loadDonorSelection(root, filePath, { keepSelection = false } = {}) {
  const file = configurationRead(root, 'equipment-donor'), fingerprint = configurationRead(root, 'equipment-donor-fingerprint'), status = configurationRead(root, 'equipment-donor-status');
  const active = state.prepared.get(`freshman-equipment|${state.activeSave.path}`);
  status.textContent = 'Reading donor players and equipment…';
  const request = String((Number(root.dataset.donorRequest) || 0) + 1); root.dataset.donorRequest = request; root.dataset.donorLoading = 'true';
  let prepared;
  try { prepared = filePath ? await window.cfbToolkit.prepareEquipmentDonors({ savePath: filePath }) : { donorPlayers: active.donorPlayers, donorKind: 'active', donorFingerprint: '' }; }
  finally { if (root.dataset.donorRequest === request) root.dataset.donorLoading = 'false'; }
  if (!file.isConnected || root.dataset.donorRequest !== request) return;
  const unchanged = keepSelection && fingerprint.value === prepared.donorFingerprint && fingerprint.dataset.sourcePath === filePath;
  const selected = unchanged ? [...configurationRead(root, 'equipment-donor-players').selectedOptions].map(option => option.value) : [];
  replaceDonorPicker(root, prepared, selected); file.value = filePath; fingerprint.value = prepared.donorFingerprint; fingerprint.dataset.sourcePath = filePath;
  equipmentDonorCatalogs.set(filePath || state.activeSave.path, prepared);
  status.textContent = `${donorSourceStatus(prepared)}${keepSelection && !unchanged ? ' · Source changed; choose donors again' : ''}`;
  return prepared;
}
async function restoreDonorSelection(savedSettings = {}) {
  const file = document.getElementById('equipment-donor'), hash = document.getElementById('equipment-donor-fingerprint');
  if (!file?.value.trim()) return;
  const path = file.value.trim(), cached = equipmentDonorCatalogs.get(path), selected = savedSettings['equipment-donor-players'] ?? [];
  if (cached && hash.value === cached.donorFingerprint) { replaceDonorPicker(content, cached, selected); hash.dataset.sourcePath = path; document.getElementById('equipment-donor-status').textContent = donorSourceStatus(cached); return; }
  try { const expected = hash.value; const loaded = await loadDonorSelection(content, path); if (!loaded) return; if (expected === loaded.donorFingerprint) { replaceDonorPicker(content, loaded, selected); } else { invalidateEquipment(state.page); toast('Donor file changed; choose donors again.'); } captureToolSettings(); }
  catch (error) { if (file.isConnected) { document.getElementById('equipment-donor-status').textContent = readableError(error).message; hash.value = ''; } }
}
