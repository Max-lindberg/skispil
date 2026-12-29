// Farten på kanten af hvert hop, oprejst og med benene samlet hele vejen. node tests/sim/fart.mjs ski
import { f, newSim, run } from './lib.mjs';
const [, , gear = 'ski'] = process.argv,
  sim = newSim({ gear });
for (const navn of ['Top', 'Medium', 'Large', 'XXL'])
  for (const [ord, inp] of [
    ['oprejst', {}],
    ['samlet ', { crouch: 1 }],
  ]) {
    const sp = { ...sim.terrain.map.spawns.find((s) => s.navn === navn), x: 12 };
    sim.respawn(sp);
    const L = {};
    run(sim, 45, () => inp, {
      each: (s) => {
        const c = s.ctrl;
        if (c.grounded && c.lip?.k.kind === 'kicker' && c.lip.t < 0.12) L[c.lip.k.P.navn] = c.speed;
      },
      stop: (s, t, e) => e.some((x) => x.type === 'crash') || s.rider.com.z < -300,
    });
    console.log(
      gear,
      navn.padEnd(7),
      ord,
      Object.entries(L)
        .map(([k, v]) => `${k} ${f(v, 1)} m/s (${f(v * 3.6, 0)} km/t)`)
        .join('  '),
    );
  }
