import * as vscode from 'vscode';
import * as path from 'node:path';
import { GitRepository } from './git';
import type { Branch, RemoteBranch } from './git';
import { branchContext, commitAge, refreshAge, syncLabel } from './presentation';

export class RepositoryNode extends vscode.TreeItem {
  readonly git: GitRepository;
  lastRefresh?: Date;
  constructor(git: GitRepository) {
    super(path.basename(git.root), vscode.TreeItemCollapsibleState.Expanded);
    this.git = git;
    this.id = git.root;
    this.contextValue = 'repository';
    this.iconPath = new vscode.ThemeIcon('repo');
    this.tooltip = git.root;
  }
}

export class BranchNode extends vscode.TreeItem {
  readonly repository: RepositoryNode;
  readonly branch: Branch;
  constructor(repository: RepositoryNode, branch: Branch) {
    super(branch.name, vscode.TreeItemCollapsibleState.None);
    this.repository = repository;
    this.branch = branch;
    this.id = `${repository.id}:${branch.ref}`;
    this.contextValue = branchContext(branch);
    const state = syncLabel(branch);
    const age = commitAge(branch.committedAt);
    this.description = `${branch.current ? 'Current · ' : branch.worktree ? 'Worktree · ' : ''}${state} · ${age}`;
    const warning = branch.gone || (branch.ahead > 0 && branch.behind > 0);
    this.iconPath = new vscode.ThemeIcon(warning ? 'warning' : branch.current ? 'target' : 'git-branch',
      warning ? new vscode.ThemeColor('list.warningForeground') : branch.current ? new vscode.ThemeColor('gitDecoration.addedResourceForeground') : undefined);
    this.accessibilityInformation = { label: `${branch.name}, ${branch.current ? 'current branch, ' : ''}${state}, ${age}` };
    this.command = { command: 'branchHarbor.actions', title: 'Branch Actions', arguments: [this] };
  }

  resolveTooltip(): vscode.MarkdownString {
    const { branch, repository } = this;
    const state = syncLabel(branch);
    const age = commitAge(branch.committedAt);
    const tooltip = new vscode.MarkdownString();
    tooltip.appendText(`${branch.name}\n${state}\n\n`);
    tooltip.appendText(`Upstream: ${branch.upstream.replace(/^refs\/remotes\//, '') || 'None'}\n`);
    tooltip.appendText(`Commit: ${branch.oid.slice(0, 12)} ${branch.subject}\n`);
    tooltip.appendText(`${age}${Number.isFinite(branch.committedAt) ? ` (${new Date(branch.committedAt).toLocaleString()})` : ''}\n`);
    if (branch.worktree) { tooltip.appendText(`Worktree: ${branch.worktree}\n`); }
    tooltip.appendText(refreshAge(repository.lastRefresh));
    return tooltip;
  }
}

export class RemoteNode extends vscode.TreeItem {
  readonly repository: RepositoryNode;
  readonly branch: RemoteBranch;
  constructor(repository: RepositoryNode, branch: RemoteBranch) {
    super(branch.name, vscode.TreeItemCollapsibleState.None);
    this.repository = repository;
    this.branch = branch;
    this.id = `${repository.id}:${branch.ref}`;
    this.contextValue = 'remote';
    this.iconPath = new vscode.ThemeIcon('cloud');
    const age = commitAge(branch.committedAt);
    this.description = age;
    this.accessibilityInformation = { label: `${branch.name}, remote branch, ${age}` };
    this.command = { command: 'branchHarbor.actions', title: 'Branch Actions', arguments: [this] };
  }

  resolveTooltip(): string {
    const { branch, repository } = this;
    return `${branch.ref}\n${commitAge(branch.committedAt)}${Number.isFinite(branch.committedAt) ? ` (${new Date(branch.committedAt).toLocaleString()})` : ''}\n${refreshAge(repository.lastRefresh)}\nBased on the last fetched remote-tracking ref.`;
  }
}

class RemoteGroup extends vscode.TreeItem {
  readonly repository: RepositoryNode;
  constructor(repository: RepositoryNode) {
    super('Remote Branches', vscode.TreeItemCollapsibleState.Collapsed);
    this.repository = repository;
    this.id = `${repository.id}:remotes`;
    this.iconPath = new vscode.ThemeIcon('cloud');
    this.contextValue = 'branchGroup';
  }
}

export type BranchItem = BranchNode | RemoteNode;
export type TreeNode = RepositoryNode | BranchItem | RemoteGroup | vscode.TreeItem;

function matchesBranch(name: string, filter: string): boolean {
  return name.toLowerCase().includes(filter.trim().toLowerCase());
}

function newestFirst(left: RemoteBranch, right: RemoteBranch): number {
  const leftTime = Number.isFinite(left.committedAt) ? left.committedAt : -Infinity;
  const rightTime = Number.isFinite(right.committedAt) ? right.committedAt : -Infinity;
  return rightTime - leftTime || left.name.localeCompare(right.name);
}

export function searchPickerItems<T extends vscode.QuickPickItem & { item: BranchItem }>(choices: readonly T[]): T[] {
  return choices.map(choice => ({
    ...choice,
    label: choice.item instanceof RemoteNode ? '$(cloud)' : '$(git-branch)',
    description: choice.label,
    detail: `${choice.description} · ${choice.detail}`,
  }));
}

export class BranchTree implements vscode.TreeDataProvider<TreeNode>, vscode.Disposable {
  private readonly changed = new vscode.EventEmitter<TreeNode | undefined>();
  readonly onDidChangeTreeData = this.changed.event;
  readonly repositories: RepositoryNode[] = [];
  remoteFilter = '';

  setRemoteFilter(value: string): void {
    this.remoteFilter = value.trim();
    this.refresh();
  }

  refresh(): void { this.changed.fire(undefined); }
  dispose(): void { this.changed.dispose(); }
  getTreeItem(element: TreeNode): vscode.TreeItem {
    if (element instanceof RepositoryNode) { element.tooltip = `${element.git.root}\n${refreshAge(element.lastRefresh)}`; }
    if (element instanceof RemoteGroup) { element.description = this.remoteFilter || undefined; }
    return element;
  }

  resolveTreeItem(item: vscode.TreeItem, element: TreeNode): vscode.TreeItem {
    if (element instanceof BranchNode || element instanceof RemoteNode) { item.tooltip = element.resolveTooltip(); }
    return item;
  }

  getParent(element: TreeNode): TreeNode | undefined {
    if (element instanceof RemoteNode) { return new RemoteGroup(element.repository); }
    if (element instanceof BranchNode || element instanceof RemoteGroup) { return element.repository; }
    return undefined;
  }

  async searchItems(filter = ''): Promise<(vscode.QuickPickItem & { item: BranchItem })[]> {
    const results = await Promise.all(this.repositories.map(async repository => {
      const [local, remote] = await Promise.all([repository.git.branches(), filter.trim() ? repository.git.remoteBranches() : Promise.resolve([])]);
      return [
        ...local.filter(branch => matchesBranch(branch.name, filter)).map(branch => ({
          label: branch.name, description: `Local · ${repository.label}`, detail: `${syncLabel(branch)} · ${commitAge(branch.committedAt)} · ${repository.git.root}`,
          item: new BranchNode(repository, branch) as BranchItem,
        })),
        ...remote.filter(branch => matchesBranch(branch.name, filter)).map(branch => ({
          label: branch.name, description: `Remote · ${repository.label}`, detail: `${commitAge(branch.committedAt)} · ${repository.git.root}`,
          item: new RemoteNode(repository, branch) as BranchItem,
        })),
      ];
    }));
    return results.flat().sort((left, right) => newestFirst(left.item.branch, right.item.branch));
  }

  async getChildren(element?: TreeNode): Promise<TreeNode[]> {
    if (!element) { return this.repositories; }
    try {
      if (element instanceof RepositoryNode) {
        const branches = await element.git.branches();
        const current = branches.find(branch => branch.current);
        element.description = current?.name ?? 'Detached / no commits';
        element.tooltip = `${element.git.root}\n${refreshAge(element.lastRefresh)}`;
        const nodes: TreeNode[] = branches
          .sort((left, right) => Number(right.current) - Number(left.current) || left.name.localeCompare(right.name))
          .map(branch => new BranchNode(element, branch));
        if (!nodes.length) {
          const empty = new vscode.TreeItem('No commits yet');
          empty.iconPath = new vscode.ThemeIcon('info');
          nodes.push(empty);
        }
        nodes.push(new RemoteGroup(element));
        return nodes;
      }
      if (element instanceof RemoteGroup) {
        const filterText = this.remoteFilter;
        if (!filterText) {
          const filter = new vscode.TreeItem('Filter Remote Branches...');
          filter.iconPath = new vscode.ThemeIcon('filter');
          filter.command = { command: 'branchHarbor.filterRemote', title: 'Filter Remote Branches' };
          return [filter];
        }
        const branches = await element.repository.git.remoteBranches();
        if (filterText !== this.remoteFilter) { return []; }
        const matches = branches
          .filter(branch => matchesBranch(branch.name, filterText))
          .sort(newestFirst)
          .map(branch => new RemoteNode(element.repository, branch));
        if (matches.length) { return matches; }
        const empty = new vscode.TreeItem('No matching remote branches');
        empty.command = { command: 'branchHarbor.filterRemote', title: 'Change Remote Branch Filter' };
        return [empty];
      }
      return [];
    } catch (error) {
      const item = new vscode.TreeItem('Unable to read branches');
      item.description = error instanceof Error ? error.message : String(error);
      item.iconPath = new vscode.ThemeIcon('error');
      item.command = { command: 'branchHarbor.output', title: 'Show Git Output' };
      return [item];
    }
  }
}