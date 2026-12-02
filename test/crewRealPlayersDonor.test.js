import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { REAL_PLAYERS_PROFILE_FIELDS } from '../src/main/tools/realPlayers/runner.js';
import { RATING_FIELDS, CAP_FIELDS, PHYSICAL_FIELDS, MENTAL_FIELDS, MENTAL_RANK_FIELDS } from '../src/main/tools/rosterGenerator/contract.js';

test('bundled Crew player reference is complete and excludes donor NIL and save-local pointers', () => {
  const snapshot = JSON.parse(gunzipSync(fs.readFileSync(new URL('../src/main/data/crew-real-players.json.gz', import.meta.url))));
  assert.equal(snapshot.teams.length, 138);
  const entries = snapshot.teams.flatMap(team => team.players);
  assert.equal(entries.length, snapshot.playerCount);
  assert.equal(snapshot.playerCount, 11730);
  const excluded = ['CurrentNILCompensation','BaseNILValue','IsNIL','CharacterGameplay','CharacterVisuals','CareerStats','SeasonStats','RawData','NearestCity'];
  assert.ok(entries.every(entry => excluded.every(field => !Object.hasOwn(entry.player, field))));
  assert.ok(entries.every(entry => /^(?:1[01]{31}|0{32})$/.test(entry.nearestCity)));
  const longstreet = entries.find(entry => entry.player.FirstName === 'Husan' && entry.player.LastName === 'Longstreet');
  const manning = entries.find(entry => entry.player.FirstName === 'Arch' && entry.player.LastName === 'Manning');
  assert.ok(longstreet?.player.PLYR_HOME_TOWN);
  assert.ok(longstreet?.skinTone >= 1 && longstreet.skinTone <= 8);
  assert.match(longstreet.player.PLYR_GENERICHEAD, new RegExp('^' + longstreet.skinTone + '_'));
  assert.equal(manning?.player.OverallRating, 89);
  assert.equal(manning?.player.PlayerType, 'QB_Scrambler');
  const fields = ['OverallRating','PlayerType','TraitDevelopment',...RATING_FIELDS,...CAP_FIELDS,
    ...PHYSICAL_FIELDS,...MENTAL_FIELDS,...MENTAL_RANK_FIELDS];
  assert.deepEqual(new Set(REAL_PLAYERS_PROFILE_FIELDS),new Set(fields));
  assert.ok(fields.every(field => Object.hasOwn(manning.player, field)));
});
