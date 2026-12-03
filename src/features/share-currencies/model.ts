import { useState, useCallback } from 'react';

import type { SharedCurrency } from './types';

const CURRENCY_PARAM_KEY = 'c';

const normalizeAmount = (rawValue: string): number | undefined => {
  const normalized = rawValue.replace(',', '.').trim();
  if (!normalized) return undefined;

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;

  return parsed;
};

export const normalizeSharedCurrencies = (raw: SharedCurrency[]): SharedCurrency[] => {
  const seen = new Set<string>();
  const result: SharedCurrency[] = [];

  for (const item of raw) {
    const code = item.code.trim().toUpperCase();
    if (!code || seen.has(code)) continue;
    seen.add(code);

    const amount = typeof item.amount === 'number' && Number.isFinite(item.amount) && item.amount >= 0
      ? item.amount
      : undefined;

    result.push({ code, amount });
  }

  return result;
};

export const createURLWithSharedCurrencies = (sharedCurrencies: SharedCurrency[]): string => {
  if (typeof window === 'undefined') {
    throw new Error('Unsupported environment');
  }

  const normalized = normalizeSharedCurrencies(sharedCurrencies);
  const query = normalized
    .map(({ code, amount }) => {
      const encodedCode = encodeURIComponent(code);
      if (amount !== undefined && amount > 0) {
        return `${CURRENCY_PARAM_KEY}=${encodedCode}:${encodeURIComponent(String(amount))}`;
      }
      return `${CURRENCY_PARAM_KEY}=${encodedCode}`;
    })
    .join('&');

  return `${window.location.origin}${window.location.pathname}${query ? `?${query}` : ''}`;
};

export const parseSharedCurrenciesFromSearch = (search: string): SharedCurrency[] => {
  if (!search) return [];

  const parsed = new URLSearchParams(search)
    .getAll(CURRENCY_PARAM_KEY)
    .map((param): SharedCurrency => {
      const [rawCode, amountStr] = param.split(':');
      const amount = amountStr ? normalizeAmount(amountStr) : undefined;

      return {
        code: rawCode,
        amount,
      };
    });

  return normalizeSharedCurrencies(parsed);
};

export const formatSharedCurrenciesSummary = (currencies: SharedCurrency[]): string => {
  const normalized = normalizeSharedCurrencies(currencies);
  if (normalized.length === 0) return '';

  const [first, ...rest] = normalized;
  if (first.amount !== undefined && first.amount > 0) {
    if (rest.length === 0) {
      return `${String(first.amount)} ${first.code}`;
    }
    return `${String(first.amount)} ${first.code} → ${rest.map((c) => c.code).join(', ')}`;
  }

  return normalized.map((c) => c.code).join(', ');
};

export type CustomShareHandler = (
  currencies: SharedCurrency[],
  summary: string,
) => boolean | Promise<boolean>;

type NativeShareFn = (data: { title: string; text?: string; url: string }) => Promise<void>;

type ExecuteShareCurrenciesOptions = {
  currencies: SharedCurrency[];
  title: string;
  onCustomShare?: CustomShareHandler;
  nativeShare?: NativeShareFn;
  copy: (text: string) => Promise<void>;
  onCopied: (summary: string) => void;
  onError: (error: unknown) => void;
  onSuccess: () => void;
};

const isAbortError = (error: unknown): boolean => (
  error instanceof Error && error.name === 'AbortError'
);

export const executeShareCurrencies = async ({
  currencies,
  title,
  onCustomShare,
  nativeShare,
  copy,
  onCopied,
  onError,
  onSuccess,
}: ExecuteShareCurrenciesOptions): Promise<void> => {
  const summary = formatSharedCurrenciesSummary(currencies);

  try {
    if (onCustomShare) {
      try {
        const handled = await onCustomShare(currencies, summary);
        if (handled) {
          onSuccess();
          return;
        }
      } catch (error) {
        if (isAbortError(error)) {
          return;
        }
      }
    }

    const url = createURLWithSharedCurrencies(currencies);

    if (nativeShare) {
      try {
        await nativeShare({
          title,
          text: summary || undefined,
          url,
        });
        onSuccess();
        return;
      } catch (error) {
        if (isAbortError(error)) {
          return;
        }
      }
    }

    await copy(url);
    onCopied(summary);
    onSuccess();
  } catch (error) {
    onError(error);
  }
};

const getSharedCurrenciesFromURL = (): SharedCurrency[] => {
  if (typeof window === 'undefined' || !window.location.search) return [];
  return parseSharedCurrenciesFromSearch(window.location.search);
};

export const clearSharedCurrenciesFromURL = () => {
  if (typeof window === 'undefined') return;

  const params = new URLSearchParams(window.location.search);
  if (!params.has(CURRENCY_PARAM_KEY)) return;

  params.delete(CURRENCY_PARAM_KEY);
  const nextSearch = params.toString();
  const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
  window.history.replaceState({}, '', nextUrl);
};

export const useSharedCurrencies = () => {
  const [sharedCurrencies, setSharedCurrencies] = useState<SharedCurrency[]>(getSharedCurrenciesFromURL);

  const clearSharedCurrencies = useCallback(() => {
    clearSharedCurrenciesFromURL();
    setSharedCurrencies([]);
  }, []);

  return [sharedCurrencies, clearSharedCurrencies] as const;
};
