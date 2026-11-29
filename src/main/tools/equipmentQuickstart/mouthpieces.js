import {isOriginalEaPlayer} from '../../services/originalEaPlayers.js';
import {positionGroup} from '../../../shared/positionGroups.js';
import {equipmentSemantics,recolorMouthpieceItem} from '../equipment/catalog.js';
import {equippedMask,isHangingMouthpiece} from '../equipment/core/compatibility.js';
import {shuffledFrequencyCandidates} from '../equipment/core/frequency.js';
import {mulberry32} from '../equipment/core/patcher.js';
import {parseRef,sf} from '../equipment/openSave.js';

// Benchmarked against a fresh CFB 27 dynasty, with room for player variety.
export const QUICKSTART_HANGING_LIMITS=Object.freeze({
  QB:5,HB:20,FB:5,WR:20,TE:15,OL:5,EDGE:10,DT:5,LB:15,CB:20,FS:20,SS:20,'K/P':0
});
const field=raw=>{try{return JSON.parse(raw);}catch{return null;}};
const onField=raw=>Array.isArray(raw?.loadouts)?raw.loadouts.filter(l=>l?.loadoutType==='PlayerOnField'&&Array.isArray(l.loadoutElements)):[];
const hanging=element=>element?.slotType==='MouthWear'&&isHangingMouthpiece(element.itemAssetName);

export function limitQuickstartHangingMouthpieces({players,visuals,visualsTableId,changes,rosterRows,originalVisuals,seed,settings}){
  const edited=new Map(changes.map(change=>[change.target.row,change])),groups=new Map(),owners=new Map();
  for(const record of players){
    if(!record||record.isEmpty)continue;
    const ref=parseRef(sf(record,'CharacterVisuals'));
    if(ref?.tableId===visualsTableId)owners.set(ref.row,(owners.get(ref.row)??0)+1);
  }
  const useUnlocked=settings.mods.unlocked;
  for(const row of rosterRows){
    const record=players[row];
    if(!record||record.isEmpty)continue;
    const group=positionGroup(sf(record,'Position')),percent=QUICKSTART_HANGING_LIMITS[group];
    if(percent===undefined)continue;
    const ref=parseRef(sf(record,'CharacterVisuals')),visual=ref?.tableId===visualsTableId?visuals[ref.row]:null;
    if(!visual||visual.isEmpty)continue;
    const raw=field(sf(visual,'RawData')),outfits=onField(raw);
    if(!outfits.length)continue;
    if(!groups.has(group))groups.set(group,{percent,total:0,untouched:0,candidates:[]});
    const option=groups.get(group);
    option.total++;
    const worn=outfits.filter(l=>l.loadoutElements.some(hanging));
    if(!worn.length)continue;
    const change=edited.get(row);
    if(change?.visualsRow!==ref.row||owners.get(ref.row)!==1||settings.mods.protectOriginalEaPlayers&&isOriginalEaPlayer(record)){
      option.untouched++;
      continue;
    }
    const original=originalVisuals?.get(ref.row);
    const hadHanging=original?onField(field(original)).some(l=>l.loadoutElements.some(hanging)):false;
    option.candidates.push({visual,raw,worn,change,priority:Number(hadHanging)*2+Number(worn.some(l=>equippedMask(l.loadoutElements,useUnlocked)))});
  }
  const random=mulberry32((seed^0x4d4f5554)>>>0);
  return Object.fromEntries([...groups].map(([group,{percent,total,untouched,candidates}])=>{
    const target=Math.floor(total*percent/100),keep=Math.max(0,target-untouched);
    const ordered=shuffledFrequencyCandidates(candidates,random).sort((a,b)=>b.priority-a.priority);
    const excess=ordered.slice(keep);
    for(const {visual,raw,worn,change} of excess){
      const corrections=[];
      for(const loadout of worn)for(const element of loadout.loadoutElements.filter(hanging)){
        const oldItem=element.itemAssetName,color=equipmentSemantics(oldItem)?.colors?.[0]??'white';
        const newItem=equippedMask(loadout.loadoutElements,useUnlocked)?'GearMouthpiece_None':
          recolorMouthpieceItem('GearMouthpiece_PacifierDual_White',color);
        element.itemAssetName=newItem;
        corrections.push({slot:'MouthWear',oldItem,newItem});
      }
      visual.RawData=JSON.stringify(raw);
      change.hangingMouthpieceCorrections=corrections;
    }
    return [group,{percent,total,target,untouched,adjusted:excess.length,after:untouched+Math.min(candidates.length,keep)}];
  }));
}
