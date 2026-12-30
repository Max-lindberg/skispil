// Hvor hurtigt kører man forbi hvert startsted, når man kommer oppefra? Farten skrives ind i FART i src/core/bjerg.js, så man starter dér, som om man kom kørende.
// node tests/sim/startfart.mjs [linje]
import { newSim, run } from './lib.mjs';
import { BANER } from '../../src/core/baner.js';
const ud = {},
  sim = newSim({ map: BANER.bjerg }),
  T = sim.terrain,
  P = T.linjer;
for (const l of process.argv[2] ? [+process.argv[2]] : P.L.map((_, i) => i)) {
  const L = T.map.spawns.filter((k) => k.linje === l).sort((a, b) => a.s - b.s);
  sim.respawn({ navn: 'x', x: P.midte(l, 3), s: 3, v: 5.56 });
  run(
    sim,
    200,
    () => {
      const r = sim.rider,
        s = -r.com.z,
        v = Math.max(5, sim.ctrl.speed);
      const skal = Math.atan2(P.midte(l, s + 0.9 * v) - r.com.x, 0.9 * v),
        er = Math.atan2(r.vcom.x, Math.max(2, -r.vcom.z));
      return { lean: sim.ctrl.grounded ? Math.max(-0.75, Math.min(0.75, (skal - er) * 2.4)) : 0 };
    },
    {
      every: 1 / 60,
      each: (s) => {
        while (L.length && -s.rider.com.z >= L[0].s) ud[L.shift().navn] = +s.ctrl.speed.toFixed(1);
      },
      stop: (s, t, e) => !L.length || e.some((q) => q.type === 'crash'),
    },
  );
  if (L.length) console.error('nåede aldrig', L.map((q) => q.navn).join(', '));
}
console.log(JSON.stringify(ud));
