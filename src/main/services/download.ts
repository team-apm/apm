import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { app, BrowserWindow, type DownloadItem } from 'electron';
import { CancelError, download } from 'electron-dl';
import log from 'electron-log/main';
import fs, { mkdir, pathExists, readdir, remove, rename, stat } from 'fs-extra';
import { isParent } from '../apmPath';
import { getHash } from '../getHash';
import { isArchive } from '../unzip';

// 受信がこの時間進まなかったらダウンロードを停滞と見なして中断する(#2399)
export const STALL_TIMEOUT_MS = 30_000;

/**
 * Downloads a URL, cancelling the download if no bytes arrive for a while.
 * @param {BrowserWindow} win - The window that receives the download progress.
 * @param {string} url - The URL to download.
 * @param {object} opt - Options passed through to electron-dl.
 * @param {boolean} opt.overwrite - Whether to overwrite an existing file.
 * @param {string} opt.directory - The directory to save the file in.
 * @param {string} opt.filename - Name of the saved file.
 * @returns {Promise<void>} Resolves when the download completes.
 */
async function downloadWithStallGuard(
  win: BrowserWindow,
  url: string,
  opt: { overwrite: boolean; directory: string; filename: string },
) {
  // 「開始から N 秒」の全体タイムアウトにはしない。遅い回線で大きなアーカイブを
  // 落とすケースを打ち切ってしまうため、進んでいる限り待ち続け、止まったら切る。
  // なお DownloadItem は onStarted(サーバー応答後)でしか取得できないため、
  // 応答ヘッダが一度も届かないタイプの停滞はここでは中断できない
  let item: DownloadItem | undefined;
  let stalled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let receivedBytes = -1;
  const resetTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      stalled = true;
      item?.cancel();
    }, STALL_TIMEOUT_MS);
  };
  try {
    await download(win, url, {
      ...opt,
      onStarted: (i) => {
        item = i;
        resetTimer();
      },
      onProgress: (progress) => {
        if (progress.transferredBytes > receivedBytes) {
          receivedBytes = progress.transferredBytes;
          resetTimer();
        }
      },
    });
  } catch (e) {
    // 停滞起因の CancelError は、ログから原因が分かり、呼び出し側が code で
    // ほかの失敗と見分けられるエラーに変換する
    if (stalled && e instanceof CancelError) {
      throw Object.assign(
        new Error(`Download stalled for ${STALL_TIMEOUT_MS}ms: ${url}`, {
          cause: e,
        }),
        { code: 'ETIMEDOUT' },
      );
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

const lastRenameByDest = new Map<string, Promise<void>>();

const RENAME_RETRY_MS = 50;
const RENAME_ATTEMPTS = 20;

// 7-Zip は展開を終えるまで閉じないので、待ち続けない。
// 置き換え先が無いときは graceful-fs が最大 60 秒試し直しているので、重ねて試さない
/**
 * Renames a file, retrying while Windows refuses because another process has the destination open.
 * @param {string} from - The file to rename.
 * @param {string} to - The destination it replaces.
 * @returns {Promise<void>} Resolves when the rename succeeds.
 */
async function renameRetryingWhileInUse(from: string, to: string) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(from, to);
    } catch (e) {
      if (
        (e as NodeJS.ErrnoException).code !== 'EPERM' ||
        attempt === RENAME_ATTEMPTS ||
        !fs.existsSync(to)
      ) {
        throw e;
      }
      await new Promise((r) => setTimeout(r, RENAME_RETRY_MS));
    }
  }
}

/**
 * Downloads a file (or copies a local file) into the data folder.
 * @param {BrowserWindow} win - The window that receives the download progress.
 * @param {string} url - The URL (or a local file path) to download.
 * @param {object} [options] - Options.
 * @param {boolean} [options.loadCache] - Whether to return the cached file if it exists.
 * @param {string} [options.subDir] - The subdirectory in the data folder to save the file.
 * @param {string} [options.keyText] - A text whose hash is prepended to the file name.
 * @returns {Promise<string>} The path of the downloaded file.
 */
export async function downloadFile(
  win: BrowserWindow,
  url: string,
  {
    loadCache = false,
    subDir = '',
    keyText,
  }: { loadCache?: boolean; subDir?: string; keyText?: string } = {},
): Promise<string> {
  const dataDir = path.join(app.getPath('userData'), 'Data/');
  const opt = {
    overwrite: true,
    directory: path.join(dataDir, subDir, isArchive(url) ? 'archive' : ''),
    filename: (keyText ? getHash(keyText) + '_' : '') + path.basename(url),
  };
  const retFilePath = path.join(opt.directory, opt.filename);
  // subDir 経由でデータフォルダ外に書き込ませない
  if (!isParent(dataDir, retFilePath)) {
    throw new Error(`Refused to download outside the data folder: ${subDir}`);
  }
  // 現状ファイル名を decode する箇所は無いが、将来どこかで decode されると
  // パス区切りに化ける値(%2f・%5c)は入口で拒否しておく
  if (/%2f|%5c/i.test(opt.filename)) {
    throw new Error(
      `Refused an encoded path separator in the file name: ${url}`,
    );
  }
  if (loadCache && fs.existsSync(retFilePath)) return retFilePath;

  if (url.startsWith('http')) {
    // 同じ保存先を並行して落としたときの Chromium の挙動に頼らないよう、
    // 呼び出しごとに別の名前で落としてから置き換える
    const partName = `${opt.filename}.${randomUUID()}.part`;
    try {
      await downloadWithStallGuard(win, url, { ...opt, filename: partName });
      // Windows では同じ置き換え先への rename が重なると EPERM になり、graceful-fs も
      // 置き換え先が既にあると再試行しない
      const renamed = (
        lastRenameByDest.get(retFilePath) ?? Promise.resolve()
      ).then(() =>
        renameRetryingWhileInUse(
          path.join(opt.directory, partName),
          retFilePath,
        ),
      );
      lastRenameByDest.set(
        retFilePath,
        renamed.catch(() => {}),
      );
      await renamed;
    } catch (e) {
      await remove(path.join(opt.directory, partName)).catch(log.error);
      throw e;
    }
  } else {
    await mkdir(path.dirname(retFilePath), { recursive: true });
    fs.copyFileSync(url, retFilePath);
  }
  return retFilePath;
}

// downloadFile が付ける `.<UUID>.part` だけを対象にし、利用者が置いた .part は消さない
const PART_FILE =
  /\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.part$/;

/**
 * Removes partial downloads left in the data folder by an earlier run.
 * @param {number} startedAt - Epoch ms of this run's start. Newer files are kept.
 * @returns {Promise<void>} Resolves when the scan finishes.
 */
export async function removeStalePartFiles(startedAt: number): Promise<void> {
  const dataDir = path.join(app.getPath('userData'), 'Data');
  if (!(await pathExists(dataDir))) return;
  const entries = await readdir(dataDir, {
    recursive: true,
    withFileTypes: true,
  });
  for (const entry of entries) {
    if (!entry.isFile() || !PART_FILE.test(entry.name)) continue;
    const file = path.join(entry.parentPath, entry.name);
    // 起動と並行して始まったダウンロードの書きかけまで消さないよう、更新時刻で分ける
    await stat(file)
      .then(({ mtimeMs }) => {
        if (mtimeMs < startedAt) return remove(file);
      })
      .catch(log.error);
  }
}
