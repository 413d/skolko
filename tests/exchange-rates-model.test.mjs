import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createTestViteServer } from './helpers/vite-loader.mjs';

const PRIMARY_URL = 'https://example.com/api/exchange-rates';
const FALLBACK_URL = 'https://fallback.example/rates.json';
const ONE_HOUR = 60 * 60 * 1000;
const ONE_DAY = 24 * ONE_HOUR;

const okJson = (body) => ({ ok: true, status: 200, json: async () => body });
const fail = (status = 500) => ({ ok: false, status, json: async () => ({}) });

const flushMicrotasks = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

const settleRatesInit = async (rates, t) => {
  rates.ratesInited();
  await flushMicrotasks();

  for (let i = 0; i < 50 && rates.$isRatesLoading.getState(); i++) {
    t.mock.timers.tick(500);
    await flushMicrotasks();
  }

  assert.strictEqual(rates.$isRatesLoading.getState(), false, 'expected rates loading to settle');
};

describe('exchange rates model fallback policy', () => {
  let server;
  let storageMap;
  let prevWindow;
  let prevFetch;

  before(async () => {
    server = await createTestViteServer(null, {
      apiUrl: PRIMARY_URL,
      apiDataField: '',
      fallbackApiUrl: FALLBACK_URL,
      fallbackApiDataField: '',
      cacheTtl: '3600000',
    });
  });

  after(async () => {
    await server?.close();
  });

  beforeEach(() => {
    storageMap = new Map();
    prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
    prevFetch = globalThis.fetch;

    const localStorage = {
      getItem: (key) => (storageMap.has(key) ? storageMap.get(key) : null),
      setItem: (key, value) => { storageMap.set(key, String(value)); },
      removeItem: (key) => { storageMap.delete(key); },
    };

    Object.defineProperty(globalThis, 'window', {
      value: { localStorage },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (prevWindow) {
      Object.defineProperty(globalThis, 'window', prevWindow);
    } else {
      delete globalThis.window;
    }
    globalThis.fetch = prevFetch;
  });

  const loadFreshRatesModel = async () => {
    server.moduleGraph.invalidateAll();
    return server.ssrLoadModule('/src/features/currency-convert/model/rates.ts');
  };

  it('uses fresh cache (< CACHE_DURATION) without making any API requests', async (t) => {
    const rates = await loadFreshRatesModel();
    t.mock.timers.enable({ apis: ['setTimeout'] });
    t.after(() => t.mock.timers.reset());

    storageMap.set('exchange-rates', JSON.stringify({
      rates: { USD: 1, EUR: 0.9 },
      timestamp: Date.now() - 5 * 60 * 1000,
    }));

    const calls = [];
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return fail();
    };

    await settleRatesInit(rates, t);

    assert.deepStrictEqual(rates.$rates.getState(), { USD: 1, EUR: 0.9 });
    assert.deepStrictEqual(calls, []);
    assert.strictEqual(rates.$ratesError.getState(), '');
  });

  it('does NOT call fallback when primary fails and cache is moderately stale (< 24h)', async (t) => {
    const rates = await loadFreshRatesModel();
    t.mock.timers.enable({ apis: ['setTimeout'] });
    t.after(() => t.mock.timers.reset());

    storageMap.set('exchange-rates', JSON.stringify({
      rates: { USD: 1, EUR: 0.92 },
      timestamp: Date.now() - 4 * ONE_HOUR,
    }));

    const calls = [];
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return String(url) === PRIMARY_URL ? fail() : okJson({ CHF: 1, USD: 1.17 });
    };

    await settleRatesInit(rates, t);

    assert.deepStrictEqual(calls, [PRIMARY_URL, PRIMARY_URL, PRIMARY_URL]);
    assert.deepStrictEqual(rates.$rates.getState(), { USD: 1, EUR: 0.92 });
    assert.strictEqual(rates.$ratesError.getState(), '');
  });

  it('calls fallback when primary fails and cache age is >= 24h, updating store and cache', async (t) => {
    const rates = await loadFreshRatesModel();
    t.mock.timers.enable({ apis: ['setTimeout'] });
    t.after(() => t.mock.timers.reset());

    const oldTimestamp = Date.now() - ONE_DAY - 1;
    storageMap.set('exchange-rates', JSON.stringify({
      rates: { USD: 1, EUR: 0.85 },
      timestamp: oldTimestamp,
    }));

    const calls = [];
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return String(url) === PRIMARY_URL ? fail() : okJson({ CHF: 1, USD: 1.17, EUR: 1.08 });
    };

    await settleRatesInit(rates, t);

    assert.deepStrictEqual(calls, [PRIMARY_URL, PRIMARY_URL, PRIMARY_URL, FALLBACK_URL]);
    assert.deepStrictEqual(rates.$rates.getState(), { CHF: 1, USD: 1.17, EUR: 1.08 });
    assert.strictEqual(rates.$ratesError.getState(), '');

    const persisted = JSON.parse(storageMap.get('exchange-rates'));
    assert.deepStrictEqual(persisted.rates, { CHF: 1, USD: 1.17, EUR: 1.08 });
    assert.ok(persisted.timestamp > oldTimestamp);
  });

  it('calls fallback when primary fails and no cache exists', async (t) => {
    const rates = await loadFreshRatesModel();
    t.mock.timers.enable({ apis: ['setTimeout'] });
    t.after(() => t.mock.timers.reset());

    const calls = [];
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return String(url) === PRIMARY_URL ? fail() : okJson({ CHF: 1, USD: 1.17 });
    };

    await settleRatesInit(rates, t);

    assert.deepStrictEqual(calls, [PRIMARY_URL, PRIMARY_URL, PRIMARY_URL, FALLBACK_URL]);
    assert.deepStrictEqual(rates.$rates.getState(), { CHF: 1, USD: 1.17 });
    assert.strictEqual(rates.$ratesError.getState(), '');

    const persisted = JSON.parse(storageMap.get('exchange-rates'));
    assert.deepStrictEqual(persisted.rates, { CHF: 1, USD: 1.17 });
  });

  it('surfaces error when both primary and fallback fail with no cache', async (t) => {
    const rates = await loadFreshRatesModel();
    t.mock.timers.enable({ apis: ['setTimeout'] });
    t.after(() => t.mock.timers.reset());

    const calls = [];
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return fail();
    };

    await settleRatesInit(rates, t);

    assert.deepStrictEqual(calls, [
      PRIMARY_URL, PRIMARY_URL, PRIMARY_URL,
      FALLBACK_URL, FALLBACK_URL, FALLBACK_URL,
    ]);
    assert.strictEqual(rates.$rates.getState(), undefined);
    assert.strictEqual(rates.$ratesError.getState(), 'Rates service is unavailable.');
  });

  it('keeps stale >24h cached rates and suppresses error when both primary and fallback fail', async (t) => {
    const rates = await loadFreshRatesModel();
    t.mock.timers.enable({ apis: ['setTimeout'] });
    t.after(() => t.mock.timers.reset());

    storageMap.set('exchange-rates', JSON.stringify({
      rates: { USD: 1, EUR: 0.88 },
      timestamp: Date.now() - 25 * ONE_HOUR,
    }));

    const calls = [];
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return fail();
    };

    await settleRatesInit(rates, t);

    assert.deepStrictEqual(calls, [
      PRIMARY_URL, PRIMARY_URL, PRIMARY_URL,
      FALLBACK_URL, FALLBACK_URL, FALLBACK_URL,
    ]);
    assert.deepStrictEqual(rates.$rates.getState(), { USD: 1, EUR: 0.88 });
    assert.strictEqual(rates.$ratesError.getState(), '');
  });
});
