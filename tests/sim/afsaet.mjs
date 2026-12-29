// Rammer afsættet den rotation, det sigter efter? Viser impulsmomentet lige efter kanten mod målet, og hvor samlet kroppen skal være for at nå rundt.
// node tests/sim/afsaet.mjs ski back [handL]
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const [, , gear = 'ski', dir = 'back', greb = ''] = process.argv,
  sim = newSim({ gear }),
  E = [];
for (const spot of ['Medium', 'Large', 'XXL'])
  for (const amp of [0.45, 0.6, 0.75, 0.9, 1]) {
    sim.respawn(spawnOf(sim, spot));
    const spil = thrower(dir, 0.28, amp);
    let o = null;
    const ev = run(
      sim,
      16,
      (s, t) => {
        const i = spil(s, t);
        if (greb && s.ctrl.lip?.t < 0.5) i[greb] = 1;
        return i;
      },
      {
        stop: (s) => {
          const c = s.ctrl;
          if (!c.grounded && c.airT > 0.17 && c.rest !== undefined) {
            const r = s.rider,
              mk = 1,
              T = c.pred.t - 0.16;
            o = {
              L: r.L.length(),
              goal: Math.hypot(c.throwAmp.y * 40, c.throwAmp.x * 26),
              rest: c.rest * 57.3,
              T,
              I: (r.L.length() * T) / c.rest,
            };
            return true;
          }
          return c.crashed || s.time > 60;
        },
      },
    );
    if (o) {
      E.push(o.L / o.goal);
      console.log(
        `${gear} ${dir} ${spot.padEnd(6)} kast ${f(amp)}: impulsmoment ${f(o.L, 1)} mod mål ${f(o.goal, 1)} (${f(o.L / o.goal)}), skal dreje ${f(o.rest, 0)}° på ${f(o.T)} s, kræver inerti ${f(o.I, 1)}`,
      );
    } else console.log(gear, dir, spot, amp, 'intet svæv');
  }
console.log(`i snit ${f(E.reduce((a, b) => a + b, 0) / E.length)} af målet, ${f(Math.min(...E))}-${f(Math.max(...E))}`);
