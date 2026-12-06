export type TelegramSharedCurrency = {
  code: string;
  amount?: number;
};

const MAX_START_PARAM_LENGTH = 512;
const CODE_PATTERN = /^(?=.*[A-Z])[A-Z0-9]+$/;
const PLAIN_DECIMAL_PATTERN = /^\d+(\.\d+)?$/;

const formatDecimalAmount = (amount: number): string | undefined => {
  if (!Number.isFinite(amount) || amount <= 0) return undefined;

  let raw = String(amount);
  if (raw.includes('e') || raw.includes('E')) {
    if (amount >= 1e-8 && amount < 1e21) {
      raw = amount.toFixed(8).replace(/\.?0+$/, '');
    } else {
      return undefined;
    }
  }

  return PLAIN_DECIMAL_PATTERN.test(raw) ? raw : undefined;
};

export const encodeStartParam = (currencies: TelegramSharedCurrency[]): string => {
  const seen = new Set<string>();
  const parts: string[] = [];
  let currentLength = 0;

  for (const item of currencies) {
    const code = item.code.trim().toUpperCase();
    if (!code || !CODE_PATTERN.test(code) || seen.has(code)) continue;
    seen.add(code);

    const decimal = typeof item.amount === 'number' ? formatDecimalAmount(item.amount) : undefined;
    const segment = decimal ? `${code}_${decimal.replace('.', '_')}` : code;
    const addedLength = parts.length === 0 ? segment.length : segment.length + 1;

    if (currentLength + addedLength > MAX_START_PARAM_LENGTH) {
      break;
    }

    parts.push(segment);
    currentLength += addedLength;
  }

  return parts.join('-');
};

export const decodeStartParam = (param: string): TelegramSharedCurrency[] => {
  const trimmed = param.trim();
  if (!trimmed) return [];

  const seen = new Set<string>();
  const result: TelegramSharedCurrency[] = [];

  for (const segment of trimmed.split('-')) {
    if (!segment) continue;

    const pieces = segment.split('_');
    if (pieces.length > 3) continue;

    const [rawCode, intPart, fracPart] = pieces;
    const code = rawCode.trim().toUpperCase();
    if (!code || !CODE_PATTERN.test(code) || seen.has(code)) continue;
    seen.add(code);

    let amount: number | undefined;
    if (pieces.length >= 2) {
      const amountStr = pieces.length === 3 ? `${intPart}.${fracPart}` : intPart;
      if (PLAIN_DECIMAL_PATTERN.test(amountStr)) {
        const parsed = Number.parseFloat(amountStr);
        if (Number.isFinite(parsed) && parsed >= 0) {
          amount = parsed;
        }
      }
    }

    result.push({ code, amount });
  }

  return result;
};

export const createTelegramShareUrl = (
  currencies: TelegramSharedCurrency[],
  appUrl: string | undefined,
  fallbackWebUrl: string,
): string => {
  const payload = encodeStartParam(currencies);
  if (!payload) return fallbackWebUrl;

  const trimmedAppUrl = appUrl?.trim();
  if (!trimmedAppUrl) return fallbackWebUrl;

  try {
    const url = new URL(trimmedAppUrl);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return fallbackWebUrl;
    }
    url.searchParams.set('startapp', payload);
    return url.toString();
  } catch {
    return fallbackWebUrl;
  }
};

export const buildTelegramShareDialogUrl = (shareUrl: string, text?: string): string => {
  const dialogUrl = new URL('https://t.me/share/url');
  dialogUrl.searchParams.set('url', shareUrl);

  const trimmedText = text?.trim();
  if (trimmedText) {
    dialogUrl.searchParams.set('text', trimmedText);
  }

  return dialogUrl.toString();
};

export const getStartParamFromSearch = (search: string): string | undefined => {
  if (!search) return undefined;
  const value = new URLSearchParams(search).get('tgWebAppStartParam')?.trim();
  return value && value.length > 0 ? value : undefined;
};
