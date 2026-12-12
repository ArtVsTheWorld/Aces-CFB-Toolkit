/* Roster Generator shares the app's configuration, preview and preset controls. */
let rosterPreparationGeneration = 0;

async function rosterGeneratorPage(tool) {
  const generation = ++rosterPreparationGeneration;
  const save = state.activeSave;
  if (!save?.exists) {
    content.innerHTML = `${toolHeader(tool)}${inputCard()}`;
    bindCommon();
    return;
  }
  const key = `${tool.id}|${save.path}`;
  const fingerprint = save.fingerprint;
  const current = () => generation === rosterPreparationGeneration && state.page === tool.id && state.activeSave === save;
  content.innerHTML = `<section class="roster-setup"><header class="toolkit-task-heading"><h2>Create Fictional Rosters</h2><p>Choose teams, set their strength, then review the new players.</p></header>${toolLoading('Reading roster teams and positions…')}</section>`;
  try {
    let prepared = state.prepared.get(key);
    if (!prepared) prepared = await window.cfbToolkit.prepareTool({ toolId: tool.id, savePath: save.path });
    if (!current()) return;
    if (save.fingerprint !== fingerprint) return rosterGeneratorPage(tool);
    state.prepared.set(key, prepared);
    const playNow = prepared.fileKind === 'roster';
    const options = items => items.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join('');
    const caliberOptions = prepared.presets.map(preset => `<option value="${escapeHtml(preset.id)}" ${preset.id === 'building-blocks' ? 'selected' : ''}>${escapeHtml(preset.name)} · ${preset.targetMode === 'existing' ? 'Current team average' : displayRating(preset.targetAverage) + ' average OVR'}</option>`).join('');
    content.innerHTML = `<div class="standard-config-workspace roster-generator-workspace">
        <div class="roster-setup">
          <header class="toolkit-task-heading"><h2>Create Fictional Rosters</h2><p>Choose teams, set their strength, then review the new players.</p></header>
          <div class="roster-setup-controls">
          ${prepared.protectedRtgPlayers ? '<p class="notice roster-protected-note" role="note">Your Road to Glory player is protected.</p>' : ''}
          ${teamPicker('roster-teams', 'Teams to Regenerate', prepared.teams, 'Choose the teams whose players you want to replace.')}
          <fieldset id="roster-options">
            <legend class="roster-detail-owner">Shared Roster Settings</legend>
            <input type="hidden" id="roster-team-settings" value="{}">
            <input type="hidden" id="roster-team-bulk-settings" value="{}">
            <div id="roster-build-config" class="roster-setup-fields">
              <div><label for="roster-caliber">Roster Strength ${modelHelpButton('Roster Strength', 'Sets the average player overall. The team rating shown in the game uses a different calculation.')}</label><select id="roster-caliber">${caliberOptions}</select></div>
              <div><label for="roster-age">Player Age Mix</label><select id="roster-age">${options(prepared.agePresets)}</select></div>
            </div>
            <div id="roster-more-config" hidden>
              <p class="muted" data-roster-preset-description></p>
              <p class="muted" data-roster-age-description></p>
              <label for="roster-potential">Player Potential</label><select id="roster-potential">${options(prepared.potentialPresets)}</select><p class="muted" data-roster-potential-description></p>
              <label class="toggle-card" ${playNow ? 'hidden' : ''}><input type="checkbox" id="roster-reorder-depth" ${playNow ? '' : 'checked'}><span>Reorder Depth Chart<small>Rank the new roster by position and specialist skills. Existing depth-chart locks are preserved.</small></span></label>
            </div>
            <div id="roster-scheme-config" hidden><label for="roster-offense">Offensive Scheme</label><select id="roster-offense">${options(prepared.offensiveSchemes)}</select><p class="muted" data-roster-offense-description></p><label for="roster-defense">Defensive Scheme</label><select id="roster-defense">${options(prepared.defensiveSchemes)}</select><p class="muted" data-roster-defense-description></p><label for="roster-makeup">Roster Makeup</label><select id="roster-makeup"><option value="preserve">Keep Existing Position Counts</option><option value="scheme">Build to Scheme Needs</option></select><p class="batch-description" data-roster-requirements-description></p><div class="notice" data-roster-scheme-evidence></div></div>
            <div id="roster-strength-config" hidden>${rosterStrengthMarkup()}</div>
            <div id="roster-appearance-config" hidden>${rosterAppearanceMixMarkup()}<label for="roster-skin-tone">Base Skin-Tone Mix</label><select id="roster-skin-tone">${options(prepared.tonePresets)}</select><p class="muted" data-roster-tone-description></p>
              <div class="configuration-field" data-roster-shared-only><label for="roster-head-profile">Face Profile ${modelHelpButton('Face Profile','Choose the faces active in your game. This setting applies to every selected team.')}</label><select id="roster-head-profile" data-order="preserve"><option value="stock">Stock Faces</option><option value="revamp">Generic Face Revamp 1.4</option></select></div>
            </div>
            <section class="configuration-entry" id="roster-shared-settings"><div><strong>Shared Settings</strong><p data-roster-shared-summary></p></div><button type="button" class="button secondary" id="roster-customize">Edit Shared Settings</button></section>
            <section class="configuration-entry" id="roster-team-overrides" hidden><div><strong>Team Settings</strong><p data-roster-override-summary></p></div><button type="button" class="button secondary" id="roster-configure-teams">Edit Team Settings</button></section>
          </fieldset>
          <div class="ui-presets-bar"><div class="tool-command-bar actions ui-tool-commands"></div></div>
          </div>
          <div class="notice warning roster-consequence"><p>${playNow ? 'This replaces the selected teams’ players, including original EA players. Reorder depth charts in-game afterward.' : 'This replaces eligible players on the selected teams, including original EA players, and resets their season and career stats.'} ${modelHelpButton('Roster Generator Changes', playNow ? 'Uses supported ratings, appearance, class, development and equipment fields. Roster links stay intact. Play Now roster files have no season restriction.' : 'New players start healthy, with fictional backstories and broadcast identities. Hometowns favor local areas and recruiting pipelines. The tool assigns captains and jersey numbers and fixes dealbreakers. Long Snap stays at zero while that adjustment is paused. Review the results and reports for full details.')}</p></div>
          <footer class="roster-preview-actions actions"><span id="roster-team-required" role="status">Select at least one team to preview a roster.</span><button class="button" id="preview" disabled data-roster-team-gate="true">Preview Rosters</button></footer>
        </div>
      </div>${standardPreviewWorkspace('New Roster Review', 'Review the generated players. Apply writes this exact roster and creates a backup first.', 'apply', 'Back Up & Regenerate Rosters')}`;

    const picker = content.querySelector('[data-team-picker="roster-teams"]');
    condenseConfiguration(picker, {
      title: 'Teams to Regenerate',
      action: 'Choose Teams',
      description: 'Search and check the teams to regenerate.',
      summary: () => rosterTeamScopeSummary(prepared),
    });

    bindCommon();
    const saved = state.toolSettings.get(tool.id);
    if (saved) rosterMigrateTalentValues(saved, Array.isArray(saved['roster-teams']) ? saved['roster-teams'] : []);
    restoreToolSettings();
    if (playNow) document.getElementById('roster-reorder-depth').checked = false;
    document.getElementById('roster-customize').addEventListener('click', openRosterSharedConfiguration);
    document.getElementById('roster-configure-teams').addEventListener('click', openRosterTeamConfiguration);
    content.querySelector('.roster-setup').addEventListener('change', () => {
      if (playNow) document.getElementById('roster-reorder-depth').checked = false;
      syncRosterGeneratorDraft(content);
      captureToolSettings();
      queueMicrotask(syncRosterGeneratorAccess);
    });
    bindRun(tool.id);
    syncRosterGeneratorDraft(content);
    const cached = state.genericPreviews.get(tool.id);
    if (cached) {
      renderResult(document.getElementById('run-output'), cached);
      document.getElementById('apply').disabled = !cached.planId || cached.details.canApply === false;
      showStandardPreviewStage(true);
    }
  } catch (error) {
    if (!current()) return;
    content.innerHTML = `<section class="roster-setup"><header class="toolkit-task-heading"><h2>Roster Settings Could Not Be Loaded</h2></header><p class="notice warning" role="alert">${escapeHtml(readableError(error).message)}</p><div class="actions"><button type="button" class="button" data-roster-retry>Try Again</button></div></section>`;
    content.querySelector('[data-roster-retry]').addEventListener('click', () => rosterGeneratorPage(tool));
    bindCommon();
  }
}

function rosterTeamScopeSummary(prepared) {
  const names = selected('#roster-teams');
  if (!names.length) return 'Choose at least one team.';
  const count = prepared.teams.filter(team => names.includes(team.name)).reduce((total, team) => total + team.rosterSize, 0);
  const summary = names.slice(0, 3).join(', ') + (names.length > 3 ? ' +' + (names.length - 3) + ' more' : '');
  return `${summary} · ${names.length} ${names.length === 1 ? 'team' : 'teams'} · ${count.toLocaleString()} roster spots`;
}
function rosterGeneratorOptions() {
  let talentShares;try{talentShares=rosterReadTalent(content);}catch{talentShares={invalid:true};}
  const base={...rosterExtraFromRoot(content),teams:selected('#roster-teams'),preset:document.getElementById('roster-caliber').value,talentShares,talentMix:document.getElementById('roster-talent-mix').value,rosterAge:document.getElementById('roster-age').value,rosterPotential:document.getElementById('roster-potential').value,offensiveScheme:document.getElementById('roster-offense').value,defensiveScheme:document.getElementById('roster-defense').value,skinTonePreset:document.getElementById('roster-skin-tone').value,reorderDepthChart:document.getElementById('roster-reorder-depth').checked,rosterMakeup:document.getElementById('roster-makeup').value};
  const overrides = readRosterSettings('roster-team-settings');
  const shared = rosterConfigurationValues(content);
  const teams = new Map((rosterPrepared()?.teams ?? []).map(team => [team.name, team]));
  const teamConfigurations = Object.fromEntries(base.teams.filter(name => Object.hasOwn(overrides, name)).map(name => {
    const override = overrides[name];
    const values = { ...shared, ...override };
    // Bulk field edits inherit anything the user did not choose to change.
    if (!Object.hasOwn(override, 'roster-talent-shares') || !Object.hasOwn(override, 'roster-talent-mix')) {
      rosterRefreshTalentValues(values, rosterTeamPositionCounts(teams.get(name), values));
    }
    return [name, rosterValuesToOptions(values)];
  }));
  const headRecipeProfile=configurationRead(content,'roster-head-profile')?.value||'stock';
  return { ...base, headRecipeProfile, teamConfigurations };
}
function rosterTalentCounts(names,root=content) {
  const prepared=state.prepared.get(`roster-generator|${state.activeSave?.path}`),chosen=names??selected('#roster-teams'),teams=prepared?.teams.filter(team=>chosen.includes(team.name)),counts={};
  for(const team of teams??[])for(const [group,n]of Object.entries(rosterTeamPositionCounts(team,root)))counts[group]=(counts[group]??0)+n;
  return counts;
}
function rosterReadTalent(root){const control=configurationRead(root,'roster-talent-shares');return control?.value.trim()?JSON.parse(control.value):null;}
function rosterRefreshTalentValues(values,counts){
  const mix=values['roster-talent-mix']??values.batchSpending??(values['roster-talent-shares']?'custom':'balanced');values['roster-talent-mix']=mix;
  if(RosterTalent.spendingPresets.some(p=>p.id===mix)){values['roster-talent-shares']=JSON.stringify(RosterTalent.presetShares(counts,mix));values['roster-talent-counts']=JSON.stringify(RosterTalent.groups.map(g=>counts[g]??0));}
  return values;
}
function rosterMigrateTalentValues(values,names,isTeamOverride=false){
  delete values['roster-talent-locks'];
  rosterMigrateSchemes(values);
  if(values['roster-team-settings']){try{const overrides=JSON.parse(values['roster-team-settings']);for(const [name,v]of Object.entries(overrides))rosterMigrateTalentValues(v,[name],true);values['roster-team-settings']=JSON.stringify(overrides);}catch{values['roster-team-settings']='{}';}}
  if(values['roster-caliber']==='future'){values['roster-caliber']='fcs';values['roster-age']??='youth';}
  if(values['roster-caliber']==='seniors'){values['roster-caliber']='building-blocks';values['roster-age']??='seniors';}
  const legacy=Object.keys(values).filter(key=>key.startsWith('roster-strength-'));
  if(legacy.length&&!values['roster-talent-shares']){const strength=Object.fromEntries(legacy.map(key=>[key.slice('roster-strength-'.length).replace('K-P','K/P'),Number(values[key])||0]));if(Object.values(strength).some(Boolean))values['roster-talent-shares']=JSON.stringify(RosterTalent.fromLegacy(rosterTalentCounts(names),strength));}
  legacy.forEach(key=>delete values[key]);
  if (!isTeamOverride || values.batchSpending || Object.hasOwn(values, 'roster-talent-shares')) {
    values['roster-talent-mix'] ??= values.batchSpending || (values['roster-talent-shares'] ? 'custom' : 'balanced');
  }
  delete values.batchSpending;
  return values;
}
function syncRosterGeneratorAccess() {
  const teams=document.getElementById('roster-teams');if(state.page!=='roster-generator'||!teams)return;
  const ready=teams.selectedOptions.length>0,options=document.getElementById('roster-options'),notice=document.getElementById('roster-team-required'),preview=document.getElementById('preview');
  const overrides=document.getElementById('roster-team-overrides');if(overrides)overrides.hidden=!ready;
  if (options) options.disabled = !ready;
  const message = ready ? 'Preview builds a roster without writing the save.' : 'Select at least one team to preview a roster.';
  if (notice && notice.textContent !== message) notice.textContent = message;
  if(preview){if(!ready){preview.disabled=true;preview.dataset.rosterTeamGate='true';}else if(preview.dataset.rosterTeamGate){delete preview.dataset.rosterTeamGate;preview.disabled=false;}}
  if(!ready){state.genericPreviews.delete('roster-generator');const apply=document.getElementById('apply');if(apply)apply.disabled=true;}

}
function rosterStrengthMarkup(){
  const sections=[['Offense',[['QB','Quarterback'],['HB','Halfback'],['FB','Fullback'],['WR','Wide Receiver'],['TE','Tight End'],['OL','Offensive Line']]],['Defense',[['EDGE','Edge Rusher'],['DT','Defensive Tackle'],['LB','Linebacker'],['CB','Cornerback'],['SS','Strong Safety'],['FS','Free Safety']]],['Specialists',[['K/P','Kicker / Punter']]]];
  const help=(label,text)=>modelHelpButton(label,text);
  return `<input type="hidden" id="roster-talent-mix" value="balanced"><input type="hidden" id="roster-talent-counts" value=""><input type="hidden" id="roster-talent-shares" value=""><div class="roster-spending-presets"><label>Starting Mix<select data-roster-spending-preset><option value="" disabled>Custom Mix</option>${RosterTalent.spendingPresets.map(p=>`<option value="${p.id}">${p.name}</option>`).join('')}</select></label></div><div class="roster-strength-toolbar"><span>Move talent between groups without changing your roster’s average OVR. ${help('Talent Shares','Decide where the team puts its talent. A bigger share makes that position group stronger. A group with more players needs more of the budget. All shares must add up to 100%; lowering one leaves more for the others. Specialists always keep a minimum share.')}</span><div class="roster-strength-toolbar-actions"><button type="button" class="button secondary" data-roster-randomize>Randomize</button><button type="button" class="button secondary" data-roster-normalize>Normalize to 100%</button></div></div><p class="notice" data-roster-estimate-note hidden></p><p class="notice" data-roster-custom-counts-note hidden role="status">Position counts changed. Your custom percentages are unchanged; estimated OVRs now reflect the new number of players in each group.</p>
    ${rosterDistributionMarkup()}<section class="roster-talent-budget" data-roster-budget aria-label="Talent budget"><div><strong>Talent Budget</strong><span data-roster-talent-status role="status" aria-live="polite"></span></div><progress max="100" value="100" data-roster-budget-progress aria-label="Allocated talent budget"></progress><strong data-roster-talent-total>100% / 100%</strong></section>
    <div class="preview-scroll roster-talent-table-scroll" tabindex="0" role="region" aria-label="Position talent shares"><table class="roster-strength-table"><colgroup><col class="roster-position-column"><col class="roster-slider-column"><col class="roster-percent-column"><col class="roster-ovr-column"></colgroup><thead><tr><th scope="col">Position</th><th scope="col" colspan="2">Talent Share</th><th scope="col">Est. Avg OVR ${help('Estimated Average OVR','About how strong the average player in this group should be. Individual players will vary. This is not the team rating shown by the game. Finish a 100% talent mix for the final estimate.')}</th></tr></thead>${sections.map(([section,groups])=>`<tbody><tr class="roster-strength-section"><th scope="rowgroup" colspan="4">${section}</th></tr>${groups.map(([group,label])=>`<tr class="roster-strength-row"><th scope="row"><span class="roster-position-badge" data-unit="${section.toLowerCase()}">${group}</span><span class="roster-position-name">${label}</span></th><td><input type="range" min="0" max="100" step="1" value="0" data-roster-talent="${group}" aria-label="${group} share of talent budget"></td><td><div class="roster-share-stepper"><button type="button" data-roster-step="${group}" data-step="-1" aria-label="Decrease ${group} talent share">−</button><div><input type="number" min="0" max="100" step="1" value="0" data-roster-talent-number="${group}" aria-label="${group} talent share percentage"><span aria-hidden="true">%</span></div><button type="button" data-roster-step="${group}" data-step="1" aria-label="Increase ${group} talent share">+</button></div></td><td><strong data-roster-target="${group}">—</strong></td></tr>`).join('')}</tbody>`).join('')}</table></div>`;
}
function rosterCaliberAverage(root,prepared){
  const caliber=configurationRead(root,'roster-caliber')??document.getElementById('roster-caliber'),preset=prepared?.presets.find(p=>p.id===caliber?.value);
  if(preset?.targetMode!=='existing')return preset?.targetAverage??69;
  const names=root.dataset.rosterTeam?[root.dataset.rosterTeam]:selected('#roster-teams'),teams=(prepared?.teams??[]).filter(team=>names.includes(team.name)&&Number.isFinite(team.averageOverall)&&team.rosterSize>0),players=teams.reduce((sum,team)=>sum+team.rosterSize,0);
  return players?teams.reduce((sum,team)=>sum+team.averageOverall*team.rosterSize,0)/players:NaN;
}
const rosterTalentBound=new WeakSet();
function syncRosterTalent(root){
  const control=configurationRead(root,'roster-talent-shares');if(!control)return;
  const note=root.querySelector('[data-roster-estimate-note]');if(note){const makeup=configurationRead(root,'roster-makeup')??document.getElementById('roster-makeup'),offense=configurationRead(root,'roster-offense')??document.getElementById('roster-offense'),defense=configurationRead(root,'roster-defense')??document.getElementById('roster-defense');note.hidden=makeup?.value!=='scheme'||![offense?.value,defense?.value].includes('shuffle');note.textContent='Random schemes are resolved in Preview. These position estimates use the current roster until then.';}
  const counts=rosterTalentCounts(root.dataset.rosterTeam?[root.dataset.rosterTeam]:undefined,root),defaults=RosterTalent.baseline(counts);
  const mode=configurationRead(root,'roster-talent-mix'),reference=configurationRead(root,'roster-talent-counts'),signature=JSON.stringify(RosterTalent.groups.map(g=>counts[g]??0));
  if(!mode.value)mode.value=control.value?'custom':'balanced';
  const named=RosterTalent.spendingPresets.some(p=>p.id===mode.value);
  let shares;try{shares=named?RosterTalent.presetShares(counts,mode.value):rosterReadTalent(root)??defaults;}catch{return;}
  if(named){if(mode.value!=='balanced'||control.value)control.value=JSON.stringify(shares);reference.value=signature;}
  else if(!reference.value)reference.value=signature;
  const customNote=root.querySelector('[data-roster-custom-counts-note]');if(customNote)customNote.hidden=named||reference.value===signature;
  const editable=!root.dataset.rosterTeam||root.closest('dialog')?.querySelector('[data-roster-custom]')?.checked;
  const commit=(next,mix='custom')=>{mode.value=mix;const liveCounts=rosterTalentCounts(root.dataset.rosterTeam?[root.dataset.rosterTeam]:undefined,root);reference.value=JSON.stringify(RosterTalent.groups.map(g=>liveCounts[g]??0));control.value=JSON.stringify(next);control.dispatchEvent(new Event('input',{bubbles:true}));syncRosterTalent(root);};
  root.querySelectorAll('[data-roster-talent],[data-roster-talent-number]').forEach(input=>{
    const group=input.dataset.rosterTalent??input.dataset.rosterTalentNumber,value=shares[group]??0;
    input.min=RosterTalent.minimumShare(group,counts);input.value=value;input.disabled=!editable||!(counts[group]>0);input.title=`Default ${defaults[group]}% · ${counts[group]??0} players${group==='K/P'?' · Specialist minimum is protected':''}`;input.setAttribute('aria-valuetext',`${value}% of talent budget`);
    if(!rosterTalentBound.has(input)){rosterTalentBound.add(input);input.addEventListener('input',()=>{const liveCounts=rosterTalentCounts(root.dataset.rosterTeam?[root.dataset.rosterTeam]:undefined,root),current=rosterReadTalent(root)??RosterTalent.baseline(liveCounts);commit(RosterTalent.editShare(current,group,Number(input.value),liveCounts));});}
  });
  root.querySelectorAll('[data-roster-step]').forEach(button=>{
    const group=button.dataset.rosterStep,value=shares[group]??0,step=Number(button.dataset.step);
    button.disabled=!editable||!(counts[group]>0)||(step<0?value<=RosterTalent.minimumShare(group,counts):value>=100);
    if(!rosterTalentBound.has(button)){rosterTalentBound.add(button);button.addEventListener('click',()=>{const liveCounts=rosterTalentCounts(root.dataset.rosterTeam?[root.dataset.rosterTeam]:undefined,root),current=rosterReadTalent(root)??RosterTalent.baseline(liveCounts);commit(RosterTalent.editShare(current,group,(current[group]??0)+step,liveCounts));});}
  });
  const normalize=root.querySelector('[data-roster-normalize]');if(normalize){normalize.disabled=!editable||!Object.values(counts).some(n=>n>0);if(!rosterTalentBound.has(normalize)){rosterTalentBound.add(normalize);normalize.addEventListener('click',()=>{const liveCounts=rosterTalentCounts(root.dataset.rosterTeam?[root.dataset.rosterTeam]:undefined,root);commit(RosterTalent.resolvedShares(liveCounts,rosterReadTalent(root)));});}}
  const spending=root.querySelector('[data-roster-spending-preset]');if(spending){spending.value=named?mode.value:'';spending.disabled=!editable||!Object.values(counts).some(n=>n>0);if(!rosterTalentBound.has(spending)){rosterTalentBound.add(spending);const applyMix=()=>{if(!spending.value)return;const next=RosterTalent.presetShares(rosterTalentCounts(root.dataset.rosterTeam?[root.dataset.rosterTeam]:undefined,root),spending.value);if(mode.value!==spending.value||control.value!==JSON.stringify(next))commit(next,spending.value);};spending.addEventListener('input',applyMix);spending.addEventListener('change',applyMix);}}
  const randomize=root.querySelector('[data-roster-randomize]');if(randomize){randomize.disabled=!editable||!Object.values(counts).some(n=>n>0);if(!rosterTalentBound.has(randomize)){rosterTalentBound.add(randomize);randomize.addEventListener('click',()=>commit(RosterTalent.randomShares(rosterTalentCounts(root.dataset.rosterTeam?[root.dataset.rosterTeam]:undefined,root))));}}
  const dialog=root.closest('dialog');if(dialog&&!dialog.dataset.rosterHelpBound&&root.querySelector('[data-model-help]')){dialog.dataset.rosterHelpBound='true';bindModelHelp(dialog);}
  const caliber=configurationRead(root,'roster-caliber')??document.getElementById('roster-caliber'),prepared=state.prepared.get(`roster-generator|${state.activeSave?.path}`),average=rosterCaliberAverage(root,prepared),targets=Number.isFinite(average)?RosterTalent.targets(counts,average,shares):{};
  if(note&&caliber?.value==='match-existing'){const prefix=note.hidden?'':note.textContent+' ';const names=root.dataset.rosterTeam?[root.dataset.rosterTeam]:selected('#roster-teams');note.hidden=false;note.textContent=prefix+(names.length>1?'Each team keeps its own current average OVR. These estimates combine the selected teams; Preview shows each team’s target.':Number.isFinite(average)?'Target: '+displayRating(average,{digits:1})+' average player OVR, matching the current roster.':'Select a team to see its current average OVR.');}
  root.querySelectorAll('[data-roster-target]').forEach(label=>{const target=targets[label.dataset.rosterTarget];label.textContent=displayRating(target,{digits:1});label.title=target===undefined?'No players in this group':displayRating(target,{digits:1})+' target average OVR';});
  const allocated=Object.values(shares).reduce((a,b)=>a+b,0),total=root.querySelector('[data-roster-talent-total]'),status=root.querySelector('[data-roster-talent-status]');
  if(total){total.textContent=allocated+'% / 100%';total.className=allocated===100?'rating-increase':'rating-decrease';}
  const budget=root.querySelector('[data-roster-budget]'),progress=root.querySelector('[data-roster-budget-progress]');if(budget)budget.classList.toggle('is-invalid',allocated!==100);if(progress)progress.value=Math.min(100,allocated);
  if(status)status.textContent=allocated===100?'100% allocated — ready to save.':allocated<100?`Allocate ${100-allocated}% more to reach 100%.`:`Remove ${allocated-100}% to reach 100%.`;
}
function syncRosterGeneratorDraft(root) {
  syncRosterExtras(root);
  const prepared=state.prepared.get(`roster-generator|${state.activeSave?.path}`);
  const caliber=configurationRead(root,'roster-caliber'),description=root.querySelector('[data-roster-preset-description]');
  if(caliber&&description)description.textContent=prepared?.presets.find(preset=>preset.id===caliber.value)?.description??'';
  const tone=configurationRead(root,'roster-skin-tone'),toneDescription=root.querySelector('[data-roster-tone-description]');
  if(tone&&toneDescription)toneDescription.textContent=prepared?.tonePresets.find(preset=>preset.id===tone.value)?.description??'';
  for(const [id,descriptionKey,items] of [['roster-age','roster-age',prepared?.agePresets],['roster-potential','roster-potential',prepared?.potentialPresets],['roster-offense','roster-offense',prepared?.offensiveSchemes],['roster-defense','roster-defense',prepared?.defensiveSchemes]]){const control=configurationRead(root,id),description=root.querySelector(`[data-${descriptionKey}-description]`);if(control&&description)description.textContent=items?.find(item=>item.id===control.value)?.description??'';}
  syncRosterSchemeDraft(root);
  syncRosterTalent(root);
  if (root === content) {
    syncRosterGeneratorAccess();
    const overrides = readRosterSettings('roster-team-settings');
    const custom = selected('#roster-teams').filter(name => Object.hasOwn(overrides, name));
    const overrideSummary = content.querySelector('[data-roster-override-summary]');
    if (overrideSummary) overrideSummary.textContent = custom.length
      ? custom.length + (custom.length === 1 ? ' team has' : ' teams have') + ' custom settings.'
      : 'All selected teams use Shared Settings.';
    const sharedSummary = content.querySelector('[data-roster-shared-summary]');
    if (sharedSummary) {
      const mix = document.getElementById('roster-talent-mix').value;
      const talent = mix === 'custom' ? 'Custom talent mix' : RosterTalent.spendingPresets.find(preset => preset.id === mix)?.name;
      const appearance = document.getElementById('roster-appearance-mix').value === 'standard'
        ? configurationLabel(content, 'roster-skin-tone')
        : configurationLabel(content, 'roster-appearance-mix') + ' · ' + document.getElementById('roster-appearance-percent').value + '%';
      const offense = configurationLabel(content, 'roster-offense'), defense = configurationLabel(content, 'roster-defense');
      const schemes = document.getElementById('roster-offense').value === 'auto' && document.getElementById('roster-defense').value === 'auto'
        ? 'Keep team schemes' : [offense, defense].filter(Boolean).join(' / ');
      const faceProfile = configurationRead(content,'roster-head-profile')?.value === 'revamp' ? 'Generic Face Revamp 1.4' : '';
      sharedSummary.textContent = [talent, appearance, schemes, faceProfile].filter(Boolean).join(' · ');
    }
  }
}
function rosterPositionReview(row) {
  const original=row.before?.Position??row.originalPosition,current=row.fields?.Position??row.position;
  const previous=typeof original==='string'?localizedPosition(original):'',generated=typeof current==='string'?localizedPosition(current):'';
  return {previous,generated,changed:Boolean(previous&&generated&&previous!==generated)};
}
function rosterPositionBadge(row) {
  const position=rosterPositionReview(row);
  return position.changed?`<span class="roster-position-change" data-roster-position-change role="img" tabindex="0" title="Position changed: ${escapeHtml(position.previous)} → ${escapeHtml(position.generated)}" aria-label="Position changed: ${escapeHtml(position.previous)} → ${escapeHtml(position.generated)}">*</span>`:'';
}
function rosterGeneratorResults(result) {
  const rows = previewChanges(result), view = state.genericResultViews.get('roster-generator') ?? 'cards';
  const pretty = value => String(value ?? '').replace(/^College_/, '').replaceAll('_', ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
  const fact = (label, value) => `<div><dt>${escapeHtml(label)}</dt><dd><strong>${escapeHtml(pretty(value))}</strong></dd></div>`;
  const cards = rows.map(row => {
    const before=row.before, after=row.fields;
    return `<article class="roster-player-card"><header><img data-team-logo src="${forceLogoUrl(row.team)}" alt=""><div><strong>#${after.JerseyNum} ${escapeHtml(row.player)}${rosterPositionBadge(row)}</strong><span>${escapeHtml(row.team)} · ${escapeHtml(row.position)} · ${after.RedshirtStatus==='Previous'?'RS ':''}${escapeHtml(after.SchoolYear)}</span></div><div class="roster-overall">${escapeHtml(displayRating(after.OverallRating))}<small>Player OVR</small></div></header><p class="muted">Replaces #${before.JerseyNum} ${escapeHtml(row.oldPlayer)}${rosterPositionReview(row).previous?` · ${escapeHtml(rosterPositionReview(row).previous)}`:''}</p><dl>${fact('Archetype',after.PlayerType)}${fact('Development',after.TraitDevelopment)}${fact('Height / Weight',row.measurements?row.measurements.after.height+' · '+row.measurements.after.weight:'—')}${fact('Hometown',after.PLYR_HOME_TOWN+', '+pretty(after.PLYR_HOME_STATE))}${fact('Athletic Profile',row.provenance.athleticName??'Balanced')}${fact('Captain',after.PLYR_ISCAPTAIN?'Team Captain':'No')}${result.details.fileKind==='roster'?'':fact('NIL Cost',after.CurrentNILCompensation??0)}</dl>${row.brother?`<p class="roster-family">Brother of ${escapeHtml(row.brother)}</p>`:''}<div class="roster-key-ratings">${(row.highlights??[]).map(rating=>`<div><span>${escapeHtml(rating.label)}</span><strong>${escapeHtml(displayRating(rating.value))}</strong></div>`).join('')}</div>${row.backstory?`<section class="roster-backstory"><h3>${escapeHtml(row.backstory.title)}</h3><p>${escapeHtml(row.backstory.text)}</p></section>`:''}<details class="tactile-disclosure" data-roster-details="fields" data-roster-row="${row.row}"><summary>All Ratings & Player Details<span class="roster-detail-owner"> for ${escapeHtml(row.player)}</span></summary><div data-roster-detail-body></div></details><details class="tactile-disclosure" data-roster-details="equipment" data-roster-row="${row.row}"><summary>Equipment & Generation Details<span class="roster-detail-owner"> for ${escapeHtml(row.player)}</span></summary><div data-roster-detail-body></div></details></article>`;
  }).join('');
  const depth=rosterDepthReview(result);
  const table = `<div class="preview-scroll"><table><thead><tr><th>Team</th><th>Position</th><th>Original Player</th><th>Generated Player</th><th>Class</th><th>Archetype</th><th>Athleticism</th><th>Backstory</th><th>Development</th><th>Size</th><th>OVR</th></tr></thead><tbody>${rows.map(row => `<tr><td>${escapeHtml(row.team)}</td><td>${escapeHtml(row.position)}</td><td>#${row.before.JerseyNum} ${escapeHtml(row.oldPlayer)}</td><td>#${row.fields.JerseyNum} ${escapeHtml(row.player)}${rosterPositionBadge(row)}</td><td>${row.fields.RedshirtStatus === 'Previous' ? 'RS ' : ''}${escapeHtml(row.classYear)}</td><td>${escapeHtml(pretty(row.fields.PlayerType))}</td><td>${escapeHtml(row.provenance.athleticName??'Balanced')}</td><td class="roster-backstory-cell">${row.backstory?`<strong>${escapeHtml(row.backstory.title)}</strong><p>${escapeHtml(row.backstory.text)}</p>`:'—'}</td><td>${escapeHtml(pretty(row.fields.TraitDevelopment))}</td><td>${escapeHtml(row.measurements?.after.height??'—')}<br>${escapeHtml(row.measurements?.after.weight??'—')}</td><td>${escapeHtml(displayRating(row.overall))}</td></tr>`).join('')}</tbody></table></div>`;
  return `${depth}<div class="review-toolbar"><input class="input" id="roster-result-filter" placeholder="Search original or generated names, equipment, or attributes…"></div><div class="equipment-result-switch"><strong>${result.details.totalSearchMatches ?? result.details.totalPreviewRows} generated players</strong><div class="view-toggle" role="group" aria-label="Roster review view"><button data-generic-view="cards" class="${view === 'cards' ? 'active' : ''}">Cards</button><button data-generic-view="table" class="${view === 'table' ? 'active' : ''}">Table</button></div></div><div class="generic-player-card-list roster-player-grid" ${view === 'cards' ? '' : 'hidden'}>${cards || '<div class="empty">No players match these filters.</div>'}</div><div class="generic-player-table-view" ${view === 'table' ? '' : 'hidden'}>${table}</div>`;
}
function bindRosterGeneratorDetails(root,result) {
  const rows=new Map(previewChanges(result).map(row=>[String(row.row),row]));
  const pretty=value=>String(value??'').replace(/^College_/,'').replaceAll('_',' ').replace(/([a-z])([A-Z])/g,'$1 $2');
  root.querySelectorAll('[data-roster-details]').forEach(details=>details.addEventListener('toggle',()=>{
    if(!details.open||details.dataset.loaded)return;
    const row=rows.get(details.dataset.rosterRow);if(!row)return;
    const body=details.querySelector('[data-roster-detail-body]');
    if(details.dataset.rosterDetails==='fields')body.innerHTML=`<dl class="roster-field-changes">${Object.entries(row.fields).filter(([field])=>!['FirstName','LastName','PLYR_ASSETNAME'].includes(field)&&(!row.persistedFields||row.persistedFields.includes(field))).map(([field,value])=>`<div><dt>${escapeHtml(({PLYR_CONSECYEARSWITHTEAM:'Years with Team',PLYR_HANDEDNESS:'Handedness',PLYR_HOME_TOWN:'Hometown',PLYR_HOME_STATE:'Home State',PLYR_ISCAPTAIN:'Team Captain',PLYR_COMMENT:'Surname Commentary ID',PresentationId:'Broadcast Identity ID',HomePipeline:'Home Pipeline',CaptainsPatch:'Captain Patch',IdealRecruitingPitch:'Ideal Recruiting Pitch'})[field]??pretty(field))}</dt><dd><strong>${escapeHtml(field==='Height'?row.measurements?.after.height??pretty(value):field==='Weight'?row.measurements?.after.weight??pretty(value):pretty(displayRatingField(field,value)))}</strong></dd></div>`).join('')}</dl><p class="muted">${escapeHtml(row.provenance.calibration?`Ratings adjusted to fit the selected roster strength.`:'Uses a complete player profile from the example rosters.')}</p>`;
    else body.innerHTML=`<ul>${row.equipment.map(item=>`<li><strong>${escapeHtml(pretty(item.slot))}:</strong> ${escapeHtml(item.name)}</li>`).join('')}</ul><p class="muted">${escapeHtml(row.fallbacks.join(' ')||(row.appearanceAudit.randomizer?'Equipment Randomizer · Active save · Top 20 donors per position.':'Uses equipment and appearance from a player at the same position.'))}</p>${row.provenance.athleticSelection?'<p class="muted">Physical ratings come from a complete observed player package matched to this position and target strength.</p>':''}<small>Football: ${escapeHtml(row.provenance.football)} · Appearance: ${escapeHtml(row.provenance.appearance)} · Style: ${escapeHtml(row.provenance.style)}</small>`;
    details.dataset.loaded='true';
  }));
}
