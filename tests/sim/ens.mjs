// Er den gamle bane præcis, som den var? Sammenligner højde, hældning, træer og rails med en anden kopi af koden.
// node tests/sim/ens.mjs <mappe med den anden kopi>
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const { Terrain: A, DEFAULT_MAP: M } = await import('../../src/core/terrain.js'),
  { Terrain: B, DEFAULT_MAP: N } = await import(pathToFileURL(resolve(process.argv[2]) + '/src/core/terrain.js').href);
const a = new A(M),
  b = new B(N),
  p = {},
  q = {};
let n = 0,
  fejl = 0,
  a0 = 7;
const r = () => (a0 = (a0 * 1664525 + 1013904223) >>> 0) / 4294967296;
for (let i = 0; i < 400000; i++) {
  const x = (r() - 0.5) * 150,
    z = 20 - r() * 560;
  a.sample(x, z, p);
  b.sample(x, z, q);
  n++;
  if (
    p.h !== q.h ||
    p.nx !== q.nx ||
    p.nz !== q.nz ||
    p.ramp !== q.ramp ||
    !!p.k !== !!q.k ||
    a.height(x, z, true) !== b.height(x, z, true) ||
    a.powder(x, z) !== b.powder(x, z)
  ) {
    if (!fejl++) console.log('første forskel', x, z, p.h, q.h);
  }
}
const s = (t) =>
  JSON.stringify([t.trees, t.obstacles, t.masts, t.rails.map((r) => r.pts), t.kickers.map((k) => [k.L, k.lipY])]);
console.log(`${n - fejl}/${n} punkter ens, træer, master og rails ${s(a) === s(b) ? 'ens' : 'FORSKELLIGE'}`);
process.exitCode = fejl || s(a) !== s(b) ? 1 : 0;
