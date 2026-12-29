// Hopper rytteren op igen efter landingen? Måler tid i luften og højde det første sekund.
// node tests/sim/hop.mjs ski
import { f, newSim, run, spawnOf } from './lib.mjs';
import { thrower } from './player.mjs';
const [, , gear = 'ski', v = ''] = process.argv,
  sim = newSim({ gear });
const R = [];
for (const sted of ['Medium', 'Large', 'XXL'])
  for (const [dir, amp] of [
    ['pop', 1],
    ['spin', 0.4],
    ['back', 0.5],
  ])
    for (const tau of [0.25, 0.35]) {
      sim.respawn(spawnOf(sim, sted));
      let L = 0,
        air = 0,
        h = 0,
        vn = 0,
        ut = [],
        prev = 0;
      const ev = run(sim, 16, thrower(dir, tau, amp), {
        each: (s) => {
          const c = s.ctrl,
            r = s.rider;
          if (!L) {
            if (!c.grounded) {
              const q = s.terrain.sample(r.com.x, r.com.z, {});
              prev = -(r.vcom.x * q.nx + r.vcom.y * q.ny + r.vcom.z * q.nz);
            }
            if (c.grounded && c.airT === 0 && s.tricks.air === null && s.time > 1 && prev && c.landAir > 0.6) {
              L = s.time;
              vn = prev;
            }
          } else if (s.time - L < 1) {
            if (!c.grounded) air += 1 / 60;
            let m = 1e9;
            for (const k of r.skis)
              for (const j of [0, 2, 4]) {
                const b = (k.mid - 2 + j) * 3;
                m = Math.min(m, r.pos[b + 1] - s.terrain.height(r.pos[b], r.pos[b + 2]));
              }
            h = Math.max(h, m);
            if (v)
              ut.push(
                `${f(s.time - L)}: ${c.grounded ? 'sne' : 'LUFT'} last ${f(c.load, 1)} ben ${f(r.com.y - r.feet.y)} vn ${f(-r.vcom.dot(c.n), 1)} cr ${f(c.crouch)}`,
              );
          }
        },
        stop: (s, t, e) => e.some((x) => x.type === 'crash') || (L && s.time - L > 1.05),
      });
      const cr = ev.find((e) => e.type === 'crash');
      R.push([air, h]);
      console.log(
        `${gear} ${sted.padEnd(6)} ${dir.padEnd(4)} ${tau} ned ${f(vn, 1)} m/s | luft efter ${f(air)} s, højst ${f(h * 100, 0)} cm ${cr ? 'STYRT' : ''}`,
      );
      if (v) console.log(ut.filter((_, i) => i % 3 === 0).join('\n'));
    }
console.log(
  `${gear}: i snit ${f(R.reduce((a, b) => a + b[0], 0) / R.length)} s og ${f((R.reduce((a, b) => a + b[1], 0) / R.length) * 100, 0)} cm`,
);
