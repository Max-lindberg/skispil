import { BufferAttribute, BufferGeometry } from 'three';
import { clamp, lerp, smooth } from '../core/math.js';

/**
 * Træernes form. Et fjeldskov er ikke én slags træ: slanke og brede graner, gamle med bar stamme og tørre grene, to toppe, cembrafyr, lærk uden nåle,
 * døde stammer, små graner, der er sneet halvt inde, krat og stubbe. Alle er bygget af de samme otte tegninger af kviste (`kvistark`) og af puder af sne oven på grenene.
 *
 * Sneen har en rækkefølge i stedet for at være der eller ikke være der: G i arket er 1 dér, hvor den lægger sig først og falder af sidst.
 * Så kan hvert træ og hver side af det bære sin egen mængde (skov.js), og sneen ligger i klumper med mørke nåle imellem i stedet for at gøre det hele gråt.
 */
export function mulberry(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Felterne i arket (4 x 2). To slags granris, hængende kviste, cembra, bare kviste, topskud og bark. */
const RIS = 0,
  HAENG = 1,
  TYNDT = 2,
  CEMBRA = 3,
  BAR = 4,
  SKUD = 5,
  BARK = 7;
const NUL = [0, 0, 0];
const felt = (c, u, v) => [((c % 4) + clamp(u, 0.004, 0.996)) / 4, ((c >> 2) + clamp(v, 0.004, 0.996)) / 2];

/** Arket med kviste som flade trekanter. R = tone, G = hvor tidligt sneen lægger sig, B = bark. */
export function kvistark() {
  const rng = mulberry(31);
  let P = new Float32Array(1 << 20),
    C = new Float32Array(1 << 20),
    n = 0,
    c = 0; // feltet, der tegnes i
  const plads = () => {
      if (n + 9 < P.length) return;
      const p = new Float32Array(P.length * 2),
        q = new Float32Array(P.length * 2);
      p.set(P);
      q.set(C);
      P = p;
      C = q;
    },
    tri = (ax, ay, bx, by, cx, cy, r, g, b) => {
      plads();
      for (const [x, y] of [
        [ax, ay],
        [bx, by],
        [cx, cy],
      ]) {
        const [u, v] = felt(c, x, y + 0.5);
        P[n] = u * 2 - 1;
        P[n + 1] = v * 2 - 1;
        C[n] = r;
        C[n + 1] = g;
        C[n + 2] = b;
        n += 3;
      }
    },
    streg = (x, y, v, l, w, r, g, b) => {
      const k = Math.cos(v),
        s = Math.sin(v);
      tri(x - s * w, y + k * w, x + s * w, y - k * w, x + k * l, y + s * l, r, g, b);
    },
    /** En kvist med nåle til begge sider. l = længde, k = nålenes længde */
    naale = (x, y, v, l, tone, k = 0.026, taet = 0.0046) => {
      streg(x, y, v, l, 0.0034, 0.3, 0, 0.8);
      for (let q = 0; q < l; q += taet) {
        const px = x + Math.cos(v) * q,
          py = y + Math.sin(v) * q,
          e = k * (0.7 + rng() * 0.55) * (1 - 0.4 * (q / l) ** 2);
        for (const d of [-1, 1])
          streg(
            px,
            py,
            v + d * (0.5 + rng() * 0.5),
            e,
            0.0023,
            clamp(tone + (rng() - 0.5) * 0.45 + 0.25 * (q / l), 0, 1),
            0,
            0,
          );
      }
    },
    /** En klump sne med bulet kant. f = hvor tidligt den kommer, v = kvistens retning, og lang = så meget længere end bred */
    klump = (x, y, r, f, v = 0, lang = 1.3, bark = 0) => {
      const m = 9,
        a0 = rng() * 6,
        k = Math.cos(v),
        s = Math.sin(v),
        K = Array.from({ length: m }, (_, i) => {
          const a = a0 + (i / m) * 6.2832,
            q = r * (0.7 + rng() * 0.55),
            u = Math.cos(a) * q * lang,
            w = Math.sin(a) * q;
          return [x + k * u - s * w, y + s * u + k * w];
        });
      for (let i = 0; i < m; i++) {
        const [a, b] = [K[i], K[(i + 1) % m]];
        tri(x, y, a[0], a[1], b[0], b[1], bark ? rng() * 0.6 : 0.8 + rng() * 0.2, f, bark);
      }
    };

  // ---- granris set oppefra: en vifte af kviste med luft imellem, så kanten er flosset og ikke en plade. Det tynde er fra et gammelt træ
  for (const [f, antal, huller, smal] of [
    [RIS, 12, 0.06, 1],
    [TYNDT, 9, 0.24, 0.85],
  ]) {
    c = f;
    const G = [],
      bred = (u) => (0.46 * (1 - u) ** 0.66 * smooth(-0.1, 0.2, u) + 0.03) * smal;
    naale(0, 0, 0, 0.97, 0.4, 0.024);
    for (let i = 0; i < antal; i++)
      for (const d of [-1, 1]) {
        if (rng() < huller) continue;
        const u = 0.02 + ((i + rng() * 0.5) / antal) * 0.93,
          v = d * (0.66 + rng() * 0.3),
          l = Math.min(bred(u) / Math.sin(Math.abs(v)), 1.02 - u) * (0.6 + rng() * 0.5),
          tone = 0.1 + rng() * 0.5;
        for (let j = 1; j < 5; j++) {
          const q = (j / 5) * l;
          for (const e of [-1, 1])
            if (rng() < 0.62)
              naale(
                u + Math.cos(v) * q,
                Math.sin(v) * q,
                v + e * (0.5 + rng() * 0.3),
                (l - q) * 0.3 + 0.018,
                tone,
                0.019,
              );
        }
        naale(u, 0, v, l, tone + 0.12, 0.022);
        G.push([u, v, l]);
      }
    // sneen: fnug og klatter ude på kvistene. De store puder er former for sig (se `klat`)
    const M = [];
    for (const [u, v, l] of G)
      for (let q = 0.03; q < l * 0.95; q += 0.026)
        if (rng() < 0.66)
          M.push([
            u + Math.cos(v) * q,
            Math.sin(v) * q,
            0.006 + rng() * 0.011,
            0.16 + 0.7 * rng() * (1 - (0.5 * q) / l),
            v,
            2.6,
          ]);
    for (let q = 0.02; q < 0.93; q += 0.02)
      if (rng() < 0.8) M.push([q, (rng() - 0.5) * 0.03, 0.01 + rng() * 0.018, 0.4 + rng() * 0.5, 0, 2.2]);
    M.sort((a, b) => a[3] - b[3]);
    for (const m of M) klump(...m);
    for (const [u, v, l] of G)
      if (rng() < 0.5) naale(u + Math.cos(v) * l * 0.5, Math.sin(v) * l * 0.5, v + (rng() - 0.5), l * 0.4, 0.5, 0.02);
  }

  // ---- granris fra siden: kviste, der hænger som et forhæng. Sneen ligger kun øverst
  c = HAENG;
  const ryg = (u) => 0.36 - u * u * 0.12;
  for (let i = 0; i < 44; i++) {
    const u = 0.02 + (i / 44) * 0.94,
      l = (0.7 * (1 - u) ** 0.6 * smooth(-0.1, 0.3, u) + 0.05) * (0.4 + rng() * 0.75),
      v = -1.52 + (rng() - 0.35) * 0.5;
    naale(u, ryg(u), v, l, 0.12 + rng() * 0.42);
    for (let j = 1; j < 4; j++)
      naale(
        u + Math.cos(v) * l * j * 0.25,
        ryg(u) + Math.sin(v) * l * j * 0.25,
        v + (rng() < 0.5 ? 0.6 : -0.6),
        l * 0.22,
        0.15 + rng() * 0.4,
      );
    if (rng() < 0.4) klump(u + 0.01, ryg(u) - l * rng() * 0.5, 0.014 + rng() * 0.014, 0.18 + rng() * 0.22);
  }
  for (let u = 0; u < 0.95; u += 0.05) naale(u, ryg(u), -0.24 * u, 0.06, 0.5);
  for (let u = 0.02; u < 0.95; u += 0.02) klump(u, ryg(u) + 0.012, 0.02 + rng() * 0.024, 0.42 + rng() * 0.45, 0, 1.7);

  // ---- cembra: buskede duske for enden af kvistene, lange nåle
  c = CEMBRA;
  const dusk = (x, y, v, r) => {
    const tone = 0.05 + rng() * 0.45;
    for (let i = 0; i < 40; i++)
      streg(
        x,
        y,
        v + (rng() - 0.5) * 3.7,
        r * (0.6 + rng() * 0.5),
        0.0032,
        clamp(tone + (rng() - 0.5) * 0.4, 0, 1),
        0,
        0,
      );
  };
  streg(0, 0, 0, 0.96, 0.011, 0.35, 0, 1);
  for (let i = 0; i < 26; i++) {
    const d = i % 2 ? 1 : -1,
      u = 0.05 + (i / 26) * 0.8 + rng() * 0.03,
      v = d * (0.5 + rng() * 0.6),
      l = 0.12 + 0.24 * rng() * (1 - u * 0.5),
      x = u + Math.cos(v) * l,
      y = Math.sin(v) * l;
    streg(u, 0, v, l, 0.006, 0.35, 0, 1);
    dusk(x, y, v, 0.07);
    dusk(lerp(u, x, 0.55), y * 0.55, v, 0.055);
  }
  dusk(0.92, 0, 0, 0.075);
  for (let i = 0; i < 46; i++) {
    const u = 0.1 + rng() * 0.78,
      y = (rng() - 0.5) * 0.52 * (1 - u * 0.5);
    klump(u, y, 0.012 + rng() * 0.02, 0.2 + rng() * 0.62, y * 2, 1.8);
  }

  // ---- bare kviste: lærk om vinteren og døde grene. Små knopper sidder hele vejen
  c = BAR;
  const kvist = (x, y, v, l, w, dyb) => {
    const m = 5;
    for (let i = 0; i < m; i++) {
      const e = l / m;
      streg(x, y, v, e * 1.25, w * (1 - i / (m + 1)), 0.3 + rng() * 0.4, dyb < 2 ? 0.55 * rng() : 0, 1);
      if (dyb < 3)
        for (const d of [-1, 1])
          if (rng() < 0.82)
            kvist(
              x,
              y,
              v + d * (0.6 + rng() * 0.5),
              l * (0.5 - i * 0.06) * (0.5 + rng() * 0.6),
              Math.max(w * 0.58, 0.0019),
              dyb + 1,
            );
      if (dyb) klump(x, y, 0.0026, 0, 0, 1.3, 1);
      x += Math.cos(v) * e;
      y += Math.sin(v) * e;
      v += (rng() - 0.5) * 0.34;
    }
  };
  kvist(0, 0, 0, 0.95, 0.009, 0);
  for (let u = 0.03; u < 0.7; u += 0.03)
    if (rng() < 0.7) klump(u, 0.004, 0.012 + rng() * 0.01, 0.35 + rng() * 0.5, 0, 2);

  // ---- topskud: det, der tegner spidsen mod himlen
  c = SKUD;
  naale(0, 0, 0, 0.98, 0.5, 0.03);
  for (let i = 0; i < 9; i++)
    for (const d of [-1, 1]) {
      const u = (i / 9) * 0.86 + rng() * 0.03,
        l = (0.3 * (1 - u) ** 0.8 + 0.03) * (0.7 + rng() * 0.5);
      naale(u, 0, d * (0.75 + rng() * 0.3), l, 0.3 + rng() * 0.4, 0.028);
      if (rng() < 0.6) klump(u + l * 0.4, d * l * 0.42, 0.016 + rng() * 0.022, 0.3 + rng() * 0.5);
    }
  for (let u = 0.05; u < 0.9; u += 0.07) klump(u, (rng() - 0.5) * 0.02, 0.014 + rng() * 0.02, 0.4 + rng() * 0.5);

  // ---- bark: skæl og revner på langs, lav og fygesne
  c = BARK;
  tri(0, -0.5, 1, -0.5, 1, 0.5, 0.35, 0, 1);
  tri(0, -0.5, 1, 0.5, 0, 0.5, 0.35, 0, 1);
  for (let i = 0; i < 900; i++) {
    const x = rng(),
      y = rng() - 0.5,
      h = 0.012 + rng() * 0.05,
      w = 0.004 + rng() * 0.012,
      t = rng() ** 1.6;
    tri(x - w, y, x + w, y + h * 0.2, x, y + h, t, 0, 1);
    tri(x - w, y, x + w, y + h * 0.2, x, y - h, t * 0.8, 0, 1);
  }
  for (let i = 0; i < 90; i++) klump(rng(), rng() - 0.5, 0.012 + rng() * 0.04, 0.12 + rng() * 0.5, 1.57, 1.7);

  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(P.slice(0, n), 3));
  g.setAttribute('c', new BufferAttribute(C.slice(0, n), 3));
  return g;
}

/**
 * Arterne. b = grenenes længde nederst i forhold til højden, kr = kranse, n = grene i hver, fra = hvor de levende grene begynder, pot = kronens form,
 * ned/op = grenenes retning nederst og øverst, uj = hvor ujævn kronen er, toer = tørre grene på stammen, st = stammens radius forneden.
 * De første otte har også et billede til afstand (skov.js). Krat og stubbe ses kun tæt på.
 */
export const ARTER = [
  { b: 0.128, kr: 27, n: 6, fra: 0.05, pot: 0.66, ned: -0.66, op: 0.9, uj: 0.3, toer: 3, st: 0.0135 },
  { b: 0.2, kr: 25, n: 7, fra: 0.025, pot: 0.84, ned: -0.36, op: 0.85, uj: 0.28, toer: 0, st: 0.0155 },
  { b: 0.165, kr: 19, n: 6, fra: 0.29, pot: 0.6, ned: -0.52, op: 0.75, uj: 0.55, toer: 26, st: 0.0165, tynd: 0.6 },
  { b: 0.165, kr: 22, n: 6, fra: 0.09, pot: 0.72, ned: -0.5, op: 0.85, uj: 0.4, toer: 8, st: 0.016, to: 1 },
  { b: 0.2, kr: 17, n: 7, fra: 0.13, ned: -0.1, op: 0.9, uj: 0.42, toer: 7, st: 0.021, cembra: 1 },
  { b: 0.23, kr: 26, n: 4, fra: 0.16, pot: 0.8, ned: -0.12, op: 0.7, uj: 0.6, toer: 6, st: 0.0165, bar: 1 },
  { b: 0.09, kr: 13, n: 3, fra: 0.18, pot: 0.35, ned: -0.35, op: 0.3, uj: 0.9, toer: 8, st: 0.0165, bar: 1, doed: 1 },
  { b: 0.215, kr: 14, n: 6, fra: 0.02, pot: 0.92, ned: -0.55, op: 0.8, uj: 0.24, toer: 0, st: 0.014, tyk: 1.45 },
  { krat: 1 },
  { stub: 1 },
];
export const FJERNE = 8; // så mange af arterne har et billede

const SNEDAEKT = felt(BARK, 0.5, 0.5); // sneformerne har ingen huller, så de peger på et tæt sted i arket
/**
 * Et træ med højden 1. a = [hvor meget himmel der når ind, hvor løst det sidder, last]. last er -1 på nåle og bark og ellers den last, hvor klatten kommer frem.
 * pu = så langt ligger punktet fra klattens midte. `skygge` er det samme træ uden sne og forhæng: det er nok til at kaste skygge.
 */
export function traeGeometri(nr, lille = false) {
  const S = ARTER[nr],
    rng = mulberry(nr * 97 + 5),
    P = [],
    N = [],
    U = [],
    A = [],
    O = [],
    I = [],
    K = [], // trekanter, der også kaster skygge
    fase = [rng() * 6, rng() * 6, rng() * 6],
    v3 = (x, y, z, nx, ny, nz, [u, v], ao, los = 0, f = -1, pu = NUL) => {
      const l = Math.hypot(nx, ny, nz) || 1;
      P.push(x, y, z);
      N.push(nx / l, ny / l, nz / l);
      U.push(u, v);
      A.push(ao, los, f);
      O.push(...pu);
      return P.length / 3 - 1;
    },
    flade = (k, b, bred, raekker, skygge) => {
      for (let j = 0; j < raekker; j++)
        for (let v = 0; v < bred; v++) {
          const q = k + j * b + v,
            T = [q, q + b, q + 1, q + 1, q + b, q + b + 1];
          I.push(...T);
          if (skygge) K.push(...T);
        }
    },
    // stammens midte bugter sig lidt
    bugt = S.doed || S.cembra ? 0.02 : 0.009,
    akse = (t) => [Math.sin(t * 5 + fase[0]) * bugt * t, Math.sin(t * 4 + fase[1]) * bugt * t];

  const stamme = (t0, t1, r0, r1, ax, bz = 8) => {
      const m = 7,
        n = bz,
        k = P.length / 3;
      for (let i = 0; i <= n; i++) {
        const t = lerp(t0, t1, i / n),
          r = lerp(r0, r1, (i / n) ** 0.85) + (t < 0.05 ? (0.05 - t) * 0.16 : 0), // foden breder sig
          [x, z] = ax(t);
        for (let j = 0; j <= m; j++) {
          const a = (j / m) * 6.2832;
          v3(
            x + Math.sin(a) * r,
            t,
            z + Math.cos(a) * r,
            Math.sin(a),
            0.1,
            Math.cos(a),
            felt(BARK, j / m, (t * 5) % 1 < 0.001 ? 0 : Math.abs(((t * 5) % 2) - 1)),
            S.bar || t < S.fra ? 0.8 : 0.42,
          );
        }
      }
      flade(k, m + 1, m, n, true);
    },
    /**
     * En klat sne, der har lagt sig over grenen som en aflang pude. d = grenens retning, r = halv længde.
     * Forskydningen fra midten gemmes for sig (`pu`), så klatten kan vokse og forsvinde med træets last (skov.js). f = hvor meget last der skal til.
     */
    klat = (m, d, r, f, lys) => {
      const k = P.length / 3,
        n = lille ? 5 : 6,
        s = Math.hypot(d[0], d[2]) || 1,
        x = [d[2] / s, 0, -d[0] / s],
        y = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]].map((q) => q * -1),
        op = y[1] < 0 ? -1 : 1, // hatten vender altid opad
        a0 = rng() * 6,
        bul = [rng() * 6, rng() * 6];
      for (const [q, h] of [
        [0.96, -0.12],
        [1, 0.1],
        [0.68, 0.37],
        [0, 0.45],
      ])
        for (let j = 0; j < (q ? n : 1); j++) {
          const a = a0 + (j / n) * 6.2832,
            b = 1 + 0.2 * Math.sin(a * 2 + bul[0]) + 0.17 * Math.sin(a * 3 + bul[1]),
            u = Math.cos(a) * q * b * 1.5,
            v = Math.sin(a) * q * b * 0.8,
            hb = h * (1 + 0.35 * Math.sin(a + bul[1])), // den ene ende er tungere, ellers ligner det vattotter
            o = [0, 1, 2].map((i) => (d[i] * u + x[i] * v + y[i] * op * hb) * r);
          o[1] -= Math.abs(v) * r * 0.2;
          v3(
            m[0] + o[0],
            m[1] + o[1],
            m[2] + o[2],
            o[0] / r,
            o[1] / r + 0.42,
            o[2] / r,
            SNEDAEKT,
            lys * lerp(0.62, 1, clamp(h + 0.4, 0, 1)),
            0.6,
            f,
            o,
          );
        }
      for (let r0 = 0; r0 < 2; r0++)
        for (let j = 0; j < n; j++) {
          const a = k + r0 * n + j,
            b = k + r0 * n + ((j + 1) % n);
          I.push(a, b, a + n, b, b + n, a + n);
        }
      for (let j = 0; j < n; j++) I.push(k + 2 * n + j, k + 2 * n + ((j + 1) % n), k + 3 * n);
    },
    /** En gren: ris set oppefra med to sidegrene, et forhæng af kviste under den og klatter af sne ovenpå. */
    gren = (
      o,
      az,
      l,
      op,
      { celle, bred = 0.5, haeng = 0, opad = 0, dyb = 1, sne = 0, forhaeng = 0, kryds = 0, side = 0 },
    ) => {
      const R = (q) => q * l * Math.cos(op) + 0.003,
        Y = (q) => q * l * Math.sin(op) - haeng * q * q + opad * q * q * q,
        lys = (q, v = 0) => clamp(0.12 + 0.88 * q ** 0.9 + Math.abs(v) * 0.12, 0, 1) * dyb,
        s = Math.sin(az),
        c = Math.cos(az),
        // et ris, der begynder ude på grenen ved q0 og drejer dv ud til siden
        ris = (q0, dv, ll, n, skygge) => {
          const sv = Math.sin(az + dv),
            cv = Math.cos(az + dv),
            w = ll * bred,
            k = P.length / 3,
            fald = (Y(Math.min(1, q0 + 0.5)) - Y(q0)) / 0.5 / l;
          for (let j = 0; j <= n; j++) {
            const q = j / n,
              qq = q0 + (q * ll) / l,
              r = dv ? q * ll : R(q),
              y = dv ? Y(q0) + q * ll * fald - q * q * ll * 0.12 : Y(q),
              x0 = o[0] + (dv ? s * R(q0) : 0),
              z0 = o[2] + (dv ? c * R(q0) : 0);
            for (const v of [-1, 0, 1])
              v3(
                x0 + sv * r + cv * v * w,
                o[1] + y - Math.abs(v) * w * 0.38,
                z0 + cv * r - sv * v * w,
                sv * (0.4 + 0.5 * q) + cv * v * 0.55,
                0.75,
                cv * (0.4 + 0.5 * q) - sv * v * 0.55,
                felt(celle, q, 0.5 + v * 0.5),
                lys(Math.min(1, qq), v),
                q,
              );
          }
          flade(k, 3, 2, n, skygge);
        };
      ris(0, 0, l, lille ? 3 : 4, true);
      if (side && !lille)
        for (const d of [-1, 1])
          if (rng() < side) ris(0.22 + rng() * 0.3, d * (0.55 + rng() * 0.35), l * (0.48 + rng() * 0.2), 2, false);
      if (forhaeng) {
        const k1 = P.length / 3,
          hh = l * forhaeng,
          d = rng() < 0.5 ? 1 : -1;
        for (let j = 0; j <= 3; j++) {
          const q = j / 3;
          for (const v of [0, 1])
            v3(
              o[0] + s * R(q) + c * d * v * hh * 0.14,
              o[1] + Y(q) + hh * 0.13 - v * hh,
              o[2] + c * R(q) - s * d * v * hh * 0.14,
              s * 0.9 + c * d * 0.45,
              0.22,
              c * 0.9 - s * d * 0.45,
              felt(HAENG, q, 1 - v),
              clamp(0.1 + 0.72 * q, 0, 1) * dyb * (1 - v * 0.35),
              q,
            );
        }
        for (let j = 0; j < 3; j++) {
          const q = k1 + j * 2;
          I.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
        }
      }
      if (kryds) {
        // bare kviste ses fra alle sider: en flade til, på højkant
        const k1 = P.length / 3;
        for (let j = 0; j <= 2; j++) {
          const q = j / 2;
          for (const v of [-1, 1])
            v3(
              o[0] + s * R(q),
              o[1] + Y(q) + v * l * bred * 0.8,
              o[2] + c * R(q),
              s * 0.7 + c * 0.4,
              0.5,
              c * 0.7 - s * 0.4,
              felt(celle, q, 0.5 + v * 0.5),
              lys(q),
              q,
            );
        }
        flade(k1, 2, 1, 2, true);
      }
      // de største klatter ligger yderst, hvor risene er brede nok til at bære dem
      for (let q = 0.84; sne > 0 && q > 0.12; q -= 0.2 + rng() * 0.17) {
        if (rng() < 0.2) continue;
        const e = 0.04,
          d = [s * (R(q) - R(q - e)), Y(q) - Y(q - e), c * (R(q) - R(q - e))],
          m = Math.hypot(...d),
          r = l * sne * (0.55 + rng() ** 1.5 * 0.85),
          dv = (rng() - 0.5) * l * bred * 0.7 * (1 - q);
        klat(
          [o[0] + s * R(q) + c * dv, o[1] + Y(q) + r * 0.1, o[2] + c * R(q) - s * dv],
          d.map((x) => x / m),
          r,
          0.08 + rng() * 0.6,
          lerp(lys(q), 1, 0.4),
        );
      }
    },
    /** Topskuddet: to flader på kryds. */
    skud = (o, h, bred, dx = 0, dz = 0) => {
      for (const a of [0.4, 1.97]) {
        const k = P.length / 3;
        for (const q of [0, 1])
          for (const v of [-1, 1])
            v3(
              o[0] + Math.sin(a) * v * bred + dx * q,
              o[1] + q * h,
              o[2] + Math.cos(a) * v * bred + dz * q,
              Math.cos(a) * 0.5 + dx,
              0.75,
              -Math.sin(a) * 0.5 + dz,
              felt(SKUD, q, 0.5 + v * 0.5),
              1,
              0.4,
            );
        I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
        K.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    },
    /** En kuppel af sne oven på en stub eller et brud. */
    kappe = (o, r, h) => {
      const k = P.length / 3,
        m = 8;
      for (const [q, y] of [
        [1.12, -0.35],
        [1.05, 0.35],
        [0.62, 0.86],
        [0.02, 1],
      ])
        for (let j = 0; j <= m; j++) {
          const a = (j / m) * 6.2832,
            e = q * r * (1 + 0.14 * Math.sin(a * 2 + fase[2]));
          v3(
            o[0] + Math.sin(a) * e,
            o[1] + y * h,
            o[2] + Math.cos(a) * e,
            Math.sin(a) * q,
            0.3 + y,
            Math.cos(a) * q,
            SNEDAEKT,
            1,
            0,
            0,
          );
        }
      flade(k, m + 1, m, 3, true);
    };

  if (S.krat) {
    // el og pil, der stikker op gennem sneen, og en lav dværgfyr imellem dem
    for (let i = 0; i < 30; i++) {
      const az = rng() * 6.2832,
        r = rng() ** 0.7 * 0.42,
        fyr = i % 6 === 0;
      gren(
        [Math.sin(az) * r, -0.1, Math.cos(az) * r],
        az + (rng() - 0.5) * 1.6,
        fyr ? 0.5 : 0.45 + rng() * 0.65,
        fyr ? 0.5 : 0.8 + rng() * 0.6,
        {
          celle: fyr ? CEMBRA : BAR,
          bred: fyr ? 0.42 : 0.26,
          haeng: 0.04,
          opad: 0.1,
          sne: fyr ? 0.17 : 0,
          kryds: fyr ? 0 : 1,
          dyb: 0.85,
        },
      );
    }
  } else if (S.stub) {
    stamme(-0.4, 0.62, 0.42, 0.36, () => [0, 0], 2);
    kappe([0, 0.62, 0], 0.4, 0.42);
    for (let i = 0; i < 3; i++)
      gren([0, 0.3 + rng() * 0.3, 0], rng() * 6, 0.9, 0.5, { celle: BAR, bred: 0.3, kryds: 1 });
  } else {
    // stammerne: én, eller to toppe på samme fod. Et knækket træ ender stumpt
    const brudt = S.doed ? 0.9 : 1,
      deler = 0.64,
      T = S.to
        ? [
            [0, deler, akse, S.fra],
            [deler - 0.03, 1, (t) => [akse(t)[0] + smooth(deler - 0.05, 0.86, t) * 0.036, akse(t)[1]], deler],
            [
              deler - 0.03,
              0.9,
              (t) => [akse(t)[0] - smooth(deler - 0.05, 0.8, t) * 0.046, akse(t)[1] + smooth(deler, 0.8, t) * 0.02],
              deler,
            ],
          ]
        : [[0, brudt, akse, S.fra]];
    stamme(
      -0.05,
      S.to ? deler + 0.02 : brudt * 0.985,
      S.st,
      S.to ? S.st * 0.5 : S.doed ? 0.006 : 0.0022,
      akse,
      S.bar || S.fra > 0.2 ? 12 : 7,
    );
    if (S.to) for (const [a, b, ax] of T.slice(1)) stamme(a, b - 0.02, S.st * 0.42, 0.002, ax, 5);
    // hvor lang er grenen i denne højde og retning? To toppe deler bredden imellem sig
    const kr0 = lille ? Math.ceil(S.kr * 0.78) : S.kr,
      krone = (t) =>
        S.cembra
          ? Math.sqrt(Math.max(0, 1 - ((t - 0.44) / 0.575) ** 2)) * lerp(1, 0.86, t)
          : (1 - t) ** S.pot * smooth(S.fra - 0.12, S.fra + 0.1, t),
      buler = (t, az) =>
        1 +
        S.uj *
          (Math.sin(t * 21 + az * 2 + fase[0]) * 0.4 +
            Math.sin(t * 9 - az + fase[1]) * 0.45 +
            Math.sin(t * 47 + az * 3 + fase[2]) * 0.25);
    let az = rng() * 6;
    for (const [t0, t1, ax, fra] of T) {
      const del = (t1 - fra) / (1 - S.fra),
        kr = Math.max(5, Math.round(kr0 * del));
      for (let i = 0; i < kr; i++) {
        const q = i / (kr - 1),
          t = lerp(Math.max(fra, t0), t1 - 0.035, q ** 0.93),
          gt = S.to && t > deler ? lerp(deler, 1, (t - deler) / (t1 - deler)) : t, // kronens form følger den top, grenen sidder på
          L0 = S.b * krone(gt) * (S.to && t > deler ? 0.72 : 1) + (S.cembra ? 0.02 : 0.011),
          n = gt > 0.94 ? 3 : gt > 0.82 ? Math.max(3, S.n - 2) : S.n,
          [x, z] = ax(t);
        for (let b = 0; b < n; b++) {
          az += 6.2832 / n + (rng() - 0.5) * 0.8 + (b ? 0 : 1.1);
          const l = Math.min(0.262, L0 * buler(t, az) * (0.64 + rng() * 0.52)); // længere kan de ikke være på billedet
          if (rng() < (S.uj - 0.2) * 0.42 || l < 0.008) continue;
          const y = t + (rng() - 0.5) * 0.045 * (1 - t * 0.7),
            op = lerp(S.ned, S.op, gt ** 2.1) + (rng() - 0.5) * 0.26,
            dyb = lerp(0.58, 1, gt);
          if (S.bar)
            gren([x, y, z], az, l * (S.doed ? 0.55 + rng() * 0.9 : 1), op, {
              celle: BAR,
              bred: 0.36,
              haeng: l * 0.08,
              opad: S.doed ? 0 : l * 0.3,
              kryds: 1,
              dyb: 0.95,
            });
          else if (S.cembra)
            gren([x, y, z], az, l, op, {
              celle: CEMBRA,
              bred: 0.46,
              haeng: l * 0.12,
              opad: l * 0.42,
              dyb,
              sne: 0.17,
              side: 0.6,
            });
          else
            gren([x, y, z], az, l, op, {
              celle: rng() < (S.tynd ?? 0.2) ? TYNDT : RIS,
              bred: lerp(0.5, 0.42, gt),
              haeng: l * (0.42 * (1 - gt) + 0.04),
              opad: l * 0.16 * (1 - gt),
              dyb,
              forhaeng: gt < 0.93 ? 0.6 : 0,
              sne: gt < 0.97 ? 0.185 * (S.tyk ?? 1) : 0,
              side: gt < 0.86 ? 0.75 : 0,
            });
        }
      }
      if (!S.doed && t1 > deler) {
        const [x, z] = ax(t1);
        if (S.cembra)
          for (let i = 0; i < 6; i++) gren([x, t1 - 0.07, z], i * 1.05, 0.06, 1.1, { celle: CEMBRA, bred: 0.5 });
        else if (S.bar) skud([x, t1 - 0.05, z], 0.05, 0.012);
        else skud([x, t1 - 0.075, z], 0.082, 0.026, (rng() - 0.5) * 0.012, (rng() - 0.5) * 0.012);
      }
    }
    // tørre grene ned ad stammen, hvor lyset er væk
    for (let i = 0; i < S.toer; i++) {
      const t = 0.05 + (i / S.toer) * (S.fra + 0.06) + rng() * 0.02,
        [x, z] = akse(t);
      gren([x, t, z], rng() * 6.2832, S.b * (0.25 + rng() * 0.5), -0.25 - rng() * 0.5, {
        celle: BAR,
        bred: 0.3,
        kryds: 1,
        haeng: 0.01,
        dyb: 0.75,
      });
    }
    if (S.doed) kappe([akse(brudt)[0], brudt * 0.985, akse(brudt)[1]], 0.008, 0.012);
    // sneen er skubbet op om foden, og de nederste grene fryser fast i den
    if (!S.bar || !S.doed) {
      const k = P.length / 3,
        m = 9,
        r = S.fra < 0.12 ? S.b * 0.62 : 0.05;
      for (const [q, h] of [
        [1.25, -0.03],
        [0.8, 0.012],
        [0.32, 0.02],
        [0.1, 0.006],
      ])
        for (let j = 0; j <= m; j++) {
          const a = (j / m) * 6.2832,
            e = q * r * (1 + 0.24 * Math.sin(a * 2 + fase[2]) + 0.12 * Math.sin(a * 5 + fase[0]));
          v3(
            Math.sin(a) * e,
            h,
            Math.cos(a) * e,
            Math.sin(a) * q * 0.5,
            1,
            Math.cos(a) * q * 0.5,
            SNEDAEKT,
            lerp(0.25, 1, smooth(0.1, 1, q)),
            0,
            0,
          );
        }
      flade(k, m + 1, m, 3, false);
    }
  }

  const g = new BufferGeometry(),
    skygge = new BufferGeometry();
  for (const [navn, D, n] of [
    ['position', P, 3],
    ['normal', N, 3],
    ['uv', U, 2],
    ['a', A, 3],
    ['pu', O, 3],
  ]) {
    const b = new BufferAttribute(Float32Array.from(D), n);
    g.setAttribute(navn, b);
    if (navn === 'position' || navn === 'uv') skygge.setAttribute(navn, b);
  }
  g.setIndex(I);
  skygge.setIndex(K);
  return { g, skygge };
}
