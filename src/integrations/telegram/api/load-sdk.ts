import type { TelegramWebApp } from '../types/telegram';

type TelegramSdkModule = {
  default: TelegramWebApp | { default?: TelegramWebApp };
};

let sdkPromise: Promise<TelegramWebApp> | null = null;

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

const unwrapTelegramSdk = (mod: unknown): TelegramWebApp => {
  if (typeof mod === 'object' && mod !== null && 'default' in mod) {
    const first = (mod as { default?: unknown }).default;
    if (isTelegramWebApp(first)) {
      return first;
    }

    if (typeof first === 'object' && first !== null && 'default' in first) {
      const nested = (first as { default?: unknown }).default;
      if (isTelegramWebApp(nested)) {
        return nested;
      }
    }
  }

  throw new Error('Failed to resolve WebApp instance from @twa-dev/sdk module');
};

export function loadTelegramSdk(
  importer: () => Promise<TelegramSdkModule> = defaultImporter,
): Promise<TelegramWebApp> {
  sdkPromise ??= importer()
    .then(unwrapTelegramSdk)
    .catch((error: unknown) => {
      sdkPromise = null;
      throw error;
    });

  return sdkPromise;
}

export function resetTelegramSdkLoaderForTests(): void {
  sdkPromise = null;
}
