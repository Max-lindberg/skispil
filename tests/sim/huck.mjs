// Knuckle huck: tricks sat af på hvert knæk uden et hop, med den fart han har på linjen. node tests/sim/huck.mjs [v = vis alle] [nummer]
import { f, newSim, run, thrower } from './lib.mjs';
import { LILLE } from '../../src/core/baner.js';
const [, , vis = '', kun = ''] = process.argv,
  sim = newSim({ map: LILLE }),
  K = sim.terrain.knaek.filter((k) => k.lip.x >= 0),
  FART = {};
const maal = (x) =>
  (FART[x] ??= (() => {
    const L = {};
    sim.respawn({ navn: 'x', x, s: 3, v: 0 });
    run(sim, 60, () => ({}), {
      each: (s) => {
        L[Math.round(-s.rider.com.z)] = s.ctrl.speed;
      },
      stop: (s, t, e) => -s.rider.com.z > LILLE.len - 60 || e.some((q) => q.type === 'crash'),
    });
    return L;
  })());
const fart = (x, s) => {
  const L = maal(x);
  for (let i = 0; i < 9; i++) for (const d of [i, -i]) if (L[Math.round(s) + d]) return L[Math.round(s) + d];
};
/** Butter ud over kanten: tryk med venstre pind, vrid, slip. */
const butter = (fore, tx, tau) => {
  let kast = false;
  return (s) => {
    const l = s.ctrl.lip,
      t = l?.k.huck ? l.t : 9;
    if (t < tau) kast = true;
    if (!s.ctrl.grounded && s.ctrl.airT > 0.25) return s.ctrl.pred?.t < 0.3 ? {} : { tx: kast ? tx : 0 };
    return t < 0.9 ? { fore, tx: kast ? tx : -tx * 0.8 } : {};
  };
};
const T = [
  ['ligeud', () => () => ({})],
  ['pop', () => thrower('pop', 0.02)],
  ['180', () => thrower('spin', 0.3, 0.45)],
  ['360', () => thrower('spin', 0.3, 0.7)],
  ['540', () => thrower('spin', 0.3, 1)],
  ['venstre 360', () => thrower('left', 0.3, 0.7)],
  ['backflip', () => thrower('back', 0.3, 0.55)],
  ['frontflip', () => thrower('front', 0.3, 0.55)],
  ['cork', () => thrower('cork', 0.3, 0.7)],
  ['360 grab', () => thrower('spin', 0.3, 0.7, { grab: 'handR' })],
  ['nose butter', () => butter(1, 0, 0.3)],
  ['nose butter 180', () => butter(1, 0.5, 0.3)],
  ['nose butter 360', () => butter(1, 0.9, 0.35)],
  ['tail butter', () => butter(-1, 0, 0.3)],
  ['tail butter 180', () => butter(-1, 0.5, 0.3)],
];
let ok = 0,
  n = 0;
for (const [i, k] of K.entries()) {
  if (kun !== '' && +kun !== i) continue;
  const x = k.lip.x || (i ? 0 : 27),
    S = -k.lip.z,
    s0 = S - 30,
    r = [];
  for (const [t, lav] of T) {
    sim.respawn({ navn: 'x', x, s: s0, v: fart(x, s0) });
    const spil = lav();
    const ev = run(sim, 8, spil, {
        stop: (s, q, e) =>
          e.some((z) => z.type === 'crash') ||
          (e.some((z) => z.type === 'land' && z.trick.air > 0.3) && s.ctrl.landT > 1.2),
      }),
      l = ev.find((e) => e.type === 'land' && e.trick.air > 0.3)?.trick ?? ev.find((e) => e.type === 'bail')?.trick,
      c = ev.find((e) => e.type === 'crash');
    n++;
    if (!c && l) ok++;
    r.push(
      `   ${!c && l ? 'ok   ' : 'STYRT'} ${t.padEnd(16)} ${(l?.text ?? '-').padEnd(30)} luft ${f(l?.air)} s ${f(l?.dist, 0)} m, spin ${f(l?.spinRaw, 0)} flip ${f(l?.flipRaw, 0)}, kval ${f(l?.quality)} ${c ? c.why : ''}`,
    );
  }
  console.log(`${i} ${k.P.navn} x ${x} s ${f(S, 0)}: ${f(fart(x, S - 2) * 3.6, 0)} km/t`);
  console.log(r.filter((q) => vis || q.includes('STYRT')).join('\n'));
}
console.log(`knuckle hucks landet ${ok}/${n}`);
