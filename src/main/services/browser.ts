import { app, BrowserWindow, type DownloadItem, type Event } from 'electron';
import path from 'node:path';
import { resolveInside } from '../apmPath';
import { isArchive } from '../unzip';
import { STALL_TIMEOUT_MS } from './download';

const icon =
  process.platform === 'linux'
    ? path.join(__dirname, '../icon/apm1024.png')
    : undefined;

/**
 * ブラウザ窓での取得結果。
 * completed = ダウンロードが完了した / closed = 取得せず窓を閉じた
 * failed = ダウンロードが始まったが完了しなかった(中断・キャンセル・停滞)
 */
export type OpenBrowserResult =
  | { status: 'completed'; savePath: string; history: string[] }
  | { status: 'closed' }
  | { status: 'failed' };

/**
 * Opens a modal browser window and waits for the user to download a file.
 * @param {BrowserWindow} parent - The parent (main) window.
 * @param {string} url - The URL to open.
 * @param {'core' | 'package'} type - The subdirectory in the data folder to save the file.
 * @returns {Promise<OpenBrowserResult>} The download result.
 */
export function openBrowser(
  parent: BrowserWindow,
  url: string,
  type: 'core' | 'package',
): Promise<OpenBrowserResult> {
  const browserWindow = new BrowserWindow({
    width: 800,
    height: 600,
    minWidth: 240,
    minHeight: 320,
    // 任意の外部サイトを表示する窓なので、main 窓の既定セッション
    // (Cookie・ストレージ)を共有させない。persist: を付けないのは、
    // 閲覧状態をアプリ終了後まで持ち越す理由が無いため
    webPreferences: { sandbox: true, partition: 'browser' },
    parent,
    modal: true,
    icon: icon,
  });

  const ses = browserWindow.webContents.session;
  // ダウンロードに権限(通知・カメラ等)は不要なので一律拒否する
  ses.setPermissionRequestHandler((_webContents, _permission, callback) =>
    callback(false),
  );
  // 新窓は作らせない。ポップアップで DL ページを開くサイトのために
  // http(s) は同じ窓内で開く
  browserWindow.webContents.setWindowOpenHandler(({ url: popupUrl }) => {
    if (/^https?:\/\//.test(popupUrl))
      void browserWindow.webContents.loadURL(popupUrl);
    return { action: 'deny' };
  });

  parent.once('closed', () => {
    if (!browserWindow.isDestroyed()) {
      browserWindow.destroy();
    }
  });

  void browserWindow.loadURL(url);

  return new Promise((resolve) => {
    const history: string[] = [];

    browserWindow.webContents.on('did-navigate', (e, url) => {
      history.push(url);
    });

    const onWillDownload = (event: Event, item: DownloadItem) => {
      if (!browserWindow.isDestroyed()) browserWindow.hide();

      // getFilename() はサイト側が決める名前なので、パス区切りを含んでも
      // データフォルダの外へ出ないよう basename + resolveInside を通す
      const filename = path.basename(item.getFilename());
      const dir = path.join(app.getPath('userData'), 'Data');
      const subDirs = isArchive(filename) ? [type, 'archive'] : [type];
      item.setSavePath(resolveInside(dir, ...subDirs, filename));

      let cancelTimer: ReturnType<typeof setTimeout> | undefined;
      const cancelAfter = (ms: number) => {
        clearTimeout(cancelTimer);
        cancelTimer = setTimeout(() => item.cancel(), ms);
      };
      cancelAfter(STALL_TIMEOUT_MS);
      let receivedBytes = item.getReceivedBytes();
      item.on('updated', (_event, state) => {
        if (state === 'interrupted') {
          // ここで item.cancel() を直接呼ばない。更新の通知中に同じダウンロードを
          // 操作することを Chromium が禁じている
          cancelAfter(0);
          return;
        }
        // 増えたときに限ると、Chromium が先頭から受信しなおして進んでいる
        // ダウンロードまで中断する
        if (item.getReceivedBytes() === receivedBytes) return;
        receivedBytes = item.getReceivedBytes();
        cancelAfter(STALL_TIMEOUT_MS);
      });

      item.once('done', (_event, state) => {
        clearTimeout(cancelTimer);
        history.push(...item.getURLChain(), item.getFilename());
        // Electron は中間ファイルを使わず savePath へ直接書くので、中断すると
        // 書きかけ(あるいは前回の取得で残った古いファイル)が savePath に
        // 残る。state を見ずに resolve すると、それを「取得成功」として
        // 呼び出し側へ渡してしまう。
        resolve(
          state === 'completed'
            ? { status: 'completed', savePath: item.getSavePath(), history }
            : { status: 'failed' },
        );
        if (!browserWindow.isDestroyed()) browserWindow.close();
      });
    };
    ses.once('will-download', onWillDownload);

    browserWindow.once('closed', () => {
      // partition は openBrowser 呼び出し間で共有される。DL せずに閉じた
      // とき once リスナーが残留して次回の DL を横取りしないよう外す
      ses.removeListener('will-download', onWillDownload);
      resolve({ status: 'closed' });
    });
  });
}
