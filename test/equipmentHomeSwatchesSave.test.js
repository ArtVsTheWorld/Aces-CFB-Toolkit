import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {prepareEquipmentTool} from '../src/main/tools/equipment/runner.js';
import {accessoryNeutral} from '../src/main/tools/equipment/teamAccessoryColors.js';

const home = (primary,secondary) => ({primary,secondary,source:'stock-home'});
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
    const mix=base.accessoryColorDefaults[name];
    const colors=[accessoryNeutral(palette.primary),accessoryNeutral(palette.secondary)];
    assert.equal(Object.values(mix).reduce((a,b)=>a+b),100,name);
    for(const color of colors.filter(Boolean)) assert.equal(mix[color],0,name+' '+color);
  }
  assert.equal(Object.values(mixed.teamColors).filter(palette=>palette.source==='stock-home').length,133);
  assert.equal(Object.values(mixed.teamColors).filter(palette=>palette.source==='teambuilder').length,10);
  assert.deepEqual(mixed.teamColors['east point'],{primary:'#2f5630',secondary:'#9c9c9c',source:'teambuilder'});
  assert.deepEqual(mixed.teamColors.hawaii,{primary:'#114a30',secondary:'#0a6b3f',source:'teambuilder'});
  assert.deepEqual(mixed.teamColors.georgia,home('#28282c','#b71e2e'));
  assert.deepEqual(base.accessoryColorDefaults.georgia,{white:95,black:0,primary:5,secondary:0});
  assert.deepEqual(base.accessoryColorDefaults['north carolina'],{white:0,black:0,primary:100,secondary:0});
  assert.deepEqual(mixed.accessoryColorDefaults['east point'],{white:75,black:5,primary:10,secondary:10});
  assert.deepEqual(mixed.accessoryColorDefaults.idaho,{white:0,black:0,primary:90,secondary:10});
  assert.deepEqual(mixed.accessoryColorDefaults['illinois state'],{white:0,black:5,primary:10,secondary:85});
  assert.equal(base.tapeColorDefaults.georgia.black,100);
});
