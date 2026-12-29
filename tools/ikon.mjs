// Tegner public/ikon.png, det ikon telefonen viser på hjemmeskærmen. Skal kun køres, når mærket i src/render/logo.js er ændret.
// node tools/ikon.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { logoSvg } from '../src/render/logo.js';
import { CHROME } from '../tests/chrome.mjs';
const N = 512, // både iPhone og Android gør det selv mindre
  B = 0.66; // krabbens bredde. Android klipper ikonet rundt, og så langt inde er der altid plads
mkdirSync(new URL('../public/', import.meta.url), { recursive: true });
const b = await chromium.launch({ executablePath: CHROME, headless: true }),
  p = await b.newPage({ viewport: { width: N, height: N } });
await p.setContent(
  `<body style="margin:0;height:100vh;display:grid;place-items:center;background:#12161c"><div style="width:${B * 100}%">${logoSvg({ udgave: 'lille', farver: '#ff5a1f', titel: '' })}</div><style>svg{display:block;width:100%;height:auto}</style>`,
);
await p.screenshot({ path: new URL('../public/ikon.png', import.meta.url).pathname });
await b.close();
