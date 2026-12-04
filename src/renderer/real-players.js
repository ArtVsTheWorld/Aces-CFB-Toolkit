const realPlayersSelections = new WeakMap();

function realPlayersPage(tool) {
  if (!state.activeSave?.exists) {
    content.innerHTML = toolHeader(tool) + inputCard();
    bindCommon();
    return;
  }
  content.innerHTML = toolHeader(tool) + `<div class="standard-config-workspace tool-ui ui-other-workspace"><section class="ui-setup-flow" data-other-tool-flow="real-players">
    <div class="ui-flow-pages">
      ${ToolkitUI.section('Roster Source', `<section class="configuration-entry">
        <div><strong data-real-players-filename role="status">Crew’s Roster Update · Built in</strong>
          <p>Use the included 2026 roster or choose another Crew dynasty file.</p></div>
        <div class="actions"><button type="button" class="button secondary" data-real-players-choose>Choose Donor File</button>
          <button type="button" class="button secondary" data-real-players-built-in hidden>Use Built-in Roster</button></div>
      </section>
      <input type="hidden" id="real-players-donor" data-ephemeral-setting>
      <label class="toggle-card original-ea-protection">
        <input type="checkbox" role="switch" id="real-players-existing-ratings" aria-labelledby="real-players-ratings-label" aria-describedby="real-players-ratings-description" data-ephemeral-setting>
        <span><strong id="real-players-ratings-label">Import Ratings for Existing Real Players</strong><small id="real-players-ratings-description">Copy ratings, archetype, development, skill caps and abilities from the donor.</small></span>
        <span class="protection-state" aria-hidden="true"><span class="protection-on">On</span><span class="protection-off">Off</span></span>
      </label>
      <p class="real-players-replacement-note muted">Replacements stay on the same team. The Toolkit looks for a fictional player first, including reserves at other positions. Replacing a lower-rated real player at the same position requires you to select that change. Imports keep the outgoing player’s NIL values.</p>`)}
      <div class="ui-presets-bar"><div class="tool-command-bar actions ui-tool-commands"></div></div>
    </div>
    <footer class="ui-flow-actions actions"><span class="ui-flow-status" data-real-players-setup-status>Review eligible changes before applying them.</span><button type="button" class="button" id="preview">Preview Imports</button></footer>
  </section></div>${standardPreviewWorkspace('Review Player Changes', 'Review replacements, rating updates and protection updates.', 'apply', 'Back Up & Apply')}`;
  bindCommon();
  bindRun(tool.id);
  const field = content.querySelector('#real-players-donor');
  const choose = content.querySelector('[data-real-players-choose]');
  const builtIn = content.querySelector('[data-real-players-built-in]');
  content.querySelector('#real-players-existing-ratings').addEventListener('change', () => {
    state.genericPreviews.delete(tool.id);
    content.querySelector('#apply').disabled = true;
  });
  const activePath = state.activeSave.path;
  const setSource = file => {
    field.value = file;
    content.querySelector('[data-real-players-filename]').textContent = file ? file.split(/[\\/]/).at(-1) : 'Crew’s Roster Update · Built in';
    builtIn.hidden = !file;
    state.genericPreviews.delete(tool.id);
    content.querySelector('#preview').disabled = false;
    content.querySelector('#apply').disabled = true;
    showStandardPreviewStage(false);
  };
  builtIn.addEventListener('click', () => { setSource(''); choose.focus(); });
  choose.addEventListener('click', async () => {
    try {
      const file = await window.cfbToolkit.chooseSave('real-players');
      if (!file || !field.isConnected || state.activeSave?.path !== activePath) return;
      setSource(file);
    } catch (error) {
      if (field.isConnected) toast(readableError(error).message);
    }
  });
}

function realPlayerProfileValue(field, value) {
  if (field === 'PlayerType' || field === 'TraitDevelopment') {
    return String(value).replace(/^[^_]+_/, '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
  }
  return displayRatingField(field, value);
}

function realPlayersRows(rows, interactive, chosen) {
  return rows.map(row => {
    const action = row.action ?? 'replace';
    const label = action === 'replace' ? `Import ${row.player}, replacing ${row.replaces}` :
      action === 'ratings' ? `Update ratings for ${row.player}` : `Enable EA protection for ${row.player}`;
    const ovr = displayRating(row.overall);
    const previous = displayRating(row.previousOverall);
    const comparison = action === 'ratings' && ovr !== previous ? `${previous} → ${ovr}` : ovr;
    const ratingCount = row.ratingChanges?.length ?? 0;
    const ratingDetails = ratingCount ? `<details><summary>${ratingCount} ${ratingCount === 1 ? 'change' : 'changes'}</summary><ul>${
      row.ratingChanges.map(({ field, before, after }) => {
        const name = field === 'PlayerType' ? 'Archetype' : field.replace(/([a-z])([A-Z0-9])/g, '$1 $2');
        return `<li>${escapeHtml(name)} · ${escapeHtml(realPlayerProfileValue(field,before))} → ${escapeHtml(realPlayerProfileValue(field,after))}</li>`;
      }).join('')}</ul></details>` : '';
    return `<tr>
      ${interactive ? `<td>${row.available ? `<input type="checkbox" aria-label="${escapeHtml(label)}"
        data-real-player-import="${escapeHtml(row.id)}"${chosen.has(row.id) ? ' checked' : ''}>` : '—'}</td>` : ''}
      <td><strong>${escapeHtml(row.player)}</strong></td><td>${escapeHtml(row.team)}</td><td>${escapeHtml(row.position)}</td>
      <td>${escapeHtml(comparison)}</td><td>${row.replaces ? escapeHtml([row.replaces,row.outgoingPosition].filter(Boolean).join(' · ')) : '—'}</td>
      <td><strong${row.replacementKind === 'real-player' ? ' class="focused-conflict"' : ''}>${escapeHtml(realPlayerReplacementLabel(row) || row.status)}</strong><div class="muted">${escapeHtml(row.reason)}</div>
      ${row.appearance ? `<div class="muted">${escapeHtml(row.appearance)}</div>` : ''}${ratingDetails}</td></tr>`;
  }).join('');
}

function realPlayersResults(result) {
  const rows = result.details?.changes ?? [];
  const interactive = Boolean(result.planId && result.mode === 'preview' && state.page === 'real-players');
  const chosen = realPlayersSelections.get(result) ?? new Set();
  const reference = result.details.fbsReference;
  const sourceLabel = reference ? ` · ${reference.provider} ${reference.season} FBS · ${reference.teamCount} teams` : '';
  if (!rows.length) return '<p class="empty">No verified player changes were found.</p>';
  const ratings = rows.some(row => row.action === 'ratings');
  const protection = rows.some(row => row.action === 'protect');
  const teams = [...new Set(rows.map(row=>row.team).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  return `<section data-real-player-list>
    <div class="real-players-review-toolbar">
      <span class="muted">${escapeHtml((result.details.donorName ?? '') + sourceLabel)}</span>
      <span class="muted" data-real-player-matching></span>
      ${interactive ? `<span role="status" data-real-player-selected>0 selected</span>
        ${rows.some(row => row.available && row.recommended) ? '<button type="button" class="button secondary" data-real-player-top>Select Top-Rated Replacements</button>' : ''}
        ${ratings ? '<button type="button" class="button secondary" data-real-player-ratings hidden></button><button type="button" class="button secondary" data-real-player-dynasty-ratings></button>' : ''}` : ''}
    </div>
    <div class="real-players-review-toolbar">
      <input class="input" type="search" aria-label="Find player or team" placeholder="Find player or team" data-real-player-search>
      <select aria-label="Filter by change type" data-real-player-filter data-order="preserve">
        <option value="">All changes</option><option value="replace">Replacements</option>
        ${rows.some(row => row.replacementKind === 'real-player') ? '<option value="real-replace">Real-player replacements only</option>' : ''}
        ${ratings ? '<option value="ratings">Rating updates</option>' : ''}
        ${protection ? '<option value="protect">EA protection</option>' : ''}
        ${rows.some(row => !row.available && !row.action) ? '<option value="unavailable">Unavailable</option>' : ''}
      </select>
      <select aria-label="Filter by team" data-real-player-team data-order="preserve"><option value="">All teams</option>
        ${teams.map(team=>`<option>${escapeHtml(team)}</option>`).join('')}</select>
      <select aria-label="Sort player changes" data-real-player-sort data-order="preserve">
        <option value="">Preview order</option><option value="overall-desc">Overall · high to low</option>
        <option value="overall-asc">Overall · low to high</option><option value="name">Name</option>
      </select>
    </div>
    <div class="preview-scroll" tabindex="0" role="region" aria-label="Player import review"><table><thead><tr>${interactive ? '<th scope="col">Select</th>' : ''}<th scope="col">Player</th>
      <th scope="col">Team</th><th scope="col">Position</th><th scope="col">OVR</th><th scope="col">Replaces</th><th scope="col">Review</th></tr></thead>
      <tbody data-real-player-rows>${realPlayersRows(rows.slice(0, 50), interactive, chosen)}</tbody></table></div>
    <div class="real-players-review-toolbar" data-real-player-pages hidden>
      <button type="button" class="button secondary" data-real-player-prev>Previous</button>
      <span role="status" data-real-player-page></span>
      <button type="button" class="button secondary" data-real-player-next>Next</button>
    </div></section>`;
}

function syncRealPlayerSelection(output, result) {
  const status = output.querySelector('[data-real-player-selected]');
  const list = output.querySelector('[data-real-player-list]');
  const bar = output.closest('.standard-preview-workspace')?.querySelector('.preview-apply-bar');
  const label = bar?.querySelector('strong'), note = bar?.querySelector('span');
  if (result.mode === 'preview' && label && note) {
    label.textContent = 'Apply selected changes';
    note.textContent = result.details.canApply ? 'A backup is created before the selected changes are written.' : 'No verified changes are available for this preview.';
  }
  if (!list) return;
  const chosen = realPlayersSelections.get(result) ?? new Set();
  realPlayersSelections.set(result, chosen);
  const apply = content.querySelector('#apply');
  const rows = result.details.changes, byId = new Map(rows.map(row => [row.id, row]));
  const body = list.querySelector('[data-real-player-rows]');
  const search = list.querySelector('[data-real-player-search]'), filter = list.querySelector('[data-real-player-filter]');
  const team = list.querySelector('[data-real-player-team]'), sort = list.querySelector('[data-real-player-sort]');
  const countLabel = list.querySelector('[data-real-player-matching]');
  const pager = list.querySelector('[data-real-player-pages]'), pageLabel = list.querySelector('[data-real-player-page]');
  const prev = list.querySelector('[data-real-player-prev]'), next = list.querySelector('[data-real-player-next]');
  const top = list.querySelector('[data-real-player-top]'), ratings = list.querySelector('[data-real-player-ratings]');
  const dynastyRatings = list.querySelector('[data-real-player-dynasty-ratings]');
  const {filterRows,ratingScope,toggleRatings,recommendedAdditions,selectedCounts,selectionBySlot,canSelect,selectRow} = ToolkitRealPlayerReview;
  let page = 0, matching = [], matchingRatings = [], ratingIds = [];
  const update = () => {
    if (!status) return;
    ratingIds = ratingScope(rows,chosen,byId);
    matchingRatings = ratingScope(matching,chosen,byId);
    const total = chosen.size.toLocaleString();
    status.textContent = `${total} selected across all teams`;
    const counts = selectedCounts(chosen,byId);
    const breakdown = [[counts.replace,'replacement'],[counts.ratings,'rating update'],[counts.protect,'protection update']]
      .filter(([count])=>count).map(([count,title])=>`${count.toLocaleString()} ${title}${count===1?'':'s'}`);
    if (label && chosen.size) label.textContent = `${total} selected across all teams`;
    if (label && !chosen.size) label.textContent = 'Apply selected changes';
    if (note && result.details.canApply) note.textContent = [...breakdown,'A backup will be created.'].join(' · ');
    if (apply) {
      apply.disabled = chosen.size === 0;
      apply.textContent = chosen.size && breakdown.length === 1 ? `Apply ${breakdown[0]}` : 'Back Up & Apply';
    }
    const occupied = selectionBySlot(chosen,byId);
    for (const input of body.querySelectorAll('[data-real-player-import]')) {
      const row = byId.get(input.dataset.realPlayerImport);
      input.checked = chosen.has(row.id);
      input.disabled = !input.checked && !canSelect(row,occupied.get(row.slot));
      input.title = input.disabled ? 'A selected player already uses this roster slot.' : '';
    }
    if (top) {
      const count = recommendedAdditions(matching,chosen,byId).length;
      top.disabled = !count;
      top.textContent = count ? `Add ${count.toLocaleString()} Top-Rated Replacements` : 'Add Top-Rated Replacements';
    }
    if (ratings) {
      ratings.hidden = !matchingRatings.length || matchingRatings.length === ratingIds.length;
      ratings.disabled = !matchingRatings.length;
      const clear = matchingRatings.length > 0 && matchingRatings.every(id=>chosen.has(id));
      ratings.textContent = `${clear?'Clear':'Select'} ${matchingRatings.length.toLocaleString()} Matching Rating Updates`;
    }
    if (dynastyRatings) {
      const clear = ratingIds.every(id=>chosen.has(id));
      dynastyRatings.textContent = `${clear?'Clear':'Select'} All ${ratingIds.length.toLocaleString()} Dynasty Rating Updates`;
    }
  };
  const draw = () => {
    matching = filterRows(rows,{query:search.value,action:filter.value,team:team.value,sort:sort.value});
    const pageSize = 50, start = page * pageSize;
    const visible = matching.slice(start, start + pageSize);
    body.innerHTML = visible.length ? realPlayersRows(visible, Boolean(status), chosen) :
      `<tr><td colspan="${status ? 7 : 6}">No matching players.</td></tr>`;
    pager.hidden = matching.length <= pageSize;
    countLabel.textContent = `${matching.length.toLocaleString()} matching`;
    pageLabel.textContent = `${start + 1}–${start + visible.length} of ${matching.length.toLocaleString()}`;
    prev.disabled = page === 0;
    next.disabled = start + visible.length >= matching.length;
    update();
  };
  search.oninput = filter.onchange = team.onchange = sort.onchange = () => { page = 0; draw(); };
  prev.onclick = () => { page--; draw(); };
  next.onclick = () => { page++; draw(); };
  body.addEventListener('change', event => {
    const input = event.target.closest('[data-real-player-import]');
    if (!input) return;
    selectRow(chosen,byId,byId.get(input.dataset.realPlayerImport),input.checked);
    update();
  });
  top?.addEventListener('click', () => {
    for (const row of recommendedAdditions(matching,chosen,byId)) chosen.add(row.id);
    update();
  });
  ratings?.addEventListener('click', () => {
    toggleRatings(chosen,matchingRatings,byId);
    update();
  });
  dynastyRatings?.addEventListener('click', async () => {
    const clear = ratingIds.every(id=>chosen.has(id));
    const title = clear ? 'Clear Dynasty Rating Selections?' : 'Select All Dynasty Rating Updates?';
    const info = clear ? 'This clears rating selections across every team.' : `This selects ${ratingIds.length.toLocaleString()} rating updates across every team.`;
    if (!await appConfirm(title,info,clear?'Clear Ratings':'Select Dynasty Ratings') || !list.isConnected) return;
    toggleRatings(chosen,ratingIds,byId);
    update();
  });
  draw();
}

function realPlayersSelection(result) {
  return [...(realPlayersSelections.get(result) ?? [])];
}
