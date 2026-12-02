const focusedReviewKinds = new Set([
  'equipment-quickstart', 'freshman-equipment', 'equipment-reset', 'equipment-patcher', 'equipment-mapper',
  'real-players', 'player-dna', 'roster-generator', 'commentary-id', 'team-boost', 'nil-toggle',
  'dealbreaker-fixer', 'jersey-renumber', 'jersey-no-duplicates'
]);
const focusedEquipmentKinds = new Set(['equipment-quickstart', 'freshman-equipment', 'equipment-reset', 'equipment-patcher', 'equipment-mapper']);

const focusedReviewHeadings = {
  'equipment-quickstart': 'Outfit changes',
  'freshman-equipment': 'Outfit changes',
  'equipment-reset': 'Equipment resets',
  'equipment-patcher': 'Equipment fixes',
  'equipment-mapper': 'Equipment rules',
  'real-players': 'Real player changes',
  'player-dna': 'Player DNA changes',
  'roster-generator': 'Roster replacements',
  'commentary-id': 'Commentary matches',
  'team-boost': 'Team rating changes',
  'nil-toggle': 'NIL status changes',
  'dealbreaker-fixer': 'Dealbreaker changes',
  'jersey-renumber': 'Jersey number changes',
  'jersey-no-duplicates': 'Jersey number changes'
};

function reviewNumber(value) {
  return Number(value ?? 0).toLocaleString();
}

function reviewSaveName(path) {
  return String(path ?? '').split(/[\\/]/).pop() || 'Active save';
}

function reviewRowKey(row) {
  return String(row.id ?? row.row ?? row.gameRow ?? JSON.stringify([row.team, row.player, row.position]));
}

function reviewPlayerLabel(row) {
  return row.player ?? row.name ?? row.matchup ?? 'Unnamed record';
}

function reviewPlayerMeta(row) {
  return [row.team, row.position && localizedPosition(row.position), row.classYear].filter(Boolean).join(' · ');
}

function reviewEquipmentEdits(row) {
  const edits = [];
  for (const change of row.changes ?? []) {
    const label = equipmentCorrectionTitle(change.type ?? change.slot ?? 'Equipment');
    const side = label.match(/^(left|right)\s+(.+)$/i);
    const key = JSON.stringify([side?.[2], change.currentValue, change.proposedValue, change.currentSource, change.proposedSource, change.colorNote]);
    const pair = side && edits.find(item => item.key === key && item.side && item.side !== side[1]);
    if (pair) {
      pair.label = side[2] + ' (both sides)';
      pair.side = null;
    } else {
      edits.push({ label, key, side: side?.[1], before: change.currentValue, after: change.proposedValue,
        beforeSource: change.currentSource, afterSource: change.proposedSource, note: change.colorNote });
    }
  }
  return edits;
}

function reviewValue(value, source) {
  if (value === undefined || value === null || value === '') return '—';
  return source ? mapperItemCaption(value, source) : escapeHtml(value);
}

function reviewComparison(edits, [before,after] = ['Current','Proposed']) {
  return `<table class="focused-comparison"><thead><tr><th scope="col">Change</th><th scope="col">${before}</th><th scope="col">${after}</th></tr></thead><tbody>${edits.map(item =>
    `<tr><th scope="row">${escapeHtml(item.label)}</th><td>${reviewValue(item.before, item.beforeSource)}</td><td>${reviewValue(item.after, item.afterSource)}${item.note ? `<small>${escapeHtml(item.note)}</small>` : ''}</td></tr>`).join('')}</tbody></table>`;
}

function reviewEquipmentReason(row, result) {
  const changes = row.changes ?? [];
  if (changes.some(change => /towel/i.test(change.type) && /(?:none|removed|^no\b)/i.test(change.proposedValue)) &&
      changes.some(change => /cutoff/i.test(change.proposedValue))) return 'Cutoff pants are worn without a towel.';
  const note = changes.find(change => change.colorNote)?.colorNote;
  if (note) return note;
  if (result.resultKind === 'equipment-reset') return 'Equipment was sourced from the official base-game roster.';
  if (result.resultKind === 'equipment-patcher') return 'These equipment slots matched the selected fixes.';
  if (row.donor) return 'The tool used a position-matched donor and checked the resulting outfit for compatibility.';
  return 'These equipment slots changed under the selected setup.';
}

function reviewEquipmentBody(row, result) {
  return `<p class="focused-review-reason">${escapeHtml(reviewEquipmentReason(row, result))}</p>
    ${equipmentAccessoryThemeMarkup(row.accessoryTheme)}
    ${reviewComparison(reviewEquipmentEdits(row))}
    <details class="focused-review-extra"><summary>Full Outfit &amp; Sources</summary><div>${equipmentPlayerDetails(row, ['equipment-quickstart', 'freshman-equipment'].includes(result.resultKind))}
    ${result.resultKind === 'equipment-quickstart' ? '<button type="button" class="button secondary" data-fr-outfit>View Outfit</button>' : ''}</div></details>`;
}

function focusedReviewOptions(values, selected) {
  return values.map(([value, label]) => `<option value="${escapeHtml(value)}"${value === selected ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('');
}

const mapperReviewChoices = [['fix', 'Use proposed fix'], ['skip', 'Skip player'], ['anyway', 'Keep conflict']];

function focusedMapperReview(result, readOnly) {
  const review = result.details?.conflictReview;
  if (!review?.groups?.length || (readOnly && !review.pending)) return null;
  const decisions = structuredClone(review.decisions ?? { groups: {}, players: {} });
  const entries = review.groups.flatMap(group => {
    const variants = new Map(group.variants.map(variant => [variant.id, variant]));
    return group.players.map(player => ({ player, group, variant: variants.get(player.variantId) }));
  });
  const choice = entry => decisions.players[entry.player.row] ?? decisions.groups[entry.group.id] ?? 'fix';
  const unresolved = () => entries.filter(entry => choice(entry) === 'fix' && !entry.variant?.available).length;
  return {entries, decisions, choice, unresolved, enabled: !readOnly, pending: review.pending};
}

function focusedMapperBody(row, conflict, mapper) {
  const { group, variant } = conflict;
  const changes = variant?.changes ?? [];
  return `<p class="focused-review-reason focused-conflict"><strong>Equipment conflict.</strong> ${escapeHtml(group.reason)}</p>
    <h4>Requested Change</h4>${row.changes?.length ? reviewComparison(reviewEquipmentEdits(row)) : '<p>See the requested mapping in Run Details.</p>'}
    <h4>Additional Outfit Changes</h4>
    ${variant?.available ? reviewComparison(changes.map(change => ({label:mapperSlotLabel(change.slot),...change}))) :
      `<p class="focused-review-reason focused-conflict">No verified fix. ${escapeHtml(variant?.reason ?? group.reason)}</p>`}
    ${mapper.enabled ? `<div class="focused-mapper-actions" role="group" aria-label="Conflict choice for this player">
      ${mapperReviewChoices.map(([action,label]) => `<button class="button secondary" data-fr-conflict-choice="${action}" type="button"
      aria-pressed="${mapper.choice(conflict) === action}"${action === 'fix' && !variant?.available ? ' disabled' : ''}>${label}</button>`).join('')}
      <button class="button secondary" type="button" data-mapper-review-conflicts>Group Choices &amp; Exceptions</button>
    </div>` : ''}`;
}

function focusedReviewScope(output, result, page, view) {
  const workspace = output.closest('.ui-results-workspace');
  const bar = workspace?.querySelector('.preview-apply-bar');
  if (!bar) return;
  const button = bar.querySelector('button');
  const title = bar.querySelector('strong');
  const note = bar.querySelector('span');
  const summaryCount = result.summary?.find(entry => /^players (?:changed|updated|regenerated)$/i.test(entry.label))?.value;
  const count = Number(result.details?.changedPlayers ?? summaryCount ?? result.details?.totalPreviewRows ?? page.totalPreviewRows);
  const blocking = result.details?.canApply === false || runIssues(result).blocked.length > 0;
  bar.querySelector('[data-fr-update-conflicts]')?.remove();
  if (view.mapper?.enabled && (view.mapper.pending || view.mapperDirty)) {
    const conflicts = view.mapper.entries.length;
    const unresolved = view.mapper.unresolved();
    const update = document.createElement('button');
    update.type = 'button';
    update.className = 'button';
    update.dataset.frUpdateConflicts = '';
    update.textContent = view.mapperDirty ? 'Update Preview' : `Review ${reviewNumber(conflicts)} Conflict${conflicts === 1 ? '' : 's'}`;
    update.disabled = view.mapperDirty && unresolved > 0;
    update.addEventListener('click', () => {
      if (!view.mapperDirty) {
        view.openFirstConflict();
      } else {
        update.disabled = true;
        output.dispatchEvent(new CustomEvent('focused-mapper-update', {detail:view.mapper.decisions}));
      }
    });
    title.textContent = `${reviewNumber(conflicts)} player${conflicts === 1 ? '' : 's'} with an equipment conflict`;
    note.textContent = unresolved ? `${reviewNumber(unresolved)} without a verified fix. Choose Skip Player or Keep Conflict.` : 'Update the preview to see the changes these choices would make.';
    button.hidden = true;
    bar.append(update);
  } else if (result.mode === 'preview') {
    button.hidden = false;
    button.textContent = count ? `Apply to ${reviewNumber(count)} Player${count === 1 ? '' : 's'}` : 'Apply';
    title.textContent = `${reviewNumber(page.totalMatches)} visible · ${reviewNumber(count)} will change`;
    note.textContent = 'A backup will be created.';
    if (result.resultKind === 'roster-generator') note.textContent += ' This replaces players on the selected teams' +
      (result.details.statisticsReset ? ' and resets their season and career stats.' : '.');
    if (view.real?.enabled) {
      const breakdown = realReviewCounts(view.real);
      button.textContent = breakdown.length === 1 ? `Apply ${breakdown[0]}` : 'Apply Selected Changes';
      title.textContent = `${reviewNumber(page.totalMatches)} visible · ${reviewNumber(view.real.chosen.size)} selected across all teams`;
      note.textContent = [...breakdown,'A backup will be created.'].join(' · ');
      button.disabled = !view.real.chosen.size;
    }
    bar.hidden = false;
    if (blocking) button.disabled = true;
  } else {
    bar.hidden = true;
  }
}

function mountFocusedReview(output, result, archive) {
  if (!focusedReviewKinds.has(result.resultKind)) return false;
  const details = result.details ?? {};
  const status = runStatus(result);
  const readOnly = Boolean(archive);
  const live = Boolean(result.planId) && !readOnly && ToolkitPreviewPages.supports(result.resultKind);
  const view = { page: details.previewPage?.index ?? 0, query: '', filters: {}, sort: '', selected: '', request: 0 };
  view.mapper = result.resultKind === 'equipment-mapper' && result.mode === 'preview' ? focusedMapperReview(result, readOnly) : null;
  const conflictRows = new Map(view.mapper?.entries.map(entry => [String(entry.player.row), entry]));
  const allRows = archive?.rows ?? details.changes ?? [];
  view.real = result.resultKind === 'real-players' ? focusedRealPlayerState(result,allRows,!readOnly && result.mode==='preview' && Boolean(result.planId)) : null;
  const index = live || view.real ? null : ToolkitPreviewPages.createIndex(allRows,{groupByPlayer:result.resultKind === 'team-boost'});
  const fixes = result.resultKind === 'equipment-patcher' ? details.equipmentOverview?.byType ?? [] : [];
  const facets = archive?.facets ?? details.previewFacets ?? Object.fromEntries(ToolkitPreviewPages.FIELDS.map(field =>
    [field,[...new Set(allRows.map(row => row[field]).filter(Boolean))].sort()]));
  const equipment = focusedEquipmentKinds.has(result.resultKind);
  const initial = index ? ToolkitPreviewPages.page(index, {size: 100}) : {
    changes: details.changes ?? [], totalMatches: details.totalMatches ?? details.totalPreviewRows ?? details.changes?.length ?? 0,
    totalPreviewRows: details.totalPreviewRows, previewPage: details.previewPage
  };
  const hasAttention = result.mode !== 'preview' || status.tone !== 'neutral' || details.canApply === false;
  const saveName = escapeHtml(reviewSaveName(archive?.entry.inputPath ?? result.savePath));
  const heading = escapeHtml(focusedReviewHeadings[result.resultKind]);
  const date = archive ? escapeHtml(formatDate(archive.entry.timestamp)) : '';
  output.innerHTML = `<section class="focused-review" data-fr-view="list" data-run-result>
    ${readOnly ? `<header class="focused-archive-header"><div><p class="focused-review-state">${result.mode === 'apply' ? 'Applied' : 'Saved Preview'}</p><h1>${heading}</h1><p>${saveName} · ${date}</p></div><button class="button secondary" id="back-to-history">History</button></header>` : ''}
    ${hasAttention ? `<div class="focused-review-status" role="status"><strong data-run-status>${escapeHtml(status.title)}</strong> <span data-run-message>${escapeHtml(status.message)}</span></div>` : '<div class="focused-review-status" role="status" hidden><strong data-run-status></strong> <span data-run-message></span></div>'}
    <div class="focused-review-grid">
      <section class="focused-review-list" aria-label="Review records">
        <div class="focused-review-tools">
          ${fixes.length ? `<div class="focused-review-modes" role="group" aria-label="Browse fixes"><button type="button" class="button secondary" data-fr-mode="player" aria-pressed="false">By Player</button><button type="button" class="button secondary" data-fr-mode="fix" aria-pressed="true">By Fix</button></div>
          <label class="focused-review-fix">Fix <select data-fr-fix>${focusedReviewOptions(fixes.map(fix => [fix.type, equipmentCorrectionTitle(fix.type)]), fixes[0].type)}</select></label>` : ''}
          <div class="focused-review-search"><input class="input" type="search" aria-label="Search review" placeholder="${equipment ? 'Search players or equipment' : 'Search players or teams'}" data-fr-search>
          <details class="focused-review-filters"><summary>Filters</summary><div>
            ${(view.real ? [['team','Team']] : [['team','Team'], ['position','Position'], ['classYear','Class year']]).filter(([key]) => facets[key]?.length)
              .map(([key,label]) => `<label>${label}<select data-fr-facet="${key}">${focusedReviewOptions([['','Any'],...facets[key].map(value => [value,value])])}</select></label>`).join('')}
            ${view.real ? `<label>Change type<select data-fr-facet="action">${focusedReviewOptions([['','Any'],...Object.entries(realPlayerActionLabels)])}</select></label>` : ''}
            <label>Sort<select data-fr-sort>${focusedReviewOptions([['',view.real ? 'Preview order' : 'Team and player'],['overall-desc','Highest overall'],['overall-asc','Lowest overall'],...(view.real ? [['name','Name']] : [])])}</select></label>
          </div></details></div>
          <div class="focused-review-chips" data-fr-chips hidden></div>
          <p class="focused-review-tally" data-fr-tally aria-live="polite"></p>
          ${view.real?.enabled ? '<details class="focused-review-bulk" data-fr-bulk><summary>Selection Actions</summary><div></div></details>' : ''}
        </div>
        <div class="focused-review-records" data-fr-records></div>
        <div class="focused-review-pages" data-fr-pages></div>
      </section>
      <section class="focused-review-inspect" aria-label="Selected change" data-fr-inspect></section>
    </div>
    <template data-fr-run-template><details class="focused-review-extra"><summary>Run Details</summary><div class="run-details-body">${runDetailsMarkup(result)}${runIssueMarkup(result)}</div></details></template>
  </section>`;
  rememberResultWorkspace(output);
  bindRunResultsUi(output, result);
  output.classList.add('focused-review-output');
  const workspace = output.closest('.ui-results-workspace');
  workspace?.classList.add('has-focused-review');
  const header = workspace?.querySelector('.dedicated-preview-header');
  if (header) {
    header.querySelector('h2').textContent = focusedReviewHeadings[result.resultKind];
    const protection = details.protection?.enabled ?? details.protectOriginalEaPlayers;
    const scope = [reviewSaveName(result.savePath), typeof protection === 'boolean' ? 'EA protection ' + (protection ? 'on' : 'off') : ''].filter(Boolean).join(' · ');
    const subtitle = header.querySelector('p');
    if (subtitle) {
      subtitle.hidden = false;
      subtitle.textContent = scope;
    }
    const edit = header.querySelector('button');
    if (edit) edit.textContent = 'Edit Setup';
  }
  const root = output.querySelector('.focused-review');
  const records = root.querySelector('[data-fr-records]');
  const inspect = root.querySelector('[data-fr-inspect]');
  const runDetails = root.querySelector('[data-fr-run-template]').content.firstElementChild.cloneNode(true);
  const settingsNode = workspace?.resultSettingsNode;
  if (settingsNode) runDetails.querySelector('[data-result-settings]')?.append(settingsNode);
  bindReportActions(runDetails, error => showError(error, output));
  runDetails.querySelectorAll('[data-open]').forEach(button => button.addEventListener('click',
    () => window.cfbToolkit.openPath(button.dataset.open).catch(error => showError(readableError(error), output))));
  bindModelHelp(runDetails);
  let currentPage = initial, timer;
  let inspectedRow;

  function drawDetail(row) {
    inspectedRow = row;
    if (!row) {
      inspect.innerHTML = `<p class="focused-review-empty">${escapeHtml(currentPage.totalMatches ? 'Choose a record to inspect its changes.' : view.query || Object.values(view.filters).some(Boolean) ? 'No changes match these filters.' : runIssues(result).warnings[0] ?? status.message)}</p>`;
    } else {
      const conflict = conflictRows.get(reviewRowKey(row));
      inspect.innerHTML = `<button type="button" class="button secondary focused-review-back" data-fr-back>Back to List</button>
        <h3 tabindex="-1">${escapeHtml(reviewPlayerLabel(row))}</h3><p class="focused-review-meta">${escapeHtml(reviewPlayerMeta(row))}</p>
        ${conflict ? focusedMapperBody(row, conflict, view.mapper) : equipment ? reviewEquipmentBody(row, result) : playerComparison(row, result)}`;
      if (result.resultKind === 'roster-generator') {
        const selected = {...result,details:{...details,changes:[row]}};
        bindRosterGeneratorDetails(inspect,selected);
        bindTeamLogoFallbacks(inspect);
      }
    }
    inspect.append(runDetails);
  }

  function drawPage(page) {
    currentPage = page;
    view.page = page.previewPage?.index ?? 0;
    const rows = page.changes;
    const row = rows.find(item => reviewRowKey(item) === view.selected) ?? rows[0];
    view.selected = row ? reviewRowKey(row) : '';
    records.innerHTML = rows.map((item, i) => `<div class="focused-review-record">${view.real?.enabled && item.available ?
      `<input type="checkbox" data-fr-select="${i}" aria-label="Include ${escapeHtml(item.player)}">` : ''}
      <button type="button" data-fr-row="${i}" aria-pressed="${item === row}"><strong>${escapeHtml(reviewPlayerLabel(item))}</strong><small>${escapeHtml(reviewPlayerMeta(item))}</small>${conflictRows.has(reviewRowKey(item)) ? '<small class="focused-conflict">Equipment conflict</small>' :
      view.real ? `<small>${realPlayerActionLabels[item.action ?? 'unavailable']}</small>` : ''}</button></div>`).join('');
    const pages = root.querySelector('[data-fr-pages]');
    const info = page.previewPage;
    pages.hidden = !info || info.pages <= 1;
    pages.innerHTML = pages.hidden ? '' : `<button class="button secondary" type="button" data-fr-page="-1"${view.page === 0 ? ' disabled' : ''}>Previous</button><span>${reviewNumber(info.start)}–${reviewNumber(info.end)} of ${reviewNumber(info.total)}</span><button class="button secondary" type="button" data-fr-page="1"${view.page + 1 >= info.pages ? ' disabled' : ''}>Next</button>`;
    root.querySelector('[data-fr-tally]').textContent = `${reviewNumber(page.totalMatches)} matching players`;
    const chips = root.querySelector('[data-fr-chips]');
    const active = [view.query && `Search: ${view.query}`, ...Object.entries(view.filters).filter(([key]) => key !== 'fix').map(([, value]) => value), view.sort && (view.sort === 'overall-desc' ? 'Highest overall' : 'Lowest overall')].filter(Boolean);
    chips.hidden = !active.length;
    chips.innerHTML = active.length ? `<span>${escapeHtml(active.join(' · '))}</span><button type="button" class="button secondary" data-fr-clear>Clear</button>` : '';
    drawDetail(row);
    syncSelections();
    focusedReviewScope(output, result, page, view);
  }

  function syncSelections() {
    if (!view.real?.enabled) return;
    const {chosen,lookup} = view.real;
    const occupied = new Set([...chosen].map(id => lookup.get(id)?.slot));
    for (const input of records.querySelectorAll('[data-fr-select]')) {
      const row = currentPage.changes[Number(input.dataset.frSelect)];
      input.checked = chosen.has(row.id);
      input.disabled = !input.checked && occupied.has(row.slot);
      input.title = input.disabled ? 'A selected player already uses this roster slot.' : '';
    }
    focusedRealBulk(root.querySelector('[data-fr-bulk]'),view.real);
  }

  function realPage(page) {
    const real = view.real;
    real.matching = real.api.filterRows(real.rows,{query:view.query,team:view.filters.team,action:view.filters.action,sort:view.sort});
    const total = real.matching.length, size = 50, pages = Math.max(1,Math.ceil(total / size));
    const index = Math.min(Math.max(0,page),pages - 1), start = index * size, end = Math.min(start + size,total);
    return {changes:real.matching.slice(start,end),totalMatches:total,totalPreviewRows:real.rows.length,
      previewPage:{index,pages,start:total ? start + 1 : 0,end,total}};
  }

  async function requestPage(page, version) {
    root.setAttribute('aria-busy', 'true');
    try {
      const options = { query: view.query, filters: {...view.filters}, sort: view.sort, page };
      const next = view.real ? realPage(page) : live
        ? await window.cfbToolkit.searchPreview({ planId: result.planId, ...options, groupByPlayer:result.resultKind === 'team-boost' })
        : ToolkitPreviewPages.page(index, options);
      if (!root.isConnected || version !== view.request) return;
      records.scrollTop = 0;
      drawPage(next);
    } catch (error) {
      if (!root.isConnected || version !== view.request) return;
      const problem = readableError(error);
      invalidateUnavailablePreview(output, result, problem);
      const banner = root.querySelector('.focused-review-status');
      banner.hidden = false;
      const headline = banner.querySelector('strong');
      const message = banner.querySelector('span');
      if (!headline.textContent) headline.textContent = 'Search needs attention';
      message.textContent = problem.message;
      if (!result.details.canApply) addReviewRebuildAction(output);
    } finally {
      if (version === view.request) root.removeAttribute('aria-busy');
    }
  }

  function refresh(page = 0, delay = 0) {
    clearTimeout(timer);
    const version = ++view.request;
    timer = setTimeout(() => requestPage(page, version), delay);
  }

  root.addEventListener('input', event => {
    if (!event.target.matches('[data-fr-search]')) return;
    view.query = event.target.value;
    refresh(0, 150);
  });
  root.addEventListener('change', event => {
    const input = event.target;
    if (input.matches('[data-fr-select]')) {
      const row = currentPage.changes[Number(input.dataset.frSelect)];
      if (input.checked) view.real.chosen.add(row.id);
      else view.real.chosen.delete(row.id);
      syncSelections();
      focusedReviewScope(output,result,currentPage,view);
      return;
    }
    if (input.matches('[data-fr-facet]')) {
      view.filters[input.dataset.frFacet] = input.value;
    } else if (input.matches('[data-fr-sort]')) {
      view.sort = input.value;
    } else if (input.matches('[data-fr-fix]')) {
      view.filters.fix = input.value;
    } else return;
    refresh();
  });
  root.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.matches('[data-fr-row]')) {
      const row = currentPage.changes[Number(button.dataset.frRow)];
      view.selected = reviewRowKey(row);
      records.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      root.dataset.frView = 'detail';
      inspect.scrollTop = 0;
      drawDetail(row);
      inspect.querySelector('h3')?.focus({preventScroll:true});
    } else if (button.matches('[data-fr-back]')) {
      root.dataset.frView = 'list';
      records.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    } else if (button.matches('[data-fr-page]')) {
      refresh(view.page + Number(button.dataset.frPage));
    } else if (button.matches('[data-fr-mode]')) {
      const byFix = button.dataset.frMode === 'fix';
      root.querySelectorAll('[data-fr-mode]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      const picker = root.querySelector('[data-fr-fix]');
      picker.closest('label').hidden = !byFix;
      view.filters.fix = byFix ? picker.value : '';
      refresh();
    } else if (button.matches('[data-fr-clear]')) {
      view.query = view.sort = '';
      view.filters = view.filters.fix ? {fix:view.filters.fix} : {};
      root.querySelectorAll('[data-fr-search],[data-fr-facet],[data-fr-sort]').forEach(item => item.value = '');
      root.querySelector('[data-fr-search]').focus();
      refresh();
    } else if (button.matches('[data-fr-outfit]') && inspectedRow) {
      openQuickstartOutfit(inspectedRow);
    } else if (button.matches('[data-fr-bulk-action]')) {
      if (await focusedRealBulkAction(button,view.real,root) && root.isConnected) {
        syncSelections();
        root.querySelector('[data-fr-bulk] summary')?.focus({preventScroll:true});
        focusedReviewScope(output,result,currentPage,view);
      }
    } else if (button.matches('[data-fr-conflict-choice]') && inspectedRow) {
      const entry = conflictRows.get(reviewRowKey(inspectedRow));
      view.mapper.decisions.players[entry.player.row] = button.dataset.frConflictChoice;
      view.mapperDirty = true;
      drawDetail(inspectedRow);
      inspect.querySelector(`[data-fr-conflict-choice="${button.dataset.frConflictChoice}"]`)?.focus();
      focusedReviewScope(output, result, currentPage, view);
    }
  });
  view.openFirstConflict = () => {
    const entry = view.mapper.entries.find(item => view.mapper.choice(item) === 'fix' && !item.variant?.available) ?? view.mapper.entries[0];
    const player = currentPage.changes.find(row => reviewRowKey(row) === String(entry.player.row));
    root.dataset.frView = 'detail';
    if (player) {
      const button = records.querySelector(`[data-fr-row="${currentPage.changes.indexOf(player)}"]`);
      button?.click();
    } else {
      root.querySelector('[data-fr-search]').value = entry.player.player;
      view.query = entry.player.player;
      view.filters = {};
      root.querySelectorAll('[data-fr-facet]').forEach(input => input.value = '');
      view.selected = String(entry.player.row);
      refresh();
    }
  };
  drawPage(view.real ? realPage(0) : initial);
  if (live && result.resultKind === 'team-boost') refresh();
  if (fixes.length) {
    view.filters.fix = fixes[0].type;
    refresh();
  }
  if (view.mapper?.pending && view.mapper.enabled) view.openFirstConflict();
  return true;
}

function addReviewRebuildAction(output) {
  const banner = output.querySelector('.focused-review-status');
  if (!banner) return;
  const workspace = output.closest('.ui-results-workspace');
  const preview = content.querySelector('#preview,#equipment-preview,#mapper-preview,#force-preview,#jersey-preview,#db-preview,#commentary-preview');
  if (!preview) return;
  banner.hidden = false;
  if (banner.querySelector('[data-fr-rebuild]')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button secondary';
  button.dataset.frRebuild = '';
  button.textContent = 'Rebuild Preview';
  button.addEventListener('click', () => preview.click());
  banner.append(button);
  const apply = workspace?.querySelector('.preview-apply-bar button');
  if (apply) apply.disabled = true;
}
