// Real renderer and prepare handler. Copies the fixture and never runs a save tool.
const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const output = path.resolve(process.argv.find(arg => arg.startsWith('--output='))?.slice(9) ||
  fs.mkdtempSync(path.join(os.tmpdir(), 'cfb-bulk-ui-')));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cfb-bulk-profile-'));
const fixture = path.resolve(process.env.CFB_ROSTER_FIXTURE ||
  path.join(root, '..', 'EXAMPLE SAVES VANILLA GAME', 'DYNASTY-LSUTESTSAVEPRESZN'));
const savePath = path.join(profile, 'DYNASTY-ROSTER-UI-COPY');
fs.mkdirSync(output, { recursive: true });
fs.copyFileSync(fixture, savePath);
app.setPath('userData', profile);
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const readModule = file => import(pathToFileURL(path.join(root, file)).href);
  const { registrySnapshot } = await readModule('src/shared/toolRegistry.js');
  const { getToolHandler } = await readModule('src/main/tools/handlers.js');
  const settings = { theme: 'light', toolPresets: [], toolDefaults: {}, textSize: 'standard', tutorialCompleted: true };
  ipcMain.handle('app:bootstrap', () => ({
    app: { version: '27.0.0', schemas: ['C27_486_6'] },
    registry: registrySnapshot(),
    settings,
    activeSave: { path: savePath, name: 'Roster UI Fixture Copy', exists: true, schema: { supported: true, version: 'C27_486_6' } },
  }));
  for (const channel of ['history:list', 'reports:list', 'logs:list']) ipcMain.handle(channel, () => []);
  ipcMain.handle('settings:update', (_event, values) => Object.assign(settings, values));
  ipcMain.handle('settings:save-tool-last-used', () => true);
  ipcMain.handle('home:context', () => ({ season: { season: 2026, week: 0 }, controlledTeams: [], teams: [] }));
  ipcMain.handle('home:lines', () => ({ rows: [] }));
  ipcMain.handle('updates:status', () => ({ phase: 'disabled' }));
  ipcMain.handle('tools:prepare', (_event, request) => getToolHandler(request.toolId).prepare({
    savePath, schemaPath: path.join(root, 'resources', 'engine-data', 'C27_486_6.gz'),
  }));
  ipcMain.handle('tools:run', () => { throw Error('This smoke only reads the save.'); });
  const window = new BrowserWindow({
    show: false, width: 1280, height: 720,
    webPreferences: { preload: path.join(root, 'src/main/preload.cjs'), sandbox: true, offscreen: true },
  });
  const errors = [];
  window.webContents.on('console-message', details => {
    if (details.level === 'error' && !/ERR_FILE_NOT_FOUND|frame-ancestors/.test(details.message)) errors.push(details.message);
  });
  await window.loadFile(path.join(root, 'src/renderer/index.html'));
  const run = async source => {
    const result = await window.webContents.executeJavaScript(`(async () => {
      try { return { value: await (${source}) }; } catch (error) { return { error: error.stack }; }
    })()`);
    if (result.error) throw new Error(result.error);
    return result.value;
  };
  await run(`(async () => {
    window.bulkCheck = (value, message) => { if (!value) throw Error(message); };
    const wait = async predicate => {
      for (let attempt = 0; attempt < 800; attempt++) {
        if (predicate()) return;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw Error(content.textContent.slice(-500));
    };
    await wait(() => state.bootstrap && !document.querySelector('#startup-screen'));
    navigate('roster-generator');
    await wait(() => document.querySelector('#roster-configure-teams'));
    const selector = document.querySelector('#roster-teams');
    for (const item of selector.options) item.selected = ['LSU', 'Navy', 'Oregon'].includes(item.value);
    selector.dispatchEvent(new Event('change', { bubbles: true }));
    bulkCheck(document.querySelector('.configuration-entry [data-roster-shared-summary]'), 'Shared Settings card remains available');
    bulkCheck(document.querySelector('#roster-team-overrides.configuration-entry'), 'Team and shared settings use the same card');
    window.bulkDialog = () => document.querySelector('.roster-batch-dialog[open]');
    window.bulkClick = selector => {
      const control = bulkDialog().querySelector(selector);
      bulkCheck(control && !control.closest('[hidden]') && !control.disabled, 'Available action ' + selector);
      control.click();
    };
    window.bulkRow = name => [...bulkDialog().querySelectorAll('tr[data-batch-team]:not(.roster-bulk-row-menu)')].find(row => row.querySelector('th strong')?.textContent === name);
    window.bulkChange = (control, value) => {
      control.value = value;
      control.dispatchEvent(new Event('change', { bubbles: true }));
    };
    window.openBulk = () => {
      document.querySelector('#roster-configure-teams').click();
      bulkClick('[data-roster-open-bulk]');
      bulkCheck(bulkDialog().querySelector('h2').textContent === 'Bulk Team Editor', 'Focused bulk editor');
    };
    openBulk();
    bulkCheck(bulkDialog().querySelector('[data-batch-context]').hidden, 'Context actions hidden without selection');
    const lsu = bulkRow('LSU');
    lsu.querySelector('[data-batch-select]').click();
    bulkClick('[data-batch-context-action="fields"]');
    bulkChange(bulkDialog().querySelector('[data-batch-edit-field="age"]'), 'veteran');
    bulkClick('[data-batch-edit-selected]');
    bulkCheck(bulkRow('LSU').querySelector('[data-batch-cell="age"]').textContent.includes('Veteran'), 'Bulk field applies');
    bulkCheck(!bulkRow('Navy').querySelector('[data-batch-cell="age"]').textContent.includes('Veteran'), 'Other team unchanged');
    bulkCheck(Object.keys(readRosterSettings('roster-team-settings')).length === 0, 'Draft has not changed canonical settings');
    bulkClick('.configuration-footer [data-config-cancel]');
    bulkCheck(Object.keys(readRosterSettings('roster-team-settings')).length === 0, 'Cancel discards bulk work');
    openBulk();
    bulkRow('LSU').querySelector('[data-batch-select]').click();
    bulkClick('[data-batch-context-action="fields"]');
    bulkChange(bulkDialog().querySelector('[data-batch-edit-field="age"]'), 'veteran');
    bulkClick('[data-batch-edit-selected]');
    bulkClick('[data-config-save]');
    bulkCheck(bulkDialog().querySelector('h2').textContent === 'Team Settings', 'Save keeps the team editor open');
    const saved = readRosterSettings('roster-team-settings');
    bulkCheck(JSON.stringify(saved.LSU) === '{"roster-age":"veteran"}', 'Only the selected field is stored');
    const legacy = { 'roster-team-settings': JSON.stringify({ LSU: saved.LSU, Navy: { 'roster-talent-shares': '{}', 'roster-reorder-depth': false } }) };
    const migrated = JSON.parse(rosterMigrateTalentValues(legacy, ['LSU', 'Navy'])['roster-team-settings']);
    bulkCheck(!Object.hasOwn(migrated.LSU, 'roster-talent-mix'), 'Partial team settings still inherit on migration');
    bulkCheck(migrated.Navy['roster-talent-mix'] === 'custom' && migrated.Navy['roster-reorder-depth'] === false, 'Legacy custom mix and false preserved');
    bulkChange(document.querySelector('#roster-caliber'), 'all-time');
    const options = rosterGeneratorOptions();
    bulkCheck(options.teamConfigurations.LSU.preset === 'all-time' && options.teamConfigurations.LSU.rosterAge === 'veteran', 'Fields outside the edit follow Shared Settings');
    bulkClick('[data-roster-open-bulk]');
    bulkChange(bulkDialog().querySelector('[data-batch-mode]'), 'variety');
    const weight = bulkDialog().querySelector('[data-batch-weight="blue-blood"]');
    bulkChange(weight, '0');
    bulkClick('[data-batch-lock-all]');
    bulkCheck([...bulkDialog().querySelectorAll('[data-batch-lock]')].every(input => input.checked), 'Select All covers all shared overrides');
    bulkClick('[data-batch-build]');
    bulkCheck(bulkRow('LSU').querySelector('[data-batch-cell="age"]').textContent.includes('Veteran'), 'Preserve Customized Teams protects saved exception');
    bulkCheck(bulkRow('Navy').textContent.includes('Custom settings'), 'Bulk setup applies to eligible teams');
    bulkClick('[data-config-save]');
    bulkCheck(readRosterSettings('roster-team-bulk-settings').caliberWeights['blue-blood'] === 0, 'Explicit 0 preserved on save');
    bulkClick('[data-roster-open-bulk]');
    bulkCheck(bulkDialog().querySelector('[data-batch-weight="blue-blood"]').value === '0', 'Explicit 0 restored');
    const navy = bulkRow('Navy');
    navy.querySelector('[data-batch-row-action="menu"]').click();
    bulkClick('.roster-bulk-row-menu:not([hidden]) [data-batch-row-action="copy"]');
    bulkChange(bulkDialog().querySelector('[data-batch-copy-source]'), 'LSU');
    bulkClick('[data-batch-copy]');
    bulkCheck(bulkRow('Navy').querySelector('[data-batch-cell="age"]').textContent.includes('Veteran'), 'Settings copy from selected team');
    const search = bulkDialog().querySelector('[data-batch-search]');
    search.value = 'navy';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    bulkCheck(!bulkRow('LSU') && bulkRow('Navy'), 'Search filters visible rows');
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    bulkRow('Navy').querySelector('[data-batch-cell="age"]').focus();
  })()`);
  window.webContents.focus();
  window.webContents.debugger.attach('1.3');
  await window.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
  const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
  await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { ...enter, type: 'keyDown', text: '\r', unmodifiedText: '\r' });
  await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { ...enter, type: 'keyUp' });
  window.webContents.debugger.detach();
  await run(`(() => {
    const active = document.activeElement;
    bulkCheck(active.matches('select[aria-label="Navy Age"]'), 'Enter opens and focuses the inline choice: ' + active.outerHTML.slice(0, 120));
    bulkChange(active, 'youth');
    bulkCheck(bulkRow('Navy').querySelector('[data-batch-cell="age"]') === document.activeElement, 'Inline choice returns keyboard focus');
    bulkCheck(bulkRow('Navy').querySelector('[data-batch-cell="age"]').textContent !== bulkRow('LSU').querySelector('[data-batch-cell="age"]').textContent, 'Inline age changed');
    const rowMenu = bulkRow('Navy').querySelector('[data-batch-row-action="menu"]');
    if (rowMenu.getAttribute('aria-expanded') !== 'true') rowMenu.click();
    bulkClick('.roster-bulk-row-menu:not([hidden]) [data-batch-row-action="edit"]');
    bulkCheck(configurationRead(bulkDialog(), 'roster-makeup'), 'Full team editor retains scheme makeup');
    bulkClick('.configuration-footer [data-config-cancel]');
    bulkCheck(bulkDialog().querySelector('h2').textContent === 'Bulk Team Editor', 'Cancel team subeditor returns to bulk draft');
    if (!bulkDialog().querySelector('[data-batch-context-pane="copy"]').hidden) bulkClick('[data-batch-context-action="copy"]');
    bulkChange(bulkDialog().querySelector('[data-batch-mode]'), 'identity');
    bulkDialog().querySelector('.configuration-body').scrollTop = 0;
    bulkDialog().querySelector('.roster-bulk-table').scrollLeft = 0;
  })()`);
  const geometry = [];
  for (const [width, height, theme, zoom] of [[1280, 720, 'light', 1], [640, 720, 'dark', 1], [1280, 900, 'dark', 2]]) {
    window.setContentSize(width, height);
    window.webContents.setZoomFactor(zoom);
    await run(`(async () => {
      document.documentElement.dataset.theme = ${JSON.stringify(theme)};
      applyAccentColor(state.bootstrap.settings);
      await new Promise(resolve => setTimeout(resolve, 180));
    })()`);
    const layout = await run(`(() => {
      const dialog = bulkDialog();
      const body = dialog.querySelector('.configuration-body');
      const footer = dialog.querySelector('.configuration-footer');
      const table = dialog.querySelector('.roster-bulk-table');
      const bounds = dialog.getBoundingClientRect();
      return { viewport: innerWidth, left: bounds.left, right: bounds.right, bodyWidth: body.clientWidth,
        bodyScroll: body.scrollWidth, tableWidth: table.clientWidth, tableScroll: table.scrollWidth,
        height: innerHeight, footerBottom: footer.getBoundingClientRect().bottom, footerWidth: footer.clientWidth,
        footerScroll: footer.scrollWidth };
    })()`);
    assert.ok(layout.left >= -1 && layout.right <= layout.viewport + 1, JSON.stringify(layout));
    assert.ok(layout.bodyScroll <= layout.bodyWidth + 2 && layout.footerScroll <= layout.footerWidth + 2, JSON.stringify(layout));
    assert.ok(layout.footerBottom <= layout.height + 1, JSON.stringify(layout));
    fs.writeFileSync(path.join(output, `roster-bulk-${theme}-${width}-zoom-${zoom * 100}.png`), (await window.webContents.capturePage()).toPNG());
    geometry.push({ width, height, theme, zoom, ...layout });
  }
  window.setContentSize(1280, 720);
  window.webContents.setZoomFactor(1);
  await run(`(async () => {
    document.documentElement.dataset.theme = 'dark';
    applyAccentColor({ ...state.bootstrap.settings, accentColor: '#5885ca', baseColor: '#243a51' });
    bulkClick('[data-batch-context-action="fields"]');
    bulkDialog().querySelector('.roster-bulk-teams').scrollIntoView({ block: 'end' });
    await new Promise(resolve => setTimeout(resolve, 180));
  })()`);
  fs.writeFileSync(path.join(output, 'roster-bulk-selected-fields-custom-colors.png'), (await window.webContents.capturePage()).toPNG());
  assert.deepEqual(errors, []);
  assert.deepEqual(fs.readFileSync(savePath), fs.readFileSync(fixture));
  fs.writeFileSync(path.join(output, 'roster-bulk-geometry.json'), JSON.stringify(geometry, null, 2));
  console.log(`PASS bulk roster editor, settings isolation, migration, keyboard, and three viewport checks. Evidence: ${output}`);
  window.destroy();
  app.exit(0);
}).catch(error => {
  console.error(error);
  app.exit(1);
});
