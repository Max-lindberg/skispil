// Kan alle grabs nås? Regner kropsstillingen ud for hvert greb og viser, hvor meget armen har til gode.
import { performance } from 'node:perf_hooks';
import { GRABS } from '../../src/core/config.js';
import { f, newSim } from './lib.mjs';
for (const gear of ['ski', 'board']) {
  const r = newSim({ gear }).rider,
    sets = gear === 'ski' ? { ski: GRABS.ski } : GRABS.board;
  for (const [hn, set] of Object.entries(sets))
    for (const [key, G] of Object.entries(set)) {
      const i = gear === 'ski' ? 1 : hn === 'front' ? 0 : 1,
        si = gear === 'ski' ? (G.ski === 'same' ? i : 1 - i) : 0,
        side = gear === 'ski' ? G.side * (si ? 1 : -1) : G.side;
      const t = performance.now(),
        p = r.grabPose(i, G, si, side),
        x = p.x;
      console.log(
        `${gear} ${hn.padEnd(5)} ${key.padEnd(9)} ${G.navn.padEnd(10)} til gode ${f(p.slack * 100, 1).padStart(6)} cm | ben ${f(x[0])} com ${f(x[1])}/${f(x[2])} bækken frem ${f(x[3], 0)} side ${f(x[4], 0)} vrid ${f(x[5], 0)} ryg frem ${f(x[6], 0)} side ${f(x[7], 0)} vrid ${f(x[8], 0)} løft ${f(x[9])} vip ${f(x[10], 0)} | ${f(performance.now() - t, 1)} ms`,
      );
    }
}
