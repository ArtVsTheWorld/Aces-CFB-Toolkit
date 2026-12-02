import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCandidates } from '../src/main/tools/jersey/core/candidateGenerator.js';
import { getRetiredNumbers, getBuiltInReservedNumbers } from '../src/main/tools/jersey/core/retiredNumbers.js';
import { runRenumberEngine } from '../src/main/tools/jersey/core/renumberEngine.js';
import { runNoDuplicatesRoster } from '../src/main/tools/jersey/core/noDuplicatesEngine.js';
import { pickSpecialistNumber } from '../src/main/tools/jersey/core/specialistNumbers.js';

const player = (Position, JerseyNum, FirstName, extra = {}) => ({
  Position, JerseyNum, originalJerseyNum: JerseyNum, FirstName, LastName: 'Test',
  OverallRating: 75, SchoolYear: 'Sophomore', RedshirtStatus: 'Eligible', eaRenumberAllowed: true, ...extra
});
const options = { enablePromotions: false, enableTeamRules: true, enableRetiredNumbers: true, random: () => .975 };
const standard = ([...roster], team, extra) => {
  const specialists = roster.filter(p => ['K','P'].includes(p.Position));
  const defense = roster.filter(p => ['DT','RE','CB','FS','SS'].includes(p.Position));
  const offense = roster.filter(p => !specialists.includes(p) && !defense.includes(p));
  runRenumberEngine(new Map([[1, { offense, defense, specialists }]]), new Map([[1, team]]), { ...options, ...extra });
};
const unique = (roster, team, extra) => runNoDuplicatesRoster(roster, team, { ...options, ...extra });

test('2026 FBS rules use native aliases and distinguish retired, honored and tradition numbers', () => {
  for (const [team, number] of [['Navy', 48], ['Texas A&M', 44], ['App St.', 14], ['Hawaiʻi', 15],
    ["Hawai'i", 32], ['Miami (OH)', 42], ['San Jose State', 52], ['W. Michigan', 49], ['Ga Southern', 8],
    ['C. Michigan', 62], ['Washington St.', 14], ['MTSU', 20], ['Arkansas', 77], ['Nevada', 21]])
    assert.ok(getRetiredNumbers(team).has(number), team + ' #' + number);
  for (const [team, number] of [['Ohio State',10],['Miami',42],['Michigan State',48],['Houston',23],['LSU',21],['Virginia Tech',25]])
    assert.ok(!getRetiredNumbers(team).has(number), team + ' #' + number);
  assert.deepEqual([...getBuiltInReservedNumbers('Ole Miss')], [38]);
  assert.deepEqual([...getBuiltInReservedNumbers('Nevada')], [41]);
  assert.deepEqual([...getRetiredNumbers('Navy', { Navy: [] })], []);
});

for (const [mode, run] of [['Standard', standard], ['No Duplicates', unique]]) {
  test(mode + ' blocks routine retired and tradition assignments and honors exceptions and custom overrides', () => {
    for (const [team, jersey] of [['Navy',48], ['Texas A&M',44]]) {
      const p = player('K', jersey, 'Retired');
      run([p], team);
      assert.notEqual(p.JerseyNum, jersey);
      const allowed = player('K', jersey, 'ExplicitOverride');
      run([allowed], team, { customRetired: { [team]: [] } });
      assert.equal(allowed.JerseyNum, jersey);
    }
    const ohio = player('QB', 10, 'StillAvailable');
    run([ohio], 'Ohio State', { enableTeamRules: false });
    assert.equal(ohio.JerseyNum, 10);
    for (const [team, jersey] of [['Ole Miss',38], ['Nevada',41]]) {
      const holder = player('DT', jersey, 'Tradition');
      run([holder], team);
      assert.equal(holder.JerseyNum, jersey);
      const unavailable = player('DT', jersey, 'RetiredByCustom');
      run([unavailable], team, {customRetired: {[team]: [jersey]}});
      assert.notEqual(unavailable.JerseyNum, jersey);
    }
    const dt = player('DT', 88, 'Observed', {SchoolYear: 'Freshman'});
    const other = player('DT', 11, 'OutOfRange');
    run([dt, other], 'Test Team', { enablePromotions: true });
    assert.equal(dt.JerseyNum, 88);
    assert.notEqual(other.JerseyNum, 11);
    assert.ok(!generateCandidates(other).candidates.includes(88));
    const retired = player('DT', 88, 'Retired');
    run([retired], 'Auburn');
    assert.notEqual(retired.JerseyNum, 88);
    const locked = player('DT', 11, 'Manual', {userNumberLocked: true});
    run([locked], 'Test Team');
    assert.equal(locked.JerseyNum, 11);
  });

  test(mode + ' starts blocking West Virginia #5 after the 2026 season and preserves Jaden Bray', () => {
    for (const [season, expected] of [[{},false], [{year:2026, offseason:false},false], [{year:2026, offseason:true},true],
      [{year:2027, offseason:false},true]]) {
      assert.equal(getRetiredNumbers('West Virginia', {}, season).has(5), expected);
      const generic = player('QB', 5, 'Replacement');
      run([generic], 'West Virginia', {season});
      assert.equal(generic.JerseyNum === 5, !expected);
      const bray = player('WR', 5, 'Jaden', { LastName: 'Bray' });
      run([bray], 'West Virginia', {season});
      assert.equal(bray.JerseyNum, 5);
    }
  });

  test(mode + ' uses specialist weights only for new numbers', () => {
    const existing = player('K', 6, 'Freshman', {SchoolYear: 'Freshman'});
    const punter = player('P', 100, 'NewPunter');
    run([existing, punter], 'Test Team', {enablePromotions: true});
    assert.equal(existing.JerseyNum, 6);
    assert.ok(punter.JerseyNum >= 90);
  });
}

test('specialists cover every decade with approved 90s rates and rare single digits', () => {
  const all = [...Array(100).keys()];
  for (const [position, expected] of [['K', .45], ['P', .4]]) {
    const count = Array(10).fill(0);
    const chosen = new Set();
    for (let index = 0; index < 10000; index++) {
      const draws = [(index + .5) / 10000, ((index * 7919) % 10000) / 10000];
      const number = pickSpecialistNumber(position, all, () => draws.shift());
      chosen.add(number);
      count[Math.floor(number / 10)]++;
    }
    assert.equal(chosen.size, 100);
    assert.equal(count[9] / 10000, expected);
    assert.equal(count[0] / 10000, .01);
    assert.equal(pickSpecialistNumber(position, [24], () => .99), 24);
    assert.ok([13, 35, 58].includes(pickSpecialistNumber(position, [13, 35, 58], () => .99)));
  }
});
