// Tricks på hvert hop i parken med den fart, han har på linjen. node tests/sim/parkhop.mjs [v = vis alle] [kun et hop] [bjerg = den store park]
import { f, newSim, run, thrower } from './lib.mjs';
import { BJERG } from '../../src/core/bjerg.js';
import { LILLE } from '../../src/core/baner.js';
const [, , vis = '', kun = '', bane = ''] = process.argv,
  stor = bane === 'bjerg',
  sim = newSim({ map: stor ? BJERG : LILLE }),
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
// på de små hop er der kun luft til det her
const SMAA = [TRICKS[0], TRICKS[1], ['venstre 180', () => thrower('left', 0.3, 0.3)], TRICKS[12]];
/** Den store park: han begynder lige før hoppet med den fart, linjen har dér. Længere tilbage ligger landingen fra det forrige. */
const paaBjerget = (k) => {
  const s = Math.max(4, k.s0 - 7),
    P = T0.linjer,
    l = k.o.s > BJERG.samles + 26 ? P.L.length : P.ved(k.o.x, k.o.s);
  return {
    s0: s,
    x: k.o.x - Math.tan(k.yaw) * (k.o.s - s),
    yaw: k.o.yaw || 0,
    v: BJERG.spawns.filter((q) => q.linje === l && q.s <= s + 8).at(-1)?.v ?? 12,
  };
};
let ok = 0,
  n = 0;
for (const k of T0.laeber) {
  const navn = `${k.o.gr ?? k.gr} ${k.o.navn} x ${k.o.x}`;
  if (kun && !navn.includes(kun)) continue;
  const paa = T0.rails.find(
      (r) =>
        Math.abs(r.pts[0].x - k.o.x) < 0.7 && -r.pts[0].z < -k.lip.z - 42 + 1 && -r.pts.at(-1).z > -k.lip.z - 42 - 3,
    ),
    B = stor ? paaBjerget(k) : null,
    s0 = B ? B.s0 : paa ? -paa.pts.at(-1).z + 3 : k.lip.z * -1 - 42,
    v = B ? B.v : fart(k.o.x, s0),
    lille = stor && k.P.gap < 6,
    MIN = lille ? 0.4 : 0.9, // så længe skal han have været i luften, før det tæller som hoppet
    R = [],
    tricks = lille ? SMAA : TRICKS;
  let o = 0;
  for (const [t, lav] of tricks) {
    sim.respawn({ navn: 'x', x: B?.x ?? k.o.x, s: s0, v, ...(B?.yaw && { yaw: B.yaw }) });
    const ev = run(sim, 11, lav(), {
        stop: (s, q, e) =>
          e.some((z) => z.type === 'crash') ||
          (e.some((z) => z.type === 'land' && z.trick.air > MIN) && s.ctrl.landT > 1.2),
      }),
      l = ev.find((e) => e.type === 'land' && e.trick.air > MIN)?.trick ?? ev.find((e) => e.type === 'bail')?.trick,
      c = ev.find((e) => e.type === 'crash');
    n++;
    if (!c && l) (o++, ok++);
    R.push(
      `   ${!c && l ? 'ok   ' : 'STYRT'} ${t.padEnd(14)} ${(l?.text ?? '-').padEnd(24)} luft ${f(l?.air)} s, ${f(l?.dist, 0)} m, spin ${f(l?.spinRaw, 0)} flip ${f(l?.flipRaw, 0)} kval ${f(l?.quality)} greb ${(l?.grabs ?? []).map((g) => g.navn + ' ' + f(g.t)).join(' ')} ${c ? c.why : ''}`,
    );
  }
  console.log(`${navn}: ${f(v * 3.6, 0)} km/t i dalen, ${o}/${tricks.length} landet`);
  console.log(R.filter((q) => vis || q.includes('STYRT')).join('\n'));
}
console.log(`parkens hop landet ${ok}/${n}`);
