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

export type TelegramCloudStorageRaw = {
  setItem: (key: string, value: string, callback?: (error: string | null, result?: boolean) => void) => void;
  getItem: (key: string, callback?: (error: string | null, result?: string) => void) => void;
  getItems: (keys: string[], callback?: (error: string | null, result?: Record<string, string>) => void) => void;
  removeItem: (key: string, callback?: (error: string | null, result?: boolean) => void) => void;
  removeItems: (keys: string[], callback?: (error: string | null, result?: boolean) => void) => void;
  getKeys: (callback?: (error: string | null, result?: string[]) => void) => void;
};

export type TelegramCloudStorage = {
  getKeys: () => Promise<string[]>;
  getItems: (keys: string[]) => Promise<Record<string, string>>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
  removeItems: (keys: string[]) => Promise<void>;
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
  isVersionAtLeast?: (version: string) => boolean;
  CloudStorage?: TelegramCloudStorageRaw;
};

export type TelegramAdapter = {
  readonly isAvailable: true;
  readonly cloudStorage?: TelegramCloudStorage | null;
  ready: () => void;
  getTheme: () => TelegramTheme;
  subscribeToThemeChange: (callback: (theme: TelegramTheme) => void) => () => void;
  getStartParam: () => string | undefined;
  openTelegramLink: (url: string) => boolean;
};
