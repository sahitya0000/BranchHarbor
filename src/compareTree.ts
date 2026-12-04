import * as vscode from 'vscode';
import * as path from 'node:path';
import type { GitRepository } from './git';
import { basename, dirname, divergenceLabel, fileTree, filesSummary, lineStats, shortRef, statusLabel } from './comparison';
import type { ChangedFile, ChangeStatus, CommitSummary, Comparison, FolderEntry } from './comparison';
import { commitAge } from './presentation';

export const contentScheme = 'branch-harbor';
const changeScheme = 'branch-harbor-change';

export interface CompareSettings { baseBranch: string; includeUncommitted: boolean; viewAsTree: boolean; checkConflicts: boolean }

/** Per-repository base override chosen with Change Base; undefined uses the configured default. */
export interface BaseStore { get(root: string): string | undefined; set(root: string, ref: string | undefined): Thenable<void> }

/**
 * Read-only document for a file at a commit; an empty ref yields an empty document.
 * The path matches the workspace file so diff and multi-diff editors pair both sides as one file.
 */
export function contentUri(root: string, ref: string | undefined, file: string): vscode.Uri {
  return vscode.Uri.file(path.join(root, file)).with({ scheme: contentScheme, query: JSON.stringify({ root, ref: ref ?? '', file }) });
}

export class CompareContentProvider implements vscode.TextDocumentContentProvider {
  private readonly repository: (root: string) => GitRepository | undefined;
  constructor(repository: (root: string) => GitRepository | undefined) { this.repository = repository; }

  async provideTextDocumentContent(uri: vscode.Uri): Promise<string> {
    const { root, ref, file } = JSON.parse(uri.query) as { root: string; ref: string; file: string };
    const git = this.repository(root);
    if (!git) { throw new Error('This repository is no longer open.'); }
    return git.showFile(ref, file);
  }
}

const decorationColors: Record<ChangeStatus, string> = {
  A: 'gitDecoration.addedResourceForeground', M: 'gitDecoration.modifiedResourceForeground',
  D: 'gitDecoration.deletedResourceForeground', R: 'gitDecoration.renamedResourceForeground',
  C: 'gitDecoration.renamedResourceForeground', T: 'gitDecoration.modifiedResourceForeground',
  U: 'gitDecoration.untrackedResourceForeground',
};

/** Colors compare rows with Source Control style status letters, without decorating real workspace files. */
export class CompareDecorationProvider implements vscode.FileDecorationProvider {
  provideFileDecoration(uri: vscode.Uri): vscode.FileDecoration | undefined {
    if (uri.scheme !== changeScheme || !(uri.query in decorationColors)) { return undefined; }
    const status = uri.query as ChangeStatus;
    return new vscode.FileDecoration(status, statusLabel(status), new vscode.ThemeColor(decorationColors[status]));
  }
}

export class CompareRepositoryNode extends vscode.TreeItem {
  readonly git: GitRepository;
  base?: string;
  comparison?: Comparison;
  error?: string;
  generation = 0;
  pending?: Promise<void>;
  constructor(git: GitRepository) {
    super(path.basename(git.root), vscode.TreeItemCollapsibleState.Expanded);
    this.git = git;
    this.id = `compare:${git.root}`;
    this.contextValue = 'compareRepository';
    this.iconPath = new vscode.ThemeIcon('repo');
  }
}

type GroupKind = 'commits' | 'files' | 'conflicts';

class CompareGroup extends vscode.TreeItem {
  readonly repository: CompareRepositoryNode;
  readonly kind: GroupKind;
  constructor(repository: CompareRepositoryNode, kind: GroupKind, label: string, state: vscode.TreeItemCollapsibleState) {
    super(label, state);
    this.repository = repository;
    this.kind = kind;
    this.id = `${repository.id}:${kind}`;
    this.contextValue = `compareGroup.${kind}`;
  }
}

export class FolderNode extends vscode.TreeItem {
  readonly repository: CompareRepositoryNode;
  readonly folder: FolderEntry;
  constructor(repository: CompareRepositoryNode, folder: FolderEntry) {
    super(folder.name, vscode.TreeItemCollapsibleState.Expanded);
    this.repository = repository;
    this.folder = folder;
    this.id = `${repository.id}:folder:${folder.path}`;
    this.resourceUri = vscode.Uri.from({ scheme: changeScheme, path: `/${folder.path}` });
    this.iconPath = vscode.ThemeIcon.Folder;
    this.contextValue = 'compareFolder';
  }
}

export class ChangeNode extends vscode.TreeItem {
  readonly repository: CompareRepositoryNode;
  readonly comparison: Comparison;
  readonly file: ChangedFile;
  constructor(repository: CompareRepositoryNode, comparison: Comparison, file: ChangedFile, flat: boolean) {
    super(basename(file.path), vscode.TreeItemCollapsibleState.None);
    this.repository = repository;
    this.comparison = comparison;
    this.file = file;
    this.id = `${repository.id}:file:${file.path}`;
    this.resourceUri = vscode.Uri.from({ scheme: changeScheme, path: `/${file.path}`, query: file.status });
    this.iconPath = vscode.ThemeIcon.File;
    const stats = file.binary ? 'binary' : lineStats(file.additions, file.deletions);
    this.description = [flat ? dirname(file.path) : '', stats].filter(Boolean).join(' · ');
    this.tooltip = [file.path, `${statusLabel(file.status)}${file.oldPath ? ` from ${file.oldPath}` : ''}`, stats].filter(Boolean).join('\n');
    this.contextValue = `compareFile.${file.status === 'D' ? 'deleted' : 'present'}`;
    this.command = { command: 'branchHarbor.compare.openChange', title: 'Open Changes', arguments: [this] };
  }

  get resource(): vscode.Uri { return vscode.Uri.file(path.join(this.repository.git.root, this.file.path)); }

  /** Left side is the merge base, matching what a pull request shows; right side is HEAD or the working tree. */
  diff(): { left: vscode.Uri; right: vscode.Uri; title: string } {
    const { comparison, file } = this;
    const root = this.repository.git.root;
    const added = file.status === 'A' || file.status === 'U';
    const left = contentUri(root, added ? undefined : comparison.mergeBase, file.oldPath ?? file.path);
    const right = file.status === 'D' ? contentUri(root, undefined, file.path)
      : comparison.includeUncommitted ? this.resource : contentUri(root, comparison.headOid, file.path);
    const target = comparison.includeUncommitted ? 'Working Tree' : comparison.head ? shortRef(comparison.head) : 'HEAD';
    return { left, right, title: `${basename(file.path)} (${shortRef(comparison.base)} ↔ ${target})` };
  }

  /** Multi-diff entry; a missing side marks the file as added or deleted instead of an empty document. */
  changes(): [vscode.Uri, vscode.Uri | undefined, vscode.Uri | undefined] {
    const { left, right } = this.diff();
    const { status } = this.file;
    return [this.resource, status === 'A' || status === 'U' ? undefined : left, status === 'D' ? undefined : right];
  }
}

export class CommitNode extends vscode.TreeItem {
  readonly repository: CompareRepositoryNode;
  readonly commit: CommitSummary;
  constructor(repository: CompareRepositoryNode, commit: CommitSummary) {
    super(commit.subject || commit.oid.slice(0, 8), vscode.TreeItemCollapsibleState.None);
    this.repository = repository;
    this.commit = commit;
    this.id = `${repository.id}:commit:${commit.oid}`;
    this.description = `${commit.oid.slice(0, 8)} · ${commit.author} · ${commitAge(commit.committedAt)}`;
    this.tooltip = `${commit.oid}\n${commit.author}\n${commitAge(commit.committedAt)}${Number.isFinite(commit.committedAt) ? ` (${new Date(commit.committedAt).toLocaleString()})` : ''}\n\n${commit.subject}`;
    this.iconPath = new vscode.ThemeIcon('git-commit');
    this.contextValue = 'compareCommit';
    this.command = { command: 'branchHarbor.compare.openCommit', title: 'Open Commit Changes', arguments: [this] };
  }
}

export type CompareNode = CompareRepositoryNode | CompareGroup | FolderNode | ChangeNode | CommitNode | vscode.TreeItem;

function message(label: string, icon: string, command?: vscode.Command, color?: string): vscode.TreeItem {
  const item = new vscode.TreeItem(label);
  item.iconPath = new vscode.ThemeIcon(icon, color ? new vscode.ThemeColor(color) : undefined);
  item.command = command;
  return item;
}

export class CompareTree implements vscode.TreeDataProvider<CompareNode>, vscode.Disposable {
  private readonly changed = new vscode.EventEmitter<CompareNode | undefined>();
  readonly onDidChangeTreeData = this.changed.event;
  private readonly nodes = new Map<string, CompareRepositoryNode>();
  private readonly repositories: () => readonly GitRepository[];
  private readonly bases: BaseStore;
  private readonly settings: () => CompareSettings;

  constructor(repositories: () => readonly GitRepository[], bases: BaseStore, settings: () => CompareSettings) {
    this.repositories = repositories;
    this.bases = bases;
    this.settings = settings;
  }

  refresh(): void { this.changed.fire(undefined); }
  dispose(): void { this.changed.dispose(); }
  getTreeItem(element: CompareNode): vscode.TreeItem { return element; }

  node(git: GitRepository): CompareRepositoryNode {
    let node = this.nodes.get(git.root);
    if (!node) { node = new CompareRepositoryNode(git); this.nodes.set(git.root, node); }
    return node;
  }

  async getChildren(element?: CompareNode): Promise<CompareNode[]> {
    if (!element) {
      const roots = this.repositories().map(git => this.node(git));
      for (const root of this.nodes.keys()) {
        if (!roots.some(node => node.git.root === root)) { this.nodes.delete(root); }
      }
      await Promise.all(roots.map(node => this.load(node)));
      return roots;
    }
    if (element instanceof CompareRepositoryNode) { return this.repositoryChildren(element); }
    if (element instanceof CompareGroup) { return this.groupChildren(element); }
    if (element instanceof FolderNode) { return this.folderChildren(element.repository, element.folder); }
    return [];
  }

  private async load(node: CompareRepositoryNode): Promise<void> {
    let current = this.compute(node);
    node.pending = current;
    await current;
    // A newer load superseded this one; wait so callers never see stale results.
    while (node.pending && node.pending !== current) { current = node.pending; await current; }
  }

  private async compute(node: CompareRepositoryNode): Promise<void> {
    const generation = ++node.generation;
    const settings = this.settings();
    const requested = this.bases.get(node.git.root) ?? settings.baseBranch;
    let base: string | undefined;
    let comparison: Comparison | undefined;
    let error: string | undefined;
    try {
      base = await node.git.resolveBase(requested);
      if (base) { comparison = await node.git.compare(base, settings.includeUncommitted, settings.checkConflicts); }
    } catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
    if (generation !== node.generation) { return; }
    Object.assign(node, { base, comparison, error });
    const head = comparison ? comparison.head ? shortRef(comparison.head) : 'HEAD (detached)' : '';
    node.description = !base ? (requested ? `Base "${shortRef(requested)}" not found` : 'No base branch')
      : comparison ? `${head} → ${shortRef(base)}` : shortRef(base);
    const tooltip = new vscode.MarkdownString();
    tooltip.appendText(`${node.git.root}\n`);
    if (comparison) {
      tooltip.appendText(`Comparing ${head} (${comparison.headOid.slice(0, 8)}${comparison.includeUncommitted ? ' + uncommitted changes' : ''}) with ${shortRef(comparison.base)} (${comparison.baseOid.slice(0, 8)})\n`);
      tooltip.appendText(`Merge base: ${comparison.mergeBase.slice(0, 8)}\n`);
      tooltip.appendText(`${divergenceLabel(comparison.ahead, comparison.behind, comparison.base)}\n`);
      tooltip.appendText(`${filesSummary(comparison.files)}\n`);
    } else if (error) {
      tooltip.appendText(error);
    }
    node.tooltip = tooltip;
  }

  private repositoryChildren(node: CompareRepositoryNode): CompareNode[] {
    if (node.error) { return [message(node.error, 'error', { command: 'branchHarbor.output', title: 'Show Git Output' }, 'list.errorForeground')]; }
    if (!node.base || !node.comparison) {
      return [message('Choose a base branch...', 'git-compare', { command: 'branchHarbor.compare.changeBase', title: 'Change Base', arguments: [node] })];
    }
    const comparison = node.comparison;
    const base = shortRef(comparison.base);
    const items: CompareNode[] = [];
    const commits = new CompareGroup(node, 'commits', `Commits (${comparison.ahead})`,
      comparison.ahead ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
    commits.iconPath = new vscode.ThemeIcon('git-pull-request');
    commits.description = comparison.behind ? `${comparison.behind} behind ${base}` : `Up to date with ${base}`;
    commits.tooltip = `${divergenceLabel(comparison.ahead, comparison.behind, comparison.base)}${comparison.behind ? `\n${base} has commits that are not in this branch. Merge or rebase to include them.` : ''}`;
    items.push(commits);
    if (comparison.conflicts?.length) {
      const conflicts = new CompareGroup(node, 'conflicts', `Merge conflicts with ${base} (${comparison.conflicts.length})`, vscode.TreeItemCollapsibleState.Expanded);
      conflicts.iconPath = new vscode.ThemeIcon('warning', new vscode.ThemeColor('list.warningForeground'));
      conflicts.tooltip = `These committed files would conflict when merged into ${base}.`;
      items.push(conflicts);
    } else if (comparison.conflicts) {
      const clean = message(`No merge conflicts with ${base}`, 'pass', undefined, 'testing.iconPassed');
      clean.tooltip = 'Checked using committed changes only.';
      items.push(clean);
    }
    if (!comparison.files.length) {
      items.push(message(`No changes compared to ${base}`, 'check'));
      return items;
    }
    const files = new CompareGroup(node, 'files', 'Files Changed', vscode.TreeItemCollapsibleState.Expanded);
    files.iconPath = new vscode.ThemeIcon('diff');
    files.description = filesSummary(comparison.files);
    files.tooltip = comparison.includeUncommitted ? 'Includes staged, unstaged and untracked changes.' : 'Committed changes only.';
    items.push(files);
    return items;
  }

  private groupChildren(group: CompareGroup): CompareNode[] {
    const comparison = group.repository.comparison;
    if (!comparison) { return []; }
    if (group.kind === 'commits') {
      const nodes: CompareNode[] = comparison.commits.map(commit => new CommitNode(group.repository, commit));
      if (comparison.ahead > comparison.commits.length) { nodes.push(message(`${comparison.ahead - comparison.commits.length} older commits not shown`, 'ellipsis')); }
      return nodes;
    }
    if (group.kind === 'conflicts') {
      return (comparison.conflicts ?? []).map(file => {
        const item = new vscode.TreeItem(basename(file));
        const resource = vscode.Uri.file(path.join(group.repository.git.root, file));
        item.id = `${group.repository.id}:conflict:${file}`;
        item.resourceUri = resource;
        item.iconPath = vscode.ThemeIcon.File;
        item.description = dirname(file);
        item.tooltip = `${file}\nConflicts with ${shortRef(comparison.base)}`;
        item.command = { command: 'vscode.open', title: 'Open File', arguments: [resource] };
        return item;
      });
    }
    if (this.settings().viewAsTree) { return this.folderChildren(group.repository, fileTree(comparison.files)); }
    return [...comparison.files].sort((left, right) => left.path.localeCompare(right.path))
      .map(file => new ChangeNode(group.repository, comparison, file, true));
  }

  private folderChildren(repository: CompareRepositoryNode, folder: FolderEntry): CompareNode[] {
    const comparison = repository.comparison;
    if (!comparison) { return []; }
    return [
      ...folder.folders.map(child => new FolderNode(repository, child)),
      ...folder.files.map(file => new ChangeNode(repository, comparison, file, false)),
    ];
  }
}
