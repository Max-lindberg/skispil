// Afstande i det anbragte skelet, efter samme operation som i menuen.
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { alleGreb, grabKrop } from '../../src/core/reach.js';
import { AY, DEG } from '../../src/core/math.js';
import { newSim } from './lib.mjs';

const v = () => new Vector3(),
  frame = new Quaternion().setFromAxisAngle(v().set(1, 2, 3).normalize(), 1.2),
  at = v().set(2, 3, 4);
let n = 0,
  max = 0;
function check(r, i, G, si, side) {
  const S = grabKrop(r, i, G, si, side),
    board = r.gear === 'board',
    same = (a, b, joint) => {
      const d = a.distanceTo(b);
      assert.ok(d < 0.00001, `${G.navn} ${joint} gap ${d} m`);
      max = Math.max(max, d);
    };
  r.place(S, at, frame, v());
  same(r.hand(i, v()), r.skiPoint(si, G.along, side, v()), 'grip');
  if (G.par) same(r.hand(1 - i, v()), r.skiPoint(1 - si, G.along, -side, v()), 'second grip');
  for (const j of [0, 1]) {
    const boot = 10 + j * 3,
      front = (j === 0) !== !!r.stance.goofy,
      seg = board ? r.skis[0].segs[front ? 3 : 1] : r.skis[j].segs[2],
      z = board ? ((front ? -1 : 1) * r.stance.width) / 2 + r.stance.setback - seg.zc : 0,
      yaw = board ? (front ? r.stance.front : r.stance.back) * DEG * (r.stance.goofy ? -1 : 1) - r.boardYaw : 0;
    same(r.point(boot, r.sk.off.bootSole, v()), r.point(seg.idx, v().set(0, -0.012, z), v()), 'binding');
    same(r.point(boot, r.sk.off.bootAnkle, v()), r.point(boot - 1, r.sk.off.shBot, v()), 'ankle');
    for (const axis of [v().set(1, 0, 0), v().set(0, 1, 0)])
      same(
        axis.clone().applyQuaternion(r.quat(boot, new Quaternion())),
        axis.applyAxisAngle(AY, yaw).applyQuaternion(r.quat(seg.idx, new Quaternion())),
        'binding angle',
      );
  }
  n++;
}
for (const gear of ['ski', 'board']) {
  const sim = newSim({ gear }),
    cfg = sim.rider.cfg;
  for (const small of [false, true]) {
    if (small) {
      Object.assign(cfg.body, { height: 1.5, arms: 0.88, legs: 0.88 });
      Object.assign(cfg.stance[gear], { width: gear === 'ski' ? 0.5 : 0.68, setback: 0.06 });
      cfg.shape.length = gear === 'ski' ? 2.05 : 1.75;
    }
    for (const goofy of gear === 'board' ? [false, true] : [false]) {
      cfg.stance[gear].goofy = goofy;
      sim.setRider(cfg, false);
      const r = sim.rider;
      for (const [i, G, si, side] of alleGreb(gear, cfg.grabs, goofy)) {
        for (const along of [G.along, -1.05, 0, 1.05]) {
          check(r, i, { ...G, along }, si, side);
          for (const s of [-1, 1]) {
            const leg = (sign) => ({
              ankle: 35 * sign,
              edge: 25 * sign,
              turn: 30 * sign,
              skiX: 0.18 * sign,
              skiZ: -0.16 * sign,
              knee: sign > 0 ? 55 : -25,
              raise: sign > 0 ? 0.28 : 0,
              out: sign > 0 ? 45 : -35,
              swing: 30 * sign,
              elbowX: 0,
              elbowY: 0,
              elbowZ: 0,
            });
            const krop = {
              pelvis: { lean: 55 * s, twist: 45 * s, side: 40 * s, shiftX: 0.2 * s, shiftZ: 0.2 * s, height: 0.25 * s },
              chest: { lean: 50 * s, twist: -50 * s },
              belly: { lean: 50 * s },
              left: leg(s),
              right: leg(-s),
            };
            check(r, i, { ...G, along, krop }, si, side);
          }
        }
      }
    }
  }
}
console.log(`${n} grab poses, largest contact error ${max.toExponential(2)} m`);
