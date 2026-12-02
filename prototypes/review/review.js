const fixtures = window.TOOLKIT_REVIEW_FIXTURES;
const attr = value => String(value ?? '').replace(/[&<>'"]/g, character =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;'}[character]));
const $ = selector => document.querySelector(selector);
const workspace = $('.workspace');
const narrow = matchMedia('(max-width: 750px)');
const pageSize = 12;
const states = new Map();
let tool, model, state, dialogAction;
const number = value => Number(value).toLocaleString();
const plural = (value, noun) => `${number(value)} ${noun}${value === 1 ? '' : 's'}`;

function newState(name) {
  return {query:'', position:'', action:'', sort:'', hiddenRatings:false, page:0, scroll:0, selected:fixtures[name].active,
    chosen:new Set(fixtures[name].sampleSelection ?? []), pane:'list', decision:'', reviewedDecision:''};
}

function toolRows() {
  const rows = model.rows;
  if (tool !== 'real') return rows;
  return [...rows].sort((a,b) => Number(b.id===model.active)-Number(a.id===model.active));
}

function matches() {
  const term = state.query.toLocaleLowerCase().trim();
  const rows = toolRows().filter(row => (!state.position || row.position === state.position) &&
    (!state.action || row.action === state.action) &&
    (!term || [row.player,row.team,row.outgoing?.name,row.position].some(value=>String(value ?? '').toLocaleLowerCase().includes(term))));
  if (state.sort === 'name') rows.sort((a,b) => a.player.localeCompare(b.player));
  if (state.sort === 'overall-desc') rows.sort((a,b) => b.overall - a.overall);
  if (state.sort === 'overall-asc') rows.sort((a,b) => a.overall - b.overall);
  return rows;
}

function rowById(id) { return model.rows.find(row => row.id === id); }

function playerMeta(row) {
  return [row.team,row.position,row.year,
    tool === 'real' ? row.action === 'ratings' ? 'Ratings update' : 'Replacement' : '',
    !state.hiddenRatings && state.sort.startsWith('overall') && row.overall != null ? `${row.overall} OVR` : ''].filter(Boolean).join(' · ');
}

function hasFilter() { return Boolean(state.query.trim() || state.position || state.action); }

function renderRows(rows) {
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  state.page = Math.min(state.page,pageCount-1);
  const listing = rows.slice(state.page*pageSize, (state.page+1)*pageSize);
  const occupied = new Set([...state.chosen].map(id=>rowById(id)?.slot));
  $('#rows').innerHTML = listing.map(row => `<div class="record">
    <button type="button" data-record="${attr(row.id)}" aria-pressed="${row.id===state.selected}">
      <strong>${attr(row.player)}</strong><small>${attr(playerMeta(row))}</small>
      ${tool==='mapper' && !state.reviewedDecision ? '<small class="status">Conflict needs review</small>' : ''}
    </button>
    ${tool==='real' ? `<input type="checkbox" aria-label="Include ${attr(row.player)}" data-include="${attr(row.id)}"
      ${state.chosen.has(row.id)?'checked':occupied.has(row.slot)?'disabled':''}>` : ''}
  </div>`).join('') || '<p class="empty">No players match these filters.</p>';
  $('#pages').hidden = pageCount <= 1;
  $('#page-label').textContent = `Page ${state.page+1} of ${pageCount}`;
  $('#prev').disabled = state.page===0;
  $('#next').disabled = state.page===pageCount-1;
  $('#active-filters').hidden = !hasFilter() && !state.sort && !state.hiddenRatings;
  $('#filter-summary').textContent = [state.query.trim() ? `Search: ${state.query.trim()}` : '',state.position,
    state.action ? $('#action').selectedOptions[0].text : '',
    state.sort ? $('#sort').selectedOptions[0].text : '',
    state.hiddenRatings?'Ratings hidden':''].filter(Boolean).join(' · ');
}

function colorChip(value) {
  const colors = [['white','#f0f3f7'],['black','#1e1f22'],['gold','#d6b253']];
  const matches = colors.filter(([name])=>new RegExp('(^|\\W)'+name+'($|\\W)','i').test(value));
  return matches.length===1 ? `<span class="swatch" style="background:${matches[0][1]}" aria-hidden="true"></span>` : '';
}

function table(changes, first='Equipment') {
  return `<table class="compare"><thead><tr><th scope="col">${attr(first)}</th><th scope="col">Current</th><th scope="col">Proposed</th></tr></thead><tbody>${
    changes.map(({field,current,proposed,source,rating})=>{
      const old=state.hiddenRatings && rating ? '–' : current, next=state.hiddenRatings && rating ? '–' : proposed;
      return `<tr><th scope="row">${attr(field)}${source&&source.includes('Ace')?`<span class="extra">${attr(source)}</span>`:''}</th>
        <td>${colorChip(old)}${attr(old)}</td><td>${colorChip(next)}${attr(next)}</td></tr>`;
    }).join('')
  }</tbody></table>`;
}
function combineSides(changes) {
  const output = [];
  for (const change of changes) {
    const side = /^(Left|Right) (.+)$/.exec(change.field);
    if (side?.[1] === 'Right' && changes.some(other=>other.field==='Left '+side[2] && other.current===change.current && other.proposed===change.proposed)) continue;
    const paired = side?.[1] === 'Left' && changes.some(other=>other.field==='Right '+side[2] && other.current===change.current && other.proposed===change.proposed);
    output.push(paired?{...change,field:'Both '+side[2].replace('Cleat','cleats').replace('Glove / Hand Gear','gloves')}:change);
  }
  return output;
}
function details(title, body) {
  return `<details class="disclosure"><summary>${attr(title)}</summary><div>${body}</div></details>`;
}
function recordHeader(row) {
  return `<p class="record-name" tabindex="-1" role="heading" aria-level="2">${attr(row.player)}</p>
    <p class="record-meta">${attr(playerMeta(row))}</p>`;
}
function runDetails() { return details('Run details', model.details.map(copy=>`<p>${attr(copy)}</p>`).join('')); }

function outfit(row) {
  const grouped = combineSides(row.changes);
  const cutoffs = grouped.some(change=>change.field==='Pants' && /cutoff/i.test(change.proposed)) &&
    grouped.some(change=>change.field==='Towel' && change.proposed==='Not Equipped');
  const featured = cutoffs ? ['Pants','Towel',grouped.find(change=>change.field.toLowerCase().includes('glove'))?.field]
    .map(field=>grouped.find(change=>change.field===field)).filter(Boolean) : grouped.slice(0,3);
  const reason = cutoffs ? 'Quickstart removes towels from cutoff outfits.' :
    row.donor ? `Quickstart copied gear from ${row.donor}, then checked fit and color compatibility.` : 'Quickstart builds an outfit from position-matched donors and checks fit.';
  const theme = row.theme ? `<p>Main color · ${attr(row.theme.mainColor)}${row.theme.accentColor?` · Accent · ${attr(row.theme.accentColor)}`:''}</p>`+
    (row.theme.groups?.length ? `<p>Accented groups · ${attr(row.theme.groups.join(', '))}</p>` : ''):'';
  return recordHeader(row)+`<p class="why">${attr(reason)}</p>${table(featured)}`+
    details(row.fullOutfit?'Full outfit details':'All outfit changes',theme+table(combineSides(row.fullOutfit??row.changes)))+runDetails();
}

const choices = [
  ['fix','Use proposed fix'],['skip','Skip player'],['keep','Keep conflict'],
];
function mapper(row) {
  const current = state.reviewedDecision;
  const choice = state.decision;
  const reason = current==='fix' ? 'Resolved · The proposed fix adds the missing undershirt.'
    : current==='skip' ? 'Skipped · This player keeps his current outfit.'
    : current==='keep' ? 'Known conflict retained · Final confirmation required.'
    : `Conflict · ${row.reason}.`;
  const requested = current==='skip' ? details('Skipped request',table(row.changes)) :
    `<section class="compare-group"><h3>Requested Change</h3>${table(row.changes)}</section>`;
  const additional = current==='skip' || current==='keep' ? details('Available outfit fix',table(row.extra)) :
    `<section class="compare-group"><h3>Additional Outfit Changes</h3>${table(row.extra)}</section>`;
  return recordHeader(row)+`<p class="why ${!current?'conflict':current==='keep'?'warning':''}">${attr(reason)}</p>
    ${requested}${additional}
    <div class="choices" role="group" aria-label="Decision for this player">
      ${choices.map(([id,label])=>`<label><input type="radio" name="mapper-choice" value="${id}"${id===choice?' checked':''}>${label}</label>`).join('')}
    </div>
    ${runDetails()}`;
}
function rating(row) { return state.hiddenRatings ? '–' : row.overall; }
function real(row) {
  if (row.action === 'ratings') return recordHeader(row)+
    '<p class="why">The donor and active roster match the 2026 FBS name, school and position.</p>'+
    table(row.changes.slice(0,3),'Player field')+details('All rating changes',table(row.changes,'Player field'))+runDetails();
  const a=row.outgoing,b=row.incoming;
  const card=(label,player)=>`<div><h3>${label}</h3><strong>${attr(player.name)}</strong>
    <small>${attr([player.position,player.classYear,state.hiddenRatings?'':`${player.overall} OVR`].filter(Boolean).join(' · '))}</small></div>`;
  return recordHeader(row)+
    '<p class="why">The 2026 FBS roster confirms the incoming player’s school and position. This replaces the fictional player in the same roster slot.</p>'+
    `<div class="roster-pair">${card('Outgoing',a)}${card('Incoming',b)}</div>`+
    table([{field:'Overall',current:rating(a),proposed:rating(b),rating:true},
      {field:'Archetype',current:a.archetype,proposed:b.archetype},
      {field:'Development',current:a.development,proposed:b.development}],'Player field')+
    details('Identity and appearance',`<p>${attr(row.appearance)}.</p><p>Roster team · ${attr(row.team)}</p>`)+runDetails();
}
function renderDetail(row, resetScroll) {
  $('#comparison').innerHTML = row ? ({quickstart:outfit,mapper,real})[tool](row) : '<p class="empty">Choose a player to review.</p>';
  if (resetScroll) $('.detail').scrollTop = 0;
}

function writeScope(rows) {
  const scope = $('#write-count'), note = $('#write-note'), apply = $('#apply');
  const visible = hasFilter() ? `${number(rows.length)} visible · ` : '';
  if (tool === 'real') {
    const chosen = [...state.chosen].map(rowById).filter(Boolean);
    const replacements = chosen.filter(row=>row.action==='replace').length, ratings = chosen.filter(row=>row.action==='ratings').length;
    const parts = [replacements?plural(replacements,'replacement'):'',ratings?plural(ratings,'rating update'):''].filter(Boolean);
    scope.textContent = `${visible}${number(chosen.length)} selected across all teams`;
    note.textContent = [...parts,'A backup will be created.'].join(' · ');
    apply.textContent = chosen.length ? `Apply ${parts.length===1?parts[0]:plural(chosen.length,'change')}` : 'Apply selected changes';
    apply.disabled = !chosen.length;
    return;
  }
  if (tool === 'mapper' && (!state.reviewedDecision || state.decision!==state.reviewedDecision)) {
    scope.textContent = state.decision ? '1 conflict choice ready to review' : '1 conflict needs a decision';
    note.textContent = 'Update Preview before applying changes.';
    apply.textContent = state.decision ? 'Update preview' : 'Review 1 conflict';
    apply.disabled = false;
    return;
  }
  const affected = tool === 'mapper' && state.reviewedDecision==='skip' ? 0 : model.affected;
  scope.textContent = `${visible}${plural(affected,'player')} will change`;
  note.textContent = affected ? 'A backup will be created.' : 'The player keeps his current outfit.';
  apply.textContent = affected ? `Apply to ${plural(affected,'player')}` : 'No changes to apply';
  apply.disabled = affected === 0;
}

function draw({reselect=false, detail=true} = {}) {
  const rows = matches();
  if (reselect && !rows.some(row=>row.id===state.selected)) state.selected = rows[0]?.id;
  renderRows(rows);
  if (detail) renderDetail(rowById(state.selected),reselect);
  writeScope(rows);
}

function updateFilter() {
  state.query = $('#query').value;
  state.position = $('#position').value;
  state.action = $('#action').value;
  state.sort = $('#sort').value;
  state.hiddenRatings = $('#hide-ratings').checked;
  state.page = 0;
  state.scroll = 0;
  $('#rows').scrollTop = 0;
  draw({reselect:true});
}
function showPane(pane, restore=false) {
  state.pane=pane;
  workspace.dataset.pane=pane;
  if (!narrow.matches) return;
  if(pane==='detail') $('.record-name')?.focus({preventScroll:true});
  if(pane==='list'&&restore) {
    $('#rows').scrollTop = state.scroll;
    const row = [...$('#rows').querySelectorAll('[data-record]')].find(button=>button.dataset.record===state.selected);
    (row ?? $('#query')).focus({preventScroll:true});
  }
}

function switchTool(name) {
  tool=name; model=fixtures[name];
  if (!states.has(name)) states.set(name,newState(name));
  state=states.get(name);
  document.querySelectorAll('[data-tool]').forEach(button=>{
    if(button.dataset.tool===name)button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  });
  $('#review-title').textContent=model.title;
  $('#scope').textContent=`${model.save} · ${model.scope}`;
  $('#list-title').textContent=tool==='mapper'?'Players with conflicts':'Players';
  $('#position').replaceChildren(new Option('All positions',''),...[...new Set(model.rows.map(row=>row.position))].sort().map(pos=>new Option(pos,pos)));
  $('#position-filter').hidden=model.rows.length < 2;
  $('#sort-filter').hidden=model.rows.length < 2;
  $('#action-filter').hidden=tool!=='real';
  $('#query').value=state.query;
  $('#position').value=state.position;
  $('#action').value=state.action;
  $('#sort').value=state.sort;
  $('#hide-ratings').checked=state.hiddenRatings;
  $('#filters').open=false;
  draw();
  $('#rows').scrollTop=state.scroll;
  workspace.dataset.pane=state.pane;
}

function dialog(title,text,confirm='Close',action) {
  $('#message-title').textContent=title;
  $('#message-text').textContent=text;
  $('#message-confirm').textContent=confirm;
  dialogAction=action;
  $('#message').returnValue='';
  $('#message').showModal();
}

document.querySelectorAll('[data-tool]').forEach(button=>{
  button.onclick=()=>switchTool(button.dataset.tool);
});
$('#query').oninput=updateFilter;
['#position','#action','#sort','#hide-ratings'].forEach(selector=>$(selector).onchange=updateFilter);
$('#theme').onchange=event=>{document.documentElement.dataset.theme=event.target.value;};
$('#clear').onclick=()=>{$('#query').value='';$('#position').value='';$('#action').value='';$('#sort').value='';$('#hide-ratings').checked=false;updateFilter();$('#query').focus();};
$('#rows').onclick=event=>{
  const button=event.target.closest('[data-record]');
  if(!button)return;
  state.selected=button.dataset.record;
  state.scroll=$('#rows').scrollTop;
  $('#rows').querySelectorAll('[data-record]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
  renderDetail(rowById(state.selected),true);
  showPane('detail');
};
$('#rows').onchange=event=>{
  const box=event.target.closest('[data-include]');
  if(!box)return;
  if(box.checked)state.chosen.add(box.dataset.include);
  else state.chosen.delete(box.dataset.include);
  const scroll=$('#rows').scrollTop, id=box.dataset.include;
  draw({detail:false});
  $('#rows').scrollTop=scroll;
  [...$('#rows').querySelectorAll('[data-include]')].find(input=>input.dataset.include===id)?.focus({preventScroll:true});
};
$('#comparison').onchange=event=>{
  if(event.target.name!=='mapper-choice')return;
  state.decision=event.target.value;
  writeScope(matches());
};
$('#back').onclick=()=>showPane('list',true);
$('#prev').onclick=()=>{state.page--;state.scroll=0;$('#rows').scrollTop=0;draw({detail:false});};
$('#next').onclick=()=>{state.page++;state.scroll=0;$('#rows').scrollTop=0;draw({detail:false});};
$('#rows').onscroll=()=>{if(state)state.scroll=$('#rows').scrollTop;};
$('#setup').onclick=()=>dialog('Edit setup','This preview uses a fixed copied-save review. Search, filters and selections stay in place when you close this panel.');
$('#message').addEventListener('close',()=>{if($('#message').returnValue==='confirm')dialogAction?.();dialogAction=null;});
$('#apply').onclick=()=>{
  if(tool==='mapper' && (!state.reviewedDecision || state.decision!==state.reviewedDecision)) {
    if(!state.decision) {showPane('detail');$('.choices input')?.focus();return;}
    state.reviewedDecision=state.decision;
    draw();$('#apply').focus();return;
  }
  const title = tool==='mapper' && state.reviewedDecision==='keep' ? 'Apply a known outfit conflict?' : $('#apply').textContent;
  const copy = tool==='mapper' && state.reviewedDecision==='keep'
    ? 'The cutoff outfit will keep its known conflict. The production tool requires deliberate confirmation for this choice.'
    : 'A backup will be created in the production tool. This visual prototype leaves the save untouched.';
  dialog(title,copy,'Return to review');
};

const params=new URLSearchParams(location.search);
const initial=params.get('tool');
switchTool(Object.hasOwn(fixtures,initial)?initial:'quickstart');
