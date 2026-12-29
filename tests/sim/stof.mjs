// Tøjet uden grafik: størrelse, fart og om stoffet holder sig pænt under et backflip.
import { performance } from 'node:perf_hooks';
import { Garment } from '../../src/render/cloth.js';
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const sim = newSim({ gear: 'ski' }),
  sk = sim.rider.sk;
let t0 = performance.now();
const G = [new Garment(sk, 'jacket', { fit: 0.8 }), new Garment(sk, 'pants', { fit: 0.8 })];
console.log(
  'bygget på',
  f(performance.now() - t0, 0),
  'ms',
  G.map((g) => `${g.kind}: ${g.n} punkter, ${g.ea.length} tråde, ${g.idx.length / 3} trekanter`).join(' | '),
);
sim.respawn(spawnOf(sim, 'Medium'));
const bad = new Map();
let S = null,
  ms = 0,
  n = 0,
  worst = 0,
  far = 0,
  nan = 0,
  vp = sim.rider.vcom.clone(),
  move = 0;
run(sim, 10, thrower('back', 0.35), {
  every: 1 / 60,
  each: (s) => {
    S = s.snapshot(S);
    const c = s.rider.com,
      v = s.rider.vcom,
      a = v.clone().sub(vp).multiplyScalar(60);
    vp.copy(v);
    const t = performance.now();
    const env = { S, com: [c.x, c.y, c.z], g: [-a.x, -9.81 - a.y, -a.z], air: [-v.x, -v.y, -v.z], t: s.time };
    for (const g of G) g.step(1 / 60, env);
    ms += performance.now() - t;
    n++;
    for (const g of G) {
      let m = 0;
      for (let e = 0; e < g.ea.length; e++) {
        if (g.ek[e] < 0.9) continue;
        const i = g.ea[e] * 3,
          j = g.eb[e] * 3,
          l = Math.hypot(g.x[i] - g.x[j], g.x[i + 1] - g.x[j + 1], g.x[i + 2] - g.x[j + 2]);
        m = Math.max(m, l / g.el[e]);
        if (!Number.isFinite(l)) nan++;
      }
      worst = Math.max(worst, m);
      for (let e = 0; e < g.ea.length; e++) {
        if (g.ek[e] < 0.9) continue;
        const a = g.ea[e],
          b = g.eb[e],
          i = a * 3,
          j = b * 3,
          l = Math.hypot(g.x[i] - g.x[j], g.x[i + 1] - g.x[j + 1], g.x[i + 2] - g.x[j + 2]) / g.el[e];
        const key = g.kind + e,
          o = bad.get(key);
        if (l > 1.6 && (!o || o.l < l))
          bad.set(key, {
            l,
            k: g.kind,
            L: g.el[e],
            t: s.time,
            ph: s.ctrl.phase,
            r: [g.rest[i], g.rest[i + 1], g.rest[i + 2]],
            w: [g.w[a], g.w[b]],
            dm: [g.dm[a], g.dm[b]],
            sk: Math.hypot(g.s1[i] - g.s1[j], g.s1[i + 1] - g.s1[j + 1], g.s1[i + 2] - g.s1[j + 2]) / g.el[e],
          });
      }
      for (let i = 0; i < g.n * 3; i += 3) {
        const d = Math.hypot(g.x[i] - g.s1[i], g.x[i + 1] - g.s1[i + 1], g.x[i + 2] - g.s1[i + 2]);
        far = Math.max(far, d);
        move += d;
      }
    }
  },
});
console.log(
  `pr. billede ${f(ms / n)} ms, største stræk ${f(worst)}x, længst fra kroppen ${f(far * 100, 1)} cm, i snit ${f((move / n / (G[0].n + G[1].n)) * 100, 1)} cm, NaN ${nan}`,
);
const L = [...bad.values()].sort((a, b) => b.l - a.l);
console.log(`${L.length} tråde over 1,6x`);
for (const e of L.slice(0, 14))
  console.log(
    `${e.k} ${f(e.l, 1)}x (kun krop ${f(e.sk, 1)}x) hvilelængde ${f(e.L * 100, 2)} cm ved ${e.r.map((v) => f(v)).join(', ')} fri ${e.w.join('/')} slør ${e.dm.map((v) => f(v * 100, 1)).join('/')} cm ${e.ph} t ${f(e.t)}`,
  );
