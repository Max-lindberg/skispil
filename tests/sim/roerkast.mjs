// Kast på 90, 180 og 270 fra medium og large ned på de lange rør, uden styring bagefter: skal nå enden. node tests/sim/roerkast.mjs <3|4> <spin|left> [v]
import { f, newSim, run, thrower } from './lib.mjs';
import { BANER } from '../../src/core/baner.js';
const [, , i = '4', dir = 'spin', vis] = process.argv,
  G = 180 / Math.PI,
  sim = newSim({ map: BANER.claw }),
  rl = sim.terrain.rails[+i],
  g0 = rl.seg[0];
let n = 0,
  ok = 0;
for (const v of [16.4, 16.7, 17])
  for (const dx of [-0.3, 0, 0.3])
    for (const a of [0.2, 0.35, 0.4])
      for (const ta of [0.25, 0.32]) {
        sim.respawn({ navn: 'x', x: g0.ax + dx, s: 190, v });
        const k = thrower(dir, ta, a);
        let t0 = null,
          s1 = 0,
          land = 0;
        const ev = run(sim, 9, (s) => (t0 === null ? k(s) : {}), {
          every: 1 / 120,
          each: (s) => {
            const c = s.ctrl;
            if (c.onRail && c.rail?.rail === rl) {
              if (t0 === null) land = c.hjaelp.nu * G;
              t0 ??= s.time;
              s1 = Math.max(s1, c.rail.s);
            }
          },
          stop: (s, t, e) =>
            e.some((q) => q.type === 'crash') ||
            (t0 !== null && !s.ctrl.onRail && s.ctrl.grounded && s.ctrl.landT > 0.7),
        });
        const cr = ev.find((e) => e.type === 'crash'),
          god = s1 > rl.len - 1.5 && !cr;
        n++;
        if (god) ok++;
        if (!god || vis)
          console.log(
            `${god ? 'godt ' : 'STYRT'} rør ${i} ${dir} ${a} ${ta} s før, ${dx} m skævt, ${v} m/s: landet ${f(land, 0)}°, til ${f(s1, 1)} af ${f(rl.len, 1)} m ${cr ? cr.why : ''}`,
          );
      }
console.log(`${ok}/${n}`);
