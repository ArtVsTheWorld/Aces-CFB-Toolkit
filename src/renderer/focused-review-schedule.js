function focusedScheduleState(result, rows, enabled) {
  const games = rows.filter(row => Number(row.week) !== 15);
  const weeks = [...new Set(games.map(game => Number(game.week)))].sort((a,b) => a-b);
  const teams = [...new Set(games.flatMap(game => [game.homeTeam,game.awayTeam]).filter(Boolean))].sort();
  const omitted = new Set(result.details?.leaveUnchangedRows ?? []);
  return {games,weeks,teams,omitted,enabled};
}

function focusedSchedulePage(schedule, view, page) {
  const query = view.query.trim().toLowerCase();
  const filters = view.filters;
  const rows = schedule.games.filter(game => {
    const affected = game.affected && !schedule.omitted.has(game.row);
    return (!filters.week || String(game.week) === filters.week) &&
      (!filters.team || game.homeTeam === filters.team || game.awayTeam === filters.team) &&
      (!filters.outcome || filters.outcome === (affected ? 'affected' : 'untouched')) &&
      (!filters.mismatch || game.mismatch === filters.mismatch) &&
      (!filters.rivalry || game.rivalry) &&
      (!query || [game.homeTeam,game.awayTeam,game.favorite,forceDecisionTitle(game),game.reason]
        .some(value => String(value ?? '').toLowerCase().includes(query)));
  }).sort((a,b) => Number(b.affected)-Number(a.affected) || a.week-b.week || a.awayTeam.localeCompare(b.awayTeam));
  const total = rows.length, size = 50, pages = Math.max(1,Math.ceil(total/size));
  const index = Math.min(Math.max(0,page),pages-1), start = index*size, end = Math.min(total,start+size);
  return {changes:rows.slice(start,end),matchingGames:rows,totalMatches:total,totalPreviewRows:schedule.games.length,
    previewPage:{index,pages,start:total ? start+1 : 0,end,total}};
}

function focusedScheduleFilters(schedule) {
  return [
    ['team','Team',[['','Any team'],...schedule.teams.map(team => [team,team])]],
    ['outcome','Action',[['','Any status'],['affected','Affected only'],['untouched','Unchanged only']]],
    ['mismatch','Mismatch',[['','Any level'],...['small','medium','high','extreme'].map(level=>[level,level])]],
    ['rivalry','Rivalry',[['','Any matchup'],['yes','Rivalries only']]]
  ].map(([key,label,options]) => `<label>${label}<select data-fr-facet="${key}">${focusedReviewOptions(options)}</select></label>`).join('');
}

function focusedScheduleBody(row, schedule, applied) {
  const leftUnchanged = schedule.omitted.has(row.row);
  const current = row.existingForceWin ?? 'No force win';
  const proposal = leftUnchanged ? current : row.affected ? row.forcedWinner : row.status;
  const details = leftUnchanged ? 'You chose to leave this matchup unchanged.' : [row.reason, ...(row.strongestFactors ?? []).map(item => item.label ?? item.name)].filter(Boolean).join(' · ');
  return `<p class="focused-review-reason">${escapeHtml(details || row.status)}</p>
    ${reviewComparison([{label:'Force win',before:current,after:proposal},
      ...(row.resetWeekZero ? [{label:'Game result',before:'Engine pre-simmed',after:leftUnchanged ? 'Leave unchanged' : 'Reset for simulation'}] : [])],applied?['Previous','Written']:undefined)}
    ${schedule.enabled && row.affected ? `<label class="check-row focused-leave-matchup"><input type="checkbox" data-fr-leave${leftUnchanged?' checked':''}> Leave This Matchup Unchanged</label>` : ''}
    ${forceProjectionDetails(row)}`;
}
