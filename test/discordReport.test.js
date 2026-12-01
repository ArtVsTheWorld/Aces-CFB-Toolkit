import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'csv-parse/sync';
import unzipper from 'unzipper';
import { DISCORD_REPORT_LIMIT, exportDiscordReport } from '../src/main/services/discordReport.js';
import { omitLocalReportPaths } from '../src/main/services/discordReportPrivacy.js';
import { writeCsv } from '../src/main/services/files.js';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cfb-discord-report-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const reports = path.join(root, 'reports');
  const destination = path.join(root, 'export');
  await Promise.all([fs.mkdir(reports), fs.mkdir(destination)]);
  return { root, reports, destination, report: path.join(reports, 'complete-report.csv') };
}

async function readArchive(destination, { name, bytes }, entryName = 'complete-report.csv') {
  const file = path.join(destination, name);
  assert.equal((await fs.stat(file)).size, bytes);
  const zip = await unzipper.Open.file(file);
  assert.equal(zip.files.length, 1);
  assert.equal(zip.files[0].path, entryName);
  const content = (await zip.files[0].buffer()).toString('utf8');
  return parse(content, { relax_column_count: true });
}

test('Discord export preserves every report column and replaces local paths in CSV and audit JSON', async t => {
  const { reports, destination, report } = await fixture(t);
  const headings = ['Row', 'Player', 'Note', 'AuditSavePath', 'AuditInputOptionsJSON', 'RawRating'];
  const save = String.raw`C:\Users\Private Name\Documents\CFB\CAREER-DYNASTY`;
  const backup = String.raw`\\internal-server\private-share\CFB\Backup`;
  const map = '/Users/private/data/maps/game map.txt';
  const options = '{"seed":9007199254740993, "allow":false, "retries":0, "options":' + JSON.stringify({
    donor: [backup, '/var/tmp/tool/donor'],
    mapPath: map,
    modelPath: 'game data/model.json',
    reference: 'https://example.test/game/data',
    label: 'Fit / style'
  }) + '}';
  const expectedNote = 'First line, with "quotes"\r\nhttps://example.test/report and "' + '[local path removed]' + '".';
  const rows = [
    ['0', 'Émilie, Jr.', 'First line, with "quotes"\r\nhttps://example.test/report and "' + backup + '".', save, options, '99'],
    ['1', 'Roman', 'No change', 'file:///home/private/backup-game', '', '0'],
    ['2', 'Jo', 'Navy / Away', 'D:/Private/saves/save-file', '', 'false', 'Legacy extra column']
  ];
  writeCsv(report, headings, rows);
  const original = await fs.readFile(report);
  await fs.writeFile(report + '.meta.json', JSON.stringify({ save, backup }));
  const result = await exportDiscordReport(report, reports, destination);
  assert.equal(DISCORD_REPORT_LIMIT, 95_000_000);
  assert.deepEqual(result.files.map(file => file.name), ['complete-report-discord.zip']);
  assert.deepEqual(await fs.readdir(destination), ['complete-report-discord.zip']);
  assert.deepEqual(await fs.readFile(report), original);
  const [header, first, second, third] = await readArchive(destination, result.files[0]);
  assert.deepEqual(header, headings);
  assert.deepEqual(first.slice(0, 4), ['0', 'Émilie, Jr.', expectedNote, '[local path removed]']);
  assert.match(first[4], /"seed":9007199254740993, "allow":false, "retries":0/);
  assert.deepEqual(JSON.parse(first[4]).options, {
    donor: ['[local path removed]', '[local path removed]'],
    mapPath: '[local path removed]',
    modelPath: '[local path removed]',
    reference: 'https://example.test/game/data',
    label: 'Fit / style'
  });
  assert.equal(first[5], '99');
  assert.deepEqual(second, ['1', 'Roman', 'No change', '[local path removed]', '', '0']);
  assert.deepEqual(third, ['2', 'Jo', 'Navy / Away', '[local path removed]', '', 'false', 'Legacy extra column']);
});

test('privacy filtering retains URLs and surrounding text, and redacts other rooted file forms', () => {
  assert.equal(omitLocalReportPaths('https://example.test/a and /srv/tool/save.csv afterwards'), 'https://example.test/a and [local path removed] afterwards');
  assert.equal(omitLocalReportPaths('See FTP://example.test/home/file.txt'), 'See FTP://example.test/home/file.txt');
  assert.equal(omitLocalReportPaths('Keep 2 / 3 and team/schedule characters'), 'Keep 2 / 3 and team/schedule characters');
  const encoded = 'JVkGZ+/r4+AVi/+z'.repeat(100) + 'Q=';
  assert.equal(omitLocalReportPaths(encoded), encoded);
  assert.equal(omitLocalReportPaths('Model=' + '/srv/local/setting.json'), 'Model=[local path removed]');
  assert.equal(omitLocalReportPaths('C:game.csv'), '[local path removed]');
  assert.equal(omitLocalReportPaths('~/private backup'), '[local path removed]');
  assert.equal(omitLocalReportPaths('./backup/file.csv'), '[local path removed]');
  assert.equal(omitLocalReportPaths('//server/private/file.csv'), '[local path removed]');
  assert.equal(omitLocalReportPaths('file:backup.csv'), '[local path removed]');
  assert.equal(omitLocalReportPaths(String.raw`\\?\C:\private\save`), '[local path removed]');
  assert.equal(omitLocalReportPaths(String.raw`Read "D:\user\O'Neil\save file" for context`), 'Read "[local path removed]" for context');
  const mapped = JSON.stringify({ '/home/private/one': 1, '/home/private/two': 2, unchanged: 'Alpha/Beta' });
  const redacted = JSON.parse(omitLocalReportPaths(mapped));
  assert.deepEqual(Object.values(redacted), [1, 2, 'Alpha/Beta']);
  assert.equal(JSON.stringify(redacted).includes('/home/private'), false);
});

test('a CSV larger than the attachment limit can fit in one compressed archive', async t => {
  const { reports, destination, report } = await fixture(t);
  const headings = ['Row', 'Note'];
  const rows = Array.from({ length: 20 }, (_, i) => [String(i), 'repeated content\r\n'.repeat(50)]);
  writeCsv(report, headings, rows);
  const limit = 750;
  assert.ok((await fs.stat(report)).size > limit);
  const { files } = await exportDiscordReport(report, reports, destination, { limit });
  assert.equal(files.length, 1);
  assert.ok(files[0].bytes < limit);
  assert.deepEqual(await readArchive(destination, files[0]), [headings, ...rows]);
});

test('parts repeat the header, preserve quoted newlines, and fit the measured ZIP limit', async t => {
  const { reports, destination, report } = await fixture(t);
  const headings = ['Row', 'Note'];
  const rows = Array.from({ length: 30 }, (_, i) => [String(i), 'Line one, with "quotes"\r\n' + createHash('sha512').update(String(i)).digest('hex')]);
  writeCsv(report, headings, rows);
  const limit = 870;
  const existing = path.join(destination, 'complete-report-discord-part-002.zip');
  await fs.writeFile(existing, 'existing archive');
  const { files } = await exportDiscordReport(report, reports, destination, { limit });
  assert.ok(files.length > 1);
  assert.equal(await fs.readFile(existing, 'utf8'), 'existing archive');
  assert.deepEqual((await fs.readdir(destination)).sort(), [path.basename(existing), ...files.map(file => file.name)].sort());
  const exported = [];
  for (const [index, file] of files.entries()) {
    const suffix = '-part-' + String(index + 1).padStart(3, '0');
    assert.equal(file.name, 'complete-report-discord-2' + suffix + '.zip');
    assert.ok(file.bytes < limit);
    const [header, ...data] = await readArchive(destination, file, 'complete-report' + suffix + '.csv');
    assert.deepEqual(header, headings);
    assert.ok(data.length > 0);
    exported.push(...data);
  }
  assert.deepEqual(exported, rows);
});

test('a report with a single oversized logical row fails without leaving incomplete archives', async t => {
  const { reports, destination, report } = await fixture(t);
  const entropy = Array.from({ length: 200 }, (_, index) => createHash('sha512').update(String(index)).digest('hex')).join('');
  writeCsv(report, ['Row', 'Note'], [['1', 'Small'], ['2', entropy]]);
  await assert.rejects(exportDiscordReport(report, reports, destination, { limit: 500 }), /CSV row and its header/);
  assert.deepEqual(await fs.readdir(destination), []);
});

test('an empty or malformed CSV produces no archive and a header-only CSV remains exportable', async t => {
  const { reports, destination, report } = await fixture(t);
  await fs.writeFile(report, '');
  await assert.rejects(exportDiscordReport(report, reports, destination), /CSV header/);
  await fs.writeFile(report, 'Row,Name\r\n1,"Incomplete');
  await assert.rejects(exportDiscordReport(report, reports, destination), /invalid CSV/);
  assert.deepEqual(await fs.readdir(destination), []);
  await fs.writeFile(report, '\ufeffRow,Name\n');
  const { files } = await exportDiscordReport(report, reports, destination);
  assert.deepEqual(await readArchive(destination, files[0]), [['Row', 'Name']]);
});

test('Discord export rejects reports outside the reports folder, including through a junction', async t => {
  const { root, reports, destination, report } = await fixture(t);
  const outside = path.join(root, 'outside');
  const externalCsv = path.join(outside, 'private.csv');
  await fs.mkdir(outside);
  await fs.writeFile(externalCsv, 'Private\r\nValue\r\n');
  await fs.symlink(outside, path.join(reports, 'junction'), 'junction');
  await assert.rejects(exportDiscordReport(externalCsv, reports, destination), /outside the Toolkit reports folder/);
  await assert.rejects(exportDiscordReport(path.join(reports, 'junction', 'private.csv'), reports, destination), /outside the Toolkit reports folder/);
  writeCsv(report, ['Row'], [['1']]);
  await assert.rejects(exportDiscordReport(report, reports, externalCsv), /Choose a folder/);
  assert.deepEqual(await fs.readdir(destination), []);
});
