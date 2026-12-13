import { useQuery } from '@tanstack/react-query';
import { type JSX, useSyncExternalStore } from 'react';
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
 * クエリは PackagesTab と同じキーでキャッシュを共有する。
 * インストール先は installationPath ストアの購読で追う。一覧の取り直しは
 * 起動フロー(startup.ts)も SelectInstallationPathButton も
 * setInstallationPath より前に頼むため、そこで読むと確定前の値になる。
 * @returns {JSX.Element} The rendered component.
 */
function BatchInstallList(): JSX.Element {
  const installationPath = useSyncExternalStore(
    subscribeInstallationPath,
    getInstallationPath,
  );

  const trpc = useTRPC();
  const packagesQuery = useQuery(
    trpc.packages.getPackagesWithStatus.queryOptions(installationPath, {
      refetchOnWindowFocus: false,
      enabled: installationPath !== '',
    }),
  );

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
