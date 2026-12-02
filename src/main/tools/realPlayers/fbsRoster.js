import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';

const positions = {
  QB: ['QB'], HB: ['RB'], FB: ['FB','RB'], WR: ['WR'], TE: ['TE'],
  LT: ['OT','OL'], RT: ['OT','OL'], LG: ['G','OL'], RG: ['G','OL'], C: ['C','OL'],
  LE: ['DE','DL','EDGE'], RE: ['DE','DL','EDGE'], DT: ['DT','DL','NT'],
  LOLB: ['LB','EDGE'], MLB: ['LB'], ROLB: ['LB','EDGE'],
  CB: ['CB','DB'], FS: ['S','DB'], SS: ['S','DB'], K: ['PK'], P: ['P'], LS: ['LS'],
};

export const normalizedRosterName = value => String(value ?? '').normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();

export function rosterNameParts(first, last) {
  const surname = String(last ?? '').trim();
  const ending = /(?:\s+|,\s*)(jr\.?|sr\.?|ii|iii|iv|v)$/i.exec(surname);
  const firstKey = normalizedRosterName(first);
  const lastKey = normalizedRosterName(ending ? surname.slice(0, ending.index) : surname);
  if (!firstKey || !lastKey) return null;
  const key = createHash('sha256').update(firstKey + ':' + lastKey).digest('base64url').slice(0, 22);
  return { key, suffix: ending ? normalizedRosterName(ending[1]) : '' };
}

let index;
export function loadFbsRoster() {
  if (index) return index;
  const bytes = fs.readFileSync(new URL('../../data/real-players-fbs-2026.json.gz', import.meta.url));
  const { metadata, teams } = JSON.parse(gunzipSync(bytes));
  const valid = metadata?.version === 1 && metadata.season === 2026 && Array.isArray(teams) &&
    metadata.teamCount === teams.length && teams.length >= 100 &&
    teams.every(team => Array.isArray(team.players) && team.players.length > 0 &&
      /^\d+\|[A-Z0-9]+$/i.test(team.key) && typeof team.school === 'string' && /^\d+$/.test(team.espnId) &&
      team.players.every(row => Array.isArray(row) && row.length === 3 && /^[A-Za-z0-9_-]{22}$/.test(row[0]) &&
        /^(?:jr|sr|ii|iii|iv|v)?$/.test(row[1]) && /^[A-Z]*$/.test(row[2])));
  if (!valid || teams.reduce((count, team) => count + team.players.length, 0) !== metadata.rosterRows ||
      new Set(teams.map(team => team.key)).size !== teams.length) {
    throw Error('The shipped 2026 FBS roster reference is incomplete. Reinstall the Toolkit before importing players.');
  }
  index = {
    metadata: Object.freeze(metadata),
    teams: new Map(teams.map(({ key, school, espnId, players }) => [
      key, { school, espnId, byName: Map.groupBy(players, row => row[0]) }
    ])),
  };
  return index;
}

export function verifyFbsRosterPlayer(index, teamKey, first, last, position) {
  const team = index.teams.get(teamKey);
  if (!team) return { status: 'School not covered', reason: 'This team has no matched school in the 2026 FBS roster reference.' };
  const name = rosterNameParts(first, last);
  const candidates = name ? team.byName.get(name.key) ?? [] : [];
  const exact = name ? candidates.filter(row => row[1] === name.suffix) : [];
  const matching = exact.length ? exact : candidates.filter(row => name && (!row[1] || !name.suffix));
  if (!matching.length) return { status: 'Not on 2026 roster', reason: 'This name was not found on the donor team’s 2026 FBS roster.' };
  if (matching.length !== 1 || (!exact.length && candidates.length !== 1)) {
    return { status: 'Ambiguous FBS identity', reason: 'More than one roster entry could match this name and school.' };
  }
  const [, , listed] = matching[0];
  if (!positions[position]?.includes(listed)) {
    return { status: 'Roster position differs', listedPosition: listed, reason: listed ? `The 2026 FBS roster lists this player at ${listed}; the Crew file lists a different position.`
      : 'The 2026 FBS roster has no position to verify against the donor record.' };
  }
  return { status: '2026 FBS verified', reason: exact.length
    ? 'Name, school and compatible position match the 2026 FBS roster.'
    : 'School and position match a unique 2026 roster entry. One listing omits the name suffix.',
    verified: true, listedPosition: listed, school: team.school, espnId: team.espnId };
}
