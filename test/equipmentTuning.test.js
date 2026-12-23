import test from 'node:test';
import assert from 'node:assert/strict';
import {applyModdedRandomizerEquipment,applyNoDripEquipment,normalizeMouthpieceColor,patchFreshmanEquipment} from '../src/main/tools/equipment/core/patcher.js';
import {modPoolDefinitions,normalizeModPools} from '../src/main/tools/equipment/core/modPools.js';
import {quickstartSettings,sampleQuickstartDonors} from '../src/main/tools/equipmentQuickstart/runner.js';
import {applyGlobalEquipmentFixes,GAMEDAY_CLEAR_VISORS,OAKLEY_CLEAR_VISOR,rollUnlockedMouthpiece} from '../src/main/tools/equipment/core/globalFixes.js';
import {buildUniformStylePlan} from '../src/main/tools/equipment/core/unlockedUniforms.js';
import {ACE_MID_LENGTH_CUTOFF,CUTOFF_PANTS} from '../src/main/tools/equipment/core/uniformCompatibility.js';
import {equipmentItem} from '../src/main/tools/equipment/catalog.js';
import {assignCompatibleBrandEquipment} from '../src/main/tools/equipment/core/brandCompatibility.js';
import {limitQuickstartHangingMouthpieces} from '../src/main/tools/equipmentQuickstart/mouthpieces.js';
import {mulberry32} from '../src/main/tools/longSnap/core.js';

const asset = (slotType,itemAssetName) => ({slotType,itemAssetName});
const outfit = (...loadoutElements) => ({loadoutType:'PlayerOnField',loadoutElements});
const raw = (...loadoutElements) => JSON.stringify({loadouts:[outfit(...loadoutElements)]});
const definitions = modPoolDefinitions();
const defaultPools = normalizeModPools();
const mods = {usingVanillaPool:true,usingUnlockedMod:true,usingRawAccessoriesMod:true,usingEquipmentTruckMod:true,usingAceEquipmentMod:true};
const sharedPools = () => Object.fromEntries(Object.entries(definitions).map(([source,categories]) => [source,Object.fromEntries(categories.map(({id}) => [id,
  (['vanilla','unlocked','raw'].includes(source)&&['neckwear','facepaint'].includes(id)) ? defaultPools[source][id] : {items:[],chance:0}]))]));
const worn = (loadouts,slot) => loadouts[0].loadoutElements.find(element=>element.slotType===slot)?.itemAssetName;

test('extra pools add eligible designs without adding another 2% or 10% chance', () => {
  const modSets = [{usingVanillaPool:true},{usingVanillaPool:true,usingUnlockedMod:true},mods];
  for (const enabled of modSets) {
    const pools = sharedPools();
    for (const [roll,neck,paint] of [[.0199,true,true],[.02,false,true],[.0999,false,true],[.10,false,false]]) {
      const loadouts = [outfit(asset('FacePaint','KeepDonorPaint'))];
      const additions = Object.values(applyModdedRandomizerEquipment(loadouts,{position:'WR'},()=>roll,.10,undefined,{...enabled,modPools:pools})).flat();
      assert.equal(Boolean(worn(loadouts,'NeckWear')),neck);
      assert.equal(worn(loadouts,'FacePaint')!=='KeepDonorPaint',paint);
      assert.equal(additions.filter(change=>change.slots.includes('FacePaint')).length,Number(paint));
    }
  }
  const lineman = [outfit()];
  applyModdedRandomizerEquipment(lineman,{position:'C'},()=>0,.10,undefined,{...mods,modPools:sharedPools()});
  assert.equal(worn(lineman,'NeckWear'),undefined);
});

test('legacy RAW presets keep their choices and rates, and each necklace source can roll separately', () => {
  const stock = defaultPools.raw.neckwear.items[0], necklace = defaultPools.raw.necklaces.items[0];
  const old = {_version:2,raw:{neckwear:{chance:60,items:[stock,necklace],rollGroups:[{chance:17,items:[stock]},{chance:60,items:[necklace]}]}}};
  const migrated = normalizeModPools(old);
  assert.deepEqual(migrated.raw.neckwear,{chance:60,items:[stock],rollGroups:[{chance:17,items:[stock]}]});
  assert.deepEqual(migrated.raw.necklaces,{chance:60,items:[necklace],rollGroups:[{chance:60,items:[necklace]}]});
  for (const source of ['raw','ace']) {
    const loadouts=[outfit()],pools=sharedPools(),category=source==='raw'?'necklaces':'neckwear';
    pools[source][category]={items:[defaultPools[source][category].items[0]],chance:100};
    const changes=applyModdedRandomizerEquipment(loadouts,{position:'WR'},()=>.5,.10,undefined,{...mods,modPools:pools});
    const [name]=pools[source][category].items;
    const [slot]=equipmentItem(name,mods).slots;
    assert.equal(worn(loadouts,slot),name);
    assert.equal(worn(loadouts,slot==='NeckWear'?'Neckpad':'NeckWear'),undefined);
    assert.equal(changes[source].length,1);
  }
});

test('Quickstart uses the position visor roll for every new style and leaves donor visors in place', () => {
  const teams = new Map([[1,'Test Team']]);
  const players = Array.from({length:40},(_,row)=>({isEmpty:false,FirstName:'Test',LastName:String(row),Position:row<20?'FB':'WR',TeamIndex:1,CharacterVisuals:'1010'.padStart(15,'0')+row.toString(2).padStart(17,'0')}));
  const donorVisor='GearVisor_visorDark';
  const visuals=players.map((_,row)=>({isEmpty:false,RawData:raw(asset('Visor',row===0||row===20?donorVisor:'GearVisor_None'))}));
  const options=quickstartSettings({gameday:true,protectOriginalEaPlayers:false,visorFrequencies:{FB:0,WR:100}});
  applyGlobalEquipmentFixes(players,visuals,10,{...options.patcher,helmetFix:false,teamNames:teams,seed:5});
  const equipped=visuals.map(v=>worn(JSON.parse(v.RawData).loadouts,'Visor'));
  assert.equal(equipped[0],donorVisor);
  assert.equal(equipped[20],donorVisor);
  assert.ok(equipped.slice(1,20).every(item=>item==='GearVisor_None'));
  assert.deepEqual(new Set(equipped.slice(21)),new Set([OAKLEY_CLEAR_VISOR,...GAMEDAY_CLEAR_VISORS]));
  const loadouts=[outfit()],pools=sharedPools();
  pools.eljax.visors={items:[...defaultPools.eljax.visors.items],chance:100};
  applyModdedRandomizerEquipment(loadouts,{position:'FB'},()=>.5,.10,undefined,{...options.randomizer,...mods,modPools:pools});
  assert.equal(worn(loadouts,'Visor'),undefined);
});

test('Quickstart chooses mouthpiece style before applying the hanging-brand chance', () => {
  const {patcher}=quickstartSettings({unlocked:true});
  for (const [group,rate,middle] of [['OL',30,.50],['DT',30,.50],['WR',55,.10]]) {
    const profile=patcher.mouthpiecePositions[group];
    assert.deepEqual(patcher.mouthpieceLimits[group],{applicationChance:rate,populationCap:rate});
    assert.equal(rollUnlockedMouthpiece(null,()=>0,false,100,false,profile).type,'mouthguard');
    assert.equal(rollUnlockedMouthpiece(null,()=>middle,false,100,false,profile).type,'pacifier');
    assert.equal(rollUnlockedMouthpiece(null,()=>.99,false,100,false,profile).type,group==='OL'?'pacifier':'hanging');
  }
});

test('donor mouthpiece colors preserve regular styles and unknown donor assets',()=>{
  for(const theme of ['Black','White','Primary','Secondary']){
    assert.match(normalizeMouthpieceColor('GearMouthpiece_PacifierDual_TeamColor',theme),/^GearMouthpiece_PacifierDual_/);
    assert.equal(normalizeMouthpieceColor('CustomMouthguard_Black',theme),'CustomMouthguard_Black');
  }
  const donors=Array.from({length:120},(_,row)=>({row,position:'WR',overall:120-row}));
  const selected=sampleQuickstartDonors(donors);
  assert.equal(selected.length,30);
  assert.deepEqual(selected,[...sampleQuickstartDonors(donors.slice().reverse())]);
  for(const start of [0,30,60,90])assert.ok([7,8].includes(selected.filter(d=>d.row>=start&&d.row<start+30).length));
});

test('donor copies respect mod selections even when every equipment pool is disabled',()=>{
  const player=(row,year)=>({FirstName:'Test',LastName:String(row),Position:'QB',SchoolYear:year,RedshirtStatus:'Eligible',TeamIndex:1,CharacterVisuals:'1010'.padStart(15,'0')+row.toString(2).padStart(17,'0')});
  const outfit=[
    asset('HeadBand','Waist_PlaycallSheet_White'),asset('NeckWear','NeckWear_Raw_Turtleneck_White'),
    asset('FaceWear','FaceGear_BalaclavaOverNose_White'),asset('InnerShirt','Gear_Undershirt_Ace_Compression_White')
  ];
  const players=[player(0,'Freshman'),player(1,'Senior')];
  for(const enabled of [false,true]){
    const visuals=[{RawData:raw()},{RawData:raw(...outfit)}];
    const changes=patchFreshmanEquipment(players,visuals,10,{unlockedItemChance:0,usingUnlockedMod:enabled,usingRawAccessoriesMod:enabled,usingEquipmentTruckMod:enabled,usingAceEquipmentMod:enabled,noDripProfile:false,mixedChance:0,crossMixedChance:0});
    const copied=JSON.parse(changes.changes[0].newRawData).loadouts;
    for(const item of outfit)assert.equal(worn(copied,item.slotType),enabled?item.itemAssetName:undefined);
  }
});

test('No Drip keeps lineman gloves and braces while removing decorative layers independently by outfit',()=>{
  const glove='GearHand_glove_NikeVaporJet8_Black',elbow='ElbowGear_elbowBrace_White',knee='GearKneeBrace_Left';
  for(const position of ['LT','C','DT','LE','RE']){
    const loadouts=[outfit(asset('LeftHandWear',glove),asset('LeftElbowWear',elbow),asset('RightKneeBrace',knee),asset('Towel','Towel_South'),asset('InnerPants','GearLegBase_Socks_Under_Both')),outfit(asset('InnerPants','UnrelatedLegLayer'))];
    applyNoDripEquipment(loadouts,position);
    for(const [slot,item] of [['LeftHandWear',glove],['LeftElbowWear',elbow],['RightKneeBrace',knee],['Towel','Towel_None']])assert.equal(worn(loadouts,slot),item);
    assert.equal(worn(loadouts,'InnerPants'),undefined);
    assert.equal(worn(loadouts.slice(1),'InnerPants'),'UnrelatedLegLayer');
  }
  const receiver=[outfit(asset('LeftHandWear',glove))];
  applyNoDripEquipment(receiver,'WR');assert.equal(worn(receiver,'LeftHandWear'),'GearHand_None');
});

test('a compatible lineman glove pair survives a bare-handed or taped donor',()=>{
  const gloves=['Left','Right'].map(side=>asset(side+'HandWear','GearHand_glove_NikeDTack_Black'));
  for(const replacement of ['GearHand_None','GearHand_tapedHandFinger_Black']){
    const donor={row:7,visuals:{loadouts:[outfit(...gloves.map(element=>({...element,itemAssetName:replacement})))]}};
    for(const position of ['LT','DT','LE']){
      const receiver=[outfit(...structuredClone(gloves))];
      assignCompatibleBrandEquipment(receiver,{position,branding:'Nike'},[donor],[donor],()=>0);
      assert.deepEqual(receiver[0].loadoutElements,gloves);
    }
    const receiver=[outfit(...structuredClone(gloves))];
    assignCompatibleBrandEquipment(receiver,{position:'WR',branding:'Nike'},[donor],[donor],()=>0);
    assert.equal(worn(receiver,'LeftHandWear'),replacement);
  }
});

test('Quickstart limits hanging mouthpieces by position, counts untouched players, and keeps mask fit',()=>{
  const players=Array.from({length:20},(_,row)=>({isEmpty:false,Position:'WR',CharacterVisuals:'1010'.padStart(15,'0')+row.toString(2).padStart(17,'0')}));
  const original='GearMouthpiece_PacifierDualHanging_Black';
  const visuals=players.map((_,row)=>({RawData:raw(asset('MouthWear',original),...(row%2?[asset('FaceWear','FaceGear_BalaclavaOverNose_White')]:[]))}));
  const before=structuredClone(visuals);
  const changes=players.flatMap((_,row)=>row<3?[]:[{target:{row},visualsRow:row}]);
  const originalVisuals=new Map([[4,before[4].RawData]]);
  const report=limitQuickstartHangingMouthpieces({players,visuals,changes,originalVisuals,visualsTableId:10,rosterRows:new Set(players.map((_,row)=>row)),seed:52,settings:{mods:{unlocked:true,protectOriginalEaPlayers:false}}});
  assert.deepEqual(report.WR,{percent:20,total:20,target:4,untouched:3,adjusted:16,after:4});
  assert.deepEqual(visuals.slice(0,3),before.slice(0,3));
  for(const [row,record] of visuals.entries()){
    const item=worn(JSON.parse(record.RawData).loadouts,'MouthWear');
    assert.equal(item,row<=2||row===4?original:row%2?'GearMouthpiece_None':'GearMouthpiece_PacifierDual_Black');
  }
});

test('cutoff slots are apportioned across small teams and both styles count, even on protected players', () => {
  const entries=[];
  for(let teamIndex=0;teamIndex<20;teamIndex++)for(const [position,count] of [['K',1],['P',2],['FS',3],['SS',4],['QB',2]])for(let i=0;i<count;i++){
    const old=teamIndex===0&&i===0&&(['K','FS'].includes(position));
    entries.push({visualsRow:entries.length,teamIndex,position,cohort:'fbs',editable:!old,raw:raw(asset('OuterPants',old?(position==='K'?CUTOFF_PANTS:ACE_MID_LENGTH_CUTOFF):'GearPants_AboveKnee'))});
  }
  const settings={usingAceEquipmentMod:true,cutoffPantsFix:true,cutoffPantsCaps:{QB:20},fillFrequencies:{cutoffPants:true}};
  const plan=buildUniformStylePlan(entries,settings,mulberry32(126));
  const total={};
  for(const entry of entries){
    const group=['K','P'].includes(entry.position)?'K/P':entry.position;
    const count=total[group]??={worn:0,assigned:0,mid:0};
    if(!entry.editable)assert.equal(plan.pants.has(entry.visualsRow),false);
    const newItem=plan.pants.get(entry.visualsRow);
    if(newItem)count.assigned++;
    if(newItem===ACE_MID_LENGTH_CUTOFF)count.mid++;
    if(newItem||!entry.editable)count.worn++;
  }
  assert.deepEqual(Object.values(total).map(group=>group.worn),[12,6,8,8]);
  assert.equal(total['K/P'].mid,0);
  assert.equal(total.FS.mid+total.SS.mid+total.QB.mid,Math.round(.75*(total.FS.assigned+total.SS.assigned+total.QB.assigned)));
  assert.ok(total.QB.mid>0);
  const standard=buildUniformStylePlan(entries,{...settings,cutoffMidLengthPercent:0},mulberry32(126));
  assert.deepEqual(new Set(standard.pants.values()),new Set([CUTOFF_PANTS]));
});
