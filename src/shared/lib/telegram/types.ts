export type TelegramColorScheme = 'light' | 'dark';

export type TelegramThemeParams = {
  bg_color?: string;
  text_color?: string;
  hint_color?: string;
  button_color?: string;
  button_text_color?: string;
  secondary_bg_color?: string;
  section_bg_color?: string;
  section_separator_color?: string;
  subtitle_text_color?: string;
  destructive_text_color?: string;
};

export type TelegramTheme = {
  background: string;
  foreground: string;
  muted: string;
  mutedForeground: string;
  primary: string;
  primaryForeground: string;
  secondary: string;
  card: string;
  border: string;
  destructive: string;
  destructiveForeground: string;
  colorScheme: TelegramColorScheme;
};

export type TelegramWebApp = {
  initData?: string;
  initDataUnsafe?: {
    start_param?: string;
  };
  platform?: string;
  colorScheme?: string;
  themeParams?: TelegramThemeParams;
  ready: () => void;
  openTelegramLink?: (url: string) => void;
  onEvent: (eventType: 'themeChanged', callback: () => void) => void;
  offEvent: (eventType: 'themeChanged', callback: () => void) => void;
};

export type TelegramAdapter = {
  readonly isAvailable: true;
  ready: () => void;
  getTheme: () => TelegramTheme;
  subscribeToThemeChange: (callback: (theme: TelegramTheme) => void) => () => void;
  getStartParam: () => string | undefined;
  openTelegramLink: (url: string) => boolean;
};
