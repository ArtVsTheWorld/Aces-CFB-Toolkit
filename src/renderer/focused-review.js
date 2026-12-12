const focusedReviewKinds = new Set([
  'equipment-quickstart', 'freshman-equipment', 'equipment-reset', 'equipment-patcher', 'equipment-mapper',
  'real-players', 'player-dna', 'roster-generator', 'commentary-id', 'team-boost', 'nil-toggle',
  'dealbreaker-fixer', 'jersey-renumber', 'jersey-no-duplicates', 'automatic-force-win'
]);
const focusedEquipmentKinds = new Set(['equipment-quickstart', 'freshman-equipment', 'equipment-reset', 'equipment-patcher', 'equipment-mapper']);

document.addEventListener('pointerdown', event => {
  for (const menu of document.querySelectorAll('.focused-review-menu[open]')) {
    if (!menu.contains(event.target)) menu.open = false;
  }
});

const focusedReviewHeadings = {
  'equipment-quickstart': 'Quickstart outfits',
  'freshman-equipment': 'Randomizer outfits',
  'equipment-reset': 'Equipment resets',
  'equipment-patcher': 'Patcher fixes',
  'equipment-mapper': 'Mapper changes',
  'real-players': 'Real player changes',
  'player-dna': 'Player DNA changes',
  'roster-generator': 'Roster replacements',
  'commentary-id': 'Commentary matches',
  'team-boost': 'Team rating changes',
  'nil-toggle': 'NIL status changes',
  'dealbreaker-fixer': 'Dealbreaker changes',
  'jersey-renumber': 'Jersey number changes',
  'jersey-no-duplicates': 'Jersey number changes',
  'automatic-force-win': 'Schedule changes'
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
  if (row.awayTeam && row.homeTeam) return row.awayTeam + ' at ' + row.homeTeam;
  return row.player ?? row.name ?? row.matchup ?? 'Unnamed record';
}

function reviewClassLabel(value) {
  if (!/^(?:TRUE |RS )?(?:FRESHMAN|SOPHOMORE|JUNIOR|SENIOR)$/u.test(value ?? '')) return value;
  return value.replace(/^TRUE /, '').toLowerCase().replace(/\b\w/g, character => character.toUpperCase()).replace(/^Rs /, 'RS ');
}

function reviewPlayerMeta(row, schedule) {
  if (row.week != null) return 'Week ' + row.week + ' · ' + (schedule?.omitted.has(row.row) ? 'Left unchanged' : forceDecisionTitle(row));
  return [row.team, row.position && localizedPosition(row.position), reviewClassLabel(row.classYear)].filter(Boolean).join(' · ');
}

function reviewEquipmentEdits(row, fix) {
  const edits = [];
  for (const change of row.changes ?? []) {
    if (fix && change.type !== fix) continue;
    const label = change.displayLabel ?? equipmentCorrectionTitle(change.type ?? change.slot ?? 'Equipment');
    const side = label.match(/^(left|right)\s+(.+)$/i);
    const note = change.reason ?? change.colorNote;
    const key = JSON.stringify([side?.[2], change.currentValue, change.proposedValue, change.currentSource, change.proposedSource, note]);
    const pair = side && edits.find(item => item.key === key && item.side && item.side !== side[1]);
    if (pair) {
      pair.label = side[2] + ' (both sides)';
      pair.side = null;
    } else {
      edits.push({ label, key, side: side?.[1], before: change.currentValue, after: change.proposedValue,
        beforeSource: change.currentSource, afterSource: change.proposedSource, note });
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
    item.section ? `<tr class="focused-comparison-section"><th colspan="3">${escapeHtml(item.section)}</th></tr>` :
      `<tr><th scope="row">${escapeHtml(item.label)}</th><td>${reviewValue(item.before, item.beforeSource)}</td><td${item.after != null && (item.after !== item.before || item.afterSource !== item.beforeSource) ? ' class="focused-proposed-value"' : ''}>${reviewValue(item.after, item.afterSource)}${item.note ? `<small>${escapeHtml(item.note)}</small>` : ''}</td></tr>`).join('')}</tbody></table>`;
}

function reviewEquipmentReason(row, result) {
  const changes = row.changes ?? [];
  const fitReasons = [...new Set(changes.map(change => change.automaticFitReason).filter(Boolean))];
  if (fitReasons.length) return fitReasons.join(' ');
  if (changes.some(change => /towel/i.test(change.type) && /(?:none|removed|^no\b)/i.test(change.proposedValue)) &&
      changes.some(change => /cutoff/i.test(change.proposedValue))) return 'Cutoff pants are worn without a towel.';
  const note = changes.find(change => change.colorNote)?.colorNote;
  if (note) return note;
  if (row.brandAssignments?.some(item=>item.reason==='Less-used same-brand donor cleats for team variety')) {
    return 'Used a less common same-brand cleat from an eligible donor.';
  }
  if (result.details?.cleanupMods) return row.method;
  if (result.resultKind === 'equipment-reset') return 'Equipment was sourced from the official base-game roster.';
  if (result.resultKind === 'equipment-patcher') return 'These equipment slots matched the selected fixes.';
  if (row.donor) return 'The tool used a position-matched donor and checked the resulting outfit for compatibility.';
  return 'These equipment slots changed under the selected setup.';
}

function reviewEquipmentTheme(theme) {
  if (!theme) return '';
  const validColors = ['white','black'];
  const swatches = [theme.mainColor,theme.accentColor].filter(color=>validColors.includes(color))
    .map(color=>`<span aria-hidden="true" class="focused-review-swatch" data-color="${color}"></span>`).join('');
  return `${theme.mainColor ? `<p class="focused-review-theme">${swatches}<strong>Accessory theme</strong> · ${escapeHtml(SecondaryAccessoryTheme.describe(theme))}</p>` : ''}
    ${theme.note ? `<p class="focused-review-reason">${escapeHtml(theme.note)}</p>` : ''}`;
}

function reviewEquipmentBody(row, result, fix) {
  // Filter the player list by pass, but show the player's complete final diff.
  // Older snapshots only have slot metadata and retain their slot-specific view.
  const passes = result.resultKind === 'equipment-patcher' ? ToolkitPreviewPages.patcherFixes(row) : [];
  const slot = fix?.startsWith('pass:') ? '' : fix;
  const cleatTeam = (!slot || slot === 'Balance Cleats') && row.changes?.some(change => change.type === 'Balance Cleats')
    ? result.details?.cleatBalance?.teams.find(team => team.team === row.team) : null;
  const reason = passes.length ? 'Fixes for this player · ' + passes.join(' · ') : reviewEquipmentReason(row, result);
  const edits = reviewEquipmentEdits(row, slot);
  return `${reason ? `<p class="focused-review-reason">${escapeHtml(reason)}</p>` : ''}
    ${cleatTeam ? `<p class="focused-review-reason"><strong>Team top-three cleat share</strong> · ${cleatShare(cleatTeam.before)} → ${cleatShare(cleatTeam.after)}</p>` : ''}
    ${reviewEquipmentTheme(row.accessoryTheme)}
    ${edits.length ? reviewComparison(edits,result.mode==='apply'?['Previous','Written']:undefined)
      : '<p class="focused-review-reason">No visible item change in this comparison.</p>'}
    <details class="focused-review-extra"><summary>Full Outfit &amp; Sources</summary><div>${equipmentPlayerDetails(row, ['equipment-quickstart', 'freshman-equipment'].includes(result.resultKind))}
    ${result.resultKind === 'equipment-quickstart' ? '<button type="button" class="button secondary" data-fr-outfit>View Outfit</button>' : ''}</div></details>`;
}

function focusedReviewOptions(values, selected) {
  return values.map(([value, label]) => `<option value="${escapeHtml(value)}"${value === selected ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('');
}

const mapperReviewChoices = [['fix', 'Use proposed fix'], ['brand','Use Requested Brand'], ['skip', 'Skip player'], ['anyway', 'Keep conflict']];

function mapperBulkEligible(action, entry) {
  return action === 'fix' ? Boolean(entry.variant?.available) :
    action === 'anyway' ? !entry.group.requiresVerifiedFix : action === 'skip';
}

function focusedMapperReview(result, readOnly) {
  const review = result.details?.conflictReview;
  if (!review?.groups?.length || (readOnly && !review.pending)) return null;
  const decisions = structuredClone(review.decisions ?? { groups: {}, players: {} });
  const entries = review.groups.flatMap(group => {
    const variants = new Map(group.variants.map(variant => [variant.id, variant]));
    return group.players.map(player => ({ player, group, variant: variants.get(player.variantId) }));
  });
  const choice = entry => decisions.players[entry.player.row] ?? decisions.groups[entry.group.id] ?? (review.pending ? '' : 'fix');
  const unresolved = () => entries.filter(entry => !choice(entry) || choice(entry) === 'fix' && !entry.variant?.available).length;
  return {entries, decisions, choice, unresolved, enabled: !readOnly, pending: review.pending,
    readyPlayers: review.readyPlayers};
}

function focusedMapperBody(row, conflict, mapper) {
  const { group, variant, player } = conflict;
  const requested = reviewEquipmentEdits(row);
  if (!mapper.pending && row.conflictDecision === 'fix') {
    return `<p class="focused-review-reason"><strong>Verified fit included.</strong> The refreshed preview includes the outfit adjustments below.</p>${reviewComparison(requested)}`;
  }
  if (!mapper.pending && row.brandOverride) return `<p class="focused-review-reason"><strong>Requested brand approved.</strong> ${escapeHtml(row.brandOverride.teamBrand)} team.</p>${reviewComparison(requested)}`;
  const additional = (variant?.changes ?? []).map(change => ({label:mapperSlotLabel(change.slot),...change}));
  const edits = [...requested,...additional.map(change => ({...change,label:change.label + ' (proposed fix)'}))];
  const ruleIndexes = player.ruleIndexes ?? [];
  const actions = mapperReviewChoices.filter(([action]) => (action !== 'fix' || variant?.available) &&
    (action !== 'anyway' || !group.requiresVerifiedFix) && (action !== 'brand' || group.brandOverride));
  return `<p class="focused-review-reason focused-conflict"><strong>${group.brandOverride ? 'Team brand mismatch.' : group.requiresVerifiedFix ? 'Blocked until reviewed.' : 'Equipment conflict.'}</strong> ${escapeHtml(group.reason)}</p>
    ${group.brandOverride ? `<p class="focused-review-reason">${reviewNumber(group.players.length)} affected ${group.players.length===1?'player':'players'} · ${escapeHtml(group.brandOverride.teamBrand)} team</p>` : variant?.available ? '' :
      `<p class="focused-review-reason focused-conflict">No verified fix. ${escapeHtml(variant?.reason ?? group.reason)}</p>`}
    ${mapper.enabled ? `<div class="focused-mapper-actions" role="group" aria-label="Conflict choice for this player">
      ${actions.map(([action,label]) => `<button class="button secondary" data-fr-conflict-choice="${action}" type="button"
      aria-pressed="${mapper.choice(conflict) === action}">${label}</button>`).join('')}
      ${ruleIndexes.map(ruleIndex => `<button class="button secondary" type="button" data-mapper-conflict-rule="${ruleIndex}">Edit Rule${ruleIndexes.length > 1 ? ' ' + (ruleIndex + 1) : ''}</button>`).join('')}
    </div>` : ''}
    ${reviewComparison(edits)}
    ${mapper.enabled ? '<div class="focused-mapper-actions"><button class="button secondary" type="button" data-mapper-review-conflicts>Group Choices &amp; Exceptions</button></div>' : ''}`;
}

function focusedReviewScope(output, result, page, view) {
  const workspace = output.closest('.ui-results-workspace');
  const bar = workspace?.querySelector('.preview-apply-bar');
  if (result.mode === 'apply') {
    const message = output.querySelector('[data-run-message]');
    const mapperChanges = result.resultKind === 'equipment-mapper' ? result.details?.impact?.changing : undefined;
    const count = Number.isFinite(mapperChanges) ? {value:mapperChanges,label:mapperChanges === 1 ? 'Player changed' : 'Players changed'} : runPrimaryMetrics(result)[0];
    if (message) message.textContent = [count && `${reviewNumber(count.value)} ${count.label.toLowerCase()}`,
      result.backupPath && 'Backup created'].filter(Boolean).join(' · ') || message.textContent;
  }
  if (!bar) return;
  const button = bar.querySelector('button');
  const title = bar.querySelector('strong');
  const note = bar.querySelector('span');
  const summaryCount = result.summary?.find(entry => /^(?:players (?:changed|updated|regenerated|to replace)|nil flags (?:to change|changed)|changes proposed)$/i.test(entry.label))?.value;
  const count = Number(result.details?.changedPlayers ?? result.details?.impact?.changing ?? summaryCount ?? result.details?.totalPreviewRows ?? page.totalPreviewRows);
  const blocking = result.details?.canApply === false || view.blocked;
  const automaticCount = result.details?.automaticFits?.players ?? 0;
  const automaticScope = automaticCount ? ` · ${reviewNumber(automaticCount)} with automatic fits` : '';
  const conflictAction = bar.querySelector('[data-fr-update-conflicts]');
  if (view.mapper?.enabled && (view.mapper.pending || view.mapperDirty)) {
    const conflicts = view.mapper.entries.length;
    const unresolved = view.mapper.unresolved();
    const update = conflictAction ?? document.createElement('button');
    update.type = 'button';
    update.className = 'button';
    update.dataset.frUpdateConflicts = '';
    update.textContent = view.mapperDirty && unresolved === 0 ? 'Update Preview' : `Review ${reviewNumber(unresolved || conflicts)} Conflict${(unresolved || conflicts) === 1 ? '' : 's'}`;
    update.onclick = () => {
      if (!view.mapperDirty || unresolved) {
        view.openFirstConflict();
      } else {
        update.disabled = true;
        output.dispatchEvent(new CustomEvent('focused-mapper-update', {detail:view.mapper.decisions}));
      }
    };
    const ready = view.mapper.readyPlayers;
    const pending = view.mapperDirty ? unresolved : conflicts;
    const headline = pending ? `${reviewNumber(pending)} ${pending === 1 ? 'player needs review' : 'players need review'}` :
      `${reviewNumber(conflicts)} conflict ${conflicts === 1 ? 'decision' : 'decisions'} ready`;
    title.textContent = `${headline}${Number.isFinite(ready) ? ` · ${reviewNumber(ready)} other player${ready === 1 ? '' : 's'} ready` : ''}${automaticScope}`;
    note.textContent = unresolved ? 'Choose how to handle each remaining conflict.' :
      'Update Preview to confirm the reviewed changes before Apply.';
    button.hidden = true;
    if (!conflictAction) bar.append(update);
  } else if (view.emptyRun) {
    conflictAction?.remove();
    button.hidden = true;
    title.textContent = 'No changes to apply';
    note.textContent = 'The save is unchanged.';
    if (!bar.querySelector('[data-fr-empty-edit]')) {
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'button';
      edit.dataset.frEmptyEdit = '';
      edit.textContent = 'Edit Setup';
      edit.onclick = () => workspace.querySelector('.dedicated-preview-header > button')?.click();
      bar.append(edit);
    }
  } else if (result.mode === 'preview') {
    conflictAction?.remove();
    button.hidden = false;
    button.textContent = count ? `Apply to ${reviewNumber(count)} Player${count === 1 ? '' : 's'}` : 'Apply';
    const filtered = page.totalMatches < page.totalPreviewRows;
    title.textContent = `${reviewNumber(page.totalMatches)} matching · ${blocking ? 'Apply unavailable' : `${reviewNumber(count)} will change${filtered ? ' in total' : ''}`}${automaticScope}`;
    note.textContent = blocking ? 'Resolve the issue above, then build a new preview.' : count ? 'A backup will be created.' : 'There are no changes to apply.';
    if (result.resultKind === 'player-dna' && !blocking && count && page.totalPreviewRows > count) {
      const unchanged = page.totalPreviewRows - count;
      note.textContent = `${reviewNumber(unchanged)} unchanged across this run · A backup will be created.`;
    }
    if (result.resultKind === 'roster-generator' && count && !blocking) note.textContent += ' This replaces players on the selected teams' +
      (result.details.statisticsReset ? ' and resets their season and career stats.' : '.');
    if (view.real?.enabled) {
      const breakdown = realReviewCounts(view.real);
      button.textContent = breakdown.length === 1 ? `Apply ${breakdown[0]}` : 'Apply Selected Changes';
      title.textContent = `${reviewNumber(page.totalMatches)} matching · ${reviewNumber(view.real.chosen.size)} selected across all teams${view.real.outside ? ` · ${reviewNumber(view.real.outside)} outside this view` : ''}`;
      if (!blocking) note.textContent = breakdown.length ? [...breakdown,'A backup will be created.'].join(' · ') : 'Select a player change to apply.';
      button.disabled = !view.real.chosen.size;
    }
    if (view.schedule?.enabled) {
      const included = game => game.affected && !view.schedule.omitted.has(game.row);
      const games = view.schedule.games.filter(included).length;
      const here = page.matchingGames.filter(included).length;
      title.textContent = blocking ? 'Apply unavailable' :
        `${reviewNumber(here)} of ${reviewNumber(page.totalMatches)} matching games will change · ${reviewNumber(games)} total`;
      button.textContent = `Apply to ${reviewNumber(games)} Game${games === 1 ? '' : 's'}`;
      if (!blocking) note.textContent = games ? 'A backup will be created.' : 'There are no games to update.';
      button.disabled = !games;
    }
    bar.hidden = false;
    if (blocking || count === 0 && !view.real?.enabled && !view.schedule?.enabled) button.disabled = true;
  } else {
    conflictAction?.remove();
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
  if (view.mapper?.pending) view.filters.reviewQueue = 'conflicts';
  output.focusedMapperDraft = view.mapper?.decisions;
  const conflictRows = new Map(view.mapper?.entries.map(entry => [String(entry.player.row), entry]));
  const allRows = archive?.rows ?? details.changes ?? [];
  view.real = result.resultKind === 'real-players' ? focusedRealPlayerState(result,allRows,!readOnly && result.mode==='preview' && Boolean(result.planId)) : null;
  view.schedule = result.resultKind === 'automatic-force-win' ? focusedScheduleState(result,allRows,!readOnly && result.mode==='preview' && Boolean(result.planId)) : null;
  if (view.schedule?.weeks.length) view.filters.week = String(view.schedule.games.find(game=>game.affected)?.week ?? view.schedule.weeks[0]);
  const index = live || view.real || view.schedule ? null : ToolkitPreviewPages.createIndex(allRows,{groupByPlayer:result.resultKind === 'team-boost'});
  const overview = details.equipmentOverview;
  const fixes = result.resultKind === 'equipment-patcher' ? overview?.byFix ?? overview?.byType ?? [] : [];
  const fixLabel = overview?.byFix ? 'Fix' : 'Slot';
  const facets = archive?.facets ?? details.previewFacets ?? Object.fromEntries(ToolkitPreviewPages.FIELDS.map(field =>
    [field,[...new Set(allRows.map(row => row[field]).filter(Boolean))].sort()]));
  const equipment = focusedEquipmentKinds.has(result.resultKind);
  const automaticFits = details.automaticFits;
  const initial = index ? ToolkitPreviewPages.page(index, {size: 100}) : {
    changes: details.changes ?? [], totalMatches: details.totalMatches ?? details.totalPreviewRows ?? details.changes?.length ?? 0,
    totalPreviewRows: details.totalPreviewRows, previewPage: details.previewPage
  };
  const hasAttention = !(view.mapper?.pending && view.mapper.enabled) &&
    (result.mode !== 'preview' || status.tone !== 'neutral' || details.canApply === false || details.totalPreviewRows === 0);
  const saveName = escapeHtml(reviewSaveName(archive?.entry.inputPath ?? result.savePath));
  const reviewTitle = details.cleanupMods ? 'Mod cleanup' : focusedReviewHeadings[result.resultKind];
  const heading = escapeHtml(reviewTitle);
  const date = archive ? escapeHtml(formatDate(archive.entry.timestamp)) : '';
  const issues = runIssues(result);
  view.blocked = issues.blocked.length > 0;
  view.emptyRun = !readOnly && result.mode === 'preview' && !view.blocked &&
    ['No Changes Needed','Changes Skipped'].includes(status.title);
  const attention = issues.blocked[0] ?? (details.totalPreviewRows === 0 ? issues.warnings[0] : undefined) ?? status.message;
  output.innerHTML = `<section class="focused-review" data-fr-view="list" data-run-result${view.emptyRun ? ' data-fr-empty-run' : ''}>
    ${readOnly ? `<header class="focused-archive-header"><div><p class="focused-review-state">${result.mode === 'apply' ? 'Applied' : 'Saved Preview'}</p><h1>${heading}</h1><p>${saveName} · ${date}</p></div><button class="button secondary" id="back-to-history">History</button></header>` : ''}
    ${hasAttention ? `<div class="focused-review-status" role="status"><strong data-run-status>${escapeHtml(status.title)}</strong> <span data-run-message>${escapeHtml(attention)}</span></div>` : '<div class="focused-review-status" role="status" hidden><strong data-run-status></strong> <span data-run-message></span></div>'}
    <div class="focused-review-tools">
          ${view.mapper?.pending ? `<div class="focused-review-modes" role="group" aria-label="Mapper decision queue">
            <button type="button" class="button secondary" data-fr-queue="conflicts" aria-pressed="true">Needs Review · ${reviewNumber(view.mapper.entries.length)}</button>
            <button type="button" class="button secondary" data-fr-queue="ready" aria-pressed="false">Ready · ${reviewNumber(view.mapper.readyPlayers)}</button><button type="button" class="button secondary" data-fr-queue="" aria-pressed="false">All Players</button></div>` : ''}
          ${fixes.length ? `<div class="focused-review-modes" role="group" aria-label="Browse fixes"><button type="button" class="button secondary" data-fr-mode="player" aria-pressed="true">By Player</button><button type="button" class="button secondary" data-fr-mode="fix" aria-pressed="false">By ${fixLabel}</button></div>
          <label class="focused-review-fix" hidden>${fixLabel} <select data-fr-fix>${focusedReviewOptions(fixes.map(fix => [fix.type, fix.title ?? equipmentCorrectionTitle(fix.type)]), fixes[0].type)}</select></label>` : ''}
          ${view.schedule?.weeks.length ? `<label class="focused-review-fix">Week<select data-fr-facet="week">${focusedReviewOptions([['','All weeks'],...view.schedule.weeks.map(week => [String(week),'Week '+week])],view.filters.week)}</select></label>` : ''}
          ${result.resultKind === 'roster-generator' && facets.team?.length ? `<label class="focused-review-fix">Team<select data-fr-facet="team">${focusedReviewOptions([['','All teams'],...facets.team.map(team=>[team,team])])}</select></label>` : ''}
          <div class="focused-review-search"><input class="input" type="search" aria-label="Search review" placeholder="${equipment ? 'Search players or equipment' : view.schedule ? 'Search matchups' : 'Search players or teams'}" data-fr-search></div>
          <details class="focused-review-filters focused-review-menu"><summary>Filters</summary><div>
            ${view.schedule ? focusedScheduleFilters(view.schedule) : ''}
            ${(view.schedule ? [] : view.real ? [['team','Team']] : [['team','Team'], ['position','Position'], ['classYear','Class year']]).filter(([key]) => facets[key]?.length && !(key==='team' && result.resultKind==='roster-generator'))
              .map(([key,label]) => `<label>${label}<select data-fr-facet="${key}">${focusedReviewOptions([['','Any'],...facets[key].map(value => [value,value])])}</select></label>`).join('')}
            ${view.real ? `<label>Change type<select data-fr-facet="action">${focusedReviewOptions([['','Any'],...Object.entries(realPlayerActionLabels).filter(([action]) => action !== 'real-replace' || view.real.rows.some(row => row.replacementKind === 'real-player'))])}</select></label>` : ''}
            ${view.schedule ? '' : `<label>Sort<select data-fr-sort>${focusedReviewOptions([['',view.real ? 'Preview order' : 'Team and player'],['overall-desc','Highest overall'],['overall-asc','Lowest overall'],...(view.real ? [['name','Name']] : [])])}</select></label>`}
          </div></details>
      ${view.real?.enabled ? '<details class="focused-review-filters focused-review-menu" data-fr-bulk><summary>Selection</summary><div></div></details>' : ''}
      ${view.mapper?.enabled && view.mapper.pending ? `<details class="focused-review-filters focused-review-menu" data-fr-mapper-menu><summary>Batch Choices</summary><div>
        ${[['fix','Fix Verified'],['skip','Skip All'],['anyway','Keep Eligible']].map(([action,label]) => {
          const count = view.mapper.entries.filter(entry => mapperBulkEligible(action,entry)).length;
          return `<button type="button" class="button secondary" data-fr-mapper-bulk="${action}" ${count ? '' : 'disabled'}>${label} · ${reviewNumber(count)}</button>`;
        }).join('')}
        <p class="focused-review-tally">Fix and Keep apply only where allowed.</p>
      </div></details>` : ''}
      ${automaticFits?.players ? `<details class="focused-review-filters focused-review-menu" data-fr-automatic><summary>Automatic Fits · ${reviewNumber(automaticFits.players)}</summary><div>
        ${automaticFits.groups.map(group => `<button type="button" class="button secondary" data-fr-automatic-fit="${escapeHtml(group.id)}"
          aria-label="${escapeHtml(`Show ${reviewNumber(group.players)} players with ${group.before} changed to ${group.after}`)}">
          ${escapeHtml(group.before)} → ${escapeHtml(group.after)} · ${reviewNumber(group.players)}</button>`).join('')}
      </div></details>` : ''}
      <div class="focused-review-chips" data-fr-chips hidden></div>
    </div>
    ${details.animationCapacity ? `<p class="focused-review-tally focused-selection-note">
      Animation slots after changes · ${reviewNumber(details.animationCapacity.used)} used ·
      ${reviewNumber(details.animationCapacity.free)} available to Player DNA · ${reviewNumber(details.animationCapacity.skipped)} players skipped for space
      ${details.animationCapacity.regularFree === undefined ? '' : ` · ${reviewNumber(details.animationCapacity.regularFree)} regular slots left for in-game edits`}
    </p>` : ''}
    <div class="focused-review-grid">
      <section class="focused-review-list" aria-label="Review records">
        <div class="focused-review-list-heading">
          <p class="focused-review-tally" data-fr-tally aria-live="polite"></p>
          ${view.real?.enabled ? '<button type="button" class="button secondary" data-fr-matching hidden></button>' : ''}
        </div>
        ${view.real?.enabled ? '<p class="focused-review-tally focused-selection-note" data-fr-selection-note hidden></p>' : ''}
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
    header.querySelector('h2').textContent = reviewTitle;
    const protection = details.protection?.enabled ?? details.protectOriginalEaPlayers;
    const chrome = !readOnly && header.closest('#focused-workspace')?.querySelector('#focused-workspace-header');
    const context = chrome && chrome.querySelector('#focused-workspace-context')?.textContent.trim();
    const scope = [reviewSaveName(result.savePath), details.cleanupMods ? [details.cleanupMods, details.cleanupSkipped ? reviewNumber(details.cleanupSkipped)+' skipped' : ''].filter(Boolean).join(' · ') : context && /^Using /i.test(context) ? context : '', typeof protection === 'boolean' ? 'EA protection ' + (protection ? 'on' : 'off') : ''].filter(Boolean).join(' · ');
    const subtitle = header.querySelector('p');
    if (subtitle) {
      subtitle.hidden = false;
      subtitle.textContent = scope;
    }
    const edit = header.querySelector('button');
    if (edit) edit.textContent = 'Edit Setup';
    // Keep the original workspace controls intact for setup and error recovery.
    // Closing is delegated to the workspace, including the compact review header.
    if (chrome && !header.querySelector('.review-close')) {
      const close = chrome.querySelector('[data-focused-close]').cloneNode(true);
      close.classList.add('review-close');
      header.append(close);
      const icon = chrome.querySelector('.focused-workspace-icon').cloneNode(true);
      icon.classList.add('review-icon');
      header.prepend(icon);
    }
    if (chrome) {
      const heading = header.querySelector('h2');
      heading.tabIndex = -1;
      requestAnimationFrame(() => {
        if (!heading.isConnected || !heading.getClientRects().length) return;
        const active = document.activeElement;
        if (active === document.body || chrome.contains(active)) heading.focus({preventScroll:true});
      });
    }
  }
  const root = output.querySelector('.focused-review');
  const records = root.querySelector('[data-fr-records]');
  const pages = root.querySelector('[data-fr-pages]');
  const inspect = root.querySelector('[data-fr-inspect]');
  for (const menu of root.querySelectorAll('.focused-review-menu')) {
    menu.addEventListener('focusout', event => {
      if (event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false;
    });
    menu.addEventListener('keydown', event => {
      if (!menu.open || event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      menu.open = false;
      menu.querySelector('summary').focus({preventScroll:true});
    });
  }
  const runDetails = root.querySelector('[data-fr-run-template]').content.firstElementChild.cloneNode(true);
  const settingsNode = workspace?.resultSettingsNode;
  if (settingsNode) runDetails.querySelector('[data-result-settings]')?.append(settingsNode);
  bindReportActions(runDetails, error => showError(error, output));
  runDetails.querySelectorAll('[data-open]').forEach(button => button.addEventListener('click',
    () => window.cfbToolkit.openPath(button.dataset.open).catch(error => showError(readableError(error), output))));
  bindModelHelp(runDetails);
  if (result.resultKind === 'roster-generator') runDetails.querySelector('.run-details-body').insertAdjacentHTML('beforeend',rosterDepthReview(result));
  let currentPage = initial, timer;
  let inspectedRow, listScroll = 0;
  records.addEventListener('scroll', () => {
    if (records.clientHeight) listScroll = records.scrollTop;
  }, {passive:true});

  function drawDetail(row) {
    inspectedRow = row;
    if (!row) {
      const hadDetailFocus = inspect.contains(document.activeElement);
      root.dataset.frView = 'list';
      inspect.innerHTML = view.emptyRun ? '' : `<p class="focused-review-empty">${escapeHtml(currentPage.totalMatches ? 'Choose a record to inspect its changes.' : view.query || Object.values(view.filters).some(Boolean) ? 'No changes match these filters.' : runIssues(result).warnings[0] ?? status.message)}</p>`;
      if (!view.emptyRun && !currentPage.totalMatches && view.query) {
        inspect.insertAdjacentHTML('beforeend', '<button type="button" class="button secondary" data-fr-clear-search>Clear Search</button>');
      }
      if (hadDetailFocus) root.querySelector('[data-fr-search]').focus({preventScroll:true});
    } else {
      const conflict = conflictRows.get(reviewRowKey(row));
      const title = `<div class="focused-review-person-name"><h3 tabindex="-1">${escapeHtml(reviewPlayerLabel(row))}</h3><p class="focused-review-meta">${escapeHtml(reviewPlayerMeta(row, view.schedule))}</p></div>`;
      const crest = row.team ? `<img class="focused-review-crest" data-team-logo src="${forceLogoUrl(row.team)}" alt="">` : '';
      const branded = view.real && row.team;
      const art = readOnly ? state.savedReview?.artwork : state.artwork;
      const background = branded ? `<img class="focused-review-team-art" src="${art?.[row.team.trim().toLowerCase()]?.header ?? teamHeaderUrl(row.team)}" alt="">` : '';
      inspect.innerHTML = `<header class="focused-review-person${branded ? ' has-team-art' : ''}">${background}${crest}${title}
        <button type="button" class="button secondary focused-review-back" data-fr-back aria-label="Back to list"><span aria-hidden="true">←</span> List</button></header>
      ${conflict ? focusedMapperBody(row, conflict, view.mapper) : equipment ? reviewEquipmentBody(row, result, view.filters.fix) :
          view.schedule ? focusedScheduleBody(row,view.schedule,result.mode==='apply') : playerComparison(row, result)}`;
      if (result.resultKind === 'roster-generator') {
        const selected = {...result,details:{...details,changes:[row]}};
        bindRosterGeneratorDetails(inspect,selected);
      }
      bindTeamLogoFallbacks(inspect);
    }
    inspect.append(runDetails);
  }

  function drawPage(page) {
    const focusedPage = pages.contains(document.activeElement) ? document.activeElement.dataset.frPage : null;
    currentPage = page;
    view.page = page.previewPage?.index ?? 0;
    const rows = page.changes;
    const row = rows.find(item => reviewRowKey(item) === view.selected) ?? rows[0];
    view.selected = row ? reviewRowKey(row) : '';
    records.innerHTML = rows.map((item, i) => `<div class="focused-review-record">${view.real?.enabled ?
      item.available ? `<label class="focused-review-selection"><input type="checkbox" data-fr-select="${i}" aria-label="${escapeHtml(item.replacementKind === 'real-player' ? `Include ${item.player}, replacing real player ${item.replaces}` : `Include ${item.player}`)}"></label>` :
        '<span class="focused-review-selection" aria-hidden="true"></span>' : ''}
      <button type="button" data-fr-row="${i}" aria-pressed="${item === row}">${item.team ? `<img class="focused-review-crest" data-team-logo src="${forceLogoUrl(item.team)}" alt="" loading="lazy">` : ''}
      <span><strong>${escapeHtml(reviewPlayerLabel(item))}</strong><small>${escapeHtml(reviewPlayerMeta(item, view.schedule))}</small>${conflictRows.has(reviewRowKey(item)) ?
        !view.mapper.pending && item.conflictDecision === 'fix' ? '<small>Verified fit included</small>' :
        `<small class="focused-conflict" data-fr-row-decision=${i}>${escapeHtml(mapperDecisionLabel(conflictRows.get(reviewRowKey(item))))}</small>` :
      result.resultKind === 'player-dna' && item.notices?.length ? `<small>${item.changes?.length ? 'Partial change' : 'Unchanged'} · See note</small>` :
      view.real ? `<small${item.replacementKind === 'real-player' ? ' class="focused-conflict"' : ''}>${escapeHtml(realPlayerReplacementLabel(item) || realPlayerActionLabels[item.action ?? 'unavailable'])}</small>` : item.automaticFits?.length ? '<small>Automatic fit included</small>' : ''}</span></button></div>`).join('');
    bindTeamLogoFallbacks(records);
    const info = page.previewPage;
    pages.hidden = !info || info.pages <= 1;
    pages.innerHTML = pages.hidden ? '' : `<button class="button secondary" type="button" data-fr-page="-1"${view.page === 0 ? ' disabled' : ''}>Previous</button><span>${reviewNumber(info.start)}–${reviewNumber(info.end)} of ${reviewNumber(info.total)}</span><button class="button secondary" type="button" data-fr-page="1"${view.page + 1 >= info.pages ? ' disabled' : ''}>Next</button>`;
    if (focusedPage) {
      const nextFocus = pages.querySelector(`[data-fr-page="${focusedPage}"]:enabled`) ??
        pages.querySelector('[data-fr-page]:enabled') ?? root.querySelector('[data-fr-search]');
      nextFocus.focus({preventScroll:true});
    }
    const fix = fixes.find(item => item.type === view.filters.fix);
    const subject = view.schedule ? 'game' : 'player';
    const tally = root.querySelector('[data-fr-tally]');
    const matchingLabel = `${reviewNumber(page.totalMatches)} matching ${subject}${page.totalMatches === 1 ? '' : 's'}`;
    const affected = fix && `${reviewNumber(fix.players)} affected by this ${fixLabel.toLowerCase()}`;
    tally.textContent = fix ? (fix.players === page.totalMatches ? affected : matchingLabel + ' · ' + affected) : matchingLabel;
    const chips = root.querySelector('[data-fr-chips]');
    const selectedFacets = [...root.querySelectorAll('[data-fr-facet]:not([data-fr-facet="week"])')]
      .filter(field => field.value).map(field => field.selectedOptions[0]?.textContent);
    const sortLabel = view.sort ? root.querySelector('[data-fr-sort]').selectedOptions[0]?.textContent : '';
    const fitGroup = automaticFits?.groups.find(group => group.id === view.filters.automaticFit);
    const active = [...selectedFacets,sortLabel,fitGroup && `${fitGroup.before} → ${fitGroup.after}`].filter(Boolean);
    chips.hidden = !active.length;
    chips.innerHTML = active.length ? `<span>${escapeHtml(active.join(' · '))}</span><button type="button" class="button secondary" data-fr-clear>Clear</button>` : '';
    drawDetail(row);
    syncSelections();
    focusedReviewScope(output, result, page, view);
  }

  function syncSelections() {
    if (!view.real?.enabled) return;
    const {chosen,lookup,matching,api} = view.real;
    const occupied = api.selectionBySlot(chosen,lookup);
    for (const input of records.querySelectorAll('[data-fr-select]')) {
      const row = currentPage.changes[Number(input.dataset.frSelect)];
      input.checked = chosen.has(row.id);
      const owner = occupied.get(row.slot);
      input.disabled = !input.checked && !api.canSelect(row,owner);
      input.title = input.disabled ? 'A selected change already uses this roster slot.' :
        !input.checked && owner ? 'Selecting this replacement drops the rating update for the outgoing player.' : '';
    }
    const additions = api.eligibleAdditions(matching, chosen, lookup);
    const matchingSelected = matching.filter(row => chosen.has(row.id)).length;
    const matchingAction = root.querySelector('[data-fr-matching]');
    matchingAction.hidden = !additions.length && !matchingSelected;
    matchingAction.dataset.frBulkAction = additions.length ? 'matching-all' : 'clear-matching';
    matchingAction.textContent = additions.length ? 'Select Matching' : 'Clear Matching';
    matchingAction.setAttribute('aria-label', additions.length ? `Select ${reviewNumber(additions.length)} matching changes` : `Clear ${reviewNumber(matchingSelected)} matching selections`);
    view.real.outside = chosen.size - matchingSelected;
    const note = root.querySelector('[data-fr-selection-note]');
    const alternatives = view.real.rows.some(row => row.available && !chosen.has(row.id) && occupied.has(row.slot));
    note.hidden = !alternatives;
    note.textContent = alternatives ? 'Only one player can fill each roster slot.' : '';
    focusedRealBulk(root.querySelector('[data-fr-bulk]'),view.real);
  }

  function mapperDecisionLabel(entry) {
    const action = view.mapper.choice(entry);
    if (action === 'skip') return 'Will skip';
    if (action === 'anyway') return 'Keep conflict';
    if (action === 'brand') return 'Use requested brand';
    if (entry.group.brandOverride) return 'Team brand mismatch';
    if (action === 'fix') return 'Use verified fix';
    return !entry.variant?.available ? 'No verified fix' : 'Verified fix available';
  }

  function refreshMapperDecisions() {
    for (const label of records.querySelectorAll('[data-fr-row-decision]')) {
      const row = currentPage.changes[Number(label.dataset.frRowDecision)];
      label.textContent = mapperDecisionLabel(conflictRows.get(reviewRowKey(row)));
    }
    view.mapperDirty = true;
    drawDetail(inspectedRow);
    focusedReviewScope(output,result,currentPage,view);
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
      const next = view.schedule ? focusedSchedulePage(view.schedule,view,page) : view.real ? realPage(page) : live
        ? await window.cfbToolkit.searchPreview({ planId: result.planId, ...options, groupByPlayer:result.resultKind === 'team-boost' })
        : ToolkitPreviewPages.page(index, options);
      if (!root.isConnected || version !== view.request) return;
      listScroll = records.scrollTop = 0;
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
      if (result.mode === 'preview' && !result.details.canApply) addReviewRebuildAction(output, problem);
    } finally {
      if (version === view.request) root.removeAttribute('aria-busy');
    }
  }

  function refresh(page = 0, delay = 0) {
    clearTimeout(timer);
    const version = ++view.request;
    if (!delay && (!live || view.real || view.schedule)) {
      requestPage(page, version);
    } else {
      timer = setTimeout(() => requestPage(page, version), delay);
    }
  }

  root.addEventListener('input', event => {
    if (!event.target.matches('[data-fr-search]')) return;
    view.query = event.target.value;
    refresh(0, 150);
  });
  root.addEventListener('change', event => {
    const input = event.target;
    if (input.matches('[data-fr-leave]') && inspectedRow) {
      if (input.checked) view.schedule.omitted.add(inspectedRow.row);
      else view.schedule.omitted.delete(inspectedRow.row);
      result.details.leaveUnchangedRows = [...view.schedule.omitted];
      const index = currentPage.changes.indexOf(inspectedRow);
      const meta = records.querySelector(`[data-fr-row="${index}"] small`);
      if (meta) meta.textContent = reviewPlayerMeta(inspectedRow, view.schedule);
      drawDetail(inspectedRow);
      inspect.querySelector('[data-fr-leave]')?.focus({preventScroll:true});
      focusedReviewScope(output,result,currentPage,view);
      if (view.filters.outcome) refresh(view.page);
      return;
    }
    if (input.matches('[data-fr-select]')) {
      const row = currentPage.changes[Number(input.dataset.frSelect)];
      view.real.api.selectRow(view.real.chosen,view.real.lookup,row,input.checked);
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
      if (root.dataset.frView === 'list') listScroll = records.scrollTop;
      root.dataset.frView = 'detail';
      inspect.scrollTop = 0;
      drawDetail(row);
      inspect.querySelector('h3')?.focus({preventScroll:true});
    } else if (button.matches('[data-fr-back]')) {
      root.dataset.frView = 'list';
      records.scrollTop = listScroll;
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
    } else if (button.matches('[data-fr-queue]')) {
      view.filters.reviewQueue = button.dataset.frQueue;
      delete view.filters.automaticFit;
      root.querySelectorAll('[data-fr-queue]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      refresh();
    } else if (button.matches('[data-fr-automatic-fit]')) {
      view.filters.automaticFit = button.dataset.frAutomaticFit;
      if (view.mapper?.pending) {
        view.filters.reviewQueue = 'ready';
        root.querySelectorAll('[data-fr-queue]').forEach(item => item.setAttribute('aria-pressed',String(item.dataset.frQueue === 'ready')));
      }
      const menu = button.closest('details');
      menu.open = false;
      menu.querySelector('summary').focus({preventScroll:true});
      refresh();
    } else if (button.matches('[data-fr-clear-search]')) {
      const search = root.querySelector('[data-fr-search]');
      view.query = search.value = '';
      search.focus();
      refresh();
    } else if (button.matches('[data-fr-clear]')) {
      view.query = view.sort = '';
      view.filters = Object.fromEntries(Object.entries(view.filters).filter(([key]) => ['fix','week','reviewQueue'].includes(key)));
      root.querySelectorAll('[data-fr-search],[data-fr-facet]:not([data-fr-facet="week"]),[data-fr-sort]').forEach(item => item.value = '');
      root.querySelector('[data-fr-search]').focus();
      refresh();
    } else if (button.matches('[data-fr-outfit]') && inspectedRow) {
      openQuickstartOutfit(inspectedRow);
    } else if (button.matches('[data-fr-bulk-action]')) {
      const menu = button.closest('details');
      if (await focusedRealBulkAction(button,view.real,root) && root.isConnected) {
        syncSelections();
        if (menu) menu.open = false;
        const next = menu?.querySelector('summary') ?? (button.hidden ? root.querySelector('[data-fr-bulk] summary') : button);
        next?.focus({preventScroll:true});
        focusedReviewScope(output,result,currentPage,view);
      }
    } else if (button.matches('[data-fr-conflict-choice]') && inspectedRow) {
      const entry = conflictRows.get(reviewRowKey(inspectedRow));
      view.mapper.decisions.players[entry.player.row] = button.dataset.frConflictChoice;
      refreshMapperDecisions();
      inspect.querySelector(`[data-fr-conflict-choice="${button.dataset.frConflictChoice}"]`)?.focus();
    } else if (button.matches('[data-fr-mapper-bulk]')) {
      const action = button.dataset.frMapperBulk;
      const eligible = view.mapper.entries.filter(entry => mapperBulkEligible(action,entry));
      if (action === 'anyway' && !await appConfirm('Keep Eligible Conflicts?', `${reviewNumber(eligible.length)} players keep their known equipment conflicts. Changes that require a verified fit still need a decision.`, 'Keep Eligible Conflicts', 'Update Preview and confirm again before the save is written.')) return;
      if (!root.isConnected) return;
      for (const entry of eligible) view.mapper.decisions.players[entry.player.row] = action;
      refreshMapperDecisions();
      const menu = button.closest('details');
      menu.open = false;
      menu.querySelector('summary').focus({preventScroll:true});
    }
  });
  view.openFirstConflict = () => {
    const entry = view.mapper.entries.find(item => !view.mapper.choice(item) || view.mapper.choice(item) === 'fix' && !item.variant?.available) ?? view.mapper.entries[0];
    const player = currentPage.changes.find(row => reviewRowKey(row) === String(entry.player.row));
    root.dataset.frView = 'detail';
    if (player) {
      const button = records.querySelector(`[data-fr-row="${currentPage.changes.indexOf(player)}"]`);
      button?.click();
    } else {
      root.querySelector('[data-fr-search]').value = entry.player.player;
      view.query = entry.player.player;
      view.filters = {reviewQueue:'conflicts'};
      root.querySelectorAll('[data-fr-queue]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.frQueue==='conflicts')));
      root.querySelectorAll('[data-fr-facet]').forEach(input => input.value = '');
      view.selected = String(entry.player.row);
      refresh();
    }
  };
  const opening = view.mapper?.pending ? {...initial,changes:initial.changes.filter(row => row.compatibilityReason),totalMatches:view.mapper.entries.length} : initial;
  drawPage(view.schedule ? focusedSchedulePage(view.schedule,view,0) : view.real ? realPage(0) : opening);
  if (live && result.resultKind === 'team-boost') refresh();
  if (view.mapper?.pending) refresh();
  const reviewHeading = header?.querySelector('h2') ?? root.querySelector('.focused-archive-header h1');
  requestAnimationFrame(() => {
    const active = document.activeElement;
    if (!root.isConnected || !reviewHeading?.getClientRects().length ||
        active && active !== document.body && !active.closest('[hidden]')) return;
    reviewHeading.tabIndex = -1;
    reviewHeading.focus({preventScroll:true});
  });
  return true;
}

function reviewRecovery(error, needsRefresh) {
  if (/donor file changed/i.test(error?.message ?? '')) return 'donor';
  if (needsRefresh || /save(?: file)? (?:has )?changed|dynasty in this file changed|source row.*changed/i.test(error?.message ?? '')) return 'save';
  return 'preview';
}

function addReviewRebuildAction(output, error) {
  const banner = output.querySelector('.focused-review-status');
  if (!banner) return;
  const workspace = output.closest('.ui-results-workspace');
  const preview = content.querySelector('#preview,#equipment-preview,#mapper-preview,#force-preview,#jersey-preview,#db-preview,#commentary-preview,#commentary-review-preview');
  const editSetup = workspace?.querySelector('.dedicated-preview-header > button');
  if (!preview && !editSetup) return;
  banner.hidden = false;
  if (banner.querySelector('[data-fr-rebuild]')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button secondary';
  button.dataset.frRebuild = '';
  const needsRefresh = () => Boolean(saveSettingsNeedRefresh && saveSettingsNeedRefresh.path === state.activeSave?.path);
  const recovery = reviewRecovery(error, needsRefresh());
  button.textContent = recovery === 'save' ? 'Refresh Active Save' : recovery === 'donor' || preview?.disabled || !preview ? 'Edit Setup' : 'Rebuild Preview';
  button.addEventListener('click', async () => {
    if (recovery === 'save' || needsRefresh()) {
      button.disabled = true;
      try { await refreshActiveSaveSettings(); }
      finally { if (button.isConnected) button.disabled = false; }
    } else if (recovery === 'donor' || preview?.disabled || !preview) {
      editSetup?.click();
    } else {
      preview.click();
    }
  });
  banner.append(button);
  const apply = workspace?.querySelector('.preview-apply-bar button');
  if (apply) apply.disabled = true;
}
