// Selve nedslaget på røret, hvert fysikskridt. node tests/sim/roernedslag.mjs <3|4> <dir> <kraft> <sek før> [v]
import { f, newSim, run, thrower } from './lib.mjs';
import { BANER } from '../../src/core/baner.js';
const [, , i = '4', dir = 'left', amp = '0.35', tau = '0.32', V = '16.7', N = '26'] = process.argv,
  G = 180 / Math.PI,
  sim = newSim({ map: BANER.claw }),
  rl = sim.terrain.rails[+i],
  r = sim.rider,
  g0 = rl.seg[0];
sim.respawn({ navn: 'x', x: g0.ax, s: 190, v: +V });
const k = thrower(dir, +tau, +amp);
let t0 = null,
  n = 0;
const buf = [];
run(sim, 9, (s) => (t0 === null ? k(s) : {}), {
  every: 1 / 240,
  each: (s) => {
    const c = s.ctrl,
      on = c.onRail && c.rail?.rail === rl,
      q = c.rail?.dir ?? rl.seg.find((q) => -r.com.z < -q.az - q.dz * q.l) ?? g0,
      L = Math.hypot(q.dx, q.dz),
      ux = q.dx / L,
      uz = q.dz / L,
      hx = -uz,
      hz = ux;
    if (on) t0 ??= s.time;
    const ski = r.skis.map((k) => {
      const m = k.mid * 3,
        R = r.R,
        a = k.mid * 9,
        X = r.pos[m],
        Z = r.pos[m + 2];
      return {
        s: (X - q.ax) * ux + (Z - q.az) * uz,
        side: (X - q.ax) * hx + (Z - q.az) * hz,
        y: r.pos[m + 1] - (q.ay + q.dy * (((X - q.ax) * ux + (Z - q.az) * uz) / L)),
        v: r.vel[m] * ux + r.vel[m + 2] * uz,
        vy: r.vel[m + 1],
        rul: Math.asin(Math.max(-1, Math.min(1, R[a + 3]))) * G,
        last: k.rail / (r.totalNow * 9.81),
      };
    });
    const l =
      `${on ? 'RAIL' : 'luft'} krop frem ${f((r.com.x - r.feet.x) * ux + (r.com.z - r.feet.z) * uz)} op ${f(r.com.y - r.feet.y)} v ${f(r.vcom.x * ux + r.vcom.z * uz, 1)}/${f(r.vcom.y, 1)} | ` +
      ski
        .map(
          (k, j) =>
            `ski${j} s ${f(k.s - ski[0].s)} side ${f(k.side)} over ${f(k.y)} v ${f(k.v, 1)}/${f(k.vy, 1)} rul ${f(k.rul, 0)}° last ${f(k.last, 1)}`,
        )
        .join(' | ');
    if (t0 === null) {
      buf.push(l);
      if (buf.length > 5) buf.shift();
    } else {
      if (buf.length) {
        buf.forEach((b) => console.log('   ' + b));
        buf.length = 0;
      }
      if (n++ < +N) console.log(`${f((s.time - t0) * 1000, 0).padStart(3)} ms ${l}`);
    }
  },
  stop: () => n > +N,
});
