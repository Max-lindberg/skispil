// Ser på tegningerne bag tøjet uden at starte spillet: mønstre, detaljer og tryk som flade billeder.
// node tests/toejark.mjs moenster ud.png        alle fire mønstre med rigtige farver, 2 × 2 fliser af hver
// node tests/toejark.mjs detaljer ud.png [type,type]   sømme og lommer (rød = højde, grøn = kantfarve, blå = tråd/mørkt)
// node tests/toejark.mjs tryk ud.png [motiv,motiv]
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { CHROME, GPU } from './chrome.mjs';
const [, , hvad = 'moenster', ud = 'ark.png', kun = ''] = process.argv,
  root = fileURLToPath(new URL('..', import.meta.url));
const srv = await createServer({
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
const b = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: [...GPU, '--enable-gpu', '--ignore-gpu-blocklist'],
  }),
  page = await (await b.newContext({ viewport: { width: 800, height: 600 } })).newPage(),
  log = [];
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && log.push(m.text().slice(0, 600)));
page.on('pageerror', (e) => log.push('FEJL ' + (e.stack ?? e).slice(0, 900)));
await page.goto(srv.resolvedUrls.local[0] + 'package.json');
const data = await page
  .evaluate(
    async ({ hvad, kun }) => {
      const st = document.createElement('style');
      st.textContent =
        "@font-face{font-family:'Archivo Black';src:url('/node_modules/@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff2')}";
      document.head.append(st);
      await document.fonts.load('400 40px "Archivo Black"').catch(() => {});
      const L = kun ? kun.split(',') : null,
        tid = {},
        ur = (n, f) => {
          const t = performance.now(),
            r = f();
          tid[n] = Math.round(performance.now() - t);
          return r;
        };
      const saml = (Q, cols) => {
        const w = Math.max(...Q.map((q) => q[1].width)),
          h = Math.max(...Q.map((q) => q[1].height)) + 26,
          c = document.createElement('canvas');
        c.width = cols * (w + 8);
        c.height = Math.ceil(Q.length / cols) * (h + 8);
        const g = c.getContext('2d');
        g.fillStyle = '#777';
        g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = '#fff';
        g.font = '20px sans-serif';
        Q.forEach(([n, k], i) => {
          const x = (i % cols) * (w + 8),
            y = Math.floor(i / cols) * (h + 8);
          g.fillText(n, x + 6, y + 19);
          g.drawImage(k, x, y + 26);
        });
        return c.toDataURL('image/png');
      };
      if (hvad === 'moenster') {
        const { brugMoenster, moenstre, LAG } = await import('/src/render/moenster.js'),
          P = Object.fromEntries(
            Object.entries((await import('/src/render/looks.js')).MOENSTERFARVER).map(([k, v]) => [
              k,
              [v.c1, v.c2, v.c3 ?? v.c1, v.c4 ?? v.c2],
            ]),
          ),
          Q = [];
        for (const n of Object.keys(LAG)) {
          if (L && !L.includes(n)) continue;
          ur(n, () => brugMoenster(n));
          const t = moenstre(),
            N = t.image.width,
            d = t.image.data,
            o = LAG[n] * N * N * 4,
            c = document.createElement('canvas');
          c.width = c.height = N;
          const g = c.getContext('2d'),
            I = g.createImageData(N, N),
            F = P[n].map((h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2));
          const sk = (w) => Math.max(0, Math.min(1, (w - 0.5) * 2.5 + 0.5));
          for (let i = 0; i < N * N; i++) {
            const k = o + i * 4,
              w = [sk(d[k] / 255), sk(d[k + 1] / 255), sk(d[k + 2] / 255)],
              r = Math.max(0, 1 - w[0] - w[1] - w[2]),
              s = 2 * (d[k + 3] / 255);
            for (let q = 0; q < 3; q++)
              I.data[i * 4 + q] =
                255 * Math.min(1, (F[0][q] * r + F[1][q] * w[0] + F[2][q] * w[1] + F[3][q] * w[2]) * s) ** 0.4545;
            I.data[i * 4 + 3] = 255;
          }
          g.putImageData(I, 0, 0);
          const e = document.createElement('canvas');
          e.width = e.height = N;
          const h = e.getContext('2d');
          h.drawImage(c, 0, 0, N / 2, N / 2);
          h.drawImage(c, N / 2, 0, N / 2, N / 2);
          h.drawImage(c, 0, N / 2, N / 2, N / 2);
          h.drawImage(c, N / 2, N / 2, N / 2, N / 2);
          Q.push([n + ' 2x2 fliser (1,24 m)', e]);
        }
        return { url: saml(Q, 2), tid };
      }
      if (hvad === 'detaljer') {
        const { ark } = await import('/src/render/detaljer.js'),
          Q = [];
        for (const [n, fn] of Object.entries(ark(L)))
          for (const [d, c] of Object.entries(ur(n, fn))) Q.push([`${n} ${d}`, c]);
        return { url: saml(Q, 2), tid };
      }
      if (hvad === 'tryk') {
        const { ark } = await import('/src/render/tryk.js'),
          Q = [];
        for (const [n, fn] of Object.entries(ark(L))) Q.push([n, ur(n, fn)]);
        return { url: saml(Q, 4), tid };
      }
      if (hvad === 'rem') {
        const { ark } = await import('/src/render/briller.js'),
          Q = [];
        for (const [n, fn] of Object.entries(ark(L))) Q.push([n, ur(n, fn)]);
        return { url: saml(Q, 1), tid };
      }
    },
    { hvad, kun },
  )
  .catch((e) => ({ fejl: e.message.slice(0, 1500) }));
if (data?.url) writeFileSync(ud, Buffer.from(data.url.split(',')[1], 'base64'));
console.log(data?.fejl ?? JSON.stringify(data?.tid), log.slice(0, 5).join('\n'));
await b.close();
await srv.close();
process.exitCode = data?.fejl ? 1 : 0;
