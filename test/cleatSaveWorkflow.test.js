import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { runEquipmentMapper, mapperPlayers } from '../src/main/tools/equipmentMapper/runner.js';
import { loadEquipmentTables, snapshotVisualRawData } from '../src/main/tools/equipment/shared.js';
import { SHOE_MODEL_SLOTS } from '../src/main/tools/equipment/cleatCatalog.js';
import { normalBrand } from '../src/main/tools/equipment/catalog.js';
import { ReportService } from '../src/main/services/reports.js';
import { takePlan } from '../src/main/tools/jersey/planStore.js';

const fixture = path.resolve('../EXAMPLE SAVES VANILLA GAME/DYNASTY-LSUTESTSAVEPRESZN');
const schemaPath = path.resolve('resources/engine-data/C27_486_6.gz');
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('four shoes with two reused catalog IDs survive a backed-up Mapper Apply independently', {
  skip:!fs.existsSync(fixture), timeout:120000
}, async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(),'cfb-cleat-ids-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const savePath = path.join(directory,'DYNASTY-CLEAT-IDS'), input = hash(fixture);
  fs.copyFileSync(fixture,savePath);
  const original = await loadEquipmentTables(savePath,schemaPath);
  const players = mapperPlayers(original), before = snapshotVisualRawData(original.visuals.records);
  const used = new Set(), expected = new Map();
  const selections = [
    ['nike','GearFootwear_shoe_low_NikeVaporUntouchablePro'],
    ['nike','GearFootwear_shoe_low_NikeVaporUntouchablePro_v3'],
    ['jordan','GearFootwear_shoe_low_Jordan5_99Club'],
    ['nike','GearFootwear_shoe_low_Jordan5_99Club2'],
  ];
  const rules = selections.map(([branding,asset])=>{
    const target = players.find(player=>normalBrand(player.branding)===branding && !player.shared && !used.has(player.row) &&
      !player.rawData.includes(asset));
    assert.ok(target,branding+' recipient');
    used.add(target.row);
    expected.set(target.visualRow,asset);
    return {
      action:'copy',scope:'selected',playerRows:[target.row],playerIdentities:[{row:target.row,player:target.player,team:target.team}],
      pairSides:true,replacementId:'catalog:LeftShoe:'+asset,replacementPairId:'catalog:RightShoe:'+asset
    };
  });
  const context = {savePath,schemaPath,reports:new ReportService(path.join(directory,'reports'))};
  const review = await runEquipmentMapper({...context,mode:'preview',options:{mods:{confirmed:true,unlocked:true},rules,fingerprint:input}});
  assert.equal(hash(savePath),input);
  const plan = takePlan(review.planId);
  assert.equal(plan.assignments.length,4);
  for(const change of plan.assignments) {
    const asset = expected.get(change.row);
    assert.ok(asset);
    const outfits = JSON.parse(change.newValue).loadouts.filter(item=>item.loadoutType==='PlayerOnField');
    const pairs = outfits.map(outfit=>SHOE_MODEL_SLOTS.map(slot=>outfit.loadoutElements.find(item=>item.slotType===slot)?.itemAssetName));
    assert.ok(pairs.every(pair=>pair.every(item=>item===asset)));
  }
  const result = await runEquipmentMapper({...context,mode:'apply',options:{planId:review.planId}});
  assert.equal(result.status,'completed');
  assert.equal(hash(result.backupPath),input);
  const verified = new Map(plan.assignments.map(({row,newValue})=>[row,newValue]));
  const after = await loadEquipmentTables(savePath,schemaPath);
  for (const [row,raw] of before) {
    if (verified.has(row)) assert.deepEqual(JSON.parse(after.visuals.records[row].RawData),JSON.parse(verified.get(row)));
    else if (typeof raw==='string') assert.equal(after.visuals.records[row].RawData,raw);
  }
  assert.equal(hash(fixture),input);
});
