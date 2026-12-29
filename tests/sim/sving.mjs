// Følger et sving skridt for skridt: node tests/sim/sving.mjs ski 0.5 11
import { bakke, f, newSim, run } from './lib.mjs';
const [, , gear = 'ski', L = '0.5', v = '11', extra = '{}'] = process.argv,
  X = JSON.parse(extra),
  sim = newSim({ gear, tw: X.tw, ...(X.park ? {} : { map: bakke(X.grad ?? 20) }) });
sim.respawn({ x: X.x ?? 0, s: X.s ?? 60, v: +v, navn: 'c' });
const ev = run(
  sim,
  X.T ?? 3.6,
  (s, t) => ({ brake: X.brake && t > 0.4 ? 1 : 0, lean: +L * (t < 0.3 ? 0 : t < (X.sw ?? 2) ? 1 : -1) }),
  {
    every: X.dt ?? 0.1,
    each: (s, t) => {
      const c = s.ctrl,
        r = s.rider,
        a = r.com.clone().sub(r.feet).normalize(),
        g = (q) => f(Math.atan2(q.dot(c.right), q.dot(c.n)) * 57.3, 0).padStart(4);
      console.log(
        `${f(t)} x ${f(r.com.x, 1).padStart(6)} v ${f(c.speed, 1)} last ${f(c.load, 1)} | hæld krop ${g(a)}° mål ${g(c.aDes)}° cmd ${f(c.phiCmd * 57.3, 0)}° phi ${f(c.phi * 57.3, 0)}° phiI ${f((c.phiI ?? 0) * 57.3, 0)}° kraft ${g(c.dc)}° ski ${g(c.skiN)}° | beta ${f(c.beta * 57.3, 0).padStart(4)}° drej ${f(c.turnF ?? 0).padStart(5)} yaw ${f(c.yawRate).padStart(5)} slip ${r.skis.map((k) => f(k.slip, 1)).join('/')} last/ski ${r.skis.map((k) => f(k.load, 0)).join('/')} | krum ønsket ${f(r.kWant * 100, 1)} faktisk ${f((Math.abs(c.turnF ?? 0) / Math.max(3, c.speed)) * 100, 1)} bøj ${r.skis.map((k) => f(k.bend * k.edge * 100, 1)).join('/')} cv ${r.skis.map((k) => f(k.cv, 1)).join('/')} | err ${f((c.err ?? 0) * 57.3, 0)}° hjælp ${f(c.assistNm, 0)} fremad ${f(Math.atan2(a.dot(c.f), a.dot(c.n)) * 57.3, 0)}°`,
      );
    },
    stop: (s, t, e) => e.some((x) => x.type === 'crash'),
  },
);
console.log(
  ev
    .filter((e) => e.type === 'crash')
    .map((e) => 'STYRT ' + e.why)
    .join(),
);
