// Additional pages reuse the shared session, preview, history and logo helpers.
const operationalPreparationRequests = new Map();

function prepareOperationalPage(tool) {
  const activeSave = state.activeSave;
  const fingerprint = activeSave.fingerprint;
  const key = `${tool.id}|${activeSave.path}`;
  const request = (operationalPreparationRequests.get(tool.id) ?? 0) + 1;
  operationalPreparationRequests.set(tool.id, request);
  const current = () => state.activeSave === activeSave && state.activeSave.fingerprint === fingerprint && state.page === tool.id && !state.saveLoading
    && operationalPreparationRequests.get(tool.id) === request;
  const prepare = async () => {
    const cached = state.prepared.get(key);
    if (cached) return cached;
    const prepared = await window.cfbToolkit.prepareTool({ toolId: tool.id, savePath: activeSave.path });
    if (!current()) return null;
    state.prepared.set(key, prepared);
    return prepared;
  };
  const showFailure = (error, retry) => {
    if (!current()) return;
    const readable = readableError(error);
    const changed = /save changed|save.*refresh/i.test(readable.message);
    const incompatible = /manual Dynasty|supported (?:Dynasty|save)|select a (?:Dynasty|Road To Glory)/i.test(readable.message);
    const action = changed ? ['Refresh Save', refreshActiveSaveSettings] : incompatible ? ['Choose Another Save', chooseActiveSave] : ['Retry Preparation', retry];
    content.innerHTML = toolHeader(tool) + `<section class="card"><p class="notice warning" role="alert">${escapeHtml(readable.message)}</p><button type="button" class="button" id="retry-tool-preparation">${action[0]}</button></section>`;
    document.getElementById('retry-tool-preparation').onclick = action[1];
  };
  return { current, prepare, showFailure };
}

function syncNilTargetChoices() {
  const control = document.getElementById('nil-target');
  if (!control) return;
  content.querySelectorAll('[name="nil-target-choice"]').forEach(input => input.checked = input.value === control.value);
}
function bindNilTargetChoices() {
  const control = document.getElementById('nil-target');
  content.querySelectorAll('[name="nil-target-choice"]').forEach(input => input.addEventListener('change', () => {
    if (!input.checked) return;
    control.value = input.value; control.dispatchEvent(new Event('change', { bubbles: true }));
  }));
  control.addEventListener('change', syncNilTargetChoices); syncNilTargetChoices();
}
function nilLoadingWorkspace(tool) {
  const target = state.toolSettings.get(tool.id)?.['nil-target'] === 'true';
  const options = [
    ['false', 'Allow In-Game Editing', 'Clear the NIL flag.'],
    ['true', 'Restrict In-Game Editing', 'Set the NIL flag.']
  ];
  const choices = options.map(([value, label, description]) =>
    `<label class="ui-option-row tool-tactile-choice"><input type="radio" data-ephemeral-setting disabled ${target === (value === 'true') ? 'checked' : ''}><span class="ui-option-copy"><strong>${label}</strong><span class="muted">${description}</span></span></label>`
  ).join('');
  return `${toolHeader(tool)}<div class="standard-config-workspace tool-ui ui-other-workspace" data-nil-loading aria-busy="true">
    <section class="ui-setup-flow">
      <div class="ui-flow-pages">
        ${ToolkitUI.section('In-Game Editing', '<div class="tool-choice-list tool-field-grid">' + choices + '</div>')}
        ${ToolkitUI.section('Players & Teams', '<div class="configuration-entry"><div><strong>Player Filters</strong>' + toolLoading('Reading active player rosters…') + '</div><button type="button" class="button secondary" disabled>Choose Players</button></div>')}
      </div>
      <footer class="ui-flow-actions"><button type="button" class="button" disabled>Preview NIL Changes</button></footer>
    </section>
  </div>`;
}
async function nilTogglePage(tool) {
  if (!state.activeSave?.exists) { content.innerHTML = `${toolHeader(tool)}${inputCard()}`; bindCommon(); return; }
  const lifecycle = prepareOperationalPage(tool);
  content.innerHTML = nilLoadingWorkspace(tool);
  try {
    const prepared = await lifecycle.prepare();
    if (!prepared || !lifecycle.current()) return;
    content.innerHTML = `${toolHeader(tool)}<div class="standard-config-workspace nil-toggle-workspace"><section class="ops-section"><header class="ops-section-header"><span class="step-number">1</span><div><h2>Target NIL Value</h2><p>Choose the value to write to matching players.</p></div></header><div class="ops-section-body"><strong>New NIL Flag</strong><div class="mode-choice-grid nil-flag-choices" role="group" aria-label="New NIL Flag"><label class="mode-card"><input type="radio" name="nil-target-choice" value="false" checked><span><strong>NIL = False</strong><small>Allow In-Game Editing</small></span></label><label class="mode-card"><input type="radio" name="nil-target-choice" value="true"><span><strong>NIL = True</strong><small>Restrict In-Game Editing</small></span></label></div><select id="nil-target" hidden aria-hidden="true" tabindex="-1"><option value="false">NIL = False</option><option value="true">NIL = True</option></select></div></section><section class="ops-section"><header class="ops-section-header"><span class="step-number">2</span><div><h2>Player Scope</h2><p>Leave every filter empty to target the entire active dynasty roster, or combine filters to narrow it down.</p></div></header><div class="ops-section-body"><div class="compact-grid">${teamPicker("nil-teams", "Teams", prepared.teams, "Empty means all teams.")}${multiSelect("nil-players", "Specific Players", prepared.players, "Empty means all players who match the other filters.")}</div><div class="compact-grid selector-grid">${multiSelect("nil-positions", "Positions", [...prepared.positions].sort(positionCompare).map(value => ({ value, label: localizedPosition(value) })))}${multiSelect("nil-classes", "Class Years", prepared.classes)}${redshirtScopeMarkup("nil-redshirts")}${skinToneScopeMarkup('nil')}</div></div></section><div class="actions"><button class="button" id="preview">Preview NIL Changes →</button></div></div>${standardPreviewWorkspace("NIL Flag Preview", "Every matching player is shown, including players already at the requested value. Only different NIL flags are written.", "apply")}`;
    bindCommon(); bindRun(tool.id); restoreToolSettings(); bindNilTargetChoices(); mountRemainingToolFlow();
    const cached = state.genericPreviews.get(tool.id);
    if (cached) { renderResult(document.querySelector("#run-output"), cached); document.querySelector("#apply").disabled = !cached.planId; showStandardPreviewStage(true); }
  } catch (error) { lifecycle.showFailure(error, () => nilTogglePage(tool)); }
}
function nilToggleResults(result) {
  const rows = previewChanges(result), view = state.genericResultViews.get("nil-toggle") ?? "cards";
  const flag = value => value ? "True" : "False";
  const cards = rows.map(row => `<article class="team-boost-player-card"><img data-team-logo src="${forceLogoUrl(row.team)}" alt=""><div class="team-boost-player"><strong>${escapeHtml(row.player)}</strong><span>${escapeHtml(row.team)} · ${escapeHtml(row.position)} · ${escapeHtml(row.redshirtStatus === "Previous" ? "RS " : "")}${escapeHtml(row.classYear)}</span></div><span class="selection-chip">${row.changed ? "Change" : "Already Set"}</span><div class="nil-flag-change">IsNIL: <strong>${flag(row.currentValue)} → ${flag(row.proposedValue)}</strong></div></article>`).join("");
  const table = `<div class="preview-scroll"><table class="generic-result-table"><thead><tr><th>Team</th><th>Player</th><th>Position</th><th>Class</th><th>Redshirt Status</th><th>Current IsNIL</th><th>New IsNIL</th><th>Result</th></tr></thead><tbody>${rows.map(row => `<tr><td>${escapeHtml(row.team)}</td><td>${escapeHtml(row.player)}</td><td>${escapeHtml(row.position)}</td><td>${escapeHtml(row.classYear)}</td><td>${escapeHtml(row.redshirtStatus)}</td><td>${flag(row.currentValue)}</td><td>${flag(row.proposedValue)}</td><td>${row.changed ? "Change" : "Already Set"}</td></tr>`).join("")}</tbody></table></div>`;
  return `<div class="review-toolbar"><input class="input" id="nil-result-filter" placeholder="Search matching players…"></div><div class="equipment-result-switch"><strong>${result.details.totalSearchMatches ?? result.details.totalPreviewRows} matching players</strong><div class="view-toggle" role="group" aria-label="NIL preview view"><button data-generic-view="cards" class="${view === "cards" ? "active" : ""}">Cards</button><button data-generic-view="table" class="${view === "table" ? "active" : ""}">Table</button></div></div><div class="equipment-card-list generic-player-card-list" ${view === "cards" ? "" : "hidden"}>${cards || '<div class="empty">No players match these filters.</div>'}</div><div class="generic-player-table-view" ${view === "table" ? "" : "hidden"}>${table}</div>`;
}
function helmetBalancePreview(diagnostics) {
  if (!diagnostics) return "";
  const table = families => `<div class="preview-scroll"><table><thead><tr><th>Helmet Model</th><th>Before</th><th>After</th><th>Target</th></tr></thead><tbody>${families.filter(family => family.before || family.after || family.targetCount).map(family => `<tr><td>${escapeHtml(family.family)}</td><td>${family.before} (${family.beforePercent.toFixed(1)}%)</td><td>${family.after} (${family.afterPercent.toFixed(1)}%)</td><td>${family.targetCount} (${Number(family.targetPercent.toFixed(1))}%)</td></tr>`).join("")}</tbody></table></div>`;
  return `<details class="helmet-balance-preview" open><summary><strong>Helmet Population Balance</strong><span>Minimum swaps toward the selected targets</span></summary><p class="muted">Counts cover eligible non-OL players whose equipment can be changed without affecting another player. FBS and directional FCS are balanced separately. Custom mixes are balanced within each position, and small groups use the nearest achievable player counts.</p>${[["FBS", diagnostics.fbs], ["Directional FCS", diagnostics.fcs]].filter(([, cohort]) => cohort?.eligiblePlayers).map(([name, cohort]) => `<section data-helmet-cohort><h3>${name} · ${cohort.eligiblePlayers} players · ${cohort.changes} planned replacements</h3>${cohort.vicisTargetLimited ? `<p class="muted">There are only ${cohort.vicisEligiblePlayers} eligible QB, TE, LB, or DL players for Vicis. The achievable target is adjusted to respect that limit; the other helmet families share the remaining players.</p>` : ""}${cohort.positions?.length ? `<label><strong>Position Breakdown</strong><select data-helmet-balance-position><option value="all">All Positions</option>${[...cohort.positions].sort((a, b) => positionCompare(a.position, b.position)).map(group => `<option value="${escapeHtml(group.position)}">${escapeHtml(localizedPosition(group.position))}</option>`).join("")}</select></label>` : ""}<div data-helmet-breakdown="all">${table(cohort.families)}</div>${(cohort.positions ?? []).map(group => `<div data-helmet-breakdown="${escapeHtml(group.position)}" hidden><p>${escapeHtml(localizedPosition(group.position))} · ${group.eligiblePlayers} players · ${group.changes} replacements</p>${table(group.families)}</div>`).join("")}<details><summary>Replacements by Team</summary><p class="muted">${Object.entries(cohort.changesByTeam).map(([team, count]) => `${escapeHtml(team)}: ${count}`).join(" · ") || "No swaps needed."}</p></details></section>`).join("")}</details>`;
}
function bindHelmetBalanceFilters(root) {
  root.querySelectorAll("[data-helmet-balance-position]").forEach(select => select.addEventListener("change", () => {
    select.closest("[data-helmet-cohort]").querySelectorAll("[data-helmet-breakdown]").forEach(group => { group.hidden = group.dataset.helmetBreakdown !== select.value; });
  }));
}
function notableWeekMatchups(rows, week) {
  const ranked = rank => Number.isInteger(rank) && rank >= 1 && rank <= 25;
  return rows.filter(row => row.week === week).sort((a, b) => {
    const count = row => Number(ranked(row.homeRank)) + Number(ranked(row.awayRank));
    const rating = row => Math.min(row.homeOverall ?? 0, row.awayOverall ?? 0);
    return count(b) - count(a) || rating(b) - rating(a) || Math.abs(a.favoriteSpread) - Math.abs(b.favoriteSpread) || a.row - b.row;
  }).slice(0, 3);
}
function seasonLinesSaveIdentity(save=state.activeSave) {
  return save?.path && save.fingerprint ? JSON.stringify([save.path,save.fingerprint]) : null;
}
function currentSeasonLines() {
  const key=seasonLinesSaveIdentity();
  return key&&state.seasonLinesSave===key?state.seasonLines:null;
}
function resetSeasonLinesState() {
  state.seasonLines=null;
  state.seasonLinesSave=null;
  state.seasonLinesError=null;
  state.homeLinesLoading=false;
  state.seasonLinesRequest=(state.seasonLinesRequest??0)+1;
}
function homeSupportsSeasonLines() {
  return Boolean(seasonLinesSaveIdentity() && state.activeSave.schema?.supported && state.homeContext?.season && state.homeContext.fileKind !== 'roster' && !homeIsPreseason());
}
function homeMatchupLines() {
  if (!homeSupportsSeasonLines()) return "";
  const season = state.homeContext?.season, week = season?.weekType === "RegularSeason" ? season.week : null;
  return `<section class="home-matchups"><div class="home-section-heading"><div><span class="home-section-icon">◇</span><h2>Season Matchup Lines</h2><p>${week !== null ? `Top Matchups · Week ${week}` : "Explore this season’s projected matchups"}</p></div><button class="button secondary" id="open-season-lines">View Season Lines →</button></div><div data-home-line-results>${homeMatchupResults()}</div></section>`;
}
function homeMatchupResults() {
  const season = state.homeContext?.season, week = season?.weekType === "RegularSeason" ? season.week : null;
  const rows = notableWeekMatchups(currentSeasonLines()?.rows ?? [], week);
  return rows.length ? `<div class="home-matchup-grid">${rows.map(seasonLineGameMarkup).join("")}</div><p class="muted home-matchup-note">Ranked matchups appear first, followed by stronger rosters and closer projected spreads.</p>` : `<p class="muted">${state.homeLinesLoading ? "Reading matchup projections…" : state.seasonLinesError ? "Open Season Lines to retry matchup projections." : week !== null ? "No projections are available for the active week." : "View projected spread, moneyline and total for each game."}</p>`;
}
function refreshHomeMatchupResults() {
  const target = content.querySelector('[data-home-line-results]');
  if (!target) return;
  target.innerHTML = homeMatchupResults();
  bindTeamLogoFallbacks(target);
}
async function ensureHomeLines() {
  const activeSave = state.activeSave, key = seasonLinesSaveIdentity(activeSave);
  if (!homeSupportsSeasonLines() || state.homeLinesLoading || currentSeasonLines() || state.seasonLinesError || saveSettingsNeedRefresh?.path===activeSave.path) return;
  state.homeLinesLoading = true;
  refreshHomeMatchupResults();
  const requestId = state.seasonLinesRequest ?? 0;
  const current = () => state.activeSave === activeSave && seasonLinesSaveIdentity(activeSave) === key && (state.seasonLinesRequest ?? 0) === requestId;
  try {
    const data = await window.cfbToolkit.homeLines({});
    if (!current()) return;
    state.seasonLines = data; state.seasonLinesSave = key;
  } catch (error) { if (current()) state.seasonLinesError = readableError(error).message; }
  finally {
    if ((state.seasonLinesRequest ?? 0) === requestId) state.homeLinesLoading = false;
    if (current() && state.page === 'home' && !state.saveLoading) refreshHomeMatchupResults();
  }
}
