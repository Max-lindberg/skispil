// Kører hele hoplinjen uden at bremse: rammer farten det, hoppet er bygget til? node tests/sim/flow.mjs ski
import { ballistic } from '../../src/core/terrain.js';
import { f, newSim, run, spawnOf } from './lib.mjs';
const [, , gear = 'ski', extra = '{}'] = process.argv,
  X = JSON.parse(extra),
  sim = newSim({ gear, tw: X.tw }),
  T = sim.terrain;
/** Farten der lander lige efter knækket (blødest). */
function ideal(k) {
  let best = null;
  const th = Math.atan((T.height(k.lip.x, k.lip.z + 0.02 * k.c) - T.height(k.lip.x, k.lip.z + 0.4)) / 0.38);
  for (let v = 5; v < 28; v += 0.25) {
    const b = ballistic(
      T,
      { x: k.lip.x, y: k.lip.y + 0.05, z: k.lip.z },
      { x: k.n * v * Math.cos(th), y: v * Math.sin(th) + 0.8, z: -k.c * v * Math.cos(th) },
    );
    const u = -b.z - k.s0 - k.L - k.P.gap;
    if (u > 1.5 && u < k.P.landLen * 0.62) ((best ??= { a: v, efh: b.efh }), (best.b = v), (best.efh2 = b.efh));
  }
  return best;
}
// styrer roligt mod midten af hoplinjen (x = 12), som et menneske ville
const ret = (s) =>
  s.ctrl.grounded && s.ctrl.landT > 0.5
    ? Math.max(-0.35, Math.min(0.35, -(s.rider.com.x - 12) * 0.035 - s.rider.vcom.x * 0.07))
    : 0;
for (const start of X.start ?? ['Medium', 'Large', 'XXL']) {
  sim.respawn(spawnOf(sim, start));
  const seen = new Map();
  let pop = 0;
  const ev = run(
    sim,
    40,
    (s) => {
      const c = s.ctrl,
        l = c.lip;
      if (l && l.k.kind === 'kicker') {
        seen.set(l.k, c.speed);
        return { crouch: l.t > 0.3 ? 1 : 0, lean: ret(s) };
      }
      return { lean: ret(s) };
    },
    { stop: (s, t, e) => e.some((x) => x.type === 'crash') || s.rider.com.z < -480 },
  );
  const lands = ev.filter((e) => e.type === 'land' && e.trick.air > 0.6);
  let i = 0;
  console.log(
    `${gear} fra ${start}: ` +
      [...seen]
        .map(([k, v]) => {
          const d = ideal(k),
            l = lands[i++]?.trick;
          const u = l ? -l.z - k.s0 - k.L - k.P.gap : NaN;
          return `${k.P.navn} kant ${f(v, 1)} (passer ${f(d?.a, 1)}-${f(d?.b, 1)}) luft ${f(l?.air)} lander ${f(u, 1)} m efter knækket af ${k.P.landLen}`;
        })
        .join(' | ') +
      ' | slut fart ' +
      f(sim.ctrl.speed, 1) +
      ' s=' +
      f(-sim.rider.com.z, 0) +
      (ev.some((e) => e.type === 'crash') ? ' STYRT ' + ev.find((e) => e.type === 'crash').why : ''),
  );
}
