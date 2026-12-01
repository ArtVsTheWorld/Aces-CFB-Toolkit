import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const renderer = fs.readFileSync(new URL('../src/renderer/renderer.js', import.meta.url), 'utf8');
const historyHelpers = renderer.slice(renderer.indexOf('let historyRequest = 0;'), renderer.indexOf('function historyPage()'));

function historyLoad() {
  const state = { page: 'history', activeSave: { dynastyId: 1 } };
  const requests = [];
  const received = [];
  const context = vm.createContext({
    state, received,
    window: { cfbToolkit: { listReports: () => new Promise(resolve => requests.push(resolve)) } }
  });
  vm.runInContext(historyHelpers, context);
  const begin = () => vm.runInContext('loadHistoryReports(state.activeSave, result => received.push(result), error => received.push(error))', context);
  return { state, requests, received, begin, context };
}

test('a delayed report listing cannot replace the tool opened afterward', async () => {
  const { state, requests, received, begin } = historyLoad();
  const pending = begin();
  state.page = 'dealbreaker-fixer';
  requests[0](['stale']);
  await pending;
  assert.deepEqual(received, []);
});

test('a newer History visit wins over an earlier report listing', async () => {
  const { requests, received, begin } = historyLoad();
  const older = begin();
  const newer = begin();
  requests[1](['newer']);
  await newer;
  requests[0](['older']);
  await older;
  assert.deepEqual(received, [['newer']]);
});

test('a report list cannot complete in a different save context', async () => {
  const { state, requests, received, begin } = historyLoad();
  const pending = begin();
  state.activeSave = { dynastyId: 2 };
  requests[0](['stale']);
  await pending;
  assert.deepEqual(received, []);
});

test('History keeps standalone reports, de-duplicates linked CSVs and retains runs missing a report', () => {
  const { context } = historyLoad();
  context.runs = [
    { id: 'linked', timestamp: '2026-11-20', reportPath: 'C:/Reports/Run.csv' },
    { id: 'old', timestamp: '2026-11-01', reportPath: 'C:/Reports/Old.csv' }
  ];
  context.reports = [
    { path: 'c:\\reports\\run.csv', name: 'Run.csv', createdAt: '2026-11-20' },
    { path: 'C:/Reports/Standalone.csv', name: 'Standalone.csv', createdAt: '2026-11-30', dynastyId: 42, mode: 'preview' }
  ];
  const actual = Array.from(vm.runInContext('combinedHistory(runs, reports)', context), entry => [
    entry.key, entry.reportName, entry.standaloneReport, entry.dynastyId, entry.mode
  ]);
  assert.deepEqual(actual, [
    ['report:c:\\reports\\standalone.csv', 'Standalone.csv', true, 42, 'preview'],
    ['run:linked', 'Run.csv', undefined, undefined, undefined],
    ['run:old', undefined, undefined, undefined, undefined]
  ]);
});
