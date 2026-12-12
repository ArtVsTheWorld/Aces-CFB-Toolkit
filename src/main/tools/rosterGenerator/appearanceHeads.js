import fs from 'node:fs';
// The portrait review supplies the curated tone-4 list. The stock catalogs
// add recipe IDs without requiring the game files at runtime.
const reviewed=JSON.parse(fs.readFileSync(new URL('./data/portrait-reviewed-heads.json',import.meta.url),'utf8'));
const native=JSON.parse(fs.readFileSync(new URL('./data/unique-heads.json',import.meta.url),'utf8'));
const stock=JSON.parse(fs.readFileSync(new URL('./data/stock-generic-heads.json',import.meta.url),'utf8'));
const heavyOnly=JSON.parse(fs.readFileSync(new URL('./data/heavy-only-faces.json',import.meta.url),'utf8'));
export const HEAVY_ONLY_FACE_CATALOG=Object.freeze({
  genericShapes:Object.freeze(heavyOnly.genericShapes),
  uniqueHeads:Object.freeze(heavyOnly.uniqueHeads),
  genericRecipeOverrides:Object.freeze({
    stock:Object.freeze(heavyOnly.genericRecipeOverrides.stock),
    revamp:Object.freeze(heavyOnly.genericRecipeOverrides.revamp),
  })
});
export const PORTRAIT_REVIEWED_HEADS=Object.freeze([...reviewed.heads]);
export const UNIQUE_ROSTER_HEADS=Object.freeze(Object.fromEntries(Object.entries(native.headsByTone).map(([tone,heads])=>[tone,Object.freeze(heads)])));
const uniqueIds=Object.values(UNIQUE_ROSTER_HEADS).flat();
if(Object.keys(UNIQUE_ROSTER_HEADS).some(tone=>!/^[1-8]$/.test(tone))||
   new Set(uniqueIds.map(id=>id.toLowerCase())).size!==uniqueIds.length||
   uniqueIds.some(id=>!/^Unique_[A-Za-z0-9_'-]+_\d+$/i.test(id)))throw Error('Invalid native unique head inventory.');
export const STOCK_GENERIC_HEADS=Object.freeze(Object.fromEntries(Object.entries(stock.headsByTone).map(([tone,heads])=>[tone,Object.freeze(heads)])));
const stockIds=Object.values(STOCK_GENERIC_HEADS).flat();
const genericRecipe=/^Generic_(\d{4})_P_T\d{4}_[A-Z]_([1-8])_[1-4]$/i;
const heavyShapes=new Set(HEAVY_ONLY_FACE_CATALOG.genericShapes);
const heavyUnique=new Set(HEAVY_ONLY_FACE_CATALOG.uniqueHeads);
const recipeOverrides=HEAVY_ONLY_FACE_CATALOG.genericRecipeOverrides;
if(!heavyShapes.size||!heavyUnique.size||
   heavyShapes.size!==HEAVY_ONLY_FACE_CATALOG.genericShapes.length||heavyUnique.size!==HEAVY_ONLY_FACE_CATALOG.uniqueHeads.length||
   [...heavyShapes].some(shape=>!/^T\d{4}$/.test(shape))||[...heavyUnique].some(head=>!uniqueIds.includes(head)))throw Error('Invalid Heavy-only face shortlist.');
if(Object.values(recipeOverrides).some(overrides=>Object.entries(overrides).some(([head,shape])=>
   !genericRecipe.test(head)||head!==head.toLowerCase()||!/^T\d{4}$/.test(shape))))throw Error('Invalid generic head recipe override.');

export function rosterHeadEligible(head,bodyType,headRecipeProfile='stock'){
  if(typeof head!=='string'||!head)return false;
  if(bodyType==='Heavy')return true;
  const preset=head.toLowerCase();
  // Revamp changes the recipe behind existing preset IDs. The ID and its
  // associated portrait remain the same even when the underlying shape changes.
  const shape=(headRecipeProfile==='revamp'?recipeOverrides.revamp[preset]:undefined)??recipeOverrides.stock[preset]
    ??/^Generic_\d{4}_P_(T\d{4})_/i.exec(head)?.[1].toUpperCase();
  return !heavyUnique.has(head)&&!heavyShapes.has(shape);
}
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
  return pick(candidates.filter(candidate=>count(candidate)===minimum),rng);
}
function rememberPortrait(head,history){
  const family=portraitHeadFamily(head);
  if(family)history.families.set(family,(history.families.get(family)??0)+1);
}
export function selectPortraitReviewedAppearance(pool,history,rng,headRecipeProfile='stock'){
  const candidates=pool.filter(a=>allowed.has(headOf(a))&&rosterHeadEligible(headOf(a),a.fields.CharacterBodyType,headRecipeProfile));
  if(!candidates.length)throw Error('No portrait-reviewed medium-tone head fits this player’s existing appearance rules.');
  const seen=history??createMixHeadHistory(),fresh=candidates.filter(candidate=>!seen.heads.has(headOf(candidate)));
  const appearance=choosePortrait(fresh.length?fresh:candidates,seen,rng);
  rememberPortrait(headOf(appearance),seen);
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

function replaceRestrictedFace({appearance,tone,stockHead,unique,pool,reviewed,stockHeads,uniqueHeads,seen,rng,genericFallbacks,headRecipeProfile}){
  const eligible=head=>rosterHeadEligible(head,appearance.fields.CharacterBodyType,headRecipeProfile);
  const eligibleGeneric=head=>Number(genericRecipe.exec(head)?.[2])===tone&&eligible(head);
  const observed=choices=>[...new Set(choices.map(headOf))].filter(eligibleGeneric);
  const observedHeads=observed(pool), reviewedHeads=observed(reviewed);
  const stock=stockHeads.filter(eligible), uniques=uniqueHeads.filter(eligible);
  const generics=stockHead?[stock,reviewedHeads,observedHeads]:[reviewedHeads,observedHeads,stock];
  const sources=unique?[uniques,...generics]:[...generics,uniques];
  const fresh=sources.map(candidates=>candidates.filter(head=>!seen.heads.has(head)));
  const choices=fresh.find(candidates=>candidates.length)??sources.find(candidates=>candidates.length);
  if(choices)return pick(choices,rng);
  // The chosen body and equipment are already final. In a narrowed pool,
  // borrow only a verified same-tone head from outside that body pool.
  const broader=genericFallbacks().filter(eligibleGeneric);
  const unused=broader.filter(head=>!seen.heads.has(head));
  if(!broader.length)throw Error('No same-tone face is eligible for the generated body type.');
  return pick(unused.length?unused:broader,rng);
}

export function selectRosterAppearance(pool,uniqueHeads,tone,useReviewed,seen,rng,stockHeads=[],{
  genericFallbacks=()=>[],headRecipeProfile='stock',
}={}){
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
  // Keep the generated build and defer committing the face until we know it.
  const proposed=unique??stockHead??headOf(appearance);
  const selected=rosterHeadEligible(proposed,appearance.fields.CharacterBodyType,headRecipeProfile)?proposed
    : replaceRestrictedFace({appearance,tone,stockHead,unique,pool,reviewed,stockHeads,uniqueHeads,seen,rng,genericFallbacks,headRecipeProfile});
  const face={id:selected,source:/^Unique_/i.test(selected)?'unique':'generic',tone};
  if(reviewed.length)rememberPortrait(proposed===selected?headOf(appearance):selected,seen);
  seen.heads.add(face.id);
  return {appearance,face};
}
