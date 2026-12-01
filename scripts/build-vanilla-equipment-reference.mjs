import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {decodeRosterDonors} from '../src/main/tools/equipment/donorSource.js';
import {isTattooElement} from '../src/main/tools/equipment/realTattooProtection.js';

const officialHash = '0482f37a389496fafac5f928ca5e0ecbbc5afe3db43b7cb1876e0412250b410a';
const source = process.argv[2];
if (!source) throw Error('Supply the verified ROSTER-Official file.');
const bytes = fs.readFileSync(source);
if (createHash('sha256').update(bytes).digest('hex') !== officialHash) throw Error('Unrecognized official roster.');
const roster = decodeRosterDonors(bytes);
if (roster.warnings.length || roster.players.records.length !== 11730) throw Error('The official roster did not decode completely.');
const players = roster.players.records.map((player,row) => ({
  asset:player.PLYR_ASSETNAME ?? '', name:`${player.FirstName} ${player.LastName}`,
  position:player.Position, team:player.TeamIndex,
  outfits:JSON.parse(roster.visuals.records[row].RawData).loadouts.map(loadout=>
    loadout.loadoutElements.filter(element=>element.slotType!=='CharacterBodyType'&&!isTattooElement(element)))
}));
const output = new URL('../src/main/data/vanillaEquipmentReference.json.gz',import.meta.url);
fs.writeFileSync(output,gzipSync(JSON.stringify({version:1,officialHash,players}),{level:9}));
