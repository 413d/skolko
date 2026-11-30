import { createServer } from 'vite';

export async function createTestViteServer(t) {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
    logLevel: 'error',
  });
  t.after(() => server.close());
  return server;
}
