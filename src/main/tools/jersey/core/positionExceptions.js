// Existing assignments observed on 2026 FBS rosters. Never an assignment pool.
const existingNumbers = { DT: new Set([88]) };

export function isExistingPositionException(player) {
  const number = Number(player.JerseyNum);
  return number === Number(player.originalJerseyNum ?? player.JerseyNum) &&
    existingNumbers[player.Position]?.has(number) === true;
}
