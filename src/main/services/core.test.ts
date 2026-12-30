import { execFileSync } from 'node:child_process';
import * as os from 'node:os';
import path from 'node:path';
import { path7za } from '7zip-bin';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import log from 'electron-log/main';
import {
  ensureDir,
  mkdtemp,
  pathExists,
  readFile,
  readJson,
  remove,
  writeFile,
  writeJson,
} from 'fs-extra';
import { fromData } from 'ssri';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { coreRouter } from '../api/core';
import { t } from '../api/trpc';
import Config from '../Config';
import { openInstallation, type Installation } from '../installation';
import Ledger from '../Ledger';
import {
  changeInstallationPath,
  ensureInstallationPath,
  getCoreDates,
  getCoreInfo,
  getInstalledVersionTexts,
  getLedgerCoreVersions,
  hasExeditInPluginsFolder,
  installCoreProgram,
} from './core';

const mocks = vi.hoisted(() => ({
  userDataDir: { value: '' },
  homeDir: { value: '' },
  showMessageBox: vi.fn(async () => ({ response: 0 })),
  downloadFile: vi.fn(),
  getInfo: vi.fn(),
  updateInfo: vi.fn(),
  getCoreDataUrl: vi.fn(async () => 'https://example.com/core.json'),
  getConvertDataUrl: vi.fn(),
  getScriptsDataUrl: vi.fn(),
  migrationByFolder: vi.fn(),
  convertPackageIds: vi.fn(),
  copyLocalPackagesData: vi.fn(),
  getScriptsList: vi.fn(),
  refreshPackagesList: vi.fn(),
  adoptManuallyInstalled: vi.fn(),
  isExeVersion: vi.fn(() => false),
  addAviUtlShortcut: vi.fn(),
  removeAviUtlShortcut: vi.fn(),
}));

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => {
      if (name === 'userData') return mocks.userDataDir.value;
      if (name === 'home') return mocks.homeDir.value;
      if (name === 'appData') return '/appdata';
      throw new Error(`Unexpected getPath: ${name}`);
    },
  },
  dialog: { showMessageBox: mocks.showMessageBox },
  BrowserWindow: class {
    static fromWebContents = () => ({});
  },
}));
vi.mock('electron-log/main', () => ({
  default: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('../shortcut', () => ({
  addAviUtlShortcut: mocks.addAviUtlShortcut,
  removeAviUtlShortcut: mocks.removeAviUtlShortcut,
}));
vi.mock('./appUpdate', () => ({ isExeVersion: mocks.isExeVersion }));
vi.mock('./download', () => ({ downloadFile: mocks.downloadFile }));
vi.mock('./modList', () => ({
  getInfo: mocks.getInfo,
  updateInfo: mocks.updateInfo,
  getCoreDataUrl: mocks.getCoreDataUrl,
  getConvertDataUrl: mocks.getConvertDataUrl,
  getScriptsDataUrl: mocks.getScriptsDataUrl,
}));
vi.mock('./migration', () => ({
  migrationByFolder: mocks.migrationByFolder,
}));
vi.mock('./packageList', () => ({
  adoptManuallyInstalled: mocks.adoptManuallyInstalled,
  convertPackageIds: mocks.convertPackageIds,
  copyLocalPackagesData: mocks.copyLocalPackagesData,
  refreshPackagesList: mocks.refreshPackagesList,
}));
vi.mock('./scriptInstall', () => ({
  getScriptsList: mocks.getScriptsList,
}));

const win = {} as BrowserWindow;

/**
 * core サービスの特性化テスト。
 * Phase 5(設計しなおし)のリネーム・分割に先立ち、現行の挙動を固定する。
 * ネットワーク(download / modList)と他サービスだけを偽物にし、
 * キャッシュファイル・apm.json・zip 展開は実物を使う。
 */
describe('core service', () => {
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

  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
  const setPlatform = (value: NodeJS.Platform) =>
    Object.defineProperty(process, 'platform', { ...platform, value });

  /**
   * Writes the cached core.json the way tempFile.ts resolves it.
   * @param {object} json - The JSON content to cache.
   * @returns {Promise<string>} The path of the cached file.
   */
  const writeCachedCoreInfo = async (json: object) => {
    const file = path.join(mocks.userDataDir.value, 'Data/core', 'core.json');
    await ensureDir(path.dirname(file));
    await writeJson(file, json);
    return file;
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    mocks.userDataDir.value = await makeTempDir('apm-userdata-');
    mocks.homeDir.value = await makeTempDir('apm-home-');
    installationPath = await makeTempDir('apm-inst-');
    config = new Config({ cwd: await makeTempDir('apm-config-') });
    ctx = { win, config };
    inst = openInstallation(installationPath);
  });

  afterEach(async () => {
    Object.defineProperty(process, 'platform', platform);
    await Promise.all(tempDirs.splice(0).map((dir) => remove(dir)));
  });

  describe('getCoreInfo', () => {
    it('キャッシュが無ければ null を返す', async () => {
      expect(await getCoreInfo(ctx)).toBeNull();
    });

    it('キャッシュ済みの core.json を返す', async () => {
      await writeCachedCoreInfo({
        aviutl: { latestVersion: '1.10', files: [], releases: [] },
        exedit: { latestVersion: '0.92', files: [], releases: [] },
      });
      const info = await getCoreInfo(ctx);
      expect(info?.aviutl.latestVersion).toBe('1.10');
    });

    it('形が壊れた core.json は未取得と同じく null を返す', async () => {
      await writeCachedCoreInfo({ aviutl: { latestVersion: '1.10' } });
      expect(await getCoreInfo(ctx)).toBeNull();
    });
  });

  describe('getLedgerCoreVersions', () => {
    it('未記録なら undefined を返す', async () => {
      expect(await getLedgerCoreVersions(inst)).toEqual({
        aviutl: undefined,
        exedit: undefined,
      });
    });

    it('記録済みのバージョンを返す', async () => {
      const ledger = await Ledger.load(installationPath);
      await ledger.setCore('aviutl', '1.10');
      expect(await getLedgerCoreVersions(inst)).toEqual({
        aviutl: '1.10',
        exedit: undefined,
      });
    });
  });

  describe('hasExeditInPluginsFolder', () => {
    it('plugins/exedit.auf があるときだけ true', async () => {
      expect(hasExeditInPluginsFolder(inst)).toBe(false);
      await ensureDir(path.join(installationPath, 'plugins'));
      await writeFile(path.join(installationPath, 'plugins/exedit.auf'), 'x');
      expect(hasExeditInPluginsFolder(inst)).toBe(true);
    });
  });

  describe('ensureInstallationPath', () => {
    it('未設定なら home/aviutl を既定値として書き込む', () => {
      const result = ensureInstallationPath(config);
      expect(result).toBe(path.join(mocks.homeDir.value, 'aviutl'));
      expect(config.getInstallationPath()).toBe(result);
    });

    it('設定済みなら変更しない', () => {
      config.setInstallationPath('/custom/aviutl');
      expect(ensureInstallationPath(config)).toBe('/custom/aviutl');
    });
  });

  describe('getCoreDates', () => {
    it('modDate が無ければ null', () => {
      expect(getCoreDates(config)).toBeNull();
    });

    it('記録済みの日時を返す', () => {
      config.modDate.setCore(1000);
      config.checkDate.setCore(2000);
      expect(getCoreDates(config)).toEqual({ modDate: 1000, checkDate: 2000 });
    });
  });

  describe('getInstalledVersionTexts', () => {
    it('core.json が未取得なら両方とも未取得になる', async () => {
      expect(await getInstalledVersionTexts(ctx, inst)).toEqual({
        aviutl: '未取得',
        exedit: '未取得',
      });
    });

    it('core.json の files が欠けていれば、失敗せず両方とも未取得になる', async () => {
      await writeCachedCoreInfo({
        aviutl: { latestVersion: '1.10', releases: [] },
        exedit: { latestVersion: '0.92', releases: [] },
      });
      expect(await getInstalledVersionTexts(ctx, inst)).toEqual({
        aviutl: '未取得',
        exedit: '未取得',
      });
    });
  });

  describe('手動インストールの採認とショートカット', () => {
    const caller = () =>
      t.createCallerFactory(coreRouter)({
        event: { sender: {} } as IpcMainInvokeEvent,
        config,
      });
    const ledgerPath = () => path.join(installationPath, 'apm.json');

    beforeEach(async () => {
      const release = (version: string, data: string) => ({
        version,
        url: `https://example.com/aviutl${version}.zip`,
        integrity: {
          archive: '',
          file: [{ target: 'aviutl.exe', hash: fromData(data).toString() }],
        },
      });
      await writeCachedCoreInfo({
        aviutl: {
          latestVersion: '1.10',
          files: [{ filename: 'aviutl.exe' }],
          releases: [release('1.00', 'old exe'), release('1.10', 'exe')],
        },
        exedit: { latestVersion: '0.92', files: [], releases: [] },
      });
      await writeFile(path.join(installationPath, 'aviutl.exe'), 'exe');
      mocks.getInfo.mockResolvedValue({
        scripts: [{ path: 's.json', modified: '2026-01-01' }],
        core: { path: 'core.json', modified: '2026-01-01' },
        packages: [{ path: 'p.json', modified: '2026-01-01' }],
      });
      setPlatform('win32');
      mocks.isExeVersion.mockReturnValue(true);
    });

    afterEach(() => {
      mocks.isExeVersion.mockReturnValue(false);
    });

    it('表示用の query は apm.json もショートカットも書き換えない', async () => {
      expect(await caller().getInstalledVersionTexts(installationPath)).toEqual(
        {
          aviutl: '手動インストール済み',
          exedit: '手動インストール済み',
        },
      );
      expect(await pathExists(ledgerPath())).toBe(false);
      expect(mocks.addAviUtlShortcut).not.toHaveBeenCalled();
      expect(mocks.removeAviUtlShortcut).not.toHaveBeenCalled();
    });

    it('インストール先の変更で core とパッケージを採認し、ショートカットを作る', async () => {
      config.setInstallationPath('/old/aviutl');
      await changeInstallationPath(ctx, inst);

      expect((await readJson(ledgerPath())).core).toEqual({ aviutl: '1.10' });
      expect(mocks.adoptManuallyInstalled).toHaveBeenCalledWith(ctx, inst);
      expect(mocks.addAviUtlShortcut).toHaveBeenCalledWith(
        '/appdata',
        path.join(installationPath, 'aviutl.exe'),
        '/old/aviutl',
      );
    });

    it('AviUtl が無いインストール先に変更すると、ショートカットを消す', async () => {
      await remove(path.join(installationPath, 'aviutl.exe'));
      config.setInstallationPath('/old/aviutl');
      await changeInstallationPath(ctx, inst);
      expect(mocks.removeAviUtlShortcut).toHaveBeenCalledWith(
        '/appdata',
        '/old/aviutl',
      );
    });

    it('zip 版ではショートカットを作りも消しもしない', async () => {
      mocks.isExeVersion.mockReturnValue(false);
      await changeInstallationPath(ctx, inst);
      expect(mocks.addAviUtlShortcut).not.toHaveBeenCalled();
      expect(mocks.removeAviUtlShortcut).not.toHaveBeenCalled();
    });

    it('記録済みの版は上書きしない', async () => {
      const ledger = await Ledger.load(installationPath);
      await ledger.setCore('aviutl', '1.00');

      await changeInstallationPath(ctx, inst);

      expect((await readJson(ledgerPath())).core).toEqual({ aviutl: '1.00' });
    });

    it('採認に失敗してもインストール先の変更は失敗しない(core で失敗するとパッケージは採認しない)', async () => {
      // apm.json の位置にディレクトリを置き、導入記録の読み書きを失敗させる
      await ensureDir(ledgerPath());

      await changeInstallationPath(ctx, inst);

      expect(config.getInstallationPath()).toBe(installationPath);
      // エラーの種類は OS で違う(Windows の rename は EPERM)ので、種類までは見ない
      expect(log.error).toHaveBeenCalledWith(expect.any(Error));
      expect(mocks.adoptManuallyInstalled).not.toHaveBeenCalled();
    });

    it('ショートカットの更新に失敗してもインストール先の変更は失敗しない', async () => {
      mocks.addAviUtlShortcut.mockImplementationOnce(() => {
        throw new Error('shortcut failed');
      });

      await changeInstallationPath(ctx, inst);

      expect(config.getInstallationPath()).toBe(installationPath);
      expect(log.error).toHaveBeenCalledWith(new Error('shortcut failed'));
    });

    it('core の更新確認のあとで、設定のインストール先の core を採認する', async () => {
      config.setInstallationPath(installationPath);

      await caller().checkLatestVersion();

      expect((await readJson(ledgerPath())).core).toEqual({ aviutl: '1.10' });
    });

    it('core の更新確認のあとの採認に失敗しても、更新確認は成功する', async () => {
      config.setInstallationPath(installationPath);
      await ensureDir(ledgerPath());

      await expect(caller().checkLatestVersion()).resolves.toBeUndefined();
    });
  });

  describe('installCoreProgram', () => {
    const coreInfo = {
      aviutl: {
        latestVersion: '1.10',
        files: [{ filename: 'aviutl.exe' }],
        releases: [
          {
            version: '1.10',
            url: 'https://example.com/aviutl110.zip',
            integrity: { archive: '', file: [] as string[] },
          },
        ],
      },
      exedit: { latestVersion: '0.92', files: [], releases: [] },
    };

    /**
     * Creates a real zip in Data/core containing an aviutl.exe.
     * @returns {Promise<string>} The path of the zip file.
     */
    const makeCoreZip = async () => {
      const coreDir = path.join(mocks.userDataDir.value, 'Data/core');
      await ensureDir(coreDir);
      const srcDir = await makeTempDir('apm-zipsrc-');
      await writeFile(path.join(srcDir, 'aviutl.exe'), 'dummy exe');
      const zipPath = path.join(coreDir, 'aviutl110.zip');
      execFileSync(path7za, ['a', zipPath, path.join(srcDir, '*')]);
      return zipPath;
    };

    it('バージョンデータが無ければ noVersionData', async () => {
      expect(await installCoreProgram(ctx, inst, 'aviutl', '1.10')).toBe(
        'noVersionData',
      );
    });

    it('指定したバージョンの release が無ければ、ダウンロードせずに noVersionData', async () => {
      await writeCachedCoreInfo(coreInfo);

      expect(await installCoreProgram(ctx, inst, 'aviutl', '1.00')).toBe(
        'noVersionData',
      );
      expect(mocks.downloadFile).not.toHaveBeenCalled();
    });

    it('http(s) 以外の url を持つ core.json からはダウンロードしない', async () => {
      const fileUrl = structuredClone(coreInfo);
      fileUrl.aviutl.releases[0].url = 'file:///etc/passwd';
      await writeCachedCoreInfo(fileUrl);

      expect(await installCoreProgram(ctx, inst, 'aviutl', '1.10')).toBe(
        'noVersionData',
      );
      expect(mocks.downloadFile).not.toHaveBeenCalled();
    });

    it('インストール先の外を指す filename を持つ core.json からはインストールしない', async () => {
      const escape = structuredClone(coreInfo);
      escape.aviutl.files[0].filename = '../aviutl.ini';
      await writeCachedCoreInfo(escape);

      expect(await installCoreProgram(ctx, inst, 'aviutl', '1.10')).toBe(
        'noVersionData',
      );
      expect(mocks.downloadFile).not.toHaveBeenCalled();
    });

    it('ダウンロード失敗は downloadFailed', async () => {
      await writeCachedCoreInfo(coreInfo);
      mocks.downloadFile.mockRejectedValueOnce(new Error('offline'));

      expect(await installCoreProgram(ctx, inst, 'aviutl', '1.10')).toBe(
        'downloadFailed',
      );
    });

    it('展開・配置に成功すると apm.json に記録して success', async () => {
      await writeCachedCoreInfo(coreInfo);
      mocks.downloadFile.mockResolvedValueOnce(await makeCoreZip());

      const result = await installCoreProgram(ctx, inst, 'aviutl', '1.10');

      expect(result).toBe('success');
      expect(await pathExists(path.join(installationPath, 'aviutl.exe'))).toBe(
        true,
      );
      expect(
        (await readJson(path.join(installationPath, 'apm.json'))).core.aviutl,
      ).toBe('1.10');
    });

    it('win32 ではインストールに成功するとショートカットを作る', async () => {
      config.setInstallationPath(installationPath);
      setPlatform('win32');
      mocks.isExeVersion.mockReturnValueOnce(true);
      await writeCachedCoreInfo(coreInfo);
      mocks.downloadFile.mockResolvedValueOnce(await makeCoreZip());

      await installCoreProgram(ctx, inst, 'aviutl', '1.10');

      expect(mocks.addAviUtlShortcut).toHaveBeenCalledWith(
        '/appdata',
        path.join(installationPath, 'aviutl.exe'),
        installationPath,
      );
    });

    it('integrity 不一致で中止を選ぶと corrupt', async () => {
      const withIntegrity = structuredClone(coreInfo);
      withIntegrity.aviutl.releases[0].integrity.archive =
        'sha384-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
      await writeCachedCoreInfo(withIntegrity);
      mocks.downloadFile.mockResolvedValueOnce(await makeCoreZip());
      // 0=再ダウンロード / 1=このままインストール / 2=中止
      mocks.showMessageBox.mockResolvedValueOnce({ response: 2 });

      expect(await installCoreProgram(ctx, inst, 'aviutl', '1.10')).toBe(
        'corrupt',
      );
    });

    it('integrity 不一致の再ダウンロードに失敗すると redownloadFailed', async () => {
      const withIntegrity = structuredClone(coreInfo);
      withIntegrity.aviutl.releases[0].integrity.archive =
        'sha384-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
      await writeCachedCoreInfo(withIntegrity);
      mocks.downloadFile.mockResolvedValueOnce(await makeCoreZip());
      mocks.showMessageBox.mockResolvedValueOnce({ response: 0 });
      mocks.downloadFile.mockRejectedValueOnce(new Error('offline'));

      expect(await installCoreProgram(ctx, inst, 'aviutl', '1.10')).toBe(
        'redownloadFailed',
      );
      expect(mocks.downloadFile).toHaveBeenLastCalledWith(
        win,
        'https://example.com/aviutl110.zip',
        { subDir: 'core' },
      );
    });

    it('integrity 不一致でも再ダウンロードで検証が通れば success', async () => {
      const zipPath = await makeCoreZip();
      const withIntegrity = structuredClone(coreInfo);
      withIntegrity.aviutl.releases[0].integrity.archive = fromData(
        await readFile(zipPath),
        { algorithms: ['sha384'] },
      ).toString();
      await writeCachedCoreInfo(withIntegrity);
      const corruptPath = path.join(
        mocks.userDataDir.value,
        'Data/core',
        'corrupt.zip',
      );
      await writeFile(corruptPath, 'tampered');
      mocks.downloadFile.mockResolvedValueOnce(corruptPath);
      mocks.showMessageBox.mockResolvedValueOnce({ response: 0 });
      mocks.downloadFile.mockResolvedValueOnce(zipPath);

      expect(await installCoreProgram(ctx, inst, 'aviutl', '1.10')).toBe(
        'success',
      );
      expect(await pathExists(path.join(installationPath, 'aviutl.exe'))).toBe(
        true,
      );
      expect(
        (await readJson(path.join(installationPath, 'apm.json'))).core.aviutl,
      ).toBe('1.10');
    });
  });

  describe('changeInstallationPath', () => {
    const modInfo = (dates: {
      scripts: string;
      core: string;
      packages: string;
    }) => ({
      scripts: [{ path: 's.json', modified: dates.scripts }],
      core: { path: 'core.json', modified: dates.core },
      packages: [{ path: 'p.json', modified: dates.packages }],
    });

    it('mod 情報が新しければ scripts・core・packages を再取得する', async () => {
      mocks.getInfo.mockResolvedValue(
        modInfo({
          scripts: '2026-01-02',
          core: '2026-01-02',
          packages: '2026-01-02',
        }),
      );
      config.modDate.setScripts(new Date('2026-01-01').getTime());
      config.modDate.setCore(new Date('2026-01-01').getTime());
      config.modDate.setPackages(new Date('2026-01-01').getTime());

      await changeInstallationPath(ctx, inst);

      expect(config.getInstallationPath()).toBe(installationPath);
      expect(mocks.migrationByFolder).toHaveBeenCalledOnce();
      expect(mocks.getScriptsList).toHaveBeenCalledWith(ctx, true);
      // core の再取得は checkCoreLatestVersion 経由の downloadFile で観測する
      expect(mocks.downloadFile).toHaveBeenCalledWith(
        win,
        'https://example.com/core.json',
        { subDir: 'core' },
      );
      expect(mocks.refreshPackagesList).toHaveBeenCalledWith(ctx, inst);
    });

    it.each([
      {
        title: '同じインストール先なら、packages.json の写しがないときだけ写す',
        before: 'same',
        loadCache: true,
      },
      {
        title: 'インストール先が変わったら、packages.json を写し直す',
        before: '/old/aviutl',
        loadCache: false,
      },
    ])(
      'mod 情報が古ければ何も再取得しない。$title',
      async ({ before, loadCache }) => {
        config.setInstallationPath(
          before === 'same' ? installationPath : before,
        );
        mocks.updateInfo.mockResolvedValueOnce(true);
        mocks.getInfo.mockResolvedValue(
          modInfo({
            scripts: '2026-01-01',
            core: '2026-01-01',
            packages: '2026-01-01',
          }),
        );
        config.modDate.setScripts(new Date('2026-01-02').getTime());
        config.modDate.setCore(new Date('2026-01-02').getTime());
        config.modDate.setPackages(new Date('2026-01-02').getTime());
        config.checkDate.setCore(new Date('2026-01-02').getTime());
        config.checkDate.setPackages(new Date('2026-01-02').getTime());

        await changeInstallationPath(ctx, inst);

        expect(mocks.getScriptsList).not.toHaveBeenCalled();
        expect(mocks.downloadFile).not.toHaveBeenCalled();
        expect(mocks.refreshPackagesList).not.toHaveBeenCalled();
        expect(mocks.copyLocalPackagesData).toHaveBeenCalledWith(ctx, inst, {
          loadCache,
        });
      },
    );

    describe('公開から 24 時間たつ前に取得した core・packages', () => {
      const modified = '2026-01-01';

      beforeEach(() => {
        mocks.getInfo.mockResolvedValue(
          modInfo({ scripts: modified, core: modified, packages: modified }),
        );
        config.modDate.setCore(new Date(modified).getTime());
        config.modDate.setPackages(new Date(modified).getTime());
        const anHourLater = new Date('2026-01-01T01:00:00Z').getTime();
        config.checkDate.setCore(anHourLater);
        config.checkDate.setPackages(anHourLater);
      });

      it('公開日時が同じでも再取得する', async () => {
        mocks.updateInfo.mockResolvedValueOnce(true);

        await changeInstallationPath(ctx, inst);

        expect(mocks.downloadFile).toHaveBeenCalledWith(
          win,
          'https://example.com/core.json',
          { subDir: 'core' },
        );
        expect(mocks.refreshPackagesList).toHaveBeenCalledWith(ctx, inst);
      });

      it('list.json を取得できなければ(オフラインなど)、再取得せず、packages.json の写しだけを確かめる', async () => {
        mocks.updateInfo.mockResolvedValueOnce(false);

        await changeInstallationPath(ctx, inst);

        expect(mocks.downloadFile).not.toHaveBeenCalled();
        expect(mocks.refreshPackagesList).not.toHaveBeenCalled();
        expect(mocks.copyLocalPackagesData).toHaveBeenCalled();
      });
    });

    it('途中で失敗したら config のインストール先を書き換えない', async () => {
      config.setInstallationPath('/old/aviutl');
      mocks.updateInfo.mockRejectedValueOnce(new Error('offline'));

      await expect(changeInstallationPath(ctx, inst)).rejects.toThrow(
        'offline',
      );

      // 先に確定させると、移行も再取得も済んでいないパスが config に残り、
      // 呼び出し側は失敗を受けて画面を更新しないので表示と食い違う
      expect(config.getInstallationPath()).toBe('/old/aviutl');
    });

    it('installationPath が存在しなければ migration も変換も行わない', async () => {
      mocks.getInfo.mockResolvedValue(
        modInfo({
          scripts: '2026-01-01',
          core: '2026-01-01',
          packages: '2026-01-01',
        }),
      );
      config.modDate.setScripts(new Date('2026-01-02').getTime());
      config.modDate.setCore(new Date('2026-01-02').getTime());
      config.modDate.setPackages(new Date('2026-01-02').getTime());
      config.checkDate.setCore(new Date('2026-01-02').getTime());
      config.checkDate.setPackages(new Date('2026-01-02').getTime());

      await changeInstallationPath(
        ctx,
        openInstallation(path.join(installationPath, 'not-exist')),
      );

      expect(mocks.migrationByFolder).not.toHaveBeenCalled();
      expect(mocks.convertPackageIds).not.toHaveBeenCalled();
    });

    it('変換辞書が更新されていれば convertPackageIds を呼ぶ', async () => {
      mocks.getInfo.mockResolvedValue({
        ...modInfo({
          scripts: '2026-01-01',
          core: '2026-01-01',
          packages: '2026-01-01',
        }),
        convert: { path: 'convert.json', modified: '2026-01-02' },
      });
      config.modDate.setScripts(new Date('2026-01-02').getTime());
      config.modDate.setCore(new Date('2026-01-02').getTime());
      config.modDate.setPackages(new Date('2026-01-02').getTime());
      config.checkDate.setCore(new Date('2026-01-02').getTime());
      config.checkDate.setPackages(new Date('2026-01-02').getTime());
      // apm.json が存在し convertMod が古い
      await writeJson(path.join(installationPath, 'apm.json'), {
        dataVersion: '3',
        core: {},
        packages: {},
        convertMod: new Date('2026-01-01').getTime(),
      });

      await changeInstallationPath(ctx, inst);

      expect(mocks.convertPackageIds).toHaveBeenCalledWith(
        ctx,
        inst,
        new Date('2026-01-02').getTime(),
      );
    });
  });
});
