import { createHash } from 'node:crypto';
import { expect, ledger, test } from './contract';

const ssri = (content: string) =>
  `sha384-${createHash('sha384').update(content).digest('base64')}`;

const release = (version: string, target: string, content: string) => ({
  version,
  integrity: { file: [{ target, hash: ssri(content) }] },
});

test('手で置いたファイルの integrity が一致するバージョンを、起動したときに記録する', ({
  contract,
}) =>
  contract({
    packages: {
      A: {
        latestVersion: '2.0',
        files: [{ filename: 'plugins/a.auf' }],
        releases: [
          release('1.0', 'plugins/a.auf', 'a 1.0'),
          release('2.0', 'plugins/a.auf', 'a 2.0'),
        ],
      },
    },
    data: (publish) => ({
      'core.json': {
        version: 3,
        aviutl: {
          latestVersion: '1.10',
          files: [{ filename: 'aviutl.exe' }],
          releases: [
            {
              version: '1.10',
              url: publish({ 'aviutl.exe': 'aviutl 1.10' }).url,
              integrity: {
                archive: '',
                file: [{ target: 'aviutl.exe', hash: ssri('aviutl 1.10') }],
              },
            },
          ],
        },
        exedit: { latestVersion: '0.92', files: [], releases: [] },
      },
    }),
    before: {
      'apm.json': ledger({}),
      'aviutl.exe': 'aviutl 1.10',
      'plugins/a.auf': 'a 1.0',
    },
    operate: (apm) =>
      expect(apm.row('A')).toContainText('インストール済み: 1.0'),
    after: {
      'apm.json': ledger({ 'e2e/A': '1.0' }, { core: { aviutl: '1.10' } }),
      'aviutl.exe': 'aviutl 1.10',
      'plugins/a.auf': 'a 1.0',
    },
  }));

test('記録が無くファイルだけがあると「手動インストール済み」と表示し、削除するとファイルが消える', ({
  contract,
}) =>
  contract({
    packages: {
      A: {
        files: [{ filename: 'a.auf' }],
        releases: [release('1.0', 'a.auf', 'a 1.0')],
      },
    },
    before: { 'apm.json': ledger({}), 'a.auf': '改造済み' },
    operate: async (apm) => {
      await expect(apm.row('A')).toContainText('手動インストール済み');
      await expect(apm.strayFiles).toHaveText([
        /a\.auf.*手動で追加されたファイル/,
      ]);
      await apm.uninstall('A');
      await expect(apm.row('A')).toContainText('未インストール');
    },
    after: { 'apm.json': ledger({}) },
  }));

test('記録があってファイルが無いと「未導入ファイルあり」と表示し、削除すると記録が消える', ({
  contract,
}) =>
  contract({
    packages: { A: { files: [{ filename: 'a.auf' }] } },
    before: { 'apm.json': ledger({ 'e2e/A': '1.0' }) },
    operate: async (apm) => {
      await expect(apm.row('A')).toContainText(
        'インストール済み（未導入ファイルあり）',
      );
      await apm.uninstall('A');
      await expect(apm.row('A')).toContainText('未インストール');
    },
    after: { 'apm.json': ledger({}) },
  }));
