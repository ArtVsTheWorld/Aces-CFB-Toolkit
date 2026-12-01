import {mulberry32} from '../longSnap/core.js';
import {validSurname} from './names.js';
import {nameKey} from './namePoolData.js';
import {rosterToneNamePools} from './nameToneCatalog.js';
import {rosterHomeOf} from './playerState.js';

// At most one pair, on eight percent of rosters. Keep each player's complete
// observed head/body package; pair players who already have the exact same tone.
export function planBrothers(players,model,seed,unavailable=[]){
  const rng=mulberry32((seed^0x42524f)>>>0),byRow=new Map();
  if(rng()>=.08)return byRow;
  const rows=[...players].sort((a,b)=>a.row-b.row),blocked=new Set(unavailable.map(nameKey)),pairs=[];
  for(const a of rows)for(const b of rows){
    if(a.row>=b.row||a.provenance.skinTone!==b.provenance.skinTone||nameKey(a.fields.FirstName)===nameKey(b.fields.FirstName))continue;
    const origin=a.provenance.familyOriginal??{lastName:a.fields.LastName,surname:a.provenance.surname,home:rosterHomeOf(a.fields)};
    // Keep the school's planned state/pipeline distribution intact: relatives
    // can share a town without moving a player to another recruiting region.
    if(origin.home.state!==b.fields.PLYR_HOME_STATE||origin.home.pipeline!==b.fields.HomePipeline)continue;
    const mix=b.provenance.appearanceMix??'standard';
    const {last}=rosterToneNamePools(model.catalog,mix,b.provenance.skinTone);
    if(origin.surname.suffix||!origin.home.town||!validSurname(origin.lastName,origin.surname,last))continue;
    const newName=nameKey(`${b.fields.FirstName} ${origin.lastName}`);
    if(blocked.has(newName)||rows.some(p=>p.row!==b.row&&nameKey(`${p.fields.FirstName} ${p.fields.LastName}`)===newName))continue;
    pairs.push({a,b,origin});
  }
  if(!pairs.length)return byRow;
  const {a,b,origin}=pairs[Math.floor(rng()*pairs.length)];
  byRow.set(a.row,{siblingRow:b.row,...structuredClone(origin)});
  byRow.set(b.row,{siblingRow:a.row,...structuredClone(origin)});
  return byRow;
}
