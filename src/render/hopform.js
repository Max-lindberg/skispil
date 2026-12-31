import { BufferAttribute, BufferGeometry, Group, Int16BufferAttribute, Mesh } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DU, kantH, kantV, murKant, sted } from '../core/former.js';
import { clamp, lerp, rng, smooth } from '../core/math.js';
import { tileNoise } from './snow.js';

/**
 * Hoppene, som de ser ud, når en pistemaskine har skubbet sneen op, folk har skåret kanten til med skovle, og der er kørt på dem i en uge.
 * Fysikken kender kun de rene flader (terrain.js). Her lægges et net præcis på dem, og så flyttes det, man ikke kører på:
 *
 *   væggene      lag på 25-40 cm med hver sit fremspring, buler, stykker der er skredet ud, og en fod af løs sne
 *   kanterne     knækket af, rundet og bugtet i de yderste 35 cm
 *   læben        forsiden er skåret i hånden og hælder, hjørnerne er væk. Midt på er den, hvor fysikken siger
 *   brokker      klodser og smuld ved foden og langs kanterne
 *
 * Det, man kører på, ligger højst 1,5 cm fra fysikkens sne (tests/sim/hopflade.mjs). Alt regnes ud fra terrænets egne former, så en ny bane får det med.
 * Hvert hop har to net: et fint, når man er tæt på, og et groft.
 */
const LOFT = 0.005, // så meget ligger nettet over fysikkens sne, så bakken under det aldrig stikker igennem
  DYK = 0.013, // hvor hoppet er lavere end det her, er det bakkens egen sne, man ser
  KANT = 0.35, // så bred er den stribe langs en kant, ingen kører på
  NAER = 46, // meter fra hoppet, hvor det fine net tager over
  S = 22; // tal pr. punkt i det grove net, se `punkt`

/** Støj fra en tabel, ca. -1 til 1. Et ryk pr. hele tal. Der slås op i den et par millioner gange under indlæsningen. */
const N = 256,
  CEL = 16;
let tabel;
const st = (x, y) => {
  x *= CEL;
  y *= CEL;
  const i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j,
    r0 = (j & 255) << 8,
    r1 = ((j + 1) & 255) << 8,
    c0 = i & 255,
    c1 = (i + 1) & 255,
    p = tabel[r0 + c0] + (tabel[r0 + c1] - tabel[r0 + c0]) * a,
    q = tabel[r1 + c0] + (tabel[r1 + c1] - tabel[r1 + c0]) * a;
  return p + (q - p) * b;
};

const U = new Float64Array(S);
/**
 * Et punkt på nettet i felt (i, j), fu og fv inde i det, med alt det, der er flyttet. Svaret ligger i U:
 *   0-2 sted, 3-5 fladens egen retning, 6-7 udad fra væggen, 8 væg, 9 hvor langt kanten er brækket ind, 10 hvor meget den er rundet ned (m),
 *   11 løs sne ved foden (minus = en høj ydervæg), 12 højde over foden, 13 højde over bordets plan, 14 sted langs kanten, 15 skred, 16-19 til shaderen, 20 jordens fald udad, 21 læbens forside
 */
function punkt(G, i, fu, j, fv, fin) {
  const D = G.D,
    a = (i * G.C + j) * S,
    b = fv > 0 ? a + S : a,
    c = fu > 0 ? a + G.C * S : a,
    d = c + b - a,
    w3 = fu * fv,
    w2 = fu - w3,
    w1 = fv - w3,
    w0 = 1 - fu - w1;
  for (let k = 0; k < S; k++) U[k] = D[a + k] * w0 + D[b + k] * w1 + D[c + k] * w2 + D[d + k] * w3;
  const vaeg = U[8],
    ind = U[9],
    ned = U[10],
    fod = U[11],
    front = U[21];
  if (vaeg + ind + ned + front === 0 && fod === 0) return 0;
  const A = U[14] + G.fro,
    q = U[13],
    hf = U[12],
    sl = U[15];
  let o = 0,
    y = 0;
  if (vaeg > 0) {
    // hvert lag, maskinen har skubbet op, stikker sit eget stykke ud, og fugen imellem dem er smuldret
    const l = q / 0.34 + 0.8 * st(A * 0.07 + 3.1, 0.7) + 0.16 * st(A * 0.6, 5.3),
      li = Math.floor(l),
      lf = l - li,
      fuge = 1 - Math.min(1, lf * 4, (1 - lf) * 4),
      her = clamp(0.55 + 1.3 * st(A * 0.21 + li * 5.7, 8.1), 0, 1); // de fleste fuger kan kun ses nogle steder
    if (U[19] > 2.5) U[17] = l; // shaderen maler de samme lag
    o +=
      vaeg *
      (0.13 * st(A * 0.11, q * 0.14 + 2.2) +
        0.085 * her * st(A * 0.33 + li * 3.71, li * 1.93 + 0.5) -
        0.05 * fuge * her +
        0.045 * st(A * 1.1, q * 1.3) +
        (fin ? 0.03 * st(A * 3.1, q * 3.7) : 0));
  }
  if (front > 0)
    o += front * (0.012 + 0.05 * Math.abs(st(A * 0.9, q * 1.1)) + (fin ? 0.03 * Math.abs(st(A * 3.7, q * 4.3)) : 0));
  if (fod < 0) {
    const H = 0.75 + 0.55 * st(A * 0.19, 11.3) + 0.5 * sl;
    if (hf < H) {
      const t = 1 - Math.max(0, hf) / H,
        n = Math.max(0, 0.42 + 1.1 * st(A * 0.15 + 7.7, 1.9) + 0.35 * st(A * 0.9, 3.7));
      o -= fod * (0.1 + 0.5 * n + 0.6 * sl) * t * Math.sqrt(t);
    }
  } else if (fod > 0) {
    const n = Math.max(0, 0.45 + 1.2 * st(A * 0.47, 6.1));
    o += Math.min(0.24, fod * fod * 0.3 * n);
    y += fod * (1 - fod) * 0.55 * n * (1 + st(A * 2.3, q));
  }
  if (ind > 0) o -= ind * (0.02 + 0.09 * Math.max(0, 0.35 + st(A * 0.31, 9.7)) + 0.035 * st(A * 1.7, 4.4) + 0.3 * sl);
  if (ned > 0) y -= ned * (1 + 0.8 * st(A * 1.3, 2.9)) + ind * sl * 0.2;
  U[0] += U[6] * o;
  U[2] += U[7] * o;
  U[1] += y + U[20] * o * Math.max(0, 1 - hf);
  return Math.min(1, (vaeg + ind + front + Math.abs(fod)) * 4 + ned * 30);
}

/** Klodser og smuld. Store er kantede, små er bare korn. */
class Brokker {
  constructor(fro) {
    this.r = rng(fro);
    this.p = [];
    this.n = [];
    this.i = [];
  }
  put(x, y, z, m) {
    const { p, n, i, r } = this,
      k = p.length / 3,
      a = r() * 6.2832,
      c = Math.cos(a),
      s = Math.sin(a),
      h = (r() - 0.5) * 0.9,
      sx = m * (0.75 + 0.6 * r()),
      sy = m * (0.5 + 0.4 * r()),
      sz = m * (0.6 + 0.4 * r());
    if (m < 0.075) {
      for (const [u, v, w] of OKTA) {
        const X = u * sx * (0.7 + 0.6 * r()),
          Z = w * sz * (0.7 + 0.6 * r());
        p.push(x + X * c - Z * s, y + v * sy, z + X * s + Z * c);
        const l = 1 / Math.hypot(u, v + 0.35, w);
        n.push((u * c - w * s) * l, (v + 0.35) * l, (u * s + w * c) * l);
      }
      for (const t of OKTA_I) i.push(k + t);
      return;
    }
    const P = HJOERNER.map(([u, v, w]) => {
      const e = 0.6 + 0.7 * r(),
        X = u * sx * e * (v > 0 ? 0.7 : 1),
        Y = v * sy * (0.45 + 0.9 * r()) + X * h,
        Z = w * sz * (0.6 + 0.7 * r()) * (v > 0 ? 0.75 : 1);
      return [x + X * c - Z * s, y + Y, z + X * s + Z * c];
    });
    SIDER.forEach((q) => {
      const [A, B, C, D] = q.map((e) => P[e]),
        ux = C[0] - A[0],
        uy = C[1] - A[1],
        uz = C[2] - A[2],
        vx = D[0] - B[0],
        vy = D[1] - B[1],
        vz = D[2] - B[2];
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const l = 1 / (Math.hypot(nx, ny, nz) || 1),
        o = p.length / 3;
      for (const e of [A, B, C, D]) {
        // hjørnerne er slidt runde: en smule af retningen peger væk fra midten
        const kx = e[0] - x,
          ky = e[1] - y,
          kz = e[2] - z,
          kl = 0.45 / (Math.hypot(kx, ky, kz) || 1),
          mx = nx * l + kx * kl,
          my = ny * l + ky * kl,
          mz = nz * l + kz * kl,
          ml = 1 / Math.hypot(mx, my, mz);
        p.push(...e);
        n.push(mx * ml, my * ml, mz * ml);
      }
      i.push(o, o + 1, o + 2, o, o + 2, o + 3);
    });
  }
}
const HJOERNER = [-1, 1].flatMap((v) => [
    [-1, v, -1],
    [1, v, -1],
    [1, v, 1],
    [-1, v, 1],
  ]),
  SIDER = [
    [4, 7, 6, 5],
    [0, 4, 5, 1],
    [1, 5, 6, 2],
    [2, 6, 7, 3],
    [3, 7, 4, 0],
  ], // bunden ligger i sneen
  OKTA = [
    [1, 0, 0],
    [0, 0, 1],
    [-1, 0, 0],
    [0, 0, -1],
    [0, 1, 0],
    [0, -0.6, 0],
  ],
  OKTA_I = [4, 1, 0, 4, 2, 1, 4, 3, 2, 4, 0, 3, 5, 0, 1, 5, 1, 2, 5, 2, 3, 5, 3, 0];

/**
 * Fra det grove net til trekanter. Felter, hvor noget er flyttet, deles op, når `fin` er sat. Resten er ét felt, for en ren flade bliver ikke pænere af flere punkter.
 * Rækkerne går ned ad bakken, og søjlerne går fra venstre mod højre.
 */
function net(G, fin, brokker, mindst) {
  const { D, R, C } = G,
    NR = new Uint8Array(R - 1).fill(1),
    NC = new Uint8Array(C - 1).fill(1);
  if (fin) {
    for (let i = 0; i < R - 1; i++)
      NR[i] = G.stejl[i] ? 5 : clamp(Math.round((G.u[i + 1] - G.u[i]) / (G.u[i] > G.blod ? 0.55 : 0.25)), 1, 4);
    for (let j = 0; j < C - 1; j++) {
      let l = 0;
      for (let i = 0; i < R; i += 3) {
        const a = (i * C + j) * S;
        l = Math.max(l, Math.hypot(D[a + S] - D[a], D[a + S + 1] - D[a + 1], D[a + S + 2] - D[a + 2]));
      }
      NC[j] = clamp(Math.round(l / 0.3), 1, 5);
    }
  }
  const r0 = new Int32Array(R),
    c0 = new Int32Array(C);
  for (let i = 1; i < R; i++) r0[i] = r0[i - 1] + NR[i - 1];
  for (let j = 1; j < C; j++) c0[j] = c0[j - 1] + NC[j - 1];
  const B = c0[C - 1] + 1,
    plads = new Int32Array((r0[R - 1] + 1) * B).fill(-1);
  let max = 0,
    antal = 0;
  const flyttet = (k) => D[k + 8] || D[k + 9] || D[k + 10] || D[k + 11] || D[k + 21],
    del = new Uint8Array((R - 1) * (C - 1));
  for (let i = 0; i < R - 1; i++)
    for (let j = 0; j < C - 1; j++) {
      const k = (i * C + j) * S,
        f = fin && (flyttet(k) || flyttet(k + S) || flyttet(k + C * S) || flyttet(k + C * S + S));
      del[i * (C - 1) + j] = f ? 1 : 0;
      const n = f ? NR[i] * NC[j] : 1;
      max += f ? (NR[i] + 1) * (NC[j] + 1) : 4;
      antal += n;
    }
  const bp = brokker ? brokker.p.length / 3 : 0;
  let P = new Float32Array((max + bp) * 3),
    Q = new Float32Array((max + bp) * 3),
    W = new Float32Array(max),
    H = new Int16Array((max + bp) * 4),
    I = new Uint32Array(antal * 6 + (brokker?.i.length ?? 0)),
    v = 0,
    q = 0;
  const hent = (i, a, j, b, nr, nc) => {
    if (a === nr) ((i += 1), (a = 0));
    if (b === nc) ((j += 1), (b = 0));
    const k = (r0[i] + a) * B + c0[j] + b;
    if (plads[k] >= 0) return plads[k];
    // forsiden af en læbe deles tættest øverst, så kanten står skarpt
    const t = G.stejl[i] && a ? FORSIDE[a] : a / nr;
    W[v] = punkt(G, i, t, j, b / nc, fin);
    P[v * 3] = U[0];
    P[v * 3 + 1] = U[1];
    P[v * 3 + 2] = U[2];
    // fladens egen retning gemmes foreløbig her. Den bruges, hvor intet er flyttet
    Q[v * 3] = U[3];
    Q[v * 3 + 1] = U[4];
    Q[v * 3 + 2] = U[5];
    for (let e = 0; e < 4; e++) H[v * 4 + e] = clamp(U[16 + e] * 100, -32000, 32000);
    return (plads[k] = v++);
  };
  for (let i = 0; i < R - 1; i++)
    for (let j = 0; j < C - 1; j++) {
      const f = del[i * (C - 1) + j],
        nr = f ? NR[i] : 1,
        nc = f ? NC[j] : 1;
      let e = 0;
      for (let a = 0; a <= nr; a++) for (let b = 0; b <= nc; b++) FELT[e++] = hent(i, a, j, b, nr, nc);
      for (let a = 0; a < nr; a++)
        for (let b = 0; b < nc; b++) {
          const p = a * (nc + 1) + b,
            n = p + nc + 1;
          I[q] = FELT[p];
          I[q + 1] = I[q + 3] = FELT[p + 1];
          I[q + 2] = I[q + 5] = FELT[n];
          I[q + 4] = FELT[n + 1];
          q += 6;
        }
    }
  // retninger: målt på nettet, hvor sneen er flyttet, og ellers fladens egen
  const M = new Float32Array(v * 3);
  for (let k = 0; k < q; k += 3) {
    const a = I[k] * 3,
      b = I[k + 1] * 3,
      c = I[k + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2],
      nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    for (const e of [a, b, c]) {
      M[e] += nx;
      M[e + 1] += ny;
      M[e + 2] += nz;
    }
  }
  for (let k = 0; k < v; k++) {
    const e = k * 3,
      l = W[k] / (Math.hypot(M[e], M[e + 1], M[e + 2]) || 1),
      r = 1 - W[k],
      x = Q[e] * r + M[e] * l,
      y = Q[e + 1] * r + M[e + 1] * l,
      z = Q[e + 2] * r + M[e + 2] * l,
      n = 1 / (Math.hypot(x, y, z) || 1);
    Q[e] = x * n;
    Q[e + 1] = y * n;
    Q[e + 2] = z * n;
  }
  if (brokker) {
    // langt væk tegnes kun de store
    const o = v;
    P.set(brokker.p, v * 3);
    Q.set(brokker.n, v * 3);
    for (let k = v; k < v + bp; k++) H[k * 4 + 3] = -100;
    for (let k = 0; k < brokker.i.length; k++) I[q++] = brokker.i[k] + o;
    v += bp;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(P.slice(0, v * 3), 3));
  g.setAttribute('normal', new BufferAttribute(Q.slice(0, v * 3), 3));
  g.setAttribute('hop', new Int16BufferAttribute(H.slice(0, v * 4), 4));
  g.setIndex(new BufferAttribute(I.slice(0, q), 1));
  return g;
}
const FORSIDE = [0, 0.05, 0.18, 0.42, 0.7],
  FELT = new Int32Array(64);

/** Fladens egen retning i hvert punkt af det grove net, målt på naboerne. */
function retninger(G) {
  const { D, R, C } = G;
  for (let i = 0; i < R; i++)
    for (let j = 0; j < C; j++) {
      const k = (i * C + j) * S,
        a = (Math.max(0, i - 1) * C + j) * S,
        b = (Math.min(R - 1, i + 1) * C + j) * S,
        c = (i * C + Math.max(0, j - 1)) * S,
        d = (i * C + Math.min(C - 1, j + 1)) * S,
        ux = D[d] - D[c],
        uy = D[d + 1] - D[c + 1],
        uz = D[d + 2] - D[c + 2],
        vx = D[b] - D[a],
        vy = D[b + 1] - D[a + 1],
        vz = D[b + 2] - D[a + 2],
        nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx,
        l = 1 / (Math.hypot(nx, ny, nz) || 1);
      D[k + 3] = nx * l;
      D[k + 4] = ny * l;
      D[k + 5] = nz * l;
    }
}

/** Steder langs en side, hvor et stykke af kanten er skredet ned. Giver en funktion af stedet langs siden, 0-1. */
function skred(r, fra, til, hver) {
  const L = Array.from({ length: Math.max(0, Math.round((til - fra) / hver)) }, () => [
    lerp(fra, til, r()),
    0.45 + r() * 0.8,
    0.35 + 0.65 * r(),
  ]);
  return (u) => L.reduce((m, [s, b, k]) => Math.max(m, k * Math.exp(-2 * ((u - s) / b) ** 2)), 0);
}

/**
 * Et hop skåret i ét stykke: afsættene, bordet, landingen og væggene. Giver { naer, fjern, boks }, eller null, hvis formen er en, den ikke kender.
 */
function klods(W, F) {
  const T = W.terrain,
    L = T.laeber.filter((k) => k.gr === F.gr);
  if (F.R || !L.length || L.some((k) => !k.mur)) return null;
  const B = L.map((k) => {
      const dx = k.x0 - F.x0,
        ds = k.s0 - F.s0,
        du = dx * F.n + ds * F.c,
        dv = dx * F.c - ds * F.n;
      return { k, du, a: k.a0 + dv, b: k.b0 + dv, u0: du + k.L - k.Lk, u1: du + k.L };
    }).sort((p, q) => p.a - q.a),
    foerst = B[0],
    sidst = B[B.length - 1];
  if (!foerst.k.mur[0] || !sidst.k.mur[1]) return null;
  const fro = Math.abs(Math.round(F.x0 * 13 + F.s0 * 7)) + 1,
    r = rng(fro),
    vm = (F.a0 + F.b0) / 2,
    jord = (x, s) => {
      const h = T.bund(x, s);
      return (T.kl === F ? T.h0 : h) + T.powder(x, -s);
    },
    // lige efter T.ground(x, s) ved terrænet allerede, hvad der ligger under klodsen. Det sparer hvert andet opslag
    under = (x, s) => (T.kl === F ? T.h0 + T.powder(x, -s) : jord(x, s)),
    kant = (h, u) => {
      const q = h ? sidst : foerst;
      if (u > q.u1) return h ? kantH(F, u) : kantV(F, u);
      const m = murKant(q.k, h, Math.max(0, u - q.du));
      return h ? q.b + m : q.a - m;
    },
    daek = (u) => (u <= 0 ? F.Y[0] - F.fald * u : F.Y[Math.min(F.Y.length - 1, Math.round(u / DU))]);
  // landingen slutter, hvor den er gledet helt ned i bakken
  let slut = F.U;
  for (let a = F.kn, b = F.U, q = 0; q < 18; q++) {
    const m = (a + b) / 2,
      [x, s] = sted(F, m, vm);
    if (T.egen(F, x, s) - jord(x, s) > LOFT) a = m;
    else b = m;
    slut = b;
  }
  // rækkerne ned ad bakken: tættest ved læberne og over knækket
  const saer = new Set();
  for (const { u1 } of B)
    for (const e of [-0.5, -0.22, -0.1, -0.03, -1e-3, 0.012, 0.22, 0.4, 1.2])
      saer.add(Math.round((u1 + e) * 1e4) / 1e4);
  const u = [...saer],
    start = Math.min(...B.map((q) => q.u0)) - 0.4,
    lip = Math.max(...B.map((q) => q.u1));
  // så lange felter, som buen tillader: hver bane måles for hver 20 cm, og imellem to rækker må ingen af dem ligge mere end 4 mm fra den lige linje
  const M = Math.ceil((slut - start) / 0.2) + 1,
    hoej = [...B.map((q) => (q.a + q.b) / 2), foerst.a + 0.6, sidst.b - 0.6].map((v) =>
      Float32Array.from({ length: M }, (_, i) => T.ground(...sted(F, start + i * 0.2, v))),
    );
  for (let i = 0; i < M - 1;) {
    const a = start + i * 0.2;
    if (!u.some((q) => Math.abs(q - a) < 0.09)) u.push(a);
    let n = Math.min(a < lip ? 3 : 7, M - 1 - i);
    while (
      n > 1 &&
      hoej.some((h) => {
        for (let m = 1; m < n; m++) if (Math.abs(h[i + m] - lerp(h[i], h[i + n], m / n)) > 0.004) return true;
      })
    )
      n--;
    i += n;
  }
  u.push(slut, slut + 0.4);
  u.sort((a, b) => a - b);
  const R = u.length,
    stejl = u.map((q) => B.some((b) => Math.abs(q - b.u1 + 1e-3) < 2e-4));
  // søjlerne: væg, kant, baner med trinene imellem dem, kant, væg
  const VAEG = [1, 1, 0.88, 0.72, 0.54, 0.36, 0.18, 0],
    TRIN = [-1.02, -0.78, -0.55, -KANT, -0.12, 0],
    K = [];
  VAEG.forEach((q, i) => K.push({ v: -1, q, sk: i === 0 }));
  K.push({ v: -1, rund: 0.35 }, { v: -1, e: 0 }, { v: -1, e: 0.12 }, { v: -1, e: KANT });
  B.forEach((b, nr) => {
    const fra = nr ? (r) => b.a + 1.12 : (q) => q.kv + KANT,
      til = b === sidst ? (q) => q.kh - KANT : () => b.b - 1.02,
      n = Math.max(2, Math.ceil((b.b - b.a) / 1.9)); // på tværs er en bane helt plan
    for (let i = 1; i < n; i++) K.push({ v: 0, f: (q) => lerp(fra(q), til(q), i / n) });
    if (b === sidst) return;
    const c = B[nr + 1];
    TRIN.forEach((e) => K.push({ v: 0, trin: nr, e: -e, f: () => b.b + e, hoejre: false }));
    [0, 0.15, 0.4, 0.65, 0.9, 1.12].forEach((e) => K.push({ v: 0, trin: nr, e, f: () => c.a + e, hoejre: true }));
  });
  K.push({ v: 1, e: KANT }, { v: 1, e: 0.12 }, { v: 1, e: 0 }, { v: 1, rund: 0.35 });
  [...VAEG].reverse().forEach((q, i) => K.push({ v: 1, q, sk: i === VAEG.length - 1 }));
  const C = K.length,
    D = new Float32Array(R * C * S),
    G = { D, R, C, u, stejl, blod: F.kn + 4, fro: (fro * 0.618) % 97 },
    sl = [0, 1].map(() => skred(r, start + 7, F.kn + 4, 8)),
    sidste = [0, 0],
    hjoerne = B.map(() => [0.35 + r() * 0.65, 0.35 + r() * 0.65]);
  let x0 = 1e9,
    x1 = -1e9;
  for (let i = 0; i < R; i++) {
    const w = u[i],
      dk = daek(w),
      ro = { kv: kant(0, w), kh: kant(1, w) },
      bloed = lerp(1, 0.22, smooth(F.kn - 1, F.kn + 10, w)), // ned ad landingen er skulderen blød, og dér kan man køre ud over den
      foede = [0, 1].map((h) => {
        // foden: dér, hvor væggen er gledet ned i bakken
        const k = h ? ro.kh : ro.kv,
          d = h ? 1 : -1,
          over = (e) => {
            const [x, s] = sted(F, w, k + d * e);
            return T.ground(x, s) + T.powder(x, -s) - under(x, s);
          };
        // den ligger næsten samme sted som i rækken før
        let a = Math.max(0, sidste[h] - 0.3),
          b = a + 0.6;
        while (a > 0 && over(a) <= LOFT) ((b = a), (a = Math.max(0, a - 0.6)));
        while (b < F.ud + 14 && over(b) > LOFT) ((a = b), (b += 0.6));
        for (let q = 0; q < 7; q++) {
          const m = (a + b) / 2;
          if (over(m) > LOFT) a = m;
          else b = m;
        }
        sidste[h] = b;
        const [x, s] = sted(F, w, k + d * b),
          [xe, se] = sted(F, w, k),
          [xu, su] = sted(F, w, k + d * (b + 1)),
          y = jord(x, s);
        return {
          b,
          y,
          rund: Math.min(b * 0.6, lerp(F.er, 2.5, smooth(F.kn - 2, F.kn + 26, w))),
          H: T.ground(xe, se) - y,
          fald: clamp(jord(xu, su) - y, -0.5, 0.5),
          sl: sl[h](w),
        };
      }),
      ende = w > slut;
    for (let j = 0; j < C; j++) {
      const c = K[j],
        k = (i * C + j) * S,
        h = c.v > 0 ? 1 : 0,
        f = foede[h];
      let v, e;
      if (c.v) {
        // e = afstand fra kanten: plus er ned ad væggen, minus er ind over bordet
        e = c.e !== undefined ? -c.e : c.rund !== undefined ? f.rund * c.rund : lerp(f.rund, f.b, c.q);
        v = h ? ro.kh + e : ro.kv - e;
      } else v = c.f(ro);
      const [x, s] = sted(F, w, v),
        paa = c.q === 1 ? 0 : T.ground(x, s), // foden er fundet ovenfor
        g = c.v && e > 0 ? T.powder(x, -s) : 0;
      let y = paa + g + LOFT;
      if (c.q === 1) y = f.y + (c.sk ? -0.35 : 0);
      else {
        // hvor sneen går over i bakken, dykker nettet en smule, så der ikke er en kant
        const rel = c.v || w < start + 5 || w > F.kn + 8 ? paa + g - under(x, s) : 1;
        if (rel < DYK) y -= 0.022 * (1 - smooth(0.002, DYK, rel));
      }
      if (ende) y = jord(x, s) - 0.3;
      D[k] = x + (c.sk ? (h ? 1 : -1) * 0.12 * F.c : 0);
      D[k + 1] = y;
      D[k + 2] = -s;
      D[k + 13] = y - dk;
      D[k + 14] = w + 0.73 * v;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      // hvilken bane er vi på? Bagved læben er det bordet
      const b = B.find((q) => v <= q.b + 0.05) ?? sidst,
        bane = w <= b.u1;
      if (bane) {
        const va = b === foerst ? ro.kv : b.a,
          vb = b === sidst ? ro.kh : b.b;
        D[k + 16] = b.u1 - w;
        D[k + 17] = v - (b.a + b.b) / 2;
        D[k + 18] = Math.min(v - va, vb - v);
        D[k + 19] = 1;
      } else {
        D[k + 16] = w - F.kn;
        D[k + 17] = v - vm;
        D[k + 18] = Math.min(v - ro.kv, ro.kh - v);
        D[k + 19] = 2;
      }
      if (ende) continue;
      if (c.v) {
        const d = h ? 1 : -1,
          hs = smooth(0.12, 0.9, f.H) * bloed;
        D[k + 6] = d * F.c;
        D[k + 7] = d * F.n; // z er minus s
        D[k + 15] = f.sl * hs;
        if (e >= 0) {
          D[k + 8] = hs * smooth(0, 0.3, e) + 1e-4;
          D[k + 9] = hs * (1 - smooth(0, 1.1, e));
          D[k + 10] = hs * 0.05 * (1 - smooth(0, 0.3, e));
          D[k + 11] = -smooth(0.1, 1.3, f.H) * bloed;
          D[k + 12] = c.q === 1 ? 0 : y - f.y;
          if (e > 0.01 && f.H > 0.4) {
            // på væggen skal shaderen kende højden over foden: dér er der snavs
            D[k + 16] = D[k + 12];
            D[k + 19] = 3;
          }
          D[k + 20] = f.fald;
        } else if (e > -KANT) {
          D[k + 9] = hs * 0.6;
          D[k + 10] = hs * 0.014;
          D[k + 12] = 9;
        } else D[k + 12] = 9;
      } else D[k + 12] = 9;
      if (c.trin !== undefined && w <= Math.max(B[c.trin].u1, B[c.trin + 1].u1)) {
        // trinet mellem to baner. Den højeste har kanten, og den laveste får det, der falder ned
        const p = B[c.trin],
          q = B[c.trin + 1],
          h1 = T.ground(...sted(F, w, p.b)),
          h2 = T.ground(...sted(F, w, q.a)),
          hs = smooth(0.06, 0.5, Math.abs(h1 - h2)) * (w <= Math.min(p.u1, q.u1) ? 1 : 0.5),
          oeverst = h1 > h2 !== c.hoejre,
          d = h1 > h2 ? 1 : -1;
        if (hs > 0 && c.e < KANT + 0.06) {
          D[k + 6] = d * F.c;
          D[k + 7] = d * F.n;
          if (oeverst) {
            D[k + 9] = hs * (c.e < 0.01 ? 0.8 : c.e < 0.2 ? 0.4 : 0);
            D[k + 10] = hs * (c.e < 0.01 ? 0.04 : c.e < 0.2 ? 0.01 : 0);
            D[k + 8] = c.e < 0.01 ? hs * 0.2 : 0;
          } else {
            D[k + 11] = hs * (c.e < 0.01 ? 1 : c.e < 0.2 ? 0.5 : 0) * 0.8;
            D[k + 8] = c.e < 0.01 ? hs * 0.4 : 0;
          }
        }
      }
      // læben: rundet af skiene, og hjørnerne er væk
      const q = B.findIndex((g) => v >= g.a - 0.06 && v <= g.b + 0.06);
      for (let m = 0; m < B.length; m++) {
        const g = B[m],
          yder = (m === 0 && c.v < 0) || (m === B.length - 1 && c.v > 0);
        if (m !== q && !(yder && e <= 0.6)) continue;
        const a = w - g.u1;
        if (a < -0.2 || a > 0.55) continue;
        const ka = Math.min(v - g.a, g.b - v),
          hj = smooth(0.6, 0, ka) * hjoerne[m][v > (g.a + g.b) / 2 ? 1 : 0];
        if (a < 0) {
          const t = a > -0.01 ? 1 : a > -0.05 ? 0.5 : 0.12;
          D[k + 10] += t * (0.009 + 0.16 * hj * hj);
          if (t === 1) {
            D[k + 21] = 0.6;
            if (!D[k + 6] && !D[k + 7]) {
              D[k + 6] = F.n;
              D[k + 7] = -F.c;
            }
          }
        } else if (!c.v) {
          D[k + 11] = a < 0.1 ? 1 : a < 0.3 ? 0.5 : 0;
          D[k + 21] = a < 0.1 ? 0.6 : 0;
          D[k + 6] = F.n;
          D[k + 7] = -F.c;
          D[k + 12] = 0;
        }
      }
    }
  }
  retninger(G);
  const br = new Brokker(fro * 3),
    store = new Brokker(fro * 5),
    raekke = (w) => {
      let a = 0,
        b = R - 2;
      while (a < b) {
        const m = (a + b + 1) >> 1;
        if (u[m] <= w) a = m;
        else b = m - 1;
      }
      return [a, clamp((w - u[a]) / (u[a + 1] - u[a]), 0, 0.999)];
    },
    ved = (w, j, fv) => {
      const [i, fu] = raekke(w);
      punkt(G, i, fu, j, fv, true);
      return U;
    },
    // det grove net til at se på: foden er mellem søjle 1 og 2 i venstre side og spejlet i højre
    stroe = (h, fra, til, n) => {
      for (let i = 0; i < n; i++) {
        const w = lerp(fra, til, r()),
          t = w + (h ? 40 : 0) + G.fro,
          taet = clamp(0.35 + 1.25 * st(t * 0.13, 21.7) + 1.3 * sl[h](w), 0.04, 1);
        if (r() > taet) continue;
        const op = r() ** 1.6 * 0.9,
          j = h ? C - 3 : 1,
          P = ved(w, j, h ? 1 - op : op),
          H = P[12],
          m = 0.018 + 0.05 * r() * r() + (r() < 0.16 ? 0.09 * r() : 0) + (r() < 0.025 ? 0.12 * r() : 0),
          ud = op < 0.12 ? r() ** 2 * 0.9 : 0;
        if (Math.abs(P[11]) < 0.15) continue;
        const X = P[0] + P[6] * ud,
          Z = P[2] + P[7] * ud,
          Y = ud ? jord(X, -Z) : P[1];
        if (H > 1.4) continue;
        (m > 0.11 ? store : br).put(X, Y + m * 0.08, Z, m);
      }
    },
    // smuld langs kanten: det, skovlene og skiene har brækket af
    smuld = (w, j, fv, n = 1) => {
      for (let i = 0; i < n; i++) {
        const P = ved(w + (r() - 0.5) * 0.3, j, clamp(fv + (r() - 0.5) * 0.5, 0, 0.999)),
          m = 0.014 + 0.035 * r() * r() + (r() < 0.12 ? 0.03 : 0);
        br.put(P[0], P[1] + m * 0.3, P[2], m);
      }
    };
  const lang = F.kn + 5 - start - 5;
  for (const h of [0, 1]) {
    stroe(h, start + 5, F.kn + 5, lang * 20);
    for (let i = 0; i < lang * 5; i++) {
      const w = lerp(start + 6, F.kn + 1, r());
      if (r() < clamp(0.3 + 1.2 * st(w * 0.21 + h * 9, 14.3), 0, 1)) smuld(w, h ? C - 11 : 9, 0.35 + 0.3 * r());
    }
  }
  for (const c of [store, br]) c.n.length || c.put(0, -1e3, 0, 0.01);
  const alle = {
    p: [...store.p, ...br.p],
    n: [...store.n, ...br.n],
    i: [...store.i, ...br.i.map((q) => q + store.p.length / 3)],
  };
  return { naer: net(G, true, alle), fjern: net(G, false, store) };
}

/** Sneen op til en rail og de gamle, løse hop: et afsæt, der er vokset op af bakken, med skrå sider og en skåret forside. */
function rampe(W, k) {
  const T = W.terrain,
    stor = k.kind === 'kicker',
    fro = Math.abs(Math.round(k.x0 * 17 + k.s0 * 5)) + 3,
    r = rng(fro),
    sd = k.sideR,
    b = k.halfW,
    paa = (u, v) => [k.x0 + k.n * u + k.c * v, k.s0 + k.c * u - k.n * v],
    jord = (x, s) => T.base(x, s) + T.powder(x, -s),
    // det, der ligger bag kanten: bordet på et gammelt hop, ellers bakken
    bag = (x, s) => T.height(x, -s, true) + T.powder(x, -s),
    op = (u) => {
      const f = clamp(u / k.L, 0, 1) * k.nR,
        i = Math.min(k.nR - 1, Math.floor(f));
      return k.ramp[i] + (k.ramp[i + 1] - k.ramp[i]) * (f - i);
    },
    u = [],
    n = Math.ceil((k.L - 0.7) / (stor ? 0.5 : 0.42));
  for (let i = 0; i <= n; i++) u.push((i / n) * (k.L - 0.7));
  u.push(...[0.5, 0.22, 0.1, 0.03, 1e-3, -0.012, -0.25, -0.55].map((e) => k.L - e));
  const R = u.length,
    stejl = u.map((q) => Math.abs(q - k.L + 1e-3) < 1e-5),
    VAEG = [1, 1, 0.86, 0.7, 0.52, 0.34, 0.18, 0.07],
    m = Math.max(3, Math.round((2 * b - 2 * KANT) / 0.75)),
    K = [
      ...VAEG.map((q, i) => ({ d: -1, q, sk: !i })),
      ...[0, 0.12].map((e) => ({ d: -1, e })),
      ...Array.from({ length: m + 1 }, (_, i) => ({ d: 0, v: lerp(KANT - b, b - KANT, i / m) })),
      ...[0.12, 0].map((e) => ({ d: 1, e })),
      ...[...VAEG].reverse().map((q, i) => ({ d: 1, q, sk: i === VAEG.length - 1 })),
    ],
    C = K.length,
    D = new Float32Array(R * C * S),
    G = { D, R, C, u, stejl, blod: 1e9, fro: (fro * 0.618) % 97 },
    sl = [0, 1].map(() => skred(r, k.L * 0.45, k.L - 0.3, stor ? 7 : 5)),
    hj = [0.35 + r() * 0.65, 0.35 + r() * 0.65];
  for (let i = 0; i < R; i++) {
    const w = u[i],
      bagved = w > k.L,
      H = op(w),
      e1 = (H + Math.sqrt(H * H + 2 * sd * H)) / (2 * sd), // så langt ude møder siden bakken
      hs = smooth(0.06, 0.6, H);
    for (let j = 0; j < C; j++) {
      const c = K[j],
        a = (i * C + j) * S,
        h = c.d > 0 ? 1 : 0,
        e = c.d ? (c.q !== undefined ? c.q * e1 : -c.e) : -1,
        v = c.d ? c.d * (b + e) : c.v,
        [x, s] = paa(w, v),
        g = jord(x, s),
        rel = Math.max(0, H - (e > 0 ? (sd * e * e) / (e + 0.5) : 0));
      let y = g + rel + LOFT - 0.022 * (1 - smooth(0.002, DYK, rel));
      if (c.q === 1) y = g - (c.sk ? 0.35 : 0);
      if (bagved) y = Math.min(y - 0.02, w > k.L + 0.4 ? bag(x, s) - 0.3 : bag(x, s) + LOFT);
      D[a] = x + (c.sk ? c.d * 0.12 * k.c : 0);
      D[a + 1] = y;
      D[a + 2] = -s;
      D[a + 13] = rel - H;
      D[a + 14] = w + 0.73 * v;
      D[a + 12] = c.d && e >= 0 ? (c.q === 1 ? 0 : rel) : 9;
      D[a + 16] = k.L - w;
      D[a + 17] = v;
      D[a + 18] = b - Math.abs(v);
      D[a + 19] = bagved ? 0 : stor ? 1 : 1.3; // en lille rampe har kun stregen på kanten
      if (c.d) {
        D[a + 6] = c.d * k.c;
        D[a + 7] = c.d * k.n;
        D[a + 15] = sl[h](w) * hs * (stor ? 1 : 0.6);
        if (e >= 0) {
          D[a + 8] = hs * smooth(0, 0.3, e) * 0.8 + 1e-4;
          D[a + 9] = hs * (1 - smooth(0, 0.9, e)) * 0.8;
          D[a + 10] = hs * 0.04 * (1 - smooth(0, 0.3, e));
          D[a + 11] = -smooth(0.05, 1, H) * (stor ? 1 : 0.8);
          if (stor && e > 0.02 && H > 0.4) {
            D[a + 16] = D[a + 12];
            D[a + 19] = 3;
          }
        } else {
          D[a + 9] = hs * 0.5;
          D[a + 10] = hs * 0.012;
        }
      }
      const f = w - k.L;
      if (f < -0.2 || f > 0.3) continue;
      const q = smooth(0.6, 0, b - Math.abs(v)) * hj[v > 0 ? 1 : 0];
      if (f < 0) {
        const t = f > -0.01 ? 1 : f > -0.05 ? 0.5 : 0.12;
        D[a + 10] += t * (0.009 + (stor ? 0.16 : 0.09) * q * q);
        if (t === 1) {
          D[a + 21] = 0.6;
          if (!c.d) {
            D[a + 6] = k.n;
            D[a + 7] = -k.c;
          }
        }
      } else if (!c.d) {
        D[a + 11] = f < 0.1 ? 1 : 0.5;
        D[a + 21] = f < 0.1 ? 0.6 : 0;
        D[a + 6] = k.n;
        D[a + 7] = -k.c;
        D[a + 12] = 0;
      }
    }
  }
  retninger(G);
  // det, skovlen har tabt: ved foden og langs kanten
  const br = new Brokker(fro * 3),
    antal = Math.round(k.L * (stor ? 26 : 9));
  for (let i = 0; i < antal; i++) {
    const h = r() < 0.5 ? 0 : 1,
      f = r() ** 0.7 * (R - 5),
      a = Math.floor(f),
      kant = r() < 0.22,
      op1 = r() ** 1.6 * 0.9;
    if (r() > clamp(0.45 + 1.2 * st(u[a] * 0.33 + h * 31 + G.fro, 21.7), 0.08, 1)) continue;
    const j = kant ? (h ? C - VAEG.length - 2 : VAEG.length) : h ? C - 3 : 1;
    punkt(G, a, f - a, j, kant ? 0.2 + 0.6 * r() : h ? 1 - op1 : op1, true);
    const m = kant ? 0.012 + 0.03 * r() * r() : 0.022 + 0.05 * r() * r() + (r() < 0.16 ? 0.1 * r() : 0),
      ud = !kant && op1 < 0.12 ? r() ** 2 * 0.6 : 0,
      X = U[0] + U[6] * ud,
      Z = U[2] + U[7] * ud;
    if (Math.abs(U[11]) < 0.12) continue;
    br.put(X, (ud ? jord(X, -Z) : U[1]) + m * 0.25, Z, m);
  }
  if (!br.n.length) br.put(D[0], D[1] - 1, D[2], 0.01);
  return { naer: net(G, stor, br), fjern: stor ? net(G, false, null) : null };
}

/** Alle hoppene på banen. World bygger den i build() og kalder `foelg` for hvert billede. */
export class Hopform {
  constructor(W) {
    tabel ??= tileNoise(N, CEL, 41, 3, 0.45).map((x) => x * 1.7);
    this.W = W;
    this.g = new Group();
    this.L = [];
    this.kendt = new Set();
    const T = W.terrain;
    for (const F of T.former ?? []) {
      if (F.type === 'laebe' || !F.klods) continue;
      const o = klods(W, F);
      if (!o) continue;
      this.kendt.add(F);
      for (const k of T.laeber) if (k.gr === F.gr) this.kendt.add(k);
      this.#par(o, F);
    }
    W.course.add(this.g);
  }
  #par({ naer, fjern }, af) {
    const [a, b] = [naer, fjern].map((g) => {
      const m = new Mesh(g, this.W.mRamp);
      g.computeBoundingBox();
      g.computeBoundingSphere();
      m.castShadow = m.receiveShadow = true;
      this.g.add(m);
      return m;
    });
    a.visible = false;
    this.L.push({ naer: a, fjern: b, b: naer.boundingBox, af });
  }
  /** Et af de gamle hop eller sneen op til en rail. Ramperne lægges sammen i stykker på 96 m (`saml`), for der kan være over hundrede. */
  rampe(k) {
    const o = rampe(this.W, k);
    if (o.fjern) return this.#par(o, k);
    const n = `${Math.floor(-k.s0 / 96)} ${Math.floor(k.x0 / 60)}`;
    this.bunker ??= new Map();
    this.bunker.has(n) ? this.bunker.get(n).push(o.naer) : this.bunker.set(n, [o.naer]);
  }
  saml() {
    for (const L of this.bunker?.values() ?? []) {
      const m = new Mesh(mergeGeometries(L), this.W.mRamp);
      m.castShadow = m.receiveShadow = true;
      this.g.add(m);
      for (const g of L) g.dispose();
    }
    this.bunker = null;
  }
  /** Er formen tegnet her? Ellers tegner world.js den selv. */
  har(f) {
    return this.kendt.has(f);
  }
  /** Skifter mellem det fine og det grove net. p = kameraet. */
  foelg(p) {
    for (const o of this.L) {
      const { min: a, max: b } = o.b,
        dx = Math.max(a.x - p.x, 0, p.x - b.x),
        dz = Math.max(a.z - p.z, 0, p.z - b.z),
        n = dx * dx + dz * dz < (o.naer.visible ? NAER + 6 : NAER) ** 2;
      if (n === o.naer.visible) continue;
      o.naer.visible = n;
      o.fjern.visible = !n;
      this.W.skygger.naerGammel = true;
    }
  }
}
