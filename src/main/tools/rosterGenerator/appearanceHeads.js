import fs from 'node:fs';
// The portrait review supplies the curated tone-4 list. The stock catalogs
// add recipe IDs without requiring the game files at runtime.
const reviewed=JSON.parse(fs.readFileSync(new URL('./data/portrait-reviewed-heads.json',import.meta.url),'utf8'));
const native=JSON.parse(fs.readFileSync(new URL('./data/unique-heads.json',import.meta.url),'utf8'));
const stock=JSON.parse(fs.readFileSync(new URL('./data/stock-generic-heads.json',import.meta.url),'utf8'));
export const PORTRAIT_REVIEWED_HEADS=Object.freeze([...reviewed.heads]);
export const UNIQUE_ROSTER_HEADS=Object.freeze(Object.fromEntries(Object.entries(native.headsByTone).map(([tone,heads])=>[tone,Object.freeze(heads)])));
const uniqueIds=Object.values(UNIQUE_ROSTER_HEADS).flat();
if(Object.keys(UNIQUE_ROSTER_HEADS).some(tone=>!/^[1-8]$/.test(tone))||
   new Set(uniqueIds.map(id=>id.toLowerCase())).size!==uniqueIds.length||
   uniqueIds.some(id=>!/^Unique_[A-Za-z0-9_'-]+_\d+$/i.test(id)))throw Error('Invalid native unique head inventory.');
export const STOCK_GENERIC_HEADS=Object.freeze(Object.fromEntries(Object.entries(stock.headsByTone).map(([tone,heads])=>[tone,Object.freeze(heads)])));
const stockIds=Object.values(STOCK_GENERIC_HEADS).flat();
const genericRecipe=/^Generic_(\d{4})_P_T\d{4}_[A-Z]_([1-8])_[1-4]$/;
if(new Set(stockIds).size!==stockIds.length||Object.entries(STOCK_GENERIC_HEADS).some(([tone,heads])=>
  !/^[1-8]$/.test(tone)||heads.some(id=>genericRecipe.exec(id)?.[2]!==tone||stockGenericPortraitId(id)<1||stockGenericPortraitId(id)>5040)))throw Error('Invalid stock generic head inventory.');
export function stockGenericPortraitId(head){return Number(genericRecipe.exec(head)?.[1]);}
const allowed=new Set(PORTRAIT_REVIEWED_HEADS);
export function portraitHeadFamily(head){return /^Generic_\d+_P_(T\d+)_[A-Z]_4_[1-4]$/.exec(head)?.[1]??null;}
if(allowed.size!==PORTRAIT_REVIEWED_HEADS.length||PORTRAIT_REVIEWED_HEADS.some(head=>!portraitHeadFamily(head)))throw Error('Invalid portrait-reviewed head list.');
export const createMixHeadHistory=()=>({heads:new Set(),families:new Map()});
const headOf=appearance=>appearance.fields.GenericHeadAssetName;
const pick=(values,rng)=>values[Math.floor(rng()*values.length)];
function choosePortrait(candidates,history,rng){
  const count=appearance=>history.families.get(portraitHeadFamily(headOf(appearance)))??0;
  const minimum=Math.min(...candidates.map(count));
  const appearance=pick(candidates.filter(candidate=>count(candidate)===minimum),rng),family=portraitHeadFamily(headOf(appearance));
  history.families.set(family,(history.families.get(family)??0)+1);
  return appearance;
}
export function selectPortraitReviewedAppearance(pool,history,rng){
  const candidates=pool.filter(a=>allowed.has(headOf(a)));
  if(!candidates.length)throw Error('No portrait-reviewed medium-tone head fits this player’s existing appearance rules.');
  const seen=history??createMixHeadHistory(),fresh=candidates.filter(candidate=>!seen.heads.has(headOf(candidate)));
  const appearance=choosePortrait(fresh.length?fresh:candidates,seen,rng);
  seen.heads.add(headOf(appearance));
  return appearance;
}

function pickUnusedUnique(heads,used,rng){
  // A few uniform draws usually find an unused face in a large tone pool.
  // An exact scan handles narrow pools and runs that have nearly exhausted one.
  for(let draw=0;draw<Math.min(8,heads.length);draw++){
    const head=pick(heads,rng);
    if(!used.has(head))return head;
  }
  return pick(heads.filter(head=>!used.has(head)),rng);
}

export function selectRosterAppearance(pool,uniqueHeads,tone,useReviewed,seen,rng,stockHeads=[]){
  const reviewed=useReviewed?pool.filter(item=>allowed.has(headOf(item))):[];
  const bases=reviewed.length?reviewed:pool;
  const observed=tone===5&&stockHeads.length
    ? bases.filter(item=>(item.skinTone??Number(genericRecipe.exec(headOf(item))?.[2]))===tone) : bases;
  const fresh=observed.filter(item=>!seen.heads.has(headOf(item)));
  const unusedStock=stockHeads.filter(head=>!seen.heads.has(head));
  const preferUnique=uniqueHeads.length>0&&(!fresh.length&&!unusedStock.length||rng()<.9);
  const unique=preferUnique?pickUnusedUnique(uniqueHeads,seen.heads,rng):undefined;
  let stockHead;
  if(!unique&&unusedStock.length){
    const observedCount=new Set(fresh.map(headOf)).size;
    if(!observedCount||rng()<unusedStock.length/(unusedStock.length+observedCount))stockHead=pick(unusedStock,rng);
  }
  if(!unique&&!stockHead&&!observed.length)stockHead=pick(stockHeads,rng);
  const choices=unique||stockHead||!fresh.length?bases:fresh;
  const appearance=reviewed.length?choosePortrait(choices,seen,rng):pick(choices,rng);
  const face={id:unique??stockHead??headOf(appearance),source:unique?'unique':'generic',tone};
  seen.heads.add(face.id);
  return {appearance,face};
}
