import { loadTelegramSdk } from './api/load-sdk';
import { createTelegramAdapter } from './lib/create-telegram-adapter';
import { mapTelegramTheme } from './lib/map-telegram-theme';
import type { TelegramAdapter } from './types/telegram';

export { isTelegramMiniApp } from './lib/detect-telegram';
export { loadTelegramSdk } from './api/load-sdk';
export { createTelegramAdapter } from './lib/create-telegram-adapter';
export { mapTelegramTheme } from './lib/map-telegram-theme';
export { applyTelegramTheme, clearTelegramTheme } from './lib/apply-telegram-theme';
export type {
  TelegramAdapter,
  TelegramColorScheme,
  TelegramTheme,
} from './types/telegram';

export async function createInitializedTelegramAdapter(): Promise<TelegramAdapter> {
  const sdk = await loadTelegramSdk();
  return createTelegramAdapter(sdk, mapTelegramTheme);
}
