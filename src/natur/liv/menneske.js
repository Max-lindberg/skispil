import {
  BufferAttribute,
  Color,
  DataTexture,
  DynamicDrawUsage,
  FloatType,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  NearestFilter,
  RGBAFormat,
  RepeatWrapping,
  Sphere,
  UnsignedByteType,
  Vector3,
} from 'three';
import { clamp, lerp, rng, smooth } from '../../core/math.js';
import { tileNoise } from '../../render/snow.js';
import { BILLEDER, HVIL, stillinger } from './stillinger.js';

/**
 * Et menneske til mellemafstand: tøj med folder, hjelm eller hue, briller, handsker, støvler, ski, stave og det, han har i hænderne.
 * Alt sidder i ét net, og hver person har en maske, der siger, hvilke dele han har på. Derfor kan alle på hele bjerget tegnes med ét kald pr. finhed,
 * og ingen af dem ligner hinanden: farver, mønster, højde, hovedtøj og udstyr er hver sin tilfældighed.
 * Bevægelserne ligger i et billede (stillinger.js), og grafikkortet bøjer kroppene.
 */

/** Dele, der kan slås til og fra pr. person: bittens nummer i masken. 0 er altid med. */
export const DEL = {
  hjelm: 1,
  hue: 2,
  briller: 3, // over øjnene
  brillerOp: 4, // skubbet op på hjelmen
  ski: 5,
  stave: 6,
  skiSkulder: 7,
  telefon: 8,
  skovl: 9,
  rive: 10,
  rygsaek: 11,
  hals: 12, // halsrør op over næsen
  lygte: 13,
  haette: 14, // hætten oppe
  haar: 15,
  haetteNede: 16,
  braet: 17,
  vest: 18,
  kun: 19, // kun det løse udstyr og ingen krop: det, han har tabt
};
export const maske = (...L) => L.reduce((a, n) => a | (1 << DEL[n]), 0);
/** Farver, som hver person har sit eget sæt af (rækken i garderoben). Resten er ens for alle. */
export const STOF = { jakke: 0, jakke2: 1, bukser: 2, hoved: 3, handsker: 4, hud: 5, ski: 6, glas: 7 };
const FAST = 8,
  F = { ...STOF, stoevle: 8, stang: 9, trae: 10, staal: 11, skaerm: 12, lampe: 13, gummi: 14, haar: 15 };

/** Et net under opbygning. Hvert punkt har sted, retning, foldernes mål i meter, to knogler med vægt, skygge, farve og del. */
class Net {
  constructor() {
    this.P = [];
    this.N = [];
    this.U = [];
    this.B = []; // knogle, knogle, den andens vægt, lys
    this.M = []; // farve, del, folder
    this.I = [];
  }
  get n() {
    return this.P.length / 3;
  }
  punkt(p, n, u, b, m) {
    this.P.push(...p);
    this.N.push(...n);
    this.U.push(...u);
    this.B.push(...b);
    this.M.push(...m);
  }
  /**
   * Et rør gennem ringene R = [{ c: midte, a, b: halv bredde og dybde, e: 2 = rund og mere = firkantet, k: [knogle, knogle, vægt], ao }], med n kanter rundt.
   * o.ref = retningen for dybden, o.fold(vinkel, langs, ring) = hvor meget længere ude stoffet ligger, i meter. o.luk = [begyndelse, slutning] lukkes med en runding.
   */
  roer(R, n, { ref = [0, 0, 1], farve = 0, del = 0, stof = 1, fold, luk = [0, 0], u0 = 0 } = {}) {
    const r = R.length,
      G = [],
      T = new Vector3(),
      X = new Vector3(),
      Z = new Vector3(),
      rf = new Vector3(...ref);
    let l = u0;
    for (let i = 0; i < r; i++) {
      const q = R[i],
        a = R[Math.max(0, i - 1)].c,
        b = R[Math.min(r - 1, i + 1)].c;
      T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      X.crossVectors(T, q.ref ? _r.set(...q.ref) : rf).normalize();
      Z.crossVectors(X, T);
      if (i) l += Math.hypot(q.c[0] - R[i - 1].c[0], q.c[1] - R[i - 1].c[1], q.c[2] - R[i - 1].c[2]);
      const rad = (q.a + q.b) / 2,
        rk = [];
      for (let j = 0; j <= n; j++) {
        const t = ((j % n) / n) * Math.PI * 2,
          e = 2 / (q.e ?? 2),
          c = Math.cos(t),
          s = Math.sin(t),
          k = 1 + (fold ? fold(t, l, i / (r - 1)) / rad : 0),
          x = Math.sign(c) * Math.abs(c) ** e * q.a * k,
          z = Math.sign(s) * Math.abs(s) ** e * q.b * k;
        rk.push([
          q.c[0] + X.x * x + Z.x * z,
          q.c[1] + X.y * x + Z.y * z,
          q.c[2] + X.z * x + Z.z * z,
          (j / n) * Math.PI * 2 * rad,
          l,
        ]);
      }
      G.push(rk);
    }
    const o = this.n,
      d = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    for (let i = 0; i < r; i++)
      for (let j = 0; j <= n; j++) {
        const op = d(G[Math.min(r - 1, i + 1)][j], G[Math.max(0, i - 1)][j]),
          om = d(G[i][(j + 1) % n], G[i][(j + n - 1) % n]),
          N = kryds(op, om),
          q = R[i],
          p = G[i][j];
        // enderne runder ned i lukningen
        for (const [e, h] of [
          [0, -1],
          [r - 1, 1],
        ])
          if (i === e && luk[e ? 1 : 0]) {
            const v = norm(d(R[e].c, R[e ? r - 2 : 1].c));
            for (let w = 0; w < 3; w++) N[w] += v[w] * 0.8 * (h ? 1 : 1);
          }
        this.punkt(p.slice(0, 3), norm(N), [p[3], p[4]], [...(q.k ?? [0, 0, 0]), q.ao ?? 1], [q.f ?? farve, del, stof]);
      }
    const M = n + 1;
    for (let i = 0; i < r - 1; i++)
      for (let j = 0; j < n; j++) {
        const a = o + i * M + j;
        this.I.push(a, a + 1, a + M, a + 1, a + M + 1, a + M);
      }
    for (const [i, h] of [
      [0, 0],
      [r - 1, 1],
    ]) {
      if (!luk[h]) continue;
      const v = norm(d(R[i].c, R[h ? r - 2 : 1].c)),
        c = R[i].c.map((x, w) => x + v[w] * luk[h]),
        k = this.n;
      this.punkt(c, v, [0, G[i][0][4]], [...(R[i].k ?? [0, 0, 0]), R[i].ao ?? 1], [R[i].f ?? farve, del, stof]);
      for (let j = 0; j < n; j++) {
        const a = o + i * M + j;
        h ? this.I.push(a, a + 1, k) : this.I.push(a + 1, a, k);
      }
    }
    return this;
  }
  /** En kasse med runde normaler i hjørnerne, så den ikke ligner pap. m = midte, h = halve mål. */
  kasse(m, h, k, farve, del = 0, stof = 0, ao = 1) {
    for (const [a, b, c] of [
      [0, 1, 2],
      [1, 2, 0],
      [2, 0, 1],
    ])
      for (const s of [-1, 1]) {
        const o = this.n,
          n = [0, 0, 0];
        n[a] = s;
        for (const [u, v] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ]) {
          const p = [...m];
          p[a] += s * h[a];
          p[b] += u * h[b];
          p[c] += v * h[c];
          this.punkt(p, n, [u * h[b], v * h[c]], [...k, ao], [farve, del, stof]);
        }
        s > 0 ? this.I.push(o, o + 1, o + 2, o, o + 2, o + 3) : this.I.push(o, o + 2, o + 1, o, o + 3, o + 2);
      }
    return this;
  }
  /** Sidst: vend trekanter, der vender indad (en spejlet del), efter punkternes egne retninger. */
  ret() {
    const { P, N, I } = this;
    for (let i = 0; i < I.length; i += 3) {
      const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3],
        n = kryds([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]); // prettier-ignore
      if (
        n[0] * (N[a] + N[b] + N[c]) +
          n[1] * (N[a + 1] + N[b + 1] + N[c + 1]) +
          n[2] * (N[a + 2] + N[b + 2] + N[c + 2]) <
        0
      )
        // prettier-ignore
        [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]];
    }
    return this;
  }
}
const _r = new Vector3(),
  kryds = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm = (a) => {
    const l = Math.hypot(...a) || 1;
    return a.map((x) => x / l);
  },
  mel = (a, b, t) => a.map((x, i) => lerp(x, b[i], t)),
  /** Knoglerne for en ring mellem to andre: de to, der betyder mest. */
  vaegt = (a = [0, 0, 0], b = [0, 0, 0], t) => {
    const W = new Map();
    for (const [k, w] of [
      [a[0], (1 - a[2]) * (1 - t)],
      [a[1], a[2] * (1 - t)],
      [b[0], (1 - b[2]) * t],
      [b[1], b[2] * t],
    ])
      W.set(k, (W.get(k) ?? 0) + w);
    const [p, q = [p[0], 0]] = [...W].sort((x, y) => y[1] - x[1]);
    return [p[0], q[0], q[1] / (p[1] + q[1])];
  };

/** Kroppen med alt udstyr. fin = 0 (tæt på), 1 (midt imellem) eller 2 (langt væk). */
function krop(fin) {
  const G = new Net(),
    K = [14, 9, 5][fin], // kanter rundt om en krop, og færre om arme og ben
    k2 = [10, 6, 4][fin],
    taet = (R) => {
      // ringene står med de mål, der er tegnet, og imellem dem lægges der flere, så folderne kan ses i omridset
      const m = [2, 1, 1][fin],
        ud = [];
      for (let i = 0; i < R.length - 1; i++)
        for (let j = 0; j < m; j++) {
          const t = j / m,
            [a, b, p, q] = [R[i], R[i + 1], R[Math.max(0, i - 1)], R[Math.min(R.length - 1, i + 2)]],
            kr = (f) =>
              0.5 *
              (2 * f(a) +
                (f(b) - f(p)) * t +
                (2 * f(p) - 5 * f(a) + 4 * f(b) - f(q)) * t * t +
                (3 * f(a) - f(p) - 3 * f(b) + f(q)) * t ** 3);
          ud.push({
            c: [0, 1, 2].map((w) => kr((z) => z.c[w])),
            a: kr((z) => z.a),
            b: kr((z) => z.b),
            e: lerp(a.e ?? 2, b.e ?? 2, t),
            k: vaegt(a.k, b.k, t),
            ao: lerp(a.ao ?? 1, b.ao ?? 1, t),
            f: a.f,
          });
        }
      ud.push(R.at(-1));
      return fin === 2 ? ud.filter((_, i) => i % 2 === 0 || i === ud.length - 1) : ud;
    },
    fo = [1, 0.8, 0][fin], // hvor meget folderne ses i omridset
    { skulder: S, albue: E, haand: W, hofte: Ho, knae: Kn, ankel: An } = HVIL;

  // ------------------------------------------------------------------ jakken: løs, med elastik forneden og fylde over den
  const t = (y, a, b, z, w, ao = 1, e = 2.5) => ({ c: [0, y, z], a, b, e, k: [0, 1, w], ao });
  G.roer(
    taet([
      t(0.775, 0.186, 0.14, 0.012, 0, 0.45),
      t(0.79, 0.216, 0.166, 0.012, 0, 0.8),
      t(0.835, 0.226, 0.178, 0.01, 0, 0.95),
      t(0.93, 0.214, 0.166, 0.006, 0.1),
      t(1.04, 0.212, 0.154, 0.004, 0.55),
      t(1.16, 0.226, 0.156, 0.002, 1),
      t(1.28, 0.238, 0.16, 0.006, 1),
      t(1.375, 0.226, 0.15, 0.012, 1),
      t(1.44, 0.182, 0.126, 0.018, 1, 1, 2.2),
      t(1.485, 0.112, 0.098, 0.016, 1, 0.85, 2),
      t(1.53, 0.084, 0.088, 0.01, 1, 0.75, 2),
      t(1.565, 0.08, 0.084, 0.004, 1, 0.65, 2),
    ]),
    K,
    {
      farve: F.jakke,
      luk: [0.01, 0.01],
      fold: (a, l) =>
        fo *
        (0.011 * Math.sin(a * 3 + Math.sin(l * 9) * 1.4) * smooth(0.42, 0.05, l) +
          0.009 * Math.sin(l * 46 + 2.2 * Math.sin(a * 2 + 0.6)) * smooth(0.12, 0.24, l) * smooth(0.44, 0.3, l) +
          0.007 * Math.sin(a * 2 + l * 13 + 1)),
    },
  );
  // ------------------------------------------------------------------ hætte, der ligger ned ad ryggen, og en, der er oppe
  {
    const N = [7, 5, 3][fin],
      R = Array.from({ length: N + 1 }, (_, i) => {
        const a = lerp(-0.15, Math.PI + 0.15, i / N),
          m = Math.sin(clamp(a, 0, Math.PI));
        return {
          c: [Math.cos(a) * 0.112, 1.475 - 0.02 * m, 0.03 + m * 0.108],
          a: 0.028 + 0.034 * m,
          b: 0.035 + 0.05 * m,
          k: [1, 1, 0],
          ao: 0.9,
        };
      });
    G.roer(R, [8, 6, 4][fin], {
      ref: [0, 1, 0],
      farve: F.jakke,
      del: DEL.haetteNede,
      luk: [0.02, 0.02],
      fold: (a, l) => fo * 0.008 * Math.sin(l * 60 + a * 2),
    });
    const h = (y, a, b, z, ao = 1) => ({ c: [0, y, z], a, b, k: [1, 2, clamp((y - 1.5) / 0.1, 0, 1)], ao });
    G.roer(
      taet([
        h(1.47, 0.13, 0.12, 0.03, 0.8),
        h(1.55, 0.122, 0.128, 0.026),
        h(1.65, 0.122, 0.138, 0.024),
        h(1.74, 0.112, 0.128, 0.03),
        h(1.8, 0.075, 0.09, 0.04),
        h(1.822, 0.03, 0.04, 0.045),
      ]),
      k2 + 1,
      { farve: F.jakke, del: DEL.haette, luk: [0, 0.006], fold: (a, l) => fo * 0.006 * Math.sin(l * 50 + a * 3) },
    );
  }

  for (const s of [-1, 1]) {
    const v = ([x, y, z]) => [x * s, y, z],
      ar = s < 0 ? 3 : 6,
      be = s < 0 ? 9 : 12;
    // ------------------------------------------------------------------ ærmerne: skulderen er bred og blød, og stoffet samler sig over albue og håndled
    const a = (p, r, k, ao = 1, d = 0) => ({ c: v([p[0] + d, p[1], p[2]]), a: r, b: r * 1.06, k, ao });
    G.roer(
      taet([
        a(mel(S, E, -0.18), 0.052, [1, ar, 0.2], 0.9, -0.055),
        a(mel(S, E, -0.05), 0.083, [1, ar, 0.45], 1, -0.03),
        a(mel(S, E, 0.13), 0.093, [1, ar, 0.8], 0.95, -0.006),
        a(mel(S, E, 0.42), 0.084, [ar, ar, 0], 0.92),
        a(mel(S, E, 0.72), 0.076, [ar, ar + 1, 0.06], 0.95),
        a(mel(S, E, 1), 0.077, [ar, ar + 1, 0.5]),
        a(mel(E, W, 0.28), 0.072, [ar, ar + 1, 0.95]),
        a(mel(E, W, 0.62), 0.067, [ar + 1, ar + 1, 0]),
        a(mel(E, W, 0.88), 0.063, [ar + 1, ar + 1, 0]),
        a(mel(E, W, 0.98), 0.047, [ar + 1, ar + 1, 0], 0.7),
      ]),
      k2,
      {
        farve: F.jakke,
        fold: (q, l) =>
          fo *
          (0.009 * Math.sin(l * 58 + 1.7 * Math.sin(q + s)) * smooth(0.12, 0.3, l) +
            0.008 * Math.sin(q * 2 + l * 11) * smooth(0.5, 0.2, l)),
      },
    );
    // ------------------------------------------------------------------ handsken: en luffe med tommel, let krum
    const hd = norm([W[0] - E[0], W[1] - E[1], W[2] - E[2]]),
      hp = (l, z = 0) => [W[0] + hd[0] * l, W[1] + hd[1] * l, W[2] + hd[2] * l + z],
      ha = ar + 2;
    G.roer(
      [
        [-0.03, 0.045, 0.044, 0],
        [0.03, 0.04, 0.046, 0],
        [0.08, 0.034, 0.052, -0.004],
        [0.125, 0.03, 0.044, -0.014],
        [0.155, 0.02, 0.028, -0.024],
      ]
        .filter((_, i) => fin < 2 || i % 2 === 0)
        .map(([l, x, z, d]) => ({ c: v(hp(l, d)), a: x, b: z, k: [ha, ha, 0], ao: l < 0 ? 0.7 : 1 })),
      [8, 6, 4][fin],
      { farve: F.handsker, stof: 0.5, luk: [0, 0.012] },
    );
    if (fin < 2)
      G.roer(
        [
          [0.045, -0.035, 0.018],
          [0.075, -0.062, 0.017],
          [0.1, -0.07, 0.013],
        ].map(([l, z, r]) => ({ c: v(hp(l, z)), a: r, b: r, k: [ha, ha, 0] })),
        [6, 4][fin],
        { farve: F.handsker, stof: 0.5, luk: [0, 0.01] },
      );
    // ------------------------------------------------------------------ bukserne: brede, med folder, der stabler sig over støvlen
    const b = (p, x, z, k, ao = 1, dz = 0) => ({ c: v([p[0], p[1], p[2] + dz]), a: x, b: z, e: 2.2, k, ao });
    G.roer(
      taet([
        b([0.075, 0.965, 0.008], 0.1, 0.132, [0, be, 0.1], 0.5),
        b([0.09, 0.86, 0.006], 0.112, 0.138, [0, be, 0.55], 0.6),
        b([0.099, 0.76, 0.0], 0.11, 0.124, [0, be, 0.95], 0.78),
        b([0.105, 0.63, -0.006], 0.1, 0.108, [be, be + 1, 0.03], 0.92),
        b([0.111, 0.52, -0.012], 0.096, 0.103, [be, be + 1, 0.4]),
        b([0.114, 0.42, -0.008], 0.095, 0.104, [be, be + 1, 0.88]),
        b([0.118, 0.29, 0.004], 0.097, 0.108, [be + 1, be + 1, 0]),
        b([0.12, 0.18, 0.012], 0.101, 0.115, [be + 1, be + 2, 0.12]),
        b([0.122, 0.105, 0.012], 0.106, 0.124, [be + 1, be + 2, 0.45], 0.9),
        b([0.122, 0.07, 0.01], 0.1, 0.12, [be + 1, be + 2, 0.6], 0.5),
      ]),
      k2 + (fin ? 0 : 1),
      {
        farve: F.bukser,
        fold: (q, l) =>
          fo *
          (0.012 * Math.sin(l * 47 + 1.9 * Math.sin(q + s * 0.7)) * smooth(0.52, 0.74, l) +
            0.008 * Math.sin(l * 44 + 1.5 * Math.sin(q * 2)) * smooth(0.3, 0.4, l) * smooth(0.58, 0.46, l) +
            0.008 * Math.sin(q * 2 + l * 8 + s)),
      },
    );
    // ------------------------------------------------------------------ støvlen: skallen, tåen og sålen
    G.roer(
      [
        [0.13, 0.035, 0.05, 0.062],
        [0.12, 0.05, 0.05, 0.066],
        [0.05, 0.056, 0.054, 0.07],
        [-0.05, 0.056, 0.05, 0.062],
        [-0.12, 0.053, 0.044, 0.051],
        [-0.165, 0.044, 0.034, 0.041],
        [-0.178, 0.028, 0.02, 0.036],
      ]
        .filter((_, i) => fin < 2 || i % 2 === 0)
        .map(([z, x, h, y]) => ({ c: v([An[0], y, z]), a: x, b: h, e: 3.2, k: [be + 2, be + 2, 0], ao: 0.85 })),
      [9, 6, 4][fin],
      { ref: [0, 1, 0], farve: F.stoevle, stof: 0, luk: [0.006, 0.006] },
    );
    // ------------------------------------------------------------------ skien: smal på midten og bøjet op i begge ender
    const L = [-0.93, -0.88, -0.78, -0.62, -0.3, 0.05, 0.4, 0.6, 0.74, 0.8].filter((_, i) => fin < 2 || i % 3 === 0);
    G.roer(
      L.map((z) => {
        const q = Math.abs(z + 0.065) / 0.865,
          op = 0.11 * Math.max(0, (q - 0.7) / 0.3) ** 1.8 * (z < 0 ? 1 : 0.8);
        return {
          c: v([An[0], op + 0.01, z]),
          a: lerp(0.044, 0.062, q * q) * (q > 0.96 ? 0.55 : 1),
          b: 0.0075,
          e: 5,
          k: [be + 2, be + 2, 0],
          ref: [0, 1, 0],
        };
      }),
      [8, 6, 4][fin],
      { ref: [0, 1, 0], farve: F.ski, del: DEL.ski, stof: 0, luk: [0.012, 0.012] },
    );
    if (fin < 2)
      for (const [z, h] of [
        [-0.17, 0.034],
        [0.155, 0.04],
      ])
        G.kasse(v([An[0], 0.018 + h / 2, z]), [0.034, h / 2, 0.045], [be + 2, be + 2, 0], F.gummi, DEL.ski, 0, 0.8);
    // ------------------------------------------------------------------ staven hænger fra hånden, med trinse forneden
    const st = s < 0 ? 16 : 17,
      sk = [st, st, 0];
    G.roer(
      [
        [0.09, 0.015],
        [-0.05, 0.016],
        [-0.07, 0.009],
        [-1.09, 0.007],
      ].map(([y, r]) => ({ c: [0, y, 0], a: r, b: r, k: sk })),
      [6, 4, 3][fin],
      { farve: F.stang, del: DEL.stave, stof: 0, luk: [0.01, 0.02] },
    );
    if (fin < 2)
      G.roer(
        [
          [-1.0, 0.012],
          [-1.012, 0.045],
          [-1.02, 0.012],
        ].map(([y, r]) => ({ c: [0, y, 0], a: r, b: r, k: sk })),
        7,
        { farve: F.gummi, del: DEL.stave, stof: 0 },
      );
  }

  // ------------------------------------------------------------------ hovedet: hud, halsrør, hjelm, hue, hår og briller
  const hv = [2, 2, 0],
    hn = [12, 8, 5][fin],
    h = (y, a, b, z = 0, ao = 1, k = hv) => ({ c: [0, y, z], a, b, k, ao, e: 2.15 }),
    hals = [1, 2, 0.5];
  G.roer(
    taet([
      h(1.49, 0.056, 0.06, 0.012, 0.5, hals),
      h(1.54, 0.052, 0.062, 0.004, 0.5, hv),
      h(1.57, 0.052, 0.079, -0.016, 0.75),
      h(1.615, 0.067, 0.092, -0.01, 0.95),
      h(1.68, 0.075, 0.097, 0),
      h(1.74, 0.07, 0.09, 0.006),
      h(1.775, 0.045, 0.06, 0.01),
    ]),
    hn,
    { farve: F.hud, stof: 0, luk: [0, 0.01] },
  );
  if (fin < 2) {
    G.roer(
      [
        [1.668, 0.008, 0.01, -0.1],
        [1.64, 0.013, 0.02, -0.103],
        [1.622, 0.016, 0.016, -0.1],
      ].map(([y, a, b, z]) => h(y, a, b, z)),
      6,
      { farve: F.hud, stof: 0, luk: [0.006, 0.006] },
    ); // næsen
  }
  G.roer(
    taet([
      h(1.475, 0.088, 0.092, 0.012, 0.7, [1, 2, 0.1]),
      h(1.53, 0.076, 0.088, 0.004, 0.85, [1, 2, 0.6]),
      h(1.585, 0.073, 0.099, -0.012, 1),
      h(1.635, 0.079, 0.108, -0.007, 1),
      h(1.652, 0.076, 0.1, -0.004, 0.8),
    ]),
    hn,
    { farve: F.jakke2, del: DEL.hals, luk: [0, 0], fold: (q, l) => fo * 0.004 * Math.sin(l * 70 + q * 2) },
  );
  // Hjelm og hue ligger skråt: kanten går op over brillerne foran og ned i nakken bagved
  G.roer(
    taet([
      h(1.652, 0.106, 0.114, 0.03, 0.7),
      h(1.672, 0.113, 0.13, 0.022),
      h(1.728, 0.113, 0.137, 0.007),
      h(1.782, 0.098, 0.12, 0.002),
      h(1.822, 0.068, 0.084, 0.004),
      h(1.842, 0.03, 0.038, 0.008),
    ]),
    hn,
    { farve: F.hoved, del: DEL.hjelm, stof: 0, luk: [0.002, 0.004] },
  );
  // ørepuderne
  if (fin < 2)
    for (const s of [-1, 1])
      G.roer(
        [
          [0.088, 0.03, 0.036],
          [0.102, 0.036, 0.043],
          [0.111, 0.024, 0.03],
        ].map(([x, a, b]) => ({ c: [s * x, 1.622, 0.022], a, b, k: hv, ref: [0, 1, 0] })),
        [8, 5][fin],
        { ref: [0, 1, 0], farve: F.gummi, del: DEL.hjelm, stof: 0.3, luk: [0, 0.004] },
      );
  G.roer(
    taet([
      h(1.668, 0.088, 0.104, 0.024, 0.7),
      h(1.68, 0.097, 0.115, 0.02, 1),
      h(1.722, 0.095, 0.114, 0.008, 1),
      h(1.734, 0.087, 0.105, 0.006, 0.75),
      h(1.795, 0.08, 0.096, 0.004, 1),
      h(1.842, 0.048, 0.058, 0.014, 1),
      h(1.856, 0.016, 0.02, 0.02, 1),
    ]),
    hn,
    { farve: F.hoved, del: DEL.hue, stof: 1, luk: [0, 0.004] },
  );
  // langt hår, der hænger ned over kraven
  G.roer(
    [
      { c: [0, 1.7, 0.075], a: 0.07, b: 0.035, k: hv, ao: 0.8 },
      { c: [0, 1.6, 0.092], a: 0.083, b: 0.036, k: hv },
      { c: [0, 1.5, 0.118], a: 0.082, b: 0.032, k: [2, 1, 0.5] },
      { c: [0, 1.4, 0.158], a: 0.062, b: 0.026, k: [1, 1, 0] },
      { c: [0, 1.34, 0.17], a: 0.03, b: 0.014, k: [1, 1, 0] },
    ],
    [8, 6, 4][fin],
    { farve: F.haar, del: DEL.haar, stof: 0.6, luk: [0.01, 0.02] },
  );
  // brillerne: glasset buer om ansigtet, og remmen går hele vejen rundt om hjelmen
  for (const [del, y0, z0, vip] of [
    [DEL.briller, 1.668, 0.002, 0],
    [DEL.brillerOp, 1.775, -0.008, 0.5],
  ]) {
    const N = [9, 6, 3][fin],
      o = G.n;
    for (let i = 0; i <= N; i++)
      for (const [q, r, l] of [
        [-1, 0.105, 0.6],
        [-0.72, 0.121, 1],
        [0.72, 0.124, 1],
        [1, 0.108, 0.7],
      ]) {
        const a = lerp(-1.02, 1.02, i / N),
          hy = 0.041 * q * (1 - 0.22 * Math.abs(a) ** 3) - (q < 0 ? 0.012 * Math.cos(a * 3) ** 2 - 0.012 : 0),
          y = y0 + hy * Math.cos(vip) + Math.sin(vip) * 0.0,
          rr = r + hy * Math.sin(vip) * -1;
        G.punkt(
          [Math.sin(a) * rr * 0.88, y, z0 - Math.cos(a) * rr - 0.006],
          norm([Math.sin(a), q * 0.35 + vip * 0.5, -Math.cos(a)]),
          [a, q],
          [2, 2, 0, l],
          [Math.abs(q) < 0.9 ? F.glas : F.gummi, del, 0],
        );
      }
    for (let i = 0; i < N; i++)
      for (let j = 0; j < 3; j++) {
        const a = o + i * 4 + j;
        G.I.push(a, a + 1, a + 4, a + 1, a + 5, a + 4);
      }
    if (fin < 2)
      G.roer(
        [-0.014, 0.014].map((d) => h(y0 + 0.004 + d + 0.02 * vip, 0.1165, 0.136, 0.011, 1)),
        hn,
        { farve: F.jakke2, del, stof: 0 },
      );
  }
  // pandelampen
  G.kasse([0, 1.79, -0.128], [0.026, 0.018, 0.014], hv, F.lampe, DEL.lygte);

  // ------------------------------------------------------------------ rygsækken
  G.roer(
    taet([
      { c: [0, 0.95, 0.2], a: 0.12, b: 0.05, e: 3.4, k: [0, 1, 0.5], ao: 0.7 },
      { c: [0, 1.0, 0.218], a: 0.145, b: 0.08, e: 3.4, k: [0, 1, 0.8] },
      { c: [0, 1.15, 0.225], a: 0.15, b: 0.088, e: 3.4, k: [1, 1, 0] },
      { c: [0, 1.32, 0.212], a: 0.142, b: 0.074, e: 3.2, k: [1, 1, 0] },
      { c: [0, 1.4, 0.19], a: 0.1, b: 0.04, e: 3, k: [1, 1, 0] },
    ]),
    [12, 8, 4][fin],
    { farve: F.jakke2, del: DEL.rygsaek, luk: [0.01, 0.012], fold: (a, l) => fo * 0.006 * Math.sin(l * 40 + a) },
  );

  // ------------------------------------------------------------------ det, han holder: ski over skulderen, telefon, skovl og rive
  const g = [15, 15, 0];
  for (const s of [-1, 1])
    G.roer(
      [-0.72, -0.66, -0.4, 0, 0.45, 0.82, 0.92, 0.97]
        .filter((_, i) => fin < 2 || i % 3 !== 1)
        .map((y) => {
          const q = Math.abs(y - 0.125) / 0.845;
          return {
            c: [0, y, s * (0.012 + 0.05 * Math.max(0, (q - 0.72) / 0.28) ** 2)],
            a: lerp(0.043, 0.06, q * q) * (q > 0.96 ? 0.6 : 1),
            b: 0.008,
            e: 5,
            k: g,
          };
        }),
      [8, 6, 4][fin],
      { farve: F.ski, del: DEL.skiSkulder, stof: 0, luk: [0.01, 0.01] },
    );
  G.kasse([0, 0, 0], [0.078, 0.038, 0.005], g, F.gummi, DEL.telefon);
  G.kasse([0, 0, 0.0055], [0.074, 0.034, 0.001], g, F.skaerm, DEL.telefon);
  // skovlen: et bredt aluminiumsblad og et skaft med greb
  G.roer(
    [
      { c: [0, 0.0, -0.02], a: 0.15, b: 0.006, e: 5, k: g },
      { c: [0, 0.14, -0.004], a: 0.155, b: 0.007, e: 5, k: g },
      { c: [0, 0.3, 0.012], a: 0.13, b: 0.009, e: 4, k: g },
      { c: [0, 0.36, 0.01], a: 0.03, b: 0.016, e: 3, k: g },
    ],
    [10, 6, 4][fin],
    { farve: F.staal, del: DEL.skovl, stof: 0, luk: [0.004, 0.004] },
  );
  for (const [del, l, a] of [
    [DEL.skovl, 1.24, 0.34],
    [DEL.rive, 1.86, 0.0],
  ])
    G.roer(
      [a, l].map((y) => ({ c: [0, y, 0], a: 0.0155, b: 0.0155, k: g })),
      [6, 4, 3][fin],
      { farve: del === DEL.rive ? F.staal : F.trae, del, stof: 0, luk: [0.01, 0.01] },
    );
  G.kasse([0, 1.25, 0], [0.06, 0.014, 0.014], g, F.gummi, DEL.skovl);
  // riven er en bred skraber af træ med tænder på den ene side
  G.kasse([0, 0.02, 0], [0.42, 0.035, 0.014], g, F.trae, DEL.rive);
  if (fin === 0)
    for (let i = 0; i < 15; i++)
      G.kasse([-0.39 + i * 0.0557, -0.03, 0], [0.007, 0.03, 0.006], g, F.trae, DEL.rive, 0, 0.9);
  // snowboardet på den forreste fod
  G.roer(
    [-0.82, -0.76, -0.55, -0.2, 0.2, 0.55, 0.76, 0.82].map((x) => {
      const q = Math.abs(x) / 0.82;
      return {
        c: [x, 0.012 + 0.09 * Math.max(0, (q - 0.74) / 0.26) ** 1.7, -0.02],
        a: lerp(0.122, 0.148, q * q) * (q > 0.97 ? 0.55 : 1),
        b: 0.008,
        e: 5,
        k: [14, 11, 0.5 - x * 0.6],
      };
    }),
    [8, 6, 4][fin],
    { ref: [0, 1, 0], farve: F.ski, del: DEL.braet, stof: 0, luk: [0.02, 0.02] },
  );
  // vesten, som parkens folk har uden på jakken
  G.roer(
    taet([
      t(0.9, 0.226, 0.178, 0.006, 0.05, 0.9),
      t(1.04, 0.226, 0.168, 0.004, 0.55),
      t(1.2, 0.243, 0.172, 0.004, 1),
      t(1.34, 0.243, 0.169, 0.008, 1),
      t(1.425, 0.2, 0.146, 0.016, 1, 0.95),
    ]),
    K,
    { farve: F.jakke2, del: DEL.vest, fold: (a, l) => fo * 0.007 * Math.sin(a * 3 + l * 9) },
  );
  return G.ret();
}

// ---------------------------------------------------------------------------------------------- farver
/** Tøjet, som man ser det på en park: mest dæmpede farver og jord, og en gang imellem en, der lyser op. [jakke, detaljer, bukser, hoved, handsker, ski, glas, mønster] */
const SAET = [
  ['#2b2d31', '#6b6f66', '#8c8168', '#1a1b1e', '#1b1b1d', '#c9c2b0', '#c8662a', 0],
  ['#b9a987', '#5a4d3a', '#24262a', '#d8d2c4', '#3a2d22', '#23262c', '#2f6f8f', 1],
  ['#47523c', '#1f231c', '#1c1d1f', '#1e211c', '#151516', '#d5562a', '#7a4fb0', 0],
  ['#c94f27', '#1d1f24', '#2d2f35', '#f0ece2', '#1a1a1c', '#ece7da', '#2a7fa8', 2],
  ['#dfd8c8', '#8a8274', '#5b4c3b', '#6d3b2a', '#c0a57a', '#17181b', '#b4552a', 0],
  ['#27405e', '#c9cdd2', '#191a1d', '#1d2a3b', '#17181a', '#e8c53a', '#c8662a', 1],
  ['#6a2430', '#211a1c', '#3b3a38', '#17171a', '#211c1c', '#d8d8d6', '#3c8a6a', 0],
  ['#8fa08a', '#3d4a3e', '#d5cdb9', '#2a2f2b', '#2b2f2c', '#3a5a8c', '#d08a2a', 0],
  ['#191a1d', '#d9d4c8', '#191a1d', '#191a1d', '#191a1d', '#f0ede6', '#2f9ab8', 1],
  ['#d3a02c', '#2a2620', '#2c2d30', '#26282b', '#26221d', '#22252b', '#6a4fb0', 0],
  ['#7d6a94', '#e3dcd0', '#27282c', '#e6e0d6', '#2a272e', '#e07aa0', '#c8662a', 2],
  ['#2f6f74', '#132c2f', '#a3937a', '#143034', '#16292b', '#e9e4d8', '#d0702a', 0],
  ['#96392c', '#e2d9c6', '#3b4a63', '#1b1c20', '#3a2a22', '#1b1d22', '#2f8f9a', 3],
  ['#3a3f2e', '#a8a07e', '#6b5f45', '#4c4a34', '#2a2419', '#c84f28', '#b8862a', 4],
  ['#e4e1da', '#c6502a', '#303339', '#e7e4dd', '#1b1c1f', '#2a4f8a', '#6a4fb0', 1],
  ['#1f4a86', '#e6e2d8', '#1f2126', '#f1efe9', '#1b1c20', '#d9d6cd', '#c8662a', 2],
  ['#544334', '#d2c4a8', '#87775c', '#c9b48c', '#5d4630', '#6b8f8a', '#2a7fa8', 0],
  ['#a7acb1', '#33363c', '#4a4e55', '#2b2d32', '#212225', '#ca3a34', '#d08a2a', 0],
  ['#255c3f', '#101a14', '#1e1f22', '#e2ddd0', '#1a1c1b', '#ece8dd', '#c8662a', 3],
  ['#c0533f', '#efe8da', '#d9d2c3', '#b84c3a', '#3b2b26', '#2b2e34', '#2f8f9a', 0],
  // parkens egne folk: sort og orange
  ['#1b1d21', '#e8501a', '#1b1d21', '#e8501a', '#17171a', '#e8501a', '#c8662a', 0],
  ['#202329', '#e8501a', '#2a2c31', '#17181b', '#8a5a32', '#17181b', '#2a7fa8', 0],
];
export const FOLK = SAET.length - 2; // de sidste to er parkens
const HUD = ['#e2b592', '#c98f6a', '#efc9ab', '#a56b47', '#d9a680', '#6f452e', '#f0cdb4', '#b87d58'];

/** Garderoben: en række pr. sæt. Punkt 0-7 er sættets egne farver (alfa = ruhed), og 8-15 er de samme for alle. Alfa i jakkens punkt er mønstret. */
function garderobe() {
  const R = SAET.length,
    D = new Float32Array(16 * R * 4),
    c = new Color(),
    ens = [
      ['#1d1e21', 0.42],
      ['#2b2c30', 0.4],
      ['#7a5a38', 0.75],
      ['#a7abb0', 0.36],
      ['#5f86a8', 0.2],
      ['#fff0d0', 0.3],
      ['#101114', 0.7],
      ['#4a3220', 0.65],
    ];
  SAET.forEach((q, i) => {
    const [ja, ja2, bu, ho, ha, sk, gl, mo] = q,
      s = (k, f, a) => {
        c.set(f);
        D.set([c.r, c.g, c.b, a], (i * 16 + k) * 4);
      };
    s(F.jakke, ja, mo);
    s(F.jakke2, ja2, 0.85);
    s(F.bukser, bu, 0.88);
    s(F.hoved, ho, 0.45);
    s(F.handsker, ha, 0.72);
    s(F.hud, HUD[(i * 5 + 2) % HUD.length], 0.58);
    s(F.ski, sk, 0.32);
    s(F.glas, gl, 0.12);
    ens.forEach(([f, a], k) => s(FAST + k, f, a));
  });
  const t = new DataTexture(D, 16, R, RGBAFormat, FloatType);
  t.minFilter = t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
}

/** Folder i løst stof: knæk på tværs, der løber sammen to og to. RG = hældning, B = hvor meget lys der når ned i folden. Fladen gentager sig for hver halve meter. */
function folder() {
  const N = 256,
    A = tileNoise(N, 3, 41, 3, 0.5),
    B = tileNoise(N, 4, 17, 3, 0.45),
    C = tileNoise(N, 24, 5, 2, 0.5),
    H = new Float32Array(N * N),
    D = new Uint8Array(N * N * 4),
    at = (T, x, y) => T[(((y % N) + N) % N) * N + (((x % N) + N) % N)];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const w = Math.round(at(B, x, y) * 34),
        a = 1 - Math.abs(at(A, x + w, y * 2 + (w >> 1))) * 2.3, // skarpe rygge på tværs
        b = 1 - Math.abs(at(B, x * 2 + w, y + 90)) * 2.1;
      H[y * N + x] = Math.max(0, a) ** 1.6 * 0.62 + Math.max(0, b) ** 2 * 0.3 + at(C, x, y) * 0.05;
    }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4,
        h = at(H, x, y),
        // middel af det omkring: ligger punktet lavere, er det nede i en fold
        m = (at(H, x + 9, y) + at(H, x - 9, y) + at(H, x, y + 9) + at(H, x, y - 9)) / 4;
      D[i] = clamp(128 + (at(H, x + 1, y) - at(H, x - 1, y)) * 520, 0, 255);
      D[i + 1] = clamp(128 + (at(H, x, y + 1) - at(H, x, y - 1)) * 520, 0, 255);
      D[i + 2] = clamp(196 + (h - m) * 330, 0, 255);
      D[i + 3] = 255;
    }
  const t = new DataTexture(D, N, N, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------------------------------------- tegning
/** Hver persons tal, fem gange fire: sted og størrelse, drejning og synlighed, to bevægelser med hver sin fase, blanding, hoved og sæt, og til sidst bakkens hældning, maske og et tilfældigt tal. */
export const FELTER = ['iP', 'iR', 'iK', 'iQ', 'iG'];
const KNOGLER = `
attribute vec4 aB; attribute vec3 aM; attribute vec4 iP, iR, iK, iQ, iG;
uniform highp sampler2D uLed;
void led(float klip, float fase, float b, float w, inout vec4 r0, inout vec4 r1, inout vec4 r2){
  float f = fract(fase) * ${BILLEDER}.0, f0 = floor(f), k = f - f0; int x = int(b + 0.5) * 3, y = int(klip + 0.5) * ${BILLEDER}, a = y + int(f0), c = y + int(mod(f0 + 1.0, ${BILLEDER}.0));
  r0 += w * mix(texelFetch(uLed, ivec2(x, a), 0), texelFetch(uLed, ivec2(x, c), 0), k);
  r1 += w * mix(texelFetch(uLed, ivec2(x + 1, a), 0), texelFetch(uLed, ivec2(x + 1, c), 0), k);
  r2 += w * mix(texelFetch(uLed, ivec2(x + 2, a), 0), texelFetch(uLed, ivec2(x + 2, c), 0), k);
}
mat3 om(vec3 r){ // drejning, frem og til siden
  float a = cos(r.x), b = sin(r.x), c = cos(r.y), d = sin(r.y), e = cos(r.z), f = sin(r.z);
  return mat3(a, 0.0, -b, 0.0, 1.0, 0.0, b, 0.0, a) * mat3(1.0, 0.0, 0.0, 0.0, c, -d, 0.0, d, c) * mat3(e, -f, 0.0, f, e, 0.0, 0.0, 0.0, 1.0);
}
bool med(){ int d = int(aM.y + 0.5), m = int(iG.z + 0.5); return d == 0 ? m >> 19 == 0 : ((m >> d) & 1) == 1; }
void menneske(out vec3 P, out vec3 N){
  vec3 p = position, n = normal;
  if (aB.x > 1.5 && aB.x < 2.5) { // hovedet ser efter ham, der kører forbi
    mat3 h = om(vec3(iQ.y, iQ.z, 0.0)); vec3 c = vec3(${HVIL.nakke.map((x) => x.toFixed(3)).join(', ')}); p = c + h * (p - c); n = h * n;
  }
  vec4 r0 = vec4(0.0), r1 = r0, r2 = r0; float a = 1.0 - iQ.x;
  led(iK.x, iK.y, aB.x, (1.0 - aB.z) * a, r0, r1, r2); if (aB.z > 0.001) led(iK.x, iK.y, aB.y, aB.z * a, r0, r1, r2);
  if (iQ.x > 0.001) { led(iK.z, iK.w, aB.x, (1.0 - aB.z) * iQ.x, r0, r1, r2); if (aB.z > 0.001) led(iK.z, iK.w, aB.y, aB.z * iQ.x, r0, r1, r2); }
  vec4 q = vec4(p, 1.0); P = vec3(dot(r0, q), dot(r1, q), dot(r2, q)); N = vec3(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n));
  float op = smoothstep(0.75, 1.25, P.y) * iQ.y * 0.32; mat3 t = om(vec3(op, 0.0, 0.0)); P = t * P; N = t * N; // og skuldrene følger lidt med
  mat3 R = om(iR.xyz); P = R * P * iP.w; N = R * N;
  P.y += dot(P.xz, iG.xy) * (1.0 - smoothstep(0.05, 0.8, P.y)); // fødder og ski ligger på bakken, og kroppen står i lod
  P += iP.xyz;
}`;

export class Mennesker {
  /** stort = det højeste antal i hver af de tre finheder. */
  constructor(antal, lille = false) {
    this.net = [0, 1, 2].map(krop);
    this.u = {
      uLed: { value: stillinger() },
      uGard: { value: garderobe() },
      uFold: { value: folder() },
      uNat: { value: 0 },
      uMoerk: { value: new Vector3(0.4, 0.5, 0.65) }, // så meget er der tilbage af lyset i en skygge på sneen
    };
    this.mat = this.#materiale();
    this.dybde = this.#dybde();
    this.lod = this.net.map((_, i) => this.#net(lille ? Math.min(2, i + 1) : i, antal[i]));
    this.trekanter = this.net.map((g) => g.I.length / 3);
  }
  #geo(i, n) {
    const G = this.net[i],
      g = new InstancedBufferGeometry(),
      F32 = (a, k) => new BufferAttribute(Float32Array.from(a), k);
    g.setAttribute('position', F32(G.P, 3));
    g.setAttribute('normal', F32(G.N, 3));
    g.setAttribute('uv', F32(G.U, 2));
    g.setAttribute('aB', F32(G.B, 4));
    g.setAttribute('aM', F32(G.M, 3));
    g.setIndex(G.I);
    baand(g, n);
    g.instanceCount = 0;
    return g;
  }
  #net(i, n) {
    const m = new Mesh(this.#geo(i, n), this.mat);
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.userData.maks = n;
    return m;
  }
  /**
   * Folk, der står stille, kaster skygge fra de faste kort (skygge.js). Nettene her ses aldrig selv. liste = personer med `tal` (20 tal).
   * Delt i stykker ned ad banen, så det nære kort kun tegner dem omkring rytteren og ikke hele bjergets folk, hver gang han har flyttet sig nogle meter.
   */
  skygger(liste) {
    const S = new Map();
    for (const p of liste) {
      const k = Math.floor(p.tal[2] / 40);
      if (!S.has(k)) S.set(k, []);
      S.get(k).push(p);
    }
    return [...S.values()].map((L) => {
      const g = this.#geo(1, L.length),
        m = new Mesh(g, this.dybde);
      L.forEach((p, i) => skriv(g, i, p.tal));
      g.instanceCount = L.length;
      g.boundingSphere = new Sphere().setFromPoints(L.map(({ tal: [x, y, z] }) => new Vector3(x, y, z)));
      g.boundingSphere.radius += 3; // punkterne er deres fødder
      m.castShadow = true;
      m.userData.dybde = this.dybde;
      return m;
    });
  }
  #dybde() {
    const m = new MeshDepthMaterial();
    m.colorWrite = false;
    m.allowOverride = false;
    m.onBeforeCompile = (s) => {
      s.uniforms.uLed = this.u.uLed;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n${KNOGLER}`)
        .replace(
          '#include <begin_vertex>',
          'vec3 transformed, gN; menneske(transformed, gN); if (!med()) transformed = vec3(0.0, -1e5, 0.0);',
        );
    };
    m.customProgramCacheKey = () => 'menneske-dybde';
    return m;
  }
  #materiale() {
    const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }),
      U = this.u;
    m.defines = { ...m.defines, EGEN_SOL: 1 };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\n${KNOGLER}
          uniform highp sampler2D uGard; varying vec4 vFa, vF2; varying vec4 vRe; varying vec3 vW; varying vec2 vU; flat varying vec3 vId; flat varying vec2 vPe;`,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `vec3 gP, objectNormal; menneske(gP, objectNormal); int fa = int(aM.x + 0.5), rk = int(iQ.w + 0.5);
          vFa = texelFetch(uGard, ivec2(fa, rk), 0); vF2 = texelFetch(uGard, ivec2(1, rk), 0); vRe = vec4(position, aB.w); vU = uv; vId = vec3(aM.x, aM.z, aB.x); vPe = vec2(iG.w, iR.w);`,
        )
        .replace('#include <begin_vertex>', 'vec3 transformed = med() ? gP : vec3(0.0, -1e5, 0.0); vW = gP;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uFold; uniform float uNat; varying vec4 vFa, vF2; varying vec4 vRe; varying vec3 vW; varying vec2 vU; flat varying vec3 vId; flat varying vec2 vPe; float gLy, gRu, gMe; vec3 gSelv;`,
        )
        .replace(
          '#include <color_fragment>',
          `if (vPe.y < 0.99 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uSkDyb.w) >= vPe.y) discard;
          int id = int(vId.x + 0.5); vec3 fa = vFa.rgb; gRu = vFa.a; gMe = 0.0; gSelv = vec3(0.0); vec4 fo = vec4(0.5, 0.5, 0.77, 1.0); float st = vId.y;
          if (st > 0.01) fo = texture2D(uFold, vU * vec2(1.05, 1.9) + vPe.x * vec2(3.1, 7.7));
          if (id == ${F.jakke}) {
            // jakkens mønster: ensfarvet, bærestykke, striber, tern eller store pletter
            int mo = int(vFa.a + 0.5); gRu = 0.84; float k = 0.0; vec3 r = vRe.xyz;
            if (mo == 1) k = smoothstep(0.004, -0.004, abs(r.x) > 0.19 ? 1.32 - r.y - (abs(r.x) - 0.19) * 0.9 : 1.27 - r.y);
            else if (mo == 2) k = max(smoothstep(0.006, -0.006, abs(r.y - 1.2) - 0.075), smoothstep(0.004, -0.004, abs(r.y - 1.075) - 0.018));
            else if (mo == 3) { vec2 q = abs(fract(vec2(vU.x, r.y) * 9.0) - 0.5); k = 0.5 * step(q.x, 0.25) + 0.42 * step(q.y, 0.25); }
            else if (mo == 4) { float n = texture2D(uFold, r.xy * 0.55 + r.z * 0.3 + 0.2).b; k = smoothstep(0.70, 0.72, n); }
            fa = mix(fa, vF2.rgb, k);
            if (vId.z < 1.5 && r.z < -0.05) fa *= 1.0 - 0.55 * smoothstep(0.006, 0.003, abs(r.x + 0.004)); // lynlåsen
          } else if (id == ${F.glas}) gMe = 0.75;
          else if (id == ${F.staal}) gMe = 0.8;
          else if (id == ${F.stang}) gMe = 0.5;
          else if (id == ${F.skaerm}) gSelv = vec3(0.35, 0.5, 0.65) * mix(0.5, 0.12, uNat);
          else if (id == ${F.lampe}) gSelv = vec3(1.0, 0.93, 0.8) * 26.0 * uNat;
          else if (id == ${F.hoved} && st > 0.5) { gRu = 0.95; fa *= 0.86 + 0.14 * sin(atan(vRe.x, vRe.z) * 46.0); }
          else if (id == ${F.hud}) fa = mix(fa, fa * vec3(1.08, 0.72, 0.66), 0.55 * smoothstep(0.05, 0.0, abs(vRe.y - 1.625)) * smoothstep(-0.05, -0.09, vRe.z)), fa *= mix(1.0, 0.42, step(0.62, fract(vPe.x * 9.7)) * smoothstep(1.618, 1.6, vRe.y)) * (1.0 - 0.4 * smoothstep(0.006, 0.002, abs(vRe.y - 1.598)) * step(vRe.z, -0.07) * step(abs(vRe.x), 0.026)); // kinder og næse er røde af kulden, nogle har skæg
          float fd = mix(1.0, clamp(fo.b * 1.3, 0.0, 1.0), 0.5 * min(st, 1.0)); gLy = vRe.w * fd; diffuseColor.rgb = (fa * 0.97 + (st > 0.01 ? 0.012 : 0.004)) * (0.93 + 0.14 * fract(vPe.x * 5.3)); gSol = solSkygge(vW + uSolD * 0.5, uSolD);`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRu;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMe;')
        .replace(
          '#include <normal_fragment_maps>',
          `if (st > 0.01) {
            vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vU), s1 = dFdy(vU); vec3 a = cross(q1, normal), b = cross(normal, q0), T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
            float d = max(dot(T, T), dot(B, B)), sk = d > 0.0 ? inversesqrt(d) : 0.0; vec2 h = (fo.rg * 2.0 - 1.0) * 0.8 * st; normal = normalize(normal - (T * h.x + B * h.y) * sk);
          }`,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          // folderne: lyset kastes frem og tilbage mellem siderne, så lyst stof bliver aldrig sort nede i dem
          vec3 ab = gLy / (1.0 - 0.8 * diffuseColor.rgb * (1.0 - gLy)); reflectedLight.indirectDiffuse *= ab; reflectedLight.indirectSpecular *= gLy; reflectedLight.directDiffuse *= mix(vec3(1.0), ab, 0.5);
          #if NUM_DIR_LIGHTS > 0
          if (st > 0.01) { // solen bag ham lyser i luven og siver gennem tyndt stof langs kanten
            vec3 l = directionalLights[0].direction; float kant = pow(1.0 - clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0), 3.0), mod = clamp(dot(-geometryViewDir, l), 0.0, 1.0);
            reflectedLight.directDiffuse += directionalLights[0].color * gSol * (diffuseColor.rgb * 0.8 + 0.04) * kant * mod * smoothstep(-0.5, 0.35, dot(geometryNormal, l)) * smoothstep(0.75, 1.0, vRe.w) * 0.34;
          }
          #endif
          totalEmissiveRadiance += gSelv;`,
        );
    };
    m.customProgramCacheKey = () => 'menneske';
    return m;
  }
}

/** Skriver en persons tyve tal ind på plads i. */
export function skriv(g, i, t) {
  g.userData.tal.array.set(t, i * 20);
}
/** Plads til n personer. Deres tal ligger i ét bånd, så de sendes til grafikkortet på én gang og ikke felt for felt. */
function baand(g, n) {
  const b = (g.userData.tal = new InstancedInterleavedBuffer(new Float32Array(n * 20), 20).setUsage(DynamicDrawUsage));
  FELTER.forEach((f, k) => g.setAttribute(f, new InterleavedBufferAttribute(b, 4, k * 4)));
}

/** Et tilfældigt, men troværdigt menneske: hovedtøj, briller og udstyr, der passer sammen. ekstra = dele, han skal have med. */
export function tilfaeldig(r, ekstra = 0, uden = 0) {
  const h = r();
  let m = ekstra | (h < 0.62 ? maske('hjelm') : h < 0.93 ? maske('hue') : maske('haette'));
  if (h < 0.62) m |= r() < 0.6 ? maske('briller') : maske('brillerOp');
  else if (r() < 0.45) m |= maske('briller');
  if (h < 0.93 && r() < 0.72) m |= maske('haetteNede');
  if (r() < 0.55) m |= maske('hals');
  if (r() < 0.22) m |= maske('haar');
  if (r() < 0.16) m |= maske('rygsaek');
  return m & ~uden;
}
export const terning = rng;
