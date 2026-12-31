/**
 * Filmholdet: kameraerne i et replay. Turen er allerede optaget, så her kender kameraet fremtiden. Hvert sted er regnet ud fra den udjævnede bane omkring tiden t,
 * så kameraet er roligt uden at halte bagefter, og det samme øjeblik ser altid ens ud, også når der spoles eller laves video.
 */
const klem = (x, a, b) => Math.max(a, Math.min(b, x)),
  bland = (a, b, k) => a + (b - a) * k,
  blid = (a, b, x) => {
    const t = klem((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

let nr = 0;
/** Rytterens bane gennem hele optagelsen: hans midte, retningen han kører i, hvor højt han er over sneen, og de hårde landinger. */
export class Spor {
  constructor(rp, terrain) {
    this.id = ++nr;
    const n = (this.n = rp.n),
      A = () => new Float64Array(n);
    this.T = terrain;
    this.D = rp.data;
    Object.assign(this, {
      t: A(),
      x: A(),
      y: A(),
      z: A(),
      yaw: A(),
      over: A(),
      fra: new Int32Array(n),
      til: new Int32Array(n),
    });
    this.slag = []; // [tid, styrke]
    const { data: D, ns } = rp,
      o = (this.o = (i) => rp.plads(i)),
      FXG = 3,
      FXR = 4;
    let a = 0;
    for (let i = 0; i < n; i++) {
      const e = o(i);
      this.t[i] = D[e + ns];
      this.x[i] = (D[e] + D[e + 14]) / 2;
      this.y[i] = (D[e + 1] + D[e + 15]) / 2;
      this.z[i] = (D[e + 2] + D[e + 16]) / 2;
      this.over[i] = D[e + ns + FXR] ? 0 : Math.max(0, this.y[i] - terrain.visible(this.x[i], this.z[i]) - 0.95);
      const hop =
        i && Math.hypot(this.x[i] - this.x[i - 1], this.y[i] - this.y[i - 1], this.z[i] - this.z[i - 1]) > 2.2;
      if (hop) {
        this.til.fill(i - 1, a, i);
        a = i;
      }
      this.fra[i] = a;
      const vx = D[e + ns + 22],
        vz = D[e + ns + 24],
        s = Math.hypot(vx, vz),
        foer = i > a ? this.yaw[i - 1] : 0,
        v = Math.atan2(vx, -vz);
      this.yaw[i] = s > 1.2 ? foer + ((((v - foer) % 6.2831853) + 9.424778) % 6.2831853) - 3.1415927 : foer;
      if (i > a && D[e + ns + FXG] && !D[o(i - 1) + ns + FXG] && D[o(i - 1) + ns + 7] > 0.2)
        this.slag.push([this.t[i], klem(-D[o(i - 1) + ns + 23] / 7, 0.15, 1.2)]);
    }
    this.til.fill(n - 1, a, n);
    // rails og bokse tæt på banen. Under dem er der en plade ned til sneen, og den kan man ikke se igennem
    this.klodser = terrain.rails.filter((r) => {
      for (let i = 0; i < n; i += 12)
        if (this.x[i] > r.xmin - 7 && this.x[i] < r.xmax + 7 && -this.z[i] > r.smin - 7 && -this.z[i] < r.smax + 7)
          return true;
      return false;
    });
    this.veje = new Map();
  }
  find(t) {
    let a = 0,
      b = this.n - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (this.t[m] <= t) a = m;
      else b = m;
    }
    return a;
  }
  /** Den udjævnede bane i t: en ret linje lagt gennem punkterne omkring, vægtet efter hvor tæt de er på. s = hvor mange sekunder der regnes med til hver side. */
  glat(t, s, ud = {}) {
    const k = this.find(t),
      a = this.fra[k],
      b = this.til[k],
      { t: Q, x, y, z, yaw, over } = this;
    let w0 = 0,
      w1 = 0,
      w2 = 0;
    const m = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const tag = (i) => {
      const d = Q[i] - t,
        w = Math.exp((-d * d) / (2 * s * s));
      w0 += w;
      w1 += w * d;
      w2 += w * d * d;
      const v = [x[i], y[i], z[i], yaw[i], over[i]];
      for (let j = 0; j < 5; j++) {
        m[j] += w * v[j];
        m[j + 5] += w * d * v[j];
      }
    };
    for (let i = k; i >= a && t - Q[i] < 2.6 * s; i--) tag(i);
    for (let i = k + 1; i <= b && Q[i] - t < 2.6 * s; i++) tag(i);
    const det = w0 * w2 - w1 * w1,
      N = ['x', 'y', 'z', 'yaw', 'over'];
    for (let j = 0; j < 5; j++) {
      ud[N[j]] = det > 1e-9 ? (m[j] * w2 - m[j + 5] * w1) / det : m[j] / w0;
      ud['v' + N[j]] = det > 1e-9 ? (m[j + 5] * w0 - m[j] * w1) / det : 0;
    }
    return ud;
  }
  sne(x, z) {
    return this.T.visible(x, z);
  }
  /** Hvor er krop nummer i til tiden t? 0 = bækkenet, 2 = brystet, og skiene ligger fra 14, fem stykker hver, fra halen til snuden. */
  krop(t, i) {
    const k = this.find(t),
      n = Math.min(this.til[k], k + 1),
      d = this.t[n] - this.t[k],
      e = d > 1e-5 ? klem((t - this.t[k]) / d, 0, 1) : 0,
      a = this.o(k) + i * 7,
      b = this.o(n) + i * 7;
    return [0, 1, 2].map((q) => this.D[a + q] + (this.D[b + q] - this.D[a + q]) * e);
  }
  /** Hvor stor en del af billedet fra p mod m er dækket af noget helt tæt på? 0-1. */
  daekket(p, m) {
    const y0 = Math.atan2(m[0] - p[0], -(m[2] - p[2])),
      p0 = Math.atan2(m[1] - p[1], Math.hypot(m[0] - p[0], m[2] - p[2]));
    let n = 0;
    for (const v of [-0.8, -0.4, 0, 0.4, 0.8])
      for (const h of [-0.15, 0.2, 0.55])
        for (const d of [0.35, 0.7, 1.05, 1.4]) {
          const c = Math.cos(p0 + h) * d,
            x = p[0] + Math.sin(y0 + v) * c,
            y = p[1] + Math.sin(p0 + h) * d,
            z = p[2] - Math.cos(y0 + v) * c;
          if (y < this.sne(x, z) || this.iKlods(x, y, z)) {
            n++;
            break;
          }
        }
    return n / 15;
  }
  /** Er punktet inde i et rail, en boks eller pladen under dem? Svaret er, hvor langt det er under overkanten, ellers 0. plus = ekstra bredde. */
  iKlods(x, y, z, plus = 0) {
    for (const r of this.klodser) {
      const b = (r.tube ? 0.06 : r.hw) + plus;
      if (x < r.xmin - b || x > r.xmax + b || -z < r.smin - b || -z > r.smax + b) continue;
      const P = r.pts,
        n = P.length - 1,
        g = r.smax - r.smin > 1 ? klem(Math.round(((-z - r.smin) / (r.smax - r.smin)) * n), 0, n) : n >> 1;
      for (let i = Math.max(0, g - 6); i <= Math.min(n, g + 6); i++)
        if (P[i].y > y && (P[i].x - x) ** 2 + (P[i].z - z) ** 2 < (b + 0.1) ** 2) return P[i].y - y;
    }
    return 0;
  }
  /** Er der frit syn fra a til b? */
  frit(ax, ay, az, bx, by, bz) {
    const l = Math.hypot(bx - ax, by - ay, bz - az),
      n = klem(Math.ceil(l / 0.28), 4, 60);
    for (let i = 1; i < n; i++) {
      const k = i / n,
        x = ax + (bx - ax) * k,
        y = ay + (by - ay) * k,
        z = az + (bz - az) * k;
      if ((i % 3 === 0 && y < this.sne(x, z)) || this.iKlods(x, y, z)) return false;
    }
    return true;
  }

  /**
   * Vejen for et kamera, der kører med. Til hvert tidspunkt vælges, hvor det er om rytteren, og hvor højt det holdes, så der er frit syn til både krop og ski.
   * Alle tidspunkter afgøres på én gang (dynamisk programmering), så det skifter side i god tid og kun, når det kan betale sig.
   * Vinkler: 0 = lige bagved, 1,57 = ved siden af, 3,14 = foran. Minus er den anden side.
   */
  vej(
    a,
    b,
    { vinkler = [-1.15, -0.78, -0.4, 0, 0.4, 0.78, 1.15], bedst = 0.78, afst = 1.72, hoejde = 0.4, fri = 0 } = {},
  ) {
    const noegle = [a.toFixed(2), b.toFixed(2), vinkler, bedst, afst, hoejde, fri].join();
    if (this.veje.has(noegle)) return this.veje.get(noegle);
    const dt = 0.125,
      N = Math.max(2, Math.ceil((b - a) / dt) + 1),
      H = [0, 0.3, 0.7, 1.15, 1.7],
      nh = H.length,
      M = vinkler.length * nh,
      pris = new Float64Array(N * M),
      fra = new Int16Array(N * M),
      skift = new Float64Array(M * M);
    for (let m = 0; m < M; m++)
      for (let q = 0; q < M; q++) {
        const dv = Math.abs(vinkler[(q / nh) | 0] - vinkler[(m / nh) | 0]);
        skift[m * M + q] = dv * 0.55 + Math.max(0, dv - 0.45) * 9 + Math.abs(H[q % nh] - H[m % nh]) * 0.4;
      }
    for (let i = 0; i < N; i++) {
      const t = a + i * dt,
        c = this.glat(t, 0.1, _a),
        r = this.glat(t, 0.42, _b).yaw,
        luft = blid(0.12, 1.1, c.over);
      vinkler.forEach((v, vi) => {
        const w = r + Math.PI - v,
          x = c.x + Math.sin(w) * afst,
          z = c.z - Math.cos(w) * afst,
          s = this.sne(x, z);
        H.forEach((op, hi) => {
          const h = s + hoejde + op,
            y = bland(h, Math.max(h, c.y - 0.6 + op * 0.6), luft);
          let k = Math.abs(Math.abs(v) - bedst) * 0.5 + op * 0.55;
          if (!this.frit(x, y, z, c.x, c.y, c.z)) k += 4;
          if (!this.frit(x, y, z, c.x, c.y - 0.72, c.z)) k += 1.6;
          if (!this.frit(x, y, z, c.x, c.y + 0.6, c.z)) k += 2;
          if (this.iKlods(x, y - 0.12, z, 0.28))
            k += 9; // kameraet er ved at køre ind i noget
          else k += Math.min(1.6, this.iKlods(x, y - 0.1, z, 0.95)) * 1.5; // og en væg helt tæt på fylder det halve billede
          pris[i * M + vi * nh + hi] = k * dt;
        });
      });
      if (i)
        for (let m = 0; m < M; m++) {
          let bd = 1e9,
            bi = 0;
          for (let q = 0; q < M; q++) {
            const k = pris[(i - 1) * M + q] + skift[m * M + q];
            if (k < bd) {
              bd = k;
              bi = q;
            }
          }
          pris[i * M + m] += bd;
          fra[i * M + m] = bi;
        }
    }
    let m = 0;
    for (let q = 1; q < M; q++) if (pris[(N - 1) * M + q] < pris[(N - 1) * M + m]) m = q;
    const V = new Float64Array(N),
      O = new Float64Array(N),
      sum = pris[(N - 1) * M + m];
    for (let i = N - 1; i >= 0; i--) {
      V[i] = vinkler[(m / nh) | 0];
      O[i] = H[m % nh];
      m = fra[i * M + m];
    }
    const jaevn = (A, s) =>
        A.map((_, i) => {
          let q = 0,
            w = 0;
          for (let j = -9; j <= 9; j++) {
            const e = Math.exp((-j * j * dt * dt) / (2 * s * s));
            q += e * A[klem(i + j, 0, N - 1)];
            w += e;
          }
          return q / w;
        }),
      v = jaevn(V, 0.32),
      o = jaevn(O, 0.26),
      ud = { v: (t) => slaa(v, (t - a) / dt), op: (t) => slaa(o, (t - a) / dt), pris: sum / (N * dt), afst, hoejde };
    // Sneen under kameraet: det højeste sted lidt før og efter, og så udjævnet over lige så lang tid. Så er kameraet løftet, før en kant kommer, og når aldrig ned i den.
    // Højden regnes fra rytteren, for så er en jævn bakke bare et fast tal
    const st = 0.05,
      n = Math.ceil((b - a) / st) + 1,
      U = new Float64Array(n),
      R = new Float64Array(n),
      h = new Float64Array(n),
      l = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const [x, z, y, over] = ved(this, ud, a + i * st);
      R[i] = this.sne(x, z) - y;
      U[i] = over;
    }
    for (let i = 0; i < n; i++) {
      let W = 0;
      for (let j = -5; j <= 5; j++) {
        const w = 1 + Math.cos((j * Math.PI) / 6),
          c = klem(i + j, 0, n - 1);
        let hoej = -1e9;
        for (let q = -5; q <= 5; q++) hoej = Math.max(hoej, R[klem(c + q, 0, n - 1)]);
        h[i] += w * hoej;
        W += w;
      }
      h[i] /= W;
      W = 0;
      for (let j = -9; j <= 9; j++) {
        const w = 1 + Math.cos((j * Math.PI) / 10);
        l[i] += w * U[klem(i + j, 0, n - 1)];
        W += w;
      }
      l[i] /= W;
    }
    ud.sne = (t) => slaa(h, (t - a) / st);
    ud.luft = (t) => slaa(l, (t - a) / st);
    if (fri) this.#holdFri(ud, a, st, n, fri);
    this.veje.set(noegle, ud);
    return ud;
  }
  /** Kameraet går så tæt på, det må, og trækker sig kun, når en ski eller en hånd ellers kom nærmere end fri meter. Det begynder i god tid, så billedet ikke rykker. */
  #holdFri(ud, a, st, n, fri) {
    const A = new Float64Array(n),
      B = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const t = a + i * st,
        L = [];
      for (let q = 0; q < 24; q++) L.push(this.krop(t, q));
      let r = ud.afst;
      for (; r < ud.afst + 1.3; r += 0.07) {
        ud.a = () => r;
        const { p } = KAMERA.foelg(this, t, { vej: ud });
        if (L.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) > fri)) break;
      }
      A[i] = r;
    }
    for (let i = 0; i < n; i++) {
      let W = 0;
      for (let j = -8; j <= 8; j++) {
        const w = 1 + Math.cos((j * Math.PI) / 9);
        let m = 0;
        for (let q = -3; q <= 3; q++) m = Math.max(m, A[klem(i + j + q, 0, n - 1)]);
        B[i] += w * m;
        W += w;
      }
      B[i] /= W;
    }
    ud.a = (t) => slaa(B, (t - a) / st);
  }
}

/** Slår op i en række tal med en blød kurve imellem dem (kubisk B-spline), så farten aldrig springer. */
function slaa(A, q) {
  q = klem(q, 0, A.length - 1.001);
  const j = Math.floor(q),
    e = q - j,
    [f, g, h, l] = [j - 1, j, j + 1, j + 2].map((n) => A[klem(n, 0, A.length - 1)]);
  return (
    ((1 - e) ** 3 * f + (3 * e ** 3 - 6 * e * e + 4) * g + (-3 * e ** 3 + 3 * e * e + 3 * e + 1) * h + e ** 3 * l) / 6
  );
}
/** Stedet på vejen set ovenfra: [x, z, rytterens højde, hans højde over sneen, hans retning]. */
function ved(S, vej, t) {
  const c = S.glat(t, 0.15, _a),
    r = S.glat(t, 0.42, _b).yaw,
    a = r + Math.PI - vej.v(t),
    l = vej.a ? vej.a(t) : vej.afst;
  return [c.x + Math.sin(a) * l, c.z - Math.cos(a) * l, c.y, c.over, r];
}

/** Hånden på kameraet: langsom slingren og små ryk. t = tiden i optagelsen, så rystelserne også bliver langsomme i slowmotion. */
const haand = (t, f) =>
  Math.sin(t * 1.7 + f) * 0.5 +
  Math.sin(t * 3.1 + f * 2.3) * 0.3 +
  Math.sin(t * 7.3 + f * 4.1) * 0.13 +
  Math.sin(t * 12.7 + f * 1.7) * 0.07;

/** Et sted og et punkt at kigge på: { p, m, rul }. Alle tager sporet, tiden og kameraets egne tal. */
export const KAMERA = {
  /** En ven på ski med kameraet i strakt arm. vej = Spor.vej(). På sneen holder han det nede ved skiene. Letter rytteren, følger det med op under ham. */
  foelg(S, t, { vej, frem = 0.28, op = -0.02 }) {
    const [x, z, cy, , r] = ved(S, vej, t),
      oj = vej.op(t),
      h = cy + vej.sne(t) + vej.hoejde + oj,
      l = cy - 0.6 + oj * 0.6 - h, // i luften følger kameraet med op under ham
      y = Math.max(
        h + blid(0.1, 1.3, vej.luft(t)) * (l > 0.8 ? l : l > -0.8 ? (l + 0.8) ** 2 / 3.2 : 0),
        S.sne(x, z) + 0.12,
      ),
      m = S.glat(t, 0.06, _a);
    return {
      p: [x, y, z],
      m: [m.x + Math.sin(r) * frem, m.y + op - oj * 0.12, m.z - Math.cos(r) * frem],
      rul: klem(-S.glat(t, 0.4, _b).vyaw * 0.055, -0.14, 0.14),
    };
  },
  /** Kameraet sidder på snuden af den ene ski og kigger tilbage på ham. */
  snude(S, t, { ski = 0, trin = 0.022 }) {
    // middel over et par hundrededele: skien bøjer og ryster, og det må billedet ikke gøre
    const p = [0, 0, 0],
      f = [0, 0, 0],
      m = [0, 0, 0],
      j = S.find(t);
    let W = 0;
    for (let i = -4; i <= 4; i++) {
      const w = Math.exp(-i * i * 0.14),
        u = klem(t + i * trin, S.t[S.fra[j]], S.t[S.til[j]]), // ikke ind i løbet før eller efter
        n = S.krop(u, 18 + ski * 5),
        b = S.krop(u, 16 + ski * 5),
        c = S.krop(u, 2);
      W += w;
      for (let q = 0; q < 3; q++) {
        p[q] += w * n[q];
        f[q] += w * (n[q] - b[q]);
        m[q] += w * c[q];
      }
    }
    const l = Math.hypot(...f) || 1;
    for (let q = 0; q < 3; q++) {
      p[q] = p[q] / W + (f[q] / l) * 0.5;
      m[q] /= W;
    }
    p[1] = Math.max(p[1] + 0.2, S.sne(p[0], p[2]) + 0.12);
    m[1] -= 0.25;
    return { p, m, rul: 0 };
  },
  /** Oppefra, lidt bag ham. drej = hvor meget det drejer om ham i sekundet. */
  fugl(S, t, { hoejde = 6.2, bag = 2.8, drej = 0 }) {
    const c = S.glat(t, 0.3, _a),
      r = S.glat(t, 0.7, _b).yaw,
      v = r + Math.sin(t * drej) * 0.7;
    return {
      p: [c.x - Math.sin(v) * bag, c.y + hoejde, c.z + Math.cos(v) * bag],
      m: [c.x + Math.sin(r) * 0.6, c.y - 0.4, c.z - Math.cos(r) * 0.6],
      rul: 0,
    };
  },
  /** Helt nede ved skiene, til en almindelig linse. */
  ben(S, t, { vej, op = -0.72, frem = 0.1 }) {
    const k = KAMERA.foelg(S, t, { vej, frem, op });
    k.p[1] = Math.max(S.sne(k.p[0], k.p[2]) + 0.16, S.glat(t, 0.12, _a).y - 0.6 + vej.op(t) * 0.5);
    return k;
  },
  /** Et kamera, der er stillet et sted, og som drejer efter rytteren. traeg = hvor blødt det følger med. */
  fast(S, t, { p, maal, traeg = 0.1, op = 0, frem = 0 }) {
    if (maal) return { p, m: maal, rul: 0 };
    let x = 0,
      y = 0,
      z = 0,
      W = 0;
    for (let i = -4; i <= 4; i++) {
      const q = S.glat(t + (i * traeg) / 2 + frem, 0.05, _a),
        w = Math.exp(-i * i * 0.18),
        l = w / Math.hypot(q.x - p[0], q.y + op - p[1], q.z - p[2]);
      x += (q.x - p[0]) * l;
      y += (q.y + op - p[1]) * l;
      z += (q.z - p[2]) * l;
      W += w;
    }
    return { p, m: [p[0] + x / W, p[1] + y / W, p[2] + z / W], rul: 0 };
  },
};

/** Sætter kameraet: stedet, retningen, hånden på det og et ryk, når rytteren lander tæt på. uro = hvor urolig hånden er. */
export function saetKamera(cam, S, t, k, { uro = 1, fase = 0, skaev = 0 } = {}) {
  let ryk = 0;
  for (const [q, f] of S.slag) if (t >= q && t - q < 0.7) ryk += f * Math.exp(-(t - q) * 8) * Math.sin((t - q) * 52);
  const d = klem(Math.hypot(k.m[0] - k.p[0], k.m[1] - k.p[1], k.m[2] - k.p[2]) / 3, 0.6, 1),
    f = klem(cam.fov / 80, 0.16, 1); // en lang linse forstørrer rystelserne
  cam.position.set(...k.p);
  cam.position.x += haand(t, fase) * 0.018 * uro * d;
  cam.position.y += (haand(t, fase + 5) * 0.016 + ryk * 0.03) * uro * d;
  cam.position.z += haand(t, fase + 9) * 0.018 * uro * d;
  cam.up.set(0, 1, 0);
  cam.lookAt(...k.m);
  cam.rotateY(haand(t * 1.1, fase + 2) * 0.013 * uro * f);
  cam.rotateX((haand(t * 1.2, fase + 7) * 0.012 + ryk * 0.02) * uro * f);
  cam.rotateZ(k.rul + skaev + (haand(t * 0.8, fase + 3) * 0.02 + ryk * 0.012) * uro);
}

const _a = {},
  _b = {};
export { bland, blid, klem };
