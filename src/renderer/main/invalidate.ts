import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import type { AppRouter } from '../../main/api';
import { queryClient, trpcClient } from './TrpcProvider';

// useTRPC() はフックなので、起動フロー(startup.ts)や一覧再取得
// (packagesListCheck.ts)のようなコンポーネント外からは使えない
const trpc = createTRPCOptionsProxy<AppRouter>({
  client: trpcClient,
  queryClient,
});

/**
 * Marks the queries that show the packages or the ledger as stale, so that
 * the lists, the dates and the nicommons IDs are fetched again.
 */
export function invalidatePackages(): void {
  for (const filter of [
    trpc.packages.getPackagesWithStatus.pathFilter(),
    trpc.packages.getScriptsList.pathFilter(),
    trpc.packages.getPackages.pathFilter(),
    trpc.packages.getLedgerInstalledIds.pathFilter(),
    trpc.packages.getDates.pathFilter(),
    trpc.core.getLedgerCoreVersions.pathFilter(),
  ]) {
    void queryClient.invalidateQueries(filter);
  }
}

/**
 * Marks the queries that show AviUtl / 拡張編集 as stale, so that the version
 * lists, the installed versions and the dates are fetched again.
 */
export function invalidateCore(): void {
  for (const filter of [
    trpc.core.getCoreInfo.pathFilter(),
    trpc.core.getInstalledVersionTexts.pathFilter(),
    trpc.core.getDates.pathFilter(),
  ]) {
    void queryClient.invalidateQueries(filter);
  }
}
