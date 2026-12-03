// EXAMPLE SAVES are copied before any tool can write to a fixture path.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ToolWorkerClient } from '../src/main/services/toolWorkerClient.js';
import { saveFingerprint } from '../src/main/tools/jersey/planStore.js';

const schemas = path.resolve('resources/engine-data');
const schemaPath = path.join(schemas, 'C27_486_6.gz');
const example = name => path.resolve('../EXAMPLE SAVES VANILLA GAME', name);
const preseason = example('DYNASTY-LSUTESTSAVEPRESZN');
const weekZero = example('DYNASTY-LSUTESTSAVEWEEK0');

function fixture(t, name) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cfb-focused-worker-'));
  const savePath = path.join(directory, name);
  fs.copyFileSync(preseason, savePath, fs.constants.COPYFILE_EXCL);
  const client = new ToolWorkerClient({
    memoryFile: path.join(directory, 'memory.json'),
    reportsDirectory: path.join(directory, 'reports'),
    reviewsDirectory: path.join(directory, 'reviews'),
  });
  t.after(async () => {
    await client.close();
    assert.equal(path.dirname(directory), path.resolve(os.tmpdir()));
    assert.match(path.basename(directory), /^cfb-focused-worker-/);
    fs.rmSync(directory, { recursive: true, force: true });
  });
  return {client, savePath};
}

const mapperQuery = (client, savePath, prepared) => client.request('mapperTargets', {
  savePath, sessionId:prepared.targetSessionId, fingerprint:prepared.fingerprint, checkOnly: true,
});

test('Mapper keeps its detached target session across other prepares and changes it when installed sources change', {
  timeout: 60000,
  skip: !fs.existsSync(preseason),
}, async t => {
  const {client, savePath} = fixture(t, 'DYNASTY-MAPPER-CACHE');
  const toolId = 'equipment-mapper';
  const payload = {savePath, schemaPath, toolId, options:{mods:{confirmed:true}}};
  const first = await client.request('prepare', payload);
  const itemId = 'catalog:LeftHandWear:GearHand_glove_NikeVaporJet5_Black';
  assert.equal(first.items.find(item => item.id === itemId).name, 'Nike Vapor Jet 5 Glove Black');
  assert.deepEqual(await mapperQuery(client, savePath, first), {current:true});
  first.players.length = 0;

  await client.request('prepare', {...payload, toolId:'team-boost', options:{}});
  const second = await client.request('prepare', payload);
  assert.equal(second.targetSessionId, first.targetSessionId);
  assert.equal(second.preparedSaveFingerprint, first.fingerprint);
  assert.ok(second.players.length > 10000);

  const changed = await client.request('prepare', {...payload, options:{mods:{confirmed:true, unlocked:true}}});
  assert.notEqual(changed.targetSessionId, second.targetSessionId);
  assert.equal(changed.fingerprint, second.fingerprint);
  assert.equal(changed.items.find(item => item.id === itemId).name, 'Nike Vapor Jet 9 Glove Black');
  assert.deepEqual(await mapperQuery(client, savePath, second), {current:false});
  assert.deepEqual(await mapperQuery(client, savePath, changed), {current:true});
  assert.equal(saveFingerprint(savePath), saveFingerprint(preseason));
});

test('preparation and Preview require a refreshed fingerprint after an equal-size, equal-timestamp replacement', {
  timeout: 60000,
  skip: ![preseason, weekZero].every(file => fs.existsSync(file)),
}, async t => {
  const {client, savePath} = fixture(t, 'DYNASTY-REPLACED');
  const preparePayload = {savePath, schemaPath, toolId:'equipment-patcher'};
  const initial = await client.request('prepare', preparePayload);
  const fixedTimestamp = Math.floor(Date.now() / 1000) - 120;
  fs.utimesSync(savePath, fixedTimestamp, fixedTimestamp);
  const before = fs.statSync(savePath);
  fs.copyFileSync(weekZero, savePath);
  fs.utimesSync(savePath, fixedTimestamp, fixedTimestamp);
  const after = fs.statSync(savePath);
  assert.equal(after.mtimeMs, before.mtimeMs);
  assert.equal(after.size, before.size);
  const replaced = saveFingerprint(savePath);
  assert.notEqual(replaced, initial.preparedSaveFingerprint);

  const stale = {...preparePayload, expectedSaveFingerprint:initial.preparedSaveFingerprint};
  await assert.rejects(client.request('prepare', stale), /Refresh the save before previewing/);
  const preview = options => client.request('run', {
    ...options, mode:'preview', options:{pantsFix:true, includedTeams:['LSU']}, audit:{runId:randomUUID()},
  });
  await assert.rejects(preview(stale), /Refresh the save before previewing/);

  const refreshed = await client.request('prepare', {...preparePayload, expectedSaveFingerprint:replaced});
  assert.equal(refreshed.preparedSaveFingerprint, replaced);
  assert.equal((await preview({...preparePayload, expectedSaveFingerprint:replaced})).result.mode, 'preview');
  assert.equal(saveFingerprint(savePath), replaced);
});

test('first tool preparation shares its parsed save with Home and save switching drops old Mapper targets', {
  timeout: 60000,
  skip: ![preseason, weekZero].every(file => fs.existsSync(file)),
}, async t => {
  const {client, savePath} = fixture(t, 'DYNASTY-FIRST');
  const secondPath=path.join(path.dirname(savePath),'DYNASTY-SECOND');
  fs.copyFileSync(weekZero,secondPath);
  const progress=[];
  const first=await client.request('prepare',{savePath,schemaPath,toolId:'equipment-patcher'},update=>progress.push(update));
  assert.equal(progress.filter(update=>update.message==='Reading save data…').length,1);
  assert.ok(!progress.some(update=>update.message==='Reading dynasty information…'),'Home uses the tool parse');
  const beforeSwitch=await client.request('prepare',{savePath,schemaPath,toolId:'equipment-mapper',options:{mods:{confirmed:true}}});
  assert.equal(beforeSwitch.fingerprint,first.preparedSaveFingerprint);
  assert.deepEqual(await mapperQuery(client,savePath,beforeSwitch),{current:true});

  const selected=await client.request('snapshot',{savePath:secondPath,schemaDirectory:schemas,activate:true});
  assert.equal(selected.fingerprint,saveFingerprint(weekZero));
  assert.notEqual(selected.fingerprint,first.preparedSaveFingerprint);
  assert.deepEqual(await mapperQuery(client,savePath,beforeSwitch),{current:false});
  const newProgress=[];
  const next=await client.request('prepare',{savePath:secondPath,schemaPath,toolId:'equipment-patcher',expectedSaveFingerprint:selected.fingerprint},update=>newProgress.push(update));
  assert.equal(next.preparedSaveFingerprint,selected.fingerprint);
  assert.ok(!newProgress.some(update=>update.message==='Reading save data…'),'Selected save primes the tool parse');
  assert.equal(saveFingerprint(savePath),saveFingerprint(preseason));
  assert.equal(saveFingerprint(secondPath),saveFingerprint(weekZero));
});
