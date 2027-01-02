import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ElectronApplication, Locator, Page } from '@playwright/test';
import type { MessageBoxOptions } from 'electron';
import {
  createZip,
  MODIFIED,
  serveFixtures,
  ssriOf,
  writeDataSet,
} from '../fixtures';
import { test as base, expect as baseExpect, getMainWindow } from '../helpers';

// src/ のモジュールや tRPC の手続き名は使わない。実装を作り直したあとも、同じ
// テストで結果を比べるため。
// 題名が [約束違反] で始まるテストは、望ましくない今の動作をそのまま固定している。
// 動作を直すときは、テストの期待値をコメントの「望ましい動作」に書き換える。

export const expect = baseExpect.configure({ timeout: 60_000 });

/**
 * Relative paths (separated by `/`) and their contents.
 * A key ending with `/` is an empty folder. Objects are written as JSON.
 */
export type Folder = Record<string, unknown>;

type Archive = { url: string; integrity: string };

export type Contract = {
  /** The catalog, keyed by name. The id is `e2e/{name}`. */
  packages?: Record<
    string,
    {
      files: object[];
      archive?: Folder;
      /** Replaces ASCII names in the archive with bytes (latin1) of the same length. */
      rawNames?: Record<string, string>;
      [field: string]: unknown;
    }
  >;
  /** Data files that replace the default ones of the catalog. */
  data?: (publish: (files: Folder) => Archive) => Folder;
  /** The installation folder before the launch. */
  before?: Folder;
  /** Every dialog expected, in order: a part of the message and the button to press. */
  dialogs?: [message: string, button: string][];
  operate?: (apm: Apm) => Promise<void>;
  /** The whole installation folder after the operation. */
  after: Folder;
};

export type Apm = {
  app: ElectronApplication;
  window: Page;
  row: (name: string) => Locator;
  /** The files shown as belonging to no package. */
  strayFiles: Locator;
  /** Selects the package, presses the button, and waits for its message. */
  install: (name: string, message?: string) => Promise<void>;
  uninstall: (name: string, message?: string) => Promise<void>;
};

/**
 * Returns the contents of an apm.json whose id conversion is up to date.
 * @param {Record<string, unknown>} versions - The recorded versions by package id.
 * @param {object} [rest] - Fields that replace the default ones.
 * @returns {object} The contents of apm.json.
 */
export const ledger = (versions: Record<string, unknown>, rest = {}) => ({
  dataVersion: '3',
  core: {},
  packages: Object.fromEntries(
    Object.entries(versions).map(([id, version]) => [id, { id, version }]),
  ),
  convertMod: Date.parse(MODIFIED),
  ...rest,
});

/**
 * Writes the folder.
 * @param {string} dir - The destination directory.
 * @param {Folder} folder - The files to write.
 */
function writeFolder(dir: string, folder: Folder) {
  mkdirSync(dir, { recursive: true });
  for (const [name, content] of Object.entries(folder)) {
    const file = path.join(dir, name);
    if (name.endsWith('/')) {
      mkdirSync(file, { recursive: true });
      continue;
    }
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(
      file,
      typeof content === 'string' ? content : JSON.stringify(content),
    );
  }
}

/**
 * Reads the folder. apm.json and packages.json are parsed. The timestamp of a
 * set-aside apm.json becomes `*`, with one more `*` for each further file.
 * @param {string} dir - The directory to read.
 * @returns {Folder} The files in the directory.
 */
function readFolder(dir: string): Folder {
  const folder: Folder = {};
  for (const entry of readdirSync(dir, {
    recursive: true,
    withFileTypes: true,
  })) {
    const file = path.join(entry.parentPath, entry.name);
    const name = path.relative(dir, file).replaceAll(path.sep, '/');
    if (entry.isDirectory()) {
      if (readdirSync(file).length === 0) folder[`${name}/`] = null;
      continue;
    }
    const text = readFileSync(file, 'utf8');
    let key = name.replace(/\.broken-.*/, '.broken-*');
    while (key in folder) key += '*';
    if (name === 'apm.json') folder[key] = JSON.parse(text);
    else if (name === 'packages.json')
      // 省いた項目と false や null の項目は同じ意味なので、違いとして扱わない
      folder[key] = JSON.parse(text, (_key, value) =>
        value === false || value === null ? undefined : value,
      );
    else folder[key] = text;
  }
  return folder;
}

/**
 * Blocks the network except for the loopback address, answers the message
 * boxes instead of the user, and records their messages and pressed buttons.
 * @param {ElectronApplication} app - The launched Electron application.
 * @param {string[]} buttons - The labels of the buttons to press, in order.
 * @returns {Promise<() => Promise<[string, string | undefined][]>>} A function returning the messages shown so far and the buttons pressed.
 */
export async function isolate(app: ElectronApplication, buttons: string[]) {
  // webRequest や protocol.handle で止めないのは、webContents.downloadURL の
  // 通信がどちらも通らず、外へ出てしまうため
  await app.evaluate(({ app, session }) => {
    const proxy = { proxyRules: 'http://127.0.0.1:9' };
    app.on('session-created', (created) => void created.setProxy(proxy));
    return session.defaultSession.setProxy(proxy);
  });
  const shown = await app.evaluateHandle(({ dialog }, buttons) => {
    const shown: [string, string | undefined][] = [];
    dialog.showMessageBox = (...args: unknown[]) => {
      const options = args.at(-1) as MessageBoxOptions;
      const labels = options.buttons ?? ['OK'];
      const pressed = labels.indexOf(buttons[shown.length]);
      shown.push([options.message, labels[pressed]]);
      // 予定外のダイアログにも返事をする。返さないと、何が表示されたか
      // 分からないままタイムアウトする
      return Promise.resolve({
        response: pressed === -1 ? (options.cancelId ?? 0) : pressed,
        checkboxChecked: false,
      });
    };
    return shown;
  }, buttons);
  return () => shown.jsonValue();
}

export const test = base.extend<{
  /** Launches apm in the `before` state, operates it, and compares the result with `after`. */
  contract: (contract: Contract) => Promise<void>;
}>({
  contract: async ({ cleanup, launchApp }, use) => {
    await use(async (c) => {
      const workDir = mkdtempSync(path.join(tmpdir(), 'apm-e2e-contract-'));
      cleanup(() => rmSync(workDir, { recursive: true, force: true }));
      const dataDir = path.join(workDir, 'data');
      const installationPath = path.join(workDir, 'aviutl');
      writeFolder(installationPath, c.before ?? { 'apm.json': ledger({}) });

      const { baseUrl, close } = await serveFixtures(dataDir);
      cleanup(close);
      let archives = 0;
      const publish = (
        files: Folder,
        rawNames: Record<string, string> = {},
      ): Archive => {
        const name = `archive${++archives}`;
        const zipPath = path.join(dataDir, 'files', `${name}.zip`);
        writeFolder(path.join(workDir, name), files);
        createZip(zipPath, path.join(workDir, name), {});
        // 7za に cp932 で書かせないのは、macOS では文字コードを指定しても
        // UTF-8 で書くため
        for (const [ascii, raw] of Object.entries(rawNames))
          writeFileSync(
            zipPath,
            readFileSync(zipPath, 'latin1').replaceAll(ascii, raw),
            'latin1',
          );
        return {
          url: `${baseUrl}/files/${name}.zip`,
          integrity: ssriOf(zipPath),
        };
      };
      writeDataSet(dataDir, {
        packages: Object.entries(c.packages ?? {}).map(
          ([name, { archive = { 'readme.txt': '' }, rawNames, ...info }]) => {
            const { url, integrity } = publish(archive, rawNames);
            return {
              id: `e2e/${name}`,
              name,
              overview: '',
              description: '',
              developer: 'apm-e2e',
              pageURL: `${baseUrl}/`,
              downloadURLs: [url],
              latestVersion: '1.0',
              releases: [
                {
                  version: info.latestVersion ?? '1.0',
                  integrity: { archive: integrity, file: [] },
                },
              ],
              ...info,
            };
          },
        ),
      });
      writeFolder(dataDir, c.data?.(publish) ?? {});

      const app = await launchApp({
        config: {
          dataVersion: '3',
          installationPath,
          dataURL: { main: baseUrl, extra: '' },
          autoUpdate: 'disable',
        },
      });
      const dialogs = c.dialogs ?? [];
      const shownDialogs = await isolate(
        app,
        dialogs.map(([, button]) => button),
      );
      const window = await getMainWindow(app);
      await expect(window.locator('#installation-path')).toHaveValue(
        installationPath,
        { timeout: 120_000 },
      );
      await window.getByRole('tab', { name: 'プラグイン&スクリプト' }).click();

      const nameIn = (row: Locator | Page, name: string) =>
        row.getByText(name, { exact: true });
      const row = (name: string) =>
        window.locator('#packages-list li', { has: nameIn(window, name) });
      const press = async (button: string, name: string, message: string) => {
        // 行の中央を押さないのは、選択中の行だと pageURL のリンクに重なり、
        // 既定のブラウザが開くことがあるため
        await nameIn(row(name), name).first().click();
        await window.locator(button).click();
        await expect(window.locator(button)).toHaveText(message);
      };
      await c.operate?.({
        app,
        window,
        row,
        strayFiles: window.locator('#packages-list2 li'),
        install: (name, message = 'インストール完了') =>
          press('#install-package', name, message),
        uninstall: (name, message = 'アンインストール完了') =>
          press('#uninstall-package', name, message),
      });

      // 1回だけ読んで比べないのは、画面の表示のあともファイルの書き込みが
      // 続く実装があるため。書きかけの JSON を読んだときも読みなおす
      await expect
        .poll(() => {
          try {
            return readFolder(installationPath);
          } catch (e) {
            return e;
          }
        })
        .toEqual(c.after);
      expect(await shownDialogs()).toEqual(
        dialogs.map(([message, button]) => [
          expect.stringContaining(message),
          button,
        ]),
      );
    });
  },
});

/**
 * Reads every JSON file in the userData folder, where apm sets aside the files
 * it migrates.
 * @param {ElectronApplication} app - The launched Electron application.
 * @returns {Promise<unknown[]>} The parsed contents of the files.
 */
export async function readUserDataJson(app: ElectronApplication) {
  const dir = await app.evaluate(({ app }) => app.getPath('userData'));
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.json'))
    .map((file) => JSON.parse(readFileSync(path.join(dir, file), 'utf8')));
}
