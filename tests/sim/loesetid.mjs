// Hvor lang tid tager det at finde en grebsstilling første gang? node tests/sim/loesetid.mjs ski
import { f, newSim } from './lib.mjs';
import { GRABS } from '../../src/core/config.js';
const [, , gear = 'ski'] = process.argv,
  sim = newSim({ gear }),
  r = sim.rider,
  L =
    gear === 'board'
      ? Object.entries(GRABS.board).flatMap(([h, s]) => Object.values(s).map((G) => [h === 'front' ? 0 : 1, G]))
      : Object.values(GRABS.ski).flatMap((G) => [
          [0, G],
          [1, G],
        ]),
  T = [];
for (let n = 0; n < 2; n++) {
  r.grabCache = {};
  T.length = 0;
  for (const [i, G] of L)
    for (const a of [0, 1, 2, 3, 4]) {
      const si = gear === 'board' ? 0 : G.ski === 'same' ? i : 1 - i,
        side = gear === 'board' ? G.side : G.side * (si ? 1 : -1),
        t = performance.now();
      r.grabShape(i, G, si, side, a, 5);
      T.push(performance.now() - t);
    }
}
T.sort((a, b) => a - b);
console.log(
  `${gear}: ${T.length} greb og akser, første gang ${f(T[T.length >> 1], 1)} ms i midten, 90 % under ${f(T[Math.floor(T.length * 0.9)], 1)}, længst ${f(T.at(-1), 1)}, alle i alt ${f(T.reduce((a, b) => a + b, 0) / 1000, 1)} s`,
);
