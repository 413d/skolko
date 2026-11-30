import type { TelegramTheme } from '../types/telegram';

const MANAGED_CSS_PROPERTIES = [
  '--background',
  '--foreground',
  '--card',
  '--card-foreground',
  '--popover',
  '--popover-foreground',
  '--primary',
  '--primary-foreground',
  '--secondary',
  '--secondary-foreground',
  '--muted',
  '--muted-foreground',
  '--accent',
  '--accent-foreground',
  '--destructive',
  '--destructive-foreground',
  '--border',
  '--input',
  '--ring',
  'color-scheme',
] as const;

export function applyTelegramTheme(
  theme: TelegramTheme,
  doc: Document | undefined = typeof document === 'undefined' ? undefined : document,
): void {
  if (!doc) {
    return;
  }

  const root = doc.documentElement;
  const entries: ReadonlyArray<readonly [string, string]> = [
    ['--background', theme.background],
    ['--foreground', theme.foreground],
    ['--card', theme.card],
    ['--card-foreground', theme.foreground],
    ['--popover', theme.card],
    ['--popover-foreground', theme.foreground],
    ['--primary', theme.primary],
    ['--primary-foreground', theme.primaryForeground],
    ['--secondary', theme.secondary],
    ['--secondary-foreground', theme.foreground],
    ['--muted', theme.muted],
    ['--muted-foreground', theme.mutedForeground],
    ['--accent', theme.secondary],
    ['--accent-foreground', theme.foreground],
    ['--destructive', theme.destructive],
    ['--destructive-foreground', theme.destructive],
    ['--border', theme.border],
    ['--input', theme.border],
    ['--ring', theme.primary],
    ['color-scheme', theme.colorScheme],
  ];

  for (const [property, value] of entries) {
    root.style.setProperty(property, value);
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
  for (const property of MANAGED_CSS_PROPERTIES) {
    style.removeProperty(property);
  }
}
