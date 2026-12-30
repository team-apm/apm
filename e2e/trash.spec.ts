import { execFileSync, spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createZip, serveFixtures, writeDataSet } from './fixtures';
import { expect, getMainWindow, test } from './helpers';

// Windows のごみ箱の失敗は、実物でしか確かめられない。管理共有を使うので CI に限る
test.skip(process.platform !== 'win32' || !process.env.CI);

type Fixtures = Pick<
  Parameters<Parameters<typeof test>[2]>[0],
  'cleanup' | 'launchApp'
>;

/**
 * Launches the app with a manually installed plugin (plugins/a.auf), and
 * uninstalls or updates it.
 * @param {Fixtures} fixtures - The test fixtures.
 * @param {object} options - Options.
 * @param {(local: string) => string} options.toInstallationPath - Converts the local path of the installation.
 * @param {'uninstall' | 'install'} options.operation - The button to click.
 * @param {object[]} options.extraFiles - The files of the package other than plugins/a.auf.
 * @param {(local: string) => void} options.prepare - Runs before the launch.
 * @param {(file: string) => Promise<void>} options.beforeUninstall - Runs just before the uninstallation.
 * @param {number} options.response - The button to press in every dialog.
 * @returns {Promise<object>} The local path of the plugins folder, the messages of the dialogs, and the text of the button.
 */
async function run(
  { cleanup, launchApp }: Fixtures,
  {
    toInstallationPath = (local) => local,
    operation = 'uninstall',
    extraFiles = [],
    prepare = () => {},
    beforeUninstall = async () => {},
    response = 0,
  }: {
    toInstallationPath?: (local: string) => string;
    operation?: 'uninstall' | 'install';
    extraFiles?: object[];
    prepare?: (local: string) => void;
    beforeUninstall?: (file: string) => Promise<void>;
    response?: number;
  },
) {
  const workDir = mkdtempSync(path.join(tmpdir(), 'apm-e2e-'));
  cleanup(() =>
    rmSync(workDir, { recursive: true, force: true, maxRetries: 5 }),
  );
  const plugins = path.join(workDir, 'aviutl', 'plugins');
  mkdirSync(plugins, { recursive: true });
  writeFileSync(path.join(plugins, 'a.auf'), 'dummy');
  prepare(path.join(workDir, 'aviutl'));
  const fixturesDir = path.join(workDir, 'fixtures');
  createZip(path.join(fixturesDir, 'files', 'a.zip'), path.join(workDir, 'a'), {
    'a.auf': 'new',
  });
  const { baseUrl, close } = await serveFixtures(fixturesDir);
  cleanup(close);
  writeDataSet(fixturesDir, {
    packages: [
      {
        id: 'e2e/a',
        name: 'E2E プラグイン',
        overview: '',
        description: '',
        developer: 'apm-e2e',
        pageURL: `${baseUrl}/`,
        downloadURLs: [`${baseUrl}/files/a.zip`],
        latestVersion: '1.0',
        files: [{ filename: 'plugins/a.auf' }, ...extraFiles],
      },
    ],
  });

  const installationPath = toInstallationPath(path.join(workDir, 'aviutl'));
  const app = await launchApp({
    config: {
      dataVersion: '3',
      installationPath,
      dataURL: { main: `${baseUrl}/`, extra: '' },
    },
  });
  const window = await getMainWindow(app);
  await expect(window.locator('#installation-path')).toHaveValue(
    installationPath,
    { timeout: 120_000 },
  );
  await app.evaluate(({ dialog }, buttonIndex) => {
    const messages: string[] = [];
    Object.assign(globalThis, { messages });
    dialog.showMessageBox = (async (
      _win: unknown,
      { message }: { message: string },
    ) => {
      messages.push(message);
      return { response: buttonIndex };
    }) as unknown as typeof dialog.showMessageBox;
  }, response);

  await window.getByRole('tab', { name: 'プラグイン&スクリプト' }).click();
  await window
    .locator('#packages-list li', { hasText: 'E2E プラグイン' })
    .click();
  await beforeUninstall(path.join(plugins, 'a.auf'));
  const button = window.locator(`#${operation}-package`);
  await button.click();
  await expect(button).toHaveText(/完了|キャンセル|中止|エラー/, {
    timeout: 60_000,
  });
  return {
    plugins,
    button: await button.textContent(),
    messages: await app.evaluate(
      () => (globalThis as unknown as { messages: string[] }).messages,
    ),
  };
}

const toShare = (local: string) =>
  local.replace(/^([A-Za-z]):/, '\\\\localhost\\$1$$');

test('ごみ箱を使えない共有フォルダでは、確認に同意すると完全に削除する', async ({
  cleanup,
  launchApp,
}) => {
  const { plugins, messages, button } = await run(
    { cleanup, launchApp },
    { toInstallationPath: toShare, response: 1 },
  );

  expect(messages).toEqual([expect.stringContaining('完全に削除しますか?')]);
  expect(button).toBe('アンインストール完了');
  expect(readdirSync(plugins)).toEqual([]);
});

test('ごみ箱を使えない共有フォルダで確認を断ると、何も消さない', async ({
  cleanup,
  launchApp,
}) => {
  const { plugins, messages, button } = await run(
    { cleanup, launchApp },
    { toInstallationPath: toShare, response: 0 },
  );

  expect(messages).toEqual([
    expect.stringContaining('完全に削除しますか?'),
    'アンインストールを中止しました。',
  ]);
  expect(button).toBe('アンインストールがキャンセルされました。');
  expect(readdirSync(plugins)).toEqual(['a.auf']);
});

test('フォルダは、確認を出さずに中身ごとごみ箱へ移す', async ({
  cleanup,
  launchApp,
}) => {
  const folder = `apm-e2e-${Date.now()}`;
  const { plugins, messages, button } = await run(
    { cleanup, launchApp },
    {
      extraFiles: [{ filename: `plugins/${folder}`, isDirectory: true }],
      prepare: (local) => {
        mkdirSync(path.join(local, 'plugins', folder));
        writeFileSync(path.join(local, 'plugins', folder, 'mine.txt'), 'mine');
      },
    },
  );

  expect(messages).toEqual([]);
  expect(button).toBe('アンインストール完了');
  expect(readdirSync(plugins)).toEqual([]);
  // Windows は、完全に消したときも成功を返すことがある
  expect(
    execFileSync('powershell', [
      '-NoProfile',
      '-Command',
      '(New-Object -ComObject Shell.Application).NameSpace(10).Items() | % Name',
    ]).toString(),
  ).toContain(folder);
});

test('ほかのプログラムが使用中のファイルには、完全な削除を勧めない', async ({
  cleanup,
  launchApp,
}) => {
  const { plugins, messages, button } = await run(
    { cleanup, launchApp },
    {
      response: 1,
      // Node.js の open は削除を許す共有モードで開くので、使用中を再現できない
      beforeUninstall: async (file) => {
        const holder = spawn('powershell', [
          '-NoProfile',
          '-Command',
          `$f = [IO.File]::Open('${file}', 'Open', 'Read', 'None'); 'locked'; [Console]::In.ReadLine()`,
        ]);
        cleanup(async () => {
          holder.kill();
          await new Promise((resolve) => holder.once('exit', resolve));
        });
        await new Promise((resolve) => holder.stdout.once('data', resolve));
      },
    },
  );

  expect(messages).toEqual([
    expect.stringContaining('「plugins/a.auf」を削除できなかった'),
  ]);
  expect(button).toBe('エラーが発生しました。');
  expect(existsSync(path.join(plugins, 'a.auf'))).toBe(true);
  expect(readdirSync(plugins)).toEqual(['a.auf']);
});

test.describe('ごみ箱を使えない共有フォルダで更新の確認を断ると、前のバージョンのまま残す', () => {
  const linkOther = (local: string) => {
    const real = path.join(local, '..', 'real');
    mkdirSync(real);
    symlinkSync(toShare(real), path.join(local, 'other'), 'dir');
  };
  for (const [name, toInstallationPath, makeOther] of [
    [
      'インストール先の全体',
      toShare,
      (local: string) => mkdirSync(path.join(local, 'other')),
    ],
    ['中のフォルダだけ', undefined, linkOther],
  ] as const) {
    test(name, async ({ cleanup, launchApp }) => {
      const { plugins, messages, button } = await run(
        { cleanup, launchApp },
        {
          operation: 'install',
          toInstallationPath,
          response: 0,
          extraFiles: [
            { filename: 'old.auf', isObsolete: true },
            { filename: 'other/old.auf', isObsolete: true },
          ],
          prepare: (local) => {
            makeOther(local);
            writeFileSync(path.join(local, 'old.auf'), 'old');
            writeFileSync(path.join(local, 'other', 'old.auf'), 'old');
          },
        },
      );

      expect(messages).toEqual([
        expect.stringContaining('完全に削除しますか?'),
      ]);
      expect(button).toBe('更新を中止しました。');
      const local = path.dirname(plugins);
      expect(readFileSync(path.join(plugins, 'a.auf'), 'utf8')).toBe('dummy');
      expect(existsSync(path.join(local, 'old.auf'))).toBe(true);
      expect(readdirSync(path.join(local, 'other'))).toEqual(['old.auf']);
    });
  }
});
