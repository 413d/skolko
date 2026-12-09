/* eslint-disable @typescript-eslint/consistent-type-definitions */
/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_APP_TITLE: string
  readonly VITE_THEME_COLOR_DARK: string
  readonly VITE_THEME_COLOR_LIGHT: string
  readonly VITE_EXCHANGE_RATES_API_URL: string
  readonly VITE_EXCHANGE_RATES_API_DATA_FIELD?: string
  readonly VITE_EXCHANGE_RATES_FALLBACK_API_URL?: string
  readonly VITE_EXCHANGE_RATES_FALLBACK_API_DATA_FIELD?: string
  readonly VITE_EXCHANGE_RATES_CACHE_TTL?: string
  readonly VITE_UMAMI_SITE_ID?: string
  readonly VITE_ENABLE_TELEGRAM?: string
  readonly VITE_TELEGRAM_APP_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
