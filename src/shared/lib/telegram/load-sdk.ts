import type { TelegramWebApp } from './types';

type TelegramSdkModule = {
  default: TelegramWebApp | { default?: TelegramWebApp };
};

let sdkPromise: Promise<TelegramWebApp> | null = null;
let cachedImporter: (() => Promise<TelegramSdkModule>) | null = null;

const defaultImporter = (): Promise<TelegramSdkModule> => import('@twa-dev/sdk');

const isTelegramWebApp = (value: unknown): value is TelegramWebApp => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.ready === 'function'
    && typeof candidate.onEvent === 'function'
    && typeof candidate.offEvent === 'function'
  );
};

const getDefaultExport = (value: unknown): unknown => (
  typeof value === 'object' && value !== null && 'default' in value
    ? (value as { default?: unknown }).default
    : undefined
);

const unwrapTelegramSdk = (mod: unknown): TelegramWebApp => {
  const first = getDefaultExport(mod);
  const candidate = isTelegramWebApp(first) ? first : getDefaultExport(first);
  if (isTelegramWebApp(candidate)) {
    return candidate;
  }

  throw new Error('Failed to resolve WebApp instance from @twa-dev/sdk module');
};

export function loadTelegramSdk(
  importer: () => Promise<TelegramSdkModule> = defaultImporter,
): Promise<TelegramWebApp> {
  if (importer !== cachedImporter) {
    sdkPromise = null;
    cachedImporter = importer;
  }

  sdkPromise ??= importer()
    .then(unwrapTelegramSdk)
    .catch((error: unknown) => {
      sdkPromise = null;
      cachedImporter = null;
      throw error;
    });

  return sdkPromise;
}
