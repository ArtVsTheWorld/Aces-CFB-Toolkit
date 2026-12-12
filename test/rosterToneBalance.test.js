import test from'node:test';import assert from'node:assert/strict';
import{TONE_WEIGHTS,toneWeights,normalizeGenerationSettings,positionTalentTargets}from'../src/main/tools/rosterGenerator/settings.js';import{loadObservedCatalog}from'../src/main/tools/rosterGenerator/catalog.js';import{rosterPreset,modelForPreset}from'../src/main/tools/rosterGenerator/presets.js';import{generateRosterPreview,validateRosterPreview}from'../src/main/tools/rosterGenerator/core.js';import{WRITE_FIELDS,RATING_FIELDS,PORTRAIT_FIELDS}from'../src/main/tools/rosterGenerator/contract.js';import{VALID_POSITIONS}from'../src/main/tools/equipment/shared.js';
import{rosterHeadEligible,stockGenericPortraitId}from'../src/main/tools/rosterGenerator/appearanceHeads.js';
test('approved base tone weights total 100 and leave tone 5 for the optional mixes',()=>{
 const expected={standard:[8,10,8,9,0,20,32,13],'big-sky':[20,24,18,12,0,12,10,4],hbcu:[0,1,1,4,0,14,60,20]};
 for(const[preset,values]of Object.entries(expected)){assert.deepEqual(Object.values(TONE_WEIGHTS[preset]),values);for(const position of VALID_POSITIONS){const w=toneWeights(preset,position,[]);assert.equal(Object.values(w).reduce((a,b)=>a+b,0),100);assert.equal(w[5],0);assert.ok(w[8]>0);assert.ok(Object.values(w).every(v=>v>=0));}const copy=toneWeights(preset,'QB',[]);copy[1]=99;assert.deepEqual(Object.values(toneWeights(preset,'QB',[])),values);}
 for(const position of ['K','P'])assert.deepEqual(toneWeights('hbcu',position,[]),toneWeights('hbcu','QB',[]));
});
test('new tone balance preserves complete physical packages, head-name validity and football ratings',()=>{
 const catalog=loadObservedCatalog(),preset=rosterPreset('building-blocks'),targets=VALID_POSITIONS.flatMap(position=>Array.from({length:3},()=>position)).map((position,row)=>({row,position,visualRow:row,visualOwners:[row],rawData:JSON.stringify({loadouts:[{loadoutType:'PlayerOnField',loadoutElements:[]}]}),original:{...Object.fromEntries(WRITE_FIELDS.map(f=>[f,0])),FirstName:'Old',LastName:String(row),OverallRating:70,CurrentNILCompensation:30}}));let football;
 for(const skinTonePreset of Object.keys(TONE_WEIGHTS)){const settings=normalizeGenerationSettings({skinTonePreset}),model=modelForPreset(catalog,preset,settings,positionTalentTargets(targets,preset,settings)),preview=generateRosterPreview({team:{name:'Test',teamIndex:1,branding:'nike'},targets,model,preset,seed:29});assert.equal(validateRosterPreview(preview,targets,model),true);assert.equal(preview.blocking.length,0);assert.ok(preview.players.every(p=>p.provenance.skinTone!==5));const ratings=preview.players.map(p=>RATING_FIELDS.map(f=>p.fields[f]));if(football)assert.deepEqual(ratings,football);else football=ratings;}
});

test('normal generation keeps its seeded faces and identity while using verified portraits or generated fallbacks',()=>{
 const catalog=loadObservedCatalog(),preset=rosterPreset('building-blocks');
 const targets=VALID_POSITIONS.flatMap(position=>Array.from({length:3},()=>position)).map((position,row)=>({row,position,visualRow:row,visualOwners:[row],rawData:JSON.stringify({loadouts:[{loadoutType:'PlayerOnField',loadoutElements:[]}]}),original:{...Object.fromEntries(WRITE_FIELDS.map(f=>[f,0])),FirstName:'Old',LastName:String(row),OverallRating:70,CurrentNILCompensation:30}}));
 const settings=normalizeGenerationSettings({appearanceMix:'latino-polynesian',appearanceMixPercent:70});
 const model=modelForPreset(catalog,preset,settings,positionTalentTargets(targets,preset,settings));
 const options={team:{name:'Test',teamIndex:1,branding:'nike'},targets,model,preset,seed:29};
 const preview=generateRosterPreview(options);
 assert.equal(validateRosterPreview(preview,targets,model),true);
 assert.ok(preview.players.filter(p=>p.provenance.face.source==='unique').length>targets.length*.75);
 assert.equal(new Set(preview.players.map(p=>p.fields.GenericHeadAssetName)).size,targets.length);
 const variants=new Set();
 const variantTones={latino:new Set(),polynesian:new Set()};
 for(const player of preview.players){
  const {face,appearance,appearanceMix}=player.provenance,base=model.catalog.appearances.find(item=>item.id===appearance);
  const raw=JSON.parse(player.rawData);
  variants.add(appearanceMix);
  assert.equal(face.id,player.fields.GenericHeadAssetName);
  assert.ok(rosterHeadEligible(face.id,player.fields.CharacterBodyType));
  assert.equal(player.fields.IsNIL,false);
  assert.equal(player.fields.PLYR_GENERICHEAD,'NoHead');
  const mapped=face.source==='generic'&&face.id!==base.fields.GenericHeadAssetName
    ? stockGenericPortraitId(face.id) : model.catalog.uniquePortraits[face.id];
  const expected=mapped?{PLYR_PORTRAIT:mapped,PortraitForceSilhouette:false,PortraitSwappableLibraryPath:'library_icons_brt'}:base.fields;
  for(const key of PORTRAIT_FIELDS)assert.equal(player.fields[key],expected[key],key);
  if(appearanceMix!=='standard')variantTones[appearanceMix].add(face.tone);
  if(face.source==='unique'){assert.ok(model.catalog.uniqueHeads[face.tone].includes(face.id));assert.equal(raw.skinTone,face.tone);}
  else assert.ok(!Object.hasOwn(raw,'skinTone'));
 }
 assert.deepEqual(variants,new Set(['standard','latino','polynesian']));
 for(const tones of Object.values(variantTones))assert.deepEqual(tones,new Set([4,5]));
 const matched=preview.players.find(player=>model.catalog.uniquePortraits[player.provenance.face.id]);
 assert.ok(matched);
 const uniquePortraits={...model.catalog.uniquePortraits};
 delete uniquePortraits[matched.provenance.face.id];
 const fallbackModel={...model,catalog:{...model.catalog,uniquePortraits}};
 const fallback=generateRosterPreview({...options,model:fallbackModel});
 assert.equal(validateRosterPreview(fallback,targets,fallbackModel),true);
 assert.deepEqual(fallback.players.map(player=>player.provenance.face),preview.players.map(player=>player.provenance.face));
 const fallbackPlayer=fallback.players.find(player=>player.row===matched.row),base=model.catalog.appearances.find(item=>item.id===matched.provenance.appearance);
 for(const key of PORTRAIT_FIELDS)assert.equal(fallbackPlayer.fields[key],base.fields[key],key);
 for(const key of ['FirstName','LastName','PresentationId','PLYR_ASSETNAME','IsNIL','PLYR_GENERICHEAD'])assert.equal(fallbackPlayer.fields[key],matched.fields[key],key);
 const wrongPortrait=structuredClone(preview);
 wrongPortrait.players.find(player=>player.row===matched.row).fields.PLYR_PORTRAIT=0;
 assert.throws(()=>validateRosterPreview(wrongPortrait,targets,model),/portrait/i);
 const tampered=structuredClone(preview),first=tampered.players.find(player=>player.provenance.face.source==='unique');
 const raw=JSON.parse(first.rawData);raw.skinTone=raw.skinTone===1?2:1;first.rawData=JSON.stringify(raw);
 assert.throws(()=>validateRosterPreview(tampered,targets,model),/visual|appearance/i);
});

test('the Latino, Polynesian and combined mixes select stock tone-5 heads with their matching portraits',()=>{
 const catalog=loadObservedCatalog(),preset=rosterPreset('building-blocks');
 const targets=VALID_POSITIONS.flatMap(position=>Array.from({length:3},()=>position)).map((position,row)=>({row,position,visualRow:row,visualOwners:[row],rawData:JSON.stringify({loadouts:[{loadoutType:'PlayerOnField',loadoutElements:[]}]}),original:{...Object.fromEntries(WRITE_FIELDS.map(f=>[f,0])),FirstName:'Old',LastName:String(row),OverallRating:70,CurrentNILCompensation:30}}));
 for(const appearanceMix of ['latino','polynesian','latino-polynesian']){
  const settings=normalizeGenerationSettings({appearanceMix,appearanceMixPercent:100});
  const model=modelForPreset(catalog,preset,settings,positionTalentTargets(targets,preset,settings));
  const preview=generateRosterPreview({team:{name:'Test',teamIndex:1,branding:'nike'},targets,model,preset,seed:29});
  assert.equal(validateRosterPreview(preview,targets,model),true);
  assert.deepEqual(new Set(preview.players.map(({provenance})=>provenance.face.tone)),new Set([4,5]));
  const added=preview.players.filter(({provenance:{face}})=>face.tone===5&&face.source==='generic');
  assert.ok(added.length,appearanceMix);
  for(const {provenance:{face},fields} of added){
   assert.ok(model.catalog.stockGenericHeads[5].includes(face.id));
   assert.equal(fields.PLYR_PORTRAIT,stockGenericPortraitId(face.id));
  }
 }
});
