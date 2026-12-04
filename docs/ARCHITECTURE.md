# Architecture and Safety Model

## Structure

- `src/git.ts`: shell-free asynchronous Git operations; no VS Code dependency.
- `src/comparison.ts`: Compare with Base data types, diff output parsing, and folder grouping;
   no VS Code dependency.
- `src/presentation.ts`: status and context-menu classification.
- `src/tree.ts`: repository, local branch, and remote branch tree items.
- `src/compareTree.ts`: Compare with Base tree items, read-only base-content documents,
   and status-letter decorations.
- `src/extension.ts`: Git extension discovery, lifecycle, command registration,
   quick picks, deletion confirmations, status-bar progress, and error reporting.
- `scripts/`: bundling, icon generation, isolated VS Code host tests, release checks,
   and scoped pre-commit version automation.
- `test/`: disposable-repository integration tests, presentation tests, host smoke.

The built-in `vscode.git` API supplies repository discovery, Git executable path,
and state events. Branch Harbor owns its view; it does not replace Source Control.
It runs on the workspace extension host, including remote development hosts.

## Git Protocol

Branch enumeration uses `for-each-ref` with NUL field separators. Full refs avoid
branch/tag ambiguity. Status comes from `upstream:track`; branch tips, upstream
remote names, upstream remote refs, worktree paths, and commit subjects are read in
one Git call rather than launching one process per branch.

Inactive pull:

1. Re-read the branch and reject linked worktree ownership.
2. Fetch the explicit upstream branch to its tracking ref with `--refmap=`. Do not
   rely on arbitrary configured fetch destinations or write shared `FETCH_HEAD`.
3. Re-read branch state after the network operation; reject a changed checkout,
   worktree ownership, missing upstream, or diverged histories.
4. Resolve the upstream tip to an immutable commit ID.
5. Fetch that local object from `.` into the explicit local branch, without force.
   Git itself enforces the fast-forward and checked-out-branch rules during this step.

Using Git's local fetch is deliberate: raw `update-ref` does not protect branches
checked out in other worktrees. No temporary worktree is created, and the current
working tree/index is not used for inactive operations.

Current branch pull uses `merge --ff-only --no-autostash` after clean-state checks.
Merge into current resolves the source to a commit and uses normal merge semantics,
without squash or automatic stash. It verifies the current branch captured when the
command starts. Conflicts are not hidden or automatically rolled back.

Push uses an explicit `refs/heads/source:refs/heads/destination` refspec and selected
upstream remote. Follow-tags and recursive submodule pushes are disabled to keep
scope to the selected branch. Mirror remotes are rejected. Publish uses the same
path with `--set-upstream`. Sync sequences pull then push, reporting partial success.

Create resolves its start point to a commit and uses `branch --no-track`. Rename and
delete use Git porcelain, which preserves normal reflog/config behavior and worktree
protections. The Git layer retains safe deletion for internal callers and tests, but the
UI exposes only Force Delete, with a modal Yes/No confirmation warning about unmerged
commits. No branch-name input is required, and only Yes authorizes deletion.

## Compare with Base

The comparison is read-only and uses pull-request (three-dot) semantics. Base resolution
accepts a full ref, `remote/branch`, or a branch name, preferring remote-tracking refs
(current upstream remote, then `origin`, then other remotes) over local branches. With no
name, it follows `refs/remotes/<remote>/HEAD`, then `main`, then `master`. A per-repository
override from Change Base is stored as a full ref in workspace state.

Each load resolves HEAD and the base to commit IDs, computes their merge base, and runs
`rev-list --left-right --count`, `diff --name-status`/`--numstat` (`-z`, rename detection,
no external diff or textconv) from the merge base to HEAD or, with uncommitted changes, to
the working tree, plus `ls-files --others --exclude-standard` for untracked files, and a
log of up to 500 commits in `base..HEAD`. Working-tree reads use `--no-optional-locks`.
When both sides have new commits, `merge-tree --write-tree --name-only` predicts conflicts;
it may add unreachable objects to the object store but never touches refs, the index, or
the working tree. Older Git versions simply omit the conflict row.

Diff editors read base and commit content through the `branch-harbor:` document provider
(`cat-file blob <commit>:<path>`, served only for open repositories; a missing path is an
empty document). Its URIs reuse the workspace file's path and carry the repository and commit
in the query, so diff and multi-diff editors pair both sides as one file; multi-diff entries
omit the missing side of added and deleted files. The working-tree side is the real file, so it stays editable. Rows use a
private `branch-harbor-change:` resource URI so status-letter decorations never apply to
Explorer or Source Control. The view reloads on repository state changes, window focus,
visibility, setting changes, Branch Harbor operations, and Refresh, which fetches first.

## Concurrency and Failure Boundaries

Explicit checkout uses `switch --no-guess` for an existing local branch, or
`switch --track --create` for a validated remote ref and a user-supplied new local name.
It runs in the mutation queue, requires clean state, and rejects linked worktree ownership.
The current branch is a no-op. No force, stash, implicit remote lookup, or network fetch is
performed; Git refuses local-name collisions. Remote checkout never detaches HEAD.

Mutations queue by canonical Git common directory within one extension host, so
linked worktrees share a queue. A failed operation does not poison the queue.
Read-only status operations can overlap mutations; refresh reconciles the view.
Git ref/index locks and porcelain checks provide additional protection.

There is no cross-process transaction spanning user confirmations, network requests,
and working-tree operations. Another Git client can change HEAD/config concurrently;
avoid simultaneous writes. The extension rechecks state after network operations
but cannot guarantee atomicity against unrelated tools. Hooks may also modify state.

Git commands use `execFile`, never shell strings. Names are passed as arguments,
validated through Git, and separated from options where applicable. No credentials
are collected or persisted. Credential-helper and SSH authentication remain Git's
responsibility. Credential-like URL components are redacted from logs; arbitrary
hook/error text may still contain sensitive material and must be reviewed before sharing.

Timeouts bound commands; cancellation is not exposed because killing a partially
completed push or ref update is not transactional. On timeout, verify repository and
remote state before retrying. Signing, hooks, and Git configuration are not bypassed.

## UX Contract

No checkout action is required for management operations. The selected branch is
always named in actions. Only delete actions require confirmation; required input
pickers and error notifications remain. Upstream configuration actions are not exposed.
Search combines local and remote refs across repositories in a live Quick Pick,
sorted by descending tip-commit timestamp, with name-based ties and unknown dates last;
selection reveals the result using stable parent IDs. Remote tree rows require a nonblank,
session-only filter shared across repositories; blank filters skip remote enumeration.
Tree and search use case-insensitive substring matching on branch names before constructing
rows, with newest-first remote ordering. Local tree rows remain unchanged. Search omits
remotes until text is entered, debounces edits by 200 ms, and rejects stale or dismissed
requests. Selecting a remote search result applies its query to the tree filter.
The picker opens before Git enumeration finishes. Icon-only picker labels and searchable
branch-name descriptions preserve input ordering under native Quick Pick filtering;
otherwise VS Code ranks label matches above commit recency. Branch tooltips are formatted
only when VS Code requests hover resolution, not during branch enumeration or search.
Copy is an inline icon on both branch types, not a context-menu action.
Local and remote enumeration includes `committerdate:unix` in the existing Git calls.
Rows, tooltips, accessible labels, and search details show the tip commit age.
A disposable minute timer refreshes only visible views, with a refresh on reopening;
this reads local refs, never fetching remote data. Tooltip timestamps use local time.
All context-menu commands declare icons; native right-click menu rendering is owned
by VS Code. Zoom commands invoke VS Code's window-wide zoom, not per-tree styling.
`RefreshController` shares fetch-then-read behavior between the Refresh command and a
disposable hourly timer. Its first automatic run is one hour after activation. Concurrent
requests share one promise; repository failures do not block the remaining repositories.
Only successful fetch and ref reads advance the session-only `lastRefresh` timestamp.
Automatic errors are logged and briefly shown in the status bar, not error popups.
One Refresh toolbar control is contributed immediately after Search, with no status-bar
duplicate. Repository and branch tooltips show relative and exact refresh times.
Native toolbar command tooltips are static and show only the action title.
Cached status is labeled. The native tree supports
keyboard navigation, theme colors, screen-reader labels, and a command palette
fallback. No webview, embedded browser, or external UI assets are required.

## Non-goals

Remote deletion, forced pushes, resets, automatic stashing, background conflict
resolution/rebase, a full Git history viewer, and authentication-provider management
are intentionally out of scope.