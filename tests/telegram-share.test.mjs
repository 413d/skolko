import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestViteServer } from './helpers/vite-loader.mjs';

test('encodeStartParam & decodeStartParam: round-trips integers, decimals, scientific notation, and normalizes/deduplicates', async (t) => {
  const server = await createTestViteServer(t, { enableTelegram: true });
  const { encodeStartParam, decodeStartParam } = await server.ssrLoadModule('/src/shared/lib/telegram/share.ts');

  const encoded = encodeStartParam([
    { code: 'usd', amount: 100 },
    { code: 'eur', amount: 0 },
    { code: 'rub' },
  ]);
  assert.strictEqual(encoded, 'USD_100-EUR-RUB');
  assert.match(encoded, /^[A-Za-z0-9_-]+$/);
  assert.deepStrictEqual(decodeStartParam(encoded), [
    { code: 'USD', amount: 100 },
    { code: 'EUR', amount: undefined },
    { code: 'RUB', amount: undefined },
  ]);

  const decimalEncoded = encodeStartParam([
    { code: 'BTC', amount: 0.05 },
    { code: 'USD' },
  ]);
  assert.strictEqual(decimalEncoded, 'BTC_0_05-USD');
  assert.deepStrictEqual(decodeStartParam(decimalEncoded), [
    { code: 'BTC', amount: 0.05 },
    { code: 'USD', amount: undefined },
  ]);

  // Scientific notation like 1e-7 or 1e+25 must never leak '-' or '+' or 'e' into startapp
  const sciEncoded = encodeStartParam([
    { code: 'BTC', amount: 1e-7 },
    { code: 'ETH', amount: 1e25 },
    { code: 'USD', amount: -5 },
  ]);
  assert.match(sciEncoded, /^[A-Za-z0-9_-]+$/);
  assert.strictEqual(sciEncoded, 'BTC_0_0000001-ETH-USD');
  assert.deepStrictEqual(decodeStartParam(sciEncoded), [
    { code: 'BTC', amount: 0.0000001 },
    { code: 'ETH', amount: undefined },
    { code: 'USD', amount: undefined },
  ]);

  // Deduplication and garbage resilience in decodeStartParam
  assert.deepStrictEqual(
    decodeStartParam('usd_50-USD_99-eur-USD_abc-RUB_-5---'),
    [
      { code: 'USD', amount: 50 },
      { code: 'EUR', amount: undefined },
      { code: 'RUB', amount: undefined },
    ],
  );
  assert.deepStrictEqual(decodeStartParam(''), []);
});

test('encodeStartParam: enforces 512-char Telegram startapp limit without truncating mid-code', async (t) => {
  const server = await createTestViteServer(t, { enableTelegram: true });
  const { encodeStartParam, decodeStartParam } = await server.ssrLoadModule('/src/shared/lib/telegram/share.ts');

  const many = Array.from({ length: 150 }, (_, idx) => ({
    code: `C${String(idx).padStart(3, '0')}`,
    amount: idx === 0 ? 100 : undefined,
  }));

  const encoded = encodeStartParam(many);
  assert.ok(encoded.length <= 512, `expected <= 512 chars, got ${String(encoded.length)}`);
  assert.match(encoded, /^[A-Za-z0-9_-]+$/);
  const decoded = decodeStartParam(encoded);
  assert.ok(decoded.length > 50);
  assert.strictEqual(decoded[0].code, 'C000');
  assert.strictEqual(decoded[0].amount, 100);
  assert.ok(decoded.every((item) => /^C\d{3}$/.test(item.code)));
});

test('createTelegramShareUrl & buildTelegramShareDialogUrl: handles Main Mini App, Direct Link, fallbacks, and share dialog URL', async (t) => {
  const server = await createTestViteServer(t, { enableTelegram: true });
  const { createTelegramShareUrl, buildTelegramShareDialogUrl, getStartParamFromSearch } = await server.ssrLoadModule(
    '/src/shared/lib/telegram/share.ts',
  );

  const currencies = [{ code: 'USD', amount: 100 }, { code: 'EUR' }];
  const fallback = 'https://skolko.app/?c=USD:100&c=EUR';

  assert.strictEqual(
    createTelegramShareUrl(currencies, 'https://t.me/skolko_bot', fallback),
    'https://t.me/skolko_bot?startapp=USD_100-EUR',
  );
  assert.strictEqual(
    createTelegramShareUrl(currencies, 'https://t.me/skolko_bot/app', fallback),
    'https://t.me/skolko_bot/app?startapp=USD_100-EUR',
  );

  // Missing, empty, or malformed VITE_TELEGRAM_APP_URL falls back cleanly
  assert.strictEqual(createTelegramShareUrl(currencies, undefined, fallback), fallback);
  assert.strictEqual(createTelegramShareUrl(currencies, '   ', fallback), fallback);
  assert.strictEqual(createTelegramShareUrl(currencies, 'not-a-url', fallback), fallback);
  assert.strictEqual(createTelegramShareUrl([], 'https://t.me/skolko_bot', fallback), fallback);

  const dialogWithText = new URL(
    buildTelegramShareDialogUrl('https://t.me/skolko_bot?startapp=USD_100-EUR', '100 USD → EUR'),
  );
  assert.strictEqual(dialogWithText.origin, 'https://t.me');
  assert.strictEqual(dialogWithText.pathname, '/share/url');
  assert.strictEqual(dialogWithText.searchParams.get('url'), 'https://t.me/skolko_bot?startapp=USD_100-EUR');
  assert.strictEqual(dialogWithText.searchParams.get('text'), '100 USD → EUR');

  const dialogWithoutText = new URL(
    buildTelegramShareDialogUrl('https://t.me/skolko_bot?startapp=USD_100-EUR'),
  );
  assert.strictEqual(dialogWithoutText.searchParams.get('text'), null);

  assert.strictEqual(getStartParamFromSearch('?tgWebAppStartParam=USD_100-EUR'), 'USD_100-EUR');
  assert.strictEqual(getStartParamFromSearch('?c=USD:100'), undefined);
  assert.strictEqual(getStartParamFromSearch(''), undefined);
});

test('createTelegramAdapter: delegates openTelegramLink and getStartParam safely', async (t) => {
  const server = await createTestViteServer(t, { enableTelegram: true });
  const { createTelegramAdapter } = await server.ssrLoadModule('/src/shared/lib/telegram/create-telegram-adapter.ts');

  const openedUrls = [];
  const adapterWithMethods = createTelegramAdapter({
    ready() {},
    onEvent() {},
    offEvent() {},
    initDataUnsafe: { start_param: '  USD_100-EUR  ' },
    openTelegramLink(url) {
      openedUrls.push(url);
    },
  });

  assert.strictEqual(adapterWithMethods.getStartParam(), 'USD_100-EUR');
  assert.strictEqual(adapterWithMethods.openTelegramLink('https://t.me/share/url?url=x'), true);
  assert.deepStrictEqual(openedUrls, ['https://t.me/share/url?url=x']);

  const adapterWithoutMethods = createTelegramAdapter({
    ready() {},
    onEvent() {},
    offEvent() {},
  });
  assert.strictEqual(adapterWithoutMethods.getStartParam(), undefined);
  assert.strictEqual(adapterWithoutMethods.openTelegramLink('https://t.me/share/url?url=x'), false);

  const adapterThrowing = createTelegramAdapter({
    ready() {},
    onEvent() {},
    offEvent() {},
    openTelegramLink() {
      throw new Error('WebAppTgUrlInvalid');
    },
  });
  assert.strictEqual(adapterThrowing.openTelegramLink('https://t.me/share/url?url=x'), false);
});
