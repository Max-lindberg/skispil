// Hvor højt skal bordet være, for at et afsæt får en bestemt radius? Regner h ud til baner.js.
// node tools/hoejde.mjs '[[0,4],...]' '[{"navn":"XL","s":238,"kn":255,"deck":5,"vinkel":28,"over":2.2,"R":52,"land":36}]'
import { Terrain } from '../src/core/terrain.js';
const D = Math.PI / 180;
const t = new Terrain({
    format: 'skispil-bane',
    name: 'x',
    glat: 90,
    pisteHalf: 44,
    profile: JSON.parse(process.argv[2]),
    spawns: [],
    objects: [],
  }),
  P = (s) => t.base(0, s);
for (const q of JSON.parse(process.argv[3])) {
  const th = q.vinkel * D,
    lige = q.lige ?? 2.4,
    a0 = (L) => Math.atan((P(q.s - L + 0.4) - P(q.s - L - 0.4)) / 0.8),
    R = (L) => (L - lige) / (th - a0(L));
  let L = 6;
  while (R(L) < q.R && L < 80) L += 0.1;
  const E1 = 0.42,
    E2 = 0.14,
    ar = 1 - E1 / 2 - E2 / 2,
    del = (t) => {
      const w = 1 - t;
      return Math.min(
        1,
        Math.max(0, (t < E1 ? (t * t) / (2 * E1) : t < 1 - E2 ? t - E1 / 2 : ar - (w * w) / (2 * E2)) / ar),
      );
    };
  let y = P(q.s - L);
  const n = Math.ceil(L / 0.05),
    Lt = L - lige,
    a = a0(L);
  for (let i = 1; i <= n; i++) {
    const u = ((i - 0.5) * L) / n;
    y += (Math.tan(u >= Lt ? th : a + (th - a) * del(u / Lt)) * L) / n;
  }
  const h = y - q.over - Math.tan(q.deck * D) * (q.kn - q.s) - P(q.kn);
  let u = 0;
  while (h + P(q.kn) - Math.tan(q.land * D) * u > P(q.kn + u) && u < 150) u += 0.5;
  console.log(
    `${q.navn}: begynder s ${(q.s - L).toFixed(0)}, L ${L.toFixed(1)}, kanten rejser sig ${(y - P(q.s - L)).toFixed(1)} m, h = ${h.toFixed(1)}, landingen når bakken ved s ${(q.kn + u).toFixed(0)} (${u.toFixed(0)} m efter knækket)`,
  );
}
