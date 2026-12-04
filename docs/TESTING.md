# Testing

## Automated Checks

```sh
npm ci
npm run verify
npm audit
npm run test:host
npm run package
```

`verify` runs strict TypeScript checking, Node's test runner, and an esbuild bundle.
The Git integration tests create disposable directories under the OS temp folder,
including a bare remote, local repository, peer clone, and linked worktrees. They
clean up after completion and never use the workspace repository as a test remote.

Coverage includes dirty-file/index preservation during inactive pull, ahead/behind
status, divergence, linked worktree guards, create/rename/delete/publish/tracking,
explicit push destination, rejected non-fast-forward push, current-branch pulls,
successful merge, conflict preservation and abort, detached HEAD, missing upstreams,
safe versus force deletion, mirror/remapped remote configuration, checkout changes
during fetch, and serialization across service instances.

Presentation tests cover status labels, menu contexts, and commit-age boundaries,
unknown dates, clock skew, and last-refresh hover ages. Git tests verify both local and remote commit timestamps.
Refresh tests use fake timers for hourly execution, overlapping requests, disposal,
failure isolation, successful timestamps, and background error reporting.
Manifest tests ensure search/zoom and the remote-group filter are available, legacy Filter
and upstream options/settings are removed, only Force Delete is exposed for deletion,
all branch menu commands declare icons, and copy is inline only.
Command tests use a mocked VS Code API to execute the branch-click picker: Checkout
dispatches to Git, Force Delete warns about unmerged commits, No/dismissal preserve the
branch, and only Yes authorizes force deletion without a branch-name input.
Versioning tests exercise successive commits, standalone/subfolder scope, manual bumps,
retries, unstaged-file protection, and preservation of existing hooks in temporary repos.

Compare with Base tests parse rename, binary, and tab-containing name-status/numstat
output and verify compacted folder grouping. Git tests build a feature branch while the
base moves on, then check merge-base (three-dot) file lists and line counts, ahead/behind
counts, commit lists, untracked files only when uncommitted changes are included, unchanged
status and HEAD, base file contents (including missing paths), per-commit and root-commit
changes, predicted conflicts (Git 2.38+), configured/detected/missing base resolution, and
unrelated histories. The command test confirms Use as Compare Base stores the base per
repository. The host smoke opens the comparison, edits and adds files, and verifies the
badges, line counts, and a diff whose base side is read-only and working side is the file.
It also checks that multi-diff entries share one path per file and leave the base side of
new files empty, so Open All Changes does not report renames.

The host smoke launches a clean VS Code profile against a disposable repository.
Checkout integration tests cover local and remote-tracking branches, detached HEAD,
dirty/staged/untracked files, ongoing Git operations, linked worktrees, missing refs,
invalid names, and name collisions. The host smoke executes local checkout commands
and verifies the Current marker changes, then switches back.
It validates activation, every manifest command, Git discovery, native tree items,
context values, local/remote search data and parent traversal, newest-first search ordering
(including equal and unknown dates), blank-filter remote read avoidance, case-insensitive
matching, no matches, filter clearing, clipboard commands for
both branch types, commit-age labels, and zoom command execution. It creates a branch in
a local bare remote, executes Refresh, and verifies the new ref and refresh tooltips.
The development extension is the
only non-built-in extension enabled. The smoke workspace disables trust prompts;
the published extension itself does not support untrusted workspaces.
The native picker test confirms that filtering keeps a newer partial-name match above
an older exact-name match. Hover tests verify local and remote tooltips are resolved
on demand rather than formatted for every branch during loading.

By default the host runner downloads VS Code 1.103.0. To use an existing installation:

```powershell
$env:VSCODE_EXECUTABLE_PATH = 'C:\Path\To\Code.exe'
npm run test:host
```

Run release tests on Windows, macOS, and Linux with Node 22.18+ and Git 2.31+.
The current implementation is platform-neutral, but one platform's test result is
not evidence of execution on the others.

## Manual Acceptance

1. Open the extension folder, run F5, and open a disposable repository in the new host.
2. Verify activity icon and branch layout in light, dark, and high-contrast themes.
3. Navigate with the keyboard. Open branch actions and context menus. Check that
   tooltips and accessible labels name the branch, current marker, and sync state.
4. Open two repositories; branch actions target the selected repository and Refresh updates both.
5. Refresh with authentication enabled and disabled. Inspect useful error reporting.
6. Push/sync/publish/merge: verify no confirmation appears and progress stays in the status bar.
7. Create/rename: cancel required name inputs to verify no change. Verify only Force
   Delete appears in the click picker, right-click menu, and Command Palette.
8. Force-delete an unmerged disposable branch after choosing Yes. Choose No or dismiss
   the dialog to verify the branch remains. No branch-name input should appear.
9. Merge a conflicting disposable branch; resolve in Source Control or abort with Git.
10. Open a linked worktree and confirm its branch cannot be pulled/deleted/renamed elsewhere.
11. Test detached HEAD, no commits, no remote, disabled Git, and untrusted workspace.
12. Install the packaged VSIX into a clean profile and repeat the core workflow.
13. Search for local and remote-only branches; select a remote result and verify its
   group expands and the branch is focused without checkout. Repeat across repositories.
14. Hover local/remote branches for the copy icon; check clipboard contents and verify
   copy and upstream configuration options are absent from the context/action menus.
15. Check local and remote commit ages against `git show -s --format=%ct <ref>` and
   tooltip timestamps. Leave the view open for a minute and verify ages refresh.
16. Expand Remote Branches before setting a filter: no remote branches should appear.
   Use its filter icon, enter part of a name, and verify only matching branches appear,
   newest commit first. Clear the filter to hide them again; cancel to retain the filter.
   Search should show only locals until typing. Type quickly, clear, and dismiss while
   results load; stale results must not reappear. Select a remote result and verify the
   tree adopts the query and reveals only matching remote branches.
17. Verify Zoom In and Zoom Out are absent from the view toolbar and menu.
   Use both commands from the Command Palette. Verify the entire window
   scales, including text and icons; activation must not change zoom automatically.
18. Verify action-picker and toolbar icons. Native right-click menu text is controlled
   by VS Code; icon declarations do not guarantee icons in those menus.
19. Verify exactly one Refresh control beside Search in the sidebar toolbar, with no
   status-bar duplicate or separate Fetch command. Hover a repository or branch to check
   its last-refresh time. After a minute, hover again to check the relative age.
20. Leave the extension active for an hour and confirm the automatic fetch in Git output.
   Test a failing remote: the previous success time remains and other repositories refresh.
21. On a feature branch, open Compare with Base. Check the detected base, file badges and
   counts against the pull request (or `git diff --stat <base>...HEAD`), tree/list toggle,
   file and folder Open All Changes, commit diffs, conflict prediction against a conflicting
   base, Change Base Branch..., Use as Compare Base, and Include Uncommitted Changes.

The automated host smoke does not replace interactive confirmation, authentication,
cross-platform, visual-theme, or assistive-technology acceptance testing.