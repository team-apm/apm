import path from 'node:path';
import type { Packages } from 'apm-schema';
import { dialog } from 'electron';
// eslint-disable-next-line no-restricted-imports -- ローカルリポジトリの packages.json は apm が書いたもので、パーサを通さない
import { existsSync, readJson, rm } from 'fs-extra';
import { convertV1PackageIds } from '../../shared/packageId';
import { PackageState } from '../../types/packageState';
import type { Installation } from '../installation';
import { writeJsonAtomic } from '../writeJsonAtomic';
import { getIdDict, installedFileRegex } from './packageList';
import type { ServiceContext } from './serviceContext';
import { listFiles, trashFiles } from './trash';

export type UninstallPackageResult =
  'success' | 'canceled' | 'removeFailed' | 'filesRemain';

/**
 * Moves the files of the package to the trash, removes it from the ledger, and
 * (for script-derived packages) removes it from the local packages.json.
 * Stops at the first file that cannot be removed, keeping the package in the
 * ledger so that uninstalling again continues with the remaining files.
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 * @param {object} packageState - A package to uninstall.
 * @returns {Promise<UninstallPackageResult>} The result of the uninstallation.
 */
export async function uninstallPackageFiles(
  ctx: ServiceContext,
  inst: Installation,
  packageState: Pick<PackageState, 'id' | 'info'>,
): Promise<UninstallPackageResult> {
  // 導入記録に無いパッケージは、プラグインとスクリプトのファイルがすべて無くなると
  // 未導入とみなされ、アンインストールできなくなる。途中で失敗してもやり直せるよう、
  // 最後に移す
  const isDetectable = (filename: string) =>
    Number(
      installedFileRegex.test(path.posix.basename(filename)) &&
        /^(\.|plugins|script(\/[^/]+)?)$/.test(path.posix.dirname(filename)),
    );
  const filenames = packageState.info.files
    .filter((file) => !file.isInstallOnly)
    .map((file) => file.filename)
    .sort((a, b) => isDetectable(a) - isDetectable(b));

  const trashed = await trashFiles(ctx.win, inst, filenames, {
    message: 'ファイルを完全に削除しますか?',
    onCancel: 'キャンセルすると、アンインストールを中止します。',
  });
  if (trashed.status === 'declined') {
    await dialog.showMessageBox(ctx.win, {
      title: 'アンインストールの中止',
      message: 'アンインストールを中止しました。',
      detail: ['まだ残っているファイル:', ...listFiles(trashed.remaining)].join(
        '\n',
      ),
      type: 'info',
    });
    return 'canceled';
  }
  if (trashed.status === 'failed') {
    await dialog.showMessageBox(ctx.win, {
      title: 'エラー',
      message: `「${trashed.filename}」を削除できなかったため、アンインストールを中止しました。`,
      detail: [
        'AviUtl を起動しているときは、終了してからもう一度アンインストールしてください。',
        'それでも削除できないときは、次のファイルを手動で削除してから、もう一度アンインストールしてください。',
        '',
        'まだ残っているファイル:',
        ...listFiles(trashed.remaining),
      ].join('\n'),
      type: 'error',
    });
    return 'removeFailed';
  }

  let filesCount = 0;
  let notExistCount = 0;
  for (const file of packageState.info.files) {
    if (!file.isInstallOnly) {
      filesCount++;
      if (!existsSync(path.join(inst.path, file.filename))) {
        notExistCount++;
      }
    }
  }

  const ledger = await inst.ledger();
  await ledger.removePackage(packageState.id);

  const result: UninstallPackageResult =
    filesCount === notExistCount ? 'success' : 'filesRemain';
  // スクリプト由来のパッケージはローカル packages.json からも削除する
  // (旧 renderer 側 parseJson.removePackage の呼び出しと同一の挙動)
  if (result === 'success' && packageState.id.startsWith('script_')) {
    await removeScriptPackage(ctx, inst, packageState.id);
  }
  return result;
}

/**
 * Removes the package entry from the local packages.json.
 * 旧 src/lib/parseJson.ts の removePackage と同一の挙動(データ v1 互換の
 * ID 変換込み。残りが無くなったらファイルごと削除)。
 * @param {ServiceContext} ctx - The service context.
 * @param {Installation} inst - The target installation.
 * @param {string} packageId - The id of the package to remove.
 */
async function removeScriptPackage(
  ctx: ServiceContext,
  inst: Installation,
  packageId: string,
) {
  const localPackagesPath = inst.localRepoPath;
  if (!existsSync(localPackagesPath))
    throw new Error('The version file does not exist.');
  const localPackages = ((await readJson(localPackagesPath)) as Packages)
    .packages;
  convertV1PackageIds(localPackages, await getIdDict(ctx));
  const newLocalPackages = localPackages.filter((p) => p.id !== packageId);
  if (newLocalPackages.length > 0) {
    await writeJsonAtomic(localPackagesPath, {
      version: 3,
      packages: newLocalPackages,
    });
  } else {
    await rm(localPackagesPath);
  }
}
