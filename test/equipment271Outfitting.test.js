import assert from 'node:assert/strict';
import test from 'node:test';
import {equipmentItem} from '../src/main/tools/equipment/catalog.js';
import {quickstartSettings, finishQuickstartEquipment} from '../src/main/tools/equipmentQuickstart/runner.js';
import {normalizeEquipmentOptions} from '../src/main/tools/equipment/runner.js';
import {buildUniformStylePlan, DEFAULT_CUTOFF_PANTS_CAPS, DEFAULT_MID_LENGTH_PERCENT} from '../src/main/tools/equipment/core/unlockedUniforms.js';
import {ACE_MID_LENGTH_CUTOFF, CUTOFF_PANTS} from '../src/main/tools/equipment/core/uniformCompatibility.js';
import {accessoryThemePreview, createAccessoryThemeRecolorer} from '../src/main/tools/equipment/core/secondaryAccessoryTheme.js';
import {modPoolDefinitions, normalizeModPools} from '../src/main/tools/equipment/core/modPools.js';
import {applyModdedRandomizerEquipment, mulberry32, patchFreshmanEquipment} from '../src/main/tools/equipment/core/patcher.js';
import {premiumJewelryAllowed} from '../src/main/tools/equipment/core/premiumJewelry.js';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';
import {buildMapperPreview} from '../src/main/tools/equipmentMapper/core.js';

const item = (slotType, itemAssetName) => ({slotType, itemAssetName});
const outfit = (...loadoutElements) => ({loadoutType:'PlayerOnField', loadoutElements});
const raw = (...loadouts) => JSON.stringify({loadouts});
const ace = {usingUnlockedMod:true, usingAceEquipmentMod:true};
const itemAt = (loadout, slot) => loadout.loadoutElements.find(el => el.slotType === slot)?.itemAssetName;
const doubleBlack = 'GearArmSleeve_NikeProDriFitSleeve2a_Black';
const elbowWhite = 'GearArmSleeve_Elbow_armTape_normal_OffWhite';
const compression = 'GearArmSleeve_NikeProDriFitSleeve_White';
const rolled = item('OuterShirt','Gear_JerseyStyle_RolledLow');
const undershirt = item('InnerShirt','Gear_Undershirt_CompressionTCrewSleeveless_White');
const assetColors = asset => equipmentItem(asset)?.semantic.colors;
const ref = row => (10).toString(2).padStart(15,'0') + row.toString(2).padStart(17,'0');
const record = (row, position, overall) => ({isEmpty:false,FirstName:'Test',LastName:String(row),
  Position:position,TeamIndex:1,SchoolYear:row?'Senior':'Freshman',CharacterVisuals:ref(row),
  CharacterBodyType:'Thin',OverallRating:overall,RedshirtStatus:'Eligible'});
const mods = {unlocked:true,ace:true};

test('only AEA Quickstart raises the cutoff targets, with 90% of eligible new picks mid-length and FB always regular', () => {
  const enabled = quickstartSettings(mods).patcher;
  const disabled = quickstartSettings({unlocked:true}).patcher;
  assert.deepEqual(enabled.cutoffPantsCaps,{...DEFAULT_CUTOFF_PANTS_CAPS,CB:60,FS:60,SS:60,WR:60,HB:35,LB:35,QB:25,TE:25,FB:25});
  assert.equal(enabled.cutoffMidLengthPercent,90);
  assert.equal(quickstartSettings({}).patcher.cutoffPantsFix,false);
  for (const settings of [disabled,normalizeEquipmentOptions({...ace,cutoffPantsFix:true},false)]) {
    assert.deepEqual(settings.cutoffPantsCaps,DEFAULT_CUTOFF_PANTS_CAPS);
    assert.equal(settings.cutoffMidLengthPercent,DEFAULT_MID_LENGTH_PERCENT);
  }
  const entries = Object.keys(enabled.cutoffPantsCaps).flatMap(position => Array.from({length:100}, () => position))
    .map((position,visualsRow) => ({visualsRow,position,editable:true,teamIndex:1,cohort:'fbs',
      raw:raw(outfit(item('OuterPants','GearPants_AboveKnee'),rolled,undershirt))}));
  const plan = buildUniformStylePlan(entries,enabled,mulberry32(27));
  const eligibleSelections = [...plan.pants].filter(([row]) => !['FB','EDGE','K/P'].includes(entries[row].position));
  assert.equal(eligibleSelections.filter(([,style])=>style===ACE_MID_LENGTH_CUTOFF).length,Math.round(eligibleSelections.length*.9));
  assert.equal(plan.stats.find(row=>row.group==='FB').cutoffSelected,25);
  assert.ok(entries.filter(e=>e.position==='FB' && plan.pants.has(e.visualsRow)).every(e=>plan.pants.get(e.visualsRow)===CUTOFF_PANTS));
  assert.ok([...plan.pants.values()].includes(CUTOFF_PANTS));
});

test('Quickstart matches a two-tone Double Sleeve to White and preserves a single sleeve', () => {
  const result = [outfit(item('LeftArmWear',elbowWhite),item('RightArmWear',doubleBlack)),
    outfit(item('RightArmWear',compression))];
  const recolor = createAccessoryThemeRecolorer({...ace,pairArmSleeves:true,secondaryAccessoryTheme:{enabled:false,chance:0}});
  const {theme} = recolor(result,'white','white',{},()=>0);
  assert.equal(itemAt(result[0],'LeftArmWear'),elbowWhite);
  assert.deepEqual(assetColors(itemAt(result[0],'RightArmWear')),['white']);
  assert.equal(itemAt(result[1],'LeftArmWear'),undefined);
  assert.equal(itemAt(result[1],'RightArmWear'),compression);
  assert.equal(theme.edits.length,1);
});

test('a sleeve accent colors both sides, or leaves the matching main pair when an alternate cannot use the accent', () => {
  const recolor = createAccessoryThemeRecolorer({...ace,pairArmSleeves:true,
    secondaryAccessoryTheme:{enabled:true,chance:100,groups:['sleeves']}});
  const both = () => outfit(item('LeftArmWear',elbowWhite),item('RightArmWear',doubleBlack));
  const successful = [both()];
  const whiteAccent = recolor(successful,'primary','white',{},()=>0);
  assert.ok(successful[0].loadoutElements.every(e=>assetColors(e.itemAssetName).join()==='white'));
  assert.deepEqual(accessoryThemePreview(whiteAccent.theme,raw(...successful)).groups,['Arm sleeves']);
  const blocked = [both(),outfit(item('RightArmWear',doubleBlack))];
  const unlockedOnly = createAccessoryThemeRecolorer({usingUnlockedMod:true,pairArmSleeves:true,
    secondaryAccessoryTheme:{enabled:true,chance:100,groups:['sleeves']}});
  const mainOnly = unlockedOnly(blocked,'primary','white',{},()=>0);
  assert.ok(blocked[0].loadoutElements.every(e=>assetColors(e.itemAssetName).join()==='primary'));
  assert.equal(itemAt(blocked[1],'LeftArmWear'),undefined);
  assert.match(accessoryThemePreview(mainOnly.theme,raw(...blocked)).note,/accent could not be matched/);
});

test('Unlocked Elbow Sleeves are selectable but start off in new settings and chance-only legacy presets', () => {
  const pool=modPoolDefinitions().unlocked.find(category=>category.id==='armSleeves');
  const elbows=pool.items.filter(i=>i.displayName.startsWith('Elbow Sleeve')).map(i=>i.itemName);
  assert.equal(elbows.length,4);
  for (const pools of [normalizeModPools(),quickstartSettings(mods).randomizer.modPools,
    normalizeModPools({unlocked:{armSleeves:{chance:41}}})]) {
    assert.ok(elbows.every(asset=>!pools.unlocked.armSleeves.items.includes(asset)));
  }
  const saved={unlocked:{armSleeves:{chance:42,items:elbows}}};
  assert.deepEqual(normalizeModPools(saved).unlocked.armSleeves,saved.unlocked.armSleeves);
});

const emptyPools = () => Object.fromEntries(Object.entries(modPoolDefinitions(ace)).map(([source, categories]) => [
  source,Object.fromEntries(categories.map(category=>[category.id,{chance:0,items:[]}]))
]));
const goldWatch = 'GearWrist_Ace_IntegratedGold';
const icedWatch = 'GearWrist_Ace_IcedDayDate';
const cuban = 'GearNeckpad_Ace_NP_thinicedcuban';
const diamond = 'GearNeckpad_Raw_DiamondNecklace';
const earrings = 'FaceMarks_RawDiamondStudEarrings';
test('premium direct rolls use recipient OVR across watches, AEA chains, RAW jewelry and earring combinations', () => {
  for (const [source,asset] of [['ace',goldWatch],['ace',icedWatch],['ace',cuban],['raw',diamond],['raw','FaceMarks_RawEarringsCombo_EyePaint']]) {
    const category = modPoolDefinitions(ace)[source].find(c => c.items.some(i => i.itemName === asset));
    const pools = emptyPools();
    pools[source][category.id]={chance:100,items:[asset]};
    for (const overall of [84,85]) {
      const gear=[outfit()];
      applyModdedRandomizerEquipment(gear,{position:'WR',overall},mulberry32(271),1,undefined,
        {...ace,usingRawAccessoriesMod:source==='raw',modPools:pools});
      assert.equal(gear[0].loadoutElements.some(i=>i.itemAssetName===asset),overall===85,asset);
    }
  }
  assert.ok(premiumJewelryAllowed('GearWrist_Ace_Applewatch',84));
  assert.ok(premiumJewelryAllowed('GearFootwear_shoe_low_NikeDiamondTurf93',84));
  assert.ok(!premiumJewelryAllowed('GearNeckpad_OriginalGoldCuban',84));
});

test('full and mixed donors cannot bypass premium OVR, while Mapper may assign a premium watch at 84', () => {
  const donorGear=[item('LeftWristWear',goldWatch),item('RightWristWear',icedWatch),item('Neckpad',cuban),item('FacePaint',earrings)];
  for (const overall of [84,85]) for (const mixedChance of [0,1]) {
    const players=[record(0,'WR',overall),record(1,'WR',98)];
    const visuals=[{RawData:raw(outfit())},{RawData:raw(outfit(...donorGear))}];
    const result = patchFreshmanEquipment(players,visuals,10,{...ace,usingRawAccessoriesMod:true,
      mixedChance,crossMixedChance:0,eligiblePlayer:r=>r===players[0],protectOriginalEaPlayers:false,apply:true});
    assert.equal(result.changes.length,1);
    const [after]=JSON.parse(visuals[0].RawData).loadouts;
    for (const piece of donorGear) assert.equal(itemAt(after,piece.slotType),overall===85?piece.itemAssetName:undefined);
  }
  const library=mapperCatalog({confirmed:true,unlocked:true,ace:true});
  const player={row:1,visualRow:1,position:'WR',team:'Test',player:'Test Player',overall:84,rawData:raw(outfit())};
  const result=buildMapperPreview([player],library,[{action:'copy',replacementId:'catalog:LeftWristWear:'+goldWatch,scope:'all'}]);
  assert.equal(result.changes.length,1);
});

test('Quickstart strips towels from donated cutoffs, including base-only runs and specialists', () => {
  const before = raw(outfit(item('OuterPants','GearPants_AboveKnee'),rolled,undershirt));
  const players=[record(0,'WR',84),record(1,'K',84),record(2,'WR',84)];
  const afterDonor=raw(outfit(item('OuterPants',CUTOFF_PANTS),rolled,undershirt,item('Towel','Towel_South')));
  const visuals=players.map(()=>({isEmpty:false,RawData:afterDonor}));
  const changes=players.slice(0,2).map((_,row)=>({target:{row},visualsRow:row}));
  const {fixes}=finishQuickstartEquipment({players,visuals,visualsTableId:10,settings:quickstartSettings({protectOriginalEaPlayers:false}),
    changes,seed:27,rosterRows:new Set([0,1,2]),teamNames:new Map([[1,'Test']]),dynastyId:'test',
    originalVisuals:new Map(players.map((_,row)=>[row,before]))});
  assert.deepEqual(fixes.cutoffPantsChanges.filter(c=>c.kind==='cutoff-towel').map(c=>c.row),[0,1]);
  for (const row of [0,1]) assert.equal(itemAt(JSON.parse(visuals[row].RawData).loadouts[0],'Towel'),undefined);
  assert.equal(visuals[2].RawData,afterDonor);
});
