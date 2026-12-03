export type ChangeStatus = 'A' | 'M' | 'D' | 'R' | 'C' | 'T' | 'U';

export interface ChangedFile {
  status: ChangeStatus;
  path: string;
  oldPath?: string;
  additions?: number;
  deletions?: number;
  binary?: boolean;
}

export interface CommitSummary { oid: string; subject: string; author: string; committedAt: number }

export interface Comparison {
  base: string;
  baseOid: string;
  head?: string;
  headOid: string;
  mergeBase: string;
  ahead: number;
  behind: number;
  files: ChangedFile[];
  commits: CommitSummary[];
  /** Files that would conflict when merged into the base; undefined when not checked. */
  conflicts?: string[];
  includeUncommitted: boolean;
}

export interface FolderEntry { name: string; path: string; folders: FolderEntry[]; files: ChangedFile[] }

const statusLabels: Record<ChangeStatus, string> = {
  A: 'Added', M: 'Modified', D: 'Deleted', R: 'Renamed', C: 'Copied', T: 'Type changed', U: 'Untracked',
};

export function statusLabel(status: ChangeStatus): string { return statusLabels[status]; }

export function shortRef(ref: string): string {
  return ref.replace(/^refs\/(heads|remotes)\//, '');
}

/** Parses `git diff --name-status -z` output. */
export function parseNameStatus(output: string): ChangedFile[] {
  const tokens = output.split('\0');
  const files: ChangedFile[] = [];
  for (let index = 0; index < tokens.length && tokens[index];) {
    const code = tokens[index][0];
    if (code === 'R' || code === 'C') {
      files.push({ status: code, oldPath: tokens[index + 1], path: tokens[index + 2] });
      index += 3;
    } else {
      const status: ChangeStatus = code === 'A' || code === 'D' || code === 'T' ? code : 'M';
      files.push({ status, path: tokens[index + 1] });
      index += 2;
    }
  }
  return files;
}

/** Parses `git diff --numstat -z` output, keyed by the new path. */
export function parseNumstat(output: string): Map<string, { additions?: number; deletions?: number; binary: boolean }> {
  const tokens = output.split('\0');
  const stats = new Map<string, { additions?: number; deletions?: number; binary: boolean }>();
  for (let index = 0; index < tokens.length && tokens[index];) {
    const [additions, deletions, ...rest] = tokens[index].split('\t');
    let file = rest.join('\t');
    if (file) { index += 1; } else { file = tokens[index + 2]; index += 3; }
    const binary = additions === '-' && deletions === '-';
    stats.set(file, binary ? { binary } : { additions: Number(additions), deletions: Number(deletions), binary });
  }
  return stats;
}

export function mergeStats(files: ChangedFile[], stats: ReturnType<typeof parseNumstat>): ChangedFile[] {
  return files.map(file => {
    const stat = stats.get(file.path);
    return stat ? { ...file, ...stat } : file;
  });
}

export function totals(files: readonly ChangedFile[]): { additions: number; deletions: number } {
  return files.reduce((sum, file) => ({ additions: sum.additions + (file.additions ?? 0), deletions: sum.deletions + (file.deletions ?? 0) }), { additions: 0, deletions: 0 });
}

export function lineStats(additions?: number, deletions?: number): string {
  return additions === undefined && deletions === undefined ? '' : `+${additions ?? 0} −${deletions ?? 0}`;
}

export function filesSummary(files: readonly ChangedFile[]): string {
  const { additions, deletions } = totals(files);
  return `${files.length} file${files.length === 1 ? '' : 's'} · ${lineStats(additions, deletions)}`;
}

export function divergenceLabel(ahead: number, behind: number, base: string): string {
  const parts = [`${ahead} commit${ahead === 1 ? '' : 's'} ahead`];
  if (behind) { parts.push(`${behind} behind ${shortRef(base)}`); }
  return parts.join(', ');
}

/** Groups files into folders sorted folders-first; single-child folder chains are compacted. */
export function fileTree(files: readonly ChangedFile[], compact = true): FolderEntry {
  const root: FolderEntry = { name: '', path: '', folders: [], files: [] };
  for (const file of files) {
    const segments = file.path.split('/');
    let folder = root;
    for (const segment of segments.slice(0, -1)) {
      const folderPath = folder.path ? `${folder.path}/${segment}` : segment;
      let next = folder.folders.find(entry => entry.path === folderPath);
      if (!next) { next = { name: segment, path: folderPath, folders: [], files: [] }; folder.folders.push(next); }
      folder = next;
    }
    folder.files.push(file);
  }
  const finish = (folder: FolderEntry): FolderEntry => {
    let current = folder;
    while (compact && current !== root && current.files.length === 0 && current.folders.length === 1) {
      const child = current.folders[0];
      current = { ...child, name: `${current.name}/${child.name}` };
    }
    return {
      ...current,
      folders: current.folders.map(finish).sort((left, right) => left.name.localeCompare(right.name)),
      files: [...current.files].sort((left, right) => basename(left.path).localeCompare(basename(right.path))),
    };
  };
  return finish(root);
}

export function basename(file: string): string { return file.slice(file.lastIndexOf('/') + 1); }
export function dirname(file: string): string { return file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : ''; }
