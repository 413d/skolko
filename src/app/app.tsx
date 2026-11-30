import './app.css';

import { appConfig } from '@/shared/config';
import { Button, ErrorBoundary, Toaster } from '@/shared/ui';
import { ConvertPage } from '@/pages/convert';

import { ThemeToggle, useTheme } from '@/features/theming';
import type { TelegramAdapter, TelegramColorScheme } from '@/shared/lib/telegram';

import { useMobileViewport } from './hooks/use-mobile-viewport';
import { Providers } from './providers';
import { useTelegram } from './providers/telegram';

import logo from '/skolko.svg';

type TelegramUiState = {
  active: boolean;
  scheme: TelegramColorScheme | null;
};

const DISABLED_UI_STATE: TelegramUiState = {
  active: false,
  scheme: null,
};

const useTelegramUiEnabled = (): TelegramUiState => {
  const { isTelegram, colorScheme } = useTelegram();
  return { active: isTelegram, scheme: colorScheme };
};

const useTelegramUiDisabled = (): TelegramUiState => DISABLED_UI_STATE;

const useTelegramUi = import.meta.env.VITE_ENABLE_TELEGRAM === 'true'
  ? useTelegramUiEnabled
  : useTelegramUiDisabled;

const AppContent = () => {
  const { theme } = useTheme();
  const telegramUi = useTelegramUi();
  const isTelegramActive = import.meta.env.VITE_ENABLE_TELEGRAM === 'true' && telegramUi.active;

  useMobileViewport();

  return (
    <div className="app-shell">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-primary focus:text-primary-foreground focus:rounded-md focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>
      <header className="app-header border-b border-secondary/80 bg-background/90 px-2 py-2 sm:px-3">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3">
          <a href={appConfig.baseUrl} title={appConfig.title} className="shrink-0 touch-callout-none">
            <img className="w-9 dark:invert sm:w-10" src={logo} alt={appConfig.title} />
          </a>

          <h1 className="min-w-0 flex-1 truncate text-center text-lg font-mono tracking-[0.2em] sm:text-2xl">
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
          <ConvertPage />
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
