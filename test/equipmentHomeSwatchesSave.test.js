import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {prepareEquipmentTool} from '../src/main/tools/equipment/runner.js';
import {accessoryNeutral} from '../src/main/tools/equipment/teamAccessoryColors.js';

const fixtures = [
  path.resolve('../EXAMPLE SAVES VANILLA GAME/DYNASTY-LSUTESTSAVEPRESZN'),
  path.resolve('../evidence/fixtures/distinct/DYNASTY-EPUY3PSZNSTART'),
];
test('Patcher preparation surfaces every stock swatch and real replacement teams separately', {
  skip:fixtures.some(file=>!fs.existsSync(file)), timeout:30000,
}, async () => {
  const prepare = savePath=>prepareEquipmentTool({savePath,toolId:'equipment-patcher',
    schemaPath:path.resolve('resources/engine-data/C27_486_6.gz')});
  const base=await prepare(fixtures[0]), mixed=await prepare(fixtures[1]);
  assert.equal(Object.values(base.teamColors).filter(palette=>palette.source==='stock-home').length,143);
  for (const [name,palette] of Object.entries(base.teamColors)) {
    const mix=base.accessoryColorDefaults[name], tape=base.tapeColorDefaults[name];
    const colors=[accessoryNeutral(palette.primary),accessoryNeutral(palette.secondary)];
    assert.equal(Object.values(mix).reduce((a,b)=>a+b),100,name);
    assert.equal(Object.values(tape).reduce((a,b)=>a+b),100,name);
    for(const color of colors.filter(Boolean)) {
      assert.equal(mix[color],0,name+' '+color);
      assert.equal(tape[color],0,name+' '+color+' tape');
    }
  }
  assert.equal(Object.values(mixed.teamColors).filter(palette=>palette.source==='stock-home').length,133);
  assert.equal(Object.values(mixed.teamColors).filter(palette=>palette.source==='teambuilder').length,10);
  assert.deepEqual(mixed.teamColors['east point'],{primary:'#2f5630',secondary:'#9c9c9c',source:'teambuilder'});
  assert.deepEqual(mixed.teamColors.hawaii,{primary:'#114a30',secondary:'#0a6b3f',source:'teambuilder'});
  assert.deepEqual(mixed.teamColors.georgia,{primary:'#28282c',secondary:'#b71e2e',source:'stock-home',stockAsset:'georga'});
  assert.deepEqual(base.accessoryColorDefaults.georgia,{white:60,black:0,primary:40,secondary:0});
  assert.deepEqual(base.accessoryColorDefaults['north carolina'],{white:0,black:0,primary:60,secondary:40});
  assert.deepEqual(mixed.accessoryColorDefaults['east point'],{white:75,black:5,primary:10,secondary:10});
  assert.deepEqual(mixed.accessoryColorDefaults.idaho,{white:0,black:0,primary:90,secondary:10});
  assert.deepEqual(mixed.accessoryColorDefaults['illinois state'],{white:0,black:5,primary:10,secondary:85});
  assert.deepEqual(base.tapeColorDefaults.georgia,{white:0,black:0,primary:100,secondary:0});
  assert.deepEqual(base.tapeColorDefaults.army,{white:0,black:0,primary:100,secondary:0});
  assert.deepEqual(base.tapeColorDefaults['north carolina'],{white:0,black:5,primary:95,secondary:0});
  assert.deepEqual(base.teamColorSlots.army,{white:'white',black:'primary'});
  assert.deepEqual(base.teamColorSlots['north carolina'],{white:'primary',black:'black'});
  assert.deepEqual(mixed.tapeColorDefaults.idaho,{white:95,black:0,primary:5,secondary:0});
  assert.deepEqual(mixed.tapeColorDefaults['illinois state'],{white:0,black:5,primary:0,secondary:95});
});
