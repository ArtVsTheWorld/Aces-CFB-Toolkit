import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const renderer = fs.readFileSync(new URL('../src/renderer/renderer.js', import.meta.url), 'utf8');
const captureAndRestore = renderer.slice(renderer.indexOf('function captureToolSettings('), renderer.indexOf('function toolCommandActions('));

test('restoring an early field preserves saved settings for controls that load later', () => {
  const controls = [];
  const values = { minimum: '-3', maximum: '-1', 'boost-position-ranges': '{"QB":{"minimum":2,"maximum":4}}' };
  const state = { page: 'team-boost', bootstrap: { registry: { tools: [{ id: 'team-boost' }] } }, toolSettings: new Map([['team-boost', values]]) };
  const context = vm.createContext({
    state,
    toolSettingsRestoreDepth: 0,
    content: { querySelectorAll: () => controls },
    document: { getElementById: id => controls.find(control => control.id === id) },
    isSettingControl: () => true,
    isSourceOnlyControl: () => false,
    isScopedLastUsedSetting: () => false,
    scopedSettingsProblems: new Map(),
    syncInstalledSourceControls: () => {},
    restoreVerifiedToolSelection: (_toolId, _control, value) => ({ value }),
    migrateOriginalEaProtectionSettings: () => {},
    migrateRemovalSettings: () => {},
    migrateEquipmentSessionSettings: () => {},
    Event: class {},
  });
  vm.runInContext(captureAndRestore, context);
  const control = (id, value) => ({ id, value, type: 'number', dataset: {}, dispatchEvent: () => vm.runInContext('captureToolSettings()', context) });
  controls.push(control('minimum', '1'), control('maximum', '3'));
  vm.runInContext('restoreToolSettings()', context);
  assert.equal(controls[0].value, '-3');
  assert.equal(state.toolSettings.get('team-boost')['boost-position-ranges'], values['boost-position-ranges']);
  controls.push(control('boost-position-ranges', '{}'));
  vm.runInContext('restoreToolSettings()', context);
  assert.equal(controls[2].value, values['boost-position-ranges']);
  controls[0].value = '5';
  vm.runInContext('captureToolSettings()', context);
  assert.equal(state.toolSettings.get('team-boost').minimum, '5');
  assert.equal(context.toolSettingsRestoreDepth, 0);
});
