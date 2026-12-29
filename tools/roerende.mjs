// Hvor hårdt rammer han sneen efter enden af et langt rør, alt efter hvor langt det er? node tools/roerende.mjs 272 280 288 292 296
import { Terrain, ballistic } from '../src/core/terrain.js';
import { BANER } from '../src/core/baner.js';
const g = (x, d = 1) => x.toFixed(d);
for (const [x, v] of [
  [-7.4, 21.3],
  [7.4, 21],
])
  for (const slut of process.argv.slice(2).map(Number)) {
    const m = structuredClone(BANER.claw),
      o = m.objects.find((q) => q.shape === 'long' && q.x === x);
    o.len = slut - o.s;
    const T = new Terrain(m),
      rl = T.rails.find((r) => r.o.shape === 'long' && Math.abs(r.pts[0].x - x) < 0.5),
      e = rl.seg.at(-1),
      p = rl.pts.at(-1);
    const b = ballistic(
        T,
        { x: p.x, y: p.y + 0.05, z: p.z },
        { x: e.dx * v, y: e.dy * v, z: e.dz * v },
        0.004,
        1 / 120,
        4,
      ),
      t = b.t,
      S = {},
      q = T.sample(p.x, p.z + e.dz * v * t, S),
      vy = e.dy * v - 9.81 * t,
      vz = e.dz * v,
      N = Math.hypot(S.nx, S.ny, S.nz),
      vn = (vy * S.ny + vz * S.nz) / N,
      h0 = T.sample(p.x, p.z, {}),
      S0 = {};
    T.sample(p.x, p.z, S0);
    console.log(
      `x ${x} slut s ${slut}: rør ${g(rl.len)} m, røret ${g(Math.asin(e.dy) * 57.3)}°, sneen under ${g(Math.atan2(S0.nz, S0.ny) * 57.3)}°, over sneen ${g(p.y - S0.h, 2)} m, svæv ${g(t, 2)} s, stød ${g(-vn)} m/s = fald fra ${g((vn * vn) / 19.62, 2)} m`,
    );
  }
