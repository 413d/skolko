export { isTelegramMiniApp } from './lib/detect-telegram';
export { loadTelegramSdk } from './api/load-sdk';
export {
  createInitializedTelegramAdapter,
  createTelegramAdapter,
} from './lib/create-telegram-adapter';
export { mapTelegramTheme } from './lib/map-telegram-theme';
export { applyTelegramTheme, clearTelegramTheme } from './lib/apply-telegram-theme';
export type {
  TelegramAdapter,
  TelegramColorScheme,
  TelegramTheme,
} from './types/telegram';
