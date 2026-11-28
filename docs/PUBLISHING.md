# Packaging and Publishing

## Release Metadata

Branch Harbor is published to the Visual Studio Marketplace as
[`sahityapatel.branch-harbor`](https://marketplace.visualstudio.com/items?itemName=sahityapatel.branch-harbor)
by the [`sahityapatel`](https://marketplace.visualstudio.com/publishers/sahityapatel)
publisher. The manifest declares the MIT license and points `repository`, `bugs`, and
`homepage` at <https://github.com/sahitya0000/BranchHarbor>.

`npm run release:check` fails if the publisher, license, repository, or issue tracker
metadata is missing or reset to a placeholder. Forks that publish their own build must
use their own publisher ID and extension name.

## Reproducible Local Package

```sh
npm ci
npm run verify
npm run test:host
npm audit
npm run package
```

This produces `branch-harbor-<version>.vsix` without publishing.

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
- Publish the exact VSIX you tested to the Marketplace, then attach it to a GitHub
  Release for the tag.

```sh
npm run release:check
npm run package
npx vsce publish --packagePath branch-harbor-<version>.vsix
```

### Marketplace Authentication

`vsce` authenticates with an Azure DevOps personal access token (PAT) belonging to a
member of the `sahityapatel` publisher:

1. Sign in to <https://dev.azure.com> with the Microsoft account that owns the publisher.
2. Create a PAT with **Organization: All accessible organizations** and the
   **Marketplace > Manage** scope. Keep its lifetime short.
3. Run `npx vsce login sahityapatel` and paste the PAT when prompted. `vsce` stores it
   in the operating system's credential store; `npx vsce logout sahityapatel` removes it.

Never commit a PAT or paste it into issues, logs, or scripts. For automated publishing,
store it as an encrypted CI secret and pass it through the `VSCE_PAT` environment variable.
See the official guide for details:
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
