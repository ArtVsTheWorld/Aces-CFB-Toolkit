import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {defaultTeamAccessoryWeights,defaultTeamTapeWeights,teamAccessoryWeights,ACCESSORY_RECOLOR_CONTEXT} from '../src/main/tools/equipment/core/recolor.js';
import {applyGlobalEquipmentFixes} from '../src/main/tools/equipment/core/globalFixes.js';
import {quickstartSettings} from '../src/main/tools/equipmentQuickstart/runner.js';
import {normalizeEquipmentOptions} from '../src/main/tools/equipment/runner.js';
import {equipmentColorVariant,equipmentDisplayName} from '../src/main/tools/equipment/catalog.js';

const whiteMix={white:95,black:5,primary:0,secondary:0},blackMix={white:0,black:100,primary:0,secondary:0},schools=['Alabama','Georgia','Nebraska','Penn State','USC'];
const element=(slotType,itemAssetName)=>({slotType,itemAssetName,keep:'metadata'}),glove='GearHand_glove_AdidasAdizero11_white',sleeve='GearArmSleeve_Quarter_sleeveLongUnderarmor_normal_White',shirt='Gear_Undershirt_CompressionTCrewSleeveless_White';
const outfit=()=>[{loadoutType:'PlayerOnField',loadoutElements:[element('LeftHandWear',glove),element('RightHandWear',glove),element('LeftArmWear',sleeve),element('RightArmWear',sleeve),element('InnerShirt',shirt),element('OuterShirt','Gear_JerseyStyle_RolledLow'),element('LeftWristWear','GearWrist_wristTapedLite_TeamColor'),element('RightWristWear','GearWrist_wristTapedLite_TeamColor'),element('LeftSpat','GearSpats_spatThin_TeamColor'),element('RightSpat','GearSpats_spatThin_TeamColor'),element('MouthWear','GearMouthpiece_PacifierDualHanging_Black')]},{loadoutType:'Base',loadoutElements:[element('LeftHandWear',glove),element('LeftArmTattoo','KeepTattoo')]}];
const ref=(row,table=10)=>table.toString(2).padStart(15,'0')+row.toString(2).padStart(17,'0');
const player=row=>({isEmpty:false,FirstName:'Example',LastName:String(row),TeamIndex:1,Position:'WR',SchoolYear:'Junior',CharacterVisuals:ref(row)});
const visual=()=>({isEmpty:false,RawData:JSON.stringify({keep:true,loadouts:outfit()})});
const pick=(loadouts,slot)=>loadouts[0].loadoutElements.find(item=>item.slotType===slot)?.itemAssetName;

test('North Carolina defaults are 90% white and 10% primary in Patcher and Quickstart, without changing saved choices or tape defaults',()=>{
  const mix={white:90,black:0,primary:10,secondary:0};
  for(const settings of [normalizeEquipmentOptions({unlockedRecolorFix:true},false),quickstartSettings({unlocked:true}).patcher])for(const team of ['North Carolina','North Carolina Tar Heels','UNC','UNC Tar Heels','N. Carolina'])assert.deepEqual(teamAccessoryWeights(team,settings.teamAccessoryColors),mix);
  assert.deepEqual(defaultTeamTapeWeights('North Carolina'),whiteMix);
  assert.deepEqual(teamAccessoryWeights('North Carolina',{'north carolina':blackMix}),blackMix);
  assert.deepEqual(defaultTeamAccessoryWeights('NC State'),whiteMix);
});

test('selected schools use the accessory defaults in both tools without replacing tape distributions or explicit accessory choices',()=>{
  for(const settings of [normalizeEquipmentOptions({unlockedRecolorFix:true},false),quickstartSettings({unlocked:true}).patcher])for(const team of schools){
    assert.deepEqual(teamAccessoryWeights(team,settings.teamAccessoryColors),whiteMix);assert.deepEqual(defaultTeamTapeWeights(team),blackMix);
    assert.deepEqual(teamAccessoryWeights(team,{[team.toLowerCase()]:blackMix}),blackMix,'Explicit settings take precedence over defaults');
  }
  for(const team of ['Alabama Crimson Tide','Bama','Georgia Bulldogs','UGA','Penn St.','Penn State Nittany Lions','Southern California','USC Trojans','Nebraska Cornhuskers'])assert.deepEqual(defaultTeamAccessoryWeights(team),whiteMix,team);
  for(const team of ['Army','Missouri','Michigan','Florida','Florida State','Miami'])assert.deepEqual(defaultTeamAccessoryWeights(team),defaultTeamTapeWeights(team),team);
});

test('Patcher editor uses independent accessory and tape defaults',()=>{
  const source=fs.readFileSync(new URL('../src/renderer/team-color-settings.js',import.meta.url),'utf8'),render=vm.runInNewContext(source+';teamColorDistributionMarkup',{escapeHtml:value=>value,forceLogoUrl:()=>''});
  const prepared={teams:schools.map(name=>({name})),tapeColorDefaults:Object.fromEntries(schools.map(name=>[name.toLowerCase(),defaultTeamTapeWeights(name)])),accessoryColorDefaults:Object.fromEntries(schools.map(name=>[name.toLowerCase(),defaultTeamAccessoryWeights(name)]))};
  for(const [kind,expected] of [['accessory',whiteMix],['tape',blackMix]]){
    const markup=render(prepared,kind);for(const color of ['white','black','primary','secondary']){
      const attribute=kind==='tape'?'data-tape-color':'data-accessory-team-color';
      assert.equal([...markup.matchAll(new RegExp(attribute+'="'+color+'"[^>]*value="'+expected[color]+'"','g'))].length,schools.length);
    }
  }
});

test('Quickstart alone uses white wrist tape and black spats; Patcher matching and independent distributions remain usable',()=>{
  for(const team of schools){
    const records=Array.from({length:85},(_,row)=>player(row)),visuals=records.map(()=>{const value=visual(),raw=JSON.parse(value.RawData);for(const item of raw.loadouts[0].loadoutElements)if(['LeftArmWear','RightArmWear'].includes(item.slotType))item.itemAssetName='ArmSleeve_None';value.RawData=JSON.stringify(raw);return value;});
    const result=applyGlobalEquipmentFixes(records,visuals,10,{...quickstartSettings({unlocked:true,protectOriginalEaPlayers:false}).patcher,quickstartTapeDefaults:true,teamNames:new Map([[1,team]]),seed:701});
    assert.ok(result.unlockedRecolorChanges.some(row=>row.colorTheme==='white'));assert.ok(result.unlockedRecolorChanges.some(row=>row.colorTheme==='black'));
    for(const raw of visuals){const loadouts=JSON.parse(raw.RawData).loadouts;
      for(const side of ['Left','Right']){assert.equal(pick(loadouts,side+'WristWear'),'GearWrist_wristTapedLite_White');assert.equal(pick(loadouts,side+'Spat'),'GearSpats_spatThin_Black');}
    }
    const custom=[visual()];applyGlobalEquipmentFixes([player(0)],custom,10,{unlockedRecolorFix:true,unlockedColorTheme:'team',tapeColorMode:'distribution',teamNames:new Map([[1,team]]),teamTapeColors:{[team.toLowerCase()]:{white:100,black:0,primary:0,secondary:0}},seed:701});
    assert.equal(pick(JSON.parse(custom[0].RawData).loadouts,'LeftSpat'),'GearSpats_spatThin_White');
    for(const color of ['white','black','primary','secondary']){
      const patcher=[visual()],options=normalizeEquipmentOptions({unlockedRecolorFix:true,unlockedColorTheme:color,tapeColorMode:'accessory',quickstartTapeDefaults:true},false);
      applyGlobalEquipmentFixes([player(0)],patcher,10,{...options,teamNames:new Map([[1,team]])});
      const loadouts=JSON.parse(patcher[0].RawData).loadouts,token={white:'White',black:'Black',primary:'TeamColor',secondary:'SecondaryColor'}[color];
      for(const side of ['Left','Right']){assert.equal(pick(loadouts,side+'WristWear'),'GearWrist_wristTapedLite_'+token);assert.equal(pick(loadouts,side+'Spat'),'GearSpats_spatThin_'+token);}
    }
  }
});

test('deferred Accessory Recolor sees equipment installed after corrections', () => {
  const records = [player(0), player(1)];
  const visuals = [visual(), visual()];
  const uncovered = JSON.parse(visuals[0].RawData);
  uncovered.loadouts[0].loadoutElements = uncovered.loadouts[0].loadoutElements.filter(item => item.slotType !== 'LeftHandWear');
  visuals[0].RawData = JSON.stringify(uncovered);
  const options = {
    unlockedRecolorFix: true,
    unlockedColorTheme: 'black',
    deferAccessoryRecolor: true,
    eligiblePlayer: record => record === records[0],
  };
  const finish = applyGlobalEquipmentFixes(records, visuals, 10, options);
  const before = visuals[0].RawData;
  const other = visuals[1].RawData;
  assert.equal(finish.unlockedRecolorChanges.length, 0);
  const updated = JSON.parse(before);
  updated.loadouts[0].loadoutElements.push(element('LeftHandWear',glove));
  visuals[0].RawData = JSON.stringify(updated);
  const result = finish.finalizeAccessoryRecolor();
  assert.equal(result.unlockedRecolorPlayersChanged, 1);
  assert.equal(result.visualsChanged, 1);
  assert.equal(pick(JSON.parse(visuals[0].RawData).loadouts, 'LeftHandWear'), equipmentColorVariant(glove, 'black', ACCESSORY_RECOLOR_CONTEXT));
  assert.equal(visuals[1].RawData, other);
  assert.equal(finish.finalizeAccessoryRecolor().unlockedRecolorPlayersChanged, 1);
});

test('Patcher repairs a long-sleeve outfit before trying to recolor its accessories', () => {
  const before = [{
    loadoutType: 'PlayerOnField',
    loadoutElements: [
      element('InnerShirt', 'G_CompressionT_Crew_LongSleeve_NikeHQ_B_GLD'),
      element('LeftWristWear', 'GearWrist_wristTapedLite_TeamColor')
    ]
  }];
  const record = () => ({ isEmpty: false, RawData: JSON.stringify({ loadouts: before }) });
  const colors = { unlockedRecolorFix: true, unlockedColorTheme: 'black' };
  const tapeName = equipmentDisplayName('GearWrist_wristTapedLite_TeamColor', ACCESSORY_RECOLOR_CONTEXT);

  const recolorOnly = record();
  const originalRecolor = applyGlobalEquipmentFixes([player(0)], [recolorOnly], 10, colors);
  assert.equal(originalRecolor.unlockedRecolorPlayersChanged, 1);
  assert.ok(originalRecolor.unlockedRecolorChanges.some(change => change.oldItem.includes(tapeName)));
  assert.equal(pick(JSON.parse(recolorOnly.RawData).loadouts, 'LeftWristWear'), 'GearWrist_wristTapedLite_Black');

  const combined = record();
  const combinedResult = applyGlobalEquipmentFixes([player(0)], [combined], 10, {
    ...colors,
    sleeveCompatibilityFix: true,
  });
  assert.equal(pick(JSON.parse(combined.RawData).loadouts, 'LeftWristWear'), 'GearWrist_None');
  assert.equal(combinedResult.sleeveCompatibilityPlayersChanged, 1);
  assert.ok(combinedResult.unlockedRecolorChanges.every(change => !change.oldItem.includes(tapeName)));
});
