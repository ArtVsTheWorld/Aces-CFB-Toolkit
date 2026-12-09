let dnaEquipmentScope=null;
let playerDnaPreparation = 0;

async function offerEquipmentPlayerDna(result,savePath,page) {
  const scope=result.status==='completed'?result.dnaScope:null;
  if(!scope?.playerRows?.length||state.page!==page||state.activeSave?.path!==savePath||state.saveLoading)return;
  const count=scope.playerRows.length;
  const accepted=await appConfirm('Also run Player DNA?',
    `Preview new body types for the ${count.toLocaleString()} player${count===1?'':'s'} whose equipment changed. Animation Styles starts off.`,
    'Open Player DNA','Player DNA has its own Preview and Apply.');
  if(!accepted||state.page!==page||state.activeSave?.path!==savePath||state.saveLoading)return;
  dnaEquipmentScope={...scope,savePath,tool:page};
  state.prepared.delete('player-dna|'+savePath);
  state.genericPreviews.delete('player-dna');
  state.toolSettings.set('player-dna',{'dna-body':true,'dna-animations':false,'dna-replace-styles':false,
    'dna-protect-ea':scope.protectOriginalEaPlayers});
  navigate('player-dna');
}

function advanceDnaEquipmentFingerprint(result,savePath) {
  if(dnaEquipmentScope?.savePath===savePath&&result.equipmentFingerprint) {
    dnaEquipmentScope.fingerprint=result.equipmentFingerprint;
  }
  if (Number.isInteger(result.details?.animationMemoryCount)) updateAnimationMemory(savePath,result.details.animationMemoryCount);
}

function animationMemoryLabel(count) {
  return `${count.toLocaleString()} ${count === 1 ? 'player' : 'players'} remembered`;
}

function updateAnimationMemory(savePath,count) {
  const prepared = state.prepared.get('player-dna|'+savePath);
  if (prepared) prepared.animationMemoryCount = count;
  const label = content.querySelector('[data-animation-memory-count]');
  if (label) label.textContent = animationMemoryLabel(count);
  const button = content.querySelector('#dna-clear-animation-memory');
  if (button) button.disabled = count === 0;
}

async function clearDnaAnimationMemory(button,savePath) {
  const current = () => button.isConnected && state.page === 'player-dna' && state.activeSave?.path === savePath;
  if (!await appConfirm('Clear Animation Memory?',
      'Players remembered in this dynasty and its saved copies can be styled again. Their current animations and equipment memory stay saved.',
      'Clear Animation Memory') || !current()) return;
  button.disabled = true;
  try {
    const {remembered} = await window.cfbToolkit.clearAnimationMemory(savePath);
    if (!current()) return;
    state.genericPreviews.delete('player-dna');
    const apply = content.querySelector('#apply');
    if (apply) apply.disabled = true;
    updateAnimationMemory(savePath,remembered);
    toast('Animation Memory cleared for this dynasty.');
  } catch (error) {
    if (current()) { button.disabled = false; toast(readableError(error).message); }
  }
}

function playerDnaOptions() {
  const scope=dnaEquipmentScope?.savePath===state.activeSave?.path?dnaEquipmentScope:null;
  return {
    bodyTypes:document.getElementById('dna-body').checked,
    animationStyles:document.getElementById('dna-animations').checked,
    replaceExisting:document.getElementById('dna-replace-styles').checked,
    protectOriginalEaPlayers:document.getElementById('dna-protect-ea').checked,
    ...extraScope('dna'),
    ...(scope ? {playerRows:scope.playerRows,equipmentFingerprint:scope.fingerprint} : {})
  };
}

async function playerDnaPage(tool) {
  const request = ++playerDnaPreparation;
  if (!state.activeSave?.exists) {
    content.innerHTML = toolHeader(tool) + inputCard();
    bindCommon();
    return;
  }
  const active = state.activeSave, savePath = active.path;
  const current = () => request === playerDnaPreparation && state.page === tool.id && state.activeSave === active;
  const scope=dnaEquipmentScope?.savePath===savePath?dnaEquipmentScope:null;
  content.innerHTML = toolHeader(tool) + `<section class="card">${toolLoading('Reading active player rosters…')}</section>`;
  bindCommon();
  try {
    const key = `${tool.id}|${savePath}`;
    let prepared = state.prepared.get(key);
    if (!prepared) {
      prepared = await window.cfbToolkit.prepareTool({toolId:tool.id, savePath});
      if (!current()) return;
      state.prepared.set(key, prepared);
    }
    if (!current()) return;
    const toggle = (id, label, help, checked = false) => `
      <div class="toggle-card ui-option-row tool-tactile-choice">
        <input type="checkbox" id="${id}" ${checked ? 'checked' : ''}>
        <div class="ui-field-caption"><label for="${id}">${label}</label>${modelHelpButton(label, help)}</div>
      </div>`;
    const scopeFields = extendedPlayerMarkup('dna', prepared, {teams:true, positions:true, individual:!scope});
    const actions = toggle('dna-body','Body Types','Use height and weight to pick a build. The same measurements give every position the same chances. If the measurements suggest a much slimmer build, keep the current body type and flag the measurements for review.',true) +
      toggle('dna-animations','Animation Styles','Vary how players run, carry the ball, throw and line up. The game’s default styles are included. Changed styles use individual records so in-game edits stay with that player.') +
      `<div class="dna-animation-options" data-dna-existing hidden>${toggle('dna-replace-styles','Replace Existing Styles','Include existing styles for players outside Animation Memory. Run-style fit violations are corrected whenever Animation Styles is on.')}</div>`;
    const memory = Number.isInteger(prepared.animationMemoryCount) ? `<div class="tool-memory-row">
      <div><strong>Animation Memory ${modelHelpButton('Animation Memory','Player DNA remembers players reviewed in an applied animation run, even when they roll a default style. Clear this memory to include them in future rolls.')}</strong><span data-animation-memory-count>${animationMemoryLabel(prepared.animationMemoryCount)}</span></div>
      <button type="button" class="button secondary" id="dna-clear-animation-memory" ${prepared.animationMemoryCount===0?'disabled':''}>Clear Animation Memory</button></div>` : '';
    const protection = originalEaProtectionMarkup('dna-protect-ea') +
      (prepared.protectedRtgPlayers ? '<p class="notice" role="note">Your Road to Glory player is protected.</p>' : '');
    content.innerHTML = `${toolHeader(tool)}
      <div class="standard-config-workspace player-dna-workspace tool-ui ui-other-workspace">
        <section class="ui-setup-flow" data-other-tool-flow="player-dna">
          <div class="ui-flow-pages">
            ${ToolkitUI.section('Player Changes', '<div class="tool-choice-list">' + actions + '</div>')}
            ${ToolkitUI.section('Players to Update', (scope ? `<div class="notice configuration-entry"><div><strong>${scope.playerRows.length.toLocaleString()} players from ${scope.tool==='equipment-quickstart'?'Quickstart':'Randomizer'}</strong><p>Player filters can narrow this equipment scope.</p></div><button type="button" class="button secondary" id="dna-clear-equipment-scope">Clear Equipment Scope</button></div>` : '') + protection + scopeFields)}
            ${memory}
            <div class="ui-presets-bar"><div class="tool-command-bar actions ui-tool-commands"></div></div>
          </div>
          <footer class="ui-flow-actions actions"><span class="ui-flow-status" role="status">Choose body types, animation styles, or both.</span>
            <button type="button" class="button" id="preview">Preview Player Changes</button></footer>
        </section>
      </div>
      ${standardPreviewWorkspace('Player DNA Preview','Review new body types and animation styles by player.','apply')}`;
    condenseConfiguration(content.querySelector('.extra-player-scope'), {
      title: 'Player Filters', action: 'Choose Players',
      description: 'A player must match every filter you choose. Leave a filter empty to include all of its choices.',
      summary: () => [
        selectSummary('dna-teams', 'All Teams'),
        selectSummary('dna-positions', 'All Positions'),
        selectSummary('dna-classes', 'All Class Years'),
        selectSummary('dna-redshirt'),
        skinToneScopeSummary(document, 'dna'),
        scope ? 'Equipment Run Players' : selectSummary('dna-players', 'All Players')
      ].filter(Boolean).join(' · ')
    });
    bindCommon();
    restoreToolSettings();
    bindRun(tool.id);
    const refresh = () => {
      const animations = content.querySelector('#dna-animations').checked;
      content.querySelector('[data-dna-existing]').hidden = !animations;
      content.querySelector('#dna-replace-styles').disabled = !animations;
      const preview = content.querySelector('#preview');
      preview.disabled = !animations && !content.querySelector('#dna-body').checked;
      content.querySelector('.player-dna-workspace .ui-flow-status').textContent = preview.disabled
        ? 'Choose body types, animation styles, or both.'
        : 'Review proposed changes before applying them.';
    };
    content.querySelector('#dna-animations').addEventListener('change', refresh);
    content.querySelector('#dna-body').addEventListener('change', refresh);
    refresh();
    content.querySelector('#dna-clear-animation-memory')?.addEventListener('click',event=>void clearDnaAnimationMemory(event.currentTarget,savePath));
    document.getElementById('dna-clear-equipment-scope')?.addEventListener('click',()=>{
      dnaEquipmentScope=null;
      state.genericPreviews.delete(tool.id);
      render();
    });
    const cached = state.genericPreviews.get(tool.id);
    if (cached) {
      renderResult(document.querySelector('#run-output'), cached);
      document.getElementById('apply').disabled = !cached.planId || cached.details?.canApply === false;
      showStandardPreviewStage(true);
    }
  } catch (error) {
    if (current()) showError(readableError(error));
  }
}

function playerDnaResults(result) {
  const rows = previewChanges(result);
  const details = row => [
    ...row.changes.map(change => `<div><strong>${escapeHtml(change.label)}</strong> ${escapeHtml(change.before)} → ${escapeHtml(change.after)}</div>`),
    ...row.notices.map(notice => `<div class="muted">${escapeHtml(notice)}</div>`)
  ].join('');
  return `
    ${(result.details.warnings??[]).map(warning=>`<p class="notice warning" role="status">${escapeHtml(warning)}</p>`).join('')}
    <div class="review-toolbar"><input class="input" id="dna-result-filter" placeholder="Search player, team or style"></div>
    ${rows.length ? `<div class="preview-scroll"><table class="generic-result-table">
      <thead><tr><th>Player</th><th>Team</th><th>Position</th><th>Height / Weight</th><th>Changes</th></tr></thead>
      <tbody>${rows.map(row => `<tr>
        <td><strong>${escapeHtml(row.player)}</strong></td>
        <td>${escapeHtml(row.team)}</td><td>${escapeHtml(row.position)}</td>
        <td>${escapeHtml(row.height)} · ${escapeHtml(row.weight)}</td><td>${details(row)}</td>
      </tr>`).join('')}</tbody></table></div>` : '<div class="empty">No changes or notices for these filters.</div>'}`;
}
