import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createTestViteServer } from './helpers/vite-loader.mjs';

const PRIMARY_URL = 'https://example.com/api/exchange-rates';
const FALLBACK_URL = 'https://fallback.example/rates.json';

const okJson = (body) => ({ ok: true, status: 200, json: async () => body });
const fail = (status = 500) => ({ ok: false, status, json: async () => ({}) });

const flushMicrotasks = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

const tickTimers = async (t, ms) => {
  await flushMicrotasks();
  t.mock.timers.tick(ms);
  await flushMicrotasks();
};

const tickRetries = async (t) => {
  await tickTimers(t, 500);
  await tickTimers(t, 1000);
};

describe('exchange rates api', () => {
  let server;
  let api;
  let originalFetch;

  before(async () => {
    server = await createTestViteServer(null, {
      apiUrl: PRIMARY_URL,
      apiDataField: '',
      fallbackApiUrl: FALLBACK_URL,
      fallbackApiDataField: '',
    });
    api = await server.ssrLoadModule('/src/features/currency-convert/api.ts');
  });

  after(async () => {
    await server?.close();
  });

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe('parseRates', () => {
    it('returns root object rates when dataField is omitted', () => {
      assert.deepStrictEqual(api.parseRates({ CHF: 1, USD: 1.17 }), { CHF: 1, USD: 1.17 });
    });

    it('treats empty and whitespace-only dataField as root object', () => {
      assert.deepStrictEqual(api.parseRates({ CHF: 1 }, ''), { CHF: 1 });
      assert.deepStrictEqual(api.parseRates({ CHF: 1 }, '   '), { CHF: 1 });
    });

    it('resolves nested data.rates path and parses numeric strings', () => {
      const response = { data: { rates: { USD: '1', EUR: '0.9' } } };
      assert.deepStrictEqual(api.parseRates(response, 'data.rates'), { USD: 1, EUR: 0.9 });
    });

    it('resolves deep paths and trims whitespace', () => {
      const response = { a: { b: { c: { BTC: '0.00002' } } } };
      assert.deepStrictEqual(api.parseRates(response, ' a.b.c '), { BTC: 0.00002 });
    });

    it('rejects missing nested field', () => {
      assert.throws(() => api.parseRates({ data: {} }, 'data.rates'), /missing rates/);
    });

    it('rejects array target', () => {
      assert.throws(() => api.parseRates([1, 2]), /not numeric/);
    });

    it('rejects empty object target', () => {
      assert.throws(() => api.parseRates({}), /missing rates/);
    });

    it('rejects null target', () => {
      assert.throws(() => api.parseRates(null), /not numeric/);
    });

    it('rejects malformed dot path with empty segment', () => {
      assert.throws(() => api.parseRates({ data: { rates: { USD: 1 } } }, 'data..rates'), /missing rates/);
    });

    it('rejects prototype keys', () => {
      assert.throws(() => api.parseRates({}, '__proto__.toString'), /missing rates/);
      assert.throws(() => api.parseRates({}, 'constructor'), /missing rates/);
    });

    it('rejects non-numeric, non-finite, non-positive, partially-numeric, and __proto__ rates', () => {
      assert.throws(() => api.parseRates({ USD: Number.NaN }), /not numeric/);
      assert.throws(() => api.parseRates({ USD: 'abc' }), /not numeric/);
      assert.throws(() => api.parseRates({ USD: '1.5abc' }), /not numeric/);
      assert.throws(() => api.parseRates({ USD: '1,234.56' }), /not numeric/);
      assert.throws(() => api.parseRates({ USD: '' }), /not numeric/);
      assert.throws(() => api.parseRates({ USD: '   ' }), /not numeric/);
      assert.throws(() => api.parseRates({ USD: 0 }), /not numeric/);
      assert.throws(() => api.parseRates({ USD: -0.9 }), /not numeric/);
      assert.throws(() => api.parseRates({ USD: Number.POSITIVE_INFINITY }), /not numeric/);
      assert.throws(() => api.parseRates(JSON.parse('{"__proto__": 1}')), /not numeric/);
    });
  });

  describe('getExchangeRates', () => {
    it('returns primary rates when primary succeeds without touching fallback', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      t.after(() => t.mock.timers.reset());

      const calls = [];
      globalThis.fetch = async (url) => {
        calls.push(String(url));
        return okJson({ data: { rates: { USD: '1', EUR: '0.9' } } });
      };

      assert.deepStrictEqual(await api.getExchangeRates(), { USD: 1, EUR: 0.9 });
      assert.deepStrictEqual(calls, [PRIMARY_URL]);
    });

    it('uses custom VITE_EXCHANGE_RATES_API_DATA_FIELD for primary API when configured', async (t) => {
      const localServer = await createTestViteServer(t, {
        apiUrl: PRIMARY_URL,
        apiDataField: ' result.quotes ',
        fallbackApiUrl: FALLBACK_URL,
        fallbackApiDataField: '',
      });
      const localApi = await localServer.ssrLoadModule('/src/features/currency-convert/api.ts');

      t.mock.timers.enable({ apis: ['setTimeout'] });
      t.after(() => t.mock.timers.reset());

      globalThis.fetch = async () => okJson({ result: { quotes: { USD: '1', GBP: 0.78 } } });

      const promise = localApi.getExchangeRates();
      promise.catch(() => {});
      await tickRetries(t);

      assert.deepStrictEqual(await promise, { USD: 1, GBP: 0.78 });
    });

    it('defaults primary API dataField to data.rates when VITE_EXCHANGE_RATES_API_DATA_FIELD is whitespace-only', async (t) => {
      const localServer = await createTestViteServer(t, {
        apiUrl: PRIMARY_URL,
        apiDataField: '   ',
        fallbackApiUrl: FALLBACK_URL,
        fallbackApiDataField: '',
      });
      const localApi = await localServer.ssrLoadModule('/src/features/currency-convert/api.ts');

      t.mock.timers.enable({ apis: ['setTimeout'] });
      t.after(() => t.mock.timers.reset());

      globalThis.fetch = async () => okJson({ data: { rates: { USD: 1, EUR: 0.91 } } });

      assert.deepStrictEqual(await localApi.getExchangeRates(), { USD: 1, EUR: 0.91 });
    });

    it('retries primary only and never calls fallback when allowFallback is false', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      t.after(() => t.mock.timers.reset());

      const calls = [];
      globalThis.fetch = async (url) => {
        calls.push(String(url));
        return fail();
      };

      const promise = api.getExchangeRates();
      promise.catch(() => {});
      await tickRetries(t);

      await assert.rejects(promise, /status 500/);
      assert.deepStrictEqual(calls, [PRIMARY_URL, PRIMARY_URL, PRIMARY_URL]);
    });

    it('uses fallback after primary retries when allowFallback is true and fallback returns root object', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      t.after(() => t.mock.timers.reset());

      const calls = [];
      globalThis.fetch = async (url) => {
        calls.push(String(url));
        return String(url) === PRIMARY_URL ? fail() : okJson({ CHF: 1, USD: 1.17 });
      };

      const promise = api.getExchangeRates({ allowFallback: true });
      await tickRetries(t);

      assert.deepStrictEqual(await promise, { CHF: 1, USD: 1.17 });
      assert.deepStrictEqual(calls, [PRIMARY_URL, PRIMARY_URL, PRIMARY_URL, FALLBACK_URL]);
    });

    it('uses fallback when primary returns 200 OK with invalid schema and allowFallback is true', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      t.after(() => t.mock.timers.reset());

      const calls = [];
      globalThis.fetch = async (url) => {
        calls.push(String(url));
        return String(url) === PRIMARY_URL ? okJson({ unexpected: {} }) : okJson({ CHF: 1, EUR: 1.08 });
      };

      const promise = api.getExchangeRates({ allowFallback: true });
      await tickRetries(t);

      assert.deepStrictEqual(await promise, { CHF: 1, EUR: 1.08 });
      assert.deepStrictEqual(calls, [PRIMARY_URL, PRIMARY_URL, PRIMARY_URL, FALLBACK_URL]);
    });

    it('uses nested fallback data field when configured', async (t) => {
      const localServer = await createTestViteServer(t, {
        apiUrl: PRIMARY_URL,
        apiDataField: '',
        fallbackApiUrl: FALLBACK_URL,
        fallbackApiDataField: 'payload.rates',
      });
      const localApi = await localServer.ssrLoadModule('/src/features/currency-convert/api.ts');

      t.mock.timers.enable({ apis: ['setTimeout'] });
      t.after(() => t.mock.timers.reset());

      globalThis.fetch = async (url) => (
        String(url) === PRIMARY_URL ? fail() : okJson({ payload: { rates: { USD: 1, EUR: 0.9 } } })
      );

      const promise = localApi.getExchangeRates({ allowFallback: true });
      await tickRetries(t);

      assert.deepStrictEqual(await promise, { USD: 1, EUR: 0.9 });
    });

    it('falls back immediately without retrying when primary times out', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      t.after(() => t.mock.timers.reset());

      const calls = [];
      globalThis.fetch = async (url) => {
        calls.push(String(url));
        return String(url) === PRIMARY_URL ? new Promise(() => {}) : okJson({ CHF: 1, USD: 1.17 });
      };

      const promise = api.getExchangeRates({ allowFallback: true });
      await tickTimers(t, 10000);

      const sentinel = Symbol('not-settled');
      const result = await Promise.race([promise, Promise.resolve(sentinel)]);
      assert.notStrictEqual(result, sentinel, 'expected primary timeout to resolve via fallback');
      assert.deepStrictEqual(result, { CHF: 1, USD: 1.17 });
      assert.deepStrictEqual(calls, [PRIMARY_URL, FALLBACK_URL]);
    });

    it('does not call fallback when fallback URL is whitespace-only', async (t) => {
      const localServer = await createTestViteServer(t, {
        apiUrl: PRIMARY_URL,
        apiDataField: '',
        fallbackApiUrl: '   ',
        fallbackApiDataField: '',
      });
      const localApi = await localServer.ssrLoadModule('/src/features/currency-convert/api.ts');

      t.mock.timers.enable({ apis: ['setTimeout'] });
      t.after(() => t.mock.timers.reset());

      const calls = [];
      globalThis.fetch = async (url) => {
        calls.push(String(url));
        return fail();
      };

      const promise = localApi.getExchangeRates({ allowFallback: true });
      promise.catch(() => {});
      await tickRetries(t);

      await assert.rejects(promise, /status 500/);
      assert.deepStrictEqual(calls, [PRIMARY_URL, PRIMARY_URL, PRIMARY_URL]);
    });

    it('throws fallback error after retrying fallback when both endpoints fail', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      t.after(() => t.mock.timers.reset());

      const calls = [];
      globalThis.fetch = async (url) => {
        calls.push(String(url));
        return fail();
      };

      const promise = api.getExchangeRates({ allowFallback: true });
      promise.catch(() => {});
      await tickRetries(t);
      await tickRetries(t);

      await assert.rejects(promise, /status 500/);
      assert.deepStrictEqual(calls, [
        PRIMARY_URL, PRIMARY_URL, PRIMARY_URL,
        FALLBACK_URL, FALLBACK_URL, FALLBACK_URL,
      ]);
    });

    it('forwards requestOptions to both primary and fallback requests', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      t.after(() => t.mock.timers.reset());

      const inits = [];
      globalThis.fetch = async (url, init) => {
        inits.push(init);
        return String(url) === PRIMARY_URL ? fail() : okJson({ CHF: 1 });
      };

      const promise = api.getExchangeRates({
        allowFallback: true,
        requestOptions: { headers: { 'x-test': '1' } },
      });
      await tickRetries(t);
      await promise;

      assert.strictEqual(inits.length, 4);
      for (const init of inits) assert.strictEqual(init.headers['x-test'], '1');
    });
  });
});
