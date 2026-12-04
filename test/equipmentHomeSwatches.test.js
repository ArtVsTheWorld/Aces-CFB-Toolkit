import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {teamBackgroundColor} from '../src/main/services/teamColors.js';
import {normalizeEquipmentOptions} from '../src/main/tools/equipment/runner.js';
import {equipmentTeamColors,makeEligible} from '../src/main/tools/equipment/shared.js';
import {accessoryNeutral,accessorySwatches} from '../src/main/tools/equipment/teamAccessoryColors.js';
import {applyGlobalEquipmentFixes} from '../src/main/tools/equipment/core/globalFixes.js';
import {defaultTeamAccessoryWeights,teamAccessoryWeights} from '../src/main/tools/equipment/core/recolor.js';
import {createAccessoryThemeRecolorer} from '../src/main/tools/equipment/core/secondaryAccessoryTheme.js';

const stock = (index, asset, name, extra) => ({
  TeamIndex:index, AssetName:asset, UniformAssetName:asset, DisplayName:name, IsTeamBuilder:false,
  TEAM_BACKGROUNDCOLORR:1, TEAM_BACKGROUNDCOLORG:2, TEAM_BACKGROUNDCOLORB:3,
  TEAM_BACKGROUNDCOLORR2:4, TEAM_BACKGROUNDCOLORG2:5, TEAM_BACKGROUNDCOLORB2:6,
  ...extra,
});
const home = (primary,secondary,stockAsset) => ({primary,secondary,source:'stock-home',stockAsset});
const save = source => ({primary:'#010203',secondary:'#040506',source});

test('equipment swatches cross-check stock uniform identity and retain save colors for custom and unknown teams', () => {
  const records = [
    stock(60,'NCAROL','North Carolina',{UniformAssetName:'ncarol'}),
    stock(29,'GEORGA','Georgia'), stock(133,'KENN','Kennesaw State'),
    stock(72,'ducks','Oregon'), stock(36,'IOWAST','Iowa State'), stock(44,'MARSHA','Marshall'),
    stock(0,'AIRFOR','Air Force'), stock(255,'FCSW','FCS West'), stock(255,'FCSNW','FCS Northwest'),
    stock(1,'AKRONX','Replaced Akron',{IsTeamBuilder:true}),
    stock(29,'unverified','Missing Stock Identity'),
    stock(66,'GEORGA','Mismatched Stock Index'),
    stock(29,'GEORGA','Mismatched Uniform',{UniformAssetName:'UNC'}),
  ];
  assert.deepEqual(equipmentTeamColors(records),{
    'north carolina':home('#d1d1e0','#6992c7','ncarol'), georgia:home('#28282c','#b71e2e','georga'),
    'kennesaw state':home('#28282c','#f89205','kenn'), oregon:home('#00723e','#edae07','ducks'),
    'iowa state':home('#812b34','#f0b20d','iowast'), marshall:home('#258051','#28282c','marsha'),
    'air force':home('#284a90','#84878f','airfor'), 'fcs west':home('#b2506a','#28282c','fcsw'),
    'fcs northwest':home('#282e42','#d1d1e0','fcsnw'), 'replaced akron':save('teambuilder'),
    'missing stock identity':save('save-fallback'), 'mismatched stock index':save('save-fallback'),
    'mismatched uniform':save('save-fallback'),
  });
  assert.equal(teamBackgroundColor(records[0]),'#010203');
});

test('accessory and tape views show the same swatches while preserving their own presets and explicit zeros', () => {
  const custom = {white:0,black:5,primary:95,secondary:0};
  const input = {id:'accessory-team-color-0-white',dataset:{accessoryTeam:'georgia',accessoryTeamColor:'white'}};
  const tape = {id:'tape-team-color-0-black',dataset:{tapeTeam:'georgia',tapeColor:'black'}};
  const scope = vm.createContext({
    escapeHtml:value=>value, forceLogoUrl:()=>'', document:{getElementById:()=>null},
    content:{querySelectorAll:selector=>selector.includes('data-accessory-team')?[input]:selector.includes('data-tape-team')?[tape]:[]},
  });
  for(const name of ['team-color-settings.js','presets.js']){
    vm.runInContext(fs.readFileSync(new URL('../src/renderer/'+name,import.meta.url),'utf8'),scope);
  }
  const prepared = {teams:[{name:'Georgia'},{name:'Mystery'}],
    teamColors:{georgia:home('#28282c','#b71e2e'),mystery:save('save-fallback')},
    accessoryColorDefaults:{georgia:{white:95,black:5,primary:0,secondary:0}},
    tapeColorDefaults:{georgia:{white:0,black:100,primary:0,secondary:0}}};
  for (const kind of ['accessory','tape']) {
    const html = scope.teamColorDistributionMarkup(prepared,kind);
    assert.match(html, /fill="#28282c"/);
    assert.match(html, /fill="#b71e2e"/);
    assert.match(html, /fill="#040506"/);
    assert.match(html, /Home jersey unverified/);
    if (kind === 'accessory') {
      assert.match(html, /<option value="\*" data-all-accessory-teams>All Teams<\/option>/);
      assert.match(html, /<option value="georgia" selected>/);
      assert.equal(html.match(/data-apply-accessory-preset/g).length, 1);
      assert.doesNotMatch(html, /Bulk Actions/);
    }
  }
  const settings = scope.presetValues({values:{},teamSelections:{},accessoryColors:{georgia:custom},tapeColors:{georgia:'white'}});
  assert.equal(settings[input.id],'0');
  assert.equal(settings[tape.id],'0');
  const normalized = normalizeEquipmentOptions({unlockedRecolorFix:true,unlockedColorTheme:'team',
    teamAccessoryColors:{Georgia:custom}},false);
  assert.deepEqual(normalized.teamAccessoryColors.georgia,custom);
});

test('approved neutral boundaries and TeamBuilder routes preserve the full 100%',()=>{
  for(const hex of ['#000000','#28282c','#404040'])assert.equal(accessoryNeutral(hex),'black');
  for(const hex of ['#ffffff','#d1d1e0','#d0d0d0'])assert.equal(accessoryNeutral(hex),'white');
  for(const hex of ['#414141','#282e42','#2b3f39','#cecece','#a7a8aa','#ffdba0'])assert.equal(accessoryNeutral(hex),null);
  const builder=(primary,secondary)=>({primary,secondary,source:'teambuilder'});
  assert.deepEqual(defaultTeamAccessoryWeights('Georgia',builder('#123456','#ff9933')),{white:75,black:5,primary:10,secondary:10});
  assert.deepEqual(defaultTeamAccessoryWeights('Georgia',builder('#123456','#28282c')),{white:80,black:0,primary:10,secondary:10});
  assert.deepEqual(defaultTeamAccessoryWeights('Georgia',builder('#28282c','#ffa500')),{white:0,black:0,primary:90,secondary:10});
  assert.deepEqual(defaultTeamAccessoryWeights('Georgia',builder('#d1d1e0','#28282c')),{white:0,black:0,primary:90,secondary:10});
  const saved={white:0,black:100,primary:0,secondary:0};
  assert.deepEqual(teamAccessoryWeights('Georgia',{georgia:saved},home('#28282c','#b71e2e')),saved);
});

test('Patcher uses the current roster team when a player record still names a previous team',()=>{
  const filter=normalizeEquipmentOptions({includedTeams:['Georgia'],protectOriginalEaPlayers:false},false);
  const current={TeamIndex:29};
  const transferIn={TeamIndex:20};
  const transferOut={TeamIndex:29};
  const roster=new Map([[current,'Georgia'],[transferIn,'Georgia'],[transferOut,'East Carolina']]);
  const eligible=makeEligible(filter,new Map([[29,'Georgia'],[20,'East Carolina']]),new Set([29]),undefined,
    record=>roster.get(record));
  assert.deepEqual([current,transferIn,transferOut].map(eligible),[true,true,false]);
});

test('verified stock exceptions and every stock default category use the approved percentages',()=>{
  for (const [index,asset,white,primary,secondary,black] of [
    [29,'GEORGA',60,40,0,0], [43,'lsutigers',0,90,10,0], [60,'NCAROL',0,60,40,0],
    [70,'OKLAST',0,40,20,40], [104,'VANDER',0,50,50,0],
    [65,'NORTHW',60,30,10,0], [122,'TROYST',60,30,10,0], [129,'JVST',60,30,10,0],
    [133,'KENN',10,70,20,0], [2,'ALBAMA',0,80,15,5], [14,'BUFFAL',0,25,65,10],
    [44,'MARSHA',20,40,40,0], [72,'ducks',55,20,20,5],
    [255,'FCSNW',0,25,65,10], [255,'FCSW',20,40,40,0], [255,'FCSE',55,20,20,5],
  ]) {
    const palette=accessorySwatches(stock(index,asset,'Player-facing team name'));
    assert.deepEqual(defaultTeamAccessoryWeights('Player-facing team name',palette),{white,black,primary,secondary},asset);
  }
});

test('Recolor routes fixed and tape neutrals and keeps near-neutral slots out of invalid accent draws',()=>{
  const sleeve='GearArmSleeve_Quarter_sleeveLongUnderarmor_normal_';
  const wrist='GearWrist_wristTapedLite_';
  const outfit=()=>[{loadoutType:'PlayerOnField',loadoutElements:[
    {slotType:'LeftArmWear',itemAssetName:sleeve+'White'},
    {slotType:'RightWristWear',itemAssetName:wrist+'White'},
    {slotType:'Towel',itemAssetName:'Towel_South'},
  ]}];
  const kit=outfit();
  const plain=createAccessoryThemeRecolorer({usingUnlockedMod:true,usingAceEquipmentMod:true});
  const georgia=plain(kit,'black','black',{},()=>0,undefined,home('#28282c','#b71e2e'));
  assert.equal(georgia.theme.mainColor,'primary');
  assert.equal(georgia.tapeColor,'primary');
  assert.deepEqual(kit[0].loadoutElements.map(piece=>piece.itemAssetName),[
    sleeve+'TeamColor',wrist+'TeamColor','Ace_Towel_South_Black',
  ]);
  const accent=createAccessoryThemeRecolorer({usingUnlockedMod:true,secondaryAccessoryTheme:{enabled:true,chance:100,groups:['sleeves']}});
  const unc=accent(outfit(),'secondary','white',{},()=>0,undefined,home('#d1d1e0','#6992c7'));
  assert.equal(unc.theme.mainColor,'secondary');
  assert.equal(unc.theme.accentColor,'primary');
  const muted=accent(outfit(),'black','white',{},()=>0,undefined,home('#28282c','#d1d1e0'));
  assert.equal(muted.theme.mainColor,'primary');
  assert.equal(muted.theme.accentColor,'secondary');
});

test('the pass uses only active mix colors, leaves fixed themes unaccented, and allows Vanderbilt charcoal only over its white Primary',()=>{
  const sleeve='GearArmSleeve_Quarter_sleeveLongUnderarmor_normal_';
  const run=(name,index,asset,mode,weights,seed=0)=>{
    const palette=accessorySwatches(stock(index,asset,name));
    const players=Array.from({length:65},(_,row)=>({
      TeamIndex:index,FirstName:'Test',LastName:String(row),Position:'WR',
      CharacterVisuals:(10).toString(2).padStart(15,'0')+row.toString(2).padStart(17,'0'),
    }));
    const visuals=players.map(()=>({RawData:JSON.stringify({loadouts:[{loadoutType:'PlayerOnField',
      loadoutElements:[{slotType:'LeftArmWear',itemAssetName:sleeve+'White'}]}]})}));
    const {accessoryThemeChanges}=applyGlobalEquipmentFixes(players,visuals,10,{
      unlockedRecolorFix:true,usingUnlockedMod:true,unlockedColorTheme:mode,seed,
      accessoryColorWeights:weights,teamAccessoryColors:mode==='team'&&weights?{[name.toLowerCase()]:weights}:undefined,
      accessoryPalettes:{[name.toLowerCase()]:palette},teamNames:new Map([[index,name]]),
      secondaryAccessoryTheme:{enabled:true,chance:100,groups:['sleeves']},
    });
    assert.equal(accessoryThemeChanges.length,players.length);
    return new Set(accessoryThemeChanges.map(({theme})=>theme.mainColor+'/'+theme.accentColor));
  };
  assert.deepEqual(run('Georgia',29,'GEORGA','team'),new Set(['white/null','primary/white']));
  assert.deepEqual(run('Vanderbilt',104,'VANDER','team'),new Set(['primary/secondary','secondary/null']));
  assert.deepEqual(run('Vanderbilt',104,'VANDER','team',{white:100,black:0,primary:0,secondary:0}),new Set(['primary/null']));
  assert.deepEqual(run('Vanderbilt',104,'VANDER','weighted',{white:50,black:50,primary:0,secondary:0}),
    new Set(['primary/secondary','secondary/null']));
  assert.deepEqual(run('Oregon',72,'ducks','weighted',{white:50,black:0,primary:50,secondary:0}),
    new Set(['white/primary','primary/white']));
  assert.deepEqual(run('Alabama',2,'ALBAMA','weighted',{white:50,black:50,primary:0,secondary:0}),
    new Set(['primary/null','black/null']));
  assert.deepEqual(run('Georgia',29,'GEORGA','black'),new Set(['primary/null']));
  assert.deepEqual(run('Vanderbilt',104,'VANDER','white'),new Set(['primary/null']));
  assert.deepEqual(run('Vanderbilt',104,'VANDER','primary'),new Set(['primary/null']));
  assert.deepEqual(run('Vanderbilt',104,'VANDER','secondary'),new Set(['secondary/null']));
  const even=run('Oregon',72,'ducks','random');
  assert.ok(even.has('primary/white')&&even.has('primary/secondary'));
  assert.ok([...even].every(theme=>!theme.endsWith('/black')&&theme!=='black/white'));
});

test('the Patcher control keeps the saved accent toggle while a fixed color disables it',()=>{
  const enabled={checked:true}, settings={}, note={}, mode={value:'weighted'};
  const fields={'[data-secondary-accessory-enabled]':enabled,'[data-secondary-accessory-settings]':settings,
    '[data-secondary-accessory-fixed-note]':note};
  const root={querySelectorAll:()=>[{querySelector:selector=>fields[selector]}]};
  const scope=vm.createContext({configurationRead:()=>mode});
  const source=fs.readFileSync(new URL('../src/renderer/equipment-pass-settings.js',import.meta.url),'utf8');
  vm.runInContext(source,scope);
  scope.syncSecondaryAccessoryTheme(root);
  assert.deepEqual([enabled.disabled,settings.hidden,note.hidden],[false,false,true]);
  mode.value='black';
  scope.syncSecondaryAccessoryTheme(root);
  assert.deepEqual([enabled.disabled,settings.hidden,note.hidden,enabled.checked],[true,true,false,true]);
  mode.value='team';
  scope.syncSecondaryAccessoryTheme(root);
  assert.deepEqual([enabled.disabled,settings.hidden,note.hidden,enabled.checked],[false,false,true,true]);
});
