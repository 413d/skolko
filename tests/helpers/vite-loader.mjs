import { createServer } from 'vite';

export async function createTestViteServer(t) {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    ssr: { external: true },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
    logLevel: 'error',
  });
  if (t && typeof t.after === 'function') {
    t.after(() => server.close());
  }
  return server;
}
