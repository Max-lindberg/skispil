// Hvor lige kører man efter en landing uden at styre? node tests/sim/kurs.mjs board
import { f, newSim, run, spawnOf } from './lib.mjs';
import { thrower } from './player.mjs';
const [, , gear = 'board', dir = 'pop', amp = '1'] = process.argv,
  sim = newSim({ gear }),
  A = [];
for (const sted of ['Medium', 'Large', 'XXL']) {
  const L = [];
  for (const tau of [0.15, 0.2, 0.25, 0.3, 0.35]) {
    sim.respawn(spawnOf(sim, sted));
    let v0 = null,
      sp = null,
      at = 0;
    const ev = run(sim, 16, thrower(dir, tau, +amp), {
      each: (s) => {
        const e = s.ctrl;
        if (e.airT > 0.3 && v0 === null) v0 = Math.atan2(s.rider.vcom.x, -s.rider.vcom.z) * 57.3;
        if (e.airT > 0.6) sp = s.tricks.air?.spin * 57.3;
      },
      stop: (s, t, e) =>
        e.some((x) => x.type === 'crash') ||
        (e.some((x) => x.type === 'land' && x.trick.air > 0.6) && s.ctrl.landT > 1.2),
    });
    const c = Math.atan2(sim.rider.vcom.x, -sim.rider.vcom.z) * 57.3;
    A.push(Math.abs(c));
    L.push(`${f(v0, 1)}→${f(c, 1)}° (drej ${f(sp, 0)}°)`);
  }
  console.log(gear, sted.padEnd(6), L.join('  '));
}
console.log(`${gear}: i snit ${f(A.reduce((a, b) => a + b) / A.length, 1)}° skævt, værst ${f(Math.max(...A), 1)}°`);
