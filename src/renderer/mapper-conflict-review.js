function openMapperConflictReview(preview,onSave,editRule){
  const review=preview.details.conflictReview;if(!review?.groups?.length)return;
  const existing=document.querySelector('dialog.mapper-conflict-review[open]');if(existing)return existing;
  const dialog=createConfigurationDialog({title:'Review Outfit Conflicts',eyebrow:'Equipment Mapper',description:'Choose how to handle each outfit conflict.',className:'mapper-conflict-review tool-ui-dialog',saveLabel:'Update Preview'});
  if(!dialog)return;
  describeMapperSourceContext(dialog);
  const body=dialog.querySelector('.configuration-body'),save=dialog.querySelector('[data-config-save]'),error=dialog.querySelector('[data-config-error]');
  const groups=review.groups,decisions=structuredClone(review.decisions??{groups:{},players:{}});
  const labels={fix:'Use Proposed Fix',skip:'Skip Player',anyway:'Keep Conflict',brand:'Use Requested Brand'};
  const groupChoices=group=>[
    ...(group.brandOverride ? [['brand',labels.brand,'Use the requested items for these players.']] :
      [['fix',labels.fix,'Keep your mapping and include the verified outfit changes.']]),
    ['skip','Skip Affected Players','Keep these players’ original outfits.'],
    ...(!group.requiresVerifiedFix?[['anyway',labels.anyway,'Keep your mapping even if the gear clips or overlaps.']]:[])
  ];
  let groupIndex=0,page=0,query='',team='',busy=false;
  const variants=new Map(groups.map(g=>[g.id,new Map(g.variants.map(v=>[v.id,v]))]));
  const action=(group,p)=>decisions.players[p.row]??decisions.groups[group.id];
  const variant=(group,p)=>variants.get(group.id).get(p.variantId);
  const unresolved=()=>groups.reduce((total,g)=>total+g.players.filter(p=>!action(g,p)||action(g,p)==='fix'&&!variant(g,p).available).length,0);
  body.innerHTML=`<div class="mapper-review-nav"${groups.length===1?' hidden':''}><button type="button" class="button secondary" data-mcr-step="-1">Previous Conflict</button><label>Conflict Group<select data-mcr-group data-order="preserve">${groups.map((g,i)=>`<option value="${i}">${i+1} of ${groups.length} · ${g.players.length.toLocaleString()} players</option>`).join('')}</select></label><button type="button" class="button secondary" data-mcr-step="1">Next Conflict</button></div><div data-mcr-workspace></div>`;
  dialog.querySelector('[data-config-reset]').textContent='Reset Choices';
  dialog.querySelector('.configuration-footer [data-config-cancel]').textContent='Back';
  const changesMarkup=changes=>`<ul class="mapper-fix-changes">${changes.map(c=>`<li><strong>${escapeHtml(mapperSlotLabel(c.slot))}${c.loadout>0?` · Outfit ${c.loadout+1}`:''}</strong><span>${mapperItemCaption(c.before,c.beforeSource)} → ${mapperItemCaption(c.after,c.afterSource)}</span></li>`).join('')}</ul>`;
  const status=()=>{
    const count=unresolved();save.disabled=busy||count>0;
    error.textContent=count?`${count.toLocaleString()} player${count===1?' needs':'s need'} a decision. Choose an available action or edit the rule.`:'';
    error.hidden=count===0;
    const totals={fix:0,skip:0,anyway:0,brand:0};for(const g of groups)for(const p of g.players){const choice=action(g,p);if(choice)totals[choice]++;}
    save.textContent='Update Preview';
    const ready=Number(review.readyPlayers??0).toLocaleString();
    dialog.querySelector('[data-config-dirty]').textContent=`${ready} other player changes ready · ${totals.fix.toLocaleString()} to fix · ${totals.skip.toLocaleString()} to skip${totals.anyway?` · ${totals.anyway.toLocaleString()} kept conflicts`:''}${totals.brand?` · ${totals.brand.toLocaleString()} brand overrides`:''}`;
  };
  const renderFix=()=>{
    const group=groups[groupIndex],v=group.variants.find(v=>v.id===body.querySelector('[data-mcr-variant]')?.value)??group.variants[0],host=body.querySelector('[data-mcr-fix-details]');
    if (group.brandOverride) {
      body.querySelector('[data-mcr-variant]').parentElement.hidden=true;
      body.querySelector('[data-mcr-fix-title]').textContent='Requested Equipment';
      host.innerHTML=`<ul>${group.brandOverride.items.map(item=>`<li>${escapeHtml(mapperSlotLabel(item.slot))} · ${escapeHtml(item.item)}</li>`).join('')}</ul>`;
      return;
    }
    const actions=group.players.map(player=>action(group,player)),usingFix=actions.includes('fix')||actions.includes(undefined);
    body.querySelector('[data-mcr-variant]').parentElement.hidden=!usingFix||group.variants.length===1;
    body.querySelector('[data-mcr-fix-title]').textContent=usingFix?'Additional Outfit Changes':'Your Conflict Choices';
    if(!usingFix){
      host.innerHTML=(actions.includes('skip')?'<p>Skipped players keep their original equipment.</p>':'')+(actions.includes('anyway')?'<p class="mapper-fix-unavailable">Players marked Keep Conflict retain the requested changes and the known conflict.</p>':'');
      return;
    }
    host.innerHTML=v.available?changesMarkup(v.changes):`<div class="notice error"><strong>No Verified Fix</strong><p>${escapeHtml(v.reason)}</p></div>`;
  };
  const renderRows=()=>{
    const group=groups[groupIndex],needle=query.trim().toLocaleLowerCase(),matches=group.players.filter(p=>(!team||p.team===team)&&(!needle||[p.player,p.team,localizedPosition(p.position)].join(' ').toLocaleLowerCase().includes(needle))),pages=Math.max(1,Math.ceil(matches.length/50));page=Math.min(page,pages-1);
    const rows=matches.slice(page*50,(page+1)*50);
    body.querySelector('[data-mcr-count]').textContent=matches.length?`${page*50+1}–${Math.min((page+1)*50,matches.length)} of ${matches.length.toLocaleString()} players`:'No players match these filters.';
    body.querySelector('[data-mcr-rows]').innerHTML=rows.map(p=>{const v=variant(group,p);return `<tr><td><strong>${escapeHtml(p.player)}</strong><small>${escapeHtml(p.team)} · ${escapeHtml(localizedPosition(p.position))}</small></td><td><select data-mcr-player="${p.row}" aria-label="Conflict choice for ${escapeHtml(p.player)}" data-order="preserve"><option value="">${decisions.groups[group.id] ? `Use group (${labels[decisions.groups[group.id]]})` : 'Choose action'}</option>${groupChoices(group).map(([value])=>`<option value="${value}"${value==='fix'&&!v.available?' disabled':''}>${labels[value]}</option>`).join('')}</select></td><td>${group.brandOverride ? escapeHtml(group.brandOverride.teamBrand) + ' team' : v.available?`<details><summary>View Fix</summary>${changesMarkup(v.changes)}</details>`:'<span class="mapper-fix-unavailable">No verified fix</span>'}</td></tr>`;}).join('')||'<tr><td colspan="3">No matching players.</td></tr>';
    for(const select of body.querySelectorAll('[data-mcr-player]'))select.value=decisions.players[select.dataset.mcrPlayer]??'';
    body.querySelector('[data-mcr-page-label]').textContent=`Page ${page+1} of ${pages}`;body.querySelector('[data-mcr-page="-1"]').disabled=page===0;body.querySelector('[data-mcr-page="1"]').disabled=page===pages-1;
    status();
  };
  const render=()=>{
    const playersOpen=body.querySelector('.mapper-conflict-players')?.open;
    const group=groups[groupIndex];body.querySelector('[data-mcr-group]').value=String(groupIndex);body.querySelector('[data-mcr-step="-1"]').disabled=groupIndex===0;body.querySelector('[data-mcr-step="1"]').disabled=groupIndex===groups.length-1;
    const teams=[...new Set(group.players.map(p=>p.team))].sort((a,b)=>a.localeCompare(b));
    const ruleIndexes=[...new Set(group.players.flatMap(player=>player.ruleIndexes??[]))].sort((a,b)=>a-b);
    const edits=editRule&&group.variants.some(v=>!v.available)?ruleIndexes.map(index=>`<button type="button" class="button secondary" data-mcr-edit="${index}">Edit Rule${ruleIndexes.length>1?` ${index+1}`:''}</button>`).join(''):'';
    body.querySelector('[data-mcr-workspace]').innerHTML=`<section class="mapper-conflict-group"><header><h3>${escapeHtml(group.reason)}</h3><p>${group.players.length.toLocaleString()} affected player${group.players.length===1?'':'s'}</p></header><div class="mapper-conflict-actions">${groupChoices(group).map(([value,label,help])=>`<label class="mapper-conflict-choice"><input type="radio" name="mapper-conflict-action" value="${value}" data-mcr-action="${value}"${decisions.groups[group.id]===value?' checked':''}${value==='fix'&&group.variants.every(v=>!v.available)?' disabled':''}><span><strong>${label}</strong><small>${help}</small></span></label>`).join('')}${edits}</div></section><section class="mapper-conflict-fix"><h3 data-mcr-fix-title>Additional Outfit Changes</h3><label>Proposed Fix<select data-mcr-variant data-order="preserve">${group.variants.slice(0,20).map((v,i)=>`<option value="${v.id}">${v.available?'Outfit adjustment':'No verified fix'}${group.variants.length>1?` ${i+1} of ${group.variants.length}`:''} · ${v.count.toLocaleString()} players</option>`).join('')}</select></label>${group.variants.length>20?'<p class="muted">Showing 20 fix examples. Use View Fix beside a player for their exact changes.</p>':''}<div data-mcr-fix-details></div></section><details class="mapper-conflict-players"><summary>Individual Player Choices</summary><p class="muted">The group choice applies to everyone. Choose an individual player to make an exception.</p><div class="mapper-conflict-filters"><label>Search<input class="input" type="search" data-mcr-search placeholder="Player, team or position" value="${escapeHtml(query)}"></label><label>Team<select data-mcr-team><option value="">All teams</option>${teams.map(t=>`<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('')}</select></label></div><p class="muted" data-mcr-count></p><div class="preview-scroll"><table><thead><tr><th>Player</th><th>Choice</th><th>Extra Outfit Changes</th></tr></thead><tbody data-mcr-rows></tbody></table></div><nav class="mapper-conflict-pagination" aria-label="Conflict players"><button type="button" class="button secondary" data-mcr-page="-1">Previous</button><span data-mcr-page-label></span><button type="button" class="button secondary" data-mcr-page="1">Next</button></nav></details>`;
    body.querySelector('.mapper-conflict-players').open=Boolean(playersOpen);
    body.querySelector('[data-mcr-team]').value=team;renderFix();renderRows();
  };
  body.addEventListener('change',event=>{
    const input=event.target,group=groups[groupIndex];
    if(input.matches('[data-mcr-action]')){decisions.groups[group.id]=input.value;for(const select of body.querySelectorAll('[data-mcr-player]'))select.options[0].textContent=`Use group (${labels[input.value]})`;renderFix();status();}
    if(input.matches('[data-mcr-player]')){if(input.value)decisions.players[input.dataset.mcrPlayer]=input.value;else delete decisions.players[input.dataset.mcrPlayer];renderFix();status();}
    if(input.matches('[data-mcr-group]')){groupIndex=Number(input.value);page=0;query='';team='';render();}
    if(input.matches('[data-mcr-team]')){team=input.value;page=0;renderRows();}
    if(input.matches('[data-mcr-variant]'))renderFix();
  });
  body.addEventListener('input',event=>{if(event.target.matches('[data-mcr-search]')){query=event.target.value;page=0;renderRows();}});
  body.addEventListener('click',event=>{
    const button=event.target.closest('[data-mcr-step],[data-mcr-page],[data-mcr-edit]');if(!button||button.disabled)return;
    if(button.dataset.mcrEdit!==undefined){dialog.closeEditor();editRule(Number(button.dataset.mcrEdit));}
    else if(button.dataset.mcrStep){groupIndex+=Number(button.dataset.mcrStep);page=0;query='';team='';render();}else{page+=Number(button.dataset.mcrPage);renderRows();}
  });
  dialog.querySelector('[data-config-reset]').onclick=()=>{decisions.groups={};decisions.players={};render();};
  const close=dialog.closeEditor;dialog.closeEditor=()=>{if(!busy)close();};
  dialog.addEventListener('cancel',event=>{if(busy){event.preventDefault();event.stopImmediatePropagation();}},true);
  const setBusy=value=>{busy=value;for(const control of dialog.querySelectorAll('input,select,button'))control.disabled=value;if(!value){render();status();}};
  save.onclick=async()=>{
    if(busy||unresolved())return;setBusy(true);save.disabled=true;error.hidden=false;error.textContent='Building the reviewed Preview…';
    try{await onSave(structuredClone(decisions));busy=false;close();}catch(cause){setBusy(false);error.textContent=readableError(cause).message;error.hidden=false;save.disabled=unresolved()>0;}
  };
  render();dialog.showModal();return dialog;
}
