// Følger én butter skridt for skridt: hvor kroppen er, hvor sneen bærer, og hvor meget skien bøjer.
// node tests/sim/butterspor.mjs ski '{"fore":1,"T":1.5,"v":8,"form":"park","hv":6}'
import { BOARDS, SKIS } from '../../src/core/config.js';
import { defaultRider } from '../../src/core/sim.js';
import { bakke, f, newSim, run } from './lib.mjs';
const [, , gear = 'ski', extra = '{}'] = process.argv,
  X = {
    fore: 1,
    lean: 0,
    T: 1.5,
    v: 8,
    form: gear === 'ski' ? 'park' : 'twin',
    hv: 6,
    grad: 9,
    t0: 0.6,
    efter: 1.2,
    ...JSON.parse(extra),
  },
  sim = newSim({ gear, tw: X.tw }),
  G = 57.2958;
sim.setMap(bakke(X.grad));
sim.setRider({ ...defaultRider(gear), shape: { ...(gear === 'ski' ? SKIS : BOARDS)[X.form] } }, false);
sim.respawn({ navn: 'b', x: 0, s: 60, v: X.v });
let k = 0;
const e = Math.sign(X.fore),
  r = sim.rider,
  V3 = r.com.constructor,
  sum = {},
  T0 = sim.time;
const ev = run(
  sim,
  X.t0 + X.T + X.efter,
  (s, t) =>
    t > X.t0 && t < X.t0 + X.T
      ? {
          fore: X.fore,
          lean: X.lean,
          ...(X.inp ?? {}),
          ...(X.kast && t > X.t0 + X.kast[0]
            ? { tx: t < X.t0 + X.kast[0] + 0.5 ? -X.kast[1] : t < X.t0 + X.kast[0] + 0.85 ? X.kast[1] : 0 }
            : {}),
        }
      : {},
  {
    every: 1 / 120,
    each: (s) => {
      const t = s.time - T0,
        c = s.ctrl,
        n = c.n,
        d = c.skiF.clone().addScaledVector(n, -c.skiF.dot(n)).normalize().multiplyScalar(e),
        rel = r.com.clone().sub(r.feet),
        up = (i) => Math.asin(new V3(r.R[i * 9 + 2], r.R[i * 9 + 5], r.R[i * 9 + 8]).dot(n) * -1) * G,
        h = (i) => (r.pos[i * 3 + 1] - s.terrain.visible(r.pos[i * 3], r.pos[i * 3 + 2])) * 100;
      let N = 0,
        M = 0,
        fr = 0;
      for (const q of r.contacts) {
        const x = (q.px - r.feet.x) * d.x + (q.py - r.feet.y) * d.y + (q.pz - r.feet.z) * d.z;
        N += q.N;
        M += q.N * x;
        if (q.zs * e > 0.14 * r.shape.length) fr += q.N;
      }
      const seg = r.skis[0].segs.map((g) => up(g.idx)),
        bk = r.axis(0, 1, new V3()),
        br = r.axis(2, 1, new V3()),
        sk = r.axis(9, 1, new V3()),
        bo = r.axis(10, 1, new V3()),
        flex = Math.atan2(new V3().crossVectors(bo, sk).dot(new V3().crossVectors(n, d)), bo.dot(sk)) * G * e,
        al = c.alpha.dot(new V3().crossVectors(n, d));
      for (const [q, x] of Object.entries({ x: rel.dot(d) * 100, p: (M / Math.max(1, N)) * 100, al }))
        if (t > X.t0 + X.T - 0.6 && t < X.t0 + X.T) (sum[q] ??= []).push(x);
      if (k++ % X.hv) return;
      const T = r.joints.ankleL.c;
      console.log(
        `${f(t).padStart(5)} v ${f(c.speed, 1)} w ${f(c.butter?.w)} krop ${f(rel.dot(d) * 100, 0).padStart(4)} cm (vil ${f((c.butter?.x ?? 0) * 100, 0)}) tryk ${f((M / Math.max(1, N)) * 100, 0).padStart(4)} cm | ski ${seg.map((x) => f(x * -e, 0).padStart(3)).join(' ')} løft ${f(h(r.skis[0].segs[e > 0 ? 0 : 4].idx), 0).padStart(3)}/${f(h(r.skis[0].segs[e > 0 ? 4 : 0].idx), 0).padStart(3)} fod ${f(h(10), 0)} | last ${f(c.load)} | akse ${f(Math.asin(c.a.dot(d)) * G, 0)}/${f(Math.asin(c.aDes.dot(d)) * G, 0)}° bækken ${f(Math.asin(bk.dot(d)) * G, 0)}° bryst ${f(Math.asin(br.dot(d)) * G, 0)}° ankel ${f(flex, 0)}° kn ${f(Math.acos(Math.min(1, r.axis(8, 1, new V3()).dot(r.axis(9, 1, new V3())))) * G, 0)}° mål ankel ${f(r.pose.ankleFlex * G, 0)} kn ${f(-r.pose.knee[0] * G, 0)} rejs ${f(r.pose.rise)} | hjælp ${f(al, 1)} | ${f(T.GetTotalLambdaSwingY() * 480, 0)} ${f(T.GetTotalLambdaSwingZ() * 480, 0)} mot ${f(Math.hypot(T.GetTotalLambdaMotor().GetX(), T.GetTotalLambdaMotor().GetY(), T.GetTotalLambdaMotor().GetZ()) * 480, 0)} | drej ${f(r.wb.dot(n), 1)} (${f(c.yawRate, 1)}) side ${f(rel.dot(new V3().crossVectors(d, n)) * 100, 0)} ski ${r.skis.map((q) => f(q.load / r.totalNow / 9.81)).join('/')} phi ${f(c.phi * G, 0)} phiB ${f((c.phiB ?? 0) * G, 0)} cmd ${f((c.phiCmd ?? 0) * G, 0)} I ${f((c.phiI ?? 0) * G, 0)} supX ${f(c.supX.dot(c.right) * 100, 0)} balL ${f((c.balL ?? 0) * 100, 0)} kant ${r.skis.map((q) => f(Math.asin(r.skiUp(q.i, new V3()).dot(c.right)) * G, 0)).join('/')} beta ${f(c.beta * G, 0)} ${c.phase}`,
      );
    },
    stop: (s, t, ev) => ev.some((x) => x.type === 'crash'),
  },
);
const m = (a) => (a ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
console.log(
  `${gear} ${X.form}: krop ${f(m(sum.x), 1)} cm ude, tryk ${f(m(sum.p), 1)} cm ude, hjælp ${f(m(sum.al), 1)} rad/s² | ${ev.find((q) => q.type === 'crash')?.why ?? 'stående'} | ${ev
    .filter((q) => q.type === 'trick')
    .map((q) => q.trick.text)
    .join(', ')}`,
);
