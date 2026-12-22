import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readJson,
  remove,
  writeFile,
} from 'fs-extra';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Config, { moveBrokenConfigAside } from './Config';

/**
 * Config(electron-store ラッパー)の特性化テスト。
 * シングルトン化の前準備として、現行の挙動を仕様として固定する。
 * electron-store は絶対パスの cwd を渡すと electron 非依存で動作する。
 */
describe('Config', () => {
  const tempDirs: string[] = [];

  const makeCwd = async (): Promise<string> => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'apm-config-'));
    tempDirs.push(dir);
    return dir;
  };

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => remove(dir)));
  });

  describe('既定値', () => {
    it('未設定のキーは has が false で、get は既定値を返す', async () => {
      const config = new Config({ cwd: await makeCwd() });

      expect(config.hasDataVersion()).toBe(false);
      expect(config.getDataVersion()).toBe('3');

      expect(config.hasInstallationPath()).toBe(false);
      expect(config.getInstallationPath()).toBe('');

      expect(config.dataUrl.hasMain()).toBe(false);
      expect(config.dataUrl.getMain()).toBe('');
      expect(config.dataUrl.hasExtra()).toBe(false);
      expect(config.dataUrl.getExtra()).toBe('');
      expect(config.dataUrl.hasPackages()).toBe(false);
      expect(config.dataUrl.getPackages()).toEqual([]);

      expect(config.modDate.hasCore()).toBe(false);
      expect(config.modDate.getCore()).toBe(0);
      expect(config.modDate.hasPackages()).toBe(false);
      expect(config.modDate.getPackages()).toBe(0);
      expect(config.modDate.hasScripts()).toBe(false);
      expect(config.modDate.getScripts()).toBe(0);

      expect(config.checkDate.hasCore()).toBe(false);
      expect(config.checkDate.getCore()).toBe(0);
      expect(config.checkDate.hasPackages()).toBe(false);
      expect(config.checkDate.getPackages()).toBe(0);

      expect(config.hasAutoUpdate()).toBe(false);
      expect(config.getAutoUpdate()).toBe('notify');

      expect(config.hasZoomFactor()).toBe(false);
      // 拡大率は select の option 値(パーセント文字列)で保存される
      expect(config.getZoomFactor()).toBe('100');
    });
  });

  describe('set / get', () => {
    it('set した値が get で返り、has が true になる', async () => {
      const config = new Config({ cwd: await makeCwd() });

      config.setDataVersion('2');
      expect(config.hasDataVersion()).toBe(true);
      expect(config.getDataVersion()).toBe('2');

      config.setInstallationPath('C:\\aviutl');
      expect(config.getInstallationPath()).toBe('C:\\aviutl');

      config.setAutoUpdate('download');
      expect(config.getAutoUpdate()).toBe('download');

      config.setZoomFactor('125');
      expect(config.getZoomFactor()).toBe('125');

      config.dataUrl.setMain('https://example.com/data/');
      config.dataUrl.setExtra('https://example.com/extra/');
      config.dataUrl.setPackages(['https://example.com/packages.json']);
      expect(config.dataUrl.getMain()).toBe('https://example.com/data/');
      expect(config.dataUrl.getExtra()).toBe('https://example.com/extra/');
      expect(config.dataUrl.getPackages()).toEqual([
        'https://example.com/packages.json',
      ]);

      config.modDate.setCore(100);
      config.modDate.setPackages(200);
      config.modDate.setScripts(300);
      expect(config.modDate.getCore()).toBe(100);
      expect(config.modDate.getPackages()).toBe(200);
      expect(config.modDate.getScripts()).toBe(300);

      config.checkDate.setCore(400);
      config.checkDate.setPackages(500);
      expect(config.checkDate.getCore()).toBe(400);
      expect(config.checkDate.getPackages()).toBe(500);
    });
  });

  describe('永続化', () => {
    it('cwd 直下の config.json にネストした JSON として即座に書き込まれる', async () => {
      const cwd = await makeCwd();
      const config = new Config({ cwd });

      config.dataUrl.setMain('https://example.com/data/');
      config.modDate.setCore(123);

      // ドット区切りのキーはフラットな 'dataURL.main' ではなく入れ子で保存される
      const stored = await readJson(path.join(cwd, 'config.json'));
      expect(stored).toEqual({
        dataURL: { main: 'https://example.com/data/' },
        modDate: { core: 123 },
      });
    });

    it('同じ cwd を指す別インスタンスから書き込みが見える(状態はディスク共有)', async () => {
      const cwd = await makeCwd();
      const first = new Config({ cwd });
      const second = new Config({ cwd });

      first.setInstallationPath('C:\\aviutl');

      // インスタンスはメモリ上の状態を持たず、get のたびにディスクを読む。
      // シングルトン化はこの「複数インスタンスでも同期する」挙動を壊さないこと
      expect(second.hasInstallationPath()).toBe(true);
      expect(second.getInstallationPath()).toBe('C:\\aviutl');
    });
  });

  describe('壊れた config.json', () => {
    it.each([
      ['途中で切れた', '{\n\t"installationPath": "C:\\\\avi'],
      ['空の', ''],
    ])(
      '%s config.json は中身を変えずに別名で残し、初期設定で読み書きできるようにする',
      async (_, broken) => {
        const cwd = await makeCwd();
        await writeFile(path.join(cwd, 'config.json'), broken);

        const movedTo = moveBrokenConfigAside(cwd);

        expect(await readFile(movedTo!, 'utf8')).toBe(broken);
        const config = new Config({ cwd });
        expect(config.hasInstallationPath()).toBe(false);
        config.setInstallationPath('C:\\aviutl');
        expect(await readJson(path.join(cwd, 'config.json'))).toEqual({
          installationPath: 'C:\\aviutl',
        });
      },
    );

    it('もう一度壊れても、前に残したファイルを上書きしない', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        const cwd = await makeCwd();
        const breakConfig = async (content: string, time: string) => {
          vi.setSystemTime(new Date(time));
          await writeFile(path.join(cwd, 'config.json'), content);
          return moveBrokenConfigAside(cwd);
        };

        const first = await breakConfig('{"a', '2026-01-02T03:04:05.678Z');
        const second = await breakConfig('{"b', '2026-01-02T03:04:05.679Z');

        await expect(
          breakConfig('{"c', '2026-01-02T03:04:05.679Z'),
        ).rejects.toThrow('already exists');

        expect(await readFile(first!, 'utf8')).toBe('{"a');
        expect(await readFile(second!, 'utf8')).toBe('{"b');
      } finally {
        vi.useRealTimers();
      }
    });

    it('JSON として読める config.json と、まだ無い config.json には何もしない', async () => {
      const cwd = await makeCwd();
      expect(moveBrokenConfigAside(cwd)).toBeUndefined();
      expect(await readdir(cwd)).toEqual([]);

      const content = '{"installationPath":"C:\\\\aviutl"}';
      await writeFile(path.join(cwd, 'config.json'), content);
      expect(moveBrokenConfigAside(cwd)).toBeUndefined();
      expect(await readdir(cwd)).toEqual(['config.json']);
      expect(await readFile(path.join(cwd, 'config.json'), 'utf8')).toBe(
        content,
      );
    });

    it('構文エラー以外の理由で読めないときは、動かさずに例外を投げる', async () => {
      const cwd = await makeCwd();
      await mkdir(path.join(cwd, 'config.json'));

      expect(() => moveBrokenConfigAside(cwd)).toThrow(/^E[A-Z]+:/);
      expect(await readdir(cwd)).toEqual(['config.json']);
    });
  });
});
