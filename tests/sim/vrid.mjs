// Hvor opstår sidehældningen i et spin-kast? Mål og virkelighed for bækken og bryst i skiens ramme.
import { Quaternion, Vector3 } from 'three';
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const [, , gear = 'ski', spot = 'Medium', dir = 'spin', tau = '0.4', extra = '{}'] = process.argv,
  X = JSON.parse(extra),
  sim = newSim({ gear, tw: X.tw });
sim.respawn(spawnOf(sim, spot, X));
const spil = thrower(dir, +tau, X.amp ?? 1, X),
  u = new Vector3(),
  q = new Quaternion();
let on = false,
  n = 0;
run(
  sim,
  14,
  (s) => {
    const lip = s.ctrl.lip;
    if (lip && lip.k.kind === 'kicker' && lip.t < +tau + (X.pre ?? 0.35)) on = true;
    return spil(s);
  },
  {
    every: X.dt ?? 0.03,
    each: (s) => {
      if (!on || n++ > (X.n ?? 30)) return;
      const c = s.ctrl,
        r = s.rider,
        P = r.pose,
        ang = (v) => {
          const rt = v.dot(c.right),
            fr = v.dot(c.f),
            up = v.dot(c.n);
          return `${f(Math.atan2(rt, up) * 57.3, 0).padStart(4)}/${f(Math.atan2(fr, up) * 57.3, 0).padStart(4)}`;
        };
      const F = new Quaternion();
      {
        const z = c.skiF.clone().negate(),
          y = c.skiN.clone(),
          x = new Vector3().crossVectors(y, z).normalize();
        z.crossVectors(x, y);
        const m = new (await0().Matrix4)().makeBasis(x, y, z);
        F.setFromRotationMatrix(m);
      }
      const tgt = (i) => ang(u.set(0, 1, 0).applyQuaternion(q.copy(F).multiply(P.rot[i]))),
        act = (i) => ang(r.axis(i, 1, u));
      const yaw = (i) => {
        r.axis(i, 2, u).negate();
        return Math.atan2(u.dot(c.right), u.dot(c.f)) * -57.3;
      };
      console.log(
        `${f(s.time - spil.t0).padStart(6)} ${c.phase.padEnd(6)} last ${f(c.load, 1)} phi ${f(c.phi * 57.3, 0).padStart(3)}° | side/frem: bækken ${act(0)} (mål ${tgt(0)}) bryst ${act(2)} (mål ${tgt(2)}) | vrid ski ${f(Math.atan2(c.skiF.dot(c.right), c.skiF.dot(c.f)) * -57.3, 0)} bækken ${f(yaw(0), 0)} bryst ${f(yaw(2), 0)} | L op ${f(r.L.dot(c.n), 1)} frem ${f(r.L.dot(c.f), 1)} side ${f(r.L.dot(c.right), 1)} | hjælp ${f(c.assistNm, 0)} | akse ${ang(u.copy(r.com).sub(r.feet).normalize())} skiN ${ang(u.copy(c.skiN))} Mc op ${f(r.Mc.dot(c.n), 0)} frem ${f(r.Mc.dot(c.f), 0)} side ${f(r.Mc.dot(c.right), 0)} st ${f(c.spinTrim ?? 0)}`,
      );
    },
  },
);
function await0() {
  return THREE;
}
import * as THREE from 'three';
