import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { rm, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import type { CompareTree } from '../../src/compareTree';
import type { BranchTree } from '../../src/tree';
import { searchPickerItems } from '../../src/tree';

export async function run(): Promise<void> {
  const extension = vscode.extensions.all.find(extension => extension.packageJSON.name === 'branch-harbor');
  assert.ok(extension, 'Extension is installed in the development host');
  const api = await extension.activate() as { tree: BranchTree; compareTree: CompareTree };
  assert.ok(extension.isActive);
  const commands = await vscode.commands.getCommands(true);
  for (const command of extension.packageJSON.contributes.commands as { command: string }[]) {
    assert.ok(commands.includes(command.command), `Command registered: ${command.command}`);
  }
  assert.ok(!commands.includes('branchHarbor.setUpstream'));
  assert.ok(!commands.includes('branchHarbor.unsetUpstream'));
  assert.ok(!commands.includes('branchHarbor.filter'));
  assert.ok(!commands.includes('branchHarbor.fetch'));
  assert.ok(!commands.includes('branchHarbor.delete'));
  await vscode.commands.executeCommand('workbench.view.extension.branchHarbor');
  if (!api.tree.repositories.length) {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { subscription.dispose(); reject(new Error('Git repository discovery timed out')); }, 20000);
      const subscription = api.tree.onDidChangeTreeData(() => {
        if (api.tree.repositories.length) { clearTimeout(timer); subscription.dispose(); resolve(); }
      });
    });
  }
  assert.equal(api.tree.repositories.length, 1);
  const repository = api.tree.repositories[0];
  const nodes = await api.tree.getChildren(repository);
  const current = nodes.find(node => node.label === 'main');
  const inactive = nodes.find(node => node.label === 'feature/sidebar');
  assert.ok(current);
  assert.ok(inactive);
  assert.equal(current.contextValue, 'local.current.unpublished');
  assert.equal(inactive.contextValue, 'local.inactive.unpublished');
  assert.equal(inactive.command?.command, 'branchHarbor.actions');
  assert.ok(String(current.description).includes('Current'));
  assert.match(String(current.description), /Committed (just now|\d+ (min|hour|day)s? ago)/);
  assert.match(current.accessibilityInformation?.label ?? '', /Committed/);
  await vscode.commands.executeCommand('branchHarbor.copy', inactive);
  assert.equal(await vscode.env.clipboard.readText(), 'feature/sidebar');
  const searchItems = await api.tree.searchItems();
  assert.ok(searchItems.every(result => result.description?.startsWith('Local')), 'Blank search hides remote branches');
  const remoteGroup = nodes.find(node => node.contextValue === 'branchGroup');
  assert.ok(remoteGroup);
  const readRemoteBranches = repository.git.remoteBranches;
  repository.git.remoteBranches = async () => { throw new Error('Remote refs must not be read without a filter'); };
  try {
    await api.tree.searchItems('   ');
    await api.tree.getChildren(remoteGroup);
  } finally { repository.git.remoteBranches = readRemoteBranches; }
  const hiddenRemotes = await api.tree.getChildren(remoteGroup);
  assert.equal(hiddenRemotes.length, 1);
  assert.equal(hiddenRemotes[0].command?.command, 'branchHarbor.filterRemote');
  assert.ok(searchItems.every(result => result.item.tooltip === undefined), 'Search does not format tooltips before hover');
  const picker = vscode.window.createQuickPick<ReturnType<typeof searchPickerItems>[number]>();
  try {
    picker.matchOnDescription = true;
    picker.matchOnDetail = true;
    picker.items = searchPickerItems([
      { ...searchItems[0], label: 'unrelated', description: 'Local', detail: '', item: searchItems[0].item },
      { ...searchItems[0], label: 'z-topic-newest', description: 'Remote', detail: '', item: searchItems[0].item },
      { ...searchItems[0], label: 'topic', description: 'Local', detail: '', item: searchItems[0].item },
    ]);
    picker.show();
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { changed.dispose(); reject(new Error('Filtered picker did not select a result')); }, 5000);
      const changed = picker.onDidChangeActive(items => {
        if (!items[0] || items[0].description === 'unrelated') { return; }
        clearTimeout(timer);
        changed.dispose();
        try { assert.equal(items[0].description, 'z-topic-newest'); resolve(); }
        catch (error) { reject(error); }
      });
      picker.value = 'topic';
    });
  } finally { picker.dispose(); }
  const localBranches = await repository.git.branches();
  const remoteBranches = await repository.git.remoteBranches();
  const originalBranches = repository.git.branches;
  const originalRemoteBranches = repository.git.remoteBranches;
  try {
    repository.git.branches = async () => localBranches.map(branch => ({
      ...branch, committedAt: branch.name === 'main' ? 1000 : 2000,
    }));
    repository.git.remoteBranches = async () => [
      { ...remoteBranches[0], name: 'topic-unknown-date', committedAt: NaN },
      { ...remoteBranches[0], name: 'topic-z-newest', committedAt: 3000 },
      { ...remoteBranches[0], name: 'topic-a-tied', committedAt: 2000 },
      { ...remoteBranches[0], name: 'topic-b-tied', committedAt: 2000 },
      { ...remoteBranches[0], name: 'unrelated', committedAt: 4000 },
    ];
    assert.deepEqual((await api.tree.searchItems(' TOPIC ')).map(item => item.label),
      ['topic-z-newest', 'topic-a-tied', 'topic-b-tied', 'topic-unknown-date']);
    api.tree.setRemoteFilter(' TOPIC ');
    assert.deepEqual((await api.tree.getChildren(remoteGroup)).map(item => item.label),
      ['topic-z-newest', 'topic-a-tied', 'topic-b-tied', 'topic-unknown-date']);
    api.tree.setRemoteFilter('no-match');
    assert.equal((await api.tree.getChildren(remoteGroup))[0].label, 'No matching remote branches');
    api.tree.setRemoteFilter('   ');
    assert.equal((await api.tree.getChildren(remoteGroup))[0].command?.command, 'branchHarbor.filterRemote');
    let completeRead!: (branches: typeof remoteBranches) => void;
    repository.git.remoteBranches = () => new Promise(resolve => { completeRead = resolve; });
    api.tree.setRemoteFilter('topic');
    const pendingChildren = api.tree.getChildren(remoteGroup);
    api.tree.setRemoteFilter('');
    completeRead(remoteBranches);
    assert.deepEqual(await pendingChildren, [], 'Clearing a filter discards an in-flight remote read');
  } finally {
    repository.git.branches = originalBranches;
    repository.git.remoteBranches = originalRemoteBranches;
  }
  assert.ok(searchItems.some(result => result.label === 'feature/sidebar' && result.description?.startsWith('Local')));
  const remote = (await api.tree.searchItems('REMOTE-ONLY')).find(result => result.label === 'origin/remote-only');
  assert.ok(remote);
  const resolvedRemote = api.tree.resolveTreeItem(remote.item, remote.item);
  assert.match(String(resolvedRemote.tooltip), /Based on the last fetched remote-tracking ref/);
  assert.ok(remote.description?.startsWith('Remote'));
  assert.match(String(remote.item.description), /Committed (just now|\d+ (min|hour|day)s? ago)/);
  assert.match(remote.item.accessibilityInformation?.label ?? '', /Committed/);
  const parent = api.tree.getParent(remote.item);
  assert.ok(parent);
  assert.equal(parent.label, 'Remote Branches');
  assert.equal(api.tree.getParent(parent), repository);
  api.tree.setRemoteFilter('remote-only');
  assert.ok((await api.tree.getChildren(parent)).some(node => node.id === remote.item.id));
  await vscode.commands.executeCommand('branchHarbor.copy', remote.item);
  assert.equal(await vscode.env.clipboard.readText(), 'origin/remote-only');
  assert.equal(Boolean(repository.lastRefresh), false);
  const remotePath = (await repository.git.run(['remote', 'get-url', 'origin'])).trim();
  execFileSync('git', ['-C', remotePath, 'branch', 'new-remote-branch', 'main']);
  assert.ok(!(await repository.git.remoteBranches()).some(branch => branch.name === 'origin/new-remote-branch'));
  await vscode.commands.executeCommand('branchHarbor.refresh');
  assert.ok(repository.lastRefresh instanceof Date);
  assert.ok((await repository.git.remoteBranches()).some(branch => branch.name === 'origin/new-remote-branch'));
  const refreshedNodes = await api.tree.getChildren(repository);
  assert.match(String(repository.tooltip), /Last refreshed just now/);
  const refreshedLocal = refreshedNodes.find(node => node.label === 'main');
  assert.ok(refreshedLocal);
  assert.equal(refreshedLocal.tooltip, undefined);
  const resolvedLocal = api.tree.resolveTreeItem(refreshedLocal, refreshedLocal);
  assert.ok(resolvedLocal.tooltip instanceof vscode.MarkdownString);
  assert.match(resolvedLocal.tooltip.value, /Last&nbsp;refreshed&nbsp;just&nbsp;now/);
  await vscode.commands.executeCommand('branchHarbor.zoomIn');
  const checkoutTarget = refreshedNodes.find(node => node.label === 'feature/sidebar');
  assert.ok(checkoutTarget);
  await vscode.commands.executeCommand('branchHarbor.checkout', checkoutTarget);
  assert.equal(await repository.git.current(), 'refs/heads/feature/sidebar');
  const checkedOutNodes = await api.tree.getChildren(repository);
  assert.ok(checkedOutNodes.some(node => node.label === 'feature/sidebar' && node.contextValue?.includes('current')));
  await vscode.commands.executeCommand('branchHarbor.checkout', refreshedLocal);
  assert.equal(await repository.git.current(), 'refs/heads/main');
  await vscode.commands.executeCommand('branchHarbor.zoomOut');
  const root = (await api.compareTree.getChildren())[0];
  assert.equal(root.description, 'main → origin/main', 'The fetched remote-tracking main is preferred over local main');
  assert.ok((await api.compareTree.getChildren(root)).some(node => node.label === 'No changes compared to origin/main'));
  const example = path.join(repository.git.root, 'example.txt');
  const added = path.join(repository.git.root, 'compare-new.txt');
  try {
    await writeFile(example, 'Branch Harbor host test\nchanged\n');
    await writeFile(added, 'new file\n');
    await api.compareTree.getChildren();
    const filesGroup = (await api.compareTree.getChildren(root)).find(node => node.label === 'Files Changed');
    assert.ok(filesGroup);
    assert.equal(filesGroup.description, '2 files · +1 −0');
    const files = await api.compareTree.getChildren(filesGroup);
    assert.deepEqual(files.map(node => [node.label, node.resourceUri?.query]), [['compare-new.txt', 'U'], ['example.txt', 'M']]);
    const [untrackedChange, modifiedChange] = files.map(node => (node as unknown as { changes(): (vscode.Uri | undefined)[] }).changes());
    assert.equal(untrackedChange[1], undefined, 'New files have no base side, so multi-diff shows them as added');
    assert.equal(modifiedChange[1]?.path, modifiedChange[0]?.path, 'Base and working sides share the file path, so multi-diff does not report a rename');
    assert.equal(modifiedChange[2]?.toString(), modifiedChange[0]?.toString());
    await vscode.commands.executeCommand('branchHarbor.compare.openChange', files[1]);
    const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
    assert.ok(input instanceof vscode.TabInputTextDiff, 'Clicking a changed file opens a diff');
    assert.equal(input.original.scheme, 'branch-harbor');
    assert.equal(input.modified.fsPath, vscode.Uri.file(example).fsPath, 'The working tree side stays editable');
    assert.equal((await vscode.workspace.openTextDocument(input.original)).getText(), 'Branch Harbor host test\n');
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  } finally {
    execFileSync('git', ['-C', repository.git.root, 'checkout', '--', 'example.txt']);
    await rm(added, { force: true });
  }
  console.log('Branch Harbor host smoke passed: activation, commands, Git discovery, commit ages, search, copy, window zoom and compare with base.');
}