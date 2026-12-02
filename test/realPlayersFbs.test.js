import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFbsRoster, rosterNameParts, verifyFbsRosterPlayer } from '../src/main/tools/realPlayers/fbsRoster.js';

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
