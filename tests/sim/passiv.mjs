// En helt ny spiller: rører ingenting og ruller bare ned fra hvert startsted. Må ikke styrte på hoppene.
// node tests/sim/passiv.mjs ski
import { f, newSim, run } from './lib.mjs';
const [, , gear = 'ski', v = ''] = process.argv,
  sim = newSim({ gear });
let ok = 0,
  n = 0;
for (const sp of sim.terrain.map.spawns)
  for (const inp of [{}, { crouch: 1 }]) {
    if (inp.crouch && !['Medium', 'Large', 'XXL', 'XXXL'].includes(sp.navn)) continue;
    sim.respawn(sp);
    let last = null;
    const S = [],
      ev = run(sim, 45, () => inp, {
        each: (s) => {
          const c = s.ctrl;
          if (c.lip?.k.kind === 'kicker') last = { k: c.lip.k, v: c.speed };
          if (v)
            S.push(
              `${f(-s.rider.com.z, 1)} ${c.phase} v ${f(c.speed, 1)} last ${f(c.load, 1)} err ${f((c.err ?? 0) * 57, 0)} luft ${f(c.airT)} skæv krop ${f(s.rider.axis(2, 1, s.rider._t ?? (s.rider._t = s.rider.com.clone())).y, 2)}`,
            );
        },
        stop: (s, t, e) => e.some((x) => x.type === 'crash') || s.rider.com.z < -480 || (t > 12 && s.ctrl.speed < 0.5),
      });
    const c = ev.find((e) => e.type === 'crash'),
      l = ev
        .filter((e) => e.type === 'land' && e.trick.air > 0.25)
        .map((e) => {
          // nærmeste knæk, også på tværs: XXL og XXXL står side om side
          const d = (k) => Math.abs(k.s0 + k.L + k.P.gap + e.trick.z) + Math.abs(k.x0 - e.trick.x),
            k = sim.terrain.kickers.reduce((a, b) => (d(b) < d(a) ? b : a));
          return `${k.P.navn}: ${f(e.trick.air, 1)} s, ${f(-e.trick.z - k.s0 - k.L - k.P.gap, 1)} m fra knækket, kval ${f(e.trick.quality)}`;
        });
    n++;
    if (!c) ok++;
    console.log(
      `${gear} ${sp.navn.padEnd(8)} ${inp.crouch ? 'dukket' : 'intet '} ${c ? `STYRT ${c.why} ved s ${f(-sim.rider.com.z, 0)}` : `kørte til s ${f(-sim.rider.com.z, 0)}`} | ${l.join(' ; ')}`,
    );
    if (v === sp.navn && c && !inp.crouch) console.log(S.slice(-60).join('\n'));
  }
console.log(`${gear}: ${ok}/${n}`);
