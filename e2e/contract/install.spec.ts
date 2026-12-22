import { expect, ledger, test } from './contract';

const mismatched = [
  {
    version: '1.0',
    integrity: { archive: `sha384-${'A'.repeat(64)}`, file: [] },
  },
];

test('apm.json が無いフォルダに導入すると、ファイルと apm.json ができる', ({
  contract,
}) =>
  contract({
    packages: {
      A: { files: [{ filename: 'a.auf' }], archive: { 'a.auf': 'a 1.0' } },
    },
    before: {},
    operate: async (apm) => {
      await expect(apm.row('A')).toContainText('未インストール');
      await apm.install('A');
      await expect(apm.row('A')).toContainText('インストール済み: 1.0');
    },
    after: {
      'apm.json': expect.objectContaining({
        dataVersion: '3',
        core: {},
        packages: { 'e2e/A': { id: 'e2e/A', version: '1.0' } },
      }),
      'a.auf': 'a 1.0',
    },
  }));

test('アーカイブ直下のファイルを、下位フォルダに置く', ({ contract }) =>
  contract({
    packages: {
      A: {
        files: [
          { filename: 'plugins/a.auf' },
          { filename: 'script/dev/a.anm' },
        ],
        archive: { 'a.auf': 'a 1.0', 'a.anm': 'anm 1.0', 'readme.txt': '' },
      },
    },
    operate: (apm) => apm.install('A'),
    after: {
      'apm.json': ledger({ 'e2e/A': '1.0' }),
      'plugins/a.auf': 'a 1.0',
      'script/dev/a.anm': 'anm 1.0',
    },
  }));

test('archivePath があれば、アーカイブのそのフォルダから取り出す', ({
  contract,
}) =>
  contract({
    packages: {
      A: {
        files: [{ filename: 'plugins/a.auf', archivePath: 'a_1.0/x64' }],
        archive: { 'a.auf': '直下', 'a_1.0/x64/a.auf': 'x64' },
      },
    },
    operate: (apm) => apm.install('A'),
    after: {
      'apm.json': ledger({ 'e2e/A': '1.0' }),
      'plugins/a.auf': 'x64',
    },
  }));

test('isDirectory のフォルダは、中身を丸ごと置く', ({ contract }) =>
  contract({
    packages: {
      A: {
        files: [{ filename: 'script/dev', isDirectory: true }],
        archive: { 'dev/a.anm': 'anm 1.0', 'dev/lib/a.lua': 'lua 1.0' },
      },
    },
    before: {
      'apm.json': ledger({}),
      'script/dev/mine.anm': '利用者のファイル',
    },
    operate: (apm) => apm.install('A'),
    after: {
      'apm.json': ledger({ 'e2e/A': '1.0' }),
      'script/dev/a.anm': 'anm 1.0',
      'script/dev/lib/a.lua': 'lua 1.0',
      'script/dev/mine.anm': '利用者のファイル',
    },
  }));

test('isInstallOnly のファイルは、既にあっても上書きする', ({ contract }) =>
  contract({
    packages: {
      A: {
        files: [
          { filename: 'a.auf' },
          { filename: 'shared.dll', isInstallOnly: true },
        ],
        archive: { 'a.auf': 'a 1.0', 'shared.dll': 'A に同梱' },
      },
    },
    before: { 'apm.json': ledger({}), 'shared.dll': '前からある' },
    operate: (apm) => apm.install('A'),
    after: {
      'apm.json': ledger({ 'e2e/A': '1.0' }),
      'a.auf': 'a 1.0',
      'shared.dll': 'A に同梱',
    },
  }));

test('isUninstallOnly のファイルは、無ければ置き、あれば上書きしない', ({
  contract,
}) =>
  contract({
    packages: {
      A: {
        files: [
          { filename: 'a.auf' },
          { filename: 'new.ini', isUninstallOnly: true },
          { filename: 'edited.ini', isUninstallOnly: true },
          { filename: 'generated.ini', isUninstallOnly: true },
        ],
        archive: {
          'a.auf': 'a 1.0',
          'new.ini': '初期値',
          'edited.ini': '初期値',
        },
      },
    },
    before: { 'apm.json': ledger({}), 'edited.ini': '編集済み' },
    operate: (apm) => apm.install('A'),
    after: {
      'apm.json': ledger({ 'e2e/A': '1.0' }),
      'a.auf': 'a 1.0',
      'new.ini': '初期値',
      'edited.ini': '編集済み',
    },
  }));

test('isObsolete のファイルとフォルダは、導入のときに消す', ({ contract }) =>
  contract({
    packages: {
      A: {
        files: [
          { filename: 'plugins/a.auf' },
          { filename: 'a.auf', isObsolete: true },
          { filename: 'a_data', isObsolete: true, isDirectory: true },
        ],
        archive: { 'a.auf': 'a 1.0' },
      },
    },
    before: {
      'apm.json': ledger({}),
      'a.auf': 'a 0.9',
      'a_data/x.txt': 'a 0.9',
    },
    operate: (apm) => apm.install('A'),
    after: {
      'apm.json': ledger({ 'e2e/A': '1.0' }),
      'plugins/a.auf': 'a 1.0',
    },
  }));

// 望ましい動作: 失敗したら、フォルダの中身を導入の前に戻す
test('[約束違反] 必要なファイルがアーカイブに無いと失敗し、記録はせず、置けたファイルが残る', ({
  contract,
}) =>
  contract({
    packages: {
      A: {
        files: [{ filename: 'a.auf' }, { filename: 'missing.auf' }],
        archive: { 'a.auf': 'a 1.0' },
      },
    },
    operate: async (apm) => {
      await apm.install('A', 'エラーが発生しました。');
      await expect(apm.row('A')).not.toContainText('インストール済み: ');
    },
    after: { 'apm.json': ledger({}), 'a.auf': 'a 1.0' },
  }));

test('integrity が合わないとき「このままインストール」を選ぶと、導入して記録する', ({
  contract,
}) =>
  contract({
    packages: {
      A: {
        files: [{ filename: 'a.auf' }],
        archive: { 'a.auf': 'a 1.0' },
        releases: mismatched,
      },
    },
    dialogs: [['一致しません', 'このままインストール']],
    operate: (apm) => apm.install('A'),
    after: { 'apm.json': ledger({ 'e2e/A': '1.0' }), 'a.auf': 'a 1.0' },
  }));

test('integrity が合わないとき「中止」を選ぶと、何も置かず記録もしない', ({
  contract,
}) =>
  contract({
    packages: {
      A: {
        files: [{ filename: 'a.auf' }],
        archive: { 'a.auf': 'a 1.0' },
        releases: mismatched,
      },
    },
    dialogs: [['一致しません', '中止']],
    operate: (apm) =>
      apm.install('A', 'ファイルが一致しないため中止しました。'),
    after: { 'apm.json': ledger({}) },
  }));

test('isContinuous のパッケージは、導入した日をバージョンとして記録する', ({
  contract,
}) =>
  contract({
    packages: {
      A: {
        files: [{ filename: 'a.auf' }],
        archive: { 'a.auf': 'a' },
        latestVersion: '最新',
        isContinuous: true,
      },
    },
    operate: (apm) => apm.install('A'),
    after: {
      'apm.json': ledger({
        'e2e/A': expect.stringMatching(/^\d{4}\/\d{2}\/\d{2}$/),
      }),
      'a.auf': 'a',
    },
  }));

// [約束違反] にしないのは、「手動インストール済み」と出ている行で、利用者が
// 入れなおしを選んでいるため
test('手で置かれた同名のファイルは、確認なしで上書きする', ({ contract }) =>
  contract({
    packages: {
      A: { files: [{ filename: 'a.auf' }], archive: { 'a.auf': 'a 1.0' } },
    },
    before: { 'apm.json': ledger({}), 'a.auf': '手で置いた' },
    operate: async (apm) => {
      await expect(apm.row('A')).toContainText('手動インストール済み');
      await apm.install('A');
    },
    after: { 'apm.json': ledger({ 'e2e/A': '1.0' }), 'a.auf': 'a 1.0' },
  }));

test('日本語のファイル名を、そのまま置く', ({ contract }) =>
  contract({
    packages: {
      A: {
        files: [{ filename: 'script/ソート.anm' }],
        archive: { 'ソート.anm': 'anm 1.0' },
      },
    },
    operate: (apm) => apm.install('A'),
    after: {
      'apm.json': ledger({ 'e2e/A': '1.0' }),
      'script/ソート.anm': 'anm 1.0',
    },
  }));

test('アーカイブの中のファイル名が cp932 でも、文字化けせずに置く', ({
  contract,
}) => {
  test.skip(
    process.platform !== 'win32',
    'Windows 以外で使う 7za は、cp932 の指定を無視して文字化けさせる',
  );
  return contract({
    packages: {
      A: {
        files: [{ filename: 'script/ソート.anm' }],
        archive: { 'SORT__.anm': 'anm 1.0' },
        rawNames: { SORT__: '\x83\x5c\x81\x5b\x83\x67' },
      },
    },
    operate: (apm) => apm.install('A'),
    after: {
      'apm.json': ledger({ 'e2e/A': '1.0' }),
      'script/ソート.anm': 'anm 1.0',
    },
  });
});
