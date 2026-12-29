// Kalibrering: hvor stor er kroppens inerti om dens længde i svævet, når armene er helt ude (0) til helt inde (1)? ARM=0.5 node tests/sim/armkal.mjs ski
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const [, , gear = 'ski'] = process.argv,
  sim = newSim({ gear }),
  I = [];
for (const [spot, dir, amp] of [
  ['Large', 'spin', 0.4],
  ['Large', 'left', 0.6],
  ['XXL', 'spin', 0.35],
  ['XXL', 'left', 0.5],
]) {
  sim.respawn(spawnOf(sim, spot));
  if (process.env.ARM) sim.ctrl.armFix = +process.env.ARM;
  /* en ny start nulstiller styringen, så den sættes bagefter */ const base = thrower(dir, 0.28, amp);
  run(sim, 18, (s, t) => base(s, t), {
    each: (s) => {
      const c = s.ctrl;
      if (!c.grounded && base.state() === 'throw' && c.airT > 0.6 && c.pred?.t > 0.6 && c.lineB)
        I.push(Math.abs(s.rider.L.dot(c.lineB) / c.wspin) / s.rider.inertiK);
    },
    stop: (s, t, e) => e.some((z) => ['crash', 'land'].includes(z.type) && (z.type === 'crash' || z.trick.air > 0.6)),
  });
}
I.sort((a, b) => a - b);
console.log(
  `inerti om kroppen ${f(I[I.length >> 1])} (${f(I[Math.floor(I.length * 0.1)])}-${f(I[Math.floor(I.length * 0.9)])})`,
);
