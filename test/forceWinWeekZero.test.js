import test from "node:test";
import assert from "node:assert/strict";
import {
  applyAssignments, findNextActionableWeek, inSelectedScope, processSchedule
} from "../src/main/tools/forceWin/core/scheduleProcessor.js";
import { FORCE_WIN_SCHEMA } from "../src/main/tools/forceWin/core/schema.js";
import { createRandom } from "../src/main/tools/forceWin/core/probabilityEngine.js";
import { WEEK_ZERO_RESET_FIELDS, weekZeroGameState } from "../src/main/tools/forceWin/core/weekZero.js";

const context = { currentWeek: 0, currentWeekType: "RegularSeason", currentSeasonRecord: 0, conferenceChampionshipWeek: 15 };
const ref = row => (20).toString(2).padStart(15, "0") + row.toString(2).padStart(17, "0");
const ratingKeys = ["overall", "offense", "defense", "qb", "wr", "te", "rb", "ol", "dl", "lb", "db", "st"];
const teams = {
  header: { tableId: 20 },
  records: [96, 55, 59].map((rating, row) => ({
    DisplayName: `Team ${row}`, TeamIndex: row, TEAM_TYPE: "College",
    ...Object.fromEntries(ratingKeys.map(key => [FORCE_WIN_SCHEMA.team[key], rating]))
  }))
};
const archivedResetFields = {
  GameStatus: "Unplayed", IsSimmed: false, HomeScore: 0, AwayScore: 0,
  HomeScoreQuarter1: 0, HomeScoreQuarter2: 0, HomeScoreQuarter3: 0, HomeScoreQuarter4: 0,
  AwayScoreQuarter1: 0, AwayScoreQuarter2: 0, AwayScoreQuarter3: 0, AwayScoreQuarter4: 0,
  HomeScoreOT: 0, AwayScoreOT: 0, IsOvertimeGame: false, GameOfTheWeekScore: 0
};
function game(fields = {}) {
  return {
    ...archivedResetFields,
    SeasonYear: 0, SeasonWeek: 0, SeasonWeekType: "RegularSeason",
    HomeTeam: ref(0), AwayTeam: ref(1), ForceWin: "None", BowlGame: "0".repeat(32),
    HomeTeamStatus: "Pending", AwayTeamStatus: "Pending", GameSessionId: 0,
    HasBeenPublished: false, NumberTimesPlayed: 0, ScoringSummaries: ref(10),
    ...fields
  };
}
function staged(fields = {}) {
  return game({
    GameStatus: "AwayWon", IsSimmed: true, HomeScore: 20, AwayScore: 23,
    HomeScoreQuarter1: 3, HomeScoreQuarter2: 7, HomeScoreQuarter3: 3, HomeScoreQuarter4: 7,
    AwayScoreQuarter1: 3, AwayScoreQuarter2: 7, AwayScoreQuarter3: 3, AwayScoreQuarter4: 7,
    HomeScoreOT: 0, AwayScoreOT: 3, IsOvertimeGame: true, GameOfTheWeekScore: 64,
    ...fields
  });
}

test("Week 0 is eligible only in the active regular-season dynasty and preserves later active-week locks", () => {
  assert.equal(inSelectedScope(game(), context, "week", 0), true);
  assert.equal(inSelectedScope(game(), context, "week", null), false);
  assert.equal(inSelectedScope(game(), context, "regular"), true);
  assert.equal(inSelectedScope(game({ SeasonWeekType: "PreSeason" }), context, "regular"), false);
  assert.equal(inSelectedScope(game({ SeasonYear: 1 }), context, "regular"), false);
  assert.equal(inSelectedScope(game(), { ...context, currentWeekType: "PreSeason" }, "regular"), false);
  assert.equal(inSelectedScope(game(), { ...context, currentWeek: 1 }, "regular"), false);
  assert.equal(inSelectedScope(game({ SeasonWeek: 1 }), { ...context, currentWeek: 1 }, "regular"), false);
  const next = game({ SeasonWeek: 1 });
  assert.equal(findNextActionableWeek([staged(), next], context), 0);
  assert.equal(findNextActionableWeek([staged({ ForceWin: "Home" }), next], context), 1);
});

test("Week 0 never resets a published, played, or ambiguous record", () => {
  for (const evidence of [
    { HasBeenPublished: true }, { NumberTimesPlayed: 1 }, { GameSessionId: 27 },
    { IsSimmed: false }, { GameStatus: "Completed" }, { HomeTeamStatus: "Ready" },
    { HomeScore: 23 }, { HomeScore: 25 }, { AwayScoreQuarter3: undefined },
    { HasBeenPublished: undefined }
  ]) {
    const result = weekZeroGameState(staged(evidence));
    assert.equal(result.eligible, false, JSON.stringify(evidence));
  }
  assert.equal(weekZeroGameState(game({ AwayScore: 3 })).eligible, false);
  assert.deepEqual(WEEK_ZERO_RESET_FIELDS, archivedResetFields);
});

test("the original matchup model proposes two different Week 0 actions and preserves all protections", () => {
  const games = [
    game(), staged(), staged({ NumberTimesPlayed: 1 }), staged({ ForceWin: "Away" }),
    staged({ BowlGame: ref(5) }), staged({ AwayTeam: ref(2) }), game({ SeasonWeek: 1 })
  ];
  const original = structuredClone(games);
  const result = processSchedule({
    records: games, context, teamTable: teams, scope: "week", specificWeek: 0,
    skippedTeamIds: new Set(["2"]), involvement: "maximum", random: () => 0
  });
  assert.deepEqual(games, original);
  assert.deepEqual(result.changes.map(({ index, assignment, resetWeekZero }) => [index, assignment, resetWeekZero]),
    [[0, "Home", false], [1, "Home", true]]);
  assert.match(result.results[2].reason, /played/);
  assert.match(result.results[3].reason, /Already forced/);
  assert.match(result.results[4].reason, /postseason/);
  assert.match(result.results[5].reason, /user-selected/);
  applyAssignments(result.changes);
  assert.deepEqual(games[0], { ...original[0], ForceWin: "Home" });
  assert.deepEqual(games[1], { ...original[1], ...archivedResetFields, ForceWin: "Home" });
  assert.deepEqual(games.slice(2), original.slice(2));
});

test("including Week 0 can use an independent stream without changing seeded decisions for later games", () => {
  const records = [staged(), game({ SeasonWeek: 1 }), game({ SeasonWeek: 2 })];
  const evaluate = input => processSchedule({
    records: input, context, teamTable: teams, involvement: "maximum",
    random: createRandom("regular season"), weekZeroRandom: createRandom("Week 0")
  }).results.filter(row => row.week > 0).map(row => [row.week, row.assignment, row.decision.roll]);
  assert.deepEqual(evaluate(records), evaluate(records.slice(1)));
});
