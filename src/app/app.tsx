import './app.css';

import { useCallback, useMemo } from 'react';
import { appConfig } from '@/shared/config';
import { Button, ErrorBoundary, Toaster } from '@/shared/ui';
import { ConvertPage } from '@/pages/convert';

import {
  createURLWithSharedCurrencies,
  type CustomShareHandler,
  type SharedCurrency,
} from '@/features/share-currencies';
import { ThemeToggle, useTheme } from '@/features/theming';
import {
  buildTelegramShareDialogUrl,
  createTelegramShareUrl,
  decodeStartParam,
  getStartParamFromSearch,
  type TelegramAdapter,
  type TelegramColorScheme,
} from '@/shared/lib/telegram';

import { useMobileViewport } from './hooks/use-mobile-viewport';
import { Providers } from './providers';
import { useTelegram } from './providers/telegram';

import logo from '/skolko.svg';

type TelegramUiState = {
  active: boolean;
  scheme: TelegramColorScheme | null;
  adapter: TelegramAdapter | null;
};

const DISABLED_UI_STATE: TelegramUiState = {
  active: false,
  scheme: null,
  adapter: null,
};

const useTelegramUiEnabled = (): TelegramUiState => {
  const { isTelegram, colorScheme, adapter } = useTelegram();
  return { active: isTelegram, scheme: colorScheme, adapter };
};

const useTelegramUiDisabled = (): TelegramUiState => DISABLED_UI_STATE;

const useTelegramUi = import.meta.env.VITE_ENABLE_TELEGRAM === 'true'
  ? useTelegramUiEnabled
  : useTelegramUiDisabled;

type TelegramShareState = {
  externalSharedCurrencies?: SharedCurrency[];
  onCustomShare?: CustomShareHandler;
};

const DISABLED_SHARE_STATE: TelegramShareState = {};

const useTelegramShareEnabled = (
  isTelegramActive: boolean,
  adapter: TelegramAdapter | null,
): TelegramShareState => {
  const rawStartParam = isTelegramActive
    ? (adapter?.getStartParam() ?? (typeof window !== 'undefined' ? getStartParamFromSearch(window.location.search) : undefined))
    : undefined;

  const externalSharedCurrencies = useMemo(() => {
    if (!rawStartParam) return undefined;
    const decoded = decodeStartParam(rawStartParam);
    return decoded.length > 0 ? decoded : undefined;
  }, [rawStartParam]);

  const onCustomShare = useCallback<CustomShareHandler>(
    (currencies, summary) => {
      if (!adapter || typeof adapter.openTelegramLink !== 'function') {
        return false;
      }

      const fallbackWebUrl = createURLWithSharedCurrencies(currencies);
      const shareUrl = createTelegramShareUrl(
        currencies,
        import.meta.env.VITE_TELEGRAM_APP_URL,
        fallbackWebUrl,
      );
      const dialogUrl = buildTelegramShareDialogUrl(shareUrl, summary);
      return adapter.openTelegramLink(dialogUrl);
    },
    [adapter],
  );

  if (!isTelegramActive) {
    return DISABLED_SHARE_STATE;
  }

  return {
    externalSharedCurrencies,
    onCustomShare: adapter ? onCustomShare : undefined,
  };
};

const useTelegramShareDisabled = (): TelegramShareState => DISABLED_SHARE_STATE;

const useTelegramShare = import.meta.env.VITE_ENABLE_TELEGRAM === 'true'
  ? useTelegramShareEnabled
  : useTelegramShareDisabled;

const AppContent = () => {
  const { theme } = useTheme();
  const telegramUi = useTelegramUi();
  const isTelegramActive = import.meta.env.VITE_ENABLE_TELEGRAM === 'true' && telegramUi.active;
  const telegramShare = useTelegramShare(isTelegramActive, telegramUi.adapter);

  useMobileViewport();

  return (
    <div className="app-shell">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-primary focus:text-primary-foreground focus:rounded-md focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>
      <header className="app-header border-b border-border/70 bg-background/85 px-2 py-2 sm:px-3">
        <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-3">
          <a
            href={appConfig.baseUrl}
            title={appConfig.title}
            className="shrink-0 rounded-md touch-callout-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <img className="w-9 dark:invert sm:w-10" src={logo} alt={appConfig.title} />
          </a>

          <h1 className="min-w-0 flex-1 truncate text-center text-lg font-mono font-semibold tracking-[0.16em] sm:text-xl">
            {appConfig.title}
          </h1>

          {isTelegramActive ? (
            <div className="size-9 shrink-0" aria-hidden="true" />
          ) : (
            <ErrorBoundary fallback={' '}>
              <ThemeToggle />
            </ErrorBoundary>
          )}
        </div>
      </header>
      <main id="main-content" className="app-main px-2 py-4 sm:px-3">
        <ErrorBoundary description={appConfig.isProd ? (
          <Button
            className="cursor-pointer"
            size="lg"
            onClick={() => typeof window !== 'undefined' && window.location.reload()}
          >
          Retry
          </Button>
        ) : undefined}>
          <ConvertPage
            externalSharedCurrencies={telegramShare.externalSharedCurrencies}
            onCustomShare={telegramShare.onCustomShare}
          />
        </ErrorBoundary>
      </main>
      <Toaster theme={isTelegramActive ? (telegramUi.scheme ?? 'system') : theme} />
    </div>
  );
};

type AppProps = {
  detectTelegram?: () => boolean;
  loadAdapter?: () => Promise<TelegramAdapter>;
};

export const App = (props: AppProps) => (
  <Providers {...props}>
    <AppContent />
  </Providers>
);
