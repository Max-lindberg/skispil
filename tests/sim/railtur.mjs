// Hvert rail i den store park: rytteren sættes af lige før snerampen i railets retning og med den fart, linjen har dér, og holder linjen med venstre pind.
// Kommer han op, glider han til enden, og lander han? node tests/sim/railtur.mjs [linje=0,1,…,5] [k=1 (gange farten)] [dx=0 (skævt til siden)] [del=0/4 (hver fjerde)] [v=1 (vis alle)]
import { f, newSim, run } from './lib.mjs';
import { BANER } from '../../src/core/baner.js';
const A = Object.fromEntries(process.argv.slice(2).map((q) => q.split('='))),
  map = BANER[A.bane ?? 'bjerg'],
  sim = newSim({ map }),
  T = sim.terrain,
  P = T.linjer,
  [del, dele] = (A.del ?? '0/1').split('/').map(Number),
  clamp = (x, a, b) => Math.max(a, Math.min(b, x));
let ok = 0,
  n = 0;
const S = {};
T.rails.forEach((rl, i) => {
  const a = rl.pts[0],
    s0 = -a.z,
    l = s0 > map.samles + 26 ? P.L.length : P.ved(a.x, s0);
  if (i % dele !== del || (A.linje && !A.linje.split(',').map(Number).includes(l))) return;
  const fart =
      map.spawns
        .filter((q) => q.linje === l && q.s <= s0 + 2)
        .sort((p, q) => p.s - q.s)
        .at(-1)?.v ?? 12,
    v = fart * +(A.k ?? 1),
    yaw = rl.o.yaw || 0,
    c = Math.cos((yaw * Math.PI) / 180),
    q = Math.sin((yaw * Math.PI) / 180),
    back = (rl.rampK?.L ?? 4) + 6,
    dx = +(A.dx ?? 0),
    g = rl.seg[0],
    hd = Math.hypot(g.dx, g.dz),
    ux = g.dx / hd,
    uz = g.dz / hd;
  sim.respawn({ navn: 'rail', x: a.x - q * back + c * dx, s: s0 - c * back - q * dx, v, yaw });
  let smax = -1,
    smin = 1e9,
    first = 0,
    vin = 0,
    slap = 0;
  const ev = run(
    sim,
    10,
    (s) => {
      const r = s.rider,
        k = s.ctrl,
        lat = (r.com.x - a.x) * -uz + (r.com.z - a.z) * ux,
        vlat = r.vcom.x * -uz + r.vcom.z * ux,
        dist = -((r.feet.x - a.x) * ux + (r.feet.z - a.z) * uz);
      return { lean: k.grounded && !k.onRail && dist > 0.8 ? clamp(-(lat * 0.2 + vlat * 0.3), -0.4, 0.4) : 0 };
    },
    {
      each: (s) => {
        const k = s.ctrl;
        if (k.onRail && k.rail?.rail === rl) {
          if (!first) ((first = s.time), (vin = k.speed));
          smin = Math.min(smin, k.rail.s);
          smax = Math.max(smax, k.rail.s);
        } else if (first && !k.grounded) slap += 1 / 60;
      },
      stop: (s, t, e) => e.some((x) => x.type === 'crash') || -s.rider.com.z > s0 + rl.len + 16,
    },
  );
  const cr = ev.find((e) => e.type === 'crash'),
    full = !cr && smax > rl.len - 1.2 && smin < Math.max(3, 0.25 * rl.len);
  n++;
  if (full) ok++;
  const id = rl.o.shape + (rl.tube ? '' : ' kasse');
  (S[id] ??= [0, 0])[0] += full ? 1 : 0;
  S[id][1]++;
  if (!full || A.v)
    console.log(
      `  ${full ? 'ok  ' : 'FEJL'} ${(P.L[l]?.navn ?? 'Jib Park').padEnd(17)}s ${f(s0, 0).padStart(4)} x ${f(a.x, 1).padStart(6)} ${id.padEnd(14)}${f(rl.len, 0)} m, ind ${f(vin * 3.6, 0)} km/t: ${cr ? `STYRT ${cr.why} ved s ${f(-sim.rider.com.z, 0)}` : first ? `glid ${f(smin, 1)}-${f(smax, 1)}` : 'kom aldrig op'}`,
    );
});
console.log(
  `== ${ok}/${n} hele vejen  ${Object.entries(S)
    .map(([k, [a, b]]) => `${k} ${a}/${b}`)
    .join(', ')}`,
);
console.log(`rails hele vejen ${ok}/${n}`);
