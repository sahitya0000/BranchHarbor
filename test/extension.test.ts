import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import type * as vscode from 'vscode';
import type { activate } from '../src/extension.ts';

const bundle = buildSync({
  entryPoints: ['src/extension.ts'], bundle: true, platform: 'node',
  format: 'cjs', external: ['vscode'], write: false,
}).outputFiles[0].text;

test('branch clicks offer Checkout and only Force Delete, with explicit Yes/No confirmation', async context => {
  const subscriptions: { dispose(): void }[] = [];
  context.after(() => { for (const subscription of subscriptions) { subscription.dispose(); } });
  const disposable = () => ({ dispose() {} });
  const commands = new Map<string, (...args: unknown[]) => Promise<unknown>>();
  let chosenCommand: string | undefined;
  let response: string | undefined;
  const warnings: { message: string; options: unknown; items: vscode.MessageItem[] }[] = [];
  const menus: { command: string; label: string }[][] = [];
  const deletions: unknown[][] = [];
  const checkouts: unknown[][] = [];
  class TreeItem {
    label: string;
    collapsibleState?: number;
    constructor(label: string, collapsibleState?: number) {
      this.label = label;
      this.collapsibleState = collapsibleState;
    }
  }
  class EventEmitter {
    event = disposable;
    fire() {}
    dispose() {}
  }
  const api = {
    workspace: {
      isTrusted: true,
      getConfiguration: () => ({ get: () => 120 }),
      registerTextDocumentContentProvider: disposable,
      onDidChangeConfiguration: disposable,
    },
    window: {
      createOutputChannel: () => ({ ...disposable(), appendLine() {}, show() {} }),
      createTreeView: () => ({ ...disposable(), visible: false, onDidChangeVisibility: disposable }),
      registerFileDecorationProvider: disposable,
      onDidChangeWindowState: disposable,
      setStatusBarMessage: disposable,
      withProgress: async (_options: unknown, operation: () => Promise<unknown>) => operation(),
      showErrorMessage: async (message: string) => { assert.fail(message); },
      showInputBox: async () => { assert.fail('Deletion must not request a branch name'); },
      showQuickPick: async (items: { command: string; label: string }[]) => {
        menus.push(items);
        return items.find(item => item.command === chosenCommand);
      },
      showWarningMessage: async (message: string, options: unknown, ...items: vscode.MessageItem[]) => {
        warnings.push({ message, options, items });
        return items.find(item => item.title === response);
      },
    },
    commands: {
      registerCommand: (name: string, handler: (...args: unknown[]) => Promise<unknown>) => {
        commands.set(name, handler);
        return disposable();
      },
      executeCommand: async (name: string, ...args: unknown[]) => commands.get(name)?.(...args),
    },
    extensions: {
      getExtension: () => ({
        activate: async () => ({ getAPI: () => ({
          git: { path: 'git' },
          repositories: [{ rootUri: { fsPath: process.cwd() }, state: { onDidChange: disposable } }],
          onDidOpenRepository: disposable, onDidCloseRepository: disposable,
        }) }),
      }),
    },
    TreeItem, EventEmitter,
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    ThemeIcon: class {}, ThemeColor: class {},
    ProgressLocation: { Window: 10 },
  };
  const module: { exports: { activate?: typeof activate } } = { exports: {} };
  const require = createRequire(path.join(process.cwd(), 'package.json'));
  runInNewContext(bundle, {
    exports: module.exports, module, setInterval, clearInterval, setTimeout, clearTimeout,
    require: (name: string) => name === 'vscode' ? api : require(name),
  });
  assert.ok(module.exports.activate);
  const state = new Map<string, unknown>();
  const workspaceState = {
    get: (key: string, fallback?: unknown) => state.get(key) ?? fallback,
    update: async (key: string, value: unknown) => { state.set(key, value); },
  };
  const extension = await module.exports.activate({ subscriptions, workspaceState } as unknown as vscode.ExtensionContext);
  const repository = extension!.tree.repositories[0];
  repository.git.branches = async () => [{
    name: 'feature/test', ref: 'refs/heads/feature/test', current: false,
    upstream: '', ahead: 0, behind: 0, gone: false, worktree: '',
    oid: '1234567890abcdef', subject: 'test', committedAt: Date.now(),
    remote: '', remoteRef: '',
  }];
  repository.git.checkout = async (...args) => { checkouts.push(args); };
  repository.git.delete = async (...args) => { deletions.push(args); };
  const nodes = await extension!.tree.getChildren(repository);
  const branch = nodes.find(node => node.label === 'feature/test');
  assert.ok(branch?.command);
  assert.ok(!commands.has('branchHarbor.delete'));
  const click = () => api.commands.executeCommand(branch.command!.command, ...branch.command!.arguments!);

  chosenCommand = 'checkout';
  await click();
  assert.deepEqual(checkouts, [['refs/heads/feature/test', undefined]]);
  assert.equal(warnings.length, 0, 'Checkout needs no deletion confirmation');
  assert.ok(menus[0].some(item => item.command === 'checkout'));
  assert.deepEqual(Array.from(menus[0]).filter(item => /delete/i.test(item.command)).map(item => item.command), ['forceDelete']);

  chosenCommand = 'forceDelete';
  for (response of ['No', undefined, 'feature/test']) {
    await click();
    assert.equal(deletions.length, 0, 'No, dismissal, and branch names cannot authorize deletion');
  }
  response = 'Yes';
  await click();
  assert.deepEqual(deletions, [['feature/test', true]]);
  assert.equal(warnings[0].message, 'Force delete local branch "feature/test"?');
  assert.equal(JSON.stringify(warnings[0].options), JSON.stringify({
    modal: true, detail: 'Unmerged commits may be lost. The remote branch is not deleted.',
  }));
  assert.equal(JSON.stringify(warnings[0].items), JSON.stringify([
    { title: 'Yes' }, { title: 'No', isCloseAffordance: true },
  ]));

  chosenCommand = 'compare.setBase';
  await click();
  assert.equal(JSON.stringify(state.get('branchHarbor.compare.bases')), JSON.stringify({ [process.cwd()]: 'refs/heads/feature/test' }));
});
