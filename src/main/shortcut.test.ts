import { readFileSync, writeFileSync } from 'node:fs';
import * as os from 'node:os';
import path from 'node:path';
import {
  ensureDir,
  mkdtemp,
  outputFile,
  outputJson,
  pathExists,
  readFile,
  readJson,
  remove,
} from 'fs-extra';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addAviUtlShortcut,
  removeAviUtlShortcut,
  removeFormerApmShortcut,
} from './shortcut';

// .lnk は Windows でしか読み書きできないため、中身を JSON で代用する
vi.mock('electron', () => ({
  shell: {
    readShortcutLink: (file: string) =>
      JSON.parse(readFileSync(file, 'utf-8')) as unknown,
    writeShortcutLink: (file: string, options: unknown) => {
      writeFileSync(file, JSON.stringify(options));
      return true;
    },
  },
}));

describe('AviUtl のショートカット', () => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
  let appData: string;
  let link: string;
  const installationPath = path.join(path.sep, 'apm', 'aviutl');
  const apmTarget = path.join(installationPath, 'aviutl.exe');
  const userTarget = path.join(path.sep, 'my', 'aviutl', 'aviutl.exe');

  const readTarget = async () =>
    (JSON.parse(await readFile(link, 'utf-8')) as { target: string }).target;

  beforeEach(async () => {
    Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
    appData = await mkdtemp(path.join(os.tmpdir(), 'apm-shortcut-'));
    link = path.join(
      appData,
      'Microsoft/Windows/Start Menu/Programs/AviUtl.lnk',
    );
    await outputFile(path.join(path.dirname(link), 'other.lnk'), '');
  });

  afterEach(async () => {
    Object.defineProperty(process, 'platform', platform);
    await remove(appData);
  });

  describe('削除', () => {
    it('apm のインストール先を指すショートカットは消す', async () => {
      await outputJson(link, { target: apmTarget });
      removeAviUtlShortcut(appData, installationPath);
      expect(await pathExists(link)).toBe(false);
    });

    it('大文字と小文字だけが違うパスは同じインストール先とみなして消す', async () => {
      await outputJson(link, { target: apmTarget.toUpperCase() });
      removeAviUtlShortcut(appData, installationPath);
      expect(await pathExists(link)).toBe(false);
    });

    it('ほかの場所を指すショートカットは残す', async () => {
      await outputJson(link, { target: userTarget });
      removeAviUtlShortcut(appData, installationPath);
      expect(await readTarget()).toBe(userTarget);
    });

    it('インストール先が未設定なら残す', async () => {
      await outputJson(link, { target: userTarget });
      removeAviUtlShortcut(appData, '');
      expect(await readTarget()).toBe(userTarget);
    });

    it('ショートカットが無ければ何もしない', () => {
      expect(() =>
        removeAviUtlShortcut(appData, installationPath),
      ).not.toThrow();
    });
  });

  describe('作成', () => {
    it('ショートカットが無ければ作る', async () => {
      addAviUtlShortcut(appData, apmTarget, installationPath);
      expect(await readTarget()).toBe(apmTarget);
    });

    it('変更前のインストール先を指すショートカットは、新しいインストール先に書き換える', async () => {
      const newTarget = path.join(path.sep, 'new', 'aviutl.exe');
      await outputJson(link, { target: apmTarget });
      addAviUtlShortcut(appData, newTarget, installationPath);
      expect(await readTarget()).toBe(newTarget);
    });

    it('すでに同じ aviutl.exe を指すショートカットは、引数などを残す', async () => {
      const shortcut = { target: apmTarget, args: '-custom' };
      await outputJson(link, shortcut);
      addAviUtlShortcut(appData, apmTarget, installationPath);
      expect(await readJson(link)).toEqual(shortcut);
    });

    it('ほかの場所を指すショートカットは上書きしない', async () => {
      await outputJson(link, { target: userTarget });
      addAviUtlShortcut(appData, apmTarget, installationPath);
      expect(await readTarget()).toBe(userTarget);
    });
  });
});

describe('v3.16.0 までの apm のショートカット', () => {
  let appData: string;
  let folder: string;
  let link: string;

  beforeEach(async () => {
    appData = await mkdtemp(path.join(os.tmpdir(), 'apm-shortcut-'));
    folder = path.join(
      appData,
      'Microsoft/Windows/Start Menu/Programs/ato lash',
    );
    link = path.join(folder, 'AviUtl Package Manager.lnk');
  });

  afterEach(async () => {
    await remove(appData);
  });

  it('ショートカットをフォルダごと消す', async () => {
    await outputFile(link, '');
    removeFormerApmShortcut(appData);
    expect(await pathExists(folder)).toBe(false);
    expect(await pathExists(path.dirname(folder))).toBe(true);
  });

  it('ショートカットがなく空のフォルダだけが残っていれば、フォルダを消す', async () => {
    await ensureDir(folder);
    removeFormerApmShortcut(appData);
    expect(await pathExists(folder)).toBe(false);
  });

  it('フォルダにほかのファイルがあれば、ショートカットだけを消す', async () => {
    const other = path.join(folder, 'other.lnk');
    await outputFile(link, '');
    await outputFile(other, '');
    removeFormerApmShortcut(appData);
    expect(await pathExists(link)).toBe(false);
    expect(await pathExists(other)).toBe(true);
  });

  it('フォルダがなければ何もしない', () => {
    expect(() => removeFormerApmShortcut(appData)).not.toThrow();
  });
});
