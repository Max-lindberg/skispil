// Hvor hurtigt reagerer styringen? Tid fra tasten trykkes, til kursen er ændret 10° og 30°, og hvor langt man er flyttet til siden efter 1 s.
// node tests/sim/svar.mjs ski
import { bakke, f, newSim, run } from './lib.mjs';
const [, , gear = 'ski'] = process.argv,
  sim = newSim({ gear }),
  O = [];
sim.setMap(bakke(18));
for (const v of [6, 10, 16])
  for (const skift of [false, true]) {
    sim.respawn({ navn: 's', x: 0, s: 40, v });
    const T0 = sim.time,
      ts = skift ? 1.7 : 0.4;
    let kl = 0,
      h0 = null,
      x0 = 0,
      t10 = null,
      t30 = null,
      x1 = null;
    const ev = run(
      sim,
      ts + 2.2,
      (q, t) => {
        const m = t > ts ? -1 : skift && t > 0.3 ? 1 : 0;
        kl += Math.max(-5.5 / 60, Math.min(5.5 / 60, m - kl));
        return { lean: kl };
      },
      {
        each: (q) => {
          const t = q.time - T0,
            h = Math.atan2(q.rider.vcom.x, -q.rider.vcom.z) * 57.3;
          if (t < ts) {
            h0 = h;
            x0 = q.rider.com.x;
          } else {
            const d = h0 - h;
            if (t10 === null && d > 10) t10 = t - ts;
            if (t30 === null && d > 30) t30 = t - ts;
            if (x1 === null && t > ts + 1) x1 = Math.abs(q.rider.com.x - x0);
          }
        },
        stop: (q, t, e) => e.some((z) => z.type === 'crash'),
      },
    );
    O.push(
      `${v} m/s ${skift ? 'fra modsat kant' : 'fra lige ud'}: 10° ${t10 ? f(t10) : '-'} s, 30° ${t30 ? f(t30) : '-'} s${ev.some((e) => e.type === 'crash') ? ' STYRT' : ''}`,
    );
  }
console.log(`${gear}: ${O.join(' | ')}`);
