// Måler hoppene: længder, højder og faldhøjde (EFH) ved forskellige fartværdier.
import { Terrain, ballistic } from '../../src/core/terrain.js';
import { DEG } from '../../src/core/math.js';
const t = new Terrain();
for (const k of t.kickers) {
  const th = k.P.angle * DEG;
  console.log(
    `\n${k.P.navn}: rampe ${k.L.toFixed(1)} m, kant ${k.lipRel.toFixed(2)} m over bakken, bord ${k.P.gap} m, landing slutter ${k.end.toFixed(0)} m efter start (s=${(k.s0 + k.end).toFixed(0)}), højde ved knæk ${k.land[Math.round(k.P.gap / 0.05)].toFixed(1)} m`,
  );
  // tilløbsfart fra tyngde alene
  for (let v = 8; v <= 24; v += 1) {
    for (const pop of [1.2]) {
      const vx = v * Math.cos(th) - pop * Math.sin(th),
        vy = v * Math.sin(th) + pop * Math.cos(th);
      const b = ballistic(t, { x: k.lip.x, y: k.lip.y + 0.02, z: k.lip.z }, { x: 0, y: vy, z: -vx });
      const d = -(b.z - k.lip.z),
        past = d - k.P.gap;
      if (past > -k.P.gap * 0.35 && d < k.landLen + 12)
        console.log(
          `  v=${v} pop=${pop}: luft ${b.t.toFixed(2)} s, ${d.toFixed(1)} m (${past >= 0 ? '+' : ''}${past.toFixed(1)} fra knæk), fald ${b.efh.toFixed(2)} m`,
        );
    }
  }
}
for (const r of t.rails)
  console.log(
    `rail ${r.o.shape}/${r.o.profile} ${r.len.toFixed(1)} m ved s=${r.o.s}: start ${(r.pts[0].y - t.base(r.pts[0].x, -r.pts[0].z)).toFixed(2)} m, midt ${(r.pts[r.pts.length >> 1].y - t.base(r.pts[r.pts.length >> 1].x, -r.pts[r.pts.length >> 1].z)).toFixed(2)} m`,
  );
// tilløb: punktmasse med glid og luftmodstand fra hvert startpunkt til hver rampe
const run = (x, s, sEnd, v = 0.5) => {
  let ds = 0.05;
  const o = {};
  let tt = 0;
  while (s < sEnd) {
    t.sample(x, -s, o);
    const slope = Math.atan2(o.nz * -1, o.ny);
    const a = 9.81 * Math.sin(slope) - 0.04 * 9.81 * Math.cos(slope) - 0.0042 * v * v;
    const dt = ds / Math.max(v, 0.3);
    v = Math.max(0.3, v + a * dt);
    s += ds * Math.cos(slope);
    tt += dt;
  }
  return [v, tt];
};
const M = t.kickers;
console.log(
  '\ntilløb (fart ved kant):',
  M.map((k) =>
    [14, 88, 190]
      .map((s) =>
        s < k.s0 ? `${k.P.navn} fra ${s}: ${run(k.x0, s, k.s0 + k.L, s === 14 ? 0.5 : 0.5)[0].toFixed(1)}` : '',
      )
      .filter(Boolean)
      .join(', '),
  ).join(' | '),
);
console.log(
  'fart i kæde efter M-landing 13 m/s ->',
  run(12, 80, M[1].s0 + M[1].L, 12.5)[0].toFixed(1),
  ' efter L-landing ->',
  run(12, 185, M[2].s0 + M[2].L, 15)[0].toFixed(1),
);
