// Hvor dybt går skiene i den hårde sne i almindelig brug? node tests/sim/snedyb.mjs [v]
// Uden styring ned gennem parken fra hvert startsted og på tværs af banen, og kast på de store hop. Dybden er kanternes, målt vinkelret på sneen.
import { BANER } from '../../src/core/baner.js';
import { f, newSim, run, thrower } from './lib.mjs';
const vis = process.argv[2],
  sim = newSim({ map: BANER.claw }),
  r = sim.rider,
  K = sim.terrain.kickers.filter((k) => k.halfW < 12),
  ture = [];
for (const sp of sim.terrain.map.spawns)
  for (const dx of [-0.6, 0, 0.6]) ture.push([`tur fra ${sp.navn}`, { ...sp, x: sp.x + dx }, () => () => ({}), 12]);
for (const k of K)
  for (const d of ['pop', 'spin', 'back', 'front', 'cork'])
    ture.push([
      `${d} ${k.P.navn} s ${f(k.o.s, 0)}`,
      { navn: 'x', x: k.o.x, s: k.o.s - 45, v: k.vKant + 1 },
      () => thrower(d, 0.3, d === 'pop' ? 1 : 0.45),
      7,
    ]);
const alle = { kører: [], landing: [], styrt: [] };
for (const [navn, sp, spil, T] of ture) {
  sim.respawn(sp);
  const m = { kører: 0, landing: 0, styrt: 0 },
    k = spil();
  let n = 0;
  run(sim, T, (s) => k(s), {
    every: 1 / 240,
    each: (s) => {
      const c = s.ctrl;
      if (++n < 60) return;
      const slags = c.crashed ? 'styrt' : c.landT < 0.35 && c.landAir > 0.3 ? 'landing' : 'kører';
      for (const q of r.contacts) if (!q.tip && q.N > 0 && !q.pw && q.d > m[slags]) m[slags] = q.d;
    },
    stop: (s) => s.ctrl.crashed && s.ctrl.crashT > 1.5,
  });
  for (const q of Object.keys(m)) if (m[q]) alle[q].push(m[q] * 100);
  if (vis)
    console.log(
      `${navn}: ${Object.entries(m)
        .map(([a, b]) => `${a} ${f(b * 100, 1)}`)
        .join(', ')} cm`,
    );
}
for (const [q, A] of Object.entries(alle)) {
  A.sort((a, b) => a - b);
  const p = (x) => f(A[Math.min(A.length - 1, Math.floor(A.length * x))], 1);
  if (A.length)
    console.log(`     ${q.padEnd(8)} ${A.length} ture: halvdelen ${p(0.5)} cm, 9 af 10 ${p(0.9)}, værst ${p(1)}`);
}
