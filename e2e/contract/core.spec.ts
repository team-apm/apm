import { expect, ledger, test, type Apm, type Folder } from './contract';

const program = (
  latestVersion: string,
  files: object[],
  archive?: { url: string; integrity: string },
) => ({
  latestVersion,
  files,
  releases: archive
    ? [
        {
          version: latestVersion,
          url: archive.url,
          integrity: { archive: archive.integrity, file: [] },
        },
      ]
    : [],
});

const installCore = async (
  { window }: Apm,
  name: 'aviutl' | 'exedit',
  version: string,
) => {
  await window.getByRole('tab', { name: 'AviUtl', exact: true }).click();
  await window.locator(`#install-${name}`).click();
  await window
    .locator(`#${name}-version-select .dropdown-item`, { hasText: version })
    .click();
  await expect(window.locator(`#install-${name}`)).toHaveText(
    'インストール完了',
  );
  await expect(window.locator(`#${name}-installed-version`)).toContainText(
    `バージョン: ${version}`,
  );
};

const aviutlFiles = [
  { filename: 'aviutl.exe' },
  { filename: 'aviutl.ini', isUninstallOnly: true },
];
const aviutlArchive: Folder = {
  'aviutl.exe': 'aviutl 1.10',
  'aviutl.ini': '初期値',
  'aviutl.txt': '説明書',
};

test('AviUtl を入れると、アーカイブの中身を丸ごと置いて、バージョンを記録する', ({
  contract,
}) =>
  contract({
    data: (publish) => ({
      'core.json': {
        version: 3,
        aviutl: program('1.10', aviutlFiles, publish(aviutlArchive)),
        exedit: program('0.92', []),
      },
    }),
    before: {},
    operate: (apm) => installCore(apm, 'aviutl', '1.10'),
    after: {
      'apm.json': expect.objectContaining({
        dataVersion: '3',
        core: { aviutl: '1.10' },
        packages: {},
      }),
      ...aviutlArchive,
    },
  }));

test('AviUtl を入れなおしても、編集した設定ファイルは残る', ({ contract }) =>
  contract({
    data: (publish) => ({
      'core.json': {
        version: 3,
        aviutl: program('1.10', aviutlFiles, publish(aviutlArchive)),
        exedit: program('0.92', []),
      },
    }),
    before: {
      'apm.json': ledger({ 'e2e/A': '1.0' }, { core: { aviutl: '1.00' } }),
      'aviutl.exe': 'aviutl 1.00',
      'aviutl.ini': '編集済み',
      'mine.txt': '利用者のファイル',
    },
    operate: (apm) => installCore(apm, 'aviutl', '1.10'),
    after: {
      'apm.json': ledger({ 'e2e/A': '1.0' }, { core: { aviutl: '1.10' } }),
      'aviutl.exe': 'aviutl 1.10',
      'aviutl.ini': '編集済み',
      'aviutl.txt': '説明書',
      'mine.txt': '利用者のファイル',
    },
  }));

test('拡張編集を入れると、AviUtl の記録とファイルはそのままで、設定ファイルも残る', ({
  contract,
}) =>
  contract({
    data: (publish) => ({
      'core.json': {
        version: 3,
        aviutl: program('1.10', aviutlFiles),
        exedit: program(
          '0.92',
          [
            { filename: 'exedit.auf' },
            { filename: 'exedit.ini', isUninstallOnly: true },
          ],
          publish({
            'exedit.auf': 'exedit 0.92',
            'exedit.ini': '初期値',
            'lua51.dll': 'lua',
          }),
        ),
      },
    }),
    before: {
      'apm.json': ledger({}, { core: { aviutl: '1.10' } }),
      'aviutl.exe': 'aviutl 1.10',
      'exedit.ini': '編集済み',
    },
    operate: (apm) => installCore(apm, 'exedit', '0.92'),
    after: {
      'apm.json': ledger({}, { core: { aviutl: '1.10', exedit: '0.92' } }),
      'aviutl.exe': 'aviutl 1.10',
      'exedit.auf': 'exedit 0.92',
      'exedit.ini': '編集済み',
      'lua51.dll': 'lua',
    },
  }));
