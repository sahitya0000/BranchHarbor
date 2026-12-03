import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { GitRepository, redact } from '../src/git.ts';

function git(root: string, ...args: string[]): string {
  return execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

async function fixture(context: { after: (cleanup: () => Promise<void>) => void }) {
  const root = await mkdtemp(path.join(tmpdir(), 'branch-harbor-'));
  context.after(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));
  git(root, 'init', '--bare', 'remote.git');
  git(root, 'init', '-b', 'main', 'local');
  const local = path.join(root, 'local');
  git(local, 'config', 'user.name', 'Branch Harbor Test');
  git(local, 'config', 'user.email', 'test@example.invalid');
  git(local, 'config', 'core.autocrlf', 'false');
  git(local, 'config', 'commit.gpgsign', 'false');
  git(local, 'config', 'core.hooksPath', path.join(root, 'no-hooks'));
  await writeFile(path.join(local, 'file.txt'), 'base\n');
  git(local, 'add', '.');
  git(local, 'commit', '-m', 'base');
  git(local, 'remote', 'add', 'origin', path.join(root, 'remote.git'));
  git(local, 'push', '-u', 'origin', 'main');
  git(local, 'branch', 'topic');
  git(local, 'push', '-u', 'origin', 'topic');
  git(root, 'clone', '-b', 'topic', path.join(root, 'remote.git'), 'peer');
  const peer = path.join(root, 'peer');
  git(peer, 'config', 'user.name', 'Branch Harbor Peer');
  git(peer, 'config', 'user.email', 'peer@example.invalid');
  git(peer, 'config', 'core.autocrlf', 'false');
  const repository = new GitRepository(local);
  return { root, local, peer, repository };
}

async function advance(root: string, filename = 'remote.txt') {
  await writeFile(path.join(root, filename), 'new change\n');
  git(root, 'add', filename);
  git(root, 'commit', '-m', 'advance');
  git(root, 'push');
}

test('checkout switches local branches and creates remote tracking branches', async context => {
  const { local, peer, repository } = await fixture(context);
  await advance(peer);
  await repository.fetch();
  await repository.checkout('refs/heads/topic');
  assert.equal(await repository.current(), 'refs/heads/topic');
  await repository.checkout('refs/heads/topic');
  await repository.checkout('refs/remotes/origin/topic', 'feature/tracking');
  assert.equal(await repository.current(), 'refs/heads/feature/tracking');
  assert.equal(git(local, 'rev-parse', 'HEAD'), git(peer, 'rev-parse', 'HEAD'));
  assert.equal(git(local, 'rev-parse', '--symbolic-full-name', '@{upstream}'), 'refs/remotes/origin/topic');
  assert.equal(await readFile(path.join(local, 'remote.txt'), 'utf8'), 'new change\n');
  git(local, 'switch', '--detach');
  await repository.checkout('refs/heads/main');
  assert.equal(await repository.current(), 'refs/heads/main');
});

test('checkout refuses dirty files, ongoing operations, linked worktrees and invalid targets', async context => {
  const { local, root, repository } = await fixture(context);
  await writeFile(path.join(local, 'file.txt'), 'unfinished\n');
  await assert.rejects(repository.checkout('refs/heads/topic'), /Commit or stash/);
  git(local, 'add', 'file.txt');
  await assert.rejects(repository.checkout('refs/heads/topic'), /Commit or stash/);
  git(local, 'restore', '--staged', '--worktree', 'file.txt');
  await writeFile(path.join(local, 'untracked.txt'), 'keep me\n');
  await assert.rejects(repository.checkout('refs/remotes/origin/topic', 'new-local'), /Commit or stash/);
  assert.equal(await readFile(path.join(local, 'untracked.txt'), 'utf8'), 'keep me\n');
  assert.ok(!(await repository.branches()).some(branch => branch.name === 'new-local'));
  await rm(path.join(local, 'untracked.txt'));
  await writeFile(path.join(local, '.git', 'CHERRY_PICK_HEAD'), git(local, 'rev-parse', 'HEAD'));
  await assert.rejects(repository.checkout('refs/heads/topic'), /existing Git operation/);
  await rm(path.join(local, '.git', 'CHERRY_PICK_HEAD'));
  git(local, 'worktree', 'add', path.join(root, 'linked'), 'topic');
  await assert.rejects(repository.checkout('refs/heads/topic'), /worktree/);
  await assert.rejects(repository.checkout('refs/heads/missing'), /no longer exists/);
  await assert.rejects(repository.checkout('refs/remotes/origin/missing', 'new-local'), /existing local or remote/);
  await assert.rejects(repository.checkout('refs/remotes/origin/topic', '--force'), /valid/);
  await assert.rejects(repository.checkout('refs/remotes/origin/topic'), /valid/);
  await assert.rejects(repository.checkout('refs/remotes/origin/topic', 'main'), /already exists/);
  await assert.rejects(repository.checkout('HEAD'), /existing local or remote/);
  assert.equal(await repository.current(), 'refs/heads/main');
});

test('background pull preserves HEAD, index, and dirty working files', async context => {
  const { local, peer, repository } = await fixture(context);
  await advance(peer);
  await writeFile(path.join(local, 'file.txt'), 'my unfinished work\n');
  const before = git(local, 'rev-parse', 'HEAD');
  const index = git(local, 'write-tree');
  await repository.pull('topic');
  assert.equal(git(local, 'rev-parse', 'topic'), git(peer, 'rev-parse', 'HEAD'));
  assert.equal(git(local, 'rev-parse', 'HEAD'), before);
  assert.equal(git(local, 'write-tree'), index);
  assert.equal(await readFile(path.join(local, 'file.txt'), 'utf8'), 'my unfinished work\n');
  assert.equal(await repository.current(), 'refs/heads/main');
});

test('status reports behind and synchronized counts', async context => {
  const { peer, repository } = await fixture(context);
  await advance(peer);
  await repository.fetch();
  assert.equal((await repository.branches()).find(branch => branch.name === 'topic')?.behind, 1);
  await repository.sync('topic');
  assert.equal((await repository.branches()).find(branch => branch.name === 'topic')?.behind, 0);
});

test('divergence is refused without moving the local branch', async context => {
  const { local, peer, repository } = await fixture(context);
  git(local, 'checkout', 'topic');
  await writeFile(path.join(local, 'local.txt'), 'local\n');
  git(local, 'add', '.');
  git(local, 'commit', '-m', 'local');
  git(local, 'checkout', 'main');
  await advance(peer);
  const before = git(local, 'rev-parse', 'topic');
  await assert.rejects(repository.pull('topic'), /diverged/);
  assert.equal(git(local, 'rev-parse', 'topic'), before);
});

test('linked worktrees protect pulls, deletion, and rename', async context => {
  const { local, root, repository } = await fixture(context);
  git(local, 'worktree', 'add', path.join(root, 'linked'), 'topic');
  await assert.rejects(repository.pull('topic'), /worktree/);
  await assert.rejects(repository.delete('topic', true), /worktree/);
  await assert.rejects(repository.rename('topic', 'renamed'), /worktree/);
});

test('create, rename, delete, publish and upstream changes do not switch branches', async context => {
  const { repository } = await fixture(context);
  await repository.create('feature/one', 'refs/heads/topic');
  await repository.rename('feature/one', 'feature/two');
  await repository.publish('feature/two', 'origin');
  await repository.unsetUpstream('feature/two');
  await repository.setUpstream('feature/two', 'refs/remotes/origin/topic');
  await repository.delete('feature/two');
  assert.equal(await repository.current(), 'refs/heads/main');
  assert.ok(!(await repository.branches()).some(branch => branch.name === 'feature/two'));
});

test('invalid names and current branch deletion are refused', async context => {
  const { repository } = await fixture(context);
  await assert.rejects(repository.create('--force', 'HEAD'), /valid/);
  await assert.rejects(repository.create('@{-1}', 'HEAD'), /valid/);
  await assert.rejects(repository.delete('main', true), /worktree/);
  assert.equal(redact('https://user:secret@example.com/repo?token=secret'), 'https://[redacted]@example.com/repo?token=[redacted]');
});

test('push uses the selected branch and differently named upstream, not HEAD or push.default', async context => {
  const { local, peer, repository } = await fixture(context);
  await advance(peer);
  await repository.pull('topic');
  git(local, 'push', 'origin', 'topic:review');
  await repository.setUpstream('topic', 'refs/remotes/origin/review');
  git(local, 'config', 'push.default', 'current');
  git(local, 'config', 'remote.origin.push', 'refs/heads/main:refs/heads/wrong');
  await repository.push('topic');
  assert.equal(git(local, 'ls-remote', 'origin', 'refs/heads/review').split(/\s/)[0], git(local, 'rev-parse', 'topic'));
  assert.equal(git(local, 'ls-remote', 'origin', 'refs/heads/wrong'), '');
  assert.equal(await repository.current(), 'refs/heads/main');
});

test('non-fast-forward push never overwrites the remote', async context => {
  const { local, peer, repository } = await fixture(context);
  await advance(peer);
  await assert.rejects(repository.push('topic'), /rejected|fetch first|non-fast-forward/i);
  assert.equal(git(local, 'ls-remote', 'origin', 'refs/heads/topic').split(/\s/)[0], git(peer, 'rev-parse', 'HEAD'));
});

test('current branch pulls require clean files and then update the working tree', async context => {
  const { local, peer, repository } = await fixture(context);
  git(local, 'checkout', 'topic');
  await advance(peer);
  await writeFile(path.join(local, 'untracked.txt'), 'keep me\n');
  await assert.rejects(repository.pull('topic'), /Commit or stash/);
  await rm(path.join(local, 'untracked.txt'));
  await repository.pull('topic');
  assert.equal(await readFile(path.join(local, 'remote.txt'), 'utf8'), 'new change\n');
  assert.equal(git(local, 'rev-parse', 'HEAD'), git(peer, 'rev-parse', 'HEAD'));
});

test('merge source into current without checking out the source', async context => {
  const { local, peer, repository } = await fixture(context);
  await advance(peer);
  await repository.pull('topic');
  await repository.merge('refs/heads/topic', 'refs/heads/main');
  assert.equal(await repository.current(), 'refs/heads/main');
  assert.equal(git(local, 'rev-parse', 'HEAD'), git(local, 'rev-parse', 'topic'));
  assert.equal(await readFile(path.join(local, 'remote.txt'), 'utf8'), 'new change\n');
});

test('merge conflicts remain available for normal Git resolution', async context => {
  const { local, peer, repository } = await fixture(context);
  await writeFile(path.join(local, 'file.txt'), 'local conflicting edit\n');
  git(local, 'add', '.');
  git(local, 'commit', '-m', 'local conflict');
  await advance(peer, 'file.txt');
  await repository.pull('topic');
  await assert.rejects(repository.merge('refs/heads/topic', 'refs/heads/main'));
  assert.ok(git(local, 'ls-files', '-u').length > 0);
  await assert.rejects(repository.merge('refs/heads/topic', 'refs/heads/main'), /existing Git operation/);
  git(local, 'merge', '--abort');
  assert.equal(await readFile(path.join(local, 'file.txt'), 'utf8'), 'local conflicting edit\n');
});

test('merge rejects dirty files, detached HEAD, and changed current branch', async context => {
  const { local, repository } = await fixture(context);
  await writeFile(path.join(local, 'dirty.txt'), 'unfinished');
  await assert.rejects(repository.merge('refs/heads/topic', 'refs/heads/main'), /Commit or stash/);
  await rm(path.join(local, 'dirty.txt'));
  await assert.rejects(repository.merge('refs/heads/topic', 'refs/heads/other'), /current branch changed/);
  git(local, 'checkout', '--detach');
  assert.equal(await repository.current(), undefined);
  await assert.rejects(repository.merge('refs/heads/topic', 'refs/heads/main'), /current branch changed/);
});

test('unpublished and gone upstreams are distinct and safe', async context => {
  const { local, repository } = await fixture(context);
  await repository.create('unpublished', 'HEAD');
  await assert.rejects(repository.pull('unpublished'), /no supported remote upstream/);
  await assert.rejects(repository.push('unpublished'), /no supported remote upstream/);
  git(local, 'push', 'origin', '--delete', 'topic');
  await repository.fetch();
  assert.equal((await repository.branches()).find(branch => branch.name === 'topic')?.gone, true);
  await assert.rejects(repository.pull('topic'), /remote ref/);
});

test('safe delete rejects unmerged work; explicit force delete leaves HEAD intact', async context => {
  const { local, repository } = await fixture(context);
  git(local, 'checkout', '-b', 'unmerged');
  await writeFile(path.join(local, 'only-here.txt'), 'local commit');
  git(local, 'add', '.');
  git(local, 'commit', '-m', 'only here');
  git(local, 'checkout', 'main');
  const before = git(local, 'rev-parse', 'HEAD');
  await assert.rejects(repository.delete('unmerged'), /not fully merged/);
  await repository.delete('unmerged', true);
  assert.equal(git(local, 'rev-parse', 'HEAD'), before);
});

test('mirror push is refused and fetch ignores unsafe configured destination refs', async context => {
  const { local, peer, repository } = await fixture(context);
  git(local, 'config', 'remote.origin.mirror', 'true');
  await assert.rejects(repository.push('topic'), /Mirror remotes/);
  git(local, 'config', 'remote.origin.fetch', '+refs/heads/*:refs/heads/*');
  await advance(peer);
  const before = git(local, 'rev-parse', 'topic');
  await repository.fetch();
  assert.equal(git(local, 'rev-parse', 'topic'), before);
  assert.equal(git(local, 'rev-parse', 'refs/remotes/origin/topic'), git(peer, 'rev-parse', 'HEAD'));
});

test('a checkout during fetch is detected before updating local files', async context => {
  const { local, peer } = await fixture(context);
  await advance(peer);
  class CheckoutDuringFetch extends GitRepository {
    override async run(args: string[]) {
      const result = await super.run(args);
      if (args[0] === 'fetch' && args.includes('origin')) { git(local, 'checkout', 'topic'); }
      return result;
    }
  }
  const repository = new CheckoutDuringFetch(local);
  const before = git(local, 'rev-parse', 'topic');
  await assert.rejects(repository.pull('topic'), /changed during fetch/);
  assert.equal(git(local, 'rev-parse', 'topic'), before);
});

test('mutations from separate service instances are serialized by common Git directory', async context => {
  const { local } = await fixture(context);
  const events: string[] = [];
  class TracedRepository extends GitRepository {
    override async run(args: string[]) {
      if (args[0] === 'branch' && args.includes('--no-track')) { events.push(`start:${args.at(-2)}`); }
      const result = await super.run(args);
      if (args[0] === 'branch' && args.includes('--no-track')) { events.push(`end:${args.at(-2)}`); }
      return result;
    }
  }
  await Promise.all([new TracedRepository(local).create('one', 'HEAD'), new TracedRepository(local).create('two', 'HEAD')]);
  assert.equal(events.length, 4);
  assert.equal(events[0].replace('start:', ''), events[1].replace('end:', ''));
  assert.equal(events[2].replace('start:', ''), events[3].replace('end:', ''));
});

test('sync reports partial completion and retains a successful pull when push fails', async context => {
  const { local, root, peer, repository } = await fixture(context);
  await advance(peer);
  git(local, 'remote', 'set-url', '--push', 'origin', path.join(root, 'missing-remote.git'));
  await assert.rejects(repository.sync('topic'), /Pull completed, but push failed/);
  assert.equal(git(local, 'rev-parse', 'topic'), git(peer, 'rev-parse', 'HEAD'));
  assert.equal(await repository.current(), 'refs/heads/main');
});

test('failed mutations do not poison the repository queue; remote start points work', async context => {
  const { repository } = await fixture(context);
  await assert.rejects(repository.create('bad name', 'HEAD'));
  await repository.create('from-remote', 'refs/remotes/origin/topic');
  const branch = (await repository.branches()).find(branch => branch.name === 'from-remote');
  assert.ok(branch);
  assert.equal(branch.upstream, '');
  assert.equal(await repository.current(), 'refs/heads/main');
});

test('local and remote branch dates match their tip commit timestamps', async context => {
  const { local, repository } = await fixture(context);
  const expected = Number(git(local, 'show', '-s', '--format=%ct', 'main')) * 1000;
  assert.ok(Number.isFinite(expected));
  assert.equal((await repository.branches()).find(branch => branch.name === 'main')?.committedAt, expected);
  assert.equal((await repository.remoteBranches()).find(branch => branch.name === 'origin/main')?.committedAt, expected);
});
test('compare previews a pull request: merge-base diff, divergence, commits and optional uncommitted files', async context => {
  const { local, repository } = await fixture(context);
  const mergeBase = git(local, 'rev-parse', 'HEAD');
  git(local, 'switch', '-c', 'feature');
  await writeFile(path.join(local, 'file.txt'), 'base\nmore\n');
  git(local, 'commit', '-am', 'modify file');
  const first = git(local, 'rev-parse', 'HEAD');
  await writeFile(path.join(local, 'new.txt'), 'one\ntwo\n');
  git(local, 'add', 'new.txt');
  git(local, 'commit', '-m', 'add new');
  git(local, 'switch', 'main');
  await advance(local, 'main-only.txt');
  git(local, 'switch', 'feature');
  const base = await repository.resolveBase();
  assert.equal(base, 'refs/remotes/origin/main');
  const committed = await repository.compare(base!, false);
  assert.equal(committed.mergeBase, mergeBase);
  assert.equal(committed.head, 'refs/heads/feature');
  assert.deepEqual([committed.ahead, committed.behind], [2, 1]);
  assert.deepEqual(committed.commits.map(commit => commit.subject), ['add new', 'modify file']);
  assert.deepEqual(committed.files, [
    { status: 'M', path: 'file.txt', additions: 1, deletions: 0, binary: false },
    { status: 'A', path: 'new.txt', additions: 2, deletions: 0, binary: false },
  ], 'Base-only commits are excluded, as in a pull request');
  assert.deepEqual(committed.conflicts, []);
  await writeFile(path.join(local, 'new.txt'), 'one\ntwo\nthree\n');
  await writeFile(path.join(local, 'untracked.txt'), 'draft\n');
  const working = await repository.compare(base!, true);
  assert.deepEqual(working.files.map(file => [file.status, file.path, file.additions]), [['M', 'file.txt', 1], ['A', 'new.txt', 3], ['U', 'untracked.txt', undefined]]);
  assert.ok(!(await repository.compare(base!, false)).files.some(file => file.path === 'untracked.txt'));
  assert.equal(git(local, 'status', '--porcelain'), 'M new.txt\n?? untracked.txt', 'Comparison leaves the index and working tree untouched');
  assert.equal(await repository.showFile(mergeBase, 'file.txt'), 'base\n');
  assert.equal(await repository.showFile(mergeBase, 'new.txt'), '');
  await assert.rejects(repository.showFile('--output=x', 'file.txt'), /valid commit/);
  assert.deepEqual(await repository.commitChanges(first), { parent: mergeBase, files: [{ status: 'M', path: 'file.txt' }] });
  assert.deepEqual((await repository.commitChanges(mergeBase)).files, [{ status: 'A', path: 'file.txt' }], 'Root commits compare with an empty tree');
});

test('compare predicts conflicts and resolves configured, detected and missing base branches', async context => {
  const { local, repository } = await fixture(context);
  git(local, 'switch', '-c', 'feature');
  await writeFile(path.join(local, 'file.txt'), 'feature\n');
  git(local, 'commit', '-am', 'feature edit');
  git(local, 'switch', 'main');
  await writeFile(path.join(local, 'file.txt'), 'main\n');
  git(local, 'commit', '-am', 'main edit');
  git(local, 'push');
  git(local, 'switch', 'feature');
  const [major, minor] = git(local, '--version').match(/(\d+)\.(\d+)/)!.slice(1).map(Number);
  const comparison = await repository.compare('refs/remotes/origin/main', false);
  if (major > 2 || minor >= 38) { assert.deepEqual(comparison.conflicts, ['file.txt']); }
  assert.equal((await repository.compare('refs/remotes/origin/main', false, false)).conflicts, undefined);
  assert.equal(git(local, 'rev-parse', 'HEAD'), comparison.headOid, 'Conflict checks do not move HEAD');
  assert.equal(git(local, 'status', '--porcelain'), '');
  assert.equal(await repository.resolveBase('main'), 'refs/remotes/origin/main');
  assert.equal(await repository.resolveBase('origin/main'), 'refs/remotes/origin/main');
  assert.equal(await repository.resolveBase('refs/heads/main'), 'refs/heads/main');
  assert.equal(await repository.resolveBase('missing'), undefined);
  git(local, 'remote', 'set-head', 'origin', 'topic');
  assert.equal(await repository.resolveBase(), 'refs/remotes/origin/topic');
  await assert.rejects(repository.compare('refs/heads/missing', false), /was not found/);
  git(local, 'switch', '--orphan', 'lonely');
  await writeFile(path.join(local, 'file.txt'), 'lonely\n');
  git(local, 'add', 'file.txt');
  git(local, 'commit', '-m', 'unrelated');
  await assert.rejects(repository.compare('refs/remotes/origin/main', false), /shares no history/);
});
