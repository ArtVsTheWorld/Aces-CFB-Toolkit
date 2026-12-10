import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseRef, sf } from '../src/main/tools/equipment/openSave.js';
import { loadEquipmentTables, snapshotVisualRawData } from '../src/main/tools/equipment/shared.js';
import { QuickstartMemory } from '../src/main/services/quickstartMemory.js';
import { ReportService } from '../src/main/services/reports.js';
import { takePlan } from '../src/main/tools/jersey/planStore.js';
import { equipmentColorVariant, equipmentItem } from '../src/main/tools/equipment/catalog.js';
import { ACCESSORY_RECOLOR_CONTEXT } from '../src/main/tools/equipment/core/recolor.js';
import { accessoryThemePreview, createAccessoryThemeRecolorer } from '../src/main/tools/equipment/core/secondaryAccessoryTheme.js';
import { undershirtSleeveMatcher } from '../src/main/tools/equipment/core/undershirtSleeves.js';
import { groupPatcherPreviewRows } from '../src/main/tools/equipment/preview.js';
import { normalizeEquipmentOptions, runEquipmentPatcher } from '../src/main/tools/equipment/runner.js';
import { quickstartSettings, runEquipmentQuickstart } from '../src/main/tools/equipmentQuickstart/runner.js';
import SecondaryAccessoryTheme from '../src/shared/secondaryAccessoryTheme.cjs';

const allGroups = ['undershirt', 'wrist', 'elbow', 'sleeves', 'legs', 'gloves'];
const assets = {
  shirt: 'Gear_Undershirt_CompressionTCrewSleeveless_White',
  neck: 'NeckWear_Turtleneck_Tight_White',
  sleeve: 'GearArmSleeve_Quarter_sleeveLongUnderarmor_normal_White',
  wrist: 'GearWrist_wristBandNormal_White',
  elbow: 'ElbowGear_elbowSweatbandFull_White',
  legs: 'GearLegBase_Socks_Under_Both_White',
  gloves: 'GearHand_glove_AdidasAdizero11_white',
  tape: 'GearWrist_wristTapedLite_White',
};
const outfit = entries => ({ loadoutType: 'PlayerOnField', loadoutElements: Object.entries(entries)
  .map(([slotType, itemAssetName]) => ({ slotType, itemAssetName, keep: 'metadata' })) });
const get = (loadout, slot) => loadout.loadoutElements.find(item => item.slotType === slot)?.itemAssetName;
const color = (asset, theme) => equipmentColorVariant(asset, theme, ACCESSORY_RECOLOR_CONTEXT);
const sequence = (...rolls) => () => {
  assert.ok(rolls.length, 'Unexpected extra roll');
  return rolls.shift();
};
const recolor = (settings, loadouts, main, random, tape = main) => {
  const apply = createAccessoryThemeRecolorer({ usingUnlockedMod: true, secondaryAccessoryTheme: settings });
  return apply(loadouts, main, tape, {}, random).theme;
};
const preview = (theme, loadouts) => accessoryThemePreview(theme, JSON.stringify({ loadouts }));

test('Unlocked main and accent colors map stock leg layers without swapping sides or collapsing Variant 2', () => {
  const families = [
    ['GearLegBase_Socks_Under_Both', 'GearLegBase_Socks_Under_Both', ''],
    ['GearLegsBase_leftsleeve', 'GearLegsBase_LeftSleeve', ''],
    ['GearLegsBase_rightsleeve', 'GearLegsBase_RightSleeve', ''],
    ['GearLegBase_Socks_Under_Both_Black2', 'GearLegBase_Socks_Under_Both', '2'],
  ];
  const colors = { white:'White', black:'Black', primary:'Primary', secondary:'Secondary' };
  const mods = { usingUnlockedMod:true };
  const mainOnly = createAccessoryThemeRecolorer(mods);
  const legsOnly = { enabled:true, chance:100, groups:['legs'] };
  const accent = createAccessoryThemeRecolorer({ ...mods, secondaryAccessoryTheme:legsOnly });
  for (const [original, family, suffix] of families) {
    for (const asset of new Set([original, original.toLowerCase()])) {
      for (const [theme, name] of Object.entries(colors)) {
        const loadouts = [outfit({ InnerPants:asset })];
        mainOnly(loadouts,theme,theme,{},sequence());
        assert.equal(get(loadouts[0],'InnerPants'),family+'_'+name+suffix);
      }
      for (const [roll, color] of [[0,'primary'], [.99,'secondary']]) {
        const loadouts = [outfit({ InnerPants:asset })];
        const { theme } = accent(loadouts,'white','white',{},sequence(0,roll,0,0));
        assert.deepEqual(preview(theme,loadouts),{ mainColor:'white', accentColor:color, groups:['Leg base layer'] });
        assert.equal(get(loadouts[0],'InnerPants'),family+'_'+colors[color]+suffix);
        assert.equal(loadouts[0].loadoutElements[0].keep,'metadata');
      }
    }
  }
  for (const context of [{}, { usingUnlockedMod:true, installedSources:{ unlocked:false } }]) {
    const noUnlocked = createAccessoryThemeRecolorer({ ...context, secondaryAccessoryTheme:legsOnly });
    for (const [asset] of families.slice(0,3)) {
      const loadouts = [outfit({ InnerPants:asset.toLowerCase() })];
      const original = structuredClone(loadouts);
      const { theme } = noUnlocked(loadouts,'white','white',{},sequence(0,0));
      assert.deepEqual(loadouts,original);
      assert.deepEqual(preview(theme,loadouts),{ mainColor:'white', accentColor:null, groups:[] });
    }
  }
});

test('Quickstart starts enabled at 30% and Patcher starts disabled with the same chance', () => {
  const quickstart = settings => quickstartSettings({ unlocked: true, secondaryAccessoryTheme: settings }).patcher.secondaryAccessoryTheme;
  const patcher = settings => normalizeEquipmentOptions({ unlockedRecolorFix: true, secondaryAccessoryTheme: settings }, false).secondaryAccessoryTheme;
  const defaults = { gloves:3, undershirt:3, sleeves:2, elbow:2, wrist:1, legs:1 };
  const allOff = Object.fromEntries(allGroups.map(id => [id, 0]));
  assert.deepEqual(quickstart(), { enabled: true, chance: 30, weights: defaults });
  assert.deepEqual(patcher(), { enabled: false, chance: 30, weights: defaults });
  for (const read of [quickstart, patcher]) {
    assert.deepEqual(read({ enabled: false, chance: 0, groups: [] }), { enabled: false, chance: 0, weights: allOff });
    assert.deepEqual(read({ enabled: true, chance: 0, groups: ['legs'] }), { enabled: true, chance: 0, weights: { ...allOff, legs:1 } });
    assert.deepEqual(read({ enabled: false, chance: 10, weights: { gloves:0, legs:4 } }),
      { enabled: false, chance: 10, weights: { ...defaults, gloves:0, legs:4 } });
    assert.deepEqual(read({ groups: ['legs'], weights: { gloves:5 } }).weights, { ...allOff, legs:1 });
    assert.throws(() => read({ chance: -1 }), /chance/);
    assert.throws(() => read({ groups: ['cleats'] }), /groups/);
    for (const weights of [null, [], {gloves:-1}, {wrist:1.5}, {legs:'2'}, {tape:1}]) {
      assert.throws(() => read({ weights }), /weights/);
    }
  }
});

test('saved checkbox controls migrate independently and preserve newer weights, Off, and zero chance', () => {
  const values = {
    'quickstart-secondary-accessory-enabled':false,
    'quickstart-secondary-accessory-chance':'0',
    'quickstart-secondary-accessory-gloves':false,
    'quickstart-secondary-accessory-undershirt':true,
    'patcher-secondary-accessory-chance':'10',
    'patcher-secondary-accessory-legs':true,
    'patcher-secondary-accessory-weight-legs':'0',
  };
  SecondaryAccessoryTheme.migrateControlValues(values);
  assert.deepEqual(values, {
    'quickstart-secondary-accessory-enabled':false,
    'quickstart-secondary-accessory-chance':'0',
    'quickstart-secondary-accessory-weight-gloves':'0',
    'quickstart-secondary-accessory-weight-undershirt':'3',
    'patcher-secondary-accessory-chance':'10',
    'patcher-secondary-accessory-weight-legs':'0',
  });
  const saved = structuredClone(values);
  SecondaryAccessoryTheme.migrateControlValues(values);
  assert.deepEqual(values,saved);
});

test('one accent roll per player honors 0%, the chance boundary, and 100%', () => {
  const run = (settings, random) => {
    const loadouts = [outfit({ LeftWristWear: assets.wrist }), outfit({ RightWristWear: assets.wrist })];
    return preview(recolor(settings, loadouts, 'white', random), loadouts);
  };
  assert.equal(run({ enabled: false, chance: 100 }, sequence()).accentColor, null);
  assert.equal(run({ enabled: true, chance: 0 }, sequence()).accentColor, null);
  assert.equal(run({ enabled: true, chance: 10 }, sequence(.1)).accentColor, null);
  assert.deepEqual(run({ enabled: true, chance: 10 }, sequence(.09999, 0, 0, 0)),
    { mainColor: 'white', accentColor: 'primary', groups: ['Wrist accessories'] });
  assert.equal(run({ enabled: true, chance: 100 }, sequence(.99999, .9, 0, 0)).accentColor, 'secondary');
});

test('the accent palette excludes Black and the main color and preserves opted-out gloves and the tape setting', () => {
  for (const [main, palette] of [
    ['white', ['primary', 'secondary']], ['black', ['primary', 'secondary']],
    ['primary', ['white', 'secondary']], ['secondary', ['white', 'primary']],
  ]) for (const [index, accent] of palette.entries()) {
    const loadouts = [
      outfit({ LeftWristWear: assets.wrist, RightWristWear: assets.wrist, LeftHandWear: assets.gloves }),
      outfit({ LeftWristWear: assets.tape }),
    ];
    const theme = recolor({ enabled: true, chance: 100, groups: ['wrist'] }, loadouts, main, sequence(0, index / 2, 0, 0), 'black');
    assert.equal(theme.accentColor, accent);
    assert.equal(get(loadouts[0], 'LeftWristWear'), color(assets.wrist, accent));
    assert.equal(get(loadouts[0], 'RightWristWear'), color(assets.wrist, accent));
    assert.equal(get(loadouts[0], 'LeftHandWear'), color(assets.gloves, main));
    assert.equal(get(loadouts[1], 'LeftWristWear'), color(assets.tape, 'black'));
  }
});

test('all six compatible groups can be selected independently, but one player gets at most three', () => {
  const create = () => [
    outfit({ OuterShirt: 'Gear_JerseyStyle_RolledLow', InnerShirt: assets.shirt, NeckWear: assets.neck, LeftWristWear: assets.wrist, RightWristWear: assets.wrist,
      LeftElbowWear: assets.elbow, RightElbowWear: assets.elbow, InnerPants: assets.legs }),
    outfit({ LeftArmWear: assets.sleeve, RightArmWear: assets.sleeve, LeftHandWear: assets.gloves, RightHandWear: assets.gloves }),
    outfit({ RightHandWear: 'GearHand_None' }),
  ];
  for (const group of allGroups) {
    const loadouts = create();
    const theme = recolor({ enabled: true, chance: 100, groups: [group] }, loadouts, 'white', sequence(0, 0, 0, 0));
    assert.deepEqual(Object.keys(theme.groups), [group]);
    assert.equal(theme.groups[group].length, group === 'legs' ? 1 : 2);
  }
  for (const [roll, count] of [[.01, 1], [.5, 2], [.99, 3]]) {
    const loadouts = create();
    const original = structuredClone(loadouts);
    const theme = recolor({ enabled: true, chance: 100 }, loadouts, 'white', sequence(0, .99, roll, ...Array(count).fill(0)));
    assert.equal(Object.keys(theme.groups).length, count);
    assert.equal(theme.accentColor, 'secondary');
    assert.ok(Object.values(theme.groups).flat().every(piece => /Secondary/i.test(piece.asset)));
    for (const [index, loadout] of loadouts.entries()) assert.deepEqual(
      loadout.loadoutElements.map(({ itemAssetName, ...other }) => other),
      original[index].loadoutElements.map(({ itemAssetName, ...other }) => other),
    );
    assert.equal(get(loadouts[2], 'RightHandWear'), 'GearHand_None');
  }
});

test('a weight of three wins three times as many one-group draws as a weight of one', () => {
  const picked = {gloves:0, legs:0};
  const settings = {enabled:true,chance:100,groups:['gloves','legs'],weights:{gloves:3,legs:1}};
  for (let draw = 0; draw < 400; draw++) {
    const loadouts = [outfit({LeftHandWear:assets.gloves, InnerPants:assets.legs})];
    const theme = recolor(settings,loadouts,'white',sequence(0,0,0,(draw+.5)/400));
    picked[Object.keys(theme.groups)[0]]++;
  }
  assert.deepEqual(picked,{gloves:300,legs:100});
  const loadouts = [outfit({LeftHandWear:assets.gloves, InnerPants:assets.legs})];
  assert.deepEqual(Object.keys(recolor(settings,loadouts,'white',sequence(0,0,.99,0,0)).groups),['gloves','legs']);
});

test('zero weights leave out the group without affecting main undershirt and turtleneck matching', () => {
  const gear = () => [outfit({OuterShirt:'Gear_JerseyStyle_RolledLow',InnerShirt:assets.shirt,NeckWear:assets.neck,
    LeftHandWear:assets.gloves,InnerPants:assets.legs})];
  const weights = Object.fromEntries(allGroups.map(id => [id, 0]));
  const noAccent = gear();
  assert.equal(recolor({enabled:true,chance:100,weights},noAccent,'black',sequence()).accentColor,null);
  assert.equal(get(noAccent[0],'InnerShirt'),color(assets.shirt,'black'));
  assert.equal(get(noAccent[0],'NeckWear'),color(assets.neck,'black'));
  const onlyGloves = gear();
  const result = recolor({enabled:true,chance:100,weights:{...weights,gloves:3}},onlyGloves,'black',sequence(0,0,0,0));
  assert.deepEqual(Object.keys(result.groups),['gloves']);
  assert.equal(get(onlyGloves[0],'InnerShirt'),color(assets.shirt,'black'));
  assert.equal(get(onlyGloves[0],'NeckWear'),color(assets.neck,'black'));
});

test('glove accents recolor both gloves and preserve hand tape and empty slots', () => {
  const loadouts = [
    outfit({ LeftHandWear: assets.gloves, RightHandWear: assets.gloves }),
    outfit({ LeftHandWear: assets.gloves, RightHandWear: 'GearHand_taped_White' }),
    outfit({ LeftHandWear: 'GearHand_None', RightHandWear: assets.gloves }),
  ];
  const theme = recolor({ enabled: true, chance: 100, groups: ['gloves'] }, loadouts, 'white', sequence(0, 0, 0, 0));
  assert.deepEqual(preview(theme, loadouts).groups, ['Gloves']);
  for (const [index, slot] of [[0, 'LeftHandWear'], [0, 'RightHandWear'], [1, 'LeftHandWear'], [2, 'RightHandWear']]) {
    assert.equal(get(loadouts[index], slot), color(assets.gloves, 'primary'));
  }
  assert.equal(get(loadouts[1], 'RightHandWear'), 'GearHand_taped_White');
  assert.equal(get(loadouts[2], 'LeftHandWear'), 'GearHand_None');
});

test('an unsupported variant leaves a paired group on the main color and leaves a lone turtleneck on the main color', () => {
  const stock = outfit({ OuterShirt: 'Gear_JerseyStyle_RolledLow', InnerShirt: assets.shirt, NeckWear: 'NeckWear_Turtleneck_Tight3' });
  const lone = outfit({ NeckWear: assets.neck });
  const arms = outfit({ LeftWristWear: assets.wrist, RightWristWear: 'Unverified_Wrist' });
  const loadouts = [stock, lone, arms];
  const theme = recolor({ enabled: true, chance: 100 }, loadouts, 'primary', sequence(0, .99));
  assert.equal(theme.accentColor, null);
  assert.equal(get(stock, 'InnerShirt'), color(assets.shirt, 'primary'));
  assert.equal(get(stock, 'NeckWear'), 'NeckWear_Turtleneck_Tight3');
  assert.equal(get(lone, 'NeckWear'), color(assets.neck, 'primary'));
  assert.equal(get(arms, 'LeftWristWear'), color(assets.wrist, 'primary'));
  assert.equal(get(arms, 'RightWristWear'), 'Unverified_Wrist');
});

test('the turtleneck follows the final shirt even when Off, when the accent misses, and when the main has no shared variant', () => {
  for (const [settings, random, expected] of [
    [{ enabled: false }, sequence(), 'black'],
    [{ enabled: true, chance: 10 }, sequence(.2), 'black'],
    [{ enabled: true, chance: 100, groups: ['undershirt'] }, sequence(0, .99, 0, 0), 'secondary'],
  ]) {
    const loadouts = [outfit({ OuterShirt: 'Gear_JerseyStyle_RolledLow', InnerShirt: assets.shirt, NeckWear: assets.neck })];
    recolor(settings, loadouts, 'black', random);
    assert.equal(get(loadouts[0], 'InnerShirt'), color(assets.shirt, expected));
    assert.equal(get(loadouts[0], 'NeckWear'), color(assets.neck, expected));
  }
  const loadouts = [outfit({ OuterShirt: 'Gear_JerseyStyle_RolledLow', InnerShirt: color(assets.shirt, 'primary'), NeckWear: 'NeckWear_Turtleneck_Tight3' })];
  const theme = recolor({ enabled: false }, loadouts, 'black', sequence());
  assert.equal(get(loadouts[0], 'InnerShirt'), color(assets.shirt, 'primary'));
  assert.equal(get(loadouts[0], 'NeckWear'), 'NeckWear_Turtleneck_Tight3');
  assert.equal(preview(theme, loadouts).note, undefined);
});

const linkedSleeveFamilies = [
  ['GearArmSleeve_Quarter_sleeveLongUnderarmor_normal', 'SecondaryColor'],
  ['GearArmSleeve_Ace_Shortest', 'SecondaryColor'],
  ['GearArmSleeve_Undershirt_sleeveLongUnderarmor_normal', 'Secondary'],
  ['GearArmSleeve_Baggy', 'SecondaryColor'],
  ['GearArmSleeve_Full_sleeveLongUnderarmor_normal', 'SecondaryColor'],
  ['GearArmSleeve_CompressionRolledUpShirt', 'SecondaryColor'],
];

test('all six sleeve families follow a main or accent shirt color without changing sides or style', () => {
  const mods = {usingUnlockedMod:true,usingAceEquipmentMod:true};
  const shirt = 'Gear_Undershirt_Ace_Compression_White';
  for (const [stem,secondary] of linkedSleeveFamilies) {
    const otherSleeve = 'GearArmSleeve_Baggy';
    for (const side of ['LeftArmWear','RightArmWear']) {
      for (const [target,suffix] of [['white','White'],['black','Black'],['primary','TeamColor'],['secondary',secondary]]) {
        const start = target === 'black' ? 'White' : 'Black';
        const before = outfit({InnerShirt:shirt,[side]:stem+'_'+start});
        const loadouts = [before];
        const recolor = createAccessoryThemeRecolorer({...mods,pairArmSleeves:true});
        recolor(loadouts,target,target,{},sequence());
        assert.equal(get(before,'InnerShirt'),equipmentColorVariant(shirt,target,mods));
        assert.equal(get(before,side),stem+'_'+suffix);
        assert.equal(before.loadoutElements.length,2);
        assert.ok(before.loadoutElements.every(item=>item.keep==='metadata'));
      }
      const opposite = side === 'LeftArmWear' ? 'RightArmWear' : 'LeftArmWear';
      const pair = outfit({InnerShirt:shirt,[side]:stem+'_White',[opposite]:otherSleeve+'_Black'});
      const recolor = createAccessoryThemeRecolorer({...mods,pairArmSleeves:true,
        secondaryAccessoryTheme:{enabled:true,chance:100,groups:['undershirt','sleeves']}});
      const {theme} = recolor([pair],'black','black',{},sequence(0,.99,0,0));
      assert.deepEqual(Object.keys(theme.groups),['undershirt']);
      assert.equal(theme.accentColor,'secondary');
      assert.equal(get(pair,side),stem+'_'+secondary);
      assert.equal(get(pair,opposite),otherSleeve+'_SecondaryColor');
      assert.equal(get(pair,'InnerShirt'),equipmentColorVariant(shirt,'secondary',mods));
    }
  }
});

test('linked sleeves stay with a selected or accented shirt while arm tape and unrelated sleeves keep their controls', () => {
  const tape = 'GearArmSleeve_Quarter_armTape_normal_TeamColor';
  const shirt = color(assets.shirt,'primary');
  const withShirt = outfit({InnerShirt:shirt,LeftArmWear:assets.sleeve,RightArmWear:tape});
  const noShirt = outfit({InnerShirt:'Undershirt_None',RightArmWear:assets.sleeve});
  const apply = createAccessoryThemeRecolorer({usingUnlockedMod:true,
    secondaryAccessoryTheme:{enabled:true,chance:100,groups:['sleeves']}});
  const {theme} = apply([withShirt,noShirt],'white','white',{},sequence(0,.99,0,0),new Set([shirt]));
  assert.equal(get(withShirt,'InnerShirt'),shirt);
  assert.equal(get(withShirt,'LeftArmWear'),color(assets.sleeve,'primary'));
  assert.equal(get(withShirt,'RightArmWear'),equipmentColorVariant(tape,'white',{usingUnlockedMod:true}));
  assert.equal(get(noShirt,'RightArmWear'),color(assets.sleeve,'secondary'));
  assert.deepEqual(Object.keys(theme.groups),['sleeves']);
  assert.deepEqual(theme.groups.sleeves.map(piece=>piece.loadout),[1]);

  const other = 'GearArmSleeve_Half_sleeveLongUnderarmor_normal_White';
  const mixed = outfit({InnerShirt:assets.shirt,LeftArmWear:assets.sleeve,RightArmWear:other});
  const mixedTheme = apply([mixed],'white','white',{},sequence(0,.99,0,0)).theme;
  assert.equal(get(mixed,'LeftArmWear'),assets.sleeve);
  assert.equal(get(mixed,'RightArmWear'),color(other,'secondary'));
  assert.deepEqual(Object.keys(mixedTheme.groups),['sleeves']);
});

test('an unavailable sleeve variant keeps its original color without blocking the shirt accent', () => {
  const unavailable = 'GearArmSleeve_Ace_Shortest_TeamColor';
  const negative = outfit({OuterShirt:'Gear_JerseyStyle_RolledLow',InnerShirt:assets.shirt,LeftArmWear:unavailable,RightArmWear:assets.sleeve});
  const apply = createAccessoryThemeRecolorer({usingUnlockedMod:true,usingAceEquipmentMod:true,
    installedSources:{unlocked:true,ace:false}, secondaryAccessoryTheme:{enabled:true,chance:100,groups:['undershirt']}});
  const {theme} = apply([negative],'white','white',{},sequence(0,.99,0,0));
  assert.equal(get(negative,'LeftArmWear'),unavailable);
  assert.equal(get(negative,'RightArmWear'),color(assets.sleeve,'secondary'));
  assert.equal(get(negative,'InnerShirt'),color(assets.shirt,'secondary'));
  assert.match(preview(theme,[negative]).note,/Left sleeve kept.*no verified Team secondary variant/);
  negative.loadoutElements = negative.loadoutElements.filter(item=>item.slotType!=='InnerShirt');
  assert.equal(preview(theme,[negative]).note,undefined);

  const unknownShirt = outfit({InnerShirt:'Gear_Undershirt_Hoodie',LeftArmWear:assets.sleeve});
  const before = structuredClone(unknownShirt);
  const unknown = apply([unknownShirt],'black','black',{},sequence(0,0)).theme;
  assert.deepEqual(unknownShirt,before);
  assert.match(preview(unknown,[unknownShirt]).note,/undershirt’s final color could not be verified/);
});

test('unchangeable pairs have a Preview reason and an accent removed later is omitted', () => {
  const loadouts = [outfit({ OuterShirt: 'Gear_JerseyStyle_RolledLow', InnerShirt: assets.shirt, NeckWear: 'GearNeckpad_TurtleSmooth2', InnerPants: assets.legs })];
  const theme = recolor({ enabled: true, chance: 100 }, loadouts, 'black', sequence(0, 0, 0, 0));
  assert.equal(get(loadouts[0], 'InnerShirt'), assets.shirt);
  assert.equal(get(loadouts[0], 'NeckWear'), 'GearNeckpad_TurtleSmooth2');
  assert.deepEqual(preview(theme, loadouts).groups, ['Leg base layer']);
  loadouts[0].loadoutElements.pop();
  const reviewed = preview(theme, loadouts);
  assert.equal(reviewed.accentColor, null);
  assert.deepEqual(reviewed.groups, []);
  assert.match(reviewed.note, /verified shared cloth color/);
  const [player] = groupPatcherPreviewRows([], [{ row: 11, player: 'Example Receiver', accessoryTheme: reviewed }]);
  assert.equal(player.row, 11);
  assert.deepEqual(player.changes, []);
  assert.equal(player.accessoryTheme.note, reviewed.note);
});

const fixture = path.resolve('../EXAMPLE SAVES VANILLA GAME/DYNASTY-LSUTESTSAVEPRESZN');
const schemaPath = path.resolve('resources/engine-data/C27_486_6.gz');
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('native Patcher and Quickstart accent previews survive backed-up Apply and reopen', {
  skip: !fs.existsSync(fixture) || !fs.existsSync(schemaPath), timeout: 180000,
}, async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cfb-secondary-theme-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const sourceHash = hash(fixture);
  const scope = { includedTeams: ['LSU'], protectOriginalEaPlayers: false,
    secondaryAccessoryTheme: { enabled: true, chance: 100, weights: { gloves:5, legs:0, elbow:0 } } };
  const tools = [
    ['PATCHER', runEquipmentPatcher, { ...scope, includedTeams:['Vanderbilt'], usingUnlockedMod: true, unlockedRecolorFix: true,
      unlockedColorTheme: 'weighted', accessoryColorWeights:{white:50,black:50,primary:0,secondary:0} }],
    ['QUICKSTART', runEquipmentQuickstart, { ...scope, unlocked: true }],
    ['QUICKSTART-AEA', runEquipmentQuickstart, { ...scope, unlocked:true, ace:true,
      poolOverrides:{ace:{shortestSleeves:{chance:100,items:['GearArmSleeve_Ace_Shortest_White']}}} }],
  ];
  for (const [name, run, options] of tools) {
    const savePath = path.join(directory, 'DYNASTY-' + name);
    fs.copyFileSync(fixture, savePath);
    const context = {
      savePath, schemaPath, reports: new ReportService(path.join(directory, name + '-reports')),
      quickstartMemory: new QuickstartMemory(path.join(directory, name + '-memory.json')),
    };
    const original = await loadEquipmentTables(savePath, schemaPath);
    const before = snapshotVisualRawData(original.visuals.records);
    const review = await run({ ...context, mode: 'preview', options });
    assert.equal(hash(savePath), sourceHash, name + ' Preview must be read-only');
    const plan = takePlan(review.planId);
    const themes = plan.previewRows.filter(row => row.accessoryTheme?.accentColor);
    assert.ok(themes.length > 0, name + ' must show accents in Preview');
    if(name==='PATCHER') assert.ok(themes.every(row=>row.team==='Vanderbilt'&&
      row.accessoryTheme.mainColor==='primary'&&row.accessoryTheme.accentColor==='secondary'));
    assert.ok(themes.every(row => row.accessoryTheme.groups.length >= 1 && row.accessoryTheme.groups.length <= 3));
    assert.ok(themes.every(row => row.accessoryTheme.groups.every(group => !['Leg base layer','Elbow accessories'].includes(group))));
    const reviewed = new Map(plan.assignments.map(change => [change.row, change.newValue]));
    assert.ok(reviewed.size > 0);
    const mods = {usingUnlockedMod:true,usingAceEquipmentMod:options.ace===true};
    const matcher = undershirtSleeveMatcher(mods);
    let linkedSleeves = 0, shortestSleeves = 0;
    const reviewedRows = new Map(plan.previewRows.map(row =>
      [parseRef(original.players.records[row.row].CharacterVisuals)?.row, row]));
    for (const [visualRow, raw] of reviewed) {
      const loadouts = JSON.parse(raw).loadouts.filter(item=>item.loadoutType==='PlayerOnField');
      for (const {loadoutElements:elements} of loadouts) {
        const shirt = elements.find(item=>item.slotType==='InnerShirt');
        const shirtColor = equipmentItem(shirt?.itemAssetName,mods)?.semantic.colors;
        if (shirtColor?.length !== 1) continue;
        for (const sleeve of matcher.linked(elements)) {
          const colors = equipmentItem(sleeve.itemAssetName,mods)?.semantic.colors;
          if (colors?.length !== 1) continue;
          if (colors[0] === shirtColor[0]) {
            linkedSleeves++;
            if (sleeve.itemAssetName.startsWith('GearArmSleeve_Ace_Shortest_')) shortestSleeves++;
          }
          else {
            const row = reviewedRows.get(visualRow);
            const side = sleeve.slotType === 'LeftArmWear' ? 'Left' : 'Right';
            assert.ok(row?.accessoryTheme?.note?.includes(side+' sleeve kept'),
              `${name} must explain why ${sleeve.itemAssetName} kept its color alongside ${shirt.itemAssetName}`);
          }
        }
      }
    }
    assert.ok(linkedSleeves > 0, name + ' reviews outfits with linked sleeves');
    if (options.ace) assert.ok(shortestSleeves > 0, 'Review contains AEA Shortest Sleeves in the final shirt color');
    const result = await run({ ...context, mode: 'apply', options: { planId: review.planId } });
    assert.equal(result.status, 'completed');
    assert.equal(hash(result.backupPath), sourceHash);
    const reopened = await loadEquipmentTables(savePath, schemaPath);
    for (const [row, raw] of before) {
      const actual = sf(reopened.visuals.records[row], 'RawData');
      if (reviewed.has(row)) assert.deepEqual(JSON.parse(actual), JSON.parse(reviewed.get(row)));
      else if (typeof raw === 'string') assert.equal(actual, raw, name + ' must preserve unreviewed row ' + row);
      else assert.equal(typeof actual === 'string', false, name + ' must preserve empty row ' + row);
    }
    const csv = fs.readFileSync(result.reportPath, 'utf8');
    assert.ok(themes.some(row => row.accessoryTheme.groups.some(group => csv.includes(group))), name + ' report must include reviewed groups');
    t.diagnostic(name + ': ' + themes.length + ' reviewed accents and ' + linkedSleeves + ' linked sleeves (' + shortestSleeves +
      ' AEA Shortest) across ' + reviewed.size + ' verified visual writes');
    assert.equal(hash(fixture), sourceHash);
  }
});
