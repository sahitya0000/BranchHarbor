import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const extension = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: extension, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function versionParts(version) {
  if (typeof version !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error('Branch Harbor requires a major.minor.patch version.');
  }
  return version.split('.').map(BigInt);
}

function updateVersion() {
  // Ask Git for the prefix: comparing paths breaks when they differ only in spelling (e.g. Windows 8.3 short names).
  const prefix = git('rev-parse', '--show-prefix').trim().replace(/\/$/, '');
  const relative = name => prefix ? `${prefix}/${name}` : name;
  const staged = git('diff', '--cached', '--name-only', '-z').split('\0').filter(Boolean);
  if (!staged.some(name => !prefix || name.startsWith(`${prefix}/`))) { return; }
  if (staged.includes(relative('package.json')) && !git('ls-files', '--stage', '--', 'package.json')) { return; }
  const names = ['package.json', 'package-lock.json'];
  const snapshots = names.map(name => {
    if (!git('ls-files', '--stage', '--', name).trim()) {
      throw new Error(`Required version file ${relative(name)} is not staged. Add it to the commit with git add -- "${relative(name)}" from the repository root, then retry. Both version files must be tracked.`);
    }
    const index = git('show', `:${relative(name)}`);
    const working = readFileSync(path.join(extension, name), 'utf8');
    if (index.replace(/\r\n/g, '\n') !== working.replace(/\r\n/g, '\n')) {
      throw new Error(`Stage or stash your ${relative(name)} edits before committing; versioning will not overwrite unstaged changes.`);
    }
    return { name, index, working, data: JSON.parse(index) };
  });
  const [manifest, lockfile] = snapshots;
  const current = versionParts(manifest.data.version);
  if (lockfile.data.version !== manifest.data.version || lockfile.data.packages?.['']?.version !== manifest.data.version) {
    throw new Error('Manifest and lockfile versions must match before committing.');
  }
  const previous = spawnSync('git', ['show', `HEAD:${relative('package.json')}`], { cwd: extension, encoding: 'utf8' });
  let next = manifest.data.version;
  if (previous.status === 0) {
    const before = versionParts(JSON.parse(previous.stdout).version);
    const difference = current.findIndex((part, index) => part !== before[index]);
    if (difference !== -1 && current[difference] < before[difference]) { throw new Error('Branch Harbor version cannot decrease.'); }
    if (difference === -1) { next = `${current[0]}.${current[1]}.${current[2] + 1n}`; }
  } else {
    const head = spawnSync('git', ['rev-parse', '--verify', 'HEAD'], { cwd: extension, encoding: 'utf8' });
    if (head.status === 0 && git('ls-tree', '--name-only', 'HEAD', '--', relative('package.json')).trim()) {
      throw new Error('Cannot read the committed Branch Harbor manifest.');
    }
  }
  if (next === manifest.data.version) { return; }
  manifest.data.version = next;
  lockfile.data.version = next;
  lockfile.data.packages[''].version = next;
  try {
    for (const snapshot of snapshots) {
      const newline = snapshot.working.includes('\r\n') ? '\r\n' : '\n';
      writeFileSync(path.join(extension, snapshot.name), `${JSON.stringify(snapshot.data, null, 2)}\n`.replace(/\n/g, newline));
    }
    git('add', '--', ...names);
  } catch (error) {
    for (const snapshot of snapshots) { writeFileSync(path.join(extension, snapshot.name), snapshot.working); }
    throw error;
  }
  console.log(`Branch Harbor: version ${next} staged for this commit.`);
}

try { updateVersion(); }
catch (error) {
  console.error(`Branch Harbor version check: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}