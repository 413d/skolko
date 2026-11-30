import type { FC, ReactNode } from 'react';
import { ThemeProvider } from '@/features/theming';
import type { TelegramAdapter } from '@/integrations/telegram';
import { TelegramProvider, useTelegram } from './providers/telegram';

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

export const Providers: FC<ProvidersProps> = ({
  children,
  detectTelegram,
  loadAdapter,
}) => (
  <TelegramProvider detectTelegram={detectTelegram} loadAdapter={loadAdapter}>
    <ThemeBridge>
      {children}
    </ThemeBridge>
  </TelegramProvider>
);
