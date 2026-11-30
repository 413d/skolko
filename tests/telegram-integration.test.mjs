import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestViteServer } from './helpers/vite-loader.mjs';

async function loadModule(t, modulePath) {
  const server = await createTestViteServer(t);
  return server.ssrLoadModule(modulePath);
}

function makeWindow({
  href = 'https://skolko.app/',
  userAgent = 'Mozilla/5.0',
  webviewProxy,
  telegramWebview,
  telegramWebApp,
  sessionStorage: storageData,
  throwSessionStorage = false,
  navigationName,
} = {}) {
  const url = new URL(href);
  const win = {
    location: {
      href: url.href,
      search: url.search,
      hash: url.hash,
    },
    navigator: { userAgent },
    performance: {
      getEntriesByType(type) {
        if (type === 'navigation' && navigationName) {
          return [{ name: navigationName }];
        }
        return [];
      },
    },
  };

  if (webviewProxy !== undefined) {
    win.TelegramWebviewProxy = webviewProxy;
  }
  if (telegramWebview !== undefined) {
    win.TelegramWebview = telegramWebview;
  }
  if (telegramWebApp !== undefined) {
    win.Telegram = { WebApp: telegramWebApp };
  }

  if (throwSessionStorage) {
    Object.defineProperty(win, 'sessionStorage', {
      get() {
        throw new Error('SecurityError');
      },
    });
  } else if (storageData) {
    win.sessionStorage = {
      getItem(key) {
        return Object.prototype.hasOwnProperty.call(storageData, key) ? storageData[key] : null;
      },
    };
  }

  return win;
}

test('detect: returns false in regular browser and when window is missing', async (t) => {
  const { isTelegramMiniApp } = await loadModule(t, '/src/integrations/telegram/lib/detect-telegram.ts');
  assert.strictEqual(isTelegramMiniApp(), false);
  assert.strictEqual(isTelegramMiniApp(undefined), false);
  assert.strictEqual(isTelegramMiniApp(makeWindow({ href: 'https://skolko.app/?c=USD:1&c=EUR' })), false);
});

test('detect: returns true for native TelegramWebviewProxy, hash/search launch params, navigation entry, sessionStorage reload, and active WebApp', async (t) => {
  const { isTelegramMiniApp } = await loadModule(t, '/src/integrations/telegram/lib/detect-telegram.ts');
  assert.strictEqual(isTelegramMiniApp(makeWindow({ webviewProxy: { postEvent() {} } })), true);
  assert.strictEqual(isTelegramMiniApp(makeWindow({ telegramWebview: {} })), true);
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({ href: 'https://skolko.app/#tgWebAppVersion=8.0&tgWebAppPlatform=weba' })),
    true,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({ href: 'https://skolko.app/?tgWebAppVersion=8.0&tgWebAppPlatform=android' })),
    true,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({
      href: 'https://skolko.app/',
      navigationName: 'https://skolko.app/#tgWebAppVersion=8.0&tgWebAppPlatform=ios',
    })),
    true,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({
      href: 'https://skolko.app/',
      sessionStorage: { __telegram__initParams: JSON.stringify({ tgWebAppVersion: '8.0', tgWebAppPlatform: 'ios' }) },
    })),
    true,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({ telegramWebApp: { platform: 'tdesktop', initData: '', ready() {} } })),
    true,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({ telegramWebApp: { platform: 'unknown', initData: 'query_id=123', ready() {} } })),
    true,
  );
});

test('detect: rejects malformed params, platform=unknown, and throwing sessionStorage without using userAgent', async (t) => {
  const { isTelegramMiniApp } = await loadModule(t, '/src/integrations/telegram/lib/detect-telegram.ts');
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({ href: 'https://skolko.app/#tgWebAppVersion=&tgWebAppPlatform=unknown' })),
    false,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({ href: 'https://skolko.app/#tgWebAppVersion=8.0&tgWebAppPlatform=unknown' })),
    false,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({ href: 'https://skolko.app/#tgWebAppPlatform=weba' })),
    false,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({ telegramWebApp: { platform: 'unknown', initData: '', ready() {} } })),
    false,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({
      sessionStorage: { __telegram__initParams: '{not-valid-json' },
    })),
    false,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({
      userAgent: 'Telegram-Android/11.3.3',
      throwSessionStorage: true,
    })),
    false,
  );
});

test('loader: memoizes single dynamic import and resets on rejection', async (t) => {
  const { loadTelegramSdk, resetTelegramSdkLoaderForTests } = await loadModule(
    t,
    '/src/integrations/telegram/api/load-sdk.ts',
  );
  resetTelegramSdkLoaderForTests();
  let calls = 0;
  const fakeSdk = { ready() {}, onEvent() {}, offEvent() {} };
  const importer = async () => {
    calls += 1;
    return { default: fakeSdk };
  };
  const [a, b] = await Promise.all([loadTelegramSdk(importer), loadTelegramSdk(importer)]);
  assert.strictEqual(a, fakeSdk);
  assert.strictEqual(b, fakeSdk);
  assert.strictEqual(calls, 1);

  resetTelegramSdkLoaderForTests();
  await assert.rejects(() => loadTelegramSdk(async () => { throw new Error('network'); }), /network/);
  const recovered = await loadTelegramSdk(importer);
  assert.strictEqual(recovered, fakeSdk);
  assert.strictEqual(calls, 2);
});

test('adapter: delegates ready, getTheme, and subscribeToThemeChange with offEvent cleanup', async (t) => {
  const { createTelegramAdapter } = await loadModule(
    t,
    '/src/integrations/telegram/lib/create-telegram-adapter.ts',
  );

  let readyCount = 0;
  const listeners = new Map();
  const webApp = {
    colorScheme: 'light',
    themeParams: { bg_color: '#ffffff', text_color: '#000000' },
    ready() {
      readyCount += 1;
    },
    onEvent(eventType, callback) {
      if (!listeners.has(eventType)) {
        listeners.set(eventType, new Set());
      }
      listeners.get(eventType).add(callback);
    },
    offEvent(eventType, callback) {
      listeners.get(eventType)?.delete(callback);
    },
  };

  const mapTheme = (params, scheme) => ({
    background: params?.bg_color ?? '#000000',
    foreground: params?.text_color ?? '#ffffff',
    muted: '#f4f4f5',
    mutedForeground: '#71717a',
    primary: '#3390ec',
    primaryForeground: '#ffffff',
    secondary: '#f4f4f5',
    card: '#ffffff',
    border: '#e4e4e7',
    destructive: '#ef4444',
    colorScheme: scheme === 'dark' ? 'dark' : 'light',
  });

  const adapter = createTelegramAdapter(webApp, mapTheme);
  assert.strictEqual(adapter.isAvailable, true);

  adapter.ready();
  assert.strictEqual(readyCount, 1);

  assert.strictEqual(adapter.getTheme().background, '#ffffff');
  assert.strictEqual(adapter.getTheme().colorScheme, 'light');

  const received = [];
  const unsubscribe = adapter.subscribeToThemeChange((theme) => {
    received.push(theme);
  });
  assert.strictEqual(listeners.get('themeChanged')?.size, 1);

  webApp.colorScheme = 'dark';
  webApp.themeParams = { bg_color: '#18181b', text_color: '#fafafa' };
  for (const handler of listeners.get('themeChanged')) {
    handler();
  }

  assert.strictEqual(received.length, 1);
  assert.strictEqual(received[0].background, '#18181b');
  assert.strictEqual(received[0].foreground, '#fafafa');
  assert.strictEqual(received[0].colorScheme, 'dark');

  unsubscribe();
  assert.strictEqual(listeners.get('themeChanged')?.size, 0);

  webApp.themeParams = { bg_color: '#111111', text_color: '#eeeeee' };
  for (const handler of listeners.get('themeChanged')) {
    handler();
  }
  assert.strictEqual(received.length, 1);
});
