# ARCHITECTURE

apm の構造の現在地。作業ルール・確定方針は [AGENTS.md](AGENTS.md) を参照。

## プロセス構成

Electron の 3 窓 + main プロセス。窓はすべて `sandbox: true`。

| 窓     | renderer                                                                                                               | preload                         |
| ------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| main   | `src/renderer/main/`(単一 React ルートの `App` + tRPC。タブ単位のディレクトリ。起動フローは `startup.ts` — 順序が仕様) | ログ捕捉 + tRPC bridge 公開のみ |
| about  | `src/renderer/about/`(React + tRPC)                                                                                    | ログ捕捉 + tRPC bridge 公開のみ |
| splash | `src/renderer/splash/`                                                                                                 | なし                            |

- ビジネスロジックは main プロセス(`src/main/services/`)。renderer からは tRPC(trpc-electron)で呼ぶ
- このほか `services/browser.ts` がダウンロード用のモーダルブラウザ窓を動的に生成する(forge の renderer エントリではない)
- IPC は tRPC に集約済み。例外は preload のエラーハンドラ用ダイアログの 1 チャンネルのみ(`src/shared/ipcChannels.ts` + `src/renderer/ipcWrapper.ts`。preload に tRPC クライアントを置けない理由は `src/shared/ipcChannels.ts` のコメントを参照)

## ディレクトリと責務

```
src/
  shared/     electron 完全非依存の純粋モジュール(main / renderer 両方から import 可)。
              ユニットテストの主対象。fs 依存の可否は AGENTS.md 落とし穴を参照
    parse/    外から読んだ JSON の検証(packages.json / コア / list.json /
              scripts / ID 変換辞書 / apm.json)
  main/       main プロセス(下記)
  renderer/   窓ごとの UI(上の表を参照)。main/ 配下はタブ単位
              (aviutl / packages / nicommons / settings / others)。
              直下の ipcWrapper.ts は preload 専用、trpc.ts は tRPC の React 文脈
  types/      型定義
```

main プロセスの内訳:

```
src/main/
  index.ts        エントリ(ログ・config 初期化、app イベント、ハンドラ登録)
  windows.ts      窓生成(splash / main / about)+ tRPC ハンドラの張り付け
  aboutWindow.ts  about 窓を開く関数の登録(生成は windows.ts)
  ipcHandlers.ts  preload 専用 IPC ハンドラの登録(エラーダイアログのみ)
  api/            tRPC ルーター(index = 集約、trpc = middleware、
                  ドメイン別ルーターの procedure から services/ を呼ぶ。
                  installationPath 入力は middleware が Installation に解決して渡す)
  services/       ビジネスロジック(packageList / packageInstall /
                  packageUninstall / scriptInstall / packageShare / core /
                  download / modList / migration / appUpdate / settings /
                  nicommons / browser / cache)と、その部品(installFlow =
                  アーカイブの取得・整合性の検証・配置を束ねる共通の手順、scriptInstallPlan、
                  tempFile、serviceContext = 親ウィンドウと設定の束ね)
  Config.ts       electron-store による設定
  installation.ts インストール先の集約 Installation(path / ledger() /
                  localRepoPath)。ユースケース系 services が受け取る
  Ledger.ts       導入記録 Ledger = {installationPath}/apm.json の読み書き
  その他          fs・OS に依存する部品(install / unzip / resolvePath /
                  safeRemove / writeJsonAtomic / integrity / apmPath /
                  shortcut / squirrel / getHash / joinUrlOrPath)
```

## データフロー(パッケージ管理の中核)

```mermaid
graph LR
  D[dataURL<br>既定: apm-data] -->|"download.ts"| T["一時ファイル<br>list.json / packages.json"]
  L["{installationPath}/packages.json<br>{installationPath}/editorPackages.json"] --> M
  T --> M["パッケージ一覧<br>modList.ts + packageList.ts"]
  M --> I["インストール / 更新判定<br>installPackageFlow(packageInstall.ts)"]
  I -->|"unzip + copy<br>(main/install.ts)"| P["{installationPath}/plugins, script 等"]
  I -->|導入記録| A["{installationPath}/apm.json<br>(Ledger)"]
```

- dataURL は自由入力(allowlist しない)。防御は `src/main/resolvePath.ts` の同一オリジン + 親ディレクトリ脱出禁止(確定方針)
- `{installationPath}` = ユーザーが選ぶ AviUtl インストールフォルダ。apm の状態はすべてここと electron-store(`Config.ts`)にある
- ファイルの整合性は apm-data 側の ssri ハッシュを `src/main/integrity.ts` で検証

## 移行(ユーザーデータのバージョン)

ディスク上のユーザーデータに版番号を持つ。**2 系統あり、独立に進む**。

| どこ                          | キー          | 進める関数                                 |
| ----------------------------- | ------------- | ------------------------------------------ |
| `{userData}/config.json`      | `dataVersion` | `migrationGlobal`(`services/migration.ts`) |
| `{installationPath}/apm.json` | `dataVersion` | `migrationByFolder`(同上)                  |

キーが無い状態が v1、`'2'` が v2、`'3'` が現行。契約は「**入力の版が何であれ出力は v3 の正規形**」で、段(1→2→3)は踏まない。移行は片道で、旧形式へ戻す経路は用意しない(確定方針)。

```
runStartupFlow(startup.ts)
  ├ migration.global        … config.json
  ├ initSettings            … dataURL が未設定なら既定値を書く
  └ changeInstallationPath(core.ts)
      ├ migrationByFolder   … apm.json(インストール先を切り替えるたび)
      └ convertPackageIds   … ID 変換辞書の適用(版移行ではない。下記)
```

### config.json(migrationGlobal)

1. `config.json` を `{userData}/Data/migration/` へ退避する
2. v3 が読まないキャッシュ(`mod.xml` / `core/core.xml` / `package/*_packages_list.xml` / `package/*_packages.xml`)を消す
3. `dataURL` / `modDate` / `checkDate` を削除する
4. `dataVersion: '3'` を書き、移行前の取得先を添えて案内ダイアログを出す

**dataURL は変換せず削除する。** 取得先はフォルダの URL で、その中のファイル構成が版ごとに変わっている(v1 `packages_list.xml` → v2 `packages.xml` → v3 `list.json` + 各 JSON)ため、サードパーティの取得先について新形式の置き場所を apm が知りようがない。既定値をここで書かないのは、「未設定なら既定値」の解決を `initSettings` の一箇所に保つため。

### apm.json(migrationByFolder)

1. apm.json を `{userData}/Data/migration/` へ退避する。**失敗したら例外**を投げ、破壊的な書き換えへ進まない
2. 各パッケージから `repository` を削除する(v3 のデータモデルに無い)
3. `dataVersion: '3'` を書く(2 と合わせて `Ledger.replacePackages` で 1 回の書き込みにする)
4. ローカルリポジトリ(`packages.xml`、v1 なら `packages_list.xml`)を `packages.json` へ変換する

4 を 3 の後に置くのは、手書きの XML が 1 つ壊れているだけで apm.json の移行が毎起動やり直しになるのを避けるため。変換に失敗しても apm.json は v3 で確定させ、元の XML は消さずに残してユーザーへ知らせる。形式の差分は `src/shared/convertPackagesV2toV3.ts` に集約している。

### ID 変換(版移行ではない)

`convertPackageIds`(`services/packageList.ts`)は apm-data が配る `convert.json` 辞書で apm.json 内のパッケージ ID を改名する。進捗は apm.json の `convertMod`(辞書の更新日時)で管理し、辞書が更新されるたびに走る**継続運用の仕組み**。`dataVersion` とは無関係。

## 導入記録の拡張

**未実装。** 決定と理由は AGENTS.md の確定方針。この節には、`apm.json` に足す形の案と、置き換えの段階を書く。**形は決まっていない(2026-12-31 に保留)。** 決まるまで、記録を書き込む実装を始めない。実装したら、その段階の記述を現在の構造の説明に書き換える。

### 形(案)

下の型と実例は、比較のための案。`apm.json` に一度書くと、あとから変えにくいので、ほかの案と比べてから決める。

`packages[id]` に任意のキー `installed` を足す。`dataVersion` は `'3'` のまま変えない。

```ts
type LedgerPackage = {
  id: string;
  version: string;
  /** 無ければ「記録なし」。apm が何を置いたかを知らない */
  installed?: InstalledRecord;
};

type InstalledRecord = {
  /** 読める形かどうか。知らない数字なら「記録なし」として扱い、中身は消さずに残す */
  format: 1;
  /** この記録を書いた apm のバージョン。誤った記録を書くバージョンが見つかったときに無視する */
  writtenBy: string;
  /** パッケージ名の写し。カタログから消えても一覧に出すため */
  name: string;
  /** apm が置いたと確かめたファイル */
  files: {
    /** インストール先からの相対パス。区切りは `/`。フォルダは中のファイルに開いて書く */
    path: SafeRelativePath;
    /** 置いたときの中身のハッシュ(ssri 形式) */
    hash: string;
    /** アンインストールで消さないファイル(カタログの isInstallOnly) */
    keepOnUninstall?: true;
  }[];
  /** 導入のときにもうあったが、apm が置いたと確かめられないファイル */
  unverified: {
    path: SafeRelativePath;
    /** 配布物のハッシュ。分かっていて、今の中身と違うときだけ書く */
    expected?: string;
  }[];
  /** プラグインがあとから作るファイルかフォルダ(カタログの isUninstallOnly)のうち、apm が置いていないもの */
  generated: { path: SafeRelativePath }[];
};
```

新しく導入したパッケージの例(ハッシュは省略して書いている):

```json
{
  "dataVersion": "3",
  "core": { "aviutl": "1.10", "exedit": "0.92" },
  "packages": {
    "tim/trapnt": {
      "id": "tim/trapnt",
      "version": "2013/03/24",
      "installed": {
        "format": 1,
        "writtenBy": "3.17.0",
        "name": "透明塗り",
        "files": [
          { "path": "script/tim/透明塗り.anm", "hash": "sha384-ta6jdFmZ…" },
          {
            "path": "script/tim/T_Alpha_Module.dll",
            "hash": "sha384-v9waBKk5…"
          }
        ],
        "unverified": [],
        "generated": []
      }
    }
  }
}
```

すでに入っていたパッケージを照合した例。`example.ini` は配布物と違い、`example.dll` は比べるハッシュが無く、`example.log` はプラグインが作る:

```json
"installed": {
  "format": 1,
  "writtenBy": "3.17.0",
  "name": "例のプラグイン",
  "files": [{ "path": "plugins/example.auf", "hash": "sha384-P7MQRYjM…" }],
  "unverified": [
    { "path": "plugins/example.ini", "expected": "sha384-x0Qm8fYb…" },
    { "path": "plugins/example.dll" }
  ],
  "generated": [{ "path": "plugins/example.log" }]
}
```

### 「確かめていない」の表し方

| `apm.json` の中身                        | 意味                                                      | 更新での扱い         | 削除での扱い                                                                                             |
| ---------------------------------------- | --------------------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------- |
| `installed` が無い                       | まだ照合していない。旧バージョンの apm が書いた記録も同じ | 照合してから決める   | 照合してから決める。カタログにも無ければ、今と同じく消せない                                             |
| `files` にあり、今の中身とハッシュが同じ | apm が置いたまま                                          | 確認せずに置き換える | ごみ箱へ移す                                                                                             |
| `files` にあり、ハッシュが違う           | 置いたあとに変わった                                      | 聞く                 | 残して名前を知らせる                                                                                     |
| `files` にあるが、ファイルが無い         | 利用者かほかのパッケージの削除で消えた                    | 置き直す             | 何もしない                                                                                               |
| `unverified` にあり、`expected` がある   | 配布物と違う。利用者が編集したとみなす                    | 聞く                 | 残して名前を知らせる                                                                                     |
| `unverified` にあり、`expected` が無い   | 比べるハッシュが無く、編集したか分からない                | 退避する             | 設定ファイルは残して名前を知らせる。ほかはごみ箱へ移す                                                   |
| `generated` にある                       | プラグインが作った                                        | 触らない             | フォルダは丸ごと残して名前を知らせる。ファイルは、設定ファイルなら残して名前を知らせ、ほかはごみ箱へ移す |

`expected` の有無で分けるのは、公開データの普通のファイル 679 件のうち 318 件にハッシュが無いため。確かめていないものをすべて残すと、すでに入っているパッケージの多くで、プラグインの本体を消せなくなる。設定ファイルだけは、編集したか分からなくても残す(2026-12-30 決定)。

### 設定ファイルとみなす拡張子

`.ini`、`.conf`、`.json`、`.xml`、`.stg` の 5 つ。大文字と小文字は区別しない。設定ファイルかどうかは記録に書かず、アンインストールのときに拡張子で決める。あとから一覧を変えても、書いた記録を直さずに済む。

この一覧で決めるのは、1 つずつ記録したファイルだけ。`generated` のフォルダは、中身を確かめられないので丸ごと残し、フォルダの名前を知らせる(2026-12-31 決定)。中のファイルを拡張子で選り分けない。公開データでは次の 5 つ。

- `plugins/extoolbar/`(`aoytsk/extoolbar`)
- `plugins/VCEEnc_stg` と `exe_files/VCEEncC`(`rigaya/VCEEnc`)
- `exe_files/NVEncC`(`rigaya/NVEnc`)
- `exe_files/QSVEncC`(`rigaya/QSVEnc`)

フォルダの指定は、apm がその中にファイルを置いたときも `generated` に書く。置いたファイルは `files` にも書くが、アンインストールではフォルダの決まりを優先し、動かさない。

公開データ(2026-12-22 に取得した 285 パッケージ)での実例:

| 拡張子  | 普通のファイル(どれもハッシュが無い)                            | プラグインが作るファイル(`isUninstallOnly`)                 |
| ------- | --------------------------------------------------------------- | ----------------------------------------------------------- |
| `.ini`  | 12 件。`plugins/x264guiEx.ini` や `plugins/DragFilter.ini` など | 5 件。`plugins/extoolbar.ini` や `plugins/wndman.ini` など  |
| `.conf` | 0 件                                                            | 6 件。`plugins/x264guiEx.conf` や `plugins/NVEnc.conf` など |
| `.json` | 0 件                                                            | 4 件。どれも patch.aul の `patch.aul.json`                  |
| `.xml`  | 5 件。`plugins/UniteWindow.xml` や `thresholds.xml` など        | 1 件。`plugins/SplitWindow.xml`                             |
| `.stg`  | 0 件                                                            | 0 件                                                        |

`.stg` は、`plugins/VCEEnc_stg` に置くエンコーダーのプロファイルの拡張子(配布元のソース、rigaya/VCEEnc の `VCEEnc/stg/` で確かめた)。このフォルダは丸ごと残すので、今の公開データには、`.stg` の指定で扱いが変わるファイルは無い。

拡張子では見分けられないものが 2 種類ある。

- `plugins/SortEffect_Setting.txt` は設定ファイルなのに、ごみ箱へ移る。`.txt` を加えないのは、残りの 5 件が説明書やスクリプトのデータらしい名前だから。
- `plugins/haarcascade_profileface.xml` と `plugins/haarcascade_frontalface_default.xml` は顔認識のデータなのに、残って名前が出る。

### 書くときと比べるときの決まり

- ほかのパッケージの `files`、`unverified`、`generated` のどれかにあるパスは、削除で動かさない。相手に `installed` が無ければ、カタログの `files` で見る。
- 上の決まりで残したファイルが、消すパッケージの置いた中身のままなら、残る側の `hash` をその中身に書き換える。書き換えないと、次に残る側を消すとき、利用者の編集と見間違える。
- ハッシュが違っても、ほかのパッケージの記録、`core` のハッシュ、`{userData}/Data/package/<ID>` の展開物のどれかと一致すれば、編集とはみなさない。更新が途中で失敗したときと、拡張編集を入れ直したときに起きる。
- 更新では、前の `files` にあって今回置かなかったファイルを、ディスクにある限り前のハッシュのまま残す。段階 2 で捨てると、更新で減ったファイル(例: `hebiiro/ObjectExplorer`)を段階 4 で片付けられない。
- フォルダの指定と、その中の指定が重なるときは、深い方の指定に従う(例: `rigaya/NVEnc` の `exe_files` と `exe_files/NVEncC`)。
- フォルダの中身は配布物から列挙し、ディスクからは列挙しない。利用者が足したファイルを記録に入れないため。
- パスは、大文字と小文字を区別せずに比べる(Windows のファイル名に合わせる)。

照合の相手は、カタログにあるそのバージョンのハッシュと、`{userData}/Data/package/<ID>` に残っている展開物の 2 つ。バージョンに導入日を書くパッケージ(`isContinuous` とスクリプト)は、カタログのハッシュと比べられない。

### 古い apm で開いたとき

- 知らないキーは無視され、`installed` があっても今までどおり動く。
- 古い apm が更新したパッケージは、`packages[id]` が `{ id, version }` に丸ごと置き換わり、`installed` が消える。次に新しい apm で開くと「記録なし」に戻り、照合し直す。
- 古い apm がアンインストールすると、`packages[id]` ごと消える。共有ファイルも消えるので、ほかのパッケージの `files` に、もう無いファイルが残る。
- ID の改名(`convertPackageIds`)では、`installed` も新しい ID に付いてくる。新旧の ID が両方あるときは改名されない。

v3.6.2 から v3.16.0 までの 7 バージョンのコードで、更新、削除、入れ直し、改名のあとに読み直して確かめた(macOS)。v3.6.1 までは確かめていない。

### 読むときの検証

`parseLedger` で検証し、`installed` の形が崩れていればその `installed` だけを外して「記録なし」にする。パッケージの記録は残す。`path` は `isSafeRelativePath` を通す。`apm.json` はインストール先のフォルダにあり、フォルダごと他人から受け取ることがあるので、そのまま信じるとインストール先の外のファイルを消しうる。`files` と `unverified` は通常のファイルだけを動かし、フォルダなら動かさない。

知らない `format` は、使わずにそのまま書き戻す。外してしまうと、将来の apm が書いた記録を古い apm が消す。

### 採らなかった形

| 形                                                        | 採らない理由                                                                                                                               |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `apm.json` の最上位に別のキーで持つ                       | 古い apm が更新しても一覧が残り、更新前のファイル名を今のものとして使ってしまう。ID の改名にも付いてこない                                 |
| 別のファイルに持つ                                        | 上と同じ。加えて、バージョンの記録と 1 回の書き込みで確定できない                                                                          |
| `dataVersion` を `'4'` に上げる                           | 今の apm は `'4'` を見ても止まらずに書き込むので、守りにならない                                                                           |
| `unverified` を分けず、`files` の `hash` を省略可能にする | `hash` を見忘れた処理が、確かめていないファイルを apm が置いたものとして消す。分けておけば、`files` だけを見る処理は安全な側に倒れる       |
| ファイルの役割を `kind` で持つ                            | 記録から削除を決めるのに要るのは「消さない」だけで、設定ファイルかどうかは拡張子で決める。更新での上書きの可否は、新しいカタログから決まる |
| フォルダを 1 項目で記録する                               | 利用者があとから足したファイルを見分けられない                                                                                             |

インストーラ(exe)で入れるパッケージは、何が置かれたかを apm が知れないので `installed` を書かない(公開データには 0 件)。AviUtl 本体と拡張編集(`core`)は apm から消せないので、この拡張の対象にしない。

### 段階

| 段階 | すること                                                               | 利用者から見える変化                                                                                   |
| ---- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 1    | インストール先が見えないときに空の記録を覚える不具合を直す             | 導入記録が消えなくなる                                                                                 |
| 2    | 導入と更新のときに `installed` を書く                                  | なし                                                                                                   |
| 3    | すでに入っているパッケージを照合し、アンインストールを記録から決める   | 共有ファイルと編集したファイルが残る。消える前に照合できていれば、カタログから消えたパッケージも消せる |
| —    | ここで区切り、続きを決め直す                                           |                                                                                                        |
| 4    | 更新を記録から決める。編集したファイルは聞き、照合できなければ退避する | 編集したファイルが失われなくなる                                                                       |
| 5    | 導入、更新、削除を途中で落ちても元に戻せるようにする                   | 新旧のファイルが混ざらなくなる                                                                         |

段階 3 で残した設定ファイルも、段階 4 までは、パッケージを入れ直すと今までどおり上書きされることがある。

段階とは別に、アンインストールと更新で消すファイルをごみ箱へ移す変更と、公開から 24 時間たつまで起動のたびに取り直す変更を先に入れる。

## ビルド構成(Vite + electron-forge)

`forge.config.ts` の `VitePlugin` が 3 種類のターゲットをビルドする。設定は種類ごとにファイルが分かれ、共有部分は `vite.base.config.ts` / `vite.plugins.config.ts` に置く。

| ターゲット | 入口                                          | 設定                      | 出力                                   |
| ---------- | --------------------------------------------- | ------------------------- | -------------------------------------- |
| main       | `src/main/index.ts`                           | `vite.main.config.ts`     | `.vite/build/main.js`(CJS)             |
| preload    | `src/renderer/{main,about}/preload.ts`        | `vite.preload.config.ts`  | `.vite/build/{main,about}_preload.cjs` |
| renderer   | `src/renderer/{main,about,splash}/index.html` | `vite.renderer.config.ts` | `.vite/renderer/{name}/`               |

- **renderer は `index.html` が入口**。Vite は HTML を起点にビルドするため、各 `index.html` が `<script type="module" src="./renderer.tsx">` で自分のエントリを指す
- 窓ごとに Vite の `root` を移して出力を `.vite/renderer/{name}/index.html` に平坦化している。main プロセスは dev なら `*_VITE_DEV_SERVER_URL`、製品版なら `loadFile('../renderer/{name}/index.html')` で読む(`src/main/windows.ts`)
- preload は 2 本とも `preload.ts` という同名なので、出力名を親ディレクトリ名から `{main,about}_preload.cjs` に振り分けている(共有の `outDir` で後勝ち上書きになるため)
- **バンドルできない依存**は external にして `node_modules` ごとパッケージへ同梱する。自身の `__dirname` からファイルを読むもの(`7zip-bin` / `win-7zip`)がこれに当たる。取りこぼしはパッケージ版だけが静かに壊れるため、`assertExternals` プラグインがビルド時に検出する
- Monaco は依存解決に載せず、`monacoAssets` プラグインが AMD ビルドを `vs/` として同梱する(dev は同じ `/vs` を middleware で配信)。CSP から CDN 許可を外すための構成
- CSP は `index.html` の meta が単一ソース。dev のみ `devContentSecurityPolicy` プラグインが Fast Refresh のインライン script を通すために緩める(出力には影響しない)

## このドキュメントの更新

構造が変わる PR(ディレクトリ再編、services の追加・移設、窓や IPC 系統の変更、ビルド構成の変更)では、この文書の該当箇所を同じ PR で更新する。
