/* Rows group unique gear assets. Side and configuration choices stay compact;
 * selecting a side never allows it to be copied into the opposite slot. */
const mapperSlotLabel=slot=>({GuardianCap:'Guardian Cap',Neckpad:'Neck Pad',HeadWear:'Helmet',FaceMask:'Facemask',MouthWear:'Mouthpiece',InnerShirt:'Undershirt',OuterShirt:'Jersey',InnerPants:'Leg Base Layer',OuterPants:'Pants',InnerSocks:'Socks',BackPlate:'Backplate',WaistWear:'Waist Gear',LeftHandWear:'Left Glove',RightHandWear:'Right Glove',LeftShoe:'Left Cleat',RightShoe:'Right Cleat',LeftArmWear:'Left Arm Sleeve',RightArmWear:'Right Arm Sleeve',WaistWearOverride:'Waist Gear Position',Unresolved:'Unresolved Slot'})[slot]??String(slot??'').replace(/([a-z])([A-Z])/g,'$1 $2');
function showEquipmentCollisionWarning(node,mods){
  const warnings=EquipmentCollisions.warnings(mods),text=warnings.join(' ');
  node.hidden=!text;
  if(node.textContent!==text)node.textContent=text;
}
function showAceModDependency(ace){
  const row=ace.closest('label,.ui-option-row');
  if(!row)return;
  row.classList.toggle('ace-mod-requires-unlocked',ace.disabled);
  let hint=row.querySelector('[data-ace-dependency-hint]');
  if(!hint){
    hint=document.createElement('small');hint.id=ace.id+'-dependency';hint.dataset.aceDependencyHint='';
    (row.querySelector('.ui-option-copy')??row.querySelector('span')??row).append(hint);
  }
  hint.textContent=ace.disabled?'Select CFB27 Unlocked v1.01+ above to enable this option.':'Requires Unlocked v1.01+.';
  ace.setAttribute('aria-describedby',hint.id);
}
function bindAceModDependency(ace,unlocked){
  const refresh=()=>{
    ace.disabled=!unlocked.checked;
    showAceModDependency(ace);
    if(!ace.disabled||!ace.checked)return;
    // Presets may restore the two controls in either order.
    if(typeof toolSettingsRestoreDepth!=='undefined'&&toolSettingsRestoreDepth){queueMicrotask(refresh);return;}
    ace.checked=false;ace.dispatchEvent(new Event('change',{bubbles:true}));
  };
  unlocked.addEventListener('change',refresh);
  ace.addEventListener('change',refresh);
  refresh();
}
function mapperItemCaption(name,source){return escapeHtml(name)+(source?` <small class="mapper-item-source">· ${escapeHtml(source)}</small>`:'');}
function mapperRuleSources(rule,items){return MapperEditor.sourceSummary(rule,items).map(([role,label])=>role+': '+label).join(' · ');}
function mapperScopeSummary(rule){return [rule.teams?.length?rule.teams.join(', '):'',rule.positions?.length?rule.positions.map(localizedPosition).join('/'): '',rule.playerRows?.length?`${rule.playerRows.length} player${rule.playerRows.length===1?'':'s'} selected`:''].filter(Boolean).join(' · ')||'All matching active-roster players';}
function describeMapperSourceContext(dialog,mods=installedEquipmentSources()){
  const names=ToolkitInstalledEquipmentSources.catalogSources.filter(({key})=>mods[key]).map(({name})=>name);
  const context=document.createElement('p');
  context.className='mapper-source-context';
  context.textContent=names.length?'Using '+names.join(' + '):'Base-game equipment';
  dialog.querySelector('.configuration-header [data-config-cancel]').before(context);
}
const mapperMatchLabel=mode=>({exact:'Exact Configuration',asset:'Exact Color',item:'Any Color'})[mode]??'Same Item';
const mapperSaveSessions=new Map();
let mapperMounted,mapperPageRequest=0;
function reviewMapperSourceChoices(serialized, previous, prepared, { force = false } = {}) {
  const removed = ToolkitInstalledEquipmentSources.setupStatus(previous).removed.filter(key => key !== 'bears');
  if (!removed.length || !serialized) return serialized;
  if (removed.some(key => !prepared?.retiredCatalogChoices?.[key])) throw new Error('The equipment catalog changed. Reopen Equipment Mapper to review saved choices.');
  let rules;
  try { rules = JSON.parse(serialized); } catch { return serialized; }
  if (!Array.isArray(rules)) return serialized;
  return JSON.stringify(rules.map(rule => {
    if (!rule || !force && rule.equipmentSourcesReviewed === true) return rule;
    const unavailable = {...rule.unavailableEquipmentChoices};
    for (const key of removed) {
      const retired = prepared.retiredCatalogChoices?.[key];
      for (const id of MapperEditor.ruleIds(rule)) if (Object.hasOwn(retired, id)) {
        unavailable[id] = `${retired[id]} used ${ToolkitInstalledEquipmentSources.retired[key]}. Choose the item again from the current catalog or revise the rule.`;
      }
    }
    return { ...rule, equipmentSourcesReviewed: true, ...(Object.keys(unavailable).length ? {unavailableEquipmentChoices: unavailable} : {}) };
  }));
}
const mapperSaveKey=save=>save?.preferencesScope
  ? JSON.stringify([save.preferencesScope,String(save.path).replaceAll('\\','/').toLowerCase()])
  : save;
const mapperSaveChanged=error=>/equipment (?:list changed|library is out of date)|save changed|source row.*changed/i.test(readableError(error).message);
function rememberMapperDraft(){
  document.querySelector('dialog.mapper-rule-dialog[open]')?.rememberMapperDraft?.();
}
function resetMapperSession(){
  const dialog=document.querySelector('dialog.mapper-rule-dialog[open]');
  if(dialog)dialog.rememberMapperDraft=null;
  mapperSaveSessions.delete(mapperSaveKey(state.activeSave));
}
if(typeof window!=='undefined')window.addEventListener('focus',()=>mapperMounted?.check());

function mapperReplacementSlotIssue(source,replacement){
  if(!source||!replacement||source.slot===replacement.slot)return '';
  return `${source.name} uses ${mapperSlotLabel(source.slot)} and ${replacement.name} uses ${mapperSlotLabel(replacement.slot)}. Choose items in the same slot.`;
}

function mapperRuleIssues(rule,items,players,prepared,names) {
  const retired=MapperEditor.retiredRuleMessage(rule);
  if(retired)return [retired];
  const issues=[];
  const selections=[
    ...(rule.action==='replace'?[['Existing item',rule.sourceId]]:[]),
    ...MapperEditor.assignments(rule).map(id=>['Assignment',id]),
    ...(rule.action==='replace'&&rule.pairSides?[['Other existing item',rule.sourcePairId]]:[]),
    ...MapperEditor.conditions(rule).map(({id})=>['Outfit condition',id])
  ];
  for(const [role,id] of selections){
    const item=items.get(id);
    if(role==='Assignment'&&item?.assignmentIssue)issues.push(item.assignmentIssue);
    else if(!item||item.copyable===false)issues.push(role+' unavailable'+(id?': '+(names.get(id)??id):'.'));
  }
  if(rule.action==='replace'){
    const pairs=[[rule.sourceId,rule.replacementId],...(rule.pairSides?[[rule.sourcePairId,rule.replacementPairId]]:[])];
    for(const [sourceId,replacementId] of pairs){
      const issue=mapperReplacementSlotIssue(items.get(sourceId),items.get(replacementId));
      if(issue)issues.push(issue);
    }
  }
  const identities=new Map((rule.playerIdentities??[]).map(identity=>[Number(identity.row),identity]));
  for(const row of rule.playerRows??[]){
    const player=players.get(Number(row)),identity=identities.get(Number(row));
    if(player&&identity&&player.player===identity.player&&player.team===identity.team)continue;
    issues.push('Player selection needs review: '+(identity?.player??'Player row '+row)+(identity?.team?' ('+identity.team+')':'')+'.');
  }
  const teams=(rule.teams??[]).filter(team=>!prepared.teams.includes(team));
  const positions=(rule.positions??[]).filter(position=>!prepared.positions.includes(position));
  if(teams.length)issues.push('Unavailable teams: '+teams.join(', ')+'.');
  if(positions.length)issues.push('Unavailable positions: '+positions.map(localizedPosition).join(', ')+'.');
  return issues;
}

async function equipmentMapperPage(tool,{refreshed=false,recount=null}={}){
  const request=++mapperPageRequest;
  mapperMounted=null;
  if(!state.activeSave?.path){content.innerHTML=toolHeader(tool)+inputCard();bindCommon();return;}
  const mods=ToolkitInstalledEquipmentSources.mapperMods(installedEquipmentSources());
  const active=state.activeSave,save=active.path,key=mapperSaveKey(active);
  if(!mapperSaveSessions.has(key))mapperSaveSessions.set(key,{rules:state.toolSettings.get(tool.id)?.['mapper-rules']??'[]',draft:null,names:new Map()});
  const session=mapperSaveSessions.get(key);
  refreshed ||= session.refreshRequested===true;
  recount ??= session.recount;
  const stillActive=()=>state.page===tool.id&&state.activeSave===active&&request===mapperPageRequest;
  content.innerHTML=toolHeader(tool)+`<section class="standard-config-workspace mapper-workspace" aria-busy="true">${toolLoading('Preparing the equipment catalog and player choices…')}</section>`;
  try{
    const prepared=await window.cfbToolkit.prepareTool({toolId:tool.id,savePath:save,options:{mods}});if(!stillActive())return;
    delete session.refreshRequested;
    delete session.recount;
    state.prepared.set(`${tool.id}|${save}`,prepared);
    const previous = state.bootstrap.settings.previousEquipmentInstallation;
    const stored = reviewMapperSourceChoices(session.rules, previous, prepared);
    if (session.draft?.editor?.draft) {
      const [initial, draft] = JSON.parse(reviewMapperSourceChoices(JSON.stringify([session.draft.initial, session.draft.editor.draft]), previous, prepared));
      session.draft.initial = initial;
      session.draft.editor.draft = draft;
    }
    const fingerprintChanged=session.fingerprint&&session.fingerprint!==prepared.fingerprint;
    session.fingerprint=prepared.fingerprint;
    if(fingerprintChanged)state.genericPreviews.delete(tool.id);
    const catalogItems=new Map(MapperEditor.withCategories(prepared.items).map(item=>[item.id,item]));
    const playersByRow=new Map(prepared.players.map(player=>[player.row,player]));
    for(const [id,item] of catalogItems)session.names.set(id,item.name);
    state.toolSettings.set(tool.id,{...state.toolSettings.get(tool.id),'mapper-rules':stored,'mapper-mods':JSON.stringify(mods)});
    content.innerHTML=toolHeader(tool)+`<section class="standard-config-workspace mapper-workspace">
      <p class="notice warning" data-equipment-collisions role="status" hidden></p>
      <section><header class="mapper-queue-heading"><h2>Rules</h2><small>Top to bottom · Last matching edit wins</small><button type="button" class="button secondary" id="mapper-add">Add Rule</button></header><input id="mapper-mods" type="hidden" value="${escapeHtml(JSON.stringify(mods))}"><input id="mapper-rules" type="hidden" value="${escapeHtml(stored)}"><div id="mapper-queue" class="mapper-compact-queue"></div>${prepared.issues.length?`<details class="mapper-diagnostics"><summary>${prepared.issues.length} saved records could not be read</summary><ul>${prepared.issues.map(issue=>`<li>${escapeHtml(issue.player)}: ${escapeHtml(issue.reason)}</li>`).join('')}</ul></details>`:''}</section>
      <div id="mapper-status" role="status">${refreshed||fingerprintChanged?'<p class="notice">Save updated. Rules kept. Run a new Preview before Apply.</p>':''}</div><div class="tool-command-bar actions"><button type="button" class="button secondary" id="mapper-browse">Browse Equipment</button><button type="button" class="button secondary" data-open-installed-equipment>Manage Mods</button><button class="button" id="mapper-preview">Preview Changes →</button></div></section>${standardPreviewWorkspace('Review Equipment Changes','Check which players and equipment will change.','mapper-apply')}`;
    showEquipmentCollisionWarning(content.querySelector('[data-equipment-collisions]'),prepared.mods);
    const control=document.getElementById('mapper-rules'),read=()=>{try{const rules=JSON.parse(control.value);return Array.isArray(rules)?rules:[];}catch{return [];}};
    const issues=rule=>mapperRuleIssues(rule,catalogItems,playersByRow,prepared,session.names);
    const noPreview=()=>!read().length||read().some(rule=>issues(rule).length);
    const update=()=>{
      session.rules=control.value;
      document.getElementById('mapper-queue').innerHTML=read().map((rule,index,list)=>{
        const summary=MapperEditor.describe(rule,prepared.items),problems=issues(rule);
        return `<article class="mapper-rule-row" data-order="${index}"><div><span draggable="true" style="cursor:grab;padding:8px" title="Drag to reorder">&#10239; ${index+1}</span> <strong>${escapeHtml(summary.sentence)}</strong>${problems.length?`<div class="mapper-retired-warning" role="alert"><strong>Check this rule</strong><ul>${problems.slice(0,8).map(problem=>`<li>${escapeHtml(problem)}</li>`).join('')}${problems.length>8?`<li>${problems.length-8} more selections need review.</li>`:''}</ul></div>`:''}<p data-mapper-recount="${index}" hidden></p><div class="mapper-rule-context"><span>${escapeHtml(mapperScopeSummary(rule))}</span><details class="mapper-queue-details"><summary>Details</summary><p>${escapeHtml(mapperRuleSources(rule,prepared.items))}</p><small>${summary.frequency}% per team · ${rule.fillToFrequency?'Fill to Frequency':'Chance roll'}${rule.qbHand?(rule.qbHand==='dominant'?' · QB dominant':' · QB non-dominant'):rule.pairSides?' · Both sides':''}${rule.colorMode==='accessory'?' · Match accessory colors':rule.preserveColor?' · Keep current colors':''}</small></details></div></div><div class="mapper-rule-actions"><button type="button" class="button secondary" data-step="-1" aria-label="Move rule ${index+1} up" ${index?'':'disabled'}>&#8593;</button><button type="button" class="button secondary" data-step="1" aria-label="Move rule ${index+1} down" ${index+1<list.length?'':'disabled'}>&#8595;</button><button type="button" class="button secondary" data-mapper-edit="${index}">Edit</button><button type="button" class="button secondary" data-mapper-duplicate="${index}">Duplicate</button><button type="button" class="button secondary" data-mapper-remove="${index}" aria-label="Remove rule ${index+1}">Remove</button></div></article>`;
      }).join('')||'<div class="mapper-empty">No rules yet. Add a rule to get started.</div>';
      document.getElementById('mapper-add').classList.toggle('secondary',read().length>0);
      document.getElementById('mapper-preview').disabled=noPreview();document.getElementById('mapper-apply').disabled=true;state.genericPreviews.delete(tool.id);
    };
    let refreshing=false,busy=false,checking=false;
    const current=()=>stillActive()&&control.isConnected&&!state.saveLoading;
    const targetRequest={savePath:save,sessionId:prepared.targetSessionId,fingerprint:prepared.fingerprint};
    const refresh=async (afterSave=null)=>{
      if(!current()||refreshing)return;
      refreshing=true;
      rememberMapperDraft();
      state.genericPreviews.delete(tool.id);
      session.refreshRequested=true;
      session.recount=afterSave;
      await refreshActiveSaveSettings();
    };
    const check=async ()=>{
      if(!current()||busy||refreshing||checking)return;
      checking=true;
      try{if(!(await window.cfbToolkit.mapperTargets({...targetRequest,checkOnly:true})).current)await refresh();}
      catch(error){if(current()&&mapperSaveChanged(error))await refresh();}
      finally{checking=false;}
    };
    mapperMounted={check};
    const edit=(index,initial,resume=null)=>{
      if(index===null&&read().length>=100){toast('A maximum of 100 rules can be queued.');return;}
      const starting=initial??read()[index];
      if(!starting)return;
      openMapperRule(prepared,starting,(rule,{stale=false,preview=false}={})=>{
        const rules=read(),savedIndex=index??rules.length;
        if(index===null)rules.push(rule);else rules[index]=rule;
        session.draft=null;
        control.value=JSON.stringify(rules);
        control.dispatchEvent(new Event('change',{bubbles:true}));
        if(stale)void refresh(savedIndex);
        else if(preview)document.getElementById('mapper-preview').click();
      },{
        savePath:save,names:session.names,resume,isNew:index===null,
        remember:editor=>{session.draft={index,initial:starting,editor};},
        previewLabel:read().length>(index===null?0:1)?'Preview Queue':'Preview Rule',
        canPreview:()=>!read().some((rule,ruleIndex)=>ruleIndex!==index&&issues(rule).length),
        revalidate:async()=>current()&&(await window.cfbToolkit.mapperTargets({...targetRequest,checkOnly:true})).current,
        onStale:refresh
      });
    };
    document.getElementById('mapper-add').onclick=()=>edit(null,{action:'replace',matchMode:'asset',scope:'all'});
    document.getElementById('mapper-browse').onclick=()=>openMapperBrowser(prepared,item=>edit(null,{action:'replace',sourceId:item.id,matchMode:'asset',scope:'all'}));
    const ruleList=document.getElementById('mapper-queue');
    const moveRule=(from,to,step)=>{
      const rules=read();
      if(from===to||!rules[from]||!rules[to])return;
      rules.splice(to,0,rules.splice(from,1)[0]);
      control.value=JSON.stringify(rules);
      control.dispatchEvent(new Event('change',{bubbles:true}));
      const row=ruleList.querySelector('[data-order="'+to+'"]');
      (row?.querySelector('[data-step="'+step+'"]:enabled')??row?.querySelector('[data-step]:enabled'))?.focus();
    };
    let dragging=null;
    ruleList.ondragstart=e=>{
      if(!e.target.closest('[draggable=true]'))return;
      dragging=Number(e.target.closest('[data-order]').dataset.order);
      e.dataTransfer.setData('text/plain',String(dragging));
      e.dataTransfer.effectAllowed='move';
    };
    ruleList.ondragover=e=>{if(dragging!==null)e.preventDefault();};
    ruleList.ondragend=()=>{dragging=null;};
    ruleList.ondrop=e=>{
      const row=e.target.closest('[data-order]');
      if(row&&dragging!==null){e.preventDefault();moveRule(dragging,Number(row.dataset.order));}
      dragging=null;
    };
    ruleList.onclick=event=>{
      const move=event.target.closest('[data-step]');
      if(move){
        const from=Number(move.closest('[data-order]').dataset.order),step=Number(move.dataset.step);
        return moveRule(from,from+step,step);
      }
      const button=event.target.closest('[data-mapper-edit],[data-mapper-duplicate],[data-mapper-remove]');
      if(!button)return;
      if(button.dataset.mapperEdit!==undefined)edit(Number(button.dataset.mapperEdit));
      else if(button.dataset.mapperDuplicate!==undefined){
        const duplicate=structuredClone(read()[Number(button.dataset.mapperDuplicate)]);
        edit(null,{...duplicate,pairSides:duplicate.pairSides===true});
      }else{
        control.value=JSON.stringify(read().filter((_,index)=>index!==Number(button.dataset.mapperRemove)));
        control.dispatchEvent(new Event('change',{bubbles:true}));
      }
    };
    control.addEventListener('change',update);bindCommon();restoreToolSettings();update();
    if(session.draft){
      const saved=session.draft;session.draft=null;
      edit(saved.index,saved.initial,saved.editor);
    }else if(!read().length&&!session.opened){
      session.opened=true;
      document.getElementById('mapper-add').click();
    }
    if(refreshed||fingerprintChanged){
      const queue=read(),nodes=[...content.querySelectorAll('[data-mapper-recount]')];
      const indices=queue.map((_,index)=>index);
      if(Number.isInteger(recount))indices.sort((left,right)=>Number(right===recount)-Number(left===recount));
      void (async()=>{
        for(const index of indices){
          const rule=queue[index],node=nodes[index];
          if(!current()||!node?.isConnected)break;
          if(index>0||issues(rule).length)continue;
          try{
            const count=await window.cfbToolkit.mapperTargets({...targetRequest,rule,countsOnly:true,selectedRows:(rule.playerRows??[]).map(Number)});
            if(!node.isConnected)break;
            node.textContent=(rule.playerRows?.length?count.selectedMatching:count.matchingPlayers).toLocaleString()+' matching players in the updated save.';
            node.hidden=false;
          }catch(error){
            if(current()&&mapperSaveChanged(error)){await refresh();break;}
          }
        }
      })();
    }
    const editConflictRule=index=>{if(!read()[index])return;showStandardPreviewStage(false);edit(index);};
    document.getElementById('run-output').addEventListener('click',event=>{
      const button=event.target.closest('[data-mapper-conflict-rule]');
      if(button)editConflictRule(Number(button.dataset.mapperConflictRule));
    });
    let confirmingCompatibility=false;
    const run=async mode=>{
      if(busy||refreshing)return;
      const preview=state.genericPreviews.get(tool.id);
      if(mode==='apply'&&(!preview?.planId||preview.details?.canApply===false||preview.details?.conflictReview?.pending))return;
      let confirmCompatibility=false;
      if(mode==='apply'&&preview.details.requiresCompatibilityConfirmation){
        if(confirmingCompatibility)return;confirmingCompatibility=true;
        const button=document.getElementById('mapper-apply');button.disabled=true;
        try{confirmCompatibility=await confirmMapperCompatibility(preview);}finally{confirmingCompatibility=false;}
        if(state.page!==tool.id||state.activeSave?.path!==save||state.genericPreviews.get(tool.id)!==preview||!button.isConnected)return;
        button.disabled=false;if(!confirmCompatibility)return;
      }
      const output=mode==='preview'?document.getElementById('mapper-status'):document.getElementById('run-output'),token=beginToolRun(output),page=state.page;
      busy=true;document.getElementById('mapper-preview').disabled=true;document.getElementById('mapper-apply').disabled=true;output.innerHTML=toolLoading('Checking equipment changes…');
      try{const result=await window.cfbToolkit.runTool({toolId:tool.id,savePath:save,mode,options:mode==='preview'?{fingerprint:prepared.fingerprint,mods:JSON.parse(document.getElementById('mapper-mods').value),rules:read()}:{planId:preview.planId,confirmCompatibility}});if(!currentToolRun(output,save,page,token))return;
        if(mode==='preview'){state.genericPreviews.set(tool.id,result);output.innerHTML='';showStandardPreviewStage(true);}else{
          state.genericPreviews.delete(tool.id);
          if(result.status==='completed')captureToolSettings({persist:true});
        }
        renderResult(document.getElementById('run-output'),result);document.getElementById('mapper-apply').disabled=mode!=='preview'||!result.details.canApply;await refreshHistory().catch(()=>{});
      }catch(error){if(currentToolRun(output,save,page,token)){
        if(mapperSaveChanged(error)){await refresh();return;}
        const readable=readableError(error);
        if(/cached result|already been applied|save changed.*preview|source row.*changed|donor file changed/i.test(readable.message))state.genericPreviews.delete(tool.id);
        if(mode==='apply'&&state.genericPreviews.get(tool.id)===preview)renderResult(output,preview);
        showError(readable,output);markRunFailure(output,readable,mode);
        document.getElementById('mapper-apply').disabled=!state.genericPreviews.get(tool.id)?.planId||state.genericPreviews.get(tool.id)?.details?.canApply===false;
      }}finally{busy=false;if(current())document.getElementById('mapper-preview').disabled=noPreview();}
    };
    const updateReview=async(preview,decisions)=>{
      if(state.page!==tool.id||state.activeSave?.path!==save||state.genericPreviews.get(tool.id)!==preview)throw Error('This preview changed. Close this window and run Preview again.');
      let result;
      try{result=await window.cfbToolkit.runTool({toolId:tool.id,savePath:save,mode:'preview',options:{reviewPlanId:preview.planId,reviewDecisions:decisions}});}
      catch(error){if(current()&&mapperSaveChanged(error))await refresh();throw error;}
      if(state.page!==tool.id||state.activeSave?.path!==save||state.genericPreviews.get(tool.id)!==preview)throw Error('This preview changed. Close this window and run Preview again.');
      state.genericPreviews.set(tool.id,result);renderResult(document.getElementById('run-output'),result);document.getElementById('mapper-apply').disabled=!result.details.canApply;await refreshHistory().catch(()=>{});
    };
    const review=preview=>{
      const draft=document.getElementById('run-output')?.focusedMapperDraft;
      const conflictReview={...preview.details.conflictReview,...(draft?{decisions:draft}:{})};
      return openMapperConflictReview({...preview,details:{...preview.details,conflictReview}},decisions=>updateReview(preview,decisions),editConflictRule);
    };
    document.getElementById('run-output').addEventListener('focused-mapper-update',async event=>{
      const output=event.currentTarget,preview=state.genericPreviews.get(tool.id);
      try{await updateReview(preview,event.detail);}catch(error){
        if(!current()||!output.isConnected)return;
        const update=output.querySelector('[data-fr-update-conflicts]');if(update)update.disabled=false;
        const readable=readableError(error);showError(readable,output);markRunFailure(output,readable,'preview');
      }
    });
    document.getElementById('run-output').addEventListener('click',event=>{if(!event.target.closest('[data-mapper-review-conflicts]'))return;const preview=state.genericPreviews.get(tool.id);if(preview?.details?.conflictReview)review(preview);});
    document.querySelector('[data-standard-edit-settings]')?.addEventListener('click',check);
    document.getElementById('mapper-preview').onclick=()=>run('preview');document.getElementById('mapper-apply').onclick=()=>run('apply');
  }catch(error){if(stillActive()){
    const message=readableError(error);
    const stale=mapperSaveChanged(error);
    content.innerHTML=toolHeader(tool)+`<section class="standard-config-workspace mapper-workspace"><p class="notice error" role="alert">${escapeHtml(message.message)}</p><button type="button" class="button" id="mapper-retry">${stale?'Refresh Save':'Retry Preparation'}</button></section>`;
    document.getElementById('mapper-retry').onclick=()=>stale?refreshActiveSaveSettings():equipmentMapperPage(tool,{refreshed});
  }}
}
function confirmMapperCompatibility(preview){
  const count=preview.details.compatibilityWarnings?.length??0;
  const reasons=mapperCompatibilitySummary(preview),brief=reasons.slice(0,3).join(' ')+(reasons.length>3?` Plus ${reasons.length-3} other conflict${reasons.length===4?'':'s'} listed in the preview.`:'');
  const answer=confirmSaveWrite('Apply Equipment with Known Incompatibilities?',`These combinations may clip, overlap or appear incorrectly in-game. ${brief} Apply the reviewed equipment anyway?`,'Apply Anyway',`${count.toLocaleString()} ${count === 1 ? 'player' : 'players'} with known conflicts`);
  document.querySelector('dialog.confirmation-editor[open]')?.classList.add('mapper-compatibility-confirmation');
  return answer;
}
const mapperItemSlotLabel=item=>item.linkedLegs?item.placement+" · Both leg slots":mapperSlotLabel(item.slot);
function mapperVariantLabel(item,prepared,index){
  if(item.catalog)return mapperItemSlotLabel(item)+' · '+MapperEditor.sourceLabels(item,prepared.items).join(' / ');
  const {element,context={}}=JSON.parse(item.configuration),parts=[],name=asset=>prepared.items.find(entry=>entry.asset===asset)?.name??asset;
  for(const [slot,value]of Object.entries(context))parts.push(mapperSlotLabel(slot)+': '+(value?({HandwarmerStyle_Front:'Front',HandwarmerStyle_Back:'Back',HandwarmerStyle_None:'None'})[value.itemAssetName]??name(value.itemAssetName):'None'));
  for(const [key,value]of Object.entries(element))if(!['slotType','itemAssetName'].includes(key))parts.push(key==='blends'?value.map((blend,index)=>'Blend '+(index+1)+': '+Object.entries(blend).map(([name,value])=>name.replace(/([a-z])([A-Z])/g,'$1 $2')+' '+value).join(', ')).join('; '):key.replace(/([a-z])([A-Z])/g,'$1 $2')+': '+JSON.stringify(value));
  return (parts.join(' · ')||'Default saved settings')+' · Item ID: '+element.itemAssetName;
}
const mapperPairedSlot=slot=>({LeftHandWear:'RightHandWear',RightHandWear:'LeftHandWear',LeftShoe:'RightShoe',RightShoe:'LeftShoe',LeftArmWear:'RightArmWear',RightArmWear:'LeftArmWear'})[slot];
function mapperConflictBadge(row){
  const reason=row.compatibilityReason;
  return reason?`<span class="roster-position-change mapper-conflict-badge" data-mapper-conflict role="img" tabindex="0" title="${escapeHtml(reason)}" aria-label="Equipment conflict: ${escapeHtml(reason)}">*</span>`:'';
}
function mapperPreviewExplanation(result){
  const summaries=result.details.ruleSummaries??[],reasons=result.details.impact?.unchangedReasons??[];
  const sourceText=index=>(result.details.ruleSources?.[index]??[]).map(([role,label])=>role+': '+label).join(' · '),sourceMarkup=index=>sourceText(index)?`<small class="mapper-rule-sources">${escapeHtml(sourceText(index))}</small>`:'';
  const rules=summaries.length===1?`<p class="mapper-preview-rule">${escapeHtml(summaries[0])}${sourceMarkup(0)}</p>`:summaries.length?`<details><summary>${summaries.length} equipment rules</summary><ul>${summaries.map((text,index)=>`<li>${escapeHtml(text)}${sourceMarkup(index)}</li>`).join('')}</ul></details>`:'';
  const conflict=result.details.conflictReview;
  const review=result.mode==='preview'&&conflict&&state.page!=='saved-review'?`<section class="mapper-review-entry"><div><strong>${conflict.pending?'Review Equipment Conflicts':'Conflict Choices Reviewed'}</strong><p>${conflict.pending?'Review the proposed outfit changes and available choices for the affected players.':`${conflict.summary.fixed.toLocaleString()} fixed · ${conflict.summary.skipped.toLocaleString()} skipped · ${conflict.summary.anyway.toLocaleString()} kept conflicts`}</p></div><button type="button" class="button secondary" data-mapper-review-conflicts>${conflict.pending?'Review Conflicts':'Edit Choices'}</button></section>`:'';
  return review+rules+(reasons.length?`<details class="mapper-unchanged"><summary>Why players are left unchanged</summary><ul>${reasons.map(item=>`<li>${escapeHtml(item.reason)}: ${item.players.toLocaleString()} player${item.players===1?'':'s'}</li>`).join('')}</ul></details>`:'');
}
function mapperResults(result){
  const conflicts=new Set();for(const player of result.details.blocked??[])for(const match of player.reason.matchAll(/Mappings?\s+(\d+)(?:\s+and\s+(\d+))?/gi))for(const number of [match[1],match[2]])if(number&&Number(number)<=100)conflicts.add(Number(number));
  const links=conflicts.size?'<div class="mapper-conflict-actions" aria-label="Edit conflicting rules">'+[...conflicts].sort((a,b)=>a-b).map(number=>'<button type="button" class="button secondary" data-mapper-conflict-rule="'+(number-1)+'">Edit Rule '+number+'</button>').join('')+'</div>':'';
  return `${mapperPreviewExplanation(result)}${links}${result.details.allocations?.some(item=>item.percentage<100)?`<details><summary>Frequencies by Team</summary><table class="mapper-cap-table"><thead><tr><th>Rule</th><th>Team</th><th>Frequency</th><th>Matching Players</th><th>Players Changing</th></tr></thead><tbody>${result.details.allocations.filter(item=>item.percentage<100).map(item=>`<tr><td>${item.rule}</td><td>${escapeHtml(item.team)}</td><td>${item.percentage}%</td><td>${item.matchedPlayers}</td><td>${item.changedPlayers??item.selectedPlayers}</td></tr>`).join('')}</tbody></table></details>`:''}${equipmentResults(result)}`;}
