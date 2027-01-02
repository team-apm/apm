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
 * Decides which files the uninstallation removes, and in which order.
 * @param {object} target - The package to uninstall.
 * @returns {SafeRelativePath[]} The files to remove, in order.
 */
export function filesToRemove(
  target: Pick<PackageDefinition, 'info'>,
): SafeRelativePath[] {
  const filenames = target.info.files
    .filter((file) => !file.isInstallOnly)
    .map((file) => file.filename);
  // 導入記録に無いパッケージは、プラグインとスクリプトのファイルがすべて無くなると
  // 未導入とみなされ、アンインストールできなくなる。途中で失敗してもやり直せるよう、
  // 最後に消す
  return [
    ...filenames.filter((name) => !isDetectable(name)),
    ...filenames.filter(isDetectable),
  ];
}
