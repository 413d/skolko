import { createTelegramCloudStorage } from './cloud-storage';
import { loadTelegramSdk } from './load-sdk';
import { mapTelegramTheme } from './map-telegram-theme';
import { getStartParamFromSearch } from './share';
import type {
  TelegramAdapter,
  TelegramTheme,
  TelegramThemeParams,
  TelegramWebApp,
} from './types';

export function createTelegramAdapter(
  webApp: TelegramWebApp,
  mapTheme: (params: TelegramThemeParams | undefined, scheme: unknown) => TelegramTheme = mapTelegramTheme,
): TelegramAdapter {
  return {
    isAvailable: true,
    cloudStorage: createTelegramCloudStorage(webApp),
    ready() {
      webApp.ready();
    },
    getTheme() {
      return mapTheme(webApp.themeParams, webApp.colorScheme);
    },
    subscribeToThemeChange(callback) {
      const handler = () => {
        callback(mapTheme(webApp.themeParams, webApp.colorScheme));
      };
      webApp.onEvent('themeChanged', handler);
      return () => {
        webApp.offEvent('themeChanged', handler);
      };
    },
    getStartParam() {
      const initParam = webApp.initDataUnsafe?.start_param?.trim();
      if (initParam) {
        return initParam;
      }
      return typeof window !== 'undefined'
        ? getStartParamFromSearch(window.location.search)
        : undefined;
    },
    openTelegramLink(url) {
      if (typeof webApp.openTelegramLink !== 'function') {
        return false;
      }
      try {
        webApp.openTelegramLink(url);
        return true;
      } catch {
        return false;
      }
    },
  };
}

export async function createInitializedTelegramAdapter(): Promise<TelegramAdapter> {
  return createTelegramAdapter(await loadTelegramSdk());
}
