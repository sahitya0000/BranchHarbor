# Changelog

## Unreleased

## 1.3.0

- Refresh the README with a feature overview and new screenshots of Compare with Base,
	the Branches view, and the action picker.
- Fix Open All Changes and commit diffs labelling every file as renamed (R): base documents
	now share the workspace file's path, and added or deleted files have no placeholder side,
	so the multi-file diff editor shows the correct A/M/D/R status.

## 1.2.0

- Add a **Compare with Base** view that previews a pull request from the current branch
	into a configurable base branch: changed files since the merge base (tree or list, with
	status badges and line counts), side-by-side diffs, Open All Changes for the repository
	or a folder, the commits ahead and how far the base has moved, and predicted merge
	conflicts. Choose the base per repository with Change Base Branch... or Use as Compare
	Base, or set `branchHarbor.compare.baseBranch`; the default detects `origin/HEAD`, then
	`main` or `master`. Toggle uncommitted changes to see exactly what a pull request shows.

## 1.1.1

- First release on the Visual Studio Marketplace, as `sahityapatel.branch-harbor`.
  Earlier VSIX builds used the local placeholder publisher `branch-harbor-local`;
  uninstall that copy after installing from the Marketplace.

## 1.1.0

- Show the per-branch rejection reason (for example `[rejected] (fetch first)`) when a push
	is refused, even when Git prints no hint. Fix the version hook and hook installer when the
	repository path uses Windows 8.3 short names.
- Keep only Force Delete in branch actions, the context menu, and the Command Palette.
  Confirm with Yes/No instead of typing the branch name; retain worktree protections.
- Add Checkout to branch actions, the context menu, and the Command Palette. Remote
	checkout creates a named local tracking branch; dirty state and linked worktrees are protected.
- Hide remote branches until a case-insensitive name filter is set, then show matches
	newest commit first. Add a remote-group filter action; clear it to hide remotes.
	Search also requires text for remote results and applies its query when revealing one.
- Move the single Refresh button beside Search in the sidebar toolbar. Keep refresh
	ages on repository and branch hovers and retain automatic hourly refresh.

## 1.0.0

- Remove Zoom In/Out from the view toolbar and menu; keep their Command Palette actions.
- Sort combined local and remote branch search results by newest tip commit first.
	Use branch names to order equal timestamps and place unknown dates last.
- Preserve newest-first order while typing instead of applying native label-match ranking.
- Open search immediately with a loading indicator and defer branch tooltip formatting
	until hover to reduce initial rendering work.

## 0.1.3

- Combine local reload and remote fetch into one Refresh status-bar control, visible
	while Branch Harbor is open. Remove the separate Fetch command and duplicate buttons.
- Refresh all open repositories every hour while the extension is active, coalescing
	overlapping manual and automatic requests.
- Show per-repository last-successful refresh ages and exact times on hover. Keep
	previous timestamps on failure and log background errors without popup notifications.

## 0.1.2

- Show relative tip-commit ages and exact timestamps for local and remote branches.
- Refresh visible branch ages every minute without fetching from the network.
- Remove Filter; retain local and remote branch Search.
- Add Zoom In/Out commands for the entire VS Code window.
- Declare icons for all branch context commands, including Force Delete. Native
	right-click menus remain controlled by VS Code and do not render these as toolbar icons.

## 0.1.1

- Search local and remote branches across repositories and reveal results without checkout.
- Keep confirmation prompts only for deletion; show operation progress in the status bar.
- Remove Set Upstream and Remove Upstream commands and the confirmPush setting.
- Move Copy Branch Name to an inline icon on local and remote branches.
- Automatically advance patch versions on extension commits using a scoped pre-commit hook.

## 0.1.0

- Native multi-repository branch sidebar with cached upstream sync status.
- Pull, push, and sync inactive branches without checkout.
- Create, rename, publish, delete, force-delete, and upstream management.
- Merge local or remote-tracking branches into the current branch.
- Fast-forward, dirty-worktree, linked-worktree, divergence, and mirror-remote guards.
- Accessible branch actions, confirmations, filtering, output, and custom icon.
- Disposable Git integration tests, VS Code host smoke, and packaging/release guidance.