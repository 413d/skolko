import type { FC, ReactNode } from 'react';
import { ThemeProvider } from '@/features/theming';
import type { TelegramAdapter } from '@/shared/lib/telegram';
import { TelegramProvider, useTelegram } from './telegram';

type ProvidersProps = {
  children: ReactNode;
  detectTelegram?: () => boolean;
  loadAdapter?: () => Promise<TelegramAdapter>;
};

const ThemeBridge: FC<{ children: ReactNode }> = ({ children }) => {
  const { isTelegram } = useTelegram();

  return (
    <ThemeProvider disabled={isTelegram}>
      {children}
    </ThemeProvider>
  );
};

export const Providers: FC<ProvidersProps> = (props) => {
  if (import.meta.env.VITE_ENABLE_TELEGRAM !== 'true') {
    return (
      <ThemeProvider>
        {props.children}
      </ThemeProvider>
    );
  }

  return (
    <TelegramProvider detectTelegram={props.detectTelegram} loadAdapter={props.loadAdapter}>
      <ThemeBridge>
        {props.children}
      </ThemeBridge>
    </TelegramProvider>
  );
};
