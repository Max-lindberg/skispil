import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Quaternion, Sphere, Vector3 } from 'three';

/**
 * Snorene fra hætten: to rigtige snore, der hænger i hvert sit hul, svinger med i spins og lægger sig oven på trøjen igen.
 * Hver er en kæde på 10 led, regnet i samme faldende system som tøjet (cloth.js). De koster ca. 0,03 ms pr. billede.
 */
const LED = 10,
  RUND = 7,
  TYK = 0.0031,
  _q = new Quaternion(),
  _v = new Vector3();

export class Snore {
  /** fast = de to huller i brystets egne koordinater, laengde = [venstre, højre] i meter. garment = overdelen, som snorene ligger på. */
  constructor(fast, laengde, garment, k = 1) {
    this.fast = fast.map((p) => new Vector3(...p));
    this.l = laengde.map((l) => l / (LED - 1));
    this.G = garment;
    this.x = new Float32Array(2 * LED * 3);
    this.p = new Float32Array(2 * LED * 3);
    // de punkter på trøjens forside, en snor kan røre
    const R = garment.rest;
    const foran = [];
    for (let i = 0; i < garment.n; i++)
      if (R[i * 3 + 2] < 0 && Math.abs(R[i * 3]) < 0.15 * k && R[i * 3 + 1] > 0.02 * k && R[i * 3 + 1] < 0.54 * k)
        foran.push(i);
    this.foran = Int32Array.from(foran);
    // rør med to ringe pr. led og en spids af metal
    const ringe = (this.ringe = (LED - 1) * 2 + 1),
      n = 2 * ringe * RUND,
      g = (this.geo = new BufferGeometry()),
      ix = [],
      D = new Float32Array(n * 4);
    for (let s = 0; s < 2; s++)
      for (let r = 0; r < ringe; r++)
        for (let j = 0; j < RUND; j++) {
          const a = (s * ringe + r) * RUND + j,
            b = (s * ringe + r) * RUND + ((j + 1) % RUND);
          D.set([r > ringe - 4 ? 1 : 0, r > ringe - 4 ? 1 : 0, -1, 0.02], a * 4);
          if (r < ringe - 1) ix.push(a, b, a + RUND, b, b + RUND, a + RUND);
          else if (j > 0 && j < RUND - 1) ix.push(a - j, a, b);
        }
    this.pos = new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage);
    this.nrm = new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nrm);
    g.setAttribute('del', new BufferAttribute(D, 4));
    g.setIndex(ix);
    g.boundingSphere = new Sphere(new Vector3(), 2);
    this.frisk = true;
    this.naer = new Int32Array(2 * LED);
    this.tur = 0;
  }
  /** env som i Garment.step. */
  step(dt, { S, com, g, air }) {
    const { x, p, G, foran } = this,
      X = G.x,
      N = G.K.un,
      o = 14, // brystet
      n = this.frisk ? 60 : Math.max(1, Math.min(4, Math.round(dt * 240))),
      h = this.frisk ? 1 / 120 : dt / n;
    _q.set(S[o + 3], S[o + 4], S[o + 5], S[o + 6]);
    for (let s = 0; s < 2; s++) {
      const b = s * LED * 3;
      _v.copy(this.fast[s]).applyQuaternion(_q);
      _v.set(_v.x + S[o] - com[0], _v.y + S[o + 1] - com[1], _v.z + S[o + 2] - com[2]);
      if (this.frisk)
        for (let i = 0; i < LED; i++) {
          x[b + i * 3] = p[b + i * 3] = _v.x;
          x[b + i * 3 + 1] = p[b + i * 3 + 1] = _v.y - i * this.l[s];
          x[b + i * 3 + 2] = p[b + i * 3 + 2] = _v.z;
        }
      // Det nærmeste punkt på trøjen for hvert led. Snoren flytter sig kun lidt pr. billede, så hvert led leder kun hvert femte billede
      const nær = this.naer;
      for (let i = 1; i < LED; i++) {
        if (!this.frisk && (i + s + this.tur) % 5) continue;
        const a = b + i * 3;
        let bedst = 1e9;
        for (const v of foran) {
          const d = (X[v * 3] - x[a]) ** 2 + (X[v * 3 + 1] - x[a + 1]) ** 2 + (X[v * 3 + 2] - x[a + 2]) ** 2;
          if (d < bedst) ((bedst = d), (nær[s * LED + i] = v));
        }
      }
      const luft = Math.exp(-1.6 * h),
        vind = 1 - Math.exp(-0.5 * h);
      for (let k = 0; k < n; k++) {
        x[b] = _v.x;
        x[b + 1] = _v.y;
        x[b + 2] = _v.z;
        for (let i = 1; i < LED; i++)
          for (let c = 0; c < 3; c++) {
            const a = b + i * 3 + c,
              f = (x[a] - p[a]) * luft + air[c] * vind * h + g[c] * h * h;
            p[a] = x[a];
            x[a] += f;
          }
        for (let t = 0; t < 5; t++) {
          for (let i = 1; i < LED; i++) {
            const a = b + i * 3,
              c = a - 3,
              dx = x[a] - x[c],
              dy = x[a + 1] - x[c + 1],
              dz = x[a + 2] - x[c + 2],
              l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6,
              f = (l - this.l[s]) / l,
              w = i === 1 ? 0 : 0.5;
            x[c] += dx * f * w;
            x[c + 1] += dy * f * w;
            x[c + 2] += dz * f * w;
            x[a] -= dx * f * (1 - w);
            x[a + 1] -= dy * f * (1 - w);
            x[a + 2] -= dz * f * (1 - w);
          }
          // oven på stoffet, og stoffet bremser
          for (let i = 1; i < LED; i++) {
            const a = b + i * 3,
              v = nær[s * LED + i] * 3,
              d = (x[a] - X[v]) * N[v] + (x[a + 1] - X[v + 1]) * N[v + 1] + (x[a + 2] - X[v + 2]) * N[v + 2],
              ind = 0.008 - d;
            if (ind <= 0 || ind > 0.09) continue;
            for (let c = 0; c < 3; c++) {
              x[a + c] += N[v + c] * ind;
              p[a + c] += N[v + c] * ind + (x[a + c] - p[a + c]) * 0.12;
            }
          }
        }
      }
    }
    this.frisk = false;
    this.tur++;
    this.#roer();
  }
  #roer() {
    const { x, ringe } = this,
      P = this.pos.array,
      Q = this.nrm.array,
      cr = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    for (let s = 0; s < 2; s++) {
      let ux = 1,
        uy = 0,
        uz = 0;
      for (let r = 0; r < ringe; r++) {
        const i = Math.min(LED - 2, r >> 1),
          t = r / 2 - i,
          b = s * LED,
          I = [Math.max(0, i - 1), i, i + 1, Math.min(LED - 1, i + 2)].map((q) => (b + q) * 3),
          c = [0, 1, 2].map((q) => cr(x[I[0] + q], x[I[1] + q], x[I[2] + q], x[I[3] + q], t)),
          d = [0, 1, 2].map((q) => x[I[2] + q] - x[I[1] + q]),
          l = Math.hypot(...d) || 1;
        // ringens to retninger bæres videre fra den forrige, så røret ikke vrider sig
        const k = (ux * d[0] + uy * d[1] + uz * d[2]) / (l * l);
        ux -= d[0] * k;
        uy -= d[1] * k;
        uz -= d[2] * k;
        const m = Math.hypot(ux, uy, uz) || 1;
        ux /= m;
        uy /= m;
        uz /= m;
        const vx = (d[1] * uz - d[2] * uy) / l,
          vy = (d[2] * ux - d[0] * uz) / l,
          vz = (d[0] * uy - d[1] * ux) / l,
          R = r > ringe - 4 ? TYK * 1.18 : TYK;
        for (let j = 0; j < RUND; j++) {
          const w = (j / RUND) * 6.28319,
            e = Math.cos(w),
            f = Math.sin(w),
            a = ((s * ringe + r) * RUND + j) * 3,
            nx = ux * e + vx * f,
            ny = uy * e + vy * f,
            nz = uz * e + vz * f;
          Q[a] = nx;
          Q[a + 1] = ny;
          Q[a + 2] = nz;
          P[a] = c[0] + nx * R;
          P[a + 1] = c[1] + ny * R;
          P[a + 2] = c[2] + nz * R;
        }
      }
    }
    this.pos.needsUpdate = this.nrm.needsUpdate = true;
  }
}
