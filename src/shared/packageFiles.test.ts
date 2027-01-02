import { describe, expect, it } from 'vitest';
import { filesToRemove } from './packageFiles';

type Target = Parameters<typeof filesToRemove>[0];
const pkg = (...files: object[]) => ({ info: { files } }) as unknown as Target;

describe('filesToRemove', () => {
  it('isInstallOnly のファイルは残す', () => {
    expect(
      filesToRemove(
        pkg(
          { filename: 'a.auf' },
          { filename: 'lua51.dll', isInstallOnly: true },
        ),
        [],
      ),
    ).toEqual(['a.auf']);
  });

  it('ほかのパッケージも使うファイルは残す', () => {
    expect(
      filesToRemove(pkg({ filename: 'a.auf' }, { filename: 'shared.dll' }), [
        pkg({ filename: 'b.auf' }, { filename: 'shared.dll' }),
      ]),
    ).toEqual(['a.auf']);
  });

  it('ほかのパッケージが使わなくなったファイルは消す', () => {
    expect(
      filesToRemove(pkg({ filename: 'a.auf' }), [
        pkg({ filename: 'a.auf', isObsolete: true }),
      ]),
    ).toEqual(['a.auf']);
  });

  it('複数のパッケージが共同で置くフォルダの中でも、専用のファイルは消す', () => {
    const folder = {
      filename: 'exe_files',
      isDirectory: true,
      isInstallOnly: true,
    };
    expect(
      filesToRemove(pkg(folder, { filename: 'exe_files/x264.exe' }), [
        pkg(folder, { filename: 'exe_files/x265.exe' }),
      ]),
    ).toEqual(['exe_files/x264.exe']);
  });

  it('インストールの判定に使うファイルを最後に消す', () => {
    expect(
      filesToRemove(
        pkg(
          { filename: 'a.auf' },
          { filename: 'a.ini' },
          { filename: 'script/dev/a.anm' },
          { filename: 'script/dev/lib/a.lua' },
        ),
        [],
      ),
    ).toEqual(['a.ini', 'script/dev/lib/a.lua', 'a.auf', 'script/dev/a.anm']);
  });
});
