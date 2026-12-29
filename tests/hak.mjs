// Hvad koster tid i de langsomme billeder? node tests/hak.mjs ski
import { open } from './web.mjs';
const { page, log, close } = await open({ w: 1512, h: 860, synk: true });
await page.mouse.click(900, 400);
await page.evaluate(() => {
  window.testing = true;
  window.ui.menu && window.ui.close();
  window.store.data.coach = 9;
});
for (const gear of (process.argv[2] ?? 'ski,board').split(',')) {
  const r = await page.evaluate(
    (gear) =>
      new Promise((done) => {
        const g = window.game,
          T = {},
          wrap = (o, k, n) => {
            const f = o[k];
            o[k] = function (...a) {
              const t = performance.now(),
                r = f.apply(this, a);
              T[n] = (T[n] ?? 0) + performance.now() - t;
              return r;
            };
            return () => (o[k] = f);
          };
        g.applyRider(gear, false);
        g.respawn(g.map.spawns[1]);
        const un = [
            wrap(g.sim, 'advance', 'fysik'),
            wrap(g.view, 'update', 'tøj+rytter'),
            wrap(g.spray, 'step', 'stænk'),
            wrap(g.tracks, 'flush', 'spor'),
            wrap(g.world, 'update', 'verden'),
            wrap(g.world, 'focus', 'fokus'),
            wrap(g.renderer, 'render', 'tegn'),
            wrap(g, 'frame', 'alt'),
          ],
          S = [];
        let last = 0,
          t0 = performance.now(),
          sum = {},
          n = 0,
          warm = 40;
        const each = (t) => {
          const d = t - last,
            q = { ...T };
          for (const k in T) T[k] = 0;
          if (last && warm-- < 0) {
            n++;
            for (const k in q) sum[k] = (sum[k] ?? 0) + q[k];
            if (d > 17) S.push({ d, s: -g.sim.rider.com.z, fase: g.sim.ctrl.phase, ...q });
          }
          last = t;
          if (performance.now() - t0 > 16000 || g.sim.rider.com.z < -440) {
            un.forEach((f) => f());
            for (const k in sum) sum[k] /= n;
            done({ S, sum, n });
          } else requestAnimationFrame(each);
        };
        requestAnimationFrame(each);
      }),
    gear,
  );
  const f = (x) => x.toFixed(1).replace('.', ',');
  console.log(
    `${gear}: i snit ${Object.entries(r.sum)
      .map(([k, v]) => `${k} ${f(v)}`)
      .join(', ')} ms (${r.n} billeder)`,
  );
  for (const q of r.S)
    console.log(
      `  ${f(q.d)} ms ved s ${q.s.toFixed(0)} (${q.fase}): ${Object.entries(q)
        .filter(([k, v]) => !['d', 's', 'fase'].includes(k) && v > 0.3)
        .map(([k, v]) => `${k} ${f(v)}`)
        .join(', ')}`,
    );
}
await close();
