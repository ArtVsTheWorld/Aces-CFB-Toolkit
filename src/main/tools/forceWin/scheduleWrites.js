import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { openCfb27Save, readTables } from "../../services/save.js";
import { writeFixedSaveCandidate } from "../../services/saveContainer.js";
import { toolProgress } from "../../services/toolProgress.js";
import { saveFingerprint } from "../jersey/planStore.js";
import { FORCE_WIN_SCHEMA } from "./core/schema.js";
import { WEEK_ZERO_RESET_FIELDS } from "./core/weekZero.js";

const { forceWin } = FORCE_WIN_SCHEMA.game;
const hash = data => createHash("sha256").update(data).digest("hex");

export function scheduleWriteFields(assignment) {
  return {
    ...(assignment.resetWeekZero ? WEEK_ZERO_RESET_FIELDS : {}),
    [forceWin]: assignment.newValue
  };
}

export async function writeScheduleCandidate(loaded, schemaPath, assignments, originalHash) {
  const { franchise, savePath, tables: { seasonGame } } = loaded;
  const tableId = seasonGame.header.tableId;
  const otherTables = new Map(franchise.tables.filter(table => table.header.tableId !== tableId)
    .map(table => [table.header.tableId, hash(table.data)]));
  const proposed = new Map(assignments.map(change => [change.row, scheduleWriteFields(change)]));
  const expected = seasonGame.records.map((record, row) => {
    const fields = proposed.get(row);
    return fields
      ? { values: { ...Object.fromEntries(Object.keys(record.fields).map(field => [field, record[field]])), ...fields } }
      : { bytes: hash(record.data), isEmpty: record.isEmpty };
  });

  const temporary = path.join(path.dirname(savePath), `.ace-force-win-${randomUUID()}.tmp`);
  try {
    for (const [row, fields] of proposed) {
      const record = seasonGame.records[row];
      // ForceWin is the last field, after the reviewed reset for staged results.
      for (const [field, value] of Object.entries(fields)) record[field] = value;
    }
    toolProgress(75, "Writing the schedule candidate…");
    await writeFixedSaveCandidate(franchise, temporary);
    toolProgress(85, "Verifying the saved schedule…");
    const reopened = await openCfb27Save(temporary, schemaPath);
    const { schedule } = await readTables(reopened.franchise, { schedule: seasonGame.header.uniqueId });
    if (schedule.records.length !== expected.length || reopened.franchise.tables.length !== franchise.tables.length) {
      throw new Error("The verified save layout was different. The original save was kept unchanged.");
    }
    for (const table of reopened.franchise.tables) {
      if (table.header.tableId !== tableId && otherTables.get(table.header.tableId) !== hash(table.data)) {
        throw new Error(`Unexpected change to ${table.name}. The original save was kept unchanged.`);
      }
    }
    for (const [row, snapshot] of expected.entries()) {
      const actual = schedule.records[row];
      if (snapshot.values) {
        for (const [field, value] of Object.entries(snapshot.values)) {
          if (!Object.is(actual?.[field], value)) {
            throw new Error(`Schedule record ${row} field ${field} did not match the approved preview. The original save was kept unchanged.`);
          }
        }
      } else if (!actual || actual.isEmpty !== snapshot.isEmpty || hash(actual.data) !== snapshot.bytes) {
        throw new Error(`Unreviewed schedule record ${row} changed. The original save was kept unchanged.`);
      }
    }
    if (saveFingerprint(savePath) !== originalHash) {
      throw new Error("The save changed after Preview. Run Preview again before Apply.");
    }
    fs.renameSync(temporary, savePath);
  } catch (error) {
    if (error.code === "SAVE_CONTAINER_CAPACITY") {
      throw new Error("The reviewed schedule does not fit within this save’s reserved file size. The original save was kept unchanged.", { cause: error });
    }
    throw error;
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}
