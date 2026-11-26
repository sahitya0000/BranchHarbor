export const refreshInterval = 60 * 60 * 1000;

export interface RefreshTarget {
  git: { root: string; fetch(): Promise<void>; branches(): Promise<unknown>; remoteBranches(): Promise<unknown> };
  lastRefresh?: Date;
}

export class RefreshController {
  private pending?: Promise<void>;
  private disposed = false;
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly targets: () => readonly RefreshTarget[];
  private readonly changed: () => void;
  private readonly reportError: (error: unknown) => void;

  constructor(
    targets: () => readonly RefreshTarget[],
    changed: () => void,
    reportError: (error: unknown) => void,
  ) {
    this.targets = targets;
    this.changed = changed;
    this.reportError = reportError;
    this.timer = setInterval(() => { void this.run().catch(this.reportError); }, refreshInterval);
  }

  run(): Promise<void> {
    if (this.disposed) { return Promise.resolve(); }
    if (this.pending) { return this.pending; }
    this.pending = this.refresh().finally(() => { this.pending = undefined; });
    return this.pending;
  }

  dispose(): void {
    this.disposed = true;
    clearInterval(this.timer);
  }

  private async refresh(): Promise<void> {
    const failures: string[] = [];
    try {
      for (const target of [...this.targets()]) {
        if (this.disposed) { break; }
        try {
          await target.git.fetch();
          await Promise.all([target.git.branches(), target.git.remoteBranches()]);
          target.lastRefresh = new Date();
        } catch (error) {
          failures.push(`${target.git.root}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      if (failures.length) { throw new Error(failures.join('\n')); }
    } finally { if (!this.disposed) { this.changed(); } }
  }
}