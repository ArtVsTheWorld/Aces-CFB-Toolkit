import { sf } from "../openSave.js";
import { FORCE_WIN_SCHEMA } from "./schema.js";

// Verified against the archived Real Wins Force Win v0.1.1 writer.
export const WEEK_ZERO_RESET_FIELDS = Object.freeze({
  GameStatus: "Unplayed",
  IsSimmed: false,
  HomeScore: 0,
  AwayScore: 0,
  HomeScoreQuarter1: 0,
  HomeScoreQuarter2: 0,
  HomeScoreQuarter3: 0,
  HomeScoreQuarter4: 0,
  AwayScoreQuarter1: 0,
  AwayScoreQuarter2: 0,
  AwayScoreQuarter3: 0,
  AwayScoreQuarter4: 0,
  HomeScoreOT: 0,
  AwayScoreOT: 0,
  IsOvertimeGame: false,
  GameOfTheWeekScore: 0
});

export function isActiveWeekZero(context, schema = FORCE_WIN_SCHEMA) {
  return context.currentWeek === 0 && context.currentWeekType === schema.game.regularSeasonType;
}

export function isWeekZeroGame(record, context, schema = FORCE_WIN_SCHEMA) {
  return isActiveWeekZero(context, schema) &&
    sf(record, schema.game.season) === context.currentSeasonRecord &&
    sf(record, schema.game.week) === 0 &&
    sf(record, schema.game.weekType) === schema.game.regularSeasonType;
}

export function weekZeroGameState(record, schema = FORCE_WIN_SCHEMA) {
  const status = sf(record, schema.game.status);
  const homeScore = sf(record, schema.game.homeScore);
  const awayScore = sf(record, schema.game.awayScore);
  const staged = sf(record, "IsSimmed");
  const hasNoPlayEvidence = sf(record, "HasBeenPublished") === false &&
    sf(record, "NumberTimesPlayed") === 0 && sf(record, "GameSessionId") === 0;

  if (hasNoPlayEvidence && status === schema.game.unplayedStatus &&
    staged === false && homeScore === 0 && awayScore === 0) {
    return { eligible: true, status, resetWeekZero: false };
  }

  const consistentWinner = Number.isInteger(homeScore) && Number.isInteger(awayScore) &&
    homeScore >= 0 && awayScore >= 0 &&
    ((status === schema.game.homeWonStatus && homeScore > awayScore) ||
      (status === schema.game.awayWonStatus && awayScore > homeScore));
  if (hasNoPlayEvidence && staged === true && consistentWinner &&
    sf(record, "HomeTeamStatus") === "Pending" && sf(record, "AwayTeamStatus") === "Pending" &&
    Object.entries(WEEK_ZERO_RESET_FIELDS).every(([field, value]) => typeof sf(record, field) === typeof value)) {
    return { eligible: true, status, resetWeekZero: true };
  }

  return {
    eligible: false,
    status,
    reason: "Week 0 game is played or its simulation state could not be verified"
  };
}
