import {WRITE_FIELDS} from './contract.js';
import {sf} from '../equipment/openSave.js';

// Compare raw protected bits rather than reading legacy age/birth-date fields.
// Player identity/reference/history fields outside the allowlist must survive.
function protectedBytes(record,writableOffsets) {
  const bytes=Buffer.from(record.hexData);
  for(const field of writableOffsets??[]) {
    for(let bit=field.offset;bit<field.offset+field.length;bit++)bytes[Math.floor(bit/8)]&=~(1<<(7-bit%8));
  }
  return bytes;
}
export function snapshotProtectedPlayers(table,selectedRows,writableFields=WRITE_FIELDS) {
  const stringFields=table.offsetTable.filter(field=>field.type==='string').map(field=>field.name);
  const offsets=new Map(table.offsetTable.map(field=>[field.name,field]));
  const permissions=new Map([...selectedRows].map(row=>{
    const names=new Set(writableFields instanceof Map?writableFields.get(row):writableFields);
    return [row,{names,offsets:[...names].map(name=>offsets.get(name)).filter(Boolean)}];
  }));
  return {count:table.records.length,stringFields,permissions,rows:table.records.map((record,row)=>{
    const allowed=permissions.get(row);
    return {empty:record.isEmpty,bytes:protectedBytes(record,allowed?.offsets),
      strings:stringFields.map(field=>allowed?.names.has(field)?undefined:sf(record,field))};
  })};
}
export function verifyProtectedPlayers(snapshot,table) {
  if(table.records.length!==snapshot.count)throw new Error('Player table capacity changed during regeneration. The original save was kept unchanged.');
  table.records.forEach((record,row)=>{
    const old=snapshot.rows[row];
    const allowed=snapshot.permissions.get(row);
    if(record.isEmpty!==old.empty||!protectedBytes(record,allowed?.offsets).equals(old.bytes)||
      snapshot.stringFields.some((field,i)=>!allowed?.names.has(field)&&sf(record,field)!==old.strings[i]))throw new Error(`Unplanned change to protected player data at row ${row}. The original save was kept unchanged.`);
  });
}
