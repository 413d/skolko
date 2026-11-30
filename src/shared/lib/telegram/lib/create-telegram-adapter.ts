import { loadTelegramSdk } from '../api/load-sdk';
import type {
  TelegramAdapter,
  TelegramTheme,
  TelegramThemeParams,
  TelegramWebApp,
} from '../types/telegram';
import { mapTelegramTheme } from './map-telegram-theme';

export function createTelegramAdapter(
  webApp: TelegramWebApp,
  mapTheme: (params: TelegramThemeParams | undefined, scheme: unknown) => TelegramTheme = mapTelegramTheme,
): TelegramAdapter {
  return {
    isAvailable: true,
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
  const sdk = await loadTelegramSdk();
  return createTelegramAdapter(sdk, mapTelegramTheme);
}
