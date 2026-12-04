import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { REAL_PLAYERS_PROFILE_FIELDS, replacementJersey, savedDonorAppearance } from '../src/main/tools/realPlayers/runner.js';
import { projectStockOutfits, withStockOutfits } from '../src/main/tools/realPlayers/stockOutfits.js';
import { RATING_FIELDS, CAP_FIELDS, PHYSICAL_FIELDS, MENTAL_FIELDS, MENTAL_RANK_FIELDS } from '../src/main/tools/rosterGenerator/contract.js';

test('bundled Crew player reference is complete and excludes donor NIL and save-local pointers', () => {
  const snapshot = JSON.parse(gunzipSync(fs.readFileSync(new URL('../src/main/data/crew-real-players.json.gz', import.meta.url))));
  assert.equal(snapshot.teams.length, 138);
  assert.equal(snapshot.version, 3);
  const entries = snapshot.teams.flatMap(team => team.players);
  assert.equal(entries.length, snapshot.playerCount);
  assert.equal(snapshot.playerCount, 11730);
  const excluded = ['CurrentNILCompensation','BaseNILValue','IsNIL','CharacterGameplay','CharacterVisuals','CareerStats','SeasonStats','RawData','NearestCity'];
  assert.ok(entries.every(entry => excluded.every(field => !Object.hasOwn(entry.player, field))));
  assert.ok(entries.every(entry => /^(?:1[01]{31}|0{32})$/.test(entry.nearestCity)));
  const longstreet = entries.find(entry => entry.player.FirstName === 'Husan' && entry.player.LastName === 'Longstreet');
  const manning = entries.find(entry => entry.player.FirstName === 'Arch' && entry.player.LastName === 'Manning');
  assert.ok(longstreet?.player.PLYR_HOME_TOWN);
  assert.ok(Number.isInteger(longstreet.player.JerseyNum));
  assert.equal(longstreet.stockOutfits[0].items.length, 31);
  assert.equal(longstreet.stockOutfits[0].excluded, 0);
  assert.ok(longstreet?.skinTone >= 1 && longstreet.skinTone <= 8);
  assert.match(longstreet.player.PLYR_GENERICHEAD, new RegExp('^' + longstreet.skinTone + '_'));
  assert.deepEqual(savedDonorAppearance(longstreet), {
    fields: { GenericHeadAssetName: 'Unique_EasleyMarques_6040', PLYR_GENERICHEAD: '2_B_N_0010',
      PLYR_PORTRAIT: 7089, PortraitForceSilhouette: false, PortraitSwappableLibraryPath: 'library_icons_brt' },
    headLayers: [], skinTone: 2
  });
  assert.equal(manning?.player.OverallRating, 89);
  assert.equal(manning?.player.PlayerType, 'QB_Scrambler');
  const fields = ['OverallRating','PlayerType','TraitDevelopment',...RATING_FIELDS,...CAP_FIELDS,
    ...PHYSICAL_FIELDS,...MENTAL_FIELDS,...MENTAL_RANK_FIELDS];
  assert.deepEqual(new Set(REAL_PLAYERS_PROFILE_FIELDS),new Set(fields));
  assert.ok(fields.every(field => Object.hasOwn(manning.player, field)));
});

test('donor appearance retains portable head overrides and rejects unsupported saved data', () => {
  const asset = 'Generic_0000_P_T0001_A_4_1_item';
  const headLayers = [{ loadoutType: 'Head', loadoutCategory: 'Head',
    loadoutElements: [{ slotType: 'PlusHead', itemAssetName: asset, itemInstanceTag: asset }] }];
  const entry = { skinTone: 4, headLayers,
    player: { GenericHeadAssetName: 'NoHead', PLYR_GENERICHEAD: 'NoHead',
      PLYR_PORTRAIT: 4321, PortraitForceSilhouette: false, PortraitSwappableLibraryPath: 'library_icons_brt' } };
  assert.deepEqual(savedDonorAppearance(entry), { skinTone:4, fields:entry.player, headLayers });
  assert.equal(savedDonorAppearance({ ...entry, headLayers: [] }), null);
  assert.equal(savedDonorAppearance({ ...entry, player: { ...entry.player, PortraitSwappableLibraryPath: 'C:/custom' } }), null);
});

test('stock equipment copies the donor outfit and excludes tattoos, unknown items and wrong slots', () => {
  const vanilla = [
    { slotType: 'OuterShirt', itemAssetName: 'Gear_JerseyStyle_SleeveTight' },
    { slotType: 'InnerSocks', itemAssetName: 'Gear_Socks_Low' }
  ];
  const tattoo = { slotType: 'LeftArmTattoo', itemAssetName: 'ArmTattoo_Custom' };
  const onField = loadoutElements => ({ loadoutType: 'PlayerOnField', loadoutElements });
  const donor = projectStockOutfits({ loadouts: [onField([
    ...vanilla, tattoo, { slotType: 'InnerSocks', itemAssetName: 'NewModSocks' },
    { slotType: 'HeadWear', itemAssetName: vanilla[1].itemAssetName }
  ])] });
  assert.deepEqual(donor, [{ items: vanilla, excluded: 3, excludedSlots: ['HeadWear'] }]);
  const target = {
    loadouts: [onField([{ slotType: 'CharacterBodyType', itemAssetName: 'RetainedBody' }]),
      { loadoutType: 'Base', loadoutElements: [tattoo] }]
  };
  const result = withStockOutfits(target, donor, 'QB');
  assert.equal(result.summary, 'Crew base-game equipment');
  assert.match(result.note, /3 unsupported equipment entries skipped/);
  assert.deepEqual(result.loadouts[1].loadoutElements, []);
  assert.ok(result.loadouts[0].loadoutElements.some(item => item.itemAssetName === vanilla[1].itemAssetName));
  assert.ok(result.loadouts[0].loadoutElements.some(item => item.slotType === 'CharacterBodyType'));
  assert.ok(!result.loadouts[0].loadoutElements.some(item => item.itemAssetName === 'NewModSocks'));
  assert.equal(target.loadouts[1].loadoutElements.length, 1);
});

test('a replacement uses the Crew jersey number when it fits the existing team and reviewed claims', () => {
  const slot = {row:1, player:{JerseyNum:7,Position:'QB'}};
  const donor = {JerseyNum:8,Position:'QB'};
  const defense = {row:2, player:{JerseyNum:8,Position:'CB'}};
  const teammate = {row:3, player:{JerseyNum:8,Position:'WR'}};
  const team = players => ({players:[slot,...players]});
  assert.deepEqual(replacementJersey(donor,slot,team([]),new Map()),{number:8});
  assert.deepEqual(replacementJersey(donor,slot,team([defense]),new Map()),{number:8});
  assert.equal(replacementJersey(donor,slot,team([teammate]),new Map()).number,7);
  assert.equal(replacementJersey(donor,slot,team([defense,teammate]),new Map()).number,7);
  assert.equal(replacementJersey(donor,slot,team([]),new Map([[8,new Map([[4,'WR']])]])).number,7);
  assert.equal(replacementJersey({JerseyNum:100,Position:'QB'},slot,team([]),new Map()).number,7);
  assert.deepEqual(replacementJersey({JerseyNum:7,Position:'QB'},slot,team([]),new Map()),{number:7});
});

test('a cross-position replacement avoids both a claimed donor jersey and a newly invalid outgoing jersey', () => {
  const slot = {row:1,player:{JerseyNum:7,Position:'ROLB'}};
  const donor = {JerseyNum:8,Position:'QB'};
  const roster = {players:[slot,{row:2,player:{JerseyNum:7,Position:'WR'}},{row:3,player:{JerseyNum:8,Position:'QB'}}]};
  const claims = new Map([[0,new Map([[9,'WR']])]]);
  const choice = replacementJersey(donor,slot,roster,claims);
  assert.equal(choice.number,1);
  assert.match(choice.note,/available number/);
  assert.equal(claims.get(1).get(1),'QB');
});
