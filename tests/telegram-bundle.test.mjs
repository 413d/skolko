import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC_DIR = path.join(REPO_ROOT, 'src');

async function makeTempDir(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'skolko-tg-bundle-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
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

test('bundle: @twa-dev/sdk is isolated in async telegram chunk and excluded from entry HTML and SW precache', async (t) => {
  const outDir = await makeTempDir(t);
  await build({
    configFile: path.join(REPO_ROOT, 'vite.config.ts'),
    logLevel: 'error',
    build: { outDir },
  });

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
        'src/integrations/telegram/api/load-sdk.ts',
        `@twa-dev/sdk may only be referenced in src/integrations/telegram/api/load-sdk.ts, found in ${relPath}`,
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

    if (relPath.startsWith('src/integrations/telegram/')) {
      assert.ok(
        !content.includes('userAgent'),
        `${relPath} must not use navigator.userAgent for Telegram detection`,
      );
    }
  }
});
