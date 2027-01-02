import path from 'node:path';
import type { Packages } from 'apm-schema';
import { dialog } from 'electron';
// eslint-disable-next-line no-restricted-imports -- ローカルリポジトリの packages.json は apm が書いたもので、パーサを通さない
import { existsSync, readJson, rm } from 'fs-extra';
import { filesToRemove } from '../../shared/packageFiles';
import { convertV1PackageIds } from '../../shared/packageId';
import { PackageState } from '../../types/packageState';
import type { Installation } from '../installation';
import { writeJsonAtomic } from '../writeJsonAtomic';
import { getIdDict, getPackages } from './packageList';
import type { ServiceContext } from './serviceContext';
import { listFiles, trashFiles } from './trash';

export type UninstallPackageResult =
  'success' | 'notInstalled' | 'canceled' | 'removeFailed' | 'filesRemain';

/**
 * Moves the files of the package to the trash, except those that other recorded
 * packages use. Then removes the package from the ledger and, if it is derived
 * from a script, from the local packages.json.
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
  const recorded = await (await inst.ledger()).getPackages();
  const packages = await getPackages(ctx, inst);
  // 同じ ID の定義が複数あるときは、インストールと同じく先頭の定義を使う
  const others = Object.keys(recorded)
    .filter((id) => id !== packageState.id)
    .flatMap((id) => packages.find((p) => p.id === id) ?? []);
  const filenames = filesToRemove(packageState, others);
  // 最新でないパッケージは、今のデータにあるファイルを使っているとは限らない
  const upToDate = others.filter(
    ({ id, info }) =>
      info.isContinuous || recorded[id].version === info.latestVersion,
  );
  const possiblyUnused = filesToRemove(packageState, upToDate).filter(
    (name) => !filenames.includes(name),
  );
  const anyExists = () =>
    filenames.some((name) => existsSync(path.join(inst.path, name)));
  if (!Object.hasOwn(recorded, packageState.id) && !anyExists())
    return 'notInstalled';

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

  const result: UninstallPackageResult = anyExists()
    ? 'filesRemain'
    : 'success';

  // 消している間に apm.json が書き戻されることがあるので、読みなおしてから書く
  await (await inst.ledger()).removePackage(packageState.id);

  // スクリプト由来のパッケージはローカル packages.json からも削除する
  // (旧 renderer 側 parseJson.removePackage の呼び出しと同一の挙動)
  if (result === 'success' && packageState.id.startsWith('script_')) {
    await removeScriptPackage(ctx, inst, packageState.id);
  }

  const kept = possiblyUnused.filter((name) =>
    existsSync(path.join(inst.path, name)),
  );
  if (kept.length > 0) {
    await dialog.showMessageBox(ctx.win, {
      title: '残したファイル',
      message: 'ほかのパッケージが使っている可能性があるファイルを残しました。',
      detail: [
        'そのパッケージが最新のバージョンでないため、使っているかどうかを確認できませんでした。',
        '',
        '残したファイル:',
        ...listFiles(kept),
      ].join('\n'),
      type: 'info',
    });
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
