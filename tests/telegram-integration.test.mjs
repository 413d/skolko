import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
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
  const { isTelegramMiniApp } = await loadModule(t, '/src/shared/lib/telegram/detect-telegram.ts');
  assert.strictEqual(isTelegramMiniApp(), false);
  assert.strictEqual(isTelegramMiniApp(undefined), false);
  assert.strictEqual(isTelegramMiniApp(makeWindow({ href: 'https://skolko.app/?c=USD:1&c=EUR' })), false);
});

test('detect: returns true for native TelegramWebviewProxy, hash/search launch params, navigation entry, sessionStorage reload, and active WebApp', async (t) => {
  const { isTelegramMiniApp } = await loadModule(t, '/src/shared/lib/telegram/detect-telegram.ts');
  assert.strictEqual(isTelegramMiniApp(makeWindow({ webviewProxy: { postEvent() {} } })), true);
  assert.strictEqual(isTelegramMiniApp(makeWindow({ telegramWebview: {} })), true);
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({ href: 'https://skolko.app/#tgWebAppVersion=8.0&tgWebAppPlatform=weba' })),
    true,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({
      href: 'https://skolko.app/#tgWebAppVersion=8.0&tgWebAppPlatform=weba&redirect=https://example.com?a=1',
    })),
    true,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({
      href: 'https://skolko.app/#/converter?tgWebAppVersion=8.0&tgWebAppPlatform=weba',
    })),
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
  const { isTelegramMiniApp } = await loadModule(t, '/src/shared/lib/telegram/detect-telegram.ts');
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({ href: 'https://skolko.app/#tgWebAppVersion=&tgWebAppPlatform=unknown' })),
    false,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({ href: 'https://skolko.app/#tgWebAppVersion=8.0&tgWebAppPlatform=unknown' })),
    false,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({ href: 'https://skolko.app/#tgWebAppVersion=8.0&tgWebAppPlatform=%20unknown%20' })),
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
    isTelegramMiniApp(makeWindow({ telegramWebApp: { platform: 'unknown', initData: '   ', ready() {} } })),
    false,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({ telegramWebApp: { platform: ' unknown ', initData: '', ready() {} } })),
    false,
  );
  assert.strictEqual(
    isTelegramMiniApp(makeWindow({ telegramWebApp: { platform: 'tdesktop', initData: 'query_id=123' } })),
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
    '/src/shared/lib/telegram/load-sdk.ts',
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

test('loader: unwraps CJS-interop double-default and rejects invalid exports while resetting cache', async (t) => {
  const { loadTelegramSdk, resetTelegramSdkLoaderForTests } = await loadModule(
    t,
    '/src/shared/lib/telegram/load-sdk.ts',
  );
  resetTelegramSdkLoaderForTests();

  const fakeSdk = { ready() {}, onEvent() {}, offEvent() {} };
  const cjsInteropMod = await loadTelegramSdk(async () => ({
    default: { __esModule: true, default: fakeSdk },
  }));
  assert.strictEqual(cjsInteropMod, fakeSdk);

  resetTelegramSdkLoaderForTests();
  await assert.rejects(
    () => loadTelegramSdk(async () => ({ default: { __esModule: true } })),
    /Failed to resolve WebApp instance/,
  );

  // Cache was reset on invalid module export, so a subsequent valid load succeeds
  const recovered = await loadTelegramSdk(async () => ({
    default: { __esModule: true, default: fakeSdk },
  }));
  assert.strictEqual(recovered, fakeSdk);
});

function installRealSdkGlobals(t, hash) {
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
  const docEl = {
    style: {},
    setAttribute() {},
  };
  const fakeDoc = {
    documentElement: docEl,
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

test('createInitializedTelegramAdapter: executes end-to-end against real @twa-dev/sdk', async (t) => {
  const { createInitializedTelegramAdapter } = await loadModule(t, '/src/shared/lib/telegram/index.ts');
  const { resetTelegramSdkLoaderForTests } = await loadModule(t, '/src/shared/lib/telegram/load-sdk.ts');

  installRealSdkGlobals(
    t,
    '#tgWebAppVersion=8.0&tgWebAppPlatform=weba&tgWebAppThemeParams=%7B%22bg_color%22%3A%22%2317212b%22%2C%22text_color%22%3A%22%23f5f5f5%22%7D',
  );
  resetTelegramSdkLoaderForTests();

  const adapter = await createInitializedTelegramAdapter();
  assert.strictEqual(adapter.isAvailable, true);
  assert.strictEqual(typeof adapter.ready, 'function');
  assert.strictEqual(typeof adapter.getTheme, 'function');
  assert.strictEqual(typeof adapter.subscribeToThemeChange, 'function');

  assert.doesNotThrow(() => adapter.ready());
  const theme = adapter.getTheme();
  assert.strictEqual(theme.background, '#17212b');
  assert.strictEqual(theme.foreground, '#f5f5f5');

  const unsubscribe = adapter.subscribeToThemeChange(() => {});
  assert.doesNotThrow(() => unsubscribe());
});

test('adapter: delegates ready, getTheme, and subscribeToThemeChange with offEvent cleanup', async (t) => {
  const { createTelegramAdapter } = await loadModule(
    t,
    '/src/shared/lib/telegram/create-telegram-adapter.ts',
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

function makeDocument({ initialClasses = [], hasMeta = true } = {}) {
  const classes = new Set(initialClasses);
  const inlineProperties = new Map();
  const metaAttributes = hasMeta ? { content: '#000000' } : null;
  const metaElement = metaAttributes
    ? {
      setAttribute(name, value) {
        metaAttributes[name] = value;
      },
      getAttribute(name) {
        return metaAttributes[name] ?? null;
      },
    }
    : null;

  return {
    documentElement: {
      style: {
        setProperty(name, value) {
          inlineProperties.set(name, value);
        },
        getPropertyValue(name) {
          return inlineProperties.get(name) ?? '';
        },
        removeProperty(name) {
          const prev = inlineProperties.get(name) ?? '';
          inlineProperties.delete(name);
          return prev;
        },
      },
      classList: {
        add(...tokens) {
          for (const token of tokens) {
            classes.add(token);
          }
        },
        remove(...tokens) {
          for (const token of tokens) {
            classes.delete(token);
          }
        },
        contains(token) {
          return classes.has(token);
        },
      },
      dataset: {},
    },
    querySelector(selector) {
      if (selector === 'meta[name="theme-color"]') {
        return metaElement;
      }
      return null;
    },
    _inlineProperties: inlineProperties,
  };
}

test('theme mapping: maps all 9 Telegram themeParams for light and dark schemes', async (t) => {
  const { mapTelegramTheme } = await loadModule(t, '/src/shared/lib/telegram/map-telegram-theme.ts');
  const darkMapped = mapTelegramTheme({
    bg_color: '#17212b',
    text_color: '#f5f5f5',
    hint_color: '#708499',
    button_color: '#5288c1',
    button_text_color: '#ffffff',
    secondary_bg_color: '#232e3c',
    section_bg_color: '#1f2936',
    section_separator_color: '#111921',
    destructive_text_color: '#ec3942',
  }, 'dark');

  assert.deepStrictEqual(darkMapped, {
    background: '#17212b',
    foreground: '#f5f5f5',
    muted: '#232e3c',
    mutedForeground: '#708499',
    primary: '#5288c1',
    primaryForeground: '#ffffff',
    secondary: '#232e3c',
    card: '#1f2936',
    border: '#111921',
    destructive: '#ec3942',
    colorScheme: 'dark',
  });

  const lightMapped = mapTelegramTheme({
    bg_color: '#ffffff',
    text_color: '#111827',
    hint_color: '#6b7280',
    button_color: '#2563eb',
    button_text_color: '#f8fafc',
    secondary_bg_color: '#f3f4f6',
    section_bg_color: '#fefefe',
    section_separator_color: '#e5e7eb',
    destructive_text_color: '#dc2626',
  }, 'light');

  assert.deepStrictEqual(lightMapped, {
    background: '#ffffff',
    foreground: '#111827',
    muted: '#f3f4f6',
    mutedForeground: '#6b7280',
    primary: '#2563eb',
    primaryForeground: '#f8fafc',
    secondary: '#f3f4f6',
    card: '#fefefe',
    border: '#e5e7eb',
    destructive: '#dc2626',
    colorScheme: 'light',
  });
});

test('theme mapping: falls back cleanly when optional fields are missing or whitespace-only', async (t) => {
  const { mapTelegramTheme } = await loadModule(t, '/src/shared/lib/telegram/map-telegram-theme.ts');
  const mapped = mapTelegramTheme({
    bg_color: '   ',
    secondary_bg_color: '#f0f2f5',
    section_bg_color: '',
    subtitle_text_color: '  #64748b  ',
  }, 'light');

  assert.strictEqual(mapped.background, '#ffffff');
  assert.strictEqual(mapped.card, '#f0f2f5');
  assert.strictEqual(mapped.mutedForeground, '#64748b');
  for (const value of Object.values(mapped)) {
    assert.ok(typeof value === 'string' && value.trim().length > 0);
  }

  const darkDefaults = mapTelegramTheme(undefined, 'dark');
  assert.deepStrictEqual(darkDefaults, {
    background: '#0f0f10',
    foreground: '#fafafa',
    muted: '#27272a',
    mutedForeground: '#a1a1aa',
    primary: '#3b82f6',
    primaryForeground: '#ffffff',
    secondary: '#27272a',
    card: '#18181b',
    border: '#27272a',
    destructive: '#f87171',
    colorScheme: 'dark',
  });

  const lightDefaults = mapTelegramTheme({}, 'unknown');
  assert.deepStrictEqual(lightDefaults, {
    background: '#ffffff',
    foreground: '#09090b',
    muted: '#f4f4f5',
    mutedForeground: '#71717a',
    primary: '#2563eb',
    primaryForeground: '#ffffff',
    secondary: '#f4f4f5',
    card: '#ffffff',
    border: '#e4e4e7',
    destructive: '#ef4444',
    colorScheme: 'light',
  });
});

test('applyTelegramTheme: sets Skolko and shadcn CSS variables, destructive-foreground, classes, dataset, and meta theme-color', async (t) => {
  const { applyTelegramTheme, clearTelegramTheme } = await loadModule(
    t,
    '/src/shared/lib/telegram/apply-telegram-theme.ts',
  );

  // SSR guard when doc is missing
  assert.doesNotThrow(() => {
    applyTelegramTheme({
      background: '#000000',
      foreground: '#ffffff',
      muted: '#111111',
      mutedForeground: '#aaaaaa',
      primary: '#222222',
      primaryForeground: '#ffffff',
      secondary: '#333333',
      card: '#444444',
      border: '#555555',
      destructive: '#ec3942',
      colorScheme: 'dark',
    }, undefined);
    clearTelegramTheme(undefined);
  });

  const doc = makeDocument({ initialClasses: ['light'] });
  const darkTheme = {
    background: '#17212b',
    foreground: '#f5f5f5',
    muted: '#232e3c',
    mutedForeground: '#708499',
    primary: '#5288c1',
    primaryForeground: '#ffffff',
    secondary: '#232e3c',
    card: '#1f2936',
    border: '#111921',
    destructive: '#ec3942',
    colorScheme: 'dark',
  };

  applyTelegramTheme(darkTheme, doc);

  const style = doc.documentElement.style;
  assert.strictEqual(style.getPropertyValue('--background'), darkTheme.background);
  assert.strictEqual(style.getPropertyValue('--foreground'), darkTheme.foreground);
  assert.strictEqual(style.getPropertyValue('--card'), darkTheme.card);
  assert.strictEqual(style.getPropertyValue('--card-foreground'), darkTheme.foreground);
  assert.strictEqual(style.getPropertyValue('--popover'), darkTheme.card);
  assert.strictEqual(style.getPropertyValue('--popover-foreground'), darkTheme.foreground);
  assert.strictEqual(style.getPropertyValue('--primary'), darkTheme.primary);
  assert.strictEqual(style.getPropertyValue('--primary-foreground'), darkTheme.primaryForeground);
  assert.strictEqual(style.getPropertyValue('--secondary'), darkTheme.secondary);
  assert.strictEqual(style.getPropertyValue('--secondary-foreground'), darkTheme.foreground);
  assert.strictEqual(style.getPropertyValue('--muted'), darkTheme.muted);
  assert.strictEqual(style.getPropertyValue('--muted-foreground'), darkTheme.mutedForeground);
  assert.strictEqual(style.getPropertyValue('--accent'), darkTheme.secondary);
  assert.strictEqual(style.getPropertyValue('--accent-foreground'), darkTheme.foreground);
  assert.strictEqual(style.getPropertyValue('--destructive'), darkTheme.destructive);
  assert.strictEqual(style.getPropertyValue('--destructive-foreground'), darkTheme.destructive);
  assert.notStrictEqual(style.getPropertyValue('--destructive-foreground'), '#ffffff');
  assert.strictEqual(style.getPropertyValue('--border'), darkTheme.border);
  assert.strictEqual(style.getPropertyValue('--input'), darkTheme.border);
  assert.strictEqual(style.getPropertyValue('--ring'), darkTheme.primary);
  assert.strictEqual(style.getPropertyValue('color-scheme'), 'dark');

  assert.strictEqual(doc.documentElement.classList.contains('dark'), true);
  assert.strictEqual(doc.documentElement.classList.contains('light'), false);
  assert.strictEqual(doc.documentElement.dataset.theme, 'dark');
  assert.strictEqual(doc.querySelector('meta[name="theme-color"]').getAttribute('content'), darkTheme.background);

  clearTelegramTheme(doc);
  assert.strictEqual(doc._inlineProperties.size, 0);
  assert.strictEqual(style.getPropertyValue('--background'), '');
  assert.strictEqual(style.getPropertyValue('--destructive-foreground'), '');
  assert.strictEqual(style.getPropertyValue('color-scheme'), '');
});

test('barrel & adapter default: exposes public exports and defaults mapTheme to mapTelegramTheme', async (t) => {
  const barrel = await loadModule(t, '/src/shared/lib/telegram/index.ts');
  for (const name of [
    'isTelegramMiniApp',
    'loadTelegramSdk',
    'createTelegramAdapter',
    'createInitializedTelegramAdapter',
    'mapTelegramTheme',
    'applyTelegramTheme',
    'clearTelegramTheme',
  ]) {
    assert.strictEqual(typeof barrel[name], 'function', `expected barrel export ${name}`);
  }

  const adapter = barrel.createTelegramAdapter({
    colorScheme: 'dark',
    themeParams: { bg_color: '#17212b', section_bg_color: '' },
    ready() {},
    onEvent() {},
    offEvent() {},
  });
  const theme = adapter.getTheme();
  assert.strictEqual(theme.background, '#17212b');
  assert.strictEqual(theme.card, '#17212b');
  assert.strictEqual(theme.colorScheme, 'dark');
});

test('index.html: body rules prefer --background and --foreground with FOUC fallbacks', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /background:\s*var\(--background,\s*var\(--theme-color-dark\)\)/);
  assert.match(html, /background:\s*var\(--background,\s*var\(--theme-color-light\)\)/);
  assert.match(html, /color:\s*var\(--foreground,\s*var\(--theme-foreground-dark\)\)/);
  assert.match(html, /color:\s*var\(--foreground,\s*var\(--theme-foreground-light\)\)/);
});
