// Private EXAMPLE SAVES: all write/confirmation checks use an owned temp copy.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {prepareEquipmentMapper,runEquipmentMapper} from '../src/main/tools/equipmentMapper/runner.js';
import {loadEquipmentTables,snapshotVisualRawData} from '../src/main/tools/equipment/shared.js';
import {takePlan,saveFingerprint} from '../src/main/tools/jersey/planStore.js';import {ReportService} from '../src/main/services/reports.js';import {sf} from '../src/main/tools/equipment/openSave.js';

test('known incompatible outfits remain in exact preview; only explicit confirmation permits backed-up Apply',{timeout:180000},async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mapper-confirm-save-')),source=path.resolve('../EXAMPLE SAVES VANILLA GAME/DYNASTY-LSUTESTSAVEPRESZN'),original=saveFingerprint(source),savePath=path.join(directory,'DYNASTY-TEST'),schemaPath=path.resolve('resources/engine-data/C27_486_6.gz');fs.copyFileSync(source,savePath);t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const context={savePath,schemaPath,reports:new ReportService(path.join(directory,'reports'))},mods={confirmed:true,unlocked:true,raw:true,eljax:true},prepared=await prepareEquipmentMapper({...context,options:{mods}}),loaded=await loadEquipmentTables(savePath,schemaPath),before=snapshotVisualRawData(loaded.visuals.records),target=prepared.players.find(p=>p.team==='LSU'&&p.position==='WR'&&!p.shared);assert.ok(target);
 const find=(asset,slot)=>{const item=prepared.items.find(i=>i.asset===asset&&i.slot===slot);assert.ok(item,asset);return item;},shirt=find('G_CompressionT_Crew_LongSleeve_NikeHQ_B_GLD','InnerShirt'),sleeve=find('GearArmSleeve_Quarter_sleeveLongUnderarmor_normal_White','LeftArmWear');
 const copy=item=>({action:'copy',replacementId:item.id,scope:'selected',playerRows:[target.row],playerIdentities:[{row:target.row,player:target.player,team:target.team}],frequency:100,fillToFrequency:true}),options={mods,fingerprint:prepared.fingerprint,rules:[copy(shirt),copy(sleeve)],confirmCompatibility:true};
 let preview=await runEquipmentMapper({...context,mode:'preview',options});assert.equal(preview.details.canApply,false);assert.equal(preview.details.conflictReview.pending,true);assert.equal(preview.details.requiresCompatibilityConfirmation,false);assert.equal(preview.details.totalPreviewRows,1);assert.equal(preview.details.compatibilityWarnings.length,1);assert.equal(preview.details.blocked.length,0);assert.equal(saveFingerprint(savePath),original);assert.match(fs.readFileSync(preview.reportPath,'utf8'),/Needs decision/);
 await assert.rejects(runEquipmentMapper({...context,mode:'apply',options:{planId:preview.planId,confirmCompatibility:true}}),/Review the equipment conflicts/);
 const group=preview.details.conflictReview.groups[0];assert.equal(group.variants[0].available,false,'Two requested incompatible items cannot be silently undone');
 await assert.rejects(runEquipmentMapper({...context,mode:'preview',options:{reviewPlanId:preview.planId,reviewDecisions:{groups:{[group.id]:'anyway'}}}}),/needs a verified fit/);
 const skipped=await runEquipmentMapper({...context,mode:'preview',options:{reviewPlanId:preview.planId,reviewDecisions:{groups:{[group.id]:'skip'}}}});
 assert.equal(skipped.details.totalPreviewRows,0);
 assert.equal(saveFingerprint(savePath),original);

 preview=await runEquipmentMapper({...context,mode:'preview',options:{...options,rules:[copy(shirt)]}});
 const optional=preview.details.conflictReview.groups[0];
 assert.equal(optional.variants[0].available,true,'The existing sleeve may be removed by a reviewed fix');
 preview=await runEquipmentMapper({...context,mode:'preview',options:{reviewPlanId:preview.planId,reviewDecisions:{groups:{[optional.id]:'anyway'}}}});
 assert.equal(preview.details.canApply,true);
 assert.equal(preview.details.requiresCompatibilityConfirmation,true);
 const plan=takePlan(preview.planId),expected=new Map(plan.assignments.map(c=>[c.row,c.newValue]));assert.equal(expected.size,1);
 const raw=JSON.parse(expected.get(plan.previewRows[0].visualRow)),outfits=raw.loadouts.filter(l=>l.loadoutType==='PlayerOnField');
 assert.ok(outfits.some(outfit=>outfit.loadoutElements.some(e=>e.slotType==='InnerShirt'&&e.itemAssetName===shirt.asset)));
 assert.ok(outfits.some(outfit=>outfit.loadoutElements.some(e=>e.slotType==='LeftArmWear'&&/Shooter/.test(e.itemAssetName))));
 for(const confirmation of [undefined,false,'true',1]){await assert.rejects(runEquipmentMapper({...context,mode:'apply',options:{planId:preview.planId,confirmCompatibility:confirmation}}),/Confirm.*incompatibilities/);assert.equal(saveFingerprint(savePath),original);assert.equal(takePlan(preview.planId).completedAt,undefined);}
 assert.ok(!fs.readdirSync(directory).some(name=>/backup/i.test(name)),'Unconfirmed Apply creates no backup');
 const applied=await runEquipmentMapper({...context,mode:'apply',options:{planId:preview.planId,confirmCompatibility:true}});assert.equal(applied.details.compatibilityAcknowledged,true);assert.equal(saveFingerprint(applied.backupPath),original);assert.equal(applied.status,'completed');const reopened=await loadEquipmentTables(savePath,schemaPath);for(const [row,old]of before)if(typeof old==='string')assert.equal(sf(reopened.visuals.records[row],'RawData'),expected.get(row)??old,'Exact reviewed row or unchanged original');assert.equal(fs.statSync(savePath).size,fs.statSync(source).size);
 const current=saveFingerprint(savePath),fresh=await prepareEquipmentMapper({...context,options:{mods}}),other=find('GearArmSleeve_Quarter_sleeveLongUnderarmor_normal_Black','LeftArmWear'),blocked=await runEquipmentMapper({...context,mode:'preview',options:{mods,fingerprint:fresh.fingerprint,rules:[copy(sleeve),copy(other)]}});assert.equal(blocked.details.canApply,false);assert.ok(blocked.details.blocked.some(p=>/Mappings 1 and 2/.test(p.reason)));await assert.rejects(runEquipmentMapper({...context,mode:'apply',options:{planId:blocked.planId,confirmCompatibility:true}}),/Resolve.*mappings/);assert.equal(saveFingerprint(savePath),current);
 let stale=await runEquipmentMapper({...context,mode:'preview',options:{mods,fingerprint:current,rules:[copy(other)]}});assert.equal(stale.details.conflictReview.pending,true);stale=await runEquipmentMapper({...context,mode:'preview',options:{reviewPlanId:stale.planId,reviewDecisions:{groups:Object.fromEntries(stale.details.conflictReview.groups.map(g=>[g.id,'anyway']))}}});fs.copyFileSync(source,savePath);await assert.rejects(runEquipmentMapper({...context,mode:'apply',options:{planId:stale.planId,confirmCompatibility:true}}),/save changed after Preview/);assert.equal(saveFingerprint(savePath),original);assert.equal(saveFingerprint(source),original);
});
