// Tricks på hvert hop i parken med den fart, han har på linjen. node tests/sim/parkhop.mjs [v = vis alle] [kun et hop]
import { f, newSim, run, thrower } from './lib.mjs';
import { PARK } from '../../src/core/baner.js';
const [, , vis = '', kun = ''] = process.argv,
  sim = newSim({ map: PARK }),
  T0 = sim.terrain,
  FART = {};
const fartVed = (x) =>
  (FART[x] ??= (() => {
    const L = {};
    sim.respawn({ navn: 'x', x, s: 3, v: 0 });
    run(sim, 60, () => ({}), {
      each: (s) => {
        L[Math.round(-s.rider.com.z)] = s.ctrl.speed;
      },
      stop: (s, t, e) => -s.rider.com.z > T0.len - 60 || e.some((q) => q.type === 'crash'),
    });
    return L;
  })());
const fart = (x, s) => {
  const L = fartVed(x);
  for (let i = 0; i < 9; i++) for (const d of [i, -i]) if (L[Math.round(s) + d]) return L[Math.round(s) + d];
};
const TRICKS = [
  ['lige', () => thrower('none', 0.2, 0)],
  ['180', () => thrower('spin', 0.3, 0.3)],
  ['360', () => thrower('spin', 0.3, 0.45)],
  ['540', () => thrower('spin', 0.3, 0.7)],
  ['stort spin', () => thrower('spin', 0.3, 1)],
  ['venstre 360', () => thrower('left', 0.3, 0.45)],
  ['backflip', () => thrower('back', 0.35, 0.55)],
  ['fuld backflip', () => thrower('back', 0.35, 1)],
  ['frontflip', () => thrower('front', 0.35, 0.55)],
  ['cork', () => thrower('cork', 0.35, 0.7)],
  ['360 safety', () => thrower('spin', 0.3, 0.55, { grab: 'handR' })],
  ['540 grab', () => thrower('spin', 0.3, 0.75, { grab: 'handL' })],
  ['lige grab', () => thrower('none', 0.2, 0, { grab: 'handR' })],
];
let ok = 0,
  n = 0;
for (const k of T0.laeber) {
  const navn = `${k.o.gr ?? k.gr} ${k.o.navn} x ${k.o.x}`;
  if (kun && !navn.includes(kun)) continue;
  const paa = T0.rails.find(
      (r) =>
        Math.abs(r.pts[0].x - k.o.x) < 0.7 && -r.pts[0].z < -k.lip.z - 42 + 1 && -r.pts.at(-1).z > -k.lip.z - 42 - 3,
    ),
    s0 = paa ? -paa.pts.at(-1).z + 3 : k.lip.z * -1 - 42,
    v = fart(k.o.x, s0),
    R = [];
  let o = 0;
  for (const [t, lav] of TRICKS) {
    sim.respawn({ navn: 'x', x: k.o.x, s: s0, v });
    const ev = run(sim, 11, lav(), {
        stop: (s, q, e) =>
          e.some((z) => z.type === 'crash') ||
          (e.some((z) => z.type === 'land' && z.trick.air > 0.9) && s.ctrl.landT > 1.2),
      }),
      l = ev.find((e) => e.type === 'land' && e.trick.air > 0.9)?.trick ?? ev.find((e) => e.type === 'bail')?.trick,
      c = ev.find((e) => e.type === 'crash');
    n++;
    if (!c && l) (o++, ok++);
    R.push(
      `   ${!c && l ? 'ok   ' : 'STYRT'} ${t.padEnd(14)} ${(l?.text ?? '-').padEnd(24)} luft ${f(l?.air)} s, ${f(l?.dist, 0)} m, spin ${f(l?.spinRaw, 0)} flip ${f(l?.flipRaw, 0)} kval ${f(l?.quality)} greb ${(l?.grabs ?? []).map((g) => g.navn + ' ' + f(g.t)).join(' ')} ${c ? c.why : ''}`,
    );
  }
  console.log(`${navn}: ${f(v * 3.6, 0)} km/t i dalen, ${o}/${TRICKS.length} landet`);
  console.log(R.filter((q) => vis || q.includes('STYRT')).join('\n'));
}
console.log(`parkens hop landet ${ok}/${n}`);
