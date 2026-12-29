// Hvor lige står skiene, når et spin lander? Med og uden greb. Alt over 35 grader ses som en skæv landing.
// node tests/sim/lige.mjs ski [spin] [v]
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const [, , gear = 'ski', dir = 'spin'] = process.argv,
  D = 180 / Math.PI;
let ud = [],
  styrt = 0;
const sim = newSim({ gear }),
  r = sim.rider,
  c = sim.ctrl,
  V = r.com.constructor;
for (const spot of ['Medium', 'Large', 'XXL'])
  for (const hand of ['handL', 'handR'])
    for (const amp of [0.27, 0.32, 0.37, 0.42, 0.47, 0.52, 0.58, 0.64, 0.7, 0.78, 0.88, 1])
      for (const g of hand === 'handL' ? [0, 1] : [1]) {
        sim.respawn(spawnOf(sim, spot));
        const base = thrower(dir, 0.3, amp);
        let q = null,
          maal = null,
          tl = 0;
        const ev = run(
          sim,
          18,
          (s, t) => {
            const i = { ...base(s, t) };
            if (g && base.state() === 'throw' && !c.grounded && c.airT > 0.12 && (c.pred?.t ?? 9) > 0.42) {
              i[hand] = 1;
              i.lean = 0;
              i.fore = 0;
            }
            return i;
          },
          {
            every: 1 / 480,
            each: () => {
              if (base.state() === 'throw' && !c.grounded && c.airT > 0.3) {
                const sk = r.skiDir(0, new V()),
                  v = r.vcom.clone().setY(0).normalize();
                sk.y = 0;
                sk.normalize();
                q = Math.atan2(v.clone().cross(sk).y, v.dot(sk)) * D;
                maal = c.spinT ?? c.target ?? null;
                tl = c.airT;
              }
            },
            stop: (s, t, e) =>
              e.some((z) => z.type === 'crash') || e.some((z) => z.type === 'land' && z.trick.air > 0.6),
          },
        );
        if (ev.some((e) => e.type === 'crash')) styrt++;
        const L = ev.find((e) => e.type === 'land' && e.trick.air > 0.6),
          sk = q === null ? 999 : Math.min(Math.abs(q), 180 - Math.abs(q));
        ud.push([amp, g, sk]);
        if (process.argv.includes('v'))
          console.log(
            `${gear} ${spot} ${dir} ${amp} ${g ? hand : 'uden '} ${ev.some((e) => e.type === 'crash') ? 'STYRT' : L?.trick.text} luft ${f(tl, 2)} skæv i landingen ${f(sk, 0)}° (ski mod fart ${f(q ?? 999, 0)}°)`,
          );
      }
const m = (g) => ud.filter((u) => u[1] === g).map((u) => Math.min(90, u[2])),
  S = (a) =>
    `${f(a.reduce((x, y) => x + y, 0) / a.length, 0)}° (over 35°: ${a.filter((x) => x > 35).length}/${a.length})`;
console.log(`${gear} uden greb ${S(m(0))}, med greb ${S(m(1))}, styrt ${styrt}`);
const med = m(1),
  uden = m(0),
  krav = [
    ['ingen styrt', styrt === 0],
    ['lige uden greb', uden.filter((x) => x > 35).length / uden.length < 0.35],
    ['lige med greb', med.filter((x) => x > 35).length / med.length < (gear === 'board' ? 0.5 : 0.42)],
  ];
for (const [n, ok] of krav) if (!ok) console.log(`STYRT i landingen: ${n}`);
console.log(`${krav.filter((k) => k[1]).length}/${krav.length}`);
