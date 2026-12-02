import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { projectRealPlayersDonor } from '../src/main/tools/realPlayers/runner.js';

const [donor, schema] = process.argv.slice(2);
if (!donor || !schema) throw Error('Pass the Crew dynasty file and the Toolkit schema path.');
const snapshot = await projectRealPlayersDonor(path.resolve(donor), path.resolve(schema));
const output = fileURLToPath(new URL('../src/main/data/crew-real-players.json.gz', import.meta.url));
fs.writeFileSync(output, gzipSync(JSON.stringify(snapshot), {level: 9}));
console.log(JSON.stringify({sourceSha256:snapshot.sourceSha256, teams:snapshot.teams.length, players:snapshot.playerCount, bytes:fs.statSync(output).size}));
