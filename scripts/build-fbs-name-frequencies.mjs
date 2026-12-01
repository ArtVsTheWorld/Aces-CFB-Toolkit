import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { mulberry32 } from '../src/main/tools/longSnap/core.js';
import { hometownNameRegion } from '../src/main/tools/rosterGenerator/geography.js';
import { NAME_FREQUENCIES, allowedGeneratedSurname, nameKey } from '../src/main/tools/rosterGenerator/namePoolData.js';

const [sourcePath, outputPath] = process.argv.slice(2);
if (!sourcePath || !outputPath) throw new Error('Pass the local ESPN snapshot and aggregate JSON output paths.');

const raw = fs.readFileSync(sourcePath);
const snapshot = JSON.parse(raw);
const rosterSize = 85;
const samplesPerTeam = 150;
const rankTop100 = counts => Object.entries(counts).sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
  .slice(0, 100).map(([name]) => nameKey(name));
const top100 = { first: rankTop100(NAME_FREQUENCIES.nationalGivenRates), last: rankTop100(NAME_FREQUENCIES.nationalSurnameCounts) };
const topFirst = new Set(top100.first), topLast = new Set(top100.last);
const metrics = ['repeatedFirst', 'repeatedLast', 'top100First', 'top100Last'];
const medians = values => {
  const ordered = values.slice().sort((a, b) => a - b);
  return (ordered[ordered.length >> 1] + ordered[(ordered.length - 1) >> 1]) / 2;
};
const medianMetrics = samples => Object.fromEntries(metrics.map(metric => [metric, medians(samples.map(row => row[metric]))]));
const digest = createHash('sha256').update(raw).digest('hex');
const athletes = new Map();
for (const team of snapshot.teams) for (const player of team.players) {
  if (!athletes.has(player.id)) athletes.set(player.id, player);
}

const allSamples = [];
const teamBenchmarks = [];
for (const team of snapshot.teams) {
  if (team.players.length < rosterSize) throw new Error(`${team.team} is short of ${rosterSize} players.`);
  const rng = mulberry32(20261201 ^ Number(team.id));
  const players = team.players.map(player => ({
    first: nameKey(player.first), last: nameKey(player.last), region: hometownNameRegion(player.state)
  }));
  const samples = [];
  for (let sample = 0; sample < samplesPerTeam; sample++) {
    const draw = players.slice();
    for (let i = 0; i < rosterSize; i++) {
      const j = i + Math.floor(rng() * (draw.length - i));
      [draw[i], draw[j]] = [draw[j], draw[i]];
    }
    draw.length = rosterSize;
    const first = draw.map(player => player.first), last = draw.map(player => player.last);
    samples.push({
      repeatedFirst: rosterSize - new Set(first).size,
      repeatedLast: rosterSize - new Set(last).size,
      top100First: first.filter(name => topFirst.has(name)).length,
      top100Last: last.filter(name => topLast.has(name)).length,
    });
  }
  allSamples.push(...samples);
  teamBenchmarks.push(medianMetrics(samples));
}

const national = { first: new Map(), last: new Map() };
const regions = new Map();
const add = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
const namesForGame = (value, limit) => {
  const name = String(value ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ');
  return /\p{L}/u.test(name) && /^[\p{L}\p{M}.'’ -]+$/u.test(name) && Buffer.byteLength(name) <= limit ? name : '';
};
for (const player of athletes.values()) {
  const region = (!player.country || /^(?:US|USA|United States)$/i.test(player.country))
    ? hometownNameRegion(player.state) : null;
  if (region && !regions.has(region)) regions.set(region, { first: new Map(), last: new Map() });
  for (const [kind, limit] of [['first', 17], ['last', 21]]) {
    const name = namesForGame(player[kind], limit);
    if (!name || kind === 'last' && !allowedGeneratedSurname(name)) continue;
    const key = nameKey(name);
    if (!national[kind].has(key)) national[kind].set(key, new Map());
    add(national[kind].get(key), name);
    if (region) add(regions.get(region)[kind], key);
  }
}
const sorted = map => Object.fromEntries([...map].sort(([a], [b]) => a.localeCompare(b)));
const counts = map => sorted(new Map([...map].map(([key, spellings]) => {
  const variants = [...spellings].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  return [key, [variants[0][0], variants.reduce((sum, [, count]) => sum + count, 0)]];
})));
const regionCounts = sorted(new Map([...regions].map(([region, counts]) => [
  region, { first: sorted(counts.first), last: sorted(counts.last) }
])));
const teamRange = Object.fromEntries(metrics.map(metric => [
  metric, [Math.min(...teamBenchmarks.map(row => row[metric])), Math.max(...teamBenchmarks.map(row => row[metric]))]
]));
const data = {
  source: {
    season: snapshot.season, collectedAt: snapshot.collectedAt, sha256: digest,
    teams: snapshot.teams.length, uniqueAthletes: athletes.size,
    rosterRows: snapshot.teams.reduce((sum, team) => sum + team.players.length, 0),
    standingsUrl: snapshot.standingsUrl, rosterUrl: snapshot.rosterUrl,
    firstTop100: NAME_FREQUENCIES.givenNameSource, lastTop100: NAME_FREQUENCIES.surnameSource,
  },
  benchmarks: { rosterSize, samplesPerTeam, samples: allSamples.length, medians: medianMetrics(allSamples), teamMedianRange: teamRange },
  top100, national: { first: counts(national.first), last: counts(national.last) }, regions: regionCounts,
};
fs.writeFileSync(outputPath, '{\n' + Object.entries(data).map(([key, value]) =>
  '  ' + JSON.stringify(key) + ': ' + JSON.stringify(value)).join(',\n') + '\n}\n');
console.log(JSON.stringify({ source: data.source, benchmarks: data.benchmarks }, null, 2));
