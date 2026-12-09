import {isDeepStrictEqual} from 'node:util';
import {parseRef} from '../equipment/openSave.js';

export const GAMEPLAY_TABLE_UID = 2615759307;
const GAMEPLAY_STORE_UID = 3811111829;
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
  // Refuse to assume there are no other owners if the schema gains another
  // CharacterGameplay reference outside Player.
  if (franchise.tables.some(other => other !== players &&
      other.schema?.attributes?.some(field => field.type === 'CharacterGameplay' || field.name === 'CharacterGameplay'))) {
    throw Error('This dynasty has additional owners of animation records.');
  }
  return openPool(franchise, players, tables[0]);
}

export async function openPlayerAnimationStorage(franchise, players, isDynasty) {
  const storage = await openGameplay(franchise, players);
  const version = franchise.expectedSchemaVersion;
  if (isDynasty && Number(version?.major) === 833 && Number(version?.minor) === 0) {
    const stores = franchise.tables.filter(table => table.header.uniqueId === GAMEPLAY_STORE_UID &&
      table.header.tableStoreName === 'CharacterGameplayStore');
    if (stores.length === 1 && stores[0].header.recordCapacity === 16000 &&
        stores[0].header.tableId !== storage.table.header.tableId) {
      // CFB 27's in-game editor can read and update private records in this
      // store. Prefer it for new records so the game's regular pool stays free.
      storage.extended = await openPool(franchise, players, stores[0]);
    }
  }
  return storage;
}

async function openPool(franchise, players, table) {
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
  return {table, freeRows, freeBlocks, pointers, occupied, owners, usedBefore:pointers.size,
    allocations:0, codec:rawField(sample)};
}

function transferOwner(from, previousRow, to, nextRow) {
  // Preview and Apply advance the same ownership counts in plan order.
  // Detaching an owner may make the previous record safe to update in place.
  if (from) {
    const count = from.owners.get(previousRow);
    if (!count) throw Error('The animation record has no verified owner. Run Preview again.');
    if (count === 1) from.owners.delete(previousRow);
    else from.owners.set(previousRow, count - 1);
  }
  to.owners.set(nextRow, 1);
}

export const freeAnimationSlots = storage => Math.min(storage.freeRows.length,storage.freeBlocks.length) - storage.allocations;

export function animationSlotCounts(storage) {
  const allocationPool = storage.extended ?? storage;
  return {
    used:storage.usedBefore + (storage.extended?.usedBefore ?? 0) + allocationPool.allocations,
    allocated:allocationPool.allocations,
    free:freeAnimationSlots(allocationPool),
    ...(storage.extended ? {regularFree:freeAnimationSlots(storage)} : {})
  };
}

export function poolForReference(storage, ref) {
  if (ref?.tableId === storage.table.header.tableId) return storage;
  if (storage.extended && ref?.tableId === storage.extended.table.header.tableId) return storage.extended;
  return null;
}

function readAnimationDocument(storage, reference) {
  const ref = parseRef(reference);
  const missing = reference === NULL_REFERENCE;
  const from = poolForReference(storage, ref);
  const pointer = from?.pointers.get(ref.row);
  if (!missing && pointer === undefined) return {notice:'Animation data is outside the live table.'};
  const record = from?.table.records[ref.row];
  let document;
  try {
    document = missing ? {} : JSON.parse(record.RawData);
    if (!validDocument(document)) {
      return {notice:'Animation data has an unfamiliar format.'};
    }
  } catch {
    return {notice:'Animation data could not be read safely.'};
  }
  return {document,record,missing,from,ref,pointer};
}

export function currentGameplayAnimations(storage, reference) {
  const {document} = readAnimationDocument(storage, reference);
  return document ? document.characterAnimations ?? {} : null;
}

export function planGameplay(storage, reference, roll) {
  const {document,record,missing,from,ref,pointer,notice} = readAnimationDocument(storage, reference);
  if (notice) return {notice};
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
  const allocate = missing || from.owners.get(ref.row) !== 1 || from.occupied.get(pointer) !== 1;
  if (!allocate) {
    return {row:ref.row, pointer, bytes, proposal, changes};
  }
  const to = storage.extended ?? storage;
  const row = to.freeRows[to.allocations], freePointer = to.freeBlocks[to.allocations];
  if (row === undefined || freePointer === undefined) return {capacityExhausted:true};
  to.allocations++;
  transferOwner(from, ref?.row, to, row);
  return {row, pointer:freePointer, bytes, proposal, changes, reference:to.table.getBinaryReferenceToRecord(row)};
}

export function writeGameplay(storage, planned, sourceReference) {
  const source = parseRef(sourceReference);
  const from = poolForReference(storage, source);
  if (sourceReference !== NULL_REFERENCE && !from?.pointers.has(source?.row)) {
    throw Error('The source animation reference changed. Run Preview again.');
  }
  const to = planned.reference ? storage.extended ?? storage : from;
  if (!to) throw Error('The planned animation reference changed. Run Preview again.');
  const {table} = to;
  const {table1StartIndex, table3StartIndex, offsetStart} = table.header;
  const previousRow = source?.row;
  if (planned.reference && planned.reference !== table.getBinaryReferenceToRecord(planned.row)) {
    throw Error('The planned animation reference changed. Run Preview again.');
  }
  if (!planned.reference && (planned.row !== previousRow || to.owners.get(planned.row) !== 1 || to.occupied.get(planned.pointer) !== 1 ||
      to.pointers.get(planned.row) !== planned.pointer)) {
    throw Error('An animation record is shared or changed. Run Preview again.');
  }
  if (planned.reference) {
    if (planned.row !== table.header.nextRecordToUse || !table.records[planned.row].isEmpty ||
        to.owners.has(planned.row) || to.occupied.has(planned.pointer) ||
        to.freeBlocks[to.allocations] !== planned.pointer) {
      throw Error('The free animation slot changed after Preview. Run Preview again.');
    }
    const pointerOffset = table1StartIndex + planned.row * 4;
    const next = table.data.readUInt32BE(pointerOffset);
    table.data.writeUInt32BE(next, offsetStart - 4);
    table.header.nextRecordToUse = next;
    table.data.writeUInt32BE(planned.pointer, pointerOffset);
    to.occupied.set(planned.pointer, 1);
    to.pointers.set(planned.row, planned.pointer);
    to.allocations++;
    transferOwner(from, previousRow, to, planned.row);
  }
  // Do not use the generic blob setter, which may compact or grow this pool.
  planned.bytes.copy(table.data, table3StartIndex + planned.pointer);
}
