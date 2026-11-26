# Packaging and Publishing

## Release Metadata

The manifest declares the MIT license and points `repository`, `bugs`, and `homepage`
at <https://github.com/sahitya0000/BranchHarbor>. The `publisher` field is the local
placeholder `branch-harbor-local`, which is not a registered Marketplace identity.

Before publishing to the Visual Studio Marketplace (or Open VSX), the maintainer must:

1. Set `publisher` in `package.json` to a Marketplace publisher ID they control.
2. Confirm the extension name and display name are available on the Marketplace.

`npm run release:check` fails until the publisher, license, repository, and issue
tracker metadata are all configured.

## Reproducible Local Package

```sh
npm ci
npm run verify
npm run test:host
npm audit
npm run package
```

This produces `branch-harbor-<version>.vsix` without publishing. The placeholder
publisher is fine for local testing and GitHub Release attachments.

`npm run package` uses an allowlisted VSIX layout (`.vscodeignore`): runtime bundle,
PNG/activity icons, manifest, README, changelog, license, support, and documentation.
Source, tests, `node_modules`, build scripts, and debug settings are excluded. The
runtime bundle has no external npm dependencies (only Node and VS Code APIs).

To regenerate the icon from its checked-in source, run `node scripts/assets.mjs`.
The Marketplace icon is PNG; the Activity Bar icon uses a theme-aware monochrome SVG.

## Release Checklist

- Move the `Unreleased` changelog entries under the new version heading.
- Set the release version with `npm version <version> --no-git-tag-version`
  (updates `package.json` and `package-lock.json`).
- Run the automated checks and the manual acceptance checklist in [TESTING.md](TESTING.md).
- Test the minimum VS Code version and current stable on all supported desktop OSes.
- Review `npx vsce ls --no-dependencies` and the final archive for unexpected files.
- Commit, tag (`git tag v<version>`), and push the tag.
- Attach the VSIX to a GitHub Release.
- Optionally publish to the Marketplace. Authenticate to your publisher locally and
  never commit publishing tokens to the repository, logs, or scripts.

```sh
npm run release:check
npm run package
npx vsce publish --packagePath branch-harbor-<version>.vsix
```

See the official VS Code publishing documentation for Marketplace authentication:
<https://code.visualstudio.com/api/working-with-extensions/publishing-extension>

## Optional: Version Every Commit

Maintainers who prefer automatic patch versions can run `npm run hooks:install` once
per clone. Contributors should **not** enable this for pull requests; leave versioning
to the maintainer. The hook sets the local repository's `core.hooksPath` to the
`.githooks` directory; it does not change global Git configuration. Existing active
hooks are never replaced: installation refuses and prints the command to integrate into
your existing pre-commit workflow instead. The hook files and versioning script are
development-only and excluded from the VSIX.

- Every commit containing staged changes advances the patch version relative to HEAD,
  updating and staging only `package.json` and `package-lock.json`.
- If the extension lives in a subfolder of a larger repository, only commits touching
  that folder are in scope. Empty commits do not advance the version.
- The first commit establishes the initial version. A staged manual version increase
  is accepted; a decrease or inconsistent lockfile is rejected. Retrying a failed commit
  does not bump twice. Versions must use stable `major.minor.patch` format.
- Unstaged changes in either version file stop the commit with instructions to stage or
  stash them. The hook never stages unrelated files or hides partially staged changes.
- Node and Git must be installed. Git hooks are local and can be bypassed with
  `--no-verify`; this is not server-side enforcement.

To disable the hook, run `git config --local --unset core.hooksPath` while it still
points to this repository's `.githooks` directory.
