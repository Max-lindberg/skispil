import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { ikon, startHtml } from './src/ui/start.js';

/** Skriver ikonet og startbilledet ind i index.html, så mærket kun er tegnet ét sted (src/render/logo.js). */
const startbillede = {
  name: 'startbillede',
  transformIndexHtml: {
    order: 'pre',
    handler(html) {
      if (!html.includes('<!-- startbilledet -->'))
        throw new Error(
          'index.html er ikke kildefilen. Læg ikke den byggede fil fra dist/ i git: ret i src/, så bygger GitHub den selv.',
        );
      return html
        .replace('href="data:,"', () => `href="${ikon()}"`)
        .replace('<!-- startbilledet -->', () => startHtml());
    },
  },
};
/** Den samlede fil er 5 MB. Koden lægges sidst i filen, så startbilledet kan ses, mens resten hentes og læses. */
const kodeSidst = {
  name: 'kode-sidst',
  enforce: 'post',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      for (const f of Object.values(bundle)) {
        if (!f.fileName.endsWith('.html')) continue;
        const s = String(f.source),
          a = s.indexOf('<script type="module"'),
          b = s.indexOf('</script>', a) + 9,
          c = s.lastIndexOf('</body>');
        if (a > 0 && b > 8 && b < c) f.source = s.slice(0, a) + s.slice(b, c) + s.slice(a, b) + s.slice(c);
      }
    },
  },
};
/** Skriver LICENSES.txt ved siden af spillet. Pakkerne ligger inde i den byggede fil, og deres licenser kræver, at teksten følger med. */
const licenser = {
  name: 'licenser',
  generateBundle() {
    const laes = (f) => readFileSync(new URL(f, import.meta.url), 'utf8'),
      kilde = (r) => (r.url ?? r).replace(/^git\+|\.git$/g, ''),
      streg = '='.repeat(72),
      spil = JSON.parse(laes('package.json')),
      // også de pakker, pakkerne selv har med
      alle = (L, set = new Set()) => {
        for (const navn of L)
          if (!set.has(navn) && !navn.startsWith('@types/'))
            alle(Object.keys(JSON.parse(laes(`node_modules/${navn}/package.json`)).dependencies ?? {}), set.add(navn));
        return [...set];
      },
      pakker = alle(Object.keys(spil.dependencies)).map((navn) => {
        const p = JSON.parse(laes(`node_modules/${navn}/package.json`));
        return `${streg}\n${navn} ${p.version}, license ${p.license}\nSource: ${kilde(p.repository)}\n${streg}\n\n${laes(`node_modules/${navn}/LICENSE`).trim()}\n`;
      });
    const hoved = `Crab Park, license ${spil.license}\nCopyright (C) 2026 Max Lindberg and the Crab Park contributors\nSource: ${kilde(spil.repository)}\n\nThe game is built with these packages. They are inside index.html.\n`;
    this.emitFile({ type: 'asset', fileName: 'LICENSES.txt', source: [hoved, ...pakker].join('\n') });
  },
};

// `npm run build` giver én samlet HTML-fil, der kan åbnes uden server.
export default defineConfig(({ command }) => ({
  base: './',
  server: { port: 3400, strictPort: true, host: '127.0.0.1' },
  build: { target: 'esnext', chunkSizeWarningLimit: 9000, assetsInlineLimit: 1e8 },
  optimizeDeps: {
    include: [
      'three',
      'jolt-physics/wasm-compat',
      'three/examples/jsm/utils/BufferGeometryUtils.js',
      'mediabunny',
      'trystero',
    ],
  },
  esbuild: { target: 'esnext' },
  plugins: command === 'build' ? [startbillede, viteSingleFile(), kodeSidst, licenser] : [startbillede],
}));
