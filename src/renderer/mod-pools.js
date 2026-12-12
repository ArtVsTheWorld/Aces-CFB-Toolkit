function modPoolName(origin) { return { vanilla: "Base Game Equipment", unlocked: "CFB27 Unlocked", raw: "RAW Accessories", eljax: "GameDay Gear", ace: "Ace’s Equipment Additions", specter:"Specter’s Helmets & Visors" }[origin] ?? origin; }
function modPoolOptions() {
  return readJsonControl("equipment-mod-pools", {});
}
function modPoolControlsMarkup() {
  return '<input type="hidden" id="equipment-mod-pools" value="{}">' + ["vanilla", "unlocked", "ace", "specter"].map(origin => `<section class="configuration-entry" data-mod-pool-entry="${origin}"><div><strong>${escapeHtml(modPoolName(origin))} Pool Settings</strong><p data-mod-pool-summary></p></div><button type="button" class="button secondary" data-mod-pool-open="${origin}">Configure Pool</button></section>`).join("");
}
function modPoolSummary(origin, prepared) {
  const categories = prepared.modPoolCategories?.[origin] ?? [], custom = modPoolOptions()[origin];
  return categories.map(category => {
    const settings = custom?.[category.id];
    if (category.id === 'tattoos') {
      const frequency = randomizerTattooFrequency(settings);
      return 'Tattoos: ' + (frequency.mode === 'position' ? 'By Position' : frequency.rate + '% per team') +
        ' · ' + (settings?.items ?? category.defaultItems).length + ' items';
    }
    return `${category.label}: ${settings?.chance ?? category.defaultChance ?? Number(document.getElementById("equipment-expanded-percent")?.value || 10)}% · ${(settings?.items ?? category.defaultItems).length} items`;
  }).join("; ");
}
function randomizerTattooFrequency(choice) {
  return choice?.tattooFrequency ?? TattooFrequency.normalize(undefined, choice?.chance);
}
function modPoolCategoryMarkup(origin, categories) {
  const categoryId = `mod-pool-${origin}-category`, chanceId = `mod-pool-${origin}-chance`;
  return `<div class="mod-pool-controls"><div class="configuration-field"><div class="field-caption"><label for="${categoryId}">Equipment Category</label>${modelHelpButton("Equipment Category", "Choose an equipment category to configure.").replace("data-model-help=", "data-pool-help data-model-help=")}</div><select id="${categoryId}" data-pool-category>${categories.map(category => `<option value="${escapeHtml(category.id)}">${escapeHtml(category.label)}</option>`).join("")}</select></div><div class="configuration-field"><label for="${chanceId}">Category Chance</label><div class="input-suffix"><input id="${chanceId}" class="input" type="number" min="0" max="100" step="1" data-pool-chance><span>%</span></div></div></div>`;
}
function openModPoolEditor(origin, prepared) {
  const categories = (prepared.modPoolCategories?.[origin] ?? []).filter(category=>category.items.length);
  if (!categories.length) return;
  const previous = modPoolOptions(), defaultPercent = Number(document.getElementById("equipment-expanded-percent")?.value || 10);
  const defaults = () => Object.fromEntries(categories.map(category => [category.id, {
    chance: category.defaultChance ?? defaultPercent, items: [...category.defaultItems],
    ...(category.id === 'tattoos' ? { tattooFrequency: TattooFrequency.normalize() } : {})
  }]));
  let draft = defaults(), active = categories[0].id;
  for (const [id, stored] of Object.entries(structuredClone(previous[origin] ?? {}))) {
    if (!draft[id]) continue;
    draft[id] = { ...draft[id], ...stored };
    if (id === 'tattoos') draft[id].tattooFrequency = randomizerTattooFrequency(stored);
  }
  const initialDraft = JSON.stringify(draft);
  const dialog = createConfigurationDialog({ title: origin==='vanilla'?'CFB 27 Equipment Pool':`${modPoolName(origin)} Equipment Pool`, eyebrow: "Equipment Randomizer", className: "mod-pool-editor", description: "Choose extra items and how often each category is added. Category chances are independent; they do not need to add up to 100%. Pool choices do not remove donor gear. Outfit fit and position rules still apply.", saveLabel: "Save Settings" });
  if (!dialog) return;
  const body = dialog.querySelector(".configuration-body");
  body.innerHTML = `${origin === "ace" ? "" : `<p class="notice">${origin === "vanilla" ? "Standard game equipment. No equipment mod required. Some equipment mods replace standard styles; marked choices are skipped when the replacing mod is selected." : origin === "eljax" ? "Requires GameDay Gear v2.0+ (ELJAX's Equipment Truck) by ElJax YT." : origin === "raw" ? "Requires RAW Accessories v3.2.1+ by Delonte RAW." : "Requires CFB27 Unlocked v0.99+ by Orckestra."}</p>`}${modPoolCategoryMarkup(origin, categories)}<input type="search" class="input" data-pool-search aria-label="Find an equipment item" placeholder="Find an item…"><div class="actions"><button class="button secondary" type="button" data-pool-all>Select All</button><button class="button secondary" type="button" data-pool-clear>Clear</button><button class="button secondary" type="button" data-pool-defaults>Default Category</button></div><p data-pool-count></p><p class="notice" data-pool-migrated hidden></p><div class="mod-pool-items" data-pool-items></div>`;
  const categoryControl = body.querySelector("[data-pool-category]"), chance = body.querySelector("[data-pool-chance]"), search = body.querySelector("[data-pool-search]"), error = dialog.querySelector("[data-config-error]");
  const tattooSettings = document.createElement('div');
  search.before(tattooSettings);
  tattooSettings.addEventListener('input', () => {
    const configuration = tattooFrequencyOptions(tattooSettings, 'randomizer-tattoo');
    draft[active].tattooFrequency = configuration;
    if (configuration.mode === 'one' && TattooFrequency.validRate(configuration.rate)) draft[active].chance = configuration.rate;
    syncTattooFrequency(tattooSettings);
    validate();
  });
  const shoeBrands = {adidas:'Adidas',jordan:'Jordan',newbalance:'New Balance',nike:'Nike',pony:'Pony',underarmour:'Under Armour',generic:'Generic'};
  const shoeHeights = {low:'Low',mid:'Mid',high:'High',review:'Review'};
  const shoeFilters = document.createElement('div');
  shoeFilters.className = 'compact-grid';
  const optionList = list=>Object.entries(list).map(([value,label])=>`<option value="${value}">${label}</option>`).join('');
  shoeFilters.innerHTML = `<label>Cleat Brand<select data-pool-brand><option value="">All Brands</option>${optionList(shoeBrands)}</select></label>
    <label>Cleat Height<select data-pool-height><option value="">All Heights</option>${optionList(shoeHeights)}</select></label>`;
  search.before(shoeFilters);
  const brand = shoeFilters.querySelector('[data-pool-brand]'), height = shoeFilters.querySelector('[data-pool-height]');
  const validate = () => {
    const invalidTattoo = categories.find(({ id }) => {
      const setting = draft[id].tattooFrequency;
      return setting && (!TattooFrequency.validRate(setting.rate) || Object.values(setting.rates).some(rate => !TattooFrequency.validRate(rate)));
    });
    const invalid = invalidTattoo ?? categories.find(category => !Number.isFinite(draft[category.id].chance) || !Number.isInteger(draft[category.id].chance * (category.rateStep === 0.1 ? 10 : 1)) || draft[category.id].chance < 0 || draft[category.id].chance > 100 || draft[category.id].items.some(id => !category.items.some(item => item.value === id)));
    const message = invalid ? `${invalid.label}: use ${invalid.rateStep === 0.1 ? "a percentage in tenths" : "a whole percentage"} from 0 through 100 and supported items only.` : "";
    error.textContent = message; error.hidden = !message; dialog.querySelector("[data-config-save]").disabled = Boolean(message);
    dialog.querySelector("[data-config-dirty]").textContent = JSON.stringify(draft) === initialDraft ? "Settings stay unchanged until you save. Cancel discards this draft." : "Unsaved settings · Save to keep them, or Cancel to discard.";
    return !message;
  };
  const renderItems = () => {
    const groups=draft[active].rollGroups, note=body.querySelector('[data-pool-migrated]');
    note.hidden=!groups;note.textContent=groups?'Your saved items keep their previous percentages, shown beside their names. Changing Category Chance gives every selected item that percentage.':'';
    const category = categories.find(category => category.id === active), choices = draft[active], query = search.value.trim().toLowerCase(), selected = new Set(choices.items);
    shoeFilters.hidden = active!=='cleats';
    const items = category.items.filter(item => `${item.label} ${item.value}`.toLowerCase().includes(query) &&
      (shoeFilters.hidden || (!brand.value||item.brand===brand.value)&&(!height.value||item.height===height.value)));
    body.querySelector("[data-pool-count]").textContent = `${selected.size} of ${category.items.length} selected · ${items.length} shown. Clear prevents new additions in this category.`;
    body.querySelector("[data-pool-items]").innerHTML = items.length ? items.map(item => `<label class="mod-pool-item ${selected.has(item.value) ? "selected" : ""}"><input type="checkbox" data-pool-item="${escapeHtml(item.value)}" ${selected.has(item.value) ? "checked" : ""} ${item.manualOnly?'disabled':''}><span>${escapeHtml(item.label)}${item.height?' · '+shoeHeights[item.height]:''}${item.cleatProvider && item.cleatProvider!==origin ? ' · Use the '+modPoolName(item.cleatProvider)+' pool' : item.manualOnly?' · Skipped by automatic rolls':''}${choices.rollGroups?` · ${choices.rollGroups.find(g=>g.items.includes(item.value))?.chance??choices.chance}%`:''}${active!=='cleats'&&origin==='vanilla'&&item.replacedByUnlocked&&installedEquipmentSources().unlocked?' · Use the Unlocked pool for this style':''}${origin==='vanilla'&&item.disabledWithUnlocked&&installedEquipmentSources().unlocked?' · Unavailable with Unlocked':''}${origin==='vanilla'&&item.replacedByRaw&&installedEquipmentSources().raw?' · RAW replaces this style':''}</span></label>`).join("") : '<p class="muted">No matching items.</p>';
    body.querySelectorAll("[data-pool-item]").forEach(input => input.addEventListener("change", () => { const items = new Set(draft[active].items); if (input.checked) items.add(input.dataset.poolItem); else items.delete(input.dataset.poolItem); draft[active].items = [...items]; if(draft[active].rollGroups){for(const g of draft[active].rollGroups)g.items=g.items.filter(id=>items.has(id));if(input.checked&&!draft[active].rollGroups.some(g=>g.items.includes(input.dataset.poolItem)))draft[active].rollGroups.push({chance:draft[active].chance,items:[input.dataset.poolItem]});} input.closest("label").classList.toggle("selected", input.checked); body.querySelector("[data-pool-count]").textContent = `${items.size} of ${category.items.length} selected · ${body.querySelectorAll("[data-pool-item]").length} shown. Clear prevents new additions in this category.`; validate(); }));
  };
  const render = () => {
    categoryControl.value = active; chance.step = String(categories.find(category=>category.id===active)?.rateStep ?? 1); chance.value = draft[active].chance;
    const tattoos = active === 'tattoos';
    chance.closest('.configuration-field').hidden = tattoos;
    tattooSettings.hidden = !tattoos;
    if (tattoos) {
      tattooSettings.innerHTML = tattooFrequencyMarkup('randomizer-tattoo', draft[active].tattooFrequency);
      syncTattooFrequency(tattooSettings);
    } else tattooSettings.replaceChildren();
    body.querySelector("[data-pool-help]").dataset.modelHelp = active === "facepaint" ? (origin==='ace' ? "Adds a chance to use an Ace design. Castellanos Eye Black starts at 1%." : "CFB 27, Unlocked and RAW use the same roll for face paint. On a hit, the tool picks from the enabled designs that passed the roll. A miss keeps the donor’s face paint.")
      : active === "neckwear" && origin === 'ace' ? "Diamond chains and Cuban links require 85 overall or higher."
      : active === "neckwear" && origin !== 'ace' ? "CFB 27, Unlocked and RAW use the same roll for turtlenecks. On a hit, the tool picks a compatible turtleneck from the pools that passed. Necklaces use a separate roll."
      : active === 'armSleeves' && origin === 'unlocked' ? 'The default chance is 2%. Randomizer can apply Double Sleeves with a Primary or Secondary outer sleeve. Models from Ace require its pool to be enabled.'
      : active === 'undershirts' && origin === 'vanilla' ? 'Sleeveless Compression Undershirts only fit Rolled Jersey and Rolled Jersey Low.'
      : active === 'undershirts' && origin === 'ace' ? 'Ace Base Layers fit any jersey, including Ultra Tight Sleeves and both Rolled Lowest styles.'
      : active === "backplates" ? "Adds only to outfits without a flak jacket. A jacket in any on-field loadout blocks the addition."
      : active === "waistPlaycalls" ? (origin === 'vanilla'
        ? "Adds a selected band to quarterbacks only. Starts at 1%. A new band uses the same slot as a handwarmer."
        : "Adds only to quarterbacks. This mod’s bands use a separate slot from handwarmers.")
      : active === "handwarmers" ? "Disabled by default. Select the logo handwarmer and set a chance above 0% to allow it. This does not replace a waist playcall band."
      : active === "gloves" ? "QBs use donor gloves only and keep at most one. OL, DT, K and P do not receive pool gloves. Taped hands can roll for OL and DT. Other positions use selected styles that match their team’s brand."
      : active === "wristGear" && origin === 'ace' ? "Gold and iced-out watches require 85 overall or higher. Wrist gear also needs room alongside the player’s sleeves."
      : active === "wristGear" ? "Adds selected wrist gear only when the sleeves leave room. Large glove tape is used only for DL, OL, LB, TE and FB. Existing donor gear can still be copied."
      : active === "towels" ? (origin==='ace' ? "Black towels start at 0%. Players can still get compatible towels from donors." : origin==='unlocked' ? "String Towels roll only for WR, CB and safeties. The default chance is 1%. Existing donor towels follow the normal donor rules." : "Adds one of the selected towel positions. The default chance is 1%. Existing donor towels follow your normal donor settings.")
      : active === "tattoos" ? "Choose which Ace arm and leg designs can be added alongside the standard arm designs."
      : active === "cleats" ? "Selected cleats must match the player’s team brand and position. Review shoes are available for manual selection in Equipment Mapper."
      : "Chance for this category to receive an additional item. Selected items are equally likely when compatible; position and outfit safeguards still apply. 0% disables this category.";
    renderItems(); validate();
  };
  categoryControl.addEventListener("change", () => { active = categoryControl.value; search.value = ""; render(); });
  const updateChance = () => { delete draft[active].rollGroups; body.querySelector('[data-pool-migrated]').hidden=true; draft[active].chance = chance.value === "" ? NaN : Number(chance.value); renderItems(); validate(); };
  chance.addEventListener("input", updateChance); chance.addEventListener("change", updateChance);
  search.addEventListener("input", renderItems);
  brand.addEventListener('change',renderItems);
  height.addEventListener('change',renderItems);
  body.querySelector("[data-pool-all]").addEventListener("click", () => { const current = new Set(draft[active].items); draft[active].items = categories.find(category => category.id === active).items.filter(item=>!item.manualOnly||current.has(item.value)).map(item => item.value); if(draft[active].rollGroups){const assigned=new Set(draft[active].rollGroups.flatMap(g=>g.items)),extra=draft[active].items.filter(id=>!assigned.has(id));if(extra.length)draft[active].rollGroups.push({chance:draft[active].chance,items:extra});} renderItems(); validate(); });
  body.querySelector("[data-pool-clear]").addEventListener("click", () => { draft[active].items = []; delete draft[active].rollGroups; renderItems(); validate(); });
  body.querySelector("[data-pool-defaults]").addEventListener("click", () => { draft[active] = defaults()[active]; render(); });
  dialog.querySelector("[data-config-reset]").addEventListener("click", () => { draft = defaults(); render(); });
  dialog.querySelector("[data-config-save]").addEventListener("click", () => {
    if (!validate()) return;
    if (JSON.stringify(draft) === initialDraft) { dialog.closeEditor(); return; }
    const control = document.getElementById("equipment-mod-pools"); control.value = JSON.stringify({ ...previous, _version:2, vanilla: previous.vanilla ?? {}, [origin]: draft });
    dialog.closeEditor(); control.dispatchEvent(new Event("change", { bubbles: true })); captureToolSettings();
  });
  render(); dialog.showModal();
}
function bindModPoolWindows() {
  const prepared = state.prepared.get(`${state.page}|${state.activeSave?.path}`);
  if (!prepared) return;
  for (const entry of content.querySelectorAll("[data-mod-pool-entry]")) {
    const origin = entry.dataset.modPoolEntry, toggle = document.getElementById({ vanilla: "equipment-vanilla", unlocked: "equipment-unlocked", raw: "equipment-raw-accessories", eljax: "equipment-truck", ace: "equipment-ace", specter:"equipment-specter" }[origin]);
    toggle.closest(".toggle-card").after(entry);
    const refresh = () => {
      entry.hidden = !toggle.checked;
      entry.querySelector("button").disabled = !toggle.checked;
      const summary = entry.querySelector("[data-mod-pool-summary]");
      const custom = modPoolOptions()[origin];
      if (!custom) {
        summary.textContent = origin === 'ace'
          ? 'Toolkit defaults · Tattoos by position'
          : 'Toolkit defaults · Default items';
        return;
      }
      const active = (prepared.modPoolCategories[origin] ?? []).filter(category => {
        const choice = custom[category.id];
        if (!(choice?.items ?? category.defaultItems).length) return false;
        if (category.id === 'tattoos') {
          const frequency = randomizerTattooFrequency(choice);
          return frequency.mode === 'position'
            ? Object.values(frequency.rates).some(rate => rate > 0)
            : frequency.rate > 0;
        }
        return (choice?.chance ?? category.defaultChance ?? 10) > 0;
      });
      summary.textContent = 'Custom pool · ' + active.length + ' categories active';
    };
    toggle.addEventListener("change", refresh); document.getElementById("equipment-mod-pools").addEventListener("change", refresh); document.getElementById("equipment-expanded-percent").addEventListener("change", refresh);
    entry.querySelector("button").addEventListener("click", () => openModPoolEditor(origin, prepared)); refresh();
  }
}

function migrateEquipmentPoolSettings(values) {
  if(typeof EquipmentPoolMigration==='undefined')return;
  const prepared=state.prepared.get(`${state.page}|${state.activeSave?.path}`);
  if(state.page==='equipment-quickstart'){
    const aliases=prepared?.quickstartPoolCategories?.ace?.find(category=>category.id==='neckwear')?.legacyItemIds;
    const id='quickstart-pool-ace-neckwear-items';
    if(aliases&&Array.isArray(values[id]))values[id]=EquipmentPoolMigration.remapItems(values[id],aliases);
    return;
  }
  if(state.page!=='freshman-equipment')return;
  if(!prepared?.modPoolCategories)return;
  const raw=values['equipment-mod-pools'];
  if(raw){
    let parsed;try{parsed=JSON.parse(raw);}catch{return;}
    if(parsed&&typeof parsed==='object'){
      values['equipment-mod-pools']=JSON.stringify(EquipmentPoolMigration.migrate(parsed,prepared.modPoolCategories,Number(values["equipment-expanded-percent"]??10)));
    }
  }
  // Older presets used one switch for stock extras and Unlocked extras.
  // Preserve that switch's intent when restoring them into the split UI.
  if(!Object.hasOwn(values,'equipment-vanilla')&&Object.hasOwn(values,'equipment-unlocked'))values['equipment-vanilla']=values['equipment-unlocked'];
}
