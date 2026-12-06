import type { TelegramCloudStorage, TelegramWebApp } from './types';

export const CLOUD_STORAGE_KEY_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
export const CLOUD_STORAGE_MAX_VALUE_LENGTH = 4096;
export const CLOUD_STORAGE_BATCH_SIZE = 100;

export function isValidCloudStorageKey(key: string): boolean {
  return typeof key === 'string' && CLOUD_STORAGE_KEY_PATTERN.test(key);
}

const toError = (err: unknown): Error =>
  err instanceof Error ? err : new Error(String(err));

export function createTelegramCloudStorage(webApp: TelegramWebApp): TelegramCloudStorage | null {
  if (
    typeof webApp.isVersionAtLeast !== 'function' ||
    !webApp.isVersionAtLeast('6.9') ||
    !webApp.CloudStorage
  ) {
    return null;
  }

  const raw = webApp.CloudStorage;

  return {
    getKeys(): Promise<string[]> {
      return new Promise<string[]>((resolve, reject) => {
        try {
          raw.getKeys((error, result) => {
            if (error) {
              reject(new Error(error));
              return;
            }
            resolve(result ?? []);
          });
        } catch (err) {
          reject(toError(err));
        }
      });
    },

    getItems(keys: string[]): Promise<Record<string, string>> {
      for (const key of keys) {
        if (!isValidCloudStorageKey(key)) {
          return Promise.reject(new Error(`Invalid cloud storage key: ${key}`));
        }
      }

      if (keys.length === 0) {
        return Promise.resolve({});
      }

      const uniqueKeys = Array.from(new Set(keys));
      const batches: string[][] = [];
      for (let i = 0; i < uniqueKeys.length; i += CLOUD_STORAGE_BATCH_SIZE) {
        batches.push(uniqueKeys.slice(i, i + CLOUD_STORAGE_BATCH_SIZE));
      }

      const batchPromises = batches.map((batch) =>
        new Promise<Record<string, string>>((resolve, reject) => {
          try {
            raw.getItems(batch, (error, result) => {
              if (error) {
                reject(new Error(error));
                return;
              }
              resolve(result ?? {});
            });
          } catch (err) {
            reject(toError(err));
          }
        }),
      );

      return Promise.all(batchPromises).then((results) =>
        results.reduce<Record<string, string>>(
          (acc, curr) => Object.assign(acc, curr),
          {},
        ),
      );
    },

    setItem(key: string, value: string): Promise<void> {
      if (!isValidCloudStorageKey(key)) {
        return Promise.reject(new Error(`Invalid cloud storage key: ${key}`));
      }
      if (typeof value !== 'string' || value.length > CLOUD_STORAGE_MAX_VALUE_LENGTH) {
        return Promise.reject(
          new Error(`Cloud storage value exceeds maximum length of ${String(CLOUD_STORAGE_MAX_VALUE_LENGTH)}`),
        );
      }

      return new Promise<void>((resolve, reject) => {
        try {
          raw.setItem(key, value, (error, result) => {
            if (error) {
              reject(new Error(error));
              return;
            }
            if (result === false) {
              reject(new Error(`Failed to set cloud storage key: ${key}`));
              return;
            }
            resolve();
          });
        } catch (err) {
          reject(toError(err));
        }
      });
    },

    removeItem(key: string): Promise<void> {
      if (!isValidCloudStorageKey(key)) {
        return Promise.reject(new Error(`Invalid cloud storage key: ${key}`));
      }

      return new Promise<void>((resolve, reject) => {
        try {
          raw.removeItem(key, (error, result) => {
            if (error) {
              reject(new Error(error));
              return;
            }
            if (result === false) {
              reject(new Error(`Failed to remove cloud storage key: ${key}`));
              return;
            }
            resolve();
          });
        } catch (err) {
          reject(toError(err));
        }
      });
    },

    removeItems(keys: string[]): Promise<void> {
      for (const key of keys) {
        if (!isValidCloudStorageKey(key)) {
          return Promise.reject(new Error(`Invalid cloud storage key: ${key}`));
        }
      }

      if (keys.length === 0) {
        return Promise.resolve();
      }

      const uniqueKeys = Array.from(new Set(keys));
      const batches: string[][] = [];
      for (let i = 0; i < uniqueKeys.length; i += CLOUD_STORAGE_BATCH_SIZE) {
        batches.push(uniqueKeys.slice(i, i + CLOUD_STORAGE_BATCH_SIZE));
      }

      const batchPromises = batches.map((batch) =>
        new Promise<void>((resolve, reject) => {
          try {
            raw.removeItems(batch, (error, result) => {
              if (error) {
                reject(new Error(error));
                return;
              }
              if (result === false) {
                reject(new Error('Failed to remove cloud storage keys'));
                return;
              }
              resolve();
            });
          } catch (err) {
            reject(toError(err));
          }
        }),
      );

      return Promise.all(batchPromises).then(() => undefined);
    },
  };
}
