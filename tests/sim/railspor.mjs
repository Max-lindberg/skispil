// Følger de sidste meter op ad rampen og ind på railet.
import { f, newSim, run } from './lib.mjs';
const [, , gear = 'board', i = '1', v = '7', extra = '{}'] = process.argv,
  X = JSON.parse(extra),
  sim = newSim({ gear }),
  rl = sim.terrain.rails[+i],
  a = rl.pts[0],
  g = rl.seg[0],
  hd = Math.hypot(g.dx, g.dz),
  ux = g.dx / hd,
  uz = g.dz / hd;
sim.respawn({ navn: 'rail', x: a.x + (X.dx ?? 0), s: -a.z - (X.back ?? 12), v: +v });
run(sim, 6, () => ({}), {
  every: X.dt ?? 0.04,
  each: (s) => {
    const r = s.rider,
      c = s.ctrl,
      along = (r.feet.x - a.x) * ux + (r.feet.z - a.z) * uz;
    if (along < (X.a ?? -4) || along > (X.b ?? 5)) return;
    const lat = (p) => (p.x - a.x) * -uz + (p.z - a.z) * ux;
    console.log(
      `langs ${f(along, 1).padStart(5)} side fod ${f(lat(r.feet))} krop ${f(lat(r.com))} vside ${f(r.vcom.x * -uz + r.vcom.z * ux)} over ${f(r.feet.y - 0.105 - (a.y + g.dy * along), 2)} vy ${f(r.vcom.y)} ${c.phase.padEnd(6)} jord ${c.grounded ? 1 : 0} last ${f(c.load, 1)} rail ${f(r.railN, 0)} vinkel ${f((c.railAng ?? 0) * 57.3, 0)}° beta ${f((c.beta ?? 0) * 57.3, 0)}° phi ${f(c.phi * 57.3, 0)}° sR ${f(c.steerRail)} err ${f((c.err ?? 0) * 57.3, 0)}° kryds ${f(c.crouch)} legYaw ${f(c.legYaw * 57.3, 0)}`,
    );
  },
  stop: (s, t, e) => e.some((x) => x.type === 'crash'),
});
