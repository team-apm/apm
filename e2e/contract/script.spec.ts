import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { MODIFIED } from '../fixtures';
import { expect, ledger, test } from './contract';

const DATE = expect.stringMatching(/^\d{4}\/\d{2}\/\d{2}$/);

// 形だけの確認にしないのは、ID が利用者の apm.json と packages.json に残り、
// 変わると導入済みのスクリプトを見失うため
const SAMPLE_ID = 'script_8151325';
const OTHER_ID = 'script_d0941e6';

const script = (id: string, name: string) => ({
  id,
  name,
  overview: 'スクリプト',
  description: `スクリプト一覧: ${name}.anm`,
  developer: '作者',
  dependencies: [],
  pageURL: 'https://example.com/',
  downloadURLs: ['https://example.com/'],
  latestVersion: '2026/01/01',
  files: [{ filename: `script/dev/${name}.anm` }],
});

for (const [title, existing] of [
  ['初めて入れるとき', []],
  ['ほかのスクリプトの記録があるとき', [script(OTHER_ID, 'other')]],
] as const) {
  test(`配布サイトの窓でダウンロードすると、スクリプトを置き、packages.json と apm.json に書き足す: ${title}`, async ({
    cleanup,
    contract,
  }) => {
    let page = '';
    const site = createServer((_req, res) => {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(page);
    });
    await new Promise<void>((resolve) =>
      site.listen(0, '127.0.0.1', () => resolve()),
    );
    cleanup(() => void site.close());
    const siteUrl = `http://127.0.0.1:${(site.address() as AddressInfo).port}/`;

    const ledgerBefore = Object.fromEntries(
      existing.map((p) => [p.id, '2026/01/01']),
    );
    await contract({
      before: {
        'apm.json': ledger(ledgerBefore),
        ...(existing.length > 0 && {
          'packages.json': { version: 3, packages: existing },
        }),
      },
      data: (publish) => {
        const { url } = publish({
          'outside.lua': '',
          'dist/sample.anm': 'anm',
          'dist/lib/a.lua': 'lua',
          'dist/readme.txt': '',
        });
        page = `<a href="${url}">ダウンロード</a>`;
        return {
          'list.json': {
            core: { path: 'core.json', modified: MODIFIED },
            convert: { path: 'convert.json', modified: MODIFIED },
            packages: [{ path: 'packages.json', modified: MODIFIED }],
            scripts: [{ path: 'scripts.json', modified: MODIFIED }],
          },
          'scripts.json': {
            webpage: [{ url: siteUrl, developer: '配布サイト' }],
            scripts: [
              {
                match: ['*.zip'],
                folder: 'dev',
                developer: '作者',
                dependencies: ['e2e/Dep'],
              },
            ],
          },
        };
      },
      operate: async (apm) => {
        await Promise.all([
          apm.install('配布サイト'),
          apm.app
            .waitForEvent('window')
            .then((window) => window.getByText('ダウンロード').click()),
        ]);
        await expect(apm.row('sample')).toContainText('インストール済み: ');
      },
      after: {
        'apm.json': ledger({ ...ledgerBefore, [SAMPLE_ID]: DATE }),
        'packages.json': {
          version: 3,
          packages: [
            ...existing,
            {
              id: SAMPLE_ID,
              name: 'sample',
              overview: 'スクリプト',
              description: 'スクリプト一覧: sample.anm',
              developer: '作者',
              dependencies: ['e2e/Dep'],
              pageURL: siteUrl,
              downloadURLs: [siteUrl],
              latestVersion: DATE,
              files: expect.arrayContaining([
                { filename: 'script/dev/sample.anm' },
                { filename: 'script/dev/lib', isDirectory: true },
              ]),
            },
          ],
        },
        'script/dev/sample.anm': 'anm',
        'script/dev/lib/a.lua': 'lua',
      },
    });
  });
}

test('配布サイトから入れたスクリプトを削除すると、packages.json からも消える', ({
  contract,
}) =>
  contract({
    before: {
      'apm.json': ledger({
        [SAMPLE_ID]: '2026/01/01',
        [OTHER_ID]: '2026/01/01',
      }),
      'packages.json': {
        version: 3,
        packages: [script(SAMPLE_ID, 'sample'), script(OTHER_ID, 'other')],
      },
      'script/dev/sample.anm': 'sample',
      'script/dev/other.anm': 'other',
    },
    operate: async (apm) => {
      await apm.uninstall('sample');
      await expect(apm.row('sample')).toHaveCount(0);
    },
    after: {
      'apm.json': ledger({ [OTHER_ID]: '2026/01/01' }),
      'packages.json': { version: 3, packages: [script(OTHER_ID, 'other')] },
      'script/dev/other.anm': 'other',
    },
  }));

test('最後のスクリプトを削除すると、packages.json ごと消える', ({ contract }) =>
  contract({
    before: {
      'apm.json': ledger({ [SAMPLE_ID]: '2026/01/01' }),
      'packages.json': {
        version: 3,
        packages: [script(SAMPLE_ID, 'sample')],
      },
      'script/dev/sample.anm': 'sample',
    },
    operate: (apm) => apm.uninstall('sample'),
    after: { 'apm.json': ledger({}), 'script/dev/': null },
  }));
