import test from 'node:test';
import assert from 'node:assert/strict';
import {animationStyles, bodyTypeOdds, bodyTypeNeedsMeasurementReview, buildLabel, chooseBodyType, rollAnimations} from '../src/main/tools/playerDna/styles.js';
import {validatePickedSaveName} from '../src/main/services/savePicker.js';
import {byAnimationPriority, GAMEPLAY_TABLE_UID, NULL_REFERENCE, openGameplay, planGameplay, writeGameplay} from '../src/main/tools/playerDna/gameplay.js';

test('limited animation slots favor higher ratings and rotate between comparable teams', () => {
  const players = [[90,1],[92,1],[94,1],[90,2],[84,3],[94,3],[93,3],[89,4]]
    .map(([OverallRating,TeamIndex],row)=>({row,player:{OverallRating,TeamIndex}}));
  assert.deepEqual(byAnimationPriority(players).map(player=>player.row),[2,5,3,1,6,0,7,4]);
});

async function gameplayFixture(documents, assignments, freeSlots) {
  const blockBytes = 152;
  const recordCapacity = documents.length + freeSlots, table1StartIndex = 4;
  const table3StartIndex = table1StartIndex + recordCapacity * 4;
  const table3Length = recordCapacity * blockBytes;
  const data = Buffer.alloc(table3StartIndex + table3Length);
  const header = {uniqueId:GAMEPLAY_TABLE_UID, tableId:51, recordCapacity, table1StartIndex,
    table3StartIndex, table3Length, table2Length:0, nextRecordToUse:documents.length, numMembers:1,
    record1Size:4, offsetStart:4};
  const binary = (number, width) => number.toString(2).padStart(width, '0');
  const reference = row => binary(header.tableId, 15) + binary(row, 17);
  const strategy = {
    setUnformattedValueFromFormatted(json) {
      const encoded = Buffer.from(json);
      const bytes = Buffer.alloc(blockBytes);
      bytes.writeUInt16LE(encoded.length);
      encoded.copy(bytes, 2);
      return bytes;
    },
    getFormattedValueFromUnformatted(bytes) {
      return bytes.subarray(2, 2 + bytes.readUInt16LE()).toString();
    }
  };
  data.writeUInt32BE(documents.length);
  const records = Array.from({length:recordCapacity}, (_, row) => {
    const pointerOffset = table1StartIndex + row * 4;
    const isEmpty = row >= documents.length;
    data.writeUInt32BE(isEmpty ? row + 1 : row * blockBytes, pointerOffset);
    if (!isEmpty) {
      strategy.setUnformattedValueFromFormatted(JSON.stringify(documents[row])).copy(data, table3StartIndex + row * blockBytes);
    }
    const field = {
      maxLength:blockBytes - 2,
      strategy,
      get unformattedValue() {
        const offset = table3StartIndex + data.readUInt32BE(pointerOffset);
        return data.subarray(offset, offset + blockBytes);
      }
    };
    return {
      isEmpty,
      get RawData() { return strategy.getFormattedValueFromUnformatted(field.unformattedValue); },
      getFieldByKey() { return {thirdTableField:field}; }
    };
  });
  const players = {header:{}, records:assignments.map(([row, Position]) => ({CharacterGameplay:reference(row), Position}))};
  const table = {name:'CharacterGameplay', offset:0, header, data, records,
    getBinaryReferenceToRecord:reference, async readRecords() {}};
  const storage = await openGameplay({tables:[table, players], unpackedFileContents:data}, players);
  return {data, records, reference, storage};
}

const carryStyle = bcCarryStyle => ({characterAnimations:{bcCarryStyle}});
const setCarry = bcCarryStyle => animations => ({animations:{...animations, bcCarryStyle}, changes:[{label:'Ball Carry Style'}]});

test('animation reuse compares same-position full documents, including unrecognized settings', async () => {
  const differingAnimation = {characterAnimations:{bcCarryStyle:3, unknown:{a:1, b:[2, 3]}}, metadata:{foo:false}};
  const differentField = {characterAnimations:{bcCarryStyle:3, unknown:{a:1, b:[3, 2]}}, metadata:{foo:0}};
  const exactTarget = {metadata:{foo:false}, characterAnimations:{unknown:{b:[3, 2], a:1}, bcCarryStyle:3}};
  const original = {characterAnimations:{bcCarryStyle:2, unknown:{a:1, b:[3, 2]}}, metadata:{foo:false}};
  const documents = [differingAnimation, differentField, exactTarget, exactTarget, exactTarget, original];
  const owners = [[0,'WR'], [1,'WR'], [2,'HB'], [3,'WR'], [3,'HB'], [4,'WR'], [5,'WR']];
  const fixture = await gameplayFixture(documents, owners, 0);
  const reuse = planGameplay(fixture.storage, fixture.reference(5), 'WR', setCarry(3));
  assert.equal(reuse.row, 4);
  assert.equal(reuse.reused, true);
  assert.equal(reuse.bytes, undefined);
  assert.deepEqual(reuse.proposal, exactTarget);
  const apply = await gameplayFixture(documents, owners, 0);
  const before = Buffer.from(apply.data);
  writeGameplay(apply.storage, reuse, apply.reference(5), 'WR');
  assert.deepEqual(apply.data, before);
  assert.throws(() => writeGameplay(apply.storage, reuse, apply.reference(5), 'HB'), /reused animation record changed/);
});

test('planned allocation can be shared and a shared owner changing styles gets a separate record', async () => {
  const documents = [carryStyle(2)];
  const owners = [[0,'WR']];
  const fixture = await gameplayFixture(documents, owners, 1);
  const {storage, reference} = fixture;
  const existing = planGameplay(storage, NULL_REFERENCE, 'WR', setCarry(2));
  assert.equal(existing.reused, true);
  assert.equal(existing.reference, reference(0));
  const split = planGameplay(storage, reference(0), 'WR', setCarry(3));
  assert.equal(split.reference, reference(1));
  assert.ok(split.bytes);
  const same = planGameplay(storage, NULL_REFERENCE, 'WR', setCarry(3));
  assert.equal(same.reference, split.reference);
  assert.equal(same.reused, true);
  assert.deepEqual(planGameplay(storage, NULL_REFERENCE, 'HB', setCarry(3)), {capacityExhausted:true});
  const apply = await gameplayFixture(documents, owners, 1);
  writeGameplay(apply.storage, existing, NULL_REFERENCE, 'WR');
  assert.throws(() => writeGameplay(apply.storage, same, NULL_REFERENCE, 'WR'), /reused animation record changed/);
  writeGameplay(apply.storage, split, reference(0), 'WR');
  writeGameplay(apply.storage, same, NULL_REFERENCE, 'WR');
  assert.deepEqual(JSON.parse(apply.records[0].RawData), carryStyle(2));
  assert.deepEqual(JSON.parse(apply.records[1].RawData), carryStyle(3));
  assert.equal(apply.storage.owners.get(0), 1);
  assert.equal(apply.storage.owners.get(1), 2);
  assert.equal(apply.storage.table.header.nextRecordToUse, 2);
});

test('an in-place animation change replaces the old reusable style before planning later players', async () => {
  const documents = [carryStyle(2)];
  const owners = [[0,'WR']];
  const fixture = await gameplayFixture(documents, owners, 0);
  const update = planGameplay(fixture.storage, fixture.reference(0), 'WR', setCarry(3));
  assert.equal(update.reference, undefined);
  assert.deepEqual(planGameplay(fixture.storage, NULL_REFERENCE, 'WR', setCarry(2)), {capacityExhausted:true});
  const reuse = planGameplay(fixture.storage, NULL_REFERENCE, 'WR', setCarry(3));
  assert.equal(reuse.reused, true);
  assert.equal(reuse.reference, fixture.reference(0));
  const apply = await gameplayFixture(documents, owners, 0);
  writeGameplay(apply.storage, update, apply.reference(0), 'WR');
  writeGameplay(apply.storage, reuse, NULL_REFERENCE, 'WR');
  assert.deepEqual(JSON.parse(apply.records[0].RawData), carryStyle(3));
});

test('physique odds follow adjacent smoothstep bands with no old weight gates', () => {
  const choose=(height,pounds,position)=>buildLabel(chooseBodyType(height,pounds-160,position,()=>0.5));
  const odds=(height,pounds,position,type)=>bodyTypeOdds(height,pounds-160,position).find(item=>item.value===type)?.weight??0;
  assert.equal(choose(76,220,'TE'),'Standard');
  assert.equal(choose(70,240,'HB'),'Muscular');
  assert.equal(choose(77,240,'TE'),'Standard');
  assert.equal(choose(78,290,'RT'),'Muscular');
  assert.equal(Math.round(100*odds(72,225,'FB','Muscular')),78);
  assert.equal(Math.round(100*odds(77,250,'TE','Muscular')),78);
  assert.equal(Math.round(100*odds(77,260,'TE','Muscular')),100);
  assert.equal(Math.round(100*odds(74,190,'QB','Thin')),84);
  assert.equal(Math.round(100*odds(74,200,'QB','Standard')),84);
  assert.equal(choose(78,170,'WR'),'Lean');
  assert.equal(choose(72,415,'DT'),'Heavy');
  for(const limit of [175,180,220,240,280,285,400]){
    for(const type of ['Freshman','Thin','Standard','Muscular','Heavy']){
      assert.ok(Math.abs(odds(73,limit, 'TE',type)-odds(73,limit+1,'TE',type))<=0.1);
    }
  }
  for(const [height,weight] of [[null,80],[70,null],[0,80],[72,-1],[72,256],[72,80.5]]){
    assert.equal(chooseBodyType(height,weight),null);
  }
});

test('body-type odds depend only on measurements for every position and keep the interpolation endpoints',()=>{
  const positions=['QB','HB','FB','WR','TE','LT','LG','C','RG','RT','LE','RE','DT','LOLB','MLB','ROLB','CB','FS','SS','K','P'];
  for(const height of [60,70,73,77,90])for(let pounds=160;pounds<=415;pounds++){
    const expected=bodyTypeOdds(height,pounds-160);
    for(const position of positions)assert.deepEqual(bodyTypeOdds(height,pounds-160,position),expected);
  }
  for(const [mid,width,lowerType,upperType] of [
    [172,16,'Freshman','Thin'],[190,20,'Thin','Standard'],[224,30,'Standard','Muscular'],[278,24,'Muscular','Heavy']
  ]){
    assert.deepEqual(bodyTypeOdds(73,mid-width/2-160),[{value:lowerType,weight:1}]);
    assert.deepEqual(bodyTypeOdds(73,mid-160),[{value:lowerType,weight:.5},{value:upperType,weight:.5}]);
    assert.deepEqual(bodyTypeOdds(73,mid+width/2-160),[{value:upperType,weight:1}]);
    const weight=bodyTypeOdds(73,mid-width/2+1-160)[1].weight;
    const t=1/width;
    assert.equal(weight,t*t*(3-2*t));
  }
});

test('measurement review holds only when every positive candidate is at least three builds slimmer',()=>{
  const review=(current,pounds,height=73)=>bodyTypeNeedsMeasurementReview(current,height,pounds-160);
  assert.equal(review('Heavy',180),true);
  assert.equal(review('Heavy',190),false); // Thin and Standard both possible.
  assert.equal(review('Muscular',164),true); // Only Lean has positive probability.
  assert.equal(review('Muscular',165),false); // Thin's positive chance prevents a hold.
  assert.equal(review('Standard',160),false);
  assert.equal(review('Freshman',315),false);
  assert.equal(chooseBodyType(73,315-160,'QB',()=>.5),'Heavy');
  for(const [height,weight] of [[0,20],[73,-1],[73,256],[null,20]]){
    assert.equal(bodyTypeNeedsMeasurementReview('Heavy',height,weight),false);
  }
  assert.equal(review('Unknown',180),false);
});

test('backs, receivers and defensive backs can roll Thin through the usual adjacent bands', () => {
  for (const position of ['HB','FB','WR','CB','FS','SS']) {
    const oddsAt = pounds => bodyTypeOdds(73,pounds-160,position);
    assert.deepEqual(oddsAt(164),[{value:'Freshman',weight:1}]);
    assert.deepEqual(oddsAt(172),[{value:'Freshman',weight:0.5},{value:'Thin',weight:0.5}]);
    assert.deepEqual(oddsAt(180),[{value:'Thin',weight:1}]);
    assert.deepEqual(oddsAt(190),[{value:'Thin',weight:0.5},{value:'Standard',weight:0.5}]);
    assert.deepEqual(oddsAt(200),[{value:'Standard',weight:1}]);
  }
  assert.deepEqual(bodyTypeOdds(73,20,'TE'),[{value:'Thin',weight:1}]);
});

test('QB save IDs honor the audited order and never roll the unnamed defaults', () => {
  const {names} = animationStyles.qbThrowStyle;
  assert.equal(names.length, 44);
  assert.deepEqual(names.slice(15,24), [
    'Over The Top', null, 'Low Three Quarters', 'Over the Top 8', 'Over the Top 9',
    'Over the Top 10', 'High Three Quarters 1', 'High Three Quarters 2', 'Low Three Quarters 1'
  ]);
  assert.equal(names[43], 'Low Three Quarters 2');
  const throws = new Set(), runs = new Set();
  for (let index = 0; index < 1000; index++) {
    const {animations} = rollAnimations({}, {position:'QB',height:75,build:'Thin'}, false, () => (index+0.5)/1000);
    throws.add(animations.qbThrowStyle ?? 0);
    runs.add(animations.bcLocomotionStyle ?? 0);
  }
  assert.deepEqual([...throws].sort((a,b) => a-b), names.flatMap((name,index) => name ? [index] : []));
  assert.ok(runs.has(0));
  assert.ok(!runs.has(1));
});

test('sparse styles use position pools without clobbering existing and unknown settings', () => {
  const starting = {bcCarryStyle:2, bcLocomotionStyle:1, wr2PtStance:0, qbThrowStyle:16, otherGameSetting:{test:1}};
  const receiver = {position:'WR',height:75,build:'Thin'};
  const outcome = rollAnimations(starting, receiver, false, () => 0.5);
  assert.equal(outcome.animations.bcCarryStyle, 2);
  assert.equal(outcome.animations.bcLocomotionStyle, 1);
  assert.equal(outcome.animations.qbThrowStyle, 16);
  assert.deepEqual(outcome.animations.otherGameSetting, {test:1});
  assert.deepEqual(outcome.changes.map(change => change.label), ['WR 2-Point Stance']);
  assert.equal(starting.wr2PtStance, 0);
  const reroll = rollAnimations(starting, receiver, true, () => 0);
  assert.equal(Object.hasOwn(reroll.animations, 'bcCarryStyle'), false);
  assert.equal(reroll.animations.bcLocomotionStyle, 1);
  assert.equal(reroll.animations.qbThrowStyle, 16);
  const qb = rollAnimations({qbThrowStyle:16}, {position:'QB',height:74,build:'Standard'}, true, () => 0.5);
  assert.ok(qb.changes.some(change => change.label === 'QB Throw Style' && change.before === 'Default'));
  assert.ok(!Object.hasOwn(qb.animations, 'wr2PtStance'));
});

test('Player DNA accepts Dynasty and Road to Glory saves', () => {
  assert.equal(validatePickedSaveName('DYNASTY-TEST', 'player-dna'), 'DYNASTY-TEST');
  assert.equal(validatePickedSaveName('RTG-TEST', 'player-dna'), 'RTG-TEST');
  assert.throws(() => validatePickedSaveName('ROSTER-TEST', 'player-dna'), /Player DNA/);
});
