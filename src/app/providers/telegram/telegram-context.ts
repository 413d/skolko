import { createContext, useContext } from 'react';
import type { TelegramAdapter, TelegramColorScheme } from '@/shared/lib/telegram';

export type TelegramContextValue = {
  isTelegram: boolean;
  adapter: TelegramAdapter | null;
  colorScheme: TelegramColorScheme | null;
};

export const TelegramContext = /*#__PURE__*/ createContext<TelegramContextValue>({
  isTelegram: false,
  adapter: null,
  colorScheme: null,
});

export const useTelegram = (): TelegramContextValue => useContext(TelegramContext);
