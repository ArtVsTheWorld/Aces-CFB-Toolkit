const QUICKSTART_MOD_CHOICES = Object.freeze([
  ['quickstart-unlocked','CFB27 Unlocked v0.99+','Add the Unlocked equipment pool and its included corrections. Eligible skill players have a 5% chance to get a Lowest rolled jersey. Accessory colors use team percentages and tape matches accessory color. Requires CFB27 Unlocked v0.99+ by Orckestra.'],
  ['quickstart-ace','Ace’s Equipment Additions',EquipmentCollisions.aceHelp],
  ['quickstart-raw','RAW Accessories v3.2.1+','Add RAW’s default accessory pool. RAW Jamo sleeves start off. Requires RAW Accessories v3.2.1+ by Delonte RAW.'],
  ['quickstart-specter','Specter’s Helmets & Visors',EquipmentCollisions.specterHelp],
  ['quickstart-specter-pool','Add Specter Gear','Adds compatible Specter helmets and gives new visors more styles. Off by default.'],
  ['quickstart-gameday','GameDay Gear v2.0+','Add the default Equipment Truck pool and team logo or team brand clear visors. Other visor tints are kept. Requires GameDay Gear v2.0+ by ElJax YT.'],
]);

function quickstartFormOptions() {
  return {...Object.fromEntries(['unlocked','raw','gameday'].map(key => [key, document.getElementById('quickstart-'+key).checked])),...(document.getElementById('quickstart-ace')?.checked?{ace:true}:{}),...(document.getElementById('quickstart-specter')?.checked?{specter:true,specterPool:document.getElementById('quickstart-specter-pool')?.checked===true}:{}),protectOriginalEaPlayers:document.getElementById('quickstart-protect-ea').checked};
}
function equipmentMemoryMarkup(id,count){return `<div class="tool-memory-row"><div><strong>Player Memory ${modelHelpButton('Dynasty Equipment Memory','Quickstart and Randomizer share player memory for this dynasty and its saved copies on this computer. Clearing it lets previously equipped players be randomized again. It does not undo equipment changes.')}</strong><span data-equipment-memory-count>${count==null?'Shared by Quickstart and Randomizer':Number(count).toLocaleString()+' players remembered'}</span></div><button type="button" class="button secondary" id="${id}" ${count===0?'disabled':''}>Clear Dynasty Memory</button></div>`;}
async function clearDynastyEquipmentMemory(button,refresh){
  const savePath=state.activeSave?.path,page=state.page;
  if(!await appConfirm('Clear Dynasty Equipment Memory?','This clears shared Quickstart and Randomizer tracking for this dynasty, including its saved copies. It does not undo equipment changes. Previously equipped players can be randomized again.','Clear Memory','Equipment memory is stored on this computer. Your save stays untouched.'))return;
  if(state.page!==page||state.activeSave?.path!==savePath||!button.isConnected)return;
  button.disabled=true;
  try{await window.cfbToolkit.clearQuickstartMemory();if(state.page!==page||state.activeSave?.path!==savePath)return;
    state.equipmentPreviews.delete('freshman-equipment');state.genericPreviews.delete('equipment-quickstart');
    for(const tool of ['freshman-equipment','equipment-quickstart']){const prepared=state.prepared.get(tool+'|'+savePath);if(prepared)prepared.equipmentMemoryCount=0;state.prepared.delete(tool+'|'+savePath);}
    document.querySelectorAll('#apply,#equipment-apply').forEach(node=>node.disabled=true);await refresh?.();toast('Equipment memory cleared for this dynasty.');
  }catch(error){if(state.page===page&&state.activeSave?.path===savePath){button.disabled=false;toast(readableError(error).message);}}
}
function updateQuickstartCounts(prepared) {
  for (const key of ['newPlayers','remembered','protectedPlayers']) {
    const element = document.querySelector('[data-quickstart-count="'+key+'"]');
    if (element) element.textContent = Number(prepared[key]).toLocaleString();
  }
  const clear = document.getElementById('quickstart-clear');
  if (clear) clear.disabled = (prepared.rememberedTotal??prepared.remembered) === 0;
  const count=content.querySelector('[data-equipment-memory-count]');if(count)count.textContent=Number(prepared.rememberedTotal??prepared.remembered).toLocaleString()+' players remembered';
}
let quickstartCountsRequest=0;
async function refreshQuickstartCounts() {
  const savePath = state.activeSave?.path,request=++quickstartCountsRequest,protectOriginalEaPlayers=document.getElementById('quickstart-protect-ea')?.checked!==false;
  try {
    const prepared = await window.cfbToolkit.prepareTool({toolId:'equipment-quickstart',savePath,options:{protectOriginalEaPlayers}});
    if (request===quickstartCountsRequest&&state.page==='equipment-quickstart' && state.activeSave?.path===savePath) updateQuickstartCounts(prepared);
  } catch { /* A completed write must not be presented as failed if the status refresh fails. */ }
}
async function equipmentQuickstartPage(tool) {
  if (!state.activeSave?.exists) { content.innerHTML=toolHeader(tool)+inputCard(); bindCommon(); return; }
  const savePath=state.activeSave.path;
  content.innerHTML=toolHeader(tool)+`<section class="card">${toolLoading('Checking players and Quickstart memory…')}</section>`;
  try {
    const prepared=await window.cfbToolkit.prepareTool({toolId:tool.id,savePath,options:{protectOriginalEaPlayers:state.toolSettings.get(tool.id)?.['quickstart-protect-ea']!==false}});
    if(state.page!==tool.id || state.activeSave?.path!==savePath)return;
    const mod=([id,label,help])=>`<label class="toggle-card compact-toggle"><input type="checkbox" id="${id}"><span>${label} ${modelHelpButton(label,help)}</span></label>`;
    content.innerHTML=toolHeader(tool)+`<div class="standard-config-workspace nil-toggle-workspace quickstart-workspace">
      <section class="ops-section"><header class="ops-section-header"><span class="step-number">1</span><div><h2>Mods You Use</h2><p>Leave these off for an unmodded game.</p></div></header><div class="ops-section-body quickstart-mod-grid"><p class="notice warning" data-equipment-collisions role="status" hidden></p>
        ${QUICKSTART_MOD_CHOICES.map(mod).join('')}
      </div></section>
      <section class="ops-section"><header class="ops-section-header"><span class="step-number">2</span><div><h2>Players in This Dynasty ${modelHelpButton('Quickstart Player Memory','Successful Quickstart and Randomizer runs share player memory for this dynasty on this computer. Renamed saves, manual saves, autosaves and copies keep the same memory. Preview does not mark players.')}</h2><p>Previously equipped players are skipped. Choose whether original EA players stay unchanged.</p></div></header><div class="ops-section-body configuration-stack">
        <label class="toggle-card"><input type="checkbox" id="quickstart-protect-ea" checked><span>Protect Original EA Roster Players</span></label><div class="metric-grid"><div class="metric"><strong data-quickstart-count="newPlayers"></strong><small>New players</small></div><div class="metric"><strong data-quickstart-count="remembered"></strong><small>Already equipped</small></div><div class="metric"><strong data-quickstart-count="protectedPlayers"></strong><small>Original EA players protected</small></div></div>
        ${equipmentMemoryMarkup('quickstart-clear',prepared.rememberedTotal??prepared.remembered)}
        <div><strong>Included Corrections ${modelHelpButton('Included Corrections','Copies outfits from a mix of up to 30 donors per position, then applies helmet, visor, uniform and fit corrections. Additional Unlocked passes run when selected. Successful Randomizer runs share this dynasty’s player memory with Quickstart.')}</strong><p class="quickstart-included-summary">Randomized gear, helmet and visor fixes, uniform adjustments, and compatibility repairs.</p></div>
      </div></section><div class="actions"><button class="button" id="preview">Preview New Players’ Equipment →</button></div>
    </div>${standardPreviewWorkspace('Quickstart Equipment Preview','Review all equipment changes before applying.','apply')}`;
    bindCommon();restoreToolSettings();bindModelHelp(content);updateQuickstartCounts(prepared);bindRun(tool.id);
    const modWarning=content.querySelector('[data-equipment-collisions]');
    const refreshMods=()=>{
      const specter=document.getElementById('quickstart-specter'),pool=document.getElementById('quickstart-specter-pool');
      pool.disabled=!specter.checked;if(pool.disabled)pool.checked=false;
      showEquipmentCollisionWarning(modWarning,{
      unlocked:document.getElementById('quickstart-unlocked').checked,raw:document.getElementById('quickstart-raw').checked,eljax:document.getElementById('quickstart-gameday').checked,ace:document.getElementById('quickstart-ace').checked,specter:specter.checked
    });};
    bindAceModDependency(document.getElementById('quickstart-ace'),document.getElementById('quickstart-unlocked'));
    for(const [id] of QUICKSTART_MOD_CHOICES)document.getElementById(id).addEventListener('change',refreshMods);
    refreshMods();
    document.getElementById('quickstart-protect-ea').addEventListener('change',refreshQuickstartCounts);
    document.getElementById('quickstart-clear').onclick=()=>clearDynastyEquipmentMemory(document.getElementById('quickstart-clear'),refreshQuickstartCounts);
    const cached=state.genericPreviews.get(tool.id);
    if(cached){renderResult(document.getElementById('run-output'),cached);document.getElementById('apply').disabled=!cached.planId||cached.details.canApply===false;showStandardPreviewStage(true);}
  } catch(error){if(state.page===tool.id&&state.activeSave?.path===savePath)showError(readableError(error));}
}
function quickstartResults(result) {
  return equipmentResults(result);
}
