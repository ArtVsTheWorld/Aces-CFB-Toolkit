import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {loadPlayerSkinToneReader, matchesSkinTone, normalizeSkinToneGroups, playerSkinToneReader} from '../src/main/tools/playerSkinTone.js';
import {matchesPlayerScope, normalizePlayerScope} from '../src/main/tools/playerScope.js';

const tableId = 10;
const ref = (row, id = tableId) => id.toString(2).padStart(15, '0') + row.toString(2).padStart(17, '0');
const generic = n => `Generic_1008_P_T0050_D_${n}_4`;

test('the groups match all eight tones, combine with other filters, and default to all players', async () => {
  assert.deepEqual(normalizeSkinToneGroups(['dark', 'light', 'dark']), ['dark', 'light']);
  for (const value of ['light', [5], ['anything']]) assert.throws(() => normalizeSkinToneGroups(value), /skin tone/);

  const teamNames = new Map([[1, 'Team']]);
  const scope = normalizePlayerScope({teams:['Team'], positions:['WR'], classes:['Senior'], skinToneGroups:['light', 'dark']});
  const record = {TeamIndex:1, Position:'WR', SchoolYear:'Senior'};
  const matching = [1,2,3,4,5,6,7,8,undefined].filter(tone => matchesPlayerScope(record, 0, scope, teamNames, () => tone));
  assert.deepEqual(matching, [1,2,3,7,8]);
  assert.equal(matchesPlayerScope({...record, SchoolYear:'Junior'}, 0, scope, teamNames, () => 1), false);
  assert.deepEqual([1,2,3,4,5,6,7,8].filter(tone => matchesSkinTone(record, ['medium'], () => tone)), [4,5,6]);
  assert.equal(matchesPlayerScope(record, 0, normalizePlayerScope(), teamNames, () => { throw Error('Appearance was read for an empty filter'); }), true);
  assert.equal(await loadPlayerSkinToneReader(undefined, []), undefined);
});

test('stored skin tone takes priority over the current or edited head recipe', () => {
  const records = [
    {RawData:JSON.stringify({skinTone:6})},
    {RawData:JSON.stringify({loadouts:[{loadoutType:'Head', loadoutElements:[{slotType:'PlusHead', itemAssetName:generic(5) + '_item'}]}]})},
    {RawData:JSON.stringify({skinTone:-1})},
    {RawData:'{}'},
    {RawData:'invalid'},
    {isEmpty:true}
  ];
  const read = playerSkinToneReader({header:{tableId}, records});
  const player = (row, head, id) => ({CharacterVisuals:ref(row,id), GenericHeadAssetName:head});
  assert.equal(read(player(0, generic(1))), 6);
  assert.equal(read(player(1, generic(2))), 5);
  assert.equal(read(player(2, 'Unique_SmithJeremiah_8726')), 7);
  assert.equal(read(player(3, generic(3))), 3);
  assert.equal(read(player(3, generic(8))), 8);
  assert.equal(read(player(3, 'unique_aamlandzach_21087')), 1);
  assert.equal(read(player(3, 'Unique_AlexanderJaire_25928')), undefined);
  assert.equal(read(player(4, generic(3))), undefined);
  assert.equal(read(player(5, generic(3))), undefined);
  assert.equal(read(player(0, generic(3), 11)), undefined);
});

test('shared filter controls show the three groups with no default selection', () => {
  const context = vm.createContext({multiSelect:(id, label, choices, help, defaults = []) => ({id,label,choices,help,defaults})});
  vm.runInContext(fs.readFileSync(new URL('../src/renderer/configuration.js',import.meta.url),'utf8'),context);
  for (const prefix of ['equipment','commentary','boost','nil','dna']) {
    const control = JSON.parse(JSON.stringify(context.skinToneScopeMarkup(prefix)));
    assert.equal(control.id, prefix + '-skin-tone-groups');
    assert.equal(control.label, 'Skin Tone');
    assert.deepEqual(control.choices, [
      {value:'light',label:'Light (1–3)'},
      {value:'medium',label:'Medium (4–6)'},
      {value:'dark',label:'Dark (7–8)'}
    ]);
    assert.deepEqual(control.defaults, []);
  }
});
