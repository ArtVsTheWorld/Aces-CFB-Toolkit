/* Settings presentation only. Move original controls and bound editor launchers;
 * serializers, defaults, presets and reviewed plans remain owned by each tool. */
const otherToolSteps=new Map();
function otherToolNode(tag,className='',html=''){
  const node=document.createElement(tag);node.className=className;node.innerHTML=html;return node;
}
function restoreCondensedToolControl(element){
  const saved=configurationEntries.get(element);if(!saved)return element;
  saved.entry.before(element);saved.entry.remove();saved.source.remove();configurationEntries.delete(element);return element;
}
function toolEditorFor(element){return configurationEntries.get(element)?.entry;}
function toolFlowSection(title,help=''){
  return otherToolNode('section','ui-section',`<header class="ui-section-heading"><h2>${escapeHtml(title)}${help?' '+modelHelpButton(title,help):''}</h2></header><div class="tool-section-content"></div>`);
}
function toolFlowField(id,help=''){
  const control=document.getElementById(id),field=otherToolNode('div','tool-control-field');
  const label=content.querySelector(`label[for="${id}"]`);
  if(label){field.append(label);if(help&&!label.querySelector('.model-help-button'))label.insertAdjacentHTML('beforeend',' '+modelHelpButton(label.textContent,help));}
  field.append(control);return field;
}
function toolFlowChoice(id,title,help){
  const control=document.getElementById(id),old=control.closest('label,.toggle-card');
  const row=ToolkitUI.choice(control,{title,help});if(old.id)row.id=old.id;old.replaceWith(row);return row;
}
function toolModeChoices(grid){
  grid.classList.add('ui-mode-options');
  grid.querySelectorAll('.mode-card').forEach(label=>{
    const small=label.querySelector('small'),strong=label.querySelector('strong');
    if(small&&strong&&!label.querySelector('.model-help-button'))strong.insertAdjacentHTML('afterend',' '+modelHelpButton(strong.textContent,small.textContent));
  });return grid;
}
function labelToolEditor(entry, action, label) {
  const button = entry.querySelector('button');
  button.textContent = action;
  if (label) button.setAttribute('aria-label', label);
  return entry;
}
function toolDisclosure(title, ...fields) {
  const disclosure = otherToolNode('details', 'ui-config-review', `<summary>${escapeHtml(title)}</summary><div class="tool-disclosure-body"></div>`);
  disclosure.lastElementChild.append(...fields);
  return disclosure;
}
function condenseToolFields(fields,specification){
  const owner=otherToolNode('div','tool-editor-fields');fields.filter(Boolean).forEach(node=>owner.append(node));
  content.querySelector('[data-other-tool-bank]').append(owner);
  condenseConfiguration(owner,specification);return toolEditorFor(owner);
}
function createOtherToolFlow(workspace,{kind,previewId,twoPages=false,previewLabel='Preview Changes'}){
  const original=[...workspace.childNodes],bank=otherToolNode('div','ui-control-bank');bank.hidden=true;bank.dataset.otherToolBank='';original.forEach(node=>bank.append(node));
  const root=otherToolNode('section','ui-setup-flow');root.dataset.otherToolFlow=kind;
  root.innerHTML=`<div class="ui-presets-bar"><div class="tool-command-bar actions ui-tool-commands"></div></div>${twoPages?ToolkitUI.steps(['Choose Options','Configure']):''}<div class="ui-flow-pages"><div data-ui-page="0"></div>${twoPages?'<div data-ui-page="1" hidden></div>':''}</div><div class="ui-flow-run-status" role="status" aria-live="polite"></div>${ToolkitUI.actions({backId:'tool-step-back',nextId:'tool-step-next',previewId:'tool-flow-preview-placeholder',statusId:'tool-step-progress'})}`;
  workspace.classList.add('tool-ui','ui-other-workspace');workspace.append(root);root.append(bank);
  const preview=bank.querySelector('#'+previewId)??document.getElementById(previewId);
  root.querySelector('#tool-flow-preview-placeholder').replaceWith(preview);preview.textContent=previewLabel;preview.hidden=twoPages;
  root.flowPreview=preview;root.twoPages=twoPages;
  const commands=root.querySelector('.ui-tool-commands'),presets=bank.querySelector('.config-presets'),reset=bank.querySelector('#reset-tool-defaults');
  if(presets)root.querySelector('.ui-presets-bar').prepend(presets);if(reset)commands.append(reset);
  root.querySelectorAll('[data-ui-step]').forEach(button=>button.onclick=()=>showOtherToolStep(root,Number(button.dataset.uiStep),true));
  root.querySelector('#tool-step-next').onclick=()=>showOtherToolStep(root,1,true);
  root.querySelector('#tool-step-back').onclick=()=>showOtherToolStep(root,0,true);
  root.addEventListener('click',event=>{if(event.target.closest('#reset-tool-defaults'))otherToolSteps.delete(kind);},true);
  root.addEventListener('change',()=>refreshOtherToolFlow(root));
  return root;
}
function showOtherToolStep(root,index,focus=false){
  const step=root.twoPages&&index===1&&(!root.canConfigure||root.canConfigure())?1:0;
  captureToolSettings();otherToolSteps.set(root.dataset.otherToolFlow,step);ToolkitUI.showStep(root,step);
  root.querySelector('#tool-step-next').hidden=!root.twoPages||step!==0;root.querySelector('#tool-step-back').hidden=step===0;
  root.flowPreview.hidden=root.twoPages&&step===0;root.querySelector('.ui-flow-pages').scrollTop=0;refreshOtherToolFlow(root);
  if(focus){const heading=root.querySelector(`[data-ui-page="${step}"] h2`);if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}}
}
function finishOtherToolFlow(root,{canConfigure,status,refresh}={}){
  root.canConfigure=canConfigure;root.flowStatus=status;root.refreshFlow=refresh;
  // Some existing editors install hidden controls late. Restore their saved
  // values before step navigation captures the newly assembled form.
  restoreToolSettings();bindModelHelp(root);showOtherToolStep(root,otherToolSteps.get(root.dataset.otherToolFlow)??0);
}
function refreshOtherToolFlow(root){
  const ready=!root.canConfigure||root.canConfigure();root.querySelector('#tool-step-next').disabled=!ready;
  if(!ready&&root.querySelector('[data-ui-page="1"]:not([hidden])'))showOtherToolStep(root,0);
  const text=root.flowStatus?.()??'Preview is read-only. Review the results before Apply.',node=root.querySelector('.ui-flow-status');if(node.textContent!==text)node.textContent=text;
  root.refreshFlow?.();
}
function addToolSection(root,page,title,help,body){
  const section=toolFlowSection(title,help);if(body)section.lastElementChild.append(body);root.querySelector(`[data-ui-page="${page}"]`).append(section);return section.lastElementChild;
}

function operationalFields(...fields) {
  const grid=otherToolNode('div','tool-field-grid');
  grid.append(...fields);
  return grid;
}

function finishOperationalFlow(root, options) {
  root.querySelector('[data-ui-page="0"]').append(root.querySelector('.ui-presets-bar'));
  finishOtherToolFlow(root, options);
}

function mountJerseySettings(workspace) {
  const rules = document.getElementById('jersey-team-rules').closest('.toggle-grid');
  const mode = toolModeChoices(workspace.querySelector('.mode-choice-grid'));
  const skipped = toolEditorFor(document.getElementById('jersey-skipped').closest('[data-team-picker]'));
  const custom = document.getElementById('jersey-custom-open').closest('.configuration-entry');
  const root = createOtherToolFlow(workspace, { kind: 'jersey-renumber', previewId: 'jersey-preview', previewLabel: 'Preview Assignments' });
  addToolSection(root, 0, 'Numbering Style', '', mode);
  const protection = document.getElementById('jersey-protect-ea')
    ? document.getElementById('jersey-protect-ea').closest('.original-ea-protection')
    : otherToolNode('p', 'notice warning', 'No Duplicates can renumber original EA players. Use Player Locks to keep specific numbers.');
  const scope = addToolSection(root, 0, 'Teams & Protection', '', skipped);
  scope.append(protection);
  const advanced = otherToolNode('details', 'ui-config-review', '<summary>Numbering Rules & Player Locks</summary><div></div>');
  const choices = otherToolNode('div', 'ui-option-group');
  for (const [id, title, help] of [
    ['jersey-team-rules','Team-Specific Traditions','Use the team’s jersey traditions, including any custom rules you configure.'],
    ['jersey-retired','Protect Retired Numbers','Keep retired numbers out of the available pool.'],
    ['jersey-promotions','Jersey Promotions','Move eligible players into preferred numbers.']
  ]) choices.append(toolFlowChoice(id, title, help));
  const fill = document.getElementById('jersey-fill-low');
  if (fill) {
    choices.append(toolFlowChoice('jersey-fill-low','Fill Vacant Low Numbers','Fill remaining #0–10 openings while Jersey Promotions is on.'));
    const master = document.getElementById('jersey-promotions');
    const syncFill = () => { fill.disabled = !master.checked; };
    master.addEventListener('change',syncFill);
    syncFill();
  }
  document.getElementById('jersey-custom-open').textContent = 'Customize';
  advanced.lastElementChild.append(custom, choices);
  root.querySelector('[data-ui-page="0"]').append(advanced, root.querySelector('.ui-presets-bar'));
  rules.remove();
  finishOtherToolFlow(root, { status: () => state.jerseyMode === 'no-duplicates'
    ? 'No Duplicates · one number per player on each team'
    : 'Standard · realistic number sharing' });
}

function mountBoostSettings(workspace){
  const teams=toolEditorFor(document.getElementById('team-search').closest('[data-team-picker]'));
  const scope=document.getElementById('player-scope').closest('.ops-section-body');
  const extra=scope.querySelector('.extra-player-scope'),positions=document.getElementById('boost-positions').closest('[data-option-picker]');
  restoreCondensedToolControl(extra);
  restoreCondensedToolControl(positions);
  const condition=otherToolNode('div','tool-player-condition');
  condition.append(toolFlowField('player-scope'),document.getElementById('player-scope-help'));
  scope.prepend(condition);
  const overrides=document.getElementById('configure-boost-ranges').closest('.configuration-entry');
  const attributes=toolEditorFor(document.getElementById('boost-attributes').closest('[data-option-picker]'));
  const root=createOtherToolFlow(workspace,{kind:'team-boost',previewId:'preview',previewLabel:'Preview Rating Changes'});
  condenseConfiguration(scope,{
    title:'Player Filters',
    description:'Narrow the selected teams by player, position, class year, redshirt status or skin tone. Above and Below Average compare players with teammates at the same position.',
    summary:s=>[configurationLabel(s,'player-scope'),selectSummary('boost-positions','All Positions'),selectSummary('boost-classes','All Class Years'),selectSummary('boost-redshirt'),skinToneScopeSummary(s,'boost')].filter(Boolean).join(' · ')
  });
  labelToolEditor(teams, 'Choose Teams', 'Configure Teams');
  addToolSection(root, 0, 'Recipients', '', teams);
  const ratingType = toolFlowField('rating-mode', 'Choose a rating family, or select individual attributes.');
  const specific = labelToolEditor(attributes, 'Choose Attributes', 'Configure Specific Attributes');
  const minimum = toolFlowField('minimum', 'Use a negative number to lower ratings. The tool picks a value between your minimum and maximum.');
  const maximum = toolFlowField('maximum');
  const fields = operationalFields(ratingType, minimum, maximum);
  fields.classList.add('tool-boost-fields');
  const adjustment = addToolSection(root, 0, 'Rating Adjustments', '', fields);
  adjustment.append(specific);
  const filters = labelToolEditor(toolEditorFor(scope), 'Choose Filters', 'Configure Player Filters');
  labelToolEditor(overrides, 'Edit Ranges', 'Configure Position Adjustments');
  root.querySelector('[data-ui-page="0"]').append(toolDisclosure('Player Filters & Position Ranges', filters, overrides));
  const teamControl=document.getElementById('team-search');
  finishOperationalFlow(root,{
    status:()=>teamControl.selectedOptions.length?teamControl.selectedOptions.length+' selected team'+(teamControl.selectedOptions.length===1?'':'s'):'Choose at least one team to preview rating changes.',
    refresh:()=>{
      specific.hidden=document.getElementById('rating-mode').value!=='specific';
      if(!content.querySelector('#run-output .tool-progress'))root.flowPreview.disabled=!teamControl.selectedOptions.length;
    }
  });
}

function mountNilSettings(workspace){
  const modes=workspace.querySelector('.nil-flag-choices'),scope=workspace.querySelectorAll('.ops-section')[1].querySelector('.configuration-entry');
  modes.classList.remove('mode-choice-grid');
  modes.classList.add('tool-choice-list','tool-field-grid');
  for(const label of modes.querySelectorAll('.mode-card')){
    const input=label.querySelector('input'),allowed=input.value==='false';
    input.id='nil-editing-'+input.value;
    input.dataset.ephemeralSetting='';
    const row=ToolkitUI.choice(input,{
      title:allowed?'Allow In-Game Editing':'Restrict In-Game Editing',
      requirement:allowed?'NIL flag off':'NIL flag on'
    });
    row.classList.add('tool-tactile-choice');
    label.replaceWith(row);
  }
  const root=createOtherToolFlow(workspace,{kind:'nil-toggle',previewId:'direct-apply',previewLabel:'Apply NIL Changes'});
  addToolSection(root,0,'In-Game Editing','',modes);
  const scopeButton=scope.querySelector('button');
  scopeButton.textContent='Choose Players';
  scopeButton.setAttribute('aria-label','Configure Player Filters');
  addToolSection(root,0,'Players & Teams','',scope);
  finishOperationalFlow(root,{
    status:()=>['nil-teams','nil-players','nil-positions','nil-classes'].every(id=>!document.getElementById(id).selectedOptions.length)&&document.getElementById('nil-redshirts').value==='all'&&!skinToneScopeSummary(document,'nil')?'Empty filters include the entire active roster.':'Only matching players are included.'
  });
}

function mountDealbreakerSettings(workspace){
  const mix=toolEditorFor(workspace.querySelector('.distribution-grid').closest('.ops-section-body'));
  const protection=toolEditorFor(document.querySelector('#db-protection-source')??document.getElementById('db-protected-values').closest('[data-db-protection]'));
  const root=createOtherToolFlow(workspace,{kind:'dealbreaker-fixer',previewId:'db-preview',previewLabel:'Preview Dealbreakers'});
  const setup = addToolSection(root, 0, 'Assignments & Protections', 'Original EA roster players are automatically protected. The mix controls the starting odds for eligible players.', labelToolEditor(mix, 'Edit Mix', 'Configure Starting Dealbreaker Mix'));
  setup.append(labelToolEditor(protection, 'Edit Protections', 'Configure Protected Dealbreakers & Players'));
  const choices = otherToolNode('div', 'tool-choice-list');
  const restriction=toolFlowChoice('db-restrict-style','Limit Playing Style to HB, WR & TE','Other positions are eligible by default. Turn this on to restrict new Playing Style assignments.');
  const repair=otherToolNode('div','db-style-repair');
  repair.append(toolFlowChoice('db-fix-style','Fix Invalid Playing Style Assignments','Replace existing Playing Style assignments that fall outside your position limit.'));
  restriction.classList.add('tool-tactile-choice');
  repair.firstElementChild.classList.add('tool-tactile-choice');
  choices.append(restriction, repair);
  addToolSection(root,0,'Playing Style Eligibility','',choices);
  finishOperationalFlow(root,{refresh:()=>{repair.hidden=!document.getElementById('db-restrict-style').checked;}});
}
function mountCommentarySettings(workspace){
  const scope=document.getElementById('commentary-classes').closest('.extra-player-scope');restoreCondensedToolControl(scope);
  scope.append(document.getElementById('freshmen-only').closest('.toggle-card'));
  const root=createOtherToolFlow(workspace,{kind:'commentary-id',previewId:'analyze-commentary',previewLabel:'Analyze Matches'});
  condenseConfiguration(scope,{title:'Player Filters',description:'Players must match every filter you set. Leave a filter empty to include all of its choices.',summary:()=>affectedScopeSummary()});
  const filters = labelToolEditor(toolEditorFor(scope), 'Choose Players', 'Configure Player Filters');
  addToolSection(root, 0, 'Players & Teams', 'Original EA roster players stay protected.', filters);
  const choices = otherToolNode('div', 'tool-choice-list');
  for (const [id, title, help] of [
    ['phonetic', 'Suggest Similar-Sounding Last Names', 'Suggest spoken names that sound similar when an exact last name is unavailable. You must accept or reject each suggestion before Apply.'],
    ['first-name', 'Use First Name When Last Name Is Unavailable', 'Use an exact spoken first name if there is no last-name match.'],
    ['preserve-unmatched', 'Keep Existing IDs When No Match Is Found', 'Keep the player’s current commentary ID when the toolkit cannot find a match.']
  ]) {
    const choice = toolFlowChoice(id, title, help);
    choice.classList.add('tool-tactile-choice');
    choices.append(choice);
  }
  root.querySelector('[data-ui-page="0"]').append(toolDisclosure('Matching Rules', choices), root.querySelector('.ui-presets-bar'));
  root.querySelector('.ui-flow-run-status').append(document.getElementById('analysis-output'));
  finishOtherToolFlow(root, { status: () => 'Review every suggested sound-alike before applying changes.' });
}
function mountLongSnapSettings(workspace){
  const rules=workspace.querySelector('.rule-summary-grid'),root=createOtherToolFlow(workspace,{kind:'long-snap',previewId:'preview'});
  addToolSection(root,0,'Long Snap Ratings','Only tight ends, centers and guards outside these ranges receive rating changes. LS depth charts use the highest-rated eligible players on each team. Tackle ratings stay unchanged.',rules);
  root.querySelector('[data-ui-page="0"]').insertAdjacentHTML('beforeend','<p class="ui-intro">No settings are needed. Preview the corrections before applying them.</p>');finishOtherToolFlow(root);
}

function mountForceSettings(workspace){
  const season=workspace.querySelector(':scope>.eyebrow')?.textContent;
  workspace.classList.remove('card','section');
  const root=createOtherToolFlow(workspace,{kind:'automatic-force-win',previewId:'force-preview',previewLabel:'Preview Schedule'});
  const clear=document.getElementById('force-clear'),evaluate=document.getElementById('force-evaluate');
  const week=document.getElementById('force-week-field');
  const user=toolFlowChoice('force-user-only','User Schedule Only',document.getElementById('force-user-only-help').textContent);
  const skipped=toolEditorFor(document.getElementById('force-skipped').closest('[data-team-picker]'));
  const action=toolFlowField('force-action','Propose new assignments or clear existing force wins.');
  clear.classList.add('tool-control-field');
  const actionSection = addToolSection(root, 0, 'Schedule Action', '', operationalFields(action, clear));
  if (season) {
    const note = otherToolNode('p', 'muted tool-season-context');
    note.textContent = season;
    actionSection.prepend(note);
  }
  const scope=toolFlowField('force-scope','Choose the remaining regular season, the next playable week or one eligible week.');
  scope.append(week);
  const profile=toolFlowField('force-profile','Choose how the toolkit compares teams.');
  profile.append(document.getElementById('force-profile-description'));
  const custom=document.getElementById('custom-model-entry');
  const evaluateSection = addToolSection(root, 0, 'Schedule & Matchups', '', operationalFields(scope, profile));
  evaluateSection.classList.add('tool-force-fields');
  evaluateSection.append(custom, labelToolEditor(skipped, 'Choose Teams', 'Configure Teams to Skip'));
  const involvement = toolFlowField('force-involvement', 'Choose how often the tool steps in.');
  involvement.append(document.getElementById('force-involvement-description'));
  const fcs = toolFlowChoice('force-fcs', 'Force Every Eligible FCS Matchup', 'Assign the favorite in eligible FCS matchups. The same team and game protections apply.');
  const choices = otherToolNode('div', 'tool-choice-list');
  for (const choice of [user, fcs]) {
    choice.classList.add('tool-tactile-choice');
    choices.append(choice);
  }
  evaluateSection.append(toolDisclosure('More Matchup Options', involvement, choices));
  document.getElementById('force-clear-team').setAttribute('aria-label','Team whose assignments will be cleared');
  root.querySelector('.ui-flow-run-status').append(document.getElementById('force-review-status'));
  document.getElementById('force-review-workspace').hidden=true;
  finishOperationalFlow(root,{
    status:()=>document.getElementById('force-action').value==='clear'?'Preview lists the assignments that would be removed.':'Preview lists proposed assignments and the games left unchanged.',
    refresh:()=>{
      const clearing=document.getElementById('force-action').value==='clear';
      evaluateSection.parentElement.hidden=clearing;
      clear.hidden=!clearing;
      custom.hidden=document.getElementById('force-profile').value!=='custom';
    }
  });
  evaluate.hidden=true;
}
function mountRemainingToolFlow(){
  if(state.page==='commentary-id'&&state.commentaryReview&&document.getElementById('review-table')){mountCommentaryDecisionReview();return;}
  const ready={
    'jersey-renumber':['jersey-custom-json',mountJerseySettings],
    'team-boost':['boost-position-ranges',mountBoostSettings],
    'nil-toggle':['nil-target',mountNilSettings],
    'dealbreaker-fixer':['db-protected-values',mountDealbreakerSettings],
    'commentary-id':['commentary-classes',mountCommentarySettings],
    'long-snap':['preview',mountLongSnapSettings],
    'automatic-force-win':['force-user-only',mountForceSettings]
  }[state.page];if(!ready||!document.getElementById(ready[0]))return;
  let workspace=content.querySelector('.standard-config-workspace,#force-config-workspace');
  if(!workspace&&state.page==='commentary-id'&&!state.commentaryReview){workspace=otherToolNode('div','standard-config-workspace');const workbench=content.querySelector('.tool-workbench');if(!workbench)return;workbench.before(workspace);workspace.append(workbench);}
  if(!workspace)return;
  const mounted=workspace.querySelector('[data-other-tool-flow]');if(mounted){refreshOtherToolFlow(mounted);return;}
  if(state.page==='team-boost'&&!document.getElementById('boost-classes'))return;
  ready[1](workspace);
}
function mountCommentaryDecisionReview(){
  const workspace=content.querySelector('.standard-config-workspace');if(!workspace||workspace.hasAttribute('data-ui-tool-review'))return;
  const panel=workspace.querySelector(':scope>section'),review=state.commentaryReview;
  workspace.dataset.uiToolReview='';workspace.classList.add('tool-ui','ui-other-workspace');
  const frame=otherToolNode('section','ui-setup-flow'),scroll=otherToolNode('div','ui-flow-pages');
  const comparison = otherToolNode('section', 'tool-section-content commentary-decision-comparison');
  const toolbar=panel.querySelector('.review-toolbar'),filter=document.getElementById('review-filter'),filters=otherToolNode('div','tool-review-filter-row');
  filter.type='search';filter.placeholder='Search players, teams or spoken names';filter.setAttribute('aria-label','Search commentary matches');
  const search=otherToolNode('label','tool-review-search','Search');search.append(filter);toolbar.classList.add('tool-review-toolbar');
  const sort = toolbar.querySelector('[data-preview-sort]');
  const selects = [...toolbar.querySelectorAll('select:not([data-preview-sort])')];
  for (const [index, select] of selects.entries()) {
    const name = index === 0 ? 'Team' : 'Match Type';
    const label = otherToolNode('label', '', name);
    select.setAttribute('aria-label', name);
    label.append(select);
    filters.append(label);
  }
  if (sort) filters.append(sort.closest('label'));
  const unresolvedOnly = document.getElementById('commentary-unresolved-only');
  filters.append(unresolvedOnly.closest('label'));
  const reset = otherToolNode('button','button secondary','Reset Filters');
  reset.type = 'button';
  reset.dataset.resetCommentaryFilters = '';
  const filterDetails = toolDisclosure('Filters', filters);
  filterDetails.classList.add('focused-review-menu');
  filterDetails.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !filterDetails.open) return;
    event.stopPropagation();
    filterDetails.open = false;
    filterDetails.querySelector('summary').focus();
  });
  const syncReset = () => {
    const active = [unresolvedOnly.checked ? 'Needs a decision' : '', ...selects.map(select => select.value && select.selectedOptions[0]?.textContent), sort?.value ? sort.selectedOptions[0].textContent : ''].filter(Boolean);
    reset.disabled = !filter.value && !active.length;
    filterDetails.querySelector('summary').textContent = active.length ? `Filters · ${active.join(' · ')}` : 'Filters';
  };
  filter.addEventListener('input', syncReset);
  unresolvedOnly.addEventListener('change', syncReset);
  selects.forEach(select => select.addEventListener('change', syncReset));
  sort?.addEventListener('change', syncReset);
  reset.onclick = () => {
    review.filter = '';
    review.teamFilter = '';
    review.methodFilter = '';
    review.sort = '';
    review.unresolvedOnly = false;
    filter.value = '';
    unresolvedOnly.checked = false;
    selects.forEach(select => select.value = '');
    if (sort) sort.value = '';
    resetCommentaryReviewPage();
    syncReset();
  };
  filters.append(reset);
  syncReset();
  const bulk=otherToolNode('div','tool-review-decision-actions');bulk.append(...toolbar.childNodes);toolbar.append(search,filterDetails);
  for(const [id,label]of [['accept-all','Confirm All Suggestions'],['reject-all','Skip All Suggestions'],['reset-review','Reset Decisions']])bulk.querySelector('#'+id).textContent=label;
  const metrics=panel.querySelector('.metric-grid');metrics.classList.add('tool-review-metrics');
  metrics.children[2].querySelector('small').textContent='Suggestions to review';
  const guidance = otherToolNode('p', 'tool-review-guidance', 'Confirm or skip each suggestion. Exact matches are handled automatically.');
  const details = toolDisclosure('Match Details', guidance, metrics);
  const decisions = otherToolNode('div','commentary-review-shortcuts');
  decisions.append(bulk,panel.querySelector('.equipment-result-switch'));
  comparison.append(toolbar,decisions,document.getElementById('review-table'),details);
  scroll.append(comparison);
  frame.append(scroll);
  const actions = panel.querySelector('.actions');
  actions.className = 'ui-flow-actions actions';
  const status = otherToolNode('span','ui-flow-status');
  status.dataset.commentaryReviewStatus = '';
  status.setAttribute('role','status');
  document.getElementById('commentary-preview').textContent = 'Preview Changes';
  actions.append(status, document.getElementById('commentary-preview'));
  frame.append(actions);
  workspace.append(frame);
  panel.remove();
  bindModelHelp(workspace);
  syncCommentaryReviewPresentation();
}
function paginateMatchupModel(dialog){
  const host=dialog.querySelector('.configuration-body'),groups=[...host.querySelectorAll(':scope>.model-slider-section')];
  if(!groups.length)return;
  const pages=[{title:'Model & Limits',nodes:[host.querySelector('.model-preset-toolbar'),host.querySelector(':scope>p'),...groups.filter(node=>!node.matches('details'))].filter(Boolean)},{title:'Ratings & Matchups',nodes:[]},{title:'Coaches & Venue',nodes:[]},{title:'Decisions & Lines',nodes:[]}];
  for(const node of groups.filter(node=>node.matches('details'))){node.classList.add('tactile-disclosure');const title=node.querySelector('summary').textContent;pages[/coach|continuity|venue|home/i.test(title)?2:/ratings|personnel|position|unit|matchup blend/i.test(title)?1:3].nodes.push(node);}
  addConfigurationPages(dialog,host,pages);dialog.classList.add('tool-model-editor');
}
function syncCommentaryReviewPresentation(){
  const root=content.querySelector('[data-ui-tool-review]'),review=state.commentaryReview;if(!root||!review)return;
  const total=review.analysis.proposals.length,count=filteredCommentaryProposals().length;
  const visible = count.toLocaleString();
  const totalLabel = total.toLocaleString();
  root.querySelector('.equipment-result-switch>strong').textContent = `${count === total ? visible : `${visible} of ${totalLabel}`} proposed matches`;
  const pending = pendingCommentaryDecisions(review);
  const status = root.querySelector('[data-commentary-review-status]');
  status.textContent = pending ? `${pending} ${pending === 1 ? 'suggestion needs' : 'suggestions need'} a decision` : 'All suggestions reviewed';
  root.querySelector('#commentary-preview').disabled = pending > 0;
  root.querySelectorAll('[data-commentary-review-view]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.commentaryReviewView===(review.view??'comparison'))));
}
const refreshCommentaryRowsBeforeFlow=refreshCommentaryReviewRows;
refreshCommentaryReviewRows=()=>{refreshCommentaryRowsBeforeFlow();syncCommentaryReviewPresentation();};
scheduleRefinements();
