import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createTRPCClient } from '@trpc/client';
import { type JSX } from 'react';
import { ipcLink } from 'trpc-electron/renderer';
import type { AppRouter } from '../../main/api';
import { TRPCProvider } from '../trpc';
import About from './About';

const queryClient = new QueryClient();
const trpcClient = createTRPCClient<AppRouter>({
  links: [ipcLink()],
});

/**
 * Main application component.
 * @returns {JSX.Element} The rendered component.
 */
function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <About />
      </TRPCProvider>
    </QueryClientProvider>
  );
}

export default App;
