import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createTestViteServer } from './helpers/vite-loader.mjs';

describe('UI polish contracts', () => {
  let server;
  let RatesError;
  let RatesFetchDate;
  let CurrencyLineDragOverlay;
  let CurrencySelect;
  let AmountInput;
  let PresetForm;
  let amountDraft;
  let validatePresetName;

  before(async () => {
    server = await createTestViteServer();
    ({ RatesError } = await server.ssrLoadModule('/src/features/currency-convert/ui/rates-error.tsx'));
    ({ RatesFetchDate } = await server.ssrLoadModule('/src/features/currency-convert/ui/rates-fetch-date.tsx'));
    ({ CurrencyLineDragOverlay } = await server.ssrLoadModule('/src/features/currency-convert/ui/currency-line.tsx'));
    ({ CurrencySelect } = await server.ssrLoadModule('/src/entities/currency/ui/currency-select.tsx'));
    ({ AmountInput } = await server.ssrLoadModule('/src/features/currency-convert/ui/amount-input.tsx'));
    ({ PresetForm } = await server.ssrLoadModule('/src/features/preset-management/ui/preset-form.tsx'));
    amountDraft = await server.ssrLoadModule('/src/features/currency-convert/lib/amount-draft.ts');
    ({ validatePresetName } = await server.ssrLoadModule('/src/features/preset-management/lib/name.ts'));
  });

  after(async () => {
    await server?.close();
  });

  test('RatesError renders readable Retry button only when onRetry is provided', () => {
    const withRetry = renderToStaticMarkup(
      React.createElement(RatesError, {
        errorMessage: 'Network error.',
        hasData: false,
        onRetry: () => {},
      }),
    );
    assert.match(withRetry, /Unable to load rates/);
    assert.match(withRetry, /Try again/);
    assert.match(withRetry, /text-foreground/);

    const withoutRetry = renderToStaticMarkup(
      React.createElement(RatesError, {
        errorMessage: 'Network error.',
        hasData: true,
      }),
    );
    assert.match(withoutRetry, /Rates may be outdated/);
    assert.doesNotMatch(withoutRetry, /Try again/);
  });

  test('RatesFetchDate omits empty node when neither loading nor dated, and labels date when present', () => {
    const empty = renderToStaticMarkup(React.createElement(RatesFetchDate, {}));
    assert.strictEqual(empty, '');

    const loading = renderToStaticMarkup(React.createElement(RatesFetchDate, { isLoading: true }));
    assert.match(loading, /Updating exchange rates/);

    const dated = renderToStaticMarkup(
      React.createElement(RatesFetchDate, { date: new Date('2026-04-17T12:30:00Z') }),
    );
    assert.match(dated, /Updated /);
    assert.match(dated, /tabular-nums/);
  });

  test('CurrencyLineDragOverlay displays the actual formatted amount and currency code', () => {
    const html = renderToStaticMarkup(
      React.createElement(CurrencyLineDragOverlay, {
        currency: 'USDT',
        amount: 42.5,
        canCopy: true,
      }),
    );
    assert.match(html, /USDT/);
    assert.match(html, /42/);
    assert.doesNotMatch(html, /animate-pulse/);
  });

  test('CurrencySelect forwards aria-label, exposes aria-expanded, and uses mobile-safe width', () => {
    const html = renderToStaticMarkup(
      React.createElement(CurrencySelect, {
        currencies: ['USD', 'MATIC'],
        currency: 'MATIC',
        onSelectCurrency: () => {},
        'aria-label': 'Change currency (MATIC)',
      }),
    );
    assert.match(html, /aria-label="Change currency \(MATIC\)"/);
    assert.match(html, /aria-expanded="false"/);
    assert.match(html, /MATIC/);
    assert.match(html, /w-21/);
    assert.doesNotMatch(html, /max-w-1\/4/);
  });

  test('AmountInput uses tabular-nums and currency-specific aria-label', () => {
    const html = renderToStaticMarkup(
      React.createElement(AmountInput, {
        value: 125,
        currency: 'EUR',
        onChange: () => {},
      }),
    );
    assert.match(html, /aria-label="Amount in EUR"/);
    assert.match(html, /tabular-nums/);
    assert.match(html, /aria-label="Clear amount"/);
  });

  test('PresetForm respects autoFocus=false for shared-link landings', () => {
    const withoutAutoFocus = renderToStaticMarkup(
      React.createElement(PresetForm, {
        autoFocus: false,
        onSubmit: () => {},
      }),
    );
    assert.doesNotMatch(withoutAutoFocus, /autofocus/i);

    const withDefaultAutoFocus = renderToStaticMarkup(
      React.createElement(PresetForm, {
        onSubmit: () => {},
      }),
    );
    assert.match(withDefaultAutoFocus, /autofocus/i);
  });

  test('AmountInput draft focus keeps a cleared draft instead of restoring the stale amount', () => {
    const format = (value) => (value === 0 ? '' : String(value));
    const cleared = amountDraft.createClearedDraft(100);
    assert.deepStrictEqual(amountDraft.resolveDraftOnFocus(cleared, 100, format), cleared);
    assert.strictEqual(
      amountDraft.getAmountDisplayValue({ draft: cleared, focused: true, value: 100, format }),
      '',
    );
  });

  test('AmountInput draft drops stale rounded/debounced drafts once value moves and never resurrects on return to 0', () => {
    const format = (value) => (value === 0 ? '' : String(value));
    const typed = { text: '50.12345', basePropValue: 0, parsed: 50.12345 };

    // Blurred before debounce settles: draft stays pending while value is still 0
    assert.strictEqual(amountDraft.resolveDraftOnBlur(typed, 0), typed);
    assert.strictEqual(amountDraft.getAmountDisplayValue({ draft: typed, focused: false, value: 0, format }), '50.12345');

    // Effector commits rounded value 50.1235 -> prop sync clears draft
    const synced = amountDraft.resolveDraftOnPropSync(typed, false, 50.1235);
    assert.strictEqual(synced, null);

    // Later value returns to 0 -> cleared draft must not resurrect 50.12345
    assert.strictEqual(amountDraft.getAmountDisplayValue({ draft: synced, focused: false, value: 0, format }), '');
  });

  test('AmountInput blur clears settled and stale drafts but preserves pending ones', () => {
    assert.strictEqual(amountDraft.resolveDraftOnBlur(null, 0), null);
    assert.strictEqual(
      amountDraft.resolveDraftOnBlur({ text: '50', basePropValue: 0, parsed: 50 }, 50),
      null,
    );
    assert.strictEqual(
      amountDraft.resolveDraftOnBlur({ text: '', basePropValue: 100, parsed: 0 }, 0),
      null,
    );
    const pending = { text: '50', basePropValue: 0, parsed: 50 };
    assert.strictEqual(amountDraft.resolveDraftOnBlur(pending, 0), pending);
  });

  test('validatePresetName rejects empty/duplicate names, allows self-save, and normalizes spaces', () => {
    const presets = [
      { id: 'a', name: 'Travel' },
      { id: 'b', name: 'Work' },
    ];
    assert.strictEqual(validatePresetName('   ', presets).ok, false);
    assert.strictEqual(validatePresetName('Work', presets).ok, false);
    assert.deepStrictEqual(validatePresetName(' Work ', presets, 'b'), { ok: true, name: 'Work' });
    assert.deepStrictEqual(validatePresetName('  My   trip ', presets), { ok: true, name: 'My trip' });
  });
});
