import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';

export async function createTestViteServer(
  t,
  {
    enableTelegram = true,
    apiUrl = process.env.VITE_EXCHANGE_RATES_API_URL || 'https://example.com/api/exchange-rates',
    apiDataField = process.env.VITE_EXCHANGE_RATES_API_DATA_FIELD ?? '',
    fallbackApiUrl = process.env.VITE_EXCHANGE_RATES_FALLBACK_API_URL ?? '',
    fallbackApiDataField = process.env.VITE_EXCHANGE_RATES_FALLBACK_API_DATA_FIELD ?? '',
    cacheTtl = process.env.VITE_EXCHANGE_RATES_CACHE_TTL ?? '3600000',
  } = {},
) {
  const flag = enableTelegram ? 'true' : 'false';
  const prevFlag = process.env.VITE_ENABLE_TELEGRAM;
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.VITE_ENABLE_TELEGRAM = flag;

  const cacheDir = await mkdtemp(path.join(os.tmpdir(), 'skolko-vite-cache-'));
  let server;
  try {
    server = await createServer({
      define: {
        'import.meta.env.VITE_ENABLE_TELEGRAM': JSON.stringify(flag),
        'import.meta.env.VITE_EXCHANGE_RATES_API_URL': JSON.stringify(apiUrl),
        'import.meta.env.VITE_EXCHANGE_RATES_API_DATA_FIELD': JSON.stringify(apiDataField),
        'import.meta.env.VITE_EXCHANGE_RATES_FALLBACK_API_URL': JSON.stringify(fallbackApiUrl),
        'import.meta.env.VITE_EXCHANGE_RATES_FALLBACK_API_DATA_FIELD': JSON.stringify(fallbackApiDataField),
        'import.meta.env.VITE_EXCHANGE_RATES_CACHE_TTL': JSON.stringify(cacheTtl),
      },
      server: { middlewareMode: true, hmr: false, watch: null, ws: false },
      ssr: { external: true },
      optimizeDeps: { noDiscovery: true },
      appType: 'custom',
      logLevel: 'error',
      cacheDir,
    });
  } catch (err) {
    await rm(cacheDir, { recursive: true, force: true });
    throw err;
  } finally {
    if (prevNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = prevNodeEnv;
    }
    if (prevFlag === undefined) {
      delete process.env.VITE_ENABLE_TELEGRAM;
    } else {
      process.env.VITE_ENABLE_TELEGRAM = prevFlag;
    }
  }

  const originalClose = server.close.bind(server);
  server.close = async () => {
    try {
      return await originalClose();
    } finally {
      await rm(cacheDir, { recursive: true, force: true });
    }
  };

  if (t && typeof t.after === 'function') {
    t.after(() => server.close());
  }
  return server;
}

export function installSdkGlobals(t, hash) {
  const keys = ['window', 'location', 'document', 'sessionStorage', 'navigator'];
  const previous = new Map();
  for (const key of keys) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  }

  const sessionMap = new Map();
  const storage = {
    getItem(k) {
      return sessionMap.has(k) ? sessionMap.get(k) : null;
    },
    setItem(k, v) {
      sessionMap.set(k, String(v));
    },
    removeItem(k) {
      sessionMap.delete(k);
    },
  };
  const fakeDoc = {
    documentElement: { style: {}, setAttribute() {} },
    head: { appendChild() {} },
    body: { appendChild() {} },
    createElement() {
      return { style: {}, setAttribute() {} };
    },
    getElementById() {
      return null;
    },
    addEventListener() {},
    removeEventListener() {},
  };
  const fakeLocation = {
    href: `https://skolko.app/${hash}`,
    hash,
    reload() {},
  };
  const fakeWin = {
    location: fakeLocation,
    sessionStorage: storage,
    document: fakeDoc,
    innerHeight: 768,
    addEventListener() {},
    removeEventListener() {},
  };
  fakeWin.parent = fakeWin;

  Object.defineProperty(globalThis, 'window', { value: fakeWin, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'location', { value: fakeLocation, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'document', { value: fakeDoc, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'sessionStorage', { value: storage, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'Mozilla/5.0' },
    configurable: true,
    writable: true,
  });

  t.after(() => {
    for (const [key, desc] of previous.entries()) {
      if (desc) {
        Object.defineProperty(globalThis, key, desc);
      } else {
        delete globalThis[key];
      }
    }
  });
}
