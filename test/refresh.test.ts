import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RefreshController, refreshInterval } from '../src/refresh.ts';
import type { RefreshTarget } from '../src/refresh.ts';

function target(): RefreshTarget & { calls: string[] } {
  const calls: string[] = [];
  return { calls, git: {
    root: 'test-repository',
    fetch: async () => { calls.push('fetch'); },
    branches: async () => { calls.push('local'); },
    remoteBranches: async () => { calls.push('remote'); },
  } };
}

test('refresh fetches then reads local and remote status and records successful completion', async context => {
  const repository = target();
  let changes = 0;
  const controller = new RefreshController(() => [repository], () => { changes++; }, error => assert.fail(String(error)));
  context.after(() => controller.dispose());
  const before = Date.now();
  await controller.run();
  assert.deepEqual(repository.calls, ['fetch', 'local', 'remote']);
  assert.ok(repository.lastRefresh && repository.lastRefresh.getTime() >= before);
  assert.equal(changes, 1);
});

test('hourly refresh uses the same path, coalesces manual runs and stops when disposed', async context => {
  context.mock.timers.enable({ apis: ['setInterval'] });
  const repository = target();
  const controller = new RefreshController(() => [repository], () => {}, error => assert.fail(String(error)));
  context.after(() => controller.dispose());
  context.mock.timers.tick(refreshInterval - 1);
  assert.deepEqual(repository.calls, []);
  context.mock.timers.tick(1);
  const automatic = controller.run();
  assert.equal(controller.run(), automatic);
  await automatic;
  assert.deepEqual(repository.calls, ['fetch', 'local', 'remote']);
  context.mock.timers.tick(refreshInterval);
  await controller.run();
  assert.equal(repository.calls.filter(call => call === 'fetch').length, 2);
  controller.dispose();
  context.mock.timers.tick(refreshInterval);
  assert.equal(repository.calls.length, 6);
});

test('failures retain the previous timestamp, refresh other repositories and allow retry', async context => {
  const failed = target();
  const healthy = target();
  const previous = new Date(0);
  failed.lastRefresh = previous;
  failed.git.fetch = async () => { throw new Error('offline'); };
  let changes = 0;
  const controller = new RefreshController(() => [failed, healthy], () => { changes++; }, error => assert.fail(String(error)));
  context.after(() => controller.dispose());
  await assert.rejects(controller.run(), /offline/);
  assert.equal(failed.lastRefresh, previous);
  assert.ok(healthy.lastRefresh);
  assert.equal(changes, 1);
  failed.git.fetch = async () => {};
  await controller.run();
  assert.notEqual(failed.lastRefresh, previous);
  const successful = failed.lastRefresh;
  failed.git.branches = async () => { throw new Error('cannot read refs'); };
  await assert.rejects(controller.run(), /cannot read refs/);
  assert.equal(failed.lastRefresh, successful);
});

test('automatic refresh failures are reported without an unhandled rejection', async context => {
  context.mock.timers.enable({ apis: ['setInterval'] });
  const repository = target();
  repository.git.fetch = async () => { throw new Error('offline'); };
  const errors: unknown[] = [];
  const controller = new RefreshController(() => [repository], () => {}, error => errors.push(error));
  context.after(() => controller.dispose());
  context.mock.timers.tick(refreshInterval);
  await assert.rejects(controller.run(), /offline/);
  assert.equal(errors.length, 1);
  assert.equal(repository.lastRefresh, undefined);
});