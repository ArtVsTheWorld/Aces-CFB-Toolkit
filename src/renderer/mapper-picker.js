/* One catalog picker for existing items, replacements and conditions. */
function mapperLibraryPanel(root,prepared,onChoose,{slot=null,filter=()=>true,state={},includeHistorical=false}={}){
  const allItems=MapperEditor.withCategories(prepared.items),items=new Map(allItems.map(item=>[item.id,item]));
  const bulkGroups=new Map();
  for(const item of allItems.filter(i=>i.categorySelection&&!i.legacy)){
    if(!bulkGroups.has(item.category))bulkGroups.set(item.category,{id:'all:'+item.category,name:item.name,category:item.category,categorySelection:true,variantIds:[]});
    bulkGroups.get(item.category).variantIds.push(item.id);
  }
  const historical=includeHistorical?allItems.filter(item=>item.assignmentIssue).map(item=>({id:item.id,name:item.name+' (existing only)',category:MapperEditor.categoryOf(item),variantIds:[item.id]})):[];
  const groups=[...bulkGroups.values(),...historical,...prepared.groups.filter(group=>!group.legacyEmpty).map(group=>({...group,category:MapperEditor.categoryOf(group)}))].map(group=>({...group,choices:group.variantIds.map(id=>items.get(id)).filter(item=>(!item.legacy||includeHistorical&&item.assignmentIssue)&&item.copyable!==false&&(!slot||item.slot===slot)&&filter(item))})).filter(group=>group.choices.length).sort((a,b)=>a.category.localeCompare(b.category)||Number(Boolean(b.categorySelection))-Number(Boolean(a.categorySelection))||Number(Boolean(b.emptySelection))-Number(Boolean(a.emptySelection))||a.name.localeCompare(b.name));
  const sourceLabels=new Map(groups.flatMap(group=>group.choices).map(item=>[item.id,MapperEditor.sourceLabels(item,allItems).join(' / ')]));
  for(const group of groups)group.searchText=[group.name,group.category,...group.choices.flatMap(item=>[
    sourceLabels.get(item.id),item.height,item.brand,item.catalogId,item.height&&item.asset
  ])].join(' ').toLowerCase();
  const categoryLabel=category=>({Undershirt:"Undershirts",Tattoo:"Tattoos"})[category]??category;
  const categories=[...new Set(groups.map(group=>group.category))].sort();state.page??=0;state.query??='';state.category??='';state.choices??={};
  state.shoeBrand??='';state.shoeHeight??='';
  const shoes = groups.flatMap(group=>group.choices.filter(item=>item.height).map(item=>({brand:item.brand,category:group.category})));
  const brands = [...new Set(shoes.map(item=>item.brand))].sort();
  const shoeCategory = shoes[0]?.category;
  const showShoes = () => Boolean(shoeCategory && (state.category===shoeCategory || ['LeftShoe','RightShoe'].includes(slot)));
  const heights = {low:'Low',mid:'Mid',high:'High',review:'Review'};
  const option = (value,label) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
  if(!categories.includes(state.category))state.category='';
  root.innerHTML=`${slot?`<p class="mapper-slot-notice">Equipment side: <strong>${escapeHtml(mapperSlotLabel(slot))}</strong></p>`:''}<div class="mapper-browser-filters"><label>Search Equipment<input class="input" data-map-search type="search" placeholder="Search by name or equipment source"></label><label>Category<select data-map-category><option value="">All Categories</option>${categories.map(category=>`<option value="${escapeHtml(category)}">${escapeHtml(categoryLabel(category))}</option>`).join('')}</select></label></div><div class="mapper-library-toolbar"><span data-map-count role="status"></span><div><button type="button" class="button secondary" data-map-prev>Previous</button><button type="button" class="button secondary" data-map-next>Next</button></div></div><div class="mapper-item-list" data-map-items></div>`;
  const search=root.querySelector('[data-map-search]'),category=root.querySelector('[data-map-category]');search.value=state.query;category.value=state.category;
  const facets = document.createElement('div');
  facets.className = 'mapper-browser-filters';
  facets.innerHTML = `<label>Cleat Brand<select data-map-shoe-brand>${option('','All Brands')}${brands.map(brand=>option(brand,brand)).join('')}</select></label>
    <label>Cleat Height<select data-map-shoe-height>${option('','All Heights')}${Object.entries(heights).map(([value,label])=>option(value,label)).join('')}</select></label>`;
  root.querySelector('.mapper-browser-filters').after(facets);
  const brandFacet = facets.querySelector('[data-map-shoe-brand]'), heightFacet = facets.querySelector('[data-map-shoe-height]');
  brandFacet.value = state.shoeBrand; heightFacet.value = state.shoeHeight;
  const render=()=>{
    facets.hidden = !showShoes();
    const query=state.query.trim().toLowerCase(),matches=groups.filter(group=>(!state.category||group.category===state.category)&&group.searchText.includes(query)&&
      (facets.hidden||!state.shoeBrand&&!state.shoeHeight||group.choices.some(item=>item.height&&
        (!state.shoeBrand||item.brand===state.shoeBrand)&&(!state.shoeHeight||item.height===state.shoeHeight))));
    state.page=Math.min(state.page,Math.max(0,Math.ceil(matches.length/100)-1));const start=state.page*100;
    root.querySelector('[data-map-count]').textContent=`${matches.length?start+1:0}–${Math.min(start+100,matches.length)} of ${matches.length.toLocaleString()} items`;
    root.querySelector('[data-map-prev]').disabled=state.page===0;root.querySelector('[data-map-next]').disabled=start+100>=matches.length;
    root.querySelector('[data-map-items]').innerHTML=matches.slice(start,start+100).map(group=>{
      const selected=group.choices.find(item=>item.id===state.choices[group.id])??group.choices[0];
      const footwear = selected.height ? ' · '+escapeHtml(selected.brand)+' · '+heights[selected.height] : '';
      return `<article class="mapper-item${group.categorySelection?' mapper-category-item':''}"><div class="mapper-item-description"><strong>${escapeHtml(group.name)}</strong><small>${escapeHtml(categoryLabel(group.category))}${footwear}${group.categorySelection?` · ${selected.memberIds.length} items`:''} · <span class="mapper-item-source">${escapeHtml(MapperEditor.sourceLabels(selected,allItems).join(' / '))}</span></small>${group.categorySelection?`<details data-map-members="${escapeHtml(selected.id)}"><summary>Included Items</summary><ul></ul></details>`:''}</div><div class="mapper-item-actions">${group.choices.length>1?`<label>${group.choices.every(item=>/^(Left|Right)/.test(item.slot))?'Equipment Side':'Equipment Slot'}<select data-map-choice data-map-group="${escapeHtml(group.id)}">${group.choices.map(item=>`<option value="${escapeHtml(item.id)}"${item.id===selected.id?' selected':''}>${escapeHtml(mapperItemSlotLabel(item))}</option>`).join('')}</select></label>`:`<span class="mapper-slot-tag">${escapeHtml(mapperItemSlotLabel(selected))}</span>`}<button type="button" class="button secondary" data-map-choose="${escapeHtml(selected.id)}">Select Item</button></div></article>`;
    }).join('')||'<p class="mapper-empty">No equipment matches. Try another name or category.</p>';
    for(const detail of root.querySelectorAll('[data-map-members]'))detail.ontoggle=()=>{if(detail.open&&!detail.dataset.loaded){detail.querySelector('ul').innerHTML=items.get(detail.dataset.mapMembers).memberIds.map(id=>`<li>${escapeHtml(items.get(id).name)} <span class="mapper-item-source">· ${escapeHtml(MapperEditor.sourceLabels(items.get(id),allItems).join(" / "))}</span></li>`).join('');detail.dataset.loaded='true';}};
  };
  search.oninput=()=>{state.query=search.value;state.page=0;render();};category.onchange=()=>{state.category=category.value;state.page=0;render();};
  brandFacet.onchange=()=>{state.shoeBrand=brandFacet.value;state.page=0;render();};
  heightFacet.onchange=()=>{state.shoeHeight=heightFacet.value;state.page=0;render();};
  root.querySelector('[data-map-prev]').onclick=()=>{state.page--;render();};root.querySelector('[data-map-next]').onclick=()=>{state.page++;render();};
  root.querySelector('[data-map-items]').onchange=event=>{
    if(!event.target.matches('[data-map-choice]'))return;
    const group=event.target.dataset.mapGroup;
    state.choices[group]=event.target.value;render();
    root.querySelector(`[data-map-choice][data-map-group="${CSS.escape(group)}"]`)?.focus({preventScroll:true});
  };
  root.querySelector('[data-map-items]').onclick=event=>{const button=event.target.closest('[data-map-choose]');if(button)onChoose(items.get(button.closest('article').querySelector('[data-map-choice]')?.value??button.dataset.mapChoose));};render();
}

function mountMapperPicker(dialog,host,prepared,{title,description,slot,filter,state,includeHistorical,onChoose,onCancel}){
  const heading=dialog.querySelector('h2'),intro=dialog.querySelector('.configuration-description'),actions=dialog.querySelector('.configuration-footer-actions'),dirty=dialog.querySelector('[data-config-dirty]'),close=dialog.querySelector('.configuration-header [data-config-cancel]');
  const old={title:heading.textContent,description:intro.textContent,dirty:dirty.textContent,close:close.textContent,label:close.getAttribute('aria-label'),back:close.hasAttribute('data-config-header-back')},saved=document.createDocumentFragment();
  while(actions.firstChild)saved.append(actions.firstChild);
  heading.textContent=title;intro.textContent=description;dirty.textContent='Select an item to return to your rule.';close.textContent='Back';close.setAttribute('aria-label','Back to equipment rule');
  close.setAttribute('data-config-header-back','');
  actions.innerHTML='<button type="button" class="button secondary" data-map-back>Cancel Selection</button>';
  const cancel=event=>{event?.preventDefault();event?.stopImmediatePropagation();finish();onCancel();};
  const finish=()=>{dialog.removeEventListener('cancel',cancel,true);close.removeEventListener('click',cancel,true);heading.textContent=old.title;intro.textContent=old.description;dirty.textContent=old.dirty;close.textContent=old.close;close.setAttribute('aria-label',old.label);close.toggleAttribute('data-config-header-back',old.back);actions.replaceChildren(saved);};
  dialog.addEventListener('cancel',cancel,true);close.addEventListener('click',cancel,true);actions.querySelector('[data-map-back]').onclick=cancel;
  mapperLibraryPanel(host,prepared,item=>{finish();onChoose(item);},{slot,filter,state,includeHistorical});host.querySelector('[data-map-search]').focus({preventScroll:true});
}

function openMapperBrowser(prepared,onChoose){
  const dialog=createConfigurationDialog({title:'Browse Equipment',description:'Select an existing item to start a replacement rule.',eyebrow:'Equipment Mapper',immediate:true,saveLabel:'Done',className:'mapper-dialog mapper-library-dialog',toolLayout:true});if(!dialog)return;
  dialog.querySelector('[data-config-dirty]').textContent='Browsing does not change your save.';
  mapperLibraryPanel(dialog.querySelector('.configuration-body'),prepared,item=>{dialog.closeEditor();onChoose(item);},{includeHistorical:true});dialog.querySelector('[data-config-save]').onclick=()=>dialog.closeEditor();dialog.showModal();
}
