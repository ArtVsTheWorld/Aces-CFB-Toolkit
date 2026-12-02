const realPlayersSelections = new WeakMap();

function realPlayersPage(tool) {
  if (!state.activeSave?.exists) {
    content.innerHTML = toolHeader(tool) + inputCard();
    bindCommon();
    return;
  }
  content.innerHTML = toolHeader(tool) + `<div class="standard-config-workspace tool-ui"><section class="ui-setup-flow" data-other-tool-flow="real-players">
    <div class="ui-flow-pages">
      ${ToolkitUI.section('Crew Donor File', `<section class="configuration-entry">
        <div><strong data-real-players-filename>No donor file selected</strong>
          <p>Download Crew’s Roster Update Mod and select the DYNASTY- file from the download.</p></div>
        <button type="button" class="button secondary" data-real-players-choose>Choose Donor File</button>
      </section>
      <input type="hidden" id="real-players-donor" data-ephemeral-setting>
      <p class="notice warning">Imports must match the 2026 FBS roster and replace a verified EA fictional player on the same team and at the same position.</p>`)}
    </div>
    <footer class="ui-flow-actions actions"><button type="button" class="button" id="preview" disabled>Preview Imports</button></footer>
  </section></div>${standardPreviewWorkspace('Review Player Imports', 'Review the 2026 FBS matches and the roster slots they will replace.', 'apply', 'Back Up & Import')}`;
  bindCommon();
  bindRun(tool.id);
  const field = content.querySelector('#real-players-donor');
  const choose = content.querySelector('[data-real-players-choose]');
  const activePath = state.activeSave.path;
  choose.addEventListener('click', async () => {
    try {
      const file = await window.cfbToolkit.chooseSave('real-players');
      if (!file || !field.isConnected || state.activeSave?.path !== activePath) return;
      field.value = file;
      content.querySelector('[data-real-players-filename]').textContent = file.split(/[\\/]/).at(-1);
      state.genericPreviews.delete(tool.id);
      content.querySelector('#preview').disabled = false;
      content.querySelector('#apply').disabled = true;
      showStandardPreviewStage(false);
    } catch (error) {
      if (field.isConnected) toast(readableError(error).message);
    }
  });
}

function realPlayersResults(result) {
  const rows = result.details?.changes ?? [];
  const interactive = Boolean(result.planId && result.mode === 'preview' && state.page === 'real-players');
  const chosen = realPlayersSelections.get(result) ?? new Set();
  const reference = result.details.fbsReference;
  const sourceLabel = reference ? ` · ${reference.provider} ${reference.season} FBS · ${reference.teamCount} teams` : '';
  if (!rows.length) return '<p class="empty">No missing players with usable donor evidence were found.</p>';
  return `<section data-real-player-list>
    <div class="real-players-review-toolbar">
      <span class="muted">${escapeHtml((result.details.donorName ?? '') + sourceLabel)}</span>
      ${interactive ? `<span role="status" data-real-player-selected>0 selected</span>
        ${result.details.canApply ? '<button type="button" class="button secondary" data-real-player-top>Select Top-Rated</button>' : ''}` : ''}
    </div>
    <div class="preview-scroll" tabindex="0" role="region" aria-label="Player import review"><table><thead><tr>${interactive ? '<th scope="col">Import</th>' : ''}<th scope="col">Player</th>
      <th scope="col">Team</th><th scope="col">Position</th><th scope="col">Donor OVR</th><th scope="col">Roster Slot</th><th scope="col">Review</th></tr></thead>
      <tbody>${rows.map(row => `<tr>
        ${interactive ? `<td>${row.available ? `<input type="checkbox" aria-label="Import ${escapeHtml(row.player)}, replacing ${escapeHtml(row.replaces)}"
          data-real-player-import="${escapeHtml(row.id)}" data-real-player-slot="${escapeHtml(row.slot)}"
          ${row.recommended ? 'data-real-player-recommended ' : ''}${chosen.has(row.id) ? 'checked' : ''}>` : '—'}</td>` : ''}
        <td><strong>${escapeHtml(row.player)}</strong></td><td>${escapeHtml(row.team)}</td><td>${escapeHtml(row.position)}</td>
        <td>${escapeHtml(displayRating(row.overall))}</td>
        <td>${row.replaces ? escapeHtml(row.replaces) : '—'}</td>
        <td><strong>${escapeHtml(row.status)}</strong><div class="muted">${escapeHtml(row.reason)}</div>
        ${row.appearance ? `<div class="muted">${escapeHtml(row.appearance)}</div>` : ''}</td></tr>`).join('')}</tbody></table></div></section>`;
}

function syncRealPlayerSelection(output, result) {
  const status = output.querySelector('[data-real-player-selected]');
  const bar = output.closest('.standard-preview-workspace')?.querySelector('.preview-apply-bar');
  const label = bar?.querySelector('strong'), note = bar?.querySelector('span');
  if (result.mode === 'preview' && label && note) {
    label.textContent = 'Import selected players';
    note.textContent = result.details.canApply ? 'A backup is created before the selected roster slots are replaced.' : 'No safe roster slots are available for this preview.';
  }
  if (!status) return;
  const chosen = realPlayersSelections.get(result) ?? new Set();
  realPlayersSelections.set(result, chosen);
  const apply = content.querySelector('#apply');
  const inputs = [...output.querySelectorAll('[data-real-player-import]')];
  const update = () => {
    status.textContent = `${chosen.size} selected`;
    if (apply) apply.disabled = chosen.size === 0;
    const occupied = new Set(inputs.filter(input => input.checked).map(input => input.dataset.realPlayerSlot));
    for (const input of inputs) {
      input.disabled = !input.checked && occupied.has(input.dataset.realPlayerSlot);
      input.title = input.disabled ? 'A selected player already uses this roster slot.' : '';
    }
  };
  inputs.forEach(input => input.addEventListener('change', () => {
    if (input.checked) chosen.add(input.dataset.realPlayerImport);
    else chosen.delete(input.dataset.realPlayerImport);
    update();
  }));
  output.querySelector('[data-real-player-top]')?.addEventListener('click', () => {
    chosen.clear();
    for (const input of inputs) {
      input.checked = input.hasAttribute('data-real-player-recommended');
      if (input.checked) chosen.add(input.dataset.realPlayerImport);
    }
    update();
  });
  update();
}

function realPlayersSelection(result) {
  return [...(realPlayersSelections.get(result) ?? [])];
}
