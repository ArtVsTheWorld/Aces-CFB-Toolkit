import path from 'node:path';
import MapperEditor from '../../../shared/mapperEditor.cjs';
import {randomUUID} from 'node:crypto';
import {saveFingerprint} from '../jersey/planStore.js';
import {normalizeMapperRules,sameColorFamily} from './core.js';
import {handMatches,expandMapperRules,mapperRuleMatches,validateMapperSelections} from './rules.js';
import {displayPosition} from '../../../shared/localization.js';
import {equipmentModContext} from '../equipment/catalog.js';

// One detached source snapshot per worker. Native record/franchise objects are
// never retained. Query matches cache only row numbers, not parsed appearance.
let session;
export function currentMapperPreparation(key) {
  return session?.preparedKey === key ? structuredClone(session.prepared) : null;
}
export function rememberMapperPreparation(id, key, prepared) {
  if (session?.id === id && Buffer.byteLength(JSON.stringify(prepared)) <= 16 * 1024 * 1024) {
    session.prepared = structuredClone(prepared);
    session.preparedKey = key;
  }
  return prepared;
}
export function clearMapperSession() { session = null; }
export function mapperTargetSession(savePath,fingerprint,players,library){
  const items=new Map(MapperEditor.withCategories(library.items).map(item=>[item.id,item]));
  const byName=[...players].sort((a,b)=>a.player.localeCompare(b.player)||a.team.localeCompare(b.team)||a.row-b.row);
  const searchText=new Map(players.map(player=>[player.row,`${player.player} ${player.team} ${player.position} ${displayPosition(player.position)}`.toLowerCase()]));
  session={id:randomUUID(),savePath:path.resolve(savePath),fingerprint,players,library,items,byName,searchText,matches:new Map()};
  return session.id;
}
export function queryMapperTargets({savePath,sessionId,fingerprint,rule,query='',page=0,selectedRows=[],selectedOnly=false,checkOnly=false,countsOnly=false}){
  const source=session;
  const currentSource=Boolean(source&&source.id===sessionId&&source.savePath===path.resolve(savePath)&&
    source.fingerprint===fingerprint&&saveFingerprint(savePath)===fingerprint);
  if(checkOnly===true)return {current:currentSource};
  if(!currentSource)throw Error('The equipment list changed. Reload Equipment Mapper before choosing players.');
  if(typeof query!=='string'||query.length>300||!Number.isInteger(page)||page<0||!Array.isArray(selectedRows)||selectedRows.length>30000||selectedRows.some(row=>!Number.isSafeInteger(row)||row<0)||typeof selectedOnly!=='boolean')throw Error('Invalid player search.');
  const normalized=normalizeMapperRules([{...rule,scope:'all',playerRows:[],playerIdentities:[]}])[0],items=source.items;
  const parts=expandMapperRules([normalized],items);
  try {validateMapperSelections(normalized,parts,items);} catch(error) {
    if(/unavailable.*catalog/.test(error.message))throw Error('Select available catalog items before choosing players. '+error.message);
    throw error;
  }
  const key=JSON.stringify([normalized.qbHand,parts.map(part=>[part.action,part.sourceId,part.replacementId,part.matchMode]),MapperEditor.conditions(normalized),normalized.wearingOperator??'all']);
  if(!source.matches.has(key)){
    const rows=new Set();let unreadable=0;
    const modContext=equipmentModContext(source.library.mods),colorsMatch=(asset,other)=>sameColorFamily(asset,other,modContext);
    for(const player of source.players){
      try{
        const raw=JSON.parse(player.rawData);if(!Array.isArray(raw?.loadouts))throw Error();
        const scoped=parts.filter(part=>handMatches(player,part));
        if(scoped.length&&mapperRuleMatches(raw,scoped,items,source.library.resolution??{},colorsMatch))rows.add(player.row);
      }catch{unreadable++;}
    }
    source.matches.set(key,{rows,unreadable});while(source.matches.size>8)source.matches.delete(source.matches.keys().next().value);
  }
  const equipment=source.matches.get(key),selected=new Set(selectedRows),wanted=query.trim().toLowerCase();
  const eligible=source.players.filter(player=>equipment.rows.has(player.row)&&(!rule.teams?.length||rule.teams.includes(player.team))&&(!rule.positions?.length||rule.positions.includes(player.position)));
  const eligibleRows=new Set(eligible.map(player=>player.row)),selectedMatching=selectedRows.filter(row=>eligibleRows.has(row)).length;
  const counts={fingerprint,matchingPlayers:eligible.length,selectedMatching,selectedOutsideFilters:selected.size-selectedMatching,unreadable:equipment.unreadable};
  if(countsOnly===true)return counts;
  const allowedRows=selectedOnly?selected:eligibleRows;
  const visible=source.byName.filter(player=>allowedRows.has(player.row)&&source.searchText.get(player.row).includes(wanted));
  const pages=Math.max(1,Math.ceil(visible.length/100)),current=Math.min(page,pages-1);
  return {...counts,totalMatches:visible.length,page:current,pages,rows:visible.slice(current*100,current*100+100).map(({row,player,team,position,overall})=>({row,player,team,position,overall,outsideFilters:!eligibleRows.has(row)}))};
}
