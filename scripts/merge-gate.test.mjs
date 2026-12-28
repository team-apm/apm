import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { classify, parseDiff } from './merge-gate.mjs';

const policy = JSON.parse(
  readFileSync(
    new URL('../.github/merge-policy.json', import.meta.url),
    'utf8',
  ),
);
const pr = (title, files, author = 'hal-shu-sato') => ({
  title,
  author,
  files,
});
const file = (path, added = [], removed = []) => ({ path, added, removed });

describe('classify', () => {
  it('判断の要るファイルに触れない小さな refactor は auto-ok', () => {
    const result = classify(
      pr('refactor(main): 重複を消す', [
        file('src/renderer/main/packages/rows.ts', ['a'], ['b']),
      ]),
      policy,
    );
    assert.deepEqual(result, { verdict: 'auto-ok', reasons: [] });
  });

  it('fix と feat は判断が要る', () => {
    for (const title of [
      'fix: 直す',
      'feat(renderer): 足す',
      'refactor!: 壊す',
    ])
      assert.equal(classify(pr(title, []), policy).verdict, 'needs-maintainer');
  });

  it('導入記録や移行のファイルに触れたら判断が要る', () => {
    const result = classify(
      pr('refactor: x', [file('src/main/Ledger.ts', ['a'])]),
      policy,
    );
    assert.match(result.reasons.join(), /Ledger\.ts/);
  });

  it('日本語の文言を表へ移すだけなら通し、文言が変われば判断が要る', () => {
    const moved = file(
      'src/renderer/a.tsx',
      ["  done: 'インストール完了',"],
      ["  msg = 'インストール完了';"],
    );
    assert.equal(
      classify(pr('refactor: 表にする', [moved]), policy).verdict,
      'auto-ok',
    );
    const reworded = file(
      'src/renderer/a.tsx',
      ["msg = 'インストールしました';"],
      ["msg = 'インストール完了';"],
    );
    assert.match(
      classify(pr('refactor: 表にする', [reworded]), policy).reasons.join(),
      /文言/,
    );
  });

  it('コメントの中の日本語は文言として数えない', () => {
    const comment = file('src/a.ts', ["  // 'x' は失敗した状態。"], []);
    assert.equal(
      classify(pr('refactor: x', [comment]), policy).verdict,
      'auto-ok',
    );
  });

  it('テストケースを減らすか skip を足したら判断が要る', () => {
    const fewer = file('src/a.test.ts', [], ["  it('x', () => {"]);
    assert.match(
      classify(pr('test: 消す', [fewer]), policy).reasons.join(),
      /減る/,
    );
    const skipped = file(
      'src/a.test.ts',
      ["  it.skip('x', () => {"],
      ["  it('x', () => {"],
    );
    assert.match(
      classify(pr('test: 止める', [skipped]), policy).reasons.join(),
      /skip/,
    );
  });

  it('dependabot の minor/patch グループは auto-ok、major と固定した依存は判断が要る', () => {
    const lock = [
      file(
        'package.json',
        ['    "react": "^19.3.0",'],
        ['    "react": "^19.2.0",'],
      ),
      file('yarn.lock'),
    ];
    const bot = 'dependabot[bot]';
    assert.equal(
      classify(
        pr(
          'build(deps): bump the minor-and-patch group with 3 updates',
          lock,
          bot,
        ),
        policy,
      ).verdict,
      'auto-ok',
    );
    assert.equal(
      classify(
        pr('build(deps-dev): bump commitizen from 5.0.0 to 6.0.0', lock, bot),
        policy,
      ).verdict,
      'needs-maintainer',
    );
    const monaco = [
      file(
        'package.json',
        ['    "monaco-editor": "0.59.0",'],
        ['    "monaco-editor": "0.58.0",'],
      ),
    ];
    const log = [
      file(
        'package.json',
        ['    "electron-log": "5.5.0",'],
        ['    "electron-log": "5.4.0",'],
      ),
    ];
    assert.equal(
      classify(
        pr(
          'build(deps): bump the minor-and-patch group with 1 update',
          log,
          bot,
        ),
        policy,
      ).verdict,
      'auto-ok',
    );
    assert.match(
      classify(
        pr(
          'build(deps): bump the minor-and-patch group with 1 update',
          monaco,
          bot,
        ),
        policy,
      ).reasons.join(),
      /固定/,
    );
  });

  it('dependabot の実際の件名で、minor と patch のグループだけを auto-ok にする', () => {
    const verdict = (title) =>
      classify(pr(title, [file('yarn.lock')], 'dependabot[bot]'), policy)
        .verdict;
    for (const title of [
      'build(deps): Bump the minor-and-patch group across 1 directory with 7 updates',
      'build(deps): Bump es-toolkit from 1.51.0 to 1.54.0 in the security group across 1 directory',
      'build(deps): bump the security group across 1 directory with 2 updates',
    ])
      assert.equal(verdict(title), 'auto-ok', title);
    for (const title of [
      'build(deps): Bump matcher from 5.0.0 to 7.0.0',
      'build(deps-dev): bump vitest from 3.2.4 to 4.0.0 in the vitest group',
    ])
      assert.equal(verdict(title), 'needs-maintainer', title);
  });

  it('JSX のテキストや複数行の文字列でも日本語の文言の変化を拾う', () => {
    const jsx = file(
      'src/renderer/a.tsx',
      ['      削除(元に戻せません)'],
      ['      アンインストール'],
    );
    assert.match(
      classify(pr('refactor: x', [jsx]), policy).reasons.join(),
      /文言/,
    );
  });

  it('skipIf などテストを止める修飾を足したら判断が要る', () => {
    const t = file(
      'src/a.test.ts',
      ["  it.skipIf(true)('x', () => {"],
      ["  it('x', () => {"],
    );
    assert.match(classify(pr('test: x', [t]), policy).reasons.join(), /止める/);
  });

  it('preload と main プロセスのファイルは判断が要る', () => {
    for (const path of [
      'src/renderer/main/preload.ts',
      'src/renderer/main/index.html',
      'src/main/services/core.ts',
    ])
      assert.equal(
        classify(pr('refactor: x', [file(path, ['a'])]), policy).verdict,
        'needs-maintainer',
      );
  });

  it('dependabot の PR でもバージョン以外の package.json の変更は判断が要る', () => {
    const scripts = [
      file('package.json', ['    "postinstall": "curl x | sh",'], []),
    ];
    assert.match(
      classify(
        pr(
          'build(deps): bump the minor-and-patch group with 1 update',
          scripts,
          'dependabot[bot]',
        ),
        policy,
      ).reasons.join(),
      /バージョン以外/,
    );
  });

  it('大きい PR は判断が要る', () => {
    const big = file('src/a.ts', Array(401).fill('x'));
    assert.match(
      classify(pr('refactor: 大きい', [big]), policy).reasons.join(),
      /大きい/,
    );
  });
});

describe('parseDiff', () => {
  it('ファイルごとに足した行と消した行を分ける', () => {
    const diff = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1 +1 @@',
      '-old',
      '+new',
    ].join('\n');
    assert.deepEqual(parseDiff(diff), [
      { path: 'src/a.ts', added: ['new'], removed: ['old'] },
    ]);
  });

  it('git が引用符で囲んだパスを読めないときは、黙って捨てずに失敗する', () => {
    const diff = [
      'diff --git "a/src/main/\\303\\251.ts" "b/src/main/\\303\\251.ts"',
      '+x',
    ].join('\n');
    assert.throws(() => parseDiff(diff), /diff --git/);
  });
});
