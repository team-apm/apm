import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MODIFIED } from '../fixtures';
import { expect, isolate, ledger, readUserDataJson, test } from './contract';

const SCRIPT_ID = 'script_8151325';

const PACKAGES_XML = `<?xml version="1.0" encoding="utf-8"?>
<packages>
  <package>
    <id>${SCRIPT_ID}</id>
    <name>sample</name>
    <overview>スクリプト</overview>
    <description>スクリプト一覧: sample.anm</description>
    <developer>作者</developer>
    <dependencies>
      <dependency>e2e/A</dependency>
    </dependencies>
    <pageURL>https://example.com/</pageURL>
    <downloadURL>https://example.com/</downloadURL>
    <latestVersion>2022/01/01</latestVersion>
    <files>
      <file>script/dev/sample.anm</file>
      <file directory="true">script/dev/lib</file>
      <file optional="true">script/dev/sample.ini</file>
    </files>
  </package>
</packages>
`;

const PACKAGES_JSON = {
  version: 3,
  packages: [
    {
      id: SCRIPT_ID,
      name: 'sample',
      overview: 'スクリプト',
      description: 'スクリプト一覧: sample.anm',
      developer: '作者',
      dependencies: ['e2e/A'],
      pageURL: 'https://example.com/',
      downloadURLs: ['https://example.com/'],
      latestVersion: '2022/01/01',
      files: [
        { filename: 'script/dev/sample.anm' },
        { filename: 'script/dev/lib', isDirectory: true },
        { filename: 'script/dev/sample.ini', isUninstallOnly: true },
      ],
    },
  ],
};

const scriptFiles = {
  'script/dev/sample.anm': 'anm',
  'script/dev/lib/a.lua': 'lua',
};

const v1Ledger = {
  core: { aviutl: '1.10' },
  packages: {
    oldA: {
      id: 'oldA',
      version: '1.0',
      repository:
        'https://cdn.jsdelivr.net/gh/team-apm/apm-data@main/data/packages_list.xml',
    },
    [SCRIPT_ID]: {
      id: SCRIPT_ID,
      version: '2022/01/01',
      repository: 'C:\\aviutl\\packages_list.xml',
    },
  },
};

test('v1 の apm.json と packages_list.xml は、起動すると v3 の形になり、元の apm.json は退避される', ({
  contract,
}) =>
  contract({
    packages: { A: { files: [{ filename: 'a.auf' }] } },
    data: () => ({ 'convert.json': { oldA: 'e2e/A' } }),
    before: {
      'apm.json': v1Ledger,
      'packages_list.xml': PACKAGES_XML,
      'a.auf': 'a 1.0',
      ...scriptFiles,
    },
    operate: async (apm) => {
      await expect(apm.row('A')).toContainText('インストール済み: 1.0');
      expect(await readUserDataJson(apm.app)).toContainEqual(v1Ledger);
    },
    after: {
      'apm.json': ledger(
        { 'e2e/A': '1.0', [SCRIPT_ID]: '2022/01/01' },
        { core: { aviutl: '1.10' } },
      ),
      'packages.json': PACKAGES_JSON,
      'packages_list.xml': PACKAGES_XML,
      'a.auf': 'a 1.0',
      ...scriptFiles,
    },
  }));

const v2Before = {
  'apm.json': {
    dataVersion: '2',
    core: { aviutl: '1.10', exedit: '0.92' },
    packages: {
      [SCRIPT_ID]: {
        id: SCRIPT_ID,
        version: '2022/01/01',
        repository: 'C:\\aviutl\\packages.xml',
      },
    },
    convertMod: 1,
  },
  'packages.xml': PACKAGES_XML,
  ...scriptFiles,
};
const v2After = {
  'apm.json': ledger(
    { [SCRIPT_ID]: '2022/01/01' },
    { core: { aviutl: '1.10', exedit: '0.92' } },
  ),
  'packages.json': PACKAGES_JSON,
  'packages.xml': PACKAGES_XML,
  ...scriptFiles,
};

test('v2 の apm.json と packages.xml は、起動すると v3 の形になり、元の apm.json は退避される', ({
  contract,
}) =>
  contract({
    before: v2Before,
    operate: async (apm) =>
      expect(await readUserDataJson(apm.app)).toContainEqual(
        v2Before['apm.json'],
      ),
    after: v2After,
  }));

test('v2 から移行したスクリプトは「インストール済み」として一覧に出て、削除できる', ({
  contract,
}) =>
  contract({
    before: v2Before,
    operate: async (apm) => {
      await expect(apm.row('sample')).toContainText(
        'インストール済み: 2022/01/01',
      );
      await expect(apm.strayFiles).toHaveCount(0);
      await apm.uninstall('sample');
    },
    after: {
      'apm.json': ledger({}, { core: { aviutl: '1.10', exedit: '0.92' } }),
      'packages.xml': PACKAGES_XML,
      'script/dev/': null,
    },
  }));

for (const dataVersion of [undefined, '2']) {
  test(`${dataVersion ? 'v2' : 'v1'} の config.json は、データ取得先と日時だけを既定に戻し、元の config.json を退避する`, async ({
    cleanup,
    launchApp,
  }) => {
    const installationPath = mkdtempSync(
      path.join(tmpdir(), 'apm-e2e-contract-'),
    );
    cleanup(() => rmSync(installationPath, { recursive: true, force: true }));
    const kept = { installationPath, zoomFactor: '125', autoUpdate: 'disable' };
    const before = {
      ...kept,
      ...(dataVersion && { dataVersion }),
      dataURL: {
        main: 'https://old.example/data/',
        extra: 'https://old.example/extra.xml',
        packages: ['https://old.example/data/packages.xml'],
      },
      modDate: { core: 1, packages: 1, scripts: 1 },
      checkDate: { core: 1, packages: 1 },
    };

    const app = await launchApp({ config: before });
    const shownDialogs = await isolate(app, ['OK']);
    await expect
      .poll(shownDialogs)
      .toEqual([
        [
          expect.stringContaining(
            'これまでの取得先: https://old.example/data/',
          ),
          'OK',
        ],
      ]);

    await expect
      .poll(() => readUserDataJson(app))
      .toContainEqual({
        ...kept,
        dataVersion: '3',
        dataURL: {
          main: 'https://cdn.jsdelivr.net/gh/team-apm/apm-data@main/v3/',
          extra: '',
        },
      });
    expect(await readUserDataJson(app)).toContainEqual(before);
  });
}

test('ID の改名表で記録の ID を書き換える。改名後の ID の記録が既にあれば、どちらも変えない', ({
  contract,
}) =>
  contract({
    data: () => ({
      'convert.json': { 'old/A': 'e2e/A', 'old/B': 'e2e/B' },
    }),
    before: {
      'apm.json': ledger(
        { 'old/A': '1.0', 'old/B': '1.0', 'e2e/B': '2.0' },
        { convertMod: 1 },
      ),
    },
    after: {
      'apm.json': ledger({ 'e2e/A': '1.0', 'old/B': '1.0', 'e2e/B': '2.0' }),
    },
  }));

const BROKEN = '{"dataVersion":"3","packages":{"e2e/A":{"id":"e2e/A",';

test('JSON として読めない apm.json は退避し、空の記録で始める', ({
  contract,
}) =>
  contract({
    packages: {
      A: { files: [{ filename: 'a.auf' }] },
      B: { files: [{ filename: 'b.auf' }], archive: { 'b.auf': 'b 1.0' } },
    },
    before: { 'apm.json': BROKEN, 'a.auf': 'a 1.0' },
    operate: async (apm) => {
      await expect(apm.row('A')).toContainText('手動インストール済み');
      await apm.install('B');
    },
    after: {
      'apm.json': expect.objectContaining({
        dataVersion: '3',
        core: {},
        packages: { 'e2e/B': { id: 'e2e/B', version: '1.0' } },
      }),
      'apm.json.broken-*': BROKEN,
      'a.auf': 'a 1.0',
      'b.auf': 'b 1.0',
    },
  }));

const PARTLY_BROKEN = JSON.stringify({
  dataVersion: '3',
  core: { aviutl: '1.10', exedit: 92 },
  packages: {
    'e2e/A': { id: 'e2e/A', version: '1.0' },
    'e2e/B': '1.0',
    'e2e/C': { id: 'e2e/C', version: 2 },
  },
  convertMod: Date.parse(MODIFIED),
});

test('一部だけ崩れた apm.json は、起動すると元を退避し、崩れた記録だけを外す。数値のバージョンは文字列にする', ({
  contract,
}) =>
  contract({
    before: { 'apm.json': PARTLY_BROKEN },
    after: {
      'apm.json': ledger(
        { 'e2e/A': '1.0', 'e2e/C': '2' },
        { core: { aviutl: '1.10' } },
      ),
      'apm.json.broken-*': PARTLY_BROKEN,
    },
  }));

test('一部だけ崩れた apm.json の退避は、そのあとの導入で上書きされず、増えもしない', ({
  contract,
}) =>
  contract({
    packages: {
      D: { files: [{ filename: 'd.auf' }], archive: { 'd.auf': 'd 1.0' } },
    },
    before: { 'apm.json': PARTLY_BROKEN },
    operate: (apm) => apm.install('D'),
    after: {
      'apm.json': ledger(
        { 'e2e/A': '1.0', 'e2e/C': '2', 'e2e/D': '1.0' },
        { core: { aviutl: '1.10' } },
      ),
      'apm.json.broken-*': PARTLY_BROKEN,
      'd.auf': 'd 1.0',
    },
  }));

const withUnknownKeys = (packages: object, rest = {}) =>
  ledger(
    {},
    {
      core: { aviutl: '1.10', unknown: 'core' },
      packages,
      unknown: { top: true },
      ...rest,
    },
  );

test('知らないキーと新しい dataVersion は書き込んでも残り、更新したパッケージの中のものだけ消える', ({
  contract,
}) =>
  contract({
    packages: {
      A: {
        latestVersion: '2.0',
        files: [{ filename: 'a.auf' }],
        archive: { 'a.auf': 'a 2.0' },
      },
      B: { files: [{ filename: 'b.auf' }] },
    },
    before: {
      'apm.json': withUnknownKeys(
        {
          'e2e/A': { id: 'e2e/A', version: '1.0', unknown: ['a.auf'] },
          'e2e/B': { id: 'e2e/B', version: '1.0', unknown: ['b.auf'] },
        },
        { dataVersion: '4' },
      ),
      'a.auf': 'a 1.0',
      'b.auf': 'b 1.0',
    },
    operate: (apm) => apm.install('A'),
    after: {
      'apm.json': withUnknownKeys(
        {
          'e2e/A': { id: 'e2e/A', version: '2.0' },
          'e2e/B': { id: 'e2e/B', version: '1.0', unknown: ['b.auf'] },
        },
        { dataVersion: '4' },
      ),
      'a.auf': 'a 2.0',
      'b.auf': 'b 1.0',
    },
  }));

test('知らないキーは、v2 からの移行と ID の改名でも残る', ({ contract }) =>
  contract({
    data: () => ({ 'convert.json': { 'old/A': 'e2e/A' } }),
    before: {
      'apm.json': withUnknownKeys(
        {
          'old/A': {
            id: 'old/A',
            version: '1.0',
            repository: 'https://example.com/packages.xml',
            unknown: ['a.auf'],
          },
        },
        { dataVersion: '2', convertMod: 1 },
      ),
    },
    after: {
      'apm.json': withUnknownKeys({
        'e2e/A': { id: 'e2e/A', version: '1.0', unknown: ['a.auf'] },
      }),
    },
  }));
