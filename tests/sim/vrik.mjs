// En ny spiller på tastatur svinger fra side til side med fuldt udslag på en tom, jævn bakke. Bliver han stående?
// node tests/sim/vrik.mjs ski            tabel       node tests/sim/vrik.mjs ski 18/10/0.8/1     følg ét forsøg (hældning/fart/takt/udslag)
import { bakke, f, newSim, run } from './lib.mjs';
const [, , gear = 'ski', vis = '', extra = '{}'] = process.argv,
  X = JSON.parse(extra),
  sim = newSim({ gear, tw: X.tw }),
  tab = {},
  why = [];
let ok = 0,
  n = 0;
for (const grad of X.grad ?? [12, 18, 25]) {
  sim.setMap(bakke(grad));
  for (const v of X.v ?? [4, 10, 18])
    for (const T of X.T ?? [0.4, 0.6, 0.8, 1.2, 1.7, 2.5])
      for (const amp of X.amp ?? [0.6, 1]) {
        const id = `${grad}/${v}/${T}/${amp}`;
        if (vis && vis !== id) continue;
        sim.respawn({ navn: 'v', x: 0, s: 40, v });
        const T0 = sim.time;
        let kl = 0,
          k = 0,
          xm = 0,
          x0 = 0;
        const ev = run(
          sim,
          8,
          (q, t) => {
            const m = Math.floor(t / T) % 2 ? -amp : amp;
            kl += Math.max(-5.5 / 60, Math.min(5.5 / 60, m - kl));
            return { lean: kl };
          },
          {
            each: (q) => {
              const c = q.ctrl;
              xm = Math.max(xm, Math.abs(q.rider.com.x));
              if (vis && k++ % (X.hv ?? 4) === 0)
                console.log(
                  `t ${f(q.time - T0)} v ${f(c.speed, 1)} last ${f(c.load)} beta ${f(c.beta * 57.3, 0)}° pind ${f(kl, 1)} phiR ${f(c.phiR * 57.3, 0)} phi ${f(c.phi * 57.3, 0)} krop ${f(c.phiB * 57.3, 0)} | drej ${f(q.rider.wb.dot(c.n), 1)} (vil ${f(c.yawRate, 1)}) rul ${f(q.rider.wb.dot(c.f), 1)} hjælp ${f(c.assistNm, 0)} cr ${f(c.crouch)} højde ${f(q.rider.com.y - q.rider.feet.y)} kant ${q.rider.skis.map((s) => f(s.edge)).join('/')} slip ${q.rider.skis.map((s) => f(s.slip, 1)).join('/')}`,
                );
            },
            stop: (q, t, e) => e.some((z) => z.type === 'crash'),
          },
        );
        const cr = ev.find((e) => e.type === 'crash');
        n++;
        for (const key of [`takt ${T}`, `${v} m/s`, `${grad}°`, `udslag ${amp}`]) {
          tab[key] ??= [0, 0];
          tab[key][1]++;
          if (!cr) tab[key][0]++;
        }
        if (!cr) ok++;
        else why.push(`${id}: ${cr.why} ${f(sim.time - T0, 1)} s`);
      }
}
console.log(
  `${gear}: ${ok}/${n}  ${Object.entries(tab)
    .map(([k, v]) => `${k}: ${v[0]}/${v[1]}`)
    .join('  ')}`,
);
if (X.why) console.log('  ' + why.join(', '));
