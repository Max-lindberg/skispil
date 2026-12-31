import { BoxGeometry, BufferAttribute, BufferGeometry, ConeGeometry, Mesh } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, lerp, smooth } from '../core/math.js';
import { mulberry } from './traeer.js';

/**
 * Sne, der har lagt sig om tingene. Uden den står alt oven på sneen som legetøj: i virkeligheden graver vinden en grav foran en fod og lægger en hale bag den,
 * og sneen ligger op ad enhver væg. Driverne er tegnet med pistens egen sne og ender helt fladt, så man ikke kan se, hvor de begynder.
 */
export const VIND = [0.8, 0.6]; // den vej, vinden blæser, [x, z]. Samme vind har lagt rim på masterne og bygget drivne på kammene
const STYK = 64;

export class Driver {
  constructor(W) {
    this.W = W;
    this.rng = mulberry(5151);
    this.dele = new Map();
    const T = W.terrain;
    // den sne, man ser: samme regnestykke som nettet i world.js
    this.y = (x, z) => T.height(x, z, true) + T.powder(x, z);
  }
  #del(z) {
    const k = Math.floor(z / STYK);
    if (!this.dele.has(k)) this.dele.set(k, { p: [], i: [] });
    return this.dele.get(k);
  }
  /** En drive om en fod med radius r. R = hvor langt ud den når, h = højden i læ, plan = et træ: sneen regnes som et plan, for der er mange af dem. */
  fod(x, z, r, R, h, n = 13, plan = false) {
    const D = this.#del(z),
      k = D.p.length / 3,
      Q = [0, 0.1, 0.26, 0.5, 0.78, 1, 1.07],
      f = this.rng() * 6,
      g = this.rng() * 6;
    let y = this.y;
    if (plan) {
      const y0 = y(x, z),
        gx = (y(x + R, z) - y(x - R, z)) / (2 * R),
        gz = (y(x, z + R) - y(x, z - R)) / (2 * R),
        k2 = (y(x + R, z) + y(x - R, z) + y(x, z + R) + y(x, z - R) - 4 * y0) / (4 * R * R);
      y = (a, b) => y0 + gx * (a - x) + gz * (b - z) + k2 * ((a - x) ** 2 + (b - z) ** 2);
    }
    for (const q of Q)
      for (let j = 0; j < n; j++) {
        const a = (j / n) * 6.2832,
          s = Math.sin(a),
          c = Math.cos(a),
          lae = 0.5 + 0.5 * (s * VIND[0] + c * VIND[1]),
          e = r + (R - r) * (0.68 + 0.7 * lae * lae) * (1 + 0.1 * Math.sin(a * 3 + f)) * q,
          grav = 1 - (1 - lae) * 0.8 * Math.exp(-((q / 0.16) ** 2)),
          H = h * (0.5 + 0.8 * lae) * Math.max(0, 1 - q) ** 2 * (1 + 0.22 * Math.sin(a * 2 + g)) * grav,
          X = x + s * e,
          Z = z + c * e;
        D.p.push(X, y(X, Z) + H + (q > 1 ? -0.05 : 0.004), Z);
      }
    for (let i = 0; i < Q.length - 1; i++)
      for (let j = 0; j < n; j++) {
        const a = k + i * n + j,
          b = k + i * n + ((j + 1) % n);
        D.i.push(a, a + n, b, b, a + n, b + n);
      }
    // det, grenene har sluppet, ligger som klumper i en ring under kronen
    for (let i = plan ? 3 + Math.floor(this.rng() * 5) : 0; i > 0; i--) {
      const a = this.rng() * 6.2832,
        e = R * (0.6 + this.rng() * 0.75),
        m = 0.05 + this.rng() ** 2 * 0.17,
        X = x + Math.sin(a) * e,
        Z = z + Math.cos(a) * e,
        c = D.p.length / 3;
      D.p.push(X, y(X, Z) + m * 0.75, Z);
      for (let j = 0; j < 6; j++) {
        const b = j * 1.0472 + a,
          r = m * (0.8 + this.rng() * 0.6),
          px = X + Math.sin(b) * r,
          pz = Z + Math.cos(b) * r;
        D.p.push(px, y(px, pz) - 0.02, pz);
        D.i.push(c, c + 1 + j, c + 1 + ((j + 1) % 6));
      }
    }
  }
  /** En vold op ad en væg langs punkterne P = [[x, z], …]. d = siden (-1/1), b = væggens halve tykkelse, w = bredde, h = højde. */
  vold(P, d, b, w, h) {
    const E = P.length - 1,
      D = this.#del(P[0][1]),
      k = D.p.length / 3,
      Q = [0, 0.14, 0.36, 0.66, 1, 1.08],
      f = this.rng() * 6;
    P.forEach(([x, z], i) => {
      const [ax, az] = P[Math.max(0, i - 1)],
        [bx, bz] = P[Math.min(E, i + 1)],
        l = Math.hypot(bx - ax, bz - az) || 1,
        nx = ((az - bz) / l) * d,
        nz = ((bx - ax) / l) * d,
        op =
          clamp(0.5 + 0.35 * Math.sin(i * 0.9 + f) + 0.25 * Math.sin(i * 2.3 + f * 2), 0.12, 1) *
          smooth(0, 1.5, Math.min(i, E - i) + 0.35);
      for (const q of Q) {
        const e = b - 0.01 + w * (0.55 + 0.45 * op) * q,
          X = x + nx * e,
          Z = z + nz * e;
        D.p.push(X, this.y(X, Z) + h * op * Math.max(0, 1 - q) ** 2 + (q > 1 ? -0.04 : 0.004), Z);
      }
    });
    const m = Q.length;
    for (let i = 0; i < E; i++)
      for (let j = 0; j < m - 1; j++) {
        const a = k + i * m + j;
        D.i.push(a, a + m, a + 1, a + 1, a + m, a + m + 1);
      }
  }
  /** Giver stykkerne som [mesh, z fra, z til], så de kun tegnes på nært hold (Skov.naer) */
  tegn(til) {
    const ud = [];
    for (const [k, { p, i }] of this.dele) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
      g.setAttribute('dye', new BufferAttribute(new Float32Array(p.length / 3), 1));
      // alle trekanter skal vende opad, ellers tegnes sneen fra undersiden og bliver sort
      for (let j = 0; j < i.length; j += 3) {
        const [a, b, c] = [i[j] * 3, i[j + 1] * 3, i[j + 2] * 3];
        if ((p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]) < 0)
          [i[j + 1], i[j + 2]] = [i[j + 2], i[j + 1]];
      }
      g.setIndex(i);
      g.computeVertexNormals();
      const m = new Mesh(g, this.W.mRamp);
      m.receiveShadow = true;
      til.add(m);
      ud.push([m, k * STYK, (k + 1) * STYK]);
    }
    this.dele.clear();
    return ud;
  }
}

/** Et tykt lag sne på et fladt tag: rundt i kanten, hængende ud over den og ujævnt ovenpå. Midten ligger i (x, y, z), og y er tagets overside. */
export function snetag(b, d, h, x, y, z, fro = 1) {
  const nx = Math.max(4, Math.round(b / 0.8)),
    nz = Math.max(4, Math.round(d / 0.8)),
    g = new BoxGeometry(b, h, d, nx, 3, nz),
    P = g.attributes.position,
    f = mulberry(fro * 77 + 3)() * 9;
  for (let i = 0; i < P.count; i++) {
    let X = P.getX(i),
      Y = P.getY(i) / h + 0.5,
      Z = P.getZ(i);
    const kx = 1 - Math.abs(X) / (b / 2),
      kz = 1 - Math.abs(Z) / (d / 2),
      kant = Math.min(kx * b, kz * d) / 2, // meter ind fra kanten
      rund = Math.sqrt(clamp(1 - (1 - clamp(kant / (h * 1.1), 0, 1)) ** 2, 0, 1)),
      bul = 0.86 + 0.14 * Math.sin(X * 1.3 + f) * Math.sin(Z * 1.1 + f * 2) + 0.06 * Math.sin(X * 3.1 + Z * 2.3);
    const ud = 1 + (Y > 0.2 && Y < 0.8 ? 0.16 * h : 0) / Math.max(b, d); // bugen på kanten
    Y = Y > 0.9 ? lerp(0.62, 1, rund) * bul : Y * 0.72;
    P.setXYZ(i, x + X * ud, y + Y * h - (kant < 0.05 && Y < 0.1 ? 0.06 * (1 + Math.sin(X * 2 + Z)) : 0), z + Z * ud);
  }
  g.computeVertexNormals();
  return g;
}

/** Istapper langs en kant fra A til B ([x, y, z]). Lange og korte i flok. */
export function istapper(A, B, antal, lang, fro = 1) {
  const rng = mulberry(fro * 131 + 7),
    L = [];
  for (let i = 0; i < antal; i++) {
    const t = clamp(i / antal + (rng() - 0.5) * 0.06, 0, 1),
      l = lang * (0.18 + rng() ** 2.2 * 0.9) * (0.45 + 0.55 * Math.abs(Math.sin(t * 17 + fro))),
      g = new ConeGeometry(0.008 + l * 0.034, l, 5, 1, true)
        .rotateX(Math.PI)
        .translate(lerp(A[0], B[0], t), lerp(A[1], B[1], t) - l / 2, lerp(A[2], B[2], t) + (rng() - 0.5) * 0.03);
    g.deleteAttribute('uv');
    L.push(g);
  }
  return mergeGeometries(L);
}
