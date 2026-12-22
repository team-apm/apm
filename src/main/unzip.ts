import { path7za } from '7zip-bin';
import { path7z } from '7zip-bin-full';
import { mkdir, readdir, remove, rename } from 'fs-extra';
import { extractFull } from 'node-7z';
import { chmodSync } from 'node:fs';
import path from 'node:path';
import type { SafeRelativePath } from '../shared/packageInfoValidation';
import { resolveInside } from './apmPath';

const isDevEnv = process.env.NODE_ENV === 'development';

const ARCHIVE_EXTENSIONS = new Set(['.zip', '.lzh', '.7z', '.rar']);

/**
 * Returns whether the file is an archive that unzip() can extract.
 * @param {string} filePath - A file path or URL.
 * @returns {boolean} True if the extension is an archive one.
 */
export function isArchive(filePath: string) {
  return ARCHIVE_EXTENSIONS.has(path.extname(filePath));
}

let pathTo7zip = process.platform === 'win32' ? path7z : path7za;

// https://github.com/puppeteer/puppeteer/issues/2134#issuecomment-408221446
if (!isDevEnv) {
  pathTo7zip = pathTo7zip.replace('app.asar', 'app.asar.unpacked');
}

// 7za の実行ビットが落ちていて spawn が EACCES になることがある
// (macOS / Linux のみ)。パッケージ版で asar からコピーされるときだけでなく、
// yarn がキャッシュから node_modules へ展開する時点で落ちている例もあるため、
// dev でも起こりうる。spawn 前に付与する
if (process.platform !== 'win32') {
  try {
    chmodSync(pathTo7zip, 0o755);
  } catch {
    // 失敗しても spawn 時に EACCES / ENOENT として顕在化するため何もしない
  }
}

/**
 * Removes symlinks under the extracted folder.
 * アーカイブ由来の symlink が残ると、後続のコピーや探索が展開ディレクトリの
 * 外を参照し得る。同梱の 7za は現状 symlink を復元しないが、バイナリ更新や
 * アーカイブ形式で挙動が変わっても効くよう、展開後の一掃として防御する。
 * @param {string} dir - The folder to scan recursively.
 */
export async function removeSymlinks(dir: string) {
  for (const dirent of await readdir(dir, { withFileTypes: true })) {
    const entryPath = path.join(dir, dirent.name);
    if (dirent.isSymbolicLink()) {
      await remove(entryPath);
    } else if (dirent.isDirectory()) {
      await removeSymlinks(entryPath);
    }
  }
}

/**
 * Unzips zip archive.
 * @param {string} zipPath - A path to zip archive.
 * @param {string} [folderName] - Name of the extracted folder. Defaults to `tmp_` + the archive name.
 * @returns {Promise<string>} A path to unzipped directory.
 */
async function unzip(zipPath: string, folderName?: string) {
  const getTargetPath = () => {
    // folderName はパッケージ ID(リモートのパッケージデータ由来)が渡ってくる。
    // path.resolve は '..' を素通しするので、基点を明示して resolveInside に
    // 通す。openPackageFolder が同じ ID に対して既に isParent で守っており、
    // 展開先だけがこの関門を通っていなかった
    const base = path.resolve(
      path.dirname(zipPath),
      path.resolve(path.dirname(zipPath), '../../').endsWith('Data')
        ? '../'
        : '',
    );
    return resolveInside(
      base,
      folderName ?? 'tmp_' + path.basename(zipPath, path.extname(zipPath)),
    );
  };
  const targetPath = getTargetPath();
  // 展開前に消す。overwrite: 'a' はアーカイブに在るものを上書きするだけで、
  // 前回の展開物のうち新しいアーカイブに無いファイルは残る。targetPath は
  // 同じパッケージ・同じアーカイブ名で再利用されるため、残骸が install() の
  // ディレクトリコピー(isDirectory / isProgram)を通って新しいインストールに
  // 混入する。resolveInside を通した後なので、消す対象は必ず基点の内側にある
  await remove(targetPath);
  const zipStream = extractFull(zipPath, targetPath, {
    $bin: pathTo7zip,
    overwrite: 'a',
    ...(['.7z', '.rar'].includes(path.extname(zipPath))
      ? {}
      : {
          method: ['cp=932'],
        }),
    // AviUtl script is encoded in Shift_JIS, so we need to specify the code page as Shift_JIS(932) when unzipping.
    // But you must not specify when unzipping .7z or .rar, because 7-Zip rejects it as an unknown property.

    // 既定のままだと、Windows の 7z.exe は symlink を作ろうとし、作れないとエラーを
    // 出して展開全体が失敗する。symlink は removeSymlinks で消すので、はじめから作らせない
    $raw: ['-snl-'],
  });
  return new Promise<string>((resolve, reject) => {
    zipStream.once('end', () => {
      removeSymlinks(targetPath).then(() => resolve(targetPath), reject);
    });
    zipStream.once('error', (err: Error) => {
      reject(
        new Error(`Failed to unzip ${zipPath}: ${err.message}`, { cause: err }),
      );
    });
  });
}

/**
 * Extracts the archive, or moves a non-archive file into its own folder, and
 * returns the folder to install from.
 * @param {string} archivePath - The downloaded file.
 * @param {SafeRelativePath} [folderName] - The folder name. Defaults to `tmp_` + the archive name without its extension (extracted) or `tmp_` + the file name (moved).
 * @returns {Promise<string>} The folder that contains the files.
 */
export async function unzipOrMove(
  archivePath: string,
  folderName?: SafeRelativePath,
) {
  if (isArchive(archivePath)) return await unzip(archivePath, folderName);
  // folderName は外部由来なので resolveInside を通す
  const newFolder = resolveInside(
    path.dirname(archivePath),
    folderName ?? 'tmp_' + path.basename(archivePath),
  );
  await mkdir(newFolder, { recursive: true });
  await rename(archivePath, path.join(newFolder, path.basename(archivePath)));
  return newFolder;
}

export default unzip;
