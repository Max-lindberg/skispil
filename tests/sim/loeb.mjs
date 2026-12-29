// Sporet gennem et helt løb: node tests/sim/loeb.mjs board Medium 200 320
import { f, newSim, run, spawnOf } from './lib.mjs';
const [, , gear = 'board', start = 'Medium', s0 = '0', s1 = '500'] = process.argv,
  sim = newSim({ gear });
sim.respawn(spawnOf(sim, start));
let n = 0;
const ev = run(
  sim,
  40,
  (s) => {
    const c = s.ctrl,
      l = c.lip;
    return l && l.k.kind === 'kicker' ? { crouch: l.t > 0.3 ? 1 : 0 } : {};
  },
  {
    each: (s) => {
      const c = s.ctrl,
        r = s.rider,
        S = -r.com.z;
      if (S < +s0 || S > +s1 || n++ % 6) return;
      console.log(
        `s ${f(S, 0)} x ${f(r.com.x, 2)} v ${f(c.speed, 1)} ${c.phase.padEnd(6)} last ${f(c.load, 1)} beta ${f(c.beta * 57.3, 0)}° phi ${f(c.phi * 57.3, 0)}° krop ${f((c.phiB ?? 0) * 57.3, 0)}° err ${f((c.err ?? 0) * 57.3, 0)}° vx ${f(r.vcom.x, 2)} kant ${c.lip ? `${c.lip.k.P.navn} om ${f(c.lip.t)}` : '-'} trimL ${c.trimOn ? f(-c.trimL.dot(c.right), 1) : '-'} L ${f(-r.L.dot(c.right), 1)} hjælp ${f(c.assistNm, 0)} cr ${f(c.crouch)}`,
      );
    },
    stop: (s, t, e) => e.some((x) => x.type === 'crash') || s.rider.com.z < -480,
  },
);
console.log(
  ev
    .filter((e) => ['crash', 'land'].includes(e.type))
    .map((e) => `${e.type} ${e.why ?? e.trick?.text ?? ''}`)
    .join(', '),
);
