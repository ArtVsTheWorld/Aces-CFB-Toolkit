(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ToolkitPreviewPages=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const PAGE_SIZE=100,FIELDS=['team','position','classYear'];
  // Commentary final review uses local paging. Real Players and Force Win own
  // their filters and need all rows when History opens them.
  const KINDS=new Set(['equipment-quickstart','freshman-equipment','equipment-reset','equipment-patcher','equipment-mapper','jersey-renumber','jersey-no-duplicates','team-boost','roster-generator','dealbreaker-fixer','long-snap','nil-toggle','player-dna','white-helmet-fix']);
  const supports=kind=>KINDS.has(kind);
  const ownsReviewList=kind=>kind==='real-players'||kind==='automatic-force-win';
  function compare(a,b){return Number(b.changed===true)-Number(a.changed===true)||String(a.team??'').localeCompare(String(b.team??''))||String(a.player??'').localeCompare(String(b.player??''))||String(a.position??'').localeCompare(String(b.position??''))||String(a.type??'').localeCompare(String(b.type??''));}
  function overall(row) {
    const value = row.overall ?? row.after?.overall ?? row.before?.overall ?? row.overallRating;
    return value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
  }
  function compareOverall(a,b,direction) {
    const left=overall(a),right=overall(b);
    if(left===null || right===null) return Number(left===null)-Number(right===null);
    return direction==='overall-asc' ? left-right : right-left;
  }
  function groupPlayerChanges(rows) {
    const grouped = new Map();
    for (const row of rows) {
      const key = row.row ?? JSON.stringify([row.team,row.player,row.position]);
      if (!grouped.has(key)) grouped.set(key,{...row,changes:[]});
      grouped.get(key).changes.push(row);
    }
    return [...grouped.values()];
  }
  function createIndex(rows,{groupByPlayer=false}={}){
    const source = groupByPlayer ? groupPlayerChanges(rows) : rows;
    return {rows:[...source].map((row,index)=>({row,index})).sort((a,b)=>compare(a.row,b.row)||a.index-b.index).map(item=>item.row),text:new Map(),key:null,matches:null};
  }
  function page(index,{query='',filters={},page=0,size=PAGE_SIZE,sort=''}={}){
    const needle=String(query??'').trim().toLowerCase(),selected=FIELDS.map(field=>String(filters?.[field]??'').trim()),fix=String(filters.fix??''),queue=filters.reviewQueue,automaticFit=filters.automaticFit,key=JSON.stringify([needle,...selected,fix,queue,automaticFit,sort]);
    if(index.key!==key){
      index.matches=index.rows.filter(row=>{
        if(!FIELDS.every((field,i)=>!selected[i]||String(row?.[field]??'').trim()===selected[i]))return false;
        if(fix&&!row.changes?.some(change=>change.type===fix))return false;
        if(automaticFit&&!row.automaticFits?.includes(automaticFit))return false;
        if ((queue === 'conflicts' && !row.compatibilityReason) || (queue === 'ready' && row.compatibilityReason)) return false;
        if(!needle)return true;
        if(!index.text.has(row))index.text.set(row,JSON.stringify(row).toLowerCase());
        return index.text.get(row).includes(needle);
      });
      if(sort==='overall-asc'||sort==='overall-desc') index.matches.sort((a,b)=>compareOverall(a,b,sort));
      index.key=key;
    }
    const total=index.matches.length,length=Math.max(1,Math.min(1000,Math.trunc(Number(size))||PAGE_SIZE)),pages=Math.max(1,Math.ceil(total/length)),number=Math.max(0,Math.min(pages-1,Math.trunc(Number(page))||0)),start=number*length;
    return {changes:index.matches.slice(start,start+length),totalMatches:total,totalPreviewRows:index.rows.length,previewPage:{index:number,size:length,pages,total,start:total?start+1:0,end:Math.min(total,start+length)}};
  }
  function savedReviewRows(kind,rows,options={},index){
    if(ownsReviewList(kind))return {changes:rows,totalMatches:rows.length,totalPreviewRows:rows.length,previewPage:null};
    return page(index??createIndex(rows),options);
  }
  return {PAGE_SIZE,FIELDS,supports,ownsReviewList,createIndex,page,savedReviewRows,compareOverall};
});
