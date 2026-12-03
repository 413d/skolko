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

test('copyToClipboard: uses navigator.clipboard.writeText when available', async (t) => {
  const server = await createTestViteServer(t, { enableTelegram: false });
  const { copyToClipboard } = await server.ssrLoadModule('/src/shared/lib/clipboard.ts');

  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const copied = [];
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      clipboard: {
        async writeText(text) {
          copied.push(text);
        },
      },
    },
    configurable: true,
    writable: true,
  });
  t.after(() => {
    if (prevNavigator) Object.defineProperty(globalThis, 'navigator', prevNavigator);
    else delete globalThis.navigator;
  });

  await copyToClipboard('https://skolko.app/?c=USD:10');
  assert.deepStrictEqual(copied, ['https://skolko.app/?c=USD:10']);
});

test('copyToClipboard: falls back to textarea + execCommand when clipboard API fails or is missing', async (t) => {
  const server = await createTestViteServer(t, { enableTelegram: false });
  const { copyToClipboard, checkClipboardSupport } = await server.ssrLoadModule('/src/shared/lib/clipboard.ts');

  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');

  let removed = false;
  let selected = false;
  let execCommandCalled = false;
  let textareaValue = '';

  const fakeTextarea = {
    style: {},
    readOnly: false,
    set value(v) { textareaValue = v; },
    get value() { return textareaValue; },
    setAttribute() {},
    select() { selected = true; },
    setSelectionRange() {},
    remove() { removed = true; },
  };

  Object.defineProperty(globalThis, 'navigator', {
    value: {
      clipboard: {
        async writeText() {
          throw new Error('NotAllowedError');
        },
      },
    },
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'document', {
    value: {
      createElement(tag) {
        assert.strictEqual(tag, 'textarea');
        return fakeTextarea;
      },
      body: {
        appendChild() {},
      },
      execCommand(cmd) {
        assert.strictEqual(cmd, 'copy');
        execCommandCalled = true;
        return true;
      },
    },
    configurable: true,
    writable: true,
  });

  t.after(() => {
    if (prevNavigator) Object.defineProperty(globalThis, 'navigator', prevNavigator);
    else delete globalThis.navigator;
    if (prevDocument) Object.defineProperty(globalThis, 'document', prevDocument);
    else delete globalThis.document;
  });

  assert.strictEqual(checkClipboardSupport(), true);
  await copyToClipboard('https://skolko.app/?c=USD:10');
  assert.strictEqual(textareaValue, 'https://skolko.app/?c=USD:10');
  assert.strictEqual(selected, true);
  assert.strictEqual(execCommandCalled, true);
  assert.strictEqual(removed, true);
});

test('checkClipboardSupport: does not throw when navigator.clipboard property exists as undefined', async (t) => {
  const server = await createTestViteServer(t, { enableTelegram: false });
  const { checkClipboardSupport } = await server.ssrLoadModule('/src/shared/lib/clipboard.ts');

  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');

  Object.defineProperty(globalThis, 'navigator', {
    value: { clipboard: undefined },
    configurable: true,
    writable: true,
  });
  delete globalThis.document;

  t.after(() => {
    if (prevNavigator) Object.defineProperty(globalThis, 'navigator', prevNavigator);
    else delete globalThis.navigator;
    if (prevDocument) Object.defineProperty(globalThis, 'document', prevDocument);
  });

  assert.strictEqual(checkClipboardSupport(), false);
});

test('copyToClipboard: rejects when both navigator.clipboard and execCommand fail', async (t) => {
  const server = await createTestViteServer(t, { enableTelegram: false });
  const { copyToClipboard } = await server.ssrLoadModule('/src/shared/lib/clipboard.ts');

  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');

  Object.defineProperty(globalThis, 'navigator', {
    value: {},
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'document', {
    value: {
      createElement() {
        return { style: {}, select() {}, setSelectionRange() {}, remove() {} };
      },
      body: { appendChild() {} },
      execCommand() { return false; },
    },
    configurable: true,
    writable: true,
  });

  t.after(() => {
    if (prevNavigator) Object.defineProperty(globalThis, 'navigator', prevNavigator);
    else delete globalThis.navigator;
    if (prevDocument) Object.defineProperty(globalThis, 'document', prevDocument);
    else delete globalThis.document;
  });

  await assert.rejects(() => copyToClipboard('https://skolko.app/'));
});

test('executeShareCurrencies: handles customShare, nativeShare, AbortError, fallback copy, and error states', async (t) => {
  const server = await createTestViteServer(t, { enableTelegram: false });
  const { executeShareCurrencies } = await server.ssrLoadModule('/src/features/share-currencies/model.ts');

  withMockWindow(t, { origin: 'https://skolko.app', pathname: '/' });

  // 1. onCustomShare returns true -> skips nativeShare and copy
  {
    let nativeCalled = false;
    let copyCalled = false;
    let successCalled = false;
    let customArgs;
    await executeShareCurrencies({
      currencies: [{ code: 'USD', amount: 100 }, { code: 'EUR' }],
      title: 'Skolko',
      onCustomShare: (currencies, summary) => {
        customArgs = { currencies, summary };
        return true;
      },
      nativeShare: async () => { nativeCalled = true; },
      copy: async () => { copyCalled = true; },
      onCopied: () => {},
      onError: () => {},
      onSuccess: () => { successCalled = true; },
    });
    assert.deepStrictEqual(customArgs, {
      currencies: [{ code: 'USD', amount: 100 }, { code: 'EUR' }],
      summary: '100 USD → EUR',
    });
    assert.strictEqual(nativeCalled, false);
    assert.strictEqual(copyCalled, false);
    assert.strictEqual(successCalled, true);
  }

  // 2. onCustomShare returns false -> proceeds to nativeShare with url & text
  {
    let sharedPayload;
    let successCalled = false;
    await executeShareCurrencies({
      currencies: [{ code: 'USD', amount: 50 }, { code: 'EUR' }],
      title: 'Skolko',
      onCustomShare: () => false,
      nativeShare: async (data) => { sharedPayload = data; },
      copy: async () => { throw new Error('should not copy'); },
      onCopied: () => {},
      onError: () => {},
      onSuccess: () => { successCalled = true; },
    });
    assert.deepStrictEqual(sharedPayload, {
      title: 'Skolko',
      text: '50 USD → EUR',
      url: 'https://skolko.app/?c=USD:50&c=EUR',
    });
    assert.strictEqual(successCalled, true);
  }

  // 3. nativeShare AbortError -> silent no-op (no copy, no toast, no error, no analytics)
  {
    let copyCalled = false;
    let copiedCalled = false;
    let errorCalled = false;
    let successCalled = false;
    await executeShareCurrencies({
      currencies: [{ code: 'USD', amount: 50 }],
      title: 'Skolko',
      nativeShare: async () => {
        const err = new Error('Share canceled');
        err.name = 'AbortError';
        throw err;
      },
      copy: async () => { copyCalled = true; },
      onCopied: () => { copiedCalled = true; },
      onError: () => { errorCalled = true; },
      onSuccess: () => { successCalled = true; },
    });
    assert.strictEqual(copyCalled, false);
    assert.strictEqual(copiedCalled, false);
    assert.strictEqual(errorCalled, false);
    assert.strictEqual(successCalled, false);
  }

  // 4. nativeShare non-abort error -> falls back to clipboard copy + onCopied(summary)
  {
    let copiedUrl;
    let copiedSummary;
    let errorCalled = false;
    let successCalled = false;
    await executeShareCurrencies({
      currencies: [{ code: 'USD', amount: 50 }, { code: 'RUB' }],
      title: 'Skolko',
      nativeShare: async () => {
        const err = new Error('Permission denied');
        err.name = 'NotAllowedError';
        throw err;
      },
      copy: async (url) => { copiedUrl = url; },
      onCopied: (summary) => { copiedSummary = summary; },
      onError: () => { errorCalled = true; },
      onSuccess: () => { successCalled = true; },
    });
    assert.strictEqual(copiedUrl, 'https://skolko.app/?c=USD:50&c=RUB');
    assert.strictEqual(copiedSummary, '50 USD → RUB');
    assert.strictEqual(errorCalled, false);
    assert.strictEqual(successCalled, true);
  }

  // 5. No nativeShare, clipboard fails -> calls onError
  {
    let errorArg;
    let successCalled = false;
    await executeShareCurrencies({
      currencies: [{ code: 'USD' }],
      title: 'Skolko',
      copy: async () => { throw new Error('Clipboard unavailable'); },
      onCopied: () => {},
      onError: (err) => { errorArg = err; },
      onSuccess: () => { successCalled = true; },
    });
    assert.ok(errorArg instanceof Error);
    assert.strictEqual(successCalled, false);
  }

  // 6. onCustomShare throws -> falls back to clipboard copy instead of onError
  {
    let copiedUrl;
    let copiedSummary;
    let errorCalled = false;
    let successCalled = false;
    await executeShareCurrencies({
      currencies: [{ code: 'USD', amount: 20 }, { code: 'EUR' }],
      title: 'Skolko',
      onCustomShare: () => {
        throw new Error('WebAppTgUrlInvalid');
      },
      copy: async (url) => { copiedUrl = url; },
      onCopied: (summary) => { copiedSummary = summary; },
      onError: () => { errorCalled = true; },
      onSuccess: () => { successCalled = true; },
    });
    assert.strictEqual(copiedUrl, 'https://skolko.app/?c=USD:20&c=EUR');
    assert.strictEqual(copiedSummary, '20 USD → EUR');
    assert.strictEqual(errorCalled, false);
    assert.strictEqual(successCalled, true);
  }
});

test('converter tempMode: exits tempMode when all shared currencies are unknown, keeps tempMode when valid', async (t) => {
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const storageMap = new Map();
  Object.defineProperty(globalThis, 'window', {
    value: {
      localStorage: {
        getItem(k) { return storageMap.has(k) ? storageMap.get(k) : null; },
        setItem(k, v) { storageMap.set(k, v); },
        removeItem(k) { storageMap.delete(k); },
      },
    },
    configurable: true,
    writable: true,
  });
  t.after(() => {
    if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow);
    else delete globalThis.window;
  });

  const server = await createTestViteServer(t, { enableTelegram: false });
  const {
    tempLinesProvided,
    converterUpdated,
    $tempMode,
    $lines,
  } = await server.ssrLoadModule('/src/features/currency-convert/model/converter.ts');

  const rates = { USD: 1, EUR: 0.9 };

  // All unknown -> exits tempMode and restores default lines
  tempLinesProvided([
    { currency: 'FAKE1', amount: 10 },
    { currency: 'FAKE2', amount: 0 },
  ]);
  assert.strictEqual($tempMode.getState(), true);

  converterUpdated({ rates, converterId: undefined });
  assert.strictEqual($tempMode.getState(), false);
  const restoredLines = $lines.getState();
  assert.ok(Array.isArray(restoredLines) && restoredLines.length > 0);
  assert.strictEqual(restoredLines[0].currency, 'USD');

  // Valid shared currencies -> stays in tempMode with recalculated lines
  tempLinesProvided([
    { currency: 'USD', amount: 10 },
    { currency: 'EUR', amount: 0 },
  ]);
  assert.strictEqual($tempMode.getState(), true);
  converterUpdated({ rates, converterId: undefined });
  assert.strictEqual($tempMode.getState(), true);
  assert.deepStrictEqual($lines.getState(), [
    { currency: 'USD', amount: 10 },
    { currency: 'EUR', amount: 9 },
  ]);
});

test('converter tempMode: recalculates immediately and guards unknown codes when rates are already loaded, and survives cold-mount getLinesFx race', async (t) => {
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const storageMap = new Map();
  Object.defineProperty(globalThis, 'window', {
    value: {
      localStorage: {
        getItem(k) { return storageMap.has(k) ? storageMap.get(k) : null; },
        setItem(k, v) { storageMap.set(k, v); },
        removeItem(k) { storageMap.delete(k); },
      },
    },
    configurable: true,
    writable: true,
  });
  t.after(() => {
    if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow);
    else delete globalThis.window;
  });

  const server = await createTestViteServer(t, { enableTelegram: false });
  const {
    tempLinesProvided,
    tempLinesCleared,
    converterUpdated,
    $tempMode,
    $lines,
  } = await server.ssrLoadModule('/src/features/currency-convert/model/converter.ts');

  // 1. Cold-mount race: CurrencyLines fires converterUpdated (starting async getLinesFx) BEFORE
  // ConverterWithPresets fires tempLinesProvided in the same mount commit.
  converterUpdated({ rates: undefined, converterId: undefined });
  tempLinesProvided([
    { currency: 'GBP', amount: 42 },
    { currency: 'EUR', amount: 0 },
  ]);
  await new Promise((resolve) => setTimeout(resolve, 15));

  assert.strictEqual($tempMode.getState(), true);
  assert.deepStrictEqual($lines.getState(), [
    { currency: 'GBP', amount: 42 },
    { currency: 'EUR', amount: 0 },
  ]);

  // Reset back to normal and load rates first (simulating cached rates loaded before async Telegram SDK)
  const rates = { USD: 1, EUR: 0.9, GBP: 0.8 };
  tempLinesCleared({ converterId: undefined });
  await new Promise((resolve) => setTimeout(resolve, 15));
  converterUpdated({ rates, converterId: undefined });
  await new Promise((resolve) => setTimeout(resolve, 15));

  // 2. Async start_param arrives AFTER rates are already loaded -> must recalculate immediately!
  tempLinesProvided([
    { currency: 'GBP', amount: 42 },
    { currency: 'EUR', amount: 0 },
  ]);
  assert.strictEqual($tempMode.getState(), true);
  assert.deepStrictEqual($lines.getState(), [
    { currency: 'GBP', amount: 42 },
    { currency: 'EUR', amount: 47.25 },
  ]);

  // 3. Unknown start_param arrives AFTER rates are already loaded -> must exit tempMode immediately!
  tempLinesCleared({ converterId: undefined });
  await new Promise((resolve) => setTimeout(resolve, 15));
  tempLinesProvided([
    { currency: 'FAKE1', amount: 10 },
    { currency: 'FAKE2', amount: 0 },
  ]);
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.strictEqual($tempMode.getState(), false);
  assert.ok(($lines.getState()?.length ?? 0) > 0);
});
