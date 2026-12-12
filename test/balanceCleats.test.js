import test from 'node:test';
import assert from 'node:assert/strict';
import { cleatCatalog, cleatCatalogItem, SHOE_MODEL_SLOTS } from '../src/main/tools/equipment/cleatCatalog.js';
import { planCleatBalance } from '../src/main/tools/equipment/core/balanceCleats.js';

const mod = { usingUnlockedMod: true };
const catalog = cleatCatalog(mod);
const byHeight = (brand, height) => catalog.filter(item => item.brand === brand && item.automatic && item.height === height);
const nikeLow = byHeight('nike', 'low');
const nikeMid = byHeight('nike', 'mid');
const roster = (left, right = left, extra = {}) => ({ left, right, branding: 'nike', position: 'WR', team: 'Test', ...extra });
const reference = row => (10).toString(2).padStart(15, '0') + row.toString(2).padStart(17, '0');
const shoeElements = parsed => parsed.loadouts[0].loadoutElements.filter(item => SHOE_MODEL_SLOTS.includes(item.slotType));
const keys = raw => shoeElements(JSON.parse(raw)).map(item => item.itemAssetName);
const build = rows => rows.map((row, index) => ({
  CharacterVisuals: reference(row.sharedWith ?? index),
  Position: row.position,
  ...row,
}));
function visual(record) {
  const onField = [
    { slotType:'LeftShoeOverride', itemAssetName:'Override_Left' },
    { slotType:'RightShoeSpat', itemAssetName:'Spat_Right' },
    { slotType:'Wrist', itemAssetName:'GearWrist_None' },
  ];
  if (record.left) onField.push({ slotType:'LeftShoe', itemAssetName:record.left, untouched:20 });
  if (record.right) onField.push({ slotType:'RightShoe', itemAssetName:record.right, untouched:23 });
  return { RawData:JSON.stringify({ appearance:42, loadouts:[
    { loadoutType:'PlayerOnField', loadoutElements:onField },
    { loadoutType:'PlayerSideline', loadoutElements:[{slotType:'LeftShoe', itemAssetName:'Unchanged'}] },
  ] }) };
}
function run(players, visuals, cleatBalanceMode) {
  const plan = planCleatBalance(players, visuals, 10, {
    options:{ ...mod, cleatBalanceMode, seed:316 },
    rosterRows:new Set(players.keys()),
    teamFor:player => player.team,
    brandFor:player => player.branding,
    inScope:player => !player.excluded,
    protectedPlayer:player => Boolean(player.protected),
  });
  return plan.audit(new Map([...plan.rows].map(row => [row, visuals[row].RawData])));
}

test('the cleat audit follows an on-field outfit when Add Tattoos inserts a Base layer', () => {
  const low = nikeLow[0].itemName;
  const players = build([roster(low, null)]);
  const visuals = players.map(visual);
  const plan = planCleatBalance(players, visuals, 10, {
    options:{ ...mod, cleatBalanceMode:'repair', seed:316 },
    rosterRows:new Set([0]), teamFor:player => player.team, brandFor:player => player.branding,
    inScope:() => true, protectedPlayer:() => false
  });
  const parsed = JSON.parse(visuals[0].RawData);
  parsed.loadouts.unshift({loadoutCategory:'Base', loadoutElements:[]});
  const audit = () => plan.audit(new Map([[0,JSON.stringify(parsed)]]));
  assert.equal(audit().changes.get(0)[0].after, low);
  parsed.loadouts[1].loadoutElements.find(item=>item.slotType==='RightShoe').itemAssetName = 'different';
  assert.equal(audit().changes.size, 0);
});

test('repair only retains a legal side where possible and preserves legacy, scope and other equipment', () => {
  const low = nikeLow[0].itemName;
  const records = build([
    roster(low, null),
    roster(byHeight('adidas','low')[0].itemName),
    roster(nikeMid[0].itemName),
    roster(low,nikeLow[1].itemName),
    roster(catalog.find(item=>item.height==='review').itemName),
    roster(catalog.find(item=>item.assignmentIssue).itemName),
    roster('GearFootwear_Unknown'),
    roster(low,null,{protected:true}),
    roster(low,null,{excluded:true}),
    roster(low,null,{position:'LT',branding:'pony'}),
    roster(low),
    roster(low,null,{sharedWith:10}),
  ]);
  const visuals = records.map(visual), before = structuredClone(visuals);
  const {changes, summary} = run(records, visuals, 'repair');
  assert.deepEqual([...changes.keys()],[0,1,2,3]);
  assert.deepEqual(changes.get(0)[0].reasons,['Pair repair']);
  assert.deepEqual(changes.get(1)[0].reasons,['Team brand']);
  assert.deepEqual(changes.get(2)[0].reasons,['Position fit']);
  assert.deepEqual(keys(visuals[0].RawData),[low,low]);
  assert.equal(summary.noRepair,1);
  assert.equal(summary.legacy,3);
  assert.equal(summary.protected,1);
  assert.equal(summary.shared,2);
  assert.equal(summary.balanced,0);
  assert.deepEqual(visuals.slice(4),before.slice(4));
  for (const [row] of changes) {
    const original = JSON.parse(before[row].RawData), after = JSON.parse(visuals[row].RawData);
    const withoutModels = parsed => parsed.loadouts[0].loadoutElements.filter(item => !SHOE_MODEL_SLOTS.includes(item.slotType));
    assert.deepEqual(withoutModels(after),withoutModels(original));
    assert.deepEqual(after.loadouts[1],original.loadouts[1]);
    assert.equal(shoeElements(after)[0].untouched,20);
  }
});

test('variety counts the whole team, changes only selected players at the same height, and settles', () => {
  const common = nikeMid[0].itemName;
  const records = build([
    ...Array.from({length:12},(_,i)=>roster(common,common,{position:'QB',protected:i<2,excluded:i>=10})),
    ...Array.from({length:8},(_,i)=>roster(nikeLow[i].itemName,nikeLow[i].itemName,{position:'WR',excluded:true})),
    ...Array.from({length:6},()=>roster(byHeight('newbalance','low')[0].itemName,undefined,{position:'WR',branding:'newbalance',team:'Limited'})),
  ]);
  const visuals = records.map(visual), before = structuredClone(visuals);
  const {changes,summary} = run(records,visuals,'balance');
  assert.deepEqual([...changes.keys()],[2,3,4,5,6,7,8,9]);
  for(const [row, edits] of changes) {
    assert.deepEqual(edits[0].reasons,['Team variety']);
    assert.equal(cleatCatalogItem(keys(visuals[row].RawData)[0],mod).height,'mid');
  }
  assert.deepEqual(summary.teams.find(team=>team.team==='Test'),{team:'Test',before:70,after:30,beforePairs:20,afterPairs:20});
  assert.equal(summary.limitedVariety,6);
  assert.deepEqual(visuals.slice(10),before.slice(10));
  assert.equal(run(records,visuals,'balance').changes.size,0);
});
