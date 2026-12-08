import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { SettingsStore } from '../src/main/services/settings.js';
import { FocusedToolPreferences, preferencesScope } from '../src/main/services/focusedToolPreferences.js';
import { ToolPresets } from '../src/main/services/toolPresets.js';
import sources from '../src/shared/installedEquipmentSources.cjs';
import { mapperCatalog, mapperRetiredChoices } from '../src/main/tools/equipmentMapper/catalog.js';
import { normalizeMapperRules } from '../src/main/tools/equipmentMapper/core.js';
import { removeSelectedEquipment, retiredRemovalAliases } from '../src/main/tools/equipment/core/removal.js';

const georgia = 'cfb27-dynasty:123';
const usc = 'cfb27-dynasty:456';
const toolId = 'team-boost';
const common = { version: 1, values: { minimum: 0, enabled: false, 'boost-position-ranges': '{"QB":{"minimum":0,"maximum":4}}' } };
const scoped = { version: 1, saveScope: georgia, values: { 'boost-players': ['19'] }, teamSelections: { 'boost-players': ['First Last · Georgia'] } };
function useSettings(callback) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cfb-focused-preferences-'));
  try {
    const store = new SettingsStore(path.join(directory, 'settings.json'));
    store.load();
    callback(store, new FocusedToolPreferences(store));
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}

test('installed sources keep supported setup choices in the intended order', () => {
  assert.deepEqual(sources.sources.map(item => item.key), ['unlocked', 'ace', 'specter', 'realTattoos']);
  assert.throws(() => sources.normalize({ ace: true }), /Unlocked 0.99/);
  assert.throws(() => sources.normalize({ raw: 'yes' }), /checkboxes/);
  assert.throws(() => sources.confirmSetup({ bears: true }), /currently supported/);
  const installed = sources.confirmSetup({ unlocked: true, ace: true });
  assert.equal(sources.mapperMods(installed).bears, undefined);
  assert.equal(sources.mapperMods(installed).ace, true);
  const tattooOnly = sources.confirmSetup({realTattoos:true});
  assert.equal(sources.mapperMods(tattooOnly).realTattoos, undefined);
  assert.equal(sources.previewOptions('equipment-mapper',{},tattooOnly).installedSources.realTattoos,true);
});

test('first use and retired installations require confirmation while valid and base-only installations survive restart', () => useSettings((store, preferences) => {
  const legacy = { unlocked: true, ace: true, raw: true, eljax: false, specter: false, bears: true };
  const validLegacy = { ...legacy, raw: false, bears: false };
  assert.equal(sources.setupStatus(null).confirmed, false);
  assert.throws(() => sources.confirmedSetup(null), /Confirm Installed/);
  assert.equal(sources.setupStatus(validLegacy).confirmed, false);
  assert.equal(sources.setupStatus(validLegacy).needsAceConfirmation, true);
  const accepted = preferences.setInstalled({ unlocked: true, ace: true });
  assert.equal(accepted.aceCatalogVersion, '1.82');
  assert.equal(sources.setupStatus(store.get().installedEquipmentSources).confirmed, true);
  store.update({ installedEquipmentSources: legacy });
  const status = sources.setupStatus(store.get().installedEquipmentSources);
  assert.equal(status.confirmed, false);
  assert.deepEqual(status.removed, ['raw', 'bears']);
  assert.deepEqual(status.active, { unlocked: true, ace: true, specter: false, realTattoos: false });
  assert.throws(() => sources.confirmedSetup(legacy), /Confirm Installed/);
  const base = { unlocked: false, ace: false, specter: false, realTattoos: false };
  preferences.setInstalled(base);
  preferences.setInstalled(base);
  const reopened = new SettingsStore(store.filePath);
  reopened.load();
  assert.deepEqual(sources.confirmedSetup(reopened.get().installedEquipmentSources), base);
  assert.deepEqual(reopened.get().previousEquipmentInstallation, legacy);
}));

test('equipment tools keep separate pass or pool choices and require their installed sources', () => {
  const installed = sources.confirmSetup({ unlocked: true });
  const quickstart = { unlocked: true, raw: false, gameday: false };
  assert.deepEqual(sources.previewOptions('equipment-quickstart', quickstart, installed), { ...quickstart, installedSources: installed });
  const randomizer = { usingRawAccessoriesMod: false, usingUnlockedMod: false, modPools: { unlocked: { helmets: { chance: 0 } } } };
  assert.deepEqual(sources.previewOptions('freshman-equipment', randomizer, installed), { ...randomizer, installedSources: installed });
  assert.throws(() => sources.previewOptions('freshman-equipment', { usingSpecterMod: true }, installed), /Specter/);
  assert.throws(() => sources.previewOptions('freshman-equipment', { usingRawAccessoriesMod: true }, installed), /RAW Accessories is unavailable/);
  assert.throws(() => sources.previewOptions('equipment-quickstart', { gameday: true }, installed), /GameDay Gear is unavailable/);
  assert.throws(() => sources.previewOptions('equipment-patcher', { bearsPadsSleeveFix: true }, installed), /Bear’s Pads/);
  const patcher = sources.previewOptions('equipment-patcher', { unlockedSocksFix: false, pantsFix: true }, installed);
  assert.equal(patcher.unlockedSocksFix, false);
  assert.equal(patcher.usingUnlockedMod, true);
  assert.equal(patcher.usingRawAccessoriesMod, false);
  assert.throws(() => sources.previewOptions('equipment-mapper', { mods: { confirmed: true, unlocked: false } }, installed), /preview again/i);
  assert.throws(() => sources.previewOptions('equipment-mapper', { mods: { confirmed: true, unlocked: true, raw: true } }, installed), /RAW Accessories is unavailable/);
  assert.equal(sources.prepareOptions('equipment-mapper', {}, installed).mods.raw, undefined);
});

test('legacy presets remain intact and describe incompatible equipment installations', () => useSettings((store, preferences) => {
  preferences.setInstalled({ unlocked: true });
  const configuration = { version: 1, values: { 'mapper-mods': '{"confirmed":true,"unlocked":true,"gameday":true}', 'mapper-rules': '[{"action":"remove","sourceId":"Handwarmer_Standard_Logo"}]' } };
  const saved = new ToolPresets(store).save({ toolId: 'equipment-mapper', name: 'Old rule queue', configuration });
  const requirements = sources.presetRequirements('equipment-mapper', saved.configuration);
  assert.equal(requirements.eljax, true);
  assert.match(sources.requirementMessages(requirements, store.get().installedEquipmentSources)[0], /GameDay Gear is unavailable/);
  assert.deepEqual(saved.configuration, configuration);
  assert.deepEqual(sources.presetCompatibleValues('equipment-mapper', configuration), { 'mapper-rules': configuration.values['mapper-rules'] });
  const revised = sources.omitRetiredPresetSources('equipment-mapper', configuration, requirements);
  assert.equal(sources.presetRequirements('equipment-mapper', revised).eljax, false);
  assert.equal(revised.values['mapper-rules'], configuration.values['mapper-rules']);
  assert.equal(store.get().installedEquipmentSources.eljax, undefined);
  assert.throws(() => new ToolPresets(store).save({
    toolId: 'equipment-mapper', name: 'Invalid requirement',
    configuration: { version: 1, values: { 'mapper-mods': '{unclosed' } },
  }), /invalid Mapper/);
}));

test('Mapper flags removed items and IDs that would otherwise resolve to a replacement source', () => {
  const library = mapperCatalog({ confirmed: true });
  const retired = mapperRetiredChoices(library.mods, library);
  const replacementId = 'catalog:WaistWear:Handwarmer_Standard_Logo';
  assert.equal(library.items.find(item => item.id === replacementId).origin, 'vanilla');
  assert.ok(retired.eljax[replacementId]);
  const context = vm.createContext({
    document: { querySelector: () => null }, window: { addEventListener() {} },
    ToolkitInstalledEquipmentSources: sources,
    MapperEditor: { ruleIds: rule => [rule.replacementId] },
  });
  vm.runInContext(fs.readFileSync(new URL('../src/renderer/equipment-mapper.js', import.meta.url), 'utf8'), context);
  const run = vm.runInContext('reviewMapperSourceChoices', context);
  const rules = [{ action: 'copy', scope: 'all', replacementId }];
  const [reviewed] = JSON.parse(run(JSON.stringify(rules), { eljax: true }, { retiredCatalogChoices: retired }));
  assert.equal(reviewed.replacementId, replacementId);
  assert.throws(() => normalizeMapperRules([reviewed]), /used GameDay Gear/);
  assert.throws(() => run(JSON.stringify(rules), { eljax: true }, {}), /Reopen Equipment Mapper/);
  const selectedFromCurrent = [{ ...rules[0], equipmentSourcesReviewed: true }];
  assert.deepEqual(JSON.parse(run(JSON.stringify(selectedFromCurrent), { eljax: true }, { retiredCatalogChoices: retired })), selectedFromCurrent);
  const [imported] = JSON.parse(run(JSON.stringify(selectedFromCurrent), { eljax: true }, { retiredCatalogChoices: retired }, { force:true }));
  assert.throws(() => normalizeMapperRules([imported]), /used GameDay Gear/);
  assert.deepEqual(JSON.parse(run('[]', { eljax: true }, { retiredCatalogChoices: retired })), []);
});

test('legacy Patcher preset notes identify shared retired removal IDs without substituting items', () => {
  const asset = 'GearArmSleeve_McDavidPaddedCompressionSleeve_White';
  const retiredRemovalAliasesBySource = retiredRemovalAliases({unlocked:true});
  const installed = sources.confirmSetup({unlocked:true});
  const configuration = {values:{'fix-remove-equipment':true, 'equipment-remove-items':[asset]}, sourceRequirements:{raw:true}};
  const context = vm.createContext({ToolkitInstalledEquipmentSources:sources,
    state:{page:'equipment-patcher',activeSave:{path:'copy'},prepared:new Map([['equipment-patcher|copy',{retiredRemovalAliases:retiredRemovalAliasesBySource}]])}});
  vm.runInContext(fs.readFileSync(new URL('../src/renderer/presets.js', import.meta.url), 'utf8'), context);
  const notes = vm.runInContext('retiredPatcherRemovalNotes', context);
  assert.match(notes(configuration, {raw:true})[0], /RAW Jamo Sleeves.*White Honeycomb Padded Sleeve.*Keeping this removal/);
  assert.equal(notes(configuration, {raw:false}).length, 0);
  const revised = sources.omitRetiredPresetSources('equipment-patcher', configuration, {raw:true});
  const preview = sources.previewOptions('equipment-patcher', {removeEquipment:true, removeEquipmentItems:revised.values['equipment-remove-items']}, installed);
  const preserved = {slotType:'RightArmWear',itemAssetName:'Other Sleeve'};
  const player = {loadouts:[{loadoutElements:[{slotType:'LeftArmWear',itemAssetName:asset},preserved]}]};
  assert.deepEqual(removeSelectedEquipment(player, preview.removeEquipmentItems), [{loadout:0,slot:'LeftArmWear',oldItem:asset,newItem:'Not Equipped'}]);
  assert.deepEqual(player.loadouts[0].loadoutElements, [preserved]);
});

test('last used settings stay in the session while named presets and manual defaults survive restart', () => useSettings((store, preferences) => {
  const saved = new ToolPresets(store).save({ toolId, name: 'Strength', configuration: common });
  store.update({ toolDefaults: { [toolId]: common } });
  preferences.setInstalled({ unlocked: true });
  preferences.save({ toolId, configuration: common, scopeKey: georgia, scoped }, georgia);
  preferences.save({ toolId, configuration: common, scopeKey: usc, scoped: { ...scoped, saveScope: usc, values: { 'boost-players': [] }, teamSelections: { 'boost-players': [] } } }, usc);
  assert.deepEqual(store.get().toolLastUsed[toolId].configuration, common);
  assert.deepEqual(store.get().toolLastUsed[toolId].scopes[georgia], scoped);
  assert.deepEqual(store.get().toolLastUsed[toolId].scopes[usc].values['boost-players'], []);
  store.update({ theme: 'light' });
  assert.deepEqual(store.get().toolLastUsed[toolId].configuration, common);
  const disk = JSON.parse(fs.readFileSync(store.filePath, 'utf8'));
  assert.equal(Object.hasOwn(disk, 'toolLastUsed'), false);
  disk.toolLastUsed = store.get().toolLastUsed;
  fs.writeFileSync(store.filePath, JSON.stringify(disk));
  const reopened = new SettingsStore(store.filePath);
  reopened.load();
  assert.deepEqual(reopened.get().toolLastUsed, {});
  assert.deepEqual(reopened.get().toolDefaults[toolId], common);
  assert.deepEqual(new ToolPresets(reopened).list(), [saved]);
  assert.equal(reopened.get().installedEquipmentSources.unlocked, true);
  assert.throws(() => preferences.save({ toolId, configuration: common, scopeKey: georgia, scoped }, usc), /selected save changed/);
  assert.throws(() => preferences.save({ toolId, configuration: { ...common, values: { planId: 'a-review-token' } } }), /Invalid remembered/);
  assert.throws(() => preferences.save({ toolId, configuration: { ...common, values: { 'boost-players': ['19'] } } }), /verified save/);
  preferences.reset(toolId);
  assert.equal(store.get().toolLastUsed[toolId], undefined);
  assert.deepEqual(store.get().toolDefaults[toolId], common);
  assert.deepEqual(new ToolPresets(store).list(), [saved]);
  assert.equal(store.get().installedEquipmentSources.unlocked, true);
}));

test('verified save scope prefers a native dynasty identity and otherwise requires path and content', () => {
  const save = { path: 'CAREER-COPY', schema: { supported: true }, fingerprint: '12'.repeat(32) };
  assert.equal(preferencesScope({ ...save, dynastyId: 123 }), georgia);
  assert.notEqual(preferencesScope(save), preferencesScope({ ...save, path: 'CAREER-DIFFERENT' }));
  assert.notEqual(preferencesScope(save), preferencesScope({ ...save, fingerprint: '31'.repeat(32) }));
  assert.equal(preferencesScope({ ...save, fingerprint: null }), null);
});

test('remembered player rows require a stable name and team while team choices can follow their name', () => {
  const context = vm.createContext({
    document: { addEventListener: () => {} }, ToolkitInstalledEquipmentSources: sources,
    saveSpecificSetting: id => /team|players/.test(id),
  });
  vm.runInContext(fs.readFileSync(new URL('../src/renderer/focused-preferences.js', import.meta.url), 'utf8'), context);
  const script = `(() => {
    scopedLastUseSelections.set('team-boost', new Map([['boost-players', ['Jordan Jones · Georgia']], ['boost-teams', ['Georgia']]]));
    return [
      restoreVerifiedToolSelection('team-boost', { id:'boost-players', multiple:true, options:[{ value:'19', dataset:{ preferenceIdentity:'Jordan Jones · Georgia' }, textContent:'Rating hidden' }] }, ['19']),
      restoreVerifiedToolSelection('team-boost', { id:'boost-players', multiple:true, options:[{ value:'19', dataset:{ preferenceIdentity:'Another Player · Georgia' } }, { value:'21', dataset:{ preferenceIdentity:'Jordan Jones · Georgia' } }] }, ['19']),
      restoreVerifiedToolSelection('team-boost', { id:'boost-teams', multiple:true, options:[{ value:'91', dataset:{}, textContent:'Georgia' }] }, ['1']),
    ];
  })()`;
  const result = JSON.parse(JSON.stringify(vm.runInContext(script, context)));
  assert.deepEqual(result, [{ value: ['19'] }, { value: [], unresolved: true }, { value: ['91'] }]);
});

test('NIL migrates a full-label choice only when its player, team and row still match', () => {
  const context = vm.createContext({
    document: { addEventListener: () => {} }, ToolkitInstalledEquipmentSources: sources,
    saveSpecificSetting: id => id === 'nil-players',
  });
  vm.runInContext(fs.readFileSync(new URL('../src/renderer/focused-preferences.js', import.meta.url), 'utf8'), context);
  const compare = `(() => {
    scopedLastUseSelections.set('nil-toggle', new Map([['nil-players', ['Jordan Jones · Georgia · QB · Junior · 84 OVR']]]));
    const control = {id:'nil-players',multiple:true,options:[
      {value:'19',dataset:{preferenceIdentity:'Jordan Jones · Georgia'},textContent:'Jordan Jones · Georgia · QB · Senior · – OVR'},
      {value:'20',dataset:{preferenceIdentity:'Jordan Jones · LSU'},textContent:'Jordan Jones · LSU · QB · Senior · – OVR'},
    ]};
    return [restoreVerifiedToolSelection('nil-toggle',control,['19']),restoreVerifiedToolSelection('nil-toggle',control,['20'])];
  })()`;
  const result = JSON.parse(JSON.stringify(vm.runInContext(compare, context)));
  assert.deepEqual(result, [{value:['19']}, {value:[],unresolved:true}]);
});

test('Team Boost can remember scoped team selections without saving picker search text', () => {
  const source = fs.readFileSync(new URL('../src/renderer/renderer.js', import.meta.url), 'utf8');
  const context = vm.createContext({document:{addEventListener(){}}, ToolkitInstalledEquipmentSources:sources});
  vm.runInContext(fs.readFileSync(new URL('../src/renderer/focused-preferences.js', import.meta.url), 'utf8'), context);
  vm.runInContext(source.match(/^const saveSpecificSetting = .*;$/m)[0],context);
  const compare = `(() => {
    const makeControl=(id,type)=>({id,type,dataset:{},closest:()=>null,hasAttribute:()=>false});
    return [
      isSettingControl(makeControl('team-search','select-multiple')),
      isScopedLastUsedSetting('team-search'),
      isSettingControl(makeControl('team-picker-search','search')),
    ];
  })()`;
  assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext(compare, context))),[true,true,false]);
});
