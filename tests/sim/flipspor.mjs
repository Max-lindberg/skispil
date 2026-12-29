// Hvor kommer uønsket drejning fra i et flip? node tests/sim/flipspor.mjs board XXL back 0.45 0.3
import { f, newSim, run, spawnOf } from './lib.mjs';
import { thrower } from './player.mjs';
import { Vector3 } from 'three';
const [, , gear, sted, dir, amp, tau, step = '0.1'] = process.argv,
  sim = newSim({ gear }),
  sp = thrower(dir, +tau, +amp, JSON.parse(process.argv[8] ?? '{}')),
  D = 57.3;
sim.respawn(spawnOf(sim, sted));
let next = 0;
const b = new Vector3(),
  l = new Vector3(),
  q = new Vector3(),
  n = new Vector3();
const ev = run(sim, 14, sp, {
  each: (s) => {
    const c = s.ctrl,
      r = s.rider,
      a = s.tricks.air;
    if (c.grounded && !(c.lip?.t < 0.12 && c.throwing)) return;
    if (c.airT < next && c.airT > 0.01) return;
    next = c.airT + +step;
    if (c.grounded) next = 0;
    b.set(r.pos[6] - r.feet.x, r.pos[7] - r.feet.y, r.pos[8] - r.feet.z).normalize();
    l.copy(r.L);
    const Lm = l.length();
    l.normalize();
    r.axis(2, 2, q);
    const chest = Math.atan2(q.x, -q.z) * D;
    r.axis(0, 2, n);
    const I = r.I,
      Ib =
        b.x * (I[0] * b.x + I[1] * b.y + I[2] * b.z) +
        b.y * (I[1] * b.x + I[4] * b.y + I[5] * b.z) +
        b.z * (I[2] * b.x + I[5] * b.y + I[8] * b.z);
    console.log(
      `${c.grounded ? 'sne ' : 'luft'} ${f(c.airT)} | L ${f(Lm, 1)} (x ${f(r.L.x, 1)} y ${f(r.L.y, 1)} z ${f(r.L.z, 1)}) vinkel krop/L ${f(Math.acos(b.dot(l)) * D, 0)}° | w om krop ${f(r.wb.dot(b), 2)} L/I ${f(r.L.dot(b) / Ib, 2)} Ib ${f(Ib, 2)} | spin ${f((a?.spin ?? 0) * D, 0)} flip ${f((a?.flip ?? 0) * D, 0)} | tuck ${f(c.tuckR, 2)} arme ${f(c.armsIn, 2)} benyaw ${f(c.legYaw, 2)}/${f(c.legYawT, 2)} armT ${f(c.armTilt ?? 0, 2)} hZ ${f(c.p.hand[0].z, 2)}/${f(c.p.hand[1].z, 2)} benP ${f(c.legPitch, 2)} benR ${f(c.legRoll, 2)} T ${f(c.pred?.t ?? 0, 2)}`,
    );
  },
  stop: (s, t, e) => e.some((x) => x.type === 'land' && x.trick.air > 0.6) || e.some((x) => x.type === 'crash'),
});
const L = ev.find((e) => e.type === 'land' && e.trick.air > 0.6),
  cr = ev.find((e) => e.type === 'crash');
console.log(
  L
    ? `${L.trick.text} spin ${f(L.trick.spinRaw, 0)} flip ${f(L.trick.flipRaw, 0)} kval ${f(L.trick.quality)}`
    : 'ingen',
  cr ? 'STYRT ' + cr.why : '',
);
