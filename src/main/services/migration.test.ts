import * as os from 'node:os';
import path from 'node:path';
import type { BrowserWindow } from 'electron';
import {
  ensureDir,
  mkdtemp,
  pathExists,
  readJson,
  remove,
  writeFile,
  writeJson,
} from 'fs-extra';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Config from '../Config';
import { openInstallation, type Installation } from '../installation';
import { migrationByFolder, migrationGlobal } from './migration';

const OLD_DEFAULT_DATA_URL =
  'https://cdn.jsdelivr.net/gh/team-apm/apm-data@main/data/';

const PACKAGES_XML = `<?xml version="1.0" encoding="utf-8"?>
<packages>
  <package>
    <id>script_old</id>
    <name>スクリプト</name>
    <downloadURL>https://example.com/s.zip</downloadURL>
    <latestVersion>1</latestVersion>
    <files>
      <file>script/s.anm</file>
    </files>
  </package>
</packages>
`;

const mocks = vi.hoisted(() => ({
  userDataDir: { value: '' },
  // 引数の型を書くのは、案内文言のアサーションで mock.calls[0][0] を
  // 読むため(引数なしで宣言すると calls が空タプルになる)
  showMessageBox: vi.fn<
    (options: {
      message: string;
      type: string;
    }) => Promise<{ response: number }>
  >(async () => ({ response: 0 })),
  downloadFile: vi.fn(async () => '/backup/copy'),
}));

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => {
      if (name !== 'userData') throw new Error(`Unexpected getPath: ${name}`);
      return mocks.userDataDir.value;
    },
  },
  dialog: { showMessageBox: mocks.showMessageBox },
  BrowserWindow: class {},
}));
vi.mock('electron-log/main', () => ({
  default: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('./download', () => ({ downloadFile: mocks.downloadFile }));

const win = {} as BrowserWindow;

/**
 * migration サービスのテスト。
 * 契約は「入力の版(v1 = dataVersion キー無し / v2)が何であれ、出力は v3 の
 * 正規形」。段(1→2→3)は踏まないので、中間状態ではなく最終状態を固定する。
 */
describe('migration service', () => {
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

  const dataPath = (...segments: string[]) =>
    path.join(mocks.userDataDir.value, 'Data', ...segments);

  beforeEach(async () => {
    vi.clearAllMocks();
    mocks.userDataDir.value = await makeTempDir('apm-userdata-');
    installationPath = await makeTempDir('apm-inst-');
    config = new Config({ cwd: await makeTempDir('apm-config-') });
    ctx = { win, config };
    inst = openInstallation(installationPath);
  });

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => remove(dir)));
  });

  describe('migrationGlobal', () => {
    it('初回起動(main 未設定)は dataVersion 3 を書いて終わる', async () => {
      await migrationGlobal(ctx);

      expect(config.getDataVersion()).toBe('3');
      expect(mocks.showMessageBox).not.toHaveBeenCalled();
      expect(mocks.downloadFile).not.toHaveBeenCalled();
    });

    it('dataVersion 3 済みなら何もしない', async () => {
      config.dataUrl.setMain('https://example.com/v3/');
      config.setDataVersion('3');

      await migrationGlobal(ctx);

      expect(config.dataUrl.getMain()).toBe('https://example.com/v3/');
      expect(mocks.showMessageBox).not.toHaveBeenCalled();
    });

    it('v2 からは dataURL・更新日時をリセットして 3 にし、案内ダイアログを出す', async () => {
      config.dataUrl.setMain('https://example.com/custom/');
      config.setDataVersion('2');
      config.modDate.setCore(1000);
      config.checkDate.setCore(2000);

      await migrationGlobal(ctx);

      expect(config.getDataVersion()).toBe('3');
      expect(config.dataUrl.hasMain()).toBe(false);
      expect(config.modDate.hasCore()).toBe(false);
      expect(config.checkDate.hasCore()).toBe(false);
      expect(mocks.showMessageBox).toHaveBeenCalledOnce();
    });

    it('v1(dataVersion キー無し)からも確認なしで同じ最終状態になる', async () => {
      config.dataUrl.setMain(OLD_DEFAULT_DATA_URL);

      await migrationGlobal(ctx);

      expect(config.getDataVersion()).toBe('3');
      expect(config.dataUrl.hasMain()).toBe(false);
      // 移行するかどうかを尋ねず、結果の案内を 1 回出すだけ
      expect(mocks.showMessageBox).toHaveBeenCalledOnce();
    });

    it('案内ダイアログに移行前のデータ取得先を載せる', async () => {
      config.dataUrl.setMain('https://example.com/custom-v1/');

      await migrationGlobal(ctx);

      expect(mocks.showMessageBox.mock.calls[0][0]).toMatchObject({
        message: expect.stringContaining('https://example.com/custom-v1/'),
      });
    });

    it('リセットの前に config.json を退避する', async () => {
      config.dataUrl.setMain(OLD_DEFAULT_DATA_URL);

      await migrationGlobal(ctx);

      expect(mocks.downloadFile).toHaveBeenCalledWith(
        win,
        path.join(mocks.userDataDir.value, 'config.json'),
        { subDir: 'migration' },
      );
    });

    it('config.json を退避できなければ throw し、データ取得先を消さない', async () => {
      config.dataUrl.setMain('https://example.com/custom/');
      config.setDataVersion('2');
      mocks.downloadFile.mockRejectedValueOnce(new Error('disk full'));

      await expect(migrationGlobal(ctx)).rejects.toThrow('disk full');

      expect(config.dataUrl.getMain()).toBe('https://example.com/custom/');
      expect(config.getDataVersion()).toBe('2');
    });

    it('v3 が読まないキャッシュだけを消す', async () => {
      config.dataUrl.setMain(OLD_DEFAULT_DATA_URL);
      await ensureDir(dataPath('core'));
      await ensureDir(dataPath('package'));
      await writeFile(dataPath('mod.xml'), '');
      await writeFile(dataPath('core', 'core.xml'), '');
      await writeFile(dataPath('package', 'aaa_packages_list.xml'), '');
      await writeFile(dataPath('package', 'bbb_packages.xml'), '');
      await writeFile(dataPath('package', 'ccc_packages.json'), '');
      await writeFile(dataPath('list.json'), '');

      await migrationGlobal(ctx);

      expect(await pathExists(dataPath('mod.xml'))).toBe(false);
      expect(await pathExists(dataPath('core', 'core.xml'))).toBe(false);
      expect(
        await pathExists(dataPath('package', 'aaa_packages_list.xml')),
      ).toBe(false);
      expect(await pathExists(dataPath('package', 'bbb_packages.xml'))).toBe(
        false,
      );
      // v3 が読むものは残す
      expect(await pathExists(dataPath('package', 'ccc_packages.json'))).toBe(
        true,
      );
      expect(await pathExists(dataPath('list.json'))).toBe(true);
    });

    it('キャッシュのディレクトリが無くても移行できる', async () => {
      // 一度も取得していないと Data/package ごと存在しない
      config.dataUrl.setMain(OLD_DEFAULT_DATA_URL);

      await migrationGlobal(ctx);

      expect(config.getDataVersion()).toBe('3');
    });
  });

  describe('migrationByFolder', () => {
    const writeLedger = (ledger: object) =>
      writeJson(path.join(installationPath, 'apm.json'), ledger);
    const readLedger = () => readJson(path.join(installationPath, 'apm.json'));

    it('apm.json が無ければ何もしない', async () => {
      await migrationByFolder(ctx, inst);

      expect(await pathExists(path.join(installationPath, 'apm.json'))).toBe(
        false,
      );
      expect(mocks.downloadFile).not.toHaveBeenCalled();
    });

    it('v1 の apm.json は repository を落として v3 になる', async () => {
      await writeLedger({
        core: {},
        packages: {
          'author/pkg': {
            id: 'author/pkg',
            version: '1.0',
            repository: `${OLD_DEFAULT_DATA_URL}packages_list.xml`,
          },
        },
      });

      await migrationByFolder(ctx, inst);

      const ledger = await readLedger();
      expect(ledger.dataVersion).toBe('3');
      expect(ledger.packages['author/pkg'].repository).toBeUndefined();
      expect(ledger.packages['author/pkg'].version).toBe('1.0');
      // 段を踏まないのでバックアップは 1 回だけ
      expect(mocks.downloadFile).toHaveBeenCalledOnce();
    });

    it('v2 の packages.xml は packages.json へ変換される', async () => {
      await writeLedger({
        dataVersion: '2',
        core: {},
        packages: {
          script_old: { id: 'script_old', version: '1', repository: 'x' },
        },
      });
      await writeFile(
        path.join(installationPath, 'packages.xml'),
        PACKAGES_XML,
      );

      await migrationByFolder(ctx, inst);

      expect((await readLedger()).dataVersion).toBe('3');
      const converted = await readJson(inst.localRepoPath);
      expect(converted.packages).toHaveLength(1);
      expect(converted.packages[0].id).toBe('script_old');
    });

    it('v1 の packages_list.xml も同じ変換に流れる(リネームを経由しない)', async () => {
      await writeLedger({ core: {}, packages: {} });
      await writeFile(
        path.join(installationPath, 'packages_list.xml'),
        PACKAGES_XML,
      );

      await migrationByFolder(ctx, inst);

      const converted = await readJson(inst.localRepoPath);
      expect(converted.packages[0].id).toBe('script_old');
      // 元のファイルは消さずに残す
      expect(
        await pathExists(path.join(installationPath, 'packages_list.xml')),
      ).toBe(true);
    });

    it('ローカルリポジトリが壊れていても apm.json は v3 まで進み、エラーを知らせる', async () => {
      await writeLedger({
        core: {},
        packages: { 'author/pkg': { id: 'author/pkg', version: '1.0' } },
      });
      await writeFile(
        path.join(installationPath, 'packages.xml'),
        '<packages><package>壊れている',
      );

      await migrationByFolder(ctx, inst);

      expect((await readLedger()).dataVersion).toBe('3');
      expect(await pathExists(inst.localRepoPath)).toBe(false);
      expect(mocks.showMessageBox).toHaveBeenCalledOnce();
      expect(mocks.showMessageBox.mock.calls[0][0]).toMatchObject({
        type: 'error',
      });
    });

    it('バックアップを取れなかったときは apm.json を書き換えない', async () => {
      mocks.downloadFile.mockRejectedValueOnce(new Error('disk full'));
      await writeLedger({
        core: {},
        packages: { 'author/pkg': { id: 'author/pkg', repository: 'x' } },
      });

      await expect(migrationByFolder(ctx, inst)).rejects.toThrow('disk full');

      const ledger = await readLedger();
      expect(ledger.dataVersion).toBeUndefined();
      expect(ledger.packages['author/pkg'].repository).toBe('x');
    });

    it('packages キーの無い v1 の apm.json は空の packages で v3 になる', async () => {
      await writeLedger({ core: {} });

      await migrationByFolder(ctx, inst);

      expect(await readLedger()).toEqual({
        core: {},
        packages: {},
        dataVersion: '3',
      });
    });

    it('v3 済みの apm.json には触れない', async () => {
      await writeLedger({ dataVersion: '3', core: {}, packages: {} });

      await migrationByFolder(ctx, inst);

      expect(mocks.downloadFile).not.toHaveBeenCalled();
    });
  });
});
