import type { TelegramWebApp } from '../types/telegram';

type TelegramSdkModule = {
  default: TelegramWebApp;
};

let sdkPromise: Promise<TelegramWebApp> | null = null;

const defaultImporter = (): Promise<TelegramSdkModule> => import('@twa-dev/sdk');

export function loadTelegramSdk(
  importer: () => Promise<TelegramSdkModule> = defaultImporter,
): Promise<TelegramWebApp> {
  sdkPromise ??= importer()
    .then((mod) => mod.default)
    .catch((error: unknown) => {
      sdkPromise = null;
      throw error;
    });

  return sdkPromise;
}

export function resetTelegramSdkLoaderForTests(): void {
  sdkPromise = null;
}
