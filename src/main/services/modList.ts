import * as os from 'node:os';
import type { List } from 'apm-schema';
import type { BrowserWindow } from 'electron';
import log from 'electron-log/main';
// eslint-disable-next-line no-restricted-imports -- 読んだ値はそのまま parseModList に通す
import { readJson } from 'fs-extra';
import { parseModList } from '../../shared/parse/modList';
import type Config from '../Config';
import { joinUrlOrPath } from '../joinUrlOrPath';
import { resolvePath } from '../resolvePath';
import { downloadFile } from './download';
import { existsTempFile } from './tempFile';

/**
 * Downloads list.json and updates the package data file URLs in the config.
 * 旧 src/lib/modList.ts の updateInfo(+ setPackagesDataUrl)と同一の挙動。
 * @param {BrowserWindow} win - A browser window used for the download session.
 * @param {Config} config - The config instance.
 * @returns {Promise<boolean>} Whether list.json was downloaded. If false, the previous one is in use.
 */
export async function updateInfo(
  win: BrowserWindow,
  config: Config,
): Promise<boolean> {
  // 初回起動では dataURL.main の設定(initSettings)より先に renderer の
  // クエリがここへ到達しうる。空のまま進めると 'list.json' がローカルパス
  // 扱いになり紛らわしい ENOENT で落ちるため、明示的に失敗させて
  // 呼び出し側(react-query)のリトライに任せる
  if (config.dataUrl.getMain() === '') {
    throw new Error('The main data URL is not set yet.');
  }
  let downloaded = true;
  const mainUrl = config.dataUrl.getMain();
  try {
    await downloadFile(win, joinUrlOrPath(mainUrl, 'list.json'));
  } catch (e) {
    // オフラインでも起動できるよう、取得済みの list.json で続ける
    log.error(e);
    downloaded = false;
  }
  // 取得の間に取得先が変わると、変更前の list.json があとから届き、変更後のものを
  // 上書きする
  if (config.dataUrl.getMain() !== mainUrl) return updateInfo(win, config);

  const modFile = existsTempFile('list.json');
  const info = parseModList(await readJson(modFile.path));
  const URLs = config.dataUrl
    .getExtra()
    .split(os.EOL)
    .filter((url) => url !== '');
  const packages = ([] as string[]).concat(
    info.packages.map((packagesFile) =>
      resolvePath(config.dataUrl.getMain(), packagesFile.path),
    ),
    URLs,
  );
  config.dataUrl.setPackages(packages);
  return downloaded;
}

/**
 * Returns an object parsed from list.json, downloading it if not cached.
 * 旧 src/lib/modList.ts の getInfo は読めなければ null を返したが、
 * 呼び出し側 8 箇所はいずれも即座にプロパティを参照していて null を
 * 扱っておらず、返しても呼び出し元で TypeError になるだけだった。
 * @param {BrowserWindow} win - A browser window used for the download session.
 * @param {Config} config - The config instance.
 * @returns {Promise<List>} An object parsed from list.json.
 */
export async function getInfo(
  win: BrowserWindow,
  config: Config,
): Promise<List> {
  if (!existsTempFile('list.json').exists) {
    await updateInfo(win, config);
  }
  const modFile = existsTempFile('list.json');
  if (!modFile.exists) throw new Error('list.json is not downloaded.');
  try {
    return parseModList(await readJson(modFile.path));
  } catch (e) {
    throw new Error('Failed to parse list.json.', { cause: e });
  }
}

/**
 * Returns a core data file URL.
 * @param {BrowserWindow} win - A browser window used for the download session.
 * @param {Config} config - The config instance.
 * @returns {Promise<string>} A core data file URL.
 */
export async function getCoreDataUrl(win: BrowserWindow, config: Config) {
  const info = await getInfo(win, config);
  return resolvePath(config.dataUrl.getMain(), info.core.path);
}

/**
 * Returns a convert data file URL.
 * 旧 src/lib/modList.ts の getConvertDataUrl と同一の挙動。
 * @param {BrowserWindow} win - A browser window used for the download session.
 * @param {Config} config - The config instance.
 * @returns {Promise<string>} A convert data file URL.
 */
export async function getConvertDataUrl(win: BrowserWindow, config: Config) {
  const info = await getInfo(win, config);
  return resolvePath(config.dataUrl.getMain(), info.convert.path);
}

/**
 * Returns scripts data file URLs.
 * 旧 src/lib/modList.ts の getScriptsDataUrl と同一の挙動。
 * @param {BrowserWindow} win - A browser window used for the download session.
 * @param {Config} config - The config instance.
 * @returns {Promise<string[]>} Scripts data file URLs.
 */
export async function getScriptsDataUrl(win: BrowserWindow, config: Config) {
  const info = await getInfo(win, config);
  return info.scripts.map((script) =>
    resolvePath(config.dataUrl.getMain(), script.path),
  );
}
