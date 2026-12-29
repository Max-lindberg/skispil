// Hedder et kast ned på et rør og af det igen det rigtige? node tests/sim/railnavn.mjs [v]
import { newSim, run, thrower } from './lib.mjs';
import { BANER } from '../../src/core/baner.js';
const sim = newSim({ map: BANER.claw }),
  G = 180 / Math.PI;
let n = 0,
  ok = 0;
for (const i of [3, 4])
  for (const d of ['spin', 'left'])
    for (const [a, ta] of [
      [0, 0.3],
      [0.2, 0.3],
      [0.32, 0.35],
      [0.4, 0.25],
      [0.55, 0.32],
    ]) {
      const rl = sim.terrain.rails[i];
      sim.respawn({ navn: 'x', x: rl.seg[0].ax, s: 190, v: 16.7 });
      const k = a ? thrower(d, ta, a) : () => ({});
      let paa = false;
      const ev = run(sim, 9, (s) => (paa ? {} : k(s)), {
        every: 1 / 120,
        each: (s) => {
          if (s.ctrl.onRail) paa = true;
        },
        stop: (s, t, e) => e.some((q) => q.type === 'crash') || e.filter((q) => q.type === 'rail').length > 0,
      });
      const l = ev.find((e) => e.type === 'land' && e.trick.air > 0.6)?.trick,
        raa = Math.abs(l?.spinRaw ?? 0),
        skal = Math.max(0, Math.round(raa / 90)) * 90,
        tal = +(l?.text.match(/\d+/)?.[0] ?? 0),
        god =
          !!l && (skal === 0 ? tal === 0 : Math.abs(tal - raa) <= 60 && l.text.endsWith(' on') === (skal % 180 !== 0));
      n++;
      if (god && l.quality > 0.6) ok++;
      if (!(god && l.quality > 0.6) || process.argv[2])
        console.log(
          `${god && l.quality > 0.6 ? 'godt ' : 'NEJ  '} rør ${i} ${d} ${a}: drejede ${raa.toFixed(0)}°, hedder «${l?.text}», ${((l?.quality ?? 0) * 100).toFixed(0)} %, railet «${ev.find((e) => e.type === 'rail')?.trick.text ?? ev.find((e) => e.type === 'crash')?.why}»`,
        );
    }
console.log(`${ok}/${n}`);
