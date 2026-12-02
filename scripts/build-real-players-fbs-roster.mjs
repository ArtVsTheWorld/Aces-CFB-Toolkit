import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { gzipSync } from 'node:zlib';
import { rosterNameParts } from '../src/main/tools/realPlayers/fbsRoster.js';

const snapshotPath = process.argv[2];
if (!snapshotPath) throw Error('Pass the local 2026 ESPN snapshot produced with --identity-fields.');
const raw = fs.readFileSync(snapshotPath);
const snapshot = JSON.parse(raw);
const map = JSON.parse(fs.readFileSync(new URL('./data/real-players-fbs-team-map.json', import.meta.url)));
const mapped = new Map(map.map(([id, key, school]) => [String(id), { key: key.toUpperCase(), school }]));
if (snapshot.season !== 2026 || snapshot.teams.length !== mapped.size ||
    new Set([...mapped.values()].map(({ key }) => key)).size !== map.length || !Number.isFinite(Date.parse(snapshot.collectedAt))) {
  throw Error('The snapshot or reviewed FBS team map is incomplete.');
}
const ids = new Set(), fetchedTeams = new Set();
const teams = snapshot.teams.map(team => {
  const entry = mapped.get(team.id);
  if (!entry || entry.school !== team.school || fetchedTeams.has(team.id) || !team.players.length || team.players.length >= 200) {
    throw Error('Unmapped school or incomplete roster: ' + team.team);
  }
  fetchedTeams.add(team.id);
  const teamIds = new Set();
  const players = team.players.flatMap(player => {
    if (!player.id || teamIds.has(player.id) || typeof player.position !== 'string') throw Error('Invalid player entry in ' + team.team);
    teamIds.add(player.id);
    ids.add(player.id);
    const name = rosterNameParts(player.first, player.last);
    return name ? [[name.key, name.suffix, player.position]] : [];
  }).sort();
  return { key: entry.key, school: entry.school, espnId: team.id, players };
}).sort((a, b) => a.key.localeCompare(b.key));
const metadata = { version: 1, season: snapshot.season, collectedAt: snapshot.collectedAt,
  teamCount: teams.length, uniqueAthletes: ids.size, rosterRows: teams.reduce((count, team) => count + team.players.length, 0),
  provider: 'ESPN', standingsUrl: snapshot.standingsUrl, rosterUrl: snapshot.rosterUrl,
  snapshotSha256: createHash('sha256').update(raw).digest('hex') };
const output = process.argv[3] ?? new URL('../src/main/data/real-players-fbs-2026.json.gz', import.meta.url);
fs.writeFileSync(output, gzipSync(JSON.stringify({ metadata, teams }), { level: 9 }));
console.log(JSON.stringify(metadata, null, 2));
