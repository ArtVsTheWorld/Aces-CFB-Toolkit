function reviewPitchLabel(value) {
  return !value || /^Invalid_?$/i.test(value) ? 'None' : String(value).replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
}

function playerComparison(row, result) {
  const edit = (label, before, after) => ({label,before,after});
  const fieldValue = (key,value) => value == null || value === '' ? null : realPlayerProfileValue(key,value);
  const kind = result.resultKind;
  if (kind === 'real-players') {
    const action = row.action ?? (row.replaces ? 'replace' : '');
    const rating = change => edit(change.field === 'PlayerType' ? 'Archetype' : reviewFieldLabel(change.field),
      realPlayerProfileValue(change.field, change.before), realPlayerProfileValue(change.field, change.after));
    const edits = action === 'replace' ? [
      edit('Player',row.replaces,row.player),
      ...(row.outgoingPosition && row.outgoingPosition !== row.position ? [edit('Position',row.outgoingPosition,row.position)] : []),
      edit('Overall',displayRating(row.outgoingOverall),displayRating(row.overall)),
      ...(row.outgoingArchetype != null || row.archetype != null ? [edit('Archetype',fieldValue('PlayerType',row.outgoingArchetype),fieldValue('PlayerType',row.archetype))] : []),
      ...(row.appearance ? [edit('Appearance',null,row.appearance)] : []),
      ...(row.equipment ? [edit('Equipment',null,row.equipment)] : []),
      ...(row.incomingJersey != null ? [edit('Jersey',row.outgoingJersey == null ? null : '#' + row.outgoingJersey,'#' + row.incomingJersey)] : []),
      ...(row.nilCost != null ? [edit('NIL compensation',row.incomingJersey == null ? null : row.nilCost,row.nilCost)] : []),
      ...(row.baseNilValue != null ? [edit('Base NIL value',row.baseNilValue,row.baseNilValue)] : [])
    ] : action === 'ratings' ? (row.ratingChanges ?? []).map(rating) :
      action === 'protect' ? [edit('EA player protection','Off','On')] : [];
    const gear = row.equipmentChanges?.length ? `<details class="focused-review-extra"><summary>Equipment Changes</summary>
      <div>${reviewComparison(row.equipmentChanges.map(change => edit(change.type, change.currentValue, change.proposedValue)), ['Outgoing','Incoming'])}</div></details>` : '';
    const pair = action === 'replace' ? `<div class="focused-player-pair">
      <div><small>Outgoing</small><strong>${escapeHtml(row.replaces)}</strong></div>
      <div><small>Incoming</small><strong>${escapeHtml(row.player)}</strong></div></div>` : '';
    return `${realPlayerReplacementLabel(row) ? `<p class="focused-review-reason${row.replacementKind === 'real-player' ? ' focused-conflict' : ''}"><strong>${escapeHtml(realPlayerReplacementLabel(row))}</strong></p>` : ''}
      <p class="focused-review-reason">${escapeHtml(row.reason ?? row.status)}</p>
      ${pair}${edits.length ? reviewComparison(action === 'replace' ? edits.slice(1) : edits, action === 'replace' ? ['Outgoing','Incoming'] : undefined) : ''}
      ${[row.jerseyNote, row.equipmentNote].filter(Boolean).map(note => `<p class="focused-review-reason">${escapeHtml(note)}</p>`).join('')}${gear}`;
  }
  if (kind === 'player-dna') {
    const changes = row.changes ?? [];
    return `${changes.length ? reviewComparison(changes.map(change => edit(change.label,change.before,change.after))) : '<p>No changes for this player.</p>'}
      ${(row.notices ?? []).map(note => `<p class="focused-review-reason">${escapeHtml(note)}</p>`).join('')}`;
  }
  if (kind === 'roster-generator') {
    const before = row.before ?? {}, after = row.fields ?? {};
    const fields = [['Position','Position'],['JerseyNum','Jersey'],['SchoolYear','Class'],['PlayerType','Archetype'],
      ['TraitDevelopment','Development'],['OverallRating','Overall'],['PLYR_HOME_TOWN','Hometown']];
    const edits = [edit('Player',row.oldPlayer,row.player), ...fields.map(([key,label]) =>
      edit(label,fieldValue(key,before[key]),fieldValue(key,after[key])))];
    return `${reviewComparison(edits,['Outgoing','Generated'])}
      <details class="focused-review-extra"><summary>Player &amp; Generation Details</summary><div>
      <details class="tactile-disclosure" data-roster-details="fields" data-roster-row="${escapeHtml(row.row)}"><summary>Ratings &amp; Player Details</summary><div data-roster-detail-body></div></details>
      <details class="tactile-disclosure" data-roster-details="equipment" data-roster-row="${escapeHtml(row.row)}"><summary>Equipment &amp; Generation Details</summary><div data-roster-detail-body></div></details>
      ${row.backstory ? `<p><strong>${escapeHtml(row.backstory.title)}</strong><br>${escapeHtml(row.backstory.text)}</p>` : ''}
      ${row.brother ? `<p>Brother of ${escapeHtml(row.brother)}</p>` : ''}</div></details>`;
  }
  if (kind === 'team-boost') {
    const changes = row.changes ?? [row];
    const reason = displayRatingText(row.qualification ?? row.reason ?? 'The player qualified for the selected team boost.');
    const values = changes.map(change => {
      const label = change.label ?? reviewFieldLabel(change.rating);
      const delta = Number(change.newRating) - Number(change.oldRating);
      const annotation = currentRatingsDisplay() === 'hidden' || !Number.isFinite(delta) ? '' :
        `<span class="focused-rating-delta" data-direction="${delta > 0 ? 'increase' : delta < 0 ? 'decrease' : 'same'}">(${escapeHtml(displayRatingDelta(delta))})</span>`;
      return `<tr><th scope="row">${escapeHtml(label)}</th><td>${escapeHtml(displayRating(change.oldRating))}${annotation}</td></tr>`;
    }).join('');
    return `<p class="focused-review-reason">${escapeHtml(reason)}</p><table class="focused-comparison focused-rating-changes">
      <thead><tr><th scope="col">Rating</th><th scope="col">${result.mode === 'apply' ? 'Previous (change)' : 'Current (change)'}</th></tr></thead><tbody>${values}</tbody></table>`;
  }
  if (kind === 'commentary-id') {
    return `<p class="focused-review-reason">${escapeHtml([row.decision,commentaryMatchLabel(row.method,row.source),row.matchedName].filter(Boolean).join(' · '))}</p>${reviewComparison([edit('Commentary ID',row.currentId,row.proposedId)])}`;
  }
  if (kind === 'nil-toggle') {
    return reviewComparison([edit('NIL status',row.currentValue ? 'On' : 'Off',row.proposedValue ? 'On' : 'Off')]);
  }
  if (kind === 'dealbreaker-fixer') {
    return `<p class="focused-review-reason">${escapeHtml(displayRatingText(row.context))}</p>${reviewComparison([
      edit('Dealbreaker',row.currentValue,row.proposedValue),edit('Ideal pitch',reviewPitchLabel(row.currentPitch),reviewPitchLabel(row.proposedPitch))
    ])}`;
  }
  return `<p class="focused-review-reason">${escapeHtml([row.reason ?? 'Allocation rule',row.identity?.label,row.fallback ? 'Fallback allocation' : ''].filter(Boolean).join(' · '))}</p>
    ${reviewComparison([edit('Jersey number',row.oldNumber,row.newNumber)])}`;
}

function reviewFieldLabel(key) {
  return String(key ?? 'Attribute').replace(/[_-]/g,' ').replace(/([a-z])([A-Z0-9])/g,'$1 $2');
}

function realPlayerReplacementLabel(row) {
  if (row.replacementKind === 'real-player') return 'Real-player replacement';
  if (row.replacementKind === 'out-of-position') return 'Fictional reserve changes position';
  return '';
}

const realPlayerActionLabels = {replace:'Replacement','real-replace':'Real-player replacements only',ratings:'Rating update',protect:'EA protection',unavailable:'Unavailable'};

function focusedRealPlayerState(result, rows, enabled) {
  const api = ToolkitRealPlayerReview;
  const lookup = new Map(rows.map(row => [row.id,row]));
  const chosen = realPlayersSelections.get(result) ?? new Set();
  if (enabled && !realPlayersSelections.has(result)) {
    for (const row of api.eligibleAdditions(rows,chosen,lookup)) chosen.add(row.id);
    realPlayersSelections.set(result,chosen);
  }
  return {enabled,rows,chosen,lookup,api};
}

function realReviewCounts(real) {
  const counts = real.api.selectedCounts(real.chosen,real.lookup);
  const realCount = [...real.chosen].filter(id => real.lookup.get(id)?.replacementKind === 'real-player').length;
  return [[counts.replace-realCount,'fictional replacement'],[realCount,'real-player replacement'],[counts.ratings,'rating update'],[counts.protect,'protection update']]
    .filter(([count]) => count).map(([count,label]) => `${reviewNumber(count)} ${label}${count===1?'':'s'}`);
}

function focusedRealBulk(bulk, real) {
  if (!bulk || !real.enabled) return;
  const suggestions = real.api.recommendedAdditions(real.matching,real.chosen,real.lookup);
  const matching = real.api.ratingScope(real.matching,real.chosen,real.lookup);
  const ratings = real.api.ratingScope(real.rows,real.chosen,real.lookup);
  const clear = scope => scope.length && scope.every(id => real.chosen.has(id));
  const controls = [
    ['all','Select All', !real.api.eligibleAdditions(real.rows,real.chosen,real.lookup).length],
    ['clear-all','Clear All', !real.chosen.size]
  ];
  if (suggestions.length) controls.push(['top',`Add ${reviewNumber(suggestions.length)} Top-Rated Replacements`]);
  if (matching.length && matching.length < ratings.length) controls.push(['matching',`${clear(matching) ? 'Clear' : 'Select'} ${reviewNumber(matching.length)} Matching Rating Updates`]);
  if (ratings.length) controls.push(['dynasty',`${clear(ratings) ? 'Clear' : 'Select'} All ${reviewNumber(ratings.length)} Dynasty Rating Updates`]);
  bulk.querySelector('div').innerHTML = controls.map(([id,label,disabled]) =>
    `<button type="button" class="button secondary" data-fr-bulk-action="${id}"${disabled ? ' disabled' : ''}>${label}</button>`).join('') +
    '<p class="focused-review-tally">Select All and Clear All apply across all teams. Select real-player replacements individually.</p>';
}

async function focusedRealBulkAction(button, real, root) {
  const action = button.dataset.frBulkAction;
  if (action === 'all' || action === 'matching-all') {
    const scope = action === 'all' ? real.rows : real.matching;
    for (const row of real.api.eligibleAdditions(scope,real.chosen,real.lookup)) real.chosen.add(row.id);
  } else if (action === 'clear-matching') {
    for (const row of real.matching) real.chosen.delete(row.id);
  } else if (action === 'clear-all') {
    real.chosen.clear();
  } else if (action === 'top') {
    for (const row of real.api.recommendedAdditions(real.matching,real.chosen,real.lookup)) real.chosen.add(row.id);
  } else if (action === 'matching') {
    real.api.toggleRatings(real.chosen,real.api.ratingScope(real.matching,real.chosen,real.lookup),real.lookup);
  } else {
    const ratings = real.api.ratingScope(real.rows,real.chosen,real.lookup);
    const clear = ratings.every(id => real.chosen.has(id));
    const title = clear ? 'Clear Dynasty Rating Selections?' : 'Select All Dynasty Rating Updates?';
    const message = clear ? 'This clears rating selections across every team.' : `This selects ${reviewNumber(ratings.length)} rating updates across every team.`;
    if (!await appConfirm(title,message,clear ? 'Clear Ratings' : 'Select Dynasty Ratings') || !root.isConnected) return false;
    real.api.toggleRatings(real.chosen,ratings,real.lookup);
  }
  return true;
}
