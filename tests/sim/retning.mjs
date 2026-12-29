// Følger spin-refleksen: hvor langt er der til den nærmeste halve omgang, og hvad gør arme og ben ved det?
import { Vector3 } from 'three';
import { WIND, f, newSim, run } from './lib.mjs';
const [, , gear = 'ski', spot = 'Large', dir = 'spin', tau = '0.3', amp = '1'] = process.argv,
  sim = newSim({ gear }),
  wind = WIND[dir];
sim.respawn(sim.terrain.map.spawns.find((s) => s.navn === spot));
let thrown = false;
const b = new Vector3(),
  q = new Vector3();
const I = (M, a) =>
  a.x * (M[0] * a.x + M[1] * a.y + M[2] * a.z) +
  a.y * (M[1] * a.x + M[4] * a.y + M[5] * a.z) +
  a.z * (M[2] * a.x + M[5] * a.y + M[8] * a.z);
run(
  sim,
  12,
  (s) => {
    const c = s.ctrl,
      l = c.lip,
      K = l && l.k.kind === 'kicker';
    if (!thrown && K && l.t < +tau) thrown = true;
    return !thrown && K && l.t < 1.4
      ? { tx: wind[0] * amp, ty: wind[1] * amp }
      : thrown
        ? { tx: -wind[0] * amp, ty: -wind[1] * amp }
        : {};
  },
  {
    every: 0.08,
    each: (s) => {
      const c = s.ctrl,
        r = s.rider;
      if (c.grounded || c.airT < 0.05) return;
      r.axis(2, 1, b)
        .add(r.axis(0, 1, q))
        .normalize();
      let h = Math.atan2(c.skiF.dot(new Vector3(1, 0, 0)), -c.skiF.z) * 57.3;
      console.log(
        `luft ${f(c.airT)} rest ${f(c.pred?.t)} L ${f(r.L.length(), 1)} I_spin ${f(I(r.I, b))} w ${f(r.wb.dot(b), 1)} behov ${f(c.spinNeed)} armR ${f(c.armR)} arme ${f(c.armsIn)} cr ${f(c.crouch)} ski-retning ${f(h, 0)}° legYaw ${f(c.legYaw * 57.3, 0)}° twist ${f(c.twist * 57.3, 0)}° near ${f(c.near)} hældning ${f(Math.acos(Math.min(1, b.y)) * 57.3, 0)}°`,
      );
    },
    stop: (s, t, e) => e.some((x) => x.type === 'land' && x.trick.air > 0.6),
  },
);
