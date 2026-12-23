import test from 'node:test';import assert from 'node:assert/strict';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';
import {buildMapperPreview,mapperCompatibilityIssue} from '../src/main/tools/equipmentMapper/core.js';
import {createMapperReviewSource,applyMapperReviewChoices,normalizeMapperReviewChoices,proposeMapperFix,includeAutomaticMapperFits} from '../src/main/tools/equipmentMapper/conflictReview.js';
import {facemaskFitsHelmet} from '../src/main/tools/equipment/core/helmets.js';
const lib=mapperCatalog({confirmed:true,unlocked:true,raw:true,eljax:true}),e=(slotType,itemAssetName)=>({slotType,itemAssetName}),id=(slot,asset)=>{const item=lib.items.find(i=>i.slot===slot&&i.asset===asset);assert.ok(item,slot+' '+asset);return item.id;};
const copy=(slot,asset)=>({action:'copy',replacementId:id(slot,asset),scope:'all'}),remove=(slot,asset,none)=>({action:'replace',sourceId:id(slot,asset),replacementId:id(slot,none),scope:'all',matchMode:'asset'});
const player=(row,elements,extra={})=>({row,visualRow:row,team:'Test',player:'Test '+row,position:'WR',branding:'nike',rawData:JSON.stringify({keep:{unknown:true},loadouts:[{loadoutType:'PlayerOnField',loadoutElements:elements}]}),...extra});
const shirt='G_CompressionT_Crew_ShortSleeve_Basic_WHI',sleeveless='Gear_Undershirt_CompressionTCrewSleeveless_White',quarter='GearArmSleeve_Quarter_sleeveLongUnderarmor_normal_White',longshirt='G_CompressionT_Crew_LongSleeve_NikeHQ_B_GLD';
const cutoff=()=>[e('OuterPants','GearPants_Cutoff'),e('OuterShirt','Gear_JerseyStyle_RolledLow'),e('InnerShirt',shirt),e('FacePaint','FaceMarks_EyeTapeLeft')];
const sleeveRule=copy('LeftArmWear',quarter);
const source=(players,rules)=>createMapperReviewSource(buildMapperPreview(players,lib,rules),lib),asset=(raw,slot)=>JSON.parse(raw).loadouts[0].loadoutElements.find(e=>e.slotType===slot)?.itemAssetName;
const useFix=s=>({groups:Object.fromEntries(s.groups.map(group=>[group.id,'fix']))});
test('a sleeve adjustment waits for a decision and can preserve cutoff pants',()=>{
 const input=[player(1,cutoff()),player(2,cutoff())],before=structuredClone(input),s=source(input,[sleeveRule]);
 assert.equal(s.groups.length,1);assert.equal(s.groups[0].players.length,2);assert.equal(s.groups[0].variants.length,1);assert.equal(s.groups[0].variants[0].available,true);assert.deepEqual(normalizeMapperReviewChoices(s).groups,{});assert.throws(()=>applyMapperReviewChoices(s,{}),/choose how to handle/i);
 const result=applyMapperReviewChoices(s,useFix(s));assert.deepEqual(result.summary,{fixed:2,skipped:0,anyway:0});assert.equal(result.preview.compatibilityWarnings.length,0);
 for(const p of result.preview.changes){assert.equal(asset(p.newRawData,'InnerShirt'),sleeveless);assert.equal(asset(p.newRawData,'OuterPants'),'GearPants_Cutoff');assert.equal(asset(p.newRawData,'LeftArmWear'),quarter);assert.equal(p.edits.filter(e=>e.compatibilityFix).length,1);assert.equal(asset(p.newRawData,'FacePaint'),'FaceMarks_EyeTapeLeft');assert.deepEqual(JSON.parse(p.newRawData).keep,{unknown:true});}
 assert.deepEqual(input,before);assert.equal(asset(s.preview.changes[0].newRawData,'OuterPants'),'GearPants_Cutoff');
});
test('Skip is atomic per player, Apply Anyway retains the original mapping, and per-player choices override a group',()=>{
 const s=source([player(1,cutoff()),player(2,cutoff()),player(3,cutoff())],[sleeveRule]),g=s.groups[0].id;
 const r=applyMapperReviewChoices(s,{groups:{[g]:'skip'},players:{2:'anyway',3:'fix'}});assert.deepEqual(r.summary,{fixed:1,skipped:1,anyway:1});assert.deepEqual(r.preview.changes.map(p=>p.row),[2,3]);assert.deepEqual(r.preview.compatibilityWarnings.map(p=>p.row),[2]);assert.equal(asset(r.preview.changes[0].newRawData,'OuterPants'),'GearPants_Cutoff');assert.equal(r.preview.impact.unchanged,1);assert.match(r.preview.impact.unchangedReasons.at(-1).reason,/conflict review/);
 const skip=applyMapperReviewChoices(s,{groups:{[g]:'skip'}});assert.equal(skip.preview.changes.length,0);assert.equal(skip.preview.compatibilityWarnings.length,0);
 const again=applyMapperReviewChoices(s,useFix(s));assert.equal(again.preview.changes.length,3);assert.ok(again.preview.changes.every(p=>p.edits.filter(e=>e.compatibilityFix).length===1),'Editing choices never stacks repairs');
});
test('arm and shirt fixes preserve whichever item was requested',()=>{
 for(const [elements,rule,keptSlot,keptAsset] of [
  [[e('InnerShirt',shirt)],copy('LeftArmWear',quarter),'LeftArmWear',quarter],
  [[e('LeftArmWear',quarter)],copy('InnerShirt',shirt),'InnerShirt',shirt],
  [[e('LeftArmWear',quarter),e('LeftWristWear','GearWrist_wristTapedNormal_White')],copy('InnerShirt',longshirt),'InnerShirt',longshirt],
  [[e('LeftArmWear','GearArmSleeve_Full_sleeveLongUnderarmor_normal_White')],copy('LeftWristWear','GearWrist_wristTapedNormal_White'),'LeftWristWear','GearWrist_wristTapedNormal_White']
 ]){const s=source([player(1,elements)],[rule]);assert.equal(s.groups.length,1);assert.equal(s.groups[0].variants[0].available,true,JSON.stringify(s.groups));const r=applyMapperReviewChoices(s,useFix(s));assert.equal(asset(r.preview.changes[0].newRawData,keptSlot),keptAsset);assert.equal(r.preview.compatibilityWarnings.length,0);}
});
test('contradictory requested items and explicit no-op assignments cannot be undone by a fix',()=>{
 for(const elements of [[],[e('LeftArmWear',quarter)]]){
  const s=source([player(1,elements)],[copy('InnerShirt',shirt),copy('LeftArmWear',quarter)]);assert.equal(s.groups[0].variants[0].available,false);assert.throws(()=>applyMapperReviewChoices(s,useFix(s)),/no verified fix/);assert.throws(()=>applyMapperReviewChoices(s,{groups:{[s.groups[0].id]:'anyway'}}),/needs a verified fit/);assert.deepEqual(applyMapperReviewChoices(s,{players:{1:'skip'}}).preview.changes,[]);
 }
});
test('mask/mouthpiece and relaxed tee/jersey repairs keep requested slots and preserve unrelated layers',()=>{
 const mask=lib.items.find(i=>i.asset==='GearNeckpad_VintageNeckRoll'),tee='G_CompressionT_Crew_ShortSleeve_99Club_B_GOL';
 for(const [elements,rules,slot,value]of [
  [[e('MouthWear','GearMouthpiece_PacifierDual_White')],[copy(mask.slot,mask.asset)],mask.slot,mask.asset],
  [[e(mask.slot,mask.asset)],[copy('MouthWear','GearMouthpiece_PacifierDual_White')],'MouthWear','GearMouthpiece_PacifierDual_White'],
  [[e('OuterShirt','Gear_JerseyStyle_RolledLowest_Untucked')],[copy('InnerShirt',tee)],'InnerShirt',tee]
 ]){const s=source([player(1,elements)],rules);assert.equal(s.groups[0].variants[0].available,true,JSON.stringify(s.groups));const r=applyMapperReviewChoices(s,useFix(s));assert.equal(asset(r.preview.changes[0].newRawData,slot),value);}
});
test('Mapper blocks a known helmet and mask mismatch without offering Apply Anyway',()=>{
 const helmet='GearHelmet_Speed_Flex',mask=lib.items.find(i=>i.slot==='FaceMask'&&!facemaskFitsHelmet(i.asset,helmet)&&lib.items.some(h=>h.slot==='HeadWear'&&facemaskFitsHelmet(i.asset,h.asset)));assert.ok(mask);
 const s=source([player(1,[e('HeadWear',helmet)])],[copy('FaceMask',mask.asset)]);
 assert.equal(s.groups.length,0);assert.equal(s.preview.changes.length,0);
 assert.match(s.preview.blocked[0].reason,/matching helmet and facemask/);
});
test('Mapper accepts an exact helmet and mask pair observed in the preseason save',()=>{
 const helmet='GearHelmet_SchuttF7Pro',mask='GearFaceMask_F7RobotJagged';
 const s=source([player(1,[e('HeadWear',helmet),e('FaceMask','GearFaceMask_F7ProRobot')])],[copy('FaceMask',mask)]);
 assert.equal(s.groups.length,0);
 assert.equal(asset(s.preview.changes[0].newRawData,'FaceMask'),mask);
});
test('a helmet-only change proposes only a catalog-verified, position-legal facemask',()=>{
 const oldHelmet='GearHelmet_SchuttF7',helmet='GearHelmet_SchuttF7Pro';
 const oldMask='GearFaceMask_F73BarRB',cage='GearFaceMask_F7FullCage';
 assert.equal(facemaskFitsHelmet(cage,helmet),true,'The full cage fits this helmet but is restricted by position');
 const catalog={...lib,items:lib.items.filter(item=>item.slot!=='FaceMask'||[oldMask,cage].includes(item.asset))};
 const rule={action:'replace',sourceId:id('HeadWear',oldHelmet),replacementId:id('HeadWear',helmet),scope:'all',matchMode:'asset'};
 const outfit=[e('HeadWear',oldHelmet),e('FaceMask',oldMask)];
 const roster=[player(1,outfit),player(2,outfit,{position:'LT'})];
 const review=createMapperReviewSource(includeAutomaticMapperFits(buildMapperPreview(roster,catalog,[rule]),catalog),catalog),group=review.groups[0];
 assert.equal(group.requiresVerifiedFix,true);
 assert.deepEqual(group.players.map(row=>row.ruleIndexes),[[0],[0]]);
 assert.equal(review.fixes.get(1).available,false,'The receiver cannot use the only verified alternative');
 assert.equal(review.fixes.get(2).available,true);
 assert.throws(()=>applyMapperReviewChoices(review,useFix(review)),/Skip this player or edit the rule/);
 assert.throws(()=>applyMapperReviewChoices(review,{players:{1:'anyway'}}),/needs a verified fit/);
 const reviewed=applyMapperReviewChoices(review,{players:{1:'skip',2:'fix'}});
 assert.deepEqual(reviewed.preview.changes.map(change=>change.row),[2]);
 assert.equal(asset(reviewed.preview.changes[0].newRawData,'HeadWear'),helmet);
 assert.equal(asset(reviewed.preview.changes[0].newRawData,'FaceMask'),cage);
 const locked=source(roster,[rule,copy('FaceMask',oldMask)]);
 assert.equal(locked.groups.length,1);
 assert.deepEqual(locked.groups[0].players.map(p=>p.ruleIndexes),[[0,1],[0,1]]);
 assert.equal(locked.groups[0].variants[0].available,false,'An explicitly requested incompatible mask needs Edit Rule or Skip');
 assert.deepEqual(applyMapperReviewChoices(locked,{groups:{[locked.groups[0].id]:'skip'}}).preview.changes,[]);
});
test('a barless Axiom assignment fills an empty visor slot but asks before replacing a dark visor',()=>{
 const helmet='GearHelmet_Axiom',mask='GearFaceMask_Axiom3BarSingle',clear='GearVisor_visorOakley_clear',dark='GearVisor_visorDark';
 const outfit=[e('HeadWear',helmet),e('FaceMask','GearFaceMask_AxiomRobotStraight')];
 const input=[player(1,outfit),player(2,[...outfit,e('Visor',dark)]),player(3,[...outfit,e('Visor',clear)])];
 const rules=[copy('FaceMask',mask)];
 const preview=includeAutomaticMapperFits(buildMapperPreview(input,lib,rules),lib);
 assert.deepEqual(preview.compatibilityWarnings.map(warning=>warning.row),[2]);
 assert.equal(asset(preview.changes[0].newRawData,'Visor'),clear);
 assert.match(preview.changes[0].edits.at(-1).automaticFitReason,/Clear Oakley/);
 assert.equal(asset(preview.changes[1].newRawData,'Visor'),dark);
 assert.equal(preview.changes[2].edits.length,1);
 const review=createMapperReviewSource(preview,lib);
 assert.equal(review.fixes.get(2).available,true);
 assert.throws(()=>applyMapperReviewChoices(review,{players:{2:'anyway'}}),/needs a verified fit/);
 const reviewed=applyMapperReviewChoices(review,{players:{2:'fix'}}).preview;
 assert.equal(asset(reviewed.changes[1].newRawData,'Visor'),clear);
 assert.equal(reviewed.changes[1].edits.at(-1).automaticFitReason,undefined);
 const locked=source([input[1]],[...rules,copy('Visor',dark)]);
 assert.equal(locked.groups[0].variants[0].available,false);
 assert.deepEqual(locked.groups[0].players[0].ruleIndexes,[0,1]);
 assert.match(locked.groups[0].reason,/clear Oakley visor/);
});
test('close helmet pairings preserve the mask design and fall back only when the result is predictable',()=>{
 const from='GearHelmet_SchuttF7',to='GearHelmet_SchuttF7Pro',oldMask='GearFaceMask_F73BarRB';
 const exact='GearFaceMask_F7Pro3BarLB',fallback='GearFaceMask_F7Pro2Bar',alternate='GearFaceMask_F7Pro3BarRB';
 const rules=[{action:'replace',sourceId:id('HeadWear',from),replacementId:id('HeadWear',to),matchMode:'asset',scope:'all'}];
 const players=[player(1,[e('HeadWear',from),e('FaceMask',oldMask)]),player(2,[e('HeadWear',from),e('FaceMask','GearFaceMask_F7RobotJagged')])];
 const plan=masks=>{
   const catalog={...lib,items:lib.items.filter(item=>item.slot!=='FaceMask'||masks.includes(item.asset)).reverse()};
   return includeAutomaticMapperFits(buildMapperPreview(players,catalog,rules),catalog);
 };
 const close=plan([exact,fallback,alternate,oldMask]);
 assert.deepEqual(close.compatibilityWarnings,[]);
 assert.equal(asset(close.changes[0].newRawData,'FaceMask'),exact);
 assert.match(close.changes[0].edits.at(-1).automaticFitReason,/F7 Pro/);
 assert.equal(close.changes[1].edits.length,1);
 assert.equal(asset(close.changes[1].newRawData,'FaceMask'),'GearFaceMask_F7RobotJagged');
 assert.equal(asset(plan([fallback]).changes[0].newRawData,'FaceMask'),fallback);
 // Unlocked reuses the alternate for the Garrett custom. It is no longer a competing 3 Bar style.
 assert.equal(asset(plan([fallback,alternate]).changes[0].newRawData,'FaceMask'),fallback);
});
test('AEA 1.71 automatically fits the visible 3 Bar RB instead of the Myles Garrett Custom',()=>{
 const from='GearHelmet_SchuttF7',to='GearHelmet_SchuttF7Pro',oldMask='GearFaceMask_F73BarRB';
 const catalog=mapperCatalog({confirmed:true,unlocked:true,ace:true});
 const rules=[{action:'replace',sourceId:id('HeadWear',from),replacementId:id('HeadWear',to),matchMode:'asset',scope:'all'}];
 const players=[
   player(1,[e('HeadWear',from),e('FaceMask',oldMask)],{position:'DT'}),
   player(2,[e('HeadWear',from),e('FaceMask','GearFaceMask_F7Robot')])
 ];
 const fixed=includeAutomaticMapperFits(buildMapperPreview(players,catalog,rules),catalog);
 assert.deepEqual(fixed.compatibilityWarnings,[]);
 assert.equal(asset(fixed.changes[0].newRawData,'FaceMask'),'GearFaceMask_F7Pro3BarLB');
 const matching=catalog.items.find(item=>item.asset==='GearFaceMask_F7Pro3BarLB');
 assert.equal(matching?.name,'Schutt F7 Pro 3 Bar RB');
 assert.equal(catalog.items.find(item=>item.asset==='GearFaceMask_F7Pro3BarRB')?.name,'Schutt F7 Pro Myles Garrett Custom');
 assert.equal(asset(fixed.changes[1].newRawData,'FaceMask'),'GearFaceMask_F7Robot');
 assert.equal(fixed.changes[1].edits.length,1);
});
test('a cutoff repair involving multiple visible changes stays in the decision queue',()=>{
 const players=[player(1,[e('OuterPants','GearPants_AboveKnee'),e('OuterShirt','Gear_JerseyStyle_SleeveTight'),e('Towel','Towel_South')])];
 const preview=includeAutomaticMapperFits(buildMapperPreview(players,lib,[copy('OuterPants','GearPants_Cutoff')]),lib);
 assert.equal(preview.compatibilityWarnings.length,1);
 assert.equal(preview.changes[0].edits.length,1);
 const review=createMapperReviewSource(preview,lib);
 assert.deepEqual(review.fixes.get(1).edits.map(edit=>edit.slot).sort(),['InnerShirt','OuterShirt','Towel']);
});
test('a requested wrong-brand item has no fake fix and structural blocks are never review choices',()=>{
 const shoe=lib.items.find(i=>i.slot==='LeftShoe'&&/adidas/i.test(i.name));assert.ok(shoe);const s=source([player(1,[])],[copy(shoe.slot,shoe.asset)]);assert.equal(s.groups[0].variants[0].available,false);
 const blocked=buildMapperPreview([player(2,[],{shared:true})],lib,[copy('InnerShirt',sleeveless)]);assert.equal(blocked.blocked.length,1);assert.equal(createMapperReviewSource(blocked,lib).groups.length,0);
});
test('review choices reject unknown groups, unknown players, arbitrary actions and malformed data',()=>{
 const s=source([player(1,cutoff())],[sleeveRule]);for(const value of [null,[],{groups:[]},{groups:{fake:'fix'}},{players:{999:'skip'}},{players:{1:'delete'}},{groups:{[s.groups[0].id]:'resolve'}}])assert.throws(()=>normalizeMapperReviewChoices(s,value),/review|choices/i);
});
test('proposing a fix for one outfit leaves other outfits and player data alone',()=>{
 const p=player(1,cutoff()),raw=JSON.parse(p.rawData);raw.loadouts.push({loadoutType:'PlayerOnField',loadoutElements:[e('OuterShirt','Gear_JerseyStyle_RolledLowest'),e('InnerShirt',sleeveless),e('OuterPants','GearPants_Cutoff')]});p.rawData=JSON.stringify(raw);
 const after=structuredClone(raw);after.loadouts[0].loadoutElements.push(e('LeftArmWear',quarter));
 const edited={...p,newRawData:JSON.stringify(after),edits:[{loadout:0,slot:'LeftArmWear',after:e('LeftArmWear',quarter)}]};
 const result=proposeMapperFix(edited,lib);assert.equal(result.available,true);assert.deepEqual(JSON.parse(result.newRawData).loadouts[1],raw.loadouts[1]);
});
test('clearing covered accessories is compatible and None items still cannot occupy a wrong slot',()=>{
 const p=player(1,[e('InnerShirt',longshirt),e('LeftWristWear','GearWrist_wristTapedNormal_White')]),v=buildMapperPreview([p],lib,[remove('LeftWristWear','GearWrist_wristTapedNormal_White','GearWrist_None')]);assert.equal(v.changes.length,1);assert.equal(v.compatibilityWarnings.length,0);
 assert.equal(mapperCompatibilityIssue([e('HeadWear','ArmSleeve_None')],['HeadWear'],p,[],{usingUnlockedMod:true}).blocking,true);
});
test('separate conflict groups require independent choices',()=>{
 const p1=player(1,cutoff()),p2=player(2,[e('LeftArmWear',quarter)],{team:'Other'}),r=source([p1,p2],[{...sleeveRule,teams:['Test']},{...copy('InnerShirt',longshirt),teams:['Other']}]);assert.equal(r.groups.length,2);
 const first=r.groups.find(g=>g.players.some(p=>p.row===1)),second=r.groups.find(g=>g.players.some(p=>p.row===2));assert.notEqual(first.id,second.id);
 const result=applyMapperReviewChoices(r,{groups:{[first.id]:'skip',[second.id]:'fix'}});assert.deepEqual(result.preview.changes.map(p=>p.row),[2]);assert.equal(result.decisions.groups[second.id],'fix');assert.equal(result.preview.compatibilityWarnings.length,0);
});

test('only a pure brand mismatch accepts individual or group brand approval',()=>{
 const cleat='GearFootwear_shoe_low_NikeVaporEdge',glove='GearHand_glove_NikeDTack7FG_Black';
 const rules=[copy('LeftShoe',cleat),copy('RightShoe',cleat),copy('LeftHandWear',glove),copy('RightHandWear',glove)];
 const jordan={branding:'jordan'};
 const s=source([player(1,[],jordan),player(2,[],jordan),player(3,[])],rules);
 const [group]=s.groups;
 assert.equal(s.groups.length,1);assert.equal(group.brandOverride.teamBrand,'Jordan');
 assert.equal(group.players.length,2);assert.equal(s.readyPlayers,1);
 assert.deepEqual(group.brandOverride.items.map(item=>item.slot).sort(),['LeftHandWear','LeftShoe','RightHandWear','RightShoe']);
 assert.throws(()=>applyMapperReviewChoices(s,{groups:{[group.id]:'anyway'}}),/verified fit/);
 const reviewed=applyMapperReviewChoices(s,{groups:{[group.id]:'brand'},players:{2:'skip'}});
 assert.deepEqual(reviewed.summary,{brand:1,fixed:0,skipped:1,anyway:0});
 assert.equal(asset(reviewed.preview.changes[0].newRawData,'RightHandWear'),glove);
 const mixed=source([player(1,cutoff(),jordan)],[...rules,sleeveRule]);
 assert.ok(mixed.groups.length);
 assert.ok(mixed.groups.every(group=>!group.brandOverride));
 assert.throws(()=>applyMapperReviewChoices(mixed,{players:{1:'brand'}}),/team brand is the only mismatch/);
});
