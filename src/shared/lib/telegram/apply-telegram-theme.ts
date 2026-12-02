import type { TelegramTheme } from './types';

const CSS_VAR_BINDINGS: ReadonlyArray<readonly [string, keyof TelegramTheme]> = [
  ['--background', 'background'],
  ['--foreground', 'foreground'],
  ['--card', 'card'],
  ['--card-foreground', 'foreground'],
  ['--popover', 'card'],
  ['--popover-foreground', 'foreground'],
  ['--primary', 'primary'],
  ['--primary-foreground', 'primaryForeground'],
  ['--secondary', 'secondary'],
  ['--secondary-foreground', 'foreground'],
  ['--muted', 'muted'],
  ['--muted-foreground', 'mutedForeground'],
  ['--accent', 'secondary'],
  ['--accent-foreground', 'foreground'],
  ['--destructive', 'destructive'],
  ['--destructive-foreground', 'destructiveForeground'],
  ['--border', 'border'],
  ['--input', 'border'],
  ['--ring', 'primary'],
  ['color-scheme', 'colorScheme'],
];

export function applyTelegramTheme(
  theme: TelegramTheme,
  doc: Document | undefined = typeof document === 'undefined' ? undefined : document,
): void {
  if (!doc) {
    return;
  }

  const root = doc.documentElement;
  for (const [property, key] of CSS_VAR_BINDINGS) {
    root.style.setProperty(property, theme[key]);
  }

  root.classList.remove('light', 'dark');
  root.classList.add(theme.colorScheme);
  root.dataset.theme = theme.colorScheme;
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.background);
}

export function clearTelegramTheme(
  doc: Document | undefined = typeof document === 'undefined' ? undefined : document,
): void {
  if (!doc) {
    return;
  }

  const { style } = doc.documentElement;
  for (const [property] of CSS_VAR_BINDINGS) {
    style.removeProperty(property);
  }
}
