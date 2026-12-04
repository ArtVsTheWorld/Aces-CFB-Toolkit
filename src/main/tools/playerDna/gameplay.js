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
  const owners = new Map(), recordPositions = new Map();
  for (const player of players.records) {
    if (player.isEmpty) continue;
    const ref = parseRef(player.CharacterGameplay);
    if (ref?.tableId !== header.tableId) continue;
    owners.set(ref.row, (owners.get(ref.row) ?? 0) + 1);
    if (!recordPositions.has(ref.row)) recordPositions.set(ref.row, player.Position);
    else if (recordPositions.get(ref.row) !== player.Position) recordPositions.set(ref.row, null);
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
  return {table, freeRows, freeBlocks, pointers, occupied, owners, recordPositions,
    writtenDocuments:new Map(), allocations:0, codec:rawField(sample)};
}

function styleKey(position, document) {
  // Canonicalize the whole document, including sibling fields and unknown
  // animation settings. Array order and explicit values stay significant.
  return JSON.stringify([position, document], (_, value) => isObject(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
    : value);
}

function indexDocument(index, row, pointer, position, document) {
  const key = styleKey(position, document);
  const previous = index.keysByRow.get(row);
  if (previous !== undefined && previous !== key) {
    const rows = index.rowsByKey.get(previous);
    rows.delete(row);
    if (!rows.size) index.rowsByKey.delete(previous);
  }
  if (!index.rowsByKey.has(key)) index.rowsByKey.set(key, new Map());
  index.rowsByKey.get(key).set(row, {row, pointer, document});
  index.keysByRow.set(row, key);
}

function reuseIndex(storage) {
  if (storage.reuseIndex) return storage.reuseIndex;
  const index = {keysByRow:new Map(), rowsByKey:new Map()};
  for (const [row, pointer] of storage.pointers) {
    const position = storage.recordPositions.get(row);
    // Unowned or mixed-position records have no verified position.
    if (!position) continue;
    let document;
    try {
      document = JSON.parse(storage.table.records[row].RawData);
    } catch {
      continue;
    }
    if (validDocument(document)) indexDocument(index, row, pointer, position, document);
  }
  storage.reuseIndex = index;
  return index;
}

function moveOwner(storage, previousRow, nextRow) {
  // Preview and Apply advance the same ownership counts in plan order.
  // Repointing to a row prevents its remaining owner from editing it in place.
  if (previousRow !== undefined) {
    const count = storage.owners.get(previousRow);
    if (!count) throw Error('The animation record has no verified owner. Run Preview again.');
    if (count === 1) storage.owners.delete(previousRow);
    else storage.owners.set(previousRow, count - 1);
  }
  storage.owners.set(nextRow, (storage.owners.get(nextRow) ?? 0) + 1);
}

export function planGameplay(storage, reference, position, roll) {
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
  const index = reuseIndex(storage);
  const matchingRows = index.rowsByKey.get(styleKey(position, proposal));
  if (matchingRows) {
    for (const target of matchingRows.values()) {
      if (!isDeepStrictEqual(target.document, proposal) || target.row === ref?.row) continue;
      moveOwner(storage, ref?.row, target.row);
      return {row:target.row, pointer:target.pointer, proposal, changes, reused:true,
        reference:storage.table.getBinaryReferenceToRecord(target.row)};
    }
  }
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
    indexDocument(index, ref.row, pointer, position, proposal);
    return {row:ref.row, pointer, bytes, proposal, changes};
  }
  const row = storage.freeRows[storage.allocations], freePointer = storage.freeBlocks[storage.allocations];
  if (row === undefined || freePointer === undefined) return {capacityExhausted:true};
  storage.allocations++;
  moveOwner(storage, ref?.row, row);
  indexDocument(index, row, freePointer, position, proposal);
  return {row, pointer:freePointer, bytes, proposal, changes, reference:storage.table.getBinaryReferenceToRecord(row)};
}

export function writeGameplay(storage, planned, sourceReference, position) {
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
  if (planned.reused) {
    if (storage.pointers.get(planned.row) !== planned.pointer || storage.recordPositions.get(planned.row) !== position) {
      throw Error('The reused animation record changed after Preview. Run Preview again.');
    }
    const document = storage.writtenDocuments.get(planned.row) ?? JSON.parse(table.records[planned.row].RawData);
    if (!isDeepStrictEqual(document, planned.proposal)) {
      throw Error('The reused animation contents changed after Preview. Run Preview again.');
    }
    moveOwner(storage, previousRow, planned.row);
    return;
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
  storage.recordPositions.set(planned.row, position);
  storage.writtenDocuments.set(planned.row, planned.proposal);
}
