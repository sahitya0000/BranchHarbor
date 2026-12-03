import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, copyFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { tmpdir } from 'node:os';

const root = process.cwd();
const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

test('manifest commands, menus, icons and trust declarations are consistent', () => {
  const commands = new Set(manifest.contributes.commands.map((entry: { command: string }) => entry.command));
  assert.equal(commands.size, manifest.contributes.commands.length);
  for (const entries of Object.values(manifest.contributes.menus) as { command: string }[][]) {
    for (const entry of entries) { assert.ok(commands.has(entry.command), entry.command); }
  }
  assert.equal(manifest.capabilities.untrustedWorkspaces.supported, false);
  assert.equal(manifest.capabilities.virtualWorkspaces.supported, false);
  assert.deepEqual(manifest.extensionKind, ['workspace']);
  assert.ok(existsSync(path.join(root, manifest.icon)));
  const png = readFileSync(path.join(root, manifest.icon));
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 256);
  assert.equal(png.readUInt32BE(20), 256);
  assert.equal(manifest.dependencies, undefined);
  assert.ok(commands.has('branchHarbor.search'));
  assert.ok(commands.has('branchHarbor.checkout'));
  const checkout = manifest.contributes.menus['view/item/context'].find((entry: { command: string }) => entry.command === 'branchHarbor.checkout');
  assert.equal(checkout.when, 'view == branchHarbor.branches && viewItem =~ /^(local\\.inactive\\.|remote$)/');
  assert.ok(!commands.has('branchHarbor.delete'));
  assert.ok(commands.has('branchHarbor.forceDelete'));
  const deleteMenus = manifest.contributes.menus['view/item/context']
    .filter((entry: { command: string }) => /delete/i.test(entry.command));
  assert.deepEqual(deleteMenus.map((entry: { command: string }) => entry.command), ['branchHarbor.forceDelete']);
  assert.ok(commands.has('branchHarbor.zoomIn'));
  assert.ok(commands.has('branchHarbor.zoomOut'));
  assert.ok(!manifest.contributes.menus['view/title'].some((entry: { command: string }) => entry.command === 'branchHarbor.zoomIn'));
  assert.ok(!manifest.contributes.menus['view/title'].some((entry: { command: string }) => entry.command === 'branchHarbor.zoomOut'));
  assert.ok(!commands.has('branchHarbor.filter'));
  assert.ok(commands.has('branchHarbor.filterRemote'));
  assert.ok(manifest.contributes.menus['view/item/context'].some((entry: { command: string; when: string }) =>
    entry.command === 'branchHarbor.filterRemote' && entry.when.includes('viewItem == branchGroup')));
  assert.ok(commands.has('branchHarbor.refresh'));
  assert.ok(!commands.has('branchHarbor.fetch'));
  const allMenus = (Object.values(manifest.contributes.menus) as { command: string }[][]).flat();
  assert.equal(allMenus.filter(entry => entry.command === 'branchHarbor.refresh').length, 1);
  assert.ok(!allMenus.some(entry => entry.command === 'branchHarbor.fetch'));
  const toolbar = manifest.contributes.menus['view/title'] as { command: string; group: string; when: string }[];
  assert.deepEqual(toolbar.filter(entry => entry.group.startsWith('navigation@') && entry.when === 'view == branchHarbor.branches')
    .sort((left, right) => left.group.localeCompare(right.group)).map(entry => entry.command),
  ['branchHarbor.search', 'branchHarbor.refresh', 'branchHarbor.create']);
  for (const entry of manifest.contributes.menus['view/item/context']) {
    const command = manifest.contributes.commands.find((command: { command: string }) => command.command === entry.command);
    assert.match(command.icon, /^\$\([a-z-]+\)$/);
  }
  assert.ok(!commands.has('branchHarbor.setUpstream'));
  assert.ok(!commands.has('branchHarbor.unsetUpstream'));
  assert.equal(manifest.contributes.configuration.properties['branchHarbor.confirmPush'], undefined);
  const copyMenus = manifest.contributes.menus['view/item/context'].filter((entry: { command: string }) => entry.command === 'branchHarbor.copy');
  assert.equal(copyMenus.length, 1);
  assert.equal(copyMenus[0].group, 'inline@4');
});

test('compare view contributes base selection, view toggles and internal-only row commands', () => {
  assert.ok(manifest.contributes.views.branchHarbor.some((view: { id: string }) => view.id === 'branchHarbor.compare'));
  const toolbar = manifest.contributes.menus['view/title'] as { command: string; when: string }[];
  for (const command of ['changeBase', 'openAll', 'refresh', 'viewAsList', 'viewAsTree', 'toggleUncommitted']) {
    assert.ok(toolbar.some(entry => entry.command === `branchHarbor.compare.${command}` && entry.when.startsWith('view == branchHarbor.compare')), command);
  }
  const hidden = manifest.contributes.menus.commandPalette.filter((entry: { when: string }) => entry.when === 'false').map((entry: { command: string }) => entry.command);
  for (const command of ['openChange', 'openFile', 'openCommit']) { assert.ok(hidden.includes(`branchHarbor.compare.${command}`), command); }
  const toggle = manifest.contributes.commands.find((entry: { command: string }) => entry.command === 'branchHarbor.compare.toggleUncommitted');
  assert.equal(toggle.toggled, 'config.branchHarbor.compare.includeUncommitted');
  const properties = manifest.contributes.configuration.properties;
  assert.deepEqual(['baseBranch', 'includeUncommitted', 'viewAsTree', 'checkConflicts'].map(key => properties[`branchHarbor.compare.${key}`]?.default), ['', true, true, true]);
  assert.ok(manifest.contributes.menus['view/item/context'].some((entry: { command: string; when: string }) =>
    entry.command === 'branchHarbor.compare.setBase' && entry.when.startsWith('view == branchHarbor.branches')));
});

test('public release guard rejects placeholder ownership and accepts configured metadata', context => {
  const temporary = mkdtempSync(path.join(tmpdir(), 'branch-harbor-release-'));
  context.after(() => rmSync(temporary, { recursive: true, force: true }));
  mkdirSync(path.join(temporary, 'scripts'));
  const script = path.join(temporary, 'scripts', 'release-check.mjs');
  copyFileSync(path.join(root, 'scripts', 'release-check.mjs'), script);
  writeFileSync(path.join(temporary, 'package.json'), JSON.stringify({ publisher: 'branch-harbor-local', license: 'UNLICENSED' }));
  const blocked = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /publisher ID you own/);
  assert.match(blocked.stderr, /approved license/);
  writeFileSync(path.join(temporary, 'package.json'), JSON.stringify({ publisher: 'test-owner', license: 'MIT', repository: { url: 'https://example.invalid/repo' }, bugs: { url: 'https://example.invalid/issues' } }));
  const configured = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(configured.status, 0);
});