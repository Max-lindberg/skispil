// Afsættet i et lige hop: følger impulsmomentet planen? node tests/sim/trim.mjs board XXL pop 1 0.3
import { f, newSim, run, spawnOf } from './lib.mjs';
import { thrower } from './player.mjs';
const [, , gear = 'board', sted = 'XXL', dir = 'pop', amp = '1', tau = '0.3'] = process.argv,
  sim = newSim({ gear });
sim.respawn(spawnOf(sim, sted));
let k = 0;
run(sim, 14, thrower(dir, +tau, +amp), {
  each: (s) => {
    const c = s.ctrl,
      r = s.rider;
    if (c.lip?.k.kind === 'kicker' && c.lip.t < 0.4 && c.grounded && k++ % 2 === 0)
      console.log(
        `kant om ${f(c.lip.t)} s | L tværs ${f(-r.L.dot(c.right), 1).padStart(5)} (rul ${f(r.L.dot(c.f), 1)}, spin ${f(r.L.dot(c.a), 1)}) plan u ${f(c.trimU ?? NaN, 1)} v ${f(c.trimV ?? NaN, 1)} vægt ${f(c.trimW)} | w ${f(-r.wb.dot(c.right), 2)} ønsket ${f(-c.wDes.dot(c.right), 2)} trim ${f(-c.wTrim.dot(c.right), 2)} | last ${f(c.load, 1)} hjælp ${f(c.assistNm, 0)} cr ${f(c.crouch)} svæv ${f(c.lip.pred?.t ?? 0)} s`,
      );
  },
  stop: (s) => s.ctrl.airT > 0.1 && s.time > 1.5 && k > 0,
});
const r = sim.rider,
  c = sim.ctrl;
console.log(`i luften: L ${f(r.L.length(), 1)} tværs ${f(-r.L.dot(c.right), 1)}`);
