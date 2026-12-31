// Er den sne, man ser på hoppene, den samme som den, man kører på? Lægger hoppenes net (render/hopform.js) ned på et kort set oppefra og måler afstanden til fysikkens højde.
// Det er terrænet selv, der afgør, hvad man kører på: afsæt, bord og landing er alt det, der ligger mindst `kant` meter inden for formens egne kanter (core/former.js), og hvor fysikkens flade er jævn hele vejen rundt i samme afstand. Så er væggene, trinene mellem to baner og læbens forside ude.
// Hvor nettet dykker ned i bakken, er det bakkens egen sne, man ser. Den regnes med som det øverste af de to. Væggenes afvigelse skrives for sig: dér er meningen, at de er flyttet.
// node tests/sim/hopflade.mjs [bane=bjerg] [px=0.1] [graense=0.015] [kant=0.4] [v=1 (vis hvert hop)]
import { Group, MeshBasicMaterial } from 'three';
import { BANER } from '../../src/core/baner.js';
import { kantH, kantV, murKant } from '../../src/core/former.js';
import { Terrain } from '../../src/core/terrain.js';
import { Hopform } from '../../src/render/hopform.js';
import { f } from './lib.mjs';
const A = Object.fromEntries(process.argv.slice(2).map((q) => q.split('='))),
  px = +(A.px ?? 0.1),
  graense = +(A.graense ?? 0.015),
  K = Math.round(+(A.kant ?? 0.4) / px),
  TRIN = 0.05; // så meget må fysikkens flade knække inden for `kant`, før det er en kant og ikke en bane
/** Hvor langt er (x, s) inden for kanterne af det, man kører på? Minus er udenfor. */
function indenfor(T, F) {
  const paa = (x, s) => [(x - F.x0) * F.n + (s - F.s0) * F.c, (x - F.x0) * F.c - (s - F.s0) * F.n];
  if (F.ramp)
    return (x, s) => {
      const [u, v] = paa(x, s);
      return Math.min(u, F.L - u, F.halfW - Math.abs(v));
    };
  const L = T.laeber
      .filter((k) => k.gr === F.gr)
      .map((k) => {
        const [du, dv] = paa(k.x0, k.s0);
        return { k, du, a: k.a0 + dv, b: k.b0 + dv, u1: du + k.L };
      })
      .sort((p, q) => p.a - q.a),
    side = (h, u) => {
      const q = h ? L[L.length - 1] : L[0];
      if (u > q.u1) return h ? kantH(F, u) : kantV(F, u);
      const m = murKant(q.k, h, Math.max(0, u - q.du));
      return h ? q.b + m : q.a - m;
    };
  return (x, s) => {
    const [u, v] = paa(x, s);
    return Math.min(v - side(0, u), side(1, u) - v);
  };
}
let galt = 0;
for (const navn of A.bane ? [A.bane] : Object.keys(BANER)) {
  const T = new Terrain(BANER[navn]),
    H = new Hopform({ terrain: T, course: new Group(), mRamp: new MeshBasicMaterial(), skygger: {} });
  for (const k of T.kickers) if (!H.har(k)) H.rampe(k);
  const alle = [],
    vaeg = [];
  let bakken = 0; // her er det ikke hoppet, man ser, men bakkens sne, der ligger hen over et afsæt, der er skåret ned i den
  H.L.forEach((o, nr) => {
    const inde = indenfor(T, o.af),
      { min: a, max: b } = o.b,
      w = Math.ceil((b.x - a.x) / px),
      h = Math.ceil((b.z - a.z) / px),
      F = new Float32Array(w * h); // fysikkens flade
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) F[j * w + i] = T.height(a.x + (i + 0.5) * px, a.z + (j + 0.5) * px);
    const koert = (i, j) => {
      if (i < K || j < K || i >= w - K || j >= h - K) return false;
      const y = F[j * w + i];
      for (const [p, q] of [
        [K, 0],
        [0, K],
        [K, K],
        [K, -K],
        [K, K >> 1],
        [K >> 1, K],
        [K, -(K >> 1)],
        [K >> 1, -K],
        [K >> 1, 0],
        [0, K >> 1],
      ])
        for (const e of [1, -1]) {
          // også til den ene side alene: midt på et trin går de to sider lige op
          const a = F[(j + e * q) * w + i + e * p] - y,
            b = F[(j - e * q) * w + i - e * p] - y,
            m = F[(j + e * Math.trunc(q / 2)) * w + i + e * Math.trunc(p / 2)] - y;
          if (Math.abs(a + b) > TRIN || Math.abs(a - 2 * m) > TRIN) return false;
        }
      return true;
    };
    for (const [slags, m] of [
      ['fint', o.naer],
      ['groft', o.fjern],
    ]) {
      const g = m.geometry,
        P = g.attributes.position.array,
        Q = g.attributes.hop.array,
        I = g.index.array,
        Y = new Float32Array(w * h).fill(-1e9);
      for (let t = 0; t < I.length; t += 3) {
        const p = [I[t], I[t + 1], I[t + 2]];
        if (Q[p[0] * 4 + 3] < -50) continue; // en løs klods
        const [ax, az, bx, bz, cx, cz] = p.flatMap((q) => [(P[q * 3] - a.x) / px, (P[q * 3 + 2] - a.z) / px]),
          d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
        if (Math.abs(d) < 1e-6) continue;
        const y0 = P[p[0] * 3 + 1],
          y1 = P[p[1] * 3 + 1] - y0,
          y2 = P[p[2] * 3 + 1] - y0;
        for (
          let j = Math.max(0, Math.ceil(Math.min(az, bz, cz) - 0.5));
          j < Math.min(h, Math.max(az, bz, cz) - 0.5);
          j++
        )
          for (
            let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
            i < Math.min(w, Math.max(ax, bx, cx) - 0.5);
            i++
          ) {
            const X = i + 0.5,
              Z = j + 0.5,
              v = ((X - ax) * (cz - az) - (cx - ax) * (Z - az)) / d,
              u = ((bx - ax) * (Z - az) - (X - ax) * (bz - az)) / d;
            if (v < 0 || u < 0 || u + v > 1) continue;
            const y = y0 + y1 * v + y2 * u;
            if (y > Y[j * w + i]) Y[j * w + i] = y;
          }
      }
      let vaerst = 0,
        hvor = '',
        over = 0;
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const y = Y[j * w + i];
          if (y < -1e8) continue;
          const x = a.x + (i + 0.5) * px,
            z = a.z + (j + 0.5) * px,
            // et af de gamle hop er kun afsættet. Bordet bag det er en del af bakken
            jord = o.af.ramp ? T.visible(x, z, true) : T.base(x, -z) + T.powder(x, z),
            e = Math.max(y, jord) - F[j * w + i];
          if (inde(x, -z) < K * px || !koert(i, j)) {
            vaeg.push(Math.abs(e));
            continue;
          }
          if (jord > y && e > graense) {
            bakken++;
            continue;
          }
          alle.push(Math.abs(e));
          if (Math.abs(e) > graense) over++;
          if (Math.abs(e) > Math.abs(vaerst)) ((vaerst = e), (hvor = `x ${f(x, 2)} s ${f(-z, 2)}`));
        }
      if (over) galt++;
      if (A.v || over)
        console.log(
          `  ${navn} hop ${nr} ${slags}: størst ${f(vaerst * 1000, 1)} mm ved ${hvor}, ${over} punkter over grænsen`,
        );
    }
  });
  alle.sort((p, q) => p - q);
  vaeg.sort((p, q) => p - q);
  const n = alle.length,
    d = (q) => f(alle[Math.min(n - 1, Math.floor(n * q))] * 1000, 1),
    o = alle.length - alle.findIndex((e) => e > graense);
  console.log(
    `== ${navn}: ${H.L.length} hop, ${n} kørte punkter. Halvdelen under ${d(0.5)} mm, 99 % under ${d(0.99)} mm, 99,9 % under ${d(0.999)} mm, størst ${d(1)} mm. Over grænsen: ${alle[n - 1] > graense ? o : 0}. Bakkens egen sne over et afsæt: ${bakken}. Vægge og kanter: ${vaeg.length} punkter, halvdelen under ${f(vaeg[vaeg.length >> 1] * 1000, 0)} mm`,
  );
}
process.exitCode = galt ? 1 : 0;
