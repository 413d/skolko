import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';
import { createTestViteServer, installSdkGlobals } from './helpers/vite-loader.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC_DIR = path.join(REPO_ROOT, 'src');

async function makeTempDir(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'skolko-tg-bundle-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function buildWithTelegramFlag(t, flagValue, dotenvExtra = '') {
  const outDir = await makeTempDir(t);
  const envDir = await makeTempDir(t);
  await writeFile(
    path.join(envDir, '.env'),
    [
      'VITE_APP_TITLE=Skolko',
      'VITE_THEME_COLOR_DARK="#0c0a09"',
      'VITE_THEME_COLOR_LIGHT="#ffffff"',
      'VITE_EXCHANGE_RATES_API_URL=https://example.com/api/exchange-rates',
      dotenvExtra,
    ].join('\n'),
    'utf8',
  );

  const prevFlag = process.env.VITE_ENABLE_TELEGRAM;
  const prevEnvDir = process.env.VITE_ENV_DIR;
  process.env.VITE_ENV_DIR = envDir;
  if (flagValue === undefined) {
    delete process.env.VITE_ENABLE_TELEGRAM;
  } else {
    process.env.VITE_ENABLE_TELEGRAM = flagValue;
  }

  try {
    await build({
      configFile: path.join(REPO_ROOT, 'vite.config.ts'),
      logLevel: 'error',
      build: { outDir },
    });
  } finally {
    if (prevFlag === undefined) {
      delete process.env.VITE_ENABLE_TELEGRAM;
    } else {
      process.env.VITE_ENABLE_TELEGRAM = prevFlag;
    }
    if (prevEnvDir === undefined) {
      delete process.env.VITE_ENV_DIR;
    } else {
      process.env.VITE_ENV_DIR = prevEnvDir;
    }
  }

  return outDir;
}

async function collectFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await collectFiles(fullPath));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }

  return files;
}

test('thin bundle: omits telegram chunk, SDK/provider code, and SW rules when VITE_ENABLE_TELEGRAM is unset or false', async (t) => {
  const server = await createTestViteServer(t, { enableTelegram: false });
  const viteConfigMod = await server.ssrLoadModule('/vite.config.ts');
  assert.strictEqual(
    typeof viteConfigMod.isTelegramBuildEnabled,
    'function',
    'vite.config.ts must export isTelegramBuildEnabled',
  );
  assert.strictEqual(
    viteConfigMod.isTelegramBuildEnabled({ VITE_ENABLE_TELEGRAM: 'false' }, { VITE_ENABLE_TELEGRAM: 'true' }),
    false,
    'process.env.VITE_ENABLE_TELEGRAM=false must override .env VITE_ENABLE_TELEGRAM=true',
  );
  assert.strictEqual(
    viteConfigMod.isTelegramBuildEnabled({}, { VITE_ENABLE_TELEGRAM: '0' }),
    false,
    'non-"true" values must disable Telegram build',
  );
  assert.strictEqual(
    viteConfigMod.isTelegramBuildEnabled({ VITE_ENABLE_TELEGRAM: '' }, { VITE_ENABLE_TELEGRAM: 'true' }),
    false,
    'empty-string process.env.VITE_ENABLE_TELEGRAM must override .env and disable Telegram build',
  );
  assert.strictEqual(
    viteConfigMod.isTelegramBuildEnabled({}, {}),
    false,
    'unset env must disable Telegram build',
  );
  assert.strictEqual(
    viteConfigMod.isTelegramBuildEnabled({}, { VITE_ENABLE_TELEGRAM: 'true' }),
    true,
    'VITE_ENABLE_TELEGRAM="true" must enable Telegram build',
  );

  for (const [flagValue, dotenvExtra] of [
    [undefined, ''],
    ['false', 'VITE_ENABLE_TELEGRAM=true\n'],
  ]) {
    const outDir = await buildWithTelegramFlag(t, flagValue, dotenvExtra);
    const indexHtml = await readFile(path.join(outDir, 'index.html'), 'utf8');
    const swCode = await readFile(path.join(outDir, 'sw.js'), 'utf8');
    const assetsDir = path.join(outDir, 'assets');
    const assets = await readdir(assetsDir);

    assert.strictEqual(
      assets.filter((f) => /^telegram-.*\.js$/.test(f)).length,
      0,
      `thin build (flag=${String(flagValue)}) must not emit telegram-*.js chunk`,
    );
    assert.doesNotMatch(indexHtml, /%VITE_/, 'thin index.html must not contain unreplaced %VITE_*% placeholders');
    assert.doesNotMatch(indexHtml, /telegram|tgwebapp|@twa-dev/i, 'thin index.html must contain zero Telegram references');
    assert.doesNotMatch(swCode, /telegram|tgwebapp|@twa-dev/i, 'thin sw.js must contain zero Telegram rules');

    const jsAssets = assets.filter((f) => f.endsWith('.js'));
    assert.ok(jsAssets.length >= 1, 'expected at least one entry .js asset in thin build');
    for (const file of jsAssets) {
      const code = await readFile(path.join(assetsDir, file), 'utf8');
      assert.doesNotMatch(
        code,
        /telegram|tgwebapp|@twa-dev/i,
        `thin asset ${file} (flag=${String(flagValue)}) must contain zero Telegram code`,
      );
      assert.doesNotMatch(
        code,
        /CloudStorage|saveStorageValue|getStorageValues|deleteStorageValues|getStorageKeys|cloud-storage-sync|telegramCloud/i,
        `thin asset ${file} (flag=${String(flagValue)}) must contain zero CloudStorage sync code`,
      );
      assert.doesNotMatch(
        code,
        /\.on\([^)]*,\s*\(\s*\w+\s*,\s*\w+\s*\)\s*=>\s*\w+\.length\s*===\s*0\s*&&\s*\w+\.length\s*===\s*0/,
        `thin asset ${file} (flag=${String(flagValue)}) must contain zero cloud-storage-sync presets hydration reducers`,
      );
      assert.doesNotMatch(
        code,
        /\.on\([^)]*,\s*\(\s*\w+\s*,\s*\{\s*lines\s*:\s*\w+\s*\}\s*\)\s*=>\s*\w+\s*\?\?\s*\w+/,
        `thin asset ${file} (flag=${String(flagValue)}) must contain zero cloud-storage-sync converter hydration reducers`,
      );
    }
  }

  const dotenvEnabledOutDir = await buildWithTelegramFlag(t, undefined, 'VITE_ENABLE_TELEGRAM=true\n');
  const dotenvEnabledAssets = await readdir(path.join(dotenvEnabledOutDir, 'assets'));
  assert.strictEqual(
    dotenvEnabledAssets.filter((f) => /^telegram-.*\.js$/.test(f)).length,
    1,
    'isolated .env with VITE_ENABLE_TELEGRAM=true must emit telegram-*.js when shell flag is unset',
  );
});

test('bundle: @twa-dev/sdk is isolated in async telegram chunk and excluded from entry HTML and SW precache', async (t) => {
  const outDir = await buildWithTelegramFlag(t, 'true');

  const indexHtml = await readFile(path.join(outDir, 'index.html'), 'utf8');
  assert.doesNotMatch(
    indexHtml,
    /telegram-/i,
    'index.html must not script-load or modulepreload telegram chunk',
  );

  const assetsDir = path.join(outDir, 'assets');
  const assets = await readdir(assetsDir);
  const telegramChunks = assets.filter((f) => /^telegram-.*\.js$/.test(f));
  assert.strictEqual(
    telegramChunks.length,
    1,
    `expected 1 telegram-*.js chunk, found: ${assets.join(', ')}`,
  );

  const telegramChunkCode = await readFile(path.join(assetsDir, telegramChunks[0]), 'utf8');
  assert.ok(
    telegramChunkCode.includes('web_app_ready') || telegramChunkCode.includes('TelegramWebviewProxy'),
    'telegram-*.js chunk must contain @twa-dev/sdk implementation',
  );

  const entryChunks = assets.filter((f) => /^index-.*\.js$/.test(f));
  assert.ok(entryChunks.length >= 1, 'expected entry index-*.js chunk');
  for (const entry of entryChunks) {
    const code = await readFile(path.join(assetsDir, entry), 'utf8');
    assert.ok(
      !code.includes('TelegramWebviewProxy.postEvent(') && !code.includes('web_app_ready'),
      'entry chunk must not inline Telegram SDK',
    );
  }

  const sw = await readFile(path.join(outDir, 'sw.js'), 'utf8');
  assert.doesNotMatch(
    sw,
    /telegram-[A-Za-z0-9_-]+\.js/,
    'browser SW precache manifest must not request telegram chunk',
  );
  assert.match(sw, /telegram-/, 'SW must include runtimeCaching pattern for telegram chunk');
  assert.match(sw, /telegram-sdk-cache/, 'SW must include dedicated cacheName for telegram chunk');
  assert.match(sw, /CacheFirst/, 'SW must use CacheFirst for telegram chunk runtimeCaching');

  const routePatternMatch = sw.match(/\/\\\/assets\\\/telegram-\.\*\\\.js\$\//)
    ?? sw.match(/\/assets\/telegram-.*\.js\$/);
  assert.ok(routePatternMatch, 'SW must include /\\/assets\\/telegram-.*\\.js$/ runtimeCaching pattern');
  const telegramAssetRoute = /\/assets\/telegram-.*\.js$/;
  assert.match('/assets/telegram-abc123.js', telegramAssetRoute);
  assert.match('/skolko/assets/telegram-abc123.js', telegramAssetRoute);
});

test('bundle execution: Rolldown emitted telegram-*.js CJS wrapper unwraps to working WebApp via loadTelegramSdk', async (t) => {
  const server = await createTestViteServer(t, { enableTelegram: true });
  const { loadTelegramSdk } = await server.ssrLoadModule(
    '/src/shared/lib/telegram/load-sdk.ts',
  );

  const outDir = await buildWithTelegramFlag(t, 'true');

  const assetsDir = path.join(outDir, 'assets');
  const assets = await readdir(assetsDir);
  const telegramChunk = assets.find((f) => /^telegram-.*\.js$/.test(f));
  const entryChunk = assets.find((f) => /^index-.*\.js$/.test(f));
  assert.ok(telegramChunk, 'expected telegram-*.js chunk');
  assert.ok(entryChunk, 'expected index-*.js chunk');

  const entryCode = await readFile(path.join(assetsDir, entryChunk), 'utf8');
  assert.ok(
    entryCode.includes('Failed to resolve WebApp instance from @twa-dev/sdk module'),
    'entry chunk must include validated WebApp unwrapping from load-sdk.ts',
  );

  const telegramCode = await readFile(path.join(assetsDir, telegramChunk), 'utf8');
  const importSymMatch = telegramCode.match(
    /import\s*\{\s*([A-Za-z0-9_$]+)(?:\s+as\s+[A-Za-z0-9_$]+)?\s*\}\s*from\s*["']\.\/index-[^"']+\.js["']/,
  );
  assert.ok(importSymMatch, 'expected telegram chunk to import CJS helper from index chunk');
  const runtimeHelperExport = importSymMatch[1];

  const runtimeCode = `
const objCreate = Object.create;
const defProp = Object.defineProperty;
const getDesc = Object.getOwnPropertyDescriptor;
const getNames = Object.getOwnPropertyNames;
const getProto = Object.getPrototypeOf;
const hasOwn = Object.prototype.hasOwnProperty;

const commonJsMin = (cb, mod) => () => (mod || cb((mod = { exports: {} }).exports, mod), mod.exports);
export { commonJsMin as ${runtimeHelperExport} };

const copyProps = (to, from, except, desc) => {
  if (from && (typeof from === 'object' || typeof from === 'function')) {
    for (const key of getNames(from)) {
      if (!hasOwn.call(to, key) && key !== except) {
        defProp(to, key, {
          get: () => from[key],
          enumerable: !(desc = getDesc(from, key)) || desc.enumerable,
        });
      }
    }
  }
  return to;
};

export const toEsm = (mod, isNodeMode, target) => (
  target = mod != null ? objCreate(getProto(mod)) : {},
  copyProps(
    isNodeMode || !mod || !mod.__esModule
      ? defProp(target, 'default', { value: mod, enumerable: true })
      : target,
    mod,
  )
);
`;
  await writeFile(path.join(assetsDir, 'rolldown-runtime.mjs'), runtimeCode, 'utf8');
  const patchedTelegramCode = telegramCode.replace(
    /from\s*["']\.\/index-[^"']+\.js["']/,
    'from"./rolldown-runtime.mjs"',
  );
  assert.notStrictEqual(patchedTelegramCode, telegramCode, 'expected telegram chunk to import index chunk');
  const evalPath = path.join(assetsDir, 'telegram-eval.mjs');
  await writeFile(evalPath, patchedTelegramCode, 'utf8');

  installSdkGlobals(
    t,
    '#tgWebAppVersion=8.0&tgWebAppPlatform=weba&tgWebAppThemeParams=%7B%22bg_color%22%3A%22%2317212b%22%7D',
  );

  const { toEsm } = await import(pathToFileURL(path.join(assetsDir, 'rolldown-runtime.mjs')).href);
  const chunkNs = await import(pathToFileURL(evalPath).href);
  const cjsFactory = Object.values(chunkNs).find((value) => typeof value === 'function');
  assert.ok(
    cjsFactory || (chunkNs.default && typeof chunkNs.default === 'object'),
    'expected telegram chunk to export a CJS factory function or default CJS module object',
  );
  const esmWrapped = toEsm(cjsFactory ? cjsFactory() : chunkNs.default, 1);

  const webApp = await loadTelegramSdk(async () => esmWrapped);

  assert.strictEqual(typeof webApp.ready, 'function');
  assert.strictEqual(typeof webApp.onEvent, 'function');
  assert.strictEqual(typeof webApp.offEvent, 'function');
  assert.strictEqual(webApp.themeParams?.bg_color, '#17212b');
  assert.doesNotThrow(() => {
    webApp.ready();
    const handler = () => {};
    webApp.onEvent('themeChanged', handler);
    webApp.offEvent('themeChanged', handler);
  });
});

test('boundaries: no static SDK imports, no --tg-theme-* vars, and no userAgent detection in src/', async () => {
  const srcFiles = await collectFiles(SRC_DIR);
  const indexHtml = await readFile(path.join(REPO_ROOT, 'index.html'), 'utf8');

  assert.ok(!indexHtml.includes('var(--tg-theme-'), 'index.html must not reference var(--tg-theme-*)');

  for (const filePath of srcFiles) {
    const relPath = path.relative(REPO_ROOT, filePath).split(path.sep).join('/');
    const content = await readFile(filePath, 'utf8');

    assert.ok(
      !content.includes('var(--tg-theme-'),
      `${relPath} must not reference var(--tg-theme-*) directly`,
    );

    if (content.includes('@twa-dev/sdk')) {
      assert.strictEqual(
        relPath,
        'src/shared/lib/telegram/load-sdk.ts',
        `@twa-dev/sdk may only be referenced in src/shared/lib/telegram/load-sdk.ts, found in ${relPath}`,
      );
      assert.doesNotMatch(
        content,
        /^\s*import\s+(?!type\b)[\s\S]*?from\s+['"]@twa-dev\/sdk['"]/m,
        'load-sdk.ts must not use static value import for @twa-dev/sdk',
      );
      assert.match(
        content,
        /import\(\s*['"]@twa-dev\/sdk['"]\s*\)/,
        'load-sdk.ts must dynamically import @twa-dev/sdk',
      );
    }

    if (relPath.startsWith('src/shared/lib/telegram/')) {
      assert.ok(
        !content.includes('userAgent'),
        `${relPath} must not use navigator.userAgent for Telegram detection`,
      );
    } else {
      assert.doesNotMatch(
        content,
        /\bWebApp\./,
        `${relPath} must not reference WebApp.* directly`,
      );
    }
  }
});
