import { clamp, fbm, lerp, makeNoise, smooth } from './math.js';

/** Så langt over toppen er bakken regnet ud. */
export const S0 = -120;
const GAB = 8, // så bredt flyder to linjer sammen, hvor de rører hinanden
  FART = 14; // m/s, svingene er hældet til

/**
 * Flere linjer side om side på det samme bjerg. Hver linje har sin egen midte, bredde og sine egne bølger. Imellem dem ligger der natursne med træer.
 *
 *   o.midte    [s, x]        midten af linjen. Mellem to punkter svinger den blødt, og to punkter med samme x giver et lige stykke
 *   o.bred     [s, m]        halv bredde
 *   o.profil   [s, grader]   linjens egne bølger. Kun bølgerne bruges: i det lange løb følger alle linjer bjergets hældning (`map.profile`), så de aldrig ligger langt over hinanden
 *   o.glid     1 = som på pisten, 1,7 = tungere sne. Railene ligger i langsommere sne, så farten passer til dem på den samme bakke som de store hop
 *   o.pipe     { s0, s1, h, bund, r } en halfpipe midt i linjen
 *
 * Linjerne står i rækkefølge fra venstre mod højre.
 */
export class Linjer {
  constructor(map, T) {
    this.T = T;
    this.map = map;
    this.s1 = T.s1;
    const n = (this.n = T.s1 - S0 + 1),
      [b0, b1] = map.boelger ?? [40, T.len - 60], // mellem de to steder har linjerne deres egne bølger. Uden for ligger de i samme plan
      B = T.ph,
      BM = T.pm;
    this.L = map.linjer.map((o) => {
      const [ph, pm] = T.profil(o.profil ?? map.profile),
        lav = udjaevn(ph, 42),
        P = new Float64Array(n),
        M = new Float64Array(n),
        X = new Float64Array(n),
        W = new Float64Array(n),
        K = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const s = S0 + i,
          k = smooth(b0, b0 + 50, s) * (1 - smooth(b1 - 50, b1, s)),
          dk =
            (smooth(b0, b0 + 50, s + 0.5) - smooth(b0, b0 + 50, s - 0.5)) * (1 - smooth(b1 - 50, b1, s)) -
            (smooth(b1 - 50, b1, s + 0.5) - smooth(b1 - 50, b1, s - 0.5)) * smooth(b0, b0 + 50, s),
          dl = (lav[Math.min(n - 1, i + 1)] - lav[Math.max(0, i - 1)]) / (Math.min(n - 1, i + 1) - Math.max(0, i - 1));
        P[i] = B[i] + k * (ph[i] - lav[i]);
        M[i] = BM[i] + k * (pm[i] - dl) + dk * (ph[i] - lav[i]);
        X[i] = kurve(o.midte, s);
        W[i] = kurve(o.bred, s);
      }
      // svingene hælder ind mod midten af svinget, så man bliver båret rundt
      for (let i = 2; i < n - 2; i++) {
        const k = (X[i + 2] - 2 * X[i] + X[i - 2]) / 4;
        K[i] = clamp((k * FART * FART * 0.75) / 9.81, -0.3, 0.3);
      }
      return {
        o,
        navn: o.navn,
        glid: o.glid ?? 1,
        P,
        M,
        X,
        W,
        K: udjaevn(K, 6, 2),
        pipe: o.pipe ? pipe(o.pipe) : null,
      };
    });
    this.tue = makeNoise((map.seed ?? 11) + 31);
    this.paa = false; // står det sidst spurgte punkt på en linje? Så er gx og gs hældningen dér
    this.gx = this.gs = 0;
    this.nr = 0; // og på hvilken
  }

  /** Midte og halv bredde af linje l ved s. */
  midte(l, s) {
    return this.#slaa(this.L[l].X, s);
  }
  bredde(l, s) {
    return this.#slaa(this.L[l].W, s);
  }
  /** Så mange grader drejer linjen til højre ved s. */
  retning(l, s) {
    return (Math.atan((this.midte(l, s + 1) - this.midte(l, s - 1)) / 2) * 180) / Math.PI;
  }
  #slaa(A, s) {
    const f = clamp(s, S0, this.s1 - 1.001) - S0,
      i = Math.floor(f);
    return A[i] + (A[i + 1] - A[i]) * (f - i);
  }

  /** Højden på selve linjen, v meter til højre for midten. Sætter gx og gs. */
  #linje(l, v, s, i, t) {
    const T = this.T,
      h0 = T.kurve(l.P, l.M, s),
      dX = l.X[i + 1] - l.X[i],
      k = l.K[i] + (l.K[i + 1] - l.K[i]) * t,
      dk = l.K[i + 1] - l.K[i];
    let h = h0,
      gx = 0,
      gs = T._m;
    if (k || dk) {
      // hældningen flader ud de sidste 4 m mod kanten
      const w = l.W[i] - 4,
        a = Math.abs(v),
        q = clamp((a - w) / 4, 0, 1),
        vs = a <= w ? v : Math.sign(v) * (w + 4 * (q - (q * q) / 2)),
        dv = a <= w ? 1 : 1 - q;
      h -= k * vs;
      gx -= k * dv;
      gs += -dk * vs + k * dv * dX;
    }
    const p = l.pipe;
    if (p && s > p.s0 && s < p.s1) {
      const [e, de] = p.op(s),
        [y, dy] = p.snit(Math.abs(v));
      h += e * y;
      gx += e * dy * Math.sign(v);
      gs += de * y - e * dy * Math.sign(v) * dX;
    }
    this.gx = gx;
    this.gs = gs;
    return h;
  }

  /** Bakkens højde i (x, s) med linjer, natursne imellem og fjeldet udenom. */
  hoejde(x, s) {
    const f = clamp(s, S0, this.s1 - 1.001) - S0,
      i = Math.floor(f),
      t = f - i,
      L = this.L;
    let a = L[0],
      ca = a.X[i] + (a.X[i + 1] - a.X[i]) * t,
      wa = a.W[i] + (a.W[i + 1] - a.W[i]) * t;
    this.nr = 0;
    if (x < ca - wa) {
      this.paa = false;
      return this.#ude(a, -wa, x, s, i, t, ca - wa - x);
    }
    for (let k = 1; k < L.length; k++) {
      const b = L[k],
        cb = b.X[i] + (b.X[i + 1] - b.X[i]) * t,
        wb = b.W[i] + (b.W[i + 1] - b.W[i]) * t,
        g = cb - wb - ca - wa,
        m = (ca + wa + cb - wb) / 2,
        h = Math.max(GAB, g) / 2;
      if (x < m - h) break;
      if (x < m + h) {
        const q = (x - m + h) / (2 * h),
          ha = this.#linje(a, Math.min(x - ca, wa), s, i, t),
          hb = this.#linje(b, Math.max(x - cb, -wb), s, i, t);
        this.paa = false;
        this.nr = q < 0.5 ? k - 1 : k;
        return ha + (hb - ha) * q * q * (3 - 2 * q) + (g > 6 ? this.#tuer(x, s, q, g) : 0);
      }
      a = b;
      ca = cb;
      wa = wb;
      this.nr = k;
    }
    if (x <= ca + wa) {
      this.paa = true;
      return this.#linje(a, x - ca, s, i, t);
    }
    this.paa = false;
    return this.#ude(a, wa, x, s, i, t, x - ca - wa);
  }
  /** Vindblæste tuer mellem to linjer. */
  #tuer(x, s, q, g) {
    const b = 4 * q * (1 - q);
    return (
      b *
      b *
      Math.min(1, (g - 6) / 9) *
      (0.95 + 1.0 * this.tue(x * 0.045, s * 0.03) + 0.22 * this.tue(x * 0.16, s * 0.13))
    );
  }
  /** Uden for den yderste linje, d meter fra dens kant. Øverst falder bjerget væk til siderne, for dér er man på toppen. */
  #ude(l, v, x, s, i, t, d) {
    const T = this.T,
      h = this.#linje(l, v, s, i, t),
      B = T.kurve(T.ph, T.pm, s),
      bank = d < 15 ? 0.012 * d * d : 2.7 + 0.36 * (d - 15),
      side = lerp(this.map.sideTop ?? 0.7, this.map.side ?? 0.7, smooth(60, 420, s));
    return (
      h +
      (B - h) * smooth(1, 30, d) +
      bank * side +
      smooth(0, 16, d) * (fbm(T.noise, x * 0.04, s * 0.04, 2) * 1.5 + T.noise(x * 0.13, s * 0.13) * 0.12)
    );
  }

  /** Afstanden fra (x, s) ud til den nærmeste linje. 0 = på en linje. */
  afstand(x, s) {
    const f = clamp(s, S0, this.s1 - 1.001) - S0,
      i = Math.floor(f),
      t = f - i;
    let d = 1e9;
    for (const l of this.L) {
      const e = Math.abs(x - l.X[i] - (l.X[i + 1] - l.X[i]) * t) - l.W[i] - (l.W[i + 1] - l.W[i]) * t;
      if (e <= 0) return 0;
      if (e < d) d = e;
    }
    return d;
  }
  /** Løs sne: ingen på linjerne. */
  pudder(x, s) {
    const d = this.afstand(x, s) - 0.6;
    if (d <= 0) return 0;
    return this.T.powderMax * smooth(0, 7, d) * (0.8 + 0.2 * this.T.noise(x * 0.09 + 40, s * 0.09));
  }
  /** Så tung er sneen i (x, s). 1 = som på en almindelig piste. */
  glid(x, s) {
    const f = clamp(s, S0, this.s1 - 1.001) - S0,
      i = Math.floor(f);
    let best = 1,
      d = 1e9;
    for (const l of this.L) {
      const e = Math.abs(x - l.X[i]) - l.W[i];
      if (e < d) {
        d = e;
        best = l.glid;
      }
    }
    if (this.map.samles) best = lerp(best, 1, smooth(this.map.samles - 30, this.map.samles + 10, s));
    return d < 0 ? best : lerp(best, 1, smooth(0, 4, d));
  }
  /** Den linje, man er nærmest. */
  ved(x, s) {
    let best = null,
      d = 1e9;
    this.L.forEach((l, k) => {
      const e = Math.abs(x - this.midte(k, s)) - this.bredde(k, s);
      if (e < d) {
        d = e;
        best = k;
      }
    });
    return best;
  }
  /** Så meget plads er der fra x ud til linjens kant på den side, d peger (-1 eller 1). Neden for linjerne er der frit. */
  rum(x, s, d) {
    if (s > (this.map.samles ?? 1e9) + 26) return 99;
    const l = this.ved(x, s);
    return this.bredde(l, s) - d * (x - this.midte(l, s));
  }
  /** Kanten af hele parken: [venstre, højre]. */
  kanter(s) {
    const n = this.L.length - 1;
    return [this.midte(0, s) - this.bredde(0, s), this.midte(n, s) + this.bredde(n, s)];
  }

  /** Skov, master og lift. Øverst er bjerget næsten bart, og længere nede står skoven tættere, også mellem linjerne. */
  plant(seed) {
    const T = this.T,
      n = makeNoise(seed + 5),
      S = (T.trees = []),
      skov = this.map.skov ?? 1;
    let a = seed * 31 + 7;
    const rng = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    T.obstacles = [];
    for (let i = 0; i < 40000 && S.length < 2600 * skov; i++) {
      const x = (rng() - 0.5) * 300,
        s = -40 + rng() * (T.len + 90),
        d = this.afstand(x, s),
        [v, h] = this.kanter(s),
        inde = x > v && x < h,
        nede = smooth(120, 760, s),
        den =
          n(x * 0.022, s * 0.022) * 0.6 +
          n(x * 0.07 + 9, s * 0.07) * 0.45 +
          0.02 +
          (inde ? 0.1 : smooth(8, 45, d) * 0.4),
        keep = rng(),
        hoej = 4.5 + rng() * 5.5 + (inde ? 0 : 2.5 * smooth(20, 50, d)),
        kind = Math.floor(rng() * 3),
        rot = rng() * 6.28;
      if (d < (inde ? 4.6 : 8) || den * lerp(0.28, 1, nede) < keep * 0.62 + 0.08) continue;
      S.push({ x, s, h: hoej * lerp(0.7, 1, nede), kind, rot, near: d < 34 });
      if (d < 45) T.obstacles.push({ x, z: -s, r: 0.09 + hoej * 0.012, h: 3.4, navn: 'træ' });
    }
    // lysmaster yderst og i mellemrummene
    T.masts = [];
    for (let s = 30; s < T.len - 40; s += 60) {
      const [v, h] = this.kanter(s);
      T.masts.push({ x: v - 3, s, d: -1 }, { x: h + 3, s, d: 1 });
      for (let k = 0; k < this.L.length - 1; k++) {
        const r = this.midte(k, s) + this.bredde(k, s),
          l = this.midte(k + 1, s) - this.bredde(k + 1, s);
        if (l - r > 7) T.masts.push({ x: (l + r) / 2, s, d: (s / 60 + k) & 1 ? -1 : 1 });
      }
    }
    for (const m of T.masts) T.obstacles.push({ x: m.x, z: -m.s, r: 0.12, h: 6, navn: 'mast' });
    // liften kører lige op ad bakken yderst til venstre
    T.liftX = this.map.liftX ?? -(T.half + 21);
    for (let s = -20; s < T.len; s += 62) T.obstacles.push({ x: T.liftX, z: -s, r: 0.26, h: 6, navn: 'mast' });
    for (const o of this.map.objects)
      if (o.type === 'mast') T.obstacles.push({ x: o.x, z: -o.s, r: 0.3, h: 12, navn: 'mast', inde: true });
    for (const o of T.obstacles) o.y = o.inde ? T.ground(o.x, -o.z) : T.base(o.x, -o.z);
    T.inde = true;
  }
}

/** Blød kurve gennem [s, værdi]. */
function kurve(P, s) {
  if (s <= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++)
    if (s <= P[i][0]) return lerp(P[i - 1][1], P[i][1], smooth(P[i - 1][0], P[i][0], s));
  return P[P.length - 1][1];
}

/** Glidende gennemsnit over 2r + 1 m, taget flere gange. */
export function udjaevn(A, r, gange = 3) {
  const n = A.length;
  for (let q = 0; q < gange; q++) {
    const B = new Float64Array(n);
    let sum = 0,
      m = 0;
    for (let i = 0; i < Math.min(r, n); i++) ((sum += A[i]), m++);
    for (let i = 0; i < n; i++) {
      if (i + r < n) ((sum += A[i + r]), m++);
      if (i - r - 1 >= 0) ((sum -= A[i - r - 1]), m--);
      B[i] = sum / m;
    }
    A = B;
  }
  return A;
}

/** Halfpipe: flad bund, runde sider og et fladt dæk øverst. */
function pipe({ s0, s1, h = 4, bund = 3, r = 5.4, ind = 18, ud = 9 }) {
  const top = bund + Math.sqrt(r * r - (r - h) ** 2); // så langt ude er kanten
  return {
    s0,
    s1,
    h,
    top,
    snit(a) {
      if (a <= bund) return [0, 0];
      if (a >= top) return [h, 0];
      const q = a - bund,
        c = Math.sqrt(r * r - q * q);
      return [r - c, q / c];
    },
    op(s) {
      const a = clamp((s - s0) / ind, 0, 1),
        b = clamp((s1 - s) / ud, 0, 1),
        A = a * a * (3 - 2 * a),
        B = b * b * (3 - 2 * b);
      return [A * B, (6 * a * (1 - a) * B) / ind - (6 * b * (1 - b) * A) / ud];
    },
  };
}
