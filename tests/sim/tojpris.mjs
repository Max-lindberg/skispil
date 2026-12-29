// Hvad koster hvert outfit pr. billede i tøjets regnekerne? Samme optagne tur (hop med greb) for alle sæt, så tallene kan sammenlignes.
// node tests/sim/tojpris.mjs [navne,med,komma] [runder]     JSON=1 giver kun tal. Den laveste af runderne tæller: resten er andre programmers støj.
import { emptyInput, f, newSim, spawnOf, thrower } from './lib.mjs';
import { Garment } from '../../src/render/cloth.js';
import { OUTFITS } from '../../src/render/looks.js';
const kun = process.argv[2] && process.argv[2] !== 'alle' ? process.argv[2].split(',') : null,
  runder = +(process.argv[3] ?? 4),
  hz = 120,
  sub = 3;
const stiff = (o) => (o.fabric === 'puffer' ? 1 : o.fabric === 'fleece' ? 0.35 : o.fabric === 'denim' ? 0.8 : 0.5);
const sim = newSim({ gear: 'ski' }),
  spil = thrower('cork', 0.3, 0.6, { grab: 'handR', ga: 0.12, gb: 0.5 });
sim.respawn(spawnOf(sim, 'Large'));
const t0 = sim.time,
  Q = [];
for (let i = 0; i < 5 * hz; i++) {
  sim.advance(1 / hz, { ...emptyInput(), ...spil(sim, sim.time - t0) });
  sim.drain();
  Q.push({ S: Float32Array.from(sim.snapshot()), t: sim.time });
}
const L = Object.entries(OUTFITS)
  .filter(([k]) => !kun || kun.includes(k))
  .map(([k, o]) => ({
    k,
    G: ['pants', 'jacket'].map(
      (d) =>
        new Garment(
          sim.rider.sk,
          d,
          { ...o[d], jakke: d === 'pants' ? o.jacket : null, stiff: stiff(o[d]) },
          false,
          0.025,
        ),
    ),
    ms: [1e9, 1e9],
  }));
const koer = (G) => {
  let c0 = null,
    v = [0, 0, 0],
    a = [0, 0, 0];
  const ms = [0, 0];
  for (const g of G) g.reset();
  for (const { S, t } of Q) {
    const c = [0, 1, 2].map((q) => (S[q] + S[14 + q]) / 2);
    let g = [0, -9.81, 0];
    if (c0) {
      const nv = c.map((x, q) => (x - c0[q]) * hz);
      let na = nv.map((x, q) => (x - v[q]) * hz);
      const l = Math.hypot(...na);
      if (l > 45) na = na.map((x) => (x * 45) / l);
      a = a.map((x, q) => x + (na[q] - x) * 0.45);
      v = nv;
      g = [-a[0], -9.81 - a[1], -a[2]];
    }
    const env = { S, com: c, g, air: v.map((x) => -x), t, gust: 0 };
    G.forEach((q, j) => {
      const t1 = performance.now();
      q.step(1 / hz, env, sub);
      if (c0) ms[j] += performance.now() - t1;
    });
    c0 = c;
  }
  return ms.map((x) => x / (Q.length - 1));
};
for (let r = 0; r < runder; r++) for (const o of L) koer(o.G).forEach((m, j) => (o.ms[j] = Math.min(o.ms[j], m)));
L.sort((a, b) => b.ms[0] + b.ms[1] - a.ms[0] - a.ms[1]);
if (process.env.JSON)
  console.log(
    JSON.stringify(
      L.map((o) => ({ k: o.k, ms: o.ms[0] + o.ms[1], pk: o.G.map((g) => g.n), tr: o.G.map((g) => g.ea.length) })),
    ),
  );
else
  for (const o of L)
    console.log(
      `${o.k.padEnd(14)} ${f(o.ms[0] + o.ms[1], 3)} ms (bukser ${f(o.ms[0], 3)}, ${o.G[0].n} punkter, ${o.G[0].ea.length} tråde | overdel ${f(o.ms[1], 3)}, ${o.G[1].n} punkter, ${o.G[1].ea.length} tråde)`,
    );
