import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const extension = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: extension, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const root = git('rev-parse', '--show-toplevel');
const directory = path.join(extension, '.githooks');
// Git reports the prefix itself; path.relative breaks when paths differ only in spelling (e.g. Windows 8.3 short names).
const relative = `${git('rev-parse', '--show-prefix')}.githooks`;
const previous = git('-C', root, 'rev-parse', '--git-path', 'hooks');
const previousPath = path.resolve(root, previous);
if (existsSync(previousPath) && realpathSync.native(previousPath) !== realpathSync.native(directory)) {
  const active = readdirSync(previousPath).filter(name => !name.endsWith('.sample'));
  if (active.length) {
    throw new Error(`Existing hooks at ${previousPath} are preserved. Add node "${path.join(extension, 'scripts/version-on-commit.mjs')}" to your existing pre-commit workflow instead.`);
  }
}
chmodSync(path.join(directory, 'pre-commit'), 0o755);
git('config', '--local', 'core.hooksPath', relative);
console.log(`Enabled ${relative}: commits with Branch Harbor changes automatically advance its patch version.`);