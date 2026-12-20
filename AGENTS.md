# AGENTS.md

AviUtl Package Manager (apm) — AviUtl のプラグイン・スクリプトを管理する Electron 製デスクトップアプリ。TypeScript + Vite (electron-forge)。UI は React + tRPC(main 窓は単一ルートの App、About 窓も React)。ビジネスロジックは main プロセス(src/main/services)にあり、preload はログ捕捉と tRPC bridge の公開のみ(初期化フローは renderer 側の startup.ts)。

## 構成

| パス                 | 役割                                                                                                                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main/`          | メインプロセス。`index.ts` = エントリ、`api/` = tRPC ルーター、`services/` = ビジネスロジック。直下には fs / node に依存する部品(`install.ts` / `unzip.ts` / `resolvePath.ts` 等)も置く |
| `src/renderer/`      | 窓ごと(`main` / `about` / `splash`)。forge.config.ts の `renderer[]` と 1:1 対応。各ディレクトリの `index.html` がビルドの入口。直下の `ipcWrapper.ts` は preload 専用                  |
| `src/renderer/main/` | main 窓。単一 React ルート(`App.tsx`)+ タブごとのディレクトリ(`aviutl` / `packages` / `nicommons` / `settings` / `others`)+ 起動フロー(`startup.ts`)                                    |
| `src/shared/`        | electron 非依存の純粋モジュール。ユニットテストの主対象。`ipcChannels.ts` は preload 専用 IPC のチャンネル名定義(他はすべて tRPC。理由はファイル内コメント)                             |

プロセス構成・main プロセスの内訳・データフローの詳細は ARCHITECTURE.md を参照。

## コマンド

```
yarn lint       # prettier --check + eslint + 依存の固定の照合(報告のみ。自動修正は yarn fix)
yarn lint:ts    # tsc --noEmit
yarn test       # vitest run (src/**/*.test.{ts,tsx})
yarn package    # electron-forge package(ThirdPartyNotices 生成込み)
yarn test:e2e   # Playwright E2E (e2e/)。パッケージ版を起動するため先に yarn package が必要。--user-data-dir で一時 userData を渡して起動するため実プロファイルは汚さない
yarn start      # 開発起動
```

PR 前に上記 3 つ(lint / lint:ts / test)がすべて緑であること。

## 確定方針(変更しない)

開発方針の単一ソース(旧 ROADMAP.md を統合)。変更は PR 経由で行う(履歴 = 意思決定ログ)。

- **apm は AviUtl1 専用。AviUtl2(ExEdit2)には対応しない**(#2163、2026-08 決定。理由は下の却下表)。ただしこの判断は 2026-08 時点の競争環境に依存しているため、**前提が崩れたら再評価する**(再評価条件: aviutl2-catalog の開発停止・apm-data 相当の資産が流用可能になる形式変更・インストーラ版のパス構造変更のいずれか)
- **v4 フルリライトはしない**。main 窓のタブ移行(Strangler Fig)は完了。新規画面・大改修する画面は React + tRPC で書く(About 窓が実装パターンの前例)
- **挙動変更と構造変更を同じ PR に混ぜない**。構造だけを変える PR では現行動作を保存し、途中で見つけたバグは issue 化して別 PR で直す
- v3.x を小出しリリース(v4 番号は使わない)。リリースは release-it(手順は RELEASING.md、ブランチ運用は BRANCHING.md)
- Windows メイン。明らかなクラッシュは直す。ビルドは 3 OS 継続 — mac/Linux 版に確たる実需要があるからではなく、開発環境が macOS であること(開発者自身の動作確認に必要)と、ファイル操作中心のアプリでクロスプラットフォーム維持コストが低いことが理由。維持コストが上がったら縮小を検討してよい
- dataURL は自由入力を維持(allowlist しない)。防御は `src/main/resolvePath.ts` の同一オリジン + 親ディレクトリ脱出禁止 + 未承認オリジン追加時の一度だけの確認ダイアログ(#2377)+ README/SECURITY での注意喚起
- i18n は後回し(まず日本語のまま。英語 UI は #1879)
- メジャー依存更新は 1 PR = 1 major。dependabot が major を止めるのは「既知の固定」の表にある依存だけで、ほかの依存の major は dependabot が PR を出す。`groups` にまとめた依存(`eslint*` など)は、major も 1 本の PR にまとめて出す
- テスト: ユニットは Vitest。electron に依存しない純粋関数を優先してテストする
- `src/shared/` = electron 完全非依存の純粋モジュール(main / renderer 両方から import 可)。electron や fs に依存するものは `src/main/` に置く(preload から使うものは `src/renderer/` 直下)

### 却下した選択肢(再提案しない)

| 選択肢                                 | 却下理由                                                                                                                                                                                                                                                                               |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v4 全面リライト(#2169)                 | 機能喪失リスクが大きく、コンフリクトも解消不能に近い。Strangler Fig の段階移行で置き換えた                                                                                                                                                                                             |
| AviUtl2(ExEdit2)対応(#2163)            | プラグインが完全新形式で v1 と非互換のため apm-data の資産(285 件)が流用できない。installationPath 単一基準のパス解決がインストーラ版 AviUtl2(exe と ProgramData 分離・要管理者昇格)と構造的に不適合。専用マネージャの aviutl2-catalog が 1 年先行しており、後発参入の投資対効果がない |
| dataURL の allowlist 化                | 自作パッケージ・サードパーティデータの検証というユースケースを壊す                                                                                                                                                                                                                     |
| semantic-release / changesets への移行 | release-it + conventional-changelog で十分。ツール入れ替えのコストに見合わない                                                                                                                                                                                                         |
| React 移行と同時の i18n 導入           | 移行の変更量を最小に保つため分離                                                                                                                                                                                                                                                       |

## 既知の固定と理由(上げる前に必ず読む)

固定を読む道具は 3 つあり、それぞれ自分の設定ファイルしか読まない。dependabot は `.github/dependabot.yml` の `ignore`、ncu は `.ncurc.json` の `reject`、merge-gate は `.github/merge-policy.json` の `dependabot.pinned` を読む。ncu は `target` を minor にしてあるので、どの依存も major には上げない。ただし 0.x の依存(`trpc-electron` など)は minor でも破壊的変更が入りうるのに、ncu も dependabot も止めない。止めるなら、この表に行を足す。理由はこの表にだけ書き、設定ファイルには書かない。表の「依存」「止め方」列と 3 つの設定ファイルが揃っているかは `yarn lint`(`scripts/checkDependencyPins.mjs`)が確かめる。

| 依存                                                                   | 止め方                                                                                  | 理由                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `extract-zip`                                                          | `resolutions` で `@electron-internal/extract-zip` へ差し替える。merge-gate は判断に回す | Node 24.16 / 24.17 では `extract-zip` が使う `yauzl@2` が壊れており、forge の `package` / `make` / `publish` が「Copying files」後に**無言で失敗する**(exit 0 で `out/` が空。electron/forge#4277、electron/electron#51619)。差し替え先は Electron 自身の drop-in で、`@electron/packager` 20 が既に採用済み。forge 7.11.2 が要求するのは packager `^18.3.5` で、18 系の最新 18.4.4 でも旧 `extract-zip` のままなので、minor 上げでは解消しない。**forge 8(packager 20)へ上げたらこの `resolutions` は不要になるので外す** |
| `@electron-forge/*`                                                    | 完全固定。dependabot は major を上げず、ncu は上げない。merge-gate は判断に回す         | plugin-vite は公式に experimental で、README に「API 安定性の保証は無い / マイナーで破壊的変更が入りうる」と明記されている。forge を上げるときは Vite プラグインの移行手順(リリースノート)を先に読む。`@electron-forge/*` はすべて同じバージョンに揃える                                                                                                                                                                                                                                                                   |
| `monaco-editor`                                                        | 完全固定。ncu は上げない。merge-gate は判断に回す                                       | 0.x なので、minor でも破壊的変更が入りうる。`vite.plugins.config.ts` が `min/vs` を丸ごと同梱しており、`MONACO_EXCLUDED` が古くなると、ビルドは通るのに起動時に落ちる                                                                                                                                                                                                                                                                                                                                                      |
| `@trpc/*`、`@tanstack/react-query`                                     | dependabot は major を上げない                                                          | `@trpc/tanstack-react-query` が react-query の major を peer 依存で指定しているので、react-query だけを先に上げると peer 依存を満たさなくなる。tRPC と同時に上げる                                                                                                                                                                                                                                                                                                                                                         |
| `electron`、`electron-store`、`eslint`、`typescript-eslint`、`matcher` | dependabot は major を上げない                                                          | 確定方針の 1 PR = 1 major に従い、計画して上げる。どれも 2026-06 に、再建計画の Phase 6 で手作業で上げるために止めたもの(fa4fc6a5)。依存ごとの理由は記録されていない。`eslint` の 10 は、上げると `eslint-plugin-import` の peer 依存(`^9` まで)を満たさなくなる(2026-12 時点)                                                                                                                                                                                                                                             |

## 作業スタイル

- コミットは細かめ(論理単位で分割)、Conventional Commits(`feat:` `fix:` `build:` `ci:` `docs:` 等、commitlint あり)
- `main` へ直接 push しない。ブランチを切って PR 経由(ブランチ運用は BRANCHING.md)
- 分からないこと・方針が割れることは質問してから進める
- テストは意味のあるものだけ。過剰な抽象化・スコープ拡大は避ける
- 書き分けの原則: **コードには How、テストコードには What、コミットログには Why、コードコメントには Why not**。コードコメントは「なぜこう書かないか(採らなかった選択肢・制約)」を残す場所で、コードを読めば分かることは書かない
- 構造を移行している最中のコードは「特性化テストで現行動作を固定 → 置き換え → テスト緑」の順で進める。移行中に挙動変更の判断を持ち込まないための**作業手順**であって、現行動作を製品仕様として承認するものではない。移行が済んだ領域を設計しなおすときは、現行動作は前提ではなく検討対象

## マージの判断

メンテナの判断なしでマージしてよい PR の条件は `.github/merge-policy.json` に書く(ここには書き写さない)。`merge-gate` ジョブが PR ごとに `merge: auto-ok` か `merge: needs-maintainer` のラベルを付け、理由をジョブサマリーに出す。

- 判断が要るのは、挙動を変える type(`feat` / `fix` / 破壊的変更)、main プロセス・preload・パスの安全性・インストーラ・ビルドと CI の設定に触れる PR、日本語の文言が変わる PR、テストを減らすか止める PR、大きい PR。
- workflow は `pull_request_target` で動き、default ブランチ(main)の workflow・基準・スクリプトを使う。PR の中で基準や workflow を書き換えても、その PR は main にある基準で判定される。差分だけは PR の base と head で取るので、積み上げた PR は下の PR との差分で判定される。
- ラベルは判定の表示であって、マージの許可ではない。auto-merge はこのラベルではまだ動かさない。
- スクリプトで見分けられないもの: type の偽り(refactor と名乗って `src/renderer/` の挙動を変える)、文言の並べ替え、CSS での表示の変更、テストの期待値の反転。auto-ok の PR も、差分を一度は読む。

## ユビキタス言語(Phase 5 の設計しなおしで確定)

ドメイン概念とコード上の名前の対応。新しい識別子はこの表に合わせる。

| 概念                     | コード上の名前                                                                                                                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| インストール先(集約)     | `Installation` / `openInstallation`(`src/main/installation.ts`)。引数・変数の慣用略は `inst`、パス文字列は `installationPath`(Config キー・DOM id `#installation-path` と一致。`instPath` とは略さない)      |
| 導入記録                 | `Ledger`(`src/main/Ledger.ts`)。ディスク上の実体は `{installationPath}/apm.json`                                                                                                                             |
| 状態付きパッケージ       | `PackageState`(`src/types/packageState.d.ts`)。変数も `packageState`                                                                                                                                         |
| パッケージ ID とその変換 | `src/shared/packageId.ts` に一本化。`isPackageId` を通した ID は `PackageId` 型になる。ID は展開先のフォルダ名にも使うので、`PackageId` は `SafeRelativePath`(`src/shared/packageInfoValidation.ts`)でもある |
| ローカルリポジトリ       | `Installation.localRepoPath`(`{installationPath}/packages.json`)                                                                                                                                             |
| データ取得先             | 概念・ドキュメント・UI 表記は **dataURL**、コード識別子は camelCase の **dataUrl** 系(`config.dataUrl` 等)                                                                                                   |

改名してはいけないもの(互換のための例外):

- ディスク形式のキー・ファイル名: `config.json` のキー(`dataURL.main` 等)、`apm.json`(ファイル名と `convertMod` 等のキー)
- apm-schema 由来のフィールド(`pageURL` / `downloadURLs` 等)
- インストーラ引数のプレースホルダ `$instpath`(ユーザーデータに書かれる書式)
- JSDoc・コメントの「旧 〜 と同一の挙動」に現れる旧実装の識別子(歴史的記述)

## 言語規約

| 対象                                                    | 言語                                                                                       |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| UI 文字列・ダイアログ文言                               | 日本語                                                                                     |
| ドキュメント(AGENTS.md / ARCHITECTURE.md 等)            | 日本語                                                                                     |
| コミット件名・本文、PR タイトル・本文                   | 日本語(type/scope は Conventional Commits の英語。dependabot 等の自動生成は英語のまま許容) |
| テストの describe / it                                  | 日本語                                                                                     |
| コード内の補足コメント(意図・背景の説明)                | 日本語                                                                                     |
| JSDoc の定型部(`@param` / `@returns` の説明文)          | 英語(既存コードに合わせる)                                                                 |
| エラーメッセージ・ログ(`throw new Error` / `log.error`) | 英語(開発者向け内部文字列。ユーザーに見せるダイアログは日本語)                             |
| 識別子(変数・関数・ファイル名)                          | 英語                                                                                       |

## 落とし穴

機械化できる制約は ESLint で強制し、背景説明は該当コードのコメントに置く(ここには lint・型で守れない判断基準だけを残す)。lint 化済み: monaco-editor の型のみインポート、renderer での fs 直接 import 禁止、`src/shared` での Node 組み込み・fs-extra・electron・main への import 禁止、renderer で tRPC クライアントを作るのは窓ごとに 1 か所だけ(いずれも `eslint.config.mjs` の `no-restricted-imports`)。コード側に説明があるもの: `compareVersion` の NaN 返却(JSDoc)、起動フローの順序(`src/renderer/main/startup.ts` のコメント)。

- main 窓は単一 React ルートだが、複数箇所から共有する実行状態(一覧再取得の phase・installationPath・firstLaunch)は `packages/packagesListCheck.ts` のようにモジュールシングルトン(`createStore`)+ `useSyncExternalStore` で持つ(起動元と表示側が別タブにまたがるため)。main プロセスのデータを書き換えたあとは、`invalidate.ts` の `invalidatePackages` / `invalidateCore` で react-query のキャッシュを無効にし、表示側に取り直させる。コンポーネント間の通知に DOM イベントは使わない
- `src/shared` は renderer からも import するので、fs などの副作用は呼び出し側から関数の引数で渡す(前例: `validateDataUrls` の `fileExists`、`getInstalledVersionOfPackage` の `filesExist`)。lint が止めるのは `src/shared` からの直接の import だけで、**npm パッケージの中で Node の fs などを使っているものは lint では止まらない**(renderer のビルドが落ちて初めて分かる)。`src/shared` に npm パッケージを足すときは、renderer で動くかを確かめる
- trpc-electron(electron-trpc の tRPC 11 対応フォーク。0.7.1 までの本家は tRPC 11 非互換)は falsy なトップレベル入力(`false` / `0` / `''`)を `undefined` に変換する(main ハンドラが `input: g ? deserialize(g) : void 0` と真偽値評価しているため)。tRPC procedure の入力にプリミティブの boolean / number を直接渡さず、必ずオブジェクトで包む(`{ update: boolean }` 等)
- 外から読んだ JSON は、読んだ直後に `src/shared/parse/` の `parse*` に通す(`parsePackagesFile` など)。返す形はファイルごとに違い、`Verified*` 型を返すのは `parsePackagesFile` と `parseCoreFile` の 2 つだけ。不正な値を throw で止めるか、`rejected` などに分けて返すかも揃っていない
- **バンドルできない依存がある**(一覧は `vite.base.config.ts`)。自身の `__dirname` からファイルを読むもの(`7zip-bin` / `win-7zip` の実行ファイル)で、external にして `node_modules` ごと同梱する
- 上の一覧から漏れるとパッケージ版だけが `MODULE_NOT_FOUND` で落ちるが、**Electron が main のロード例外をダイアログに出すため stderr には何も出ず「窓が開かない」としか見えない**。`assertExternals` プラグインが静的 import(`chunk.imports`)と出力コードの生 `require()` の両方を見てビルド時に落とすので、そのエラーが出たら「バンドルできるよう静的 import に直す」か「一覧に足す」かを選ぶ。外部化した依存がさらに実行時に require する依存は external にせず同梱一覧にだけ足す(external にするとバンドル内の別の import まで外部化される)
- **UI 要素の `id` は E2E のセレクタ契約**(`#install-package` / `#uninstall-package` / `#check-packages-list` / `#clear-cache` / `#install-aviutl` / `#installation-path` / `#packages-list` / `#data-url` / `#set-data-url` ほか)。見た目のリファクタで消しても PR 前の 3 コマンド(lint / lint:ts / test)は緑のままで、気づくのは Windows の `yarn package` → `yarn test:e2e` を通したときになる。CI では `e2e.yml` が PR ごとに Windows で同じ 2 コマンドを走らせる。手元で確かめるには同じ 2 コマンドが要る
- renderer のエントリは `index.html` の `<script type="module">` で、webpack plugin のような JS 自動注入は無い。窓を追加するときは forge.config.ts の `renderer[]` と `vite.renderer.config.ts` の `SOURCE_DIRS` の両方に足す(前者だけだとビルドが「Unknown renderer entry point」で落ちる)
