import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { prepareForceWin, runForceWin, TABLE_UIDS } from "../src/main/tools/forceWin/runner.js";
import { openCfb27Save, readTables } from "../src/main/services/save.js";
import { ReportService } from "../src/main/services/reports.js";
import { writeFixedSaveCandidate } from "../src/main/services/saveContainer.js";
import { WEEK_ZERO_RESET_FIELDS } from "../src/main/tools/forceWin/core/weekZero.js";

const source = path.resolve(process.env.CFB_FORCE_WIN_WEEK_ZERO_FIXTURE ?? "../EXAMPLE SAVES VANILLA GAME/DYNASTY-LSUTESTSAVEWEEK0");
const schemaPath = path.resolve("resources/engine-data/C27_486_6.gz");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const fileHash = file => hash(fs.readFileSync(file));

async function openSchedule(savePath) {
  const loaded = await openCfb27Save(savePath, schemaPath);
  const { schedule } = await readTables(loaded.franchise, { schedule: TABLE_UIDS.seasonGame });
  return { ...loaded, schedule };
}
function snapshot({ franchise, schedule }) {
  return {
    rows: schedule.records.map(record => record.isEmpty ? null :
      Object.fromEntries(Object.keys(record.fields).map(field => [field, record[field]]))),
    protectedTables: franchise.tables.filter(table => table.header.tableId !== schedule.header.tableId)
      .map(table => [table.header.tableId, hash(table.data)])
  };
}
test("Week 0 Preview and Apply reopen the copied native save and write only reviewed fields", {
  skip: !fs.existsSync(source) && "A native Week 0 sample is required"
}, async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "toolkit-week-zero-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const sourceHash = fileHash(source);
  const savePath = path.join(directory, "DYNASTY-WEEK0-WRITE-TEST");
  fs.copyFileSync(source, savePath);
  const context = { savePath, schemaPath, reports: new ReportService(path.join(directory, "reports")) };
  const prepared = await prepareForceWin(context);
  assert.equal(prepared.currentWeek, 0);
  assert.equal(prepared.weekZeroAvailable, true);

  const loaded = await openSchedule(savePath);
  const originals = snapshot(loaded);
  const scriptedWeekZeroRows = [5, 6, 8];
  for (const row of scriptedWeekZeroRows) {
    assert.equal(originals.rows[row].SeasonWeek, 0);
    assert.equal(originals.rows[row].IsSimmed, true);
  }
  // Exercise native serialization for the other row states on a disposable variant.
  loaded.schedule.records[5].NumberTimesPlayed = 1;
  Object.assign(loaded.schedule.records[6], WEEK_ZERO_RESET_FIELDS);
  loaded.schedule.records[8].ForceWin = "Away";
  await writeFixedSaveCandidate(loaded.franchise, savePath);
  const initial = fileHash(savePath);
  const before = snapshot(await openSchedule(savePath));
  const options = { scope: "week", week: 0, seed: "isolated-week-zero-test", modelProfile: "balanced",
    involvement: "maximum", forceAllFcs: true, skippedTeamIds: prepared.userControlledTeamIds };
  const preview = await runForceWin({ ...context, mode: "preview", options });
  assert.equal(fileHash(savePath), initial);
  assert.ok(!preview.backupPath);
  const rows = preview.details.changes;
  const staged = rows.find(row => row.row === 7);
  const unplayed = rows.find(row => row.row === 6);
  assert.ok(staged.affected && staged.resetWeekZero);
  assert.equal(staged.proposedForceWin, "Home");
  assert.ok(unplayed.affected && unplayed.resetWeekZero === false);
  assert.match(rows.find(row => row.row === 5).reason, /played/);
  assert.match(rows.find(row => row.row === 8).reason, /Already forced/);
  const keep = [staged, unplayed];
  const leaveUnchangedRows = rows.filter(row => row.affected && !keep.includes(row)).map(row => row.row);
  const applied = await runForceWin({ ...context, mode: "apply", options: { planId: preview.planId, leaveUnchangedRows } });
  assert.equal(applied.status, "completed");
  assert.equal(fileHash(applied.backupPath), initial);
  assert.equal(fs.statSync(savePath).size, fs.statSync(source).size);
  const after = snapshot(await openSchedule(savePath));
  assert.deepEqual(after.protectedTables, before.protectedTables);
  assert.deepEqual(after.rows, before.rows.map((row, index) => {
    const change = keep.find(item => item.row === index);
    return change ? { ...row, ...(change.resetWeekZero ? WEEK_ZERO_RESET_FIELDS : {}), ForceWin: change.proposedForceWin } : row;
  }));
  assert.equal(fileHash(source), sourceHash);
  assert.match(fs.readFileSync(preview.reportPath, "utf8"), /Reset \+ Force Win/);
  assert.match(fs.readFileSync(applied.reportPath, "utf8"), /Left unchanged by user/);

  const fresh = await runForceWin({ ...context, mode: "preview", options });
  assert.match(fresh.details.changes.find(row => row.row === 7).reason, /Already forced/);
  const bytes = fs.readFileSync(savePath);
  bytes[bytes.length - 1] ^= 1;
  fs.writeFileSync(savePath, bytes);
  const changed = fileHash(savePath);
  await assert.rejects(runForceWin({ ...context, mode: "apply", options: { planId: fresh.planId } }), /changed after Preview/);
  assert.equal(fileHash(savePath), changed);
  assert.equal(fs.readdirSync(path.dirname(applied.backupPath)).length, 1);
});
