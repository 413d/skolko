type TelegramWindow = Window & {
  TelegramWebviewProxy?: {
    postEvent?: unknown;
  };
  TelegramWebview?: unknown;
  Telegram?: {
    WebApp?: {
      ready?: unknown;
      platform?: unknown;
      initData?: unknown;
    };
  };
};

const isNonEmptyTelegramPlatform = (platform: unknown): boolean => (
  typeof platform === 'string' && platform.trim().length > 0 && platform !== 'unknown'
);

const isValidVersionAndPlatform = (version: unknown, platform: unknown): boolean => (
  typeof version === 'string'
  && version.trim().length > 0
  && isNonEmptyTelegramPlatform(platform)
);

const hasLaunchParams = (raw: string | undefined): boolean => {
  if (!raw) {
    return false;
  }

  let queryPart: string;
  if (raw.startsWith('#')) {
    const qIdx = raw.indexOf('?');
    const eqIdx = raw.indexOf('=');
    queryPart = qIdx !== -1 && (eqIdx === -1 || qIdx < eqIdx)
      ? raw.slice(qIdx + 1)
      : raw.slice(1);
  } else {
    queryPart = raw.replace(/^\?/, '');
  }

  if (!queryPart) {
    return false;
  }

  const params = new URLSearchParams(queryPart);
  return isValidVersionAndPlatform(
    params.get('tgWebAppVersion'),
    params.get('tgWebAppPlatform'),
  );
};

export function isTelegramMiniApp(
  win: Window | undefined = typeof window === 'undefined' ? undefined : window,
): boolean {
  if (!win) {
    return false;
  }

  const tgWin = win as TelegramWindow;

  if (typeof tgWin.TelegramWebviewProxy?.postEvent === 'function' || tgWin.TelegramWebview != null) {
    return true;
  }

  if (hasLaunchParams(tgWin.location.hash) || hasLaunchParams(tgWin.location.search)) {
    return true;
  }

  try {
    const entries: Array<PerformanceEntry | undefined> = tgWin.performance.getEntriesByType('navigation');
    const navEntry = entries[0];
    if (navEntry && typeof navEntry.name === 'string' && navEntry.name.length > 0) {
      const navUrl = new URL(navEntry.name);
      if (hasLaunchParams(navUrl.hash) || hasLaunchParams(navUrl.search)) {
        return true;
      }
    }
  } catch {
    // Ignore Performance API or URL parsing errors.
  }

  try {
    const rawInitParams = tgWin.sessionStorage.getItem('__telegram__initParams');
    if (rawInitParams) {
      const parsed: unknown = JSON.parse(rawInitParams);
      if (typeof parsed === 'object' && parsed !== null) {
        const record = parsed as Record<string, unknown>;
        if (isValidVersionAndPlatform(record.tgWebAppVersion, record.tgWebAppPlatform)) {
          return true;
        }
      }
    }
  } catch {
    // Ignore storage SecurityError or malformed JSON.
  }

  const webApp: unknown = tgWin.Telegram?.WebApp;
  if (typeof webApp === 'object' && webApp !== null) {
    const record = webApp as Record<string, unknown>;
    if (typeof record.ready === 'function') {
      const hasPlatform = isNonEmptyTelegramPlatform(record.platform);
      const hasInitData = typeof record.initData === 'string' && record.initData.trim().length > 0;
      if (hasPlatform || hasInitData) {
        return true;
      }
    }
  }

  return false;
}
