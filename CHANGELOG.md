# Changelog

# [3.16.0](https://github.com/team-apm/apm/compare/v3.15.0...v3.16.0) (2026-12-21)

### Bug Fixes

- **api:** installPackage の入力から archivePath を外す ([96fbe57](https://github.com/team-apm/apm/commit/96fbe5753dd2ea4cb7a2d27783ca3add6a58928e))
- **api:** パッケージのインストールとアンインストールを id だけで受け取る ([09964b2](https://github.com/team-apm/apm/commit/09964b250c26d86e7b2ec17eaeee94f7334735c8))
- **ci:** merge-gate が非 ASCII 名のファイルを判定から落とさないようにする ([0d97039](https://github.com/team-apm/apm/commit/0d97039cf86eed61e08784648cc7a46b70ec7214))
- **ci:** merge-gate を PR 自身が書き換えられないようにし、判断パスの漏れを塞ぐ ([30a8b45](https://github.com/team-apm/apm/commit/30a8b45d75086b1f1407d18fdf550abe3a38b866))
- **ci:** 積み上げた PR でも merge-gate が main の基準で判定するようにする ([50ee3a2](https://github.com/team-apm/apm/commit/50ee3a241dfe28ca7d3fd0fa8e149ee0e6702e3d))
- **core:** core.json と list.json を読む地点で形を確かめる ([3cf008f](https://github.com/team-apm/apm/commit/3cf008fa46f179834af17fa16d81536a7696253a))
- **core:** list.json の path の守りを resolvePath に任せる ([140bc9c](https://github.com/team-apm/apm/commit/140bc9c1d4ccda2bcd98191ba45fc2461ebc0e7d))
- **editor:** 追加パッケージの保存先を読み込んだインストール先にそろえる ([7faa069](https://github.com/team-apm/apm/commit/7faa069f91d5ef42c6649b498d75071a04aae04a))
- **install:** パッケージのインストーラを非同期で実行し、待つ間も main を止めない ([163f59a](https://github.com/team-apm/apm/commit/163f59ab5bed5073497c926c6ba9ecc3c5fb05c3))
- **install:** 直リンクの再ダウンロードを package フォルダに保存する ([bc4ea92](https://github.com/team-apm/apm/commit/bc4ea921cf6fc1fe2d540ee702b96f725379e956))
- **ledger:** apm.json を読む地点で形を確かめ、崩れた記録だけを外す ([12230f6](https://github.com/team-apm/apm/commit/12230f6a88a162b26b13994d4f32a8a823950bd1))
- **ledger:** convertMod の null を通し、書き戻しの失敗で読み込みを止めない ([db7f78c](https://github.com/team-apm/apm/commit/db7f78ce8e3255266df21df35a13ebb6ddae2294))
- **ledger:** 旧 ID の変換で undefined キーを作らず、既存の記録も上書きしない ([1443169](https://github.com/team-apm/apm/commit/1443169044dc876bb21c569e919c452d6d8d7e27))
- **ledger:** 退避できるまで書き込まず、数値の version は記録を残す ([c3c8467](https://github.com/team-apm/apm/commit/c3c8467537d1dff8dd7bef262718e16d64744125))
- **ledger:** 退避に失敗したら書き戻さず、読み込みは続ける ([8885e79](https://github.com/team-apm/apm/commit/8885e7901119b863b04b0f1e8528f86164438d8a))
- **ledger:** 読めない apm.json を空の記録で上書きしないようにする ([f625c9e](https://github.com/team-apm/apm/commit/f625c9eb712d090e79c17a5f613db55eeff8ec17))
- **main:** direct 指定で directURL が無いパッケージは downloadFailed を返す ([ca37a65](https://github.com/team-apm/apm/commit/ca37a65ea3b0e2347c9f916c830d40b00da24b60)), closes [#2435](https://github.com/team-apm/apm/issues/2435)
- **main:** downloadFile は失敗を undefined ではなく throw で返す ([df7c606](https://github.com/team-apm/apm/commit/df7c60673ffc231c18f096d1bc923f87218464a1))
- **main:** getIdDict は壊れた変換辞書を空の辞書にせず throw する ([a21cb9f](https://github.com/team-apm/apm/commit/a21cb9fb761d044cdd8909facaa0311fdb0c3c25))
- **main:** packages キーの無い apm.json を、記録が空のものとして扱う ([4a2ae82](https://github.com/team-apm/apm/commit/4a2ae82d9f903e0091702ce4ba1c9c0a597fb540))
- **main:** packages.json などの JSON を一時ファイル経由で書く ([1dae66c](https://github.com/team-apm/apm/commit/1dae66cdf8699d2d0c9cfcf43a7ba39245d907bd))
- **main:** redirect 先は一覧から 1 回で引き、無ければ redirectNotFound を返す ([04ff20d](https://github.com/team-apm/apm/commit/04ff20d424f6f18c2f7bb8504ab1afdec37e547a)), closes [#2435](https://github.com/team-apm/apm/issues/2435)
- **main:** インストール先が空のまま届いた呼び出しを拒む ([7c0cb19](https://github.com/team-apm/apm/commit/7c0cb19ad24d11d10571643d6a9417da32c01677))
- **main:** クリップボードへの書き込みの失敗を呼び出し側へ返す ([3d19433](https://github.com/team-apm/apm/commit/3d19433526d5e63cda59f90b86f93ca2dfb7bbf4))
- **main:** ダウンロードしたファイルを一時ファイル名で保存してから置き換える ([97146ca](https://github.com/team-apm/apm/commit/97146ca5e9e99f0a16232f0a55fdf587ca705524)), closes [#2599](https://github.com/team-apm/apm/issues/2599)
- **main:** 一覧の更新と最新版の確認では、採認の失敗をログに残すだけにする ([12c0f21](https://github.com/team-apm/apm/commit/12c0f21f19aa87bdcbaf614377c5c5b43722665e))
- **main:** 壊れた一覧のダイアログを同じファイルにつき 1 回だけ出す ([5e0718b](https://github.com/team-apm/apm/commit/5e0718b01f5d0006ec86c6a4efcc10d47b5ff410))
- **main:** 指定バージョンの release が無いときは noVersionData を返す ([70419eb](https://github.com/team-apm/apm/commit/70419eb03e29babc309cde4fbb3caea16e085ed3)), closes [#2435](https://github.com/team-apm/apm/issues/2435)
- **main:** 前回の起動で残ったダウンロードの書きかけを起動時に消す ([eed9d60](https://github.com/team-apm/apm/commit/eed9d60ac19a2ad707afed9769cae4e310c10f91)), closes [#2600](https://github.com/team-apm/apm/issues/2600)
- **main:** 展開先の名前に tmp_ を付け、キャッシュや ID 名のフォルダと分ける ([9dfc1a2](https://github.com/team-apm/apm/commit/9dfc1a24eb49ec238a2955094f5705d89373e3c6))
- **main:** 導入記録の書き込みを、ID の変換や採認の間も待たせずに書く ([2c8cc5b](https://github.com/team-apm/apm/commit/2c8cc5bc601d3837c5a86ae2c1c3a7e537c1f664))
- **main:** 表示用の query で導入記録とショートカットを書き換えない ([7170312](https://github.com/team-apm/apm/commit/7170312028b316df9a62f555640629c32ba8cdfb))
- **packages:** convert.json を読む地点で形を確かめる ([8eb5026](https://github.com/team-apm/apm/commit/8eb5026c4fbd26b6672ca2cdd8a4e9cdb9ce8dc4))
- **packages:** インストール直前の検証を外し、型に任せる ([00fe19a](https://github.com/team-apm/apm/commit/00fe19a2426e6e575bdd376fa33bcc50e052aa77))
- **packages:** ルートが壊れた convert.json で一覧を空にしない ([63f9289](https://github.com/team-apm/apm/commit/63f9289b99e2d3a4fae3adfb00657f1666aae4cd))
- **packages:** 版つきの依存を ID で引いて導入できるようにする ([57f6d1f](https://github.com/team-apm/apm/commit/57f6d1f76536e2221e45346c0495c472d7b8319f))
- **packages:** 不正なエントリを packages.json を読む時点で一覧から外す ([0ea9071](https://github.com/team-apm/apm/commit/0ea9071adae8f0df0e49f1c1a3c7129cea9efa73))
- **packages:** 変換辞書を取れなかったときは ID 変換を済んだと記録しない ([a0f8387](https://github.com/team-apm/apm/commit/a0f8387dd32d3e5af98e20e981a59ced8290f6e4))
- **renderer:** インストール先が決まるまでインストール先を使うクエリを走らせない ([dc77b9f](https://github.com/team-apm/apm/commit/dc77b9fe6c90949f1b50dfbc531f1ee1ac8bd221))
- **renderer:** 一括インストールを中断する条件を 1 か所にまとめる ([2a47490](https://github.com/team-apm/apm/commit/2a4749001937ca09d68fda934cfcba2696bab7fe))
- **renderer:** 未インストールのアンインストールを「完了」と言わない ([c45f596](https://github.com/team-apm/apm/commit/c45f596c9a6b783b55c4940b84fce72a8c787378))
- **scriptInstall:** リダイレクト先のパッケージ情報も検証してからインストールする ([b6f12c6](https://github.com/team-apm/apm/commit/b6f12c6099a4237a988b5a923a320648fcb3c268))
- **scripts:** scripts.json を読む地点で形を確かめる ([ec34ea7](https://github.com/team-apm/apm/commit/ec34ea7adf09395124e9c4460640750f6c3c234f))
- **scripts:** 空の folder を持つ scripts.json を拒否しない ([76dc865](https://github.com/team-apm/apm/commit/76dc865b703368f1fa120c1c0700d4e7281337d0))
- **script:** インストールが途中で止まったら、展開したフォルダを消す ([a6dc6a3](https://github.com/team-apm/apm/commit/a6dc6a30daee18c521b7edff19346899611bee59))
- **script:** 除外する名前にしかスクリプトが無ければ、配置する前に noScript にする ([178b963](https://github.com/team-apm/apm/commit/178b96342a41d845c7e5b88c1bb77058ea45a4a0))
- **shared:** v2 XML の continuous 属性も "true" のときだけ真として読む ([45efc62](https://github.com/team-apm/apm/commit/45efc62023f73b345ed42edb1aac6d40d8296db4))
- **shared:** v2 XML の file 属性を "true" のときだけ真として読む ([16b1f32](https://github.com/team-apm/apm/commit/16b1f327598f79fa4ef0dffbf6f0689465b0a118))

### Features

- **renderer:** インストール不可の理由から「別のバージョンが導入済み」を外す ([8df8d34](https://github.com/team-apm/apm/commit/8df8d34393f57250c1fc1da6a83a73bb2eac19ea))
- **renderer:** インストール不可の理由を一覧に出す ([2e7cf9d](https://github.com/team-apm/apm/commit/2e7cf9d0b55bf565aa7bd4f59afbc1ce19e1c352))
- **shared:** インストール不可の理由を状態に持たせる ([4277633](https://github.com/team-apm/apm/commit/42776337c9c683e0b0633092655fb37b4138c428))
- 競合と別バージョンも「インストール不可」の理由に出す ([b08ab16](https://github.com/team-apm/apm/commit/b08ab16d6e5103ea1d96bc792485e84f2b20614d))

# [3.15.0](https://github.com/team-apm/apm/compare/v3.14.0...v3.15.0) (2026-08-29)

### Bug Fixes

- **csp:** codicon フォント用に font-src data: を許可する ([57039f7](https://github.com/team-apm/apm/commit/57039f75c9ccb017f1d12094146e9d071304ebdf))
- **docs:** サイトのダウンロードリンクをリリース時に自動更新する ([53bda26](https://github.com/team-apm/apm/commit/53bda2694b1e6896846a90f64eea4c31b88cdd31))
- **main:** apm.json の書き込みを原子的にする ([6d1412d](https://github.com/team-apm/apm/commit/6d1412df351a1c61bf4cacb6c244d68b20bc64c3))
- **main:** nicommons ID を URL に埋める前にエスケープする ([7d0ae6b](https://github.com/team-apm/apm/commit/7d0ae6bdcf2648715b7fd3c43821b84c64eaabee))
- **main:** null や配列の apm.json を壊れているものとして扱う ([d7cf320](https://github.com/team-apm/apm/commit/d7cf32049607c1585be24a7c6a830723805a670d)), closes [#2463](https://github.com/team-apm/apm/issues/2463)
- **main:** tRPC 境界で例外をログに残す ([c43a140](https://github.com/team-apm/apm/commit/c43a1400ca47baef25fcddb536f24c1b97302d91))
- **main:** インストール先の変更を最後まで通ってから確定する ([fc79cf2](https://github.com/team-apm/apm/commit/fc79cf2d9314039cc1072b2953dcc2b5bb268ed0))
- **main:** ドットを含むパッケージ ID の導入記録が壊れる問題を修正する ([b585cbc](https://github.com/team-apm/apm/commit/b585cbca3fe84ecc0184b9bd85d295a15f844824))
- **main:** パッケージ ID を展開先パスに使う前に検証する ([3dba83a](https://github.com/team-apm/apm/commit/3dba83abcaedccfceef837d193aabc2e110d5eac))
- **main:** ブラウザ経由のダウンロードが完了しなかったら失敗として扱う ([995d2a9](https://github.com/team-apm/apm/commit/995d2a926aad00d5fd4b4e2b819572da73236c54))
- **main:** ローカルリポジトリの変換失敗で移行を止めない ([093b463](https://github.com/team-apm/apm/commit/093b463dcb30182cae74550f9ce4d32fcfae9798))
- **main:** 移行前のバックアップに失敗したら apm.json を書き換えない ([f5591ce](https://github.com/team-apm/apm/commit/f5591ce3db22acf9d2014cc5aa11a9c1df1bea97))
- **main:** 整合性の不一致を「破損」と決めつけない ([461111a](https://github.com/team-apm/apm/commit/461111ad30239e63da33f99c8202c3f38d66de0a)), closes [#2385](https://github.com/team-apm/apm/issues/2385)
- **main:** 整合性検証に落ちたアーカイブを残さない ([ea42aa0](https://github.com/team-apm/apm/commit/ea42aa051c4f77a66aa6306d7fba9662e73194d8))
- **main:** 廃止済みキャッシュの削除を直す ([3d3485b](https://github.com/team-apm/apm/commit/3d3485b4471e5c4813761edb0c3ae296b5be31ae))
- **main:** 例外で Ledger のトランザクションが開いたままになる問題を修正する ([c9e17b9](https://github.com/team-apm/apm/commit/c9e17b9f8039c39b46ba58a3a2420a9db7aa254d))
- **renderer:** monaco の型境界を実体に合わせる ([ca6fdc8](https://github.com/team-apm/apm/commit/ca6fdc8821e95fa88bd0a1f2b1b6399bc18ee635))
- **renderer:** インストール先のパスをホバーで読めるようにする ([bd29f07](https://github.com/team-apm/apm/commit/bd29f073118cf0d250ddc0aee7f29ec5f1ecc85d))
- **renderer:** インストール先の変更に失敗したことを画面に出す ([8d5cca1](https://github.com/team-apm/apm/commit/8d5cca1d8154b5efcf3edaf201fe2c985375f920))
- **renderer:** おすすめプラグイン一覧が空のインストール先で問い合わせる問題を修正する ([c910c0c](https://github.com/team-apm/apm/commit/c910c0cf0f08f2b283127a69564ed82f8063aacd))
- **renderer:** コアのインストールボタンに読み上げ名を戻す ([71d5229](https://github.com/team-apm/apm/commit/71d52299aaa41ee10836fc7483bbf66a8e281d98))
- **renderer:** タブペインを指す CSS セレクタが効いていない問題を直す ([1a689dc](https://github.com/team-apm/apm/commit/1a689dc070271a71697bf224934526283b9f919e)), closes [section#packages](https://github.com/section/issues/packages) [section#nicommons](https://github.com/section/issues/nicommons)
- **renderer:** 握りつぶしている例外をログに残す ([a439e93](https://github.com/team-apm/apm/commit/a439e93788d0bc4bb2522e308063146b85d24bf5))
- **renderer:** 一括インストールが失敗を無視して「インストール完了」と出す問題を修正する ([cd64934](https://github.com/team-apm/apm/commit/cd6493446dc5fd8688cb8292d0e1f04d11d5e170))
- **renderer:** 検索が短い語で無関係なパッケージを巻き込まないようにする ([7ed462a](https://github.com/team-apm/apm/commit/7ed462ab8d600102369dff952eabcf5569dc9f11))
- **renderer:** 失敗しても操作ボタンが loading のまま固まらないようにする ([52fb3d1](https://github.com/team-apm/apm/commit/52fb3d1bab3fa40c1bb9894d153aa5ddd47fd44a))
- **shared:** isOptional の改名で説明文まで書き換わる問題を修正する ([8046397](https://github.com/team-apm/apm/commit/8046397863cdd21bf5c982e038be8bcb1d394448))
- **shared:** 依存が循環していてもパッケージ一覧が落ちないようにする ([80768c2](https://github.com/team-apm/apm/commit/80768c295643a20748051d83100ed2075501b74e))
- **shared:** 前回の展開物を残したまま上書き展開しない ([bfce6d4](https://github.com/team-apm/apm/commit/bfce6d45eaeb4692346481aac6785dd01d0e7316)), closes [#2465](https://github.com/team-apm/apm/issues/2465)
- **shared:** 別ドライブ・UNC を「インストール先の内側」と判定しないようにする ([e9d4321](https://github.com/team-apm/apm/commit/e9d4321ab01abefacda14b8c293e8cbe8313acee))
- **shared:** 本体の更新で上書き禁止のファイルを潰さないようにする ([ec29080](https://github.com/team-apm/apm/commit/ec29080c94055f0324494de074b5b8d91c2a7c6c))
- **shared:** 末尾スラッシュの無い dataURL でデータを解決できるようにする ([ac36636](https://github.com/team-apm/apm/commit/ac366367a653f0226699b63f46c4f7d5a1ee554d))
- **shared:** 名前が前方一致するだけのファイルを手動導入判定から除外しない ([f081623](https://github.com/team-apm/apm/commit/f08162370309400c07a72159b353a0c931dbb708))

### Features

- **main:** config 側の移行から段と入力窓を外す ([16c5f39](https://github.com/team-apm/apm/commit/16c5f39ee561bf0f2b5351aa933e997d4ed3ccf3))
- **main:** 移行前に config.json を退避し、旧データ取得先を知らせる ([aa3201f](https://github.com/team-apm/apm/commit/aa3201f1178a97cced976638d8d63063097d8667))
- **renderer:** ログフォルダを開くボタンをその他タブに足す ([1a22584](https://github.com/team-apm/apm/commit/1a22584f3811ee0d4c10098fe317b21b7e022efa))
- **settings:** ダウンロードキャッシュの使用量表示と削除を追加する ([a3b9ceb](https://github.com/team-apm/apm/commit/a3b9ceb93c7746afd27a9af8e23f93ecc45e3a17)), closes [#1787](https://github.com/team-apm/apm/issues/1787)

# [3.14.0](https://github.com/team-apm/apm/compare/v3.13.0...v3.14.0) (2026-08-22)

### Bug Fixes

- electron-squirrel-startup を require のまま残して評価順を保つ ([3d18b39](https://github.com/team-apm/apm/commit/3d18b390ec15cceff3b0beded160ead5b5830202))
- **main:** macOS の再アクティブ化で tRPC リスナーと nativeTheme リスナーが増殖する問題を修正 ([aa6ef68](https://github.com/team-apm/apm/commit/aa6ef687d6fbb2c71f3f097e2b6eaca0ac364c6a)), closes [#2379](https://github.com/team-apm/apm/issues/2379) [#B2](https://github.com/team-apm/apm/issues/B2)
- **main:** requestSingleInstanceLock で多重起動を防止 ([79deb8c](https://github.com/team-apm/apm/commit/79deb8cd4ad4e61b136f824daee9441ef4744c08)), closes [#2413](https://github.com/team-apm/apm/issues/2413) [#2379](https://github.com/team-apm/apm/issues/2379)
- **main:** showMessageBoxSync を非同期の showMessageBox に置き換え ([11ec304](https://github.com/team-apm/apm/commit/11ec3042459d8b3bffb40cce068cab6ea5394e65)), closes [#2398](https://github.com/team-apm/apm/issues/2398) [#2401](https://github.com/team-apm/apm/issues/2401)
- **main:** v1 からの移行がデータ取得先のリセットでクラッシュする問題を修正 ([f7283da](https://github.com/team-apm/apm/commit/f7283da479979b1a5c510186239159ce89a53e21)), closes [#T1](https://github.com/team-apm/apm/issues/T1) [#2397](https://github.com/team-apm/apm/issues/2397)
- **main:** ダウンロード停滞時に electron-dl をキャンセルする ([a930047](https://github.com/team-apm/apm/commit/a93004779908f8e478788c7e0f1108bb3a7ab244)), closes [#2398](https://github.com/team-apm/apm/issues/2398) [#2399](https://github.com/team-apm/apm/issues/2399)
- **main:** 更新確認と nicommons 取得の通信エラーで落ちる・固まる問題を修正 ([a8822bb](https://github.com/team-apm/apm/commit/a8822bb25b9275ae4fb71cb75466286f34a8986a)), closes [#2379](https://github.com/team-apm/apm/issues/2379) [#B1](https://github.com/team-apm/apm/issues/B1)
- **main:** 並行書き込みで導入記録が消える競合を Ledger の共有インスタンス化で修正 ([4974017](https://github.com/team-apm/apm/commit/4974017e4686d86b59e057a0ebf3d7618e2fb6fe))
- **renderer:** パッケージ版で AviUtl タブのアイコンが表示されないのを修正する ([74de0ad](https://github.com/team-apm/apm/commit/74de0adcda3e85edb23b19458890cf62f689fe5c)), closes [#2419](https://github.com/team-apm/apm/issues/2419)
- **renderer:** ボタン復帰タイマーを操作開始時に解除して多重発火レースを防ぐ ([d4a6955](https://github.com/team-apm/apm/commit/d4a6955bdfc0f4ab6e6251db6e075bdde8d6f63e)), closes [#2379](https://github.com/team-apm/apm/issues/2379) [#B3](https://github.com/team-apm/apm/issues/B3)
- **security:** integrity 検証を手動 DL・archivePath 渡しの経路にも適用 ([6af7566](https://github.com/team-apm/apm/commit/6af7566572eff38342e8b702f3bb67ccfbd9bd94))
- **security:** parsePackagesXml のキーを継承なしオブジェクトにする ([461273a](https://github.com/team-apm/apm/commit/461273a7af66aafb34d32eac1e6178d13fb221ac))
- **security:** tRPC 境界で packageItem.info のセキュリティ不変条件を検証 ([915bb81](https://github.com/team-apm/apm/commit/915bb81557957c29d2c472745d160d0345a8587b))
- **security:** インストーラ引数のコマンドインジェクションを塞ぐ ([f7ff29d](https://github.com/team-apm/apm/commit/f7ff29d328a3e36cb108f8f8d60b170e19004002))
- **security:** インストール先の外へ書き込めるパストラバーサルを塞ぐ ([4d5ea81](https://github.com/team-apm/apm/commit/4d5ea81a29b9a3fda9163d9e13d6ed3635036a69))
- **security:** ダウンロードファイル名のエンコード済みパス区切りを拒否 ([ee80673](https://github.com/team-apm/apm/commit/ee80673d7480267a212c7110dd286c4fb8b7625f))
- **security:** 窓内ナビゲーションを既定 deny に反転し全窓へ適用 ([824263b](https://github.com/team-apm/apm/commit/824263bdfb14c626c8a3e84ad8110b0e1ebc6f26))
- **security:** 展開ディレクトリ外を指す archivePath のコピー元を拒否 ([1a5d3ed](https://github.com/team-apm/apm/commit/1a5d3ed1e6e49ee5fafcdfd91e0be0cb62c2e5e4)), closes [#2380](https://github.com/team-apm/apm/issues/2380)
- **security:** 展開後に symlink を一掃して外部参照を断つ ([60ff5ae](https://github.com/team-apm/apm/commit/60ff5ae11a3e4e8d07e95446c12d57493de82d87))
- **security:** 埋め込みブラウザ窓をセッション分離しダウンロード保存先を検証 ([9edfaba](https://github.com/team-apm/apm/commit/9edfaba23d6f3bcaba6ffeff2d3280feeb6c3130))

### Features

- **security:** 未承認オリジンの dataURL 追加時に確認ダイアログを表示 ([321c5a1](https://github.com/team-apm/apm/commit/321c5a1e9374e0690a12a9e2a13d7db7c5a33866)), closes [#2377](https://github.com/team-apm/apm/issues/2377)

# [3.13.0](https://github.com/team-apm/apm/compare/v3.12.0...v3.13.0) (2026-08-19)

### Bug Fixes

- **renderer:** dev サーバで Monaco の読み込み先が 404 になるのを修正する ([33ac096](https://github.com/team-apm/apm/commit/33ac0965eee98a9fff378be557753747c71626c7))
- **shared:** パッケージ版の 7za に実行権限が無く展開が失敗するのを修正する ([3d38b57](https://github.com/team-apm/apm/commit/3d38b5718a5f52a250730f90ce1b2cc87ce7ed19))

### Features

- **main:** --user-data-dir スイッチで userData を差し替えられるようにする ([e2b800a](https://github.com/team-apm/apm/commit/e2b800a9883d9bc905163e2382498e38bbb9de1a))
- **security:** データエディタの Monaco をローカル同梱から読み込み CSP の CDN 許可を撤去する ([3617f29](https://github.com/team-apm/apm/commit/3617f29e69971af0ca512c7ffd7a7653eef704be))

# [3.12.0](https://github.com/team-apm/apm/compare/v3.11.0...v3.12.0) (2026-08-19)

### Bug Fixes

- **main:** electron-log のセッション preload 注入をやめ preload バンドルの import に切り替える ([d214ef6](https://github.com/team-apm/apm/commit/d214ef6fa08ead005014c791890c0f4880636968))

### Features

- **security:** メイン窓と About 窓の sandbox を有効化 ([c1e0c16](https://github.com/team-apm/apm/commit/c1e0c167ed10b4a5146059f0e300723349258f9a))

# [3.11.0](https://github.com/team-apm/apm/compare/v3.10.0...v3.11.0) (2026-08-18)

### Bug Fixes

- **apmPath:** make isParent return an actual boolean ([e4740d7](https://github.com/team-apm/apm/commit/e4740d7365670c92b3dda8558866329d658b6b50))
- **compareVersion:** compare dates correctly and return NaN when incomparable ([71cb139](https://github.com/team-apm/apm/commit/71cb139a5f7f66fa70817ba0077ce0a18d02ef10))
- dataURL への path.join をやめ起動時の list.json 取得の失敗を修正 ([ee609e8](https://github.com/team-apm/apm/commit/ee609e8023b3cc1262dea0018a827d939616f8fb))
- **main:** dataURL 未設定時の list.json 取得を明示的に失敗させる ([d40b878](https://github.com/team-apm/apm/commit/d40b87816290dac989f183030f9b791e7c48a807))
- **main:** downloadFile を直列化し electron-dl の並行実行の競合を回避する ([67ee8c8](https://github.com/team-apm/apm/commit/67ee8c8d57f8e6db85211f4138ec28fdf19d69cd))
- **main:** tRPC ハンドラの生成を起動時 1 回にし窓は attachWindow で追加 ([ed8a9fa](https://github.com/team-apm/apm/commit/ed8a9faa2d3894e2e22253b1f1594667da9b4bf6))
- **security:** validate IPC path inputs and replace execSync with shell.openPath ([599364e](https://github.com/team-apm/apm/commit/599364e9ea3c268d12d7dff10b721b1da36f96ad))
- **settings:** 拡大率の既定値を select の option 値に合わせ '100' にする ([faf41d0](https://github.com/team-apm/apm/commit/faf41d07cd0785d434c7c214055c1fc9289cf00c))
- **shared:** verifyFile の遅延ストリームエラーによるプロセスクラッシュを防止 ([ae57f71](https://github.com/team-apm/apm/commit/ae57f71f40e833dad6e30cf81a48ea2ef7fd0b27))
- **trpc:** 2 クライアント間のリクエスト ID 衝突による応答の取り違えを修正 ([9d9a326](https://github.com/team-apm/apm/commit/9d9a326ccd82b67ea32e4981feacd21fcb7bf3ad))
- **types:** 非標準の export declare global を declare global に修正 ([10d14a9](https://github.com/team-apm/apm/commit/10d14a9a05e6dda555cfc4f71c7d56886fe0df0a))
- **unzip:** 7z エラー時に promise を reject してハングを防ぐ ([93a76ba](https://github.com/team-apm/apm/commit/93a76baefc1b1d4f323651c91de14392ce771660))

### Features

- **apm-json:** begin/commit によるトランザクションを追加 ([1e9f1c0](https://github.com/team-apm/apm/commit/1e9f1c071892b8b25ff01bb44c4e9757d7156469))
- **app:** アプリ更新チェックを tRPC 化 ([8e71ec0](https://github.com/team-apm/apm/commit/8e71ec09a1454936aedd853863254620fea7fcbe))
- **aviutl:** プログラム行(AviUtl・拡張編集)を React コンポーネント化 ([d92c107](https://github.com/team-apm/apm/commit/d92c10779d553a78cb510636821a3ba77ed31209))
- **core:** apm.json のコアバージョン取得 query を追加 ([04bcb4c](https://github.com/team-apm/apm/commit/04bcb4cf8205b3083394aaf33af8b4699b9bd25a))
- **core:** インストール先の既定値設定と日付情報の取得を main プロセスへ追加 ([3684f9c](https://github.com/team-apm/apm/commit/3684f9ce664b96a5a1d124e8fed88f76c70d2efc))
- **core:** フォルダ選択ダイアログを tRPC 化 ([1b3e896](https://github.com/team-apm/apm/commit/1b3e896378f1b1e77a5789ca3f515a5e74d4dc8b))
- **lib:** preload から tRPC を呼ぶ vanilla クライアントを追加 ([e6f47bd](https://github.com/team-apm/apm/commit/e6f47bdcb73e84079a7f2ccb2fa03116632e1551))
- **main:** settings サービスと tRPC procedure を追加 ([547fe96](https://github.com/team-apm/apm/commit/547fe96312badc93e68b086a1853809e7ccaea0e))
- **main:** 設定 UI 用の tRPC procedure を追加 ([609fc0e](https://github.com/team-apm/apm/commit/609fc0e1b9c96612265a4347d617b82b4996b0cb))
- **modList:** editorPackages.json をローカルパッケージデータ源に追加 ([1e7307f](https://github.com/team-apm/apm/commit/1e7307ff71880c2085543ea3fb4a5b9fd175055e))
- **nicommons:** tRPC query(getData / getApmJsonInstalledIds)を追加 ([742232e](https://github.com/team-apm/apm/commit/742232e1d16a79c1dcd555519c12d27516cf5886))
- **nicommons:** ニコニ・コモンズ ID 一覧を React コンポーネント化 ([4540b01](https://github.com/team-apm/apm/commit/4540b019de325471e96b9fd3de168d5432fefce5))
- **others:** その他タブを React 化 ([558d209](https://github.com/team-apm/apm/commit/558d209172f0baecc4fc06e3b9b61fbbf6327e26))
- **packages:** プラグイン一覧を React コンポーネント化 ([2e2b6c0](https://github.com/team-apm/apm/commit/2e2b6c0b3ea1bbef53a89c81035b38b025aa8195))
- **package:** データエディタ用 editorPackages の読み書きを main プロセスへ追加 ([cd72b3d](https://github.com/team-apm/apm/commit/cd72b3d042965b7581216dee617636e34b1033f8))
- **package:** フォルダを開く・クリップボード書き込みを tRPC 化 ([0642f75](https://github.com/team-apm/apm/commit/0642f75c52362804d054d7bb311fe982ee772bb9))
- **settings:** 設定タブの UI を React 化 ([860c37b](https://github.com/team-apm/apm/commit/860c37b07ee524418614f7bffba56c489498c921))
- **shared:** dataURL 検証を純関数 validateDataUrls として追加 ([b68932b](https://github.com/team-apm/apm/commit/b68932bd3307e96d277182679e0e339eff49b28d))
- **shared:** list.js の fuzzy 検索(bitap)を移植 ([8997ac9](https://github.com/team-apm/apm/commit/8997ac9cc7b8e899feafec0e196c08506e636a12))
- **shared:** 共有文字列の解析・検証を shared へ抽出 ([180aa5e](https://github.com/team-apm/apm/commit/180aa5ede88eedbca148065175cf654099f6744d))
- 設定タブに data editor を追加 ([17da3b9](https://github.com/team-apm/apm/commit/17da3b93476fb41051bad46db6be280327b8e42f)), closes [#1627](https://github.com/team-apm/apm/issues/1627)

# [3.10.0](https://github.com/team-apm/apm/compare/v3.9.1...v3.10.0) (2026-06-26)

### Bug Fixes

- **main.ts:** bypassing load event ([e99620e](https://github.com/team-apm/apm/commit/e99620eb3a96730c12a480ee98fb52a09ac7f64f)), closes [#2038](https://github.com/team-apm/apm/issues/2038)
- **packageUtil:** clarify flatMap return type for TypeScript 5.9 ([5371dba](https://github.com/team-apm/apm/commit/5371dba8521873b6916cdfb347eaf183a1429398))

All notable changes to this project will be documented in this file. See [release-it](https://github.com/release-it/release-it) for release guidelines.

### [3.9.1](https://github.com/team-apm/apm/compare/v3.9.0...v3.9.1) (2025-01-28)

### Bug Fixes

- **packageUtil:** match() may return null ([abe20cb](https://github.com/team-apm/apm/commit/abe20cb74d9064e0af054f4f0d6129db1d988cd6)), closes [#1969](https://github.com/team-apm/apm/issues/1969)

## [3.9.0](https://github.com/team-apm/apm/compare/v3.8.0...v3.9.0) (2025-01-20)

### Features

- implement conflicts ([6353bb1](https://github.com/team-apm/apm/commit/6353bb10207629e9320bdbc243da85f2974261f0))
- improve isUninstallOnly ([d86ea54](https://github.com/team-apm/apm/commit/d86ea54eb0f90cf0bc581ff89e4a0ca6670ac206))
- version range for conflicts ([e89ae3c](https://github.com/team-apm/apm/commit/e89ae3cd1c4485b6aa14cdac752790a6682bfe6b))

### Bug Fixes

- **core:** allow reinstallation of broken package ([329bea5](https://github.com/team-apm/apm/commit/329bea5fdbd774823c344486871bfa1680372a64))

## [3.8.0](https://github.com/team-apm/apm/compare/v3.7.2...v3.8.0) (2024-02-11)

### Features

- background color visibility ([5aa002b](https://github.com/team-apm/apm/commit/5aa002bbbeba065b6905f20f8501da0df76c0d83))
- improvements in main tab ([73c8498](https://github.com/team-apm/apm/commit/73c8498b6810ad625d08e75a44b6bd0e1f0c5f3e))
- improvements in Plugins & Scripts tab ([05f6fa4](https://github.com/team-apm/apm/commit/05f6fa488213ba4a8e816b1df169d14decffa800))
- **index.html:** minor modifications to design ([c9cf77b](https://github.com/team-apm/apm/commit/c9cf77b1d5738c79e3fa1a47123403ef3efdbe4d))
- revert input element ([a2089a3](https://github.com/team-apm/apm/commit/a2089a3b690f16363ecb6db68a60a5c96dc1510e))
- use bootstrap standard dark theme ([6771dd8](https://github.com/team-apm/apm/commit/6771dd823ad3f26805f5c4cde60b9a87e441eb0a))

### Bug Fixes

- conflict detection algorithm ([de7993e](https://github.com/team-apm/apm/commit/de7993effcf149ffcd2b9f45a4957b72a6fa669d))
- update nicommons url ([297b4b8](https://github.com/team-apm/apm/commit/297b4b898ca514d1ad9fa6130ead5748bf31d84d))
- **updateElectronApp:** use named export ([bdb6e36](https://github.com/team-apm/apm/commit/bdb6e36fb09ce8ba4ca70480fbabcd2b7d8475be))

### [3.7.2](https://github.com/team-apm/apm/compare/v3.7.1...v3.7.2) (2023-10-07)

### Bug Fixes

- **main.ts:** close only when window is present ([fc13e33](https://github.com/team-apm/apm/commit/fc13e3376830b58f0e6906ad205c32e0b2048f72)), closes [#1485](https://github.com/team-apm/apm/issues/1485)

### [3.7.1](https://github.com/team-apm/apm/compare/v3.7.0...v3.7.1) (2023-09-16)

### Bug Fixes

- safely close the window ([2715c9b](https://github.com/team-apm/apm/commit/2715c9bd3554cc0d68958a0a1a43c2d84335f7f8))

## [3.7.0](https://github.com/team-apm/apm/compare/v3.6.3...v3.7.0) (2023-08-26)

### Features

- add export functionality ([5bb4693](https://github.com/team-apm/apm/commit/5bb46936c4f91bc4f98b55848568be139346f565))
- add id search functionality ([b012dc8](https://github.com/team-apm/apm/commit/b012dc846049e62f9ef744d6bf0e326d092884e8))
- add import functionality ([e7d39e7](https://github.com/team-apm/apm/commit/e7d39e77055c71d8bc8ef05e6bc2cf672734fc3f))
- add sidebar for filtering ([3cf6de9](https://github.com/team-apm/apm/commit/3cf6de9fc4dab2f91098be8ab4e9be54c33f994b))
- add version to data ([9d9b060](https://github.com/team-apm/apm/commit/9d9b06095679116d981abebc368a3fa527e74e67))
- change emojis ([cf25681](https://github.com/team-apm/apm/commit/cf256815d3454cd3a8a6315a0d40c92fc2e0e24f))
- filtering plugins and scripts ([0415c1f](https://github.com/team-apm/apm/commit/0415c1f371e5414af67978ae684fa93e08445ac5))
- **index:** appearance of the sort button ([acc473a](https://github.com/team-apm/apm/commit/acc473a96636879ba1f8c59f853c9b934f6444ea))
- rename variables and buttons ([4be404e](https://github.com/team-apm/apm/commit/4be404ee018a6b14ed169b93148d25d57b37c124))
- **sidebar:** adjustment of margins ([37c42d8](https://github.com/team-apm/apm/commit/37c42d8f43be53e3e2dabcfa55ed5b2947e3bc64))
- **sidebar:** improvements in design ([4d85150](https://github.com/team-apm/apm/commit/4d85150eec19339bfdd88116c21370b201ffbcbe))
- **twemoji:** remove non-working Twemoji ([9d8764d](https://github.com/team-apm/apm/commit/9d8764d711f822508585daee23337c449f4a3185)), closes [#1078](https://github.com/team-apm/apm/issues/1078)

### Bug Fixes

- fix for disappearance of the sorting symbol ([9839f3d](https://github.com/team-apm/apm/commit/9839f3d4dd4af6891aa0788413edbd422ac07729))
- **unzip.ts:** no codepoint when unzipping .7z ([0d47d44](https://github.com/team-apm/apm/commit/0d47d440fbde526804135252372a6da2323e1b04)), closes [#1188](https://github.com/team-apm/apm/issues/1188)

### [3.6.3](https://github.com/team-apm/apm/compare/v3.6.2...v3.6.3) (2023-02-23)

### [3.6.2](https://github.com/team-apm/apm/compare/v3.6.1...v3.6.2) (2022-12-09)

### Bug Fixes

- fix the problem that 7-zip is not found ([2086717](https://github.com/team-apm/apm/commit/208671735beb9218e40e5c425f5a14a194ebc7da)), closes [#1018](https://github.com/team-apm/apm/issues/1018)

### [3.6.1](https://github.com/team-apm/apm/compare/v3.6.0...v3.6.1) (2022-12-08)

## [3.6.0](https://github.com/team-apm/apm/compare/v3.5.0...v3.6.0) (2022-10-26)

### Features

- switch button text according to installation status ([56f3b60](https://github.com/team-apm/apm/commit/56f3b6095db2c0128e701f9c1528c78e86ae837c)), closes [#838](https://github.com/team-apm/apm/issues/838)

## [3.5.0](https://github.com/team-apm/apm/compare/v3.4.3...v3.5.0) (2022-09-13)

### Features

- **package.ts:** use isHidden attribute ([389e0fc](https://github.com/team-apm/apm/commit/389e0fcf62d7ece45d9d430dfee2973afff95094))

### Bug Fixes

- **compareVersions.ts:** support for named exports ([f34e7aa](https://github.com/team-apm/apm/commit/f34e7aa4465df9ae444cc1acff2903ab2c910bc4))
- fix the problem in installing a script from a website ([e77d28f](https://github.com/team-apm/apm/commit/e77d28f4d891c9da9562c8f4a67faf2b1f73530d)), closes [#807](https://github.com/team-apm/apm/issues/807)

### [3.4.3](https://github.com/team-apm/apm/compare/v3.4.2...v3.4.3) (2022-08-24)

### Bug Fixes

- **main.ts:** don't await loadURL ([d2129bb](https://github.com/team-apm/apm/commit/d2129bb574086c187180e51413bb422498b96750))

### [3.4.2](https://github.com/team-apm/apm/compare/v3.4.1...v3.4.2) (2022-08-18)

### Bug Fixes

- change to download package lists synchronously ([c3ed732](https://github.com/team-apm/apm/commit/c3ed7324e8bf2b49c360394c34bc5877f95c2b48)), closes [#746](https://github.com/team-apm/apm/issues/746)

### [3.4.1](https://github.com/team-apm/apm/compare/v3.4.0...v3.4.1) (2022-08-09)

### Bug Fixes

- fix updating package list ([0ca4c62](https://github.com/team-apm/apm/commit/0ca4c624b8a7ce93c93ad373142626a554f58ea5)), closes [#746](https://github.com/team-apm/apm/issues/746)

## [3.4.0](https://github.com/team-apm/apm/compare/v3.3.0...v3.4.0) (2022-07-28)

### Features

- remove a utility ([6c66d45](https://github.com/team-apm/apm/commit/6c66d450302d35ca8c871a6c7f15633126360f3e))
- remove package-maker ([1415287](https://github.com/team-apm/apm/commit/14152870283a7682b8a33a99920ed65f6bb04155))

### Bug Fixes

- fix batch installation ([2136ac7](https://github.com/team-apm/apm/commit/2136ac75b5770ec723eea48db2587a51465944d7))
- make uninstaller() a synchronous function ([7e8acd7](https://github.com/team-apm/apm/commit/7e8acd730b65e8e9bc1ffedea65bcccb929e61d7))

## [3.3.0](https://github.com/team-apm/apm/compare/v3.2.0...v3.3.0) (2022-07-15)

### Features

- **packageUtil.js:** recognize lua files as AviUtl scripts ([16246a1](https://github.com/team-apm/apm/commit/16246a14fa5f2d30bf7c719fe47e6620fe601482))

### Bug Fixes

- **main.ts:** don't use getSavePath() ([0c03b9a](https://github.com/team-apm/apm/commit/0c03b9a1862b3d211c5fa3bd75b5108f426b7554))
- **unzip.js:** add extract method with code page 932(Shift_JIS) ([5fb954f](https://github.com/team-apm/apm/commit/5fb954fbe52ea0d5d48dfdaa228b01d34b445be1))
- **unzip.js:** assign new value to pathTo7zip ([c15d002](https://github.com/team-apm/apm/commit/c15d002225a537070397ad9e81d6f2ceed5ab7ca))
- **unzip.js:** invert condition ([aeb397d](https://github.com/team-apm/apm/commit/aeb397d13e177cf0d697a7fe2dd675a6eb4bf7d9))

## [3.2.0](https://github.com/team-apm/apm/compare/v3.1.2...v3.2.0) (2022-06-26)

### Features

- displaying dependent packages ([2d86d5a](https://github.com/team-apm/apm/commit/2d86d5aaf579d718bd51e3e8eff49ae44d742f54))
- **package.js:** add space ([1ae8781](https://github.com/team-apm/apm/commit/1ae8781000b36708ffa9777095461b42a371b394))
- simplify the main tab ([e559fa5](https://github.com/team-apm/apm/commit/e559fa5a0e53a0564b3bf69205c9e43d9fbc80d8))
- simplify version indication ([2d8c83f](https://github.com/team-apm/apm/commit/2d8c83f94f3fe161836e7bcf5e7908b3f1ce3a89))

### Bug Fixes

- add error handling ([01ba9a8](https://github.com/team-apm/apm/commit/01ba9a8d562cb748892746bcd1ddb35b4f5ef55f))
- **core.js:** detect location of exedit.auf ([625bc67](https://github.com/team-apm/apm/commit/625bc67df39bd10dba5e98ba51fedd7ed768985e))
- do not perform migration on new installations ([8332521](https://github.com/team-apm/apm/commit/83325211bf6ac7248140e6c1299115aeca641ae7))
- log an error ([e7a44cb](https://github.com/team-apm/apm/commit/e7a44cb8db1178384e62f1ec1b7f5988b32dde88))
- only allow deletion in the AviUtl folder ([72b19b7](https://github.com/team-apm/apm/commit/72b19b7299ae4ebe1d4b04c4f0e07a34a18d6e15))

### [3.1.2](https://github.com/team-apm/apm/compare/v3.1.1...v3.1.2) (2022-06-23)

### Bug Fixes

- **package.js:** fixed asynchronous operation bug ([57bd982](https://github.com/team-apm/apm/commit/57bd982472bb44479b345896f8b3892ce181155c))

### [3.1.1](https://github.com/team-apm/apm/compare/v3.1.0...v3.1.1) (2022-06-14)

### Bug Fixes

- catch more update errors ([9993226](https://github.com/team-apm/apm/commit/9993226f244018e33691b5b7a24674ff2834dc6d)), closes [#618](https://github.com/team-apm/apm/issues/618)

## [3.1.0](https://github.com/team-apm/apm/compare/v3.0.0...v3.1.0) (2022-06-10)

### Features

- custom title bar ([7dad179](https://github.com/team-apm/apm/commit/7dad179844b38c8ff2b509a9730e4e88fc0421d7))
- improve design ([d76fc2e](https://github.com/team-apm/apm/commit/d76fc2e8bc03dbd229a8eddaae4a45632db8bf60))
- **index.html:** improvement of UI ([f8ff61c](https://github.com/team-apm/apm/commit/f8ff61c469af3f03e2c24d6915a490bfeeb0b995))

### Bug Fixes

- change to catch update errors ([bcf736a](https://github.com/team-apm/apm/commit/bcf736afb3b73e23114daf0529d4871d19eee4f2))
- **main.ts:** receive color theme change events ([b56472f](https://github.com/team-apm/apm/commit/b56472f449c44af92c46b95a042ad9f581025283))

## [3.0.0](https://github.com/team-apm/apm/compare/v2.2.0...v3.0.0) (2022-06-05)

### ⚠ BREAKING CHANGES

- After migration, you can't downgrade to v2.

### Features

- add listing the nicommons IDs of the installed packages ([f58afa2](https://github.com/team-apm/apm/commit/f58afa20a7b305ef1a46cf46fc7dc409e892506a)), closes [#271](https://github.com/team-apm/apm/issues/271)
- emphasize script installation features ([75185db](https://github.com/team-apm/apm/commit/75185db8a9588cb107b1d79cdc5b2bbae3b92a4a))
- **index.html:** align buttons ([17aa124](https://github.com/team-apm/apm/commit/17aa124fe29ff34ee5824fa96a735fe3e457ad73))
- **index.html:** improve UI added in v3 ([c46f171](https://github.com/team-apm/apm/commit/c46f1719bfd45eab12f989af102bc0c77d080fc2))
- migration to v3 ([49cfebb](https://github.com/team-apm/apm/commit/49cfebbe753647a2a7a878931f0c8acb2e03ba62))
- reads data from a given path ([525bbfa](https://github.com/team-apm/apm/commit/525bbfa25a00cd1a5d5b7bcffe3d78f9b330961e))
- remove hard-coding of data file names ([123cd40](https://github.com/team-apm/apm/commit/123cd4035143a938d42e2c5d717bd1cb6a4682c6))
- show an info dialog after migrating v2 to v3 ([4dce6ff](https://github.com/team-apm/apm/commit/4dce6ff1ae67f1f161eb8447943431f11779b32a))
- support for core.json ([8f0535a](https://github.com/team-apm/apm/commit/8f0535abc7953d24d9b67c350eef67430fc5912f))
- support for list.json ([f8932d8](https://github.com/team-apm/apm/commit/f8932d80d71d643ffad5a0549bd541f4775339ba))
- support for packages.json ([e562e38](https://github.com/team-apm/apm/commit/e562e3848dab31c4734582ea255c2174ad549111))
- support for unified ID ([187a504](https://github.com/team-apm/apm/commit/187a504cacf75a45395cf0a06b933adb9639a876))
- supports multiple data updates ([53d9e21](https://github.com/team-apm/apm/commit/53d9e216170ac5c6bf8824e1541d2f21a8d441d6))
- updatableList ([be2c0e3](https://github.com/team-apm/apm/commit/be2c0e36aca27d81b082000daf1272cee42003c1))
- update data version to v3 ([e6ea993](https://github.com/team-apm/apm/commit/e6ea9936653878f9db44a741f1a1995f1273319b))

### Bug Fixes

- catch download errors ([0c5a334](https://github.com/team-apm/apm/commit/0c5a334fff5b5669ed1eb3a42f918dc0431a9ef2))
- change not to make apm.json when changing the installation path ([895a867](https://github.com/team-apm/apm/commit/895a867012086ca602694b016f2e0ff827e45e27))
- change the repository owner of URLs ([a215b94](https://github.com/team-apm/apm/commit/a215b94dec87c89461fd6b0084c01b83faa0b1e7))
- fix ClipboardJS import ([d7855fc](https://github.com/team-apm/apm/commit/d7855fc2bfe928f5e5c6de8533db73fca4ec1d12))
- **modList:** restrict paths that can be specified ([486e26c](https://github.com/team-apm/apm/commit/486e26cce14cce57025c772ac9d791f286986e20))
- **package.js:** ensure script data is loaded ([9220d02](https://github.com/team-apm/apm/commit/9220d02876c754b41acccb0992fc59420419ccad))
- prevent resetting sort order ([a9b0d23](https://github.com/team-apm/apm/commit/a9b0d2329b86c0ec1467736967e375948980e98e))
- reflect the package list in modlist.json to electron-store ([9bc383b](https://github.com/team-apm/apm/commit/9bc383bcc01c7a7a92df79ec7bad5816263d2376))
- **shortcut.js:** specify CWD to the shortcut ([860e957](https://github.com/team-apm/apm/commit/860e957254f5ece9c74bd9623c0e175ad0d3744f))

## [2.2.0](https://github.com/hal-shu-sato/apm/compare/v2.1.1...v2.2.0) (2022-04-23)

### Features

- add the button to check update ([6b085e0](https://github.com/hal-shu-sato/apm/commit/6b085e0bcda4cdc4da56746afe9fe198f4126a45)), closes [#417](https://github.com/hal-shu-sato/apm/issues/417)
- add the feature to check update on startup ([a06b6b0](https://github.com/hal-shu-sato/apm/commit/a06b6b0f596721c3c689c8f4761286b605ada485)), closes [#417](https://github.com/hal-shu-sato/apm/issues/417)
- disable the automatic download option in the zip version ([c72ff95](https://github.com/hal-shu-sato/apm/commit/c72ff95eb21899bc417ca1e6d829322a09b675fd)), closes [#417](https://github.com/hal-shu-sato/apm/issues/417)
- move apm menu to tabs ([1751b56](https://github.com/hal-shu-sato/apm/commit/1751b5609eb05e67feaeea3bac60eeb400532f31)), closes [#418](https://github.com/hal-shu-sato/apm/issues/418)
- update the development environment ([d913871](https://github.com/hal-shu-sato/apm/commit/d9138710691f067aba3667a8f187f51c536132d3))

### Bug Fixes

- **apmJson.js:** change import method ([a6c3ade](https://github.com/hal-shu-sato/apm/commit/a6c3ade44a9bccd32a301e105b98707db8ddb707))
- fix conditional branching ([b7d2be3](https://github.com/hal-shu-sato/apm/commit/b7d2be3677bdaea85d288c6f3ebf8eaefbb4199b))
- fix installing a script ([c2a2dc2](https://github.com/hal-shu-sato/apm/commit/c2a2dc2beb3db08db4f3ed034cd812451dff7810))
- **package.js:** direct installation of packages without integrity ([0340fe5](https://github.com/hal-shu-sato/apm/commit/0340fe593e184897e410b764ee96c665ecfa857f))
- **shortcut.js:** don't create shortcuts in zip version of apm ([5fc2275](https://github.com/hal-shu-sato/apm/commit/5fc22759e83a7f77379142b38516e2eb13346508))

### [2.1.1](https://github.com/hal-shu-sato/apm/compare/v2.1.0...v2.1.1) (2022-03-19)

### Bug Fixes

- **package.js:** fixed installation of dependent libraries ([c89a12b](https://github.com/hal-shu-sato/apm/commit/c89a12b1fdd008add8010fbfa1a9877aa773c285))

## [2.1.0](https://github.com/hal-shu-sato/apm/compare/v2.0.0...v2.1.0) (2022-03-17)

### Features

- add error handling ([46d8fe4](https://github.com/hal-shu-sato/apm/commit/46d8fe48e78ffa7070cf5588513174452cad629c))
- add the history of the browser to the return value ([37c7617](https://github.com/hal-shu-sato/apm/commit/37c761711d92d2c66bf54cfc3f66d2336c095790))
- **core:** verify the integrity of the downloaded files ([3af0a28](https://github.com/hal-shu-sato/apm/commit/3af0a285e96efc78c129a5587fccc3974a591429))
- indicating updatable packages ([7e0e086](https://github.com/hal-shu-sato/apm/commit/7e0e0864c4aa3812b1b6e33828ac61b414897898))
- **package.js:** detection of falsified files ([4caa182](https://github.com/hal-shu-sato/apm/commit/4caa182926e5cf7710fd2bc2a67ea6bc58648646))
- **package.js:** mark installed packages in the batch installation list ([8fe9df4](https://github.com/hal-shu-sato/apm/commit/8fe9df47eab0304bfb1b43bdc6d7e0f7707acda3))
- **packages.js:** support for non-archived packages ([c841bef](https://github.com/hal-shu-sato/apm/commit/c841bef5b8967994032129fa72880161d3b531d9))
- **parseXML:** implement the output of sri ([6af289d](https://github.com/hal-shu-sato/apm/commit/6af289d7ddeb9de6a49b8762cbcea482cf4b3341))
- **parseXML:** parsing the archiveIntegrity ([e7f6071](https://github.com/hal-shu-sato/apm/commit/e7f6071e5adeadd8006c80b8837bfc9f657e885f))
- precise automatic installation of the scripts ([09115d6](https://github.com/hal-shu-sato/apm/commit/09115d663d905cad74da9ecce62df48cd6131964))
- show a dialog that suggests re-downloading ([28eb8c8](https://github.com/hal-shu-sato/apm/commit/28eb8c85f7a5eca5579d3dd8d7e2db28ea7ea226))
- support 7z and rar ([5e4c367](https://github.com/hal-shu-sato/apm/commit/5e4c3673fd6f55db261b1e66767057d602081712))
- support for installation-only attributes ([7fe8664](https://github.com/hal-shu-sato/apm/commit/7fe8664ac06912b197c61351c36c5dced73678cd))
- support obsolete flag of files ([19ada0d](https://github.com/hal-shu-sato/apm/commit/19ada0d56ac982748a52afa554299d8edffe5571))

### Bug Fixes

- **core.js:** prevent package overwriting ([58c7c8a](https://github.com/hal-shu-sato/apm/commit/58c7c8a6f757a096d227f918cadb4097213f54f8))
- **core.js:** support for old mod.xml ([7121935](https://github.com/hal-shu-sato/apm/commit/7121935bbcde358ec16797836566de7030201565))
- fix for cache reuse conditions ([29e4b73](https://github.com/hal-shu-sato/apm/commit/29e4b731be7ac9f58d9d6f039eaea56d02495174))
- **index.html:** fixed affected layouts ([4000f24](https://github.com/hal-shu-sato/apm/commit/4000f241555310ba2f1be46e477d6e3e8cd68d79))
- **list.js:** patch for update function in list.js ([0975e25](https://github.com/hal-shu-sato/apm/commit/0975e254001a92f8b1033af8f3cf057cfe16085d))
- make an installation directory just before installing ([1098baa](https://github.com/hal-shu-sato/apm/commit/1098baa7f27e4eaedc85818922a67592a2354ea6)), closes [#388](https://github.com/hal-shu-sato/apm/issues/388)
- **package.js:** clarify the role of installPackage() ([834c5fa](https://github.com/hal-shu-sato/apm/commit/834c5fa93cac0b55db2304a298b44d1fa024bd86))
- **package.js:** simplify the redraw method ([77f09ca](https://github.com/hal-shu-sato/apm/commit/77f09ca8b7230f0274c5b7f7423667e1239123e2))
- **parseXML:** change the options for XMLbuilder ([529546d](https://github.com/hal-shu-sato/apm/commit/529546dfa227348169b7814c7bc7400bcf77204a))
- remove temporary patches for parser bugs ([260bd15](https://github.com/hal-shu-sato/apm/commit/260bd153c5fbeb42c43817413f54007c62940e3f))
- support for fast-xml-parser v4 ([32d944b](https://github.com/hal-shu-sato/apm/commit/32d944b150ba9bff42f5986154494a2d414ae35b))

## [2.0.0](https://github.com/hal-shu-sato/apm/compare/v1.3.0...v2.0.0) (2022-01-03)

### ⚠ BREAKING CHANGES

- No longer supports data v1

### Features

- add a menu to open Google Form ([d8e6006](https://github.com/hal-shu-sato/apm/commit/d8e60061cca689323d7fec01524871cbde1312a5))
- add backups and logs to the migration ([085257e](https://github.com/hal-shu-sato/apm/commit/085257ec93e0b598548645ff807f2acf0a5b0bcc))
- add compatibility to package list ([04b0db3](https://github.com/hal-shu-sato/apm/commit/04b0db37dfbb5a9bacdccfb9d8af08feb187aabe))
- add id conversion ([ecd863a](https://github.com/hal-shu-sato/apm/commit/ecd863a56c60adfd5bfc621e6ac27095a2b2a632))
- add the dialogs for custom dataURL users ([b27d5e3](https://github.com/hal-shu-sato/apm/commit/b27d5e3cb12f9ced590fece3631a6299fa9ac16c))
- **convertId:** add a feature to convert IDs ([8a82edc](https://github.com/hal-shu-sato/apm/commit/8a82edc20e70c4b3b4e0cb44e7de14ad47dbad44)), closes [#245](https://github.com/hal-shu-sato/apm/issues/245)
- detecting the package version ([9e37a39](https://github.com/hal-shu-sato/apm/commit/9e37a3900a6bd97e7681bf3150eb3c5dae8945b5)), closes [#235](https://github.com/hal-shu-sato/apm/issues/235) [#245](https://github.com/hal-shu-sato/apm/issues/245)
- estimate the version from the hash ([63152cf](https://github.com/hal-shu-sato/apm/commit/63152cfd253e9ff7cbf61086459d8b426930bcb9))
- perform id conversion during xml parsing ([bf308ef](https://github.com/hal-shu-sato/apm/commit/bf308efea92d859e77851f95d0314fc418dc0c26))
- support for data v2 ([0dfddee](https://github.com/hal-shu-sato/apm/commit/0dfddeebd30d478638f0f265507049a8c3a67b3f)), closes [#245](https://github.com/hal-shu-sato/apm/issues/245)
- support for data v2 core ([b4649d1](https://github.com/hal-shu-sato/apm/commit/b4649d1a4e81c98926b3cf9c297ce16b889e38a3)), closes [#235](https://github.com/hal-shu-sato/apm/issues/235)
- support for data v2 mod ([db8aeca](https://github.com/hal-shu-sato/apm/commit/db8aeca1edddc16c973e2294fd66e81fb19567e0)), closes [#235](https://github.com/hal-shu-sato/apm/issues/235)
- support for data v2 package.xml ([a652aa8](https://github.com/hal-shu-sato/apm/commit/a652aa8cf0100dbb7ebbb93b3f41e1ace220b88a))
- update Package Maker ([9931a5e](https://github.com/hal-shu-sato/apm/commit/9931a5e684bf4bbca746433f53cb4222f238172c))

### Bug Fixes

- **core.js:** handling the stream correctly ([7635a6f](https://github.com/hal-shu-sato/apm/commit/7635a6fddcd742591c7e507376b8c28fcae22d0e))
- fix a bug that caused interruptions when parsing file elements failed ([6c2b5f7](https://github.com/hal-shu-sato/apm/commit/6c2b5f77ea78e37ee8a539f0dafd83a757f26a1f))
- fix for dependency resolution ([107648f](https://github.com/hal-shu-sato/apm/commit/107648f77edec5320f4c04a92d17984c755dce8b))
- fix for unexpected download of convert.json ([be8d034](https://github.com/hal-shu-sato/apm/commit/be8d0349a22233989a6e979019162b503c6e1e2c))
- **migration1to2.js:** avoid the error in renaming ([8d83bba](https://github.com/hal-shu-sato/apm/commit/8d83bba995e54b7805d168cb4e280717db7b3385))
- **migration1to2.js:** change the text ([3284415](https://github.com/hal-shu-sato/apm/commit/32844159a22bb09afa035b5fa5e68309fc73f4e1))
- **migration1to2.js:** logging errors ([c46ba6d](https://github.com/hal-shu-sato/apm/commit/c46ba6d6feddec712b91caf73ffffb2aab25695d))
- **package.js:** fix for plugin filtering ([8e662db](https://github.com/hal-shu-sato/apm/commit/8e662db43463d9162e3b251458224d4f8fbc8a23))
- **package.js:** use the correct version name ([60b4aff](https://github.com/hal-shu-sato/apm/commit/60b4aff8343a5c9ed615457c30a3dbde4ea0b2a3))
- **parseXML:** use object instead of list ([801ce12](https://github.com/hal-shu-sato/apm/commit/801ce12e012154dd00ecbbe44b9e97fd1f291544))
- **setting.js:** fix for initialization failure ([3eb3bf9](https://github.com/hal-shu-sato/apm/commit/3eb3bf96e86cc8e74288fdcb743261a51d7b4279))
- use SRI ([85cd59b](https://github.com/hal-shu-sato/apm/commit/85cd59b05332e33cb392084a35d317f5f43a49b9))

## [1.3.0](https://github.com/hal-shu-sato/apm/compare/v1.2.0...v1.3.0) (2021-11-14)

### Features

- add the option to make the version a date ([45a55ab](https://github.com/hal-shu-sato/apm/commit/45a55ab608eee2085147e3563ce5076a31f8bced))
- change the UI colors to improve readability ([72a7213](https://github.com/hal-shu-sato/apm/commit/72a72130cf29284128a6c4c4370e47a5efbf894f))
- **package.js:** support dependency specification by logical OR ([d2aa49b](https://github.com/hal-shu-sato/apm/commit/d2aa49bcfedf5ba5c8d189c79d7eb19455ddb083))
- show original developers ([cf94656](https://github.com/hal-shu-sato/apm/commit/cf94656ec79cc3e3010d785279f29880dcb7de72)), closes [#174](https://github.com/hal-shu-sato/apm/issues/174)

### Bug Fixes

- **\_config.yml:** fix theme name ([faad90c](https://github.com/hal-shu-sato/apm/commit/faad90c4f9b4350f97732f7851d41fbf7dccf977))
- fix theme ([07b3fe3](https://github.com/hal-shu-sato/apm/commit/07b3fe3c02c2c26206f8d4430492fe74bce09721))

## [1.2.0](https://github.com/hal-shu-sato/apm/compare/v1.1.1...v1.2.0) (2021-11-07)

### Features

- add AviUtl shortcut to the Start menu ([a1b0169](https://github.com/hal-shu-sato/apm/commit/a1b01691adb4b67682236b162fda04aa79e729f5))
- adding the default installation path ([072c2b0](https://github.com/hal-shu-sato/apm/commit/072c2b0ba17d21d9f3cce2a9fcf286ae832618fc))
- automatically download repository data ([807a8c7](https://github.com/hal-shu-sato/apm/commit/807a8c7f2ec568213aad4f69f93fc7beefa04c3f)), closes [#188](https://github.com/hal-shu-sato/apm/issues/188)
- change button colors ([681cf0f](https://github.com/hal-shu-sato/apm/commit/681cf0f81646e2a24a558d9e454a13bdc76771df))
- change design of showing mod or check date ([14606c3](https://github.com/hal-shu-sato/apm/commit/14606c3b9cd1d3af4ab77e37b7d238fef4f0d2b9))
- display the versions using a table ([754ab3d](https://github.com/hal-shu-sato/apm/commit/754ab3d0f821dc6ab3cfcce3b491e34a05e8f114))
- fix button layout ([b4396c7](https://github.com/hal-shu-sato/apm/commit/b4396c77ad9831ea5978d656adb9129a869decc3))
- limit the minimum window size ([60224ed](https://github.com/hal-shu-sato/apm/commit/60224eda71a3dac65c2493b488088ae729000860))
- makes package detail easier to understand ([9c6805c](https://github.com/hal-shu-sato/apm/commit/9c6805cfa03af108da75a578983e322a10c6dd35))
- supports dark theme ([fe74a02](https://github.com/hal-shu-sato/apm/commit/fe74a023c0655ed64307f6723058dbf82a603465)), closes [#194](https://github.com/hal-shu-sato/apm/issues/194)
- use dropdowns instead of selects ([2cc2acb](https://github.com/hal-shu-sato/apm/commit/2cc2acb1cdaf6c11d0052e5493a95c16393f7bb7))
- use ul instead of table ([c43094e](https://github.com/hal-shu-sato/apm/commit/c43094e67926905e296e35ad7916da850b1e0b49))

### Bug Fixes

- **core.js:** delete unnecessary lines ([32ee303](https://github.com/hal-shu-sato/apm/commit/32ee303b98a921b2cdf5e05f7750fa20a391570d))
- fix an download error on startup ([950340c](https://github.com/hal-shu-sato/apm/commit/950340cbede7283eff02ac7d8ec4c05837288cb7)), closes [#173](https://github.com/hal-shu-sato/apm/issues/173)
- fix for missing argument ([f4afaf9](https://github.com/hal-shu-sato/apm/commit/f4afaf9629484383b2aed90fd394dbbfe1ed768f))
- fix sort button design ([0e292c1](https://github.com/hal-shu-sato/apm/commit/0e292c1b2349283789d81b1fe116600d142b04db))
- fix to folder creation ([59a677f](https://github.com/hal-shu-sato/apm/commit/59a677fabe183ef61d26551043c85a4beb4f33e6))
- fixing the design ([ee9023b](https://github.com/hal-shu-sato/apm/commit/ee9023b21e5d46e5883b6fb186db1c83d75b415f))
- make the install buttons clickable ([38f08dc](https://github.com/hal-shu-sato/apm/commit/38f08dccdaacc9194d3eb4ab1c7baf211df9fdfb))

### [1.1.1](https://github.com/hal-shu-sato/apm/compare/v1.1.0...v1.1.1) (2021-10-17)

## [1.1.0](https://github.com/hal-shu-sato/apm/compare/v1.0.0...v1.1.0) (2021-10-17)

### Features

- add a button to open the download folder ([61c535f](https://github.com/hal-shu-sato/apm/commit/61c535f751b17639e070d753aea08efce351e544)), closes [#138](https://github.com/hal-shu-sato/apm/issues/138)
- add batch install function ([a3b2d85](https://github.com/hal-shu-sato/apm/commit/a3b2d8537b076ff1b5fc31199b30664c0c55f976)), closes [#167](https://github.com/hal-shu-sato/apm/issues/167)
- add checking mod dates of the lists on startup ([3699c1a](https://github.com/hal-shu-sato/apm/commit/3699c1a5728b4460878ec07c0a9419441ece5408)), closes [#169](https://github.com/hal-shu-sato/apm/issues/169)
- add filtering of packages ([551026a](https://github.com/hal-shu-sato/apm/commit/551026a5d0226936854e2df3f1cf9b95cf9c80e8)), closes [#113](https://github.com/hal-shu-sato/apm/issues/113)
- add links to the documentation ([777caac](https://github.com/hal-shu-sato/apm/commit/777caacaa9062a3a5debe5adc68084d0a50a2058)), closes [#31](https://github.com/hal-shu-sato/apm/issues/31)
- call the install function on any package ([4b8e006](https://github.com/hal-shu-sato/apm/commit/4b8e006d5a42fafd2fe30cdd7d6b4fbd3bddfa5e))
- enable installation without UI ([55ff85c](https://github.com/hal-shu-sato/apm/commit/55ff85cb113bc02446c5e0fc34b4e2ce18697648))
- **html:** update CSP ([dc5589f](https://github.com/hal-shu-sato/apm/commit/dc5589f106365ef2a9d3d39a4083ead574dae3ec))
- install scripts without a database ([ea4dc13](https://github.com/hal-shu-sato/apm/commit/ea4dc131c71db047d4d408edf76882478f9a79e3)), closes [#141](https://github.com/hal-shu-sato/apm/issues/141)
- **log:** add the feature to log uncaught exceptions and exit ([086c8dd](https://github.com/hal-shu-sato/apm/commit/086c8dd55496ad94be0fafcc2edfccf48a8c4bab))
- **log:** add the feature to log uncaught exceptions in renderer processes ([e336451](https://github.com/hal-shu-sato/apm/commit/e336451e35f76981b7000344c68ba8024d4780d2))
- **package.js:** add links to install dependencies ([c512fbe](https://github.com/hal-shu-sato/apm/commit/c512fbef498ae2d8a11118409efaf9ac95036bed))
- **package:** support for dependency features ([2b509ab](https://github.com/hal-shu-sato/apm/commit/2b509ab0114e6ec0a709400b8ad154d1f25cb492))
- show package names to install ([7490310](https://github.com/hal-shu-sato/apm/commit/749031017034e50aaf4e467b0260654cb9b6b6fc))
- support for local repositories ([43f4e95](https://github.com/hal-shu-sato/apm/commit/43f4e95e2d47216837af9bc63122083c964314f5))
- use twemoji ([058695b](https://github.com/hal-shu-sato/apm/commit/058695bbe6fb902d3d5ead00e7be80208b2d7e29))

### Bug Fixes

- fixes problems with error messages not appearing ([a1abbe3](https://github.com/hal-shu-sato/apm/commit/a1abbe39e3df6942885b4f4c9ed4e89571ec0a60))
- **index.html:** align the menu to the right ([fcdd4df](https://github.com/hal-shu-sato/apm/commit/fcdd4df5a0848a8836a1bc6c720cea54249b05c3))
- reduce buttons ([b70cc34](https://github.com/hal-shu-sato/apm/commit/b70cc347562ab7d4eceb538c8f9d9652993d96d3))
- replace url and refactoring ([ccdb32d](https://github.com/hal-shu-sato/apm/commit/ccdb32d3612e5dd1f40d05284a5aab66db95ca62))

## [1.0.0](https://github.com/hal-shu-sato/apm/compare/v0.3.2...v1.0.0) (2021-09-12)

### ⚠ BREAKING CHANGES

- **App Name:** All settings will be lost.
- changing the file name and tag name of the xml file
- Data about the scripts is deleted.
- All installation information will be reset.
- **plugin.js&script.js:** This commit changes the data structure for 'installedVersion.plugin' and
  'installedVersion.script'.
- This commit changes the data structure for 'dataURL'.

### Features

- add a feature to display update date and time ([299c31d](https://github.com/hal-shu-sato/apm/commit/299c31d3ff0f80481d887a35a371ab140b66df83)), closes [#104](https://github.com/hal-shu-sato/apm/issues/104)
- add a menu to send a feedback ([3e5fe81](https://github.com/hal-shu-sato/apm/commit/3e5fe816cf9417091fff179605a5979dbf127516)), closes [#117](https://github.com/hal-shu-sato/apm/issues/117)
- add a tool for generating packages ([e7ef296](https://github.com/hal-shu-sato/apm/commit/e7ef296afdef70ba2b656afa824c8a1d6ad557ae))
- add contributors' credits ([39724ef](https://github.com/hal-shu-sato/apm/commit/39724effbddcda2982a5f9bbdf4a0cb8040f2951)), closes [#59](https://github.com/hal-shu-sato/apm/issues/59)
- add copyright and information about third-party notices ([f0f78fe](https://github.com/hal-shu-sato/apm/commit/f0f78fee83e3c00991e590cc60088a9021be71df)), closes [#63](https://github.com/hal-shu-sato/apm/issues/63)
- add descriptions to the UI ([4a7cbbe](https://github.com/hal-shu-sato/apm/commit/4a7cbbec792307023b6c9aeb4a6d2722a5774f15))
- add the feature to adjust the zoom of the display ([1cea281](https://github.com/hal-shu-sato/apm/commit/1cea281f7cd1b3b3a58a06cc0865b7a1916430a7)), closes [#46](https://github.com/hal-shu-sato/apm/issues/46)
- bundle a file that notices the license in the package ([9f17a78](https://github.com/hal-shu-sato/apm/commit/9f17a789505a5d26fd1992987b96250f8472d2bc)), closes [#63](https://github.com/hal-shu-sato/apm/issues/63)
- change to manage versions by JSON file in installation directory ([c7606ec](https://github.com/hal-shu-sato/apm/commit/c7606ec9b35a588b2209b9d9e917fe18039d5c2c)), closes [#45](https://github.com/hal-shu-sato/apm/issues/45)
- change to use the path of the file specified in the archive in the data file ([5431fcf](https://github.com/hal-shu-sato/apm/commit/5431fcfed317ee3680921b7e37c639a9ba106a56)), closes [#52](https://github.com/hal-shu-sato/apm/issues/52)
- enables DevTools in the development environment ([71b58a3](https://github.com/hal-shu-sato/apm/commit/71b58a3cd51e01c229e565103402a8ccf16f7e30))
- improve appearance of the table ([8f1c862](https://github.com/hal-shu-sato/apm/commit/8f1c862762ca8d60d92208ecf4af0e882892a1f1))
- insert the default repository when nothing is entered in the input ([446a13e](https://github.com/hal-shu-sato/apm/commit/446a13e9dc15326cd2e41eba399c3113afd480e6)), closes [#122](https://github.com/hal-shu-sato/apm/issues/122)
- integrating plugins and scripts ([b55c7f9](https://github.com/hal-shu-sato/apm/commit/b55c7f9e1c1525aea90a275a5364eeb47aed0732)), closes [#70](https://github.com/hal-shu-sato/apm/issues/70)
- **Logo:** add a logo ([20e1977](https://github.com/hal-shu-sato/apm/commit/20e1977cb826ed69b8f124446e9f556160d55760)), closes [#11](https://github.com/hal-shu-sato/apm/issues/11)
- **main.js:** allow the download function to handle local files ([3952e2f](https://github.com/hal-shu-sato/apm/commit/3952e2f79613c99575795f38eddd6be1835c43d7))
- **main.js:** multiple repositories support for download function ([d8a10d5](https://github.com/hal-shu-sato/apm/commit/d8a10d5c92570eec9ec386ce8f06a677753f42de))
- **package maker:** support for installers ([d2aab43](https://github.com/hal-shu-sato/apm/commit/d2aab43f12d1a25f30bc7bd8b292f9546dd4da6b))
- **parseXML:** automatically generate type ([47deb3c](https://github.com/hal-shu-sato/apm/commit/47deb3c74b0d8b4e99fc396cee60d3334894d35c))
- **plugin.js&script.js:** avoid plugin or script id conflicts ([9e95363](https://github.com/hal-shu-sato/apm/commit/9e953637319c941c8c2d69b866688e5a772e39ad)), closes [#48](https://github.com/hal-shu-sato/apm/issues/48)
- **plugin&script:** show manually added plug-ins ([1a84bb4](https://github.com/hal-shu-sato/apm/commit/1a84bb4c6b78bc08f4a68115c0afad4463d5ec19)), closes [#47](https://github.com/hal-shu-sato/apm/issues/47)
- **plugin&script:** work with manually added plugins ([d09cfae](https://github.com/hal-shu-sato/apm/commit/d09cfaecd1e47367baee95ad37e4b625af463665))
- **preload:** load repository data at first startup ([aac327f](https://github.com/hal-shu-sato/apm/commit/aac327f2792aa6de49d3f2097fd9f8e0e871b464))
- rename plugin to package ([e8c50fe](https://github.com/hal-shu-sato/apm/commit/e8c50fec4eee1f99ba1c4a81428a505eb988b055))
- save window position & size and restore it on starting ([4921b16](https://github.com/hal-shu-sato/apm/commit/4921b16bf32f67e56e35e1efc5bb672d6d06a41d)), closes [#96](https://github.com/hal-shu-sato/apm/issues/96)
- sortable and filterable tables ([efc95fc](https://github.com/hal-shu-sato/apm/commit/efc95fcb941e403bdc3d0a325e694f16fadd276b)), closes [#40](https://github.com/hal-shu-sato/apm/issues/40) [#41](https://github.com/hal-shu-sato/apm/issues/41)
- support for multiple repositories ([ce191b6](https://github.com/hal-shu-sato/apm/commit/ce191b67fcf1b716eaa809227a56ba080ddfc731))
- **unzip:** support for lzh files ([80ca546](https://github.com/hal-shu-sato/apm/commit/80ca546b92965429d3900bf8c09a707227ba76c3))
- **userData&Store:** separate data for production and development versions ([d52c62e](https://github.com/hal-shu-sato/apm/commit/d52c62ef8577e254840f8e804e156245cf60704c))

### Bug Fixes

- add await to avoid bugs ([3209019](https://github.com/hal-shu-sato/apm/commit/32090195821d705b86400849f50065862d15b443))
- add missing await ([03800a9](https://github.com/hal-shu-sato/apm/commit/03800a90e4e2f321514a8d9004c0adbcff530074))
- **apmJson:** fix an issue with the installed version ([927f14b](https://github.com/hal-shu-sato/apm/commit/927f14bb382035e46392a7a9e6fb282550263d3b)), closes [#45](https://github.com/hal-shu-sato/apm/issues/45)
- **apmJson:** write json synchronously ([4604be1](https://github.com/hal-shu-sato/apm/commit/4604be1e059bd4c02f8c0e9c758808748b6d5850))
- change to be able to cancel the installation ([07e454a](https://github.com/hal-shu-sato/apm/commit/07e454ac8337e904b099e5e904d32fab235d2fe7)), closes [#81](https://github.com/hal-shu-sato/apm/issues/81)
- change to freeze the selected package while installing or uninstalling ([eca1aae](https://github.com/hal-shu-sato/apm/commit/eca1aae2bdf8d8814e57c954edf3818267b1e94a)), closes [#111](https://github.com/hal-shu-sato/apm/issues/111)
- **core.js:** fix the condition for status display ([5ba053e](https://github.com/hal-shu-sato/apm/commit/5ba053efc9fcab9087b73a618545a6e0827d7308))
- correct folder name ([c228716](https://github.com/hal-shu-sato/apm/commit/c2287164ebd14593464e2684e40cb3880b4dd279))
- dataURL is not loaded on first launch ([3b1a655](https://github.com/hal-shu-sato/apm/commit/3b1a65511ca7f164937646b1976a22635965cccc))
- debug -> dev ([7e2387c](https://github.com/hal-shu-sato/apm/commit/7e2387ca9bb4f2ca5b2692b721a3d3cb69f33397))
- delete unnecessary lines ([1bd13de](https://github.com/hal-shu-sato/apm/commit/1bd13de18aebe3d32b87a56fb523bf4f23ad2e9b))
- display the certificate confirmation dialog ([dca9893](https://github.com/hal-shu-sato/apm/commit/dca9893394c659485e3ad4014517d8c8e7450bc3)), closes [#80](https://github.com/hal-shu-sato/apm/issues/80)
- fix a bug in which errors are not displayed while processing is in progress ([1aa3c6c](https://github.com/hal-shu-sato/apm/commit/1aa3c6c8e4dc23694e9fdc6c9049a8ac2868a3ea)), closes [#97](https://github.com/hal-shu-sato/apm/issues/97)
- fix a problem of checking the latest core version ([e2eddd1](https://github.com/hal-shu-sato/apm/commit/e2eddd17da0a8ecec2a6c83f80eeccc129322885)), closes [#97](https://github.com/hal-shu-sato/apm/issues/97)
- fix an error in displaying the latest version and improve wording ([a3682d1](https://github.com/hal-shu-sato/apm/commit/a3682d128082f4e52acb4e5da39646ac00725281)), closes [#97](https://github.com/hal-shu-sato/apm/issues/97)
- fix an error when destroying the browser window ([9e08c58](https://github.com/hal-shu-sato/apm/commit/9e08c58627a6b57d5d6433bbd4966214a6d6562a))
- fix for sorting after refresh ([698538e](https://github.com/hal-shu-sato/apm/commit/698538e8bc562d3239636db8324417bfb6479c33))
- fix for sorting and filtering ([e3f6b61](https://github.com/hal-shu-sato/apm/commit/e3f6b619b911916ababddca3f3d66799b5a135a5))
- fix scrolling the detail panel ([c80e4ca](https://github.com/hal-shu-sato/apm/commit/c80e4caee3e564af23ec137b1137e30157571591)), closes [#61](https://github.com/hal-shu-sato/apm/issues/61)
- fix scrolling the detail panel for a script ([244f370](https://github.com/hal-shu-sato/apm/commit/244f370c742e41199f05898b4d6e05998d970f5c)), closes [#61](https://github.com/hal-shu-sato/apm/issues/61)
- fix the name of type of track bar ([843a9fb](https://github.com/hal-shu-sato/apm/commit/843a9fbb3f340174adfcbf0f7861e010a77bc435)), closes [#42](https://github.com/hal-shu-sato/apm/issues/42)
- fix to not continue processing when an error occurs on searching a file ([d80d3e8](https://github.com/hal-shu-sato/apm/commit/d80d3e887762d930d809d0711a9280cfb4ba13b6))
- give the class name in HTML ([aac5dc7](https://github.com/hal-shu-sato/apm/commit/aac5dc7b323dc17ed888a8a5639933e4e685c43f))
- **index.html:** fixed description of settings ([ef307d9](https://github.com/hal-shu-sato/apm/commit/ef307d90b221778eab47f97842f9bf9424f54b9d))
- **main.js:** change the timing of hiding the splash screen ([6e4c508](https://github.com/hal-shu-sato/apm/commit/6e4c508f96ac0c7f9c37bf04b429af4b6c92a753))
- **main.js:** make the file name readable ([79583a1](https://github.com/hal-shu-sato/apm/commit/79583a1b36af62c0a359d91f6dba3e8b617e6180))
- **main.js:** remove the menu entry ([8f64eb7](https://github.com/hal-shu-sato/apm/commit/8f64eb7c04b97906bf2f409e0b5d316fbda0d3f8))
- **main.js:** remove the unnecessary condition ([9ef4244](https://github.com/hal-shu-sato/apm/commit/9ef42447e33759d10e9d646254fc46eb81ffba9e))
- make variable names understandable ([572170a](https://github.com/hal-shu-sato/apm/commit/572170a46df0a7edae812a318293e8401bb779d0))
- modify the table design ([0741b10](https://github.com/hal-shu-sato/apm/commit/0741b104e896e72ae8eccd8da402cbd70de953b7))
- **parseXML:** fix an error in parsing files written in XML ([0c5e655](https://github.com/hal-shu-sato/apm/commit/0c5e6550c5a1860911b3503dcf071d621a479f88)), closes [#52](https://github.com/hal-shu-sato/apm/issues/52)
- **plugin.js&script.js:** treat a single file as an array ([2ea328f](https://github.com/hal-shu-sato/apm/commit/2ea328f39a3341cb44c7fd89c735b6f8594003bc))
- **plugin.js:** fix the path passed to the shell ([7396441](https://github.com/hal-shu-sato/apm/commit/73964412a5eac7c27acee727c8b42f921c7f8305))
- **plugin&script:** fixed a bug introduced by [#56](https://github.com/hal-shu-sato/apm/issues/56) ([0ee66f6](https://github.com/hal-shu-sato/apm/commit/0ee66f6d1ad34505685899d50e130464c166b950))
- **readme:** improving the text ([79f2463](https://github.com/hal-shu-sato/apm/commit/79f24637ddbdc5a209900a4b6ef574c266c73779))
- **setting:** fixed dataURL initialization process ([ba15bbf](https://github.com/hal-shu-sato/apm/commit/ba15bbf11a4eae5f4a68a474e410f6f574408121))
- use dataset attribute ([45f561e](https://github.com/hal-shu-sato/apm/commit/45f561e613cb13823b2fb4f35639e62fa95fec63))

- **App Name:** change the name of the app ([4ca986b](https://github.com/hal-shu-sato/apm/commit/4ca986bf48db044516773392005d06a917f0dae6)), closes [#93](https://github.com/hal-shu-sato/apm/issues/93)

### [0.3.2](https://github.com/hal-shu-sato/apm/compare/v0.3.1...v0.3.2) (2021-07-10)

### Features

- add support for changing the URL to get the data files ([0ef18e4](https://github.com/hal-shu-sato/apm/commit/0ef18e48eaf7b3a4478305b9c2a6fb39882d62c5)), closes [#19](https://github.com/hal-shu-sato/apm/issues/19)

### [0.3.1](https://github.com/hal-shu-sato/apm/compare/v0.3.0...v0.3.1) (2021-07-04)

### Bug Fixes

- change not to destory the browser window when it does not exist ([0b4e30a](https://github.com/hal-shu-sato/apm/commit/0b4e30adb273109e4bdc5d24d959dda3efe2fad5))

## [0.3.0](https://github.com/hal-shu-sato/apm/compare/v0.2.0...v0.3.0) (2021-07-04)

### Features

- add a feature to manage scripts ([c0d9e12](https://github.com/hal-shu-sato/apm/commit/c0d9e124166bc7b9ca47f9e8f4b0be603c6ee227)), closes [#3](https://github.com/hal-shu-sato/apm/issues/3)

### Bug Fixes

- change to destory the browser window when the main window is closed ([84e34f9](https://github.com/hal-shu-sato/apm/commit/84e34f99f3a31fc4006da0f2b9ee390bcc1688ea))

## [0.2.0](https://github.com/hal-shu-sato/apm/compare/v0.1.2...v0.2.0) (2021-07-04)

### Features

- add a browser system to download plugins ([0d1033c](https://github.com/hal-shu-sato/apm/commit/0d1033c93513679ae95657df253cc0204904c548)), closes [#16](https://github.com/hal-shu-sato/apm/issues/16)
- add a feature to uninstall a plugin ([1e47bff](https://github.com/hal-shu-sato/apm/commit/1e47bffbf0ee750cd28a7b0df8945b16f08b9b03)), closes [#2](https://github.com/hal-shu-sato/apm/issues/2)
- add automatic search for files in an archive ([fff1907](https://github.com/hal-shu-sato/apm/commit/fff19079208633f15d6d2b94a3cd977804925418)), closes [#2](https://github.com/hal-shu-sato/apm/issues/2)
- add borders on the plugin panel ([45bb128](https://github.com/hal-shu-sato/apm/commit/45bb128aaacffc7d5a976a15f1ce4a5078717af2))
- add showing a list of plugins ([31a7eb7](https://github.com/hal-shu-sato/apm/commit/31a7eb78383667ee343a3dd73b389e59c3bf1e0f)), closes [#2](https://github.com/hal-shu-sato/apm/issues/2)
- add showing installed plugin versions ([a44e26b](https://github.com/hal-shu-sato/apm/commit/a44e26bf071063a6f9d1864009f45e2c93a5d8c6)), closes [#2](https://github.com/hal-shu-sato/apm/issues/2)
- add showing installed version after installing ([83b2d86](https://github.com/hal-shu-sato/apm/commit/83b2d8690d1e36dbe064013f0be181b59dba3b60)), closes [#2](https://github.com/hal-shu-sato/apm/issues/2)
- add splash screen in launching ([c85d0c8](https://github.com/hal-shu-sato/apm/commit/c85d0c8eea20a8e2fa729afdd388a0cd0e8279c9)), closes [#4](https://github.com/hal-shu-sato/apm/issues/4)
- add the feature to display the details of plugins ([9e23817](https://github.com/hal-shu-sato/apm/commit/9e2381754b21326c83b7d794dddcd6459f5792ca)), closes [#2](https://github.com/hal-shu-sato/apm/issues/2)
- add the feature to install a plugin ([0cc8757](https://github.com/hal-shu-sato/apm/commit/0cc875731985ac5ff1140fa5ca0e7e04ccddbdf1)), closes [#2](https://github.com/hal-shu-sato/apm/issues/2)
- check whether a program is installed on launching and on changing installation path ([9ea80a6](https://github.com/hal-shu-sato/apm/commit/9ea80a634e1598027dfe77ec5b0a3c2d6db635b1)), closes [#12](https://github.com/hal-shu-sato/apm/issues/12)
- separate plugin types with a comma ([cb95701](https://github.com/hal-shu-sato/apm/commit/cb957015f9607d3a65ff7873ee45419ae7f7972e)), closes [#2](https://github.com/hal-shu-sato/apm/issues/2)
- support installation using an installer ([f2b9e7c](https://github.com/hal-shu-sato/apm/commit/f2b9e7c8b48d04571d7835fbb8e80f4923c1a102)), closes [#2](https://github.com/hal-shu-sato/apm/issues/2)

### Bug Fixes

- fix a bug that cause an error when checking for the latest version after downloading a file ([5f391e8](https://github.com/hal-shu-sato/apm/commit/5f391e8c96a77f46a69219835a6cf25db0ad064d))
- fix a bug that prevented the uninstallation of optional files ([46861a5](https://github.com/hal-shu-sato/apm/commit/46861a52860fcefa5d9176b1474cca0c2226c8f0))
- fix installing core ([a212860](https://github.com/hal-shu-sato/apm/commit/a2128600914063ca56092c3a0e273b0068ebb317))
- fix the bug that the process stops when unzip fails ([3b73f1d](https://github.com/hal-shu-sato/apm/commit/3b73f1d941290f62678d71254f264f60675c95c2))

### [0.1.2](https://github.com/hal-shu-sato/apm/compare/v0.1.1...v0.1.2) (2021-06-21)

### Features

- add auto updating ([de14c86](https://github.com/hal-shu-sato/apm/commit/de14c86520fd0fb5e62b129355acf27733b2f00c)), closes [#6](https://github.com/hal-shu-sato/apm/issues/6)

### [0.1.1](https://github.com/hal-shu-sato/apm/compare/v0.1.0...v0.1.1) (2021-06-21)

## 0.1.0 (2021-06-21)

### Features

- add a feature to get stored core version ([e8c1d31](https://github.com/hal-shu-sato/apm/commit/e8c1d317c4229a02487414fef8a821174b02b093))
- add adding version options in select on loaded ([650bf99](https://github.com/hal-shu-sato/apm/commit/650bf990c36bb597aefdb94ef5ce39b9d30e99bc)), closes [#1](https://github.com/hal-shu-sato/apm/issues/1)
- Add displaying an error message when a successful installation fails ([a30bf28](https://github.com/hal-shu-sato/apm/commit/a30bf28b1e697137933053803a52dd4c678c9746)), closes [#1](https://github.com/hal-shu-sato/apm/issues/1)
- add installation feature for AviUtl & Exedit ([ff531f9](https://github.com/hal-shu-sato/apm/commit/ff531f9d7015f79fe14f038ea16cdfd9caff063d)), closes [#1](https://github.com/hal-shu-sato/apm/issues/1)
- add latest-version checking ([6946af5](https://github.com/hal-shu-sato/apm/commit/6946af5da718f50221cc6e576526b023e5df3e61)), closes [#1](https://github.com/hal-shu-sato/apm/issues/1)
- add main window & about window ([79712a5](https://github.com/hal-shu-sato/apm/commit/79712a52bd65bb6419277ad764d6ddf8e7ad7ae0))
- add selecting installation path & store it ([e636ae1](https://github.com/hal-shu-sato/apm/commit/e636ae19bf8f599e756683502286b33ba49673e1)), closes [#1](https://github.com/hal-shu-sato/apm/issues/1)
- add showing 'Not acquired' when a version file doesn't exist ([785229d](https://github.com/hal-shu-sato/apm/commit/785229d6f28dd3ce26d8e8a3f5bfe35e675a3f13)), closes [#1](https://github.com/hal-shu-sato/apm/issues/1)
- add showing an error dialog on not selecting installation path ([7c72548](https://github.com/hal-shu-sato/apm/commit/7c72548d771af200ff01430f6e1b3346e4d26a4e))
- add showing spinner when updating latest core version ([f1d3878](https://github.com/hal-shu-sato/apm/commit/f1d3878bdb345f61667ba8b8185d85e7a0111e38)), closes [#1](https://github.com/hal-shu-sato/apm/issues/1)
- add showing stored latest version on loading ([f74990e](https://github.com/hal-shu-sato/apm/commit/f74990e65feca26a9fa8c608edee23b91152a0e8)), closes [#1](https://github.com/hal-shu-sato/apm/issues/1)
- make a dialog selecting directory a modal window ([09b16a2](https://github.com/hal-shu-sato/apm/commit/09b16a265c74899215e29ab9418aa0e5a868f881))
- **index.html:** add tab to change pane ([23a852c](https://github.com/hal-shu-sato/apm/commit/23a852cbef6adbf4470aeb19a1290420218ffb8d))
- create initial files for electron ([88c6997](https://github.com/hal-shu-sato/apm/commit/88c699777b00f7358b6e8bc803c33dbac4ac87dd))

### Bug Fixes

- fix installing without specifying path or version ([a81886e](https://github.com/hal-shu-sato/apm/commit/a81886e02d95c8896a1d9bb51fd64dcfd2c3ed3a))
- fix not showing installed version on loading ([1643b1f](https://github.com/hal-shu-sato/apm/commit/1643b1f475a68cbe0fc79d40bf4fcabe1908f653))
- fix not updating installed version on installing ([f341878](https://github.com/hal-shu-sato/apm/commit/f341878d84b02c30ff3a5332bac84c260879a1ae))
