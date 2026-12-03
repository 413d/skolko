import { createTelegramCloudStorage } from './cloud-storage';
import { loadTelegramSdk } from './load-sdk';
import { mapTelegramTheme } from './map-telegram-theme';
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
  };
}

export async function createInitializedTelegramAdapter(): Promise<TelegramAdapter> {
  return createTelegramAdapter(await loadTelegramSdk());
}
