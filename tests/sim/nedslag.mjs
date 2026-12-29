// Nedslaget i detaljer, 4 ms ad gangen: node tests/sim/nedslag.mjs ski Large pop 1 0.35
import { f, newSim, spawnOf } from './lib.mjs';
import { emptyInput } from '../../src/core/controller.js';
import { thrower } from './player.mjs';
import { Vector3 } from 'three';
const [, , gear = 'ski', sted = 'Large', dir = 'pop', amp = '1', tau = '0.35', T = '0.12'] = process.argv,
  sim = newSim({ gear }),
  sp = thrower(dir, +tau, +amp),
  a = new Vector3(),
  b = new Vector3(),
  D = 57.3;
sim.respawn(spawnOf(sim, sted));
let k = 0,
  L = 0,
  last = 0;
const ang = (p, q) => Math.acos(Math.min(1, sim.rider.axis(p, 1, a).dot(sim.rider.axis(q, 1, b)))) * D;
while (sim.time < 20) {
  if (k++ % 8 === 0) sim.input = { ...emptyInput(), ...sp(sim) };
  sim.step();
  sim.drain();
  const c = sim.ctrl,
    r = sim.rider;
  if (!L && c.grounded && c.landAir > 0.6 && c.landT < 0.05 && sim.time > 1) L = sim.time;
  if (L && sim.time - L > +T) break;
  if (!c.grounded && !L && c.airT > 0.6 && (c.pred?.t ?? 1) > 0.02) continue;
  if (!c.grounded && c.airT < 0.6) continue;
  if (sim.time - last < 0.0039) continue;
  last = sim.time;
  r.read();
  const n = c.n,
    M = r.totalNow,
    v = (p) => r.vel[p * 3] * n.x + r.vel[p * 3 + 1] * n.y + r.vel[p * 3 + 2] * n.z;
  console.log(
    `${L ? '+' + f(sim.time - L, 3) : ' før  '} last ${f(r.Fn / M / 9.81, 1).padStart(5)} g | v: krop ${f(r.vcom.dot(n), 1)} hofte ${f(v(0), 1)} bryst ${f(v(2), 1)} støvle ${f(v(10), 1)}/${f(v(13), 1)} ski ${f(v(r.skis[0].mid), 1)} | knæ ${f(ang(8, 9), 0)}/${f(ang(11, 12), 0)}° ankel ${f(ang(9, 10), 0)}/${f(ang(12, 13), 0)}° hofte ${f(ang(0, 8), 0)}/${f(ang(0, 11), 0)}° ryg ${f(ang(0, 2), 0)}° | cr ${f(c.crouch)} knæNm ${f(c.kneeNm ?? NaN, 0)} hjælp ${f(c.assistNm, 0)}`,
  );
}
