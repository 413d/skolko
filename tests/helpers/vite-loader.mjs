import { createServer } from 'vite';

export async function createTestViteServer(t, { enableTelegram = true } = {}) {
  const flag = enableTelegram ? 'true' : 'false';
  const prev = process.env.VITE_ENABLE_TELEGRAM;
  process.env.VITE_ENABLE_TELEGRAM = flag;

  let server;
  try {
    server = await createServer({
      define: {
        'import.meta.env.VITE_ENABLE_TELEGRAM': JSON.stringify(flag),
      },
      server: { middlewareMode: true, hmr: false, watch: null },
      ssr: { external: true },
      optimizeDeps: { noDiscovery: true },
      appType: 'custom',
      logLevel: 'error',
    });
  } finally {
    if (prev === undefined) {
      delete process.env.VITE_ENABLE_TELEGRAM;
    } else {
      process.env.VITE_ENABLE_TELEGRAM = prev;
    }
  }

  if (t && typeof t.after === 'function') {
    t.after(() => server.close());
  }
  return server;
}
