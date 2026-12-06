import { useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import {
  applyTelegramTheme,
  clearTelegramTheme,
  createInitializedTelegramAdapter,
  isTelegramMiniApp,
  type TelegramAdapter,
  type TelegramColorScheme,
} from '@/shared/lib/telegram';
import { TelegramContext, type TelegramContextValue } from './telegram-context';
import { createCloudStorageSyncSession } from './cloud-storage-sync';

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
  const [colorScheme, setColorScheme] = useState<TelegramColorScheme | null>(null);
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
    const syncSession = createCloudStorageSyncSession();

    const initTelegram = async () => {
      try {
        const telegramAdapter = await loadAdapterRef.current();
        if (disposed) {
          return;
        }

        const initialTheme = telegramAdapter.getTheme();
        applyTelegramTheme(initialTheme);
        setColorScheme(initialTheme.colorScheme);
        unsubscribe = telegramAdapter.subscribeToThemeChange((theme) => {
          if (disposed) {
            return;
          }
          applyTelegramTheme(theme);
          setColorScheme(theme.colorScheme);
        });
        telegramAdapter.ready();
        setAdapter(telegramAdapter);
        void syncSession.attachAdapter(telegramAdapter);
      } catch (error: unknown) {
        if (disposed) {
          return;
        }

        syncSession.dispose();
        unsubscribe?.();
        unsubscribe = undefined;
        clearTelegramTheme();
        console.error('Failed to initialize Telegram Mini App integration:', error);
        setAdapter(null);
        setColorScheme(null);
        setIsTelegram(false);
      }
    };

    void initTelegram();

    return () => {
      disposed = true;
      syncSession.dispose();
      unsubscribe?.();
      unsubscribe = undefined;
      clearTelegramTheme();
    };
  }, [isTelegram]);

  const value = useMemo<TelegramContextValue>(
    () => ({ isTelegram, adapter, colorScheme }),
    [isTelegram, adapter, colorScheme],
  );

  return (
    <TelegramContext.Provider value={value}>
      {children}
    </TelegramContext.Provider>
  );
};
