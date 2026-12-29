import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { serveFixtures, writeDataSet } from './fixtures';
import { expect, getMainWindow, test } from './helpers';

// Windows のごみ箱の失敗は、実物でしか確かめられない。管理共有を使うので CI に限る
test.skip(process.platform !== 'win32' || !process.env.CI);

type Fixtures = Pick<
  Parameters<Parameters<typeof test>[2]>[0],
  'cleanup' | 'launchApp'
>;

/**
 * Launches the app with a manually installed plugin (plugins/a.auf), and
 * uninstalls it.
 * @param {Fixtures} fixtures - The test fixtures.
 * @param {object} options - Options.
 * @param {(local: string) => string} options.toInstallationPath - Converts the local path of the installation.
 * @param {(file: string) => Promise<void>} options.beforeUninstall - Runs just before the uninstallation.
 * @param {number} options.response - The button to press in every dialog.
 * @returns {Promise<object>} The local path of the plugins folder, the messages of the dialogs, and the text of the button.
 */
async function uninstall(
  { cleanup, launchApp }: Fixtures,
  {
    toInstallationPath = (local) => local,
    beforeUninstall = async () => {},
    response = 0,
  }: {
    toInstallationPath?: (local: string) => string;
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
  const fixturesDir = path.join(workDir, 'fixtures');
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
        downloadURLs: [`${baseUrl}/`],
        latestVersion: '1.0',
        files: [{ filename: 'plugins/a.auf' }],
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
  const button = window.locator('#uninstall-package');
  await button.click();
  await expect(button).toHaveText(/完了|キャンセル|エラー/, {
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
  const { plugins, messages, button } = await uninstall(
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
  const { plugins, messages, button } = await uninstall(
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

test('ほかのプログラムが使用中のファイルには、完全な削除を勧めない', async ({
  cleanup,
  launchApp,
}) => {
  const { plugins, messages, button } = await uninstall(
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
