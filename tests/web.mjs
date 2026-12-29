// Åbner det rigtige spil i Chrome på Mac'ens grafikkort.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { BANER } from '../src/core/baner.js';
import { CHROME, GPU } from './chrome.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));

/** bane: 'classic' = den første park, som de fleste prøver er skrevet til. 'egen' = den bane, spillet selv vælger. */
export async function open({
  w = 1280,
  h = 720,
  dpr = 1,
  head = false,
  init,
  url,
  args = [],
  synk = false,
  bane = 'classic',
  ctx: mere = {},
} = {}) {
  let srv = null;
  if (!url) {
    srv = await createServer({
      root,
      configFile: root + 'vite.config.js',
      logLevel: 'error',
      server: {
        port: 3410 + Math.floor(Math.random() * 80),
        strictPort: false,
        host: '127.0.0.1',
        hmr: false,
        watch: null,
      },
    });
    await srv.listen();
    url = srv.resolvedUrls.local[0];
  }
  const b = await chromium.launch({
    executablePath: CHROME,
    headless: !head,
    args: [
      ...GPU,
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--enable-gpu-rasterization',
      '--autoplay-policy=no-user-gesture-required',
      ...(synk ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync']),
      ...args,
    ],
  });
  const ctx = await b.newContext({
      viewport: { width: w, height: h },
      deviceScaleFactor: dpr,
      acceptDownloads: true,
      ...mere,
    }),
    page = await ctx.newPage(),
    log = [];
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' || m.type() === 'warning') log.push(`${m.type()}: ${t.slice(0, 900)}`);
  });
  page.on('pageerror', (e) => log.push('FEJL: ' + (e.stack ?? e).slice(0, 900)));
  if (init) await page.addInitScript(init);
  await page.goto(url, { timeout: 180000 }); // på en travl maskine kan de første filer tage over et halvt minut
  await page.waitForFunction(() => window.ready, null, { timeout: 180000 }).catch(() => log.push('blev aldrig klar'));
  if (bane !== 'egen') await page.evaluate((m) => window.game.setMap(m), BANER[bane]);
  return {
    page,
    log,
    ctx,
    url,
    close: async () => {
      await b.close();
      await srv?.close();
    },
  };
}
