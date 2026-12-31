// Følger en landing skridt for skridt: node tests/sim/landingspor.mjs ski Medium pop 0.5
import { Vector3 } from 'three';
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const [, , gear = 'ski', spot = 'Medium', dir = 'pop', tau = '0.5', extra = '{}'] = process.argv,
  X = JSON.parse(extra),
  sim = newSim({ gear, tw: X.tw });
sim.respawn(spawnOf(sim, spot, X));
const spil = thrower(dir, +tau, X.amp ?? 1, X),
  q = new Vector3();
let air = 0,
  L0 = 0;
const ev = run(
  sim,
  14,
  (s) => {
    if (!s.ctrl.grounded) air = Math.max(air, s.ctrl.airT);
    return spil(s);
  },
  {
    every: 0.03,
    each: (s) => {
      const c = s.ctrl,
        r = s.rider;
      if (!(air > (X.after ?? 0.6) && (c.grounded || (c.pred?.t ?? 9) < 0.12))) return;
      if (L0++ > (X.n ?? 34)) return;
      const h = c.f,
        a = q.copy(r.com).sub(r.feet).normalize(),
        rt = c.right,
        su = c.skiN;
      console.log(
        `${f(s.time)} ${c.phase.padEnd(5)} last ${f(c.load, 1)} v ${f(c.speed, 1)} vn ${f(r.vcom.dot(c.n), 1)} | akse frem ${f(Math.atan2(a.dot(h), a.dot(c.n)) * 57.3, 0)}° side ${f(Math.atan2(a.dot(rt), a.dot(c.n)) * 57.3, 0)}° mål frem ${f(Math.atan2(c.aDes.dot(h), c.aDes.dot(c.n)) * 57.3, 0)}° side ${f(Math.atan2(c.aDes.dot(rt), c.aDes.dot(c.n)) * 57.3, 0)}° err ${f((c.err ?? 0) * 57.3, 0)} | ski frem ${f(Math.atan2(su.dot(h), su.dot(c.n)) * 57.3, 0)}° side ${f(Math.atan2(su.dot(rt), su.dot(c.n)) * 57.3, 0)}° beta ${f((c.beta ?? 0) * 57.3, 0)}° | Lfr ${f(-r.L.dot(rt), 1)} Lsi ${f(r.L.dot(h), 1)} Lyaw ${f(r.L.dot(c.n), 1)} vrid ${f(c.twist * 57.3, 0)} legY ${f(c.legYaw * 57.3, 0)} hjælp ${f(c.assistNm, 0)} ankel ${f((c.ankleCmd ?? 0) * 57.3, 0)}° ben ${f(r.com.distanceTo(r.feet))} cr ${f(c.crouch)} balI ${f(c.balI)} P ${f(c.balP)}`,
      );
    },
    stop: (s, t, e) => e.some((x) => x.type === 'crash'),
  },
);
console.log(
  ev
    .filter((e) => e.type !== 'spawn')
    .map((e) => e.type + ' ' + (e.why ?? '') + ' ' + (e.trick?.text ?? ''))
    .join(' | '),
);
