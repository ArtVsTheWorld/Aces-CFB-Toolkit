/* Reuse the existing donor/filter editors and canonical controls. Selection
 * changes presentation only; generation and reviewed-plan safety stay intact. */
const RANDOMIZER_OPTIONS = Object.freeze([
  {id:'equipment-vanilla',title:'Base Game Equipment',origin:'vanilla',help:'Add standard gear to copied outfits. Configure which items can appear and how often.'},
  {id:'equipment-unlocked',title:'CFB27 Unlocked',origin:'unlocked',help:'Add gear from CFB27 Unlocked. Jamo sleeves are excluded until you enable them in Configure.'},
  {id:'equipment-ace',title:'Ace’s Equipment Additions',origin:'ace',help:'Add Ace accessories and clothing. This pool requires CFB27 Unlocked.'},
  {id:'equipment-specter',title:'Specter’s Helmets & Visors',origin:'specter',help:'Add compatible Specter helmets and visors. Configure their chances and eligible styles.'},
  {id:'equipment-no-drip',title:'No Drip Profile',field:'equipment-no-drip-chances',help:'Choose how often each position has decorative accessories removed.'}
]);

function randomizerWorkspaceMarkup({ scope, donor, rules }) {
  const body = ToolkitUI.section('Recipients', '<p class="ui-intro">Choose whose outfits can change.</p><div data-randomizer-scope></div>') +
    ToolkitUI.section('Donors', '<p class="ui-intro">Choose whose equipment to copy and how to mix it.</p><div data-randomizer-donor></div>') +
    `<details class="ui-section ui-config-review"><summary>Equipment Pools & Style</summary><div>
      <div class="ui-option-group" data-randomizer-options></div>
      <p class="notice warning" data-equipment-collisions role="status" hidden></p></div>
    </details>` +
    `<details class="ui-section ui-config-review"><summary>Player Memory</summary><div data-randomizer-memory></div></details>`;
  return focusedEquipmentMarkup({ name: 'randomizer', body, controls: scope + donor + rules, previewLabel: 'Preview Outfits' });
}

function bindFocusedEquipmentReview() {
  const edit = content.querySelector('#equipment-edit-settings');
  if (edit) edit.onclick = () => {
    showEquipmentPreviewWorkspace(false);
    content.querySelector('#equipment-preview')?.focus({ preventScroll: true });
  };
}

function mountRandomizerFlow() {
  const root = content.querySelector('[data-randomizer-flow]');
  if (!root) return;
  root.querySelector('[data-randomizer-scope]').append(root.querySelector('.player-pool-layout'));
  const prepared = state.prepared.get('freshman-equipment|' + state.activeSave?.path);
  const memory = root.querySelector('[data-randomizer-memory]');
  memory.innerHTML = equipmentMemoryMarkup('randomizer-clear-memory', prepared?.equipmentMemoryCount);
  const clear = root.querySelector('#randomizer-clear-memory');
  clear.onclick = () => clearDynastyEquipmentMemory(clear, () => {
    clear.disabled = true;
    memory.querySelector('[data-equipment-memory-count]').textContent = '0 players remembered';
  });
  const donor = configurationEntries.get(root.querySelector('.donor-settings-content'))?.entry;
  if (!donor) throw Error('Donor Settings editor is unavailable.');
  donor.querySelector('p')?.remove();
  root.querySelector('[data-randomizer-donor]').append(donor);
  mountEquipmentRecipientControls(root);
  const list = root.querySelector('[data-randomizer-options]');
  const installed = installedEquipmentSources();
  for (const option of RANDOMIZER_OPTIONS) {
    const control = root.querySelector('#' + option.id);
    const old = control.closest('.toggle-card');
    const row = ToolkitUI.choice(control, { ...option, help: option.origin ? "" : option.help });
    old.remove();
    list.append(row);
    const entry = option.origin ? root.querySelector(`[data-mod-pool-entry="${option.origin}"]`)
      : configurationEntries.get(root.querySelector('#' + option.field))?.entry;
    if (!entry) throw Error('Missing Randomizer editor: ' + option.title);
    entry.querySelector('button').setAttribute('aria-label', 'Configure ' + option.title);
    entry.classList.add('randomizer-inline-config');
    const actions = document.createElement('div');
    actions.className = 'randomizer-pool-actions';
    actions.append(entry);
    row.append(actions);
    if (option.origin && option.origin !== 'vanilla') row.querySelector('.ui-option-copy').insertAdjacentHTML('beforeend', equipmentInstallationStatusMarkup(installed[option.origin]));
  }
  bindAceModDependency(root.querySelector('#equipment-ace'), root.querySelector('#equipment-unlocked'));
  root.addEventListener('change', refreshRandomizerFlow);
  bindFocusedEquipmentReview();
  bindModelHelp(root);
  refreshRandomizerFlow();
}

function refreshRandomizerFlow() {
  const root = content.querySelector('[data-randomizer-flow]');
  if (!root) return;
  const enabled = id => root.querySelector('#' + id)?.checked === true;
  showEquipmentCollisionWarning(root.querySelector('[data-equipment-collisions]'), {
    unlocked: enabled('equipment-unlocked'), ace: enabled('equipment-ace'), specter: enabled('equipment-specter')
  });
  const count = RANDOMIZER_OPTIONS.filter(({ id }) => enabled(id)).length;
  const status = count ? `Donor equipment + ${count} ${count === 1 ? 'extra' : 'extras'}` : 'Donor equipment only';
  const node = root.querySelector('#equipment-step-progress');
  if (node.textContent !== status) node.textContent = status;
}
