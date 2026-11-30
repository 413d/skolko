import { useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import {
  applyTelegramTheme,
  clearTelegramTheme,
  createInitializedTelegramAdapter,
  isTelegramMiniApp,
  type TelegramAdapter,
} from '@/integrations/telegram';
import { TelegramContext, type TelegramContextValue } from './telegram-context';

type TelegramProviderProps = {
  children: ReactNode;
  detectTelegram?: () => boolean;
  loadAdapter?: () => Promise<TelegramAdapter>;
};

export const TelegramProvider: FC<TelegramProviderProps> = ({
  children,
  detectTelegram = isTelegramMiniApp,
  loadAdapter = createInitializedTelegramAdapter,
}) => {
  const [isTelegram, setIsTelegram] = useState<boolean>(() => detectTelegram());
  const [adapter, setAdapter] = useState<TelegramAdapter | null>(null);
  const loadAdapterRef = useRef(loadAdapter);

  useEffect(() => {
    loadAdapterRef.current = loadAdapter;
  }, [loadAdapter]);

  useEffect(() => {
    if (!isTelegram) {
      return;
    }

    let disposed = false;
    let unsubscribe: (() => void) | undefined;

    const initTelegram = async () => {
      try {
        const telegramAdapter = await loadAdapterRef.current();
        if (disposed) {
          return;
        }

        applyTelegramTheme(telegramAdapter.getTheme());
        unsubscribe = telegramAdapter.subscribeToThemeChange((theme) => {
          applyTelegramTheme(theme);
        });
        telegramAdapter.ready();
        setAdapter(telegramAdapter);
      } catch (error: unknown) {
        if (disposed) {
          return;
        }

        unsubscribe?.();
        unsubscribe = undefined;
        clearTelegramTheme();
        console.error('Failed to initialize Telegram Mini App integration:', error);
        setAdapter(null);
        setIsTelegram(false);
      }
    };

    void initTelegram();

    return () => {
      disposed = true;
      unsubscribe?.();
      unsubscribe = undefined;
      clearTelegramTheme();
    };
  }, [isTelegram]);

  const value = useMemo<TelegramContextValue>(
    () => ({ isTelegram, adapter }),
    [isTelegram, adapter],
  );

  return (
    <TelegramContext.Provider value={value}>
      {children}
    </TelegramContext.Provider>
  );
};
