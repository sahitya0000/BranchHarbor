import * as vscode from 'vscode';
import { GitRepository, redact } from './git';
import { syncLabel } from './presentation';
import { RefreshController } from './refresh';
import { BranchTree, RepositoryNode, BranchNode, RemoteNode, searchPickerItems } from './tree';
import type { BranchItem, TreeNode } from './tree';

interface GitApiRepository {
  rootUri: vscode.Uri;
  state: { onDidChange: vscode.Event<void> };
}

interface GitApi {
  git: { path: string };
  repositories: GitApiRepository[];
  onDidOpenRepository: vscode.Event<GitApiRepository>;
  onDidCloseRepository: vscode.Event<GitApiRepository>;
}

type Selection = RepositoryNode | BranchItem | undefined;
type Handler = (selection: Selection) => Promise<unknown>;

export async function activate(context: vscode.ExtensionContext) {
  if (!vscode.workspace.isTrusted) { return; }
  const output = vscode.window.createOutputChannel('Branch Harbor');
  const tree = new BranchTree();
  const view = vscode.window.createTreeView<TreeNode>('branchHarbor.branches', { treeDataProvider: tree, showCollapseAll: true });
  view.message = 'Remote status: last fetched refs';
  context.subscriptions.push(output, tree, view);
  const ageRefresh = setInterval(() => { if (view.visible) { tree.refresh(); } }, 60_000);
  context.subscriptions.push({ dispose: () => clearInterval(ageRefresh) },
    view.onDidChangeVisibility(() => { if (view.visible) { tree.refresh(); } }));

  const errorMessage = async (error: unknown) => {
    const message = redact(error instanceof Error ? error.message : String(error));
    output.appendLine(message);
    if (await vscode.window.showErrorMessage(`Branch Harbor: ${message}`, 'Show Output') === 'Show Output') { output.show(true); }
  };

  const register = (name: string, handler: Handler) => {
    context.subscriptions.push(vscode.commands.registerCommand(`branchHarbor.${name}`, async (selection?: Selection) => {
      try {
        if (!vscode.workspace.isTrusted) { throw new Error('Trust this workspace to run Git operations.'); }
        return await handler(selection);
      } catch (error) { await errorMessage(error); }
    }));
  };

  const chooseRepository = async (selection: Selection): Promise<RepositoryNode | undefined> => {
    if (selection instanceof RepositoryNode) { return selection; }
    if (selection instanceof BranchNode || selection instanceof RemoteNode) { return selection.repository; }
    if (!tree.repositories.length) { throw new Error('Open a Git repository first.'); }
    if (tree.repositories.length === 1) { return tree.repositories[0]; }
    return (await vscode.window.showQuickPick(tree.repositories.map(repository => ({
      label: String(repository.label), description: repository.git.root, repository,
    })), { title: 'Branch Harbor: Choose Repository', matchOnDescription: true }))?.repository;
  };

  const chooseBranch = async (selection: Selection, includeRemote = false): Promise<BranchItem | undefined> => {
    if (selection instanceof BranchNode || (includeRemote && selection instanceof RemoteNode)) { return selection; }
    const repository = await chooseRepository(selection);
    if (!repository) { return; }
    const choices = (await repository.git.branches()).map(branch => ({
      label: branch.name, description: `${branch.current ? 'Current · ' : ''}${syncLabel(branch)}`,
      item: new BranchNode(repository, branch) as BranchItem,
    }));
    if (includeRemote) {
      choices.push(...(await repository.git.remoteBranches()).map(branch => ({ label: branch.name, description: 'Remote', item: new RemoteNode(repository, branch) })));
    }
    return (await vscode.window.showQuickPick(choices, { title: 'Branch Harbor: Choose Branch', matchOnDescription: true }))?.item;
  };

  const perform = async (title: string, operation: () => Promise<unknown>) => {
    try {
      await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: `Branch Harbor: ${title}`, cancellable: false }, operation);
      vscode.window.setStatusBarMessage(`$(check) Branch Harbor: ${title} completed`, 5000);
    } finally { tree.refresh(); }
  };

  const inputName = async (repository: RepositoryNode, title: string, value = '') => vscode.window.showInputBox({
    title, value, prompt: 'Local branch name', ignoreFocusOut: true,
    validateInput: async name => {
      try {
        await repository.git.validateName(name);
        if ((await repository.git.branches()).some(branch => branch.name === name)) { return 'A branch with this name already exists.'; }
      } catch { return 'Enter a valid Git branch name, for example feature/search.'; }
      return undefined;
    },
  });

  register('output', async () => output.show(true));
  const refreshController = new RefreshController(() => tree.repositories, () => tree.refresh(), error => {
    output.appendLine(`Automatic refresh failed: ${redact(error instanceof Error ? error.message : String(error))}`);
    vscode.window.setStatusBarMessage('Branch Harbor: automatic refresh failed; see Git Output', 10000);
  });
  context.subscriptions.push(refreshController);
  register('refresh', async () => perform('Refresh local and remote branches', () => refreshController.run()));
  register('zoomIn', async () => vscode.commands.executeCommand('workbench.action.zoomIn'));
  register('zoomOut', async () => vscode.commands.executeCommand('workbench.action.zoomOut'));
  register('filterRemote', async () => {
    const filter = await vscode.window.showInputBox({
      title: 'Filter Remote Branches', value: tree.remoteFilter,
      placeHolder: 'Branch name contains...',
      prompt: 'Case-insensitive name filter for all repositories. Clear to hide remote branches.',
    });
    if (filter !== undefined) { tree.setRemoteFilter(filter); }
  });
  register('search', async () => {
    const picker = vscode.window.createQuickPick<Awaited<ReturnType<BranchTree['searchItems']>>[number]>();
    picker.title = 'Search Local and Remote Branches';
    picker.placeholder = 'Filter branch names; remote branches appear after typing';
    picker.matchOnDescription = true;
    picker.matchOnDetail = true;
    picker.busy = true;
    let closed = false;
    let request = 0;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      const currentRequest = ++request;
      try {
        const choices = await tree.searchItems(picker.value);
        if (!closed && currentRequest === request) {
          picker.items = searchPickerItems(choices);
          picker.busy = false;
        }
      } catch (error) {
        if (!closed && currentRequest === request) { picker.hide(); await errorMessage(error); }
      }
    };
    const changed = picker.onDidChangeValue(() => {
      request++;
      if (debounce) { clearTimeout(debounce); }
      picker.items = [];
      picker.busy = true;
      debounce = setTimeout(() => { void load(); }, 200);
    });
    const accepted = picker.onDidAccept(() => {
      const chosen = picker.selectedItems[0];
      if (!chosen) { return; }
      if (chosen.item instanceof RemoteNode) { tree.setRemoteFilter(picker.value); }
      picker.hide();
      tree.refresh();
      void view.reveal(chosen.item, { select: true, focus: true, expand: true }).then(undefined, errorMessage);
    });
    const hidden = picker.onDidHide(() => {
      closed = true;
      if (debounce) { clearTimeout(debounce); }
      changed.dispose();
      accepted.dispose();
      hidden.dispose();
      picker.dispose();
    });
    picker.show();
    await load();
  });

  for (const operation of ['pull', 'push', 'sync'] as const) {
    register(operation, async selection => {
      const item = await chooseBranch(selection);
      if (!(item instanceof BranchNode)) { return; }
      const branch = (await item.repository.git.branches()).find(branch => branch.name === item.branch.name);
      if (!branch) { throw new Error('Branch no longer exists. Refresh and retry.'); }
      if (!branch.upstream) { throw new Error('Publish this branch first.'); }
      await perform(`${operation} ${branch.name}`, () => item.repository.git[operation](branch.name));
    });
  }

  register('checkout', async selection => {
    const item = await chooseBranch(selection, selection instanceof RemoteNode);
    if (!item) { return; }
    const name = item instanceof RemoteNode
      ? await inputName(item.repository, `Checkout ${item.branch.name}: New Local Branch`)
      : undefined;
    if (item instanceof RemoteNode && !name) { return; }
    await perform(`Checkout ${name ?? item.branch.name}`, () => item.repository.git.checkout(item.branch.ref, name));
  });
  register('create', async selection => {
    const source = await chooseBranch(selection, true);
    if (!source) { return; }
    const name = await inputName(source.repository, `Create Branch from ${source.branch.name}`);
    if (name) { await perform(`Create ${name}`, () => source.repository.git.create(name, source.branch.ref)); }
  });
  register('rename', async selection => {
    const item = await chooseBranch(selection);
    if (!(item instanceof BranchNode)) { return; }
    const name = await inputName(item.repository, `Rename ${item.branch.name}`, item.branch.name);
    if (name) { await perform(`Rename ${item.branch.name}`, () => item.repository.git.rename(item.branch.name, name)); }
  });
  register('forceDelete', async selection => {
    const item = await chooseBranch(selection);
    if (!(item instanceof BranchNode)) { return; }
    const name = item.branch.name;
    const confirmation = await vscode.window.showWarningMessage(`Force delete local branch "${name}"?`, {
      modal: true, detail: 'Unmerged commits may be lost. The remote branch is not deleted.',
    }, { title: 'Yes' }, { title: 'No', isCloseAffordance: true });
    if (confirmation?.title !== 'Yes') { return; }
    await perform(`Force delete ${name}`, () => item.repository.git.delete(name, true));
  });
  register('publish', async selection => {
    const item = await chooseBranch(selection);
    if (!(item instanceof BranchNode)) { return; }
    const remotes = await item.repository.git.remotes();
    if (!remotes.length) { throw new Error('No remote is configured. Add one using Git first.'); }
    const remote = await vscode.window.showQuickPick(remotes, { title: `Publish ${item.branch.name}: Choose Remote` });
    if (!remote) { return; }
    await perform(`Publish ${item.branch.name}`, () => item.repository.git.publish(item.branch.name, remote));
  });
  register('merge', async selection => {
    const item = await chooseBranch(selection, true);
    if (!item) { return; }
    const current = await item.repository.git.current();
    if (!current) { throw new Error('Check out a local branch before merging. HEAD is detached.'); }
    if (current === item.branch.ref) { throw new Error('Choose a different source branch to merge.'); }
    const target = current.replace(/^refs\/heads\//, '');
    await perform(`Merge into ${target}`, () => item.repository.git.merge(item.branch.ref, current));
  });
  register('copy', async selection => {
    const item = await chooseBranch(selection, true);
    if (item) { await vscode.env.clipboard.writeText(item.branch.name); }
  });
  register('actions', async selection => {
    const item = await chooseBranch(selection, true);
    if (!item) { return; }
    const actions: { label: string; description?: string; command: string }[] = [];
    if (item instanceof RemoteNode || (!item.branch.current && !item.branch.worktree)) {
      actions.push({ label: '$(git-branch) Checkout', description: item instanceof RemoteNode ? 'Create a local tracking branch' : 'Switch to this branch', command: 'checkout' });
    }
    if (item instanceof BranchNode) {
      if (item.branch.upstream) {
        actions.push({ label: '$(arrow-down) Pull', description: 'Fast-forward only', command: 'pull' },
          { label: '$(arrow-up) Push', description: 'To configured upstream', command: 'push' },
          { label: '$(sync) Sync', description: 'Pull, then push', command: 'sync' });
      }
      actions.push({ label: '$(cloud-upload) Publish...', command: 'publish' });
      if (!item.branch.current && !item.branch.worktree) {
        actions.push({ label: '$(edit) Rename...', command: 'rename' },
          { label: '$(trash) Force Delete...', description: 'Local branch only; unmerged commits may be lost', command: 'forceDelete' });
      }
    }
    if (!(item instanceof BranchNode) || !item.branch.current) { actions.push({ label: '$(git-merge) Merge into Current...', command: 'merge' }); }
    actions.push({ label: '$(add) Create Branch From...', command: 'create' });
    const chosen = await vscode.window.showQuickPick(actions, { title: item.branch.name });
    if (chosen) { await vscode.commands.executeCommand(`branchHarbor.${chosen.command}`, item); }
  });

  const subscriptions = new Map<string, vscode.Disposable>();
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleRefresh = () => {
    if (refreshTimer) { clearTimeout(refreshTimer); }
    refreshTimer = setTimeout(() => tree.refresh(), 300);
  };
  context.subscriptions.push({ dispose: () => {
    if (refreshTimer) { clearTimeout(refreshTimer); }
    for (const subscription of subscriptions.values()) { subscription.dispose(); }
  } });
  const gitExtension = vscode.extensions.getExtension<{ getAPI(version: number): GitApi }>('vscode.git');
  if (!gitExtension) { throw new Error('Enable the built-in Git extension to use Branch Harbor.'); }
  const api = (await gitExtension.activate()).getAPI(1);
  const add = (repository: GitApiRepository) => {
    const root = repository.rootUri.fsPath;
    if (tree.repositories.some(item => item.git.root === root)) { return; }
    const seconds = vscode.workspace.getConfiguration('branchHarbor').get<number>('gitTimeoutSeconds', 120);
    const git = new GitRepository(root, api.git.path, seconds * 1000, message => output.appendLine(`[${new Date().toISOString()}] ${message}`));
    tree.repositories.push(new RepositoryNode(git));
    subscriptions.set(root, repository.state.onDidChange(scheduleRefresh));
    void vscode.commands.executeCommand('setContext', 'branchHarbor.hasRepositories', true);
    tree.refresh();
  };
  const remove = (repository: GitApiRepository) => {
    const root = repository.rootUri.fsPath;
    const index = tree.repositories.findIndex(item => item.git.root === root);
    if (index !== -1) { tree.repositories.splice(index, 1); }
    subscriptions.get(root)?.dispose();
    subscriptions.delete(root);
    void vscode.commands.executeCommand('setContext', 'branchHarbor.hasRepositories', tree.repositories.length > 0);
    tree.refresh();
  };
  context.subscriptions.push(api.onDidOpenRepository(add), api.onDidCloseRepository(remove),
    vscode.window.onDidChangeWindowState(state => { if (state.focused) { scheduleRefresh(); } }));
  for (const repository of api.repositories) { add(repository); }
  await vscode.commands.executeCommand('setContext', 'branchHarbor.hasRepositories', tree.repositories.length > 0);
  return { tree };
}