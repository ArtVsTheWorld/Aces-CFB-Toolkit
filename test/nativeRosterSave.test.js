// Private EXAMPLE SAVES integration; never write the user's original saves.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
import {runRosterGenerator,prepareRosterGenerator} from '../src/main/tools/rosterGenerator/runner.js';import {loadEquipmentTables} from '../src/main/tools/equipment/shared.js';import {loadRosterGenerationSource} from '../src/main/tools/rosterGenerator/rosterSource.js';import {saveFingerprint,searchPlanRows} from '../src/main/tools/jersey/planStore.js';import {writeCsv} from '../src/main/services/files.js';
import Talent from '../src/shared/rosterTalent.cjs';
import {displayPosition} from '../src/shared/localization.js';
import {positionGroup} from '../src/shared/positionGroups.js';
import {rosterHeadEligible} from '../src/main/tools/rosterGenerator/appearanceHeads.js';
const schemaPath=path.resolve('resources/engine-data/C27_486_6.gz'),dynasty=path.resolve('../EXAMPLE SAVES VANILLA GAME/DYNASTY-LSUTESTSAVEPRESZN'),roster='C:/Users/Art/Documents/EA SPORTS College Football 27/saves/ROSTER-Official';
for(const [kind,fixture]of [['dynasty',dynasty],['roster',roster]])test('native schemes: '+kind+' composition, exact Apply/reopen and non-target preservation',{timeout:240000,skip:!fs.existsSync(fixture)},async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'cfb-native-roster-'));t.after(()=>{if(path.dirname(directory)!==path.resolve(os.tmpdir())||!path.basename(directory).startsWith('cfb-native-roster-'))throw Error('Unsafe cleanup');fs.rmSync(directory,{recursive:true,force:true});});
 const savePath=path.join(directory,kind==='roster'?'ROSTER-TEST':'DYNASTY-TEST');fs.copyFileSync(fixture,savePath);const hash=saveFingerprint(fixture);let report=0;const context={savePath,schemaPath,defaultMapPath:path.resolve('resources/commentary-data/PlayerCommentaryidMap.txt'),reports:{create:r=>writeCsv(path.join(directory,`report-${report++}.csv`),r.headings,r.rows)}};
 const prepared=await prepareRosterGenerator(context);assert.equal(prepared.nativeSchemes.length,19);assert.equal(prepared.offensiveSchemes.some(s=>s.id==='auto'),kind==='dynasty');
 const options={teams:['LSU'],preset:'building-blocks',offensiveScheme:'OFF_OPTION',defensiveScheme:'DEF_BASE3_4',rosterMakeup:'scheme',requirementsSource:'saved',talentMix:'offense',talentShares:Talent.presetShares({QB:12,WR:40,OL:3,DT:15,'K/P':2},'offense')};
 if(kind==='dynasty'){options.headRecipeProfile='revamp';options.teams.push('Navy');options.teamConfigurations={Navy:{preset:'competitive',offensiveScheme:'auto',defensiveScheme:'auto',rosterMakeup:'preserve',requirementsSource:'saved'}};}
 const preview=await runRosterGenerator({...context,mode:'preview',options});assert.equal(preview.details.canApply,true,JSON.stringify(preview.details.blocking));assert.equal(saveFingerprint(savePath),hash);const rows=searchPlanRows(preview.planId,'',1000).changes;assert.equal(rows.length,85*options.teams.length);
 assert.ok(preview.details.teams.every(team=>team.settings.headRecipeProfile===(options.headRecipeProfile??'stock')));
 if(kind==='roster'){
   const team=prepared.teams.find(entry=>entry.name==='LSU'),positions={};
   for(const row of rows){const position=positionGroup(row.before.Position);positions[position]=(positions[position]??0)+1;}
   assert.deepEqual(team.positionCounts,positions,'Settings use the same original positions as the full Preview adapter');
   assert.equal(team.rosterSize,rows.length);
   assert.equal(team.averageOverall,rows.reduce((total,row)=>total+row.before.OverallRating,0)/rows.length);
 }
 for(const row of rows){assert.equal(row.originalPosition,displayPosition(row.before.Position));assert.equal(row.positionChanged,displayPosition(row.before.Position)!==displayPosition(row.fields.Position));}
 assert.ok(preview.details.warnings.every(note=>!/average across your roster|Long-snap and dealbreaker fixes|named-scheme tuning will be used|native scheme counts are available|Ranked by natural position/.test(note)));
 const eaCount=preview.details.teams.reduce((n,t)=>n+t.originalEaReplacements,0),eaWarnings=preview.details.warnings.filter(note=>note.includes('original EA roster players will be replaced'));
 assert.deepEqual(eaWarnings,eaCount?[`${eaCount} original EA roster players will be replaced in total.`]:[]);
 const lsu=preview.details.teams.find(team=>team.team==='LSU');assert.ok(lsu.composition.changed>0);assert.equal(lsu.settings.schemeContext.offense.id,'OFF_OPTION');assert.equal(Object.values(lsu.composition.after).reduce((a,b)=>a+b),85);assert.equal(Object.values(lsu.schemeFit).reduce((n,p)=>n+p.players,0),85);
 assert.equal(lsu.settings.requirementsSource,'scheme');assert.equal(lsu.talentBudget.mix,'offense');assert.deepEqual(lsu.talentBudget.shares,Talent.presetShares(lsu.talentBudget.playerCounts,'offense'));assert.notDeepEqual(lsu.talentBudget.shares,options.talentShares);
 if(kind==='dynasty'){const navy=preview.details.teams.find(team=>team.team==='Navy');assert.equal(navy.composition.changed,0);assert.ok(navy.settings.schemeContext.offense.id.startsWith('OFF_'));}
 const applied=await runRosterGenerator({...context,mode:'apply',options:{planId:preview.planId,confirmRegeneration:true}});assert.equal(applied.status,'completed');assert.equal(saveFingerprint(applied.backupPath),hash);assert.equal(saveFingerprint(fixture),hash);
 const opened=kind==='roster'?loadRosterGenerationSource(savePath,schemaPath):await loadEquipmentTables(savePath,schemaPath,true,false);
 for(const row of rows){
  const record=opened.players.records[row.row];
  for(const field of ['Position','PlayerType','OverallRating','FirstName','LastName','GenericHeadAssetName','CharacterBodyType'])assert.equal(record[field],row.fields[field]);
  assert.ok(rosterHeadEligible(record.GenericHeadAssetName,record.CharacterBodyType,options.headRecipeProfile));
 }
 const csv=fs.readFileSync(applied.reportPath,'utf8');for(const name of ['OriginalPosition','GeneratedPosition','PositionChanged','NativeSchemeAuditJSON','RosterCompositionAuditJSON','RecruitingNeedsAuditJSON','SchemeFitAuditJSON','generationNotes'])assert.ok(csv.includes(name));
});
