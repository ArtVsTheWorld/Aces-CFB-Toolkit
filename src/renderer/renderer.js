const state = { bootstrap: null, page: "tools", activeSave: null, saveLoading: false, homeContext: null, homeContextError: null, artwork: {}, artworkUrls: new Set(), selectedArtworkTeam: null, selectedHomeTeam: null, history: [], savedReview: null, seasonLines: null, seasonLinesSave: null, seasonLinesError: null, toolSettings: new Map(), prepared: new Map(), commentaryReview: null, jerseyMode: "standard", jerseyPreviews: new Map(), jerseyView: "cards", equipmentPreviews: new Map(), equipmentView: "cards", equipmentWizard: new Map(), genericPreviews: new Map(), genericResultViews: new Map(), forceWinPreviews: new Map(), dealbreakerPreviews: new Map() };
const content = document.querySelector("#content");
let toolSettingsRestoreDepth = 0;
const escapeHtml = value => String(value ?? "").replace(/[&<>'"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
const formatDate = value => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const saveSpecificSetting = id => /(?:team|included|excluded|skipped|donor)|(?:boost|commentary|db-protected|nil|dna)-players|^jersey-custom-json$/i.test(id);
function captureToolSettings({ persist = false } = {}) {
  if (toolSettingsRestoreDepth || state.saveLoading) return;
  const tool = state.bootstrap?.registry?.tools?.find(item => item.id === state.page);
  if (!tool || tool.id === 'commentary-id' && state.commentaryReview) return;
  const values = { ...state.toolSettings.get(tool.id) }, labels = {};
  let count = 0;
  for (const control of content.querySelectorAll("input[id],select[id],textarea[id]")) {
    if (!isSettingControl(control) || isSourceOnlyControl(tool.id, control.id)
      || scopedSettingsProblems.get(tool.id)?.has(control.id)) continue;
    const { id, type } = control;
    values[id] = control.multiple ? [...control.selectedOptions].map(option => option.value)
      : type === 'checkbox' || type === 'radio' ? control.checked : control.value;
    if (isScopedLastUsedSetting(id) && control.options) {
      labels[id] = [...control.selectedOptions].filter(option => option.value).map(option => option.dataset.preferenceIdentity ?? option.textContent.trim());
    }
    count++;
  }
  if (!count) return;
  state.toolSettings.set(tool.id, values);
  if (persist && validSettingsSnapshot()) persistToolLastUsed(tool.id, values, labels);
}
function restoreToolSettings() {
  const tool = state.bootstrap?.registry?.tools?.find(item => item.id === state.page);
  if (!tool) return;
  const values = state.toolSettings.get(tool.id) ?? {};
  toolSettingsRestoreDepth++;
  try {
  syncInstalledSourceControls(tool.id);
  migrateOriginalEaProtectionSettings(values);
  migrateRemovalSettings(values);
  if (typeof TattooFrequency !== 'undefined') TattooFrequency.migratePatcherControls(values);
  if(typeof migrateEquipmentPoolSettings==='function')migrateEquipmentPoolSettings(values);
  if(typeof NoDrip!=='undefined')NoDrip.migrateSettings(values);
  if(typeof migrateMouthpieceLimitSettings==='function')migrateMouthpieceLimitSettings(values);
  if (typeof SecondaryAccessoryTheme !== 'undefined') SecondaryAccessoryTheme.migrateControlValues(values);
  if (typeof migrateRedshirtFilterSettings === 'function') migrateRedshirtFilterSettings(values);
  migrateEquipmentSessionSettings(values);
  for (const [id, color] of Object.entries(values)) if (/^tape-team-color-\d+$/.test(id) && ["white","black","primary","secondary"].includes(color)) {
    for (const name of ["white","black","primary","secondary"]) values[id + "-" + name] = name === color ? "100" : "0";
    delete values[id];
  }
  const valueOf = control => control.multiple ? [...control.selectedOptions].map(option => option.value) : ["checkbox","radio"].includes(control.type) ? control.checked : control.value;
  for (const [id, saved] of Object.entries(values)) {
    const control = document.getElementById(id);
    if (!control || control.dataset.sessionRestored === "true" || isSourceOnlyControl(tool.id, id)) continue;
    const selection = restoreVerifiedToolSelection(tool.id, control, saved);
    if (selection.pending) continue;
    const { value } = selection;
    const before = JSON.stringify(valueOf(control));
    if (control.multiple) { const wanted = new Set(Array.isArray(value) ? value : []); [...control.options].forEach(option => option.selected = wanted.has(option.value)); }
    else if (["checkbox","radio"].includes(control.type)) control.checked = Boolean(value);
    else control.value = value;
    control.dataset.sessionRestored = "true";
    // Rendering a loading message triggers the restore observer too. No-op
    // restoration is not a user edit and must not cancel an in-flight tool.
    if (before !== JSON.stringify(valueOf(control))) control.dispatchEvent(new Event("change", { bubbles: true }));
  }
  syncInstalledSourceControls(tool.id);
  } finally { toolSettingsRestoreDepth--; }
}
function toolCommandActions() { return state.page==='equipment-reset' ? null : content.querySelector('.tool-command-bar.actions') ?? [...content.querySelectorAll('.actions')].find(node=>!node.closest('.configuration-entry,.configuration-source,.configuration-draft,.standard-preview-workspace,.config-presets,dialog')); }
function addResetDefaults() {
  const tool = state.bootstrap?.registry?.tools?.find(item => item.id === state.page);
  if (!tool || tool.id === 'commentary-id' && state.commentaryReview || document.querySelector('#reset-tool-defaults')) return;
  const actions = toolCommandActions();
  if (!actions) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button secondary';
  button.id = 'reset-tool-defaults';
  button.innerHTML = 'Reset<span> to Defaults</span>';
  button.title = 'Reset to Defaults';
  button.setAttribute('aria-label', 'Reset to Defaults');
  button.addEventListener('click', async () => {
    const active = state.activeSave;
    button.disabled = true;
    try {
      await window.cfbToolkit.resetToolLastUsed(tool.id);
      lastUsedSignatures.delete(tool.id);
      delete state.bootstrap.settings.toolLastUsed?.[tool.id];
      state.toolSettings.delete(tool.id);
      scopedLastUseSelections.delete(tool.id);
      scopedSettingsProblems.delete(tool.id);
      state.equipmentWizard.delete(tool.id);
      for (const cache of [state.equipmentPreviews, state.genericPreviews, state.forceWinPreviews, state.dealbreakerPreviews]) cache.delete(tool.id);
      if (tool.id === 'jersey-renumber') { state.jerseyMode = 'standard'; state.jerseyPreviews.clear(); }
      if (state.page !== tool.id || state.activeSave !== active) return;
      if (tool.id === 'equipment-mapper') resetMapperSession();
      state.prepared.delete(tool.id + '|' + active?.path);
      render();
      toast('Toolkit defaults restored for this tool.');
    } catch (error) {
      button.disabled = false;
      toast(readableError(error).message);
    }
  });
  actions.prepend(button);
}
function multiSelectEmptyMeaning(id){if(/included|positions|classes|bodies|mapper-rule-teams|nil-teams|nil-players|dna-teams|dna-players|nil-redshirts|^(?:commentary|boost)-(?:players|redshirt)$/.test(id))return"All";if(/excluded|skipped/.test(id))return"None";return"None";}
function updateMultiSelectCount(control){const label=document.querySelector(`[data-multi-label-for="${control.id}"]`);if(!label)return;const tattooPool=(control.dataset?.configOriginal??control.id)==="unlocked-tattoo-pool", visible=options=>tattooPool?[...options].filter(option=>isActivePatcherTattooChoice(option.value)).length:options.length;const count=visible(control.selectedOptions),total=visible(control.options),base=label.dataset.baseLabel,empty=label.dataset.emptyMeaning;const text=count===total&&total>0?`${base} (All selected)`:count===0?`${base} (0 selected — ${empty})`:`${base} (${count} selected)`;if(label.textContent!==text)label.textContent=text;}
function refreshMultiSelectCounts(){content.querySelectorAll("select[multiple]").forEach(updateMultiSelectCount);}
let restoreTimer; new MutationObserver(()=>{clearTimeout(restoreTimer);restoreTimer=setTimeout(()=>{restoreToolSettings();addResetDefaults();refreshMultiSelectCounts();addPresetControls();refreshToolPreferencesNotice();if(state.page==='roster-generator'&&typeof syncRosterGeneratorAccess==='function')syncRosterGeneratorAccess();},0);}).observe(content,{childList:true,subtree:true});
content.addEventListener('change', event => {
  const control = event.target;
  if (control.matches('select[multiple]')) updateMultiSelectCount(control);
  if (toolSettingsRestoreDepth || !isSettingControl(control) || isSourceOnlyControl(state.page, control.id)) return;
  control.dataset.sessionRestored = 'true';
  reportPreferenceControlEdit(control);
  captureToolSettings({ persist: true });
});
content.addEventListener('click', event => {
  if (!event.target.closest(settingsPreviewActions)) return;
  if (preferenceNoticeMessages().length) {
    event.preventDefault();
    event.stopImmediatePropagation();
    refreshToolPreferencesNotice();
    content.querySelector('[data-tool-preferences-notice]')?.scrollIntoView({ block: 'nearest' });
    return;
  }
  captureToolSettings({ persist: true });
}, true);

const localizedPosition = value => ({ LE: "LEDG", RE: "REDG", MLB: "MIKE", ROLB: "WILL", LOLB: "SAM" }[value] ?? value);
const POSITION_ORDER = ToolkitSelectionOrder.positionOrder;
function classYearCompare(left,right){return ToolkitSelectionOrder.classCompare(left,right);}
function positionCompare(left, right) { const a = localizedPosition(String(left)), b = localizedPosition(String(right)), ai = POSITION_ORDER.indexOf(a), bi = POSITION_ORDER.indexOf(b); return (ai < 0 ? POSITION_ORDER.length : ai) - (bi < 0 ? POSITION_ORDER.length : bi) || a.localeCompare(b, undefined, { numeric: true }); }
const teamLogoFallback = "assets/team-logos/TeamBuilderFallback.png";
const teamHeaderFallback = "assets/team-headers/tbak_Default.webp";

function toolIcon(icon) { const paths = { "player-dna": `<path d="M4 4c10 0 6 16 16 16M20 4C10 4 14 20 4 20M8 6h8M10 10h4M10 14h4M8 18h8"/>`, "equipment-quickstart": `<path d="m13 2-8 12h6l-1 8 9-12h-6l1-8Z"/>`, "jersey-number": `<path d="m8 3-5 3-2 5 4 2 2-3v11h10V10l2 3 4-2-2-5-5-3-4 3-4-3ZM10 10h4l-3 7"/>`, "ratings-trend": `<path d="M5 20v-5M11 20v-8M17 20V9M3 10l6-6 4 3 7-5M15 2h5v5"/>`, "equipment-map": `<rect x="2" y="3" width="7" height="7" rx="1"/><rect x="15" y="14" width="7" height="7" rx="1"/><path d="M9 6h9v5m-3-3 3 3 3-3M15 18H6v-5m3 3-3-3-3 3"/>`, "roster-create": `<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M18 9v8M14 13h8"/>`, banknote: `<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M5 9h1M18 15h1"/>`, "equipment-reset": '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>', contact: '<path d="M16 2v2M7 21v-2a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2M8 2v2"/><circle cx="12" cy="10" r="3"/><rect x="3" y="3" width="18" height="18" rx="2"/>', "equipment-repair": `<path d="M14 5a5 5 0 0 0-6 6L3 16l5 5 5-5a5 5 0 0 0 6-6l-3 3-4-4 3-3ZM17 2l5 5"/>`, "shield-check": `<path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3ZM8 12l3 3 5-6"/>`, trophy: `<path d="M8 3h8v7a4 4 0 0 1-8 0V3ZM8 5H4v3a4 4 0 0 0 4 4M16 5h4v3a4 4 0 0 1-4 4M12 14v6M8 21h8"/>`, microphone: `<path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm-6-3a6 6 0 0 0 12 0M12 17v4M9 21h6"/>`, shuffle: `<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>`, "shoulder-pads": `<path d="M5 7 9 4h6l4 3 2 5-4 2-1-3v9H8v-9l-1 3-4-2 2-5Zm4-3 3 4 3-4M8 11h8"/>`, cleats: `<path d="M3 5h5l2 5 5 2 4 1a3 3 0 0 1 3 3v2H2V9l1-4ZM2 15h20M4 18v3h2v-3M11 18v3h2v-3M18 18v3h2v-3M10 10l-2 2M13 11l-2 2"/>`, helmet: `<path d="M4 13a8 8 0 0 1 16 0v2h-7v-3H4v1Zm9 2v4h5v-4M4 12v5h4"/>`, "long-snap": `<path d="M19 5c-4-2-8 0-11 3s-5 7-3 11c4 2 8 0 11-3s5-7 3-11ZM8 16l8-8M10 10l4 4M7 4v4M5 6h4"/>` }; const key = icon === "WH" ? "helmet" : icon; return paths[key] ? `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[key]}</svg>` : escapeHtml(icon); }
function applyTeamLogoFallback(image) { if (!image?.matches?.("img[data-team-logo]") || image.dataset.fallbackApplied === "true") return; image.dataset.fallbackApplied = "true"; image.classList.add("team-logo-fallback"); image.src = teamLogoFallback; }
content.addEventListener("error", event => applyTeamLogoFallback(event.target), true);
document.getElementById("tool-directory").addEventListener("error", event => applyTeamLogoFallback(event.target), true);
content.addEventListener("error", event => { const image = event.target; if (!image?.matches?.("img[data-team-header]") || image.dataset.fallbackApplied === "true") return; image.dataset.fallbackApplied = "true"; image.src = teamHeaderFallback; }, true);
function bindTeamLogoFallbacks(root = content) { root.querySelectorAll("img[data-team-logo]").forEach(image => { if (image.complete && image.naturalWidth === 0) applyTeamLogoFallback(image); }); }
function toast(message) { const node = document.querySelector("#toast"); node.textContent = message; node.classList.add("show"); setTimeout(() => node.classList.remove("show"), 2600); }
function readableError(error) { return { message: String(error?.message || "Ace's CFB Toolkit could not complete that action.").replace(/^Error invoking remote method '[^']+': Error: /, ""), details: error?.stack || String(error) }; }
function showError(error, target = content) { target.querySelectorAll?.(".tool-progress,.status:has(.spinner),.card.section:has(.empty .spinner)").forEach(node => node.remove()); (target.querySelector?.("[data-run-attention]") ?? target).insertAdjacentHTML("beforeend", `<div class="notice warning section run-error"><strong>${escapeHtml(error.message)}</strong><details><summary>Show Details</summary><pre>${escapeHtml(error.details)}</pre></details></div>`); }

function updateActiveSave() { const wrapper = document.querySelector("#active-save"); const label = document.querySelector("#active-save-label"), schema = document.querySelector("#active-save-schema"); wrapper.className = `active-save ${state.activeSave?.exists && state.activeSave?.schema?.supported ? "valid" : state.activeSave ? "invalid" : ""}`; label.textContent = state.activeSave ? `${state.activeSave.name}${state.activeSave.exists ? "" : " — missing"}` : "No save selected"; label.title = state.activeSave?.path || ""; schema.textContent = state.activeSave?.schema ? `Save ${state.activeSave.schema.version} · ${state.activeSave.schema.supported ? "Supported" : "Unsupported"}` : "Select a save to begin"; document.querySelector("#change-save").textContent = state.activeSave ? "Change Save" : "Select Save"; ToolkitWorkspace.updateContext(state.activeSave); }
function updateDynastySeasonContext(prepared) { const schema = document.querySelector("#active-save-schema"); if (!schema || !Number.isFinite(Number(prepared?.season)) || !Number.isFinite(Number(prepared?.currentWeek))) return; const controlled = prepared.userControlledTeams?.length === 1 ? ` · ${prepared.userControlledTeams[0].name ?? prepared.userControlledTeams[0]}` : prepared.userControlledTeams?.length > 1 ? ` · ${prepared.userControlledTeams.length} USER TEAMS` : ""; schema.textContent = `SEASON ${prepared.season} · WEEK ${prepared.currentWeek}${controlled}`; }
function discardReviewAllowed() { return !state.commentaryReview?.dirty || window.confirm("You have Commentary ID review decisions that have not been applied. Discard them?"); }
let savePickerOpen=false;
async function chooseActiveSave() {
  if(state.saveLoading||savePickerOpen||!discardReviewAllowed())return;
  savePickerOpen=true;let candidate;
  try{candidate=await window.cfbToolkit.chooseSave(state.page);}catch(error){showError(readableError(error));return;}finally{savePickerOpen=false;}
  if(!candidate)return;
  captureToolSettings();state.saveLoading=true;
  try {
    historyOpenRequest++;releaseSavedReviewArtwork();if(state.page==='saved-review')state.page='tools';
    state.commentaryReview=null;resetSeasonLinesState();
    state.jerseyPreviews.clear();state.equipmentPreviews.clear();state.equipmentWizard.clear();state.genericPreviews.clear();state.forceWinPreviews.clear();state.dealbreakerPreviews.clear();state.prepared.clear();
    render();
    state.activeSave=await window.cfbToolkit.setActiveSave(candidate);
    saveSettingsNeedRefresh = null;
    for (const [toolId, values] of state.toolSettings) state.toolSettings.set(toolId, Object.fromEntries(Object.entries(values).filter(([id]) => !isScopedLastUsedSetting(id))));
    seedToolLastUsed();
    updateActiveSave();await Promise.all([refreshHistory(),refreshHomeContext()]);
    state.saveLoading=false;render();if(state.page==='season-lines')loadSeasonLines();toast('Active save updated');
  }catch(error){state.saveLoading=false;render();showError(readableError(error));}
}
function saveLoadingPage(){return `<section class="card section" data-save-loading><h1>Loading Save</h1><p class="muted">Reading your dynasty, teams, and season.</p>${toolLoading('Opening selected save…')}</section>`;}
function buildNavigation() {
  ToolkitWorkspace.renderDirectory(state.bootstrap.registry.tools);
  ToolkitTutorial.bind(navigate, () => !state.saveLoading && state.page);
  document.querySelectorAll("[data-page]").forEach(button => button.addEventListener("click", () => navigate(button.dataset.page)));
}
function navigate(page) {
  if (page === "long-snap" || state.saveLoading) return;
  if (page === "reports") page = "history";
  if (page === "home") page = "tools";
  if (gateEquipmentNavigation(page)) return;
  captureToolSettings();
  if (page !== "commentary-id" && state.page === "commentary-id" && !discardReviewAllowed()) return;
  if (page !== "commentary-id") state.commentaryReview = null;
  historyOpenRequest++;
  if (state.page === "saved-review" && page !== "saved-review") releaseSavedReviewArtwork();
  if (state.page === "history" || page === "history") historyFilters.page = 0;
  ToolkitWorkspace.noteNavigation(state.page, page);
  state.page = page;
  document.querySelectorAll("[data-page]").forEach(node => node.classList.toggle("active", node.dataset.page === page));
  render();
  if (page === "tools") ToolkitWorkspace.confirmEquipmentCategory();
}
async function refreshHistory() { state.history = await window.cfbToolkit.listHistory(); }
function artworkObjectUrl(dataUrl,urls=state.artworkUrls) {
  const binary = atob(String(dataUrl).split(",")[1] ?? "");
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
  urls.add(url);
  return url;
}
function releaseArtworkUrls() { for (const url of state.artworkUrls) URL.revokeObjectURL(url); state.artworkUrls.clear(); }
function loadedArtwork(artwork,urls=state.artworkUrls) { return Object.fromEntries(Object.entries(artwork ?? {}).map(([team, entry]) => [team, Object.fromEntries(Object.entries(entry).map(([kind, image]) => [kind, artworkObjectUrl(image,urls)]))])); }
function activeArtworkTeam() {
  if (!state.activeSave?.exists || !state.activeSave?.schema?.supported) return null;
  const context = state.homeContext;
  return context?.controlledTeams?.[0] ?? (context?.teams?.length === 1 ? context.teams[0] : null);
}
function updateToolsArtwork() {
  const directory = document.getElementById('tool-directory');
  const active = state.activeSave?.exists && state.activeSave?.schema?.supported;
  const team = activeArtworkTeam()?.name;
  applyAccentColor(state.bootstrap.settings);
  const artwork = state.artwork[team?.trim().toLowerCase()];
  const header = artwork?.header ?? teamHeaderUrl(team);
  directory.toggleAttribute('data-team-artwork', Boolean(active));
  if (active) directory.style.setProperty('--directory-team-artwork', `url(${JSON.stringify(header)})`);
  else directory.style.removeProperty('--directory-team-artwork');
  const identity = directory.querySelector('[data-tools-team]');
  if (!identity) return;
  identity.hidden = !team;
  identity.querySelector('[data-tools-team-name]').textContent = team ?? '';
  const logo = identity.querySelector('img');
  const source = team ? artwork?.logo ?? bundledTeamLogoUrl(team) : null;
  if (logo.dataset.teamSource === (source ?? '')) return;
  logo.dataset.teamSource = source ?? '';
  delete logo.dataset.fallbackApplied;
  logo.classList.remove('team-logo-fallback');
  if (source) logo.src = source;
  else logo.removeAttribute('src');
}
let homeContextRequest=0;
async function refreshHomeContext({when=()=>true}={}) {
  const request=++homeContextRequest;
  if (!state.activeSave?.exists || !state.activeSave?.schema?.supported) {releaseArtworkUrls();state.homeContext=null;state.homeContextError=null;state.artwork={};updateToolsArtwork();return;}
  const active=state.activeSave;
  const current=()=>state.activeSave===active&&request===homeContextRequest&&when();
  try {
    const context = await window.cfbToolkit.homeContext();
    if (!current()) return;
    releaseArtworkUrls();state.homeContextError=null;
    state.homeContext = context;
    state.activeSave.dynastyId=context?.dynastyId??null;
    state.artwork = loadedArtwork(context?.artwork);
    const preferred = context?.controlledTeams?.[0]?.name ?? context?.teams?.[0]?.name;
    if (!context?.teams?.some(team => team.name === state.selectedArtworkTeam)) state.selectedArtworkTeam = preferred ?? null;
    if (!context?.controlledTeams?.some(team => team.name === state.selectedHomeTeam)) state.selectedHomeTeam = context?.controlledTeams?.[0]?.name ?? null;
  } catch (error) {
    if (!current()) return;
    releaseArtworkUrls();
    state.homeContext=null;
    state.artwork={};
    state.homeContextError=readableError(error).message;
  }
  if (current()) updateToolsArtwork();
}

const currentContext = () => state.activeSave ? `<strong>${escapeHtml(state.activeSave.name)}</strong><br><span class="muted">${escapeHtml(state.activeSave.path)}</span>` : `<span class="muted">Select a Dynasty or Road To Glory save to share it across compatible tools.</span>`;
const HOME_WORKFLOW = [
  { id: "commentary-id", description: "Match roster names to spoken commentary." },
  { id: "jersey-renumber", description: "Assign realistic jersey numbers." },
  { id: "freshman-equipment", description: "Build fresh equipment looks." },
  { id: "equipment-patcher", description: "Clean up equipment details." }
];
function homeHistory(){return ToolkitDynastyIdentity.historyForSave(state.history,state.activeSave);}
function lastToolRun(toolId) { return homeHistory().find(entry => entry.toolId === toolId) ?? null; }
function homeRunStatus(entry) {
  if (!entry) return { label: "No recorded run", tone: "none" };
  if (entry.mode === "apply") return { label: entry.status === "no-changes" ? "Applied · no changes" : "Applied", tone: "applied" };
  return { label: "Previewed", tone: "previewed" };
}
function homeHero() {
  const save = state.activeSave, controlled = state.homeContext?.controlledTeams ?? [], team = controlled.find(item => item.name === state.selectedHomeTeam) ?? controlled[0] ?? null;
  const season = state.homeContext?.season, header = team ? state.artwork[team.name.trim().toLowerCase()]?.header || teamHeaderUrl(team.name) : save ? teamHeaderFallback : null;
  const isRoster=state.homeContext?.fileKind==="roster";
  const title = !save ? "Select a Game Save" : team ? team.name : save.name;
  const subtitle = team?.nickname ?? (save ? "Active Save" : "Choose a save to load its teams and open compatible tools.");
  const logos = team ? `<img data-team-logo src="${forceLogoUrl(team.name)}" alt="${escapeHtml(team.name)} logo">` : `<span class="app-accent-icon" aria-hidden="true"></span>`;
  const seasonLabel = season?.season != null ? `<span>Season ${escapeHtml(season.season)}</span>` : "";
  const weekLabel = season?.week != null ? `<span>${escapeHtml(season.weekType === "PreSeason" ? "Preseason" : `Week ${season.week}`)}</span>` : "";
  const support = save?.schema ? `<span class="${save.schema.supported ? "supported" : "unsupported"}">${escapeHtml(save.schema.version)} · ${save.schema.supported ? "Supported" : "Unsupported"}</span>` : "";
  return `<section class="home-hero">${header ? `<img class="home-hero-background" data-team-header src="${header}" alt="">` : ""}<div class="home-hero-logo">${logos}</div><div class="home-hero-copy"><span class="home-kicker">${save ? isRoster?"PLAY NOW ROSTER":"ACTIVE SAVE" : "ACE'S CFB TOOLKIT"}</span><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p><div class="home-hero-meta">${seasonLabel}${weekLabel}${support}${controlled.length > 1 ? `<span>${controlled.length} controlled teams</span>` : ""}</div>${save ? `<small title="${escapeHtml(save.path)}">Save: ${escapeHtml(save.name)}</small>` : ""}</div><div class="home-hero-action">${!save ? `<button class="button" id="select-save">Select Save</button>` : `<button class="button" data-home-page="tools">Open Tools</button>${team ? `<button class="button secondary" data-home-page="settings" data-artwork-team="${escapeHtml(team.name)}">Team Artwork</button>` : ""}`}${controlled.length > 1 ? `<label class="home-team-choice" for="home-team-select">Viewing Team<select id="home-team-select">${controlled.map(item => `<option value="${escapeHtml(item.name)}" ${item.name === team.name ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("")}</select></label>` : ""}</div></section>`;
}
function homeWorkflow() {
  const tools = new Map(state.bootstrap.registry.tools.map(tool => [tool.id, tool]));
  return `<section class="home-section home-workflow"><div class="home-section-heading"><div><span class="home-section-icon">⚑</span><h2>Recommended Preseason Workflow</h2><p>A helpful order for annual roster and equipment work. Use only the tools you need.</p></div></div><div class="home-workflow-steps">${HOME_WORKFLOW.map((step, index) => { const tool = tools.get(step.id), run = lastToolRun(step.id), status = homeRunStatus(run); return `<button class="home-workflow-step" data-open-tool="${escapeHtml(step.id)}"><span class="home-step-number">${index + 1}</span><span class="home-step-icon">${toolIcon(tool.icon)}</span><strong>${escapeHtml(tool.shortName)}</strong><small>${escapeHtml(step.description)}</small><span class="home-workflow-status ${status.tone}">${run ? "Last recorded: " : ""}${escapeHtml(status.label)}${run ? ` · ${escapeHtml(formatDate(run.timestamp))}` : ""}</span></button>`; }).join("")}</div><p class="home-workflow-note">Equipment Randomizer goes before Equipment Patcher so cleanup can follow the new gear. Team Boost is best after training results; Smart Force Win is best in Week 0. Run labels come from History for this dynasty and do not reset with a new season.</p></section>`;
}
function homeIsPreseason(){return Boolean(state.activeSave?.exists&&state.homeContext?.season?.weekType==='PreSeason');}
function homePage() {
  const preseason=homeIsPreseason();
  return `<div class="home-dashboard">${homeHero()}<div class="home-dashboard-body">${state.homeContextError?`<div class="notice warning">${escapeHtml(state.homeContextError)}</div>`:''}${preseason?`<details class="card"><summary>Recommended Preseason Tool Order</summary>${homeWorkflow()}</details>`:homeMatchupLines()}</div></div>`;
}

function toolHeader(tool) { return `<header class="tool-header toolkit-task-heading"><div><h2>${escapeHtml(ToolkitWorkspace.taskTitle(tool))}</h2><p class="muted">${escapeHtml(ToolkitWorkspace.taskDescription(tool))}</p></div></header>`; }
function plannedTool(tool) {
  if(tool?.id==='long-snap'&&tool.status==='maintenance'){
    return `<section class="card" aria-labelledby="maintenance-title"><h2 id="maintenance-title">Long Snap Fixer Is Paused</h2><p class="notice warning">${escapeHtml(tool.description)}</p><button type="button" class="button secondary" data-home-page="help">Open Help</button></section>`;
  }
  return toolHeader(tool)+'<section class="card"><h2>Unavailable</h2><p>This tool is unavailable in the current installation.</p></section>';
}
function inputCard(tool) {
  if (state.activeSave?.exists) return '';
  const saveTypes=tool?.id==='automatic-force-win'?'a manual Dynasty save':'a supported game save';
  return `<section class="card save-context-inline"><div><strong>Save Required</strong><span>Choose ${saveTypes} to open these settings.</span></div><button class="button" id="select-save">Select Save</button></section>`;
}
function actionButtons(disabled = false) { return `<div class="actions"><button class="button secondary" id="preview" ${disabled ? "disabled" : ""}>Preview Changes</button><button class="button" id="apply" disabled>Back Up & Apply</button></div><div id="run-output"></div>`; }
function standardPreviewWorkspace(title, description, applyId, applyLabel = "Back Up & Apply Preview") { return `<section class="standard-preview-workspace" hidden><header class="dedicated-preview-header"><div><div class="eyebrow">Save unchanged until Apply</div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(description)}</p></div><button type="button" class="button secondary" data-standard-edit-settings>← Edit Settings</button></header><div id="run-output"></div><div class="preview-apply-bar actions"><div><strong>Review the preview before applying</strong><span>The toolkit creates a backup first, then writes exactly what is shown in this preview.</span></div><button class="button" id="${applyId}" disabled>${escapeHtml(applyLabel)}</button></div></section>`; }
function showStandardPreviewStage(show) { const config = document.querySelector(".standard-config-workspace"), preview = document.querySelector(".standard-preview-workspace"); if (config) config.hidden = show; if (preview) preview.hidden = !show; ToolkitWorkspace.scrollToStart(); }
function bindStandardPreviewStage() { document.querySelectorAll("[data-standard-edit-settings]").forEach(button => button.addEventListener("click", () => { if (state.page === "commentary-id" && state.commentaryReview?.autoSkipped) { state.commentaryReview = null; render(); } else showStandardPreviewStage(false); })); }
function equipmentResetPage(tool) {
  content.innerHTML = toolHeader(tool);
  if (!state.activeSave?.exists) {
    content.insertAdjacentHTML('beforeend', inputCard(tool));
    bindCommon();
    return;
  }
  state.genericPreviews.delete(tool.id);
  content.insertAdjacentHTML('beforeend', `<div class="standard-config-workspace reset-setup">
    <div class="reset-modes" role="radiogroup" aria-label="Reset mode">
      <label><input type="radio" name="reset-mode" value="full" checked>Full Reset</label>
      <label><input type="radio" name="reset-mode" value="cleanup">Remove Selected Mods</label>
    </div>
    <section id="cleanup-options" hidden>
      <h3>Mods to remove</h3>
      <p>Choose gear to remove from the save, even if the mod is already uninstalled.</p>
      <div class="cleanup-choices">
        <label><input type="checkbox" data-cleanup-source="specter">Specter’s Helmets &amp; Visors</label>
        <label><input type="checkbox" data-cleanup-source="ace">Ace’s Equipment Additions</label>
        <label><input type="checkbox" data-cleanup-source="unlocked">CFB27 Unlocked</label>
      </div>
      <p>Only verified mod items change. Required slots get base-game replacements. Shared stock IDs and protected tattoos stay intact.</p>
      <p class="notice warning" data-cleanup-dependency hidden>AEA requires Unlocked. Select both if you’re uninstalling Unlocked and want to remove AEA gear too.</p>
    </section>
    <div class="notice equipment-reset-warning"><strong>Equipment will be replaced across the active save.</strong>
      <div>Uses the bundled official roster to restore EA outfits or copy base-game gear from the same position. Clears tattoos except those protected by Real CFB Player Tattoos. The Road to Glory user is protected.</div></div>
    <div class="tool-command-bar actions equipment-reset-actions"><button type="button" class="button" id="direct-apply">Reset Equipment</button>
      <button type="button" class="button" id="preview" hidden disabled>Preview Cleanup</button></div>
    </div>${standardPreviewWorkspace('Mod Cleanup','Review the selected mod gear before applying.','apply')}`);
  const setup = content.querySelector('.reset-setup');
  const selective = setup.querySelector('#cleanup-options');
  const preview = setup.querySelector('#preview');
  const apply = content.querySelector('#apply');
  const refresh = () => {
    const sources = selectedCleanupSources();
    selective.hidden = !sources;
    preview.hidden = !sources;
    preview.disabled = !sources?.length;
    setup.querySelector('#direct-apply').hidden = Boolean(sources);
    setup.querySelector('.equipment-reset-warning').hidden = Boolean(sources);
    setup.querySelector('[data-cleanup-dependency]').hidden = !sources?.includes('unlocked') || sources.includes('ace');
    state.genericPreviews.delete(tool.id);
    apply.disabled = true;
  };
  setup.addEventListener('change',refresh);
  preview.onclick = () => { if (selectedCleanupSources()?.length) runTool(tool.id,'preview'); };
  apply.onclick = () => {
    if (state.genericPreviews.get(tool.id)?.details?.cleanupMods) runTool(tool.id,'apply');
  };
  content.querySelector('[data-standard-edit-settings]').onclick = () => {
    showStandardPreviewStage(false);
    refresh();
    preview.focus({preventScroll:true});
  };
  refresh();
  bindConfirmedTool(tool.id);
}

function selectedCleanupSources() {
  return content.querySelector('[name="reset-mode"]:checked')?.value === 'cleanup'
    ? [...content.querySelectorAll('[data-cleanup-source]:checked')].map(box=>box.dataset.cleanupSource) : null;
}

function bindConfirmedTool(toolId) {
  const button = content.querySelector('#direct-apply');
  const setup = button.closest('.standard-config-workspace');
  const workspace = content.closest('#focused-workspace');
  const close = workspace?.querySelector('[data-focused-close]');
  const reset = toolId === 'equipment-reset';
  const output = document.createElement('section');
  output.id = 'direct-result';
  output.className = 'direct-tool-result';
  output.setAttribute('aria-labelledby', 'direct-result-title');
  output.hidden = true;
  setup.after(output);
  let running = false;
  let executionId;

  function showStage(stage, title, body, actions = '') {
    setup.hidden = true;
    output.hidden = false;
    output.dataset.runStage = stage;
    output.innerHTML = `<header class="direct-result-heading"><h2 id="direct-result-title" tabindex="-1">${title}</h2></header>
      <div class="direct-result-body">${body}</div>${actions ? `<footer class="direct-result-actions">${actions}</footer>` : ''}`;
    ToolkitWorkspace.scrollToStart();
    output.querySelector('h2').focus({preventScroll:true});
  }

  const toolsAction = (primary = true) => `<button type="button" class="button${primary ? '' : ' secondary'}" data-direct-tools>Back to Tools</button>`;
  const editAction = `<button type="button" class="button secondary" data-direct-edit>${reset ? 'Back to Reset' : 'Edit Setup'}</button>`;
  const historyAction = (primary = false) => executionId ? `<button type="button" class="button${primary ? '' : ' secondary'}" data-direct-history>View in History</button>` : '';
  const showFailure = (name, message, recovery, hasBackup = false) => showStage('error', reset ? 'Equipment reset stopped' : 'NIL update stopped',
    `<p class="direct-save-name">${name}</p><p class="notice direct-result-error" role="alert">${recovery}</p>
      <details class="focused-review-extra"><summary>Technical Details</summary><div>${escapeHtml(message)}</div></details>`,
    hasBackup && executionId
      ? `${editAction}${toolsAction(false)}${historyAction(true)}`
      : `${editAction}${historyAction()}${toolsAction()}`);

  output.addEventListener('click', async event => {
    const action = event.target.closest('button');
    if (running || !action) return;
    if (action.hasAttribute('data-direct-tools')) navigate('tools');
    if (action.hasAttribute('data-direct-edit')) {
      output.hidden = true;
      setup.hidden = false;
      ToolkitWorkspace.scrollToStart();
      button.focus({preventScroll:true});
    }
    if (action.hasAttribute('data-direct-history') && executionId) {
      const id = executionId;
      action.disabled = true;
      try {
        await refreshHistory();
        if (!action.isConnected || output.hidden || executionId !== id) return;
        if (!state.history.some(entry => entry.id === id)) throw new Error('This run is unavailable in History.');
        await openHistoryRun(id);
      } catch (error) {
        if (action.isConnected) toast(readableError(error).message);
      } finally {
        if (action.isConnected) action.disabled = false;
      }
    }
  });

  button.addEventListener('click', async () => {
    if (running) return;
    const invalid = validateSelectionModes();
    if (invalid) { toast(invalid); return; }
    const active = state.activeSave;
    const options = collectOptions(toolId);
    if (reset && options.cleanupSources) return;
    const scope = reset ? 'Entire save' : selectSummary('nil-teams', 'All teams');
    const hasPlayerFilters = !reset && ['playerRows','positions','classes','skinToneGroups','redshirtStatuses'].some(key => options[key]?.length);
    const name = escapeHtml([active.name ?? reviewSaveName(active.path), scope, hasPlayerFilters && 'Player filters applied'].filter(Boolean).join(' · '));
    const nilAction = options.targetValue ? 'Restrict in-game editing' : 'Allow in-game editing';
    const message = reset
      ? 'Restore original EA outfits and use base-game gear for other eligible players. This clears unprotected tattoos.'
      : `${nilAction} for matching players. The Road to Glory user is always excluded.`;
    running = true;
    let attempted = false;
    try {
      if (!await confirmSaveWrite(reset ? 'Reset Equipment?' : 'Apply NIL Changes?', message,
        reset ? 'Back Up & Reset' : 'Back Up & Apply', reset ? scope : playerScopeSummary(document, 'nil'))) return;
      if (!button.isConnected || state.activeSave !== active || state.page !== toolId ||
          JSON.stringify(collectOptions(toolId)) !== JSON.stringify(options)) return;
      attempted = true;
      button.disabled = true;
      executionId = undefined;
      if (close) close.disabled = true;
      showStage('progress', reset ? 'Resetting equipment' : 'Updating NIL flags',
        `<p class="direct-save-name">${name}</p>${toolLoading('Checking which players need changes…')}`);
      const result = await window.cfbToolkit.runTool({toolId, savePath:active.path, mode:'apply', confirmedDirect:true, options});
      if (!output.isConnected || state.activeSave !== active || state.page !== toolId) return;
      executionId = result.executionId;
      if (result.failure) {
        showFailure(name, result.failure.message, result.failure.writeMayHaveStarted
          ? 'A backup was created. Open this run in History for the backup before retrying.'
          : 'The tool stopped before writing. The save is unchanged.', result.failure.writeMayHaveStarted);
        return;
      }
      const values = Object.fromEntries(result.summary.map(item => [item.label,Number(item.value)]));
      const copies = (values['Vanilla outfits copied'] ?? 0) + (values['EA players given a vanilla fallback'] ?? 0);
      const skipped = values['Players skipped'] ?? 0;
      const restored = values['Original EA outfits restored'] ?? 0;
      const count = reset ? restored + copies : (values['NIL flags changed'] ?? values['NIL flags to change'] ?? 0);
      const noChanges = result.status === 'no-changes';
      const emptyTitle = skipped ? 'No outfits reset' : !reset && !values['Players matched'] ? 'No players matched' : 'No changes needed';
      const title = noChanges ? emptyTitle : reset ? 'Equipment reset complete' : 'NIL changes complete';
      const lead = reset ? (noChanges ?
        (skipped ? 'No outfits changed. Some players could not be reset safely.' : 'Eligible outfits already match the reset.') :
        `${reviewNumber(count)} ${count === 1 ? 'player outfit was' : 'player outfits were'} reset.`) :
        (noChanges ? (values['Players matched'] ? 'Matching players already had the requested NIL flag.' : 'No players matched this scope.') :
        `${reviewNumber(count)} ${count === 1 ? 'player was' : 'players were'} updated. ${options.targetValue ? 'In-game editing is restricted.' : 'In-game editing is allowed.'}`);
      const metrics = reset ? [
        ['Original outfits restored',restored], ['Base-game outfits copied',copies],
        ['Already unchanged',values['Already unchanged']], ['Players skipped',skipped]
      ] : [
        ['Players matched',values['Players matched']], ['NIL flags changed',count], ['Already at target',values['Already at target']],
        ...(result.details?.protectedRtgPlayers ? [['RTG player protected',result.details.protectedRtgPlayers]] : [])
      ];
      const backup = result.backupPath ? 'Backup created' : noChanges ? 'Save unchanged · Backup unnecessary' : 'Backup status unavailable';
      const warnings = result.details?.warnings ?? [];
      showStage('complete', title, `<p class="direct-save-name">${name}</p><p class="direct-result-lead">${lead}</p>
        <dl class="direct-result-metrics">${metrics.map(([label,value]) => `<div><dt>${label}</dt><dd>${reviewNumber(value)}</dd></div>`).join('')}</dl>
        <div class="direct-backup-status" data-backed-up="${Boolean(result.backupPath)}"><strong>${backup}</strong>
          ${executionId ? '<span>Open this run in History for its report and backup details.</span>' : ''}</div>
        ${warnings.map(warning => `<p class="${skipped ? 'notice warning' : 'muted'} direct-result-warning">${escapeHtml(warning)}</p>`).join('')}`,
        `${editAction}${historyAction()}${toolsAction()}`);
    } catch (error) {
      if (!output.isConnected || state.activeSave !== active || state.page !== toolId) return;
      const {message} = readableError(error);
      if (!attempted) { toast(message); return; }
      const stale = /save changed (?:after|before|during|while)|save has changed/i.test(message);
      const recovery = stale ? 'Refresh the active save before running this tool again.' :
        'The completed write could not be confirmed. Check the save and any available backup before running the tool again.';
      showFailure(name, message, recovery);
    } finally {
      running = false;
      if (close) close.disabled = false;
      if (button.isConnected) button.disabled = false;
    }
  });
}
function longSnapPage(tool) { if (!state.activeSave?.exists) return `${toolHeader(tool)}${inputCard()}`; return `${toolHeader(tool)}<div class="standard-config-workspace"><div class="workflow-callout"><span class="workflow-icon">i</span><div><strong>Best run after training results</strong><span>You can run it at any time. Preview shows rating corrections and long-snapper depth chart moves.</span></div></div><div class="tool-workbench simple-tool-workbench stage-settings-workbench"><div class="tool-config-stack"><section class="ops-section is-primary"><header class="ops-section-header"><span class="step-number">1</span><div><h2>Long Snap Ratings by Position</h2><p>Only ratings outside the position's range can change.</p></div></header><div class="ops-section-body"><div class="rule-summary-grid"><article><strong>TE</strong><span>45–99 range</span><small>Most results land near 72</small></article><article><strong>IOL</strong><span>21–75 range</span><small>Most results land near 48</small></article></div><div class="scope-note">Tight ends outside 45–99 are rerolled, with most new ratings near 72. Centers and guards outside 21–75 are rerolled, with most new ratings near 48. Tackle ratings and already-valid ratings stay unchanged. Each team’s LS chart is ordered by the resulting Long Snap rating, using only rostered TEs, centers and guards.</div></div></section><div class="tool-command-bar actions"><button class="button" id="preview">Preview Changes →</button></div></div></div></div>${standardPreviewWorkspace("Long Snap Rating Preview", "Review proposed ratings and long-snapper depth chart moves before applying them.", "apply")}`; }
async function teamBoostPage(tool) {
  if (!state.activeSave?.exists) { content.innerHTML = toolHeader(tool) + inputCard(tool); bindCommon(); return; }
  const lifecycle = prepareOperationalPage(tool);
  content.innerHTML = toolHeader(tool) + `<section class="card section">${toolLoading("Preparing teams and player filters…")}</section>`;
  try {
    const prepared = await lifecycle.prepare();
    if (!prepared || !lifecycle.current()) return;
    content.innerHTML = `${toolHeader(tool)}<div class="standard-config-workspace"><div class="workflow-callout"><span class="workflow-icon">i</span><div><strong>Best run after training results</strong><span>Select one or more teams, choose the roster slice, then preview every rating adjustment before applying.</span></div></div><div class="tool-workbench team-boost-workbench stage-settings-workbench"><div class="tool-config-stack"><section class="ops-section is-primary"><header class="ops-section-header"><span class="step-number">1</span><div><h2>Teams</h2><p>Choose the rosters to raise or lower.</p></div></header><div class="ops-section-body">${teamPicker("team-search", "Teams", prepared.teams, "Choose at least one team.")}</div></section><section class="ops-section"><header class="ops-section-header"><span class="step-number">2</span><div><h2>Player Scope</h2><p>Target a whole roster or one side of each position room.</p></div></header><div class="ops-section-body"><label for="player-scope">Player Scope</label><select id="player-scope"><option value="all">All Players</option><option value="below-average">Below Position-Room Average</option><option value="above-average">Above Position-Room Average</option></select><p class="muted" id="player-scope-help">Applies adjustments to all eligible players on the selected teams.</p>${multiSelect("boost-positions", "Positions", [...(prepared.positions ?? [])].sort(positionCompare).map(value => ({ value, label: localizedPosition(value) })), "Optional position subset: empty means every position. Your Player Scope condition still applies within each selected position room.")}</div></section><section class="ops-section"><header class="ops-section-header"><span class="step-number">3</span><div><h2>Adjustment Rules</h2><p>Set the inclusive rating change and rating family.</p></div></header><div class="ops-section-body"><div class="field-grid"><div><label for="minimum">Minimum Adjustment</label><input class="input" id="minimum" type="number" min="-99" max="99" step="1" value="1"></div><div><label for="maximum">Maximum Adjustment</label><input class="input" id="maximum" type="number" min="-99" max="99" step="1" value="3"></div></div><p class="muted">Adjustments may be positive or negative. For example, -3 to -1 lowers selected ratings.</p><label for="rating-mode">Ratings to Adjust</label><select id="rating-mode"><option value="nonphysical">Non-Physical Ratings Only (Default)</option><option value="all">All Relevant Ratings</option><option value="physical">Physical Ratings Only (Includes Throw Power)</option><option value="specific">Specific Attributes</option></select><div id="boost-attributes-field" hidden>${multiSelect("boost-attributes", "Attributes", prepared.attributes ?? [], "Select at least one attribute. Only checked attributes are adjusted; each uses the chosen minimum–maximum range, with ratings kept within 0–99.")}</div></div></section><div class="tool-command-bar actions"><button class="button" id="preview">Preview Changes →</button></div></div></div></div>${standardPreviewWorkspace("Team Boost Rating Preview", "Review the selected players and rating adjustments before applying them.", "apply")}`;
    bindCommon();
    bindRun(tool.id);
    const scope = document.querySelector("#player-scope"), help = document.querySelector("#player-scope-help");
    scope.addEventListener("change", () => { help.textContent = scope.value === "below-average" ? "Adjusts players strictly below their own team and position-room average—useful for raising or lowering a roster's floor." : scope.value === "above-average" ? "Adjusts players strictly above their own team and position-room average—useful for raising or lowering a roster's ceiling." : "Applies adjustments to all eligible players on the selected teams."; });
    document.querySelector("#rating-mode").addEventListener("change", event => { document.querySelector("#boost-attributes-field").hidden = event.target.value !== "specific"; });
    installExtraScope('boost', prepared);
    bindRangeEditor();
    restoreToolSettings();
    mountRemainingToolFlow();
  } catch (error) { lifecycle.showFailure(error, () => teamBoostPage(tool)); }
}

let jerseyPreparationRequest = 0;
async function jerseyPage(tool) {
  const request = ++jerseyPreparationRequest;
  const toolId = state.jerseyMode === "no-duplicates" ? "jersey-no-duplicates" : "jersey-renumber";
  if (!state.activeSave?.exists) { content.innerHTML = `${toolHeader(tool)}${inputCard()}`; bindCommon(); return; }
  const active = state.activeSave;
  const current = () => request === jerseyPreparationRequest && state.page === tool.id && state.activeSave === active;
  content.innerHTML = `${toolHeader(tool)}<section class="card section">${toolLoading(`Reading jersey context from the active save…`)}</section>`;
  bindCommon();
  try {
    const key = `${toolId}|${active.path}`;
    let prepared = state.prepared.get(key);
    if (!prepared) {
      prepared = await window.cfbToolkit.prepareTool({ toolId, savePath: active.path });
      if (!current()) return;
      state.prepared.set(key, prepared);
    }
    if (!current()) return;
    const standard = toolId === "jersey-renumber";
    const defaultSkipped = (prepared.userControlledTeams ?? []).map(team => team.name ?? team);
    const modeControls = `${teamPicker("jersey-skipped", "Teams to Skip", prepared.teams, "Your controlled teams start selected. Remove a team to renumber it, add a team to protect it, or clear the list to process every team.", defaultSkipped)}${standard ? `${originalEaProtectionMarkup("jersey-protect-ea", "Keep jersey numbers for players matched to the built-in EA roster reference.")}` : `<div class="scope-note">No Duplicates mode may renumber original EA roster players. Use Player Locks to keep individual numbers.</div>`}`;
    content.innerHTML = `${toolHeader(tool)}${inputCard()}<div class="standard-config-workspace"><div class="workflow-callout"><span class="workflow-icon">i</span><div><strong>Review every assignment before saving</strong><span>Choose Standard or No Duplicates, preview every proposed number, then apply when you are ready. Preview never changes the save.</span></div></div><div class="tool-workbench jersey-workbench stage-settings-workbench"><div class="tool-config-stack"><section class="ops-section is-primary"><header class="ops-section-header"><span class="step-number">1</span><div><h2>Allocation Mode</h2><p>Choose one numbering style for this run.</p></div></header><div class="ops-section-body"><div class="mode-choice-grid"><label class="mode-card"><input type="radio" name="jersey-mode" value="standard" ${standard ? "checked" : ""}><span><strong>Standard</strong><small>Allows realistic offense/defense number sharing where supported and follows Standard allocation rules.</small></span></label><label class="mode-card"><input type="radio" name="jersey-mode" value="no-duplicates" ${standard ? "" : "checked"}><span><strong>No Duplicates</strong><small>Gives every player on a selected team a unique jersey number.</small></span></label></div></div></section><section class="ops-section"><header class="ops-section-header"><span class="step-number">2</span><div><h2>Team Scope</h2><p>Protect selected teams from renumbering.</p></div></header><div class="ops-section-body">${modeControls}</div></section><section class="ops-section"><header class="ops-section-header"><span class="step-number">3</span><div><h2>Allocation Rules</h2><p>Choose which team traditions and number protections to use.</p></div></header><div class="ops-section-body"><div class="toggle-grid jersey-rule-grid">${ruleToggle("jersey-team-rules", "Team-Specific Traditions", "Uses supported team-specific jersey numbering customs.")}${ruleToggle("jersey-retired", "Protect Retired Numbers", "Keeps supported retired jersey numbers unavailable.")}${ruleToggle("jersey-promotions", "Jersey Promotions", "Allows eligible players to move into preferred numbers.")}${standard ? ruleToggle("jersey-fill-low", "Fill Vacant Low Numbers", "Fill remaining #0–10 openings when Jersey Promotions is on.") : ""}</div></div></section><div class="tool-command-bar actions"><button class="button" id="jersey-preview">Preview Assignments →</button></div></div></div></div>${standardPreviewWorkspace("Jersey Assignment Preview", "Review every proposed jersey number before applying it.", "jersey-apply")}`;
    bindCommon();
    document.querySelectorAll("[name=jersey-mode]").forEach(input => input.addEventListener("change", event => { captureToolSettings(); state.jerseyMode = event.target.value; captureToolSettings({ persist: true }); jerseyPage(tool); }));
    bindJerseyCustomization();
    restoreToolSettings();
    bindJersey(toolId);
    mountRemainingToolFlow();
  } catch (error) { if (current()) showError(readableError(error)); }
}
function jerseyOptions(toolId) { const common = { skippedTeams: selected("#jersey-skipped"), enableTeamRules: document.querySelector("#jersey-team-rules").checked, enableRetiredNumbers: document.querySelector("#jersey-retired").checked, enablePromotions: document.querySelector("#jersey-promotions").checked }; return toolId === "jersey-renumber" ? { ...common, protectOriginalEaPlayers: document.querySelector("#jersey-protect-ea").checked, fillVacantLowNumbers: document.querySelector("#jersey-fill-low")?.checked !== false } : common; }
function invalidateJerseyPreview(toolId) { state.jerseyPreviews.delete(toolId); const apply = document.querySelector("#jersey-apply"); if (apply) apply.disabled = true; }
function jerseyLocksReady(toolId) {
  const settings = readJsonControl('jersey-custom-json', {});
  const prepared = state.prepared.get(`${toolId}|${state.activeSave?.path}`);
  if (!verifyJerseyPlayerLocks(settings, prepared).unavailable) return true;
  toast('Some saved number locks need verification. Open Player Locks and select those players again.');
  const edit = content.querySelector('#jersey-custom-open');
  if (edit) {
    const details = edit.closest('details');
    if (details) details.open = true;
    edit.focus();
  }
  return false;
}
async function runJersey(toolId, mode) {
  const savePath = state.activeSave?.path, runPage = state.page;
  const output = content.querySelector("#run-output"), edit = content.querySelector("[data-standard-edit-settings]");
  const preview = content.querySelector("#jersey-preview"), apply = content.querySelector("#jersey-apply");
  const previous = state.jerseyPreviews.get(toolId);
  const isPreview = mode === "preview";
  if (!isPreview && (!previous?.planId || previous.details?.canApply === false)) return;
  let options;
  try {
    if (isPreview && !jerseyLocksReady(toolId)) return;
    options = isPreview ? jerseyOptions(toolId) : { planId: previous.planId };
  } catch (error) {
    toast(readableError(error).message);
    return;
  }
  if (isPreview) {
    state.jerseyPreviews.delete(toolId);
    showStandardPreviewStage(true);
  }
  preview.disabled = true;
  apply.disabled = true;
  edit.disabled = true;
  rememberRunPresentation(output);
  output.innerHTML = toolLoading(isPreview ? "Calculating exact jersey assignments…" : "Verifying preview, creating backup, and applying assignments…");
  const token = beginToolRun(output), current = () => currentToolRun(output, savePath, runPage, token);
  try {
    const result = await window.cfbToolkit.runTool({ toolId, savePath, mode, options });
    if (!current()) { await refreshHistory().catch(() => {}); return; }
    if (isPreview) state.jerseyPreviews.set(toolId, result);
    else state.jerseyPreviews.delete(toolId);
    renderResult(output, result);
    await refreshHistory().catch(() => {});
  } catch (error) {
    if (!current()) return;
    const readable = readableError(error);
    if (/cached result|expired|already been applied|save changed.*preview|source row.*changed/i.test(readable.message)) state.jerseyPreviews.delete(toolId);
    if (!isPreview && state.jerseyPreviews.get(toolId) === previous) renderResult(output, previous);
    showError(readable, output);
    markRunFailure(output, readable, mode);
  } finally {
    if (current()) {
      preview.disabled = false;
      edit.disabled = false;
      const reviewed = state.jerseyPreviews.get(toolId);
      apply.disabled = !reviewed?.planId || reviewed.details?.canApply === false;
    }
  }
}
function bindJersey(toolId) {
  content.querySelector(".standard-config-workspace").addEventListener("change", event => {
    if (toolSettingsRestoreDepth || !event.target.matches("#jersey-skipped,#jersey-protect-ea,#jersey-team-rules,#jersey-retired,#jersey-promotions,#jersey-fill-low,#jersey-custom-json")) return;
    state.jerseyPreviews.clear();
    invalidateJerseyPreview(toolId);
  }); document.querySelector("#jersey-preview")?.addEventListener("click", () => runJersey(toolId, "preview")); document.querySelector("#jersey-apply")?.addEventListener("click", () => runJersey(toolId, "apply")); }

function multiSelect(id, label, values, helper = "Leave empty for all.", defaults = []) { return checkboxPicker(id, label, values, helper, defaults); }
function bindMultiSelectEnhancements(root = content) {
  bindCheckboxPickers(root);
}
function teamPicker(id, label, values, helper, defaults = []) {
  const selectedValues = new Set(defaults.map(String));
  const options = values.map(value => { const optionValue = value.value ?? value.name ?? value, optionLabel = value.label ?? value.name ?? value; const user = (state.homeContext?.controlledTeams ?? []).some(team => team.name === optionLabel) || [...state.prepared.values()].some(prepared => prepared.userControlledTeams?.some(team => (team.name ?? team) === optionLabel)); return { value: String(optionValue), label: String(optionLabel), user }; }).sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true}));
  return `<div class="team-picker" data-team-picker="${id}"><label data-multi-label-for="${id}" data-base-label="${escapeHtml(label)}" data-empty-meaning="${multiSelectEmptyMeaning(id)}">${escapeHtml(label)}</label><div class="team-picker-toolbar"><input class="input" data-team-filter="${id}" placeholder="Search teams…" aria-label="Search ${escapeHtml(label)}"><button type="button" class="button secondary tiny" data-team-all="${id}">All</button><button type="button" class="button secondary tiny" data-team-none="${id}">Clear</button></div><div class="team-picker-summary" data-team-summary="${id}"></div><div class="team-picker-list">${options.map(option => `<label class="team-picker-row" data-team-row="${id}" data-search="${escapeHtml(option.label.toLowerCase())}"><input type="checkbox" data-team-choice="${id}" value="${escapeHtml(option.value)}" ${selectedValues.has(option.value) ? "checked" : ""}><img data-team-logo src="${forceLogoUrl(option.label)}" alt=""><span>${escapeHtml(option.label)}${option.user ? " (User)" : ""}</span></label>`).join("")}</div><select id="${id}" class="team-picker-source" multiple hidden aria-hidden="true">${options.map(option => `<option data-user="${option.user === true}" value="${escapeHtml(option.value)}" ${selectedValues.has(option.value) ? "selected" : ""}>${escapeHtml(option.label)}</option>`).join("")}</select><p class="muted">${helper} Use search or the checkable team rows. All selects every team; Clear removes every selection.</p></div>`;
}
function syncTeamPicker(id, root = content) {
  const shell = root.querySelector(`[data-team-picker="${id}"]`), select = root.querySelector(`#${id}`);
  if (!shell || !select) return;
  const chosen = new Set([...select.selectedOptions].map(option => option.value));
  shell.querySelectorAll(`[data-team-choice="${id}"]`).forEach(input => { input.checked = chosen.has(input.value); });
  const summary = shell.querySelector(`[data-team-summary="${id}"]`), selectedOptions = [...select.selectedOptions];
  summary.innerHTML = selectedOptions.length ? selectedOptions.slice(0, 6).map(option => `<span class="selection-chip">${escapeHtml(option.textContent + (option.dataset.user === "true" ? " (User)" : ""))}</span>`).join("") + (selectedOptions.length > 6 ? `<span class="selection-chip more">+${selectedOptions.length - 6} more</span>` : "") : `<span class="selection-empty">${multiSelectEmptyMeaning(id) === "All" ? "All teams are currently eligible" : "No teams selected"}</span>`;
  updateMultiSelectCount(select);
}
function bindTeamPickers(root = content) {
  root.querySelectorAll("[data-team-picker]").forEach(shell => {
    const id = shell.dataset.teamPicker, select = root.querySelector(`#${id}`);
    if (!select || shell.dataset.bound === "true") return;
    shell.dataset.bound = "true";
    shell.querySelectorAll(`[data-team-choice="${id}"]`).forEach(input => input.addEventListener("change", () => { const option = [...select.options].find(item => item.value === input.value); if (option) option.selected = input.checked; select.dispatchEvent(new Event("change", { bubbles: true })); }));
    shell.querySelector(`[data-team-filter="${id}"]`)?.addEventListener("input", event => { const query = event.target.value.trim().toLowerCase(); shell.querySelectorAll(`[data-team-row="${id}"]`).forEach(row => { row.hidden = Boolean(query && !row.dataset.search.includes(query)); }); shell.querySelector(".team-picker-list").scrollTop = 0; });
    shell.querySelector(`[data-team-all="${id}"]`)?.addEventListener("click", () => { [...select.options].forEach(option => { option.selected = true; }); select.dispatchEvent(new Event("change", { bubbles: true })); });
    shell.querySelector(`[data-team-none="${id}"]`)?.addEventListener("click", () => { [...select.options].forEach(option => { option.selected = false; }); select.dispatchEvent(new Event("change", { bubbles: true })); });
    select.addEventListener("change", () => syncTeamPicker(id, root));
    syncTeamPicker(id, root);
  });
}
const pass = (id, title, description) => `<label class="check-row pass-row"><input id="${id}" type="checkbox" checked><span><strong>${title}</strong><small>${description}</small></span></label>`;
const optionalPass = (id, title, description, checked = false) => `<label class="toggle-card"><input id="${id}" type="checkbox" ${checked ? "checked" : ""}><span><strong>${title}</strong><small>${description}</small></span></label>`;
const ruleToggle = (id, title, description, checked = !id.startsWith("fix-")) => `<label class="toggle-card"><input id="${id}" type="checkbox" ${checked ? "checked" : ""}><span><strong>${title}</strong><small>${description}</small></span></label>`;
function accessoryRecolorControls(prepared) {
  const weights = [["white", "White", 65], ["black", "Black", 20], ["primary", "Team Primary", 10], ["secondary", "Team Secondary", 5]];
  return `<div id="unlocked-color-field" hidden><label for="unlocked-color-theme"><strong>Accessory Color Theme</strong></label><select id="unlocked-color-theme"><option value="team" selected>Team Percentage Distributions</option><option value="weighted">Weighted Mix</option><option value="primary">Team Primary</option><option value="secondary">Team Secondary</option><option value="black">Black</option><option value="white">White</option><option value="random">Even Mix (25% Each)</option></select><p class="muted">Black and White use the matching team color when the jersey shades are close. Tape can follow the main color.</p>${secondaryAccessoryThemeMarkup("patcher")}<div id="accessory-color-weights" class="accessory-color-weights" hidden>${weights.map(([color, label, value]) => `<div><label for="accessory-color-${color}"><strong>${label}</strong></label><div class="input-suffix"><input class="input" id="accessory-color-${color}" data-accessory-color="${color}" type="number" min="0" max="100" step="1" value="${value}"><span>%</span></div></div>`).join("")}<p class="muted accessory-weight-total" id="accessory-color-total">Total: 100% — percentages must add up to 100.</p></div>${teamColorDistributionMarkup(prepared, "accessory")}<label for="tape-color-mode"><strong>Tape Color Behavior</strong></label><select id="tape-color-mode"><option value="accessory">Match Tape to Player Accessory Color</option><option value="distribution">Use Team Percentage Distributions</option></select><p class="muted">Match mode uses the same white, black, primary, or secondary color chosen for the player's accessories, including when their team determines the color. The two team mixes are independent and are kept when you switch modes.</p>${teamColorDistributionMarkup(prepared, "tape")}${cleatColorControlsMarkup(prepared)}</div>`;
}
function accessoryColorWeightOptions() { return Object.fromEntries([...document.querySelectorAll("[data-accessory-color]")].map(input => [input.dataset.accessoryColor, Number(input.value)])); }
function teamTapeOptions() {
  const teams = {};
  for (const input of document.querySelectorAll("[data-tape-team][data-tape-color]")) (teams[input.dataset.tapeTeam] ??= {})[input.dataset.tapeColor] = input.value.trim() === "" ? NaN : Number(input.value);
  return teams;
}
function syncTeamTapeWeights(row) {
  const inputs = [...row.querySelectorAll("[data-tape-color],[data-accessory-team-color]")], total = inputs.reduce((sum, input) => sum + Number(input.value), 0);
  const valid = inputs.every(input => input.value.trim() !== "" && Number.isInteger(Number(input.value)) && Number(input.value) >= 0 && Number(input.value) <= 100) && Math.abs(total - 100) < 0.000001;
  const node = row.querySelector("[data-tape-total],[data-accessory-team-total]");
  node.textContent = `Total: ${Number(total.toFixed(2))}%${valid ? "" : " — must equal 100%"}`;
  node.classList.toggle("invalid", !valid);
  for (const input of inputs) input.setAttribute("aria-invalid", String(!valid));
}
function balanceTeamTapeWeights(row) {
  const inputs = [...row.querySelectorAll("[data-tape-color],[data-accessory-team-color]")], values = inputs.map(input => Math.min(100, Math.max(0, Number(input.value) || 0))), total = values.reduce((a, b) => a + b, 0);
  const scaled = values.map(value => total ? value * 100 / total : 0), units = scaled.map(Math.floor);
  if (!total) units[0] = 100;
  else {
    const order = scaled.map((value, index) => ({ index, fraction: value - units[index] })).sort((a, b) => b.fraction - a.fraction || a.index - b.index);
    for (let remaining = 100 - units.reduce((a, b) => a + b, 0), index = 0; remaining > 0; remaining--, index++) units[order[index % order.length].index]++;
  }
  inputs.forEach((input, index) => { input.value = units[index]; input.dispatchEvent(new Event("change", { bubbles: true })); });
}
function syncAccessoryColorWeights() { syncTeamCleatColors(content); const node = document.querySelector("#accessory-color-total"); if (!node) return; const total = Object.values(accessoryColorWeightOptions()).reduce((sum, value) => sum + value, 0); node.textContent = `Total: ${Number(total.toFixed(2))}% — percentages must add up to 100.`; node.classList.toggle("invalid", Math.abs(total - 100) > 0.000001); }
function recolorReviewRows() {
  if (!document.querySelector("#fix-unlocked-recolor")?.checked) return [["Accessory Color Theme", "Not used"], ["Tape Color", "Not used"]];
  const mode = document.getElementById("unlocked-color-theme").value;
  return [...teamCleatColorReviewRows(),["Accessory Color Theme", selectValueLabel("#unlocked-color-theme")],
    ...(mode === "weighted" ? [["Accessory Color Mix", Object.entries(accessoryColorWeightOptions()).map(([color, value]) => `${color}: ${value}%`).join(" · ")]] : []),
    ...(mode === "team" ? teamColorMixReviewRows("accessory") : []),
    ...(document.getElementById("tape-color-mode").value === "accessory" ? [["Tape Color", "Matches player accessory color"]] : teamColorMixReviewRows("tape"))];
}
function equipmentAvailableTeamCount(prepared) { const included = selected("#equipment-included"); return included.length || prepared.teams.length; }
function equipmentWizardPanel(index, title, description, body) { return `<section class="equipment-wizard-panel" data-equipment-panel="${index}" ${index ? "hidden" : ""}><header class="wizard-panel-heading"><span>${index === 3 ? 2 : index + 1}</span><div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(description)}</p></div></header>${body}</section>`; }
function selectedSummary(id, emptyLabel, filter = () => true) { const select = document.querySelector(id); if (!select) return "—"; const chosen = [...select.selectedOptions].filter(option=>filter(option.value)).map(option => option.textContent.trim()); if (!chosen.length) return emptyLabel; if (chosen.length === select.options.length && chosen.length) return `All ${chosen.length} selected`; return chosen.join(", "); }
function selectValueLabel(id) { const select = document.querySelector(id); return select?.selectedOptions?.[0]?.textContent?.trim() ?? "—"; }
function enabledLabel(id) { return document.querySelector(id)?.checked ? "Enabled" : "Disabled"; }
function equipmentReviewSections(toolId, prepared) {
  const freshman = toolId === "freshman-equipment", minimum = document.querySelector("#equipment-min")?.value || "Any", maximum = document.querySelector("#equipment-max")?.value || "Any";
  const scope = { title: "Player Pool", step: 0, rows: [["Available Teams", `${equipmentAvailableTeamCount(prepared)} of ${prepared.teams.length}`], ["Teams", selectedSummary("#equipment-included", "All teams — no inclusion restriction")], ["Positions", selectedSummary("#equipment-positions", "All positions")], ["Class Years", selectedSummary("#equipment-classes", "All class years")], ["Skin Tone", skinToneScopeSummary(document, 'equipment') || 'All skin tones'], ...(freshman ? [] : [["Body Types", selectedSummary("#equipment-bodies", "All body types")]]), ["Redshirt Scope", selectValueLabel("#equipment-redshirt-group")], ["Overall Range", `${minimum}–${maximum}`], ["Original EA Roster Players", document.querySelector("#equipment-protect-ea")?.checked ? "On - original players protected" : "Off - original players eligible"]] };
  if(freshman)scope.rows.push(["Protect Previously Randomized Players",enabledLabel("#equipment-protect-previous")],["Randomize Donors Too",enabledLabel("#equipment-randomize-donors")]);
  if (freshman) { const manual = document.querySelector("#equipment-donor-mode")?.value === "selected"; return [scope, { title: "Donor Settings", step: 1, rows: [["Donor Pool", manual ? `${selected("#equipment-donor-players").length} selected players from donor source` : "Top-rated players per position"], ...(manual ? [["Selected Donors", selectedSummary("#equipment-donor-players", "None — choose at least one")]] : [["Donors per Position", document.querySelector("#equipment-top")?.value || "30"], ["Donor Save", document.querySelector("#equipment-donor")?.value?.trim() || "Active Dynasty"]]), ["Donor Source", document.querySelector("#equipment-donor")?.value?.trim() || "Active Dynasty"], ["Cross-Position Sources", crossDonorSummary()], ["Cross-Position Chance", `${document.querySelector("#equipment-cross-percent")?.value ?? 10}%`], ["Multiple-Donor Chance", `${document.querySelector("#equipment-multiple-percent")?.value ?? 30}%`]] }, { title: "Equipment Options", step: 2, rows: [["CFB 27 Equipment Pool", enabledLabel("#equipment-vanilla")], ["CFB 27 Pool Settings", document.querySelector("#equipment-vanilla")?.checked ? modPoolSummary("vanilla", prepared) : "Not used"], ["No Drip Profile", enabledLabel("#equipment-no-drip")], ["No Drip Chances", document.querySelector("#equipment-no-drip")?.checked ? noDripChanceSummary() : "Not used"], ["Unlocked Equipment Pool", enabledLabel("#equipment-unlocked")], ["RAW Accessories Equipment Pool", enabledLabel("#equipment-raw-accessories")], ["Equipment Truck Pool", enabledLabel("#equipment-truck")], ["Specter’s Helmets & Visors", enabledLabel("#equipment-specter")], ...(document.querySelector("#equipment-specter")?.checked ? [["Specter Pool Settings", modPoolSummary("specter", prepared)]] : []), ["Ace’s Equipment Additions", enabledLabel("#equipment-ace")], ...(document.querySelector("#equipment-ace")?.checked ? [["Ace Pool Settings", modPoolSummary("ace", prepared)]] : []), ["Unlocked Pool Settings", document.querySelector("#equipment-unlocked")?.checked ? modPoolSummary("unlocked", prepared) : "Not used"], ["RAW Pool Settings", document.querySelector("#equipment-raw-accessories")?.checked ? modPoolSummary("raw", prepared) : "Not used"], ["Equipment Truck Pool Settings", document.querySelector("#equipment-truck")?.checked ? modPoolSummary("eljax", prepared) : "Not used"]] }]; }
  return [scope, { title: "Correction Passes", step: 1, rows: [["Ace’s Equipment Additions", enabledLabel("#patcher-uses-ace")], ...equipmentFrequencyReviewRows(), ...helmetReviewRows(prepared), ["Hand Out Visors", enabledLabel("#fix-visors")], ...(document.querySelector("#fix-visors")?.checked ? [["Visor Frequencies", Object.entries(visorFrequencyOptions()).map(([group, value]) => `${group}: ${value}%`).join(" · ")]] : []), ["Brand Existing Visors", enabledLabel("#fix-oakley-visors")], ["Above-Knee Pants", enabledLabel("#fix-pants")], ["Rolled-Jersey Undershirts", enabledLabel("#fix-rolled")], ["Undershirt Color", selectValueLabel("#undershirt-color")], ...(document.querySelector("#fix-rolled")?.checked && document.querySelector("#undershirt-color")?.value === "custom" ? [["Undershirt Percentages", undershirtWeightsSummary(undershirtWeightOptions())]] : []), ["Mid-Sock Replacement", enabledLabel("#fix-socks")], ["Equipment Compatibility", enabledLabel("#fix-sleeves")], ["Nike Thigh Pads", enabledLabel("#fix-nike")], ["Remove Specific Item(s)", enabledLabel("#fix-remove-equipment")], ...(document.querySelector("#fix-remove-equipment")?.checked ? [["Items to Remove", selectedSummary("#equipment-remove-items", "None selected")]] : []), ["Remove Handwarmers", enabledLabel("#fix-handwarmers")], ["Clear Tattoos", enabledLabel("#fix-clear-tattoos")]] }, { title: "Modded Correction Passes", step: 2, rows: [["Bear’s Pads Sleeve Fit", enabledLabel("#fix-bears-pads")], ["Sleeve Replacement", document.querySelector("#fix-bears-pads")?.checked ? selectValueLabel("#bears-pads-style") : "Not used"], ["Add Mouthpieces", enabledLabel("#fix-unlocked-mouthpieces")], ["Mouthpiece Colors", document.querySelector("#fix-unlocked-mouthpieces")?.checked ? selectValueLabel("#unlocked-mouthpiece-colors") : "Not used"], ["Reroll Existing Mouthpieces", document.querySelector("#fix-unlocked-mouthpieces")?.checked ? enabledLabel("#randomize-existing-mouthpieces") : "Not used"], ["Position / Style Mix", mouthpiecePositionSummary()], ["Branded Mouthpiece Frequency", `${document.querySelector("#mouthpiece-branded-frequency")?.value ?? 75}%`], ["Recolor Accessories", enabledLabel("#fix-unlocked-recolor")], ...recolorReviewRows(), ["Lower Rolled Jersey", enabledLabel("#fix-unlocked-lower-jersey")], ...(document.getElementById("fix-unlocked-lower-jersey")?.checked ? [["Lower Jersey Frequencies", uniformCapSummary("lower")]] : []), ["Cutoff Pants", enabledLabel("#fix-unlocked-cutoff-pants")], ...(document.getElementById("fix-unlocked-cutoff-pants")?.checked ? [["Cutoff Pants Settings", uniformCapSummary("cutoff")]] : []), ["Unlocked Sock Styles", enabledLabel("#fix-unlocked-socks")], ["Add Tattoos", enabledLabel("#fix-unlocked-tattoos")], ["Tattoo Pool", document.querySelector("#fix-unlocked-tattoos")?.checked ? selectedSummary("#unlocked-tattoo-pool", "None — no new tattoos", isActivePatcherTattooChoice) : "Not used"], ["Tattoo Frequency", document.querySelector("#fix-unlocked-tattoos")?.checked ? tattooFrequencySummary(document, "patcher-tattoo") : "Not used"]] }];
}
function equipmentReviewMarkup(toolId, prepared, editable = true) { return `<div class="equipment-review-groups">${equipmentReviewSections(toolId, prepared).map(section => `<section class="equipment-review-group"><header><h3>${escapeHtml(section.title)}</h3>${editable ? `<button type="button" class="button secondary tiny" data-edit-equipment-step="${section.step}">Edit</button>` : ""}</header><dl>${section.rows.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl></section>`).join("")}</div>`; }
function equipmentCompactConfiguration(toolId, prepared) { const sections = equipmentReviewSections(toolId, prepared), chips = [`${equipmentAvailableTeamCount(prepared)} teams`, selectedSummary("#equipment-positions", "All positions"), document.querySelector("#equipment-protect-ea")?.checked ? "EA player protection on" : "EA player protection off"]; if (toolId === "freshman-equipment") { chips.push(`${document.querySelector("#equipment-cross-percent")?.value ?? 10}% cross-position`); if (document.querySelector("#equipment-no-drip")?.checked) chips.push("No Drip"); if (document.querySelector("#equipment-vanilla")?.checked) chips.push("CFB 27 Equipment pool"); if (document.querySelector("#equipment-unlocked")?.checked) chips.push("Unlocked pool"); if (document.querySelector("#equipment-ace")?.checked) chips.push("Ace’s Equipment Additions"); if (document.querySelector("#equipment-raw-accessories")?.checked) chips.push("RAW Accessories"); if (document.querySelector("#equipment-truck")?.checked) chips.push("Equipment Truck"); } else { const enabled = sections.slice(1).flatMap(section => section.rows.filter(([, value]) => value === "Enabled")); chips.push(`${enabled.length} passes enabled`); } return chips.map(chip => `<span class="selection-chip">${escapeHtml(chip)}</span>`).join(""); }
function equipmentPreviewWorkspace(toolId, prepared) { return `<section class="equipment-preview-workspace" id="equipment-preview-workspace" hidden><header class="dedicated-preview-header"><div><div class="eyebrow">Save unchanged until Apply</div><h2>${toolId === "freshman-equipment" ? "Equipment Randomizer" : "Equipment Patcher"} Preview</h2><p>Review the proposed changes below. Nothing is written to your save until you choose Apply.</p></div><button type="button" class="button secondary" id="equipment-edit-settings">Edit Settings</button></header><section class="current-configuration"><div><strong>Current Configuration</strong><div class="configuration-chips" id="equipment-preview-compact">${equipmentCompactConfiguration(toolId, prepared)}</div></div><details><summary>View Full Configuration</summary><div id="equipment-preview-configuration">${equipmentReviewMarkup(toolId, prepared, false)}</div></details></section><div id="run-output"></div><div class="preview-apply-bar actions"><div><strong>Ready to apply these changes?</strong><span>The toolkit creates a backup first, then writes exactly what is shown in this preview.</span></div><button class="button" id="equipment-apply" disabled>Back Up &amp; Apply Preview</button></div></section>`; }
function updateEquipmentReview(toolId, prepared) {
  const compact = content.querySelector("#equipment-preview-compact"), full = content.querySelector("#equipment-preview-configuration");
  if (compact) compact.innerHTML = equipmentCompactConfiguration(toolId, prepared);
  if (full) full.innerHTML = equipmentReviewMarkup(toolId, prepared, false);
}
function showEquipmentPreviewWorkspace(show) {
  const config = content.querySelector("#equipment-config-workspace"), preview = content.querySelector("#equipment-preview-workspace");
  if (!config || !preview) return;
  const scroller = content;
  if (show) config.equipmentReturnScroll = scroller?.scrollTop;
  config.hidden = show;
  preview.hidden = !show;
  if (show) ToolkitWorkspace.scrollToStart();
  else if (scroller && config.equipmentReturnScroll !== undefined) scroller.scrollTop = config.equipmentReturnScroll;
}
let equipmentPreparationGeneration = 0;
async function equipmentPage(tool) {
  const generation = ++equipmentPreparationGeneration;
  if (!state.activeSave?.exists) { content.innerHTML = `${toolHeader(tool)}${inputCard(tool)}`; bindCommon(); return; }
  content.innerHTML = `${toolHeader(tool)}<section class="card section">${toolLoading(`Reading teams and equipment filters…`)}</section>`; bindCommon();
  try {
    const key = `${tool.id}|${state.activeSave.path}`;
    const prepared = await window.cfbToolkit.prepareTool({ toolId: tool.id, savePath: state.activeSave.path });
    if (generation !== equipmentPreparationGeneration || state.page !== tool.id || key !== `${tool.id}|${state.activeSave?.path}`) return;
    state.prepared.set(key, prepared);
    const freshman = tool.id === "freshman-equipment";
    const savedDonorSettings = structuredClone(state.toolSettings.get(tool.id) ?? {});
    const scope = equipmentWizardPanel(0, "Player Pool", "Choose exactly who can be affected.", `<div class="player-pool-toolbar"><p class="scope-note">Choose All Teams, or Selected Teams and check the teams to change. To skip teams, choose All, then uncheck them.</p></div><div class="player-pool-layout"><section class="player-pool-group team-scope-group equipment-team-only"><div class="team-picker-grid">${teamPicker("equipment-included", "Teams", prepared.teams, "Empty means all teams. Select All, then uncheck any teams you want to skip.")}</div></section>${equipmentPlayerFiltersMarkup(prepared, "equipment", {includeBodyTypes: !freshman})}${originalEaProtectionMarkup("equipment-protect-ea")}</div>`);
    const donor = freshman ? equipmentWizardPanel(1, "Donor Settings", "Choose where players copy realistic equipment combinations from.", `<div class="probability-grid">${percentageControl("equipment-cross-percent", "Cross-Position Mixing Chance", 10, "Controls other-position mixing when own-position and other donors are both allowed. Selecting only another position always uses that source. Existing presets retain their original chances.")}${percentageControl("equipment-multiple-percent", "Multiple-Donor Chance", 30, "Mixes helmet, upper-body, and lower-body gear from the usual donor pool. The remaining chance uses one donor.")}</div><p class="muted" id="equipment-mixing-help"></p>${crossDonorMarkup(prepared)}${donorFileSourceMarkup(prepared)}<label for="equipment-donor-mode"><strong>Donor Pool</strong></label><select id="equipment-donor-mode"><option value="top">Top-Rated Players per Position</option><option value="selected">Choose Specific Players from Donor Source</option></select><div id="equipment-top-donors"><label for="equipment-top"># of Donors Per Position</label><input class="input" id="equipment-top" type="number" min="1" step="1" value="30"><p class="muted" id="donor-count-help">Uses the top 30 eligible players at each position.</p><p class="scope-note">More donors provide more variety. Fewer donors keep results closer to the highest-rated players.</p></div><div id="equipment-selected-donors" hidden>${multiSelect("equipment-donor-players", "Donor Players", prepared.donorPlayers ?? [], "Choose at least one donor. Only checked players supply equipment. Eligible roster sophomores, juniors, and seniors are listed. Donors from the Active Dynasty keep their own equipment.")}</div>`) : "";
    const rules = freshman ? equipmentWizardPanel(2, "Equipment Options", "Choose optional ways to add more equipment variety.", `<div class="toggle-grid">${optionalPass("equipment-no-drip", "No Drip Profile", "Gives some players fewer decorative accessories. Linemen keep their gloves and braces.", true)}${optionalPass("equipment-vanilla", "CFB 27 Equipment Pool", "Adds standard game equipment without requiring a mod. Choose items and category chances on Configure. Face paint starts with your donor, and only changes when an enabled pool rolls a replacement.", true)}${optionalPass("equipment-unlocked", "Unlocked Equipment Pool", "Adds equipment that requires Unlocked, including rubber bands, double sleeves, compression-leg layers, branded mouthpieces, thigh pads and custom facepaint. Standard equipment has its own CFB 27 Equipment pool. Custom facepaint does not need to be worn by a donor. <strong class=\"requirement\">Requires CFB27 Unlocked v0.99+ by Orckestra.</strong>")}${optionalPass("equipment-ace", "Ace’s Equipment Additions", EquipmentCollisions.aceHelp)}${optionalPass("equipment-raw-accessories", "RAW Accessories Equipment Pool", "Adds Raw turtlenecks, diamond and gold/silver cross necklaces, white/black/primary Battle and Nike skullcaps, five backplates for players without a flak jacket, optional RAW Jamo sleeves (off by default), and custom facepaint, eye tape, and diamond-earring/facepaint combinations. Can be combined with the Unlocked pool. <strong class=\"requirement\">Requires RAW Accessories v3.2.1+ by Delonte RAW.</strong>")}${optionalPass("equipment-specter", "Specter’s Helmets &amp; Visors", EquipmentCollisions.specterHelp)}${optionalPass("equipment-truck", "ELJAX's Equipment Truck Pool", "Adds team-branded sleeves and visors, brand-logo chin covers, QB-only waist playcall bands, logo handwarmers, and jersey-number/cross thigh pads. Configure items and chances for each category; logo handwarmers start disabled. <strong class='requirement'>Requires GameDay Gear v2.0+ (ELJAX's Equipment Truck) by ElJax YT.</strong>")}</div><div id="equipment-no-drip-chances" hidden>${noDripSettingsMarkup()}</div><div id="equipment-expanded-chance" hidden><input type="hidden" id="equipment-expanded-percent" value="10"></div>${modPoolControlsMarkup()}<p class="scope-note">Your Player Pool selections decide which players can be changed. Configure each mod pool to choose allowed items and independent category chances. These choices control new pool additions, not equipment already copied from donors.</p>`) : equipmentWizardPanel(1, "Correction Passes", "Choose the equipment issues you want the toolkit to correct.", `<div class="ops-subheading">Helmet / Face</div><section class="helmet-pass-block">${ruleToggle("fix-helmet", "Improve Helmets and Facemasks", "Repair helmet combinations or apply a chosen helmet mix. Configure helmet percentages and compatible facemask pools together below, including offensive line.")}${helmetEditorControls()}</section><div class="toggle-grid">${ruleToggle("fix-visors", "Hand Out Visors", "Adds Oakley Clear visors using configurable chances and limits for each position group.")}${visorSettingsMarkup(prepared)}${ruleToggle("fix-oakley-visors", "Brand Existing Visors", "Swaps unbranded clear, reflective, dark, and smoke visors to their matching Oakley variants. Does not add visors or change the tint.", false)}</div><div class="ops-divider"></div><div class="ops-subheading">Uniform Fit</div><div class="toggle-grid">${ruleToggle("fix-pants", "Above-Knee Pants", "Changes long pants to the above-knee style.")}${ruleToggle("fix-rolled", "Rolled-Jersey Undershirts", "Adds a visible undershirt to cropped jerseys that need one, while keeping the occasional no-shirt look.")}${ruleToggle("fix-socks", "Mid-Sock Replacement", `${prepared.sockDistribution} Offensive linemen keep mid socks.`)}</div>${undershirtSettingsMarkup(prepared)}<div id="remove-equipment-field">${checkboxPicker("equipment-remove-items", "Items to Remove", prepared.removalCatalog??[], "Choose optional items to remove. Player filters apply to every selected item. All and Clear affect the current category and search results.")}</div><div class="ops-divider"></div><div class="ops-subheading">Compatibility &amp; Style</div><div class="toggle-grid">${ruleToggle("fix-sleeves", "Equipment Compatibility", "Fixes equipment combinations that overlap or do not fit together correctly.")}${ruleToggle("fix-nike", "Nike Thigh Pads", "Replaces generic thigh pads with the Nike version.")}${ruleToggle("fix-clear-tattoos", "Clear Tattoos", "Removes arm, leg, and other tattoos from eligible players without changing equipment. Cannot be combined with Add Tattoos.", false)}${ruleToggle("fix-remove-equipment", "Remove Specific Item(s)", "Remove chosen items from the players and teams selected above. Matches original and final items, after your other changes.", false)}${ruleToggle("fix-handwarmers", "Remove Handwarmers", "Removes existing handwarmers only. Waist playcall bands and every other item stay unchanged.", false)}</div>`);
    const mouthpieceColorChoice = `<div id="unlocked-mouthpiece-color-field" class="configuration-stack" hidden><div class="configuration-field"><label for="unlocked-mouthpiece-colors"><strong>Mouthpiece Colors</strong></label><select id="unlocked-mouthpiece-colors"><option value="safe">Team Colors, Black, or White (Recommended)</option><option value="random">Allow Randomly Colored Mouthpieces</option></select><p class="muted">Team colors include the verified Battle, Nike, and Shock two-color combinations. The colorful option also adds unbranded, Battle, and NXTRND hanging pacifiers in bright colors. Pink is rare. Existing mouthpieces are preserved by default.</p></div>${mouthpiecePositionMarkup(prepared)}${optionalPass("randomize-existing-mouthpieces", "Reroll Existing Mouthpieces", "Replaces existing mouthpieces using the same pool, brand frequency, position rules, and color setting as new mouthpieces. Leave off to preserve them. Position settings apply to additions and rerolls.")}${percentageControl("mouthpiece-branded-frequency", "Branded Mouthpiece Frequency (%)", 75, "Current Defaults rolls the brand first. Custom Position Settings rolls the style first; this is then the branded chance among hanging mouthpieces. Verified branded designs are hanging only. Pink stays rare.")}</div>`;
    const optional = freshman ? "" : equipmentWizardPanel(2, "Modded Correction Passes", "Optional fixes for specific equipment mods.", `<div class="toggle-grid">${optionalPass("fix-unlocked-mouthpieces", "Add Mouthpieces", "Adds position-appropriate mouthpieces to most eligible players without removing valid existing ones. Mouthpiece Frequency is both the chance per eligible player and the per-team limit. It starts at 85%; Fill to Frequency skips the roll. Known non-mouthpiece items incorrectly stored in the mouthpiece slot are repaired and clearly labeled in Preview. <strong class=\"requirement\">Requires CFB27 Unlocked v0.99+ by Orckestra.</strong>")}${optionalPass("fix-unlocked-recolor", "Recolor Accessories", "Gives players matching accessory colors. Tape matches their accessory color by default, or uses your team-by-team percentages. Includes all Equipment Truck sleeve colors. <strong class=\"requirement\">Requires CFB27 Unlocked v0.99+ by Orckestra.</strong>")}${optionalPass("fix-unlocked-lower-jersey", "Lower Rolled Jersey", "Lowers the two supported rolled-jersey styles up to your position caps. <strong class=\"requirement\">Requires CFB27 Unlocked v0.99+ by Orckestra.</strong>")}${optionalPass("fix-unlocked-cutoff-pants", "Cutoff Pants", "Add cutoff pants at your chosen frequencies. You can also replace all below-knee pants in your player selection. <strong class=\"requirement\">Requires CFB27 Unlocked v0.99+ by Orckestra.</strong>")}${optionalPass("fix-unlocked-socks", "Unlocked Sock Styles", "Replaces vanilla mid socks with Crew Cut and vanilla high socks with Unlocked High Socks. Takes priority over Mid-Sock Replacement. Leg tattoos preserve sock styles. <strong class=\"requirement\">Requires CFB27 Unlocked v0.99+ by Orckestra.</strong>")}${optionalPass("fix-unlocked-tattoos", "Add Tattoos", "Adds mostly arm tattoos, sometimes leg tattoos, and occasionally both. Both arms may receive different tattoos. Existing sleeves and tattoos are preserved; leg tattoos preserve socks and retain the existing bare-leg adjustment. <strong class=\"requirement\">Requires CFB27 Unlocked v0.99+ by Orckestra.</strong>")}${optionalPass("fix-bears-pads", "Bear’s Pads Sleeve Fit", "Fixes Double, Padded, and Compression sleeves on Standard body types only. Changes only the affected arm sleeves. <strong class=\"requirement\">Requires Bear’s Pads by Bear5.</strong>")}</div><div id="bears-pads-style-field" hidden><label for="bears-pads-style"><strong>Replacement Style</strong></label><select id="bears-pads-style"><option value="shooter">Shooter Sleeve — Keep Color</option><option value="none">No Sleeve</option><option value="mixed">50/50 Shooter Sleeve or No Sleeve</option></select><p class="muted">Shooter sleeves keep the existing outer sleeve color where available. The mixed option rolls separately for each affected arm.</p></div>${mouthpieceColorChoice}${accessoryRecolorControls(prepared)}${uniformCapMarkup(prepared)}<div id="unlocked-tattoo-field" class="configuration-stack" hidden>${tattooFrequencyMarkup("patcher-tattoo")}${multiSelect("unlocked-tattoo-pool", "Tattoo Pool", prepared.tattooPool ?? [], "Choose the designs that may be added. Japanese and Polynesian styles start unchecked; select them to include them. All includes every style. Clear means no new tattoos; existing tattoos are kept. CujoMatty and leg designs retain numbers because their source names do not describe the artwork.", (prepared.tattooPool ?? []).filter(item => item.defaultSelected !== false).map(item => item.value))}</div>`);
    content.innerHTML = `${toolHeader(tool)}${freshman ? randomizerWorkspaceMarkup({scope,donor,rules}) : patcherWorkspaceMarkup({scope,rules,optional})}${equipmentPreviewWorkspace(tool.id, prepared)}`;
    bindCommon(); bindEquipment(tool.id); restoreToolSettings(); if (freshman) mountRandomizerFlow(); else mountPatcherFlow(); await restoreDonorSelection(savedDonorSettings); if (generation !== equipmentPreparationGeneration || state.page !== tool.id || key !== `${tool.id}|${state.activeSave?.path}`) return; captureToolSettings(); updateEquipmentScopeStats(prepared); updateEquipmentReview(tool.id, prepared);
    const cachedPreview = state.equipmentPreviews.get(tool.id); if (cachedPreview) { renderResult(document.querySelector("#run-output"), cachedPreview); document.querySelector("#equipment-apply").disabled = !cachedPreview.planId || cachedPreview.details?.canApply === false; showEquipmentPreviewWorkspace(true); }
  } catch (error) { if (generation === equipmentPreparationGeneration && state.page === tool.id) showError(readableError(error)); }
}
function equipmentActions(toolId) { return `<div class="actions"><button class="button secondary" id="equipment-preview" ${state.activeSave?.exists ? "" : "disabled"}>Preview Changes</button><button class="button" id="equipment-apply" disabled>Back up & apply preview</button></div><div id="run-output"></div>`; }
const selected = id => [...(document.querySelector(id)?.selectedOptions ?? [])].map(option => option.value);
function equipmentOptions(toolId) {
  const freshman = toolId === "freshman-equipment";
  return {
    balanceCleats: !freshman && document.getElementById('fix-balance-cleats')?.checked === true,
    cleatBalanceMode: !freshman ? document.getElementById('cleat-balance-mode')?.value : undefined,
    protectPreviouslyRandomized: document.getElementById('equipment-protect-previous')?.checked !== false, randomizeDonors: document.getElementById('equipment-randomize-donors')?.checked === true,
    fillFrequencies: Object.fromEntries(['visors','mouthpieces','lowerJersey','cutoffPants'].map(key=>[key,document.getElementById('frequency-fill-'+key)?.checked===true])),
    tattooChances: Object.fromEntries(['arm','leg','both','doubleArm','differentArms','leftArm'].map(key=>[key,Number(document.getElementById('tattoo-chance-'+key)?.value??({arm:80,leg:12,both:8,doubleArm:40,differentArms:35,leftArm:50})[key])])),
    top: freshman ? Number(document.querySelector("#equipment-top").value) : undefined, donorSave: freshman ? document.querySelector("#equipment-donor").value.trim() : "",
    donorSources: freshman ? readJsonControl("equipment-donor-sources-json", {}) : undefined, crossDonorGroups: freshman ? readJsonControl("equipment-cross-groups-json", null) : undefined, mouthpiecePositions: freshman ? undefined : readJsonControl("mouthpiece-positions-json", null), mouthpieceLimits: freshman ? undefined : readJsonControl("mouthpiece-limits-json", null), donorFingerprint: freshman ? document.getElementById("equipment-donor-fingerprint").value : "",
    donorMode: freshman ? document.querySelector("#equipment-donor-mode").value : undefined, donorRows: freshman && document.querySelector("#equipment-donor-mode").value === "selected" ? selected("#equipment-donor-players") : undefined,
    includedTeams: selected("#equipment-included"), excludedTeams: [], positions: selected("#equipment-positions"), classes: selected("#equipment-classes"), bodyTypes: freshman ? [] : selected("#equipment-bodies"), skinToneGroups: selected('#equipment-skin-tone-groups'),
    redshirtGroup: document.querySelector("#equipment-redshirt-group").value, minimumOverall: document.querySelector("#equipment-min").value, maximumOverall: document.querySelector("#equipment-max").value, protectOriginalEaPlayers: document.querySelector("#equipment-protect-ea").checked,
    pantsFix: !freshman && document.querySelector("#fix-pants").checked, helmetFix: !freshman && document.querySelector("#fix-helmet").checked, rolledJerseyFix: !freshman && document.querySelector("#fix-rolled").checked, undershirtColor: !freshman ? document.querySelector("#undershirt-color").value : "weighted",
    allowVicisZero2: false, facemaskPools: freshman ? undefined : readJsonControl("facemask-pools-json", null), undershirtWeights: freshman ? undefined : undershirtWeightOptions(), visorFrequencies: freshman ? undefined : visorFrequencyOptions(), balanceExistingHelmets: !freshman && document.querySelector("#helmet-balance").checked,
    helmetDistribution: !freshman ? helmetDistributionOptions() : null, bearsPadsSleeveFix: !freshman && document.querySelector("#fix-bears-pads").checked, bearsPadsReplacement: !freshman ? document.querySelector("#bears-pads-style").value : "shooter", removeEquipment: !freshman && Boolean(document.querySelector("#fix-remove-equipment")?.checked), removeEquipmentItems: !freshman ? [...(document.querySelector("#equipment-remove-items")?.selectedOptions??[])].map(option=>option.value) : [], removeHandwarmers: !freshman && document.querySelector("#fix-handwarmers").checked,
    lowerRolledJerseyFix: !freshman && document.getElementById("fix-unlocked-lower-jersey").checked, cutoffPantsFix: !freshman && document.getElementById("fix-unlocked-cutoff-pants").checked,
    lowerJerseyCaps: freshman ? undefined : uniformCapOptions("lower"), cutoffPantsCaps: freshman ? undefined : uniformCapOptions("cutoff"), cutoffMidLengthPercent: freshman ? undefined : configurationNumber(document,"cutoff-mid-length-percent"), replaceStandardWithCutoff: !freshman && document.getElementById("cutoff-replace-standard").checked, adjustOutfitForCutoff: !freshman && document.getElementById("cutoff-adjust-outfit").checked,
    sockFix: !freshman && document.querySelector("#fix-socks").checked, unlockedSocksFix: !freshman && document.querySelector("#fix-unlocked-socks").checked, sleeveCompatibilityFix: !freshman && document.querySelector("#fix-sleeves").checked, nikeThighPads: !freshman && document.querySelector("#fix-nike").checked, visorFix: !freshman && document.querySelector("#fix-visors").checked, oakleyVisorFix: !freshman && document.querySelector("#fix-oakley-visors").checked,
    crossPositionPercent: freshman ? Number(document.querySelector("#equipment-cross-percent").value) : undefined, multipleDonorPercent: freshman ? Number(document.querySelector("#equipment-multiple-percent").value) : undefined,
    modPools: freshman ? modPoolOptions() : undefined, expandedEquipmentPercent: freshman ? Number(document.querySelector("#equipment-expanded-percent").value) : undefined, noDripPercentages: freshman ? noDripPositionOptions() : undefined,
    usingVanillaPool: freshman && document.querySelector("#equipment-vanilla").checked, noDripProfile: freshman && document.querySelector("#equipment-no-drip").checked, usingUnlockedMod: freshman ? document.querySelector("#equipment-unlocked").checked : Boolean(document.querySelector("#patcher-uses-unlocked")?.checked), ...(document.querySelector(freshman ? "#equipment-ace" : "#patcher-uses-ace")?.checked ? { usingAceEquipmentMod: true } : {}), usingRawAccessoriesMod: Boolean(document.querySelector(freshman ? "#equipment-raw-accessories" : "#patcher-uses-raw")?.checked), usingEquipmentTruckMod: freshman && document.querySelector("#equipment-truck").checked, ...(document.querySelector(freshman ? "#equipment-specter" : "#patcher-uses-specter")?.checked ? {usingSpecterMod:true} : {}),
    unlockedMouthpieceFix: !freshman && document.querySelector("#fix-unlocked-mouthpieces").checked, allowRandomMouthpieceColors: !freshman && document.querySelector("#unlocked-mouthpiece-colors").value === "random", rerollExistingMouthpieces: !freshman && document.querySelector("#randomize-existing-mouthpieces").checked, unlockedRecolorFix: !freshman && document.querySelector("#fix-unlocked-recolor").checked,
    brandedMouthpieceFrequency: freshman ? undefined : Number(document.querySelector("#mouthpiece-branded-frequency").value),
    clearTattoos: !freshman && document.querySelector("#fix-clear-tattoos").checked,
    unlockedTattooFix: !freshman && document.querySelector("#fix-unlocked-tattoos").checked, unlockedTattooSelection: freshman ? undefined : selected("#unlocked-tattoo-pool").filter(isActivePatcherTattooChoice), tattooFrequency: freshman ? undefined : tattooFrequencyOptions(document, "patcher-tattoo"),
    cleatColorMode: freshman ? undefined : document.getElementById("cleat-color-mode")?.value, teamCleatColors: freshman ? undefined : teamCleatColorOptions(),
    secondaryAccessoryTheme: freshman ? undefined : secondaryAccessoryThemeOptions(document, "patcher"), tapeColorMode: freshman ? undefined : document.querySelector("#tape-color-mode").value, unlockedColorTheme: !freshman ? document.querySelector("#unlocked-color-theme").value : "weighted", accessoryColorWeights: freshman ? undefined : accessoryColorWeightOptions(), teamAccessoryColors: freshman ? undefined : teamAccessoryOptions(), teamTapeColors: freshman ? undefined : teamTapeOptions()
  };
}
function invalidateEquipment(toolId) { state.equipmentPreviews.delete(toolId); const apply = document.querySelector("#equipment-apply"); if (apply) apply.disabled = true; }
function updateEquipmentScopeStats(prepared) { const positions = selected("#equipment-positions"), teamNode = document.querySelector("#equipment-team-stat"), positionNode = document.querySelector("#equipment-position-stat"); if (teamNode) teamNode.textContent = equipmentAvailableTeamCount(prepared).toLocaleString(); if (positionNode) positionNode.textContent = positions.length ? positions.length.toLocaleString() : "ALL"; }
async function runEquipment(toolId, mode) {
  const runSave = state.activeSave?.path, runPage = state.page;
  const output = content.querySelector("#run-output"), edit = content.querySelector("#equipment-edit-settings");
  const previewButton = content.querySelector("#equipment-preview"), apply = content.querySelector("#equipment-apply");
  const previous = state.equipmentPreviews.get(toolId);
  const isPreview = mode === "preview";
  if (!isPreview && (!previous?.planId || previous.details?.canApply === false)) return;

  let options;
  if (isPreview) {
    const scopeMode = content.querySelector("#selection-mode-equipment-included");
    if (scopeMode?.value === "selected" && !selected("#equipment-included").length) {
      toast("Select at least one recipient team, or choose All Teams.");
      return;
    }
    try { options = equipmentOptions(toolId); }
    catch (error) {
      showError(readableError(error), content.querySelector("#equipment-wizard-status"));
      return;
    }
    state.equipmentPreviews.delete(toolId);
    showEquipmentPreviewWorkspace(true);
  } else options = { planId: previous.planId };

  previewButton.disabled = true;
  apply.disabled = true;
  edit.disabled = true;
  output.innerHTML = toolLoading(isPreview ? "Building exact equipment preview…" : "Verifying preview, backing up, and applying…");
  const token = beginToolRun(output);
  const current = () => currentToolRun(output, runSave, runPage, token);
  try {
    const result = await window.cfbToolkit.runTool({ toolId, savePath: runSave, mode, options });
    if (!current()) { await refreshHistory().catch(() => {}); return; }
    if (isPreview) state.equipmentPreviews.set(toolId, result);
    else state.equipmentPreviews.delete(toolId);
    renderResult(output, result);
    await refreshHistory().catch(() => {});
    if (!current()) return;
    if (isPreview) {
      content.querySelector("#equipment-wizard-status").textContent = "";
      const prepared = state.prepared.get(`${toolId}|${runSave}`);
      if (prepared) updateEquipmentReview(toolId, prepared);
    } else if (toolId === "freshman-equipment") await offerEquipmentPlayerDna(result, runSave, runPage);
  } catch (error) {
    if (!current()) return;
    const readable = readableError(error);
    if (/cached result|expired|already been applied|save changed.*preview|source row.*changed|donor file changed/i.test(readable.message)) state.equipmentPreviews.delete(toolId);
    if (!isPreview && state.equipmentPreviews.get(toolId) === previous) renderResult(output, previous);
    showError(readable, output);
    markRunFailure(output, readable, mode);
  } finally {
    if (current()) {
      previewButton.disabled = false;
      edit.disabled = false;
      const result = state.equipmentPreviews.get(toolId);
      apply.disabled = !result?.planId || result.details?.canApply === false;
      refreshPatcherFlow();
    }
  }
}
function percentageControl(id, label, value, helper = "") { return `<div><label for="${id}"><strong>${label}</strong></label><div class="input-suffix"><input class="input" id="${id}" type="number" min="0" max="100" step="1" value="${value}"><span>%</span></div>${helper ? `<p class="muted">${helper}</p>` : ""}</div>`; }
function noDripChanceSummary() { return noDripPositionSummary(); }
function bindEquipment(toolId) {
  const prepared = state.prepared.get(`${toolId}|${state.activeSave.path}`);
  const updateDonorMode = () => { const manual = document.querySelector("#equipment-donor-mode")?.value === "selected"; const top = document.querySelector("#equipment-top-donors"), players = document.querySelector("#equipment-selected-donors"); if (!top || !players) return; top.hidden = manual; players.hidden = !manual; top.querySelectorAll("input,button").forEach(input => input.disabled = manual); };
  document.querySelector("#equipment-donor-mode")?.addEventListener("change", updateDonorMode);
  updateDonorMode();
  const updateMixingHelp = () => { const cross = document.querySelector("#equipment-cross-percent"), multiple = document.querySelector("#equipment-multiple-percent"), help = document.querySelector("#equipment-mixing-help"); if (!help) return; const remaining = 100 - Number(cross.value) - Number(multiple.value); help.textContent = remaining < 0 ? "Mixing chances must total no more than 100%." : `${remaining}% single-donor chance when compatible cross-position donors are available. If not, the cross-position share stays in the usual donor pool.`; multiple.setCustomValidity(remaining < 0 ? help.textContent : ""); };
  document.querySelector("#equipment-cross-percent")?.addEventListener("input", updateMixingHelp); document.querySelector("#equipment-multiple-percent")?.addEventListener("input", updateMixingHelp); document.querySelector("#equipment-cross-percent")?.addEventListener("change", updateMixingHelp); document.querySelector("#equipment-multiple-percent")?.addEventListener("change", updateMixingHelp); updateMixingHelp();
  document.querySelector("#equipment-no-drip")?.addEventListener("change", event => { document.querySelector("#equipment-no-drip-chances").hidden = !event.target.checked; });
  const updateExtraGearChance = () => { const panel = document.querySelector("#equipment-expanded-chance"); if (panel) panel.hidden = !(document.querySelector("#equipment-unlocked")?.checked || document.querySelector("#equipment-raw-accessories")?.checked || document.querySelector("#equipment-truck")?.checked); };
  document.querySelector("#equipment-unlocked")?.addEventListener("change", updateExtraGearChance);
  document.querySelector("#equipment-raw-accessories")?.addEventListener("change", updateExtraGearChance); document.querySelector("#equipment-truck")?.addEventListener("change", updateExtraGearChance); updateExtraGearChance();
  document.querySelector("#undershirt-color")?.addEventListener("change", event => { document.querySelector("#undershirt-distribution").hidden = event.target.value !== "weighted"; });
  document.querySelector("#fix-rolled")?.addEventListener("change", event => { document.querySelector("#undershirt-field").hidden = !event.target.checked; invalidateEquipment(toolId); });
  bindHelmetEditor(prepared);
  const updateBearsStyle = () => { const field = document.querySelector("#bears-pads-style-field"); if (field) field.hidden = !document.querySelector("#fix-bears-pads").checked; }; document.querySelector("#fix-bears-pads")?.addEventListener("change", updateBearsStyle); updateBearsStyle();
  document.querySelector("#fix-unlocked-recolor")?.addEventListener("change", event => { document.querySelector("#unlocked-color-field").hidden = !event.target.checked; invalidateEquipment(toolId); });
  document.querySelector("#tape-color-mode")?.addEventListener("change", event => { document.querySelector("#tape-distribution-settings").hidden = event.target.value === "accessory"; });
  document.querySelector("#unlocked-color-theme")?.addEventListener("change", event => { document.querySelector("#accessory-color-weights").hidden = event.target.value !== "weighted"; document.getElementById("accessory-team-distribution-settings").hidden = event.target.value !== "team"; syncSecondaryAccessoryTheme(content); });
  document.querySelectorAll("[data-accessory-color]").forEach(input => { for (const eventName of ["input", "change"]) input.addEventListener(eventName, () => { syncAccessoryColorWeights(); invalidateEquipment(toolId); if (prepared) updateEquipmentReview(toolId, prepared); }); });
  document.querySelectorAll("[data-tape-team-row]").forEach(row => {
    row.querySelectorAll("[data-tape-color]").forEach(input => { for (const eventName of ["input", "change"]) input.addEventListener(eventName, () => { syncTeamTapeWeights(row); invalidateEquipment(toolId); if (prepared) updateEquipmentReview(toolId, prepared); }); });
    row.querySelector("[data-balance-tape]").addEventListener("click", () => balanceTeamTapeWeights(row));
  });
  bindAccessoryTeamColors(toolId, prepared);
  document.getElementById('cleat-color-mode')?.addEventListener('change',()=>syncTeamCleatColors(content));
  document.getElementById('cleat-team-search')?.addEventListener('input',event=>filterTeamCleatRows(content,event.target.value));
  const filterTapeTeams = event => { const query = event.target.value.trim().toLowerCase(); document.querySelectorAll("[data-tape-team-row]").forEach(row => { row.hidden = !row.dataset.tapeTeamRow.includes(query); }); document.querySelector("#tape-team-empty").hidden = [...document.querySelectorAll("[data-tape-team-row]")].some(row => !row.hidden); };
  for (const eventName of ["input", "change"]) document.querySelector("#tape-team-search")?.addEventListener(eventName, filterTapeTeams);
  document.querySelector("#fix-unlocked-mouthpieces")?.addEventListener("change", event => { document.querySelector("#unlocked-mouthpiece-color-field").hidden = !event.target.checked; invalidateEquipment(toolId); });
  document.querySelector("#fix-unlocked-tattoos")?.addEventListener("change", event => { document.querySelector("#unlocked-tattoo-field").hidden = !event.target.checked; invalidateEquipment(toolId); });
  for (const [id, otherId] of [["fix-clear-tattoos","fix-unlocked-tattoos"], ["fix-unlocked-tattoos","fix-clear-tattoos"]]) document.getElementById(id)?.addEventListener("change", event => {
    const other = document.getElementById(otherId);
    if (event.target.checked && other.checked) { other.checked = false; other.dispatchEvent(new Event("change", { bubbles: true })); }
    invalidateEquipment(toolId);
  });
  document.querySelector("#equipment-top")?.addEventListener("input", event => { const count = Math.max(1, Number(event.target.value) || 1); document.querySelector("#donor-count-help").textContent = `Donors are selected from the top ${count} highest-overall eligible players at each position.`; });
  document.querySelector("#browse-donor")?.addEventListener("click", async () => { const value = await window.cfbToolkit.chooseSave("equipment-donor"); if (value) { await loadDonorSelection(content, value); invalidateEquipment(toolId); if (prepared) updateEquipmentReview(toolId, prepared); } });
  document.querySelectorAll(".equipment-config input[id],.equipment-config select[id]").forEach(input => input.addEventListener("change", () => { if (input.id === "tape-team-search" || input.id === "equipment-player-sort") return; invalidateEquipment(toolId); if (prepared) { updateEquipmentScopeStats(prepared); updateEquipmentReview(toolId, prepared); } }));
  document.querySelector("#equipment-preview")?.addEventListener("click", () => runEquipment(toolId, "preview"));
  document.querySelector("#equipment-apply")?.addEventListener("click", () => runEquipment(toolId, "apply"));
}

function collapseEquipmentScope() {
  const heading = [...document.querySelectorAll(".settings-section-heading")].find(node => node.textContent.trim() === "Player Scope");
  if (!heading || heading.parentElement?.tagName === "DETAILS") return;
  const details = document.createElement("details"), summary = document.createElement("summary"), parent = heading.parentElement;
  details.className = "scope-section"; summary.textContent = "Player Scope"; details.append(summary); parent.insertBefore(details, heading);
  let node = heading.nextSibling; heading.remove();
  while (node && !(node.nodeType === 1 && node.classList.contains("actions"))) { const next = node.nextSibling; details.append(node); node = next; }
}

function forceWinUserTeams(prepared) {
  return [...new Set((prepared?.userControlledTeamIds ?? []).map(String))].map((id, index) => {
    const label = prepared.teams?.find(team => String(team.value) === id)?.label;
    const fallback = prepared.userControlledTeams?.[index];
    const name = typeof label === 'string' ? label : typeof fallback === 'string' ? fallback : fallback?.name ?? fallback?.label;
    return { id, name: typeof name === 'string' ? name : 'User-controlled team' };
  });
}
function confirmForceWinUserTeams(prepared, options) {
  if (options.action === 'clear') return true;
  const skipped = new Set((options.skippedTeamIds ?? []).map(String));
  const unprotected = forceWinUserTeams(prepared).filter(team => !skipped.has(team.id));
  if (!unprotected.length) return true;
  return appConfirm("Include User-Team Games?", `Your user-controlled teams are not all protected: ${unprotected.map(team => team.name).join(', ')}.\n\nSmart Force Win may force wins or losses in their games, including losses for your team. To protect them, add them to Teams to Skip.\n\nContinue and build this preview?`, "Build Preview");
}
function installUserScheduleControl(prepared, toolId) {
  const users = prepared.userControlledTeamIds ?? [], settings = state.toolSettings.get(toolId);
  const names = forceWinUserTeams(prepared).map(team => team.name).join(", ");
  document.querySelector("#force-week-field").insertAdjacentHTML("afterend", `<label class="check-row"><input type="checkbox" id="force-user-only" ${settings?.["force-user-only"] ? "checked" : ""} ${users.length ? "" : "disabled"}> User Schedule Only</label><p class="muted" id="force-user-only-help" data-help-for="force-user-only">${users.length ? `Evaluate only games involving ${escapeHtml(names)}. CPU-vs-CPU games are ignored; opponents are still evaluated normally. Enabling this removes your user teams from Teams to Skip. Any other skipped team still protects its game. This limits new assignments, not Clear Existing Force Wins.` : "No user-controlled team was detected in this save. Select a save with a user team to use this option."}</p>`);
  const control = document.querySelector("#force-user-only"), skipped = document.querySelector("#force-skipped");
  const checkRow=document.createElement('div');checkRow.className='force-bottom-options';const fcs=document.getElementById('force-fcs').closest('label');fcs.before(checkRow);checkRow.append(control.closest('label'),fcs);checkRow.after(document.getElementById('force-user-only-help'));
  const removeDefaultUserProtection = () => {
    const ids = new Set(users.map(String));
    for (const option of skipped.options) if (ids.has(option.value)) option.selected = false;
    skipped.dispatchEvent(new Event("change", { bubbles: true }));
  };
  // Restoring a preset emits change, not click. Preserve its explicit exclusions.
  // A new save with user-only enabled should not reintroduce default protection.
  if (control.checked && !Object.hasOwn(settings ?? {}, "force-skipped")) {
    const ids = new Set(users.map(String));
    for (const option of skipped.options) if (ids.has(option.value)) option.selected = false;
  }
  control.addEventListener("click", () => { if (control.checked) removeDefaultUserProtection(); });
}
function forceWinReviewRows(prepared) {
  const action = document.querySelector("#force-action")?.value;
  if (action === "clear") {
    const scope = document.querySelector("#force-clear-scope")?.value;
    return [["Action", "Clear existing force wins"], ["Games to clear", selectValueLabel("#force-clear-scope")], ...(scope === "week" ? [["Week", document.querySelector("#force-clear-week")?.value || "Not selected"]] : []), ...(scope === "team" ? [["Team", selectValueLabel("#force-clear-team") || "Not selected"]] : [])];
  }
  const scope = document.querySelector("#force-scope")?.value;
  return [["Action", "Evaluate and propose force wins"], ["Schedule", selectValueLabel("#force-scope")], ["Games to Evaluate", document.querySelector("#force-user-only")?.checked ? `User Schedule Only — ${forceWinUserTeams(prepared).map(team => team.name).join(", ")}` : "All Eligible Matchups"], ...(scope === "week" ? [["Week", document.querySelector("#force-week")?.value || "Not selected"]] : []), ["Tool involvement", selectValueLabel("#force-involvement")], ["Matchup model", selectValueLabel("#force-profile")], ...(document.querySelector("#force-profile")?.value === "custom" ? [["Starting Preset", readJsonControl("force-custom-model-json", null)?.basePreset ?? "Not configured"], ["New Force Wins per Week", readJsonControl("force-custom-model-json", null)?.maxForceWinsPerWeek || "No limit"]] : []), ["Force eligible FCS matchups", document.querySelector("#force-fcs")?.checked ? "Yes — eligible FCS games are forced automatically" : "No"], ["Teams protected from changes", selectedSummary("#force-skipped", "None")]];
}
function forceWinReviewMarkup(prepared) { return `<div class="force-review-grid">${forceWinReviewRows(prepared).map(([label, value]) => `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join("")}</div>`; }
function forceWinCompactConfiguration(prepared) { return forceWinReviewRows(prepared).slice(0, 4).map(([, value]) => `<span class="selection-chip">${escapeHtml(value)}</span>`).join(""); }
function updateForceWinReview(prepared) { const review = document.querySelector("#force-review-summary"), compact = document.querySelector("#force-preview-compact"), full = document.querySelector("#force-preview-configuration"); if (review) review.innerHTML = forceWinReviewMarkup(prepared); if (compact) compact.innerHTML = forceWinCompactConfiguration(prepared); if (full) full.innerHTML = forceWinReviewMarkup(prepared); }
function showForceWinStage(stage) { const config = document.querySelector("#force-config-workspace"), review = document.querySelector("#force-review-workspace"), preview = document.querySelector("#force-preview-workspace"); if (config) config.hidden = stage !== "config"; if (review) review.hidden = stage !== "review"; if (preview) preview.hidden = stage !== "preview"; ToolkitWorkspace.scrollToStart(); }
async function forceWinPage(tool) {
  if (!state.activeSave?.exists) { content.innerHTML = toolHeader(tool) + inputCard(tool); bindCommon(); return; }
  const lifecycle = prepareOperationalPage(tool);
  content.innerHTML = toolHeader(tool) + `<section class="card section">${toolLoading("Preparing the season and schedule…")}</section>`;
  try {
    const prepared = await lifecycle.prepare();
    if (!prepared || !lifecycle.current()) return;
    updateDynastySeasonContext(prepared);
    const controls = `<div class="eyebrow">Season ${prepared.season} · current week ${prepared.currentWeek}</div><h2>Choose What to Do</h2><label for="force-action">Action</label><select id="force-action"><option value="evaluate">Evaluate and Propose Force Wins</option><option value="clear">Clear Existing Force Wins</option></select><div id="force-evaluate"><label for="force-scope">Schedule Scope</label><select id="force-scope"><option value="regular">Remaining Regular Season</option><option value="next">Next Playable Week</option><option value="week">One Eligible Week</option></select><div id="force-week-field" hidden><label for="force-week">${prepared.weekZeroAvailable ? "Week (0–14)" : "Future Week (1–14)"}</label><input class="input" id="force-week" type="number" min="${prepared.weekZeroAvailable ? 0 : Math.min(prepared.currentWeek + 1, 14)}" max="14"></div><div class="field-grid"><div><label for="force-involvement">Tool Involvement</label><select id="force-involvement">${prepared.involvement.map(item => `<option value="${item.value}" ${item.value === "medium" ? "selected" : ""}>${escapeHtml(item.label)}</option>`).join("")}</select><p class="muted" id="force-involvement-description"></p></div><div><label for="force-profile">Matchup Model</label><select id="force-profile">${prepared.profiles.map(item => `<option value="${item.value}" ${item.value === "balanced" ? "selected" : ""}>${escapeHtml(item.label)}</option>`).join("")}<option value="custom">Custom Matchup Model</option></select><p class="muted" id="force-profile-description"></p></div></div>${customMatchupMarkup()}<label class="check-row"><input id="force-fcs" type="checkbox"> Force every eligible FCS matchup</label><p class="muted" data-help-for="force-fcs">Automatically forces the favorite in eligible FCS games and keeps the same matchup protections. The matchup model separately controls the FCS mismatch multiplier.</p>${teamPicker("force-skipped", "Teams to skip", prepared.teams, "Selected teams are protected from changes. User-controlled teams are selected by default; clear the selection to protect none.", prepared.userControlledTeamIds)}</div><div id="force-clear" hidden><label for="force-clear-scope">Clear Scope</label><select id="force-clear-scope"><option value="remaining">All Assigned Games from the Current Week Forward</option><option value="week">One Week</option><option value="team">Every Assigned Game Involving One Team</option></select><div id="force-clear-week-field" hidden><label for="force-clear-week">Week (0–15)</label><input class="input" id="force-clear-week" type="number" min="0" max="15"></div><div id="force-clear-team-field" hidden><label for="force-clear-team-search">Find an Exact Team</label><input class="input" id="force-clear-team-search" placeholder="Search full team names" autocomplete="off"><select id="force-clear-team"><option value="">Choose One Exact Team…</option>${prepared.teams.map(team => `<option value="${escapeHtml(team.value)}">${escapeHtml(team.label)}</option>`).join("")}</select></div></div><div class="actions"><button class="button" id="force-review-settings">Review Settings →</button></div>`;
    content.innerHTML = `${toolHeader(tool)}${inputCard()}<section class="card section force-config-workspace" id="force-config-workspace">${controls}</section><section class="card section force-review-workspace" id="force-review-workspace" hidden><div class="review-intro"><div><div class="eyebrow">Step 2</div><h2>Review Settings</h2><p>Make sure everything looks right before the toolkit checks your schedule.</p></div><button type="button" class="button secondary" id="force-edit-settings">Edit Settings</button></div><div id="force-review-summary"></div><div id="force-review-status"></div><div class="actions"><button type="button" class="button secondary" id="force-review-back">← Back</button><button type="button" class="button" id="force-preview">Approve Settings &amp; Preview Schedule →</button></div></section><section class="force-preview-workspace" id="force-preview-workspace" hidden><header class="dedicated-preview-header"><div><div class="eyebrow">Save unchanged until Apply</div><h2>Smart Force Win Preview</h2><p>Review the schedule decisions below. Nothing is written to your save until you choose Apply.</p></div><button type="button" class="button secondary" id="force-preview-edit-settings">Edit Settings</button></header><section class="current-configuration"><div><strong>Current Configuration</strong><div class="configuration-chips" id="force-preview-compact"></div></div><details><summary>View Full Configuration</summary><div id="force-preview-configuration"></div></details></section><div id="run-output"></div><div class="preview-apply-bar actions"><div><strong>Ready to apply these schedule changes?</strong><span>The toolkit creates a backup first, then writes exactly what is shown in this preview.</span></div><button class="button" id="force-apply" disabled>Back Up &amp; Apply Preview</button></div></section>`;
    installUserScheduleControl(prepared, tool.id); bindCommon(); bindForceWin(tool.id, prepared); updateForceWinReview(prepared); mountRemainingToolFlow();
    const cachedPreview = state.forceWinPreviews.get(tool.id); if (cachedPreview) { renderResult(document.querySelector("#run-output"), cachedPreview); document.querySelector("#force-apply").disabled = !cachedPreview.planId; showForceWinStage("preview"); }
  } catch (error) { lifecycle.showFailure(error, () => forceWinPage(tool)); }
}
function forceWinOptions() { return { action: document.querySelector("#force-action").value, scope: document.querySelector("#force-scope").value, week: document.querySelector("#force-week").value, involvement: document.querySelector("#force-involvement").value, modelProfile: document.querySelector("#force-profile").value, customModel: readJsonControl("force-custom-model-json", null), forceAllFcs: document.querySelector("#force-fcs").checked, userScheduleOnly: document.querySelector("#force-user-only").checked, skippedTeamIds: selected("#force-skipped"), clearScope: document.querySelector("#force-clear-scope").value, clearWeek: document.querySelector("#force-clear-week").value, clearTeamId: document.querySelector("#force-clear-team").value }; }
function invalidateForceWin(toolId) { state.forceWinPreviews.delete(toolId); const apply = document.querySelector("#force-apply"); if (apply) apply.disabled = true; }
async function runForceWin(toolId, mode) { const active = state.activeSave, runSave = active?.path, runPage = state.page; const output = mode === "preview" ? document.querySelector("#force-review-status") : document.querySelector("#run-output"), preview = state.forceWinPreviews.get(toolId), options = mode === "preview" ? forceWinOptions() : { planId: preview?.planId, leaveUnchangedRows: preview?.details?.leaveUnchangedRows ?? [] }; if (mode === "apply" && (!preview?.planId || preview.details?.canApply === false)) return; if (mode === "preview" && !await confirmForceWinUserTeams(state.prepared.get(`${toolId}|${runSave}`), options)) return; if (state.activeSave !== active || state.page !== runPage || !output?.isConnected) return; document.querySelectorAll("#force-preview,#force-apply").forEach(button => button.disabled = true); rememberRunPresentation(output); output.innerHTML = `${toolLoading(`${mode === "preview" ? "Checking the schedule and building your preview…" : "Creating a backup and applying the approved schedule changes…"}`)}`; const runToken = beginToolRun(output); try { const result = await window.cfbToolkit.runTool({ toolId, savePath: runSave, mode, options }); if (!currentToolRun(output, runSave, runPage, runToken)) { await refreshHistory().catch(() => {}); return; } if (mode === "preview") { state.forceWinPreviews.set(toolId, result); const previewOutput = document.querySelector("#run-output"); renderResult(previewOutput, result); output.innerHTML = ""; showForceWinStage("preview"); } else { state.forceWinPreviews.delete(toolId); renderResult(output, result); } await refreshHistory().catch(() => {}); if (!currentToolRun(output, runSave, runPage, runToken)) return; document.querySelector("#force-preview").disabled = false; document.querySelector("#force-apply").disabled = mode !== "preview" || !result.planId || result.details?.canApply === false; } catch (error) { if (!currentToolRun(output, runSave, runPage, runToken)) return; const readable=readableError(error); if (/cached result|already been applied|save changed.*preview|source row.*changed|donor file changed/i.test(readable.message)) state.forceWinPreviews.delete(toolId); if(mode === "apply" && state.forceWinPreviews.get(toolId) === preview) renderResult(output,preview); showError(readable,output); markRunFailure(output,readable,mode); document.querySelector("#force-preview").disabled = false; document.querySelector("#force-apply").disabled = !state.forceWinPreviews.get(toolId)?.planId || state.forceWinPreviews.get(toolId)?.details?.canApply === false; } }
function bindForceWin(toolId, prepared) { const normalize = value => String(value).toLowerCase().replace(/[^a-z0-9]/g, ""); const rankTeams = (query, select, includeBlank = false) => { const selectedValues = new Set([...select.selectedOptions].map(option => option.value)), needle = normalize(query); const ranked = prepared.teams.map((team, index) => ({ team, index, normalized: normalize(team.label) })).sort((a, b) => { const score = item => !needle ? 3 : item.normalized === needle ? 0 : item.normalized.startsWith(needle) ? 1 : item.normalized.includes(needle) ? 2 : 3; return score(a) - score(b) || a.team.label.localeCompare(b.team.label) || a.index - b.index; }); select.innerHTML = `${includeBlank ? '<option value="">Choose One Exact Team…</option>' : ""}${ranked.map(({ team }) => `<option value="${escapeHtml(team.value)}" ${selectedValues.has(String(team.value)) ? "selected" : ""}>${escapeHtml(team.label)}</option>`).join("")}`; select.scrollTop = 0; requestAnimationFrame(() => { select.scrollTop = 0; }); if (!includeBlank) updateMultiSelectCount(select); }; const descriptions = { minimum: "Only steps in for overwhelming mismatches.", low: "Steps in for large and overwhelming mismatches.", medium: "Steps in for clear, large, and overwhelming mismatches.", high: "Can step in for any eligible matchup, including close games.", protect: "Leaves close games and away rivalry favorites alone, may decide medium mismatches, and protects the favorite in high or extreme mismatches.", maximum: "Assigns the favorite in every eligible mismatch category." }; const sync = (invalidate = true) => { const clear = document.querySelector("#force-action").value === "clear"; document.querySelector("#force-evaluate").hidden = clear; document.querySelector("#force-clear").hidden = !clear; document.querySelector("#force-week-field").hidden = document.querySelector("#force-scope").value !== "week"; document.querySelector("#force-clear-week-field").hidden = document.querySelector("#force-clear-scope").value !== "week"; document.querySelector("#force-clear-team-field").hidden = document.querySelector("#force-clear-scope").value !== "team"; const profile = prepared.profiles.find(item => item.value === document.querySelector("#force-profile").value); document.querySelector("#force-profile-description").textContent = profile?.description || ""; document.querySelector("#force-involvement-description").textContent = descriptions[document.querySelector("#force-involvement").value] || ""; if (invalidate) invalidateForceWin(toolId); updateForceWinReview(prepared); }; document.querySelector("#force-clear-team-search").addEventListener("input", event => rankTeams(event.target.value, document.querySelector("#force-clear-team"), true)); document.querySelectorAll("#force-action,#force-scope,#force-clear-scope,#force-profile,#force-involvement").forEach(input => input.addEventListener("change", () => sync(true))); document.querySelectorAll("#force-evaluate input,#force-evaluate select,#force-clear input,#force-clear select").forEach(input => input.addEventListener("change", () => { invalidateForceWin(toolId); updateForceWinReview(prepared); })); document.querySelector("#force-review-settings").addEventListener("click", () => { updateForceWinReview(prepared); showForceWinStage("review"); }); document.querySelectorAll("#force-edit-settings,#force-review-back,#force-preview-edit-settings").forEach(button => button.addEventListener("click", () => showForceWinStage("config"))); document.querySelector("#force-preview").addEventListener("click", () => runForceWin(toolId, "preview")); document.querySelector("#force-apply").addEventListener("click", () => runForceWin(toolId, "apply")); sync(false); }

const DEALBREAKER_DEFAULTS = { Invalid: 0, PlayingTime: 25, ProPotential: 10, PlayingStyle: 5, ChampionshipContender: 10, BrandExposure: 15, ProximityToHome: 15, CoachPrestige: 10, ConferencePrestige: 10 };
const dealbreakerLabels = { Invalid: "None", PlayingTime: "Playing Time", ProPotential: "Pro Potential", PlayingStyle: "Playing Style", ChampionshipContender: "Championship Contender", BrandExposure: "Brand Exposure", ProximityToHome: "Proximity To Home", CoachPrestige: "Coach Prestige", ConferencePrestige: "Conference Prestige" };
async function dealbreakerPage(tool) {
  if (!state.activeSave?.exists) { content.innerHTML = toolHeader(tool) + inputCard(tool); bindCommon(); return; }
  const lifecycle = prepareOperationalPage(tool);
  content.innerHTML = toolHeader(tool) + `<section class="card section">${toolLoading("Preparing dealbreakers and player protections…")}</section>`;
  try {
    const prepared = await lifecycle.prepare();
    if (!prepared || !lifecycle.current()) return;
    const fields = prepared.values.map(item => `<div><label for="db-${item.value}">${escapeHtml(dealbreakerLabels[item.value] ?? item.label)}</label><div class="percent-input"><input class="input db-percent" id="db-${item.value}" data-value="${item.value}" type="number" min="0" max="100" step="1" value="${prepared.defaults[item.value]}"><span>%</span></div></div>`).join("");
    content.innerHTML = `${toolHeader(tool)}${inputCard()}<div class="standard-config-workspace"><div class="workflow-callout"><span class="workflow-icon">i</span><div><strong>Run whenever dealbreakers need cleanup</strong><span>Choose the starting percentages, preview every proposed assignment, then apply when the results look right.</span></div></div><div class="tool-workbench dealbreaker-workbench stage-settings-workbench"><div class="tool-config-stack"><section class="ops-section is-primary"><header class="ops-section-header"><span class="step-number">1</span><div><h2>Playing Style Eligibility</h2><p>Choose which positions can receive this dealbreaker.</p></div></header><div class="ops-section-body"><label class="toggle-card"><input id="db-restrict-style" type="checkbox"><span><strong>Limit Playing Style to HB, WR &amp; TE</strong><small>Off by default: every position may receive Playing Style. Enable to limit new assignments to halfbacks, wide receivers, and tight ends.</small></span></label><p class="muted" id="db-style-status" role="status">Playing Style is available to every position.</p><label class="toggle-card" id="db-fix-style-field"><input id="db-fix-style" type="checkbox"><span><strong>Fix invalid Playing Style assignments</strong><small>When position limits are enabled, rerolls existing Playing Style assignments outside HB, WR, and TE.</small></span></label></div></section><section class="ops-section"><header class="ops-section-header"><span class="step-number">2</span><div><h2>Starting Percentages</h2><p>Set the starting mix before each player's overall, class, position, playing time, and quarterback depth are considered.</p></div></header><div class="ops-section-body"><div class="distribution-grid">${fields}</div><div class="distribution-total"><span>Total</span><strong id="db-total">100%</strong><button class="button secondary compact" id="db-reset">Reset Percentages</button></div></div></section><div class="tool-command-bar actions"><button class="button" id="db-preview">Preview Assignments →</button></div></div></div></div>${standardPreviewWorkspace("Dealbreaker Preview", "Review every proposed dealbreaker assignment before applying it.", "db-apply")}`;
    bindCommon(); bindDealbreakerProtection(); restoreToolSettings(); bindDealbreaker(tool.id); mountRemainingToolFlow();
  } catch (error) { lifecycle.showFailure(error, () => dealbreakerPage(tool)); }
}
function dealbreakerOptions() { return { restrictPlayingStylePositions: document.querySelector("#db-restrict-style").checked, fixInvalidPlayingStyle: document.querySelector("#db-restrict-style").checked && document.querySelector("#db-fix-style").checked, distribution: Object.fromEntries([...document.querySelectorAll(".db-percent")].map(input => [input.dataset.value, Number(input.value)])) }; }
function dealbreakerTotal() { return [...document.querySelectorAll(".db-percent")].reduce((sum, input) => sum + Number(input.value || 0), 0); }
function syncDealbreakerEligibility(root = content) {
  const restricted = document.getElementById('db-restrict-style')?.checked ?? false;
  const field = document.getElementById('db-fix-style-field');
  if (field) { field.hidden = false; field.classList.toggle('is-disabled', !restricted); document.getElementById('db-fix-style').disabled = !restricted; }
  const status = document.getElementById('db-style-status'), text = restricted ? 'Playing Style is limited to HB, WR, and TE.' : 'Playing Style is available to every position.';
  if (status && status.textContent !== text) status.textContent = text;
  const caption = [...root.querySelectorAll('label[for]')].find(label => label.htmlFor === (configurationRead(root,'db-PlayingStyle')?.id ?? 'db-PlayingStyle'));
  const label = restricted ? 'Playing Style (HB, WR & TE)' : 'Playing Style (All Positions)';
  if (caption && caption.textContent !== label) caption.textContent = label;
}
function syncDealbreakerTotal(toolId) { syncDealbreakerEligibility(); const total = dealbreakerTotal(), valid = Math.abs(total - 100) < 1e-9 && [...document.querySelectorAll('.db-percent')].every(input => input.value.trim() !== '' && Number.isInteger(Number(input.value)) && input.checkValidity()); const node = document.querySelector("#db-total"); node.textContent = `${Number(total.toFixed(3))}%`; node.classList.toggle("invalid", !valid); invalidateDealbreaker(toolId); document.querySelector("#db-preview").disabled = !valid; }
function invalidateDealbreaker(toolId) { state.dealbreakerPreviews.delete(toolId); const apply = document.querySelector("#db-apply"); if (apply) apply.disabled = true; }
async function runDealbreaker(toolId, mode) { const runSave = state.activeSave?.path, runPage = state.page; const output = document.querySelector("#run-output"), preview = state.dealbreakerPreviews.get(toolId), options = mode === "preview" ? dealbreakerOptions() : { planId: preview?.planId }; if (mode === "apply" && (!preview?.planId || preview.details?.canApply === false)) return; if (mode === "preview" && Math.abs(dealbreakerTotal() - 100) >= 1e-9) { toast("Base Distribution must total exactly 100%."); return; } if (mode === "preview") showStandardPreviewStage(true); document.querySelectorAll("#db-preview,#db-apply").forEach(button => button.disabled = true); rememberRunPresentation(output); output.innerHTML = `${toolLoading(`${mode === "preview" ? "Building contextual dealbreaker preview…" : "Verifying preview, backing up, and applying dealbreakers…"}`)}`; const runToken = beginToolRun(output); try { const result = await window.cfbToolkit.runTool({ toolId, savePath: state.activeSave.path, mode, options }); if (!currentToolRun(output, runSave, runPage, runToken)) { await refreshHistory().catch(() => {}); return; } if (mode === "preview") state.dealbreakerPreviews.set(toolId, result); else state.dealbreakerPreviews.delete(toolId); renderResult(output, result); await refreshHistory().catch(() => {}); if (!currentToolRun(output, runSave, runPage, runToken)) return; document.querySelector("#db-preview").disabled = false; document.querySelector("#db-apply").disabled = mode !== "preview" || !result.planId || result.details?.canApply === false; } catch (error) { if (!currentToolRun(output, runSave, runPage, runToken)) return; const readable=readableError(error); if (/cached result|already been applied|save changed.*preview|source row.*changed|donor file changed/i.test(readable.message)) state.dealbreakerPreviews.delete(toolId); if(mode === "apply" && state.dealbreakerPreviews.get(toolId) === preview) renderResult(output,preview); showError(readable,output); markRunFailure(output,readable,mode); document.querySelector("#db-preview").disabled = Math.abs(dealbreakerTotal() - 100) >= 1e-9; document.querySelector("#db-apply").disabled = !state.dealbreakerPreviews.get(toolId)?.planId || state.dealbreakerPreviews.get(toolId)?.details?.canApply === false; } }
function bindDealbreaker(toolId) { document.querySelectorAll(".db-percent,#db-fix-style,#db-restrict-style").forEach(input => input.addEventListener("change", () => syncDealbreakerTotal(toolId))); document.querySelectorAll(".db-percent").forEach(input => input.addEventListener("input", () => syncDealbreakerTotal(toolId))); document.querySelector("#db-reset").addEventListener("click", () => { for (const [value, amount] of Object.entries(DEALBREAKER_DEFAULTS)) document.querySelector(`#db-${value}`).value = amount; syncDealbreakerTotal(toolId); }); document.querySelector("#db-preview").addEventListener("click", () => runDealbreaker(toolId, "preview")); document.querySelector("#db-apply").addEventListener("click", () => runDealbreaker(toolId, "apply")); syncDealbreakerTotal(toolId); }

function commentaryConfigPage(tool) { if (!state.activeSave?.exists) return `${toolHeader(tool)}${inputCard()}`; return `${toolHeader(tool)}<div class="tool-workbench commentary-workbench stage-settings-workbench"><div class="tool-config-stack"><section class="ops-section is-primary"><header class="ops-section-header"><span class="step-number">1</span><div><h2>Player Scope</h2><p>Choose which players to check for commentary names.</p></div></header><div class="ops-section-body"><div class="toggle-grid commentary-toggle-grid">${ruleToggle("freshmen-only", "True Freshmen Only", "Checks only true freshmen when enabled.", false)}${ruleToggle("preserve-unmatched", "Preserve unmatched IDs", "Keeps a player's current commentary ID when no match is found.")}</div></div></section><section class="ops-section"><header class="ops-section-header"><span class="step-number">2</span><div><h2>Matching Rules</h2><p>Choose how the toolkit may find spoken-name matches.</p></div></header><div class="ops-section-body"><div class="toggle-grid commentary-toggle-grid">${ruleToggle("phonetic", "Suggest Similar-Sounding Last Names", "Suggests sound-alike last names for you to Accept or Reject.")}${ruleToggle("first-name", "Use First Name When Last Name Isn’t Available", "Uses an exact first-name match when no last-name match is available.")}</div><div class="scope-note">Matches are drawn from the spoken-name list included with Ace&#39;s CFB Toolkit.</div></div></section><div class="tool-command-bar actions"><button class="button" id="analyze-commentary">Analyze Matches →</button></div><div id="analysis-output"></div></div></div>`; }

function commentaryOptionsFromForm() { return { phonetic: document.querySelector("#phonetic").checked, firstName: document.querySelector("#first-name").checked, preserveUnmatched: document.querySelector("#preserve-unmatched").checked, freshmenOnly: document.querySelector("#freshmen-only").checked, showAll: true, playerTableUid: 1612938518, teamTableUid: 3359508968 }; }
async function analyzeCommentary() {
  const runSave = state.activeSave?.path, runPage = state.page;
  if (state.commentaryReview?.dirty && !discardReviewAllowed()) return;
  const output = document.querySelector("#analysis-output"), button = document.querySelector('#analyze-commentary');
  if (!output || button?.dataset?.analyzing === 'true') return;
  let runToken;
  try {
    if (button) { button.dataset ??= {}; button.dataset.analyzing = 'true'; button.disabled = true; }
    // Wait for restored scope before capturing options or starting a run token.
    if (typeof ensureCommentaryScope === 'function') {
      if (!await ensureCommentaryScope() || !output.isConnected || state.activeSave?.path !== runSave || state.page !== runPage) return;
    }
    if (button) { button.disabled = true; button.textContent = 'Analyzing Matches…'; }
    const options = commentaryOptionsFromForm();
    output.innerHTML = `${toolLoading(`Analyzing commentary matches…`)}`; runToken = beginToolRun(output);
    const analysis = await window.cfbToolkit.prepareTool({ toolId: "commentary-id", savePath: state.activeSave.path, options });
    if (!currentToolRun(output, runSave, runPage, runToken)) return;
    const autoSkipped = !analysis.proposals.some(item => item.requiresDecision);
    state.commentaryReview = { analysis, options, decisions: {}, dirty: false, filter: "", autoSkipped, lastResult: null };
    render();
    if (autoSkipped) await runCommentaryReview("preview");
  } catch (error) { if (currentToolRun(output, runSave, runPage, runToken)) showError(readableError(error), output); }
  finally { if (button?.isConnected) { delete button.dataset.analyzing; button.disabled = false; button.textContent = 'Analyze Matches →'; } }
}

function reviewDecision(row) { const value = state.commentaryReview.decisions[row]; return value === true ? "accept" : value === false ? "reject" : "unresolved"; }
function needsCommentaryDecision(item, review) {
  return item.requiresDecision && typeof review.decisions[item.row] !== "boolean";
}
function pendingCommentaryDecisions(review = state.commentaryReview) {
  return review.analysis.proposals.filter(item => needsCommentaryDecision(item, review)).length;
}
function commentaryMatchLabel(method, source) {
  const name = source === 'first' ? 'first name' : source === 'last' ? 'last name' : 'name';
  return {exact:`Exact ${name}`, phonetic:`Similar-sounding ${name}`, suffix:'Suffix variant',
    hyphen:'Part of a hyphenated name', none:'No match'}[method] ?? method;
}
function filteredCommentaryProposals() {
  const review = state.commentaryReview, query = review.filter.trim().toLowerCase();
  const rows = review.analysis.proposals.filter(item =>
    (!review.unresolvedOnly || needsCommentaryDecision(item, review)) &&
    (!review.teamFilter || item.team === review.teamFilter) &&
    (!review.methodFilter || item.method === review.methodFilter) &&
    (!query || `${item.player} ${item.team} ${item.matchedName ?? ""} ${item.method} ${item.currentId} ${item.proposedId}`.toLowerCase().includes(query)));
  return rows.sort((a,b) => review.sort ? ToolkitPreviewPages.compareOverall(a,b,review.sort) : Number(needsCommentaryDecision(b,review)) - Number(needsCommentaryDecision(a,review)));
}
function resetCommentaryReviewPage() {
  state.commentaryReview.pageIndex = 0;
  state.commentaryReview.inspect = false;
  refreshCommentaryReviewRows();
}
function bindCommentaryReviewFilters() {
  const toolbar = content.querySelector("#review-filter")?.closest(".review-toolbar"), review = state.commentaryReview;
  if (!toolbar || !review) return;
  for (const [key, label, field] of [["teamFilter", "All teams", "team"], ["methodFilter", "All match types", "method"]]) {
    const values = [...new Set(review.analysis.proposals.map(item => String(item[field] ?? "")).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const select = document.createElement("select");
    select.className = "input";
    select.setAttribute("aria-label", label);
    select.innerHTML = `<option value="">${label}</option>${values.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(field === 'method' ? commentaryMatchLabel(value) : value)}</option>`).join("")}`;
    select.value = review[key] ?? "";
    select.addEventListener("change", () => { review[key] = select.value; resetCommentaryReviewPage(); });
    toolbar.insertBefore(select, toolbar.querySelector("#accept-all"));
  }
  toolbar.classList.add("preview-filter-toolbar");
}
function commentaryReviewPage(tool) {
  const review = state.commentaryReview, s = review.analysis.summary;
  const unresolved = pendingCommentaryDecisions(review);
  const view = review.view ?? "comparison";
  return `${toolHeader(tool)}<div class="standard-config-workspace"><section class="card"><h2>Review proposed matches</h2><div class="metric-grid"><div class="metric"><strong>${s.scanned}</strong><small>Players scanned</small></div><div class="metric"><strong>${s.proposals}</strong><small>Changes proposed</small></div><div class="metric"><strong>${s.reviewRequired}</strong><small>Phonetic reviews</small></div><div class="metric"><strong>${s.coverage.toFixed(1)}%</strong><small>Map coverage</small></div></div><div class="review-toolbar"><input class="input" id="review-filter" placeholder="Filter player, team, match, method, or ID" value="${escapeHtml(review.filter)}"><label class="check-row" data-commentary-review-filter><input type="checkbox" id="commentary-unresolved-only" ${review.unresolvedOnly ? "checked" : ""}> Still needs a decision</label>${overallSortMarkup(review.sort)}<button class="button secondary" id="accept-all">Accept All Sound-Alike Matches</button><button class="button secondary" id="reject-all">Reject All Sound-Alike Matches</button><button class="button secondary" id="reset-review">Reset Decisions</button></div><div class="notice ${unresolved ? "warning" : ""}"><strong>${unresolved ? `${unresolved} phonetic decision(s) unresolved` : "Review complete"}</strong><br>Exact, suffix, first-name, and unmatched outcomes are automatic. Only phonetic suggestions require review.</div><div class="equipment-result-switch"><strong>${review.analysis.proposals.length.toLocaleString()} proposed matches</strong><div class="view-toggle" role="group" aria-label="Commentary match review view"><button type="button" data-commentary-review-view="comparison" class="${view === "comparison" ? "active" : ""}">Comparison</button><button type="button" data-commentary-review-view="table" class="${view === "table" ? "active" : ""}">Table</button></div></div><div id="review-table">${commentaryReviewTable()}</div><div class="actions"><button class="button secondary" id="new-analysis">New Analysis</button><button class="button" id="commentary-preview" ${unresolved ? "disabled" : ""}>Open Final Preview →</button></div></section></div>${standardPreviewWorkspace("Commentary ID Final Preview", "Review the approved commentary changes before applying them.", "commentary-apply", "Back Up & Apply Approved Changes")}`;
}
function commentaryDecisionControl(item) { return item.requiresDecision ? `<select class="review-decision" data-row="${item.row}" aria-label="Decision for ${escapeHtml(item.player)}"><option value="unresolved" ${reviewDecision(item.row) === "unresolved" ? "selected" : ""}>Choose Decision…</option><option value="accept" ${reviewDecision(item.row) === "accept" ? "selected" : ""}>Accept Match</option><option value="reject" ${reviewDecision(item.row) === "reject" ? "selected" : ""}>Reject / Preserve</option></select>` : `<span class="automatic status-badge">Automatic</span>`; }
function commentaryReviewTable() {
  const review = state.commentaryReview, filtered = filteredCommentaryProposals(), view = review.view ?? "comparison";
  const pageSize = 100, pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  review.pageIndex = Math.min(review.pageIndex ?? 0, pageCount - 1);
  const start = review.pageIndex * pageSize, rows = filtered.slice(start, start + pageSize);
  const pager = pageCount < 2 ? "" : previewPagerMarkup({
    details: { previewPage: { index: review.pageIndex, pages: pageCount, start: start + 1, end: start + rows.length, total: filtered.length } }
  });
  if (!rows.length) return `<div class="empty">No proposed matches meet this filter.</div>`;
  if (view === "table") return `${pager}<div class="preview-scroll commentary-review-table"><table class="generic-result-table"><thead><tr><th>Team</th><th>Player</th><th>Current ID</th><th>Proposed match</th><th>Match type</th><th>Decision</th></tr></thead><tbody>${rows.map(item => `<tr><td>${escapeHtml(item.team)}</td><td>${escapeHtml(item.player)}</td><td>${escapeHtml(item.currentId)}</td><td>${escapeHtml(item.proposedId)} · ${escapeHtml(item.matchedName ?? "No match")}</td><td>${escapeHtml(commentaryMatchLabel(item.method,item.source))}</td><td>${commentaryDecisionControl(item)}</td></tr>`).join("")}</tbody></table></div>`;
  const item = rows.find(candidate => candidate.row === review.inspectedRow) ?? rows[0];
  review.inspectedRow = item.row;
  const decision = reviewDecision(item.row);
  const actions = item.requiresDecision ? `<div class="focused-mapper-actions" role="group" aria-label="Match decision">
    <button type="button" class="button secondary" data-commentary-choice="accept" data-row="${item.row}" aria-pressed="${decision==='accept'}">Confirm Match</button>
    <button type="button" class="button secondary" data-commentary-choice="reject" data-row="${item.row}" aria-pressed="${decision==='reject'}">Skip Player</button></div>` : '<p class="muted">Automatic match</p>';
  return `<div class="focused-review commentary-focused-review" data-commentary-page="${review.pageIndex}" data-fr-view="${review.inspect ? 'detail' : 'list'}"><div class="focused-review-grid">
    <section class="focused-review-list" aria-label="Commentary matches"><div class="focused-review-records">
      ${rows.map(row => `<div class="focused-review-record"><button type="button" data-fr-row="${row.row}" aria-pressed="${row === item}">
        <img class="focused-review-crest" data-team-logo src="${forceLogoUrl(row.team)}" alt="" loading="lazy">
        <span><strong>${escapeHtml(row.player)}</strong><small>${escapeHtml(row.team)} · ${needsCommentaryDecision(row,review) ? 'Needs a decision' : row.requiresDecision ? (reviewDecision(row.row) === 'accept' ? 'Confirmed' : 'Skipped') : 'Automatic'}</small></span>
      </button></div>`).join('')}</div><div class="focused-review-pages">${pager}</div></section>
    <section class="focused-review-inspect" aria-label="Selected commentary match"><button type="button" class="button secondary focused-review-back" data-fr-back data-commentary-back>Back to List</button>
      <header class="focused-review-person"><img class="focused-review-crest" data-team-logo src="${forceLogoUrl(item.team)}" alt=""><div><h3 tabindex="-1">${escapeHtml(item.player)}</h3><p class="focused-review-meta">${escapeHtml(item.team)}</p></div></header>
      <p class="focused-review-reason">${escapeHtml(commentaryMatchLabel(item.method,item.source))}${item.requiresDecision ? ' · Confirm the spoken name or skip this change.' : ''}</p>
      ${actions}
      ${reviewComparison([{label:'Spoken name',after:item.matchedName},{label:'Commentary ID',before:item.currentId,after:item.proposedId}])}
    </section>
  </div></div>`;
}
function refreshCommentaryReviewRows() {
  const root = content.querySelector("#review-table");
  if (!root) return;
  const focused = root.contains(document.activeElement) ? document.activeElement : null;
  const activeRow = focused?.dataset.row;
  const choice = focused?.dataset.commentaryChoice;
  const list = root.querySelector('.focused-review-records');
  const listPage = list?.closest('[data-commentary-page]')?.dataset.commentaryPage;
  const listScroll = list?.scrollTop;
  const scroller = root.closest(".ui-flow-pages"), scrollTop = scroller?.scrollTop;
  root.innerHTML = commentaryReviewTable();
  bindDecisionInputs();
  bindTeamLogoFallbacks(root);
  if (scroller) scroller.scrollTop = scrollTop;
  if (Number(listPage) === state.commentaryReview.pageIndex) {
    const refreshedList = root.querySelector('.focused-review-records');
    if (refreshedList) refreshedList.scrollTop = listScroll;
  }
  if (activeRow) {
    const next = (choice ? root.querySelector(`[data-commentary-choice="${choice}"][data-row="${activeRow}"]`) : null)
      ?? [...root.querySelectorAll(".review-decision")].find(control => control.dataset.row === activeRow)
      ?? root.querySelector(".review-decision")
      ?? content.querySelector("#commentary-unresolved-only");
    next?.focus({ preventScroll: true });
  }
}
function commentaryDecisionsChanged() {
  const review = state.commentaryReview;
  review.dirty = Object.keys(review.decisions).length > 0;
  review.lastResult = null;
  const apply = content.querySelector("#commentary-apply");
  if (apply) apply.disabled = true;
  refreshCommentaryReviewRows();
  syncCommentaryReviewPresentation();
}
function setCommentaryDecisions(value) {
  const review = state.commentaryReview;
  for (const item of review.analysis.proposals) if (item.requiresDecision) {
    if (value === undefined) delete review.decisions[item.row];
    else review.decisions[item.row] = value;
  }
  commentaryDecisionsChanged();
}
async function runCommentaryReview(mode) {
  const savePath = state.activeSave?.path, runPage = state.page, review = state.commentaryReview;
  const unresolved = pendingCommentaryDecisions(review);
  if (unresolved) { toast(`${unresolved} decisions remain unresolved`); return; }
  const output = content.querySelector("#run-output"), apply = content.querySelector("#commentary-apply");
  const edit = content.querySelector("[data-standard-edit-settings]");
  const isPreview = mode === "preview";
  if (review.pending || !isPreview && (apply.disabled || review.lastResult?.mode !== "preview")) return;
  const prior = review.lastResult;
  review.pending = true;
  if (isPreview) {
    const scroller = content.querySelector("[data-ui-tool-review] .ui-flow-pages");
    if (scroller) review.scrollTop = scroller.scrollTop;
    review.lastResult = null;
    showStandardPreviewStage(true);
  }
  apply.disabled = true;
  edit.disabled = true;
  rememberRunPresentation(output);
  output.innerHTML = toolLoading(isPreview ? "Finalizing preview…" : "Creating backup and applying approved changes…");
  const token = beginToolRun(output), current = () => currentToolRun(output, savePath, runPage, token) && state.commentaryReview === review;
  try {
    const result = await window.cfbToolkit.runTool({
      toolId: "commentary-id", savePath, mode,
      options: { ...review.options, analysisSignature: review.analysis.analysisSignature, decisions: { ...review.decisions } }
    });
    if (!current()) { await refreshHistory().catch(() => {}); return; }
    review.lastResult = result;
    if (!isPreview) review.dirty = false;
    renderResult(output, result);
    await refreshHistory().catch(() => {});
  } catch (error) {
    if (!current()) return;
    const readable = readableError(error);
    const stale = /changed|expired|stale|signature/i.test(readable.message);
    if (stale) review.lastResult = null;
    if (!isPreview && prior?.mode === "preview") renderResult(output, prior);
    showError(readable, output);
    markRunFailure(output, readable, mode);
  } finally {
    review.pending = false;
    if (current()) {
      edit.disabled = false;
      apply.disabled = review.lastResult?.mode !== "preview" ||
        review.lastResult.summary?.find(item => item.label === "Players changed")?.value === 0;
    }
  }
}
function bindCommentaryConfig() {
  const analyze = document.getElementById('analyze-commentary');
  if (!analyze) return;
  analyze.addEventListener('click', analyzeCommentary);
  ensureCommentaryScope();
}
function bindCommentaryReview() {
  const review = state.commentaryReview, list = content.querySelector("#review-table");
  list.addEventListener('click', event => {
    const choice = event.target.closest('[data-commentary-choice]');
    if (choice) {
      if (choice.getAttribute('aria-pressed') === 'true') delete review.decisions[choice.dataset.row];
      else review.decisions[choice.dataset.row] = choice.dataset.commentaryChoice === 'accept';
      commentaryDecisionsChanged();
      return;
    }
    const button = event.target.closest('[data-fr-row],[data-commentary-back]');
    if (!button) return;
    const back = button.hasAttribute('data-commentary-back');
    if (!back) review.inspectedRow = Number(button.dataset.frRow);
    review.inspect = !back;
    refreshCommentaryReviewRows();
    const focus = back ? list.querySelector('[aria-pressed="true"]') : list.querySelector('.focused-review-inspect h3');
    focus?.focus({preventScroll:true});
  });
  let searchTimer;
  content.querySelector("#review-filter").addEventListener("input", event => {
    review.filter = event.target.value;
    review.inspect = false;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (list.isConnected && state.commentaryReview === review) resetCommentaryReviewPage();
    }, 100);
  });
  content.querySelector("#commentary-unresolved-only")?.addEventListener("change", event => {
    review.unresolvedOnly = event.target.checked;
    resetCommentaryReviewPage();
  });
  content.querySelectorAll("[data-commentary-review-view]").forEach(button => button.addEventListener("click", () => {
    review.view = button.dataset.commentaryReviewView;
    content.querySelectorAll("[data-commentary-review-view]").forEach(item => item.classList.toggle("active", item === button));
    refreshCommentaryReviewRows();
  }));
  content.querySelector('[data-preview-sort]').onchange = event => {
    review.sort = event.target.value;
    resetCommentaryReviewPage();
    refreshCommentaryReviewRows();
  };
  content.querySelector("#accept-all").onclick = () => setCommentaryDecisions(true);
  content.querySelector("#reject-all").onclick = () => setCommentaryDecisions(false);
  content.querySelector("#reset-review").onclick = () => setCommentaryDecisions(undefined);
  content.querySelector("#new-analysis").onclick = () => {
    if (!discardReviewAllowed()) return;
    state.commentaryReview = null;
    render();
  };
  content.querySelector("#commentary-preview").onclick = () => runCommentaryReview("preview");
  content.querySelector("#commentary-apply").onclick = () => runCommentaryReview("apply");
  content.querySelector("[data-standard-edit-settings]").addEventListener("click", () => {
    const scroller = content.querySelector("[data-ui-tool-review] .ui-flow-pages");
    if (scroller && review.scrollTop !== undefined) scroller.scrollTop = review.scrollTop;
  });
  list.addEventListener("click", event => {
    const step = event.target.closest("[data-preview-page-step]");
    if (step) {
      review.pageIndex += Number(step.dataset.previewPageStep);
      refreshCommentaryReviewRows();
      content.querySelector('[data-preview-page]')?.focus({ preventScroll: true });
    }
  });
  list.addEventListener("change", event => {
    if (event.target.matches("[data-preview-page]")) {
      review.pageIndex = Number(event.target.value);
      refreshCommentaryReviewRows();
      content.querySelector('[data-preview-page]')?.focus({ preventScroll: true });
    }
  });
  bindDecisionInputs();
}
function bindDecisionInputs() {
  content.querySelectorAll(".review-decision").forEach(select => select.addEventListener("change", () => {
    const review = state.commentaryReview, row = select.dataset.row;
    if (select.value === "unresolved") delete review.decisions[row];
    else review.decisions[row] = select.value === "accept";
    commentaryDecisionsChanged();
  }));
}

function collectOptions(toolId) { if (toolId === "equipment-reset") {
    const sources = selectedCleanupSources();
    return sources ? {cleanupSources:sources} : {};
  } if (toolId === "real-players") return {donorSave:document.querySelector("#real-players-donor").value,importExistingRatings:document.querySelector("#real-players-existing-ratings").checked}; if (toolId === "player-dna") return playerDnaOptions(); if (toolId === "equipment-quickstart") return quickstartFormOptions(); if (toolId === "roster-generator") return rosterGeneratorOptions(); if (toolId === "long-snap") return {}; if (toolId === "nil-toggle") return { targetValue: document.querySelector("#nil-target").value === "true", teams: selected("#nil-teams"), playerRows: selected("#nil-players"), positions: selected("#nil-positions"), classes: selected("#nil-classes"), skinToneGroups: selected('#nil-skin-tone-groups'), redshirtStatuses: redshirtScopeStatuses(document.getElementById("nil-redshirts").value) }; return { positions: selected("#boost-positions"), attributes: selected("#boost-attributes"), teams: selected("#team-search"), playerScope: document.querySelector("#player-scope").value, minimum: Number(document.querySelector("#minimum").value), maximum: Number(document.querySelector("#maximum").value), ratingMode: document.querySelector("#rating-mode").value }; }
function validateOptions(toolId, options) {  if (toolId === "player-dna") return options.bodyTypes || options.animationStyles ? null : "Choose Body Types, Animation Styles, or both."; if (toolId === "roster-generator") { if (!options.teams.length) return "Select at least one team to regenerate."; if (options.talentShares && (Object.values(options.talentShares).some(value => !Number.isInteger(value) || value < 0 || value > 100) || Object.values(options.talentShares).reduce((a,b)=>a+b,0) !== 100)) return "Talent shares must be whole percentages totaling 100%."; } if (toolId === "team-boost") { if (options.ratingMode === "specific" && !options.attributes.length) return "Select at least one attribute."; if (!options.teams.length) return "Select at least one team."; if (!Number.isInteger(options.minimum) || options.minimum < -99 || options.minimum > 99) return "Minimum must be a whole number from -99 through 99."; if (!Number.isInteger(options.maximum) || options.maximum < -99 || options.maximum > 99) return "Maximum must be a whole number from -99 through 99."; if (options.maximum < options.minimum) return "Maximum must be greater than or equal to minimum."; } return null; }
async function runTool(toolId, mode) { const runSave = state.activeSave?.path, runPage = state.page; const output = document.querySelector("#run-output"), previous = state.genericPreviews.get(toolId); const options = mode === "apply" ? { planId: previous?.planId } : collectOptions(toolId); if (mode === "apply" && (!options.planId || previous?.details?.canApply === false)) return; if (toolId === 'real-players' && mode === 'apply') {
    const selected = realPlayersSelection(previous);
    if (!selected.length) return;
    const chosen = new Set(selected);
    const rows = previous.details.changes.filter(row => chosen.has(row.id));
    const replacements = rows.filter(row => row.action === 'replace');
    const realReplacements = replacements.filter(row => row.replacementKind === 'real-player');
    const realTargets = realReplacements.slice(0,5).map(row => row.replaces).join(', ');
    const others = realReplacements.length > 5 ? ` and ${realReplacements.length-5} more` : '';
    const fictionalCount = replacements.length - realReplacements.length;
    const ratings = rows.filter(row => row.action === 'ratings');
    const protection = rows.filter(row => row.enablesProtection);
    const changes = [
      fictionalCount ? `Replace ${fictionalCount.toLocaleString()} fictional ${fictionalCount === 1 ? 'player' : 'players'}.` : '',
      realReplacements.length ? `Remove ${realReplacements.length.toLocaleString()} existing real ${realReplacements.length === 1 ? 'player' : 'players'} from the active save. This replaces ${realTargets}${others}.` : '',
      ratings.length ? `Update ratings and related attributes for ${ratings.length.toLocaleString()} existing ${ratings.length === 1 ? 'player' : 'players'}.` : '',
      protection.length ? `Enable EA protection for ${protection.length.toLocaleString()} earlier imports.` : '',
    ].filter(Boolean).join(' ');
    const title = realReplacements.length ? 'Replace Existing Real Players?' : 'Apply Selected Player Changes?';
    const confirmLabel = realReplacements.length ? 'Back Up & Replace Players' : 'Back Up & Apply';
    if (!await confirmSaveWrite(title, changes, confirmLabel, `${selected.length.toLocaleString()} selected ${selected.length === 1 ? 'player' : 'players'}`)) return;
    if (state.page !== runPage || state.activeSave?.path !== runSave || state.genericPreviews.get(toolId) !== previous || !output.isConnected ||
        JSON.stringify(realPlayersSelection(previous)) !== JSON.stringify(selected)) return;
    options.selectedIds = selected;
    options.confirmedReplacementIds = replacements.map(row => row.id);
    options.confirmedRealReplacementIds = realReplacements.map(row => row.id);
  } if (toolId === "roster-generator" && mode === "apply") { if (previous?.details?.canApply === false) return; if (!await confirmSaveWrite("Regenerate Selected Rosters?", `This replaces the selected rosters, including original EA players. ${previous?.details?.statisticsReset ? 'Their season and career statistics are reset to zero. ' : ''}Historical records and awards are kept. Test a copied dynasty in-game before using this on a long-running save.`, "Back Up & Regenerate", `${(previous.details.totalPreviewRows ?? 0).toLocaleString()} players · ${(previous.details.teams ?? []).map(team => team.team).join(", ")}`)) return; if (state.page !== runPage || state.activeSave?.path !== runSave || state.genericPreviews.get(toolId) !== previous || !output.isConnected) return; options.confirmRegeneration = true; } const invalid = mode === "preview" ? validateOptions(toolId, options) : null; if (invalid) { toast(invalid); return; } const editDna = ["player-dna","equipment-reset","real-players"].includes(toolId) ? content.querySelector("[data-standard-edit-settings]") : null; if (editDna) editDna.disabled = true; if (mode === "preview") showStandardPreviewStage(true); document.querySelectorAll("#preview,#apply").forEach(button => button.disabled = true); output.innerHTML = `${toolLoading(`${mode === "preview" ? "Building preview…" : "Creating backup and applying changes…"}`)}`; const runToken = beginToolRun(output); try { const result = await window.cfbToolkit.runTool({ toolId, savePath: state.activeSave.path, mode, options }); if (!currentToolRun(output, runSave, runPage, runToken)) { await refreshHistory().catch(() => {}); return; } if (mode === "preview") state.genericPreviews.set(toolId, result); else { state.genericPreviews.delete(toolId); state.seasonLines = null; state.seasonLinesSave = null; state.seasonLinesError = null; } renderResult(output, result); if(toolId==='player-dna'&&mode==='apply')advanceDnaEquipmentFingerprint(result,runSave);
      if(toolId === "equipment-quickstart" && mode === "apply") await refreshQuickstartCounts();
      await refreshHistory().catch(() => {});
      if(toolId==='equipment-quickstart'&&mode==='apply'&&currentToolRun(output,runSave,runPage,runToken))await offerEquipmentPlayerDna(result,runSave,runPage); } catch (error) { if (!currentToolRun(output, runSave, runPage, runToken)) return; const readable = readableError(error); if (/cached result|already been applied|save changed.*preview|source row.*changed|donor file changed/i.test(readable.message)) state.genericPreviews.delete(toolId); if (mode === "apply" && state.genericPreviews.get(toolId) === previous) renderResult(output, previous); showError(readable, output); markRunFailure(output, readable, mode); } finally { if (currentToolRun(output, runSave, runPage, runToken)) { if (editDna) editDna.disabled = false; document.querySelector("#preview").disabled = false; document.querySelector("#apply").disabled = !state.genericPreviews.has(toolId) || state.genericPreviews.get(toolId)?.details?.canApply === false || (toolId === "real-players" && !realPlayersSelection(state.genericPreviews.get(toolId)).length); } } }
function summaryMetrics(result) { return `<div class="metric-grid">${result.summary.map(item => `<div class="metric"><strong>${escapeHtml(item.value)}</strong><small>${escapeHtml(item.label)}</small></div>`).join("")}</div>`; }
function previewChanges(result) { const sort=result.details?.previewSort; if (sort) return [...(result.details?.changes ?? [])].sort((a,b)=>ToolkitPreviewPages.compareOverall(a,b,sort)); return [...(result.details?.changes ?? [])].map((value, index) => ({ value, index })).sort((a, b) => { const x = a.value, y = b.value; if (result.resultKind === "automatic-force-win") return Number(x.week) - Number(y.week) || String(x.awayTeam).localeCompare(String(y.awayTeam)) || String(x.homeTeam).localeCompare(String(y.homeTeam)) || a.index - b.index; return String(x.team ?? "").localeCompare(String(y.team ?? "")) || String(x.player ?? "").localeCompare(String(y.player ?? "")) || String(x.position ?? "").localeCompare(String(y.position ?? "")) || String(x.type ?? "").localeCompare(String(y.type ?? "")) || a.index - b.index; }).map(item => item.value); }
function overallSortMarkup(sort) {
  return `<label>Sort<select class="input" data-preview-sort><option value="">Team &amp; Player</option><option value="overall-desc" ${sort==='overall-desc'?'selected':''}>Overall: High to Low</option><option value="overall-asc" ${sort==='overall-asc'?'selected':''}>Overall: Low to High</option></select></label>`;
}

function previewFilterToolbar(result, inputId, placeholder) {
  const fields=[['team','Team','All teams'],['position','Position','All positions'],['classYear','Class Year','All class years']],facets=result.details?.previewFacets??{},selected=result.details?.searchFilters??{};
  const active=Boolean(result.details?.searchQuery||Object.values(selected).some(Boolean));
  const sorting = ToolkitPreviewPages.supports(result.resultKind) || result.resultKind === 'commentary-id'
    ? overallSortMarkup(result.details?.previewSort) : '';
  return `<div class="review-toolbar preview-filter-toolbar"><label class="result-search-field">Search<input class="input" type="search" id="${inputId}" placeholder="${escapeHtml(placeholder)}" value="${escapeHtml(result.details?.searchQuery??'')}"></label>${fields.filter(([field])=>facets[field]?.length).map(([field,label,all])=>`<label>${label}<select class="input" data-preview-facet="${field}" aria-label="${all}"><option value="">${all}</option>${[...facets[field]].sort(field==='position'?positionCompare:field==='classYear'?classYearCompare:(a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true})).map(value=>`<option value="${escapeHtml(value)}" ${selected[field]===value?'selected':''}>${escapeHtml(field==='position'?localizedPosition(value):value)}</option>`).join('')}</select></label>`).join('')}${sorting}<button type="button" class="button secondary" data-reset-preview-filters ${active?'':'disabled'}>Reset Filters</button></div>`;
}

function equipmentSkippedNotice(result) { if (result.resultKind !== "freshman-equipment") return ""; const details = result.details ?? {}, format = reasons => Object.entries(reasons ?? {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([reason, count]) => `${count.toLocaleString()} — ${escapeHtml(reason)}`).join("<br>"); const regular = Math.max(0,(details.reportedSkipped ?? details.skipped ?? 0)-(details.storageSkipped??0)), mod = details.modFcsSkipped ?? 0; return (regular ? `<div class="notice section"><strong>Why eligible players were skipped</strong><br>${format(details.reportedSkippedReasons ?? details.skippedReasons)}</div>` : "") + (mod ? `<details class="section"><summary>Mod-added FCS players left unchanged: ${mod.toLocaleString()}</summary><p>These additional FCS rosters are counted separately from the skipped-player total above. Their equipment remains protected. This does not indicate whether a mod is currently enabled.</p><p>${format(details.modFcsSkippedReasons)}</p></details>` : ""); }
function equipmentSafeguardNotice(result) {
  if (result.resultKind === "freshman-equipment") return helmetBalancePreview(result.details?.helmetBalance);
  if (result.resultKind !== "equipment-patcher") return "";
  const safeguards = result.details?.populationSafeguards, tattoos = result.details?.unlockedTattooPopulation, notes = [];
  for (const [cohortName, cohort] of safeguards?.scope === "team" ? [] : [["FBS", safeguards?.fbs], ["Directional FCS", safeguards?.fcs]]) {
    for (const [group, stats] of Object.entries(cohort?.visors ?? {})) if (stats.limited) notes.push(`${cohortName} visor assignments capped: ${group} prevalence reached ${(stats.ceiling * 100).toFixed(0)}%.`);
    for (const [group, stats] of Object.entries(cohort?.mouthpieces ?? {})) if (stats.limited) notes.push(`${cohortName} mouthpiece assignments capped: ${group} prevalence reached ${(stats.ceiling * 100).toFixed(0)}%. The cap limits new mouthpiece additions; existing mouthpieces are not removed.`);
    if (cohort?.undershirts?.limited) notes.push(`${cohortName} undershirt assignments capped: muscular/standard no-undershirt population reached the 5% floor.`);
  }
  if (tattoos?.scope === "team") {
    const above = tattoos.teams.filter(team => team.existingAboveCap).length;
    notes.push(`Tattoos: ${tattoos.addedTattooPlayers} added across ${tattoos.teams.length} teams. Each team has its own ${tattoos.capPercentage}% cap within your Player Pool; existing tattoos count first and are preserved.${above ? ` ${above} team(s) already exceeded their cap and received no additions.` : ""}`);
  } else if (tattoos) for (const [cohortName, cohort] of [["FBS", tattoos.fbs], ["Directional FCS", tattoos.fcs]]) {
    if (!cohort?.eligiblePlayers) continue;
    const percentage = (cohort.projectedPrevalence * 100).toFixed(1);
    notes.push(cohort.existingAboveCap
      ? `${cohortName} already has ${cohort.existingTattooPlayers} tattooed eligible players, above the ${cohort.capPercentage}% cap. Existing tattoos were preserved and no new tattoos were added.`
      : `${cohortName} tattoos: ${cohort.addedTattooPlayers} added; ${cohort.projectedTattooPlayers} of ${cohort.eligiblePlayers} eligible players projected (${percentage}%, ${cohort.capPercentage}% cap). Existing tattoos were preserved.`);
  }
  if (safeguards?.scope === "team" && (result.details?.visorFix || result.details?.unlockedMouthpieceFix || result.details?.rolledJerseyFix)) notes.push("Visor, mouthpiece and undershirt population safeguards apply separately to each team and position/body group. Existing gear is not removed to lower prevalence. Small limits round down to whole players.");
  const sortedTeams = teams => [...teams].sort((a, b) => a.team.localeCompare(b.team));
  const tattooAudit = tattoos?.scope === "team" && tattoos.teams.length ? `<details class="helmet-population-audit"><summary>Tattoo Frequencies by Team — Before / Limit / After</summary><div class="table-scroll"><table><thead><tr><th>Team</th><th>Eligible Players</th><th>Before</th><th>Limit</th><th>Added</th><th>After</th></tr></thead><tbody>${sortedTeams(tattoos.teams).map(team => `<tr><td>${escapeHtml(team.team)}</td><td>${team.eligiblePlayers}</td><td>${team.existingTattooPlayers}</td><td>${team.capCount} (${team.capPercentage}%)</td><td>${team.addedTattooPlayers}</td><td>${team.projectedTattooPlayers}${team.existingAboveCap ? " · Existing tattoos above cap" : ""}</td></tr>`).join("")}</tbody></table></div></details>` : "";
  const groupCounts = groups => Object.entries(groups).map(([group, stats]) => `${escapeHtml(localizedPosition(group))}: ${stats.equipped} / ${stats.ceilingCount}${stats.limited ? " (limit reached)" : ""}`).join(" · ") || "—";
  const showVisors = result.details?.visorFix, showMouthpieces = result.details?.unlockedMouthpieceFix;
  const gearAudit = safeguards?.scope === "team" && (showVisors || showMouthpieces) ? `<details class="helmet-population-audit"><summary>Equipment Frequencies by Team — Equipped / Limit</summary><div class="table-scroll"><table><thead><tr><th>Team</th>${showVisors ? "<th>Visors by Position Group</th>" : ""}${showMouthpieces ? "<th>Mouthpieces by Position Group</th>" : ""}</tr></thead><tbody>${sortedTeams(safeguards.teams).map(team => `<tr><td>${escapeHtml(team.team)}</td>${showVisors ? `<td>${groupCounts(team.visors)}</td>` : ""}${showMouthpieces ? `<td>${groupCounts(team.mouthpieces)}</td>` : ""}</tr>`).join("")}</tbody></table></div></details>` : "";
  return helmetPassPreview(result.details) + helmetBalancePreview(result.details?.helmetBalance) + (notes.length ? `<div class="notice section"><strong>Population safeguards</strong><br>${notes.map(escapeHtml).join("<br>")}</div>` : "") + tattooAudit + gearAudit;
}
const forceLogoAliases = { "appst": "AppalachianState", "ccarolina": "CoastalCarolina", "ccoastal": "CoastalCarolina", "cmichigan": "CentralMichigan", "california": "CAL", "emichigan": "EasternMichigan", "eastcarolina": "ECU", "floridainternational": "FIU", "flaatlantic": "FloridaAtlantic", "gasouthern": "GeorgiaSouthern", "jaxstate": "JacksonvilleState", "kennesawst": "KennesawState", "massachusetts": "UMass", "miamioh": "MiamiUniversity", "mississippist": "MississippiState", "middletennessee": "MidTennState", "middletennesseestate": "MidTennState", "middletenn": "MidTennState", "mtennessee": "MidTennState", "midtennstate": "MidTennState", "mtsu": "MidTennState", "ndsu": "NorthDakotaState", "newmexicost": "NewMexicoState", "niu": "NorthernIllinois", "sacstate": "SacramentoState", "samhouston": "SamHoustonState", "sandiegost": "SanDiegoState", "southernmississippi": "SouthernMiss", "texasaandm": "TexasAM", "texasandm": "TexasAM", "uconn": "Connecticut", "washingtonst": "WashingtonState", "wkentucky": "WesternKentucky", "wmichigan": "WesternMichigan" };
const forceLogoOverrides = { navy: "Navy_OL.png" };
function teamArtworkSlug(name) { return String(name ?? "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, ""); }
function bundledTeamLogoUrl(name) { const normalized = teamArtworkSlug(name); if (forceLogoOverrides[normalized]) return `assets/team-logos/${forceLogoOverrides[normalized]}`; const key = forceLogoAliases[normalized] ?? String(name ?? "").replace(/&/g, "And").replace(/[^A-Za-z0-9]/g, ""); return `assets/team-logos/${encodeURIComponent(key)}_OL.webp`; }
function forceLogoUrl(name) { const artwork=state.page==="saved-review"?state.savedReview?.artwork??{}:state.artwork; return artwork[String(name ?? "").trim().toLowerCase()]?.logo ?? bundledTeamLogoUrl(name); }
function teamHeaderUrl(name) {
  const slug = teamArtworkSlug(name);
  const key = dynastyHubTeamHeaders.get(slug) ?? dynastyHubTeamHeaders.get(forceLogoAliases[slug]?.toLowerCase());
  return key ? `assets/team-headers/tbak_${key}.webp` : teamHeaderFallback;
}
function forceTeamMarkup(team, fallbackName) { const name = team?.name ?? fallbackName ?? "Unknown", ratings = team ? `${displayRating(team.overall)} OVR · ${displayRating(team.offense)} OFF · ${displayRating(team.defense)} DEF` : "Ratings unavailable"; return `<div class="force-team"><img data-team-logo src="${forceLogoUrl(name)}" alt=""><div><strong>${escapeHtml(name)}</strong><small>${escapeHtml(ratings)}</small></div></div>`; }
const forceSigned = value => Number.isFinite(Number(value)) ? `${Number(value) > 0 ? "+" : ""}${Number(value).toFixed(2)}` : "—";
const forceMoneyline = value => Number.isFinite(Number(value)) ? `${Number(value) > 0 ? "+" : ""}${Math.round(Number(value))}` : "—";
function forceProjectionDetails(row) { const calculation = row.calculation, lines = row.bettingLines; if (!calculation || !lines) return `<details class="force-projection"><summary>Projection details unavailable</summary><p class="muted">This game was skipped before a complete matchup projection could be calculated.</p></details>`; return `<details class="force-projection"><summary>Projection details · ${escapeHtml(row.favorite)} ${Number(lines.favoriteSpread).toFixed(1)} · O/U ${Number(lines.total).toFixed(1)}</summary><div class="force-projection-grid"><div><strong>Mismatch calculation</strong><dl><dt>Roster talent</dt><dd>${displayRatingDifference(calculation.rosterTalentWeighted)} weighted (raw difference ${displayRatingDifference(calculation.rosterTalent)})</dd><dt>Unit matchups</dt><dd>${displayRatingDifference(calculation.unitMatchupsWeighted)} weighted (raw edge ${displayRatingDifference(calculation.unitMatchups)})</dd><dt>Coaching</dt><dd>${forceSigned(calculation.coaching)}</dd><dt>Home field</dt><dd>${forceSigned(calculation.homeField)}</dd><dt>Home environment</dt><dd>${forceSigned(calculation.homeEnvironment)}</dd><dt>Multipliers</dt><dd>Rivalry ×${Number(calculation.rivalryMultiplier).toFixed(2)} · FCS ×${Number(calculation.fcsMultiplier).toFixed(2)} · Model ×${Number(calculation.profileScale).toFixed(2)}</dd><dt>Final mismatch score</dt><dd>${Number(calculation.finalDisparity).toFixed(2)} (${escapeHtml(row.mismatch)})</dd></dl></div><div><strong>Projected betting context</strong><dl><dt>Spread</dt><dd>${escapeHtml(row.favorite)} ${Number(lines.favoriteSpread).toFixed(1)}</dd><dt>Over / under</dt><dd>${Number(lines.total).toFixed(1)}</dd><dt>Fair moneyline</dt><dd>${escapeHtml(row.favorite)} ${forceMoneyline(lines.favoriteMoneyline)} · ${escapeHtml(row.underdog)} ${forceMoneyline(lines.underdogMoneyline)}</dd><dt>Projected favorite win chance</dt><dd>${(Number(lines.favoriteWinProbability) * 100).toFixed(1)}%</dd></dl></div></div></details>`; }
function forceDecisionTitle(row) {
  if (!row.affected) return row.status;
  if (row.resetWeekZero != null) return `${row.resetWeekZero ? "Reset + Force Win" : "Force Win"} · ${row.forcedWinner}`;
  return `Force ${row.forcedWinner}`;
}
function forceScheduleTable(result) {
  const rows = previewChanges(result).filter(row => Number(row.week) !== 15);
  const weeks = [...new Set(rows.map(row => Number(row.week)))].sort((left, right) => left - right);
  const teams = [...new Set(rows.flatMap(row => [row.awayTeam, row.homeTeam]).filter(Boolean))].sort();
  const mismatchOrder = ["small", "medium", "high", "extreme"];
  if (!weeks.length) return `<div class="notice section">No schedule games are available for this preview.</div>`;
  const resetNotice = rows.some(row => row.affected && row.resetWeekZero)
    ? '<div class="notice section"><strong>Week 0 game resets</strong><p>Reset + Force Win clears a staged CPU score and assigns the reviewed winner for the game to simulate.</p></div>'
    : "";
  return `${resetNotice}<div class="force-filters">
    <select id="force-week-filter">${weeks.map(week => `<option value="${week}">Week ${week}</option>`).join("")}</select>
    <input class="input" id="force-schedule-search" placeholder="Search team, favorite, status, or reason">
    <select id="force-team-filter"><option value="">All Teams</option>${teams.map(team => `<option value="${escapeHtml(team)}">${escapeHtml(team)}</option>`).join("")}</select>
    <select id="force-outcome-filter"><option value="">Affected and Untouched</option><option value="affected">Affected Only</option><option value="untouched">Untouched Only</option></select>
    <select id="force-mismatch-filter"><option value="">All Mismatch Levels</option>${mismatchOrder.map(level => `<option value="${level}">${level[0].toUpperCase() + level.slice(1)}</option>`).join("")}</select>
    <label class="force-rivalry-filter"><input id="force-rivalry-filter" type="checkbox"> Rivalries only</label>
  </div>
  <p class="muted force-week-note">One week is shown at a time. Use the week selector to move through the schedule.</p>
  <div class="force-schedule">${weeks.map(week => `<section class="force-week" data-force-week-section="${week}">
    <h3>Week ${week}</h3>
    <div class="force-games">${rows.filter(row => Number(row.week) === week).map(row => `<article class="force-game ${row.affected ? "force-affected" : "force-untouched"}" data-week="${row.week}" data-away="${escapeHtml(row.awayTeam)}" data-home="${escapeHtml(row.homeTeam)}" data-affected="${row.affected ? "affected" : "untouched"}" data-mismatch="${escapeHtml(row.mismatch ?? "")}" data-rivalry="${row.rivalry ? "yes" : "no"}" data-search="${escapeHtml(`${row.awayTeam} ${row.homeTeam} ${row.favorite} ${forceDecisionTitle(row)} ${row.reason}`.toLowerCase())}">
      <div class="force-game-main">
        <div class="force-matchup">${forceTeamMarkup(row.away, row.awayTeam)}<span class="force-at">at</span>${forceTeamMarkup(row.home, row.homeTeam)}</div>
        <div class="force-game-meta"><span>${row.favoriteSide ? `Favorite: ${escapeHtml(row.favorite)} (${escapeHtml(row.favoriteSide)})` : "No favorite calculated"}</span>${row.neutral ? '<span class="force-tag">Neutral site</span>' : ""}${row.rivalry ? '<span class="force-tag">Rivalry</span>' : ""}${row.mismatch ? `<span class="force-tag">${escapeHtml(row.mismatch)} · ${Number(row.disparity).toFixed(1)}</span>` : ""}<span>${row.probability === null || row.probability === undefined ? "No force-win probability" : `${(row.probability * 100).toFixed(1)}% force-win chance`}</span></div>
        <div class="force-decision"><strong>${escapeHtml(forceDecisionTitle(row))}</strong><span>${escapeHtml(row.reason)}</span><small>Existing: ${escapeHtml(row.existingForceWin)}${row.proposedForceWin !== row.existingForceWin ? ` → ${escapeHtml(row.proposedForceWin)}` : ""}</small></div>
      </div>
      ${forceProjectionDetails(row)}
    </article>`).join("")}</div>
  </section>`).join("")}</div>`;
}
function bindForceScheduleFilters(root) { const controls = ["force-schedule-search", "force-week-filter", "force-team-filter", "force-outcome-filter", "force-mismatch-filter", "force-rivalry-filter"].map(id => root.querySelector(`#${id}`)).filter(Boolean), apply = () => { const query = (root.querySelector("#force-schedule-search")?.value ?? "").trim().toLowerCase(), week = root.querySelector("#force-week-filter")?.value ?? "", team = root.querySelector("#force-team-filter")?.value ?? "", outcome = root.querySelector("#force-outcome-filter")?.value ?? "", mismatch = root.querySelector("#force-mismatch-filter")?.value ?? "", rivalryOnly = root.querySelector("#force-rivalry-filter")?.checked; root.querySelectorAll(".force-game").forEach(card => { card.hidden = Boolean((query && !card.dataset.search.includes(query)) || (week && card.dataset.week !== week) || (team && card.dataset.away !== team && card.dataset.home !== team) || (outcome && card.dataset.affected !== outcome) || (mismatch && card.dataset.mismatch !== mismatch) || (rivalryOnly && card.dataset.rivalry !== "yes")); }); root.querySelectorAll(".force-week").forEach(section => { section.hidden = ![...section.querySelectorAll(".force-game")].some(card => !card.hidden); }); }; controls.forEach(control => control.addEventListener(control.type === "text" ? "input" : "change", apply)); apply(); }
function jerseyResults(result) {
  const rows = previewChanges(result), cards = rows.map(change => `<article class="jersey-change-card"><div class="jersey-team"><img data-team-logo src="${forceLogoUrl(change.team)}" alt=""><span>${escapeHtml(change.team)}</span></div><div class="jersey-player"><strong>${escapeHtml(change.player)}</strong><span>${escapeHtml(change.position)} · ${escapeHtml(change.classYear)} · ${escapeHtml(displayRating(change.overall))} OVR${change.identity?.protected ? " · Original EA" : ""}</span></div><div class="jersey-number-change"><strong>${escapeHtml(change.oldNumber)}</strong><span>→</span><strong>${escapeHtml(change.newNumber)}</strong></div><div class="jersey-outcome"><span>${escapeHtml(change.reason ?? "Allocation rule")}</span>${change.fallback ? '<small>Fallback allocation</small>' : ""}</div></article>`).join("");
  const table = `<div class="preview-scroll"><table><thead><tr><th>Team</th><th>Player</th><th>Pos</th><th>Class</th><th>OVR</th><th>EA Identity</th><th>Old</th><th>New</th><th>Outcome</th><th>Fallback</th></tr></thead><tbody>${rows.map(change => `<tr><td>${escapeHtml(change.team)}</td><td>${escapeHtml(change.player)}</td><td>${escapeHtml(change.position)}</td><td>${escapeHtml(change.classYear)}</td><td>${escapeHtml(displayRating(change.overall))}</td><td>${escapeHtml(change.identity?.label??"Unknown")}</td><td>#${change.oldNumber}</td><td>#${change.newNumber}</td><td>${escapeHtml(change.reason ?? "Allocation rule")}</td><td>${escapeHtml(String(change.fallback ?? false))}</td></tr>`).join("")}</tbody></table></div>`;
  return `<p class="muted">Review 100 assignments per page. Search and filters check the full run; Apply includes every reviewed assignment.</p><div class="review-toolbar"><input class="input" id="jersey-result-filter" placeholder="Search player, position, team, class, number, or reason"></div><div class="equipment-result-switch"><strong>${(result.details?.totalSearchMatches ?? result.details?.totalPreviewRows ?? rows.length).toLocaleString()} assignment(s)</strong><div class="view-toggle" role="group" aria-label="Jersey preview view"><button type="button" data-jersey-view="cards" class="${state.jerseyView === "cards" ? "active" : ""}">Cards</button><button type="button" data-jersey-view="table" class="${state.jerseyView === "table" ? "active" : ""}">Table</button></div></div><div class="jersey-card-list" ${state.jerseyView === "cards" ? "" : "hidden"}>${cards || '<div class="empty">No assignments match this filter.</div>'}</div><div id="jersey-result-table" class="jersey-table-view" ${state.jerseyView === "table" ? "" : "hidden"}>${table}</div>`;
}
function bindJerseyResultView(root) { root.querySelectorAll("[data-jersey-view]").forEach(button => button.addEventListener("click", () => { state.jerseyView = button.dataset.jerseyView; root.querySelector(".jersey-card-list")?.toggleAttribute("hidden", state.jerseyView !== "cards"); root.querySelector(".jersey-table-view")?.toggleAttribute("hidden", state.jerseyView !== "table"); root.querySelectorAll("[data-jersey-view]").forEach(item => item.classList.toggle("active", item.dataset.jerseyView === state.jerseyView)); })); }
function equipmentCorrectionTitle(type) { return ({ "Bear’s Pads sleeve fit": "Bear’s Pads Sleeve Fit", "Remove handwarmers": "Remove Handwarmers", "helmet accessory compatibility": "Helmet Accessory Compatibility", pants: "Above-Knee Pants", helmet: "Helmets and Facemasks", "rolled jersey": "Rolled-Jersey Undershirts", socks: "Mid-Sock Replacement", "CFB27 Unlocked socks": "Unlocked Sock Styles", "equipment compatibility": "Equipment Compatibility", "Nike thigh pads": "Nike Thigh Pads", visor: "Visors", "Oakley visor replacement": "Oakley Visor Replacement", "CFB27 Unlocked mouthpiece": "CFB27 Unlocked Mouthpiece", "CFB27 Unlocked mouthpiece colors": "Existing Mouthpiece Colors", "CFB27 Unlocked recolor": "CFB27 Unlocked Recolor", "CFB27 Unlocked tattoo": "CFB27 Unlocked Tattoo" })[type] ?? type; }
function equipmentAccessoryThemeMarkup(theme) {
  if (!theme) return "";
  return `${theme.mainColor ? `<p class="equipment-player-meta"><strong>Accessory theme</strong> · ${escapeHtml(SecondaryAccessoryTheme.describe(theme))}</p>` : ''}
    ${theme.note ? `<p class="notice">${escapeHtml(theme.note)}</p>` : ""}`;
}
function equipmentPlayerDetails(change, randomizer) {
  const corrections = change.changes ?? [];
  return `<p class="equipment-player-meta">${escapeHtml(change.classYear ?? "Class unavailable")} · ${escapeHtml(change.redshirtStatus ?? "")} · ${escapeHtml(displayRating(change.overall))} OVR${randomizer ? " · " + escapeHtml(change.currentValue ?? "") : ""}</p>${randomizer ? equipmentSourcesMarkup(change) : ""}${equipmentAccessoryThemeMarkup(change.accessoryTheme)}<div class="equipment-change-detail">${corrections.map(item => `<b>${escapeHtml(equipmentCorrectionTitle(item.type))}</b><span>${item.currentSource?mapperItemCaption(item.currentValue,item.currentSource):escapeHtml(item.currentValue)} → ${item.proposedSource?mapperItemCaption(item.proposedValue,item.proposedSource):escapeHtml(item.proposedValue)}${item.colorNote?`<small class="muted">${escapeHtml(item.colorNote)}</small>`:""}</span>`).join("") || '<span>No equipment slot changes.</span>'}</div>${randomizer ? donorProvenanceMarkup(change) : ""}`;
}
function equipmentResults(result) {
  const rows = previewChanges(result), randomizer = ["freshman-equipment", "equipment-quickstart"].includes(result.resultKind), cards = rows.map((change, index) => {
    const corrections = change.changes ?? [];
    return `<details class="equipment-change-card equipment-preview-row"><summary${result.resultKind === "equipment-quickstart" ? ` aria-label="View outfit for ${escapeHtml(change.player)}"` : ""}><img class="equipment-preview-logo" data-team-logo src="${forceLogoUrl(change.team)}" alt=""><strong>${escapeHtml(change.player)}${result.resultKind==='equipment-mapper'?mapperConflictBadge(change):''}</strong><span>${escapeHtml(change.team)} · ${escapeHtml(change.position)}</span><span class="change-badge">${corrections.length} change${corrections.length === 1 ? "" : "s"}</span></summary><div class="equipment-preview-body" data-equipment-details="${index}"></div></details>`;
  }).join("");
  const table = `<div class="preview-scroll"><table><thead><tr><th>Team</th><th>Player</th><th>Pos</th><th>Class</th><th>RS</th><th>OVR</th><th>Changes</th></tr></thead><tbody>${rows.map((change, index) => { const corrections = change.changes ?? []; return `<tr><td>${escapeHtml(change.team)}</td><td>${escapeHtml(change.player)}${result.resultKind==='equipment-mapper'?mapperConflictBadge(change):''}</td><td>${escapeHtml(change.position)}</td><td>${escapeHtml(change.classYear ?? "—")}</td><td>${escapeHtml(change.redshirtStatus ?? "—")}</td><td>${escapeHtml(displayRating(change.overall))}</td><td><details class="equipment-table-details"><summary>${randomizer ? "Sources &amp; changes" : "Corrections"} (${corrections.length})</summary><div class="equipment-preview-body" data-equipment-details="${index}"></div></details></td></tr>`; }).join("")}</tbody></table></div>`;
  const count = result.details?.totalSearchMatches ?? result.details?.totalPreviewRows ?? rows.length;
  const filtered=Boolean(result.details?.searchQuery||Object.values(result.details?.searchFilters??{}).some(Boolean));
  const label=rows.length<count?rows.length.toLocaleString()+' shown of '+Number(count).toLocaleString():Number(count).toLocaleString();
  return `${previewFilterToolbar(result,'equipment-result-filter','Search players, teams or equipment')}<div class="equipment-result-switch"><strong>${label} player${Number(count)===1?'':'s'}${filtered?' matching filters':''}</strong><div class="view-toggle" role="group" aria-label="Preview view"><button type="button" data-equipment-view="cards" class="${state.equipmentView==='cards'?'active':''}">Cards</button><button type="button" data-equipment-view="table" class="${state.equipmentView==='table'?'active':''}">Table</button></div></div><div class="equipment-card-list" ${state.equipmentView === "cards" ? "" : "hidden"}>${cards || '<div class="empty">No changes match this filter.</div>'}</div><div class="equipment-table-view" ${state.equipmentView === "table" ? "" : "hidden"}>${table}</div>`;
}
function bindEquipmentResultView(root, result) {
  const rows = previewChanges(result), randomizer = ["freshman-equipment", "equipment-quickstart"].includes(result.resultKind);
  root.querySelectorAll('[data-equipment-details]').forEach(body => {
    if (result.resultKind === "equipment-quickstart") {
      body.parentElement.querySelector("summary").addEventListener("click", event => {
        if (!content.closest("#focused-workspace")) return;
        const change = rows[Number(body.dataset.equipmentDetails)];
        if (!change) return;
        event.preventDefault();
        openQuickstartOutfit(change);
      });
    }
    body.parentElement.addEventListener('toggle', () => {
      if (!body.parentElement.open || body.dataset.loaded) return;
      const change = rows[Number(body.dataset.equipmentDetails)];
      if (change) { body.innerHTML = equipmentPlayerDetails(change, randomizer); body.dataset.loaded = 'true'; }
    });
  }); root.querySelectorAll("[data-equipment-view]").forEach(button => button.addEventListener("click", () => { state.equipmentView = button.dataset.equipmentView; root.querySelector(".equipment-card-list")?.toggleAttribute("hidden", state.equipmentView !== "cards"); root.querySelector(".equipment-table-view")?.toggleAttribute("hidden", state.equipmentView !== "table"); root.querySelectorAll("[data-equipment-view]").forEach(item => item.classList.toggle("active", item.dataset.equipmentView === state.equipmentView)); })); }
const TEAM_BOOST_RATING_ABBREVIATIONS = Object.freeze({ "Overall": "OVR", "Speed": "SPD", "Acceleration": "ACC", "Agility": "AGI", "Change of Direction": "COD", "Strength": "STR", "Awareness": "AWR", "Jumping": "JMP", "Stamina": "STA", "Injury": "INJ", "Toughness": "TGH", "Carrying": "CAR", "Ball Carrier Vision": "BCV", "Break Tackle": "BTK", "Trucking": "TRK", "Stiff Arm": "SFA", "Spin Move": "SPM", "Juke Move": "JKM", "Catching": "CTH", "Catch in Traffic": "CIT", "Spectacular Catch": "SPC", "Short Route Running": "SRR", "Medium Route Running": "MRR", "Deep Route Running": "DRR", "Release": "RLS", "Throw Power": "THP", "Short Throw Accuracy": "SAC", "Medium Throw Accuracy": "MAC", "Deep Throw Accuracy": "DAC", "Throw on the Run": "RUN", "Play Action": "PAC", "Throw Under Pressure": "TUP", "Break Sack": "BSK", "Run Block": "RBK", "Pass Block": "PBK", "Impact Blocking": "IBL", "Run Block Power": "RBP", "Run Block Finesse": "RBF", "Pass Block Power": "PBP", "Pass Block Finesse": "PBF", "Lead Block": "LBK", "Tackle": "TAK", "Hit Power": "POW", "Pursuit": "PUR", "Play Recognition": "PRC", "Block Shedding": "BSH", "Power Moves": "PMV", "Finesse Moves": "FMV", "Man Coverage": "MCV", "Zone Coverage": "ZCV", "Press": "PRS", "Kick Power": "KPW", "Kick Accuracy": "KAC", "Return": "RET", "Kick Return": "RET" });
function teamBoostRatingAbbreviation(rating) { return TEAM_BOOST_RATING_ABBREVIATIONS[rating] ?? String(rating ?? "Stat").replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase(); }
function groupTeamBoostChanges(rows) { const groups = new Map(); for (const change of rows) { const key = Number.isFinite(Number(change.row)) ? String(change.row) : `${change.team}|${change.player}|${change.position}`; if (!groups.has(key)) groups.set(key, { ...change, changes: [] }); groups.get(key).changes.push(change); } return [...groups.values()]; }
function teamBoostRatingChanges(changes) { return `<div class="team-boost-rating-grid">${changes.map(change => { const delta = Number(change.delta), direction = delta >= 0 ? "increase" : "decrease", signed = displayRatingDelta(delta); return `<div class="team-boost-rating-change ${direction}" title="${escapeHtml(change.rating)}"><strong>${escapeHtml(teamBoostRatingAbbreviation(change.rating))}</strong><span>${escapeHtml(displayRating(change.oldRating))} → ${escapeHtml(displayRating(change.newRating))}</span><b>${escapeHtml(signed)}</b></div>`; }).join("")}</div>`; }
function teamBoostResults(result) {
  const rows = previewChanges(result), players = groupTeamBoostChanges(rows), view = state.genericResultViews.get("team-boost") ?? "cards";
  const cards = players.map(player => `<article class="team-boost-player-card"><img data-team-logo src="${forceLogoUrl(player.team)}" alt=""><div class="team-boost-player"><strong>${escapeHtml(player.player)}</strong><span>${escapeHtml(player.team)} · ${escapeHtml(player.position)} · ${escapeHtml(player.classYear)} · ${escapeHtml(displayRating(player.overall))} OVR</span><small>${escapeHtml(player.qualification)} · room average ${escapeHtml(displayRating(player.roomAverage,{digits:2}))}</small></div><span class="team-boost-change-count">${player.changes.length} attribute${player.changes.length === 1 ? "" : "s"}</span>${teamBoostRatingChanges(player.changes)}</article>`).join("");
  const table = `<div class="preview-scroll"><table class="generic-result-table team-boost-table"><thead><tr><th>Team</th><th>Player</th><th>Pos</th><th>Class</th><th>OVR</th><th>Room avg.</th><th>Qualification</th><th>Attribute changes</th></tr></thead><tbody>${players.map(player => `<tr><td>${escapeHtml(player.team)}</td><td>${escapeHtml(player.player)}</td><td>${escapeHtml(player.position)}</td><td>${escapeHtml(player.classYear)}</td><td>${escapeHtml(displayRating(player.overall))}</td><td>${escapeHtml(displayRating(player.roomAverage,{digits:2}))}</td><td>${escapeHtml(player.qualification)}</td><td>${teamBoostRatingChanges(player.changes)}</td></tr>`).join("")}</tbody></table></div>`;
  const totalChanges = Number(result.details?.totalSearchMatches ?? result.details?.totalPreviewRows ?? rows.length), summaryPlayers = Number(result.summary?.find(item => item.label === "Players Changed")?.value), totalPlayers = result.details?.searchQuery ? players.length : Number.isFinite(summaryPlayers) ? summaryPlayers : players.length;
  return `<p class="muted">Each player has one entry showing their rating changes. Green means up; red means down. The report lists every changed rating.</p>${result.details?.totalPreviewRows > rows.length ? `<div class="notice section">Showing ${rows.length.toLocaleString()} of ${result.details.totalPreviewRows.toLocaleString()} rating changes across ${players.length.toLocaleString()} visible players.</div>` : ""}<div class="review-toolbar"><input class="input" id="team-result-filter" placeholder="Search every proposed change by team, player, position, scope, or attribute"></div><div class="equipment-result-switch"><strong>${totalPlayers.toLocaleString()} player${totalPlayers === 1 ? "" : "s"} · ${totalChanges.toLocaleString()} rating change${totalChanges === 1 ? "" : "s"}</strong><div class="view-toggle" role="group" aria-label="Team Boost preview view"><button type="button" data-generic-view="cards" data-result-kind="team-boost" class="${view === "cards" ? "active" : ""}">Cards</button><button type="button" data-generic-view="table" data-result-kind="team-boost" class="${view === "table" ? "active" : ""}">Table</button></div></div><div class="equipment-card-list generic-player-card-list team-boost-player-list" ${view === "cards" ? "" : "hidden"}>${cards || '<div class="empty">No proposed changes.</div>'}</div><div class="equipment-table-view generic-player-table-view" ${view === "table" ? "" : "hidden"}>${table}</div>`;
}
function genericPlayerResults(result) {
  const rows = previewChanges(result), kind = result.resultKind, view = state.genericResultViews.get(kind) ?? "cards";
  const settings = kind === "dealbreaker-fixer" ? { filterId: "dealbreaker-result-filter", placeholder: "Search team, player, position, dealbreaker, or context", count: "assignment", card: change => ({ badge: change.proposedValue, detail: `<b>Dealbreaker</b><span>${escapeHtml(change.currentValue)} → ${escapeHtml(change.proposedValue)}</span><b>Ideal Pitch</b><span>${escapeHtml(change.currentPitch??'None')} → ${escapeHtml(change.proposedPitch??'None')}</span><b>Why</b><span>${escapeHtml(displayRatingText(change.context))}</span>` }), headings: ["Team", "Player", "Pos", "Class", "OVR", "Current", "Proposed", "Ideal Pitch", "Why"], cells: change => [change.team, change.player, change.position, change.classYear, displayRating(change.overall), change.currentValue, change.proposedValue, `${change.currentPitch??'None'} → ${change.proposedPitch??'None'}`, displayRatingText(change.context)] } : { filterId: "long-snap-result-filter", placeholder: "Search every proposed change by team, player, position, or class", count: "player", card: change => ({ badge: change.depthChanged&&change.oldRating===change.newRating?`${change.currentValue} → ${change.proposedValue}`:`LS ${displayRating(change.oldRating)} → ${displayRating(change.newRating)}`, detail: `<b>Long Snap</b><span>${change.oldRating===change.newRating?escapeHtml(displayRating(change.newRating)):escapeHtml(displayRating(change.oldRating))+" → "+escapeHtml(displayRating(change.newRating))}</span>${change.depthChanged?`<b>LS Depth Chart</b><span>${escapeHtml(change.currentValue)} → ${escapeHtml(change.proposedValue)}</span>`:""}<b>Why selected</b><span>${escapeHtml(change.reason)}</span>` }), headings: ["Team", "Player", "Pos", "OVR", "Previous LS", "New LS", "Previous LS Depth", "New LS Depth", "Why selected"], cells: change => [change.team, change.player, change.position, displayRating(change.overall), displayRating(change.oldRating), displayRating(change.newRating), change.depthChanged?(change.currentValue??"—"):"—", change.depthChanged?(change.proposedValue??"—"):"—", change.reason] };
  const cards = rows.map(change => { const card = settings.card(change), metadata = [change.team, change.position, change.classYear, change.overall === undefined || change.overall === null ? null : `${escapeHtml(displayRating(change.overall))} OVR`].filter(value => value !== undefined && value !== null && value !== "").join(" · "); return `<article class="equipment-change-card generic-player-change-card"><img data-team-logo src="${forceLogoUrl(change.team)}" alt=""><div><strong>${escapeHtml(change.player)}</strong><span class="equipment-player-meta">${escapeHtml(metadata)}</span></div><span class="change-badge">${escapeHtml(card.badge)}</span><div class="equipment-change-detail">${card.detail}</div></article>`; }).join("");
  const table = `<div class="preview-scroll"><table class="generic-result-table"><thead><tr>${settings.headings.map(heading => `<th>${escapeHtml(heading)}</th>`).join("")}</tr></thead><tbody>${rows.map(change => `<tr>${settings.cells(change).map(value => `<td>${escapeHtml(value)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const total = result.details?.totalSearchMatches ?? result.details?.totalPreviewRows ?? rows.length;
  const population = result.details?.population, floorNotice = kind === "dealbreaker-fixer" && population?.floorLimited ? `<div class="notice section"><strong>The None minimum protected existing players</strong><br>${Number(population.startingNonePercentage * 100).toFixed(1)}% of players currently have no dealbreaker, which is already below your ${Number(population.configuredFloorPercentage * 100).toFixed(1)}% minimum. The toolkit will not lower that percentage further. Reduce the None percentage if you want more currently empty assignments to be eligible.</div>` : "";
  return `${floorNotice}<p class="muted">Review 100 rows per page. Search and filters check the full run.</p>${result.details?.totalPreviewRows > rows.length ? `<div class="notice section">Showing ${rows.length.toLocaleString()} of ${result.details.totalPreviewRows.toLocaleString()} results.</div>` : ""}<div class="review-toolbar"><input class="input" id="${settings.filterId}" placeholder="${escapeHtml(settings.placeholder)}"></div><div class="equipment-result-switch"><strong>${Number(total).toLocaleString()} ${settings.count}${Number(total) === 1 ? "" : "s"}</strong><div class="view-toggle" role="group" aria-label="Preview view"><button type="button" data-generic-view="cards" data-result-kind="${kind}" class="${view === "cards" ? "active" : ""}">Cards</button><button type="button" data-generic-view="table" data-result-kind="${kind}" class="${view === "table" ? "active" : ""}">Table</button></div></div><div class="equipment-card-list generic-player-card-list" ${view === "cards" ? "" : "hidden"}>${cards || '<div class="empty">No proposed changes.</div>'}</div><div class="equipment-table-view generic-player-table-view" ${view === "table" ? "" : "hidden"}>${table}</div>`;
}
function bindGenericResultView(root, kind) { root.querySelectorAll("[data-generic-view]").forEach(button => button.addEventListener("click", () => { const view = button.dataset.genericView; state.genericResultViews.set(kind, view); root.querySelector(".generic-player-card-list")?.toggleAttribute("hidden", view !== "cards"); root.querySelector(".generic-player-table-view")?.toggleAttribute("hidden", view !== "table"); root.querySelectorAll("[data-generic-view]").forEach(item => item.classList.toggle("active", item.dataset.genericView === view)); })); }
function whiteHelmetResults(result) {
  const rows = previewChanges(result).slice(0, 1000);
  return `<p class="muted">Review the pride-sticker corrections before applying them. Filters and search check every proposed change.</p><div class="review-toolbar"><input class="input" id="white-helmet-result-filter" placeholder="Search player or team"></div><div class="equipment-result-switch"><strong>${Number(result.details?.totalSearchMatches ?? result.details?.changes?.length ?? 0).toLocaleString()} player(s)</strong></div><div class="preview-scroll"><table><thead><tr><th>Team</th><th>Player</th><th>Position</th><th>Current stickers</th><th>Proposed stickers</th></tr></thead><tbody>${rows.map(row => `<tr><td>${escapeHtml(row.team)}</td><td>${escapeHtml(row.player)}</td><td>${escapeHtml(row.position)}</td><td>${escapeHtml(row.oldValue)}</td><td>${escapeHtml(row.newValue)}</td></tr>`).join("")}</tbody></table></div>`;
}
function commentaryResults(result) {
  const rows = previewChanges(result), view = state.genericResultViews.get("commentary-id") ?? "cards";
  const cards = rows.map(row => `<article class="equipment-change-card generic-player-change-card commentary-change-card"><img data-team-logo src="${forceLogoUrl(row.team)}" alt=""><div><strong>${escapeHtml(row.player)}</strong><span class="equipment-player-meta">${escapeHtml(row.team)}</span></div><span class="change-badge">${escapeHtml(row.decision || "Automatic")}</span><div class="equipment-change-detail"><b>Commentary ID</b><span>${escapeHtml(row.currentId)} → ${escapeHtml(row.proposedId)}</span><b>Match</b><span>${escapeHtml(`${row.method} · ${row.matchedName ?? "No match"}`)}</span></div></article>`).join("");
  const table = `<div class="preview-scroll"><table class="generic-result-table commentary-result-table"><thead><tr><th>Team</th><th>Player</th><th>Current ID</th><th>Proposed ID</th><th>Match</th><th>Decision</th></tr></thead><tbody>${rows.map(row => `<tr><td>${escapeHtml(row.team)}</td><td>${escapeHtml(row.player)}</td><td>${escapeHtml(row.currentId)}</td><td>${escapeHtml(row.proposedId)}</td><td>${escapeHtml(`${row.method} · ${row.matchedName ?? ""}`)}</td><td>${escapeHtml(row.decision)}</td></tr>`).join("")}</tbody></table></div>`;
  return `<div class="notice section">Commentary map entries: ${result.details.commentaryMapSize} · Exact: ${result.details.exact} · Suffix: ${result.details.suffix} · Hyphenated: ${result.details.hyphen ?? 0} · Phonetic: ${result.details.phonetic} · First-name: ${result.details.first} · Unmatched: ${result.details.unmatched}.</div><div class="review-toolbar"><input class="input" id="commentary-result-filter" placeholder="Search team, player, match, or decision" value="${escapeHtml(result.details.searchQuery??'')}">${overallSortMarkup(result.details.previewSort)}</div><div class="equipment-result-switch"><strong>${Number(result.details.totalSearchMatches ?? result.details.totalPreviewRows ?? rows.length).toLocaleString()} reviewed matches</strong><div class="view-toggle" role="group" aria-label="Commentary final preview view"><button type="button" data-generic-view="cards" data-result-kind="commentary-id" class="${view === "cards" ? "active" : ""}">Cards</button><button type="button" data-generic-view="table" data-result-kind="commentary-id" class="${view === "table" ? "active" : ""}">Table</button></div></div><div class="equipment-card-list generic-player-card-list" ${view === "cards" ? "" : "hidden"}>${cards || '<div class="empty">No reviewed matches.</div>'}</div><div class="equipment-table-view generic-player-table-view" ${view === "table" ? "" : "hidden"}>${table}</div>`;
}
function resultTable(result) {
  if (result.resultKind === "dealbreaker-fixer") return genericPlayerResults(result);

  if (result.resultKind === "automatic-force-win") return forceScheduleTable(result);
  if (result.resultKind === "white-helmet-fix") return whiteHelmetResults(result);

  if (result.resultKind === "long-snap") return genericPlayerResults(result);
  if (result.resultKind === "commentary-id") return commentaryResults(result);
  if (result.resultKind === "jersey-renumber" || result.resultKind === "jersey-no-duplicates") return jerseyResults(result);
  if (result.resultKind === "equipment-quickstart") return quickstartResults(result); if (["freshman-equipment", "equipment-patcher", "equipment-reset"].includes(result.resultKind)) return equipmentResults(result);
  if (result.resultKind === "team-boost") return teamBoostResults(result);
  if (result.resultKind === "nil-toggle") return nilToggleResults(result);
  if (result.resultKind === "player-dna") return playerDnaResults(result);
  if (result.resultKind === "real-players") return realPlayersResults(result);
  if (result.resultKind === "roster-generator") return rosterGeneratorResults(result);
  if (result.resultKind === "equipment-mapper") return mapperResults(result);
  return "";
}
function bindSortableTables(root) { root.querySelectorAll("th[data-sort]").forEach(header => header.addEventListener("click", () => { const table = header.closest("table"), body = table?.tBodies[0], column = [...header.parentElement.children].indexOf(header); if (!body || column < 0) return; const ascending = header.dataset.direction !== "asc"; table.querySelectorAll("th[data-sort]").forEach(item => { delete item.dataset.direction; item.removeAttribute("aria-sort"); }); header.dataset.direction = ascending ? "asc" : "desc"; header.setAttribute("aria-sort", ascending ? "ascending" : "descending"); const rows = [...body.rows].map((row, index) => ({ row, index })).sort((left, right) => { const a = left.row.cells[column]?.textContent.trim() ?? "", b = right.row.cells[column]?.textContent.trim() ?? ""; const compared = header.dataset.sort === "number" ? Number(a) - Number(b) : a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }); return (ascending ? compared : -compared) || left.index - right.index; }); rows.forEach(item => body.appendChild(item.row)); })); }
function bindCachedPreviewSearch(output, result) {
  const selector='#jersey-result-filter,#equipment-result-filter,#dealbreaker-result-filter,#team-result-filter,#force-result-filter,#long-snap-result-filter,#white-helmet-result-filter,#nil-result-filter,#dna-result-filter,#roster-result-filter,#commentary-result-filter';
  const original=output.querySelector(selector);if(!original||!result.planId)return;
  original.closest('.review-toolbar').outerHTML=previewFilterToolbar(result,original.id,original.placeholder);
  let timer;
  const search=(event,page=0,immediate=false)=>{
    clearTimeout(timer);
    const version=String(Number(output.dataset.previewRequestVersion??0)+1);output.dataset.previewRequestVersion=version;
    timer=setTimeout(async()=>{
      const key=result.planId??`${result.resultKind}|${result.savePath}|saved`;
      if(!output.isConnected||output.dataset.previewRequestVersion!==version||output.dataset.resultKey!==key)return;
      const query=output.querySelector(selector)?.value??'',filters=Object.fromEntries([...output.querySelectorAll('[data-preview-facet]')].map(select=>[select.dataset.previewFacet,select.value]));
      const sort=output.querySelector('[data-preview-sort]')?.value??'';
      setPreviewPagerBusy(output,result,true);
      try{
        const response=await window.cfbToolkit.searchPreview({planId:result.planId,query,filters,page,sort});
        if(!output.isConnected||output.dataset.previewRequestVersion!==version||output.dataset.resultKey!==key)return;
        result.details={...result.details,...response,totalSearchMatches:response.totalMatches,searchQuery:query,searchFilters:filters,previewSort:sort};
        renderResult(output,result);
        if(event?.target?.tagName==='INPUT'){const replacement=output.querySelector('#'+event.target.id);replacement?.focus({preventScroll:true});replacement?.setSelectionRange(query.length,query.length);}
        else if(event?.target?.matches('[data-preview-sort]'))output.querySelector('[data-preview-sort]')?.focus({preventScroll:true});
        else if(event?.target?.closest('.preview-pagination'))output.querySelector('[data-preview-page]')?.focus({preventScroll:true});
      }catch(error){if(output.isConnected&&output.dataset.previewRequestVersion===version&&output.dataset.resultKey===key){setPreviewPagerBusy(output,result,false);const readable=readableError(error);invalidateUnavailablePreview(output,result,readable);showError(readable,output);}}
    },immediate?0:180);
  };
  output.querySelectorAll(selector+', [data-preview-facet], [data-preview-sort]').forEach(control=>control.addEventListener(control.tagName==='SELECT'?'change':'input',event=>search(event,0,control.tagName==='SELECT')));
  output.querySelector('[data-reset-preview-filters]')?.addEventListener('click',()=>{const input=output.querySelector(selector);input.value='';output.querySelectorAll('[data-preview-facet]').forEach(control=>control.value='');search({target:input},0,true);});
  bindPreviewPager(output,result,(page,event)=>search(event,page,true));
}

function originalEaProtectionSummary(result) {
  const audit=result.details?.protection;if(!audit)return '';
  const counts=audit.counts??{},help='Matches the built-in real-player identities from the pristine EA roster, excluding its fictional fillers. The current NIL flag, team and jersey number are not used. Verified players imported by Real Players are also protected. An original EA asset with a conflicting name is conservatively protected. Unknown identities may be real or generated.';
  return '<div class="notice"><strong>'+(audit.enabled?'Original EA Player Protection On':'Original EA Player Protection Off')+' '+modelHelpButton('Original EA Player Reference',help)+'</strong><span> · '+(counts.original??0)+' EA matches'+(counts.imported?' · '+counts.imported+' imported real players':'')+' · '+(counts.fictional??0)+' fictional fillers · '+(counts.unknown??0)+' unknown'+(counts.conflict?' · '+counts.conflict+' identity conflicts':'')+'</span></div>';
}
function renderResult(output, result, commentaryView) {
  const archive = output.id === 'saved-review-output' ? state.savedReview : null;
  if (mountFocusedReview(output, result, archive)) return;
  output.classList.remove('focused-review-output');
  output.closest('.ui-results-workspace')?.classList.remove('has-focused-review');
  const source = result;
  if (result.resultKind === 'commentary-id' && !result.planId && !output.closest('#saved-review-output')) {
    commentaryView ??= {index:ToolkitPreviewPages.createIndex(source.details.changes ?? []),query:'',sort:'',page:0};
    const page = ToolkitPreviewPages.page(commentaryView.index, commentaryView);
    result = {...source, details:{...source.details,...page,totalSearchMatches:page.totalMatches,
      searchQuery:commentaryView.query,previewSort:commentaryView.sort}};
  }
  result=prepareResultPage(result);
  output.dataset.previewPageKey=resultPageKey(result);
  rememberResultWorkspace(output);
  output.innerHTML = runResultsMarkup(result);
  output.querySelectorAll("[data-open]").forEach(button => button.addEventListener("click", () => window.cfbToolkit.openPath(button.dataset.open).catch(error => showError(readableError(error), output))));
  bindReportActions(output, error => showError(error, output));
  bindRunResultsUi(output, result);
  bindTeamLogoFallbacks(output);bindModelHelp(output);
  bindCachedPreviewSearch(output, result);
  bindSortableTables(output);
  bindHelmetBalanceFilters(output);
  if (["freshman-equipment", "equipment-patcher", "equipment-mapper", "equipment-quickstart","equipment-reset"].includes(result.resultKind)) bindEquipmentResultView(output, result);
  if (["jersey-renumber", "jersey-no-duplicates"].includes(result.resultKind)) bindJerseyResultView(output);
  if (["dealbreaker-fixer", "long-snap", "team-boost", "commentary-id", "nil-toggle", "roster-generator"].includes(result.resultKind)) bindGenericResultView(output, result.resultKind);
  if (result.resultKind === "real-players") syncRealPlayerSelection(output, result);
  if (result.resultKind === "roster-generator") bindRosterGeneratorDetails(output, result);
  if (result.resultKind === "automatic-force-win") bindForceScheduleFilters(output);
  if (commentaryView) {
    const input = output.querySelector('#commentary-result-filter');
    const sort = output.querySelector('[data-preview-sort]');
    let timer;
    const request = (page, control) => {
      clearTimeout(timer);
      commentaryView.page = page;
      commentaryView.query = input.value;
      commentaryView.sort = sort?.value ?? '';
      renderResult(output, source, commentaryView);
      const next = output.querySelector(control);
      next?.focus({preventScroll:true});
      next?.setSelectionRange?.(commentaryView.query.length,commentaryView.query.length);
    };
    input?.addEventListener('input', () => { clearTimeout(timer); timer=setTimeout(() => {
      if(input.isConnected)request(0,'#commentary-result-filter');
    },180); });
    sort?.addEventListener('change', () => request(0,'[data-preview-sort]'));
    bindPreviewPager(output,result,page=>request(page,'[data-preview-page]'));
  }

  bindParkedResultViews(output);
}

function savedReviewPage() {
  const review = state.savedReview;
  if (!review) return `<section class="card empty">No saved review is open.</section>`;
  return `<div class="tool-header"><div><div class="eyebrow">Saved run · read only</div><h1>${escapeHtml(review.entry.toolName)}</h1><p class="muted">${escapeHtml(formatDate(review.entry.timestamp))} · ${escapeHtml(review.entry.mode === "apply" ? "Applied" : "Previewed")} · ${escapeHtml(review.entry.inputPath)}</p></div><button class="button secondary" id="back-to-history">← History</button></div><div id="saved-review-output"></div>`;
}
function renderSavedReview() {
  const oldOutput = document.querySelector('#saved-review-output');
  if (oldOutput?.dataset.resultKey) rememberRunPresentation(oldOutput);
  content.innerHTML = savedReviewPage();
  document.querySelector("#back-to-history")?.addEventListener("click", () => navigate("history"));
  const review = state.savedReview;
  if (!review) return;
  if (focusedReviewKinds.has(review.result.resultKind)) {
    content.innerHTML = '<div id="saved-review-output"></div>';
    renderResult(document.querySelector('#saved-review-output'), review.result);
    document.querySelector('#back-to-history')?.addEventListener('click', () => navigate('history'));
    return;
  }
  const filters=review.filters;
  const kind=review.result.resultKind;
  if(!ToolkitPreviewPages.ownsReviewList(kind))review.rowIndex??=ToolkitPreviewPages.createIndex(review.rows);
  const page=ToolkitPreviewPages.savedReviewRows(kind,review.rows,{query:review.query,filters,page:review.page??0,sort:review.sort},review.rowIndex);
  review.page=page.previewPage?.index??0;
  const result={...review.result,planId:null,details:{...review.result.details,...page,totalSearchMatches:page.totalMatches,searchQuery:review.query,searchFilters:filters,previewSort:review.sort,previewFacets:review.facets}};
  const output=document.querySelector('#saved-review-output');renderResult(output,result);
  const version=review.renderVersion=(review.renderVersion??0)+1;
  const selector='#jersey-result-filter,#equipment-result-filter,#dealbreaker-result-filter,#team-result-filter,#force-result-filter,#long-snap-result-filter,#white-helmet-result-filter,#commentary-result-filter,#nil-result-filter,#dna-result-filter,#roster-result-filter';
  const original=output.querySelector(selector);
  if(original){
    original.closest('.review-toolbar').outerHTML=previewFilterToolbar(result,original.id,original.placeholder);
    let timer;
    output.querySelector(selector)?.addEventListener('input',event=>{review.query=event.target.value;clearTimeout(timer);timer=setTimeout(()=>{if(state.savedReview!==review||state.page!=='saved-review'||review.renderVersion!==version)return;review.page=0;renderSavedReview();const replacement=document.querySelector(selector);replacement?.focus({preventScroll:true});replacement?.setSelectionRange(review.query.length,review.query.length);},180);});
    output.querySelectorAll('[data-preview-facet]').forEach(select=>select.addEventListener('change',event=>{review.filters[event.target.dataset.previewFacet]=event.target.value;review.page=0;renderSavedReview();}));
    output.querySelector('[data-preview-sort]')?.addEventListener('change',event=>{review.sort=event.target.value;review.page=0;renderSavedReview();document.querySelector('[data-preview-sort]')?.focus();});
    output.querySelector('[data-reset-preview-filters]')?.addEventListener('click',()=>{review.query='';review.filters={};review.page=0;renderSavedReview();});
    bindPreviewPager(output,result,page=>{review.page=page;renderSavedReview();document.querySelector('[data-preview-page]')?.focus({preventScroll:true});});
  }
}

let historyOpenRequest=0;
function releaseSavedReviewArtwork(){for(const url of state.savedReview?.artworkUrls??[])URL.revokeObjectURL(url);state.savedReview=null;}
async function openHistoryRun(id) {
  const request=++historyOpenRequest,page=state.page,active=state.activeSave;

  const entry = state.history.find(item => item.id === id);
  if (!entry) return;
  if (state.page === "commentary-id" && !discardReviewAllowed()) return;
  captureToolSettings();
  if (entry.reviewAvailable) {
    try {
      const snapshot = await window.cfbToolkit.getReview(id);
      if(request!==historyOpenRequest||state.page!==page||state.activeSave!==active)return;
      if (snapshot) {
        const rows = snapshot.rows ?? snapshot.result?.details?.changes ?? [];
        const facets = snapshot.result?.details?.previewFacets ?? Object.fromEntries(["team", "position", "classYear"].map(field => [field, [...new Set(rows.map(row => String(row?.[field] ?? "")).filter(Boolean))] ]));
        releaseSavedReviewArtwork();const artworkUrls=new Set(),artwork=loadedArtwork(snapshot.dynastyArtwork,artworkUrls);
        state.savedReview = { entry, result: snapshot.result, rows, facets, query: "", filters: {},artwork,artworkUrls };
        if (page === "history") historyFilters.returnReview = entry.id;
        state.commentaryReview = null;
        state.page = "saved-review";
        document.querySelectorAll("[data-page]").forEach(node => node.classList.toggle("active", node.dataset.page === "history"));
        render();
        return;
      }
      entry.reviewAvailable = false;
    } catch (error) {if(request===historyOpenRequest&&state.page===page&&state.activeSave===active)showError(readableError(error));return; }
  }
  historyFilters.reveal = id;
  if (state.page !== "history") navigate("history");
  else historyPage();
}
function seasonLinesPage() {
  const data = currentSeasonLines(), rows = data?.rows ?? [], weeks = [...new Set(rows.map(row => row.week))].sort((a, b) => a - b);
  return `<div class="tool-header"><div><div class="eyebrow">Dynasty Operations Center</div><h1>Season Matchup Lines</h1><p class="muted">Projected spread, moneyline, and over/under for this season's regular-season games. Viewing lines does not preview, apply, or record a Smart Force Win run.</p></div><button class="button secondary" id="back-to-home">← Home</button></div>${state.seasonLinesError ? `<div class="notice warning">${escapeHtml(state.seasonLinesError)}</div>` : ""}${!data ? state.seasonLinesError ? `<section class="card"><button class="button secondary" id="retry-season-lines">Try Again</button></section>` : `<section class="card">${toolLoading(`Reading this season's schedule and ratings…`)}</section>` : `<section class="season-lines-panel"><div class="season-lines-heading"><div><strong>Season ${escapeHtml(data.season)}</strong><span>${rows.length.toLocaleString()} ${rows.length === 1 ? "game" : "games"} with available projections</span></div><label>Matchup Model<select id="lines-model">${data.profiles.map(profile => `<option value="${escapeHtml(profile.value)}" ${profile.value === data.modelProfile ? "selected" : ""}>${escapeHtml(profile.label)}</option>`).join("")}</select></label></div><div class="season-lines-filters"><select id="lines-week" aria-label="Schedule Week">${weeks.map(week => `<option value="${week}">Week ${week}</option>`).join("")}</select><input class="input" id="lines-search" type="search" aria-label="Search Teams" placeholder="Search teams…"></div><div id="season-lines-games" class="season-lines-games"></div></section>`}`;
}
function seasonLineGameMarkup(row) {
  const spread=value=>Number.isFinite(value)?value===0?'PK':(value>0?'+':'')+value.toFixed(1):'—';
  const teamRow=(team,home)=>{
    const favorite=team===row.favorite,line=Number(row.favoriteSpread)*(favorite?1:-1),money=Number(favorite?row.favoriteMoneyline:row.underdogMoneyline),total=Number(row.total),rank=home?row.homeRank:row.awayRank;
    const teamLabel=(Number.isInteger(rank)&&rank>=1&&rank<=25?'#'+rank+' ':'')+team;
    return `<div class="season-line-team-row"><div class="season-line-team"><img data-team-logo src="${forceLogoUrl(team)}" alt=""><div><strong>${escapeHtml(teamLabel)}${home?'':`&nbsp;<span class="season-line-at">${row.neutral?'vs':'@'}</span>`}</strong></div></div><div class="season-line-tile" aria-label="${escapeHtml(team)} spread ${spread(line)}"><strong>${spread(line)}</strong></div><div class="season-line-tile" aria-label="${escapeHtml(team)} moneyline ${Number.isFinite(money)?forceMoneyline(money):'unavailable'}"><strong>${Number.isFinite(money)?forceMoneyline(money):'—'}</strong></div><div class="season-line-tile" aria-label="${home?'Under':'Over'} ${Number.isFinite(total)?total.toFixed(1):'unavailable'}"><strong><span>${home?'U':'O'}</span> ${Number.isFinite(total)?total.toFixed(1):'—'}</strong></div></div>`;
  };
  return `<article class="season-line-game" aria-label="${escapeHtml(row.awayTeam)} ${row.neutral?'versus':'at'} ${escapeHtml(row.homeTeam)}"><header class="season-line-market-head"><span>Week ${escapeHtml(row.week)}</span><span>Spread</span><span>Moneyline</span><span>Total</span></header>${teamRow(row.awayTeam,false)}${teamRow(row.homeTeam,true)}${row.rivalry?'<small class="season-line-note">Rivalry</small>':''}</article>`;
}
function paintSeasonLinesGames() {
  const data=currentSeasonLines(),target=document.querySelector('#season-lines-games');if(!data||!target)return;
  const week=Number(document.querySelector('#lines-week')?.value),query=(document.querySelector('#lines-search')?.value??'').trim().toLowerCase();
  const games=data.rows.filter(row=>row.week===week&&(!query||`${row.awayTeam} ${row.homeTeam}`.toLowerCase().includes(query)));
  target.innerHTML=games.length?games.map(seasonLineGameMarkup).join(''):'<div class="empty">No projected games match this week and search.</div>';
  bindTeamLogoFallbacks(target);
}

function renderSeasonLines() {
  content.innerHTML = seasonLinesPage();
  document.querySelector("#back-to-home")?.addEventListener("click", () => navigate("home"));
  document.querySelector("#retry-season-lines")?.addEventListener("click", () => loadSeasonLines());
  document.querySelector("#lines-model")?.addEventListener("change", event => loadSeasonLines(event.target.value));
  document.querySelector("#lines-week")?.addEventListener("change", paintSeasonLinesGames);
  document.querySelector("#lines-search")?.addEventListener("input", paintSeasonLinesGames);
  paintSeasonLinesGames();
}
async function loadSeasonLines(modelProfile) {
  const active=state.activeSave,key=seasonLinesSaveIdentity(active);
  if (!key) return;
  if (saveSettingsNeedRefresh?.path===active.path) { await refreshActiveSaveSettings(); return; }
  const filters = { week: document.querySelector("#lines-week")?.value, search: document.querySelector("#lines-search")?.value ?? "" };
  resetSeasonLinesState();
  const requestId=state.seasonLinesRequest;
  const current=()=>state.activeSave===active&&seasonLinesSaveIdentity(active)===key&&state.seasonLinesRequest===requestId;
  renderSeasonLines();
  try {
    const data = await window.cfbToolkit.homeLines({ modelProfile });
    if (!current()) return;
    state.seasonLines = data; state.seasonLinesSave = key;
    if (state.page !== "season-lines") return;
    renderSeasonLines();
    const week = document.querySelector("#lines-week"), search = document.querySelector("#lines-search");
    if (week && [...week.options].some(option => option.value === filters.week)) week.value = filters.week;
    if (search) search.value = filters.search;
    paintSeasonLinesGames();
  } catch (error) { if (current()) { state.seasonLinesError = readableError(error).message; if (state.page === "season-lines") renderSeasonLines(); } }
}

const historyFilters = { query: '', tool: '', mode: '', page: 0 };
let historyRequest = 0;

function combinedHistory(runs, reports) {
  const pathKey = value => String(value ?? '').replaceAll('/', '\\').toLowerCase();
  const reportsByPath = new Map(reports.map(report => [pathKey(report.path), report]));
  const entries = runs.map(entry => {
    const reportKey = pathKey(entry.reportPath);
    const reportName = reportsByPath.get(reportKey)?.name;
    reportsByPath.delete(reportKey);
    return { ...entry, reportName, key: `run:${entry.id}` };
  });
  for (const report of reportsByPath.values()) {
    entries.push({
      key: `report:${pathKey(report.path)}`, toolId: report.toolId, toolName: report.tool,
      inputPath: report.inputPath, dynastyId: report.dynastyId, mode: report.mode,
      timestamp: report.createdAt, reportPath: report.path, reportName: report.name,
      standaloneReport: true
    });
  }
  return entries.sort((a, b) => String(b.timestamp ?? '').localeCompare(String(a.timestamp ?? '')));
}

function historyEntryStatus(entry) {
  if (entry.standaloneReport) {
    return { label: entry.mode === 'preview' ? 'Preview report' : entry.mode === 'apply' ? 'Apply report' : 'Report only', tone: 'none' };
  }
  if (entry.status === 'no-changes') return { label: 'No changes', tone: 'none' };
  if (entry.status === 'failed' || entry.status === 'error') return { label: 'Failed', tone: 'failed' };
  return homeRunStatus(entry);
}

function historyName(path) {
  return String(path ?? '').split(/[\\/]/).at(-1);
}

function historyDate(timestamp) {
  return Number.isFinite(Date.parse(timestamp)) ? formatDate(timestamp) : 'Date unavailable';
}

const discordExportStatuses = new Map();

function discordArchiveSize(bytes) {
  const exact = new Intl.NumberFormat().format(bytes) + ' bytes';
  if (bytes < 1000) return exact;
  const unit = bytes < 1_000_000 ? 'KB' : 'MB';
  const divisor = unit === 'KB' ? 1000 : 1_000_000;
  const size = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(Math.floor(bytes / divisor * 100) / 100);
  return `${size} ${unit} (${exact})`;
}

function updateDiscordExportStatus(path, status) {
  if (status) discordExportStatuses.set(path, status);
  else discordExportStatuses.delete(path);
  for (const button of document.querySelectorAll('[data-export-discord]')) {
    if (button.dataset.exportDiscord === path) button.disabled = Boolean(status?.pending);
  }
  for (const output of document.querySelectorAll('[data-discord-export-status]')) {
    if (output.dataset.discordExportStatus === path) output.textContent = status?.message ?? '';
  }
}

function historyReportActions(path, { discord = false } = {}) {
  if (!/\.csv$/i.test(path ?? '')) return '';
  return `<button type="button" class="button secondary" data-export-report="${escapeHtml(path)}">Export CSV</button>
    ${discord ? `<button type="button" class="button secondary" data-export-discord="${escapeHtml(path)}" title="Save a ZIP copy with local file paths removed" ${discordExportStatuses.get(path)?.pending ? 'disabled' : ''}>EXPORT FOR DISCORD</button>` : ''}
    <button type="button" class="button secondary" data-reveal-report="${escapeHtml(path)}">Open File Location</button>`;
}

function bindReportActions(container, onError) {
  container.querySelectorAll('[data-export-report]').forEach(button => button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      if (await window.cfbToolkit.exportReport(button.dataset.exportReport)) toast('CSV report exported.');
    } catch (error) {
      onError(readableError(error));
    } finally {
      button.disabled = false;
    }
  }));
  container.querySelectorAll('[data-export-discord]').forEach(button => button.addEventListener('click', async () => {
    const path = button.dataset.exportDiscord;
    const prior = discordExportStatuses.get(path);
    updateDiscordExportStatus(path, { pending: true, message: 'Preparing the Discord export…' });
    try {
      const result = await window.cfbToolkit.exportDiscordReport(path);
      if (!result) {
        updateDiscordExportStatus(path, prior);
        return;
      }
      const fileSizes = result.files.map(({ name, bytes }) => `${name} · ${discordArchiveSize(bytes)}`);
      const label = result.files.length === 1 ? 'ZIP saved.' : `${result.files.length} ZIP parts saved.`;
      updateDiscordExportStatus(path, { message: `${label} ${fileSizes.join(' · ')}` });
      toast(label);
    } catch (error) {
      const message = readableError(error).message;
      updateDiscordExportStatus(path, { message });
      onError({ message });
    }
  }));
  container.querySelectorAll('[data-reveal-report]').forEach(button => button.addEventListener('click', () => {
    window.cfbToolkit.revealReport(button.dataset.revealReport).catch(error => onError(readableError(error)));
  }));
}

function historyCard(entry) {
  const status = historyEntryStatus(entry);
  const saveName = historyName(entry.inputPath) || 'Save not recorded';
  const date = historyDate(entry.timestamp);
  const version = entry.appVersion ?? entry.toolVersion;
  const reportName = entry.reportName || historyName(entry.reportPath);
  const backup = entry.backupPath
    ? `<dt>Backup file</dt><dd>${escapeHtml(entry.backupPath)}</dd>`
    : entry.mode === 'apply' && !entry.standaloneReport
      ? `<dt>Backup</dt><dd>${entry.status === 'no-changes' ? 'Unnecessary because the save was unchanged' : 'No backup recorded'}</dd>` : '';
  const report = entry.reportPath
    ? `<dt>Report file</dt><dd>${escapeHtml(entry.reportPath)}</dd>` : '';
  return `<article class="history-entry" data-history-key="${escapeHtml(entry.key)}">
    <header class="history-entry-header">
      <div><h2>${escapeHtml(entry.toolName || 'Unknown tool')}</h2>
        <p title="${escapeHtml(entry.inputPath ?? '')}">${escapeHtml(saveName)}</p></div>
      <div class="history-entry-meta"><time datetime="${escapeHtml(entry.timestamp ?? '')}">${escapeHtml(date)}</time>
        <span class="history-entry-status" data-history-tone="${status.tone}">${escapeHtml(status.label)}</span></div>
    </header>
    ${entry.standaloneReport ? `<p class="history-report-name">${escapeHtml(reportName)}</p>` : ''}
    <div class="history-entry-actions">
      ${entry.reviewAvailable ? `<button type="button" class="button secondary" data-history-id="${escapeHtml(entry.id)}">View Saved Review</button>` : ''}
      ${historyReportActions(entry.reportPath, { discord: true })}
    </div>
    ${/\.csv$/i.test(entry.reportPath ?? '') ? `<output class="history-discord-status" data-discord-export-status="${escapeHtml(entry.reportPath)}" aria-live="polite">${escapeHtml(discordExportStatuses.get(entry.reportPath)?.message ?? '')}</output>` : ''}
    <details class="tactile-disclosure history-entry-details">
      <summary>${entry.standaloneReport ? 'Report Details' : backup ? 'Run &amp; Backup Details' : 'Run Details'}</summary>
      <div class="history-detail-body">
        ${entry.summary?.length ? summaryMetrics({ summary: entry.summary.map(item => ({ ...item, value: displayRatingSummary(item) })) }) : ''}
        <dl>
          ${entry.inputPath ? `<dt>Save file</dt><dd>${escapeHtml(entry.inputPath)}</dd>` : ''}
          ${!entry.standaloneReport ? `<dt>Operation</dt><dd>${entry.mode === 'apply' ? 'Apply' : 'Preview'}</dd>` : ''}
          ${version ? `<dt>App version</dt><dd>${escapeHtml(version)}</dd>` : ''}
          ${backup}${report}
        </dl>
        ${!entry.standaloneReport && !entry.reviewAvailable && !(entry.mode === 'apply' && ['nil-toggle','equipment-reset'].includes(entry.toolId)) ? '<p class="muted">A saved review is unavailable for this run.</p>' : ''}
      </div>
    </details>
  </article>`;
}

async function loadHistoryReports(activeSave, onReports, onError) {
  const request = ++historyRequest;
  const current = () => state.page === 'history' && state.activeSave === activeSave && request === historyRequest;
  try {
    const reports = await window.cfbToolkit.listReports();
    if (current()) onReports(reports);
  } catch (error) {
    if (current()) onError(error);
  }
}

function historyPage() {
  const activeSave = state.activeSave;
  const dynastyId = state.activeSave?.dynastyId;
  const canScope = ToolkitDynastyIdentity.validDynastyId(dynastyId);
  if (canScope && historyFilters.dynastyId !== dynastyId) {
    Object.assign(historyFilters, { dynastyId, scope: 'dynasty', page: 0 });
  }
  let scope = canScope ? historyFilters.scope : 'all';
  let page = historyFilters.page;
  const reveal = historyFilters.reveal;
  const returnReview = historyFilters.returnReview;
  delete historyFilters.returnReview;
  if (reveal) {
    delete historyFilters.reveal;
    Object.assign(historyFilters, { query: '', tool: '', mode: '' });
    if (!ToolkitDynastyIdentity.historyForSave(state.history, activeSave).some(entry => entry.id === reveal)) scope = 'all';
  }

  content.innerHTML = `<div class="tool-header"><div><h1>History</h1><p>Reopen saved reviews, export reports, and find backups.</p></div></div>
    <div class="view-toggle history-dynasty-scope" role="group" aria-label="History scope">
      <button type="button" id="history-this-dynasty" ${canScope ? '' : 'disabled'}>THIS DYNASTY</button>
      <button type="button" id="history-all-dynasties">ALL DYNASTIES</button>
    </div>
    ${canScope ? '' : '<p class="muted history-scope-note">Choose a dynasty save to filter by dynasty.</p>'}
    <div class="help-search-controls history-filter-controls">
      <label>Search<input class="input" id="history-search" type="search" placeholder="Tool, save, status, or date"></label>
      <label>Tool<select class="input" id="history-tool"></select></label>
      <label>Operation<select class="input" id="history-mode">
        <option value="">All Operations</option><option value="preview">Preview</option><option value="apply">Apply</option>
        <option value="report">Reports Without a Saved Run</option>
      </select></label>
    </div>
    <div id="history-reports-status" class="history-reports-status" role="status"></div>
    <section class="history-list" id="history-list" aria-label="Runs and reports"></section>
    <div class="actions library-pagination history-pagination" hidden>
      <button type="button" class="button secondary" id="history-prev">Previous</button>
      <span id="history-count" role="status"></span>
      <button type="button" class="button secondary" id="history-next">Next</button>
    </div>`;
  const search = content.querySelector('#history-search');
  const tool = content.querySelector('#history-tool');
  const mode = content.querySelector('#history-mode');
  const list = content.querySelector('#history-list');
  const readStatus = content.querySelector('#history-reports-status');
  const scopeDynasty = content.querySelector('#history-this-dynasty');
  const scopeAll = content.querySelector('#history-all-dynasties');
  const prev = content.querySelector('#history-prev');
  const next = content.querySelector('#history-next');
  const pagination = prev.parentElement;
  const pageSize = 20;
  search.value = historyFilters.query;
  mode.value = historyFilters.mode;
  let entries = [];
  const locate = reveal || returnReview;
  let locateKey = locate ? `run:${locate}` : null;

  function draw() {
    const query = search.value.trim().toLowerCase();
    const scoped = scope === 'dynasty' ? ToolkitDynastyIdentity.historyForSave(entries, activeSave) : entries;
    const rows = scoped.filter(entry => {
      if (tool.value && (entry.toolId ?? 'unknown') !== tool.value) return false;
      if (mode.value && (mode.value === 'report' ? !entry.standaloneReport : mode.value !== entry.mode)) return false;
      if (!query) return true;
      const labels = [entry.toolName, entry.inputPath, entry.reportName, entry.timestamp,
        historyDate(entry.timestamp), historyEntryStatus(entry).label,
        ...((entry.summary ?? []).map(item => `${displayRatingSummary(item)} ${item.label}`))];
      return labels.some(label => String(label ?? '').toLowerCase().includes(query));
    });
    if (locateKey) {
      const index = rows.findIndex(entry => entry.key === locateKey);
      if (index >= 0) page = Math.floor(index / pageSize);
    }
    page = Math.min(Math.max(0, page), Math.max(0, Math.ceil(rows.length / pageSize) - 1));
    Object.assign(historyFilters, { page, query: search.value, tool: tool.value, mode: mode.value });
    if (canScope) historyFilters.scope = scope;

    const constrained = Boolean(query || mode.value || tool.value);
    const otherDynasties = scope === 'dynasty' && entries.length > 0 && !scoped.length;
    const emptyTitle = constrained ? 'No matching runs or reports' : otherDynasties ? 'No history for this dynasty' : 'No runs or reports yet';
    const [action, hint] = constrained ? ['Clear Filters', 'Try a different search, tool or run type.']
      : otherDynasties ? ['All Dynasties', 'Other dynasties have saved runs or reports.']
      : ['Browse Tools', 'Your previews, completed runs and reports will appear here.'];
    const markup = rows.length
      ? rows.slice(page * pageSize, (page + 1) * pageSize).map(historyCard).join('')
      : `<div class="card history-empty"><div><strong>${emptyTitle}</strong><p>${hint}</p></div>
        <button class="button secondary" type="button" data-history-recover>${action}</button></div>`;
    if (list.renderedMarkup !== markup) {
      const open = new Set([...list.querySelectorAll('details[open]')].map(details => details.closest('[data-history-key]').dataset.historyKey));
      const focused = list.contains(document.activeElement) ? document.activeElement : null;
      const focusKey = focused?.closest('[data-history-key]')?.dataset.historyKey;
      const focusAction = focused?.getAttributeNames().find(name => ['data-history-id', 'data-export-report', 'data-export-discord', 'data-reveal-report'].includes(name));
      list.innerHTML = markup;
      list.renderedMarkup = markup;
      list.querySelector('[data-history-recover]')?.addEventListener('click', () => {
        if (constrained) {
          search.value = tool.value = mode.value = '';
          page = 0;
          draw();
          search.focus();
        } else if (otherDynasties) {
          scopeAll.click();
          scopeAll.focus();
        } else navigate('tools');
      });
      bindHistory(list);
      bindReportActions(list, error => toast(error.message));
      for (const card of list.querySelectorAll('[data-history-key]')) {
        if (open.has(card.dataset.historyKey)) card.querySelector('details').open = true;
        if (card.dataset.historyKey === focusKey) card.querySelector(focusAction ? `[${focusAction}]` : 'summary')?.focus({ preventScroll: true });
      }
    }
    if (locateKey) {
      const card = [...list.querySelectorAll('[data-history-key]')].find(item => item.dataset.historyKey === locateKey);
      if (card) {
        if (reveal) card.querySelector('details').open = true;
        const action = card.querySelector(reveal ? 'summary' : '[data-history-id]');
        action?.focus({ preventScroll: true });
        card.scrollIntoView({ block: 'nearest' });
      }
      locateKey = null;
    }
    for (const [button, value] of [[scopeDynasty, 'dynasty'], [scopeAll, 'all']]) {
      const selected = scope === value;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
    const focusedPage = pagination.contains(document.activeElement) ? document.activeElement : null;
    pagination.hidden = rows.length <= pageSize;
    content.querySelector('#history-count').textContent = `${rows.length ? page * pageSize + 1 : 0}–${Math.min(rows.length, (page + 1) * pageSize)} of ${rows.length}`;
    prev.disabled = page === 0;
    next.disabled = (page + 1) * pageSize >= rows.length;
    if (focusedPage && (pagination.hidden || focusedPage.disabled)) {
      (pagination.hidden ? search : focusedPage === prev ? next : prev).focus({preventScroll:true});
    }
  }

  function updateEntries(reports) {
    entries = combinedHistory(state.history, reports);
    const choices = new Map(entries.map(entry => [entry.toolId ?? 'unknown', entry.toolName || 'Unknown tool']));
    tool.replaceChildren(new Option('All Tools', ''));
    const sorted = [...choices].sort((a, b) => a[1].localeCompare(b[1]));
    for (const [id, label] of sorted) tool.add(new Option(label, id));
    tool.value = choices.has(historyFilters.tool) ? historyFilters.tool : '';
    draw();
  }

  function readReports() {
    readStatus.textContent = 'Loading report files…';
    loadHistoryReports(activeSave, reports => {
      if (!list.isConnected) return;
      state.historyReports = reports;
      readStatus.replaceChildren();
      updateEntries(reports);
    }, error => {
      if (!list.isConnected) return;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'button secondary';
      retry.textContent = 'Try Again';
      retry.onclick = readReports;
      readStatus.replaceChildren(`Report files could not be listed. ${readableError(error).message} `, retry);
    });
  }

  const resetPage = () => { page = 0; draw(); };
  scopeDynasty.onclick = () => { scope = 'dynasty'; resetPage(); };
  scopeAll.onclick = () => { scope = 'all'; resetPage(); };
  search.oninput = tool.onchange = mode.onchange = resetPage;
  prev.onclick = () => { page--; draw(); };
  next.onclick = () => { page++; draw(); };
  updateEntries(state.historyReports ?? []);
  readReports();
}

function bindHistory(container = document) { container.querySelectorAll("[data-history-id]").forEach(button => button.addEventListener("click", () => openHistoryRun(button.dataset.historyId))); }
function bindCommon() { document.querySelector("#select-save")?.addEventListener("click", chooseActiveSave); document.querySelector("#open-season-lines")?.addEventListener("click", () => { state.page = "season-lines"; render(); loadSeasonLines(); }); document.querySelector("#home-team-select")?.addEventListener("change", event => { state.selectedHomeTeam = event.target.value; render(); }); document.querySelector("#theme-select")?.addEventListener("change", async event => { const theme = event.target.value; document.documentElement.dataset.theme = theme; await window.cfbToolkit.updateTheme(theme); state.bootstrap.settings.theme = theme; applyAccentColor(state.bootstrap.settings); toast(`${theme === "light" ? "Light" : "Dark"} mode enabled`); }); bindMultiSelectEnhancements(); bindTeamPickers(); bindTeamLogoFallbacks(); bindStandardPreviewStage(); bindHistory(); bindSettingsArtwork(); bindRatingsDisplay(); bindConfigurationWindows(); if (state.page === "home") ensureHomeLines(); bindAccentSettings(); content.querySelectorAll("[data-open-tool]").forEach(button => button.addEventListener("click", () => navigate(button.dataset.openTool))); content.querySelectorAll("[data-home-page]").forEach(button => button.addEventListener("click", () => { if (button.dataset.artworkTeam) state.selectedArtworkTeam = button.dataset.artworkTeam; navigate(button.dataset.homePage); })); }
function bindRun(toolId) { document.querySelector("#preview")?.addEventListener("click", () => runTool(toolId, "preview")); document.querySelector("#apply")?.addEventListener("click", () => runTool(toolId, "apply")); if (["team-boost","nil-toggle","player-dna","roster-generator","equipment-quickstart"].includes(toolId)) document.querySelectorAll(".standard-config-workspace input[id],.standard-config-workspace select[id]").forEach(input => input.addEventListener("change", () => { state.genericPreviews.delete(toolId); document.querySelector("#apply").disabled = true; })); }
function settingsPage() {
  const preferences = state.bootstrap.settings;
  const hasTeams = Boolean(state.homeContext?.teams?.length);
  const manageArtwork = hasTeams && ToolkitDynastyIdentity.validDynastyId(state.activeSave?.dynastyId);
  return `<div class="tool-header settings-page-header"><div><h1>Settings</h1><p>These preferences are saved on this computer.</p></div></div>
    <div class="settings-layout">
      <div class="settings-column">
      <section class="card settings-appearance">
        <h2>Appearance</h2>
        <div class="settings-display-fields">
          <div class="settings-field"><label for="theme-select">Theme</label>
            <select id="theme-select"><option value="light" ${preferences.theme === 'light' ? 'selected' : ''}>Light</option><option value="dark" ${preferences.theme === 'dark' ? 'selected' : ''}>Dark</option></select>
          </div>
          <div class="settings-field"><label for="text-size">Text Size</label>
            <select id="text-size"><option value="standard"${preferences.textSize === 'standard' ? ' selected' : ''}>Standard</option><option value="large"${preferences.textSize === 'large' ? ' selected' : ''}>Large</option><option value="extra"${preferences.textSize === 'extra' ? ' selected' : ''}>Extra Large</option></select>
          </div>
        </div>
        <div class="settings-color-field"><div>
          <label for="accent-color">Accent Color</label>
          <p>Color used for buttons and highlights.</p>
          </div>
          <label class="settings-team-accent">
            <input id="use-team-accent" type="checkbox"${preferences.useTeamAccent !== false ? ' checked' : ''}>
            <span>Use team primary color <small id="team-accent-status"></small></span>
          </label>
          <fieldset class="accent-settings" id="accent-manual" aria-label="Manual accent color">
            <input id="accent-color" type="color" value="${escapeHtml(preferences.accentColor ?? '#087a45')}" aria-label="Choose app accent color">
            <span id="accent-color-label">${escapeHtml(preferences.accentColor ?? 'Default green')}</span>
            <button type="button" class="button secondary" id="accent-reset">Default Green</button>
          </fieldset>
        </div>
        <div class="settings-color-field"><div>
          <label for="base-color">Main Color</label>
          <p>Tint for dark-mode backgrounds and panels.</p>
          </div><div class="accent-settings">
            <input id="base-color" type="color" value="${escapeHtml(preferences.baseColor ?? '#808080')}" aria-label="Choose main app color">
            <span id="base-color-label">${escapeHtml(preferences.baseColor ?? 'Neutral')}</span>
            <button type="button" class="button secondary" id="base-reset">Neutral</button>
          </div>
        </div>
      </section>
      ${ratingsDisplaySettings()}
      </div>
      <div class="settings-column">
      <section class="card settings-save-and-artwork">
        <h2>Save &amp; Team Artwork</h2>
        <div class="configuration-entry"><div>
          <strong>Active Save</strong>
          <p title="${escapeHtml(state.activeSave?.path || '')}">${escapeHtml(state.activeSave?.path ? reviewSaveName(state.activeSave.path) : 'No save selected')}</p>
        </div><button type="button" class="button secondary" id="select-save">Change Save</button></div>
        <div class="configuration-entry"><div>
          <strong>Team Artwork</strong>
          <p id="artwork-summary">${manageArtwork ? Object.keys(state.artwork).length + ' teams with custom artwork' : 'Open a dynasty save to manage artwork.'}</p>
        </div><button type="button" class="button secondary" id="configure-team-artwork" ${manageArtwork ? '' : 'disabled'}>Manage Artwork</button></div>
        ${state.homeContext?.legacyArtworkAvailable ? '<div class="configuration-entry"><div><strong>Previous Team Artwork</strong><p>Earlier artwork was shared across dynasties. Choose this dynasty to keep using it here.</p></div><button type="button" class="button secondary" id="import-legacy-artwork">Use for This Dynasty</button></div>' : ''}
        <p>Choose a save at launch. Custom artwork stays on this computer and follows renamed or copied dynasties.</p>
      </section>
      <section class="card settings-installed-mods"><h2>Equipment</h2>${installedSourceSummaryMarkup()}</section>
      ${window.toolkitUpdates?.settings() ?? ''}
      </div>
    </div>`;
}
function bindSettingsArtwork() {
  const launch=document.querySelector('#configure-team-artwork');
  if(launch&&launch.dataset.bound!=='true'){launch.dataset.bound='true';launch.addEventListener('click',openTeamArtworkEditor);}
  document.querySelector('#import-legacy-artwork')?.addEventListener('click',async()=>{
    const active=state.activeSave;
    try{await window.cfbToolkit.importLegacyTeamArtwork({dynastyId:active?.dynastyId});if(state.activeSave!==active)return;await refreshHomeContext();if(state.activeSave===active){render();toast('Previous artwork added to this dynasty.');}}
    catch(error){if(state.activeSave===active)toast(readableError(error).message);}
  });
  document.querySelector('#settings-artwork-search')?.addEventListener('input',event=>{const query=event.target.value.trim().toLowerCase();document.querySelectorAll('[data-artwork-team-choice]').forEach(button=>button.hidden=!button.dataset.artworkTeamChoice.toLowerCase().includes(query));});
  document.querySelectorAll('[data-artwork-team-choice]').forEach(button=>button.addEventListener('click',()=>{state.selectedArtworkTeam=button.dataset.artworkTeamChoice;refreshSettingsArtwork();}));
  document.querySelector('#settings-artwork-team')?.addEventListener('change',event=>{state.selectedArtworkTeam=event.target.value;refreshSettingsArtwork();});
  for(const button of document.querySelectorAll('[data-artwork-upload],[data-artwork-clear]'))button.addEventListener('click',async()=>{
    const active=state.activeSave,upload=Boolean(button.dataset.artworkUpload),kind=button.dataset.artworkUpload??button.dataset.artworkClear,teamName=document.getElementById('settings-artwork-team')?.value;
    button.disabled=true;
    try{
      const result=await window.cfbToolkit[upload?'chooseTeamArtwork':'clearTeamArtwork']({teamName,kind,dynastyId:active?.dynastyId});
      if(!result||state.activeSave!==active||result.dynastyId!==active.dynastyId)return;
      const key=teamName.trim().toLowerCase(),entry=state.artwork[key]??={};
      if(entry[kind]){URL.revokeObjectURL(entry[kind]);state.artworkUrls.delete(entry[kind]);delete entry[kind];}
      if(upload)entry[kind]=artworkObjectUrl(result.image);
      if(!Object.keys(entry).length)delete state.artwork[key];
      updateToolsArtwork();refreshSettingsArtwork();toast(upload?`${kind==='logo'?'Logo':'Header'} updated for ${teamName}`:`Default ${kind} restored for ${teamName}`);
    }catch(error){if(state.activeSave===active)showError(readableError(error));}
    finally{if(button.isConnected)button.disabled=false;}
  });
}

function render() {
  rememberMapperDraft();
  closeConfigurationDialogs();
  const focusedTool = state.bootstrap.registry.tools.find(tool => tool.id === state.page);
  ToolkitWorkspace.sync({ page: state.page, tool: focusedTool, navigate, save: state.activeSave });
  const directoryLoading = document.querySelector("[data-tools-loading]");
  directoryLoading.hidden = !state.saveLoading || state.page !== "tools";
  directoryLoading.innerHTML = directoryLoading.hidden ? "" : saveLoadingPage();
  document.getElementById('tool-directory').toggleAttribute('data-loading-save',!directoryLoading.hidden);
  if(state.saveLoading){content.innerHTML=directoryLoading.hidden?saveLoadingPage():"";return;}
  if (state.page === "tools") { content.replaceChildren(); return; }
  else if (state.page === "saved-review") { renderSavedReview(); return; }
  else if (state.page === "season-lines") { renderSeasonLines(); return; }
  else if (state.page === "history") { historyPage(); return; }
  else if (state.page === "help") { ToolkitHelp.render(content, { navigate, getPage: () => state.page }); return; }
  else if (state.page === "settings") content.innerHTML = settingsPage();
  else if (state.page === "about") content.innerHTML = `<div class="hero"><div class="eyebrow">About</div><h1>Ace&#39;s CFB Toolkit</h1><p class="muted">Version ${escapeHtml(state.bootstrap.app.version)} · Supported schemas ${escapeHtml(state.bootstrap.app.schemas.join(", "))}</p><p>Manage your dynasty with clear previews, detailed reports, and backups before changes are applied.</p><p>Ace&#39;s CFB Toolkit is open source. You are free to copy, modify, reuse, or incorporate its tools and code into your own projects.</p><p><a href="https://github.com/ArtVsTheWorld/Aces-CFB-Toolkit" target="_blank" rel="noopener noreferrer">View the source code on GitHub →</a></p></div>`;
  else { const tool = state.bootstrap.registry.tools.find(item => item.id === state.page); if (tool?.id === "equipment-quickstart" && tool.status === "available") { equipmentQuickstartPage(tool); return; } if (tool?.id === "equipment-mapper" && tool.status === "available") { equipmentMapperPage(tool); return; } if (tool?.id === "equipment-reset" && tool.status === "available") { equipmentResetPage(tool); return; } if (tool?.id === "real-players" && tool.status === "available") { realPlayersPage(tool); return; } if (tool?.id === "roster-generator" && tool.status === "available") { rosterGeneratorPage(tool); return; } if (tool?.id === "nil-toggle" && tool.status === "available") { nilTogglePage(tool); return; } if (tool?.id === "player-dna" && tool.status === "available") { playerDnaPage(tool); return; } if (tool?.id === "team-boost" && tool.status === "available") { teamBoostPage(tool); return; } if (tool?.id === "jersey-renumber" && tool.status === "available") { jerseyPage(tool); return; } if (["freshman-equipment", "equipment-patcher"].includes(tool?.id) && tool.status === "available") { equipmentPage(tool); return; } if (tool?.id === "automatic-force-win" && tool.status === "available") { forceWinPage(tool); return; } if (tool?.id === "dealbreaker-fixer" && tool.status === "available") { dealbreakerPage(tool); return; } if (tool?.id === "commentary-id" && tool.status === "available") content.innerHTML = state.commentaryReview ? commentaryReviewPage(tool) : commentaryConfigPage(tool); else content.innerHTML = tool?.id === "long-snap" && tool.status === "available" ? longSnapPage(tool) : plannedTool(tool); }
  bindCommon(); if (state.page === "long-snap") bindRun("long-snap"); if (state.page === "commentary-id") { if (state.commentaryReview) { bindCommentaryReview(); bindCommentaryReviewFilters(); if (state.commentaryReview.autoSkipped) { showStandardPreviewStage(true); if (state.commentaryReview.lastResult) { renderResult(document.querySelector("#run-output"), state.commentaryReview.lastResult); document.querySelector("#commentary-apply").disabled = state.commentaryReview.lastResult.mode !== "preview" || state.commentaryReview.lastResult.summary?.find(item => item.label === "Players changed")?.value === 0; } } } else bindCommentaryConfig(); }
}

bindSaveSettingsFreshness();
document.querySelector("#change-save").addEventListener("click", chooseActiveSave);
window.cfbToolkit.bootstrap().then(async snapshot => { state.bootstrap = snapshot;
  if (snapshot.app.name === "Ace's CFB Toolkit Focused Preview") {
    document.title = snapshot.app.name;
    document.querySelector('#release-channel').textContent = 'Focused Preview';
  }
  document.documentElement.dataset.theme = snapshot.settings.theme === "dark" ? "dark" : "light"; applyAccentColor(snapshot.settings); document.querySelectorAll("#app-version,#topbar-app-version").forEach(label => label.textContent = `v${snapshot.app.version}`); state.activeSave = snapshot.activeSave; seedToolLastUsed(); await refreshHistory(); buildNavigation(); updateActiveSave(); render(); }).catch(error => showError(readableError(error))).finally(() => document.querySelector("#startup-screen")?.remove());

window.cfbToolkit.onDynastyProfilesChanged?.(async()=>{
  const active=state.activeSave,page=state.page;
  await refreshHistory().catch(()=>{});
  if(state.saveLoading||state.activeSave!==active)return;
  if(page==='history'&&state.page===page)historyPage();
  if(page==='tools'&&state.page===page&&!document.querySelector('dialog[open]')){
    await refreshHomeContext({when:()=>!state.saveLoading&&state.page===page&&!document.querySelector('dialog[open]')});
    if(!state.saveLoading&&state.activeSave===active&&state.page===page&&!document.querySelector('dialog[open]'))render();
  }
});
