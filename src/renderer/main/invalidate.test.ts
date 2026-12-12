import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invalidateCore, invalidatePackages } from './invalidate';
import { queryClient } from './TrpcProvider';

// 本物の TrpcProvider は読み込んだ時点で preload の IPC を探しに行く。
// キャッシュを古い扱いにするだけなら tRPC クライアントは呼ばれない
vi.mock('./TrpcProvider', () => ({
  queryClient: new QueryClient(),
  trpcClient: {},
}));

// renderer の main 窓が react-query に載せているクエリ全部
const queriedPaths = [
  'getAppName',
  'isExeVersion',
  'core.getCoreInfo',
  'core.getDates',
  'core.getInstalledVersionTexts',
  'core.getLedgerCoreVersions',
  'core.hasExeditInPluginsFolder',
  'nicommons.getData',
  'packages.getDates',
  'packages.getLedgerInstalledIds',
  'packages.getPackages',
  'packages.getPackagesWithStatus',
  'packages.getScriptsList',
  'packages.getShareString',
  'packages.resolveInstallationStatus',
  'settings.getAutoUpdate',
  'settings.getCacheSize',
  'settings.getDataUrls',
  'settings.getZoomFactor',
];

const invalidatedPaths = () =>
  queryClient
    .getQueryCache()
    .findAll()
    .filter((q) => q.state.isInvalidated)
    .map((q) => (q.queryKey[0] as string[]).join('.'))
    .sort();

describe('再取得の通知', () => {
  beforeEach(() => {
    queryClient.clear();
    for (const path of queriedPaths) {
      queryClient.setQueryData(
        [path.split('.'), { input: 'C:\\aviutl', type: 'query' }],
        {},
      );
    }
  });

  it('パッケージが変わると、一覧・日付・ニコニ・コモンズ ID・導入済みの本体バージョンを取り直す', () => {
    invalidatePackages();
    expect(invalidatedPaths()).toEqual([
      'core.getLedgerCoreVersions',
      'packages.getDates',
      'packages.getLedgerInstalledIds',
      'packages.getPackages',
      'packages.getPackagesWithStatus',
      'packages.getScriptsList',
    ]);
  });

  it('AviUtl 本体が変わると、バージョン一覧・導入済みバージョン・日付を取り直す', () => {
    invalidateCore();
    expect(invalidatedPaths()).toEqual([
      'core.getCoreInfo',
      'core.getDates',
      'core.getInstalledVersionTexts',
    ]);
  });
});
