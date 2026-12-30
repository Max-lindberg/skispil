// Er den sne, man ser, den samme som den, man kører på? Tegner alle sneens trekanter ned på et kort oppefra og sammenligner med fysikkens højde.
// npm run build && node tests/flade.mjs [bane=egen] [x=-80,80] [s=0,1490] [px=0.15 (meter pr. punkt)] [graense=0.05] [v=20 (vis så mange steder)] [fil=en anden index.html]
import { pathToFileURL } from 'node:url';
import { open } from './web.mjs';
const A = Object.fromEntries(process.argv.slice(2).map((q) => q.split('='))),
  [x0, x1] = (A.x ?? '-80,80').split(',').map(Number),
  [s0, s1] = (A.s ?? '0,1490').split(',').map(Number),
  px = +(A.px ?? 0.15),
  graense = +(A.graense ?? 0.05);
const { page, log, close } = await open({
  w: 960,
  h: 540,
  url: A.fil ? pathToFileURL(A.fil).href : new URL('../dist/index.html', import.meta.url).href,
  bane: A.bane ?? 'egen',
  synk: true,
});
page.setDefaultTimeout(600000);
await page.evaluate(() => {
  window.testing = window.manual = true;
  window.store.data.coach = 9;
  if (window.ui.menu) window.ui.close();
});
const r = await page.evaluate(
  async ([x0, x1, s0, s1, px, graense]) => {
    const g = window.game,
      W = g.world,
      T = g.sim.terrain,
      sne = new Set([W.mSnow, W.mRamp, W.mLine]),
      CELLE = 2,
      celler = new Map();
    let n = 0,
      galt = 0;
    const tegnet = [];
    W.course.updateMatrixWorld(true);
    W.course.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || !sne.has(o.material)) return;
      // de små felter er udsnit af de samlede flader, så hver flade tegnes kun én gang, i sin tætte udgave
      const f = W.flader?.find((q) => q.hel === o);
      if (!f && W.flader?.some((q) => q.L.some((c) => c.base === o))) return;
      tegnet.push([o, f ? f.taet : Infinity]);
    });
    // et stykke på 60 m ad gangen
    for (let a = s0; a < s1; a += 60) {
      const b = Math.min(s1, a + 60),
        w = Math.round((x1 - x0) / px),
        h = Math.round((b - a) / px),
        Y = new Float32Array(w * h).fill(-1e9);
      for (const [o, slut] of tegnet) {
        const P = o.geometry.attributes.position.array,
          I = o.geometry.index.array,
          e = o.matrixWorld.elements,
          N = Math.min(I.length, slut);
        for (let k = 0; k < N; k += 3) {
          const p = I[k] * 3,
            q = I[k + 1] * 3,
            t = I[k + 2] * 3,
            // fladerne er kun flyttet, aldrig drejet
            ax = (P[p] + e[12] - x0) / px,
            as = (-(P[p + 2] + e[14]) - a) / px,
            bx = (P[q] + e[12] - x0) / px,
            bs = (-(P[q + 2] + e[14]) - a) / px,
            cx = (P[t] + e[12] - x0) / px,
            cs = (-(P[t + 2] + e[14]) - a) / px;
          const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)),
            i1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)),
            j0 = Math.max(0, Math.ceil(Math.min(as, bs, cs) - 0.5)),
            j1 = Math.min(h - 1, Math.floor(Math.max(as, bs, cs) - 0.5));
          if (i0 > i1 || j0 > j1) continue;
          const d = (bx - ax) * (cs - as) - (cx - ax) * (bs - as);
          if (d <= 1e-9) continue; // vender bagsiden opad og bliver ikke tegnet
          for (let j = j0; j <= j1; j++)
            for (let i = i0; i <= i1; i++) {
              const X = i + 0.5,
                S = j + 0.5,
                v = ((X - ax) * (cs - as) - (cx - ax) * (S - as)) / d,
                z = ((bx - ax) * (S - as) - (X - ax) * (bs - as)) / d;
              if (v < -1e-6 || z < -1e-6 || v + z > 1 + 1e-6) continue;
              const y = P[p + 1] + (P[q + 1] - P[p + 1]) * v + (P[t + 1] - P[p + 1]) * z + e[13];
              if (y > Y[j * w + i]) Y[j * w + i] = y;
            }
        }
      }
      const H = new Float32Array(w * h);
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const x = x0 + (i + 0.5) * px,
            s = a + (j + 0.5) * px;
          H[j * w + i] = T.height(x, -s) + T.powder(x, -s);
        }
      const R = Math.max(1, Math.round(0.3 / px));
      for (let j = R; j < h - R; j++)
        for (let i = R; i < w - R; i++) {
          const k = j * w + i;
          // væggen på et afsæt er lodret, så dér er to punkter ved siden af hinanden altid forskellige
          const lod = Math.max(
            Math.abs(H[k + R] - H[k]),
            Math.abs(H[k - R] - H[k]),
            Math.abs(H[k + R * w] - H[k]),
            Math.abs(H[k - R * w] - H[k]),
          );
          if (lod > R * px * 0.75) continue;
          n++;
          const d = Y[k] - H[k];
          if (Math.abs(d) < graense) continue;
          galt++;
          const x = x0 + (i + 0.5) * px,
            s = a + (j + 0.5) * px,
            c = `${Math.floor(x / CELLE)},${Math.floor(s / CELLE)}`,
            q = celler.get(c) ?? { n: 0, d: 0, x, s };
          q.n++;
          if (Math.abs(d) > Math.abs(q.d)) Object.assign(q, { d, x, s });
          celler.set(c, q);
        }
      await new Promise((r) => setTimeout(r));
    }
    return {
      n,
      galt,
      flader: tegnet.length,
      C: [...celler.values()].sort((p, q) => q.n * Math.abs(q.d) - p.n * Math.abs(p.d)),
    };
  },
  [x0, x1, s0, s1, px, graense],
);
const areal = r.galt * px * px;
console.log(
  `${r.flader} flader, ${r.n} punkter: ${((100 * r.galt) / r.n).toFixed(3)} % (${areal.toFixed(1)} m²) er mere end ${graense * 100} cm ved siden af, ${r.C.length} steder`,
);
for (const c of r.C.slice(0, +(A.v ?? 20)))
  console.log(
    `  x ${c.x.toFixed(1).padStart(6)} s ${c.s.toFixed(1).padStart(7)}: tegnet ${(c.d * 100).toFixed(0).padStart(5)} cm ${c.d > 0 ? 'over ' : 'under'} sneen, ${(c.n * px * px).toFixed(2)} m²`,
  );
if (log.length) console.log(log.slice(0, 3).join('\n'));
await close();
