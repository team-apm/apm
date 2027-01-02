import { describe, expect, it } from 'vitest';
import { planInstall, planUninstall } from './packageFiles';

type Package = Parameters<typeof planUninstall>[0];
const pkg = (id: string, ...files: object[]) =>
  ({ id, info: { latestVersion: '2.0', files } }) as unknown as Package;

/**
 * Plans the uninstallation of A while B is installed.
 * @param {object[]} a - The files of A.
 * @param {object[]} b - The files of B.
 * @param {string} version - The installed version of B. The latest is 2.0.
 * @returns {object} The plan.
 */
const plan = (a: object[], b: object[] = [], version = '2.0') =>
  planUninstall(pkg('A', ...a), [pkg('A', ...a), pkg('B', ...b)], {
    A: { id: 'A', version: '2.0' },
    B: { id: 'B', version },
  });

describe('planUninstall', () => {
  it('isInstallOnly のファイルは残す', () => {
    expect(
      plan([
        { filename: 'a.auf' },
        { filename: 'lua51.dll', isInstallOnly: true },
      ]).remove,
    ).toEqual(['a.auf']);
  });

  it.each([
    ['同じ書き方', 'shared/x.dll', 'shared/x.dll'],
    ['大文字と小文字が違う', 'shared/X.dll', 'Shared/x.dll'],
    ['末尾の / や ./ がある', 'shared/x/', './shared/x'],
    ['消すフォルダの中にある', 'shared', 'shared/x.dll'],
  ])('ほかのパッケージも使うファイルは残す: %s', (_, a, b) => {
    expect(
      plan([{ filename: 'a.auf' }, { filename: a }], [{ filename: b }]),
    ).toEqual({ remove: ['a.auf'], possiblyUnused: [] });
  });

  it('名前の先頭が同じだけのファイルは、フォルダの中にあるとはみなさない', () => {
    expect(
      plan([{ filename: 'shared' }], [{ filename: 'shared2/x.dll' }]).remove,
    ).toEqual(['shared']);
  });

  it('パッケージデータにあっても、インストールしていないパッケージは見ない', () => {
    const a = pkg('A', { filename: 'a.auf' });
    expect(
      planUninstall(a, [a, pkg('B', { filename: 'a.auf' })], {}).remove,
    ).toEqual(['a.auf']);
  });

  it('使わなくなったファイルは、相手が最新なら消し、古いバージョンなら残す', () => {
    const files = [{ filename: 'x.dll' }];
    const obsolete = [{ filename: 'x.dll', isObsolete: true }];
    expect(plan(files, obsolete)).toEqual({
      remove: ['x.dll'],
      possiblyUnused: [],
    });
    expect(plan(files, obsolete, '1.0')).toEqual({
      remove: [],
      possiblyUnused: ['x.dll'],
    });
  });

  it('複数のパッケージが共同で置くフォルダの中でも、専用のファイルは消す', () => {
    const folder = { filename: 'exe_files', isInstallOnly: true };
    expect(
      plan(
        [folder, { filename: 'exe_files/x264.exe' }],
        [folder, { filename: 'exe_files/x265.exe' }],
      ).remove,
    ).toEqual(['exe_files/x264.exe']);
  });

  it('インストールの判定に使うファイルを最後に消す', () => {
    expect(
      plan([
        { filename: 'a.auf' },
        { filename: 'a.ini' },
        { filename: 'script/dev/a.anm' },
        { filename: 'script/dev/lib/a.lua' },
      ]).remove,
    ).toEqual(['a.ini', 'script/dev/lib/a.lua', 'a.auf', 'script/dev/a.anm']);
  });
});

describe('planInstall', () => {
  const plan = (files: object[]) =>
    planInstall(files as Parameters<typeof planInstall>[0]);

  it('アーカイブの直下か archivePath のフォルダから、filename に置く', () => {
    expect(
      plan([
        { filename: 'plugins/a.auf' },
        { filename: 'plugins/lib/', archivePath: 'x64' },
      ]).copy,
    ).toEqual([
      { from: 'a.auf', to: 'plugins/a.auf', onlyIfAbsent: false },
      { from: 'x64/lib', to: 'plugins/lib/', onlyIfAbsent: false },
    ]);
  });

  it('isObsolete のファイルは置かずに消す', () => {
    const { remove, copy } = plan([
      { filename: 'a.auf' },
      { filename: 'old.auf', isObsolete: true },
    ]);
    expect(remove).toEqual(['old.auf']);
    expect(copy.map(({ to }) => to)).toEqual(['a.auf']);
  });

  it('isUninstallOnly のファイルは、無いときだけ置く', () => {
    expect(plan([{ filename: 'a.ini', isUninstallOnly: true }]).copy).toEqual([
      { from: 'a.ini', to: 'a.ini', onlyIfAbsent: true },
    ]);
  });
});
