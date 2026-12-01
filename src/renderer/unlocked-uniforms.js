const uniformPositionGroups = ["QB", "HB", "FB", "WR", "TE", "OL", "EDGE", "DT", "LB", "CB", "FS", "SS", "K/P"];
function uniformCapDefaults(kind, prepared = {}) {
  return prepared[kind === "lower" ? "defaultLowerJerseyCaps" : "defaultCutoffPantsCaps"] ?? Object.fromEntries(uniformPositionGroups.map(group => [group, kind === "lower" ? ["OL", "DT"].includes(group) ? 0 : 100 : ({QB:0,HB:5,FB:0,WR:10,TE:5,OL:0,EDGE:5,DT:0,LB:5,CB:10,FS:10,SS:10,'K/P':20})[group]]));
}
function uniformCapMarkup(prepared) {
  return ["lower", "cutoff"].map(kind => `<div id="${kind}-uniform-settings"><p class="notice">${kind === "lower" ? "Jersey Rolled Low Tucked Undershirt → Jersey Rolled Lowest. Rolled Jersey Low → Jersey Rolled Lowest Untucked." : "Both cutoff styles remove knee braces and towels. Equipment Additions keeps the existing jersey, undershirt and leg layers. With Unlocked alone, cutoff pants need a compatible jersey and undershirt."}</p><h3 id="${kind}-uniform-cap-title">Position Frequencies</h3><p class="muted" data-help-for="${kind}-uniform-cap-title">Each percentage is both a chance per eligible player and a maximum population share. Fill to Frequency skips the roll. Existing ${kind === "lower" ? "lowest-rolled jerseys" : "cutoff pants"} count first and are not removed when already above the cap. 0% prevents new capped additions. Groups are independent; they do not total 100%. ${kind === "cutoff" ? "Fractional cutoff slots are shared across teams so each position group stays near its target." : "Small populations round down to whole players. Each team has its own limit."}</p><div class="probability-grid three">${Object.entries(uniformCapDefaults(kind, prepared)).map(([group, value]) => percentageControl(`${kind}-uniform-cap-${group.replace("/", "-")}`, group, value)).join("")}</div>${kind === "cutoff" ? `<div data-cutoff-mid-length-control hidden>${percentageControl("cutoff-mid-length-percent", "Mid Length Share (%)", prepared?.defaultCutoffMidLengthPercent ?? 75)}<p class="muted">Share of new cutoffs for QB, HB, WR, TE, LB, CB, FS and SS that use Mid Length. Both styles count toward the same frequency.</p></div><label class="toggle-card" data-cutoff-fit-control><input id="cutoff-adjust-outfit" type="checkbox" checked><span><strong>Adjust Outfit for Cutoff Pants</strong><small>With Unlocked alone, add a compatible jersey or undershirt if needed. Turn off to skip those outfits.</small></span></label><label class="toggle-card"><input id="cutoff-replace-standard" type="checkbox"><span><strong>Also Replace All Below-Knee Pants</strong><small>Changes qualifying below-knee pants in your player selection to cutoff pants, even if this goes over the frequency limit. Off by default. These replacements count toward the cap before any Above-Knee Pants additions.</small></span></label><p class="muted" data-help-for="cutoff-replace-standard">When Above-Knee Pants is also enabled, this pass uses the pants each player started with. Below-knee pants only become cutoff pants when the checkbox above is selected.</p>` : ""}</div>`).join("");
}
function uniformCapOptions(kind, root = document) {
  return Object.fromEntries(uniformPositionGroups.map(group => [group, configurationNumber(root, `${kind}-uniform-cap-${group.replace("/", "-")}`)]));
}
function uniformCapSummary(kind, root = document) {
  const caps = uniformCapOptions(kind, root), allowed = Object.entries(caps).filter(([, value]) => value > 0);
  return (kind === "cutoff" ? "Across teams · " : "Per team · ") + (allowed.length ? allowed.map(([group, value]) => `${group} ${value}%`).join(" · ") : "All positions disabled") + (kind === "cutoff" && configurationRead(root, "cutoff-replace-standard")?.checked ? " · Replace Below-Knee Pants" : "") + (kind === "cutoff" && !document.getElementById("patcher-uses-ace")?.checked && configurationRead(root, "cutoff-adjust-outfit")?.checked ? " · Adjust Outfit On" : "");
}
function bindUniformPassWindows() {
  for (const kind of ["lower", "cutoff"]) {
    const toggle = `fix-unlocked-${kind === "lower" ? "lower-jersey" : "cutoff-pants"}`;
    condenseConfiguration(document.getElementById(`${kind}-uniform-settings`), {
      title: kind === "lower" ? "Lower Rolled Jersey Frequency" : "Cutoff Pants Settings",
      description: kind === "cutoff" ? "Set how often each position group wears cutoffs. Teams share the available slots. Players who already wear either style count toward the total. Requires CFB27 Unlocked v0.99+ by Orckestra." : "Set how often each team's position groups wear lowest-rolled jerseys. Players who already wear the style count toward the limit. Requires CFB27 Unlocked v0.99+ by Orckestra.",
      dependencies: [toggle], enabled: () => document.getElementById(toggle).checked,
      summary: root => uniformCapSummary(kind, root)
    });
  }
}
function uniformPopulationMarkup(details) {
  if (!details?.uniformPopulation?.length || !details.lowerRolledJerseyFix && !details.cutoffPantsFix) return "";
  return `<details class="helmet-population-audit"><summary>Uniform Style Frequencies — Before / Limit / After</summary><p>Cutoff slots are shared across teams by position group. Lowest Jersey limits apply per team. Both include protected players. Protected players count toward the total. Existing styles are not removed to meet a lower limit. Below-Knee Pants replacement, when selected, intentionally overrides the cutoff cap.</p><div class="table-scroll"><table><thead><tr><th>Population</th><th>Players</th>${details.lowerRolledJerseyFix ? "<th>Lowest Jersey: Before / Limit / After</th>" : ""}${details.cutoffPantsFix ? "<th>Cutoff Pants: Before / Limit / After</th><th>Below-Knee Replacements</th>" : ""}${details.cutoffPantsFix && !details.usingAceEquipmentMod ? '<th>Outfits Skipped for Fit</th>' : ''}</tr></thead><tbody>${details.uniformPopulation.map(row => `<tr><td>${row.team ? `${escapeHtml(row.team)} · ` : ""}${escapeHtml(row.group)} · ${escapeHtml(row.cohort.toUpperCase())}</td><td>${row.total}</td>${details.lowerRolledJerseyFix ? `<td>${row.existingLower} / ${row.lowerTarget} (${row.lowerCap}%) / ${row.lowerAfter}</td>` : ""}${details.cutoffPantsFix ? `<td>${row.existingCutoff} / ${row.cutoffTarget} (${row.cutoffCap}%) / ${row.cutoffAfter}</td><td>${row.standardReplacements}</td>` : ""}${details.cutoffPantsFix && !details.usingAceEquipmentMod ? `<td>${row.incompatible ?? 0}</td>` : ''}</tr>`).join("")}</tbody></table></div></details>`;
}

function quickstartCutoffPopulationMarkup(audit) {
  if (!audit?.outfits) return '';
  const cell = cut => `<td>${cut.before} → ${cut.after} (${new Intl.NumberFormat(undefined,{style:'percent',maximumFractionDigits:1}).format(cut.finalShare)})</td><td>${cut.gained}</td>`;
  const row = (name, counts, target) => `<tr><th scope="row">${escapeHtml(name)}</th><td>${counts.outfits}</td>${cell(counts.regular)}${cell(counts.midLength)}<td>${target == null ? '—' : target + '%'}</td></tr>`;
  const note = audit.midLengthTarget == null ? '' :
    `<p>Mid-length target for eligible new cutoff assignments is ${audit.midLengthTarget}%.</p>`;
  return `<details class="helmet-population-audit quickstart-cutoff-audit"><summary>CUTOFF PANTS RESULTS</summary>${note}<div class="table-scroll"><table>
    <thead><tr><th scope="col">Position</th><th scope="col">Outfits</th><th scope="col">Regular Before → After</th><th scope="col">Gained Regular</th><th scope="col">Mid-Length Before → After</th><th scope="col">Gained Mid-Length</th><th scope="col">Cutoff Target</th></tr></thead>
    <tbody>${row('All selected players',audit,null)}${audit.positions.map(counts=>row(counts.position,counts,audit.targets?.[counts.position])).join('')}</tbody>
    </table></div></details>`;
}
