import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parse } from 'csv-parse';
import yazl from 'yazl';
import { csvCell } from './files.js';
import { omitLocalReportPaths } from './discordReportPrivacy.js';
import { validateReportLocation } from './reportLocations.js';

export const DISCORD_REPORT_LIMIT = 95_000_000;
const MAX_RECORD_SIZE = 128 * 1024 * 1024;

async function* readCsv(file) {
  const parser = parse({
    bom: true,
    record_delimiter: ['\r\n', '\n', '\r'],
    relax_column_count: true,
    max_record_size: MAX_RECORD_SIZE
  });
  const completion = pipeline(fs.createReadStream(file), parser);
  completion.catch(() => {});
  try {
    yield* parser;
    await completion;
  } catch (error) {
    if (error.code === 'CSV_MAX_RECORD_SIZE') throw new Error('This report has a CSV row that is too large to process.');
    if (error.code?.startsWith('CSV_')) throw new Error('This report contains invalid CSV and could not be exported.');
    throw error;
  } finally {
    parser.destroy();
    await completion.catch(() => {});
  }
}

const encodeRow = row => Buffer.from(row.map(csvCell).join(',') + '\r\n');
const partSuffix = index => '-part-' + String(index).padStart(3, '0');

async function* shareableRows(report) {
  let headings;
  for await (const row of readCsv(report)) {
    if (!headings) {
      headings = row;
      yield encodeRow(headings);
    } else {
      yield encodeRow(row.map((value, index) => omitLocalReportPaths(value, headings[index])));
    }
  }
  if (!headings) throw new Error('This report does not have a CSV header.');
}

const writeRows = (rows, file) => pipeline(Readable.from(rows, { objectMode: false }), fs.createWriteStream(file));

async function zipReport(csv, name, target, compress = true) {
  const zip = new yazl.ZipFile();
  const source = fs.createReadStream(csv);
  zip.on('error', error => zip.outputStream.destroy(error));
  const writing = pipeline(zip.outputStream, fs.createWriteStream(target));
  try {
    zip.addReadStream(source, name, { compress, forceDosTimestamp: true });
    zip.end();
    await writing;
    return (await fs.promises.stat(target)).size;
  } catch (error) {
    zip.outputStream.destroy(error);
    await writing.catch(() => {});
    throw error;
  } finally {
    source.destroy();
  }
}

async function splitReport(csv, stem, temporary, limit) {
  const records = readCsv(csv);
  let record = await records.next();
  const headings = encodeRow(record.value);
  const partCsv = path.join(temporary, 'part.csv');
  // ZIP headers are small. Leave enough room to use STORE if DEFLATE makes a
  // part larger, then verify the actual archive size either way.
  const rowBudget = limit - 256 - 2 * Buffer.byteLength(stem + partSuffix(1) + '.csv');
  const archives = [];
  try {
    record = await records.next();
    while (!record.done) {
      const suffix = partSuffix(archives.length + 1);
      const name = stem + suffix + '.csv';
      const part = path.join(temporary, 'report' + suffix + '.zip');
      async function* partRows() {
        let size = headings.length;
        yield headings;
        do {
          const row = encodeRow(record.value);
          if (size > headings.length && size + row.length >= rowBudget) break;
          yield row;
          size += row.length;
          record = await records.next();
        } while (!record.done);
      }
      await writeRows(partRows(), partCsv);
      let bytes = await zipReport(partCsv, name, part);
      if (bytes >= limit) bytes = await zipReport(partCsv, name, part, false);
      if (bytes >= limit) throw new Error('A CSV row and its header are too large to fit in a Discord ZIP.');
      archives.push({ path: part, bytes });
    }
  } finally {
    await records.return();
  }
  if (!archives.length) throw new Error('The CSV header is too large to fit in a Discord ZIP.');
  return archives;
}

async function saveArchives(archives, directory, stem, limit) {
  const split = archives.length > 1;
  for (let version = 1; ; version++) {
    const base = stem + '-discord' + (version === 1 ? '' : '-' + version);
    const saved = [];
    try {
      for (const [index, archive] of archives.entries()) {
        const part = split ? partSuffix(index + 1) : '';
        const name = base + part + '.zip';
        const target = path.join(directory, name);
        await fs.promises.copyFile(archive.path, target, fs.constants.COPYFILE_EXCL);
        saved.push({ name, bytes: archive.bytes, path: target });
        const verified = await fs.promises.stat(target);
        if (!verified.isFile() || verified.size !== archive.bytes || verified.size >= limit) {
          throw new Error('The saved ZIP size could not be verified.');
        }
      }
      return { files: saved.map(({ name, bytes }) => ({ name, bytes })) };
    } catch (error) {
      await Promise.all(saved.map(file => fs.promises.unlink(file.path)));
      if (error.code !== 'EEXIST') throw error;
    }
  }
}

export async function exportDiscordReport(target, reportsDirectory, destination, { limit = DISCORD_REPORT_LIMIT } = {}) {
  const report = validateReportLocation(target, reportsDirectory);
  const directory = await fs.promises.realpath(destination);
  if (!(await fs.promises.stat(directory)).isDirectory()) throw new Error('Choose a folder for the Discord export.');
  const stem = path.parse(report).name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .slice(0, 120)
    .replace(/[. ]+$/, '') || 'report';
  const name = stem + '.csv';
  const temporary = await fs.promises.mkdtemp(path.join(directory, '.toolkit-discord-'));
  try {
    const csv = path.join(temporary, 'report.csv');
    const zip = path.join(temporary, 'report.zip');
    await writeRows(shareableRows(report), csv);
    let bytes = await zipReport(csv, name, zip);
    if (bytes >= limit && (await fs.promises.stat(csv)).size < limit) {
      bytes = await zipReport(csv, name, zip, false);
    }
    let archives = [{ path: zip, bytes }];
    if (bytes >= limit) {
      await fs.promises.unlink(zip);
      archives = await splitReport(csv, stem, temporary, limit);
    }
    return await saveArchives(archives, directory, stem, limit);
  } finally {
    await fs.promises.rm(temporary, { recursive: true, force: true });
  }
}
