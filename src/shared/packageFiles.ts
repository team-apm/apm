import type { PackageDefinition } from '../types/packageState';
import type { SafeRelativePath } from './packageInfoValidation';

/** Names of the files that tell whether a package is installed. */
export const installedFileRegex =
  /^(?!exedit).*\.(auf|aui|auo|auc|aul|anm|obj|cam|tra|scn|lua)$/;

/** The marks in the package data that decide how a file is handled. */
type FileMarks = {
  isInstallOnly?: boolean;
  isUninstallOnly?: boolean;
  isObsolete?: boolean;
};

// 印の名前は動作と合っていない。公開データの形は変えられないので、印を読むのは
// この 4 つだけにして、ほかの場所では動作を表す名前を使う

/**
 * Returns whether several packages place the file. Uninstalling keeps it, and
 * its existence does not tell which package is installed.
 * @param {FileMarks} file - A file of a package.
 * @returns {boolean} Whether the file is shared.
 */
export const isShared = (file: FileMarks): boolean => !!file.isInstallOnly;

/**
 * Returns whether installing keeps the file if it already exists. The archive
 * may lack it.
 * @param {FileMarks} file - A file of a package.
 * @returns {boolean} Whether the existing file is kept.
 */
export const keepsExisting = (file: FileMarks): boolean =>
  !!file.isUninstallOnly;

/**
 * Returns whether the latest version no longer has the file. Installing from
 * an archive removes it, but running an installer does not.
 * @param {FileMarks} file - A file of a package.
 * @returns {boolean} Whether the file is obsolete.
 */
export const isObsolete = (file: FileMarks): boolean => !!file.isObsolete;

/**
 * Returns whether the package is incomplete without the file.
 * @param {FileMarks} file - A file of a package.
 * @returns {boolean} Whether the file must exist after installing.
 */
export const isRequired = (file: FileMarks): boolean =>
  !keepsExisting(file) && !isObsolete(file);

/**
 * Returns whether the file tells that its package is installed.
 * @param {string} filename - A file, relative to the installation path.
 * @returns {boolean} Whether the file is looked for when detecting packages.
 */
function isDetectable(filename: string): boolean {
  const trimmed = filename.replace(/\/+$/, '');
  const slash = trimmed.lastIndexOf('/');
  return (
    installedFileRegex.test(trimmed.slice(slash + 1)) &&
    /^(\.?|plugins|script(\/[^/]+)?)$/.test(
      trimmed.slice(0, Math.max(slash, 0)),
    )
  );
}

/**
 * Decides which files the uninstallation removes, and in which order.
 * @param {object} target - The package to uninstall.
 * @param {object[]} others - The other packages recorded in the ledger.
 * @returns {SafeRelativePath[]} The files to remove, in order.
 */
export function filesToRemove(
  target: Pick<PackageDefinition, 'info'>,
  others: Pick<PackageDefinition, 'info'>[],
): SafeRelativePath[] {
  // ほかのパッケージのフォルダの中にあるかは見ない。exe_files のように複数の
  // パッケージが共同で置くフォルダがあり、その中の専用のファイルまで残るため
  const usedByOthers = new Set(
    others.flatMap((other) =>
      other.info.files
        .filter((file) => !isObsolete(file))
        .map((file) => file.filename),
    ),
  );
  const filenames = target.info.files
    .filter((file) => !isShared(file) && !usedByOthers.has(file.filename))
    .map((file) => file.filename);
  // 導入記録に無いパッケージは、プラグインとスクリプトのファイルがすべて無くなると
  // 未導入とみなされ、アンインストールできなくなる。途中で失敗してもやり直せるよう、
  // 最後に消す
  return [
    ...filenames.filter((name) => !isDetectable(name)),
    ...filenames.filter(isDetectable),
  ];
}
