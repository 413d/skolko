import { createContext, useContext } from 'react';
import type { TelegramAdapter } from '@/shared/lib/telegram';

export type TelegramContextValue = {
  isTelegram: boolean;
  adapter: TelegramAdapter | null;
};

export const TelegramContext = createContext<TelegramContextValue>({
  isTelegram: false,
  adapter: null,
});

export const useTelegram = (): TelegramContextValue => useContext(TelegramContext);
