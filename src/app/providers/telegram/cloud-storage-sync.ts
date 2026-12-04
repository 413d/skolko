import { createEvent, type EventCallable } from 'effector';

import {
  isValidCloudStorageKey,
  type TelegramAdapter,
  type TelegramCloudStorage,
} from '@/shared/lib/telegram';
import { setStorageData } from '@/shared/lib/storage';

import { DEFAULT_CURRENCY_FIAT } from '@/entities/currency';
import type { Preset, PresetId } from '@/entities/preset';

import {
  $activePresetId,
  $presets,
  ACTIVE_PRESET_STORAGE_KEY,
  createPresetFx,
  isValidPreset,
  PRESETS_STORAGE_KEY,
  presetDeleted,
  presetRenamed,
  presetSelected,
  saveActivePresetIdInStorageFx,
  savePresetsInStorageFx,
} from '@/features/preset-management';
import {
  $converterId,
  $lines,
  $rates,
  $tempMode,
  amountChanged,
  currencyChanged,
  getLinesStorageKey,
  isValidLine,
  LINES_STORAGE_KEY,
  lineAdded,
  lineDeleted,
  lineReordered,
  recalculateLines,
  saveLinesInStorageFx,
  tempLinesApplied,
  type Line,
} from '@/features/currency-convert';

export type CloudStorageSyncSession = {
  attachAdapter: (adapter: TelegramAdapter) => Promise<void>;
  dispose: () => void;
};

type Unsubscribe = () => void;

const LINES_KEY_PREFIX = `${LINES_STORAGE_KEY}-`;

type HydrationUnits = {
  presetsHydrated: EventCallable<Preset[]>;
  activePresetIdHydrated: EventCallable<PresetId | undefined>;
  converterHydrated: EventCallable<{
    converterId: PresetId | undefined;
    lines?: Line[];
  }>;
  defaultLines: Line[];
  defaultConverterLinesJson: string;
};

let hydrationUnits: HydrationUnits | null = null;

function getHydrationUnits(): HydrationUnits {
  if (hydrationUnits) {
    return hydrationUnits;
  }

  const defaultLines: Line[] = [{ currency: DEFAULT_CURRENCY_FIAT, amount: 0 }];
  const defaultConverterLinesJson = JSON.stringify(defaultLines);
  const presetsHydrated = createEvent<Preset[]>('telegramCloudPresetsHydrated');
  const activePresetIdHydrated = createEvent<PresetId | undefined>(
    'telegramCloudActivePresetHydrated',
  );
  const converterHydrated = createEvent<{
    converterId: PresetId | undefined;
    lines?: Line[];
  }>('telegramCloudConverterHydrated');

  $presets.on(presetsHydrated, (currentPresets, nextPresets) =>
    nextPresets.length === 0 && currentPresets.length === 0 ? currentPresets : nextPresets,
  );
  $activePresetId.on(activePresetIdHydrated, (_, id) => id);
  $converterId.on(converterHydrated, (_, { converterId }) => converterId);
  $lines.on(converterHydrated, (currentLines, { lines }) => lines ?? currentLines);

  hydrationUnits = {
    presetsHydrated,
    activePresetIdHydrated,
    converterHydrated,
    defaultLines,
    defaultConverterLinesJson,
  };
  return hydrationUnits;
}

const isPresetLinesStorageKey = (key: string): boolean =>
  key.startsWith(LINES_KEY_PREFIX) && key.length > LINES_KEY_PREFIX.length;

const isSyncDomainKey = (key: string): boolean =>
  key === PRESETS_STORAGE_KEY ||
  key === ACTIVE_PRESET_STORAGE_KEY ||
  key === LINES_STORAGE_KEY ||
  isPresetLinesStorageKey(key);

const parseJson = (raw: string): { ok: true; value: unknown } | { ok: false } => {
  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false };
  }
};

const parsePresets = (raw: string | undefined): Preset[] | undefined => {
  if (raw === undefined) return undefined;
  const parsed = parseJson(raw);
  if (!parsed.ok || !Array.isArray(parsed.value)) return undefined;
  const valid = parsed.value.filter(isValidPreset);
  if (parsed.value.length > 0 && valid.length === 0) return undefined;
  return valid;
};

const parseActivePresetId = (raw: string | undefined): PresetId | undefined => {
  if (raw === undefined) return undefined;
  const parsed = parseJson(raw);
  if (!parsed.ok || typeof parsed.value !== 'string' || parsed.value.length === 0) {
    return undefined;
  }
  return parsed.value;
};

const parseLines = (raw: string | undefined): Line[] | undefined => {
  if (raw === undefined) return undefined;
  const parsed = parseJson(raw);
  if (!parsed.ok || !Array.isArray(parsed.value)) return undefined;
  const valid = parsed.value.filter(isValidLine);
  if (valid.length === 0) return undefined;
  return valid;
};

const readLocalRaw = (key: string): string | undefined => {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem(key);
    return typeof raw === 'string' ? raw : undefined;
  } catch {
    return undefined;
  }
};

const discoverLocalSyncKeys = (): string[] => {
  const keys = new Set<string>([
    PRESETS_STORAGE_KEY,
    ACTIVE_PRESET_STORAGE_KEY,
    LINES_STORAGE_KEY,
  ]);

  const storedPresets = parsePresets(readLocalRaw(PRESETS_STORAGE_KEY));
  if (storedPresets) {
    for (const preset of storedPresets) {
      const presetKey = getLinesStorageKey(preset.id);
      if (isPresetLinesStorageKey(presetKey)) {
        keys.add(presetKey);
      }
    }
  }

  if (typeof window !== 'undefined') {
    try {
      const storage = window.localStorage;
      if (typeof storage.length === 'number' && typeof storage.key === 'function') {
        for (let i = 0; i < storage.length; i += 1) {
          const key = storage.key(i);
          if (typeof key === 'string' && isSyncDomainKey(key)) {
            keys.add(key);
          }
        }
      }
    } catch {
      // Ignore localStorage enumeration failures
    }
  }

  return Array.from(keys);
};

const snapshotLocalSyncEntries = (): Map<string, string> => {
  const snapshot = new Map<string, string>();
  for (const key of discoverLocalSyncKeys()) {
    const raw = readLocalRaw(key);
    if (raw === undefined) continue;
    if (key === PRESETS_STORAGE_KEY) {
      const parsed = parsePresets(raw);
      if (parsed !== undefined) snapshot.set(key, JSON.stringify(parsed));
    } else if (key === ACTIVE_PRESET_STORAGE_KEY) {
      const parsed = parseActivePresetId(raw);
      if (parsed !== undefined) snapshot.set(key, JSON.stringify(parsed));
    } else if (key === LINES_STORAGE_KEY || isPresetLinesStorageKey(key)) {
      const parsed = parseLines(raw);
      if (parsed !== undefined) snapshot.set(key, JSON.stringify(parsed));
    }
  }
  return snapshot;
};

const isNonTrivialLocalData = (
  snapshot: Map<string, string>,
  defaultConverterLinesJson: string,
): boolean => {
  const presets = parsePresets(snapshot.get(PRESETS_STORAGE_KEY));
  if (presets && presets.length > 0) return true;

  const activePresetId = parseActivePresetId(snapshot.get(ACTIVE_PRESET_STORAGE_KEY));
  if (activePresetId !== undefined) return true;

  for (const key of snapshot.keys()) {
    if (isPresetLinesStorageKey(key)) return true;
  }

  const defaultLinesRaw = snapshot.get(LINES_STORAGE_KEY);
  if (defaultLinesRaw !== undefined && defaultLinesRaw !== defaultConverterLinesJson) {
    return true;
  }

  return false;
};

const writeLocalJson = (key: string, serialized: string): void => {
  const parsed = parseJson(serialized);
  if (parsed.ok) {
    setStorageData(key, parsed.value);
  }
};

export function createCloudStorageSyncSession(options?: {
  warn?: (...args: unknown[]) => void;
}): CloudStorageSyncSession {
  const {
    presetsHydrated,
    activePresetIdHydrated,
    converterHydrated,
    defaultLines,
    defaultConverterLinesJson,
  } = getHydrationUnits();
  const warn = options?.warn ?? console.warn.bind(console);
  const initialSnapshot = snapshotLocalSyncEntries();
  const hasInitialNonTrivialData = isNonTrivialLocalData(
    initialSnapshot,
    defaultConverterLinesJson,
  );

  let disposed = false;
  let hasUserEdited = false;
  let cloudStorage: TelegramCloudStorage | null = null;
  const lastSyncedValues = new Map<string, string>();
  const keyQueues = new Map<string, Promise<void>>();
  const unsubscribers: Unsubscribe[] = [];

  const isDisposed = (): boolean => disposed;

  const markEdited = () => {
    hasUserEdited = true;
  };

  unsubscribers.push(
    lineAdded.watch(markEdited),
    lineDeleted.watch(markEdited),
    lineReordered.watch(markEdited),
    currencyChanged.watch(markEdited),
    amountChanged.watch(markEdited),
    tempLinesApplied.watch(markEdited),
    createPresetFx.watch(markEdited),
    presetRenamed.watch(markEdited),
    presetDeleted.watch(markEdited),
    presetSelected.watch(markEdited),
  );

  const enqueueKeyOperation = (
    key: string,
    operation: () => Promise<void>,
  ): Promise<void> => {
    const prev = keyQueues.get(key) ?? Promise.resolve();
    const next = prev.then(operation, operation);
    const tracked = next.finally(() => {
      if (keyQueues.get(key) === tracked) {
        keyQueues.delete(key);
      }
    });
    keyQueues.set(key, tracked);
    return tracked;
  };

  const syncSetItem = (key: string, serialized: string): Promise<void> => {
    if (isDisposed() || !cloudStorage) return Promise.resolve();
    return enqueueKeyOperation(key, async () => {
      if (isDisposed() || !cloudStorage) return;
      if (lastSyncedValues.get(key) === serialized) return;
      try {
        await cloudStorage.setItem(key, serialized);
        if (!isDisposed()) {
          lastSyncedValues.set(key, serialized);
        }
      } catch (error) {
        warn(`Failed to sync CloudStorage key "${key}":`, error);
      }
    });
  };

  const syncRemoveItem = (key: string): Promise<void> => {
    if (isDisposed() || !cloudStorage) return Promise.resolve();
    return enqueueKeyOperation(key, async () => {
      if (isDisposed() || !cloudStorage) return;
      if (!lastSyncedValues.has(key)) return;
      try {
        await cloudStorage.removeItem(key);
        if (!isDisposed()) {
          lastSyncedValues.delete(key);
        }
      } catch (error) {
        warn(`Failed to remove CloudStorage key "${key}":`, error);
      }
    });
  };

  unsubscribers.push(
    savePresetsInStorageFx.done.watch(({ params }) => {
      void syncSetItem(PRESETS_STORAGE_KEY, JSON.stringify(params));
    }),
    saveActivePresetIdInStorageFx.done.watch(({ params }) => {
      if (params === undefined) {
        void syncRemoveItem(ACTIVE_PRESET_STORAGE_KEY);
      } else {
        void syncSetItem(ACTIVE_PRESET_STORAGE_KEY, JSON.stringify(params));
      }
    }),
    saveLinesInStorageFx.done.watch(({ params }) => {
      const key = getLinesStorageKey(params.converterId);
      if (!isValidCloudStorageKey(key)) return;
      if (params.lines === undefined) {
        void syncRemoveItem(key);
      } else {
        void syncSetItem(key, JSON.stringify(params.lines));
      }
    }),
  );

  const attachAdapter = async (adapter: TelegramAdapter): Promise<void> => {
    if (isDisposed() || !adapter.cloudStorage) return;
    const storage = adapter.cloudStorage;

    try {
      const allKeys = await storage.getKeys();
      if (isDisposed()) return;

      const syncCloudKeys = allKeys.filter(
        (key) => isSyncDomainKey(key) && isValidCloudStorageKey(key),
      );
      const cloudItems = syncCloudKeys.length > 0
        ? await storage.getItems(syncCloudKeys)
        : {};
      if (isDisposed()) return;

      // Branch A: user edited locally before CloudStorage hydration completed
      if (hasUserEdited) {
        const currentPresets = $presets.getState();
        const currentPresetIds = new Set(currentPresets.map((preset) => preset.id));
        const currentActivePresetId = $activePresetId.getState();
        const currentConverterId = $converterId.getState();
        const currentLines = $lines.getState();
        const isTempMode = $tempMode.getState();
        const currentLocalSnapshot = snapshotLocalSyncEntries();

        const localStateMap = new Map<string, string>();
        if (
          currentPresets.length > 0 ||
          currentLocalSnapshot.has(PRESETS_STORAGE_KEY) ||
          PRESETS_STORAGE_KEY in cloudItems
        ) {
          localStateMap.set(PRESETS_STORAGE_KEY, JSON.stringify(currentPresets));
        }

        if (
          currentActivePresetId !== undefined &&
          currentPresetIds.has(currentActivePresetId)
        ) {
          localStateMap.set(ACTIVE_PRESET_STORAGE_KEY, JSON.stringify(currentActivePresetId));
        }

        const defaultSnapshot = currentLocalSnapshot.get(LINES_STORAGE_KEY);
        if (defaultSnapshot !== undefined) {
          localStateMap.set(LINES_STORAGE_KEY, defaultSnapshot);
        }

        for (const [key, value] of currentLocalSnapshot.entries()) {
          if (isPresetLinesStorageKey(key)) {
            const presetId = key.slice(LINES_KEY_PREFIX.length);
            if (currentPresetIds.has(presetId)) {
              localStateMap.set(key, value);
            }
          }
        }

        if (!isTempMode && currentLines !== undefined) {
          const activeKey = getLinesStorageKey(currentConverterId);
          if (
            isValidCloudStorageKey(activeKey) &&
            (currentConverterId === undefined || currentPresetIds.has(currentConverterId))
          ) {
            localStateMap.set(activeKey, JSON.stringify(currentLines));
          }
        }

        const staleCloudKeys = syncCloudKeys.filter((key) => !localStateMap.has(key));
        const staleCloudKeySet = new Set(staleCloudKeys);

        lastSyncedValues.clear();
        for (const key of syncCloudKeys) {
          if (!staleCloudKeySet.has(key)) {
            const cloudValue = cloudItems[key];
            if (typeof cloudValue === 'string') {
              lastSyncedValues.set(key, cloudValue);
            }
          }
        }

        const pendingPromises: Array<Promise<void>> = [];

        if (staleCloudKeys.length > 0) {
          let sharedRemovePromise: Promise<void> | null = null;
          const runSharedRemove = (): Promise<void> => {
            sharedRemovePromise ??= (async () => {
              if (isDisposed()) return;
              try {
                await storage.removeItems(staleCloudKeys);
                if (!isDisposed()) {
                  for (const key of staleCloudKeys) {
                    lastSyncedValues.delete(key);
                  }
                }
              } catch (error) {
                warn('Failed to remove stale CloudStorage keys:', error);
              }
            })();
            return sharedRemovePromise;
          };

          for (const key of staleCloudKeys) {
            pendingPromises.push(enqueueKeyOperation(key, runSharedRemove));
          }
        }

        for (const [key, serialized] of localStateMap.entries()) {
          writeLocalJson(key, serialized);
        }

        cloudStorage = storage;

        for (const [key, serialized] of localStateMap.entries()) {
          if (cloudItems[key] !== serialized && isValidCloudStorageKey(key)) {
            pendingPromises.push(syncSetItem(key, serialized));
          }
        }

        await Promise.all(pendingPromises);
        return;
      }

      // Parse CloudStorage sync domain entries
      const cloudPresets = parsePresets(cloudItems[PRESETS_STORAGE_KEY]);
      const cloudPresetIds = new Set((cloudPresets ?? []).map((preset) => preset.id));
      const rawCloudActivePresetId = parseActivePresetId(
        cloudItems[ACTIVE_PRESET_STORAGE_KEY],
      );
      const cloudActivePresetId =
        rawCloudActivePresetId !== undefined && cloudPresetIds.has(rawCloudActivePresetId)
          ? rawCloudActivePresetId
          : undefined;
      const cloudDefaultLines = parseLines(cloudItems[LINES_STORAGE_KEY]);

      const validCloudPresetLines = new Map<string, Line[]>();
      const orphanedCloudKeys: string[] = [];

      if (ACTIVE_PRESET_STORAGE_KEY in cloudItems && cloudActivePresetId === undefined) {
        orphanedCloudKeys.push(ACTIVE_PRESET_STORAGE_KEY);
      }

      for (const key of syncCloudKeys) {
        if (!isPresetLinesStorageKey(key)) continue;
        const presetId = key.slice(LINES_KEY_PREFIX.length);
        if (!cloudPresetIds.has(presetId)) {
          orphanedCloudKeys.push(key);
          continue;
        }
        const parsedLines = parseLines(cloudItems[key]);
        if (parsedLines !== undefined) {
          validCloudPresetLines.set(key, parsedLines);
        }
      }

      const hasValidCloudData =
        cloudPresets !== undefined ||
        cloudDefaultLines !== undefined ||
        validCloudPresetLines.size > 0;

      // Branch B: CloudStorage has valid domain data -> Cloud wins
      if (hasValidCloudData) {
        const validCloudMap = new Map<string, string>();
        if (cloudPresets !== undefined) {
          validCloudMap.set(PRESETS_STORAGE_KEY, JSON.stringify(cloudPresets));
        }
        if (cloudActivePresetId !== undefined) {
          validCloudMap.set(ACTIVE_PRESET_STORAGE_KEY, JSON.stringify(cloudActivePresetId));
        }
        if (cloudDefaultLines !== undefined) {
          validCloudMap.set(LINES_STORAGE_KEY, JSON.stringify(cloudDefaultLines));
        }
        for (const [key, lines] of validCloudPresetLines.entries()) {
          validCloudMap.set(key, JSON.stringify(lines));
        }

        for (const localKey of discoverLocalSyncKeys()) {
          if (!validCloudMap.has(localKey)) {
            setStorageData(localKey, undefined);
          }
        }
        for (const [key, serialized] of validCloudMap.entries()) {
          writeLocalJson(key, serialized);
        }

        lastSyncedValues.clear();
        for (const [key, serialized] of validCloudMap.entries()) {
          lastSyncedValues.set(key, serialized);
        }

        const activeConverterId = cloudActivePresetId;
        const activeConverterKey = getLinesStorageKey(activeConverterId);
        const activeRawLines = activeConverterId !== undefined
          ? (validCloudPresetLines.get(activeConverterKey) ?? [])
          : (cloudDefaultLines ?? []);
        const rates = $rates.getState();
        const hydratedLines = activeRawLines.length === 0
          ? defaultLines
          : (rates ? recalculateLines(activeRawLines, rates) : activeRawLines);

        const isTempMode = $tempMode.getState();
        if (!isTempMode && isValidCloudStorageKey(activeConverterKey)) {
          lastSyncedValues.set(activeConverterKey, JSON.stringify(hydratedLines));
        }
        if (cloudPresets === undefined && $presets.getState().length > 0) {
          lastSyncedValues.set(PRESETS_STORAGE_KEY, '[]');
        }

        cloudStorage = storage;

        presetsHydrated(cloudPresets ?? []);
        activePresetIdHydrated(cloudActivePresetId);
        if (isTempMode) {
          converterHydrated({ converterId: activeConverterId });
        } else {
          converterHydrated({ converterId: activeConverterId, lines: hydratedLines });
        }

        if (orphanedCloudKeys.length > 0) {
          try {
            await storage.removeItems(orphanedCloudKeys);
          } catch (error) {
            warn('Failed to remove orphaned CloudStorage keys:', error);
          }
        }
        return;
      }

      // Branch C: CloudStorage has no valid domain data
      cloudStorage = storage;
      lastSyncedValues.clear();

      if (hasInitialNonTrivialData) {
        const migrationPromises: Array<Promise<void>> = [];
        for (const [key, serialized] of initialSnapshot.entries()) {
          if (isValidCloudStorageKey(key)) {
            migrationPromises.push(syncSetItem(key, serialized));
          }
        }
        await Promise.all(migrationPromises);
      } else {
        lastSyncedValues.set(LINES_STORAGE_KEY, defaultConverterLinesJson);
      }
    } catch (error) {
      warn('Failed to initialize CloudStorage sync session:', error);
    }
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    cloudStorage = null;
    for (const unsubscribe of unsubscribers) {
      unsubscribe();
    }
    unsubscribers.length = 0;
  };

  return {
    attachAdapter,
    dispose,
  };
}
