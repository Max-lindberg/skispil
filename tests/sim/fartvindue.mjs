// Hvor hurtigt skal han køre over kanten for at nå forbi knækket, og hvornår flyver han for langt? node tests/sim/fartvindue.mjs [Wall|Tubes|Big]
import { f, newSim, run } from './lib.mjs';
import { LILLE } from '../../src/core/baner.js';
const sim = newSim({ map: LILLE }),
  H = [
    ['Wall XL', 0, 138, 179.5],
    ['Tubes Large', 0, 205, 246.5],
    ['Big XXL', 0, 300, 345.5],
  ].filter((h) => !process.argv[2] || h[0].startsWith(process.argv[2]));
for (const [n, x, s0, kn] of H) {
  const L = [];
  for (let v = 40; v <= 88; v += 4) {
    sim.respawn({ navn: 'x', x, s: s0, v: v / 3.6 });
    let k = null,
      l = null;
    const ev = run(sim, 14, () => ({}), {
        every: 1 / 120,
        each: (s, t) => {
          const c = s.ctrl,
            d = -s.rider.com.z;
          if (!k && !c.grounded && d > s0 + 15) k = { s: d, v: c.speed * 3.6, t };
          if (k && !l && c.grounded && t - k.t > 0.3) l = d;
        },
        stop: (s, t, e) => (l && s.ctrl.landT > 1) || s.ctrl.speed < 0.5 || e.some((x) => x.type === 'crash'),
      }),
      cr = ev.find((e) => e.type === 'crash'),
      ld = ev.find((e) => e.type === 'land' && e.trick.air > 0.3)?.trick;
    L.push(
      `${v} i dalen: kant ${k ? f(k.v, 0) : '-'}, lander ${l ? f(l - kn, 0) : '-'} m fra knækket${cr ? ' STYRT ' + cr.why : ''}${ld ? ' kval ' + f(ld.quality) : ''}`,
    );
  }
  console.log(`${n}:\n   ${L.join('\n   ')}`);
}
