// Hvor samlet og hvor strakt kan kroppen være, mens hånden stadig når skien? node tests/sim/spaend.mjs ski x
import { f, newSim } from './lib.mjs';
import { GRABS } from '../../src/core/config.js';
const [, , gear = 'ski', akse = 'x'] = process.argv,
  sim = newSim({ gear }),
  r = sim.rider,
  a = { x: 1, y: 2, z: 3 }[akse],
  mk = (r.sk.mass.reduce((q, m) => q + m) / 75) * r.sk.k * r.sk.k * (gear === 'board' ? 1.15 : 1),
  L =
    gear === 'board'
      ? Object.entries(GRABS.board).flatMap(([h, s]) => Object.values(s).map((G) => [h === 'front' ? 0 : 1, G]))
      : Object.values(GRABS.ski).map((G) => [0, G]);
let ms = 0,
  n = 0;
for (const [i, G] of L) {
  const si = gear === 'board' ? 0 : G.ski === 'same' ? i : 1 - i,
    side = gear === 'board' ? G.side : G.side * (si ? 1 : -1);
  let st = null;
  const o = [];
  for (const I of (process.argv[4] ?? '6,7.5,9,10.5,12').split(',').map(Number)) {
    const t = performance.now(),
      P = r.grabPose(i, G, si, side, a, I * mk, st);
    ms += performance.now() - t;
    n++;
    st = P.x;
    const v = Math.atan(Math.hypot(P.bal[0], P.bal[1], P.bal[2])) * 57.3;
    o.push(
      `${f(P.Iu / mk, 1)} (${P.gap > 0.005 ? 'mangler ' + f(P.gap * 100, 0) + ' cm, ' : ''}skæv ${f(v, 0)}°, ben ${f(P.x[0])}, fold ${f(P.x[3] + P.x[6], 0)}°)`,
    );
  }
  console.log(`${G.navn.padEnd(11)} ${o.join(' | ')}`);
}
console.log(`${f(ms / n, 1)} ms pr. stilling`);
