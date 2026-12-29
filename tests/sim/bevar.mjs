// Finder øjeblikke i luften, hvor impulsmomentet ændrer sig, selv om intet rører sneen.
import { Vector3 } from 'three';
import { WIND, f, newSim } from './lib.mjs';
import { emptyInput } from '../../src/core/controller.js';
const [, , gear = 'ski', spot = 'Medium', dir = 'spin', tau = '0.35', amp = '1'] = process.argv,
  sim = newSim({ gear });
sim.respawn(sim.terrain.map.spawns.find((s) => s.navn === spot));
const wind = WIND[dir],
  prev = new Vector3(),
  com = new Vector3();
let thrown = false,
  n = 0,
  big = 0;
while (sim.time < 12 && !sim.ctrl.crashed) {
  const c = sim.ctrl,
    r = sim.rider,
    lip = c.lip,
    K = lip && lip.k.kind === 'kicker';
  if (!thrown && K && lip.t < +tau) thrown = true;
  sim.input = {
    ...emptyInput(),
    ...(!thrown && K && lip.t < 1.4
      ? { tx: wind[0] * amp, ty: wind[1] * amp }
      : thrown
        ? { tx: -wind[0] * amp, ty: -wind[1] * amp }
        : {}),
  };
  sim.step();
  r.read();
  r.momentum();
  const dL = prev.distanceTo(r.L);
  if (!c.grounded && c.airT > 0.05 && r.Fn === 0 && dL > 0.05 && n++ < 25)
    console.log(
      `t=${f(c.airT, 3)} rest ${f(c.pred?.t)} dL ${f(dL, 3)} L ${f(r.L.x, 1)},${f(r.L.y, 1)},${f(r.L.z, 1)} knæ ${f(Math.acos(Math.min(1, r.axis(8, 1, new Vector3()).dot(r.axis(9, 1, new Vector3())))) * 57.3, 0)} vmax ${f(Math.max(...Array.from(r.ang).map(Math.abs)), 0)} hjælp ${f(c.assistNm, 0)} høj ${f(c.high, 2)}`,
    );
  if (!c.grounded && c.airT > 0.05 && r.Fn === 0) big += dL;
  prev.copy(r.L);
  if (thrown && c.grounded && c.landing?.air > 0.5) break;
}
console.log('sum af ændringer', f(big, 2));
