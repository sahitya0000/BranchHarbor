import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileTree, filesSummary, parseNameStatus, parseNumstat, mergeStats, divergenceLabel } from '../src/comparison.ts';

test('name-status and numstat parsing handles renames, binary files and tabs in names', () => {
  const files = parseNameStatus(['M', 'src/a.ts', 'R087', 'old name.ts', 'new\tname.ts', 'A', 'img.png', 'D', 'gone.txt', 'T', 'link', ''].join('\0'));
  assert.deepEqual(files, [
    { status: 'M', path: 'src/a.ts' },
    { status: 'R', oldPath: 'old name.ts', path: 'new\tname.ts' },
    { status: 'A', path: 'img.png' },
    { status: 'D', path: 'gone.txt' },
    { status: 'T', path: 'link' },
  ]);
  const stats = parseNumstat(['3\t1\tsrc/a.ts', '1\t1\t', 'old name.ts', 'new\tname.ts', '-\t-\timg.png', '0\t4\tgone.txt', ''].join('\0'));
  const merged = mergeStats(files, stats);
  assert.deepEqual(merged.map(file => [file.path, file.additions, file.deletions, file.binary]), [
    ['src/a.ts', 3, 1, false], ['new\tname.ts', 1, 1, false], ['img.png', undefined, undefined, true],
    ['gone.txt', 0, 4, false], ['link', undefined, undefined, undefined],
  ]);
  assert.equal(filesSummary(merged), '5 files · +4 −6');
  assert.deepEqual(parseNameStatus(''), []);
});

test('file tree sorts folders first and compacts single-child folder chains', () => {
  const tree = fileTree(['src/app/deep/one.ts', 'src/app/deep/two.ts', 'src/z.ts', 'README.md', 'a/b.ts'].map(path => ({ status: 'M' as const, path })));
  assert.deepEqual(tree.folders.map(folder => folder.name), ['a', 'src']);
  assert.deepEqual(tree.files.map(file => file.path), ['README.md']);
  const source = tree.folders[1];
  assert.deepEqual(source.files.map(file => file.path), ['src/z.ts']);
  assert.equal(source.folders[0].name, 'app/deep');
  assert.equal(source.folders[0].path, 'src/app/deep');
  assert.deepEqual(source.folders[0].files.map(file => file.path), ['src/app/deep/one.ts', 'src/app/deep/two.ts']);
  assert.equal(fileTree([{ status: 'A', path: 'x/y/z.ts' }], false).folders[0].name, 'x');
});

test('divergence label names the base only when it has moved', () => {
  assert.equal(divergenceLabel(1, 0, 'refs/remotes/origin/main'), '1 commit ahead');
  assert.equal(divergenceLabel(3, 2, 'refs/remotes/origin/main'), '3 commits ahead, 2 behind origin/main');
});
