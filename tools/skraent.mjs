// Hvor dybt er hvert afsæt skåret ned i sit bord, og hvor bred er skrænten op til bordet?  node tools/skraent.mjs
import { LILLE } from '../src/core/baner.js';
import { Terrain } from '../src/core/terrain.js';
import { sted } from '../src/core/former.js';
const T = new Terrain(LILLE);
for (const k of T.laeber) {
  const r = [];
  for (const d of [-1, 1]) {
    let dyb = 0,
      hvor = 0,
      bred = 0;
    for (let u = 2; u < k.L; u += 1) {
      const i = Math.floor(u / 0.05);
      for (let e = 0.2; e < 12; e += 0.2) {
        const [x, s] = sted(k, u, d * (k.halfW + e));
        const h = T.bund(x, s) - k.Y[i];
        if (T.nabobane(k, x, s) !== null) break;
        if (h > dyb) ((dyb = h), (hvor = u));
        const y = T.ground(x, s) - T.bund(x, s);
        if (y < -0.02) bred = Math.max(bred, e);
      }
    }
    r.push(
      `${d < 0 ? 'venstre' : 'højre'} dybde ${dyb.toFixed(1)} m ved ${hvor.toFixed(0)} m, skrænt ${bred.toFixed(1)} m bred`,
    );
  }
  console.log(k.o.navn.padEnd(7), String(k.o.x).padStart(6), 'længde', k.L.toFixed(0), r.join(' | '));
}
