import { app, BrowserWindow, dialog, MessageBoxOptions } from 'electron';
import debug from 'electron-debug';
import log from 'electron-log/main';
import path from 'node:path';
import 'source-map-support/register';
import { getConfig, moveBrokenConfigAside } from './Config';
import { registerIpcHandlers } from './ipcHandlers';
import { ensureAutoUpdateDefault } from './services/appUpdate';
import { removeStalePartFiles } from './services/download';
import { handleSquirrelEvent } from './squirrel';
import { launch } from './windows';

// preload: true(既定)のセッション preload 注入は使わない。注入パスの解決が
// forge の asset relocator に書き換えられ、dev ビルドでは相対パスに壊れて
// Electron 39 の registerPreloadScript が絶対パス検証の警告を出すため。
// 代わりに electron-log 公式のバンドラ向けパターンで、各 preload バンドルが
// 'electron-log/preload' を import して __electronLog を生やす
log.initialize({ preload: false });

log.errorHandler.startCatching({
  showDialog: false,
  // showMessageBoxSync は main のイベントループごと止めるため使わない。
  // ヘッドレス環境(CI の E2E 等)では誰も応答できず quit にも到達しない
  // ハードハングになる(#2401)。electron-log は onError の戻り値(Promise)を
  // 待たずにログを書くので、ダイアログ応答後の quit でもログは失われない
  onError: async () => {
    const options = {
      title: 'エラー',
      message: `予期しないエラーが発生したため、AviUtl Package Managerを終了します。\nログファイル: ${
        log.transports.file.getFile().path
      }`,
      type: 'error',
    } satisfies MessageBoxOptions;
    if (app.isReady()) {
      await dialog.showMessageBox(options);
    } else {
      dialog.showErrorBox(options.title, options.message);
    }

    app.quit();
  },
});

const isSquirrelEvent = handleSquirrelEvent(app.getPath('appData'));
if (isSquirrelEvent) app.quit();
log.debug(process.versions);

const isDevEnv = process.env.NODE_ENV === 'development';
// Chromium は --user-data-dir を userData に反映しないため自前で解釈する
// (VS Code 等と同じ方式)。E2E が実プロファイルから隔離して起動するために使う
const userDataDir = app.commandLine.getSwitchValue('user-data-dir');
if (userDataDir) {
  app.setPath('userData', path.resolve(userDataDir));
} else if (isDevEnv) {
  app.setPath('userData', app.getPath('userData') + '_Dev');
}
debug({ showDevTools: false }); // Press F12 to open DevTools

// 多重起動ガード。同一プロファイルの 2 プロセスが同じインストール先を操作すると
// apm.json / config.json の read-modify-write がプロセス間で競合し後勝ちで
// 消失するため(#2379 #A3 の派生)、2 個目は起動せず既存窓へフォーカスを渡す。
// ロックは userData 単位なので、setPath('userData') より後で取得すること
// (--user-data-dir 隔離の E2E や _Dev プロファイルの開発起動と干渉させない)。
// ロック失敗時に即 return せず後続のトップレベル初期化を素通しするのは
// すぐ上の handleSquirrelEvent と同じ流儀 — ready のあとの処理(窓生成など)は
// whenReady の先頭で止める
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
}

registerIpcHandlers();

const allowedHosts: string[] = [];

app.on(
  'certificate-error',
  async (event, webContents, url, error, certificate, callback) => {
    if (error === 'net::ERR_SSL_OBSOLETE_VERSION') {
      event.preventDefault();
      const host = new URL(url).hostname;
      if (allowedHosts.includes(host)) {
        callback(true);
      } else {
        const options: MessageBoxOptions = {
          title: '安全ではない接続',
          message: `このサイトでは古いセキュリティ設定を使用しています。このサイトに情報を送信すると流出する恐れがあります。`,
          detail: error,
          type: 'warning',
          buttons: ['戻る', `${host}にアクセスする（安全ではありません）`],
          cancelId: 0,
        };
        // フォーカス窓が無いときは窓なしのオーバーロードへ回す
        const win = BrowserWindow.getFocusedWindow();
        const response = await (win
          ? dialog.showMessageBox(win, options)
          : dialog.showMessageBox(options));
        if (response.response === 1) {
          allowedHosts.push(host);
          callback(true);
        } else {
          callback(false);
        }
      }
    }
  },
);

void app.whenReady().then(async () => {
  // Windows と Linux では、app.quit() を呼んだあとでも ready になる
  if (isSquirrelEvent || !hasSingleInstanceLock) return;

  void removeStalePartFiles(Date.now()).catch(log.error);

  const brokenConfigPath = moveBrokenConfigAside(app.getPath('userData'));
  if (brokenConfigPath) {
    log.error(`Invalid config.json was moved to ${brokenConfigPath}.`);
    await dialog.showMessageBox({
      title: '設定ファイルの破損',
      message:
        '設定ファイルが壊れていて読み込めないため、初期設定で起動します。',
      detail: `壊れたファイルは次の場所に残してあります。\n${brokenConfigPath}\n\nインストール先、データ取得先、apmの自動更新などの設定を変更していた場合は、もう一度設定してください。`,
      type: 'warning',
    });
  }

  const config = getConfig();
  ensureAutoUpdateDefault(config);
  await launch(config);

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) await launch(config);
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
