import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestViteServer } from './helpers/vite-loader.mjs';

function withMockWindow(t, locationOverrides) {
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const fakeWindow = {
    location: {
      origin: 'https://skolko.app',
      pathname: '/',
      search: '',
      hash: '',
      ...locationOverrides,
    },
    history: {
      replaceState() {},
    },
  };
  Object.defineProperty(globalThis, 'window', {
    value: fakeWindow,
    configurable: true,
    writable: true,
  });
  t.after(() => {
    if (prevWindow) {
      Object.defineProperty(globalThis, 'window', prevWindow);
    } else {
      delete globalThis.window;
    }
  });
  return fakeWindow;
}

test('createURLWithSharedCurrencies: returns clean absolute URL without foreign params or %3A', async (t) => {
  const server = await createTestViteServer(t, { enableTelegram: false });
  const { createURLWithSharedCurrencies } = await server.ssrLoadModule('/src/features/share-currencies/model.ts');

  withMockWindow(t, {
    origin: 'https://skolko.app',
    pathname: '/convert',
    search: '?utm_source=tg&c=OLD:5',
    hash: '#top',
  });

  const url = createURLWithSharedCurrencies([
    { code: ' usd ', amount: 100 },
    { code: 'eur', amount: 0 },
    { code: 'USD', amount: 999 },
    { code: 'rub', amount: -10 },
    { code: 'gbp', amount: Number.NaN },
    { code: 'jpy', amount: Number.POSITIVE_INFINITY },
    { code: '   ', amount: 50 },
  ]);

  assert.strictEqual(
    url,
    'https://skolko.app/convert?c=USD:100&c=EUR&c=RUB&c=GBP&c=JPY',
  );
});

test('createURLWithSharedCurrencies: returns clean base URL when list is empty', async (t) => {
  const server = await createTestViteServer(t, { enableTelegram: false });
  const { createURLWithSharedCurrencies } = await server.ssrLoadModule('/src/features/share-currencies/model.ts');

  withMockWindow(t, {
    origin: 'https://skolko.app',
    pathname: '/',
    search: '?utm_source=tg',
  });

  assert.strictEqual(createURLWithSharedCurrencies([]), 'https://skolko.app/');
});

test('parseSharedCurrenciesFromSearch: normalizes codes, handles comma decimals, deduplicates, and rejects invalid amounts', async (t) => {
  const server = await createTestViteServer(t, { enableTelegram: false });
  const { parseSharedCurrenciesFromSearch } = await server.ssrLoadModule('/src/features/share-currencies/model.ts');

  assert.deepStrictEqual(
    parseSharedCurrenciesFromSearch('?c=USD:100&c=EUR'),
    [
      { code: 'USD', amount: 100 },
      { code: 'EUR', amount: undefined },
    ],
  );

  assert.deepStrictEqual(
    parseSharedCurrenciesFromSearch('?c=USD:12,5'),
    [{ code: 'USD', amount: 12.5 }],
  );

  assert.deepStrictEqual(
    parseSharedCurrenciesFromSearch('?c=usd:50&c=USD:99&c=%20eur%20'),
    [
      { code: 'USD', amount: 50 },
      { code: 'EUR', amount: undefined },
    ],
  );

  assert.deepStrictEqual(
    parseSharedCurrenciesFromSearch('?c=&c=:10&c=USD:-5&c=EUR:Infinity&c=RUB:abc'),
    [
      { code: 'USD', amount: undefined },
      { code: 'EUR', amount: undefined },
      { code: 'RUB', amount: undefined },
    ],
  );
});

test('formatSharedCurrenciesSummary: formats currency amounts and fallback lists', async (t) => {
  const server = await createTestViteServer(t, { enableTelegram: false });
  const { formatSharedCurrenciesSummary } = await server.ssrLoadModule('/src/features/share-currencies/model.ts');

  assert.strictEqual(
    formatSharedCurrenciesSummary([
      { code: 'usd', amount: 100 },
      { code: 'eur' },
      { code: 'rub' },
    ]),
    '100 USD → EUR, RUB',
  );
  assert.strictEqual(
    formatSharedCurrenciesSummary([{ code: 'USD', amount: 100 }]),
    '100 USD',
  );
  assert.strictEqual(
    formatSharedCurrenciesSummary([{ code: 'USD', amount: 0 }, { code: 'EUR' }]),
    'USD, EUR',
  );
  assert.strictEqual(
    formatSharedCurrenciesSummary([{ code: 'USD' }, { code: 'EUR' }]),
    'USD, EUR',
  );
  assert.strictEqual(formatSharedCurrenciesSummary([]), '');
});
