# Branch Harbor

[![CI](https://github.com/sahitya0000/BranchHarbor/actions/workflows/ci.yml/badge.svg)](https://github.com/sahitya0000/BranchHarbor/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Manage your Git branches without leaving the one you are working on.

Branch Harbor adds a native VS Code sidebar for local branches, upstream sync status,
and branch actions. Pull, push, and sync an inactive branch while your current branch,
index, and unfinished files stay in place. No temporary checkout or hidden stash.

## Requirements

- VS Code 1.103 or newer on Windows, macOS, or Linux.
- Git 2.31 or newer, available to VS Code's built-in Git extension.
- A trusted, local filesystem workspace with a Git repository. Remote SSH, WSL, and
  dev containers run the extension and Git on the remote host. Browser-only and
  virtual workspaces are not supported.
- Existing Git authentication: a credential helper or an authenticated SSH agent.

## Get Started

1. Download the latest `.vsix` from
   [GitHub Releases](https://github.com/sahitya0000/BranchHarbor/releases) (or
   [build it from source](#development)), then install it using
   **Extensions > ... > Install from VSIX**.
2. Open your repository, then choose **Branch Harbor** in the Activity Bar.
3. Select **Refresh** beside Search in the sidebar toolbar to fetch remote refs and reload local status.
4. Hover over a branch for pull, push, and sync. Click a branch for its action picker,
   or right-click for the full menu. All actions are also in the Command Palette.

Repository groups support multi-root workspaces. The current branch appears first.
Remote branches are hidden until you use **Filter Remote Branches...** in the remote
group or its filter icon. Enter part of a branch name (case-insensitive); matches appear
newest tip commit first. The filter applies across repositories for this session.
Clear the filter to hide remote branches again. Local branches are unaffected.
The search icon opens a live picker for local and remote branches across all repositories,
ordered by newest tip commit first (unknown dates last);
select a result to reveal it in the tree without checking it out. Search uses cached refs;
refresh first to discover new remote branches. Remote search results require nonblank text.
Search uses the same case-insensitive name matching; selecting a remote result applies
the search text to the sidebar's remote filter.
The picker opens immediately with a loading indicator while Git reads the branches.
Newest-first ordering is preserved while typing, rather than ranking exact-name matches first.
Hover over any local or remote branch for its Copy Branch Name icon. Native tree controls,
theme icons, descriptive tooltips, and text status labels support keyboard navigation,
screen readers, and light, dark, and high-contrast themes.

Use **Zoom In (Entire VS Code Window)** in the Command Palette for larger fonts, icons,
and controls. **Zoom Out** is also available in the Command Palette. Neither zoom
action appears in the view toolbar or its `...` menu.
These use VS Code window zoom, affecting the entire window, not just Branch Harbor;
the extension never changes zoom automatically. Native tree views do not expose
per-extension font/icon sizing. All branch menu commands declare theme icons, but
VS Code renders those as toolbar icons, not icons beside native right-click menu text.
The branch-click action picker provides icon-and-text actions. Guaranteed right-click
icons and independent sizing would require a custom webview rather than the native tree.

## Actions

| Action | Behavior |
| --- | --- |
| Checkout | Switch to a local branch, or enter a new local tracking-branch name for a remote branch. Requires a clean working tree. |
| Pull | Fetch the selected branch's upstream and fast-forward the local branch. Never switches branches. |
| Push | Push the selected local branch to its configured upstream remote and branch name. No force push. |
| Sync | Fast-forward pull, then push. Stops if the histories diverge. |
| Publish | Choose a remote, push to the same branch name, and set upstream tracking. |
| Create Branch From | Create a local branch at any listed local or remote branch without checking it out. |
| Rename | Rename an inactive local branch without overwriting another branch. Does not rename its remote branch. |
| Force Delete | Delete an inactive local branch after a Yes/No confirmation, even if unmerged. Available in the branch-click picker, right-click menu, and Command Palette. Never deletes the remote branch. |
| Merge into Current | Immediately merge a selected local or remote-tracking branch into the current branch. |
| Copy Branch Name | Inline copy icon on local and remote branches; also available in the Command Palette. |
| Search Local and Remote Branches | Live searchable picker across repositories; selecting a result reveals it without checkout. |
| Refresh Local and Remote Branches | Fetch/prune remote branch tracking refs and reload local status for all open repositories; does not change local branches, tags, or working files. |
| Zoom In / Zoom Out | Enlarge or reduce fonts, icons, and controls across the entire VS Code window. |

Push and sync always target the selected branch's **upstream**, even when Git's
`push.default`, `pushRemote`, or default push refspec would select a different branch.
The remote's configured push URL(s) still apply. Inspect the branch tooltip for its upstream.
Only Force Delete asks for confirmation; choose **Yes** to delete or **No** to cancel.
There is no normal Delete action or branch-name confirmation input.
Other operations run immediately once required
inputs are supplied (branch name, source branch, or publish remote). Progress appears in
the status bar; failures still show actionable errors. Tracking changes outside Publish
can be made with standard Git commands; there are no Set/Remove Upstream menu options.

## Sync Status

| Label | Meaning |
| --- | --- |
| Up to date | Local tip matches the last fetched upstream tip. |
| N ahead | Local commits are available to push. |
| N behind | Upstream commits are available to pull. |
| N ahead, M behind (diverged) | Both sides contain unique commits; automatic sync is blocked. |
| Not published | No upstream is configured; the branch may still exist remotely. |
| Upstream missing | Tracking is configured, but the remote-tracking ref is missing. |
| Current / Worktree | Branch is open here / in a linked worktree. |

Status reflects **locally cached remote-tracking refs**, not a live server query.
The single **Refresh** control appears beside Search in the sidebar toolbar.
Hover over a repository or branch for its last successful refresh age and exact local time.
The toolbar button has a static action tooltip; it cannot display a changing refresh age.
The same refresh runs automatically every hour, starting one hour after activation,
while the extension is active, even with the sidebar hidden. Overlapping requests share
the in-progress refresh. Nothing is pulled or pushed automatically.
Refresh timestamps are session-only and advance after both fetch and local reads succeed.
Background failures retain the previous timestamp, are logged in Branch Harbor output,
and briefly appear in the status bar without error popups. Other repositories still refresh.
Git state changes and window focus only reload local status; they do not trigger a fetch.

Local and remote rows show **Committed 2 days ago**, **Committed 5 mins ago**, or similar
ages. This is the tip commit's committer timestamp, not the branch creation date, latest
fetch, push time, or uncommitted file activity. Remote ages use cached remote-tracking
refs. Hover for the exact date in your local timezone. Ages refresh every minute while
the view is visible and when reopened; no network requests are made for this refresh.

## Safety and Limitations

- Inactive pulls are fast-forward-only. Divergence requires an explicit merge or
  rebase in that branch's worktree using standard Git tools. Background rebase and
  conflict resolution are intentionally not attempted.
- Branches checked out in another worktree cannot be pulled, renamed, or deleted
  here, or checked out here. Open that worktree to work there. Push reads committed refs and is allowed.
- Checkout, pulling the current branch when behind, and merging into it require a clean
  index and working tree, including untracked files. Save editor buffers first.
- Merge may create a merge commit. Conflicts remain in Source Control for normal
  resolution; `git merge --abort` cancels the merge. No automatic reset or stash occurs.
- A failed sync push does not undo a successful pull. Recheck status and retry push.
- Operations are serialized within this extension host for repositories sharing a
  Git common directory. Avoid simultaneous branch-changing operations in other tools.
- Only the explicit Checkout action switches branches. Use the branch action picker or
  right-click menu; Command Palette checkout lists local branches. For remote checkout,
  filter remote branches first and select Checkout on the desired remote row. It creates
  a new tracking branch from the cached remote ref without fetching or overwriting an
  existing local branch. No force checkout or automatic stash is performed.
- No force push, remote branch deletion, reset, or history rewriting.
- Git hooks, signing, credential helpers, and remote transport configuration remain
  active. Existing interactive authentication should be completed outside the extension.
- Mirror remotes and local-branch upstreams (`remote = .`) are not supported.
- Repositories with no commits show an empty state; create the first commit using
  Source Control before creating branches. Detached HEAD can manage inactive branches,
  but cannot be a merge target.

## Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| `branchHarbor.gitTimeoutSeconds` | `120` | Per-command timeout, from 10 to 1800 seconds. Reload after changing. |

## Troubleshooting

**Authentication failed:** complete authentication with your Git credential manager
or SSH agent, then retry. Terminal credential prompting is disabled to avoid hanging
the extension host. No credentials are stored by Branch Harbor.

**Pull refused:** inspect ahead/behind status and linked worktree ownership. Resolve
divergence explicitly, or commit/stash current work before updating the current branch.

**Git timed out:** check Git status and active operations before retrying; a remote
operation can have completed before the timeout was observed. Increase the timeout
for large repositories.

**No repositories:** enable the built-in Git extension, trust the workspace, and open
a repository folder. Repository discovery follows VS Code Git settings.

**More detail:** run **Branch Harbor: Show Git Output**. Output records command
arguments and sanitized errors, not file contents. Paths and branch names may still
be sensitive; review logs before sharing them.

## Development

Requires Node.js 22.18+ and Git 2.31+.

```sh
git clone https://github.com/sahitya0000/BranchHarbor.git
cd BranchHarbor
npm ci
npm run verify      # type check, tests, and bundle
npm run test:host   # smoke test inside a downloaded VS Code instance
npm run package     # create branch-harbor-<version>.vsix
```

On Windows, `.\build.ps1` performs the same clean install, verification, and packaging
in one step. It deletes existing `*.vsix` files in the repository root first and never
publishes anything.

Open the folder in VS Code and press **F5** to launch an Extension Development Host;
the build task runs automatically. `npm run watch` rebuilds the bundle during development.
Tests use temporary local repositories and a local bare remote; they never push to a
real remote.

The VSIX contains only the bundled extension, icons, manifest, and documentation.
There are no runtime npm dependencies and no telemetry or analytics.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/TESTING.md](docs/TESTING.md),
and [docs/PUBLISHING.md](docs/PUBLISHING.md) for implementation details, validation,
and release steps.

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) and the
[Code of Conduct](CODE_OF_CONDUCT.md) before opening a pull request. For help, see
[SUPPORT.md](SUPPORT.md); report vulnerabilities privately as described in
[SECURITY.md](SECURITY.md).

## License

Branch Harbor is released under the [MIT License](LICENSE).