import assert from 'node:assert/strict';
import test from 'node:test';
import { ToolWorkerClient } from '../src/main/services/toolWorkerClient.js';

const harness = `
  import { parentPort } from 'node:worker_threads';

  parentPort.on('message', ({ id, action }) => {
    if (action === 'hold') {
      parentPort.postMessage({ id, type: 'progress', progress: { message: 'Ready to stop' } });
      return;
    }
    if (action === 'fail') throw Error('Controlled worker failure');
    parentPort.postMessage({ id, value: 'Fresh worker' });
  });
`;

test('a worker failure rejects every pending request, signals once and allows a fresh retry', async t => {
  const failures = [];
  const client = new ToolWorkerClient({}, {
    workerUrl: new URL(`data:text/javascript,${encodeURIComponent(harness)}`),
    onFailure: error => failures.push(error.message),
  });
  t.after(() => client.close());

  let markStarted;
  const started = new Promise(resolve => { markStarted = resolve; });
  const held = client.request('hold', {}, markStarted);
  await started;
  const stopped = client.request('fail');
  await Promise.all([
    assert.rejects(held, /Controlled worker failure/),
    assert.rejects(stopped, /Controlled worker failure/),
  ]);

  assert.deepEqual(failures, ['Controlled worker failure']);
  assert.equal(await client.request('retry'), 'Fresh worker');
  await client.close();
  assert.deepEqual(failures, ['Controlled worker failure']);
});
