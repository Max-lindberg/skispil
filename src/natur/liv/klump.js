import { BufferAttribute, BufferGeometry, Color, Matrix4, Vector3 } from 'three';

/** Former af trekanter med farve, ruhed og metal i hvert punkt. Alt det, der ikke er mennesker, er bygget af dem (ting.js og maskiner.js). */
const V = (x, y, z) => new Vector3(x, y, z),
  OP = V(0, 1, 0),
  c0 = new Color(),
  lin = (f) => {
    c0.set(f);
    return [c0.r, c0.g, c0.b];
  };
/** farve, ruhed, metal, lys (0 = intet, 1 = lamper og vinduer om natten) */
const S = (f, ru = 0.7, me = 0, ly = 0) => [...lin(f), ru, me, ly];
export const STOFFER = {
  sort: S('#1c1e22', 0.6),
  gummi: S('#17181a', 0.85),
  staal: S('#a4a9af', 0.35, 0.85),
  galv: S('#80858b', 0.5, 0.6),
  trae: S('#8a6540', 0.8),
  graat: S('#7d7468', 0.85),
  bambus: S('#c9a45c', 0.6),
  orange: S('#e8501a', 0.5),
  roed: S('#b3242c', 0.5),
  blaa: S('#1f55a5', 0.5),
  gul: S('#e0a81c', 0.5),
  hvid: S('#e8e6e0', 0.6),
  creme: S('#d8ccb2', 0.7),
  groen: S('#2c5b40', 0.6),
  reb: S('#d8562a', 0.8),
  papir: S('#f1ede4', 0.75),
  saek: S('#d9d4c6', 0.8),
  glas: S('#1a222b', 0.12, 0.5),
  rude: S('#2a2620', 0.15, 0.2, 1),
  lygte: S('#f4f1e8', 0.2, 0, 2),
  advarsel: S('#ff8a1a', 0.3, 0, 3),
  baglygte: S('#c01818', 0.3, 0, 2),
};

/** En klump under opbygning. `til` sætter, hvor det næste skal stå. */
export class Klump {
  constructor() {
    this.P = [];
    this.N = [];
    this.C = [];
    this.O = [];
    this.m = new Matrix4();
    this.v = V(0, 0, 0);
  }
  til(m) {
    this.m.copy(m);
    return this;
  }
  tri(a, b, c, s, na, nb, nc) {
    if (!na) {
      const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      na = nb = nc = n;
    }
    for (const [p, n] of [
      [a, na],
      [b, nb],
      [c, nc],
    ]) {
      this.v.copy(p).applyMatrix4(this.m);
      this.P.push(this.v.x, this.v.y, this.v.z);
      this.v.copy(n).transformDirection(this.m);
      this.N.push(this.v.x, this.v.y, this.v.z);
      this.C.push(s[0], s[1], s[2]);
      this.O.push(s[3], s[4], s[5]);
    }
  }
  fir(a, b, c, d, s) {
    this.tri(a, b, c, s);
    this.tri(a, c, d, s);
  }
  /** Kasse med midte (x, y, z) og hele mål. f = kantens affasning, så lyset fanger den. drej = [om x, om y, om z]. */
  kasse(x, y, z, w, h, d, s, { f = Math.min(w, h, d) * 0.12, drej } = {}) {
    const [a, b, c] = [w / 2, h / 2, d / 2],
      M = drej ? new Matrix4().makeRotationY(drej[1]).multiply(new Matrix4().makeRotationX(drej[0])).multiply(new Matrix4().makeRotationZ(drej[2])) : null, // prettier-ignore
      p = (i, j, k, n) => {
        // hjørnet af siden n (0 = x, 1 = y, 2 = z), trukket ind på de to andre led
        const q = V(i * (n === 0 ? a : a - f), j * (n === 1 ? b : b - f), k * (n === 2 ? c : c - f));
        return (M ? q.applyMatrix4(M) : q).add(_o.set(x, y, z));
      },
      T = [-1, 1];
    for (const e of T) {
      const R = e > 0;
      const F = (A, B, C, D) => (R ? this.fir(A, B, C, D, s) : this.fir(A, D, C, B, s));
      F(p(e, -1, 1, 0), p(e, -1, -1, 0), p(e, 1, -1, 0), p(e, 1, 1, 0));
      F(p(-1, e, 1, 1), p(1, e, 1, 1), p(1, e, -1, 1), p(-1, e, -1, 1));
      F(p(-1, -1, e, 2), p(1, -1, e, 2), p(1, 1, e, 2), p(-1, 1, e, 2));
      if (f > 0)
        for (const g of T) {
          const G = (A, B, C, D) => (e * g > 0 ? this.fir(A, B, C, D, s) : this.fir(A, D, C, B, s));
          G(p(e, g, 1, 0), p(e, g, -1, 0), p(e, g, -1, 1), p(e, g, 1, 1));
          G(p(1, e, g, 1), p(-1, e, g, 1), p(-1, e, g, 2), p(1, e, g, 2));
          G(p(e, 1, g, 2), p(e, -1, g, 2), p(e, -1, g, 0), p(e, 1, g, 0));
        }
    }
    return this;
  }
  /** Rør gennem punkterne L med radius r (et tal eller et pr. punkt). */
  roer(L, r, s, n = 8, luk = true) {
    const R = L.map((p, i) => {
      const t = L[Math.min(L.length - 1, i + 1)]
          .clone()
          .sub(L[Math.max(0, i - 1)])
          .normalize(),
        x = t.clone().cross(Math.abs(t.y) > 0.9 ? _x.set(1, 0, 0) : OP).normalize(), // prettier-ignore
        y = x.clone().cross(t),
        q = Array.isArray(r) ? r[i] : r;
      return Array.from({ length: n + 1 }, (_, j) => {
        const a = (j / n) * Math.PI * 2,
          e = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a));
        return [p.clone().addScaledVector(e, q), e];
      });
    });
    for (let i = 0; i < L.length - 1; i++)
      for (let j = 0; j < n; j++) {
        const [a, b, c, d] = [R[i][j], R[i][j + 1], R[i + 1][j], R[i + 1][j + 1]];
        this.tri(a[0], c[0], b[0], s, a[1], c[1], b[1]);
        this.tri(b[0], c[0], d[0], s, b[1], c[1], d[1]);
      }
    if (luk)
      for (const [i, h] of [
        [0, 0],
        [L.length - 1, 1],
      ])
        for (let j = 0; j < n; j++)
          h ? this.tri(L[i], R[i][j + 1][0], R[i][j][0], s) : this.tri(L[i], R[i][j][0], R[i][j + 1][0], s); // prettier-ignore
    return this;
  }
  /** Drejet form om y-aksen: P = [[radius, højde], …]. */
  drejet(P, s, n = 12, o = V(0, 0, 0)) {
    return this.roer(
      P.map(([, y]) => V(o.x, o.y + y, o.z)),
      P.map(([r]) => r),
      s,
      n,
    );
  }
  geometri() {
    const g = new BufferGeometry(),
      F = (a, k) => new BufferAttribute(Float32Array.from(a), k);
    g.setAttribute('position', F(this.P, 3));
    g.setAttribute('normal', F(this.N, 3));
    g.setAttribute('color', F(this.C, 3));
    g.setAttribute('aO', F(this.O, 3));
    return g;
  }
}
const _o = V(0, 0, 0),
  _x = V(1, 0, 0);

export { S as stof };
