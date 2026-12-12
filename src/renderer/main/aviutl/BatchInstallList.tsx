import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type JSX, useEffect, useSyncExternalStore } from 'react';
import { ListGroup } from 'react-bootstrap';
import { installationStatusLabels } from '../../../shared/packageDisplay';
import type { PackageState } from '../../../types/packageState';
import { useTRPC } from '../../trpc';
import {
  getInstallationPath,
  subscribeInstallationPath,
} from '../installationPath';

/**
 * The list of the recommended plugins (directURL packages) shown in the
 * batch-install section of the AviUtl tab.
 * AviutlTab の ul(#batch-install-packages)内に li 群として描画する
 * (pane の React 化前は portal で静的 HTML の ul へ差し込んでいた)。
 * 旧 package.ts の updateBatchInstallList と同一の表示。
 * クエリは PackagesTab と同じキー(adoptManuallyInstalled: true)でキャッシュを共有する
 * (apm.json の整合性補正は冪等のため表示結果は旧実装と変わらない)。
 * インストール先は installationPath ストアの購読で追う。apm-packages-changed
 * を待つと、起動フロー(startup.ts)も SelectInstallationPathButton も
 * setInstallationPath より前にそれを撃つため、確定前の値を読んでしまう。
 * @returns {JSX.Element} The rendered component.
 */
function BatchInstallList(): JSX.Element {
  const installationPath = useSyncExternalStore(
    subscribeInstallationPath,
    getInstallationPath,
  );

  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const packagesQuery = useQuery(
    trpc.packages.getPackagesWithStatus.queryOptions(
      { installationPath, adoptManuallyInstalled: true },
      { refetchOnWindowFocus: false, enabled: installationPath !== '' },
    ),
  );

  // 他コンポーネント(BatchInstallButton / PackageActions / packagesListCheck)
  // からの再取得通知。通知元とは親子関係に無くタブもまたぐため、props でも
  // Context でもなく window イベントで受ける。インストール先の変化は
  // ストアの購読で別に追う
  useEffect(() => {
    const listener = () => {
      void queryClient.invalidateQueries(
        trpc.packages.getPackagesWithStatus.pathFilter(),
      );
    };
    window.addEventListener('apm-packages-changed', listener);
    return () => window.removeEventListener('apm-packages-changed', listener);
  }, [queryClient, trpc]);

  // tRPC の Serialize 型はプロパティを optional 化するため元の型に戻す
  const packages = (packagesQuery.data?.packages ?? []) as PackageState[];
  const batchInstallPackages = packages.filter((p) => p.info.directURL);

  return (
    <>
      {batchInstallPackages.map((p) => (
        <ListGroup.Item
          as="li"
          key={p.id}
          className="py-0 d-flex py-2 batch-install-package"
        >
          <div className="d-flex align-items-center flex-grow-1">
            <i className="bi bi-box-seam me-3"></i>
            <div className="name">{p.info.name}</div>
          </div>
          <div>
            <span className="installed-version">
              {p.installationStatus &&
                installationStatusLabels[p.installationStatus]}
            </span>
          </div>
        </ListGroup.Item>
      ))}
    </>
  );
}

export default BatchInstallList;
