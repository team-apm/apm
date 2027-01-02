import { execFileSync } from 'node:child_process';
import * as os from 'node:os';
import path from 'node:path';
import { path7za } from '7zip-bin';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import {
  chmod,
  ensureDir,
  mkdtemp,
  move,
  outputFile,
  pathExists,
  readdir,
  readFile,
  readJson,
  remove,
  utimes,
  writeFile,
  writeJson,
} from 'fs-extra';
import { fromData } from 'ssri';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { states } from '../../shared/packageDisplay';
import type { PackageId } from '../../shared/packageId';
import { packagesRouter } from '../api/packages';
import { t } from '../api/trpc';
import Config from '../Config';
import { getHash } from '../getHash';
import { openInstallation, type Installation } from '../installation';
import Ledger from '../Ledger';
import {
  installPackageArchive,
  installPackageFlow,
  openPackageFolder,
} from './packageInstall';
import {
  convertPackageIds,
  copyLocalPackagesData,
  getIdDict,
  getLedgerInstalledIds,
  getPackages,
  getPackagesDataUrl,
  resolveInstallationStatus,
} from './packageList';
import { buildShareString } from './packageShare';
import { uninstallPackageFiles } from './packageUninstall';
import { installScriptArchive } from './scriptInstall';

// electron 依存はすべて main プロセスの実体を持たないため差し替える。
// userData を一時ディレクトリへ向けることで tempFile.ts は実物のまま使う
const mocks = vi.hoisted(() => ({
  userDataDir: { value: '' },
  showMessageBox: vi.fn(async () => ({ response: 0 })),
  openPath: vi.fn(),
  trashItem: vi.fn(),
  otherDrive: { value: '' },
  downloadFile: vi.fn(),
  openBrowser: vi.fn(),
  getConvertDataUrl: vi.fn(async () => 'https://example.com/convert.json'),
  getScriptsDataUrl: vi.fn(async (): Promise<string[]> => []),
  getInfo: vi.fn(),
  updateInfo: vi.fn(),
  getCoreDataUrl: vi.fn(),
}));

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => {
      if (name !== 'userData') throw new Error(`Unexpected getPath: ${name}`);
      return mocks.userDataDir.value;
    },
    getVersion: () => '9.9.9',
  },
  dialog: { showMessageBox: mocks.showMessageBox },
  shell: { openPath: mocks.openPath, trashItem: mocks.trashItem },
  BrowserWindow: class {
    static fromWebContents = () => ({});
  },
}));
// 別のドライブにつながるフォルダは、テストでは作れない
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>();
  const statSync = (file: string) => {
    const stats = fs.statSync(file);
    if (
      file === mocks.otherDrive.value ||
      path.dirname(file) === mocks.otherDrive.value
    )
      stats.dev += 1;
    return stats;
  };
  return { ...fs, statSync };
});
vi.mock('electron-log/main', () => ({
  default: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('./download', () => ({ downloadFile: mocks.downloadFile }));
vi.mock('./browser', () => ({ openBrowser: mocks.openBrowser }));
vi.mock('./modList', () => ({
  getConvertDataUrl: mocks.getConvertDataUrl,
  getScriptsDataUrl: mocks.getScriptsDataUrl,
  getInfo: mocks.getInfo,
  updateInfo: mocks.updateInfo,
  getCoreDataUrl: mocks.getCoreDataUrl,
}));

const win = {} as BrowserWindow;

/**
 * パッケージ系サービス(packageList / packageInstall / packageUninstall /
 * scriptInstall / packageShare)を横断する特性化テスト。
 * Phase 5(設計しなおし)のリネーム・分割に先立ち固定した旧 packages.ts の
 * 挙動を、分割後もそのまま保証する。
 * ネットワーク(download / browser)と list.json(modList)だけを偽物にし、
 * 一時ファイルのキャッシュ・apm.json・実ファイル操作は実物を使う。
 */
describe('packages service', () => {
  const tempDirs: string[] = [];
  let config: Config;
  let installationPath: string;
  let ctx: { win: BrowserWindow; config: Config };
  let inst: Installation;

  const makeTempDir = async (prefix: string): Promise<string> => {
    const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  };

  /**
   * Writes a cached repository file the way tempFile.ts resolves it.
   * @param {string} repoUrl - The repository URL used as the cache key.
   * @param {object} json - The JSON content to cache.
   * @returns {Promise<string>} The path of the cached file.
   */
  const writeCachedRepo = async (repoUrl: string, json: object) => {
    const file = path.join(
      mocks.userDataDir.value,
      'Data/package',
      `${getHash(repoUrl)}_${path.basename(repoUrl)}`,
    );
    await ensureDir(path.dirname(file));
    await writeJson(file, json);
    return file;
  };

  /**
   * Writes the cached id-conversion dictionary (empty by default).
   * @param {object} [dict] - The dictionary content.
   */
  const writeConvertDict = async (dict: object = {}) => {
    await writeCachedRepo('https://example.com/convert.json', dict);
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    mocks.userDataDir.value = await makeTempDir('apm-userdata-');
    installationPath = await makeTempDir('apm-inst-');
    config = new Config({ cwd: await makeTempDir('apm-config-') });
    ctx = { win, config };
    inst = openInstallation(installationPath);
    await ensureDir(path.join(mocks.userDataDir.value, 'Data/package'));
    await writeConvertDict();
  });

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => remove(dir)));
  });

  describe('getPackagesDataUrl', () => {
    it('設定の取得先に、installationPath 直下の存在するローカル一覧だけを足す', async () => {
      config.dataUrl.setPackages(['https://example.com/packages.json']);
      await writeJson(path.join(installationPath, 'packages.json'), {});

      expect(getPackagesDataUrl(config, inst)).toEqual([
        'https://example.com/packages.json',
        path.join(installationPath, 'packages.json'),
      ]);
    });

    it('installationPath が空文字列なら設定の取得先のみを返す', () => {
      config.dataUrl.setPackages(['https://example.com/packages.json']);
      expect(getPackagesDataUrl(config, openInstallation(''))).toEqual([
        'https://example.com/packages.json',
      ]);
    });
  });

  describe('getPackages', () => {
    it('キャッシュ済みの一覧を読み、変換辞書で ID を差し替える', async () => {
      const repo = 'https://example.com/packages.json';
      config.dataUrl.setPackages([repo]);
      await writeCachedRepo(repo, {
        version: 3,
        packages: [
          {
            id: 'old/id',
            name: 'テスト',
            files: [{ filename: 'plugins/test.auf' }],
          },
        ],
      });
      await writeConvertDict({ 'old/id': 'new/id' });

      const packages = await getPackages(ctx, inst);

      expect(packages).toHaveLength(1);
      expect(packages[0].id).toBe('new/id');
      expect(packages[0].type).toEqual(['filter']);
    });

    it('変換辞書の変換先が文字列でない項目は使わず、パッケージは旧 ID のまま一覧に出る', async () => {
      const repo = 'https://example.com/packages.json';
      config.dataUrl.setPackages([repo]);
      await writeCachedRepo(repo, {
        version: 3,
        packages: [
          {
            id: 'oldid',
            name: 'テスト',
            files: [{ filename: 'plugins/test.auf' }],
          },
        ],
      });
      await writeConvertDict({ oldid: 123 });

      const packages = await getPackages(ctx, inst);

      expect(packages.map((p) => p.id)).toEqual(['oldid']);
    });

    it('不正なエントリを含む packages.json を読むと、そのエントリは一覧に出ない', async () => {
      const repo = 'https://example.com/packages.json';
      config.dataUrl.setPackages([repo]);
      await writeCachedRepo(repo, {
        version: 3,
        packages: [
          {
            id: 'author/escape',
            name: '外へ出る',
            files: [{ filename: '../evil.auf' }],
          },
          {
            id: 'author/valid',
            name: '正常',
            files: [{ filename: 'plugins/valid.auf' }],
          },
        ],
      });

      const packages = await getPackages(ctx, inst);

      expect(packages.map((p) => p.id)).toEqual(['author/valid']);
      expect(mocks.showMessageBox).not.toHaveBeenCalled();
    });

    it('壊れた一覧はダイアログを出してスキップする', async () => {
      const repo = 'https://example.com/broken.json';
      config.dataUrl.setPackages([repo]);
      const file = path.join(
        mocks.userDataDir.value,
        'Data/package',
        `${getHash(repo)}_broken.json`,
      );
      await writeFile(file, 'not a json');

      const packages = await getPackages(ctx, inst);

      expect(packages).toEqual([]);
      expect(mocks.showMessageBox).toHaveBeenCalledOnce();
    });

    it('同じ壊れた一覧のダイアログは 1 回だけ出し、ファイルが変われば再び出す', async () => {
      const repo = 'https://example.com/broken.json';
      config.dataUrl.setPackages([repo]);
      const file = path.join(
        mocks.userDataDir.value,
        'Data/package',
        `${getHash(repo)}_broken.json`,
      );
      await writeFile(file, 'not a json');

      await getPackages(ctx, inst);
      await getPackages(ctx, inst);
      expect(mocks.showMessageBox).toHaveBeenCalledOnce();

      await utimes(file, new Date(), new Date(Date.now() + 60_000));
      await getPackages(ctx, inst);
      expect(mocks.showMessageBox).toHaveBeenCalledTimes(2);
    });

    it('インストール先の packages.json と editorPackages.json は、書き換えても次に取り込むまで前の内容で一覧に出る', async () => {
      mocks.downloadFile.mockImplementation(async (_win, file: string) =>
        writeCachedRepo(file, await readJson(file)),
      );
      const repo = (id: string) => ({
        version: 3,
        packages: [{ id, name: id, files: [] }],
      });
      await writeJson(inst.localRepoPath, repo('test/local'));
      await writeJson(inst.editorRepoPath, repo('test/editor'));
      await copyLocalPackagesData(ctx, inst, { loadCache: false });
      await writeJson(inst.localRepoPath, repo('test/edited'));

      expect((await getPackages(ctx, inst)).map((p) => p.id)).toEqual([
        'test/local',
        'test/editor',
      ]);
      mocks.downloadFile.mockReset();
    });

    it('キャッシュが無い取得先は黙ってスキップする', async () => {
      config.dataUrl.setPackages(['https://example.com/nocache.json']);
      expect(await getPackages(ctx, inst)).toEqual([]);
      expect(mocks.showMessageBox).not.toHaveBeenCalled();
    });
  });

  describe('getIdDict', () => {
    it('変換辞書を取得できなければ null を返す', async () => {
      mocks.downloadFile.mockRejectedValueOnce(new Error('offline'));

      expect(await getIdDict(ctx, true)).toBeNull();
    });

    it('取得した変換辞書が壊れていれば throw する', async () => {
      const file = path.join(mocks.userDataDir.value, 'broken-convert.json');
      await writeFile(file, 'not a json');
      mocks.downloadFile.mockResolvedValueOnce(file);

      await expect(getIdDict(ctx, true)).rejects.toThrow();
    });
  });

  describe('resolveInstallationStatus', () => {
    const repo = 'https://example.com/packages.json';
    const packageInfo = {
      id: 'author/plugin',
      name: 'プラグイン',
      files: [{ filename: 'plugins/test.auf' }],
    };

    beforeEach(async () => {
      config.dataUrl.setPackages([repo]);
      await writeCachedRepo(repo, { version: 3, packages: [packageInfo] });
    });

    it('apm.json に記録済みでファイルもあるパッケージはインストール済みになる', async () => {
      await ensureDir(path.join(installationPath, 'plugins'));
      await writeFile(path.join(installationPath, 'plugins/test.auf'), 'x');
      const ledger = await Ledger.load(installationPath);
      await ledger.addPackage('author/plugin' as PackageId, '1.0');

      const { packages, manuallyInstalledFiles } =
        await resolveInstallationStatus(ctx, inst);

      expect(packages[0].installationStatus).toBe(states.installed);
      expect(packages[0].version).toBe('1.0');
      expect(manuallyInstalledFiles).toEqual([]);
    });

    it('未記録でファイルだけあるパッケージは手動インストール済みになる', async () => {
      await ensureDir(path.join(installationPath, 'plugins'));
      await writeFile(path.join(installationPath, 'plugins/test.auf'), 'x');

      const { packages } = await resolveInstallationStatus(ctx, inst);

      expect(packages[0].installationStatus).toBe(states.manuallyInstalled);
    });

    it('どのパッケージにも属さないプラグインファイルは手動導入ファイル一覧に載る', async () => {
      await ensureDir(path.join(installationPath, 'plugins'));
      await writeFile(path.join(installationPath, 'plugins/unknown.auf'), 'x');

      const { packages, manuallyInstalledFiles } =
        await resolveInstallationStatus(ctx, inst);

      expect(manuallyInstalledFiles).toEqual(['plugins/unknown.auf']);
      expect(packages[0].installationStatus).toBe(states.notInstalled);
    });
  });

  describe('一覧の再取得', () => {
    const main = 'https://example.com/data/';
    const publicUrls = [`${main}a.json`, `${main}b.json`];
    const extraUrls = [
      'https://extra.example/bad.json',
      'https://extra.example/good.json',
    ];
    const modified = '2026-01-02T00:00:00.000Z';
    const caller = () =>
      t.createCallerFactory(packagesRouter)({
        event: { sender: {} } as IpcMainInvokeEvent,
        config,
      });

    const failDownloads = (failing: string[], code?: string) => {
      mocks.downloadFile.mockImplementation(async (_win, url: string) => {
        if (failing.includes(url))
          throw Object.assign(new Error(`Failed: ${url}`), { code });
        const id = `test/${path.basename(url, '.json')}`;
        return await writeCachedRepo(url, {
          version: 3,
          packages: [{ id, name: id, files: [] }],
        });
      });
    };

    beforeEach(async () => {
      config.dataUrl.setMain(main);
      config.dataUrl.setPackages([...publicUrls, ...extraUrls]);
      mocks.getInfo.mockResolvedValue({
        packages: [
          { path: 'a.json', modified },
          { path: 'b.json', modified },
        ],
      });
      await writeJson(path.join(installationPath, 'packages.json'), {});
    });

    afterEach(() => {
      mocks.downloadFile.mockReset();
      mocks.getInfo.mockReset();
    });

    it('途中の取得先を取得できなくても、残りの取得先とインストール先の packages.json を一覧に出す', async () => {
      failDownloads([publicUrls[0], extraUrls[0]]);

      await caller().refreshList(installationPath);

      expect((await getPackages(ctx, inst)).map((p) => p.id)).toEqual([
        'test/b',
        'test/good',
        'test/packages',
      ]);
    });

    it('取得できなかった取得先をダイアログに出す(公開データはファイルごとではなくデータ取得先を 1 回だけ出す)', async () => {
      failDownloads([...publicUrls, extraUrls[0]]);

      await caller().refreshList(installationPath);

      expect(mocks.showMessageBox).toHaveBeenCalledOnce();
      expect(mocks.showMessageBox).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          message: `次の取得先からデータを取得できませんでした。\n・${main}\n・${extraUrls[0]}`,
        }),
      );
    });

    it('公開データに接続できなければ残りの公開データは試さず、同じホストの追加データ取得先は取得する', async () => {
      const sameHostUrl = 'https://example.com/extra.json';
      config.dataUrl.setPackages([...publicUrls, sameHostUrl]);
      failDownloads([publicUrls[0]], 'ETIMEDOUT');

      await caller().refreshList(installationPath);

      expect(mocks.downloadFile.mock.calls.map(([, url]) => url)).toEqual([
        publicUrls[0],
        sameHostUrl,
        path.join(installationPath, 'packages.json'),
      ]);
      expect(config.modDate.hasPackages()).toBe(false);
    });

    it('起動処理が終わる前でインストール先が空でも、データを取得する', async () => {
      failDownloads([]);

      await expect(caller().refreshList('')).resolves.toBe(true);

      expect(mocks.downloadFile.mock.calls.map(([, url]) => url)).toEqual([
        ...publicUrls,
        ...extraUrls,
      ]);
    });

    it('すべて取得できれば更新日時を記録し、ダイアログを出さない', async () => {
      failDownloads([]);

      await caller().refreshList(installationPath);

      expect(config.modDate.getPackages()).toBe(Date.parse(modified));
      expect(config.checkDate.hasPackages()).toBe(true);
      expect(mocks.showMessageBox).not.toHaveBeenCalled();
    });

    it('公開データを取得できなければ、次の起動で取り直すように更新日時を記録しない', async () => {
      failDownloads([publicUrls[1]]);

      await caller().refreshList(installationPath);

      expect(config.modDate.hasPackages()).toBe(false);
      expect(config.checkDate.hasPackages()).toBe(false);
    });

    it('取得できないのが追加データ取得先だけなら、起動のたびに全件を取り直さないように更新日時を記録する', async () => {
      failDownloads([extraUrls[0]]);

      await caller().refreshList(installationPath);

      expect(config.modDate.getPackages()).toBe(Date.parse(modified));
      expect(config.checkDate.hasPackages()).toBe(true);
    });
  });

  describe('手動インストールの採認', () => {
    const repo = 'https://example.com/packages.json';
    const caller = () =>
      t.createCallerFactory(packagesRouter)({
        event: { sender: {} } as IpcMainInvokeEvent,
        config,
      });
    const apmJsonPath = () => path.join(installationPath, 'apm.json');

    beforeEach(async () => {
      config.dataUrl.setPackages([repo]);
      await writeCachedRepo(repo, {
        version: 3,
        packages: [
          {
            id: 'author/plugin',
            name: 'プラグイン',
            files: [{ filename: 'plugins/test.auf' }],
            releases: [
              {
                version: '1.0',
                integrity: {
                  file: [
                    {
                      target: 'plugins/test.auf',
                      hash: fromData('x').toString(),
                    },
                  ],
                },
              },
            ],
          },
        ],
      });
      await ensureDir(path.join(installationPath, 'plugins'));
      await writeFile(path.join(installationPath, 'plugins/test.auf'), 'x');
    });

    it('表示用の query は apm.json に書かず、手動インストール済みとして返す', async () => {
      const { packages } =
        await caller().getPackagesWithStatus(installationPath);

      expect(packages[0].installationStatus).toBe(states.manuallyInstalled);
      expect(await pathExists(apmJsonPath())).toBe(false);
    });

    it('一覧の再取得のあとで integrity が一致したものを apm.json に記録する', async () => {
      mocks.getInfo.mockResolvedValueOnce({
        packages: [{ path: 'p.json', modified: '2026-01-01' }],
      });

      await caller().refreshList(installationPath);

      expect((await readJson(apmJsonPath())).packages).toEqual({
        'author/plugin': { id: 'author/plugin', version: '1.0' },
      });
      const { packages } =
        await caller().getPackagesWithStatus(installationPath);
      expect(packages[0].installationStatus).toBe(states.installed);
    });

    it('一覧の再取得のあとの採認に失敗しても、再取得は成功する', async () => {
      mocks.getInfo.mockResolvedValueOnce({
        packages: [{ path: 'p.json', modified: '2026-01-01' }],
      });
      // apm.json の位置にディレクトリを置き、保存の rename を失敗させる
      await ensureDir(apmJsonPath());

      await expect(caller().refreshList(installationPath)).resolves.toBe(true);
    });

    it('apm.json に packages キーが無ければ、記録が空のときと同じ結果を返す', async () => {
      await writeJson(apmJsonPath(), { dataVersion: '3', core: {} });

      const { packages } =
        await caller().getPackagesWithStatus(installationPath);

      expect(packages[0].installationStatus).toBe(states.manuallyInstalled);
    });

    it('採認の途中で例外が起きても、それまでに採認した分は書く', async () => {
      mocks.getInfo.mockResolvedValueOnce({
        packages: [{ path: 'p.json', modified: '2026-01-01' }],
      });
      await writeCachedRepo(repo, {
        version: 3,
        packages: [
          {
            id: 'author/plugin',
            name: 'プラグイン',
            files: [{ filename: 'plugins/test.auf' }],
            releases: [
              {
                version: '1.0',
                integrity: {
                  file: [
                    {
                      target: 'plugins/test.auf',
                      hash: fromData('x').toString(),
                    },
                  ],
                },
              },
            ],
          },
          {
            id: 'author/broken',
            name: '壊れた版情報',
            files: [{ filename: 'plugins/broken.auf' }],
            releases: [{ version: '1.0' }],
          },
        ],
      });
      await writeFile(path.join(installationPath, 'plugins/broken.auf'), 'y');

      await caller().refreshList(installationPath);

      expect((await readJson(apmJsonPath())).packages).toEqual({
        'author/plugin': { id: 'author/plugin', version: '1.0' },
      });
    });
  });

  describe('convertPackageIds', () => {
    const apmJsonPath = () => path.join(installationPath, 'apm.json');

    /**
     * Makes the dictionary download wait until the returned function is called.
     * @param {unknown} dict - The dictionary to serve.
     * @returns {Promise<() => void>} Releases the pending download.
     */
    const holdDictDownload = async (dict: unknown) => {
      const file = path.join(mocks.userDataDir.value, 'held-convert.json');
      await writeJson(file, dict);
      let release!: () => void;
      const released = new Promise<void>((resolve) => (release = resolve));
      mocks.downloadFile.mockImplementationOnce(async () => {
        await released;
        return file;
      });
      return release;
    };

    it('旧 ID の記録を新 ID へ写し、convertMod を書く', async () => {
      await writeJson(apmJsonPath(), {
        dataVersion: '3',
        core: {},
        packages: { old: { id: 'old', version: '1.0' } },
      });
      const release = await holdDictDownload({ old: 'author/new' });
      release();

      await convertPackageIds(ctx, inst, 123);

      expect(await readJson(apmJsonPath())).toEqual({
        dataVersion: '3',
        core: {},
        packages: { 'author/new': { id: 'author/new', version: '1.0' } },
        convertMod: 123,
      });
    });

    it('辞書の取得を待つ間の addPackage はすぐディスクに書かれ、変換の後も残る', async () => {
      await writeJson(apmJsonPath(), {
        dataVersion: '3',
        core: {},
        packages: { old: { id: 'old', version: '1.0' } },
      });
      const release = await holdDictDownload({ old: 'author/new' });

      const converting = convertPackageIds(ctx, inst, 123);
      await vi.waitFor(() => expect(mocks.downloadFile).toHaveBeenCalled());
      const ledger = await Ledger.load(installationPath);
      await ledger.addPackage('author/installed' as PackageId, '2.0');
      expect(Object.keys((await readJson(apmJsonPath())).packages)).toEqual([
        'old',
        'author/installed',
      ]);

      release();
      await converting;

      expect((await readJson(apmJsonPath())).packages).toEqual({
        'author/new': { id: 'author/new', version: '1.0' },
        'author/installed': { id: 'author/installed', version: '2.0' },
      });
    });

    it('変換先が壊れた項目は使わず、その記録は旧 ID のまま残し、ほかの項目は変換する', async () => {
      await writeJson(apmJsonPath(), {
        dataVersion: '3',
        core: {},
        packages: {
          broken: { id: 'broken', version: '1.0' },
          unsafe: { id: 'unsafe', version: '1.0' },
          old: { id: 'old', version: '2.0' },
        },
      });
      const release = await holdDictDownload({
        broken: null,
        unsafe: '../escape',
        old: 'author/new',
      });
      release();

      await convertPackageIds(ctx, inst, 123);

      expect((await readJson(apmJsonPath())).packages).toEqual({
        broken: { id: 'broken', version: '1.0' },
        unsafe: { id: 'unsafe', version: '1.0' },
        'author/new': { id: 'author/new', version: '2.0' },
      });
    });

    it('変換辞書がオブジェクトでなければ、記録は旧 ID のまま残す', async () => {
      const before = {
        dataVersion: '3',
        core: {},
        packages: { old: { id: 'old', version: '1.0' } },
      };
      await writeJson(apmJsonPath(), before);
      const release = await holdDictDownload(['author/new']);
      release();

      await convertPackageIds(ctx, inst, 123);
      expect((await readJson(apmJsonPath())).packages).toEqual(before.packages);
    });

    it('変換辞書を取得できなければ convertMod を書かず、旧 ID もそのまま残す', async () => {
      const before = {
        dataVersion: '3',
        core: {},
        packages: { old: { id: 'old', version: '1.0' } },
      };
      await writeJson(apmJsonPath(), before);
      mocks.downloadFile.mockRejectedValueOnce(new Error('offline'));

      await convertPackageIds(ctx, inst, 123);

      expect(await readJson(apmJsonPath())).toEqual(before);
    });

    it('apm.json に packages キーが無ければ、空の packages と convertMod を書く', async () => {
      await writeJson(apmJsonPath(), { dataVersion: '3', core: {} });
      const release = await holdDictDownload({});
      release();

      await convertPackageIds(ctx, inst, 123);

      expect(await readJson(apmJsonPath())).toEqual({
        dataVersion: '3',
        core: {},
        packages: {},
        convertMod: 123,
      });
    });
  });

  describe('installPackageArchive', () => {
    const makeArchive = async (filename: string) => {
      // 圧縮形式でない拡張子は展開せず、フォルダを掘って移動する経路になる
      const dir = path.join(mocks.userDataDir.value, 'Data/package');
      const file = path.join(dir, filename);
      await writeFile(file, 'plugin binary');
      return file;
    };

    it('非アーカイブのファイルを配置して apm.json に記録する', async () => {
      const archivePath = await makeArchive('test.auf');
      const packageState = {
        id: 'author/plugin',
        info: {
          name: 'プラグイン',
          latestVersion: '1.2',
          files: [{ filename: 'test.auf' }],
        },
      } as unknown as Parameters<typeof installPackageArchive>[3];

      const result = await installPackageArchive(
        win,
        inst,
        archivePath,
        packageState,
      );

      expect(result).toBe(true);
      expect(await pathExists(path.join(installationPath, 'test.auf'))).toBe(
        true,
      );
      expect(
        (await readJson(path.join(installationPath, 'apm.json'))).packages[
          'author/plugin'
        ].version,
      ).toBe('1.2');
    });

    it('isContinuous のパッケージはインストール日をバージョンとして記録する', async () => {
      const archivePath = await makeArchive('test2.auf');
      const packageState = {
        id: 'author/continuous',
        info: {
          name: '継続',
          latestVersion: 'continuous',
          isContinuous: true,
          files: [{ filename: 'test2.auf' }],
        },
      } as unknown as Parameters<typeof installPackageArchive>[3];

      await installPackageArchive(win, inst, archivePath, packageState);

      const { version } = (
        await readJson(path.join(installationPath, 'apm.json'))
      ).packages['author/continuous'];
      expect(version).toMatch(/^\d{4}\/\d{2}\/\d{2}$/);
    });

    it('必要なファイルが配置できなければ false を返し apm.json に記録しない', async () => {
      const archivePath = await makeArchive('test3.auf');
      const packageState = {
        id: 'author/missing',
        info: {
          name: '欠損',
          latestVersion: '1.0',
          files: [{ filename: 'not-in-archive.auf' }],
        },
      } as unknown as Parameters<typeof installPackageArchive>[3];

      const result = await installPackageArchive(
        win,
        inst,
        archivePath,
        packageState,
      );

      expect(result).toBe(false);
      const ledger = await Ledger.load(installationPath);
      expect(await ledger.hasPackage('author/missing')).toBe(false);
    });

    describe('前のバージョンのファイル(isObsolete)', () => {
      const update = async () =>
        installPackageArchive(win, inst, await makeArchive('new.auf'), {
          id: 'a/b',
          info: {
            name: 'x',
            latestVersion: '2.0',
            files: [
              { filename: 'new.auf' },
              { filename: 'old.auf', isObsolete: true },
            ],
          },
        } as unknown as Parameters<typeof installPackageArchive>[3]);

      beforeEach(() =>
        writeFile(path.join(installationPath, 'old.auf'), 'old'),
      );

      it('ごみ箱へ移す', async () => {
        const trash = await makeTempDir('apm-trash-');
        mocks.trashItem.mockImplementation((file: string) =>
          move(file, path.join(trash, path.basename(file))),
        );

        expect(await update()).toBe(true);

        expect(await readdir(trash)).toEqual(['old.auf']);
        expect(mocks.showMessageBox).not.toHaveBeenCalled();
      });

      it('ごみ箱を使えない場所では確認し、同意すれば完全に削除する', async () => {
        mocks.trashItem.mockRejectedValue(new Error('no trash'));
        mocks.showMessageBox.mockResolvedValueOnce({ response: 1 });

        expect(await update()).toBe(true);

        expect((await readdir(installationPath)).sort()).toEqual([
          'apm.json',
          'new.auf',
        ]);
      });

      describe('ごみ箱を使えない場所で断ると、更新を中止する', () => {
        const obsoletes = ['a.auf', 'other/b.auf', 'old.auf'];
        const before = async () => ({
          files: (await readdir(installationPath)).sort(),
          other: await readdir(path.join(installationPath, 'other')),
          ledger: await readFile(
            path.join(installationPath, 'apm.json'),
            'utf8',
          ),
          current: await readFile(
            path.join(installationPath, 'plugin.auf'),
            'utf8',
          ),
        });

        beforeEach(async () => {
          for (const file of ['a.auf', 'other/b.auf', 'plugin.auf'])
            await outputFile(path.join(installationPath, file), 'v1');
          const ledger = await Ledger.load(installationPath);
          await ledger.addPackage('a/b' as PackageId, '1.0');
        });

        afterEach(() => {
          mocks.otherDrive.value = '';
        });

        const updateFlow = async (extra: string[] = []) => {
          const result = await installPackageFlow(
            ctx,
            inst,
            {
              id: 'a/b',
              info: {
                name: 'x',
                latestVersion: '2.0',
                files: [
                  { filename: 'plugin.auf' },
                  ...[...obsoletes, ...extra].map((filename) => ({
                    filename,
                    isObsolete: true,
                  })),
                ],
              },
            } as unknown as Parameters<typeof installPackageFlow>[2],
            { archivePath: await makeArchive('plugin.auf') },
          );
          return result;
        };

        it('前のバージョンのファイルと導入記録を、そのまま残す', async () => {
          mocks.trashItem.mockRejectedValue(new Error('no trash'));
          const expected = await before();

          expect(await updateFlow()).toBe('updateCanceled');

          expect(await before()).toEqual(expected);
          expect(mocks.showMessageBox).toHaveBeenCalledExactlyOnceWith(
            win,
            expect.objectContaining({
              detail:
                expect.stringContaining('キャンセルすると、更新を中止します。'),
            }),
          );
        });

        it('別のドライブの中に、試し用のファイルを作れないフォルダが混ざっていても、1 つも移さない', async () => {
          const other = path.join(installationPath, 'other');
          const readonly = path.join(other, 'readonly');
          mocks.otherDrive.value = other;
          await outputFile(path.join(readonly, 'c.auf'), 'v1');
          await chmod(readonly, 0o555);
          mocks.trashItem.mockImplementation(async (file: string) => {
            if (file.startsWith(other)) throw new Error('no trash');
            await remove(file);
          });
          const expected = await before();

          expect(await updateFlow(['other/readonly/c.auf'])).toBe(
            'updateCanceled',
          );

          expect(await before()).toEqual(expected);
          await chmod(readonly, 0o755);
        });

        it('中のフォルダだけが、ごみ箱を使えない別のドライブにあっても、1 つも移さない', async () => {
          const other = path.join(installationPath, 'other');
          mocks.otherDrive.value = other;
          mocks.trashItem.mockImplementation(async (file: string) => {
            if (path.dirname(file) === other) throw new Error('no trash');
            await remove(file);
          });
          const expected = await before();

          expect(await updateFlow()).toBe('updateCanceled');

          expect(await before()).toEqual(expected);
          expect(mocks.showMessageBox).toHaveBeenCalledOnce();
        });
      });

      it('古いフォルダと同じ名前のファイルがあっても、更新を続ける', async () => {
        const archivePath = await makeArchive('new.auf');
        const result = await installPackageArchive(win, inst, archivePath, {
          id: 'a/b',
          info: {
            name: 'x',
            latestVersion: '2.0',
            files: [
              { filename: 'new.auf' },
              { filename: 'old.auf/default.ini', isObsolete: true },
            ],
          },
        } as unknown as Parameters<typeof installPackageArchive>[3]);

        expect(result).toBe(true);
      });

      it('使用中でごみ箱に移せなければ、確認を出さずに失敗する', async () => {
        mocks.trashItem.mockImplementation(async (file: string) => {
          if (file.endsWith('old.auf')) throw new Error('in use');
        });

        expect(await update()).toBe(false);

        expect(mocks.showMessageBox).not.toHaveBeenCalled();
        expect(await pathExists(path.join(installationPath, 'new.auf'))).toBe(
          false,
        );
      });
    });

    // Windows はシェルスクリプトを shell 無しの execFile で起動できないため除く
    it.skipIf(process.platform === 'win32')(
      'インストーラの実行中も main のイベントループが止まらない',
      async () => {
        // インストーラはテスト側のタイマーが置く合図のファイルを待ってから
        // プラグインを置く。main が止まっていれば合図は来ず、失敗で終わる
        const archivePath = await makeArchive('setup.sh');
        await writeFile(
          archivePath,
          [
            '#!/bin/sh',
            'i=0',
            'while [ ! -e "$1/ready" ]; do',
            '  i=$((i+1)); [ $i -gt 30 ] && exit 1; sleep 0.1',
            'done',
            'touch "$1/test.auf"',
          ].join('\n'),
        );
        await chmod(archivePath, 0o755);
        const packageState = {
          id: 'author/installer',
          info: {
            name: 'インストーラ',
            latestVersion: '1.0',
            installer: 'setup.sh',
            installArg: '"$instpath"',
            files: [{ filename: 'test.auf' }],
          },
        } as unknown as Parameters<typeof installPackageArchive>[3];

        const timer = setTimeout(
          () => void writeFile(path.join(installationPath, 'ready'), ''),
          200,
        );
        const result = await installPackageArchive(
          win,
          inst,
          archivePath,
          packageState,
        );
        clearTimeout(timer);

        expect(result).toBe(true);
        const ledger = await Ledger.load(installationPath);
        expect(await ledger.hasPackage('author/installer')).toBe(true);
      },
    );
  });

  describe('installPackageFlow', () => {
    it('直リンクのダウンロード失敗は downloadFailed', async () => {
      mocks.downloadFile.mockRejectedValueOnce(new Error('offline'));

      const result = await installPackageFlow(
        ctx,
        inst,
        {
          id: 'a/b',
          info: { name: 'x', latestVersion: '1', files: [], directURL: 'u' },
        } as unknown as Parameters<typeof installPackageFlow>[2],
        { direct: true },
      );

      expect(result).toBe('downloadFailed');
      expect(mocks.downloadFile).toHaveBeenCalledWith(win, 'u', {
        loadCache: true,
        subDir: 'package',
      });
    });

    it('direct 指定なのに directURL が無ければ、ダウンロードせずに downloadFailed', async () => {
      const result = await installPackageFlow(
        ctx,
        inst,
        {
          id: 'a/b',
          info: { name: 'x', latestVersion: '1', files: [] },
        } as unknown as Parameters<typeof installPackageFlow>[2],
        { direct: true },
      );

      expect(result).toBe('downloadFailed');
      expect(mocks.downloadFile).not.toHaveBeenCalled();
    });

    it('ブラウザ経由で保存したファイルをインストールする', async () => {
      const dir = path.join(mocks.userDataDir.value, 'Data/package');
      const file = path.join(dir, 'browser.auf');
      await writeFile(file, 'plugin');
      mocks.openBrowser.mockResolvedValueOnce({
        status: 'completed',
        savePath: file,
      });

      const result = await installPackageFlow(
        ctx,
        inst,
        {
          id: 'a/browser',
          info: {
            name: 'x',
            latestVersion: '1',
            files: [{ filename: 'browser.auf' }],
            downloadURLs: ['https://example.com/dl'],
          },
        } as unknown as Parameters<typeof installPackageFlow>[2],
        {},
      );

      expect(result).toBe('success');
      expect(await pathExists(path.join(installationPath, 'browser.auf'))).toBe(
        true,
      );
    });

    it.each([
      ['completed', 'success'],
      ['failed', 'redownloadFailed'],
      ['closed', 'canceled'],
    ] as const)(
      'archivePath 渡しの integrity 不一致の再ダウンロードはブラウザ窓で行う(%s なら %s)',
      async (status, expected) => {
        const dir = path.join(mocks.userDataDir.value, 'Data/package');
        const file = path.join(dir, 'given.auf');
        await writeFile(file, 'tampered');
        const fresh = path.join(dir, 'fresh.auf');
        await writeFile(fresh, 'plugin');
        mocks.showMessageBox.mockResolvedValueOnce({ response: 0 });
        mocks.openBrowser.mockResolvedValueOnce({ status, savePath: fresh });

        const result = await installPackageFlow(
          ctx,
          inst,
          {
            id: 'a/given',
            info: {
              name: 'x',
              latestVersion: '1',
              files: [{ filename: 'fresh.auf' }],
              downloadURLs: ['https://example.com/dl'],
              releases: [
                {
                  version: '1',
                  integrity: {
                    archive: fromData(Buffer.from('plugin')).toString(),
                    file: [],
                  },
                },
              ],
            },
          } as unknown as Parameters<typeof installPackageFlow>[2],
          { archivePath: file },
        );

        expect(result).toBe(expected);
        expect(mocks.openBrowser).toHaveBeenCalledOnce();
        expect(mocks.openBrowser).toHaveBeenCalledWith(
          win,
          'https://example.com/dl',
          'package',
        );
        expect(mocks.downloadFile).not.toHaveBeenCalled();
      },
    );

    it('ブラウザ経由の integrity 不一致の再ダウンロードもブラウザ窓で行う', async () => {
      const dir = path.join(mocks.userDataDir.value, 'Data/package');
      const file = path.join(dir, 'viaBrowser.auf');
      await writeFile(file, 'tampered');
      mocks.openBrowser.mockResolvedValueOnce({
        status: 'completed',
        savePath: file,
      });
      mocks.showMessageBox.mockResolvedValueOnce({ response: 0 });
      mocks.openBrowser.mockResolvedValueOnce({ status: 'failed' });

      const result = await installPackageFlow(
        ctx,
        inst,
        {
          id: 'a/b',
          info: {
            name: 'x',
            latestVersion: '1',
            files: [],
            directURL: 'https://example.com/x.auf',
            downloadURLs: ['https://example.com/dl'],
            releases: [
              {
                version: '1',
                integrity: {
                  archive:
                    'sha384-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
                  file: [],
                },
              },
            ],
          },
        } as unknown as Parameters<typeof installPackageFlow>[2],
        {},
      );

      expect(result).toBe('redownloadFailed');
      expect(mocks.openBrowser).toHaveBeenCalledTimes(2);
      expect(mocks.downloadFile).not.toHaveBeenCalled();
    });

    it('ブラウザ経由のキャンセルは canceled', async () => {
      mocks.openBrowser.mockResolvedValueOnce({ status: 'closed' });

      const result = await installPackageFlow(
        ctx,
        inst,
        {
          id: 'a/b',
          info: {
            name: 'x',
            latestVersion: '1',
            files: [],
            downloadURLs: ['https://example.com/dl'],
          },
        } as unknown as Parameters<typeof installPackageFlow>[2],
        {},
      );

      expect(result).toBe('canceled');
      expect(mocks.openBrowser).toHaveBeenCalledWith(
        win,
        'https://example.com/dl',
        'package',
      );
    });

    it('ブラウザ経由のダウンロードが完了しなければ downloadFailed', async () => {
      mocks.openBrowser.mockResolvedValueOnce({ status: 'failed' });

      const result = await installPackageFlow(
        ctx,
        inst,
        {
          id: 'a/b',
          info: {
            name: 'x',
            latestVersion: '1',
            files: [],
            downloadURLs: ['https://example.com/dl'],
          },
        } as unknown as Parameters<typeof installPackageFlow>[2],
        {},
      );

      expect(result).toBe('downloadFailed');
    });

    it('integrity 不一致で中止を選ぶと corrupt', async () => {
      const dir = path.join(mocks.userDataDir.value, 'Data/package');
      const file = path.join(dir, 'corrupt.auf');
      await writeFile(file, 'tampered');
      mocks.downloadFile.mockResolvedValueOnce(file);
      // 0=再ダウンロード / 1=このままインストール / 2=中止
      mocks.showMessageBox.mockResolvedValueOnce({ response: 2 });

      const result = await installPackageFlow(
        ctx,
        inst,
        {
          id: 'a/b',
          info: {
            name: 'x',
            latestVersion: '1',
            files: [],
            directURL: 'u',
            releases: [
              {
                version: '1',
                integrity: {
                  archive:
                    'sha384-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
                  file: [],
                },
              },
            ],
          },
        } as unknown as Parameters<typeof installPackageFlow>[2],
        { direct: true },
      );

      expect(result).toBe('corrupt');
      // 破損したアーカイブは残さない(残すと downloadFile の loadCache が
      // 次回もこのファイルを返し、毎回 corrupt になって復帰できない)
      expect(await pathExists(file)).toBe(false);
    });

    it('integrity 不一致でも「このままインストール」を選べば続行する', async () => {
      const dir = path.join(mocks.userDataDir.value, 'Data/package');
      const file = path.join(dir, 'mismatch.auf');
      await writeFile(file, 'newer than apm-data');
      mocks.downloadFile.mockResolvedValueOnce(file);
      // 0=再ダウンロード / 1=このままインストール / 2=中止
      mocks.showMessageBox.mockResolvedValueOnce({ response: 1 });

      const result = await installPackageFlow(
        ctx,
        inst,
        {
          id: 'a/b',
          info: {
            name: 'x',
            latestVersion: '1',
            files: [],
            directURL: 'u',
            releases: [
              {
                version: '1',
                integrity: {
                  archive:
                    'sha384-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
                  file: [],
                },
              },
            ],
          },
        } as unknown as Parameters<typeof installPackageFlow>[2],
        { direct: true },
      );

      expect(result).toBe('success');
      // 続行を選んだアーカイブは削除しない(展開先へ移動される)
      expect(await pathExists(path.join(dir, 'a/b', 'mismatch.auf'))).toBe(
        true,
      );
      // 再ダウンロードもしていない
      expect(mocks.downloadFile).toHaveBeenCalledOnce();
    });

    it('integrity 不一致の再ダウンロードは最初の取得と同じ subDir package へ落ち、失敗すると redownloadFailed', async () => {
      const dir = path.join(mocks.userDataDir.value, 'Data/package');
      const file = path.join(dir, 'corrupt2.auf');
      await writeFile(file, 'tampered');
      mocks.downloadFile.mockResolvedValueOnce(file);
      mocks.showMessageBox.mockResolvedValueOnce({ response: 0 });
      mocks.downloadFile.mockRejectedValueOnce(new Error('offline'));

      const result = await installPackageFlow(
        ctx,
        inst,
        {
          id: 'a/b',
          info: {
            name: 'x',
            latestVersion: '1',
            files: [],
            directURL: 'https://example.com/x.auf',
            releases: [
              {
                version: '1',
                integrity: {
                  archive:
                    'sha384-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
                  file: [],
                },
              },
            ],
          },
        } as unknown as Parameters<typeof installPackageFlow>[2],
        { direct: true },
      );

      expect(result).toBe('redownloadFailed');
      expect(mocks.downloadFile).toHaveBeenLastCalledWith(
        win,
        'https://example.com/x.auf',
        { subDir: 'package' },
      );
    });

    it('archivePath 渡し + integrity なしはそのままインストールに進む', async () => {
      const dir = path.join(mocks.userDataDir.value, 'Data/package');
      const file = path.join(dir, 'direct.auf');
      await writeFile(file, 'plugin');

      const result = await installPackageFlow(
        ctx,
        inst,
        {
          id: 'a/direct',
          info: {
            name: 'x',
            latestVersion: '1.0',
            files: [{ filename: 'direct.auf' }],
          },
        } as unknown as Parameters<typeof installPackageFlow>[2],
        { archivePath: file },
      );

      expect(result).toBe('success');
      expect(await pathExists(path.join(installationPath, 'direct.auf'))).toBe(
        true,
      );
    });
  });

  describe('uninstallPackageFiles', () => {
    let trash: string;

    const uninstall = (files: object[]) =>
      uninstallPackageFiles(ctx, inst, {
        id: 'a/b',
        info: { name: 'x', latestVersion: '1.0', files },
      } as unknown as Parameters<typeof uninstallPackageFiles>[2]);

    beforeEach(async () => {
      trash = await makeTempDir('apm-trash-');
      // 実物と同じく、無いパスは失敗する
      mocks.trashItem.mockImplementation((file: string) =>
        move(file, path.join(trash, path.basename(file))),
      );
    });

    it('フォルダに利用者が足したファイルも、フォルダごとごみ箱へ移す', async () => {
      await outputFile(path.join(installationPath, 'dev/a.anm'), 'a');
      await outputFile(path.join(installationPath, 'dev/mine.anm'), 'mine');

      expect(await uninstall([{ filename: 'dev', isDirectory: true }])).toBe(
        'success',
      );

      expect(await pathExists(path.join(installationPath, 'dev'))).toBe(false);
      expect(await readFile(path.join(trash, 'dev/mine.anm'), 'utf8')).toBe(
        'mine',
      );
    });

    it('途中で失敗しても、導入記録に無いパッケージが未導入とみなされないよう、導入の判定に使うファイルを最後に移す', async () => {
      const files = ['a.auf', 'a.ini', 'script/dev/lib/a.lua'];
      for (const file of files)
        await outputFile(path.join(installationPath, file), file);

      expect(await uninstall(files.map((filename) => ({ filename })))).toBe(
        'success',
      );

      expect(mocks.trashItem.mock.lastCall).toEqual([
        path.join(installationPath, 'a.auf'),
      ]);
    });

    it('ごみ箱に移せないファイルがあれば、残りと記録を残して止まり、もう一度実行すると続きから消す', async () => {
      const files = ['a.auf', 'b.auf', 'c.auf'];
      for (const file of files)
        await writeFile(path.join(installationPath, file), file);
      const ledger = await Ledger.load(installationPath);
      await ledger.addPackage('a/b' as PackageId, '1.0');
      const trashItem = mocks.trashItem.getMockImplementation()!;
      mocks.trashItem.mockImplementation((file: string) =>
        file.endsWith('b.auf')
          ? Promise.reject(new Error('in use'))
          : trashItem(file),
      );

      expect(await uninstall(files.map((filename) => ({ filename })))).toBe(
        'removeFailed',
      );

      expect(await readdir(trash)).toEqual([
        'a.auf',
        expect.stringMatching(/^apm-trash-check-/),
      ]);
      expect(await pathExists(path.join(installationPath, 'b.auf'))).toBe(true);
      expect(await pathExists(path.join(installationPath, 'c.auf'))).toBe(true);
      expect(await ledger.hasPackage('a/b')).toBe(true);
      expect(mocks.showMessageBox).toHaveBeenCalledExactlyOnceWith(
        win,
        expect.objectContaining({
          message: expect.stringContaining('「b.auf」'),
          detail: expect.stringMatching(
            /残っているファイル:\n・b\.auf\n・c\.auf$/,
          ),
        }),
      );

      mocks.trashItem.mockImplementation(trashItem);
      expect(await uninstall(files.map((filename) => ({ filename })))).toBe(
        'success',
      );
      expect(await readdir(trash)).toEqual(expect.arrayContaining(files));
      expect(await ledger.hasPackage('a/b')).toBe(false);
    });

    describe('ごみ箱を使えない場所', () => {
      const files = [{ filename: 'a.auf' }, { filename: 'dev' }];
      let ledger: Ledger;

      beforeEach(async () => {
        mocks.trashItem.mockRejectedValue(new Error('no trash'));
        await writeFile(path.join(installationPath, 'a.auf'), 'a');
        await outputFile(path.join(installationPath, 'dev/mine.anm'), 'mine');
        ledger = await Ledger.load(installationPath);
        await ledger.addPackage('a/b' as PackageId, '1.0');
      });

      it('一度だけ確認し、同意すればすべて完全に削除する', async () => {
        mocks.showMessageBox.mockResolvedValueOnce({ response: 1 });

        expect(await uninstall(files)).toBe('success');

        expect(await readdir(installationPath)).toEqual(['apm.json']);
        expect(await ledger.hasPackage('a/b')).toBe(false);
        expect(mocks.showMessageBox).toHaveBeenCalledExactlyOnceWith(
          win,
          expect.objectContaining({
            message: expect.stringContaining('完全に削除しますか?'),
            detail: expect.stringMatching(/・dev\(フォルダごと\)\n・a\.auf$/),
            defaultId: 0,
            cancelId: 0,
          }),
        );
      });

      it('同意したあとも、ごみ箱を使えるファイルはごみ箱へ移す', async () => {
        mocks.showMessageBox.mockResolvedValueOnce({ response: 1 });
        mocks.trashItem.mockImplementation(async (file: string) => {
          if (path.dirname(file) !== path.join(installationPath, 'share'))
            await move(file, path.join(trash, path.basename(file)));
          else throw new Error('no trash');
        });
        await outputFile(path.join(installationPath, 'share/x.txt'), 'x');

        expect(await uninstall([{ filename: 'share/x.txt' }, ...files])).toBe(
          'success',
        );

        expect(await pathExists(path.join(trash, 'dev/mine.anm'))).toBe(true);
        expect(await readdir(path.join(installationPath, 'share'))).toEqual([]);
      });

      it('断れば何も消さず、残っているファイルを知らせる', async () => {
        expect(await uninstall(files)).toBe('canceled');

        expect((await readdir(installationPath)).sort()).toEqual([
          'a.auf',
          'apm.json',
          'dev',
        ]);
        expect(await ledger.hasPackage('a/b')).toBe(true);
        expect(mocks.showMessageBox).toHaveBeenLastCalledWith(
          win,
          expect.objectContaining({
            detail: 'まだ残っているファイル:\n・dev(フォルダごと)\n・a.auf',
          }),
        );
      });
    });

    it('ファイルを削除して apm.json からも取り除く', async () => {
      await ensureDir(path.join(installationPath, 'plugins'));
      await writeFile(path.join(installationPath, 'plugins/target.auf'), 'x');
      const ledger = await Ledger.load(installationPath);
      await ledger.addPackage('a/b' as PackageId, '1.0');

      const result = await uninstallPackageFiles(ctx, inst, {
        id: 'a/b',
        info: {
          name: 'x',
          latestVersion: '1.0',
          files: [{ filename: 'plugins/target.auf' }],
        },
      } as unknown as Parameters<typeof uninstallPackageFiles>[2]);

      expect(result).toBe('success');
      expect(
        await pathExists(path.join(installationPath, 'plugins/target.auf')),
      ).toBe(false);
      const ledger2 = await Ledger.load(installationPath);
      expect(await ledger2.hasPackage('a/b')).toBe(false);
    });

    it('消している間に apm.json が書き戻されても、書き戻された記録を失わない', async () => {
      await writeFile(path.join(installationPath, 'a.auf'), 'a');
      const ledger = await Ledger.load(installationPath);
      await ledger.addPackage('a/b' as PackageId, '1.0');
      const file = path.join(installationPath, 'apm.json');
      const restored = await readJson(file);
      restored.packages['x/restored'] = { id: 'x/restored', version: '1.0' };
      const trashItem = mocks.trashItem.getMockImplementation()!;
      mocks.trashItem.mockImplementation(async (target: string) => {
        await trashItem(target);
        await writeJson(file, restored);
      });

      expect(await uninstall([{ filename: 'a.auf' }])).toBe('success');

      expect(Object.keys((await readJson(file)).packages)).toEqual([
        'x/restored',
      ]);
    });

    describe('ほかのインストール済みパッケージと共有するファイル', () => {
      const other = (latestVersion: string, filename: string) => ({
        id: 'x/other',
        name: 'x',
        overview: 'x',
        description: 'x',
        developer: 'x',
        pageURL: 'https://example.com/',
        downloadURLs: ['https://example.com/'],
        latestVersion,
        files: [{ filename }],
      });
      const setUp = async (packages: object[]) => {
        mocks.downloadFile.mockImplementation(async (_win, file: string) =>
          writeCachedRepo(file, await readJson(file)),
        );
        await writeJson(inst.localRepoPath, { version: 3, packages });
        await copyLocalPackagesData(ctx, inst, { loadCache: false });
        await writeFile(path.join(installationPath, 'a.auf'), 'a');
        const ledger = await Ledger.load(installationPath);
        await ledger.addPackage('a/b' as PackageId, '1.0');
        await ledger.addPackage('x/other' as PackageId, '1.0');
      };

      it('最新のバージョンを使うパッケージのファイルは、何も聞かずに残す', async () => {
        await setUp([other('1.0', 'a.auf')]);

        expect(await uninstall([{ filename: 'a.auf' }])).toBe('success');

        expect(await pathExists(path.join(installationPath, 'a.auf'))).toBe(
          true,
        );
        expect(mocks.showMessageBox).not.toHaveBeenCalled();
      });

      it('古いバージョンを使うパッケージのファイルは残し、残したことを知らせる', async () => {
        await setUp([other('2.0', 'a.auf')]);

        expect(await uninstall([{ filename: 'a.auf' }])).toBe('success');

        expect(await pathExists(path.join(installationPath, 'a.auf'))).toBe(
          true,
        );
        expect(mocks.showMessageBox).toHaveBeenCalledExactlyOnceWith(
          win,
          expect.objectContaining({
            message: expect.stringContaining('残しました'),
            detail: expect.stringMatching(/残したファイル:\n・a\.auf$/),
          }),
        );
      });

      it('同じ ID の定義が複数あれば、インストールに使う先頭の定義だけで判断する', async () => {
        await setUp([other('1.0', 'b.auf'), other('1.0', 'a.auf')]);

        expect(await uninstall([{ filename: 'a.auf' }])).toBe('success');

        expect(await pathExists(path.join(installationPath, 'a.auf'))).toBe(
          false,
        );
      });
    });

    it('導入記録に無くても、消すファイルがあれば消し、無ければ「未導入」を返す', async () => {
      await writeFile(path.join(installationPath, 'a.dll'), 'a');

      expect(await uninstall([{ filename: 'a.dll' }])).toBe('success');
      expect(await readdir(trash)).toContain('a.dll');
      expect(await uninstall([{ filename: 'a.dll' }])).toBe('notInstalled');
    });

    it('isInstallOnly のファイルは削除しない', async () => {
      await writeFile(path.join(installationPath, 'keep.txt'), 'x');
      const ledger = await Ledger.load(installationPath);
      await ledger.addPackage('a/keep' as PackageId, '1.0');

      const result = await uninstallPackageFiles(ctx, inst, {
        id: 'a/keep',
        info: {
          name: 'x',
          latestVersion: '1.0',
          files: [{ filename: 'keep.txt', isInstallOnly: true }],
        },
      } as unknown as Parameters<typeof uninstallPackageFiles>[2]);

      expect(result).toBe('success');
      expect(await pathExists(path.join(installationPath, 'keep.txt'))).toBe(
        true,
      );
    });

    it('インストール先の外を指す filename は削除に失敗し removeFailed。手動で削除するファイルとしても出さない', async () => {
      const outside = `../${path.basename(await makeTempDir('apm-outside-'))}`;
      const ledger = await Ledger.load(installationPath);
      await ledger.addPackage('a/evil' as PackageId, '1.0');

      const result = await uninstallPackageFiles(ctx, inst, {
        id: 'a/evil',
        info: {
          name: 'x',
          latestVersion: '1.0',
          files: [{ filename: outside }],
        },
      } as unknown as Parameters<typeof uninstallPackageFiles>[2]);

      expect(result).toBe('removeFailed');
      expect(mocks.trashItem).not.toHaveBeenCalled();
      expect(mocks.showMessageBox).toHaveBeenCalledExactlyOnceWith(
        win,
        expect.objectContaining({
          detail: expect.not.stringContaining(outside),
        }),
      );
      // 失敗時は apm.json に残る(削除処理まで到達しない)
      const ledger2 = await Ledger.load(installationPath);
      expect(await ledger2.hasPackage('a/evil')).toBe(true);
    });

    it('script_ パッケージはローカル packages.json からも取り除く', async () => {
      await ensureDir(path.join(installationPath, 'script'));
      await writeFile(path.join(installationPath, 'script/s.anm'), 'x');
      await writeJson(path.join(installationPath, 'packages.json'), {
        version: 3,
        packages: [
          { id: 'script_abc', name: 's', files: [] },
          { id: 'other/pkg', name: 'o', files: [] },
        ],
      });
      const ledger = await Ledger.load(installationPath);
      await ledger.addPackage('script_abc' as PackageId, '2026/01/01');

      const result = await uninstallPackageFiles(ctx, inst, {
        id: 'script_abc',
        info: {
          name: 's',
          latestVersion: '2026/01/01',
          files: [{ filename: 'script/s.anm' }],
        },
      } as unknown as Parameters<typeof uninstallPackageFiles>[2]);

      expect(result).toBe('success');
      const local = await readJson(
        path.join(installationPath, 'packages.json'),
      );
      expect(local.packages.map((p: { id: string }) => p.id)).toEqual([
        'other/pkg',
      ]);
    });
  });

  describe('installScriptArchive', () => {
    const makeScriptArchive = async (filename: string) => {
      const dir = path.join(mocks.userDataDir.value, 'Data/package');
      const file = path.join(dir, filename);
      await writeFile(file, 'script body');
      return file;
    };

    it('スクリプトを script/フォルダへ配置し、ローカル packages.json と apm.json に記録する', async () => {
      const archivePath = await makeScriptArchive('cool.anm');

      const result = await installScriptArchive(
        ctx,
        inst,
        archivePath,
        'https://example.com/scripts',
        { folder: 'cool', developer: 'dev' },
      );

      expect(result).toBe('success');
      expect(
        await pathExists(path.join(installationPath, 'script/cool/cool.anm')),
      ).toBe(true);
      const local = await readJson(
        path.join(installationPath, 'packages.json'),
      );
      expect(local.packages).toHaveLength(1);
      expect(local.packages[0].id).toMatch(/^script_/);
      expect(local.packages[0].developer).toBe('dev');
      const ledger = await Ledger.load(installationPath);
      expect(await ledger.hasPackage(local.packages[0].id)).toBe(true);
    });

    it('アーカイブ名がパッケージ ID と同じでも、展開したスクリプトをインストールする', async () => {
      const srcDir = await makeTempDir('apm-zipsrc-');
      await writeFile(path.join(srcDir, 'cool.anm'), 'script body');
      const archiveDir = path.join(
        mocks.userDataDir.value,
        'Data/package/archive',
      );
      await ensureDir(archiveDir);
      const id = 'script_' + getHash('cool');
      const archivePath = path.join(archiveDir, `${id}.zip`);
      execFileSync(path7za, ['a', archivePath, path.join(srcDir, '*')]);

      const result = await installScriptArchive(
        ctx,
        inst,
        archivePath,
        'https://example.com/scripts',
        { folder: 'cool' },
      );

      expect(result).toBe('success');
      expect(
        await pathExists(path.join(installationPath, 'script/cool/cool.anm')),
      ).toBe(true);
      expect(
        await pathExists(
          path.join(mocks.userDataDir.value, 'Data/package', id, 'cool.anm'),
        ),
      ).toBe(true);
    }, 30000);

    it('スクリプトファイルが無ければ noScript', async () => {
      const archivePath = await makeScriptArchive('readme.txt');

      const result = await installScriptArchive(
        ctx,
        inst,
        archivePath,
        'https://example.com/scripts',
        { folder: 'x' },
      );

      expect(result).toBe('noScript');
    });

    it('プラグインだけでスクリプトが無ければ、containsPlugin ではなく noScript', async () => {
      const pluginArchive = await makeScriptArchive('plugin.auf');

      const result = await installScriptArchive(
        ctx,
        inst,
        pluginArchive,
        'https://example.com/scripts',
        { folder: 'x' },
      );

      expect(result).toBe('noScript');
    });

    it('インストール先の外を指す folder は installFailed に落ちる', async () => {
      // '../evil' は script/../evil = installationPath 内に収まるため成功する
      // (現行挙動)。外へ出るのは '../../evil' から
      const archivePath = await makeScriptArchive('evil.anm');

      const result = await installScriptArchive(
        ctx,
        inst,
        archivePath,
        'https://example.com/scripts',
        { folder: '../../evil' },
      );

      expect(result).toBe('installFailed');
      expect(
        await pathExists(
          path.resolve(installationPath, 'script', '../../evil'),
        ),
      ).toBe(false);
    });

    describe('展開後のフォルダ構造', () => {
      // 拡張子の無いパスは展開されずにフォルダごと移されるので、
      // 7za を使わずにアーカイブの中身と同じ構造を作れる
      const makeBundle = async (files: string[]) => {
        const bundle = path.join(mocks.userDataDir.value, 'Data/package/b');
        for (const f of files) {
          await ensureDir(path.dirname(path.join(bundle, f)));
          await writeFile(path.join(bundle, f), f);
        }
        return bundle;
      };
      const install = (
        archivePath: string,
        matchInfo: Parameters<typeof installScriptArchive>[4] = {
          folder: 'cool',
        },
      ) =>
        installScriptArchive(
          ctx,
          inst,
          archivePath,
          'https://example.com/scripts',
          matchInfo,
        );
      const readLocal = async () =>
        (await readJson(path.join(installationPath, 'packages.json'))).packages;

      it('スクリプトを直下に持つフォルダの中身を、除外する名前を除いて配置する', async () => {
        const bundle = await makeBundle([
          'readme.txt',
          'top.png',
          'inner/a.anm',
          'inner/img.png',
          'inner/README.md',
          'inner/note.txt',
          'inner/x.zip',
          'inner/x.aup',
          'inner/Copyright',
          'inner/img/1.png',
          'inner/doc/manual.html',
          'inner/old/a.anm',
          'inner/old_v1/a.anm',
        ]);

        await expect(install(bundle)).resolves.toBe('success');

        const placed = path.join(installationPath, 'script/cool');
        expect((await readdir(placed)).sort()).toEqual([
          'a.anm',
          'img',
          'img.png',
        ]);
        expect(await pathExists(path.join(placed, 'img/1.png'))).toBe(true);
      });

      it('パッケージ情報を最初のスクリプト名から作り、ローカル packages.json に書く', async () => {
        const bundle = await makeBundle(['a.anm', 'img/1.png']);

        await install(bundle, {
          folder: 'cool',
          developer: 'dev',
          dependencies: ['dep/x'],
        });

        const [pkg] = await readLocal();
        expect({
          ...pkg,
          files: [...pkg.files].sort(
            (x: { filename: string }, y: { filename: string }) =>
              x.filename.localeCompare(y.filename),
          ),
        }).toEqual({
          id: 'script_' + getHash('a'),
          name: 'a',
          overview: 'スクリプト',
          description: 'スクリプト一覧: a.anm',
          developer: 'dev',
          dependencies: ['dep/x'],
          pageURL: 'https://example.com/scripts',
          downloadURLs: ['https://example.com/scripts'],
          latestVersion: expect.stringMatching(/^\d{4}\/\d{2}\/\d{2}$/),
          files: [
            { filename: 'script/cool/a.anm', isDirectory: false },
            { filename: 'script/cool/img', isDirectory: true },
          ],
        });
      });

      it('developer が無ければ - を書き、dependencies は書かない', async () => {
        const bundle = await makeBundle(['a.anm']);

        await install(bundle);

        const [pkg] = await readLocal();
        expect(pkg.developer).toBe('-');
        expect(pkg).not.toHaveProperty('dependencies');
      });

      it('展開したフォルダをパッケージ ID の名前に変える', async () => {
        const bundle = await makeBundle(['a.anm']);
        const id = 'script_' + getHash('a');
        const stale = path.join(path.dirname(bundle), id);
        await ensureDir(stale);
        await writeFile(path.join(stale, 'stale.txt'), 'x');

        await install(bundle);

        expect(await readdir(stale)).toEqual(['b']);
      });

      it('同じ ID の記録を置き換え、ほかのパッケージは残す', async () => {
        const id = 'script_' + getHash('a');
        await writeJson(path.join(installationPath, 'packages.json'), {
          version: 3,
          packages: [
            { id, name: 'old' },
            { id: 'other/pkg', name: 'other' },
          ],
        });
        const bundle = await makeBundle(['a.anm']);

        await install(bundle);

        const local = await readJson(
          path.join(installationPath, 'packages.json'),
        );
        expect(local.version).toBe(3);
        expect(local.packages.map((p: { id: string }) => p.id)).toEqual([
          'other/pkg',
          id,
        ]);
      });

      it('どの階層にでもプラグインがあれば containsPlugin で、何も配置しない', async () => {
        const bundle = await makeBundle(['a.anm', 'deep/er/p.auf']);

        await expect(install(bundle)).resolves.toBe('containsPlugin');
        expect(await pathExists(path.join(installationPath, 'script'))).toBe(
          false,
        );
      });

      it.each([
        ['noScript', ['img.png'], 'cool'],
        ['containsPlugin', ['a.anm', 'p.auf'], 'cool'],
        ['installFailed', ['a.anm'], '../../evil'],
      ])(
        '%s のときは、展開したフォルダを残さない',
        async (status, files, folder) => {
          const bundle = await makeBundle(files);

          await expect(install(bundle, { folder })).resolves.toBe(status);
          expect(
            await pathExists(path.join(path.dirname(bundle), 'tmp_b')),
          ).toBe(false);
        },
      );

      it('深い階層にしかスクリプトが無くても、その階層を配置元にする', async () => {
        const bundle = await makeBundle(['x/y/a.obj', 'x/top.png']);

        await expect(install(bundle)).resolves.toBe('success');
        expect(
          await readdir(path.join(installationPath, 'script/cool')),
        ).toEqual(['a.obj']);
      });

      it('スクリプトが除外する名前にしか無ければ noScript で、何も配置しない', async () => {
        const bundle = await makeBundle(['readme.anm', 'img.png']);

        await expect(install(bundle)).resolves.toBe('noScript');
        expect(await pathExists(path.join(installationPath, 'script'))).toBe(
          false,
        );
        expect(
          await pathExists(path.join(installationPath, 'packages.json')),
        ).toBe(false);
      });
    });
  });

  describe('buildShareString', () => {
    it('スラッシュ入り ID のインストール済みパッケージを整列して共有文字列にする', async () => {
      const repo = 'https://example.com/packages.json';
      config.dataUrl.setPackages([repo]);
      await writeCachedRepo(repo, {
        version: 3,
        packages: [
          { id: 'b/x', name: 'bx', files: [{ filename: 'plugins/bx.auf' }] },
          { id: 'a/y', name: 'ay', files: [{ filename: 'plugins/ay.auf' }] },
          {
            id: 'script_z',
            name: 'z',
            files: [{ filename: 'script/z.anm' }],
          },
        ],
      });
      await ensureDir(path.join(installationPath, 'plugins'));
      await ensureDir(path.join(installationPath, 'script'));
      for (const f of ['plugins/bx.auf', 'plugins/ay.auf', 'script/z.anm']) {
        await writeFile(path.join(installationPath, f), 'x');
      }
      const ledger = await Ledger.load(installationPath);
      await ledger.setCore('aviutl', '1.10');
      await ledger.setCore('exedit', '0.92');
      await ledger.addPackage('b/x' as PackageId, '1.0');
      await ledger.addPackage('a/y' as PackageId, '1.0');
      await ledger.addPackage('script_z' as PackageId, '2026/01/01');

      const share = await buildShareString(ctx, inst);

      // script_z はスラッシュを含まないため共有対象から外れる
      expect(share).toBe(
        'ここにタイトルを入力🍎️1.0:9.9.9,🎞︎1.10,🎬︎0.92,a/y,b/x',
      );
    });
  });

  describe('getLedgerInstalledIds', () => {
    it('apm.json に記録済みの ID だけを返す', async () => {
      const ledger = await Ledger.load(installationPath);
      await ledger.addPackage('a/b' as PackageId, '1.0');

      expect(await getLedgerInstalledIds(inst, ['a/b', 'c/d'])).toEqual([
        'a/b',
      ]);
    });
  });

  describe('openPackageFolder', () => {
    it('データフォルダの外を指す ID は拒否して開かない', async () => {
      const result = await openPackageFolder('../../etc');

      expect(result).toBe(false);
      expect(mocks.openPath).not.toHaveBeenCalled();
    });

    it('存在するフォルダは開いて true を返す', async () => {
      await ensureDir(
        path.join(mocks.userDataDir.value, 'Data/package', 'a-b'),
      );

      const result = await openPackageFolder('a-b');

      expect(result).toBe(true);
      expect(mocks.openPath).toHaveBeenCalledOnce();
    });
  });
});
