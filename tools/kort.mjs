// Banen set oppefra med skygger, så formerne kan ses. node tools/kort.mjs ud.png x0 x1 s0 s1 [m pr. punkt] [bane]
import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { BANER } from '../src/core/baner.js';
import { Terrain } from '../src/core/terrain.js';
const [ud, x0, x1, s0, s1, m = 0.25, bane = 'bjerg'] = process.argv.slice(2).map((q, i) => (i && i < 6 ? +q : q)),
  t = new Terrain(BANER[bane]),
  w = Math.round((s1 - s0) / m),
  h = Math.round((x1 - x0) / m),
  D = Buffer.alloc(w * h * 3),
  S = {},
  L = [-0.35, 0.72, 0.6];
// s løber mod højre, x nedad
for (let j = 0; j < h; j++)
  for (let i = 0; i < w; i++) {
    const s = s0 + i * m,
      x = x0 + j * m;
    t.sample(x, -s, S);
    let v = Math.max(0, S.nx * L[0] + S.ny * L[1] + S.nz * L[2]) * 235;
    const p = t.powder(x, -s) > 0.05,
      k = (j * w + i) * 3;
    D[k] = p ? v * 0.8 : S.ramp ? v : v * 0.97;
    D[k + 1] = p ? v * 0.86 : S.ramp ? v * 0.8 : v * 0.98;
    D[k + 2] = p ? v * 0.95 : S.ramp ? v * 0.62 : v;
  }
for (const r of t.rails)
  for (const p of r.pts)
    for (let a = -1; a <= 1; a++) {
      const i = Math.round((-p.z - s0) / m),
        j = Math.round((p.x - x0) / m) + a;
      if (i >= 0 && i < w && j >= 0 && j < h) D.set([210, 40, 20], (j * w + i) * 3);
    }
writeFileSync(ud + '.ppm', Buffer.concat([Buffer.from(`P6 ${w} ${h} 255\n`), D]));
execFileSync('magick', [ud + '.ppm', ud]);
rmSync(ud + '.ppm');
