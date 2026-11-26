import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';

function fixture(context: { after: (callback: () => void) => void }, nested = true) {
  const root = mkdtempSync(path.join(tmpdir(), 'branch-harbor-version-'));
  context.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const extension = nested ? path.join(root, 'BranchHarbor') : root;
  mkdirSync(path.join(extension, 'scripts'), { recursive: true });
  mkdirSync(path.join(extension, '.githooks'));
  for (const name of ['version-on-commit.mjs', 'install-hooks.mjs']) {
    copyFileSync(path.join(process.cwd(), 'scripts', name), path.join(extension, 'scripts', name));
  }
  const hook = path.join(extension, '.githooks', 'pre-commit');
  copyFileSync(path.join(process.cwd(), '.githooks', 'pre-commit'), hook);
  chmodSync(hook, 0o755);
  const git = (...args: string[]) => execFileSync('git', ['-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-b', 'main');
  git('config', 'user.name', 'Version Test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'core.autocrlf', 'false');
  git('config', 'core.hooksPath', path.join(extension, '.githooks'));
  if (nested) {
    writeFileSync(path.join(root, '.gitignore'), 'package-lock.json\n');
    copyFileSync(path.join(process.cwd(), '.gitignore'), path.join(extension, '.gitignore'));
  }
  const writeVersions = (version: string) => {
    writeFileSync(path.join(extension, 'package.json'), JSON.stringify({ name: 'branch-harbor', version }, null, 2) + '\n');
    writeFileSync(path.join(extension, 'package-lock.json'), JSON.stringify({ name: 'branch-harbor', version, lockfileVersion: 3, packages: { '': { version } } }, null, 2) + '\n');
  };
  writeVersions('0.1.1');
  git('add', '.');
  git('commit', '-m', 'initial');
  const version = () => JSON.parse(readFileSync(path.join(extension, 'package.json'), 'utf8')).version;
  const stageChange = () => {
    writeFileSync(path.join(extension, 'change.txt'), String(Math.random()));
    git('add', '.');
  };
  return { root, extension, git, writeVersions, version, stageChange };
}

test('hook bumps version on each extension commit and keeps the lockfile synchronized', context => {
  const { root, extension, git, stageChange, version } = fixture(context);
  stageChange();
  git('commit', '-m', 'first change');
  assert.equal(version(), '0.1.2');
  stageChange();
  git('commit', '-m', 'second change');
  assert.equal(version(), '0.1.3');
  const lockfile = JSON.parse(readFileSync(path.join(extension, 'package-lock.json'), 'utf8'));
  assert.equal(lockfile.version, version());
  assert.equal(lockfile.packages[''].version, version());
  assert.equal(git('status', '--porcelain'), '');
  writeFileSync(path.join(root, 'unrelated.txt'), 'unrelated');
  git('add', 'unrelated.txt');
  git('commit', '-m', 'unrelated change');
  assert.equal(version(), '0.1.3');
});

test('manual version advances are preserved and retries do not double-bump', context => {
  const { extension, git, writeVersions, stageChange, version } = fixture(context, false);
  writeVersions('0.2.0');
  stageChange();
  git('commit', '-m', 'minor release');
  assert.equal(version(), '0.2.0');
  stageChange();
  const hook = path.join(extension, 'scripts', 'version-on-commit.mjs');
  execFileSync(process.execPath, [hook], { cwd: extension });
  execFileSync(process.execPath, [hook], { cwd: extension });
  assert.equal(version(), '0.2.1');
  git('commit', '-m', 'retried commit');
  assert.equal(version(), '0.2.1');
});

test('partially staged manifests are not overwritten', context => {
  const { root, extension, stageChange, version } = fixture(context);
  stageChange();
  const manifest = path.join(extension, 'package.json');
  const original = readFileSync(manifest, 'utf8');
  const unstaged = original.replace('branch-harbor', 'branch-harbor-unstaged');
  writeFileSync(manifest, unstaged);
  const result = spawnSync(process.execPath, [path.join(extension, 'scripts', 'version-on-commit.mjs')], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Stage or stash/);
  assert.equal(readFileSync(manifest, 'utf8'), unstaged);
  assert.equal(version(), '0.1.1');
});

test('installer enables the hook without replacing existing active hooks', context => {
  const { root, extension, git } = fixture(context);
  git('config', '--unset', 'core.hooksPath');
  const installer = path.join(extension, 'scripts', 'install-hooks.mjs');
  const existing = path.join(root, '.git', 'hooks', 'pre-commit');
  writeFileSync(existing, '#!/bin/sh\nexit 0\n');
  const refused = spawnSync(process.execPath, [installer], { cwd: extension, encoding: 'utf8' });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /Existing hooks/);
  assert.equal(readFileSync(existing, 'utf8'), '#!/bin/sh\nexit 0\n');
  rmSync(existing);
  execFileSync(process.execPath, [installer], { cwd: extension });
  assert.equal(git('config', '--get', 'core.hooksPath'), 'BranchHarbor/.githooks');
  execFileSync(process.execPath, [installer], { cwd: extension });
  const custom = path.join(root, 'custom-hooks');
  mkdirSync(custom);
  writeFileSync(path.join(custom, 'pre-commit'), '#!/bin/sh\nexit 0\n');
  git('config', 'core.hooksPath', 'custom-hooks');
  const customRefused = spawnSync(process.execPath, [installer], { cwd: extension, encoding: 'utf8' });
  assert.equal(customRefused.status, 1);
  assert.equal(git('config', '--get', 'core.hooksPath'), 'custom-hooks');
});

test('extension ignore exception includes the lockfile despite the parent ignore rule', context => {
  const { git } = fixture(context);
  assert.equal(git('ls-files', '--', 'BranchHarbor/package-lock.json'), 'BranchHarbor/package-lock.json');
  assert.equal(JSON.parse(git('show', 'HEAD:BranchHarbor/package-lock.json')).version, '0.1.1');
});

test('missing staged lockfile gives actionable guidance and leaves staged work intact', context => {
  const { root, extension, git, stageChange, version } = fixture(context);
  stageChange();
  git('rm', '--cached', '--', 'BranchHarbor/package-lock.json');
  const stagedBefore = git('diff', '--cached');
  const lockfileBefore = readFileSync(path.join(extension, 'package-lock.json'), 'utf8');
  const result = spawnSync(process.execPath, [path.join(extension, 'scripts', 'version-on-commit.mjs')], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Required version file BranchHarbor\/package-lock.json is not staged/);
  assert.match(result.stderr, /git add -- "BranchHarbor\/package-lock.json"/);
  assert.equal(git('diff', '--cached'), stagedBefore);
  assert.equal(readFileSync(path.join(extension, 'package-lock.json'), 'utf8'), lockfileBefore);
  assert.equal(version(), '0.1.1');
  git('add', '--', 'BranchHarbor/package-lock.json');
  git('commit', '-m', 'retry after staging lockfile');
  assert.equal(version(), '0.1.2');
});