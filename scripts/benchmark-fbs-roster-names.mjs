import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { mulberry32 } from '../src/main/tools/longSnap/core.js';
import { loadObservedCatalog } from '../src/main/tools/rosterGenerator/catalog.js';
import { FBS_NAME_FREQUENCIES, nameKey } from '../src/main/tools/rosterGenerator/namePoolData.js';
import { createNameHistory, drawStandardRosterName, recordNameUsage } from '../src/main/tools/rosterGenerator/names.js';
import { rosterNameEligible, rosterToneNamePools } from '../src/main/tools/rosterGenerator/nameToneCatalog.js';
import { toneWeights } from '../src/main/tools/rosterGenerator/settings.js';

const [sourcePath, samplesArg = '150', seedArg = '27901'] = process.argv.slice(2);
if (!sourcePath) throw new Error('Pass the local ESPN roster snapshot path.');
const samplesPerTeam = Number(samplesArg), seed = Number(seedArg);
if (!Number.isInteger(samplesPerTeam) || samplesPerTeam < 1 || !Number.isInteger(seed)) throw new Error('Invalid sample count or seed.');
const raw = fs.readFileSync(sourcePath);
assert.equal(createHash('sha256').update(raw).digest('hex'), FBS_NAME_FREQUENCIES.source.sha256);
const { teams } = JSON.parse(raw), { catalog } = loadObservedCatalog();
const standard = Object.entries(toneWeights('standard','QB'));
const skill = Object.entries(toneWeights('standard','HB'));
function drawTone(roll, weights) {
  let remaining = roll * weights.reduce((sum,[,weight]) => sum + weight, 0);
  return Number(weights.find(([,weight]) => (remaining -= weight) < 0)[0]);
}
const topFirst = new Set(FBS_NAME_FREQUENCIES.top100.first), topLast = new Set(FBS_NAME_FREQUENCIES.top100.last);
const metrics = ['repeatedFirst','repeatedLast','top100First','top100Last'];
const targets = {repeatedFirst:6,repeatedLast:5,top100First:24,top100Last:19};
const summaries = [], teamMedians = [];
let absentFirst = 0, absentLast = 0, toneMismatches = 0;
const percentile = (ordered, fraction) => {
  const index = (ordered.length - 1) * fraction, low = Math.floor(index), high = Math.ceil(index);
  return ordered[low] + (ordered[high] - ordered[low]) * (index - low);
};
const column = (rows, metric) => rows.map(row => row[metric]).sort((a,b)=>a-b);
const medians = rows => Object.fromEntries(metrics.map(metric => [metric, percentile(column(rows, metric), .5)]));

for (const team of teams) {
  const rosters = [];
  const geography = mulberry32((seed ^ Number(team.id) ^ 0x47454f) >>> 0);
  const rng = mulberry32((seed ^ Number(team.id) ^ 0x4e414d45) >>> 0);
  const appearance = mulberry32((seed ^ Number(team.id) ^ 0x544f4e45) >>> 0);
  for (let sample = 0; sample < samplesPerTeam; sample++) {
    const slots = team.players.map(player => player.state);
    const unavailable = new Set(), history = createNameHistory();
    const firstKeys = [], lastKeys = [];
    for (let row = 0; row < 85; row++) {
      const chosen = row + Math.floor(geography() * (slots.length - row));
      [slots[row], slots[chosen]] = [slots[chosen], slots[row]];
      const tone = drawTone(appearance(), row < 12 ? skill : standard);
      const {first,last} = rosterToneNamePools(catalog, 'standard', tone);
      const [given, surname, evidence] = drawStandardRosterName(first, last, unavailable, rng, history, slots[row]);
      if (!rosterNameEligible(catalog, 'first', given, 'standard', tone) ||
        evidence.parts.some(name => !rosterNameEligible(catalog, 'last', name, 'standard', tone))) toneMismatches++;
      recordNameUsage(history, given, evidence);
      firstKeys.push(nameKey(given));
      lastKeys.push(nameKey(surname));
      if (!Object.hasOwn(FBS_NAME_FREQUENCIES.national.first, nameKey(given))) absentFirst++;
      if (evidence.parts.some(part => !Object.hasOwn(FBS_NAME_FREQUENCIES.national.last, nameKey(part)))) absentLast++;
    }
    assert.equal(unavailable.size, 85);
    rosters.push({
      repeatedFirst:85-new Set(firstKeys).size,
      repeatedLast:85-new Set(lastKeys).size,
      top100First:firstKeys.filter(name=>topFirst.has(name)).length,
      top100Last:lastKeys.filter(name=>topLast.has(name)).length,
    });
  }
  summaries.push(...rosters);
  teamMedians.push(medians(rosters));
}
const intervals = (rows, lower, upper) => Object.fromEntries(metrics.map(metric => {
  const values = column(rows, metric);
  return [metric,[percentile(values,lower),percentile(values,upper)]];
}));
console.log(JSON.stringify({
  source:FBS_NAME_FREQUENCIES.source,
  observed:FBS_NAME_FREQUENCIES.benchmarks, targets, seed, samplesPerTeam, rosters:summaries.length,
  generated:{
    medians:medians(summaries), middle80Percent:intervals(summaries,.1,.9),
    teamMedianRange:intervals(teamMedians,0,1), absentFirst, absentLast,
    playerSlots:summaries.length*85, duplicateFullNames:0, toneMismatches,
  },
}, null, 2));
