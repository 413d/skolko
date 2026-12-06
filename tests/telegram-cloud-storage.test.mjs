import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestViteServer } from './helpers/vite-loader.mjs';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function installTestStorage({ initialLocal = {}, minimalStub = false } = {}) {
  const map = new Map(Object.entries(initialLocal));
  const prevWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

  const localStorageStub = {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };

  if (!minimalStub) {
    Object.defineProperty(localStorageStub, 'length', {
      get() {
        return map.size;
      },
      enumerable: true,
    });
    localStorageStub.key = (index) => Array.from(map.keys())[index] ?? null;
  }

  const fakeWin = {
    localStorage: localStorageStub,
  };

  Object.defineProperty(globalThis, 'window', {
    value: fakeWin,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: localStorageStub,
    configurable: true,
    writable: true,
  });

  const restore = () => {
    if (prevWindowDesc) {
      Object.defineProperty(globalThis, 'window', prevWindowDesc);
    } else {
      delete globalThis.window;
    }
    if (prevStorageDesc) {
      Object.defineProperty(globalThis, 'localStorage', prevStorageDesc);
    } else {
      delete globalThis.localStorage;
    }
  };

  return { map, restore };
}

function createFakeCloudStorage(initialData = {}, hooks = {}) {
  const store = new Map(Object.entries(initialData));
  const calls = {
    getKeys: 0,
    getItems: [],
    setItem: [],
    removeItem: [],
    removeItems: [],
  };

  const cloudStorage = {
    async getKeys() {
      calls.getKeys += 1;
      if (hooks.getKeys) {
        return hooks.getKeys(store);
      }
      return Array.from(store.keys());
    },
    async getItems(keys) {
      calls.getItems.push([...keys]);
      if (hooks.getItems) {
        return hooks.getItems(keys, store);
      }
      const result = {};
      for (const key of keys) {
        if (store.has(key)) {
          result[key] = store.get(key);
        }
      }
      return result;
    },
    async setItem(key, value) {
      calls.setItem.push({ key, value });
      if (hooks.setItem) {
        await hooks.setItem(key, value, store);
      }
      store.set(key, value);
    },
    async removeItem(key) {
      calls.removeItem.push(key);
      if (hooks.removeItem) {
        await hooks.removeItem(key, store);
      }
      store.delete(key);
    },
    async removeItems(keys) {
      calls.removeItems.push([...keys]);
      if (hooks.removeItems) {
        await hooks.removeItems(keys, store);
      }
      for (const key of keys) {
        store.delete(key);
      }
    },
  };

  const adapter = {
    isAvailable: true,
    cloudStorage,
    ready() {},
    getTheme() {
      return {
        background: '#ffffff',
        foreground: '#000000',
        muted: '#f4f4f5',
        mutedForeground: '#71717a',
        primary: '#2563eb',
        primaryForeground: '#ffffff',
        secondary: '#f4f4f5',
        card: '#ffffff',
        border: '#e4e4e7',
        destructive: '#dc2626',
        destructiveForeground: '#dc2626',
        colorScheme: 'light',
      };
    },
    subscribeToThemeChange() {
      return () => {};
    },
    getStartParam() {
      return undefined;
    },
    openTelegramLink() {
      return false;
    },
  };

  return { store, calls, cloudStorage, adapter };
}

async function loadSyncTestModules(server) {
  const [syncMod, presetsMod, converterMod, converterInternalMod, ratesMod] = await Promise.all([
    server.ssrLoadModule('/src/app/providers/telegram/cloud-storage-sync.ts'),
    server.ssrLoadModule('/src/features/preset-management/index.ts'),
    server.ssrLoadModule('/src/features/currency-convert/index.ts'),
    server.ssrLoadModule('/src/features/currency-convert/model/converter.ts'),
    server.ssrLoadModule('/src/features/currency-convert/model/rates.ts'),
  ]);

  return {
    createCloudStorageSyncSession: syncMod.createCloudStorageSyncSession,
    presets: presetsMod,
    converter: converterMod,
    converterInternal: converterInternalMod,
    rates: ratesMod,
  };
}

describe('Telegram CloudStorage sync session', () => {
  test('1. Cold-start Cloud wins + rate recalculation + stale cleanup + zero echo-write', async (t) => {
    const ratesCache = JSON.stringify({
      rates: { USD: 1, EUR: 0.9 },
      timestamp: Date.now(),
    });
    const storageEnv = installTestStorage({
      minimalStub: true,
      initialLocal: {
        'exchange-rates': ratesCache,
        presets: JSON.stringify([{ id: 'old', name: 'Old Preset' }]),
        'active-preset-id': JSON.stringify('old'),
        'converter-lines': JSON.stringify([{ currency: 'USD', amount: 10 }]),
        'converter-lines-old': JSON.stringify([{ currency: 'USD', amount: 10 }]),
      },
    });
    t.after(storageEnv.restore);

    const server = await createTestViteServer(t);
    const { createCloudStorageSyncSession, presets, converter, rates } =
      await loadSyncTestModules(server);

    rates.ratesInited();
    assert.deepStrictEqual(converter.$rates.getState(), { USD: 1, EUR: 0.9 });

    const { store: cloudStore, calls, adapter } = createFakeCloudStorage({
      presets: JSON.stringify([{ id: 'p1', name: 'Trip' }]),
      'active-preset-id': JSON.stringify('p1'),
      'converter-lines': JSON.stringify([{ currency: 'USD', amount: 50 }]),
      'converter-lines-p1': JSON.stringify([
        { currency: 'USD', amount: 100 },
        { currency: 'EUR', amount: 1 },
      ]),
      'converter-lines-ghost': JSON.stringify([{ currency: 'USD', amount: 5 }]),
      other_feature_key: 'keep-me',
    });

    const session = createCloudStorageSyncSession();
    t.after(() => session.dispose());

    await session.attachAdapter(adapter);

    assert.deepStrictEqual(presets.$presets.getState(), [{ id: 'p1', name: 'Trip' }]);
    assert.strictEqual(presets.$activePresetId.getState(), 'p1');
    assert.strictEqual(converter.$converterId.getState(), 'p1');
    assert.deepStrictEqual(converter.$lines.getState(), [
      { currency: 'USD', amount: 100 },
      { currency: 'EUR', amount: 90 },
    ]);

    assert.strictEqual(storageEnv.map.has('converter-lines-old'), false);
    assert.strictEqual(storageEnv.map.get('exchange-rates'), ratesCache);
    assert.deepStrictEqual(calls.removeItems, [['converter-lines-ghost']]);
    assert.strictEqual(cloudStore.has('converter-lines-ghost'), false);
    assert.strictEqual(cloudStore.get('other_feature_key'), 'keep-me');
    assert.strictEqual(cloudStore.has('exchange-rates'), false);

    // Wait past the 1000ms debounce to confirm zero echo-write
    await delay(1150);
    assert.strictEqual(calls.setItem.length, 0);
  });

  test('2. Cold-start empty Cloud + existing custom localStorage performs one-time migration', async (t) => {
    const customLines = [
      { currency: 'EUR', amount: 25 },
      { currency: 'USD', amount: 27 },
    ];
    const customPresets = [{ id: 'p1', name: 'Work' }];
    const storageEnv = installTestStorage({
      minimalStub: true,
      initialLocal: {
        presets: JSON.stringify(customPresets),
        'active-preset-id': JSON.stringify('p1'),
        'converter-lines': JSON.stringify(customLines),
        'converter-lines-p1': JSON.stringify([{ currency: 'USD', amount: 42 }]),
      },
    });
    t.after(storageEnv.restore);

    const server = await createTestViteServer(t);
    const { createCloudStorageSyncSession } = await loadSyncTestModules(server);

    const { store: cloudStore, calls, adapter } = createFakeCloudStorage();
    const session = createCloudStorageSyncSession();
    t.after(() => session.dispose());

    await session.attachAdapter(adapter);

    assert.strictEqual(calls.setItem.length, 4);
    assert.strictEqual(cloudStore.get('presets'), JSON.stringify(customPresets));
    assert.strictEqual(cloudStore.get('active-preset-id'), JSON.stringify('p1'));
    assert.strictEqual(cloudStore.get('converter-lines'), JSON.stringify(customLines));
    assert.strictEqual(
      cloudStore.get('converter-lines-p1'),
      JSON.stringify([{ currency: 'USD', amount: 42 }]),
    );

    await delay(1150);
    assert.strictEqual(calls.setItem.length, 4);
  });

  test('3. Cold-start empty Cloud + untouched default first launch writes 0 items, then syncs first lineAdded', async (t) => {
    const storageEnv = installTestStorage();
    t.after(storageEnv.restore);

    const server = await createTestViteServer(t);
    const { createCloudStorageSyncSession, converter, converterInternal } =
      await loadSyncTestModules(server);

    const { store: cloudStore, calls, adapter } = createFakeCloudStorage();
    const session = createCloudStorageSyncSession();
    t.after(() => session.dispose());

    const testRates = { USD: 1, EUR: 0.9 };
    // Initial converter setup writes default [{"currency":"USD","amount":0}]
    converterInternal.converterUpdated({ rates: testRates });
    await session.attachAdapter(adapter);

    await delay(1150);
    assert.strictEqual(calls.setItem.length, 0);

    // User's first lineAdded should sync after debounce
    converter.lineAdded(testRates);
    await delay(1150);

    assert.strictEqual(calls.setItem.length, 1);
    assert.strictEqual(calls.setItem[0].key, 'converter-lines');
    const synced = JSON.parse(cloudStore.get('converter-lines'));
    assert.strictEqual(synced.length, 2);
    assert.strictEqual(synced[0].currency, 'USD');
    assert.strictEqual(synced[1].currency, 'EUR');
  });

  test('4. Corrupt Cloud JSON safety: all-corrupt cloud preserves & migrates localStorage; partial-corrupt hydrates valid keys', async (t) => {
    // Part A: all sync keys in CloudStorage are corrupt/wrong-typed
    {
      const customLines = [
        { currency: 'EUR', amount: 25 },
        { currency: 'USD', amount: 27 },
      ];
      const storageEnv = installTestStorage({
        initialLocal: {
          presets: JSON.stringify([{ id: 'local1', name: 'Saved' }]),
          'converter-lines': JSON.stringify(customLines),
        },
      });

      try {
        const server = await createTestViteServer(t);
        const { createCloudStorageSyncSession, presets } = await loadSyncTestModules(server);

        const { store: cloudStore, adapter } = createFakeCloudStorage({
          presets: '{broken',
          'converter-lines': '[]',
        });

        const session = createCloudStorageSyncSession();
        await session.attachAdapter(adapter);

        try {
          assert.deepStrictEqual(presets.$presets.getState(), [{ id: 'local1', name: 'Saved' }]);
          assert.strictEqual(storageEnv.map.get('converter-lines'), JSON.stringify(customLines));
          assert.strictEqual(
            cloudStore.get('presets'),
            JSON.stringify([{ id: 'local1', name: 'Saved' }]),
          );
          assert.strictEqual(cloudStore.get('converter-lines'), JSON.stringify(customLines));
        } finally {
          session.dispose();
        }
      } finally {
        storageEnv.restore();
      }
    }

    // Part B: valid presets + converter-lines, corrupt converter-lines-p1
    {
      const storageEnv = installTestStorage();
      try {
        const server = await createTestViteServer(t);
        const { createCloudStorageSyncSession, presets, converter } =
          await loadSyncTestModules(server);

        const { adapter } = createFakeCloudStorage({
          presets: JSON.stringify([{ id: 'p1', name: 'Trip' }]),
          'converter-lines': JSON.stringify([{ currency: 'USD', amount: 50 }]),
          'converter-lines-p1': '{broken',
        });

        const session = createCloudStorageSyncSession();
        await session.attachAdapter(adapter);

        try {
          assert.deepStrictEqual(presets.$presets.getState(), [{ id: 'p1', name: 'Trip' }]);
          assert.deepStrictEqual(converter.$lines.getState(), [{ currency: 'USD', amount: 50 }]);
          assert.strictEqual(
            storageEnv.map.get('converter-lines'),
            JSON.stringify([{ currency: 'USD', amount: 50 }]),
          );
          assert.strictEqual(storageEnv.map.has('converter-lines-p1'), false);
          await delay(1150);
        } finally {
          session.dispose();
        }
      } finally {
        storageEnv.restore();
      }
    }
  });

  test('5. Early user edit before attachAdapter preserves local state, pushes to CloudStorage, and removes stale cloud keys', async (t) => {
    const storageEnv = installTestStorage();
    t.after(storageEnv.restore);

    const server = await createTestViteServer(t);
    const { createCloudStorageSyncSession, presets, converter } =
      await loadSyncTestModules(server);

    const { store: cloudStore, calls, adapter } = createFakeCloudStorage({
      presets: JSON.stringify([{ id: 'old-cloud', name: 'Old Cloud' }]),
      'active-preset-id': JSON.stringify('old-cloud'),
      'converter-lines': JSON.stringify([{ currency: 'USD', amount: 5 }]),
      'converter-lines-old-cloud': JSON.stringify([{ currency: 'USD', amount: 5 }]),
    });

    const session = createCloudStorageSyncSession();
    t.after(() => session.dispose());

    // User edits before attachAdapter (before debounces flush to localStorage)
    const created = await presets.createPresetFx('NewTrip');
    presets.presetSelected(created.id);
    converter.lineAdded({ USD: 1, EUR: 0.9 });

    await session.attachAdapter(adapter);

    assert.deepStrictEqual(presets.$presets.getState(), [created]);
    assert.strictEqual(presets.$activePresetId.getState(), created.id);
    assert.deepStrictEqual(converter.$lines.getState(), [{ currency: 'USD', amount: 1 }]);

    assert.strictEqual(cloudStore.get('presets'), JSON.stringify([created]));
    assert.strictEqual(cloudStore.get('active-preset-id'), JSON.stringify(created.id));
    assert.strictEqual(
      cloudStore.get('converter-lines'),
      JSON.stringify([{ currency: 'USD', amount: 1 }]),
    );
    assert.deepStrictEqual(calls.removeItems, [['converter-lines-old-cloud']]);
    assert.strictEqual(cloudStore.has('converter-lines-old-cloud'), false);
    await delay(1150);
  });

  test('6. $tempMode (?c=...) preservation: cloud hydration updates localStorage/presets without overwriting $lines', async (t) => {
    const storageEnv = installTestStorage();
    t.after(storageEnv.restore);

    const server = await createTestViteServer(t);
    const { createCloudStorageSyncSession, presets, converter, converterInternal } =
      await loadSyncTestModules(server);

    const cloudP1Lines = [{ currency: 'EUR', amount: 42 }];
    const { adapter } = createFakeCloudStorage({
      presets: JSON.stringify([{ id: 'p1', name: 'Trip' }]),
      'active-preset-id': JSON.stringify('p1'),
      'converter-lines-p1': JSON.stringify(cloudP1Lines),
    });

    converterInternal.tempLinesProvided([{ currency: 'GBP', amount: 10 }]);
    assert.strictEqual(converter.$tempMode.getState(), true);

    const session = createCloudStorageSyncSession();
    t.after(() => session.dispose());

    await session.attachAdapter(adapter);

    assert.deepStrictEqual(presets.$presets.getState(), [{ id: 'p1', name: 'Trip' }]);
    assert.strictEqual(presets.$activePresetId.getState(), 'p1');
    assert.strictEqual(converter.$tempMode.getState(), true);
    assert.deepStrictEqual(converter.$lines.getState(), [{ currency: 'GBP', amount: 10 }]);
    assert.strictEqual(storageEnv.map.get('converter-lines-p1'), JSON.stringify(cloudP1Lines));

    // Clearing temp lines loads the cloud-hydrated lines
    converterInternal.tempLinesCleared({});
    await delay(20);
    assert.strictEqual(converter.$tempMode.getState(), false);
    assert.deepStrictEqual(converter.$lines.getState(), cloudP1Lines);
    await delay(1150);
  });

  test('7. Outbound mutations, deletions, error isolation & recovery, and dispose() abort', async (t) => {
    // Part A & B: outbound updates, deletions, and error recovery
    {
      const storageEnv = installTestStorage();
      try {
        const server = await createTestViteServer(t);
        const { createCloudStorageSyncSession, presets, converter, converterInternal } =
          await loadSyncTestModules(server);

        const warnings = [];
        let failNextSetItem = false;
        const { store: cloudStore, calls, adapter } = createFakeCloudStorage(
          {
            presets: JSON.stringify([{ id: 'p1', name: 'Trip' }]),
            'active-preset-id': JSON.stringify('p1'),
            'converter-lines-p1': JSON.stringify([{ currency: 'USD', amount: 10 }]),
          },
          {
            async setItem(key, value) {
              if (failNextSetItem || value.length > 4096) {
                failNextSetItem = false;
                throw new Error(`setItem rejected for ${key}`);
              }
            },
          },
        );

        const session = createCloudStorageSyncSession({
          warn: (...args) => warnings.push(args),
        });

        try {
          await session.attachAdapter(adapter);

          // Outbound update via savePresetsInStorageFx
          const renamed = [{ id: 'p1', name: 'Renamed Trip' }];
          await presets.savePresetsInStorageFx(renamed);
          await delay(20);
          assert.strictEqual(cloudStore.get('presets'), JSON.stringify(renamed));

          // Outbound deletion via converterDeleted -> saveLinesInStorageFx({ lines: undefined, converterId: 'p1' })
          converterInternal.converterDeleted({ converterId: 'p1' });
          await delay(20);
          assert.strictEqual(calls.removeItem.includes('converter-lines-p1'), true);
          assert.strictEqual(cloudStore.has('converter-lines-p1'), false);

          // Outbound deletion via saveActivePresetIdInStorageFx(undefined)
          await presets.saveActivePresetIdInStorageFx(undefined);
          await delay(20);
          assert.strictEqual(calls.removeItem.includes('active-preset-id'), true);
          assert.strictEqual(cloudStore.has('active-preset-id'), false);

          // Error isolation & recovery: failed setItem logs warn, does not cache failed value, allows retry
          const failedLines = [{ currency: 'USD', amount: 999 }];
          failNextSetItem = true;
          await converter.saveLinesInStorageFx({ lines: failedLines, converterId: undefined });
          await delay(20);
          assert.strictEqual(warnings.length, 1);
          assert.strictEqual(cloudStore.has('converter-lines'), false);

          // Subsequent write of same or new value succeeds
          await converter.saveLinesInStorageFx({ lines: failedLines, converterId: undefined });
          await delay(20);
          assert.strictEqual(cloudStore.get('converter-lines'), JSON.stringify(failedLines));
          await delay(1150);
        } finally {
          session.dispose();
        }
      } finally {
        storageEnv.restore();
      }
    }

    // Part C: dispose() while getKeys/getItems is in flight aborts hydration & unsubscribes watchers
    {
      const storageEnv = installTestStorage();
      try {
        const server = await createTestViteServer(t);
        const { createCloudStorageSyncSession, presets, converter } =
          await loadSyncTestModules(server);

        let resolveGetItems;
        const getItemsPromise = new Promise((resolve) => {
          resolveGetItems = resolve;
        });

        const { calls, adapter } = createFakeCloudStorage(
          {
            presets: JSON.stringify([{ id: 'p1', name: 'Cloud' }]),
          },
          {
            getItems: () => getItemsPromise,
          },
        );

        const session = createCloudStorageSyncSession();
        const attachPromise = session.attachAdapter(adapter);
        await delay(10);

        // Dispose mid-flight
        session.dispose();
        resolveGetItems({
          presets: JSON.stringify([{ id: 'p1', name: 'Cloud' }]),
        });
        await attachPromise;

        assert.deepStrictEqual(presets.$presets.getState(), []);
        assert.strictEqual(storageEnv.map.has('presets'), false);

        // Watchers are unsubscribed: outbound save does not call setItem
        await converter.saveLinesInStorageFx({
          lines: [{ currency: 'USD', amount: 77 }],
          converterId: undefined,
        });
        await delay(20);
        assert.strictEqual(calls.setItem.length, 0);
      } finally {
        storageEnv.restore();
      }
    }

    // Part D: getKeys failure does not throw out of attachAdapter and calls warn
    {
      const storageEnv = installTestStorage();
      try {
        const server = await createTestViteServer(t);
        const { createCloudStorageSyncSession } = await loadSyncTestModules(server);

        const warnings = [];
        const { adapter } = createFakeCloudStorage(
          {},
          {
            getKeys: async () => {
              throw new Error('Cloud unavailable');
            },
          },
        );

        const session = createCloudStorageSyncSession({
          warn: (...args) => warnings.push(args),
        });
        try {
          await assert.doesNotReject(() => session.attachAdapter(adapter));
          assert.strictEqual(warnings.length, 1);
        } finally {
          session.dispose();
        }
      } finally {
        storageEnv.restore();
      }
    }
  });

  test('8. CloudStorage with converter-lines only (no presets key) does not echo-write presets: []', async (t) => {
    // Part A: empty localStorage + cloud converter-lines only
    {
      const storageEnv = installTestStorage();
      try {
        const server = await createTestViteServer(t);
        const { createCloudStorageSyncSession, presets, converter } =
          await loadSyncTestModules(server);

        const cloudLines = [{ currency: 'EUR', amount: 42 }];
        const { store: cloudStore, calls, adapter } = createFakeCloudStorage({
          'converter-lines': JSON.stringify(cloudLines),
        });

        const session = createCloudStorageSyncSession();
        try {
          await session.attachAdapter(adapter);

          assert.deepStrictEqual(presets.$presets.getState(), []);
          assert.deepStrictEqual(converter.$lines.getState(), cloudLines);
          assert.strictEqual(storageEnv.map.has('presets'), false);

          await delay(1150);
          assert.strictEqual(calls.setItem.length, 0);
          assert.strictEqual(storageEnv.map.has('presets'), false);
          assert.strictEqual(cloudStore.has('presets'), false);
        } finally {
          session.dispose();
        }
      } finally {
        storageEnv.restore();
      }
    }

    // Part B: stale local presets cleared when cloud has converter-lines only
    {
      const storageEnv = installTestStorage({
        initialLocal: {
          presets: JSON.stringify([{ id: 'stale', name: 'Stale' }]),
        },
      });
      try {
        const server = await createTestViteServer(t);
        const { createCloudStorageSyncSession, presets, converter } =
          await loadSyncTestModules(server);

        const cloudLines = [{ currency: 'USD', amount: 88 }];
        const { store: cloudStore, calls, adapter } = createFakeCloudStorage({
          'converter-lines': JSON.stringify(cloudLines),
        });

        const session = createCloudStorageSyncSession();
        try {
          await session.attachAdapter(adapter);

          assert.deepStrictEqual(presets.$presets.getState(), []);
          assert.deepStrictEqual(converter.$lines.getState(), cloudLines);

          await delay(1150);
          assert.strictEqual(calls.setItem.length, 0);
          assert.strictEqual(cloudStore.has('presets'), false);
        } finally {
          session.dispose();
        }
      } finally {
        storageEnv.restore();
      }
    }
  });

  test('9. Branch A slow removeItems does not overwrite newer V2 local/cloud state and serializes stale-key ops', async (t) => {
    const storageEnv = installTestStorage();
    t.after(storageEnv.restore);

    const server = await createTestViteServer(t);
    const { createCloudStorageSyncSession, converter } = await loadSyncTestModules(server);

    const operationLog = [];
    let resolveRemoveStarted;
    const removeStarted = new Promise((resolve) => {
      resolveRemoveStarted = resolve;
    });
    let releaseRemove;
    const removeGate = new Promise((resolve) => {
      releaseRemove = resolve;
    });

    const { store: cloudStore, calls, adapter } = createFakeCloudStorage(
      {
        presets: JSON.stringify([{ id: 'old-cloud', name: 'Old Cloud' }]),
        'active-preset-id': JSON.stringify('old-cloud'),
        'converter-lines': JSON.stringify([{ currency: 'USD', amount: 5 }]),
        'converter-lines-old-cloud': JSON.stringify([{ currency: 'USD', amount: 5 }]),
      },
      {
        async removeItems(keys) {
          operationLog.push(`removeItems:start:${keys.join(',')}`);
          resolveRemoveStarted();
          await removeGate;
          operationLog.push(`removeItems:end:${keys.join(',')}`);
        },
        async setItem(key) {
          operationLog.push(`setItem:${key}`);
        },
      },
    );

    const session = createCloudStorageSyncSession();
    t.after(() => session.dispose());

    // Early user edit (V1) before attachAdapter
    converter.lineAdded({ USD: 1, EUR: 0.9 });

    const attachPromise = session.attachAdapter(adapter);
    await removeStarted;

    // While removeItems is pending, newer V2 saves arrive for both active key and stale key
    const v2Lines = [{ currency: 'USD', amount: 999 }];
    const staleKeyNewLines = [{ currency: 'EUR', amount: 77 }];
    await converter.saveLinesInStorageFx({ lines: v2Lines, converterId: undefined });
    await converter.saveLinesInStorageFx({
      lines: staleKeyNewLines,
      converterId: 'old-cloud',
    });

    assert.strictEqual(storageEnv.map.get('converter-lines'), JSON.stringify(v2Lines));
    assert.strictEqual(
      calls.setItem.some((c) => c.key === 'converter-lines-old-cloud'),
      false,
      'setItem on stale key must wait behind pending removeItems',
    );

    releaseRemove();
    await attachPromise;
    await delay(30);

    assert.strictEqual(calls.removeItems.length, 1);
    assert.deepStrictEqual(calls.removeItems[0], [
      'active-preset-id',
      'converter-lines-old-cloud',
    ]);
    assert.strictEqual(storageEnv.map.get('converter-lines'), JSON.stringify(v2Lines));
    assert.strictEqual(cloudStore.get('converter-lines'), JSON.stringify(v2Lines));
    assert.strictEqual(cloudStore.has('active-preset-id'), false);
    assert.strictEqual(
      cloudStore.get('converter-lines-old-cloud'),
      JSON.stringify(staleKeyNewLines),
    );

    const removeEndIdx = operationLog.indexOf(
      'removeItems:end:active-preset-id,converter-lines-old-cloud',
    );
    const staleSetIdx = operationLog.indexOf('setItem:converter-lines-old-cloud');
    assert.ok(removeEndIdx !== -1 && staleSetIdx !== -1);
    assert.ok(
      removeEndIdx < staleSetIdx,
      `expected removeItems to finish before setItem on stale key, got: ${operationLog.join(' -> ')}`,
    );

    await delay(1150);
  });

  test('10. Branch B cold start removes dangling or corrupt active-preset-id from CloudStorage', async (t) => {
    // Part A: dangling active-preset-id referencing missing preset
    {
      const storageEnv = installTestStorage({
        initialLocal: {
          'active-preset-id': JSON.stringify('ghost'),
        },
      });
      try {
        const server = await createTestViteServer(t);
        const { createCloudStorageSyncSession, presets } = await loadSyncTestModules(server);

        const { store: cloudStore, calls, adapter } = createFakeCloudStorage({
          presets: JSON.stringify([{ id: 'p1', name: 'Trip' }]),
          'active-preset-id': JSON.stringify('ghost'),
          'converter-lines': JSON.stringify([{ currency: 'USD', amount: 15 }]),
        });

        const session = createCloudStorageSyncSession();
        try {
          await session.attachAdapter(adapter);

          assert.strictEqual(presets.$activePresetId.getState(), undefined);
          assert.strictEqual(storageEnv.map.has('active-preset-id'), false);
          assert.deepStrictEqual(calls.removeItems, [['active-preset-id']]);
          assert.strictEqual(cloudStore.has('active-preset-id'), false);
          await delay(1150);
          assert.strictEqual(calls.setItem.length, 0);
        } finally {
          session.dispose();
        }
      } finally {
        storageEnv.restore();
      }
    }

    // Part B: corrupt active-preset-id JSON
    {
      const storageEnv = installTestStorage();
      try {
        const server = await createTestViteServer(t);
        const { createCloudStorageSyncSession, presets } = await loadSyncTestModules(server);

        const { store: cloudStore, calls, adapter } = createFakeCloudStorage({
          presets: JSON.stringify([{ id: 'p1', name: 'Trip' }]),
          'active-preset-id': '{broken',
          'converter-lines': JSON.stringify([{ currency: 'USD', amount: 15 }]),
        });

        const session = createCloudStorageSyncSession();
        try {
          await session.attachAdapter(adapter);

          assert.strictEqual(presets.$activePresetId.getState(), undefined);
          assert.deepStrictEqual(calls.removeItems, [['active-preset-id']]);
          assert.strictEqual(cloudStore.has('active-preset-id'), false);
          await delay(1150);
          assert.strictEqual(calls.setItem.length, 0);
        } finally {
          session.dispose();
        }
      } finally {
        storageEnv.restore();
      }
    }
  });
});
