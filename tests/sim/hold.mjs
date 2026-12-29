// En ny spiller holder svingtasten nede fra stilstand, eller skifter side: kommer man i gang? node tests/sim/hold.mjs ski
import { f, newSim, run } from './lib.mjs';
const [, , gear = 'ski', vis = ''] = process.argv,
  sim = newSim({ gear });
let ok = 0,
  n = 0;
const M = {
  'hold D': () => ({ lean: 1 }),
  'hold A': () => ({ lean: -1 }),
  'let D': () => ({ lean: 0.5 }),
  'skift hvert 1,5 s': (t) => ({ lean: Math.sin((t / 1.5) * Math.PI) > 0 ? 1 : -1 }),
};
for (const [x, s] of [
  [12, 5],
  [-33, 90],
  [-33, 172],
])
  for (const [navn, fn] of Object.entries(M)) {
    sim.respawn({ navn: 'h', x, s, v: 0 });
    const T0 = sim.time;
    let k = 0,
      v3 = 0,
      v6 = 0,
      t3 = null,
      omg = 0,
      h0 = null;
    const ev = run(sim, 8, (q, t) => fn(t), {
      each: (q) => {
        const c = q.ctrl,
          t = q.time - T0,
          h = Math.atan2(c.skiF.x, -c.skiF.z);
        if (h0 !== null) omg += Math.abs(Math.atan2(Math.sin(h - h0), Math.cos(h - h0)));
        h0 = h;
        if (t < 3) v3 = c.speed;
        v6 = Math.max(v6, t > 3 ? c.speed : 0);
        if (t3 === null && c.speed > 4) t3 = t;
        if (vis && x === 12 && navn === vis && k++ % 20 === 0)
          console.log(
            `t ${f(t, 1)} s ${f(-q.rider.com.z, 1)} v ${f(c.speed)} skiretning ${f(h * 57.3, 0)}° beta ${f(c.beta * 57.3, 0)}° sw ${c.sw} last ${f(c.load)} drej ${f(q.rider.wb.y, 1)} phiCmd ${f(c.phiCmd * 57.3, 0)} phiB ${f(c.phiB * 57.3, 0)} pivot ${f(c.pivot ?? 0)} kant ${q.rider.skis.map((s) => f(s.edge, 2)).join('/')} slip ${q.rider.skis.map((s) => f(s.slip, 1)).join('/')} hjælp ${f(c.assistNm, 0)}`,
          );
      },
      stop: (q, t, e) => e.some((z) => z.type === 'crash'),
    });
    const cr = ev.find((e) => e.type === 'crash'),
      good = t3 !== null && t3 < 5;
    n++;
    if (good) ok++;
    console.log(
      `${gear} x ${x} s ${s} ${navn.padEnd(18)} ${t3 === null ? 'kom ALDRIG op på 4 m/s' : `4 m/s efter ${f(t3, 1)} s`}, efter 3 s ${f(v3, 1)} m/s, højest ${f(v6, 1)} m/s, skiene drejede ${f(omg * 57.3, 0)}°${cr ? ` STYRT ${cr.why} ved x ${f(sim.rider.com.x, 0)} s ${f(-sim.rider.com.z, 0)}` : ''}`,
    );
  }
console.log(`${gear}: ${ok}/${n}`);
