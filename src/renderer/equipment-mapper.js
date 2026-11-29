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
    hint.textContent='Select CFB27 Unlocked above to enable this option.';
    (row.querySelector('.ui-option-copy')??row.querySelector('span')??row).append(hint);
  }
  hint.hidden=!ace.disabled;
  if(ace.disabled)ace.setAttribute('aria-describedby',hint.id);
  else ace.removeAttribute('aria-describedby');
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
const mapperMatchLabel=mode=>({exact:'Exact Configuration',asset:'Same Item',item:'Same Item · Any Color'})[mode]??'Same Item';
const mapperSaveSessions=new Map();
let mapperMounted,mapperPageRequest=0;
const mapperSaveKey=save=>String(save??'').replaceAll('\\','/').toLowerCase();
const mapperSaveChanged=error=>/equipment (?:list changed|library is out of date)|save changed|source row.*changed/i.test(readableError(error).message);
function rememberMapperDraft(){
  document.querySelector('dialog.mapper-rule-dialog[open]')?.rememberMapperDraft?.();
}
function resetMapperSession(){
  const dialog=document.querySelector('dialog.mapper-rule-dialog[open]');
  if(dialog)dialog.rememberMapperDraft=null;
  mapperSaveSessions.delete(mapperSaveKey(state.activeSave?.path));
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
    if(!items.has(id)||items.get(id).copyable===false)issues.push(role+' unavailable'+(id?': '+(names.get(id)??id):'.'));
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

async function equipmentMapperPage(tool,chosenMods=null,{refreshed=false,recount=null}={}){
  const request=++mapperPageRequest;
  mapperMounted=null;
  if(!state.activeSave?.path){content.innerHTML=toolHeader(tool)+inputCard();bindCommon();return;}
  let mods=chosenMods;try{mods??=JSON.parse(state.toolSettings.get(tool.id)?.['mapper-mods']??'null');}catch{}
  if(!mods?.confirmed){
    content.innerHTML=toolHeader(tool)+`<section class="standard-config-workspace tool-ui ui-other-workspace mapper-mod-workspace"><section class="ui-section"><header class="ui-section-heading"><h2>Mods You Use ${modelHelpButton('Mods You Use','Select the equipment mods installed for this dynasty. Leave all boxes unchecked to use only base-game equipment.')}</h2></header><div class="ui-option-group quickstart-mod-options" data-mapper-mod-list></div></section><p class="notice warning" data-equipment-collisions role="status" hidden></p><p class="ui-intro">Leave these off for an unmodded game.</p><div class="tool-command-bar actions"><button class="button" id="mapper-confirm-mods">Continue to Mapper</button></div></section>`;
    for(const [key,title,help]of [['unlocked','CFB27 Unlocked v0.99+','Show equipment from CFB27 Unlocked v0.99+ by Orckestra.'],['ace','Ace’s Equipment Additions',EquipmentCollisions.aceHelp],['raw','RAW Accessories v3.2.1+','Show equipment from RAW Accessories v3.2.1+ by Delonte RAW.'],['eljax','GameDay Gear v2.0+','Show equipment from GameDay Gear v2.0+ by ElJax YT (Equipment Truck).'],['specter','Specter’s Helmets & Visors',EquipmentCollisions.specterHelp]]){
      const input=document.createElement('input');input.type='checkbox';input.id='mapper-mod-'+key;input.dataset.mapperMod=key;input.checked=mods?.[key]===true;
      content.querySelector('[data-mapper-mod-list]').append(ToolkitUI.choice(input,{title,help}));
    }
    bindCommon();
    const modControls=[...content.querySelectorAll('[data-mapper-mod]')],warning=content.querySelector('[data-equipment-collisions]');
    const refreshWarning=()=>showEquipmentCollisionWarning(warning,Object.fromEntries(modControls.map(input=>[input.dataset.mapperMod,input.checked])));
    bindAceModDependency(document.getElementById('mapper-mod-ace'),document.getElementById('mapper-mod-unlocked'));
    for(const input of modControls)input.addEventListener('change',refreshWarning);
    refreshWarning();
    document.getElementById('mapper-confirm-mods').onclick=()=>{const value={confirmed:true,...Object.fromEntries([...content.querySelectorAll('[data-mapper-mod]')].map(input=>[input.dataset.mapperMod,input.checked]))};state.toolSettings.set(tool.id,{...state.toolSettings.get(tool.id),'mapper-mods':JSON.stringify(value)});equipmentMapperPage(tool,value);};return;
  }
  const save=state.activeSave?.path;
  const key=mapperSaveKey(save);
  if(!mapperSaveSessions.has(key))mapperSaveSessions.set(key,{rules:state.toolSettings.get(tool.id)?.['mapper-rules']??'[]',draft:null,names:new Map()});
  const session=mapperSaveSessions.get(key);
  if(!save){content.innerHTML=toolHeader(tool)+inputCard();bindCommon();return;}
  content.innerHTML=toolHeader(tool)+`<section class="card section">${toolLoading('Loading equipment catalog and players…')}</section>`;
  try{
    const prepared=await window.cfbToolkit.prepareTool({toolId:tool.id,savePath:save,options:{mods}});if(state.page!==tool.id||state.activeSave?.path!==save||request!==mapperPageRequest)return;
    state.prepared.set(`${tool.id}|${save}`,prepared);
    const stored=session.rules, fingerprintChanged=session.fingerprint&&session.fingerprint!==prepared.fingerprint;
    session.fingerprint=prepared.fingerprint;
    if(fingerprintChanged)state.genericPreviews.delete(tool.id);
    const catalogItems=new Map(MapperEditor.withCategories(prepared.items).map(item=>[item.id,item]));
    const playersByRow=new Map(prepared.players.map(player=>[player.row,player]));
    for(const [id,item] of catalogItems)session.names.set(id,item.name);
    state.toolSettings.set(tool.id,{...state.toolSettings.get(tool.id),'mapper-rules':stored,'mapper-mods':JSON.stringify(mods)});
    const modNames=[['unlocked','Unlocked'],['raw','RAW Accessories'],['eljax','GameDay Gear'],['ace','Ace’s Equipment Additions'],['specter','Specter’s Helmets & Visors']].filter(([key])=>mods[key]).map(([,name])=>name);
    content.innerHTML=toolHeader(tool)+`<section class="standard-config-workspace"><div class="tool-workbench mapper-workbench stage-settings-workbench"><div class="tool-config-stack">
      <section class="mapper-mod-summary"><div><strong>${escapeHtml(['CFB 27 Equipment',...modNames].join(' · '))}</strong><p>${prepared.groups.length.toLocaleString()} catalog items · ${prepared.players.length.toLocaleString()} rostered players</p></div><div class="mapper-library-actions"><button type="button" class="button secondary" id="mapper-browse">Browse Equipment</button><button type="button" class="button secondary" id="mapper-reload">Change Mods</button></div></section>
      <p class="notice warning" data-equipment-collisions role="status" hidden></p>
      <section class="ops-section"><header class="ops-section-header"><span class="step-number">1</span><div><h2>Equipment Rules</h2><p>Replace, remove or assign equipment. Each rule uses the original outfit.</p></div><button type="button" class="button" id="mapper-add">Add Rule</button></header><div class="ops-section-body"><input id="mapper-mods" type="hidden" value="${escapeHtml(JSON.stringify(mods))}"><input id="mapper-rules" type="hidden" value="${escapeHtml(stored)}"><div id="mapper-queue"></div>${prepared.issues.length?`<details class="mapper-diagnostics"><summary>${prepared.issues.length} saved records could not be read</summary><ul>${prepared.issues.map(issue=>`<li>${escapeHtml(issue.player)}: ${escapeHtml(issue.reason)}</li>`).join('')}</ul></details>`:''}</div></section>
      <div id="mapper-status" role="status">${refreshed||fingerprintChanged?'<p class="notice">Save updated. Rules kept. Run a new Preview before Apply.</p>':''}</div><div class="tool-command-bar actions"><button class="button" id="mapper-preview">Preview Changes →</button></div></div></div></section>${standardPreviewWorkspace('Equipment Mapping Preview','Review the changed items before applying.','mapper-apply')}`;
    showEquipmentCollisionWarning(content.querySelector('[data-equipment-collisions]'),prepared.mods);
    const control=document.getElementById('mapper-rules'),read=()=>{try{const rules=JSON.parse(control.value);return Array.isArray(rules)?rules:[];}catch{return [];}};
    const issues=rule=>mapperRuleIssues(rule,catalogItems,playersByRow,prepared,session.names);
    const noPreview=()=>!read().length||read().some(rule=>issues(rule).length);
    const update=()=>{
      session.rules=control.value;
      document.getElementById('mapper-queue').innerHTML=read().map((rule,index)=>{
        const summary=MapperEditor.describe(rule,prepared.items),problems=issues(rule);
        return `<article class="mapper-rule-row"><span class="mapper-rule-number">${index+1}</span><div><strong>${escapeHtml(summary.sentence)}</strong>${problems.length?`<div class="mapper-retired-warning" role="alert"><strong>Check this rule</strong><ul>${problems.slice(0,8).map(problem=>`<li>${escapeHtml(problem)}</li>`).join('')}${problems.length>8?`<li>${problems.length-8} more selections need review.</li>`:''}</ul></div>`:''}<p data-mapper-recount="${index}" hidden></p><p class="mapper-rule-sources">${escapeHtml(mapperRuleSources(rule,prepared.items))}</p><p>${escapeHtml(mapperScopeSummary(rule))}</p><small>${summary.frequency}% per team · ${rule.fillToFrequency?'Fill to Frequency':'Chance roll'}${rule.pairSides?' · Both sides':''}${rule.colorMode==='accessory'?' · Match accessory colors':rule.preserveColor?' · Keep current colors':''}</small></div><div class="mapper-rule-actions"><button type="button" class="button secondary" data-mapper-edit="${index}">Edit</button><button type="button" class="button secondary" data-mapper-duplicate="${index}">Duplicate</button><button type="button" class="button secondary" data-mapper-remove="${index}" aria-label="Remove rule ${index+1}">Remove</button></div></article>`;
      }).join('')||'<div class="mapper-empty">Add a rule to choose the equipment and players you want to change.</div>';
      document.getElementById('mapper-preview').disabled=noPreview();document.getElementById('mapper-apply').disabled=true;state.genericPreviews.delete(tool.id);
    };
    let refreshing=false,busy=false,checking=false;
    const current=()=>state.page===tool.id&&state.activeSave?.path===save&&control.isConnected&&!state.saveLoading;
    const targetRequest={savePath:save,sessionId:prepared.targetSessionId,fingerprint:prepared.fingerprint};
    const refresh=async (afterSave=null)=>{
      if(!current()||refreshing)return;
      refreshing=true;
      rememberMapperDraft();
      closeConfigurationDialogs();
      state.genericPreviews.delete(tool.id);
      await equipmentMapperPage(tool,mods,{refreshed:true,recount:afterSave});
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
      openMapperRule(prepared,starting,(rule,{stale=false}={})=>{
        const rules=read(),savedIndex=index??rules.length;
        if(index===null)rules.push(rule);else rules[index]=rule;
        session.draft=null;
        control.value=JSON.stringify(rules);
        control.dispatchEvent(new Event('change',{bubbles:true}));
        if(stale)void refresh(savedIndex);
      },{
        savePath:save,names:session.names,resume,
        remember:editor=>{session.draft={index,initial:starting,editor};},
        revalidate:async()=>current()&&(await window.cfbToolkit.mapperTargets({...targetRequest,checkOnly:true})).current,
        onStale:refresh
      });
    };
    document.getElementById('mapper-reload').onclick=()=>equipmentMapperPage(tool,{...mods,confirmed:false});
    document.getElementById('mapper-add').onclick=()=>edit(null,{action:'replace',matchMode:'asset',scope:'all'});
    document.getElementById('mapper-browse').onclick=()=>openMapperBrowser(prepared,item=>edit(null,{action:'replace',sourceId:item.id,matchMode:'asset',scope:'all',pairSides:/^(Left|Right)HandWear$/.test(item.slot)}));
    document.getElementById('mapper-queue').onclick=event=>{const button=event.target.closest('[data-mapper-edit],[data-mapper-duplicate],[data-mapper-remove]');if(!button)return;if(button.dataset.mapperEdit!==undefined)edit(Number(button.dataset.mapperEdit));else if(button.dataset.mapperDuplicate!==undefined)edit(null,structuredClone(read()[Number(button.dataset.mapperDuplicate)]));else{control.value=JSON.stringify(read().filter((_,index)=>index!==Number(button.dataset.mapperRemove)));control.dispatchEvent(new Event('change',{bubbles:true}));}};
    control.addEventListener('change',update);bindCommon();restoreToolSettings();update();
    if(session.draft){
      const saved=session.draft;session.draft=null;
      edit(saved.index,saved.initial,saved.editor);
    }
    if(refreshed||fingerprintChanged){
      const queue=read(),nodes=[...content.querySelectorAll('[data-mapper-recount]')];
      const indices=queue.map((_,index)=>index);
      if(Number.isInteger(recount))indices.sort((left,right)=>Number(right===recount)-Number(left===recount));
      void (async()=>{
        for(const index of indices){
          const rule=queue[index],node=nodes[index];
          if(!current()||!node?.isConnected)break;
          if(issues(rule).length)continue;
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
    document.getElementById('run-output').addEventListener('click',event=>{const button=event.target.closest('[data-mapper-conflict-rule]');if(!button)return;const index=Number(button.dataset.mapperConflictRule);if(!read()[index])return;showStandardPreviewStage(false);edit(index);});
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
        if(mode==='preview'){state.genericPreviews.set(tool.id,result);output.innerHTML='';showStandardPreviewStage(true);}else state.genericPreviews.delete(tool.id);
        renderResult(document.getElementById('run-output'),result);document.getElementById('mapper-apply').disabled=mode!=='preview'||!result.details.canApply;if(mode==='preview'&&result.details.conflictReview?.pending)review(result);await refreshHistory().catch(()=>{});
      }catch(error){if(currentToolRun(output,save,page,token)){
        if(mapperSaveChanged(error)){await refresh();return;}
        const readable=readableError(error);
        if(/cached result|already been applied|save changed.*preview|source row.*changed|donor file changed/i.test(readable.message))state.genericPreviews.delete(tool.id);
        if(mode==='apply'&&state.genericPreviews.get(tool.id)===preview)renderResult(output,preview);
        showError(readable,output);markRunFailure(output,readable,mode);
        document.getElementById('mapper-apply').disabled=!state.genericPreviews.get(tool.id)?.planId||state.genericPreviews.get(tool.id)?.details?.canApply===false;
      }}finally{busy=false;if(current())document.getElementById('mapper-preview').disabled=noPreview();}
    };
    const review=preview=>openMapperConflictReview(preview,async decisions=>{
      if(state.page!==tool.id||state.activeSave?.path!==save||state.genericPreviews.get(tool.id)!==preview)throw Error('This preview changed. Close this window and run Preview again.');
      let result;
      try{result=await window.cfbToolkit.runTool({toolId:tool.id,savePath:save,mode:'preview',options:{reviewPlanId:preview.planId,reviewDecisions:decisions}});}
      catch(error){if(current()&&mapperSaveChanged(error))await refresh();throw error;}
      if(state.page!==tool.id||state.activeSave?.path!==save||state.genericPreviews.get(tool.id)!==preview)throw Error('This preview changed. Close this window and run Preview again.');
      state.genericPreviews.set(tool.id,result);renderResult(document.getElementById('run-output'),result);document.getElementById('mapper-apply').disabled=!result.details.canApply;await refreshHistory().catch(()=>{});
    });
    document.getElementById('run-output').addEventListener('click',event=>{if(!event.target.closest('[data-mapper-review-conflicts]'))return;const preview=state.genericPreviews.get(tool.id);if(preview?.details?.conflictReview)review(preview);});
    document.querySelector('[data-standard-edit-settings]')?.addEventListener('click',check);
    document.getElementById('mapper-preview').onclick=()=>run('preview');document.getElementById('mapper-apply').onclick=()=>run('apply');
  }catch(error){if(state.page===tool.id&&state.activeSave?.path===save)showError(readableError(error));}
}
function confirmMapperCompatibility(preview){
  const count=preview.details.compatibilityWarnings?.length??0;
  const reasons=mapperCompatibilitySummary(preview),brief=reasons.slice(0,3).join(' ')+(reasons.length>3?` Plus ${reasons.length-3} other conflict${reasons.length===4?'':'s'} listed in the preview.`:'');
  const answer=appConfirm('Apply Equipment with Known Incompatibilities?',`${count.toLocaleString()} player${count===1?' has':'s have'} equipment combinations that may clip, overlap or appear incorrectly in-game. ${brief} Apply the reviewed equipment anyway?`,'Apply Anyway','A backup will be created. The equipment shown in this preview will be applied.');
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
  const review=result.mode==='preview'&&result.details.conflictReview&&state.page!=='saved-review'?`<section class="mapper-review-entry"><div><strong>${result.details.conflictReview.pending?'Review Equipment Conflicts':'Conflict Choices Reviewed'}</strong><p>${result.details.conflictReview.pending?'Choose Skip, Apply Anyway, or review a proposed outfit fix.':`${result.details.conflictReview.summary.fixed.toLocaleString()} fixed · ${result.details.conflictReview.summary.skipped.toLocaleString()} skipped · ${result.details.conflictReview.summary.anyway.toLocaleString()} apply anyway`}</p></div><button type="button" class="button secondary" data-mapper-review-conflicts>${result.details.conflictReview.pending?'Review Conflicts':'Edit Choices'}</button></section>`:'';
  return review+rules+(reasons.length?`<details class="mapper-unchanged"><summary>Why players are left unchanged</summary><ul>${reasons.map(item=>`<li>${escapeHtml(item.reason)}: ${item.players.toLocaleString()} player${item.players===1?'':'s'}</li>`).join('')}</ul></details>`:'');
}
function mapperResults(result){
  const conflicts=new Set();for(const player of result.details.blocked??[])for(const match of player.reason.matchAll(/Mappings?\s+(\d+)(?:\s+and\s+(\d+))?/gi))for(const number of [match[1],match[2]])if(number&&Number(number)<=100)conflicts.add(Number(number));
  const links=conflicts.size?'<div class="mapper-conflict-actions" aria-label="Edit conflicting rules">'+[...conflicts].sort((a,b)=>a-b).map(number=>'<button type="button" class="button secondary" data-mapper-conflict-rule="'+(number-1)+'">Edit Rule '+number+'</button>').join('')+'</div>':'';
  return `${mapperPreviewExplanation(result)}${links}${result.details.allocations?.some(item=>item.percentage<100)?`<details><summary>Frequencies by Team</summary><table class="mapper-cap-table"><thead><tr><th>Rule</th><th>Team</th><th>Frequency</th><th>Matching Players</th><th>Players Changing</th></tr></thead><tbody>${result.details.allocations.filter(item=>item.percentage<100).map(item=>`<tr><td>${item.rule}</td><td>${escapeHtml(item.team)}</td><td>${item.percentage}%</td><td>${item.matchedPlayers}</td><td>${item.changedPlayers??item.selectedPlayers}</td></tr>`).join('')}</tbody></table></details>`:''}${equipmentResults(result)}`;}
