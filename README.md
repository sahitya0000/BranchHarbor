<p align="center">
  <img src="media/icon.png" width="112" alt="Branch Harbor logo">
</p>

<h1 align="center">Branch Harbor</h1>

<p align="center">
  <b>See your pull request before you open it.</b><br>
  Preview every file, commit, and merge conflict against your base branch. Then pull, push, and sync<br>
  <b>any</b> branch without ever leaving the one you're working on.
</p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=SahityaPatel.branch-harbor"><img src="https://img.shields.io/visual-studio-marketplace/v/sahityapatel.branch-harbor?label=VS%20Code%20Marketplace&color=0f766e" alt="VS Code Marketplace version"></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=SahityaPatel.branch-harbor"><img src="https://img.shields.io/visual-studio-marketplace/i/sahityapatel.branch-harbor?color=0f766e" alt="Installs"></a>
  <a href="https://github.com/sahitya0000/BranchHarbor/actions/workflows/ci.yml"><img src="https://github.com/sahitya0000/BranchHarbor/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/sahitya0000/BranchHarbor/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
</p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=SahityaPatel.branch-harbor"><b>Install free from the Marketplace</b></a> ·
  <a href="#compare-with-base">Compare with Base</a> ·
  <a href="#branches-without-switching">Branches</a> ·
  <a href="#safety-and-limitations">Safety</a>
</p>

![Compare with Base: changed files with status badges next to a side-by-side diff of the pull request](media/screenshots/compare-demo.gif)

## Why Branch Harbor?

- **🔍 No more pull request surprises.** See exactly which files, lines, and commits your
  PR will contain, measured from the merge base just like GitHub, before you push.
- **⚠️ Catch conflicts early.** Branch Harbor predicts which files will conflict with
  `main`, and tells you how far `main` has moved since you branched.
- **⚓ Never switch branches just to update one.** Pull, push, and sync *any* local branch
  while your working tree, index, and checked-out branch stay exactly as they are.
- **🛡️ Safe by design.** No force pushes, no hidden stashes, no resets. Pulls are
  fast-forward only, and anything risky stops and tells you why.

## Get Started

1. Install **Branch Harbor** from the
   [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=SahityaPatel.branch-harbor),
   or run `code --install-extension SahityaPatel.branch-harbor`.
2. Open a repository and select **Branch Harbor** in the Activity Bar.
3. That's it. **Compare with Base** already shows your next pull request, and **Branches**
   lists every branch with its sync status. Select **Refresh** to fetch the latest remote refs.

You can also download the `.vsix` from [Releases](https://github.com/sahitya0000/BranchHarbor/releases)
(or [build it](#development)) and use **Extensions > ... > Install from VSIX**.

## Compare with Base

**Your pull request, previewed in VS Code.** The Compare with Base view shows what a pull
request from the current branch into its base branch would contain.

![Compare with Base showing commits ahead, the base 2 commits ahead, a predicted merge conflict, and files changed with A/M/D/R/U badges and line counts](media/screenshots/compare.png)

- **Files Changed** lists every file changed since the branch left the base (the merge
  base, like a pull request's three-dot diff), as a folder tree or flat list, with
  Source Control style A/M/D/R/U badges and `+added −removed` line counts. Changes that
  landed on the base after you branched are not shown.
- **Click a file** for a side-by-side diff: the base version on the left, your file on the
  right. With uncommitted changes included, the right side is the editable working-tree
  file. Use the inline icon to open the file itself.
- **Commits** lists the commits the pull request would contain, and shows how far the base
  has moved ahead (`N behind origin/main`). Click a commit to see its own changes.
- **Merge conflicts** predicts which committed files would conflict with the base, using
  `git merge-tree` (Git 2.38+). Nothing is merged, checked out, or written to your branch.

![A commit's changes opened from the Commits list, next to the predicted conflict and changed files](media/screenshots/compare-commits.png)

- **Open All Changes** (toolbar, repository or folder row) opens every diff in one
  multi-file diff editor.

![Open All Changes: every changed file of the pull request in one multi-file diff editor](media/screenshots/compare-open-all.png)

- **Change Base Branch...** (toolbar or repository row) picks any local or remote branch
  for that repository; the choice is remembered per workspace. In the Branches view,
  **Use as Compare Base** on any branch does the same.
- **Include Uncommitted Changes** (in the `...` menu) toggles between your working tree
  (staged, unstaged, and untracked files) and committed changes only, exactly as a pull
  request would show them.
- **Fetch and Refresh Comparison** fetches remotes so the base is current. The view also
  reloads when files, branches, or settings change.

![Change Base Branch picker listing the default base, remote branches, and local branches](media/screenshots/compare-base.png)

By default the base is `branchHarbor.compare.baseBranch`, or, when that is empty, the
remote's default branch (`origin/HEAD`), then `main`, then `master`. Remote-tracking
branches (for example `origin/main`) are preferred over local ones, since pull requests
target the remote. Run `git remote set-head origin --auto` if `origin/HEAD` is missing.

## Branches Without Switching

The **Branches** view lists every local branch with its sync status: ahead, behind,
diverged, unpublished, or upstream missing. Pull, push, and sync **any** branch, not just
the current one, while your working files, index, and checked-out branch stay untouched.
No temporary checkout, no hidden stash.

![Branches view with sync status for every local branch, inline Pull, Push, Sync, and Copy actions, and filtered remote branches](media/screenshots/overview.png)

- **Hover** a branch for Pull, Push, Sync, and Copy Branch Name.
- **Click** it for the action picker, including **Use as Compare Base**.
- **Right-click** for the full menu. Every action is also in the Command Palette.

![Branch action picker listing Checkout, Pull, Push, Sync, Publish, Rename, Force Delete, Merge into Current, Create Branch From, and Use as Compare Base](media/screenshots/actions.png)

### Finding branches

- **Remote branches** stay hidden until you filter them. Select the filter icon on
  **Remote Branches** and type part of a name. Matching is case-insensitive and
  results are newest first. The filter applies to all repositories for the session;
  clear it to hide remote branches again.
- **Search** (magnifier icon) lists local and remote branches across repositories,
  newest first. Remote results appear once you type. Picking a result reveals it in the
  tree without checking it out; picking a remote result also applies your text as the
  remote filter. Search uses the last fetched refs, so refresh first to see new remote
  branches.

![Search picker showing local and remote branches matching "feat", newest first](media/screenshots/search.png)

Multi-root workspaces show one group per repository, with the current branch first.
The view supports keyboard navigation, screen readers, and light, dark, and
high-contrast themes. To enlarge the UI, use **Zoom In / Zoom Out (Entire VS Code Window)**
from the Command Palette. These zoom all of VS Code, not just this view.

## Requirements

- VS Code 1.103+ on Windows, macOS, or Linux, with the built-in Git extension enabled.
- Git 2.31+ (2.38+ for merge conflict prediction) and working Git authentication
  (credential helper or SSH agent).
- A trusted, local workspace containing a Git repository. Remote SSH, WSL, and dev
  containers work; browser-only and virtual workspaces do not.

## Actions

| Action | What it does |
| --- | --- |
| Checkout | Switch to a local branch, or create a named tracking branch from a remote one. Needs a clean working tree. |
| Pull | Fetch the upstream and fast-forward the branch. Never switches branches. |
| Push | Push the branch to its upstream. Never force-pushes. |
| Sync | Pull (fast-forward), then push. Stops if histories have diverged. |
| Publish | Push to a remote you choose under the same name and set upstream tracking. |
| Create Branch From | Create a local branch from any listed branch without checking it out. |
| Rename | Rename an inactive local branch. Never overwrites a branch or renames the remote one. |
| Force Delete | Delete an inactive local branch, even if unmerged, after a Yes/No prompt. Never deletes the remote branch. |
| Merge into Current | Merge a local or remote-tracking branch into the current branch. |
| Copy Branch Name | Copy a local or remote branch name. |
| Use as Compare Base | Show a pull request preview from the current branch into this branch in Compare with Base. |
| Search | Find local and remote branches across repositories. |
| Refresh | Fetch and prune remote-tracking refs, then reload status. Never changes local branches, tags, or files. |

- Push and Sync always target the branch's **upstream** (shown in its tooltip), even if
  `push.default`, `pushRemote`, or a push refspec would choose a different branch.
  The remote's push URLs still apply.
- Only Force Delete asks for confirmation. Other actions run as soon as you supply the
  required input. Progress shows in the status bar, and errors explain what to do next.
- To change tracking outside Publish, use standard Git commands.

## Sync Status

| Label | Meaning |
| --- | --- |
| Up to date | Matches the last fetched upstream. |
| N ahead | N local commits to push. |
| N behind | N upstream commits to pull. |
| N ahead, M behind (diverged) | Both sides have new commits; Sync is blocked. |
| Not published | No upstream configured. The branch may still exist on the remote. |
| Upstream missing | Tracking is configured, but the remote branch is gone. |
| Current / Worktree | Checked out here / in another worktree. |

- Status comes from the **last fetch**, not a live server query. Git changes and window
  focus reload local status but don't fetch.
- Refresh also runs automatically every hour, even when the sidebar is hidden. Nothing
  is ever pulled or pushed automatically.
- Hover a repository or branch to see when it was last refreshed. Background refresh
  failures are logged and briefly shown in the status bar.
- **Committed 2 days ago** is the age of the branch's latest commit, not when the branch
  was created or pushed. Hover for the exact date.

## Safety and Limitations

- **Nothing destructive:** no force push, no remote branch deletion, no reset, no history
  rewriting, no automatic stash. Only Checkout ever switches branches.
- **Fast-forward only:** pulls on other branches only fast-forward. Resolve divergence
  yourself with merge or rebase in that branch's worktree.
- **Clean tree required:** Checkout, pulling the current branch, and Merge need a clean
  index and working tree (including untracked files). Save your editors first.
- **Merge conflicts:** Merge may create a merge commit. Conflicts stay in Source Control
  for normal resolution; `git merge --abort` cancels.
- **Failed Sync:** if the push fails after a successful pull, the pull is kept. Check the
  status and push again.
- **Worktrees:** branches checked out in another worktree can be pushed, but not pulled,
  renamed, deleted, or checked out here.
- **Remote checkout:** filter remote branches, then choose Checkout on the remote row
  (the Command Palette lists only local branches). It creates a new tracking branch from
  the cached remote ref, and never fetches or overwrites an existing local branch.
- **One operation at a time** per repository within Branch Harbor. Avoid running
  branch-changing commands in other tools at the same time.
- **Your Git config applies:** hooks, signing, credential helpers, and transport settings
  all stay active. Complete any interactive sign-in outside the extension first.
- **Not supported:** mirror remotes, and upstreams that point to a local branch
  (`remote = .`). Detached HEAD can manage other branches but can't be a merge target.
  Repositories with no commits show an empty view until the first commit.

## Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| `branchHarbor.gitTimeoutSeconds` | `120` | Per-command timeout (10–1800 seconds). Reload the window after changing. |
| `branchHarbor.compare.baseBranch` | `""` | Default Compare with Base branch, such as `main` or `origin/main`. Empty detects `origin/HEAD`, then `main` or `master`. |
| `branchHarbor.compare.includeUncommitted` | `true` | Include staged, unstaged, and untracked changes. Off shows committed changes only. |
| `branchHarbor.compare.viewAsTree` | `true` | Show changed files as a folder tree instead of a flat list. |
| `branchHarbor.compare.checkConflicts` | `true` | Predict merge conflicts with the base (Git 2.38+). |

## Troubleshooting

| Problem | What to do |
| --- | --- |
| Authentication failed | Sign in with your Git credential manager or SSH agent, then retry. Branch Harbor never prompts for or stores credentials. |
| Pull refused | Check ahead/behind status and whether another worktree has the branch. Resolve divergence, or commit or stash work before updating the current branch. |
| Git timed out | Check `git status` before retrying, because the operation may have finished. Increase `branchHarbor.gitTimeoutSeconds` for large repositories. |
| No repositories | Enable the built-in Git extension, trust the workspace, and open a repository folder. Discovery follows VS Code's Git settings. |

For details, run **Branch Harbor: Show Git Output**. It logs Git commands and sanitized
errors, never file contents. It can still include paths and branch names, so review it
before sharing.

## Development

Requires Node.js 22.18+ and Git 2.31+.

```sh
git clone https://github.com/sahitya0000/BranchHarbor.git
cd BranchHarbor
npm ci
npm run verify      # type check, tests, and bundle
npm run test:host   # smoke test in a downloaded VS Code
npm run package     # build branch-harbor-<version>.vsix
```

- On Windows, `.\build.ps1` does a clean install, verification, and packaging in one
  step. It first deletes existing `*.vsix` files and never publishes.
- Press **F5** in VS Code to launch an Extension Development Host. `npm run watch`
  rebuilds on change.
- Tests use temporary local repositories and never push to a real remote.
- The VSIX contains only the bundled extension, icons, manifest, and docs. It has no
  runtime npm dependencies and no telemetry.

See [Architecture](docs/ARCHITECTURE.md), [Testing](docs/TESTING.md), and
[Publishing](docs/PUBLISHING.md) for details.

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and the
[Code of Conduct](CODE_OF_CONDUCT.md). For help, see [SUPPORT.md](SUPPORT.md). Report
vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
