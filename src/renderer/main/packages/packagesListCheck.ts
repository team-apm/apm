import { invalidatePackages } from '../invalidate';
import { createPhaseStore } from '../usePhase';

// 旧 package.ts の checkPackagesList(パッケージ一覧の再取得ボタンフロー)の
// React 側実装。どこから呼んでもボタン表示とオーバーレイが連動する。
// 実行状態は起動元と表示側(別タブ)にまたがるため、Context ではなく
// モジュールシングルトン + useSyncExternalStore で共有する
// (installationPath / startup の firstLaunch も同じパターン)。

const phase = createPhaseStore();
export const { get: getPhase, subscribe: subscribePhase } = phase;

/**
 * Runs the packages-list check flow: shows the loading states, refreshes the
 * list data in the main process, and notifies the React lists.
 * 旧 checkPackagesList と同じ順序(ボタン loading → 再取得 → 一覧更新 →
 * 結果メッセージ → 3 秒後復帰)。一覧のオーバーレイは PackagesTab が
 * この phase(loading)から導出して表示する。
 * @param {() => Promise<boolean>} refreshList - Calls packages.refreshList.
 *   Resolves to false if some data could not be downloaded.
 * @returns {Promise<boolean>} Whether all the data was downloaded.
 */
export async function runPackagesListCheck(
  refreshList: () => Promise<boolean>,
): Promise<boolean> {
  phase.start();

  try {
    // 再取得と日付の記録は main プロセス側(services/packageList.ts の
    // refreshPackagesList)へ移設済み
    const allDownloaded = await refreshList();
    // 一覧(PackagesTab / BatchInstallList)と日付表示(ManualUpdateTable)を
    // 取り直させる
    invalidatePackages();

    if (allDownloaded) phase.finish('更新完了', 'success');
    else phase.finish('取得できないデータがあります', 'danger');
    return allDownloaded;
  } catch (e) {
    console.error(e);
    phase.finish('エラーが発生しました。', 'danger');
    return false;
  }
}
