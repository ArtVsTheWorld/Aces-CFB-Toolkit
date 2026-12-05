import {isDeepStrictEqual} from 'node:util';
import {parseRef} from '../equipment/openSave.js';

export const GAMEPLAY_TABLE_UID = 2615759307;
export const NULL_REFERENCE = '0'.repeat(32);
const BLOCK_BYTES = 152;
const rawField = record => record.getFieldByKey('RawData').thirdTableField;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validDocument = value => isObject(value) &&
  (!Object.hasOwn(value, 'characterAnimations') || isObject(value.characterAnimations));

export function byAnimationPriority(candidates) {
  const overall = ({player}) => Number.isFinite(Number(player.OverallRating)) ? Number(player.OverallRating) : 0;
  const ranked = [...candidates].sort((a, b) => overall(b) - overall(a) || a.row - b.row);
  const tiers = new Map();
  for (const candidate of ranked) {
    const tier = Math.floor(overall(candidate) / 5);
    if (!tiers.has(tier)) tiers.set(tier, new Map());
    const teams = tiers.get(tier);
    const team = candidate.player.TeamIndex ?? candidate.team;
    if (!teams.has(team)) teams.set(team, []);
    teams.get(team).push(candidate);
  }
  return [...tiers.values()].flatMap(teams => {
    const queues = [...teams.values()];
    const balanced = [];
    // Give each team one turn per round among players in the same five-point band.
    for (let index = 0; queues.length; index++) {
      for (const queue of queues) balanced.push(queue[index]);
      for (let team = queues.length - 1; team >= 0; team--) {
        if (queues[team].length === index + 1) queues.splice(team, 1);
      }
    }
    return balanced;
  });
}

export async function openGameplay(franchise, players) {
  const tables = franchise.tables.filter(table => table.header.uniqueId === GAMEPLAY_TABLE_UID);
  if (tables.length !== 1) throw Error('The live animation table could not be identified.');
  const [table] = tables;
  const header = table.header;
  const {recordCapacity, table1StartIndex, table3StartIndex, nextRecordToUse} = header;
  const unpacked = franchise.unpackedFileContents;
  // This live table is a fixed set of four-byte pointers and 152-byte blobs.
  // Its data must be a view into the original unpacked image for fixed writes.
  if (table.name !== 'CharacterGameplay' || header.numMembers !== 1 || header.record1Size !== 4 ||
      header.table3Length !== recordCapacity * BLOCK_BYTES || header.table2Length !== 0 ||
      table.data.length !== table3StartIndex + header.table3Length ||
      table.data.buffer !== unpacked.buffer || table.data.byteOffset !== unpacked.byteOffset + table.offset ||
      table1StartIndex + recordCapacity * 4 > table3StartIndex ||
      header.offsetStart < 4 || table.data.readUInt32BE(header.offsetStart - 4) !== nextRecordToUse) {
    throw Error('This dynasty uses an unfamiliar animation storage layout.');
  }
  // Validate links before invoking the dependency's unbounded free-list reader.
  const free = new Set();
  for (let row = nextRecordToUse; row !== recordCapacity; row = table.data.readUInt32BE(table1StartIndex + row * 4)) {
    if (row < 0 || row >= recordCapacity || free.has(row)) throw Error('The animation table has invalid free slots.');
    free.add(row);
  }
  const pointers = new Map(), occupied = new Map();
  for (let row = 0; row < recordCapacity; row++) {
    if (free.has(row)) continue;
    const pointer = table.data.readUInt32BE(table1StartIndex + row * 4);
    if (pointer % BLOCK_BYTES || pointer + BLOCK_BYTES > header.table3Length) {
      throw Error('The animation table contains an unfamiliar block pointer.');
    }
    pointers.set(row, pointer);
    occupied.set(pointer, (occupied.get(pointer) ?? 0) + 1);
  }
  // The verified schema has just one table with CharacterGameplay references.
  // Refuse to assume that holds if another table gains such a field.
  if (franchise.tables.some(other => other !== players &&
      other.schema?.attributes?.some(field => field.type === 'CharacterGameplay' || field.name === 'CharacterGameplay'))) {
    throw Error('This dynasty has additional owners of animation records.');
  }
  const owners = new Map();
  for (const player of players.records) {
    if (player.isEmpty) continue;
    const ref = parseRef(player.CharacterGameplay);
    if (ref?.tableId !== header.tableId) continue;
    owners.set(ref.row, (owners.get(ref.row) ?? 0) + 1);
  }
  // Allocate from the head only. A live reference to a nominally empty head
  // makes that free list unsafe to consume, even if there are later slots.
  const freeRows = [];
  for (const row of free) {
    if (owners.has(row)) break;
    freeRows.push(row);
  }
  const freeBlocks = [];
  for (let offset = 0; offset < header.table3Length; offset += BLOCK_BYTES) {
    if (!occupied.has(offset)) freeBlocks.push(offset);
  }
  await table.readRecords(['RawData']);
  const sample = table.records[pointers.keys().next().value ?? freeRows[0]];
  if (!sample || rawField(sample).maxLength + 2 !== BLOCK_BYTES) throw Error('The save has no verified animation codec.');
  return {table, freeRows, freeBlocks, pointers, occupied, owners,
    allocations:0, codec:rawField(sample)};
}

function moveOwner(storage, previousRow, nextRow) {
  // Preview and Apply advance the same ownership counts in plan order.
  // Detaching an owner may make the previous record safe to update in place.
  if (previousRow !== undefined) {
    const count = storage.owners.get(previousRow);
    if (!count) throw Error('The animation record has no verified owner. Run Preview again.');
    if (count === 1) storage.owners.delete(previousRow);
    else storage.owners.set(previousRow, count - 1);
  }
  storage.owners.set(nextRow, (storage.owners.get(nextRow) ?? 0) + 1);
}

export const freeAnimationSlots = storage => Math.min(storage.freeRows.length,storage.freeBlocks.length) - storage.allocations;

export function planGameplay(storage, reference, roll) {
  const ref = parseRef(reference);
  const missing = reference === NULL_REFERENCE;
  const pointer = ref?.tableId === storage.table.header.tableId ? storage.pointers.get(ref.row) : undefined;
  if (!missing && pointer === undefined) return {notice:'Animation data is outside the live table.'};
  const record = missing ? null : storage.table.records[ref.row];
  let document;
  try {
    document = missing ? {} : JSON.parse(record.RawData);
    if (!validDocument(document)) {
      return {notice:'Animation data has an unfamiliar format.'};
    }
  } catch {
    return {notice:'Animation data could not be read safely.'};
  }
  const {animations, changes} = roll(document.characterAnimations ?? {});
  if (!changes.length) return {changes};
  const proposal = {...document, characterAnimations:animations};
  // In-game style edits mutate shared rows in place, changing all owners.
  // Allocate a private record for a missing or shared reference.
  const codecField = record ? rawField(record) : storage.codec;
  let bytes;
  try {
    const {strategy, strategyContext, maxLength} = codecField;
    const previous = record ? codecField.unformattedValue : Buffer.alloc(BLOCK_BYTES);
    bytes = strategy.setUnformattedValueFromFormatted(JSON.stringify(proposal), previous, maxLength, strategyContext);
    if (!Buffer.isBuffer(bytes) || bytes.length !== BLOCK_BYTES || bytes.readUInt16LE(0) > maxLength ||
        !isDeepStrictEqual(JSON.parse(strategy.getFormattedValueFromUnformatted(bytes, strategyContext)), proposal)) {
      return {notice:'The animation changes could not fit without losing data.'};
    }
  } catch {
    return {notice:'The animation changes could not be encoded safely.'};
  }
  const allocate = missing || storage.owners.get(ref.row) !== 1 || storage.occupied.get(pointer) !== 1;
  if (!allocate) {
    return {row:ref.row, pointer, bytes, proposal, changes};
  }
  const row = storage.freeRows[storage.allocations], freePointer = storage.freeBlocks[storage.allocations];
  if (row === undefined || freePointer === undefined) return {capacityExhausted:true};
  storage.allocations++;
  moveOwner(storage, ref?.row, row);
  return {row, pointer:freePointer, bytes, proposal, changes, reference:storage.table.getBinaryReferenceToRecord(row)};
}

export function writeGameplay(storage, planned, sourceReference) {
  const {table} = storage;
  const {table1StartIndex, table3StartIndex, offsetStart} = table.header;
  const source = parseRef(sourceReference);
  if (sourceReference !== NULL_REFERENCE && source?.tableId !== table.header.tableId) {
    throw Error('The source animation reference changed. Run Preview again.');
  }
  const previousRow = source?.row;
  if (planned.reference && planned.reference !== table.getBinaryReferenceToRecord(planned.row)) {
    throw Error('The planned animation reference changed. Run Preview again.');
  }
  if (!planned.reference && (planned.row !== previousRow || storage.owners.get(planned.row) !== 1 || storage.occupied.get(planned.pointer) !== 1 ||
      storage.pointers.get(planned.row) !== planned.pointer)) {
    throw Error('An animation record is shared or changed. Run Preview again.');
  }
  if (planned.reference) {
    if (planned.row !== table.header.nextRecordToUse || !table.records[planned.row].isEmpty ||
        storage.owners.has(planned.row) || storage.occupied.has(planned.pointer)) {
      throw Error('The free animation slot changed after Preview. Run Preview again.');
    }
    const pointerOffset = table1StartIndex + planned.row * 4;
    const next = table.data.readUInt32BE(pointerOffset);
    table.data.writeUInt32BE(next, offsetStart - 4);
    table.header.nextRecordToUse = next;
    table.data.writeUInt32BE(planned.pointer, pointerOffset);
    storage.occupied.set(planned.pointer, 1);
    storage.pointers.set(planned.row, planned.pointer);
    moveOwner(storage, previousRow, planned.row);
  }
  // Do not use the generic blob setter, which may compact or grow this pool.
  planned.bytes.copy(table.data, table3StartIndex + planned.pointer);
}
