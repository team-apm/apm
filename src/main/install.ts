import path from 'node:path';
import { copy, existsSync } from 'fs-extra';
import type { SafeRelativePath } from '../shared/packageInfoValidation';
import { resolveInside } from './apmPath';
import { safeRemove } from './safeRemove';

export type Files = {
  filename: SafeRelativePath;
  isUninstallOnly?: boolean;
  isObsolete?: boolean;
  archivePath?: SafeRelativePath | null;
}[];

/**
 * Verifys files by count.
 * @param {string} installationPath - An installation path.
 * @param {object[]} files - An array of the files to be installed.
 * @returns {boolean} Whether all files exist.
 */
export function verifyFilesByCount(installationPath: string, files: Files) {
  let filesCount = 0;
  let existCount = 0;
  for (const file of files) {
    if (!file.isUninstallOnly && !file.isObsolete) {
      filesCount++;
      if (existsSync(path.join(installationPath, file.filename))) {
        existCount++;
      }
    }
  }
  return filesCount === existCount;
}

/**
 * Install some package.
 * 配置を確かめられなければ throw する。エラーは発生元の例外をそのまま投げる
 * (ログは呼び出し側の責務)。
 * @param {string} unzippedPath - A path of the unzipped directory.
 * @param {string} installationPath - An installation path.
 * @param {object[]} files - An array of the files to be installed.
 * @param {boolean} isProgram - Whether it is a program.
 */
export async function install(
  unzippedPath: string,
  installationPath: string,
  files: Files,
  isProgram = false,
): Promise<void> {
  if (isProgram) {
    // isUninstallOnly は apm-schema で "Overwriting prohibited"(設定ファイル等)
    // と定義されているが、この分岐は files を見ずに展開結果を丸ごとコピーする
    // ため守られていなかった。fs-extra の copy は既定で上書きするので、
    // ユーザーが編集した設定が本体の更新のたびに初期化される。
    // ファイル単位のコピーに作り替えないのは、プログラムのアーカイブには
    // files に列挙されていない同梱物(script/ や exe_files/ 等)があり、
    // 丸ごとコピーであることが配置の前提になっているため
    const protectedPaths = new Set(
      files
        .filter((file) => file.isUninstallOnly)
        .map((file) => path.resolve(installationPath, file.filename)),
    );
    await copy(unzippedPath, installationPath, {
      filter: (_src, dest) =>
        !(protectedPaths.has(path.resolve(dest)) && existsSync(dest)),
    });
  } else {
    // Delete obsolete files
    for (const file of files) {
      if (
        file.isObsolete &&
        existsSync(path.join(installationPath, file.filename))
      ) {
        await safeRemove(
          path.join(installationPath, file.filename),
          installationPath,
        );
      }
    }

    // Copying files (main body of the installation)
    const filesToCopy = [];
    const filesToInstall = files.filter((file) => !file.isObsolete);
    for (const file of filesToInstall) {
      const filePath = [
        // archivePath もリモート由来。展開ディレクトリの外(任意のローカル
        // ファイル)をコピー元にされないよう、書き込み先と同じ関門を通す
        file.archivePath
          ? resolveInside(
              unzippedPath,
              file.archivePath,
              path.basename(file.filename),
            )
          : path.join(unzippedPath, path.basename(file.filename)),
        // filename はリモート由来。削除側(safeRemove)と同じくインストール先の
        // 外を指していないか確かめてから書き込む
        resolveInside(installationPath, file.filename),
      ];
      if (file.isUninstallOnly) {
        if (existsSync(filePath[0]) && !existsSync(filePath[1]))
          filesToCopy.push(filePath);
      } else filesToCopy.push(filePath);
    }

    await Promise.all(
      filesToCopy.map((filePath) => copy(filePath[0], filePath[1])),
    );
  }

  if (!verifyFilesByCount(installationPath, files)) {
    throw new Error('Could not verify that the files was installed.');
  }
}
