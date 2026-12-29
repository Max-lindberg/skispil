// Er kroppen i balance om den akse, den roterer om, når den holder et greb? Viser skævheden før og efter, at stillingen er fundet med aksen i tankerne.
// node tests/sim/balance.mjs board z
import { f, newSim } from './lib.mjs';
import { GRABS } from '../../src/core/config.js';
import { AKSER, skaev } from '../../src/core/reach.js';
import { PoseSolver } from '../../src/core/pose.js';
const [, , gear = 'board', akse = 'z'] = process.argv,
  sim = newSim({ gear }),
  r = sim.rider,
  a = { x: 1, y: 2, z: 3 }[akse],
  u = AKSER[a],
  S = new PoseSolver(r.sk),
  sum = [0, 0, 0, 0, 0];
let n = 0;
const test = (P) => {
    S.P.set(P.comX, 0.5, P.comZ);
    S.rise = 0;
    S.solve(P, 7);
    return skaev(r, S, P, u, []);
  },
  L =
    gear === 'board'
      ? Object.entries(GRABS.board).flatMap(([h, s]) => Object.values(s).map((G) => [h === 'front' ? 0 : 1, G]))
      : Object.values(GRABS.ski).map((G) => [0, G]);
for (const [i, G] of L) {
  const si = gear === 'board' ? 0 : G.ski === 'same' ? i : 1 - i,
    side = gear === 'board' ? G.side : G.side * (si ? 1 : -1),
    A = r.grabPose(i, G, si, side, 0),
    t0 = performance.now(),
    B = r.grabPose(i, G, si, side, a),
    ms = performance.now() - t0,
    vis = (P) => {
      P.hand[1 - i].copy(P.free);
      const b = test(P),
        v = Math.atan(Math.hypot(b[0], b[1], b[2])) * 57.3;
      return [v, b[3], b.I, P.gap, P];
    },
    a0 = vis(A),
    b0 = vis(B);
  n++;
  [a0[0], b0[0], a0[1], b0[1], ms].forEach((q, k) => (sum[k] += q));
  const p = (P) =>
    `ben ${f(P.x[0])} fold ${f(P.x[3] + P.x[6], 0)}° side ${f(P.x[4] + P.x[7], 0)}° vrid ${f(P.x[5] + P.x[8], 0)}° fri hånd ${f(P.x[11], 1)}/${f(P.x[12], 1)}/${f(P.x[13], 1)}`;
  console.log(
    `${G.navn.padEnd(11)} skæv ${f(a0[0], 0).padStart(2)}° → ${f(b0[0], 0).padStart(2)}°, anden akse tungere ${f(a0[1])} → ${f(b0[1])}, inerti ${f(a0[2], 1)} → ${f(b0[2], 1)}, mangler ${f(a0[3] * 100, 1)} → ${f(b0[3] * 100, 1)} cm | ${p(A)} → ${p(B)}`,
  );
}
console.log(
  `${gear} om ${akse}: skæv i snit ${f(sum[0] / n, 0)}° → ${f(sum[1] / n, 0)}°, anden akse tungere ${f(sum[2] / n)} → ${f(sum[3] / n)}, ${f(sum[4] / n, 1)} ms pr. stilling`,
);
