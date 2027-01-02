import type { LedgerObject } from '../types/ledger';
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
 * Returns the same string for names that Windows treats as the same file.
 * @param {string} filename - A file, relative to the installation path.
 * @returns {string} The string to compare.
 */
const pathKey = (filename: string): string =>
  filename
    .split(/[/\\]/)
    .filter((segment) => segment !== '' && segment !== '.')
    .join('/')
    .toLowerCase();

/**
 * Returns a function that tells whether removing a file also removes any of the
 * used files.
 * @param {string[]} used - The files to keep.
 * @returns {(filename: string) => boolean} The function.
 */
function containsAnyOf(used: string[]): (filename: string) => boolean {
  const keys = used.map(pathKey);
  // 逆に、使われているフォルダの中にあるかは見ない。exe_files のように複数の
  // パッケージが共同で置くフォルダがあり、その中の専用のファイルまで残るため
  return (filename) => {
    const key = pathKey(filename);
    return keys.some((used) => used === key || used.startsWith(`${key}/`));
  };
}

type Package = Pick<PackageDefinition, 'id' | 'info'>;

/**
 * Decides which files the uninstallation removes, and in which order. Files
 * that other recorded packages use are kept.
 * @param {object} target - The package to uninstall.
 * @param {object[]} packages - The packages in the package data.
 * @param {object} recorded - The packages recorded in the ledger.
 * @returns {object} The files to remove in order, and those kept although it is unknown whether the installed versions use them.
 */
export function planUninstall(
  target: Package,
  packages: Package[],
  recorded: LedgerObject['packages'],
): { remove: SafeRelativePath[]; possiblyUnused: SafeRelativePath[] } {
  const used: string[] = [];
  const possiblyUsed: string[] = [];
  for (const [id, { version }] of Object.entries(recorded)) {
    if (id === target.id) continue;
    // 同じ ID の定義が複数あるときは、インストールと同じく先頭の定義を使う
    const info = packages.find((p) => p.id === id)?.info;
    if (!info) continue;
    // パッケージデータにあるのは最新のバージョンのファイルだけなので、古い
    // バージョンが使うファイルは分からない
    if (info.isContinuous || version === info.latestVersion)
      used.push(
        ...info.files.filter((f) => !isObsolete(f)).map((f) => f.filename),
      );
    else possiblyUsed.push(...info.files.map((f) => f.filename));
  }

  const isUsed = containsAnyOf(used);
  const isPossiblyUsed = containsAnyOf(possiblyUsed);
  const unused = target.info.files
    .filter((file) => !isShared(file) && !isUsed(file.filename))
    .map((file) => file.filename);
  const remove = unused.filter((name) => !isPossiblyUsed(name));
  return {
    // 導入記録に無いパッケージは、プラグインとスクリプトのファイルがすべて無くなると
    // 未導入とみなされ、アンインストールできなくなる。途中で失敗してもやり直せるよう、
    // 最後に消す
    remove: [
      ...remove.filter((name) => !isDetectable(name)),
      ...remove.filter(isDetectable),
    ],
    possiblyUnused: unused.filter(isPossiblyUsed),
  };
}

type InstallFile = FileMarks & {
  filename: SafeRelativePath;
  archivePath?: SafeRelativePath | null;
};

/** A file to copy from the archive to the installation path. */
export type FileCopy = { from: string; to: SafeRelativePath };

/**
 * Decides which files the installation removes, and which it copies then.
 * @param {object[]} files - The files of the package.
 * @param {object} exists - Tells whether a file exists before the installation.
 * @param {(from: string) => boolean} exists.inArchive - Looks in the archive.
 * @param {(to: string) => boolean} exists.installed - Looks in the installation path.
 * @returns {object} The files to remove and to copy.
 */
export function planInstall(
  files: InstallFile[],
  exists: {
    inArchive: (from: string) => boolean;
    installed: (to: string) => boolean;
  },
): { remove: SafeRelativePath[]; copy: FileCopy[] } {
  const remove = files.filter(isObsolete).map((file) => file.filename);
  const removed = remove.map(pathKey);
  // 先に消すフォルダの中にあるファイルは、置くときにはもう無い
  const remains = (filename: string) => {
    const key = pathKey(filename);
    return (
      exists.installed(filename) &&
      !removed.some((r) => key === r || key.startsWith(`${r}/`))
    );
  };
  const copy = files
    .filter((file) => !isObsolete(file))
    .map((file) => {
      const name = file.filename
        .split(/[/\\]/)
        .filter((s) => s !== '')
        .pop()!;
      return {
        file,
        from: file.archivePath ? `${file.archivePath}/${name}` : name,
        to: file.filename,
      };
    })
    .filter(
      ({ file, from, to }) =>
        !keepsExisting(file) || (exists.inArchive(from) && !remains(to)),
    )
    .map(({ from, to }) => ({ from, to }));
  return { remove, copy };
}
