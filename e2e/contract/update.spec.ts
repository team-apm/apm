import { expect, ledger, test } from './contract';

test('更新すると、ファイルと記録が新しいバージョンになり、編集した設定は残る', ({
  contract,
}) =>
  contract({
    packages: {
      A: {
        latestVersion: '2.0',
        files: [
          { filename: 'a.auf' },
          { filename: 'a.ini', isUninstallOnly: true },
        ],
        archive: { 'a.auf': 'a 2.0', 'a.ini': '初期値' },
      },
    },
    before: {
      'apm.json': ledger({ 'e2e/A': '1.0' }),
      'a.auf': 'a 1.0',
      'a.ini': '編集済み',
    },
    operate: async (apm) => {
      await expect(apm.row('A')).toContainText('インストール済み: 1.0');
      await expect(apm.row('A')).toContainText('更新が利用可能です');
      await apm.install('A');
      await expect(apm.row('A')).toContainText('インストール済み: 2.0');
      await expect(apm.row('A')).not.toContainText('更新が利用可能です');
    },
    after: {
      'apm.json': ledger({ 'e2e/A': '2.0' }),
      'a.auf': 'a 2.0',
      'a.ini': '編集済み',
    },
  }));

test('2.0 で無くなったファイルは、isObsolete の指定があれば更新で消える', ({
  contract,
}) =>
  contract({
    packages: {
      A: {
        latestVersion: '2.0',
        files: [
          { filename: 'a.auf' },
          { filename: 'old.auf', isObsolete: true },
        ],
        archive: { 'a.auf': 'a 2.0' },
      },
    },
    before: {
      'apm.json': ledger({ 'e2e/A': '1.0' }),
      'a.auf': 'a 1.0',
      'old.auf': 'old 1.0',
    },
    operate: (apm) => apm.install('A'),
    after: { 'apm.json': ledger({ 'e2e/A': '2.0' }), 'a.auf': 'a 2.0' },
  }));

// 望ましい動作: apm が 1.0 で置いたファイルは、カタログに isObsolete が無くても更新で消す
test('[約束違反] 2.0 で無くなったファイルは、isObsolete の指定が無いと残り、手動で追加されたファイルと表示される', ({
  contract,
}) =>
  contract({
    packages: {
      A: {
        latestVersion: '2.0',
        files: [{ filename: 'a.auf' }],
        archive: { 'a.auf': 'a 2.0' },
      },
    },
    before: {
      'apm.json': ledger({ 'e2e/A': '1.0' }),
      'a.auf': 'a 1.0',
      'old.auf': 'old 1.0',
    },
    operate: async (apm) => {
      await apm.install('A');
      await expect(apm.strayFiles).toHaveText([
        /old\.auf.*手動で追加されたファイル/,
      ]);
    },
    after: {
      'apm.json': ledger({ 'e2e/A': '2.0' }),
      'a.auf': 'a 2.0',
      'old.auf': 'old 1.0',
    },
  }));
