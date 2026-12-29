// Sammenligner ønsket og faktisk ledvinkel midt i et greb: node tests/sim/led.mjs ski handR 0 -1
import { Quaternion, Vector3 } from 'three';
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const [, , gear = 'ski', hand = 'handR', lean = '0', fore = '-1', at = '0.8'] = process.argv,
  sim = newSim({ gear }),
  r = sim.rider,
  i = hand === 'handL' ? 0 : 1;
sim.respawn(spawnOf(sim, 'Large'));
run(sim, 14, thrower('pop', 0.3, 1, { grab: hand, lean: +lean, fore: +fore, ga: 0.12, gb: 0.42 }), {
  stop: (s) => !s.ctrl.grounded && s.ctrl.airT > +at,
});
const qa = new Quaternion(),
  qb = new Quaternion(),
  qc = new Quaternion(),
  v = new Vector3(),
  e = (q) => {
    v.set(0, 1, 0).applyQuaternion(q);
    const fr = Math.atan2(-v.z, v.y) * 57.3,
      si = Math.atan2(v.x, v.y) * 57.3;
    const tw = 2 * Math.atan2(q.y, q.w) * 57.3;
    return `frem ${f(fr, 0).padStart(4)} side ${f(si, 0).padStart(4)} vrid ${f(tw, 0).padStart(4)}`;
  };
for (const [n, j] of Object.entries(r.joints)) {
  if (/neck|elbow/.test(n)) continue;
  r.quat(j.a, qa);
  r.quat(j.b, qb);
  qa.conjugate().multiply(qb);
  qc.copy(r.pose.rot[j.a]).conjugate().multiply(r.pose.rot[j.b]);
  console.log(
    n.padEnd(10),
    'fejl',
    f(qa.angleTo(qc) * 57.3, 0).padStart(4) + '°',
    '| ønsket',
    e(qc),
    '| faktisk',
    e(qa),
  );
}
const G = r.grabCache,
  k = sim.ctrl.grabKey[i];
console.log(
  k?.navn,
  'afstand',
  f(sim.ctrl.grabDist),
  'vægt',
  sim.ctrl.grabW.map((x) => f(x)).join(' '),
  'til gode',
  Object.values(G)
    .map((g) => f(g.slack))
    .join(' '),
);
const sh = r.point(2, r.sk.off.shoulder[i], new Vector3()),
  si = gear === 'ski' ? (k.ski === 'same' ? i : 1 - i) : 0,
  side = gear === 'ski' ? k.side * (si ? 1 : -1) : k.side,
  p = r.skiPoint(si, k.along, side, new Vector3()),
  h = r.hand(i, new Vector3());
console.log(
  'skulder til punkt',
  f(sh.distanceTo(p)),
  'armlængde',
  f(r.sk.upper + r.sk.grip),
  'skulder til hånd',
  f(sh.distanceTo(h)),
);

import { grabPoint } from '../../src/core/reach.js';
{
  const P = r.pose,
    c = sim.ctrl,
    g = Object.values(G)[0];
  const s2 = r.sk.off.shoulder[i].clone().applyQuaternion(P.rot[2]).add(P.pos[2]),
    q = grabPoint(r, c.p, si, k.along, side, new Vector3());
  console.log(
    'i ønsket stilling: skulder til punkt',
    f(s2.distanceTo(q)),
    'ext',
    f(c.p.ext),
    'løst',
    f(g.ext),
    'com',
    f(c.p.comX),
    f(c.p.comZ),
    'løst',
    f(g.comX),
    f(g.comZ),
    'rise',
    f(P.rise),
    'P',
    P.P.toArray()
      .map((x) => f(x))
      .join(' '),
  );
  const pa = r.point(0, new Vector3(), new Vector3()); // bækken i fodrammen, faktisk
  const F = c.qF.clone().conjugate(),
    rel = (v) =>
      v
        .clone()
        .sub(r.feet)
        .applyQuaternion(F)
        .toArray()
        .map((x) => f(x))
        .join(' ');
  console.log(
    'bækken faktisk',
    rel(pa),
    'ønsket',
    P.pos[0]
      .clone()
      .sub(P.pos[10].clone().add(P.pos[13]).multiplyScalar(0.5))
      .toArray()
      .map((x) => f(x))
      .join(' '),
  );
  console.log(
    'skulder faktisk',
    rel(sh),
    'ønsket',
    s2
      .clone()
      .sub(P.pos[10].clone().add(P.pos[13]).multiplyScalar(0.5))
      .toArray()
      .map((x) => f(x))
      .join(' '),
  );
  console.log(
    'punkt faktisk',
    rel(p),
    'ønsket',
    q
      .clone()
      .sub(P.pos[10].clone().add(P.pos[13]).multiplyScalar(0.5))
      .toArray()
      .map((x) => f(x))
      .join(' '),
  );
}
