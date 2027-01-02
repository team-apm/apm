import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Scripts } from 'apm-schema';
import log from 'electron-log/renderer';
import { useEffect, type JSX } from 'react';
import { Button, Spinner } from 'react-bootstrap';
import { states } from '../../../shared/packageDisplay';
import type { PackageState } from '../../../types/packageState';
import { useTRPC } from '../../trpc';
import { createStore } from '../createStore';
import { installFailureMessage } from '../installResultMessages';
import { invalidatePackages } from '../invalidate';
import { usePhase, type ActionPhase } from '../usePhase';
import { runPackagesListCheck } from './packagesListCheck';

type WebpageItem = Scripts['webpage'][number];

export type SelectedEntry =
  | { kind: 'package'; p: PackageState }
  | { kind: 'scriptSite'; w: WebpageItem }
  | null;

/**
 * Renders one action button.
 * @param {object} props - Props.
 * @param {string} props.id - The button element id. E2E のセレクタなので変更・削除しない(e2e/install.spec.ts ほか)。
 * @param {string} props.label - The label shown when idle.
 * @param {ActionPhase} props.phase - The current phase.
 * @param {() => void} props.onClick - The click handler.
 * @returns {JSX.Element} The rendered component.
 */
function ActionButton({
  id,
  label,
  phase,
  onClick,
}: {
  id: string;
  label: string;
  phase: ActionPhase;
  onClick: () => void;
}) {
  const color = phase.kind === 'message' ? phase.color : 'primary';
  return (
    <Button
      variant={color}
      className="ms-2"
      id={id}
      disabled={phase.kind === 'loading'}
      onClick={onClick}
    >
      {phase.kind === 'loading' ? (
        <>
          <Spinner
            as="span"
            animation="border"
            size="sm"
            role="status"
            aria-hidden="true"
          />
          <span className="visually-hidden">Loading...</span>
        </>
      ) : phase.kind === 'message' ? (
        phase.message
      ) : (
        label
      )}
    </Button>
  );
}

// 「要導入」リンク(PackagesTab)からのインストール要求。インストールの
// 実行状態(ボタン表示)はこのコンポーネントが持つので、描画元の PackagesTab
// からは要求だけを渡す。値は表示しないので useSyncExternalStore では読まない
const installRequest = createStore<string | null>(null);
export const requestInstall = installRequest.set;

export type PackageActionsProps = {
  installationPath: string;
  selectedEntry: SelectedEntry;
  packages: PackageState[];
};

/**
 * The action buttons (install / uninstall / open folder / share) of the
 * packages tab, rendered in the header line of PackagesTab.
 * 旧 package.ts の installPackage・installScript・uninstallPackage・
 * openPackageFolder・sharePackages のボタンフローに相当する。
 * ファイル操作・ダウンロードは main プロセス側へ移設済みのため、ここは
 * 入力チェック・tRPC 呼び出し・結果メッセージの表示のみを行う。
 * 「要導入」リンク(PackagesTab)からのインストールは requestInstall で受け取る。
 * @param {PackageActionsProps} props - Props.
 * @returns {JSX.Element} The rendered component.
 */
function PackageActions({
  installationPath,
  selectedEntry,
  packages,
}: PackageActionsProps): JSX.Element {
  const install = usePhase();
  const uninstall = usePhase();
  const folder = usePhase();
  const share = usePhase();

  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const installPackageMutation = useMutation(
    trpc.packages.installPackage.mutationOptions(),
  );
  const installScriptMutation = useMutation(
    trpc.packages.installScript.mutationOptions(),
  );
  const uninstallPackageMutation = useMutation(
    trpc.packages.uninstallPackage.mutationOptions(),
  );
  const openFolderMutation = useMutation(
    trpc.packages.openPackageFolder.mutationOptions(),
  );
  const writeClipboardMutation = useMutation(
    trpc.writeClipboardText.mutationOptions(),
  );
  const refreshListMutation = useMutation(
    trpc.packages.refreshList.mutationOptions(),
  );

  // 一覧データの再取得(旧 checkPackagesList 相当)。設定タブの更新ボタンと
  // 実行状態を共有する
  const checkPackagesList = async () => {
    await runPackagesListCheck(() =>
      refreshListMutation.mutateAsync(installationPath),
    );
  };

  const installScript = async (url: string) => {
    install.start();

    if (!installationPath) {
      install.finish('インストール先フォルダを指定してください。', 'danger');
      return;
    }

    let result: Awaited<
      ReturnType<typeof installScriptMutation.mutateAsync>
    > | null;
    try {
      result = await installScriptMutation.mutateAsync({
        installationPath,
        url,
      });
    } catch (e) {
      log.error(`Failed to install the script: ${url}`, e);
      result = null; // installFailed 相当
    }

    if (!result) {
      install.finish('エラーが発生しました。', 'danger');
    } else if (result.route === 'redirect') {
      if (result.status === 'success') {
        invalidatePackages();
        install.finish('インストール完了', 'success');
      } else if (result.status === 'updateCanceled') {
        const { message, color } = installFailureMessage(result.status);
        install.finish(message, color);
      } else {
        install.finish('エラーが発生しました。', 'danger');
      }
    } else if (result.status === 'success') {
      await checkPackagesList();
      install.finish('インストール完了', 'success');
    } else {
      const { message, color } = installFailureMessage(result.status);
      install.finish(message, color);
    }
  };

  const installPackage = async (packageToInstall?: PackageState) => {
    if (install.phase.kind === 'loading') return;

    // 選択エントリがスクリプト配布サイトならスクリプトのインストールへ
    if (!packageToInstall && selectedEntry?.kind === 'scriptSite') {
      await installScript(selectedEntry.w.url);
      return;
    }

    install.start();

    if (!installationPath) {
      install.finish('インストール先フォルダを指定してください。', 'danger');
      return;
    }

    let installedPackage: PackageState;
    if (packageToInstall) {
      installedPackage = { ...packageToInstall };
    } else {
      if (selectedEntry?.kind !== 'package') {
        install.finish(
          'プラグインまたはスクリプトを選択してください。',
          'danger',
        );
        return;
      }
      if (selectedEntry.p.id?.startsWith('script_')) {
        install.finish(
          'このスクリプトは上書きインストールできません。',
          'danger',
        );
        return;
      }
      installedPackage = { ...selectedEntry.p };
    }

    let result: Awaited<ReturnType<typeof installPackageMutation.mutateAsync>>;
    try {
      result = await installPackageMutation.mutateAsync({
        installationPath,
        id: installedPackage.id,
        direct: false,
      });
    } catch (e) {
      log.error(`Failed to install ${installedPackage.id}.`, e);
      result = 'installFailed';
    }

    if (result === 'success') {
      invalidatePackages();
      install.finish('インストール完了', 'success');
    } else {
      const { message, color } = installFailureMessage(result);
      install.finish(message, color);
    }
  };

  // 「要導入」リンク(PackagesTab の detached 表示)からのインストール
  useEffect(() =>
    installRequest.subscribe(() => {
      const packageId = installRequest.get();
      const packageToInstall = packages.find((p) => p.id === packageId);
      if (!packageToInstall) return;
      void installPackage(packageToInstall);
    }),
  );

  const uninstallPackage = async () => {
    if (uninstall.phase.kind === 'loading') return;
    uninstall.start();

    if (selectedEntry?.kind !== 'package') {
      uninstall.finish(
        'プラグインまたはスクリプトを選択してください。',
        'danger',
      );
      return;
    }

    if (!installationPath) {
      uninstall.finish('インストール先フォルダを指定してください。', 'danger');
      return;
    }

    const uninstalledPackage = { ...selectedEntry.p };

    // 無効化せず理由を出すのは、選択なし・インストール先未設定と同じ形に揃えるため。
    // 手動インストール済みは記録に無いだけでファイルは在るので、弾かない
    // 他バージョンがインストール済みなら、あるファイルはすべてほかのパッケージのもの
    if (
      uninstalledPackage.installationStatus === states.notInstalled ||
      uninstalledPackage.installationStatus === states.otherInstalled
    ) {
      uninstall.finish('インストールされていません。', 'danger');
      return;
    }

    let result: Awaited<
      ReturnType<typeof uninstallPackageMutation.mutateAsync>
    >;
    try {
      result = await uninstallPackageMutation.mutateAsync({
        installationPath,
        id: uninstalledPackage.id,
      });
    } catch (e) {
      log.error(`Failed to uninstall ${uninstalledPackage.id}.`, e);
      result = 'removeFailed';
    }

    if (result === 'success') {
      // スクリプト由来のパッケージは一覧データの再取得まで行う(旧挙動)
      if (!uninstalledPackage.id.startsWith('script_')) {
        invalidatePackages();
      } else {
        await checkPackagesList();
      }
      uninstall.finish('アンインストール完了', 'success');
    } else {
      // 途中まで移したファイルがあると、導入の状態が変わっている
      invalidatePackages();
      if (result === 'canceled')
        uninstall.finish('アンインストールがキャンセルされました。', 'info');
      else uninstall.finish('エラーが発生しました。', 'danger');
    }
  };

  const openPackageFolder = async () => {
    if (folder.phase.kind === 'loading') return;
    folder.start();

    if (selectedEntry?.kind !== 'package') {
      folder.finish('プラグインまたはスクリプトを選択してください。', 'danger');
      return;
    }

    // catch しないと phase が loading のまま残り、ActionButton の
    // disabled が外れずボタンが二度と押せなくなる(usePhase の復帰
    // タイマーは finish 系でしか張られない)
    let exists: boolean;
    try {
      exists = await openFolderMutation.mutateAsync(selectedEntry.p.id);
    } catch (e) {
      log.error(`Failed to open the folder of ${selectedEntry.p.id}.`, e);
      folder.finish('エラーが発生しました。', 'danger');
      return;
    }
    if (!exists) {
      folder.finish('このパッケージはダウンロードされていません。', 'danger');
      return;
    }

    folder.finishSilently();
  };

  const sharePackages = async () => {
    if (share.phase.kind === 'loading') return;
    share.start();

    // getShareString は main 側で一覧の取得・状態判定まで辿るので、
    // list.json 未取得や apm.json の読み込み失敗で普通に throw する
    try {
      const text = await queryClient.fetchQuery(
        trpc.packages.getShareString.queryOptions(installationPath),
      );
      await writeClipboardMutation.mutateAsync({ text });
    } catch (e) {
      log.error('Failed to get the share string.', e);
      share.finish('エラーが発生しました。', 'danger');
      return;
    }
    share.finish('コピーしました', 'info');
  };

  // 旧 setSelectedEntry の install-package ラベル切り替えと同一
  const installLabel =
    selectedEntry?.kind === 'package' &&
    (selectedEntry.p.installationStatus === states.installed ||
      selectedEntry.p.installationStatus === states.installedButBroken)
      ? '　　更新　　'
      : 'インストール';

  return (
    <>
      <ActionButton
        id="install-package"
        label={installLabel}
        phase={install.phase}
        onClick={() => void installPackage()}
      />
      <ActionButton
        id="uninstall-package"
        label="アンインストール"
        phase={uninstall.phase}
        onClick={() => void uninstallPackage()}
      />
      <ActionButton
        id="open-package-folder"
        label="ダウンロードフォルダ"
        phase={folder.phase}
        onClick={() => void openPackageFolder()}
      />
      <ActionButton
        id="share-packages"
        label="共有"
        phase={share.phase}
        onClick={() => void sharePackages()}
      />
    </>
  );
}

export default PackageActions;
