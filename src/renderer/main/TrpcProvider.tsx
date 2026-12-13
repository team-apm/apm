import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createTRPCClient } from '@trpc/client';
import { type JSX, type ReactNode } from 'react';
import { ipcLink } from 'trpc-electron/renderer';
import type { AppRouter } from '../../main/api';
import { TRPCProvider } from '../trpc';

// client はモジュールレベルで 1 つだけ持つ。1 窓に tRPC クライアントを
// 複数作るとリクエスト ID が衝突する(AGENTS.md 落とし穴)
export const queryClient = new QueryClient();
export const trpcClient = createTRPCClient<AppRouter>({
  links: [ipcLink()],
});

/**
 * Provides tRPC and react-query contexts for the components in the main window.
 * @param {object} props - Props.
 * @param {ReactNode} props.children - Children to render.
 * @returns {JSX.Element} The provider tree.
 */
export function TrpcProvider({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        {children}
      </TRPCProvider>
    </QueryClientProvider>
  );
}
