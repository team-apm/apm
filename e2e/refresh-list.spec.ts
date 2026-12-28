import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MODIFIED, serveFixtures, writeDataSet } from './fixtures';
import { expect, getMainWindow, test } from './helpers';

test('公開データが更新されていなくても、起動、インストール先の切り替え、データ取得先の追加のあとに、対象のパッケージが一覧に出る。追加した取得先から取得できなければ、保存はできたことと合わせて知らせる', async ({
  cleanup,
  launchApp,
}) => {
  const workDir = mkdtempSync(path.join(tmpdir(), 'apm-e2e-'));
  cleanup(() => rmSync(workDir, { recursive: true, force: true }));
  const fixturesDir = path.join(workDir, 'fixtures');
  const initialInstPath = path.join(workDir, 'aviutl-initial');
  const installationPath = path.join(workDir, 'aviutl');
  mkdirSync(initialInstPath, { recursive: true });
  mkdirSync(installationPath, { recursive: true });

  const { baseUrl, close } = await serveFixtures(fixturesDir);
  cleanup(close);
  const packageInfo = (id: string, name: string) => ({
    id,
    name,
    overview: 'E2E テスト用のプラグイン',
    description: '一覧の取り直しの検証用。',
    developer: 'apm-e2e',
    pageURL: `${baseUrl}/`,
    downloadURLs: [`${baseUrl}/files/dummy.zip`],
    latestVersion: '1.0.0',
    files: [{ filename: 'dummy.auf' }],
  });
  writeDataSet(fixturesDir);
  writeDataSet(path.join(fixturesDir, 'extra'), {
    packages: [packageInfo('e2e/extra', 'E2E 追加データのプラグイン')],
  });
  const writeLocalRepo = (instPath: string, id: string, name: string) =>
    writeFileSync(
      path.join(instPath, 'packages.json'),
      JSON.stringify({ version: 3, packages: [packageInfo(id, name)] }),
    );
  writeLocalRepo(
    initialInstPath,
    'e2e/initial',
    'E2E 切り替える前のプラグイン',
  );
  writeLocalRepo(
    installationPath,
    'e2e/local',
    'E2E インストール先のプラグイン',
  );

  const app = await launchApp({
    config: {
      dataVersion: '3',
      installationPath: initialInstPath,
      modDate: { packages: Date.parse(MODIFIED) },
      dataURL: { main: `${baseUrl}/`, extra: '' },
    },
  });
  const window = await getMainWindow(app);
  await expect(window.locator('#installation-path')).toHaveValue(
    initialInstPath,
    { timeout: 120_000 },
  );
  await window.getByRole('tab', { name: 'プラグイン&スクリプト' }).click();
  await expect
    .soft(
      window.locator('#packages-list li', {
        hasText: 'E2E 切り替える前のプラグイン',
      }),
    )
    .toBeVisible();
  await window.getByRole('tab', { name: 'AviUtl' }).click();

  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = () =>
      Promise.resolve({ canceled: false, filePaths: [filePath] });
  }, installationPath);
  await window
    .getByRole('button', { name: 'AviUtlインストールフォルダを選択' })
    .click();
  await expect(window.locator('#installation-path')).toHaveValue(
    installationPath,
    { timeout: 120_000 },
  );
  await window.getByRole('tab', { name: 'プラグイン&スクリプト' }).click();
  await expect
    .soft(
      window.locator('#packages-list li', {
        hasText: 'E2E インストール先のプラグイン',
      }),
    )
    .toBeVisible();

  await window.getByRole('tab', { name: '設定' }).click();
  await window
    .locator('#extra-data-url')
    .fill(`${baseUrl}/extra/packages.json`);
  await window.locator('#set-data-url').click();
  await expect(window.locator('#set-data-url')).toHaveText('設定完了', {
    timeout: 60_000,
  });
  await window.getByRole('tab', { name: 'プラグイン&スクリプト' }).click();
  await expect(
    window.locator('#packages-list li', {
      hasText: 'E2E 追加データのプラグイン',
    }),
  ).toBeVisible();

  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = () =>
      Promise.resolve({ response: 0, checkboxChecked: false });
  });
  await window.getByRole('tab', { name: '設定' }).click();
  await window
    .locator('#extra-data-url')
    .fill(`${baseUrl}/missing/packages.json`);
  await window.locator('#set-data-url').click();
  await expect(window.locator('#set-data-url')).toHaveText(
    '保存しました。取得できないデータがあります',
    { timeout: 60_000 },
  );
});
