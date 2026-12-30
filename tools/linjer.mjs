// Kører hver linje i den store park igennem fra top til bund med et hurtigt overslag: fart på hver kant, svæv, landing og fart på hvert rail.
// node tools/linjer.mjs [linje=0,1,2] [off=0] [v=1 (fart undervejs)] [pop=1] [hjaelp=1] [bane=bjerg]
import { Terrain, ballistic } from '../src/core/terrain.js';
import { BANER } from '../src/core/baner.js';
const A = Object.fromEntries(process.argv.slice(2).map((q) => q.split('='))),
  t = new Terrain(BANER[A.bane ?? 'bjerg']),
  L = t.linjer,
  G = 9.81,
  f = (x, d = 1) => x.toFixed(d),
  pop = +(A.pop ?? 1),
  hj = +(A.hjaelp ?? 1);
const nr = A.linje ? A.linje.split(',').map(Number) : L.L.map((_, i) => i);
for (const l of nr) {
  const X = (s) => L.midte(l, s) + +(A.off ?? 0),
    H = (s) => t.height(X(s), -s),
    glid = L.L[l].glid;
  let s = 3,
    v = 5.56,
    T = 0,
    fald = H(3);
  const ud = [];
  let naeste = 0,
    sidste = 0;
  while (s < t.len - 100 && T < 200) {
    const ds = 0.1,
      m = (H(s + 0.05) - H(s - 0.05)) / 0.1,
      m2 = (H(s + 0.35) - H(s + 0.15)) / 0.2,
      c = 1 / Math.hypot(1, m),
      kap = ((m2 - m) / 0.25) * c ** 3,
      N = G * c + v * v * kap,
      K = t.sample(X(s), -s, {});
    if (N < 0 || m2 - m < -0.5) {
      const th = Math.atan(m),
        k = K.ramp ? K.k : null,
        p = k ? pop : 0,
        vx = v * Math.cos(th) - p * Math.sin(th),
        vy = v * Math.sin(th) + p * Math.cos(th),
        b = ballistic(t, { x: X(s), y: H(s) + 0.03, z: -s }, { x: 0, y: vy, z: -vx }, 0.0042, 1 / 120, 6),
        d = -b.z - s;
      if (k?.rail) {
        // op på railet: han kører hen over det i stedet for at flyve
        const r = k.rail;
        ud.push(
          `  rail  s ${f(s, 0).padStart(4)}  ${f(v * 3.6, 0)} km/t  ${r.o.shape} ${f(r.len, 0)} m, siden sidst ${f(T - sidste)} s`,
        );
        const v2 = v * v + 2 * G * (r.pts[0].y - r.pts.at(-1).y) - 2 * (0.03 * G + 0.0042 * v * v) * r.len;
        T += r.len / v;
        s = r.smax + 1.5;
        v = Math.sqrt(Math.max(9, v2));
        sidste = T;
        continue;
      }
      if (b.t > 0.35) {
        ud.push(
          `  ${k ? (k.P?.navn ?? '?') : 'knæk'}`.padEnd(8) +
            `s ${f(s, 0).padStart(4)}  ${f(v * 3.6, 0)} km/t` +
            (k?.P
              ? ` (skal have ${f(k.vKant * 3.6, 0)})  bord ${f(k.P.gap, 1)} m, radius ${f((k.Lk - k.P.straight) / ((k.P.angle * Math.PI) / 180 + 0.1), 0)}, kant ${f(k.lipY - t.base(k.o.x, k.o.s))} m`
              : '') +
            `  luft ${f(b.t, 2)} s, ${f(d, 0)} m${k?.P ? ` (${f(d - k.P.gap)} efter knæk)` : ''}, fald ${f(b.efh, 2)} m, siden sidst ${f(T - sidste)} s`,
        );
        sidste = T + b.t;
      }
      T += b.t;
      s = -b.z + 0.01;
      v = Math.sqrt(Math.max(1, b.vx ** 2 + b.vy ** 2 + b.vz ** 2 - b.vn ** 2));
      continue;
    }
    // farthjælpen: mindre modstand, når han er for langsom til det næste hop
    let hjaelp = 0;
    if (hj)
      for (const k of t.kickers) {
        const D = k.L - (s - k.s0);
        if (Math.abs(X(k.o.s) - k.o.x) > k.halfW || D < 0.5 || D > 90) continue;
        const skal = Math.sqrt(Math.max(0, k.vKant ** 2 + 2 * G * (k.lip.y - H(s)) + 1.8 * D)) - v;
        hjaelp = Math.min(1, Math.max(0, (skal + 1) / 1.5));
        break;
      }
    const a = -G * m * c - (1 - hjaelp * hj) * (0.065 * glid * N + 0.0045 * v * v);
    v = Math.sqrt(Math.max(0.05, v * v + (2 * a * ds) / c));
    T += ds / c / Math.max(0.3, v);
    s += ds;
    if (v < 0.5 && s > 40) {
      ud.push(`  STÅR STILLE ved s ${f(s, 0)}`);
      break;
    }
    if (s >= naeste) {
      if (A.v)
        ud.push(
          `        s ${String(naeste).padStart(4)}  ${f(v * 3.6, 0)} km/t  hældning ${f((-Math.atan(m) * 180) / Math.PI, 0)}°  tryk ${f(N / G, 1)} g`,
        );
      naeste += 20;
    }
  }
  console.log(`\n== ${L.L[l].navn}: ${f(T, 0)} s, ${f(fald - H(Math.min(s, t.len)), 0)} m fald\n${ud.join('\n')}`);
}
// ligger linjerne for langt over hinanden?
let vaerst = [0];
for (let s = 0; s < t.len; s += 2)
  for (let k = 0; k < L.L.length - 1; k++) {
    const a = t.base(L.midte(k, s) + L.bredde(k, s), s),
      b = t.base(L.midte(k + 1, s) - L.bredde(k + 1, s), s),
      g = L.midte(k + 1, s) - L.bredde(k + 1, s) - L.midte(k, s) - L.bredde(k, s),
      st = Math.abs(a - b) / Math.max(8, g);
    if (st > vaerst[0]) vaerst = [st, s, k, a - b, g];
  }
console.log(
  `\nstejlest mellem to linjer: ${f((Math.atan(vaerst[0] * 1.5) * 180) / Math.PI, 0)}° ved s ${vaerst[1]} mellem ${L.L[vaerst[2]].navn} og ${L.L[vaerst[2] + 1].navn} (${f(vaerst[3])} m over ${f(vaerst[4])} m)`,
);
console.log(
  `${t.rails.length} rails, ${t.kickers.length} afsæt, ${t.map.objects.length} ting, ${t.trees.length} træer`,
);
