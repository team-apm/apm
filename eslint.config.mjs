import { builtinModules } from 'node:module';
import eslint from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import { importX } from 'eslint-plugin-import-x';
import { configs as jsdocConfigs } from 'eslint-plugin-jsdoc';
import globals from 'globals';
import { config, configs as tseslintConfigs } from 'typescript-eslint';

// monaco-editor を値インポートするとバンドラが Monaco 全体を取り込み、
// ビルドにヒープ拡大が必要になる。実行時は vite.plugins.config.ts の
// monacoAssets が同梱する AMD ビルドを @monaco-editor/loader が読み込む
// (CSP が CDN を許可しないため)
const monacoTypeOnlyImport = {
  name: 'monaco-editor',
  allowTypeImports: true,
  message:
    'monaco-editor は型のみインポート可(実行時は同梱 AMD ビルドを loader が読み込む)。enum 値は onMount で渡される monaco インスタンスから取る。',
};

export default config(
  // .claude/worktrees は Claude Code の並行セッション用 worktree(git 管理外)
  {
    ignores: ['node_modules/**', 'out/**', '.vite/**', '.claude/worktrees/**'],
  },
  eslint.configs.recommended,
  jsdocConfigs['flat/recommended'],
  tseslintConfigs.recommended,
  importX.flatConfigs.recommended,
  importX.flatConfigs.electron,
  importX.flatConfigs.typescript,
  prettier,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      'prefer-arrow-callback': 'error',
      // 旧 no-var-requires off の引き継ぎ(typescript-eslint 8 でルール名変更)
      '@typescript-eslint/no-require-imports': 'off',
    },
    settings: {
      'import-x/resolver-next': [createTypeScriptImportResolver()],
    },
  },
  {
    // type-aware ルールは tsconfig に含まれる TS ファイルだけに適用する
    // (この設定ファイル自身などが parserOptions.project のエラーになるため)
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parserOptions: {
        project: 'tsconfig.json',
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-restricted-imports': [
        'error',
        { paths: [monacoTypeOnlyImport] },
      ],
    },
  },
  {
    // renderer のビルドには Node ポリフィルが無く、fs が混入すると
    // ビルドが落ちる。直接 import はここで、src/shared 経由の依存は下の
    // src/shared の制限で検出する(npm パッケージ経由の推移的依存までは
    // 検出できない — その場合はビルド失敗が検出線)
    files: ['src/renderer/**/*.ts', 'src/renderer/**/*.tsx'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            monacoTypeOnlyImport,
            ...['fs', 'node:fs', 'fs-extra', 'original-fs'].map((name) => ({
              name,
              message:
                'renderer のビルドには Node ポリフィルが無いため fs は import 不可。表示用の定数・純関数は src/shared/packageDisplay.ts のように fs 非依存モジュールへ分離する。',
            })),
          ],
          patterns: [
            {
              group: ['fs/*', 'node:fs/*'],
              message:
                'renderer のビルドには Node ポリフィルが無いため fs は import 不可。',
            },
          ],
        },
      ],
    },
  },
  {
    // 上の @typescript-eslint/no-restricted-imports に足さないのは、flat config が
    // ルールの options を丸ごと置き換えるため。例外ファイルで外すときに fs の
    // 制限まで書き直すことになる
    files: ['src/renderer/**/*.ts', 'src/renderer/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@trpc/client',
              importNames: [
                'createTRPCClient',
                'createTRPCProxyClient',
                'createTRPCUntypedClient',
              ],
              message:
                '1 窓に tRPC クライアントは 1 個だけ(main 窓は TrpcProvider、about 窓は App)。複数作るとリクエスト ID が衝突し、他方のリクエストへの応答で resolve される。かつて preload 側クライアントと共存させるため shared/trpcIdNamespace.ts で ID 空間を偶奇分離していた。再び複数が必要になったら git 履歴から復元する。',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/renderer/main/TrpcProvider.tsx', 'src/renderer/about/App.tsx'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    // src/shared は renderer からも import されるため、Node・electron と
    // main への依存を持ち込まない。必要な副作用は呼び出し側から関数で渡す。
    // renderer と同じ @typescript-eslint/no-restricted-imports に書かないのは、
    // 上の monaco の制限を options ごと置き換えてしまうため
    files: ['src/shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            ...builtinModules,
            'fs-extra',
            'original-fs',
            'electron',
            'electron-log',
            '7zip-bin',
            '7zip-bin-full',
            'node-7z',
            'ssri',
          ].map((name) => ({
            name,
            message:
              'src/shared は renderer からも import するため Node・electron 依存は不可。fs などは呼び出し側から関数で渡す。',
          })),
          patterns: [
            {
              group: ['node:*', 'fs/*', 'electron/*', 'electron-log/*'],
              message:
                'src/shared は renderer からも import するため Node・electron 依存は不可。',
            },
            {
              group: ['**/main', '**/main/**'],
              message:
                'src/shared から main プロセスのモジュールは import 不可。必要な関数は呼び出し側から渡す。',
            },
          ],
        },
      ],
    },
  },
  {
    // 印の名前は動作と合っていないので、意味を読み違えやすい。parsePackagesXml は
    // 旧形式のデータを今の形に直す側なので除く
    files: ['src/**/*.ts', 'src/**/*.tsx'],
    ignores: [
      '**/*.test.ts',
      '**/*.test.tsx',
      'src/shared/packageFiles.ts',
      'src/shared/parsePackagesXml.ts',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'MemberExpression[property.name=/^is(InstallOnly|UninstallOnly|Obsolete)$/]',
          message:
            'ファイルの印は src/shared/packageFiles.ts の関数(isShared / keepsExisting / isObsolete / isRequired)で読んでください。',
        },
      ],
    },
  },
  {
    // テストは書き込んだ結果を確かめるために読むので対象外
    files: ['src/main/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'fs-extra',
              importNames: [
                'readJson',
                'readJsonSync',
                'readJSON',
                'readJSONSync',
              ],
              message:
                '外から来た JSON は読んだ地点で src/shared/parse/ のパーサに通す。パーサが要らないファイルなら、import の行に eslint-disable-next-line と理由を書く。',
            },
          ],
        },
      ],
    },
  },
);
