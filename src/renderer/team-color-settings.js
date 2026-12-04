// One row renderer and the existing whole-number balancing controls serve both
// distributions. Accessory and tape values remain independent configurations.
function cleatColorControlsMarkup(prepared) {
  const choices=prepared.cleatColorOverrides??[];
  return `<div id="cleat-color-settings"><label for="cleat-color-mode"><strong>Cleat Color Behavior</strong></label><select id="cleat-color-mode"><option value="leave">Leave Cleats Untouched</option><option value="override">Apply Cleat Color Overrides</option></select><p class="muted">Requires CFB27 Unlocked. Choose one color for both feet. Cleat styles stay the same.</p><div id="cleat-color-overrides" hidden><div class="notice" data-cleat-color-warning role="note">Applying a cleat color override replaces existing spats on both feet. Teams set to No Change receive no cleat override.</div><label for="cleat-team-search">Find a Team</label><input class="input" type="search" id="cleat-team-search" placeholder="Find a team"><div class="cleat-team-list">${prepared.teams.map((team,index)=>{
    const name=team.name.toLowerCase(),selected=prepared.cleatColorDefaults?.[name]??'unchanged';
    return `<div class="cleat-team-row" data-cleat-team-row="${escapeHtml(name)}"><div class="tape-team-name"><img data-team-logo src="${forceLogoUrl(team.name)}" alt=""><strong>${escapeHtml(team.name)}</strong></div><select id="cleat-team-color-${index}" data-cleat-team="${escapeHtml(name)}" aria-label="Cleat color for ${escapeHtml(team.name)}">${[{value:'unchanged',label:'No Change'},...choices].map(item=>`<option value="${escapeHtml(item.value)}" ${item.value===selected?'selected':''}>${escapeHtml(item.label)}</option>`).join('')}</select></div>`;
  }).join('')}</div><p class="muted" id="cleat-team-empty" hidden>No teams match your search.</p></div></div>`;
}
function teamCleatColorOptions(){return Object.fromEntries([...content.querySelectorAll('[data-cleat-team]')].map(input=>[input.dataset.cleatTeam,input.value]));}
function syncTeamCleatColors(root){const mode=configurationRead(root,'cleat-color-mode'),rows=configurationRead(root,'cleat-color-overrides');if(mode&&rows)rows.hidden=mode.value!=='override';}
function filterTeamCleatRows(root,value){const query=value.trim().toLowerCase(),rows=[...root.querySelectorAll('[data-cleat-team-row]')];rows.forEach(row=>row.hidden=!row.dataset.cleatTeamRow.includes(query));const empty=configurationRead(root,'cleat-team-empty');if(empty)empty.hidden=rows.some(row=>!row.hidden);}
function teamCleatColorReviewRows(){
  if(document.getElementById('cleat-color-mode')?.value!=='override')return [['Cleat Colors','Leave Cleats Untouched']];
  const groups=new Map();for(const select of content.querySelectorAll('[data-cleat-team]')){const label=select.selectedOptions[0]?.textContent??'No Change';if(!groups.has(label))groups.set(label,[]);groups.get(label).push(select.closest('[data-cleat-team-row]').querySelector('strong').textContent);}
  return [...groups].map(([label,teams])=>['Cleat Colors — '+label,teams.join(', ')]);
}
const TEAM_MIX_COLORS = [["white", "White"], ["black", "Black"], ["primary", "Team Primary"], ["secondary", "Team Secondary"]];
const TEAM_ACCESSORY_PRESETS = {
  "primary-first": {white:0,black:0,primary:65,secondary:35},
  "secondary-first": {white:0,black:0,primary:35,secondary:65},
};

function accessoryTeamPresetMarkup(teams) {
  if (!teams.length) return '<p class="muted">No teams are available.</p>';
  return `<div class="accessory-team-toolbar">
    <label>Team<select data-accessory-team-picker>
      ${teams.length > 1 ? '<option value="*" data-all-accessory-teams>All Teams</option>' : ''}
      ${teams.map((team,index) => `<option value="${escapeHtml(team.name.toLowerCase())}"${index === 0 ? ' selected' : ''}>${escapeHtml(team.name)}</option>`).join("")}</select></label>
    <label>Preset<select data-accessory-team-preset><option value="team-default">Team Default</option><option value="primary-first">Primary First</option><option value="secondary-first">Secondary First</option></select></label>
    <button type="button" class="button secondary" data-apply-accessory-preset>Apply to Team</button>
  </div>
  <p class="muted" data-accessory-team-scope hidden>Select a single team to view or edit its mix.</p>
  <div class="accessory-effective-mix" data-accessory-effective hidden>
    <strong>Effective Mix</strong><div class="accessory-effective-colors" aria-live="polite" aria-atomic="true">${TEAM_MIX_COLORS.map(([color,label]) => `<span><i class="tape-color-swatch" data-effective-swatch="${color}" aria-hidden="true"></i>${label.replace("Team ", "")} <strong data-effective-percent="${color}">—</strong></span>`).join("")}</div>
  </div>`;
}

function teamColorDistributionMarkup(prepared, kind) {
  const tape = kind === "tape", prefix = tape ? "tape-team" : "accessory-team", title = tape ? "Tape Color" : "Accessory Color";
  const rows = prepared.teams.map((team, index) => {
    const name = team.name.toLowerCase(), defaults = (tape ? prepared.tapeColorDefaults : prepared.accessoryColorDefaults)?.[name] ?? { white: 95, black: 5, primary: 0, secondary: 0 };
    const palette = prepared.teamColors?.[name], slots = prepared.teamColorSlots?.[name];
    const fallback = palette?.source === 'save-fallback' ? '<small class="muted">Home jersey unverified</small>' : '';
    const dataset = tape ? `data-tape-team-row="${escapeHtml(name)}"` :
      `data-accessory-team-row="${escapeHtml(name)}" data-neutral-white="${escapeHtml(slots?.white ?? 'white')}" data-neutral-black="${escapeHtml(slots?.black ?? 'black')}" ${index ? 'hidden' : ''}`;
    return `<div class="tape-team-row" ${dataset}><div class="tape-team-name"><img data-team-logo src="${forceLogoUrl(team.name)}" alt=""><div><strong>${escapeHtml(team.name)}</strong>${fallback}</div></div>${TEAM_MIX_COLORS.map(([color, label]) => {
      const hex = color === "white" ? "#ffffff" : color === "black" ? "#000000" : palette?.[color];
      const swatch = hex ? `<svg class="tape-color-swatch" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5" fill="${hex}"/></svg>` : "";
      return `<div class="tape-weight"><label for="${prefix}-color-${index}-${color}" title="${escapeHtml(label + (hex ? ': ' + hex : ''))}">${swatch}${label.replace("Team ", "")}</label><div class="input-suffix"><input class="input" id="${prefix}-color-${index}-${color}" ${tape ? `data-tape-team="${escapeHtml(name)}" data-tape-color="${color}"` : `data-accessory-team="${escapeHtml(name)}" data-accessory-team-color="${color}"`} type="number" min="0" max="100" step="1" value="${defaults[color]}" aria-label="${escapeHtml(label)} ${title.toLowerCase()} percentage for ${escapeHtml(team.name)}"><span>%</span></div></div>`;
    }).join("")}<div class="tape-total"><span ${tape ? "data-tape-total" : "data-accessory-team-total"}>Total: 100%</span><button class="button secondary" type="button" ${tape ? "data-balance-tape" : "data-balance-accessory-team"}>Balance to 100%</button></div></div>`;
  }).join("");
  return `<details class="tape-team-settings${tape ? '' : ' accessory-team-settings'}" id="${tape ? 'tape-distribution-settings' : 'accessory-team-distribution-settings'}" ${tape ? "" : "hidden"}><summary><strong>${tape ? "Tape Color by Team" : "Team Accessory Color Distributions"}</strong></summary>
    ${tape ? '' : '<h3 class="accessory-team-heading">Team Accessory Color Distributions</h3>'}
    <p class="muted">${tape ? "Tape rolls separately in this mode. Defaults use a matching team slot when its jersey color is near white or black." : "Apply a preset, then edit any percentage."}</p>
    ${tape ? '<input class="input" id="tape-team-search" type="search" placeholder="Find a team" aria-label="Find a team for Tape Color">' : accessoryTeamPresetMarkup(prepared.teams)}
    <div class="tape-team-list${tape ? '' : ' accessory-team-editor'}">${rows}</div>
    ${tape ? '<p class="muted" id="tape-team-empty" hidden>No teams match your search.</p>' : ''}</details>`;
}

function effectiveAccessoryTeamMix(values, {neutralWhite = "white", neutralBlack = "black"} = {}) {
  const mix = {...values};
  for (const [color, slot] of [["white", neutralWhite], ["black", neutralBlack]]) {
    if (slot === color) continue;
    mix[slot] += mix[color];
    mix[color] = 0;
  }
  return mix;
}

function syncAccessoryTeamEditor(root) {
  const picker = root.querySelector("[data-accessory-team-picker]");
  if (!picker) return;
  const rows = [...root.querySelectorAll("[data-accessory-team-row]")];
  const allTeams = picker.selectedOptions[0]?.hasAttribute("data-all-accessory-teams");
  const row = allTeams ? null : rows.find(item => item.dataset.accessoryTeamRow === picker.value);
  const apply = root.querySelector("[data-apply-accessory-preset]");
  const label = allTeams ? "Apply to All Teams" : "Apply to Team";
  if (apply.textContent !== label) apply.textContent = label;
  root.querySelector("[data-accessory-team-scope]").hidden = !allTeams;
  for (const item of rows) {
    const hidden = item !== row;
    if (item.hidden !== hidden) item.hidden = hidden;
  }
  const output = root.querySelector("[data-accessory-effective]");
  output.hidden = !row;
  if (!row) return;
  const inputs = [...row.querySelectorAll("[data-accessory-team-color]")];
  const valid = inputs.every(input => input.getAttribute("aria-invalid") !== "true");
  const mix = effectiveAccessoryTeamMix(Object.fromEntries(inputs.map(input => [input.dataset.accessoryTeamColor, Number(input.value)])), row.dataset);
  for (const input of inputs) {
    const color = input.dataset.accessoryTeamColor;
    const hex = input.closest(".tape-weight").querySelector("circle")?.getAttribute("fill");
    const chip = output.querySelector(`[data-effective-swatch="${color}"]`);
    if (chip.dataset.hex !== (hex ?? "")) {
      chip.dataset.hex = hex ?? "";
      chip.style.backgroundColor = hex ?? "";
    }
    const percent = output.querySelector(`[data-effective-percent="${color}"]`);
    const value = valid ? `${mix[color]}%` : "—";
    if (percent.textContent !== value) percent.textContent = value;
  }
}

function bindAccessoryTeamPresets(draft) {
  const picker = draft.querySelector("[data-accessory-team-picker]");
  const presets = draft.querySelector("[data-accessory-team-preset]");
  if (!picker || !presets) return;
  draft.querySelector("[data-apply-accessory-preset]").addEventListener("click", () => {
    const allTeams = picker.selectedOptions[0]?.hasAttribute("data-all-accessory-teams");
    const preset = TEAM_ACCESSORY_PRESETS[presets.value];
    let changed;
    for (const row of draft.querySelectorAll("[data-accessory-team-row]")) {
      if (!allTeams && row.dataset.accessoryTeamRow !== picker.value) continue;
      for (const input of row.querySelectorAll("[data-accessory-team-color]")) {
        const value = preset ? String(preset[input.dataset.accessoryTeamColor]) : input.defaultValue;
        if (input.value === value) continue;
        input.value = value;
        changed ??= input;
      }
    }
    changed?.dispatchEvent(new Event("change", {bubbles:true}));
  });
}
function teamAccessoryOptions() {
  const teams = {};
  for (const input of document.querySelectorAll("[data-accessory-team][data-accessory-team-color]")) (teams[input.dataset.accessoryTeam] ??= {})[input.dataset.accessoryTeamColor] = input.value.trim() === "" ? NaN : Number(input.value);
  return teams;
}
function bindAccessoryTeamColors(toolId, prepared) {
  for (const row of document.querySelectorAll("[data-accessory-team-row]")) {
    row.querySelectorAll("[data-accessory-team-color]").forEach(input => { for (const event of ["input", "change"]) input.addEventListener(event, () => { syncTeamTapeWeights(row); invalidateEquipment(toolId); if (prepared) updateEquipmentReview(toolId, prepared); }); });
    row.querySelector("[data-balance-accessory-team]").addEventListener("click", () => balanceTeamTapeWeights(row));
  }
}
function teamColorMixReviewRows(kind) {
  const tape = kind === "tape", mixes = new Map();
  for (const row of document.querySelectorAll(tape ? "[data-tape-team-row]" : "[data-accessory-team-row]")) {
    const mix = [...row.querySelectorAll(tape ? "[data-tape-color]" : "[data-accessory-team-color]")].map(input => `${tape ? input.dataset.tapeColor : input.dataset.accessoryTeamColor}: ${input.value}%`).join(" / ");
    if (!mixes.has(mix)) mixes.set(mix, []); mixes.get(mix).push(row.querySelector(".tape-team-name strong").textContent);
  }
  return [...mixes].map(([mix, teams]) => [(tape ? "Tape Color — " : "Accessory Color — ") + mix, teams.join(", ")]);
}
