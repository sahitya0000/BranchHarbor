# Support

## Getting Help

- **Bugs and feature requests:** open an issue at
  <https://github.com/sahitya0000/BranchHarbor/issues>. Search existing issues first.
- **Security vulnerabilities:** do not open a public issue. Follow [SECURITY.md](SECURITY.md).

When reporting a bug, include the extension, VS Code, Git, and OS versions; the
operation attempted; the branch's ahead/behind status; whether linked worktrees are
present; and a minimal reproduction using a disposable repository. Output from
**Branch Harbor: Show Git Output** is often helpful.

Review output before sharing it: branch names and local paths may be sensitive even
though credential-like URL fields are redacted. Never attach credentials, private
source, repository URLs containing tokens, or confidential logs to a public issue.

## Privacy

Branch Harbor collects no telemetry and stores no credentials. It invokes your Git
installation locally (or on the remote workspace host). Network access is limited to
manual refresh/pull/push/sync/publish actions, hourly automatic remote fetches while
the extension is active, and whatever your configured Git hooks or credential helpers
perform. Debug output stays in VS Code's local output channel.
