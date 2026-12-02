import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFbsRoster, rosterNameParts, verifyFbsRosterPlayer } from '../src/main/tools/realPlayers/fbsRoster.js';
import { snapshotProtectedPlayers, verifyProtectedPlayers } from '../src/main/tools/rosterGenerator/safety.js';

const lsu = '1154|LSUTIGERS';
const syracuse = '1198|SYRACU';

test('the bundled 2026 reference verifies Husan Longstreet only at LSU and at quarterback', () => {
  const fbs = loadFbsRoster();
  assert.equal(fbs.metadata.season, 2026);
  assert.equal(fbs.metadata.teamCount, 138);
  assert.equal(fbs.metadata.uniqueAthletes, 15824);
  assert.equal(verifyFbsRosterPlayer(fbs, lsu, 'Husan', 'Longstreet', 'QB').verified, true);
  assert.equal(verifyFbsRosterPlayer(fbs, lsu, 'Husan', 'Longstreet', 'WR').status, 'Roster position differs');
  assert.equal(verifyFbsRosterPlayer(fbs, syracuse, 'Husan', 'Longstreet', 'QB').status, 'Not on 2026 roster');
});

test('name variants match only when a suffix omission is unambiguous', () => {
  const { key } = rosterNameParts('Conor', "O’Connor Jr.");
  const team = rows => ({ teams: new Map([[lsu, { byName: new Map([[key, rows]]) }]]) });
  assert.equal(verifyFbsRosterPlayer(team([[key, 'jr', 'LB']]), lsu, 'Conor', "O'Connor", 'MLB').verified, true);
  assert.equal(verifyFbsRosterPlayer(team([[key, 'jr', 'LB']]), lsu, 'Conor', "O'Connor Sr.", 'MLB').verified, undefined);
  assert.equal(verifyFbsRosterPlayer(team([[key, 'jr', 'LB'], [key, 'iii', 'WR']]), lsu, 'Conor', "O'Connor", 'MLB').status, 'Ambiguous FBS identity');
  assert.equal(verifyFbsRosterPlayer(team([[key, 'jr', 'LB'], [key, 'jr', 'LB']]), lsu, 'Conor', "O'Connor Jr.", 'MLB').status, 'Ambiguous FBS identity');
  assert.equal(verifyFbsRosterPlayer(team([[key, 'jr', 'LB'], [key, 'iii', 'WR']]), lsu, 'Conor', "O'Connor Jr.", 'MLB').verified, true);
  assert.equal(verifyFbsRosterPlayer(team([[key, 'jr', 'LB']]), 'no-team', 'Conor', "O'Connor Jr.", 'MLB').status, 'School not covered');
});

test('a rating update cannot inherit an identity field allowed for another selected player', () => {
  const fields = [{ name: 'OverallRating', offset: 0, length: 8 }, { name: 'PLYR_ASSETNAME', type: 'string', offset: 8, length: 8 }];
  const rows = ['stock', 'older-import', 'other-player'].map(PLYR_ASSETNAME => ({ hexData: Buffer.from([91, 0]), PLYR_ASSETNAME }));
  const table = { records: rows, offsetTable: fields };
  const before = snapshotProtectedPlayers(table, new Set([0, 1]), new Map([[0, ['OverallRating']], [1, ['PLYR_ASSETNAME']]]));
  rows[0].hexData[0] = 89;
  rows[1].PLYR_ASSETNAME = 'verified-import';
  verifyProtectedPlayers(before, table);
  rows[0].PLYR_ASSETNAME = 'unreviewed';
  assert.throws(() => verifyProtectedPlayers(before, table), /row 0/);
  rows[0].PLYR_ASSETNAME = 'stock';
  rows[2].PLYR_ASSETNAME = 'unreviewed';
  assert.throws(() => verifyProtectedPlayers(before, table), /row 2/);
});
