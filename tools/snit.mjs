// Højder på tværs eller på langs: node tools/snit.mjs x=12.6 400 445 2   eller   node tools/snit.mjs s=410 -45 45 3   Den første park: skriv classic til sidst
import { Terrain } from '../src/core/terrain.js';
import { BANER } from '../src/core/baner.js';
const t = new Terrain(process.argv[6] === 'classic' ? BANER.classic : BANER.claw),
  [k, v] = process.argv[2].split('='),
  [a, b, d] = process.argv.slice(3).map(Number),
  o = {};
let L = [];
for (let q = a; q <= b; q += d) {
  const x = k === 'x' ? +v : q,
    s = k === 'x' ? q : +v;
  t.sample(x, -s, o);
  L.push(
    `${q.toFixed(1)}: ${(o.h - t.base(x, s)).toFixed(2)} (${(Math.atan2(o.nz, o.ny) * -57.3).toFixed(0)}°/${(Math.atan2(o.nx, o.ny) * 57.3).toFixed(0)}° ${o.k ? (o.k.o.navn ?? o.k.type) : '-'})`,
  );
}
console.log(L.join('\n'));
