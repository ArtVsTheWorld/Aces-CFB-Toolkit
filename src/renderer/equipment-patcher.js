/* The Patcher flow moves the existing controls and editor launchers. Its
 * serializer, presets, pass order and preview/apply handlers stay unchanged. */
const PATCHER_OPTION_GROUPS = Object.freeze([
  {title:'Helmets & Face',options:[
    {id:'fix-helmet',title:'Improve Helmets and Facemasks',field:'helmet',help:'Keep valid helmet combinations and fix ones that do not fit. Configure a helmet mix or choose Balance All to redistribute existing helmets too.'},
    {id:'fix-visors',title:'Hand Out Visors',field:'visor-settings-field',help:'Give clear Oakley visors to eligible players. Set how often they are added for each position, or fill toward your chosen frequency.'},
    {id:'fix-oakley-visors',title:'Brand Existing Visors',help:'Give existing unbranded visors Oakley branding. The visor keeps its current tint; this option does not add missing visors.',summary:'Existing visors keep their tint and gain Oakley branding.'},
    {id:'fix-unlocked-mouthpieces',title:'Add Mouthpieces',field:'unlocked-mouthpiece-color-field',requirement:'Unlocked v0.99+',help:'Add mouthpieces using your chosen frequency, styles and colors. Existing mouthpieces stay unless you choose to reroll them. Requires CFB27 Unlocked v0.99+ by Orckestra.'}
  ]},
  {title:'Uniform Fit',options:[
    {id:'fix-pants',title:'Above-Knee Pants',help:'Change long pants to the above-knee style.',summary:'Long pants change to the above-knee style.'},
    {id:'fix-rolled',title:'Rolled-Jersey Undershirts',field:'undershirt-field',help:'Add undershirts to rolled jerseys. With Unlocked, up to 2% of Standard and Muscular players in Lowest jerseys can keep the bare-midriff look.'},
    {id:'fix-unlocked-lower-jersey',title:'Lower Rolled Jersey',field:'lower-uniform-settings',requirement:'Unlocked v0.99+',help:'Lower supported rolled jerseys and fit an undershirt when needed. Set the frequency for all positions or adjust each position separately. Requires CFB27 Unlocked v0.99+ by Orckestra.'},
    {id:'fix-unlocked-cutoff-pants',title:'Cutoff Pants',field:'cutoff-uniform-settings',requirement:'Unlocked v0.99+',help:'Add cutoff pants at your chosen frequencies. Players wearing cutoff pants lose their knee braces. You can also replace all below-knee pants. Requires CFB27 Unlocked v0.99+ by Orckestra.'},
    {id:'fix-socks',title:'Mid-Sock Replacement',help:'Replace mid socks using the usual sock mix. Offensive linemen keep mid socks. If Unlocked Sock Styles is also selected, that option takes priority.',summary:'Replace mid socks using the usual mix; offensive linemen keep mid socks.'},
    {id:'fix-unlocked-socks',title:'Unlocked Sock Styles',requirement:'Unlocked v0.99+',help:'Change vanilla mid socks to Crew Cut and vanilla high socks to Unlocked High Socks. Takes priority over Mid-Sock Replacement. Requires CFB27 Unlocked v0.99+ by Orckestra.',summary:'Mid socks become Crew Cut; high socks become Unlocked High Socks.'}
  ]},
  {title:'Footwear',options:[
    {id:'fix-balance-cleats',title:'Balance Cleats',field:'cleat-balance-field',help:'Repair missing or mismatched pairs and known brand or height issues. Balance Variety also spreads out overused models at the same height.'},
  ]},
  {title:'Accessories & Appearance',options:[
    {id:'fix-sleeves',title:'Equipment Compatibility',help:'Fix supported equipment combinations that overlap or do not fit together.',summary:'Correct supported overlapping or incompatible gear combinations.'},
    {id:'fix-unlocked-recolor',title:'Recolor Accessories',field:'unlocked-color-field',requirement:'Unlocked v0.99+',help:'Recolor existing accessories using shared colors or a mix for each team. Tape can use its own mix. Towels use black if a selected mod has a matching style. All other colors use white towels. Requires CFB27 Unlocked v0.99+ by Orckestra.'},
    {id:'fix-nike',title:'Nike Thigh Pads',help:'Replace generic thigh pads with Nike thigh pads.',summary:'Generic thigh pads become Nike thigh pads.'},
    {id:'fix-remove-equipment',title:'Remove Specific Item(s)',field:'remove-equipment-field',help:'Choose items by name from the removable equipment categories. Remove them from your filtered players after other selected changes. Matches items they started with as well as items in their final outfit.'},
    {id:'fix-handwarmers',title:'Remove Handwarmers',help:'Remove existing handwarmers. Waist playcall bands and all other equipment stay.',summary:'Remove handwarmers while keeping waist playcall bands.'},
    {id:'fix-unlocked-tattoos',title:'Add Tattoos',field:'unlocked-tattoo-field',requirement:'Unlocked v0.99+',help:'Add tattoos from your selected designs. Choose the frequency, placement and arm pairing. Existing tattoos are kept. Cannot be combined with Clear Tattoos. Requires CFB27 Unlocked v0.99+ by Orckestra.'},
    {id:'fix-clear-tattoos',title:'Clear Tattoos',help:'Remove tattoos from eligible players without changing their equipment. Cannot be combined with Add Tattoos.',summary:'Remove existing tattoos without changing equipment.'}
  ]}
]);

const PATCHER_SOURCES = Object.freeze({
  'Unlocked v0.99+': 'unlocked'
});

function focusedEquipmentMarkup({ name, body, controls, previewLabel }) {
  return `<div class="equipment-config-workspace tool-ui" id="equipment-config-workspace">
    <section class="equipment-config ui-setup-flow ${name}-flow" id="equipment-wizard" data-equipment-flow="${name}" data-${name}-flow>
      <div class="ui-flow-pages">${body}<div class="ui-presets-bar"><div class="tool-command-bar actions ui-tool-commands"></div></div></div>
      <div id="equipment-wizard-status" class="ui-flow-run-status" role="status" aria-live="polite"></div>
      <footer class="ui-flow-actions actions">
        <span id="equipment-step-progress" class="ui-flow-status" role="status"></span>
        <button type="button" class="button" id="equipment-preview">${previewLabel}</button>
      </footer>
      <div hidden class="ui-control-bank">${controls}</div>
    </section>
  </div>`;
}

function mountEquipmentRecipientControls(root) {
  const protection = root.querySelector('.original-ea-protection');
  if (!protection) return;
  const controls = document.createElement('div');
  controls.className = 'equipment-recipient-controls';
  protection.before(controls);
  controls.append(protection);
  controls.insertAdjacentHTML('beforeend', installedSourceSummaryMarkup({ summary: false }));
}

function patcherWorkspaceMarkup({scope, rules, optional}) {
  const sources = ToolkitInstalledEquipmentSources.formControls['equipment-patcher'];
  const cleats = ruleToggle('fix-balance-cleats', 'Balance Cleats', 'Repair shoe pairs and spread out overused cleat families.', false) +
    `<div id="cleat-balance-field"><label for="cleat-balance-mode">Cleat Pass Mode</label><select id="cleat-balance-mode">
      <option value="balance">Balance Variety</option><option value="repair">Repair Only</option>
    </select></div>`;
  const controls = scope + rules + optional + cleats + Object.values(sources).map(id => `<input type="checkbox" id="${id}">`).join('');
  const fixes = `<section class="ui-section" data-fix-section>
    <header class="ui-section-heading"><h2>Selected Fixes</h2><button type="button" class="button secondary" data-choose-patcher-fixes>Choose Fixes</button></header>
    <div data-patcher-settings></div></section>`;
  const body = ToolkitUI.section('Players to Update', '<div data-patcher-scope></div>') + fixes;
  return focusedEquipmentMarkup({ name: 'patcher', body, controls, previewLabel: 'Preview Fixes' });
}

function openPatcherFixPicker(cards) {
  const dialog = createConfigurationDialog({
    title: 'Choose Fixes', eyebrow: 'Equipment Patcher',
    description: 'Select the fixes to run together. After saving, you can adjust passes that offer more settings.',
    saveLabel: 'Use Selected Fixes'
  });
  if (!dialog) return;
  dialog.classList.add('patcher-fix-picker');
  const installed = installedEquipmentSources();
  const inputs = new Map();
  const body = dialog.querySelector('.configuration-body');
  for (const group of PATCHER_OPTION_GROUPS) {
    const section = document.createElement('section');
    section.className = 'ui-section ui-option-group';
    const heading = document.createElement('h3');
    heading.textContent = group.title;
    section.append(heading);
    for (const option of group.options) {
      const { control } = cards.find(card => card.option.id === option.id);
      const source = PATCHER_SOURCES[option.requirement];
      const available = !source || installed[source] === true;
      const draft = document.createElement('input');
      draft.type = 'checkbox';
      draft.id = 'choose-' + option.id;
      draft.checked = control.checked;
      draft.disabled = !available && !draft.checked;
      draft.addEventListener('change', () => {
        if (!available) draft.disabled = !draft.checked;
        const incompatible = { 'fix-clear-tattoos': 'fix-unlocked-tattoos', 'fix-unlocked-tattoos': 'fix-clear-tattoos' }[option.id];
        if (draft.checked && incompatible) {
          const other = inputs.get(incompatible);
          other.checked = false;
          other.dispatchEvent(new Event('change'));
        }
      });
      inputs.set(option.id, draft);
      section.append(ToolkitUI.choice(draft, {
        ...option, requirement: available ? '' : 'Enable ' + option.requirement + ' in Installed Equipment Mods'
      }));
    }
    body.append(section);
  }
  dialog.querySelector('[data-config-reset]').onclick = () => {
    for (const { option, control } of cards) {
      const draft = inputs.get(option.id);
      const source = PATCHER_SOURCES[option.requirement];
      draft.checked = control.defaultChecked;
      draft.disabled = !!source && !installed[source] && !draft.checked;
    }
  };
  dialog.querySelector('[data-config-save]').onclick = () => {
    const changes = cards.filter(({ option, control }) => control.checked !== inputs.get(option.id).checked);
    for (const { option, control } of changes) control.checked = inputs.get(option.id).checked;
    dialog.closeEditor();
    for (const { control } of changes) control.dispatchEvent(new Event('change', { bubbles: true }));
  };
  bindModelHelp(dialog);
  dialog.showModal();
}

function mountPatcherFlow() {
  const root = content.querySelector('[data-patcher-flow]');
  if (!root) return;
  root.querySelector('[data-patcher-scope]').append(root.querySelector('.player-pool-layout'));
  mountEquipmentRecipientControls(root);
  const refreshMods = () => {
    const usesAce = root.querySelector('#patcher-uses-ace').checked;
    const outfit = root.querySelector('[data-cutoff-fit-control]');
    const midLength = root.querySelector('[data-cutoff-mid-length-control]');
    if (outfit) outfit.hidden = usesAce;
    if (midLength) midLength.hidden = !usesAce;
    configurationEntries.get(root.querySelector('#cutoff-uniform-settings'))?.refresh();
    configurationEntries.get(root.querySelector('#unlocked-tattoo-field'))?.refresh();
    const tattooPool = root.querySelector('#unlocked-tattoo-pool');
    if (tattooPool) updateMultiSelectCount(tattooPool);
  };
  for (const id of Object.values(ToolkitInstalledEquipmentSources.formControls['equipment-patcher'])) {
    root.querySelector('#' + id).addEventListener('change', refreshMods);
  }
  refreshMods();
  const cards = [];
  const installed = installedEquipmentSources();
  for (const { options } of PATCHER_OPTION_GROUPS) for (const option of options) {
    const control = root.querySelector('#' + option.id);
    const old = control.closest('.toggle-card,.pass-row');
    const source = PATCHER_SOURCES[option.requirement];
    const row = ToolkitUI.choice(control, {
      ...option, requirement: source && !installed[source] ? 'Requires ' + option.requirement : ''
    });
    old.remove();
    row.dataset.displayOnly = '';
    control.hidden = true;
    const title = document.createElement('strong');
    title.textContent = option.title;
    row.querySelector('.ui-field-caption label').replaceWith(title);
    const help = row.querySelector('.model-help-button');
    if (help) row.append(help);
    row.insertAdjacentHTML('afterbegin', '<span class="patcher-selected-mark" aria-hidden="true">✓</span>');
    const card = document.createElement('div');
    card.className = 'configuration-stack';
    card.dataset.patcherSetting = option.id;
    card.append(row);
    const entry = option.field === 'helmet' ? root.querySelector('.helmet-settings-summary')
      : option.field ? configurationEntries.get(document.getElementById(option.field))?.entry : null;
    if (option.field && !entry) throw Error('Missing Patcher settings editor: ' + option.title);
    const button = entry?.querySelector('button');
    if (button) {
      const adjust = document.createElement('button');
      adjust.type = 'button';
      adjust.className = 'button secondary';
      adjust.textContent = 'Adjust';
      adjust.setAttribute('aria-label', 'Adjust ' + option.title);
      adjust.addEventListener('click', () => button.click());
      row.insertBefore(adjust, help);
    }
    root.querySelector('[data-patcher-settings]').append(card);
    cards.push({ option, control, card });
  }
  root.patcherCards = cards;
  root.querySelector('[data-choose-patcher-fixes]').onclick = () => openPatcherFixPicker(cards);
  root.addEventListener('change', refreshPatcherFlow);
  bindFocusedEquipmentReview();
  bindModelHelp(root);
  refreshPatcherFlow();
}

function refreshPatcherFlow() {
  const root = content.querySelector('[data-patcher-flow]');
  if (!root?.patcherCards) return;
  const count = root.patcherCards.filter(({ control, card }) => {
    if (!control.checked && card.contains(document.activeElement)) root.querySelector('[data-choose-patcher-fixes]').focus();
    card.hidden = !control.checked;
    return control.checked;
  }).length;
  const section = root.querySelector('[data-fix-section]');
  const choose = root.querySelector('[data-choose-patcher-fixes]');
  const preview = root.querySelector('#equipment-preview');
  const destination = count ? section.querySelector('header') : root.querySelector('.ui-flow-actions');
  const restoreFocus = document.activeElement === choose && choose.parentElement !== destination;
  if (choose.parentElement !== destination) destination.append(choose);
  choose.classList.toggle('secondary', count > 0);
  section.hidden = !count;
  preview.hidden = !count;
  if (restoreFocus) (count ? preview : choose).focus({preventScroll:true});
  const status = count ? `${count} ${count === 1 ? 'fix' : 'fixes'} selected` : 'Choose the fixes to preview.';
  const node = root.querySelector('#equipment-step-progress');
  if (node.textContent !== status) node.textContent = status;
  if (!root.querySelector('.tool-progress')) preview.disabled = count === 0;
}
