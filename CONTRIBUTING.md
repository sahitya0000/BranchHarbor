# Contributing to Branch Harbor

Thanks for your interest in improving Branch Harbor! Bug reports, feature ideas,
documentation fixes, and pull requests are all welcome.

By participating in this project you agree to abide by the
[Code of Conduct](CODE_OF_CONDUCT.md).

## Reporting Issues

Open an issue at <https://github.com/sahitya0000/BranchHarbor/issues> and follow
the guidance in [SUPPORT.md](SUPPORT.md). Report security vulnerabilities privately
as described in [SECURITY.md](SECURITY.md).

## Development Setup

Prerequisites: Node.js 22.18+, Git 2.31+, and VS Code 1.103+.

```sh
git clone https://github.com/sahitya0000/BranchHarbor.git
cd BranchHarbor
npm ci
npm run verify
```

Open the folder in VS Code and press **F5** to launch an Extension Development Host.
`npm run watch` rebuilds the bundle while you work.

| Command | Purpose |
| --- | --- |
| `npm run check` | Strict TypeScript type checking. |
| `npm test` | Unit and Git integration tests (Node's built-in test runner). |
| `npm run build` | Type check and bundle `dist/extension.js` with esbuild. |
| `npm run verify` | `check`, `test`, and `build` together. Run this before every PR. |
| `npm run test:host` | Smoke test inside a downloaded VS Code instance. |
| `npm run package` | Verify and create a local `.vsix`. |

Tests create disposable repositories and bare remotes under the OS temp folder; they
never touch your own repositories or remotes. See [docs/TESTING.md](docs/TESTING.md)
for coverage details and the manual acceptance checklist, and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design and safety model.

## Pull Requests

1. Fork the repository and create a topic branch from `main`.
2. Keep changes focused; unrelated refactors are easier to review separately.
3. Add or update tests for behavior you change or fix.
4. Update `README.md`, `docs/`, and the `Unreleased` section of `CHANGELOG.md`
   when user-visible behavior changes.
5. Run `npm run verify` (and `npm run test:host` for UI or activation changes).
6. Open a pull request describing the problem, the change, and how you tested it.

Please do not change the version number in `package.json`; maintainers handle
versioning at release time.

## Design Principles

Branch Harbor favors safety over convenience. Contributions should preserve these
guarantees:

- Never switch the user's working branch except through the explicit Checkout action.
- No force push, reset, history rewriting, automatic stash, or remote branch deletion.
- Run Git through `execFile` with argument arrays, never shell strings.
- No telemetry, analytics, or credential storage.
- Keep the runtime bundle free of npm dependencies.

## License

By contributing, you agree that your contributions will be licensed under the
[MIT License](LICENSE).
