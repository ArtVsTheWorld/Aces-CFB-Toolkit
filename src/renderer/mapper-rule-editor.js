/* Presentation adapter: saved rules retain the existing Mapper contract. */
function openMapperRule(prepared,initial,onSave,{action,savePath=state.activeSave?.path,names=new Map(),resume,remember,revalidate,onStale,previewLabel='Preview Rule',canPreview=()=>true,isNew=false}={}){
  const dialog=createConfigurationDialog({title:'Equipment Rule',description:'',eyebrow:'Equipment Mapper',saveLabel:'Save to Queue',className:'mapper-dialog mapper-rule-dialog',toolLayout:true});if(!dialog)return;
  describeMapperSourceContext(dialog,prepared.mods);
  const original=structuredClone(initial),draft=structuredClone(resume?.draft??initial),items=MapperEditor.withCategories(prepared.items),byId=id=>items.find(item=>item.id===id),removable=prepared.removableAssets??[];
  draft.equipmentSourcesReviewed = true;
  const existing=Boolean(initial.sourceId||initial.replacementId);
  if(!isNew&&existing&&draft.pairSides===undefined)draft.pairSides=false;
  let kind=resume?.kind??action??MapperEditor.actionOf(initial,items,removable),
    frequencyEdited=resume?.frequencyEdited??false,allConfirmed=resume?.allConfirmed??(initial.scope==='all'||initial.action==='replace'&&initial.scope===undefined),
    timer,request=0,targetPage=resume?.targetPage??0,visible=[],count=null,targetError='',pending=false,saving=false;
  const selection=resume?.rule??initial;
  const chosen=new Map(resume?.chosen??(initial.playerRows??[]).map(row=>[Number(row),initial.playerIdentities?.find(identity=>Number(identity.row)===Number(row))??{row:Number(row)}]));
  const playerIndex=new Map(prepared.players.map(player=>[player.row,player]));
  const invalidPlayers=()=>[...chosen].filter(([row,identity])=>{
    const player=playerIndex.get(row);return !player||player.player!==identity.player||player.team!==identity.team;
  });
  let missingTeams=(selection.teams??[]).filter(team=>!prepared.teams.includes(team)),missingPositions=(selection.positions??[]).filter(position=>!prepared.positions.includes(position));
  const pickerStates=structuredClone(resume?.pickerStates??{});
  let returnScroll=0;
  const body=dialog.querySelector('.configuration-body'),root=document.createElement('div'),browser=document.createElement('div');root.className='mapper-rule-form';browser.hidden=true;body.append(root,browser);
  let replacementBeforeAssign=resume?.replacementBeforeAssign??null;
  draft.additionalAssignments??=[];
  draft.wearingConditions = MapperEditor.conditions(draft);
  delete draft.wearingItemId;
  delete draft.wearingMatchMode;

  const help=(name,text)=>modelHelpButton(name,text),pickCard=(role,title)=>`<section class="mapper-equipment-card" data-map-card="${role}"><div><h3><span data-map-title="${role}">${title}</span>${role==='source'?` <span data-map-remove-note hidden>${help('Equipment You Can Remove',MapperEditor.removalRestriction)}</span>`:''}</h3><strong data-map-${role}></strong><div class="mapper-equipment-meta"><small data-map-${role}-slot></small><div data-map-${role}-members hidden></div></div></div><button type="button" class="button secondary" data-map-pick="${role}">Choose Item</button></section>`;
  root.innerHTML=`<fieldset class="mapper-action-choices" aria-label="Rule action">${[['replace','Replace Item'],['remove','Remove Item'],['assign','Assign Item']].map(([value,title])=>`<button type="button" class="button secondary" data-map-action="${value}" aria-pressed="false">${title}</button>`).join('')}</fieldset>
    <div class="mapper-flow">${pickCard('source','Current Item')}<span class="mapper-item-arrow" aria-hidden="true">→</span>${pickCard('replacement','Replacement')}</div><p class="notice warning" data-map-slot-warning hidden></p><section class="mapper-editor-section" data-map-bundle hidden><div data-map-assignment-list></div><button type="button" class="button secondary" data-map-add-assignment>Add Another Item</button></section>
  <details class="mapper-recipients tactile-disclosure" data-map-recipients><summary>Players <span data-map-scope-summary>All players</span></summary><div>
    <div class="mapper-filter-grid"><details class="mapper-filter-card tactile-disclosure"><summary>Teams <span data-map-team-summary>All teams</span></summary>${checkboxPicker('mapper-rule-teams','Teams',prepared.teams,'All teams when none are checked.',selection.teams??[])}</details><details class="mapper-filter-card tactile-disclosure"><summary>Positions <span data-map-position-summary>All positions</span></summary>${checkboxPicker('mapper-rule-positions','Positions',[...prepared.positions].sort(positionCompare).map(position=>({value:position,label:localizedPosition(position)})),'All positions when none are checked.',selection.positions??[])}</details></div>
    <div class="notice warning" data-map-missing-filters hidden><p>Some saved teams or positions are unavailable in this save.</p><button type="button" class="button secondary" data-map-clear-missing>Clear Unavailable Filters</button></div>
    <div class="mapper-individual-players"><label class="check-row"><input type="checkbox" data-map-limit-players>Specific Players <small data-map-player-summary></small></label>
    <div data-map-individual-controls hidden><div class="notice warning" data-map-missing-players hidden><strong>Check these player selections</strong><ul></ul><button type="button" class="button secondary" data-map-clear-unavailable>Remove Unavailable Players</button></div><div class="mapper-player-search"><label>Search Players<input type="search" class="input" data-map-target-search placeholder="Player name, team, or position"></label><label class="check-row"><input type="checkbox" data-map-selected-only>Selected Only</label></div><div class="mapper-target-actions"><span data-map-target-count></span><button type="button" class="button secondary" data-map-target-all>Select This Page</button><button type="button" class="button secondary" data-map-target-clear>Clear Players</button></div><div class="mapper-player-pagination"><span data-map-player-page></span><div><button type="button" class="button secondary" data-map-player-prev>Previous</button><button type="button" class="button secondary" data-map-player-next>Next</button></div></div><div class="mapper-target-list" data-map-target-list aria-label="Matching players"></div></div></div>
    <p class="mapper-match-status" data-map-match-status role="status" aria-live="polite"></p><p class="muted" data-map-outside-warning hidden></p><div data-map-all-choice hidden><button type="button" class="button secondary" data-map-use-all>Use All Matches</button></div>
  </div></details>
  <section class="mapper-outfit" aria-labelledby="mapper-outfit-title">
    <header><div><h3 id="mapper-outfit-title">Outfit Conditions</h3><small data-map-conditions-empty>Any outfit</small></div>
      <select data-map-wearing-operator aria-label="Outfit condition matching" hidden>
        <option value="all">Match All (AND)</option><option value="any">Match Any (OR)</option>
      </select>
      <button type="button" class="button secondary" data-map-add-condition>Add Condition</button>
    </header>
    <div class="mapper-condition-list" data-map-condition-list></div>
  </section>
  <details class="mapper-more-options tactile-disclosure"><summary>Rule Options <span data-map-options-summary></span></summary>
    <section class="mapper-pair-settings mapper-editor-section" data-map-pair-section><label data-hand-row>Target sides<select data-qb-hand><option value="">Both sides</option><option value="dominant">QB only · Dominant arm</option><option value="nonDominant">QB only · Non-dominant arm</option></select></label><label class="check-row"><input type="checkbox" data-map-pair>Use paired items ${help('Paired items','Choose a left and right item. Target both sides or use the quarterback’s throwing hand to choose one.')}</label><div class="mapper-pair-choices" data-map-pair-choices><section data-map-existing-pair-label><h4 data-map-source-pair-title>Other Existing Item</h4><strong data-map-source-pair-name></strong><small data-map-source-pair-origin></small><button type="button" class="button secondary" data-map-pick="sourcePair">Choose Item</button></section><section data-map-replacement-pair-label><h4 data-map-replacement-pair-title>Other Replacement Item</h4><strong data-map-replacement-pair-name></strong><small data-map-replacement-pair-origin></small><button type="button" class="button secondary" data-map-pick="replacementPair">Choose Item</button></section></div></section>
    <div class="mapper-options-section">
      <label data-map-match-field>Source Item Color ${help('Source Item Color','Exact color matches the chosen variant. Any color matches other variants of the same item.')}
        <select data-map-mode><option value="asset">Exact Color</option><option value="item">Any Color</option>${selection.matchMode==='exact'?'<option value="exact">Saved Exact Configuration</option>':''}</select>
      </label>
      <label data-map-keep-field>New Item Color ${help('New Item Color','Use Chosen Color applies the picker color. Keep Original Color blocks the change if the catalog has no matching variant. If there is no original color, the picker color is used. Match Player’s Accessories uses the picker color if a suitable match is unavailable.')}
        <select data-map-color><option value="selected">Use Chosen Color</option><option value="current">Keep Original Color</option><option value="accessory">Match Player’s Accessories</option></select>
      </label>
      <div class="mapper-frequency-field">
        <label for="mapper-frequency-number">Matching Players (%)</label>
        <div><input type="range" min="0" max="100" step="1" data-map-cap-slider aria-label="Matching players percentage"><input class="input" id="mapper-frequency-number" type="number" min="0" max="100" step="1" data-map-cap></div>
      </div>
      <label class="check-row mapper-distribution"><input type="checkbox" data-map-fill>Fill to Frequency ${help('Fill to Frequency','Fill to Frequency skips the chance roll. Players who already wear the requested gear leave room for others. Each player counts once.')}</label>
    </div>
  </details>
  <section class="mapper-rule-summary" aria-label="Rule summary"><p data-map-review-operation></p><details class="tactile-disclosure"><summary>Rule Details</summary><dl data-map-review-details></dl></details></section>`;
  const get=selector=>root.querySelector(selector),values=id=>[...get('#'+id).selectedOptions].map(option=>option.value);
  const originalFill=initial.fillToFrequency===true;get('[data-map-cap]').value=resume?.capValue??initial.frequency??initial.replacementCap??100;get('[data-map-fill]').checked=resume?.fill??originalFill;
  get('[data-map-cap-slider]').value = get('[data-map-cap]').value;
  get('[data-map-wearing-operator]').value = draft.wearingOperator ?? 'all';
  get('[data-map-mode]').value=selection.matchMode??'asset';get('[data-map-color]').value=resume?.color??initial.colorMode??(initial.preserveColor?'current':'selected');
  get('[data-map-limit-players]').checked=resume?.limitPlayers??chosen.size>0;
  get('[data-map-recipients]').open=resume?.recipientsOpen??Boolean(missingTeams.length||missingPositions.length||invalidPlayers().length);
  get('[data-map-target-search]').value=resume?.query??'';
  get('[data-map-selected-only]').checked=resume?.selectedOnly??false;
  get('.mapper-more-options').open = resume?.optionsOpen ?? false;
  [...root.querySelectorAll('.mapper-filter-card')].forEach((node,index)=>{node.open=resume?.filterOpen?.[index]??false;});
  const actions=dialog.querySelector('.configuration-footer-actions'),save=actions.querySelector('[data-config-save]'),reset=actions.querySelector('[data-config-reset]');reset.textContent='Reset Rule';
  reset.className='button secondary';
  const closeButton = dialog.querySelector('.configuration-header [data-config-cancel]');
  closeButton.textContent = '×';
  save.className='button secondary';
  const preview=document.createElement('button');preview.type='button';preview.className='button';preview.dataset.mapPreview='';preview.textContent=previewLabel+' →';actions.append(preview);
  dialog.querySelector('[data-config-dirty]').textContent='';
  const error=dialog.querySelector('[data-config-error]'),fail=message=>{error.textContent=message;error.hidden=!message;return !message;};
  function assignsOnlyIntoEmptySlot() {
    if (kind !== 'assign' || draft.additionalAssignments.length || get('[data-map-pair]').checked) return false;
    const slot = byId(draft.replacementId)?.slot;
    const conditions = draft.wearingConditions;
    if (!slot || (conditions.length > 1 && get('[data-map-wearing-operator]').value === 'any')) return false;
    return conditions.some(({id,negated}) => {
      const item = byId(id);
      return !negated && item?.slot === slot && MapperEditor.empty(item);
    });
  }
  const newColor = () => kind === 'remove' || MapperEditor.empty(byId(draft.replacementId)) ||
    (assignsOnlyIntoEmptySlot() && get('[data-map-color]').value === 'current')
    ? 'selected' : get('[data-map-color]').value;
  const collect=()=>{
    const selected=get('[data-map-limit-players]').checked?[...chosen.keys()]:[],teams=values('mapper-rule-teams'),positions=values('mapper-rule-positions');
    const rule={...draft,action:kind==='assign'?'copy':'replace',scope:teams.length||positions.length||selected.length||MapperEditor.conditions(draft).length?'selected':allConfirmed?'all':'selected',teams,positions,playerRows:selected,playerIdentities:selected.map(row=>chosen.get(row)),matchMode:get('[data-map-mode]').value,preserveColor:newColor()==='current',qbHand:get('[data-hand-row]').hidden?undefined:draft.qbHand,preserveSide:initial.preserveSide??true,pairSides:get('[data-map-pair]').checked};
    if(kind!=='assign'||!rule.additionalAssignments.length)delete rule.additionalAssignments;
    if(!rule.wearingConditions.length)delete rule.wearingConditions;
    if(rule.wearingConditions?.length > 1 && get('[data-map-wearing-operator]').value === 'any') rule.wearingOperator = 'any';
    else delete rule.wearingOperator;
    const unavailable = Object.fromEntries(MapperEditor.ruleIds(rule).filter(id => Object.hasOwn(draft.unavailableEquipmentChoices ?? {}, id)).map(id => [id, draft.unavailableEquipmentChoices[id]]));
    if (Object.keys(unavailable).length) rule.unavailableEquipmentChoices = unavailable;
    else delete rule.unavailableEquipmentChoices;
    if(newColor()==='accessory')rule.colorMode='accessory';else delete rule.colorMode;
    const frequency=Number(get('[data-map-cap]').value);Object.assign(rule,MapperEditor.withFrequency(existing?original:{...original,frequency:100},frequencyEdited,frequency,get('[data-map-fill]').checked));if(frequencyEdited)delete rule.replacementCap;
    return rule;
  };
  const snapshot=()=>({
    draft:structuredClone(draft),kind,frequencyEdited,allConfirmed,targetPage,replacementBeforeAssign,pickerStates:structuredClone(pickerStates),scroll:root.hidden?returnScroll:body.scrollTop,
    rule:{...collect(),teams:[...values('mapper-rule-teams'),...missingTeams],positions:[...values('mapper-rule-positions'),...missingPositions]},
    chosen:[...chosen],limitPlayers:get('[data-map-limit-players]').checked,query:get('[data-map-target-search]').value,
    selectedOnly:get('[data-map-selected-only]').checked,color:get('[data-map-color]').value,
    capValue:get('[data-map-cap]').value,fill:get('[data-map-fill]').checked,recipientsOpen:get('[data-map-recipients]').open,optionsOpen:get('.mapper-more-options').open,filterOpen:[...root.querySelectorAll('.mapper-filter-card')].map(node=>node.open)
  });
  dialog.rememberMapperDraft=()=>remember?.(snapshot());
  const itemName=id=>byId(id)?.name??(id?(names.get(id)||MapperEditor.retiredItemLabel(id)||id):'');
  const wearingError=()=>{
    const retired = MapperEditor.conditions(draft).map(({id}) => draft.unavailableEquipmentChoices?.[id]).find(Boolean);
    if (retired) return retired;
    const missing=MapperEditor.conditions(draft).map(condition=>condition.id).find(id=>!byId(id));
    return missing?MapperEditor.retiredItemMessage(missing)||'Replace or remove the unavailable outfit condition.':'';
  };
  const equipmentError=()=>{
    const retired=MapperEditor.retiredRuleMessage({...draft,wearingItemId:undefined,wearingConditions:[],action:kind==='assign'?'copy':'replace',pairSides:get('[data-map-pair]').checked});if(retired)return retired;
    const source=byId(draft.sourceId),replacement=byId(draft.replacementId);
    if(!replacement||replacement.copyable===false||kind!=='assign'&&(!source||source.copyable===false))return 'Choose available equipment from your selected catalog.';
    const restricted=MapperEditor.assignments({...draft,action:kind==='assign'?'copy':'replace',pairSides:get('[data-map-pair]').checked}).map(byId).find(item=>item?.assignmentIssue);
    if(restricted)return restricted.assignmentIssue;
    const slotIssue=kind!=='assign'&&mapperReplacementSlotIssue(source,replacement);
    if(slotIssue)return slotIssue;
    if(kind==='remove'&&!MapperEditor.removeReplacement(source,items,removable))return 'This item has no supported removal option. Choose another item.';
    if(get('[data-map-pair]').checked){const partner=byId(draft.replacementPairId),sourcePartner=byId(draft.sourcePairId);if(!partner||partner.slot!==MapperEditor.pairedSlot(replacement.slot)||kind!=='assign'&&(!sourcePartner||sourcePartner.slot!==MapperEditor.pairedSlot(source.slot)))return 'Choose the existing and replacement item for the other side.';}
    if(kind==='assign'&&draft.additionalAssignments.length){
      const assignments=MapperEditor.assignments({...draft,action:'copy',pairSides:get('[data-map-pair]').checked}).map(byId);
      if(assignments.some(item=>!item||item.copyable===false))return 'Choose available items for the whole bundle.';
      const slots=new Set();
      for(const item of assignments){
        for(const slot of new Set([item.slot,...(item.linkedLegs?['RightLegTattoo']:[]),...Object.keys(item.context??{}),...(item.emptySelection&&item.slot==='WaistWear'?['WaistWearOverride']:[])])){
          if(slots.has(slot))return 'Choose one assignment for '+mapperSlotLabel(slot)+' in this rule.';
          slots.add(slot);
        }
      }
      if(assignments.some(item=>/Tattoo$/.test(item.slot))&&assignments.some(item=>!/Tattoo$/.test(item.slot)))return 'Tattoos apply to every outfit. Put tattoo assignments in a separate rule.';
    }
    return '';
  };
  const playerError=()=>{
    if(wearingError())return wearingError();
    if(missingTeams.length||missingPositions.length)return 'Clear the unavailable saved filters, or select them in a save that contains them.';
    if(get('[data-map-limit-players]').checked&&!chosen.size)return 'Choose at least one player, or turn off Choose Specific Players.';
    if(get('[data-map-limit-players]').checked&&invalidPlayers().length)return 'Review the unavailable players before saving this rule.';
    const rule=collect();if(rule.scope==='selected'&&!rule.teams.length&&!rule.positions.length&&!rule.playerRows.length&&!MapperEditor.conditions(rule).length)return 'Choose a filter or select Use All Matches.';
    return '';
  };
  const review=()=>{
    const rule=collect(),summary=MapperEditor.describe(rule,items),details=[...MapperEditor.sourceSummary(rule,items).map(([role,value])=>[({'Existing':'Existing Item Source','Replacement':'Replacement Source','Only when wearing':'Wearing Item Source','Assign from':'Item Source'})[role]??role+' source',value]),['Players',mapperScopeSummary(rule)],['Only When Wearing',summary.condition||'Any equipment'],...(kind==='assign'?[]:[['Source Item Color',byId(rule.sourceId)?.categorySelection?'Any item in the selected category':mapperMatchLabel(rule.matchMode)]]),['Sides',rule.qbHand?(rule.qbHand==='dominant'?'QB dominant':'QB non-dominant'):rule.pairSides?'Both sides':'Selected side'],...(get('[data-map-keep-field]').hidden?[]:[['New Item Color',rule.colorMode==='accessory'?'Match player’s accessories':rule.preserveColor?'Keep original color':'Use chosen color']]),['Frequency',summary.frequency+'% per team · '+(rule.fillToFrequency?'Fill to Frequency':'Chance roll')],...(byId(rule.replacementId)?.categorySelection?[['Assignment','Spread items evenly across matching players. Team-brand and color settings still apply.']]:[])];
    const incomplete=equipmentError();
    get('.mapper-rule-summary > details').hidden = Boolean(incomplete);
    const scope=rule.teams?.length?rule.teams.join(', ')+' players':'players on any team';
    const recipients=rule.playerRows?.length?`${rule.playerRows.length} selected player${rule.playerRows.length===1?'':'s'}`:scope;
    const positions=rule.positions?.length?' ('+rule.positions.map(localizedPosition).join(', ')+')':'';
    const condition=summary.condition?', '+summary.condition.replace(/^Only/,'only'):'';
    get('[data-map-review-operation]').textContent=incomplete?(draft.sourceId||draft.replacementId?incomplete:'Choose equipment to build your rule.'):`${summary.operation} for ${recipients}${positions}${condition}.`;
    get('[data-map-options-summary]').textContent = [
      `${summary.frequency}% of matches`, rule.fillToFrequency ? 'Fill' : '',
      rule.qbHand ? (rule.qbHand==='dominant'?'QB dominant':'QB non-dominant') : rule.pairSides ? 'Both sides' : '', rule.matchMode === 'item' && kind !== 'assign' ? 'Any source color' : '',
    ].filter(Boolean).join(' · ');
    if(kind==='assign'&&rule.additionalAssignments?.length)details.unshift(['Items in Bundle',MapperEditor.assignments(rule).map(id=>{const item=byId(id);return (item?.name??'Unavailable')+' ('+mapperSlotLabel(item?.slot)+')';}).join(' · ')]);get('[data-map-review-details]').innerHTML=details.map(([label,value])=>`<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
    const blocked=pending||saving||Boolean(incomplete||targetError||playerError());
    save.disabled=blocked;preview.disabled=blocked||!canPreview();
  };
  const targetView=()=>{
    get('[data-map-team-summary]').textContent=values('mapper-rule-teams').length ? values('mapper-rule-teams').length + ' selected' : 'All';
    get('[data-map-position-summary]').textContent=values('mapper-rule-positions').length ? values('mapper-rule-positions').length + ' selected' : 'All';
    get('[data-map-individual-controls]').hidden=!get('[data-map-limit-players]').checked;
    const unavailable=invalidPlayers(),unavailableRows=new Set(unavailable.map(([row])=>row)),notice=get('[data-map-missing-players]');
    notice.hidden=!unavailable.length;
    notice.querySelector('ul').innerHTML=unavailable.slice(0,8).map(([row,identity])=>`<li>${escapeHtml(identity.player??'Player row '+row)}${identity.team?' · '+escapeHtml(identity.team):''}</li>`).join('')+
      (unavailable.length>8?`<li>${unavailable.length-8} more unavailable selections</li>`:'');
    get('[data-map-missing-filters]').hidden=!missingTeams.length&&!missingPositions.length;
    const rule=collect();
    const recipientScoped = rule.teams.length || rule.positions.length || rule.playerRows.length;
    const scoped = recipientScoped || MapperEditor.conditions(rule).length;
    const scopeText = get('[data-map-scope-summary]');
    scopeText.textContent = rule.playerRows.length ? `${rule.playerRows.length} selected` : recipientScoped ? 'Filtered' : allConfirmed || scoped ? 'All players' : 'Choose recipients';
    const needsScope = !allConfirmed && !scoped;
    get('[data-map-all-choice]').hidden = !needsScope;

    get('[data-map-player-summary]').textContent=get('[data-map-limit-players]').checked?`${chosen.size.toLocaleString()} selected`:'';
    get('[data-map-target-count]').textContent=`${chosen.size.toLocaleString()} selected`;
    const limited=get('[data-map-limit-players]').checked;
    get('[data-map-match-status]').textContent=pending?'Checking matching players…':targetError||(!count?'':limited?`${count.selectedMatching.toLocaleString()} of ${chosen.size.toLocaleString()} selected players match.`:`${count.matchingPlayers.toLocaleString()} players match the equipment and filters.`);
    const outside=get('[data-map-outside-warning]');outside.hidden=!get('[data-map-limit-players]').checked||!count?.selectedOutsideFilters;outside.textContent=count?`${count.selectedOutsideFilters} selected players are outside the current filters and will not be changed.`:'';
    if(count){get('[data-map-player-page]').textContent=`${count.totalMatches?count.page*100+1:0}–${Math.min((count.page+1)*100,count.totalMatches)} of ${count.totalMatches.toLocaleString()} · Page ${count.page+1} of ${count.pages}`;get('[data-map-player-prev]').disabled=count.page===0;get('[data-map-player-next]').disabled=count.page+1>=count.pages;}
    get('[data-map-target-all]').disabled=pending||!visible.length;
    const list=get('[data-map-target-list]');
    list.setAttribute('aria-busy',String(pending));
    if(!pending){
      const focusedRow=document.activeElement?.dataset.mapTarget;
      list.innerHTML=visible.map(player=>`<label class="mapper-target-row"><input type="checkbox" data-map-target="${player.row}"${chosen.has(player.row)&&!unavailableRows.has(player.row)?' checked':''}><span>${escapeHtml(player.player)} · ${escapeHtml(player.team)} · ${escapeHtml(localizedPosition(player.position))}${player.outsideFilters?' · Outside filters':''}</span></label>`).join('')||'<p class="muted">No players match this search.</p>';
      if(focusedRow)list.querySelector(`[data-map-target="${CSS.escape(focusedRow)}"]`)?.focus({preventScroll:true});
    }
    review();
  };
  const schedule=(resetPage=true)=>{
    if(resetPage)targetPage=0;clearTimeout(timer);const token=++request;count=null;targetError='';pending=true;targetView();
    const problem=equipmentError()||wearingError();
    if(problem){pending=false;visible=[];targetError=problem;targetView();return;}
    timer=setTimeout(async()=>{
      try{
        const result=await window.cfbToolkit.mapperTargets({savePath,sessionId:prepared.targetSessionId,fingerprint:prepared.fingerprint,rule:collect(),query:get('[data-map-target-search]').value,page:targetPage,selectedRows:[...chosen.keys()],selectedOnly:get('[data-map-selected-only]').checked});
        if(!dialog.isConnected||token!==request)return;count=result;visible=result.rows;targetPage=result.page;pending=false;targetView();
      }catch(error){
        if(!dialog.isConnected||token!==request)return;
        if(onStale&&mapperSaveChanged(error)){void onStale();return;}
        pending=false;visible=[];targetError=readableError(error).message;targetView();
      }
    },180);
  };
  const refresh=()=>{
    const source=byId(draft.sourceId),replacement=byId(draft.replacementId);
    root.querySelectorAll('[data-map-action]').forEach(button=>{
      const active = button.dataset.mapAction === kind;
      button.setAttribute('aria-pressed', String(active));
      button.classList.toggle('secondary', !active);
    });
    get('[data-map-card=source]').hidden=kind==='assign';get('[data-map-card=replacement]').hidden=kind==='remove';get('[data-map-remove-note]').hidden=kind!=='remove';
    const slotWarning=get('[data-map-slot-warning]');
    slotWarning.textContent=kind==='replace'?mapperReplacementSlotIssue(source,replacement):'';
    slotWarning.hidden=!slotWarning.textContent;
    get('[data-map-title=source]').textContent=kind==='remove'?'Item to Remove':'Current Item';
    get('[data-map-title=replacement]').textContent=kind==='assign'?'Item to Assign':'Replacement';
    for(const [role,item]of [['source',source],['replacement',replacement]]){
      get('[data-map-'+role+']').textContent=item?.name??(draft[role+'Id']?'Unavailable: '+(itemName(draft[role+'Id'])||draft[role+'Id']):'Not selected');get('[data-map-'+role+'-slot]').textContent=item?mapperItemSlotLabel(item)+(item.categorySelection?` · ${item.memberIds.length} items`:'')+' · '+MapperEditor.sourceLabels(item,items).join(' / '):'';
      const members=get('[data-map-'+role+'-members]');members.hidden=!item?.categorySelection;members.innerHTML=item?.categorySelection?`<details><summary>Included Items</summary><ul>${item.memberIds.map(id=>`<li>${escapeHtml(byId(id).name)} <span class="mapper-item-source">· ${escapeHtml(MapperEditor.sourceLabels(byId(id),items).join(" / "))}</span></li>`).join('')}</ul></details>`:'';
    }
    get('[data-map-pick=replacement]').disabled=kind==='replace'&&!source;
    get('[data-map-match-field]').hidden=kind==='assign'||source?.categorySelection===true||MapperEditor.empty(source);
    get('[data-map-keep-field]').hidden=kind==='remove'||MapperEditor.empty(replacement);
    const slot=kind==='assign'?replacement?.slot:source?.slot,partnerSlot=MapperEditor.pairedSlot(slot),pairAvailable=Boolean(partnerSlot);get('[data-map-pair-section]').hidden=!pairAvailable;
    const primary=kind==='assign'?replacement:source;
    get('[data-map-pair]').checked=pairAvailable&&(draft.pairSides??Boolean(MapperEditor.pairedItem(primary,items)));
    get('[data-hand-row]').hidden=!get('[data-map-pair]').checked||!/^(Left|Right)(Arm|Elbow|Wrist|Hand)Wear$/.test(slot);
    get('[data-qb-hand]').value=draft.qbHand||'';
    get('[data-map-pair-choices]').hidden=!get('[data-map-pair]').checked;get('[data-map-existing-pair-label]').hidden=kind==='assign';get('[data-map-replacement-pair-label]').hidden=kind==='remove';
    for(const [selected,key,name]of [[source,'sourcePairId','source'],[replacement,'replacementPairId','replacement']]){
      if(partnerSlot&&!draft[key])draft[key]=MapperEditor.pairedItem(selected,items)?.id;
      get('[data-map-'+name+'-pair-title]').textContent=(partnerSlot?mapperSlotLabel(partnerSlot):'Other Side')+(name==='source'?' — Existing':kind==='assign'?' — Assign':' — Replacement');get('[data-map-'+name+'-pair-name]').textContent=byId(draft[key])?.name??(draft[key]?'Unavailable: '+(itemName(draft[key])||draft[key]):'Not selected');get('[data-map-'+name+'-pair-origin]').textContent=MapperEditor.sourceLabels(byId(draft[key]),items).join(' / ');
    }
    if(kind==='remove'){
      if(!draft.replacementId||replacement&&(!MapperEditor.empty(replacement)||replacement.slot!==source?.slot))draft.replacementId=MapperEditor.removeReplacement(source,items,removable)?.id;
      if(get('[data-map-pair]').checked){
        const pairedSource=byId(draft.sourcePairId),pairedReplacement=byId(draft.replacementPairId);
        if(!draft.replacementPairId||pairedReplacement&&(!MapperEditor.empty(pairedReplacement)||pairedReplacement.slot!==pairedSource?.slot))draft.replacementPairId=MapperEditor.removeReplacement(pairedSource,items,removable)?.id;
      }
    }
    get('[data-map-color] option[value=current]').hidden = assignsOnlyIntoEmptySlot();
    if (get('[data-map-color] option[value=current]').hidden && get('[data-map-color]').value==='current') {
      get('[data-map-color]').selectedIndex=0;
    }
    const card=(id,index,role,mode='asset',negated=false)=>{
      const item=byId(id), condition=role==='condition';
      const itemLabel = item?.name ?? 'Unavailable: ' + (itemName(id) || id);
      const supportsColors = condition && item && !MapperEditor.empty(item) && !item.categorySelection;
      const subtitle = item ? [mapperSlotLabel(item.slot), ...MapperEditor.sourceLabels(item,items)].join(' · ') : '';
      const variant = supportsColors ? `<select data-map-condition-color="${index}" aria-label="Color filter for ${escapeHtml(itemLabel)}"><option value="asset" ${mode==='asset'?'selected':''}>Exact Color</option><option value="item" ${mode==='item'?'selected':''}>Any Color</option></select>` : '';
      const polarity = condition ? `<select data-map-condition-negated="${index}" aria-label="Match presence of ${escapeHtml(itemLabel)}"><option value="wearing">Wearing</option><option value="absent" ${negated?'selected':''}>Not Wearing</option></select>` : '';
      return `<div class="mapper-extra-item"><div><strong>${escapeHtml(itemLabel)}</strong><small>${escapeHtml(subtitle)}</small></div><div class="mapper-wearing-actions">${polarity}${variant}<button type="button" class="button secondary" data-map-edit-${role}="${index}" aria-label="Edit ${escapeHtml(itemLabel)}">Edit</button><button type="button" class="button secondary" data-map-drop-${role}="${index}" aria-label="Remove ${escapeHtml(itemLabel)}">Remove</button></div></div>`;
    };
    get('[data-map-bundle]').hidden=kind!=='assign'||!replacement;
    get('[data-map-assignment-list]').innerHTML=draft.additionalAssignments.map((id,index)=>card(id,index,'assign')).join('');
    const operator = get('[data-map-wearing-operator]');
    operator.hidden = draft.wearingConditions.length < 2;
    get('[data-map-conditions-empty]').hidden = draft.wearingConditions.length > 0;
    get('[data-map-condition-list]').innerHTML=draft.wearingConditions.map(({id,matchMode,negated},index)=>
      (index ? `<span class="mapper-condition-join">${operator.value==='any'?'OR':'AND'}</span>` : '') + card(id,index,'condition',matchMode,negated)).join('');
    get('[data-map-add-assignment]').disabled=draft.additionalAssignments.length>=12;
    get('[data-map-add-condition]').disabled=draft.wearingConditions.length>=13;
    targetView();
  };
  function pick(role,button,index=null){
    const partner=role.endsWith('Pair'),source=byId(draft.sourceId),replacement=byId(draft.replacementId);
    const slot=partner?MapperEditor.pairedSlot(kind==='assign'?replacement?.slot:source?.slot):role==='replacement'&&kind!=='assign'?source?.slot:null;
    const condition=role==='extraCondition',extraAssignment=role==='extraAssign';
    const choosingTarget=['replacement','replacementPair','extraAssign'].includes(role);
    const title={source:kind==='remove'?'Choose Item to Remove':'Choose Existing Item',replacement:kind==='assign'?'Choose Item to Assign':'Choose Replacement',wearing:'Choose Outfit Condition',sourcePair:'Choose Other Existing Item',replacementPair:kind==='assign'?'Choose Other Item to Assign':'Choose Other Replacement',extraAssign:'Choose Another Item to Assign',extraCondition:'Choose Outfit Condition'}[role];
    const assignedSlots=new Set([...(extraAssignment?[draft.replacementId,...(get('[data-map-pair]').checked?[draft.replacementPairId]:[])]:[]),
      ...draft.additionalAssignments.filter((_,n)=>!extraAssignment||n!==index)].map(id=>byId(id)?.slot));
    returnScroll=body.scrollTop;root.hidden=true;browser.hidden=false;browser.replaceChildren();
    const restore=()=>{browser.hidden=true;root.hidden=false;body.scrollTop=returnScroll;if(button.isConnected)button.focus({preventScroll:true});else get(condition?'[data-map-add-condition]':'[data-map-add-assignment]').focus({preventScroll:true});};
    mountMapperPicker(dialog,browser,prepared,{title,description:condition?'Choose gear or an empty slot.':partner?'Select the item for '+mapperSlotLabel(slot)+'.':role==='replacement'||extraAssignment?'Choose the new item or clear an optional slot.':'Choose an item or an empty slot.',slot,
      includeHistorical:!choosingTarget,
      filter:item=>{
        if(choosingTarget&&item.assignmentIssue)return false;
        if(kind==='remove'&&!condition)return Boolean(MapperEditor.removeReplacement(item,items,removable));
        if(kind==='assign'&&['replacement','replacementPair','extraAssign'].includes(role)&&assignedSlots.has(item.slot))return false;
        return true;
      },state:pickerStates[role]??={},onCancel:restore,onChoose:choice=>{
      if (draft.unavailableEquipmentChoices?.[choice.id]) delete draft.unavailableEquipmentChoices[choice.id];
      if(extraAssignment){
        if(index===null)draft.additionalAssignments.push(choice.id);else draft.additionalAssignments[index]=choice.id;
      }else if(role==='extraCondition'){
        if(index===null)draft.wearingConditions.push({id:choice.id,matchMode:'asset'});else draft.wearingConditions[index]={...draft.wearingConditions[index],id:choice.id,matchMode:MapperEditor.empty(choice)||choice.categorySelection?'asset':draft.wearingConditions[index].matchMode};
      }else{
        draft[{source:'sourceId',replacement:'replacementId',sourcePair:'sourcePairId',replacementPair:'replacementPairId'}[role]]=choice.id;
        if(role==='source'){delete draft.sourcePairId;if(byId(draft.replacementId)?.slot!==choice.slot){delete draft.replacementId;delete draft.replacementPairId;}}
        if(role==='replacement')delete draft.replacementPairId;
      }
      refresh();restore();count=null;
      schedule();
    }});body.scrollTop=0;
  }
  root.querySelectorAll('[data-map-pick]').forEach(button=>button.onclick=()=>pick(button.dataset.mapPick,button));
  get('[data-map-add-assignment]').onclick=event=>pick('extraAssign',event.currentTarget);
  get('[data-map-add-condition]').onclick=event=>pick('extraCondition',event.currentTarget);
  get('[data-map-wearing-operator]').onchange=()=>{refresh();schedule();};
  for(const [name,key,role]of [['assign','additionalAssignments','extraAssign'],['condition','wearingConditions','extraCondition']]){
    const list=get(name==='assign'?'[data-map-assignment-list]':'[data-map-condition-list]');
    list.onclick=event=>{
      const edit=event.target.closest('[data-map-edit-'+name+']'),drop=event.target.closest('[data-map-drop-'+name+']');
      if(edit)pick(role,edit,Number(edit.getAttribute('data-map-edit-'+name)));
      if(drop){
        const index = Number(drop.getAttribute('data-map-drop-'+name));
        draft[key].splice(index,1);
        refresh();
        (list.querySelector(`[data-map-edit-${name}="${index}"]`) ?? get(name==='condition'?'[data-map-add-condition]':'[data-map-add-assignment]')).focus();
        count=null;
        schedule();
      }
    };
  }
  get('[data-map-condition-list]').onchange=event=>{
    const input=event.target;
    if(input.matches('[data-map-condition-color]'))draft.wearingConditions[Number(input.dataset.mapConditionColor)].matchMode=input.value;
    else if(input.matches('[data-map-condition-negated]')){
      const condition=draft.wearingConditions[Number(input.dataset.mapConditionNegated)];
      if(input.value==='absent')condition.negated=true;
      else delete condition.negated;
    }else return;
    schedule();
  };
  root.querySelectorAll('[data-map-action]').forEach(button=>button.onclick=()=>{
    const nextKind=button.dataset.mapAction;if(nextKind===kind)return;
    if(nextKind==='assign'){
      replacementBeforeAssign={id:draft.replacementId,pairId:draft.replacementPairId};
      if(byId(draft.sourceId)){draft.replacementId=draft.sourceId;draft.replacementPairId=draft.sourcePairId;}
      if(original.action!=='copy')allConfirmed=false;
    }else if(kind==='assign'){
      // Keep the visible assigned item when returning to Existing Item, while
      // restoring the replacement draft if it still fits the selected slot.
      draft.sourceId=draft.replacementId;draft.sourcePairId=draft.replacementPairId;
      const previous=byId(replacementBeforeAssign?.id),source=byId(draft.sourceId);
      draft.replacementId=previous&&previous.slot===source?.slot?previous.id:undefined;
      draft.replacementPairId=draft.replacementId?replacementBeforeAssign?.pairId:undefined;
    }
    kind=nextKind;visible=[];refresh();schedule();
  });
  get('[data-qb-hand]').onchange=event=>{draft.qbHand=event.target.value;refresh();schedule();};
  get('[data-map-pair]').onchange=event=>{draft.pairSides=event.target.checked;refresh();schedule();};
  get('[data-map-limit-players]').onchange=()=>{targetView();schedule();};get('[data-map-target-search]').oninput=()=>schedule();get('[data-map-selected-only]').onchange=()=>schedule();
  get('[data-map-target-list]').onchange=event=>{const player=visible.find(player=>player.row===Number(event.target.dataset.mapTarget));if(!player)return;if(event.target.checked)chosen.set(player.row,{row:player.row,player:player.player,team:player.team});else chosen.delete(player.row);schedule(false);};
  get('[data-map-target-all]').onclick=()=>{visible.forEach(({row,player,team})=>chosen.set(row,{row,player,team}));schedule(false);};get('[data-map-target-clear]').onclick=()=>{chosen.clear();schedule(false);};
  get('[data-map-clear-unavailable]').onclick=()=>{for(const [row] of invalidPlayers())chosen.delete(row);if(!chosen.size){get('[data-map-limit-players]').checked=false;allConfirmed=false;}schedule();};
  get('[data-map-player-prev]').onclick=()=>{targetPage--;schedule(false);};get('[data-map-player-next]').onclick=()=>{targetPage++;schedule(false);};
  get('[data-map-use-all]').onclick=()=>{allConfirmed=true;targetView();schedule();};get('[data-map-clear-missing]').onclick=()=>{missingTeams=[];missingPositions=[];targetView();schedule();};
  for(const id of ['mapper-rule-teams','mapper-rule-positions'])get('#'+id).addEventListener('change',()=>schedule());
  get('[data-map-mode]').onchange=()=>schedule();get('[data-map-color]').onchange=()=>review();
  get('[data-map-cap-slider]').oninput = event => {
    const field = get('[data-map-cap]');
    field.value = event.target.value;
    field.dispatchEvent(new Event('input'));
  };
  get('[data-map-cap]').addEventListener('input', event => {
    if (event.target.value !== '' && event.target.validity.valid) get('[data-map-cap-slider]').value = event.target.value;
  });
  for(const selector of ['[data-map-cap]','[data-map-fill]'])get(selector).addEventListener('input',()=>{frequencyEdited=Number(get('[data-map-cap]').value)!==(initial.frequency??initial.replacementCap??100)||get('[data-map-fill]').checked!==originalFill;review();});
  reset.onclick=()=>{dialog.closeEditor();openMapperRule(prepared,{action:kind==='assign'?'copy':'replace',matchMode:'asset',scope:kind==='assign'?'selected':'all'},onSave,{action:kind,savePath,names,remember,onStale,revalidate,previewLabel,canPreview});};
  const saveRule=async startPreview=>{
    if(saving||!fail(equipmentError()||playerError()||targetError))return;
    const frequency=Number(get('[data-map-cap]').value);
    if(get('[data-map-cap]').value.trim()===''||!Number.isInteger(frequency)||frequency<0||frequency>100){fail('Enter a whole frequency from 0 to 100.');return;}
    const rule=collect();
    saving=true;review();
    try {
      const stale=revalidate?!(await revalidate()):false;
      if(!dialog.isConnected||state.activeSave?.path!==savePath)return;
      if(stale&&onStale){await onStale();return;}
      dialog.closeEditor();
      onSave(rule,{stale,preview:startPreview});
    } catch(error){
      if(dialog.isConnected)fail(readableError(error).message);
    } finally {
      saving=false;if(dialog.isConnected)review();
    }
  };
  save.onclick=()=>saveRule(false);preview.onclick=()=>saveRule(true);
  const close=dialog.closeEditor;dialog.closeEditor=()=>{clearTimeout(timer);request++;close();};
  bindCheckboxPickers(root);bindModelHelp(root);refresh();
  if(!equipmentError())schedule(false);
  dialog.showModal();
  body.scrollTop=resume?.scroll??0;
}
