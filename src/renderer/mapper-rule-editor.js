/* Presentation adapter: saved rules retain the existing Mapper contract. */
function openMapperRule(prepared,initial,onSave,{action,savePath=state.activeSave?.path,names=new Map(),resume,remember,revalidate,onStale}={}){
  const dialog=createConfigurationDialog({title:'Equipment Rule',description:'Choose the equipment, choose the players, then review your rule.',eyebrow:'Equipment Mapper',saveLabel:'Save Rule',className:'mapper-dialog mapper-rule-dialog',toolLayout:true});if(!dialog)return;
  const original=structuredClone(initial),draft=structuredClone(resume?.draft??initial),items=MapperEditor.withCategories(prepared.items),byId=id=>items.find(item=>item.id===id),removable=prepared.removableAssets??[];
  const existing=Boolean(initial.sourceId||initial.replacementId);
  if(existing&&draft.pairSides===undefined)draft.pairSides=false;
  let kind=resume?.kind??action??MapperEditor.actionOf(initial,items,removable),step=0,
    frequencyEdited=resume?.frequencyEdited??false,allConfirmed=resume?.allConfirmed??(initial.scope==='all'||initial.action==='replace'&&initial.scope===undefined),
    timer,request=0,targetPage=resume?.targetPage??0,visible=[],count=null,targetError='',pending=false,saving=false;
  const selection=resume?.rule??initial;
  const chosen=new Map(resume?.chosen??(initial.playerRows??[]).map(row=>[Number(row),initial.playerIdentities?.find(identity=>Number(identity.row)===Number(row))??{row:Number(row)}]));
  const playerIndex=new Map(prepared.players.map(player=>[player.row,player]));
  const invalidPlayers=()=>[...chosen].filter(([row,identity])=>{
    const player=playerIndex.get(row);return !player||player.player!==identity.player||player.team!==identity.team;
  });
  let missingTeams=(selection.teams??[]).filter(team=>!prepared.teams.includes(team)),missingPositions=(selection.positions??[]).filter(position=>!prepared.positions.includes(position));
  const pickerStates={},scrolls=[0,0,0],body=dialog.querySelector('.configuration-body'),root=document.createElement('div'),browser=document.createElement('div');root.className='mapper-rule-form';browser.hidden=true;body.append(root,browser);
  let replacementBeforeAssign=resume?.replacementBeforeAssign??null;
  draft.additionalAssignments??=[];
  draft.wearingConditions??=[];
  const help=(name,text)=>modelHelpButton(name,text),pickCard=(role,title)=>`<section class="mapper-equipment-card" data-map-card="${role}"><h3>${title}</h3><strong data-map-${role}></strong><small data-map-${role}-slot></small><div data-map-${role}-members hidden></div><button type="button" class="button secondary" data-map-pick="${role}">Select Item</button></section>`;
  root.innerHTML=`<nav class="mapper-editor-steps" role="tablist" aria-label="Rule steps">${['Equipment','Players','Review'].map((title,index)=>`<button type="button" class="button secondary" role="tab" data-map-step="${index}" id="mapper-step-${index}" aria-controls="mapper-page-${index}"><span>${index+1}</span>${title}</button>`).join('')}</nav>
  <section data-map-page="0" role="tabpanel" id="mapper-page-0" aria-labelledby="mapper-step-0">
    <fieldset class="mapper-action-choices"><legend>What would you like to do?</legend>${[['replace','Replace Item','Change an item to another item.'],['remove','Remove Item','Remove a specific piece of equipment.'],['assign','Assign Item','Put one or more items on matching outfits.']].map(([value,title,caption])=>`<button type="button" class="button secondary" data-map-action="${value}" aria-pressed="false"><strong>${title}</strong><small>${caption}</small></button>`).join('')}</fieldset>
    <div class="mapper-flow">${pickCard('source','Existing Item')}${pickCard('replacement','Replacement')}</div><p class="notice warning" data-map-slot-warning hidden></p><section class="mapper-editor-section" data-map-bundle hidden><div data-map-assignment-list></div><button type="button" class="button secondary" data-map-add-assignment>Add Another Item</button></section><p class="notice mapper-remove-note" data-map-remove-note hidden>The selected item will be removed. ${MapperEditor.removalRestriction}</p>
    <section class="mapper-pair-settings mapper-editor-section" data-map-pair-section><label class="check-row"><input type="checkbox" data-map-pair>Apply to Both Sides ${help('Apply to Both Sides','Change both sides together. You can still choose different items for the left and right side.')}</label><div class="mapper-pair-choices" data-map-pair-choices><section data-map-existing-pair-label><h4 data-map-source-pair-title>Other Existing Item</h4><strong data-map-source-pair-name></strong><small data-map-source-pair-origin></small><button type="button" class="button secondary" data-map-pick="sourcePair">Choose Item</button></section><section data-map-replacement-pair-label><h4 data-map-replacement-pair-title>Other Replacement Item</h4><strong data-map-replacement-pair-name></strong><small data-map-replacement-pair-origin></small><button type="button" class="button secondary" data-map-pick="replacementPair">Choose Item</button></section></div></section>
    <section class="mapper-options-section"><label data-map-match-field>Match Existing Item ${help('Match Existing Item','Selected Color matches the item you chose. Include Other Colors also matches its supported color variants.')}<select data-map-mode><option value="asset">Selected Color</option><option value="item">Include Other Colors</option>${initial.matchMode==='exact'?'<option value="exact">Saved Exact Configuration</option>':''}</select></label><label data-map-keep-field>Colors ${help('Colors','Keep Current Colors uses the color of the item being replaced. Match Accessory Colors uses the outfit’s accessory color. For example, new sleeves can match white gloves. If there is no palette or no matching variant, use the selected item’s color.')}<select data-map-color><option value="selected">Use Selected Colors</option><option value="current">Keep Current Colors</option><option value="accessory">Match Accessory Colors</option></select></label></section>
  </section>
  <section data-map-page="1" role="tabpanel" id="mapper-page-1" aria-labelledby="mapper-step-1" hidden>
    <h3>Players to Change</h3><p class="muted mapper-editor-intro">These filters work together. Leave a filter empty to include everyone it allows.</p>
    <div class="mapper-filter-grid"><details class="mapper-filter-card"><summary>Teams <span data-map-team-summary>All teams</span></summary>${checkboxPicker('mapper-rule-teams','Teams',prepared.teams,'All teams when none are checked.',selection.teams??[])}</details><details class="mapper-filter-card"><summary>Positions <span data-map-position-summary>All positions</span></summary>${checkboxPicker('mapper-rule-positions','Positions',[...prepared.positions].sort(positionCompare).map(position=>({value:position,label:localizedPosition(position)})),'All positions when none are checked.',selection.positions??[])}</details></div>
    <details class="mapper-wearing-filter"><summary>Only When Wearing <span data-map-wearing-summary>Any equipment</span></summary><div><strong data-map-wearing>Any equipment</strong><small data-map-wearing-slot></small><div class="mapper-wearing-actions"><button type="button" class="button secondary" data-map-pick="wearing">Select Item</button><button type="button" class="button secondary" data-map-clear-wearing>Clear</button></div><label class="check-row"><input type="checkbox" data-map-wearing-colors>Include Other Colors</label><p class="muted">All conditions must match the same original outfit. For example, choose No Undershirt and Rolled Jersey.</p></div><div data-map-condition-list></div><button type="button" class="button secondary" data-map-add-condition>Add Outfit Condition</button></details>
    <div class="notice warning" data-map-missing-filters hidden><p>Some saved teams or positions are unavailable in this save.</p><button type="button" class="button secondary" data-map-clear-missing>Clear Unavailable Filters</button></div>
    <section class="mapper-individual-players"><label class="check-row"><input type="checkbox" data-map-limit-players>Choose Specific Players ${help('Choose Specific Players','Only checked players can change. They must still match your other filters. Use Selected Only to review everyone you checked, including players hidden by a filter.')}</label>
    <div data-map-individual-controls hidden><div class="notice warning" data-map-missing-players hidden><strong>Check these player selections</strong><ul></ul><button type="button" class="button secondary" data-map-clear-unavailable>Remove Unavailable Players</button></div><div class="mapper-player-search"><label>Search Players<input type="search" class="input" data-map-target-search placeholder="Player name, team, or position"></label><label class="check-row"><input type="checkbox" data-map-selected-only>Selected Only</label></div><div class="mapper-target-actions"><span data-map-target-count></span><button type="button" class="button secondary" data-map-target-all>Select This Page</button><button type="button" class="button secondary" data-map-target-clear>Clear Players</button></div><div class="mapper-player-pagination"><span data-map-player-page></span><div><button type="button" class="button secondary" data-map-player-prev>Previous</button><button type="button" class="button secondary" data-map-player-next>Next</button></div></div><div class="mapper-target-list" data-map-target-list aria-label="Matching players"></div></div></section>
    <p class="mapper-match-status" data-map-match-status role="status" aria-live="polite"></p><p class="muted" data-map-outside-warning hidden></p><div data-map-all-choice hidden><p>Choose a filter, or include all matching players.</p><button type="button" class="button secondary" data-map-use-all>Use All Matching Players</button></div>
  </section>
  <section data-map-page="2" role="tabpanel" id="mapper-page-2" aria-labelledby="mapper-step-2" hidden>
    <section class="mapper-frequency-card"><h3>Frequency ${help('Frequency','How many matching players can change. At 30%, about 3 of 10 matches can change. Teams share fractional slots so small groups stay close to the target. Fill to Frequency skips the chance roll. Players who already wear the requested gear leave room for others. Each player counts once.')}</h3><label>Matching Players (%)<input class="input" type="number" min="0" max="100" step="1" data-map-cap></label><label class="check-row"><input type="checkbox" data-map-fill>Fill to Frequency</label></section>
    <section class="mapper-rule-review"><h3>Review Rule</h3><strong data-map-review-operation></strong><dl data-map-review-details></dl><p class="mapper-match-status" data-map-review-count></p><p class="muted">Save Rule adds this to your list. Preview Changes checks the final equipment before you apply it.</p></section>
  </section>`;
  const get=selector=>root.querySelector(selector),values=id=>[...get('#'+id).selectedOptions].map(option=>option.value);
  const originalFill=initial.fillToFrequency===true;get('[data-map-cap]').value=resume?.capValue??initial.frequency??initial.replacementCap??100;get('[data-map-fill]').checked=resume?.fill??originalFill;
  get('[data-map-mode]').value=selection.matchMode??'asset';get('[data-map-color]').value=resume?.color??initial.colorMode??(initial.preserveColor?'current':'selected');
  get('[data-map-limit-players]').checked=resume?.limitPlayers??chosen.size>0;
  get('[data-map-target-search]').value=resume?.query??'';
  get('[data-map-selected-only]').checked=resume?.selectedOnly??false;
  get('.mapper-wearing-filter').open=resume?.wearingOpen??false;
  const actions=dialog.querySelector('.configuration-footer-actions'),save=actions.querySelector('[data-config-save]'),reset=actions.querySelector('[data-config-reset]');reset.textContent='Reset Rule';
  const back=document.createElement('button'),next=document.createElement('button');for(const button of [back,next]){button.type='button';button.className='button secondary';}next.className='button';back.textContent='Back';next.textContent='Next';back.dataset.mapPrevious='';next.dataset.mapNext='';actions.insertBefore(back,save);actions.insertBefore(next,save);
  const error=dialog.querySelector('[data-config-error]'),fail=message=>{error.textContent=message;error.hidden=!message;return !message;};
  const collect=()=>{
    const selected=get('[data-map-limit-players]').checked?[...chosen.keys()]:[],teams=values('mapper-rule-teams'),positions=values('mapper-rule-positions');
    const rule={...draft,action:kind==='assign'?'copy':'replace',scope:teams.length||positions.length||selected.length||MapperEditor.conditions(draft).length?'selected':allConfirmed?'all':'selected',teams,positions,playerRows:selected,playerIdentities:selected.map(row=>chosen.get(row)),matchMode:get('[data-map-mode]').value,preserveColor:get('[data-map-color]').value==='current',preserveSide:initial.preserveSide??true,pairSides:get('[data-map-pair]').checked};
    if(!draft.wearingItemId){delete rule.wearingItemId;delete rule.wearingMatchMode;}
    if(kind!=='assign'||!rule.additionalAssignments.length)delete rule.additionalAssignments;
    if(!rule.wearingConditions.length)delete rule.wearingConditions;
    if(get('[data-map-color]').value==='accessory')rule.colorMode='accessory';else delete rule.colorMode;
    const frequency=Number(get('[data-map-cap]').value);Object.assign(rule,MapperEditor.withFrequency(existing?original:{...original,frequency:100},frequencyEdited,frequency,get('[data-map-fill]').checked));if(frequencyEdited)delete rule.replacementCap;
    return rule;
  };
  const snapshot=()=>({
    draft:structuredClone(draft),kind,step,frequencyEdited,allConfirmed,targetPage,replacementBeforeAssign,
    rule:{...collect(),teams:[...values('mapper-rule-teams'),...missingTeams],positions:[...values('mapper-rule-positions'),...missingPositions]},
    chosen:[...chosen],limitPlayers:get('[data-map-limit-players]').checked,query:get('[data-map-target-search]').value,
    selectedOnly:get('[data-map-selected-only]').checked,color:get('[data-map-color]').value,
    capValue:get('[data-map-cap]').value,fill:get('[data-map-fill]').checked,wearingOpen:get('.mapper-wearing-filter').open
  });
  dialog.rememberMapperDraft=()=>remember?.(snapshot());
  const itemName=id=>byId(id)?.name??(id?(names.get(id)||MapperEditor.retiredItemLabel(id)||id):'');
  const wearingError=()=>{
    const missing=MapperEditor.conditions(draft).map(condition=>condition.id).find(id=>!byId(id));
    return missing?MapperEditor.retiredItemMessage(missing)||'Replace or remove the unavailable outfit condition.':'';
  };
  const equipmentError=()=>{
    const retired=MapperEditor.retiredRuleMessage({...draft,wearingItemId:undefined,wearingConditions:[],action:kind==='assign'?'copy':'replace',pairSides:get('[data-map-pair]').checked});if(retired)return retired;
    const source=byId(draft.sourceId),replacement=byId(draft.replacementId);
    if(!replacement||replacement.copyable===false||kind!=='assign'&&(!source||source.copyable===false))return 'Choose available equipment from your selected catalog.';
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
    const rule=collect();if(rule.scope==='selected'&&!rule.teams.length&&!rule.positions.length&&!rule.playerRows.length&&!MapperEditor.conditions(rule).length)return 'Choose a filter, or select Use All Matching Players.';
    return '';
  };
  const review=()=>{
    const rule=collect(),summary=MapperEditor.describe(rule,items),details=[...MapperEditor.sourceSummary(rule,items).map(([role,value])=>[({'Existing':'Existing Item Source','Replacement':'Replacement Source','Only when wearing':'Wearing Item Source','Assign from':'Item Source'})[role]??role+' source',value]),['Players',mapperScopeSummary(rule)],['Only When Wearing',summary.condition||'Any equipment'],['Existing Item Matching',kind==='assign'?'Not required':byId(rule.sourceId)?.categorySelection?'Any item in the selected category':mapperMatchLabel(rule.matchMode)],['Sides',rule.pairSides?'Both sides':'Selected side'],['Colors',rule.colorMode==='accessory'?'Match accessory colors when available':rule.preserveColor?'Keep current colors':'Use selected colors'],['Frequency',summary.frequency+'% per team · '+(rule.fillToFrequency?'Fill to Frequency':'Chance roll')],...(byId(rule.replacementId)?.categorySelection?[['Assignment','Spread items evenly across matching players. Team-brand and color settings still apply.']]:[])];
    get('[data-map-review-operation]').textContent=summary.sentence;
    if(kind==='assign'&&rule.additionalAssignments?.length)details.unshift(['Items in Bundle',MapperEditor.assignments(rule).map(id=>{const item=byId(id);return (item?.name??'Unavailable')+' ('+mapperSlotLabel(item?.slot)+')';}).join(' · ')]);get('[data-map-review-details]').innerHTML=details.map(([label,value])=>`<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
    get('[data-map-review-count]').textContent=pending?'Checking matching players…':targetError||count?(targetError||`${get('[data-map-limit-players]').checked?count.selectedMatching:count.matchingPlayers} matching players before frequency and compatibility checks.`):'Matching players will be checked before Preview.';
    save.disabled=step!==2||pending||saving||Boolean(targetError);next.hidden=step===2;save.hidden=step!==2;back.hidden=step===0;
  };
  const targetView=()=>{
    get('[data-map-team-summary]').textContent=values('mapper-rule-teams').length?values('mapper-rule-teams').join(', '):'All teams';get('[data-map-position-summary]').textContent=values('mapper-rule-positions').length?values('mapper-rule-positions').map(localizedPosition).join(', '):'All positions';
    get('[data-map-individual-controls]').hidden=!get('[data-map-limit-players]').checked;
    const unavailable=invalidPlayers(),unavailableRows=new Set(unavailable.map(([row])=>row)),notice=get('[data-map-missing-players]');
    notice.hidden=!unavailable.length;
    notice.querySelector('ul').innerHTML=unavailable.slice(0,8).map(([row,identity])=>`<li>${escapeHtml(identity.player??'Player row '+row)}${identity.team?' · '+escapeHtml(identity.team):''}</li>`).join('')+
      (unavailable.length>8?`<li>${unavailable.length-8} more unavailable selections</li>`:'');
    get('[data-map-missing-filters]').hidden=!missingTeams.length&&!missingPositions.length;
    const rule=collect();get('[data-map-all-choice]').hidden=allConfirmed||rule.teams.length||rule.positions.length||rule.playerRows.length||MapperEditor.conditions(rule).length;
    get('[data-map-target-count]').textContent=`${chosen.size.toLocaleString()} selected`;
    get('[data-map-match-status]').textContent=pending?'Checking matching players…':targetError||(!count?'':`${count.matchingPlayers.toLocaleString()} players match the equipment and filters.`);
    const outside=get('[data-map-outside-warning]');outside.hidden=!get('[data-map-limit-players]').checked||!count?.selectedOutsideFilters;outside.textContent=count?`${count.selectedOutsideFilters} selected players are outside the current filters and will not be changed.`:'';
    if(count){get('[data-map-player-page]').textContent=`${count.totalMatches?count.page*100+1:0}–${Math.min((count.page+1)*100,count.totalMatches)} of ${count.totalMatches.toLocaleString()} · Page ${count.page+1} of ${count.pages}`;get('[data-map-player-prev]').disabled=count.page===0;get('[data-map-player-next]').disabled=count.page+1>=count.pages;}
    get('[data-map-target-all]').disabled=pending||!visible.length;
    get('[data-map-target-list]').innerHTML=visible.map(player=>`<label class="mapper-target-row"><input type="checkbox" data-map-target="${player.row}"${chosen.has(player.row)&&!unavailableRows.has(player.row)?' checked':''}><span>${escapeHtml(player.player)} · ${escapeHtml(player.team)} · ${escapeHtml(localizedPosition(player.position))}${player.outsideFilters?' · Outside filters':''}</span></label>`).join('')||'<p class="muted">No players match this search.</p>';review();
  };
  const schedule=(resetPage=true)=>{
    if(resetPage)targetPage=0;clearTimeout(timer);const token=++request;count=null;targetError='';pending=true;targetView();
    const problem=equipmentError()||wearingError();
    if(problem){pending=false;targetError=problem;targetView();return;}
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
  const setStep=index=>{
    if(index>0&&!fail(equipmentError()))return;if(index===2&&!fail(playerError()))return;
    scrolls[step]=body.scrollTop;step=index;fail('');root.querySelectorAll('[data-map-page]').forEach(page=>page.hidden=Number(page.dataset.mapPage)!==step);
    root.querySelectorAll('[data-map-step]').forEach(button=>{const selected=Number(button.dataset.mapStep)===step;button.classList.toggle('active',selected);button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;});
    body.scrollTop=scrolls[step];review();if(step>0&&!count&&!pending)schedule(false);
  };
  const refresh=()=>{
    const source=byId(draft.sourceId),replacement=byId(draft.replacementId),wearing=byId(draft.wearingItemId);
    root.querySelectorAll('[data-map-action]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.mapAction===kind)));
    get('[data-map-card=source]').hidden=kind==='assign';get('[data-map-card=replacement]').hidden=kind==='remove';get('[data-map-remove-note]').hidden=kind!=='remove';
    const slotWarning=get('[data-map-slot-warning]');
    slotWarning.textContent=kind==='replace'?mapperReplacementSlotIssue(source,replacement):'';
    slotWarning.hidden=!slotWarning.textContent;
    get('[data-map-card=replacement] h3').textContent=kind==='assign'?'Item to Assign':'Replacement';
    for(const [role,item]of [['source',source],['replacement',replacement]]){
      get('[data-map-'+role+']').textContent=item?.name??(draft[role+'Id']?'Unavailable: '+(itemName(draft[role+'Id'])||draft[role+'Id']):'Not selected');get('[data-map-'+role+'-slot]').textContent=item?mapperItemSlotLabel(item)+(item.categorySelection?` · ${item.memberIds.length} items`:'')+' · '+MapperEditor.sourceLabels(item,items).join(' / '):'';
      const members=get('[data-map-'+role+'-members]');members.hidden=!item?.categorySelection;members.innerHTML=item?.categorySelection?`<details><summary>Included Items</summary><ul>${item.memberIds.map(id=>`<li>${escapeHtml(byId(id).name)} <span class="mapper-item-source">· ${escapeHtml(MapperEditor.sourceLabels(byId(id),items).join(" / "))}</span></li>`).join('')}</ul></details>`:'';
    }
    get('[data-map-pick=replacement]').disabled=kind==='replace'&&!source;
    get('[data-map-match-field]').hidden=kind==='assign'||source?.categorySelection===true;get('[data-map-keep-field]').hidden=kind==='remove';
    const slot=kind==='assign'?replacement?.slot:source?.slot,partnerSlot=MapperEditor.pairedSlot(slot),pairAvailable=Boolean(partnerSlot);get('[data-map-pair-section]').hidden=!pairAvailable;
    if(draft.pairSides===undefined&&slot)draft.pairSides=/^(Left|Right)HandWear$/.test(slot);get('[data-map-pair]').checked=pairAvailable&&draft.pairSides===true;
    get('[data-map-pair-choices]').hidden=!get('[data-map-pair]').checked;get('[data-map-existing-pair-label]').hidden=kind==='assign';get('[data-map-replacement-pair-label]').hidden=kind==='remove';
    for(const [selected,key,name]of [[source,'sourcePairId','source'],[replacement,'replacementPairId','replacement']]){
      if(partnerSlot&&!draft[key])draft[key]=items.find(item=>item.slot===partnerSlot&&(selected?.categorySelection?item.categorySelection&&item.category===selected.category:!item.categorySelection&&item.asset===selected?.asset))?.id;
      get('[data-map-'+name+'-pair-title]').textContent=(partnerSlot?mapperSlotLabel(partnerSlot):'Other Side')+(name==='source'?' — Existing':kind==='assign'?' — Assign':' — Replacement');get('[data-map-'+name+'-pair-name]').textContent=byId(draft[key])?.name??(draft[key]?'Unavailable: '+(itemName(draft[key])||draft[key]):'Not selected');get('[data-map-'+name+'-pair-origin]').textContent=MapperEditor.sourceLabels(byId(draft[key]),items).join(' / ');
    }
    if(kind==='remove'){
      if(!draft.replacementId||replacement&&(!MapperEditor.empty(replacement)||replacement.slot!==source?.slot))draft.replacementId=MapperEditor.removeReplacement(source,items,removable)?.id;
      if(get('[data-map-pair]').checked){
        const pairedSource=byId(draft.sourcePairId),pairedReplacement=byId(draft.replacementPairId);
        if(!draft.replacementPairId||pairedReplacement&&(!MapperEditor.empty(pairedReplacement)||pairedReplacement.slot!==pairedSource?.slot))draft.replacementPairId=MapperEditor.removeReplacement(pairedSource,items,removable)?.id;
      }
    }
    const invalidWearing=wearingError();
    if(invalidWearing)get('.mapper-wearing-filter').open=true;
    get('[data-map-wearing]').textContent=wearing?.name??(draft.wearingItemId?'Unavailable: '+itemName(draft.wearingItemId):'Any equipment');get('[data-map-wearing-summary]').textContent=MapperEditor.conditions(draft).map(({id})=>MapperEditor.ruleItemLabel(byId(id))??'Unavailable: '+itemName(id)).join(' + ')||'Any equipment';get('[data-map-wearing-slot]').textContent=wearing?mapperSlotLabel(wearing.slot)+' · '+MapperEditor.sourceLabels(wearing,items).join(' / '):'';
    get('[data-map-clear-wearing]').disabled=!draft.wearingItemId;get('[data-map-wearing-colors]').disabled=!wearing||wearing.categorySelection||MapperEditor.empty(wearing);get('[data-map-wearing-colors]').checked=!wearing?.categorySelection&&draft.wearingMatchMode==='item';
    const card=(id,index,role,mode='asset')=>{
      const item=byId(id),condition=role==='condition';
      return `<div class="mapper-extra-item"><div><strong>${escapeHtml(item?.name??('Unavailable: '+(itemName(id)||id)))}</strong><small>${escapeHtml(item?mapperSlotLabel(item.slot):'')}</small>${condition&&item&&!MapperEditor.empty(item)&&!item.categorySelection?`<label class="check-row"><input type="checkbox" data-map-condition-color="${index}"${mode==='item'?' checked':''}>Include Other Colors</label>`:''}</div><div class="mapper-wearing-actions"><button type="button" class="button secondary" data-map-edit-${role}="${index}">Change</button><button type="button" class="button secondary" data-map-drop-${role}="${index}">Remove</button></div></div>`;
    };
    get('[data-map-bundle]').hidden=kind!=='assign'||!replacement;
    get('[data-map-assignment-list]').innerHTML=draft.additionalAssignments.map((id,index)=>card(id,index,'assign')).join('');
    get('[data-map-condition-list]').innerHTML=draft.wearingConditions.map(({id,matchMode},index)=>card(id,index,'condition',matchMode)).join('');
    get('[data-map-add-assignment]').disabled=draft.additionalAssignments.length>=12;
    get('[data-map-add-condition]').disabled=draft.wearingConditions.length>=12;
    targetView();
  };
  function pick(role,button,index=null){
    const partner=role.endsWith('Pair'),source=byId(draft.sourceId),replacement=byId(draft.replacementId);
    const slot=partner?MapperEditor.pairedSlot(kind==='assign'?replacement?.slot:source?.slot):role==='replacement'&&kind!=='assign'?source?.slot:null;
    const condition=['wearing','extraCondition'].includes(role),extraAssignment=role==='extraAssign';
    const title={source:kind==='remove'?'Choose Item to Remove':'Choose Existing Item',replacement:kind==='assign'?'Choose Item to Assign':'Choose Replacement',wearing:'Choose Outfit Condition',sourcePair:'Choose Other Existing Item',replacementPair:kind==='assign'?'Choose Other Item to Assign':'Choose Other Replacement',extraAssign:'Choose Another Item to Assign',extraCondition:'Choose Outfit Condition'}[role];
    const assignedSlots=new Set([...(extraAssignment?[draft.replacementId,...(get('[data-map-pair]').checked?[draft.replacementPairId]:[])]:[]),
      ...draft.additionalAssignments.filter((_,n)=>!extraAssignment||n!==index)].map(id=>byId(id)?.slot));
    scrolls[step]=body.scrollTop;root.hidden=true;browser.hidden=false;browser.replaceChildren();
    const restore=()=>{browser.hidden=true;root.hidden=false;body.scrollTop=scrolls[step];if(button.isConnected)button.focus({preventScroll:true});else get(condition?'[data-map-add-condition]':'[data-map-add-assignment]').focus({preventScroll:true});};
    mountMapperPicker(dialog,browser,prepared,{title,description:condition?'Choose gear or an empty slot the original outfit must match.':partner?'Select the item for '+mapperSlotLabel(slot)+'.':role==='replacement'||extraAssignment?'Choose the new item or clear an optional slot.':'Choose an item or an empty slot.',slot,
      filter:item=>{
        if(kind==='remove'&&!condition)return Boolean(MapperEditor.removeReplacement(item,items,removable));
        if(kind==='assign'&&['replacement','replacementPair','extraAssign'].includes(role)&&assignedSlots.has(item.slot))return false;
        return true;
      },state:pickerStates[role]??={},onCancel:restore,onChoose:choice=>{
      if(extraAssignment){
        if(index===null)draft.additionalAssignments.push(choice.id);else draft.additionalAssignments[index]=choice.id;
      }else if(role==='extraCondition'){
        if(index===null)draft.wearingConditions.push({id:choice.id,matchMode:'asset'});else draft.wearingConditions[index]={id:choice.id,matchMode:'asset'};
      }else{
        draft[{source:'sourceId',replacement:'replacementId',wearing:'wearingItemId',sourcePair:'sourcePairId',replacementPair:'replacementPairId'}[role]]=choice.id;
        if(role==='wearing'&&(MapperEditor.empty(choice)||choice.categorySelection))draft.wearingMatchMode='asset';
        if(role==='source'){delete draft.sourcePairId;if(byId(draft.replacementId)?.slot!==choice.slot){delete draft.replacementId;delete draft.replacementPairId;}}
        if(role==='replacement')delete draft.replacementPairId;
      }
      refresh();restore();count=null;
      if(step>0)schedule();
    }});body.scrollTop=0;
  }
  root.querySelectorAll('[data-map-pick]').forEach(button=>button.onclick=()=>pick(button.dataset.mapPick,button));
  get('[data-map-add-assignment]').onclick=event=>pick('extraAssign',event.currentTarget);
  get('[data-map-add-condition]').onclick=event=>{
    pick(draft.wearingItemId?'extraCondition':'wearing',event.currentTarget);
  };
  for(const [name,key,role]of [['assign','additionalAssignments','extraAssign'],['condition','wearingConditions','extraCondition']]){
    const list=get(name==='assign'?'[data-map-assignment-list]':'[data-map-condition-list]');
    list.onclick=event=>{
      const edit=event.target.closest('[data-map-edit-'+name+']'),drop=event.target.closest('[data-map-drop-'+name+']');
      if(edit)pick(role,edit,Number(edit.getAttribute('data-map-edit-'+name)));
      if(drop){draft[key].splice(Number(drop.getAttribute('data-map-drop-'+name)),1);refresh();count=null;if(step>0)schedule();}
    };
  }
  get('[data-map-condition-list]').onchange=event=>{
    const input=event.target;
    if(!input.matches('[data-map-condition-color]'))return;
    draft.wearingConditions[Number(input.dataset.mapConditionColor)].matchMode=input.checked?'item':'asset';
    refresh();schedule();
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
    kind=nextKind;clearTimeout(timer);request++;pending=false;count=null;targetError='';visible=[];refresh();
  });
  root.querySelectorAll('[data-map-step]').forEach(button=>{button.onclick=()=>setStep(Number(button.dataset.mapStep));button.onkeydown=event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const index=event.key==='Home'?0:event.key==='End'?2:Math.max(0,Math.min(2,step+(event.key==='ArrowRight'?1:-1)));setStep(index);get('[data-map-step="'+step+'"]').focus();};});
  back.onclick=()=>setStep(step-1);next.onclick=()=>setStep(step+1);get('[data-map-pair]').onchange=event=>{draft.pairSides=event.target.checked;refresh();count=null;};
  get('[data-map-clear-wearing]').onclick=()=>{delete draft.wearingItemId;delete draft.wearingMatchMode;refresh();schedule();};get('[data-map-wearing-colors]').onchange=event=>{draft.wearingMatchMode=event.target.checked?'item':'asset';refresh();schedule();};
  get('[data-map-limit-players]').onchange=()=>{targetView();schedule();};get('[data-map-target-search]').oninput=()=>schedule();get('[data-map-selected-only]').onchange=()=>schedule();
  get('[data-map-target-list]').onchange=event=>{const player=visible.find(player=>player.row===Number(event.target.dataset.mapTarget));if(!player)return;if(event.target.checked)chosen.set(player.row,{row:player.row,player:player.player,team:player.team});else chosen.delete(player.row);schedule(false);};
  get('[data-map-target-all]').onclick=()=>{visible.forEach(({row,player,team})=>chosen.set(row,{row,player,team}));schedule(false);};get('[data-map-target-clear]').onclick=()=>{chosen.clear();schedule(false);};
  get('[data-map-clear-unavailable]').onclick=()=>{for(const [row] of invalidPlayers())chosen.delete(row);if(!chosen.size){get('[data-map-limit-players]').checked=false;allConfirmed=false;}schedule();};
  get('[data-map-player-prev]').onclick=()=>{targetPage--;schedule(false);};get('[data-map-player-next]').onclick=()=>{targetPage++;schedule(false);};
  get('[data-map-use-all]').onclick=()=>{allConfirmed=true;targetView();schedule();};get('[data-map-clear-missing]').onclick=()=>{missingTeams=[];missingPositions=[];targetView();schedule();};
  for(const id of ['mapper-rule-teams','mapper-rule-positions'])get('#'+id).addEventListener('change',()=>schedule());
  get('[data-map-mode]').onchange=()=>{count=null;};get('[data-map-color]').onchange=()=>review();
  for(const selector of ['[data-map-cap]','[data-map-fill]'])get(selector).addEventListener('input',()=>{frequencyEdited=Number(get('[data-map-cap]').value)!==(initial.frequency??initial.replacementCap??100)||get('[data-map-fill]').checked!==originalFill;review();});
  reset.onclick=()=>{dialog.closeEditor();openMapperRule(prepared,{action:kind==='assign'?'copy':'replace',matchMode:'asset',scope:kind==='assign'?'selected':'all'},onSave,{action:kind,savePath,names,remember,onStale,revalidate});};
  save.onclick=async()=>{
    if(saving||!fail(equipmentError()||playerError()||targetError))return;
    const frequency=Number(get('[data-map-cap]').value);
    if(get('[data-map-cap]').value.trim()===''||!Number.isInteger(frequency)||frequency<0||frequency>100){fail('Enter a whole frequency from 0 to 100.');return;}
    const rule=collect();
    saving=true;review();
    try {
      const stale=revalidate?!(await revalidate()):false;
      if(!dialog.isConnected||state.activeSave?.path!==savePath)return;
      dialog.closeEditor();
      onSave(rule,{stale});
    } catch(error){
      if(dialog.isConnected)fail(readableError(error).message);
    } finally {
      saving=false;if(dialog.isConnected)review();
    }
  };
  const close=dialog.closeEditor;dialog.closeEditor=()=>{clearTimeout(timer);request++;close();};
  bindCheckboxPickers(root);bindModelHelp(root);refresh();setStep(0);
  if(resume?.step>0){
    // Keep the editor open even when a previously verified choice needs attention.
    setStep(Math.min(resume.step,wearingError()||invalidPlayers().length||missingTeams.length||missingPositions.length?1:2));
    if(step>0&&!pending)schedule(false);
  }
  dialog.showModal();
}
