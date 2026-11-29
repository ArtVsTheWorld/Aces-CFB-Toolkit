let dnaEquipmentScope=null;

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
}

function playerDnaOptions() {
  const scope=dnaEquipmentScope?.savePath===state.activeSave?.path?dnaEquipmentScope:null;
  return {
    bodyTypes:document.getElementById('dna-body').checked,
    animationStyles:document.getElementById('dna-animations').checked,
    replaceExisting:document.getElementById('dna-replace-styles').checked,
    protectOriginalEaPlayers:document.getElementById('dna-protect-ea').checked,
    teams:selected('#dna-teams'),
    playerRows:scope?.playerRows??selected('#dna-players'),
    ...(scope?{equipmentFingerprint:scope.fingerprint}:{}),
    positions:selected('#dna-positions'),
    skinToneGroups:selected('#dna-skin-tone-groups')
  };
}

async function playerDnaPage(tool) {
  if (!state.activeSave?.exists) {
    content.innerHTML = toolHeader(tool) + inputCard();
    bindCommon();
    return;
  }
  const savePath = state.activeSave.path;
  const scope=dnaEquipmentScope?.savePath===savePath?dnaEquipmentScope:null;
  content.innerHTML = toolHeader(tool) + `<section class="card">${toolLoading('Reading active player rosters…')}</section>`;
  bindCommon();
  try {
    const key = `${tool.id}|${savePath}`;
    let prepared = state.prepared.get(key);
    if (!prepared) {
      prepared = await window.cfbToolkit.prepareTool({toolId:tool.id, savePath});
      state.prepared.set(key, prepared);
    }
    if (state.page !== tool.id || state.activeSave?.path !== savePath) return;
    const positions = [...prepared.positions].sort(positionCompare).map(value => ({value, label:localizedPosition(value)}));
    const toggle = (id, label, help, checked = false) => `
      <label class="toggle-card">
        <input type="checkbox" id="${id}" ${checked ? 'checked' : ''}>
        <span>${label} ${modelHelpButton(label, help)}</span>
      </label>`;
    content.innerHTML = `${toolHeader(tool)}
      <div class="standard-config-workspace player-dna-workspace">
        <section class="ops-section">
          <header class="ops-section-header"><div><h2>What to Change</h2><p>Choose either option or run both together.</p></div></header>
          <div class="ops-section-body tool-config-stack">
            ${toggle('dna-body','Body Types','Use height and weight to pick a build. For example, a shorter player can look stockier than a taller player at the same weight.',true)}
            ${toggle('dna-animations','Animation Styles','Vary how players run, carry the ball, throw and line up. Each position gets styles it can use. Some players need a free animation slot in the save.')}
            ${toggle('dna-replace-styles','Replace Existing Styles','By default, Animation Styles fills in styles set to Default. Turn this on to also reroll styles players already have.')}
          </div>
        </section>
        <section class="ops-section">
          <header class="ops-section-header"><div><h2>Players to Change</h2><p>${scope?'Filters narrow the players from your equipment run.':'Choose teams, positions or specific players. Leaving the filters empty includes every active roster.'}</p></div></header>
          <div class="ops-section-body tool-config-stack">
            ${scope?`<div class="notice"><strong>${scope.playerRows.length.toLocaleString()} players from ${scope.tool==='equipment-quickstart'?'Quickstart':'Randomizer'}</strong><div><button type="button" class="button secondary" id="dna-clear-equipment-scope">Clear Equipment Scope</button></div></div>`:''}
            ${toggle('dna-protect-ea','Protect Original EA Roster Players','Keep the original EA roster players as they are.',true)}
            <div class="compact-grid player-dna-filters">
              ${teamPicker('dna-teams','Teams',prepared.teams,'Empty means all teams.')}
              ${multiSelect('dna-positions','Positions',positions)}
              ${skinToneScopeMarkup('dna')}
              ${scope?'':multiSelect('dna-players','Specific Players',prepared.players,'Empty means all players who match the other filters.')}
            </div>
          </div>
        </section>
        <div class="tool-command-bar actions"><button type="button" class="button" id="preview">Preview Changes →</button></div>
      </div>
      ${standardPreviewWorkspace('Player DNA Preview','Review new body types and animation styles by player.','apply')}`;
    bindCommon();
    bindRun(tool.id);
    restoreToolSettings();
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
    if (state.page === tool.id && state.activeSave?.path === savePath) showError(readableError(error));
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
