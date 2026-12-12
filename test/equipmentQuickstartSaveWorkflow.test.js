import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {QuickstartMemory,quickstartPlayerKey,equipmentDynastyId} from '../src/main/services/quickstartMemory.js';
import {isOriginalEaPlayer} from '../src/main/services/originalEaPlayers.js';
import {openCfb27Save} from '../src/main/services/save.js';
import {ReportService} from '../src/main/services/reports.js';
import {parseCsv} from '../src/main/services/reportAudit.js';
import {prepareEquipmentQuickstart,quickstartSettings,runEquipmentQuickstart} from '../src/main/tools/equipmentQuickstart/runner.js';
import {buildRosterTeamNames,loadEquipmentTables,snapshotVisualRawData} from '../src/main/tools/equipment/shared.js';
import {sf} from '../src/main/tools/equipment/openSave.js';
import { STANDARD_LOWEST_JERSEYS } from '../src/main/tools/equipment/core/uniformCompatibility.js';
import {takePlan} from '../src/main/tools/jersey/planStore.js';

const fixture=path.resolve('../EXAMPLE SAVES VANILLA GAME/DYNASTY-LSUTESTSAVEPRESZN');
const schemaPath=path.resolve('resources/engine-data/C27_486_6.gz');
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
test('Quickstart has one exact backed-up write, protects EA players and tracks only successful players per dynasty across renamed copies',{timeout:240000},async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'cfb-quickstart-save-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const savePath=path.join(directory,'DYNASTY-QUICKSTART'),otherPath=path.join(directory,'DYNASTY-OTHER');
  fs.copyFileSync(fixture,savePath);fs.copyFileSync(fixture,otherPath);
  const sourceHash=hash(fixture),memory=new QuickstartMemory(path.join(directory,'tracking.json')),reports=new ReportService(path.join(directory,'reports'));
  const context={savePath,schemaPath,quickstartMemory:memory,reports};
  const before=await loadEquipmentTables(savePath,schemaPath),dynastyId=await equipmentDynastyId(before.franchise),rawBefore=snapshotVisualRawData(before.visuals.records);
  const prepared=await prepareEquipmentQuickstart(context);
  assert.ok(prepared.newPlayers>0);assert.ok(prepared.protectedPlayers>0);
  const unprotected=await prepareEquipmentQuickstart({...context,options:{protectOriginalEaPlayers:false}});assert.equal(unprotected.protectedPlayers,0);assert.equal(unprotected.newPlayers+unprotected.donorPlayersProtected,prepared.newPlayers+prepared.protectedPlayers+prepared.donorPlayersProtected);
  const preview=await runEquipmentQuickstart({...context,mode:'preview',options:{unlocked:true,raw:true,gameday:true}});
  assert.equal(hash(savePath),sourceHash);assert.equal(memory.snapshot(dynastyId).keys.size,0);
  const plan=takePlan(preview.planId),rows=plan.previewRows;
  for (const position of ['K','P']) {
    const specialists=rows.filter(row=>row.position===position);
    assert.ok(specialists.length,position+' is included in the donor workflow');
    for (const row of specialists) {
      for (const [source,changes] of Object.entries(row.modPoolAdditions)) {
        if (position==='K' && source==='unlocked') {
          for (const change of changes) {
            assert.deepEqual(change.slots,['OuterShirt']);
            assert.ok(STANDARD_LOWEST_JERSEYS.includes(change.newItem),'Only Unlocked Lowest Jerseys can be added for kickers');
          }
        } else assert.equal(changes.length,0,position+' cannot add gear from '+source);
      }
      assert.ok(!Object.hasOwn(row,'noDrip'),'No internal profile exposed');
    }
  }
  assert.ok(rows.length>100);assert.equal(rows.length+preview.details.skipped,prepared.newPlayers);
  assert.ok(rows.every(row=>!isOriginalEaPlayer(before.players.records[row.row])));
  assert.ok(rows.every(row=>!Object.hasOwn(row,'newRaw')&&!Object.hasOwn(row,'oldRaw')),'large raw gear is kept in the CSV, not IPC preview');
  const pending=plan.quickstartTracking.keys;assert.equal(pending.length,rows.length);
  const donorRows=new Set(rows.flatMap(row=>row.donorUses.map(use=>use.donor.row)));assert.ok(donorRows.size>0);assert.ok(rows.every(row=>!donorRows.has(row.row)),'Quickstart leaves all selected donor players unchanged');
  const expected=new Map(plan.assignments.map(change=>[change.row,change.newValue]));assert.ok(expected.size>0);
  // Clearing memory invalidates an older Preview without writing the save.
  memory.clear(dynastyId);
  await assert.rejects(runEquipmentQuickstart({...context,mode:'apply',options:{planId:preview.planId}}),/tracking changed/);
  assert.equal(hash(savePath),sourceHash);assert.equal(memory.snapshot(dynastyId).keys.size,0);
  // Restore only the revision token for this private in-memory test plan so the
  // already-generated exact plan can exercise Apply without another full run.
  plan.quickstartTracking.revision=memory.snapshot(dynastyId).revision;
  await assert.rejects(runEquipmentQuickstart({...context,savePath:otherPath,mode:'apply',options:{planId:preview.planId}}),/Active Save/);
  const applied=await runEquipmentQuickstart({...context,mode:'apply',options:{planId:preview.planId}});
  assert.equal(applied.status,'completed');assert.equal(applied.details.trackingSaved,true);assert.equal(hash(applied.backupPath),sourceHash);
  assert.equal(memory.snapshot(dynastyId).keys.size,rows.length);assert.equal(memory.snapshot(dynastyId).keys.size,rows.length);
  const reopened=await loadEquipmentTables(savePath,schemaPath);
  for(const [row,raw]of rawBefore)if(typeof raw==='string'){if(expected.has(row))assert.deepEqual(JSON.parse(sf(reopened.visuals.records[row],'RawData')),JSON.parse(expected.get(row)),'every changed row matches all Preview data');else assert.equal(sf(reopened.visuals.records[row],'RawData'),raw,'untouched rows remain byte-for-byte identical');}
  const remembered=memory.snapshot(dynastyId).keys;
  for(const row of rows)assert.ok(remembered.has(quickstartPlayerKey(reopened.players.records[row.row],row.row)));
  const next=await prepareEquipmentQuickstart({...context,savePath:otherPath});assert.equal(next.remembered,rows.length);assert.equal(next.newPlayers,preview.details.skipped);
  const repeat=await runEquipmentQuickstart({...context,mode:'preview',options:{unlocked:true,raw:true,gameday:true}});
  assert.equal(repeat.details.totalPreviewRows,0);assert.equal(repeat.details.canApply,false);
  assert.equal(repeat.details.remembered,rows.length);
  const [headings,first]=parseCsv(fs.readFileSync(applied.reportPath,'utf8'));assert.equal(first.length,headings.length);
  assert.equal(JSON.parse(first[headings.indexOf('RandomizerOptionsJSON')]).top,30);
  const patcher=JSON.parse(first[headings.indexOf('PatcherOptionsJSON')]);assert.equal(patcher.unlockedColorTheme,'team');assert.equal(patcher.tapeColorMode,'accessory');assert.equal(patcher.unlockedTattooCap,30);assert.equal(patcher.tattooFrequency.mode,'position');assert.equal(patcher.fillFrequencies.tattoos,false);assert.ok(!/noDrip/i.test(first[headings.indexOf('QuickstartOptionsJSON')]));assert.ok(!/noDrip/i.test(first[headings.indexOf('RandomizerOptionsJSON')]));
  assert.equal(JSON.parse(first[headings.indexOf('TrackingAuditJSON')]).scope,'dynasty');
  assert.equal(hash(fixture),sourceHash);
});
test('a tracking commit failure does not misreport a successfully written save as a failed Apply',{timeout:180000},async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'cfb-quickstart-tracking-failure-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const savePath=path.join(directory,'DYNASTY-TRACKING-FAILURE');fs.copyFileSync(fixture,savePath);
  const memory=new QuickstartMemory(path.join(directory,'tracking.json')),context={savePath,schemaPath,quickstartMemory:memory,reports:new ReportService(path.join(directory,'reports'))};
  const dynastyId=await equipmentDynastyId((await openCfb27Save(savePath,schemaPath)).franchise);
  const preview=await runEquipmentQuickstart({...context,mode:'preview',options:{}}),before=hash(savePath);
  const stage=memory.stage.bind(memory);memory.stage=(...args)=>{const staged=stage(...args);return {...staged,commit:()=>{throw Error('Simulated tracking disk failure');}};};
  const result=await runEquipmentQuickstart({...context,mode:'apply',options:{planId:preview.planId}});
  assert.equal(result.status,'completed');assert.equal(result.details.trackingSaved,false);
  assert.match(result.details.warnings.join(' '),/Equipment was applied.*memory could not be saved/);
  assert.notEqual(hash(savePath),before);assert.equal(hash(result.backupPath),before);
  assert.equal(memory.snapshot(dynastyId).keys.size,0);
  assert.ok(!fs.readdirSync(directory).some(name=>name.includes('.pending-')));
});

test('a team-scoped Quickstart plan preserves out-of-scope outfits and accepts an explicit zero visor frequency',{timeout:180000},async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'cfb-quickstart-scope-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const savePath=path.join(directory,'DYNASTY-QUICKSTART-SCOPE');
  fs.copyFileSync(fixture,savePath);
  const sourceHash=hash(fixture);
  const quickstartMemory=new QuickstartMemory(path.join(directory,'tracking.json'));
  const reports=new ReportService(path.join(directory,'reports'));
  const context={savePath,schemaPath,quickstartMemory,reports};
  const old=await loadEquipmentTables(savePath,schemaPath);
  const rosterNames=buildRosterTeamNames(old.players,old.teams,old.rosters);
  const before=snapshotVisualRawData(old.visuals.records);
  const all=await prepareEquipmentQuickstart({...context,options:{includeConfiguration:true,protectOriginalEaPlayers:false}});
  const team=all.teams.find(candidate=>/^lsu\b/i.test(candidate.name))?.name;
  assert.ok(team);
  const neckwear=all.quickstartPoolCategories.vanilla.find(category=>category.id==='neckwear');
  const turtleneck=neckwear.defaultItems[0];
  assert.ok(turtleneck);
  const poolOverrides={vanilla:{neckwear:{chance:100,items:[turtleneck]},facepaint:{chance:0,items:[]}}};
  const options={includeConfiguration:true,includedTeams:[team],protectOriginalEaPlayers:false,visorFrequencies:{QB:0},poolOverrides};
  const stockSpecter=quickstartSettings({specter:true,specterPool:true}).randomizer.modPools;
  const customSpecter=quickstartSettings({specter:true,specterPool:true,poolOverrides}).randomizer.modPools;
  assert.deepEqual(customSpecter.specter,stockSpecter.specter);
  assert.deepEqual(customSpecter.vanilla.neckwear,poolOverrides.vanilla.neckwear);
  assert.deepEqual(customSpecter.vanilla.facepaint,poolOverrides.vanilla.facepaint);
  assert.throws(()=>quickstartSettings({poolOverrides:{vanilla:{mouthpieces:{chance:0}}}}),/supported Quickstart pool category/i);
  assert.throws(()=>quickstartSettings({poolOverrides:{vanilla:{neckwear:{chance:0,items:['not-an-item']}}}}),/supported pool/i);
  assert.throws(()=>quickstartSettings({poolOverrides:{raw:{neckwear:{chance:5}}}}),/activate this source/i);
  const selected=await prepareEquipmentQuickstart({...context,options});
  assert.equal(selected.matchedPlayers,[...rosterNames.values()].filter(name=>name===team).length);
  assert.ok(selected.newPlayers>0&&selected.newPlayers<all.newPlayers);
  await assert.rejects(prepareEquipmentQuickstart({...context,options:{includedTeams:['Not a team in this save']}}),/team selection changed/i);
  const preview=await runEquipmentQuickstart({...context,mode:'preview',options});
  assert.equal(hash(savePath),sourceHash);
  assert.equal(preview.details.matchedPlayers,selected.matchedPlayers);
  assert.equal(preview.details.eligiblePlayers,selected.newPlayers);
  assert.ok(preview.details.changedPlayers>0);
  const plan=takePlan(preview.planId);
  assert.ok(plan.dnaRecipients.every(row=>rosterNames.get(Number(row))===team));
  assert.ok(plan.previewRows.every(row=>rosterNames.get(row.row)===team));
  const additions=plan.previewRows.flatMap(row=>row.modPoolAdditions.vanilla);
  const turtlenecks=additions.filter(change=>change.category==='Turtleneck');
  assert.ok(turtlenecks.length>0);
  assert.ok(turtlenecks.every(change=>change.newItem===turtleneck));
  assert.ok(!additions.some(change=>change.category==='Facepaint'));
  const reviewed=new Map(plan.assignments.map(change=>[change.row,change.newValue]));
  const result=await runEquipmentQuickstart({...context,mode:'apply',options:{planId:preview.planId}});
  assert.equal(result.status,'completed');
  assert.equal(hash(result.backupPath),sourceHash);
  assert.equal(hash(fixture),sourceHash);
  const after=await loadEquipmentTables(savePath,schemaPath);
  for(const [row,raw] of before){
    if(typeof raw!=='string')continue;
    if(reviewed.has(row)) assert.deepEqual(JSON.parse(sf(after.visuals.records[row],'RawData')),JSON.parse(reviewed.get(row)));
    else assert.equal(sf(after.visuals.records[row],'RawData'),raw);
  }
  const [columns,record]=parseCsv(fs.readFileSync(result.reportPath,'utf8'));
  assert.equal(JSON.parse(record[columns.indexOf('PatcherOptionsJSON')]).visorFrequencies.QB,0);
});

test('Quickstart counts, previews and applies the same true-freshman-only scope',{timeout:180000},async t=>{
  const directory = fs.mkdtempSync(path.join(os.tmpdir(),'cfb-quickstart-freshmen-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const savePath = path.join(directory,'DYNASTY-QUICKSTART-FRESHMEN'), sourceHash = hash(fixture);
  fs.copyFileSync(fixture,savePath);
  const context = {savePath,schemaPath,quickstartMemory:new QuickstartMemory(path.join(directory,'tracking.json')),
    reports:new ReportService(path.join(directory,'reports'))};
  const original = await loadEquipmentTables(savePath,schemaPath);
  const outfits = snapshotVisualRawData(original.visuals.records);
  const rosterRows = buildRosterTeamNames(original.players,original.teams,original.rosters).keys();
  const players = [...rosterRows].map(row=>original.players.records[row]).filter(player=>!player.isEmpty);
  assert.ok(players.some(player=>player.SchoolYear==='Freshman'&&player.RedshirtStatus==='Previous'));
  const freshmen = players.filter(player=>player.SchoolYear==='Freshman'&&['Eligible','Current'].includes(player.RedshirtStatus));
  const options = {includeRecipientCount:true,trueFreshmenOnly:true,protectOriginalEaPlayers:false};
  const counts = await prepareEquipmentQuickstart({...context,options});
  assert.equal(counts.matchedPlayers,freshmen.length);
  const filtered = await prepareEquipmentQuickstart({...context,options:{...options,positions:['QB'],minimumOverall:65}});
  assert.equal(filtered.matchedPlayers,freshmen.filter(player=>player.Position==='QB'&&player.OverallRating>=65).length);
  const preview = await runEquipmentQuickstart({...context,options,mode:'preview'});
  assert.equal(hash(savePath),sourceHash);
  assert.equal(preview.details.matchedPlayers,counts.matchedPlayers);
  assert.equal(preview.details.eligiblePlayers,counts.newPlayers);
  const plan = takePlan(preview.planId);
  assert.ok(plan.previewRows.length>0);
  const eligiblePlayers = new Set(freshmen);
  assert.ok(plan.previewRows.every(({row})=>eligiblePlayers.has(original.players.records[row])));
  const reviewed = new Map(plan.assignments.map(({row,newValue})=>[row,newValue]));
  assert.ok(reviewed.size>0);
  const applied = await runEquipmentQuickstart({...context,mode:'apply',options:{planId:preview.planId}});
  assert.equal(applied.status,'completed');
  assert.equal(hash(applied.backupPath),sourceHash);
  assert.equal(hash(fixture),sourceHash);
  const after = await loadEquipmentTables(savePath,schemaPath);
  for (const [row,raw] of outfits) {
    if (typeof raw!=='string') continue;
    const actual = sf(after.visuals.records[row],'RawData');
    if (reviewed.has(row)) assert.deepEqual(JSON.parse(actual),JSON.parse(reviewed.get(row)));
    else assert.equal(actual,raw,'Every unreviewed visual record stays unchanged');
  }
  const next = await prepareEquipmentQuickstart({...context,options});
  assert.equal(next.remembered,plan.previewRows.length);
  t.diagnostic(`${counts.matchedPlayers} true freshmen matched · ${reviewed.size} reviewed outfits changed`);
});
