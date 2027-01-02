import { expect, ledger, test } from './contract';

test('[約束違反] 削除すると、利用者が編集した設定も含めたファイルと記録が消え、空になったフォルダは残る', ({
  contract,
}) =>
  contract({
    packages: {
      A: {
        files: [
          { filename: 'plugins/a.auf' },
          { filename: 'plugins/a.ini', isUninstallOnly: true },
        ],
      },
      B: { files: [{ filename: 'b.auf' }] },
    },
    before: {
      'apm.json': ledger({ 'e2e/A': '1.0', 'e2e/B': '1.0' }),
      'plugins/a.auf': 'a 1.0',
      'plugins/a.ini': '編集済み',
      'b.auf': 'b 1.0',
    },
    operate: async (apm) => {
      await apm.uninstall('A');
      await expect(apm.row('A')).toContainText('未インストール');
    },
    after: {
      'apm.json': ledger({ 'e2e/B': '1.0' }),
      'plugins/': null,
      'b.auf': 'b 1.0',
    },
  }));

test('isInstallOnly のファイルは、削除しても残る', ({ contract }) =>
  contract({
    packages: {
      A: {
        files: [
          { filename: 'a.auf' },
          { filename: 'shared.dll', isInstallOnly: true },
        ],
      },
    },
    before: {
      'apm.json': ledger({ 'e2e/A': '1.0' }),
      'a.auf': 'a 1.0',
      'shared.dll': 'dll',
    },
    operate: (apm) => apm.uninstall('A'),
    after: { 'apm.json': ledger({}), 'shared.dll': 'dll' },
  }));

test('isDirectory のフォルダは、フォルダごと消える', ({ contract }) =>
  contract({
    packages: {
      A: { files: [{ filename: 'script/dev', isDirectory: true }] },
    },
    before: {
      'apm.json': ledger({ 'e2e/A': '1.0' }),
      'script/dev/a.anm': 'anm 1.0',
      'script/dev/lib/a.lua': 'lua 1.0',
    },
    operate: (apm) => apm.uninstall('A'),
    after: { 'apm.json': ledger({}), 'script/': null },
  }));

// 望ましい動作: apm が置いていないファイルは残す
test('[約束違反] isDirectory のフォルダに利用者が足したファイルも、フォルダごと消える', ({
  contract,
}) =>
  contract({
    packages: {
      A: { files: [{ filename: 'script/dev', isDirectory: true }] },
    },
    before: {
      'apm.json': ledger({ 'e2e/A': '1.0' }),
      'script/dev/a.anm': 'anm 1.0',
      'script/dev/mine.anm': '利用者のファイル',
    },
    operate: (apm) => apm.uninstall('A'),
    after: { 'apm.json': ledger({}), 'script/': null },
  }));

test('ほかのインストール済みパッケージも使うファイルは残る', ({ contract }) =>
  contract({
    packages: {
      A: { files: [{ filename: 'a.auf' }, { filename: 'shared.auf' }] },
      B: { files: [{ filename: 'b.auf' }, { filename: 'shared.auf' }] },
    },
    before: {
      'apm.json': ledger({ 'e2e/A': '1.0', 'e2e/B': '1.0' }),
      'a.auf': 'a 1.0',
      'b.auf': 'b 1.0',
      'shared.auf': 'shared',
    },
    operate: async (apm) => {
      await apm.uninstall('A');
      await expect(apm.row('B')).toContainText('インストール済み: 1.0');
      await expect(apm.row('A')).toContainText(
        '他バージョンがインストール済み',
      );
      await apm.uninstall('A', 'インストールされていません。');
    },
    after: {
      'apm.json': ledger({ 'e2e/B': '1.0' }),
      'b.auf': 'b 1.0',
      'shared.auf': 'shared',
    },
  }));

test('古いバージョンを使うパッケージと共有するファイルは残し、残したことを知らせる', ({
  contract,
}) =>
  contract({
    packages: {
      A: { files: [{ filename: 'a.auf' }, { filename: 'shared.auf' }] },
      B: {
        latestVersion: '2.0',
        files: [{ filename: 'b.auf' }, { filename: 'shared.auf' }],
      },
    },
    before: {
      'apm.json': ledger({ 'e2e/A': '1.0', 'e2e/B': '1.0' }),
      'a.auf': 'a 1.0',
      'b.auf': 'b 1.0',
      'shared.auf': 'shared',
    },
    dialogs: [['使っている可能性があるファイルを残しました', 'OK']],
    operate: (apm) => apm.uninstall('A'),
    after: {
      'apm.json': ledger({ 'e2e/B': '1.0' }),
      'b.auf': 'b 1.0',
      'shared.auf': 'shared',
    },
  }));

test('手動で入れたパッケージのプラグインをほかのパッケージも使っていても、専用のファイルは削除できる', ({
  contract,
}) =>
  contract({
    packages: {
      A: { files: [{ filename: 'shared.auf' }, { filename: 'a.dll' }] },
      B: { files: [{ filename: 'shared.auf' }] },
    },
    before: {
      'apm.json': ledger({ 'e2e/B': '1.0' }),
      'a.dll': 'a',
      'shared.auf': 'shared',
    },
    operate: async (apm) => {
      await expect(apm.row('A')).toContainText(
        '他バージョンがインストール済み',
      );
      await apm.uninstall('A');
    },
    after: { 'apm.json': ledger({ 'e2e/B': '1.0' }), 'shared.auf': 'shared' },
  }));

// 望ましい動作: 記録にあるパッケージは、カタログに無くても一覧に出て削除できる
test('[約束違反] カタログから消えたパッケージは一覧に出ず、削除できない', ({
  contract,
}) =>
  contract({
    packages: { A: { files: [{ filename: 'a.auf' }] } },
    before: {
      'apm.json': ledger({ 'e2e/A': '1.0', 'e2e/Gone': '1.0' }),
      'a.auf': 'a 1.0',
      'gone.auf': 'gone 1.0',
    },
    operate: async (apm) => {
      await expect(apm.row('A')).toContainText('インストール済み: 1.0');
      await expect(apm.window.locator('#packages-list li')).toHaveCount(1);
      await expect(apm.strayFiles).toHaveText([
        /gone\.auf.*手動で追加されたファイル/,
      ]);
    },
    after: {
      'apm.json': ledger({ 'e2e/A': '1.0', 'e2e/Gone': '1.0' }),
      'a.auf': 'a 1.0',
      'gone.auf': 'gone 1.0',
    },
  }));
