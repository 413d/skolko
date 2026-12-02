import type {
  TelegramColorScheme,
  TelegramTheme,
  TelegramThemeParams,
} from './types';

type ThemeDefaults = Omit<TelegramTheme, 'colorScheme'>;

const LIGHT_DEFAULTS: ThemeDefaults = {
  background: '#ffffff',
  foreground: '#09090b',
  muted: '#f4f4f5',
  mutedForeground: '#71717a',
  primary: '#2563eb',
  primaryForeground: '#ffffff',
  secondary: '#f4f4f5',
  card: '#ffffff',
  border: '#e4e4e7',
  destructive: '#dc2626',
  destructiveForeground: '#dc2626',
};

const DARK_DEFAULTS: ThemeDefaults = {
  background: '#0f0f10',
  foreground: '#fafafa',
  muted: '#27272a',
  mutedForeground: '#a1a1aa',
  primary: '#3b82f6',
  primaryForeground: '#ffffff',
  secondary: '#27272a',
  card: '#18181b',
  border: '#27272a',
  destructive: '#dc2626',
  destructiveForeground: '#f87171',
};

const pickColor = (...candidates: Array<string | undefined>): string | undefined => {
  for (const candidate of candidates) {
    if (typeof candidate === 'string') {
      const trimmed = candidate.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }
  return undefined;
};

export function mapTelegramTheme(
  themeParams?: TelegramThemeParams,
  colorScheme?: unknown,
): TelegramTheme {
  const scheme: TelegramColorScheme = colorScheme === 'dark' ? 'dark' : 'light';
  const defaults = scheme === 'dark' ? DARK_DEFAULTS : LIGHT_DEFAULTS;
  const destructiveText = pickColor(themeParams?.destructive_text_color);

  return {
    background: pickColor(themeParams?.bg_color) ?? defaults.background,
    foreground: pickColor(themeParams?.text_color) ?? defaults.foreground,
    muted: pickColor(themeParams?.secondary_bg_color, themeParams?.bg_color) ?? defaults.muted,
    mutedForeground: pickColor(themeParams?.hint_color, themeParams?.subtitle_text_color) ?? defaults.mutedForeground,
    primary: pickColor(themeParams?.button_color) ?? defaults.primary,
    primaryForeground: pickColor(themeParams?.button_text_color) ?? defaults.primaryForeground,
    secondary: pickColor(themeParams?.secondary_bg_color, themeParams?.bg_color) ?? defaults.secondary,
    card: pickColor(themeParams?.section_bg_color, themeParams?.secondary_bg_color, themeParams?.bg_color) ?? defaults.card,
    border: pickColor(themeParams?.section_separator_color) ?? defaults.border,
    destructive: scheme === 'dark' ? defaults.destructive : (destructiveText ?? defaults.destructive),
    destructiveForeground: destructiveText ?? defaults.destructiveForeground,
    colorScheme: scheme,
  };
}
