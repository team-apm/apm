import type { LedgerObject } from '../types/ledger';
import type { PackageDefinition } from '../types/packageState';
import type { SafeRelativePath } from './packageInfoValidation';
import { installedFileRegex } from './packageUtil';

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
        ...info.files.filter((f) => !f.isObsolete).map((f) => f.filename),
      );
    else possiblyUsed.push(...info.files.map((f) => f.filename));
  }

  const isUsed = containsAnyOf(used);
  const isPossiblyUsed = containsAnyOf(possiblyUsed);
  const unused = target.info.files
    .filter((file) => !file.isInstallOnly && !isUsed(file.filename))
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
