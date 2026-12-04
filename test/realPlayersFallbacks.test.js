import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runRealPlayers } from '../src/main/tools/realPlayers/runner.js';
import { loadEquipmentTables, buildRosterTeamNames } from '../src/main/tools/equipment/shared.js';
import { saveFingerprint } from '../src/main/tools/jersey/planStore.js';
import { originalEaIdentity } from '../src/main/services/originalEaPlayers.js';

const fixture = process.env.TOOLKIT_REAL_PLAYERS_BASICSTART;
const schemaPath = path.resolve('resources/engine-data/C27_486_6.gz');

test('Real Players replaces a fictional reserve across positions and separately confirms lower-rated real replacements',
  { skip: !fixture || !fs.existsSync(fixture), timeout:180000 }, async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(),'toolkit-real-players-fallbacks-'));
    t.after(() => fs.rmSync(directory,{recursive:true,force:true}));
    const savePath = path.join(directory,'DYNASTY-REAL-PLAYERS-FALLBACKS');
    const beforeHash = saveFingerprint(fixture);
    fs.copyFileSync(fixture,savePath);
    let report;
    const context = {savePath,schemaPath,reports:{create: next => { report = next; return null; }}};
    const loaded = await loadEquipmentTables(savePath,schemaPath,false);
    const roster = buildRosterTeamNames(loaded.players,loaded.teams,loaded.rosters);
    const teamDepth = loaded.teams.records.filter(row => !row.isEmpty).map(row => row.DepthChart);
    const depths = loaded.franchise.tables.filter(table => table.name === 'DepthChart' || table.name === 'Player[]')
      .map(table => [table.header.tableId,Buffer.from(table.data)]);
    const current = await runRealPlayers({...context,mode:'preview',options:{importExistingRatings:true}});
    assert.equal(saveFingerprint(savePath),beforeHash);
    const proposals = current.details.changes;
    const castellanos = proposals.find(row => row.player === 'Thomas Castellanos');
    const daley = proposals.find(row => row.player === 'Stephen Daley');
    assert.equal(castellanos.team,'Texas Tech');
    assert.equal(castellanos.position,'QB');
    assert.equal(castellanos.replaces,'Remato Williams');
    assert.equal(castellanos.outgoingPosition,'WR');
    assert.equal(castellanos.replacementKind,'out-of-position');
    assert.equal(castellanos.recommended,true);
    assert.equal(daley.team,'Indiana');
    assert.equal(daley.replaces,'Tyrone Burrus Jr.');
    assert.equal(daley.outgoingPosition,daley.position);
    assert.equal(daley.replacementKind,'real-player');
    assert.equal(daley.recommended,false);
    assert.ok(proposals.filter(row => row.replacementKind === 'real-player').every(row => row.overall > row.outgoingOverall && row.position === row.outgoingPosition));
    const ids = [castellanos.id, daley.id];
    const options = {planId:current.planId,selectedIds:ids,confirmedReplacementIds:ids};
    await assert.rejects(runRealPlayers({...context,mode:'apply',options}),/Explicitly confirm every real player/);
    assert.equal(saveFingerprint(savePath),beforeHash);
    assert.equal(fs.readdirSync(directory).length,1);
    const applied = await runRealPlayers({...context,mode:'apply',options:{...options,confirmedRealReplacementIds:[daley.id]}});
    assert.equal(saveFingerprint(applied.backupPath),beforeHash);
    assert.equal(saveFingerprint(fixture),beforeHash);
    assert.equal(applied.summary.find(row=>row.label==='Real players replaced').value,1);
    assert.deepEqual(report.headings.slice(-3),['ReplacementKind','OutgoingPosition','OutgoingOverall']);
    assert.deepEqual(report.rows.map(row=>row.at(-3)),['out-of-position','real-player']);
    const after = await loadEquipmentTables(savePath,schemaPath,false);
    assert.deepEqual(buildRosterTeamNames(after.players,after.teams,after.rosters),roster);
    assert.deepEqual(after.teams.records.filter(row=>!row.isEmpty).map(row=>row.DepthChart),teamDepth);
    for (const [id, bytes] of depths) assert.deepEqual(after.franchise.tables.find(table=>table.header.tableId===id).data,bytes);
    for (const row of [castellanos,daley]) {
      const player = after.players.records[Number(row.slot)];
      assert.equal(`${player.FirstName} ${player.LastName}`,row.player);
      assert.equal(player.OverallRating,row.overall);
      assert.equal(originalEaIdentity(player).status,'imported');
    }
    assert.equal(after.players.records[Number(castellanos.slot)].Position,'QB');
    const lane = after.players.records.find(row=>!row.isEmpty&&row.FirstName==='Lane'&&row.LastName==='Baker');
    assert.equal(lane.Position,'ROLB');
    const second = await runRealPlayers({...context,mode:'preview',options:{}});
    assert.equal(second.details.changes.some(row=>ids.includes(row.id)),false);
  });
