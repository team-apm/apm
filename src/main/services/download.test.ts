import type { BrowserWindow, DownloadItem } from 'electron';
import { CancelError, download } from 'electron-dl';
import {
  ensureDir,
  mkdtemp,
  pathExists,
  readdir,
  readFile,
  remove,
  utimes,
  writeFile,
} from 'fs-extra';
import { open } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getHash } from '../getHash';
import { downloadFile, removeStalePartFiles } from './download';
import { existsTempFile } from './tempFile';

// データフォルダ外への書き込みを拒む関門の検証。install 側の同型の関門
// (resolveInside / safeRemove)はテストされているのに、ダウンロード側は
// 覆われていなかった。実際のダウンロードは行わず、ローカルパスを渡して
// コピー経路(url が http で始まらない側)だけを通す
const mocks = vi.hoisted(() => ({ userDataDir: { value: '' } }));

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => {
      if (name !== 'userData') throw new Error(`Unexpected getPath: ${name}`);
      return mocks.userDataDir.value;
    },
  },
  BrowserWindow: class {},
}));
vi.mock('electron-dl', () => ({
  download: vi.fn(() => {
    throw new Error('ネットワーク経路はこのテストでは通らないはず');
  }),
  CancelError: class extends Error {},
}));
vi.mock('electron-log/main', () => ({
  default: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const win = {} as BrowserWindow;

describe('downloadFile の関門', () => {
  const tempDirs: string[] = [];
  let srcFile: string;

  const makeTempDir = async (prefix: string) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    // userData を root の内側に作る。脱出先(userData/..)も後片付けの
    // 対象に入れないと、関門が壊れたときに os.tmpdir() 直下へ実ファイルが
    // 残り、次回以降のテストがそれを拾って誤って落ちる
    const root = await makeTempDir('apm-dl-');
    mocks.userDataDir.value = path.join(root, 'userData');
    await ensureDir(mocks.userDataDir.value);
    const srcDir = path.join(root, 'src');
    await ensureDir(srcDir);
    srcFile = path.join(srcDir, 'plugin.auf');
    await writeFile(srcFile, 'contents');
  });

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => remove(dir)));
  });

  it('データフォルダの中へ保存する', async () => {
    const result = await downloadFile(win, srcFile, { subDir: 'package' });

    expect(result).toBe(
      path.join(mocks.userDataDir.value, 'Data', 'package', 'plugin.auf'),
    );
    expect(await readFile(result as string, 'utf8')).toBe('contents');
  });

  it('subDir でデータフォルダの外へ出る指定を拒む', async () => {
    const outside = path.join(mocks.userDataDir.value, '..', 'escaped');

    await expect(
      downloadFile(win, srcFile, { subDir: path.join('..', '..', 'escaped') }),
    ).rejects.toThrow(/outside the data folder/);
    expect(await pathExists(path.join(outside, 'plugin.auf'))).toBe(false);
  });

  it('ファイル名にエンコードされたパス区切りがあれば拒む', async () => {
    // 将来どこかで decode されるとパス区切りに化ける値
    for (const name of ['a%2fb.auf', 'a%5cb.auf', 'a%2Fb.auf']) {
      const src = path.join(path.dirname(srcFile), name);
      await writeFile(src, 'x');
      await expect(
        downloadFile(win, src, { subDir: 'package' }),
      ).rejects.toThrow(/encoded path separator/);
    }
  });

  it('アーカイブ拡張子は archive サブディレクトリへ分ける', async () => {
    const zip = path.join(path.dirname(srcFile), 'a.zip');
    await writeFile(zip, 'x');

    expect(await downloadFile(win, zip, { subDir: 'package' })).toBe(
      path.join(mocks.userDataDir.value, 'Data', 'package', 'archive', 'a.zip'),
    );
  });

  it('keyText を渡すとハッシュを前置した名前になる', async () => {
    const result = await downloadFile(win, srcFile, {
      subDir: 'package',
      keyText: 'https://example.com/list.json',
    });

    expect(path.basename(result as string)).toBe(
      `${getHash('https://example.com/list.json')}_plugin.auf`,
    );
  });

  it('loadCache は既存ファイルがあればコピーせずそのパスを返す', async () => {
    const first = (await downloadFile(win, srcFile, {
      subDir: 'package',
    })) as string;
    await writeFile(first, 'cached');

    const second = await downloadFile(win, srcFile, {
      subDir: 'package',
      loadCache: true,
    });

    expect(second).toBe(first);
    // 中身を見ずに返す(整合性の検証は呼び出し側の責務)
    expect(await readFile(first, 'utf8')).toBe('cached');
  });
});

describe('downloadFile のネットワーク経路', () => {
  const tempDirs: string[] = [];
  let active = 0;
  let maxActive = 0;

  // Chromium と同じく、保存先のフォルダを作ってから中身を書く
  const fakeDownload = (body: (url: string) => string) =>
    vi.mocked(download).mockImplementation(async (_win, url, opt) => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 20));
      await ensureDir(opt!.directory!);
      await writeFile(path.join(opt!.directory!, opt!.filename!), body(url));
      active--;
      return {} as DownloadItem;
    });

  beforeEach(async () => {
    vi.clearAllMocks();
    active = 0;
    maxActive = 0;
    const root = await mkdtemp(path.join(os.tmpdir(), 'apm-dl-net-'));
    tempDirs.push(root);
    mocks.userDataDir.value = path.join(root, 'userData');
  });

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => remove(dir)));
  });

  it('落とした中身を保存先に置き、そのパスを返す', async () => {
    fakeDownload((url) => `body of ${url}`);

    const result = await downloadFile(win, 'https://example.com/list.json', {
      subDir: 'package',
    });

    expect(result).toBe(
      path.join(mocks.userDataDir.value, 'Data', 'package', 'list.json'),
    );
    expect(await readFile(result, 'utf8')).toBe(
      'body of https://example.com/list.json',
    );
  });

  it('受信が 30 秒止まると中断し、ETIMEDOUT で失敗する', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      vi.mocked(download).mockImplementation(
        (_win, _url, opt) =>
          new Promise((_resolve, reject) => {
            const cancel = () => reject(new CancelError());
            void opt!.onStarted!({ cancel } as unknown as DownloadItem);
          }),
      );

      const result = expect(
        downloadFile(win, 'https://example.com/list.json'),
      ).rejects.toMatchObject({ code: 'ETIMEDOUT' });
      await vi.advanceTimersByTimeAsync(30_000);
      await result;
    } finally {
      vi.useRealTimers();
    }
  });

  it('同じ保存先への並行ダウンロードは、どれも完全なファイルを返し、ほかのファイルを残さない', async () => {
    fakeDownload(() => 'x'.repeat(1000));
    const url = 'https://example.com/list.json';

    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        downloadFile(win, url, { subDir: 'package' }),
      ),
    );

    expect(new Set(results).size).toBe(1);
    expect(await readFile(results[0], 'utf8')).toBe('x'.repeat(1000));
    expect(await readdir(path.dirname(results[0]))).toEqual(['list.json']);
  });

  it('保存先をほかの処理が少しのあいだ開いていても、新しい中身に置き換える', async () => {
    const url = 'https://example.com/list.json';
    fakeDownload(() => 'old');
    const dest = await downloadFile(win, url, { subDir: 'package' });
    fakeDownload(() => 'new');

    const reader = await open(dest, 'r');
    const closed = new Promise((r) => setTimeout(r, 200)).then(() =>
      reader.close(),
    );
    try {
      const result = await downloadFile(win, url, { subDir: 'package' });

      expect(await readFile(result, 'utf8')).toBe('new');
    } finally {
      await closed;
    }
    expect(await readdir(path.dirname(dest))).toEqual(['list.json']);
  });

  it.runIf(process.platform === 'win32')(
    '保存先をほかの処理が開いたままなら、失敗を返し、保存先とほかのファイルを変えない',
    async () => {
      const url = 'https://example.com/list.json';
      fakeDownload(() => 'old');
      const dest = await downloadFile(win, url, { subDir: 'package' });
      fakeDownload(() => 'new');

      const reader = await open(dest, 'r');
      try {
        await expect(
          downloadFile(win, url, { subDir: 'package' }),
        ).rejects.toMatchObject({ code: 'EPERM' });
      } finally {
        await reader.close();
      }
      expect(await readFile(dest, 'utf8')).toBe('old');
      expect(await readdir(path.dirname(dest))).toEqual(['list.json']);
    },
  );

  it('失敗したダウンロードは保存先にファイルを残さない', async () => {
    // Chromium は中断しても書きかけを残すので、書いてから失敗させる
    vi.mocked(download).mockImplementation(async (_win, _url, opt) => {
      await ensureDir(opt!.directory!);
      await writeFile(path.join(opt!.directory!, opt!.filename!), 'partial');
      throw new Error('interrupted');
    });

    await expect(
      downloadFile(win, 'https://example.com/list.json', { subDir: 'package' }),
    ).rejects.toThrow('interrupted');
    expect(
      await readdir(path.join(mocks.userDataDir.value, 'Data', 'package')),
    ).toEqual([]);
  });

  it('別のファイルのダウンロードは並行して進む', async () => {
    fakeDownload(() => 'x');

    await Promise.all([
      downloadFile(win, 'https://example.com/a.json'),
      downloadFile(win, 'https://example.com/b.json'),
    ]);

    expect(maxActive).toBe(2);
  });
});

describe('removeStalePartFiles', () => {
  const tempDirs: string[] = [];
  const uuid = '0123abcd-4567-89ef-0123-456789abcdef';

  beforeEach(async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'apm-part-'));
    tempDirs.push(root);
    mocks.userDataDir.value = path.join(root, 'userData');
  });

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => remove(dir)));
  });

  const put = async (relative: string, mtime: Date) => {
    const file = path.join(mocks.userDataDir.value, 'Data', relative);
    await ensureDir(path.dirname(file));
    await writeFile(file, 'x');
    await utimes(file, mtime, mtime);
  };
  const exists = (relative: string) =>
    pathExists(path.join(mocks.userDataDir.value, 'Data', relative));

  it('起動より前に作られた、ダウンロードの書きかけだけを消す', async () => {
    const startedAt = new Date('2026-12-20T00:00:00Z');
    const before = new Date('2026-12-19T00:00:00Z');
    const after = new Date('2026-12-20T00:00:01Z');
    await put(`package/archive/a.zip.${uuid}.part`, before);
    await put(`list.json.${uuid}.part`, after);
    await put('package/note.part', before);
    await put('package/archive/a.zip', before);

    await removeStalePartFiles(startedAt.getTime());

    expect(await exists(`package/archive/a.zip.${uuid}.part`)).toBe(false);
    expect(await exists(`list.json.${uuid}.part`)).toBe(true);
    expect(await exists('package/note.part')).toBe(true);
    expect(await exists('package/archive/a.zip')).toBe(true);
  });

  it('Data フォルダがまだ無くても失敗しない', async () => {
    await expect(removeStalePartFiles(Date.now())).resolves.toBeUndefined();
  });
});

describe('existsTempFile の関門', () => {
  const tempDirs: string[] = [];

  beforeEach(async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'apm-tmpf-'));
    tempDirs.push(root);
    mocks.userDataDir.value = path.join(root, 'userData');
    await ensureDir(mocks.userDataDir.value);
  });

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => remove(dir)));
  });

  it('データフォルダの中のパスを解決する', () => {
    expect(existsTempFile(path.join('package', 'list.json')).path).toBe(
      path.join(mocks.userDataDir.value, 'Data', 'package', 'list.json'),
    );
  });

  it('データフォルダの外へ出るパスを拒む', () => {
    expect(() => existsTempFile(path.join('..', '..', 'passwd'))).toThrow(
      /invalid path/i,
    );
  });
});
