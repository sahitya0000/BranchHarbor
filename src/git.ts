import { execFile } from 'node:child_process';
import { access, realpath } from 'node:fs/promises';
import * as path from 'node:path';
import { mergeStats, parseNameStatus, parseNumstat, shortRef } from './comparison.ts';
import type { ChangedFile, Comparison } from './comparison.ts';

export interface Branch {
  name: string;
  ref: string;
  oid: string;
  current: boolean;
  upstream: string;
  remote: string;
  remoteRef: string;
  ahead: number;
  behind: number;
  gone: boolean;
  worktree: string;
  subject: string;
  committedAt: number;
}

export interface RemoteBranch { ref: string; name: string; committedAt: number }

export class GitError extends Error {
  readonly code: number | string | undefined;
  constructor(message: string, code?: number | string) {
    super(message);
    this.name = 'GitError';
    this.code = code;
  }
}

export function redact(text: string): string {
  return text.replace(/(https?:\/\/)[^\s/@]+@/gi, '$1[redacted]@')
    .replace(/([?&](?:token|access_token|password|key|sig)=)[^\s&]+/gi, '$1[redacted]');
}

const pending = new Map<string, Promise<unknown>>();

export class GitRepository {
  readonly root: string;
  private readonly executable: string;
  private readonly timeout: number;
  private readonly log: (message: string) => void;

  constructor(root: string, executable = 'git', timeout = 120_000, log: (message: string) => void = () => {}) {
    this.root = root;
    this.executable = executable;
    this.timeout = timeout;
    this.log = log;
  }

  /** `raw` keeps trailing whitespace (file contents); `allowedCodes` lists non-zero exit codes that still return stdout. */
  async run(args: string[], options: { raw?: boolean; allowedCodes?: number[] } = {}): Promise<string> {
    this.log(`git ${args.map(arg => JSON.stringify(redact(arg))).join(' ')}`);
    return new Promise((resolve, reject) => {
      execFile(this.executable, ['-c', 'color.ui=false', ...args], {
        cwd: this.root,
        windowsHide: true,
        timeout: this.timeout,
        maxBuffer: 16 * 1024 * 1024,
        encoding: 'utf8',
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'Never', GIT_MERGE_AUTOEDIT: 'no', LC_ALL: 'C' },
      }, (error, stdout, stderr) => {
        if (error && !error.killed && typeof error.code === 'number' && options.allowedCodes?.includes(error.code)) {
          resolve(options.raw ? stdout : stdout.trimEnd());
        } else if (error) {
          // `push --porcelain` reports per-ref rejections ("!\t<refspec>\t[rejected] (fetch first)") on stdout, and some Git builds print no stderr hint.
          const rejected = args[0] === 'push' ? stdout.split('\n').filter(line => line.startsWith('!\t')).map(line => line.split('\t').slice(1).join(' ').trim()) : [];
          const detail = error.killed ? 'Git timed out. Check repository state before retrying.' : redact([...rejected, stderr.trim()].filter(Boolean).join('\n') || error.message);
          this.log(detail);
          reject(new GitError(detail, error.code ?? undefined));
        } else {
          resolve(options.raw ? stdout : stdout.trimEnd());
        }
      });
    });
  }

  async current(): Promise<string | undefined> {
    try { return await this.run(['symbolic-ref', '--quiet', 'HEAD']); }
    catch (error) { if (error instanceof GitError && error.code === 1) { return undefined; } throw error; }
  }

  async branches(): Promise<Branch[]> {
    const format = '%(refname)%00%(objectname)%00%(HEAD)%00%(upstream)%00%(upstream:remotename)%00%(upstream:remoteref)%00%(upstream:track,nobracket)%00%(worktreepath)%00%(contents:subject)%00%(committerdate:unix)';
    const output = await this.run(['for-each-ref', `--format=${format}`, '--sort=refname', 'refs/heads/']);
    return output ? output.split('\n').map(line => {
      const [ref, oid, head, upstream, remote, remoteRef, track, worktree, subject, committedAt] = line.split('\0');
      return {
        ref, oid, name: ref.slice('refs/heads/'.length), current: head === '*', upstream, remote, remoteRef,
        ahead: Number(/ahead (\d+)/.exec(track)?.[1] ?? 0),
        behind: Number(/behind (\d+)/.exec(track)?.[1] ?? 0),
        gone: track === 'gone', worktree, subject, committedAt: committedAt ? Number(committedAt) * 1000 : NaN,
      };
    }) : [];
  }

  async remoteBranches(): Promise<RemoteBranch[]> {
    const output = await this.run(['for-each-ref', '--format=%(refname)%00%(symref)%00%(committerdate:unix)', 'refs/remotes/']);
    return output.split('\n').filter(Boolean).flatMap(line => {
      const [ref, symbolic, committedAt] = line.split('\0');
      return symbolic ? [] : [{ ref, name: ref.slice('refs/remotes/'.length), committedAt: committedAt ? Number(committedAt) * 1000 : NaN }];
    });
  }

  async remotes(): Promise<string[]> {
    return (await this.run(['remote'])).split('\n').filter(Boolean);
  }

  private async branch(name: string): Promise<Branch> {
    const branch = (await this.branches()).find(item => item.name === name);
    if (!branch) { throw new GitError(`Local branch "${name}" no longer exists. Refresh and try again.`); }
    return branch;
  }

  private async exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const common = await this.run(['rev-parse', '--git-common-dir']);
    const key = await realpath(path.resolve(this.root, common));
    const previous = pending.get(key) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(operation);
    pending.set(key, next);
    try { return await next; }
    finally { if (pending.get(key) === next) { pending.delete(key); } }
  }

  private async assertClean(expected?: string): Promise<void> {
    if (expected && await this.current() !== expected) {
      throw new GitError('The current branch changed. Refresh and retry.');
    }
    for (const marker of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'sequencer', 'BISECT_LOG']) {
      const location = await this.run(['rev-parse', '--git-path', marker]);
      let exists = false;
      try { await access(path.resolve(this.root, location)); exists = true; }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { throw error; } }
      if (exists) { throw new GitError('Finish or abort the existing Git operation before continuing.'); }
    }
    if (await this.run(['status', '--porcelain=v1', '--untracked-files=all'])) {
      throw new GitError('Commit or stash your changes, including untracked files, before updating the current branch.');
    }
  }

  private assertInactive(branch: Branch): void {
    if (branch.current || branch.worktree) {
      throw new GitError(`"${branch.name}" is checked out in a worktree. Perform this operation in that worktree.`);
    }
  }

  private assertUpstream(branch: Branch): void {
    if (!branch.upstream || !branch.remote || !branch.remoteRef.startsWith('refs/heads/') || !branch.upstream.startsWith('refs/remotes/')) {
      throw new GitError(`"${branch.name}" has no supported remote upstream. Set an upstream or publish the branch first.`);
    }
  }

  private async fetchBranch(branch: Branch): Promise<void> {
    this.assertUpstream(branch);
    await this.run(['fetch', '--no-tags', '--no-prune', '--no-recurse-submodules', '--no-write-fetch-head', '--refmap=', '--', branch.remote, `+${branch.remoteRef}:${branch.upstream}`]);
  }

  async fetch(): Promise<void> {
    return this.exclusive(async () => {
      for (const remote of await this.remotes()) {
        await this.run(['fetch', '--prune', '--no-prune-tags', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head', '--refmap=', '--', remote, `+refs/heads/*:refs/remotes/${remote}/*`]);
      }
    });
  }

  async pull(name: string): Promise<void> {
    return this.exclusive(() => this.pullBranch(name));
  }

  private async pullBranch(name: string): Promise<void> {
    let branch = await this.branch(name);
    const wasCurrent = branch.current;
    if (!branch.current) { this.assertInactive(branch); }
    await this.fetchBranch(branch);
    branch = await this.branch(name);
    if (branch.current !== wasCurrent) { throw new GitError('The current branch changed during fetch. Refresh and retry.'); }
    if (!branch.current) { this.assertInactive(branch); }
    this.assertUpstream(branch);
    if (branch.ahead && branch.behind) {
      throw new GitError(`"${name}" has diverged (${branch.ahead} ahead, ${branch.behind} behind). Merge or rebase in its worktree; no local commits were changed.`);
    }
    if (branch.gone) { throw new GitError('The upstream is missing. Refresh remote status or choose another upstream.'); }
    if (!branch.behind) { return; }
    const target = await this.run(['rev-parse', '--verify', `${branch.upstream}^{commit}`]);
    if (branch.current) {
      await this.assertClean(branch.ref);
      await this.run(['merge', '--ff-only', '--no-autostash', '--no-edit', target]);
    } else {
      this.assertInactive(branch);
      await this.run(['fetch', '--no-tags', '--no-prune', '--no-recurse-submodules', '--no-write-fetch-head', '--refmap=', '--', '.', `${target}:${branch.ref}`]);
    }
  }

  async push(name: string): Promise<void> {
    return this.exclusive(() => this.pushBranch(name));
  }

  private async pushBranch(name: string): Promise<void> {
    const branch = await this.branch(name);
    this.assertUpstream(branch);
    await this.safePush(branch.remote, `${branch.ref}:${branch.remoteRef}`);
  }

  private async safePush(remote: string, refspec: string, publish = false): Promise<void> {
    if (!(await this.remotes()).includes(remote)) { throw new GitError('Choose a configured remote.'); }
    let mirror = '';
    try { mirror = await this.run(['config', '--bool', '--get', `remote.${remote}.mirror`]); }
    catch (error) { if (!(error instanceof GitError) || error.code !== 1) { throw error; } }
    if (mirror === 'true') { throw new GitError('Mirror remotes are not supported for single-branch pushes.'); }
    await this.run(['push', '--porcelain', '--no-follow-tags', '--recurse-submodules=no', ...(publish ? ['--set-upstream'] : []), '--', remote, refspec]);
  }

  async sync(name: string): Promise<void> {
    return this.exclusive(async () => {
      await this.pullBranch(name);
      try { await this.pushBranch(name); }
      catch (error) { throw new GitError(`Pull completed, but push failed. The local fast-forward (if any) is retained. ${error instanceof Error ? error.message : String(error)}`); }
    });
  }

  async checkout(ref: string, localName?: string): Promise<void> {
    return this.exclusive(async () => {
      if (ref.startsWith('refs/heads/')) {
        const branch = await this.branch(ref.slice('refs/heads/'.length));
        if (branch.current) { return; }
        this.assertInactive(branch);
        await this.validateName(branch.name);
        await this.assertClean();
        await this.run(['switch', '--no-guess', '--', branch.name]);
      } else {
        if (!(await this.remoteBranches()).some(branch => branch.ref === ref)) {
          throw new GitError('Choose an existing local or remote-tracking branch.');
        }
        await this.validateName(localName ?? '');
        await this.assertClean();
        await this.run(['switch', '--track', '--create', localName ?? '', '--', ref]);
      }
    });
  }

  async create(name: string, start: string): Promise<void> {
    return this.exclusive(async () => {
      await this.validateName(name);
      const oid = await this.run(['rev-parse', '--verify', '--end-of-options', `${start}^{commit}`]);
      await this.run(['branch', '--no-track', '--', name, oid]);
    });
  }

  async rename(name: string, newName: string): Promise<void> {
    return this.exclusive(async () => {
      this.assertInactive(await this.branch(name));
      await this.validateName(newName);
      await this.run(['branch', '-m', '--', name, newName]);
    });
  }

  async delete(name: string, force = false): Promise<void> {
    return this.exclusive(async () => {
      this.assertInactive(await this.branch(name));
      await this.run(['branch', force ? '-D' : '-d', '--', name]);
    });
  }

  async publish(name: string, remote: string): Promise<void> {
    return this.exclusive(async () => {
      const branch = await this.branch(name);
      await this.safePush(remote, `${branch.ref}:${branch.ref}`, true);
    });
  }

  async setUpstream(name: string, upstream: string): Promise<void> {
    return this.exclusive(async () => {
      await this.branch(name);
      if (!(await this.remoteBranches()).some(branch => branch.ref === upstream)) { throw new GitError('Choose an existing remote-tracking branch.'); }
      await this.run(['branch', `--set-upstream-to=${upstream}`, '--', name]);
    });
  }

  async unsetUpstream(name: string): Promise<void> {
    return this.exclusive(async () => {
      await this.branch(name);
      await this.run(['branch', '--unset-upstream', '--', name]);
    });
  }

  async merge(source: string, expectedCurrent: string): Promise<void> {
    return this.exclusive(async () => {
      await this.assertClean(expectedCurrent);
      if (!expectedCurrent.startsWith('refs/heads/')) { throw new GitError('Check out a local branch before merging.'); }
      const oid = await this.run(['rev-parse', '--verify', '--end-of-options', `${source}^{commit}`]);
      await this.run(['merge', '--ff', '--no-squash', '--no-edit', '--no-autostash', oid]);
    });
  }

  async validateName(name: string): Promise<void> {
    if (!name || name === 'HEAD' || name.startsWith('-') || name.includes('@{')) { throw new GitError('Enter a valid, literal Git branch name.'); }
    await this.run(['check-ref-format', '--branch', name]);
  }

  /**
   * Resolves a base branch name (for example `main`, `origin/main` or a full ref) to a full ref.
   * Remote-tracking refs win over local branches because pull requests target the remote.
   * Without a name, detects the remote default branch (`<remote>/HEAD`), then `main` and `master`.
   */
  async resolveBase(name = ''): Promise<string | undefined> {
    const refs = new Set((await this.run(['for-each-ref', '--format=%(refname)', 'refs/heads/', 'refs/remotes/'])).split('\n').filter(Boolean));
    const upstreamRemote = (await this.branches()).find(branch => branch.current)?.remote;
    const remotes = [...new Set([upstreamRemote, 'origin', ...await this.remotes()])].filter((remote): remote is string => Boolean(remote) && remote !== '.');
    const candidates = (branch: string) => [...remotes.map(remote => `refs/remotes/${remote}/${branch}`), `refs/heads/${branch}`];
    const value = name.trim();
    if (value) { return [value, `refs/remotes/${value}`, ...candidates(value)].find(ref => refs.has(ref)); }
    for (const remote of remotes) {
      const target = await this.run(['symbolic-ref', '--quiet', `refs/remotes/${remote}/HEAD`], { allowedCodes: [1, 128] });
      if (target && refs.has(target)) { return target; }
    }
    return ['main', 'master'].flatMap(candidates).find(ref => refs.has(ref));
  }

  /** Read-only, pull-request style comparison: changes since the merge base of `base` and HEAD. */
  async compare(base: string, includeUncommitted: boolean, checkConflicts = true): Promise<Comparison> {
    const headOid = await this.run(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { allowedCodes: [1] });
    if (!headOid) { throw new GitError('The repository has no commits yet.'); }
    const baseOid = await this.run(['rev-parse', '--verify', '--quiet', '--end-of-options', `${base}^{commit}`], { allowedCodes: [1] });
    if (!baseOid) { throw new GitError(`Base branch "${shortRef(base)}" was not found. Change the base branch or refresh.`); }
    const mergeBase = await this.run(['merge-base', baseOid, headOid], { allowedCodes: [1] });
    if (!mergeBase) { throw new GitError(`The current branch shares no history with "${shortRef(base)}".`); }
    const target = includeUncommitted ? [] : [headOid];
    const diff = ['--no-optional-locks', 'diff', '--no-ext-diff', '--no-textconv', '-M', '-z'];
    const [counts, nameStatus, numstat, untracked, log, head] = await Promise.all([
      this.run(['rev-list', '--left-right', '--count', `${baseOid}...${headOid}`]),
      this.run([...diff, '--name-status', mergeBase, ...target, '--']),
      this.run([...diff, '--numstat', mergeBase, ...target, '--']),
      includeUncommitted ? this.run(['--no-optional-locks', 'ls-files', '--others', '--exclude-standard', '-z']) : Promise.resolve(''),
      this.run(['log', '-z', '--max-count=500', '--format=%H%x1f%an%x1f%ct%x1f%s', `${baseOid}..${headOid}`, '--']),
      this.current(),
    ]);
    const [behind, ahead] = counts.split(/\s+/).map(Number);
    const files = mergeStats(parseNameStatus(nameStatus), parseNumstat(numstat));
    for (const file of untracked.split('\0').filter(Boolean)) { files.push({ status: 'U', path: file }); }
    const commits = log.split('\0').filter(Boolean).map(record => {
      const [oid, author, committedAt, subject] = record.split('\x1f');
      return { oid, author, subject, committedAt: Number(committedAt) * 1000 };
    });
    let conflicts: string[] | undefined;
    if (checkConflicts) { conflicts = ahead && behind ? await this.mergeConflicts(baseOid, headOid) : []; }
    return { base, baseOid, head, headOid, mergeBase, ahead, behind, files, commits, conflicts, includeUncommitted };
  }

  /** Predicts conflicting paths with `merge-tree` (Git 2.38+). Writes no refs, index or working-tree files. */
  private async mergeConflicts(baseOid: string, headOid: string): Promise<string[] | undefined> {
    try {
      const output = await this.run(['merge-tree', '--write-tree', '--name-only', '--no-messages', baseOid, headOid], { allowedCodes: [1] });
      const lines = output.split('\n').slice(1);
      const end = lines.indexOf('');
      return [...new Set(end === -1 ? lines : lines.slice(0, end))].filter(Boolean);
    } catch { return undefined; }
  }

  /** Files changed by one commit, relative to its first parent. */
  async commitChanges(oid: string): Promise<{ parent?: string; files: ChangedFile[] }> {
    if (!/^[0-9a-f]{7,64}$/i.test(oid)) { throw new GitError('Choose a valid commit.'); }
    const parent = (await this.run(['rev-list', '--parents', '--max-count=1', oid, '--'])).split(' ')[1];
    const nameStatus = parent
      ? await this.run(['diff', '--no-ext-diff', '--no-textconv', '-M', '-z', '--name-status', parent, oid, '--'])
      : await this.run(['diff-tree', '--root', '--no-commit-id', '-r', '-M', '-z', '--name-status', oid, '--']);
    return { parent, files: parseNameStatus(nameStatus) };
  }

  /** Returns file contents at a commit, or an empty string when the path does not exist there. */
  async showFile(ref: string, file: string): Promise<string> {
    if (!ref || !file) { return ''; }
    if (!/^[0-9a-f]{7,64}$/i.test(ref)) { throw new GitError('Choose a valid commit.'); }
    return this.run(['cat-file', 'blob', `${ref}:${file}`], { raw: true, allowedCodes: [128] });
  }
}