import { test } from 'node:test';
import assert from 'node:assert/strict';
import { branchContext, commitAge, refreshAge, syncLabel } from '../src/presentation.ts';
import type { Branch } from '../src/git.ts';

const base: Branch = { name: 'topic', ref: 'refs/heads/topic', oid: 'a'.repeat(40), current: false, upstream: 'refs/remotes/origin/topic', remote: 'origin', remoteRef: 'refs/heads/topic', ahead: 0, behind: 0, gone: false, worktree: '', subject: '', committedAt: 0 };

test('commit ages handle minute, hour and day boundaries and clock skew', () => {
  const now = Date.UTC(2026, 8, 25);
  for (const [seconds, label] of [[0, 'just now'], [59, 'just now'], [60, '1 min ago'], [120, '2 mins ago'], [3599, '59 mins ago'], [3600, '1 hour ago'], [7200, '2 hours ago'], [86399, '23 hours ago'], [86400, '1 day ago'], [172800, '2 days ago']] as const) {
    assert.equal(commitAge(now - seconds * 1000, now), `Committed ${label}`);
  }
  assert.equal(commitAge(now + 60000, now), 'Committed just now');
  assert.equal(commitAge(NaN, now), 'Commit time unknown');
  assert.equal(commitAge(Infinity, now), 'Commit time unknown');
});

test('all sync states have distinct accessible labels', () => {
  assert.equal(syncLabel(base), 'Up to date');
  assert.equal(syncLabel({ ...base, upstream: '' }), 'Not published');
  assert.equal(syncLabel({ ...base, gone: true }), 'Upstream missing');
  assert.equal(syncLabel({ ...base, ahead: 2 }), '2 ahead');
  assert.equal(syncLabel({ ...base, behind: 3 }), '3 behind');
  assert.equal(syncLabel({ ...base, ahead: 2, behind: 3 }), '2 ahead, 3 behind (diverged)');
});

test('context menus distinguish current, linked, inactive and unpublished branches', () => {
  assert.equal(branchContext(base), 'local.inactive.tracked');
  assert.equal(branchContext({ ...base, current: true }), 'local.current.tracked');
  assert.equal(branchContext({ ...base, worktree: '/other' }), 'local.worktree.tracked');
  assert.equal(branchContext({ ...base, upstream: '' }), 'local.inactive.unpublished');
});

test('refresh hover distinguishes never refreshed and elapsed success times', () => {
  const now = Date.UTC(2026, 8, 25);
  assert.equal(refreshAge(undefined, now), 'Not refreshed this session');
  assert.equal(refreshAge(new Date(NaN), now), 'Not refreshed this session');
  assert.match(refreshAge(new Date(now), now), /^Last refreshed just now \(/);
  assert.match(refreshAge(new Date(now - 120000), now), /^Last refreshed 2 mins ago \(/);
  assert.match(refreshAge(new Date(now - 7200000), now), /^Last refreshed 2 hours ago \(/);
});