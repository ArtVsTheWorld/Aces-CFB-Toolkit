import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import pages from '../src/shared/previewPages.cjs';
import { equipmentPreviewChanges } from '../src/main/tools/equipment/preview.js';
import { storePlan, searchPlanRows, snapshotPlanRows } from '../src/main/tools/jersey/planStore.js';

test('normalizing the tattoo and on-field layers does not invent removals in Review', () => {
  const field = name => ({loadoutType:'PlayerOnField',loadoutElements:[
    {slotType:'HeadWear',itemAssetName:name}, {slotType:'BackPlate',itemAssetName:'test-plate'}
  ]});
  const base = {loadoutCategory:'Base',loadoutElements:[{slotType:'LeftArmTattoo',itemAssetName:'test-ink'}]};
  for (const category of ['GearOnly','PlayerOnField']) {
    const before = JSON.stringify({loadouts:[{...base,loadoutType:'loadoutElements'},
      {...field('first'),loadoutCategory:category},field('second')]});
    const after = name => JSON.stringify({loadouts:[base,field(name),field('second')]});
    assert.deepEqual(equipmentPreviewChanges(before,after('first')),[]);
    const changes = equipmentPreviewChanges(before,after('replacement'));
    assert.equal(changes.length,1);
    assert.equal(changes[0].type,'Helmet');
    assert.equal(changes[0].currentValue,'first');
    assert.equal(changes[0].proposedValue,'replacement');
  }
});

test('By Fix uses distinct players per pass across pages and preserves the complete final diff and write scope', () => {
  const rows = Array.from({length: 135}, (_,row) => ({
    row, player:'Player '+row, team:row===134?'LSU':'Tulane',
    correctionPasses:row===134?['CFB27 Unlocked tattoo','Add tattoos','helmet']:['helmet'],
    changes:row===134?[{type:'Helmet'},{type:'Left Arm Tattoo'},{type:'Right Arm Tattoo'}]:[{type:'Helmet'}]
  }));
  const result = {resultKind:'equipment-patcher',details:{changes:rows}};
  const planId = storePlan({result,previewRows:rows});
  const fixes = result.details.equipmentOverview.byFix;
  assert.deepEqual(fixes.map(item=>[item.title,item.players]), [['Improve Helmets and Facemasks',135],['Add Tattoos',1]]);
  const filters = {fix:fixes[1].type,team:'LSU'};
  const live = searchPlanRows(planId,'Player',100,filters);
  const saved = pages.savedReviewRows(result.resultKind,snapshotPlanRows(planId),{query:'Player',filters});
  for (const review of [live,saved]) {
    assert.deepEqual(review.changes,[rows[134]]);
    assert.equal(review.totalPreviewRows,135);
  }
  assert.deepEqual(snapshotPlanRows(planId),rows);
  assert.deepEqual(pages.patcherFixes({correctionPasses:['Cleat color override','Accessory recolor']}),['Recolor Accessories']);
});

test('progress stays indeterminate until measured and never moves backwards', () => {
  let update;
  const bar = {value:0, removeAttribute(name){assert.equal(name,'value'); this.value = 0;}};
  const label = {}, message = {};
  const panel = {
    isConnected:true, dataset:{}, getClientRects:()=>[{}], closest:()=>null,
    querySelector: selector => ({progress:bar,'[data-progress-percent]':label,'[data-progress-message]':message})[selector]
  };
  const context = {
    document:{querySelectorAll:()=>[panel]}, escapeHtml:value=>value,
    window:{cfbToolkit:{onToolProgress:fn=>{update=fn;}}}
  };
  runInNewContext(readFileSync(new URL('../src/renderer/tool-progress.js',import.meta.url),'utf8'),context);
  assert.doesNotMatch(context.toolLoading('Preparing'), /<progress[^>]*value=/);
  const send = (phase,percent) => update({operationId:'preview',phase,percent});
  send('start',0);
  assert.equal(label.textContent,undefined);
  send('progress',45);
  send('progress',12);
  assert.equal(bar.value,45);
  assert.equal(label.textContent,'45%');
  send('complete',100);
  assert.equal(label.textContent,'100%');
});

test('empty preview guidance preserves specific reasons, blocks and saved-review context', () => {
  const context = {state:{page:'equipment-patcher'},mapperCompatibilitySummary:()=>[]};
  runInNewContext(readFileSync(new URL('../src/renderer/results-ui.js',import.meta.url),'utf8'),context);
  const status = (resultKind,details={}) => context.runStatus({resultKind,mode:'preview',details:{totalPreviewRows:0,...details}});
  assert.match(status('equipment-mapper').message,/source item/);
  assert.match(status('automatic-force-win').message,/schedule scope/);
  assert.match(status('equipment-patcher',{cleatBalance:{scoped:4,protected:4}}).message,/4 protected/);
  assert.equal(status('equipment-mapper',{blocked:['Wrong slot']}).tone,'error');
  context.state.page='saved-review';
  assert.equal(status('equipment-patcher').title,'Saved Preview');
});
