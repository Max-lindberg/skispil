// Passer hældningen fra sample() med højden? Ellers vipper skiene forkert. node tests/sim/haeld.mjs
import { BANER } from '../../src/core/baner.js';
import { Terrain } from '../../src/core/terrain.js';
const t = new Terrain(BANER.claw),
  o = {};
let n = 0,
  m = 0,
  hop = 0,
  a = 5;
const r = () => (a = (a * 1664525 + 1013904223) >>> 0) / 4294967296,
  vist = [];
for (let i = 0; i < 120000; i++) {
  const x = (r() - 0.5) * 66,
    s = 40 + r() * (BANER.claw.len - 60),
    h = t.height(x, -s),
    e = 0.02;
  t.sample(x, -s, o);
  if (Math.abs(o.h - h) > 1e-6) hop++;
  const gx = (t.height(x + e, -s) - t.height(x - e, -s)) / (2 * e),
    gs = (t.height(x, -(s + e)) - t.height(x, -(s - e))) / (2 * e),
    d = Math.hypot(-o.nx / o.ny - gx, o.nz / o.ny - gs);
  n++;
  if (d > 0.12) {
    m++;
    if (vist.length < 10) vist.push(`x ${x.toFixed(2)} s ${s.toFixed(1)} fejl ${d.toFixed(2)} ${o.k?.o?.navn ?? '-'}`);
  }
}
console.log(
  `${n} steder: ${hop} hvor højden er forskellig, ${m} (${((m / n) * 100).toFixed(2)} %) hvor hældningen er mere end 0,12 forkert\n${vist.join('\n')}\nhældningen passer ${n - m - hop}/${n}`,
);
process.exitCode = hop || m / n > 0.006 ? 1 : 0;
