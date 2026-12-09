import { withRetry } from '@/shared/lib/retry';
import { valueOrThrow } from '@/shared/lib/validation';

const normalizeEnv = (value?: string): string | undefined => {
  const trimmed = value?.trim();
  return trimmed !== undefined && trimmed.length > 0 ? trimmed : undefined;
};

const DEFAULT_PRIMARY_DATA_FIELD = 'data.rates';
const API_URL = valueOrThrow(import.meta.env.VITE_EXCHANGE_RATES_API_URL, 'VITE_EXCHANGE_RATES_API_URL');
const PRIMARY_DATA_FIELD = normalizeEnv(import.meta.env.VITE_EXCHANGE_RATES_API_DATA_FIELD) ?? DEFAULT_PRIMARY_DATA_FIELD;
const FALLBACK_API_URL = normalizeEnv(import.meta.env.VITE_EXCHANGE_RATES_FALLBACK_API_URL);
const FALLBACK_API_DATA_FIELD = normalizeEnv(import.meta.env.VITE_EXCHANGE_RATES_FALLBACK_API_DATA_FIELD);

const RETRY_CONFIG = { maxAttempts: 3, retryDelay: 500, requestTimeout: 10000 };

const ERROR_RESPONSE = 'Invalid exchange rates: missing rates in response';
const ERROR_RATES = 'Invalid exchange rates: one or more rates are not numeric';

const resolveDataField = (res: unknown, dataField?: string): unknown => {
  const field = dataField?.trim();
  if (!field) return res;

  let current: unknown = res;
  for (const segment of field.split('.')) {
    if (
      !segment ||
      typeof current !== 'object' ||
      current === null ||
      Array.isArray(current) ||
      !Object.prototype.hasOwnProperty.call(current, segment)
    ) {
      throw new Error(ERROR_RESPONSE);
    }
    current = (current as Record<string, unknown>)[segment];
  }

  return current;
};

export const parseRates = (res: unknown, dataField?: string): Record<string, number> => {
  const rates = resolveDataField(res, dataField);
  if (typeof rates !== 'object' || rates === null || Array.isArray(rates)) {
    throw new Error(ERROR_RATES);
  }

  const entries = Object.entries(rates as Record<string, unknown>);
  if (entries.length === 0) throw new Error(ERROR_RESPONSE);

  return entries.reduce<Record<string, number>>((acc, [code, rate]) => {
    if (code === '__proto__') throw new Error(ERROR_RATES);

    let numericRate: unknown = rate;
    if (typeof rate === 'string') {
      const trimmed = rate.trim();
      numericRate = trimmed.length > 0 ? Number(trimmed) : Number.NaN;
    }

    if (typeof numericRate !== 'number' || !Number.isFinite(numericRate) || numericRate <= 0) {
      throw new Error(ERROR_RATES);
    }

    acc[code] = numericRate;
    return acc;
  }, {});
};

const fetchRates = async (
  url: string,
  dataField?: string,
  requestOptions?: RequestInit,
): Promise<Record<string, number>> => {
  const response = await fetch(url, requestOptions);

  if (!response.ok) {
    throw new Error(`Exchange rates request failed (status ${String(response.status)}).`);
  }

  return parseRates(await response.json(), dataField);
};

export type GetExchangeRatesOptions = {
  allowFallback?: boolean;
  requestOptions?: RequestInit;
};

export const getExchangeRates = async ({
  allowFallback = false,
  requestOptions,
}: GetExchangeRatesOptions = {}): Promise<Record<string, number>> => {
  try {
    return await withRetry(
      () => fetchRates(API_URL, PRIMARY_DATA_FIELD, requestOptions),
      RETRY_CONFIG,
    );
  } catch (primaryError) {
    if (!allowFallback || !FALLBACK_API_URL) throw primaryError;

    return await withRetry(
      () => fetchRates(FALLBACK_API_URL, FALLBACK_API_DATA_FIELD, requestOptions),
      RETRY_CONFIG,
    );
  }
};
