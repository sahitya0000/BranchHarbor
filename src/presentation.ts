import type { Branch } from './git';

export function commitAge(committedAt: number, now = Date.now()): string {
  if (!Number.isFinite(committedAt) || !Number.isFinite(now)) { return 'Commit time unknown'; }
  return `Committed ${elapsedTime(committedAt, now)}`;
}

export function refreshAge(lastRefresh?: Date, now = Date.now()): string {
  if (!lastRefresh || !Number.isFinite(lastRefresh.getTime())) { return 'Not refreshed this session'; }
  return `Last refreshed ${elapsedTime(lastRefresh.getTime(), now)} (${lastRefresh.toLocaleString()})`;
}

function elapsedTime(timestamp: number, now: number): string {
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (seconds < 60) { return 'just now'; }
  const units: [number, string][] = [[86400, 'day'], [3600, 'hour'], [60, 'min']];
  const [size, unit] = units.find(([size]) => seconds >= size)!;
  const count = Math.floor(seconds / size);
  return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
}

export function syncLabel(branch: Branch): string {
  if (!branch.upstream) { return 'Not published'; }
  if (branch.gone) { return 'Upstream missing'; }
  if (branch.ahead && branch.behind) { return `${branch.ahead} ahead, ${branch.behind} behind (diverged)`; }
  if (branch.ahead) { return `${branch.ahead} ahead`; }
  if (branch.behind) { return `${branch.behind} behind`; }
  return 'Up to date';
}

export function branchContext(branch: Branch): string {
  return `local.${branch.current ? 'current' : branch.worktree ? 'worktree' : 'inactive'}.${branch.upstream ? 'tracked' : 'unpublished'}`;
}