// 2026 FBS numbers approved for automatic protection. Tradition numbers are
// kept separately so a current holder or a custom tradition can use them.
export const RETIRED_NUMBER_RULES = [
    { teamNames: ["Akron"], numbers: [89] },
    { teamNames: ["App State", "App St.", "Appalachian State"], numbers: [14, 23, 32, 38, 71] },
    { teamNames: ["Arizona State"], numbers: [11, 27, 33, 40, 42] },
    { teamNames: ["Arkansas"], numbers: [12, 77] },
    { teamNames: ["Army"], numbers: [24, 35, 41, 61] },
    { teamNames: ["Auburn"], numbers: [2, 7, 34, 88] },
    { teamNames: ["Boise State"], numbers: [12] },
    { teamNames: ["Boston College"], numbers: [22, 68] },
    { teamNames: ["Bowling Green"], numbers: [29] },
    { teamNames: ["BYU", "Brigham Young"], numbers: [6, 8, 9, 14, 40, 81] },
    { teamNames: ["California", "Cal"], numbers: [12] },
    { teamNames: ["Central Michigan", "C. Michigan"], numbers: [62] },
    { teamNames: ["Clemson"], numbers: [4, 28, 66] },
    { teamNames: ["Colorado"], numbers: [2, 11, 12, 19, 24, 67] },
    { teamNames: ["Colorado State"], numbers: [14, 21, 48] },
    { teamNames: ["East Carolina"], numbers: [16, 18, 29, 36] },
    { teamNames: ["Florida State"], numbers: [2, 17, 34] },
    { teamNames: ["Georgia"], numbers: [21, 34, 40, 62] },
    { teamNames: ["Georgia Southern", "Ga Southern"], numbers: [3, 8] },
    { teamNames: ["Georgia Tech"], numbers: [19] },
    { teamNames: ["Hawaiʻi"], numbers: [15, 32] },
    { teamNames: ["Houston"], numbers: [7, 11, 78] },
    { teamNames: ["Illinois"], numbers: [50, 77] },
    { teamNames: ["Iowa"], numbers: [24, 62] },
    { teamNames: ["Iowa State"], numbers: [30] },
    { teamNames: ["Kansas"], numbers: [21, 42, 48] },
    { teamNames: ["Kansas State"], numbers: [11] },
    { teamNames: ["Kent State"], numbers: [9, 40, 79, 99] },
    { teamNames: ["Louisville"], numbers: [8, 16] },
    { teamNames: ["LSU", "Louisiana State"], numbers: [20] },
    { teamNames: ["Marshall"], numbers: [72] },
    { teamNames: ["Memphis"], numbers: [20, 64, 83] },
    { teamNames: ["Miami (Ohio)", "Miami (OH)", "Miami Ohio"], numbers: [7, 40, 42] },
    { teamNames: ["Michigan"], numbers: [11, 21, 47, 48, 87, 98] },
    { teamNames: ["Michigan State"], numbers: [46, 78, 90, 95] },
    { teamNames: ["Middle Tennessee", "Middle Tennessee State", "MTSU"], numbers: [14, 20] },
    { teamNames: ["Minnesota"], numbers: [10, 54, 72] },
    { teamNames: ["Missouri"], numbers: [23, 27, 37, 42, 44, 83] },
    { teamNames: ["Navy"], numbers: [12, 19, 27, 30, 48] },
    { teamNames: ["NC State", "North Carolina State", "N.C. State"], numbers: [17, 18, 23, 40, 51, 63, 77, 81] },
    { teamNames: ["Nebraska"], numbers: [60, 64] },
    { teamNames: ["Nevada"], numbers: [21, 27] },
    { teamNames: ["North Carolina"], numbers: [22, 46, 50, 59, 99] },
    { teamNames: ["North Texas"], numbers: [28, 33, 55, 75] },
    { teamNames: ["Ohio State", "Ohio State Buckeyes"], numbers: [22, 27, 31, 40, 45, 47, 99] },
    { teamNames: ["Oklahoma State"], numbers: [21, 34, 43, 55] },
    { teamNames: ["Ole Miss", "Mississippi"], numbers: [10, 18, 74] },
    { teamNames: ["Oregon State"], numbers: [11] },
    { teamNames: ["Penn State"], numbers: [22] },
    { teamNames: ["Pitt", "Pittsburgh"], numbers: [1, 13, 33, 42, 65, 73, 75, 79, 89, 97, 99] },
    { teamNames: ["Rutgers"], numbers: [52] },
    { teamNames: ["San José State"], numbers: [52] },
    { teamNames: ["SMU", "Southern Methodist"], numbers: [19, 37, 73, 80, 87] },
    { teamNames: ["South Carolina"], numbers: [2, 37, 38, 56] },
    { teamNames: ["Southern Miss", "Southern Mississippi"], numbers: [4, 10, 44] },
    { teamNames: ["Syracuse"], numbers: [44] },
    { teamNames: ["TCU", "Texas Christian"], numbers: [5, 8, 45] },
    { teamNames: ["Tennessee"], numbers: [16, 32, 45, 49, 61, 62, 91, 92] },
    { teamNames: ["Texas"], numbers: [10, 12, 20, 22, 34, 60] },
    { teamNames: ["Texas A&M", "Texas A and M", "Texas AM"], numbers: [44] },
    { teamNames: ["Texas Tech"], numbers: [44, 55, 81] },
    { teamNames: ["Toledo"], numbers: [16, 18, 77, 82] },
    { teamNames: ["Tulsa"], numbers: [14, 17, 31, 36, 45, 55, 64, 81, 83] },
    { teamNames: ["UCLA"], numbers: [5, 8, 13, 16, 34, 38, 42, 79, 80, 84] },
    { teamNames: ["UNLV"], numbers: [12] },
    { teamNames: ["USC", "Southern California"], numbers: [3, 5, 11, 12, 13, 20, 32, 33] },
    { teamNames: ["Utah"], numbers: [22] },
    { teamNames: ["Virginia"], numbers: [12, 24, 35, 48, 73, 97] },
    { teamNames: ["Virginia Tech"], numbers: [10, 73, 78, 84] },
    { teamNames: ["Washington State", "Washington St."], numbers: [7, 14] },
    { teamNames: ["West Virginia"], numbers: [9, 21, 44, 66, 75, 77, 90] },
    { teamNames: ["Western Michigan", "W. Michigan"], numbers: [44, 49] },
    { teamNames: ["Wisconsin"], numbers: [33, 35, 40, 80, 83, 88] },
    { teamNames: ["Wyoming"], numbers: [17] },
];

export const normalizeJerseyTeamName = value => String(value ?? "").normalize("NFKD")
    .replace(/[\p{Mark}ʻ’']/gu, "").trim().toLowerCase();

export function getRetiredNumbers(teamName, customRetired = {}, season = {}) {
    const normalized = normalizeJerseyTeamName(teamName);
    const override = Object.keys(customRetired).find(name => normalizeJerseyTeamName(name) === normalized);
    if (override !== undefined) return new Set(customRetired[override]);
    const rule = RETIRED_NUMBER_RULES.find(candidate =>
        candidate.teamNames.some(alias => normalizeJerseyTeamName(alias) === normalized)
    );
    const numbers = new Set(rule?.numbers ?? []);
    if (normalized === "west virginia" &&
        (Number(season.year) > 2026 || Number(season.year) === 2026 && season.offseason === true)) numbers.add(5);
    return numbers;
}

export function getBuiltInReservedNumbers(teamName) {
    const normalized = normalizeJerseyTeamName(teamName);
    if (normalized === "ole miss" || normalized === "mississippi") return new Set([38]);
    if (normalized === "nevada") return new Set([41]);
    return new Set();
}

export function isProtectedBrayAssignment(teamName, player) {
    return normalizeJerseyTeamName(teamName) === "west virginia" &&
        /^jaden$/i.test(String(player.FirstName ?? "").trim()) &&
        /^bray$/i.test(String(player.LastName ?? "").trim()) && Number(player.JerseyNum) === 5;
}

export function applyRetiredNumberRules(teamGroups, teamNames, customRetired = {}, season) {
    for (const [teamIndex, team] of teamGroups) {
        const retiredNumbers = getRetiredNumbers(teamNames.get(teamIndex), customRetired, season);
        for (const player of [...team.offense, ...team.defense, ...(team.specialists ?? [])]) player.retiredNumbers = retiredNumbers;
    }
}