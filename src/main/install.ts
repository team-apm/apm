import path from 'node:path';
import { copy, existsSync } from 'fs-extra';
import {
  isRequired,
  keepsExisting,
  planInstall,
  type FileCopy,
} from '../shared/packageFiles';
import type { SafeRelativePath } from '../shared/packageInfoValidation';
import { resolveInside } from './apmPath';

export type Files = {
  filename: SafeRelativePath;
  isUninstallOnly?: boolean;
  isObsolete?: boolean;
  archivePath?: SafeRelativePath | null;
}[];

/**
 * Verifies that all the required files exist.
 * @param {string} installationPath - An installation path.
 * @param {object[]} files - An array of the files to be installed.
 * @returns {boolean} Whether all the required files exist.
 */
export function hasRequiredFiles(installationPath: string, files: Files) {
  return files
    .filter(isRequired)
    .every((file) => existsSync(path.join(installationPath, file.filename)));
}

/**
 * Throws unless all the required files exist.
 * @param {string} installationPath - An installation path.
 * @param {object[]} files - An array of the files to be installed.
 */
export function assertInstalled(installationPath: string, files: Files) {
  if (!hasRequiredFiles(installationPath, files))
    throw new Error('Could not verify that the files was installed.');
}

/**
 * Plans the installation from the current files, without changing them.
 * @param {string} unzippedPath - A path of the unzipped directory.
 * @param {string} installationPath - An installation path.
 * @param {object[]} files - An array of the files to be installed.
 * @returns {object} The files to remove and to copy.
 */
export const readInstallPlan = (
  unzippedPath: string,
  installationPath: string,
  files: Files,
) =>
  planInstall(files, {
    inArchive: (from) => existsSync(resolveInside(unzippedPath, from)),
    installed: (to) => existsSync(resolveInside(installationPath, to)),
  });

/**
 * Copies the files from the unzipped directory to the installation path.
 * @param {string} unzippedPath - A path of the unzipped directory.
 * @param {string} installationPath - An installation path.
 * @param {object[]} copies - The files to copy.
 */
export async function copyFiles(
  unzippedPath: string,
  installationPath: string,
  copies: FileCopy[],
): Promise<void> {
  // どちらのパスもリモート由来なので、任意のローカルファイルを読み出したり、
  // インストール先の外に書き込んだりしないことを、すべて確かめてから始める
  const resolved = copies.map(({ from, to }) => ({
    from: resolveInside(unzippedPath, from),
    to: resolveInside(installationPath, to),
  }));
  await Promise.all(resolved.map(({ from, to }) => copy(from, to)));
}

/**
 * Copies the whole unzipped directory of AviUtl or Exedit.
 * @param {string} unzippedPath - A path of the unzipped directory.
 * @param {string} installationPath - An installation path.
 * @param {object[]} files - An array of the files to be installed.
 */
export async function installProgram(
  unzippedPath: string,
  installationPath: string,
  files: Files,
): Promise<void> {
  // files にあるものだけをコピーしないのは、アーカイブには files に無い同梱物
  // (script/ や exe_files/ 等)もあり、それも置く必要があるため
  const protectedPaths = new Set(
    files
      .filter(keepsExisting)
      .map((file) => path.resolve(installationPath, file.filename)),
  );
  await copy(unzippedPath, installationPath, {
    filter: (_src, dest) =>
      !(protectedPaths.has(path.resolve(dest)) && existsSync(dest)),
  });
  assertInstalled(installationPath, files);
}
