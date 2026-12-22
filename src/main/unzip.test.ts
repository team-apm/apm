import { path7za } from '7zip-bin';
import {
  chmod,
  ensureDir,
  mkdtemp,
  pathExists,
  readdir,
  remove,
  rename,
  symlink,
  writeFile,
} from 'fs-extra';
import { add } from 'node-7z';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { SafeRelativePath } from '../shared/packageInfoValidation';
import unzip, { isArchive, removeSymlinks, unzipOrMove } from './unzip';

// The prebuilt 7za binary shipped by 7zip-bin is not always installed with
// the executable bit set (observed on some package manager / CI setups).
// Ensure it is runnable before exercising 7z, without touching production
// code (unzip.ts relies on the binary already being executable).
beforeAll(async () => {
  if (process.platform !== 'win32') {
    await chmod(path7za, 0o755);
  }
});

/**
 * Creates a zip archive fixture containing a single text file.
 * @param {string} dir - Directory in which to create the archive.
 * @returns {Promise<string>} Path to the created zip archive.
 */
async function createZipFixture(dir: string): Promise<string> {
  const zipPath = path.join(dir, 'fixture.zip');
  const fileName = 'hello.txt';
  await writeFile(path.join(dir, fileName), 'hello world');
  // node-7z 3.x does not actually wire up `$spawnOptions` to the spawned
  // child process, so a relative source path is resolved against the
  // current process cwd. Temporarily chdir into the fixture directory so
  // the archive stores a plain `hello.txt` entry instead of an absolute path.
  const originalCwd = process.cwd();
  process.chdir(dir);
  try {
    await new Promise<void>((resolve, reject) => {
      const stream = add(zipPath, fileName, { $bin: path7za });
      stream.once('end', () => resolve());
      stream.once('error', (err: Error) => reject(err));
    });
  } finally {
    process.chdir(originalCwd);
  }
  return zipPath;
}

describe('unzip', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => remove(dir)));
  });

  it('rejects when the zip path does not exist (regression: used to hang)', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'apm-unzip-'));
    tempDirs.push(dir);
    const missingZip = path.join(dir, 'missing.zip');

    await expect(unzip(missingZip)).rejects.toThrow(
      `Failed to unzip ${missingZip}`,
    );
  }, 30000);

  it('extracts a zip archive to the target directory', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'apm-unzip-'));
    tempDirs.push(dir);
    const zipPath = await createZipFixture(dir);

    const targetPath = await unzip(zipPath);

    expect(targetPath).toBe(path.join(dir, 'tmp_fixture'));
    expect(await pathExists(path.join(targetPath, 'hello.txt'))).toBe(true);
  }, 30000);

  it('展開先の外へ出る folderName を拒否して展開しない', async () => {
    // 脱出先も後片付けの対象に入るよう、掃除される root の内側に置く
    const root = await mkdtemp(path.join(os.tmpdir(), 'apm-unzip-'));
    tempDirs.push(root);
    const dir = path.join(root, 'inner');
    await ensureDir(dir);
    const zipPath = await createZipFixture(dir);
    const outside = path.join(root, 'escaped');

    await expect(unzip(zipPath, path.join('..', 'escaped'))).rejects.toThrow(
      /invalid path/,
    );
    expect(await pathExists(outside)).toBe(false);
  }, 30000);

  it('Data フォルダ配下では 1 階層上を基点にしつつ、その外へは出さない', async () => {
    // 実運用の配置(userData/Data/package/archive/x.zip)を模す。
    // getTargetPath は基点を Data/package に取るので、'..' 付きの
    // folderName は Data から外れる前に弾かれる
    const root = await mkdtemp(path.join(os.tmpdir(), 'apm-unzip-'));
    tempDirs.push(root);
    const archiveDir = path.join(root, 'Data', 'package', 'archive');
    await ensureDir(archiveDir);
    const zipPath = await createZipFixture(archiveDir);

    const targetPath = await unzip(zipPath, 'author/plugin');
    expect(targetPath).toBe(
      path.join(root, 'Data', 'package', 'author', 'plugin'),
    );

    await expect(
      unzip(zipPath, path.join('..', '..', 'escaped')),
    ).rejects.toThrow(/invalid path/);
    expect(await pathExists(path.join(root, 'escaped'))).toBe(false);
  }, 60000);

  it('archive.zip という名前でも、ダウンロードしたアーカイブの置き場を消さない', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'apm-unzip-'));
    tempDirs.push(root);
    const archiveDir = path.join(root, 'Data', 'package', 'archive');
    await ensureDir(archiveDir);
    const zipPath = path.join(archiveDir, 'archive.zip');
    await rename(await createZipFixture(archiveDir), zipPath);
    const otherCache = path.join(archiveDir, 'other.zip');
    await writeFile(otherCache, 'cached');

    const targetPath = await unzip(zipPath);

    expect(await pathExists(path.join(targetPath, 'hello.txt'))).toBe(true);
    expect(await pathExists(zipPath)).toBe(true);
    expect(await pathExists(otherCache)).toBe(true);
  }, 30000);

  it('前回の展開物を残さない', async () => {
    // 同じパッケージを更新すると targetPath が再利用される。overwrite だけだと
    // 旧バージョンにしか無かったファイルが残り、install() のディレクトリコピーで
    // 新しいインストールへ持ち込まれる
    const dir = await mkdtemp(path.join(os.tmpdir(), 'apm-unzip-'));
    tempDirs.push(dir);
    const zipPath = await createZipFixture(dir);
    const targetPath = path.join(dir, 'tmp_fixture');
    await ensureDir(path.join(targetPath, 'sub'));
    await writeFile(path.join(targetPath, 'stale.txt'), 'old version');
    await writeFile(path.join(targetPath, 'sub', 'nested.txt'), 'old version');

    await unzip(zipPath);

    expect(await pathExists(path.join(targetPath, 'hello.txt'))).toBe(true);
    expect(await pathExists(path.join(targetPath, 'stale.txt'))).toBe(false);
    expect(await pathExists(path.join(targetPath, 'sub'))).toBe(false);
  }, 30000);

  /**
   * Extracts a base64-encoded archive and lists the result.
   * @param {string} fileName - The archive name.
   * @param {string} base64 - The archive contents.
   * @returns {Promise<import('node:fs').Dirent[]>} The top-level entries of the extracted folder.
   */
  async function unzipBase64(fileName: string, base64: string) {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'apm-unzip-'));
    tempDirs.push(dir);
    const archivePath = path.join(dir, fileName);
    await writeFile(archivePath, base64, 'base64');
    return await readdir(await unzip(archivePath), { withFileTypes: true });
  }

  it('展開先の外を指す symlink が入った zip も展開でき、symlink は残らない', async () => {
    // hello.txt と、../outside.txt を指す symlink の link.txt
    const entries = await unzipBase64(
      'symlink.zip',
      'UEsDBBQAAAAAAAAAIVyGphA2BQAAAAUAAAAJAAAAaGVsbG8udHh0aGVsbG9QSwMEFAAAAAAAAAAhXMadp9cOAAAADgAAAAgAAABsaW5rLnR4dC4uL291dHNpZGUudHh0UEsBAhQDFAAAAAAAAAAhXIamEDYFAAAABQAAAAkAAAAAAAAAAAAAAIABAAAAAGhlbGxvLnR4dFBLAQIUAxQAAAAAAAAAIVzGnafXDgAAAA4AAAAIAAAAAAAAAAAAAAD/oSwAAABsaW5rLnR4dFBLBQYAAAAAAgACAG0AAABgAAAAAAA=',
    );

    expect(entries.map((entry) => entry.name)).toContain('hello.txt');
    expect(entries.filter((entry) => entry.isSymbolicLink())).toEqual([]);
  }, 30000);

  // Windows 以外で使う 7za は CP932 のファイル名を復号できず、LZH と RAR も読めない
  describe.runIf(process.platform === 'win32')('Windows の 7z.exe', () => {
    it('zip のファイル名を CP932 と UTF-8 のどちらでも復号する', async () => {
      // 表示.txt は CP932(「表」の 2 バイト目が \ と同じ 0x5C)、設定.txt は UTF-8 フラグ付き
      const entries = await unzipBase64(
        'names.zip',
        'UEsDBBQAAAAAAAAAIVyzsIlkBQAAAAUAAAAIAAAAlVyOpi50eHRjcDkzMlBLAwQUAAAIAAAAACFcgTv4NQQAAAAEAAAACgAAAOioreWumi50eHR1dGY4UEsBAhQAFAAAAAAAAAAhXLOwiWQFAAAABQAAAAgAAAAAAAAAAAAAAIABAAAAAJVcjqYudHh0UEsBAhQDFAAACAAAAAAhXIE7+DUEAAAABAAAAAoAAAAAAAAAAAAAAIABKwAAAOioreWumi50eHRQSwUGAAAAAAIAAgBuAAAAVwAAAAAA',
      );

      expect(entries.map((entry) => entry.name).sort()).toEqual(
        ['表示.txt', '設定.txt'].sort(),
      );
    }, 30000);

    // どちらも無圧縮の hello.txt
    it.each([
      [
        'LZH',
        'hello.lzh',
        'H7YtbGgwLQUAAAAFAAAAAAAhXCAACWhlbGxvLnR4dNI0aGVsbG8A',
      ],
      [
        'RAR5',
        'hello.rar',
        'UmFyIRoHAQDFGjMyAwEAAOn3sX4WAgIFBAUghqYQNgAACWhlbGxvLnR4dGhlbGxvGbI6NQMFAAA=',
      ],
    ])(
      '%s を展開する',
      async (_format, fileName, base64) => {
        const entries = await unzipBase64(fileName, base64);

        expect(entries.map((entry) => entry.name)).toEqual(['hello.txt']);
      },
      30000,
    );
  });
});

describe('removeSymlinks', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => remove(dir)));
  });

  // Windows の symlink 作成は特権が要るためテスト対象から外す
  it.skipIf(process.platform === 'win32')(
    '通常ファイルを残して symlink だけを再帰的に除去する',
    async () => {
      const dir = await mkdtemp(path.join(os.tmpdir(), 'apm-symlink-'));
      tempDirs.push(dir);
      const outside = path.join(dir, 'outside.txt');
      await writeFile(outside, 'secret');
      const extracted = path.join(dir, 'extracted');
      await ensureDir(path.join(extracted, 'sub'));
      await writeFile(path.join(extracted, 'normal.txt'), 'normal');
      await symlink(outside, path.join(extracted, 'link.txt'));
      await symlink(outside, path.join(extracted, 'sub', 'nested-link.txt'));

      await removeSymlinks(extracted);

      expect(await pathExists(path.join(extracted, 'normal.txt'))).toBe(true);
      expect(await pathExists(path.join(extracted, 'link.txt'))).toBe(false);
      expect(
        await pathExists(path.join(extracted, 'sub', 'nested-link.txt')),
      ).toBe(false);
      // リンク先(展開ディレクトリ外)のファイルは消えない
      expect(await pathExists(outside)).toBe(true);
    },
  );
});

describe('isArchive', () => {
  it.each(['a.zip', 'a.lzh', 'a.7z', 'a.rar', 'https://example.com/a.zip'])(
    '%s はアーカイブ',
    (file) => {
      expect(isArchive(file)).toBe(true);
    },
  );

  it.each(['a.auf', 'a.exe', 'a'])('%s はアーカイブではない', (file) => {
    expect(isArchive(file)).toBe(false);
  });
});

describe('unzipOrMove', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => remove(dir)));
  });

  it('アーカイブでないファイルは指定した名前のフォルダへ移す', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'apm-unzip-'));
    tempDirs.push(dir);
    const file = path.join(dir, 'plugin.auf');
    await writeFile(file, 'auf');

    const folder = await unzipOrMove(file, 'author/pkg' as SafeRelativePath);

    expect(folder).toBe(path.join(dir, 'author/pkg'));
    expect(await pathExists(path.join(folder, 'plugin.auf'))).toBe(true);
    expect(await pathExists(file)).toBe(false);
  });

  it('名前を渡さなければ tmp_ + ファイル名のフォルダへ移す', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'apm-unzip-'));
    tempDirs.push(dir);
    const file = path.join(dir, 'script.anm');
    await writeFile(file, 'anm');

    const folder = await unzipOrMove(file);

    expect(folder).toBe(path.join(dir, 'tmp_script.anm'));
    expect(await pathExists(path.join(folder, 'script.anm'))).toBe(true);
  });

  it('フォルダ名がファイルのあるフォルダの外を指していれば拒否する', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'apm-unzip-'));
    tempDirs.push(dir);
    const file = path.join(dir, 'plugin.auf');
    await writeFile(file, 'auf');

    await expect(
      unzipOrMove(file, '../escape' as SafeRelativePath),
    ).rejects.toThrow('An invalid path outside the base folder was specified.');
  });
});
