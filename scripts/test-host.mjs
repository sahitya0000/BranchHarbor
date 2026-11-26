import { runTests } from '@vscode/test-electron';
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = await mkdtemp(path.join(tmpdir(), 'branch-harbor-host-'));
const workspace = path.join(root, 'repository');
const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
try {
  git('init', '-b', 'main', workspace);
  git('-C', workspace, 'config', 'user.name', 'Branch Harbor Smoke');
  git('-C', workspace, 'config', 'user.email', 'smoke@example.invalid');
  await writeFile(path.join(workspace, 'example.txt'), 'Branch Harbor host test\n');
  git('-C', workspace, 'add', '.');
  git('-C', workspace, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', 'commit', '-m', 'initial');
  git('-C', workspace, 'branch', 'feature/sidebar');
  git('-C', workspace, 'update-ref', 'refs/remotes/origin/remote-only', 'HEAD');
  git('clone', '--bare', workspace, path.join(root, 'remote.git'));
  git('-C', workspace, 'remote', 'add', 'origin', path.join(root, 'remote.git'));
  await build({ entryPoints: ['test/host/suite.ts'], outfile: 'dist/host-tests.cjs', bundle: true, platform: 'node', format: 'cjs', external: ['vscode'] });
  await runTests({
    extensionDevelopmentPath: process.cwd(),
    extensionTestsPath: path.resolve('dist/host-tests.cjs'),
    ...(process.env.VSCODE_EXECUTABLE_PATH ? { vscodeExecutablePath: process.env.VSCODE_EXECUTABLE_PATH } : { version: '1.103.0' }),
    launchArgs: [workspace, '--disable-extensions', '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--user-data-dir', path.join(root, 'user-data'), '--extensions-dir', path.join(root, 'extensions')],
  });
} finally {
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}