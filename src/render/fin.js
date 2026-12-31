import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  FloatType,
  GLSL3,
  HalfFloatType,
  NearestFilter,
  NoBlending,
  RGBAFormat,
  RGBAIntegerFormat,
  RawShaderMaterial,
  ShaderMaterial,
  Sphere,
  DoubleSide,
  UnsignedIntType,
  UnsignedShortType,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import { samlet, tegnPas } from './pas.js';
import { stoej } from './sdf.js';

/**
 * Det fine net på tøjet. Fysikken (cloth.js) regner med masker på 25 mm, og det er for groft til rigtige folder og et rundt omrids.
 * Her deles hver maske i 4 × 4, og grafikkortet flytter de fine punkter, til stoffet har den længde, det er vævet i:
 * klemmes det sammen i en albue eller et knæ, er der for meget stof, og så folder det sig af sig selv.
 * Det koster ingenting på processoren. Folderne huskes i fladens egne retninger, så de følger med, når kroppen drejer.
 */
const B = 512, // punkter pr. række i billederne
  INGEN = 0xffffffff,
  MAX = 16; // grove punkter bag hvert fint

/** Punkt nr. i's plads i et billede. Det samme som st() i shaderen. */
const st = (i) => {
  const b = i >> 4;
  return ((b >> Math.log2(B / 4)) * 4 + ((i >> 2) & 3)) * B + (b & (B / 4 - 1)) * 4 + (i & 3);
};
/** Rækker i et billede til n punkter. */
const raekker = (n) => Math.ceil(n / (4 * B)) * 4;

/** Kanterne i et net af firkanter: E = [a, b, felt, andet felt eller -1] og FE = hvert felts fire kanter. */
function kanter(Q) {
  let cap = 1024;
  while (cap < Q.length * 1.3) cap <<= 1;
  const H = new Int32Array(cap).fill(-1),
    E = new Int32Array(Q.length * 4),
    FE = new Int32Array(Q.length);
  let ne = 0;
  for (let i = 0; i < Q.length; i++) {
    const p = Q[i],
      q = Q[(i & ~3) | ((i + 1) & 3)],
      a = p < q ? p : q,
      b = p < q ? q : p;
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) & (cap - 1);
    for (;;) {
      const e = H[h];
      if (e < 0) {
        H[h] = ne;
        E.set([a, b, i >> 2, -1], ne * 4);
        FE[i] = ne++;
        break;
      }
      if (E[e * 4] === a && E[e * 4 + 1] === b) {
        E[e * 4 + 3] = E[e * 4 + 3] === -1 ? i >> 2 : -2; // -2: mere end to felter mødes
        FE[i] = e;
        break;
      }
      h = (h + 1) & (cap - 1);
    }
  }
  return { ne, E, FE };
}

/** Deler hvert felt i fire og glatter (Catmull-Clark). S siger, hvilke grove punkter hvert punkt er blandet af: {o: begyndelse, i: punkt, w: vægt}. */
function del(nv, Q, S, nc) {
  const nf = Q.length >> 2,
    { ne, E, FE } = kanter(Q),
    n2 = nv + ne + nf,
    val = new Uint8Array(nv), // antal kanter i punktet
    rand = new Int32Array(nv * 2).fill(-1),
    nr = new Uint8Array(nv);
  for (let e = 0; e < ne; e++) {
    const a = E[e * 4],
      b = E[e * 4 + 1];
    val[a]++;
    val[b]++;
    if (E[e * 4 + 3] >= 0) continue;
    if (nr[a] < 2) rand[a * 2 + nr[a]] = b;
    if (nr[b] < 2) rand[b * 2 + nr[b]] = a;
    nr[a]++;
    nr[b]++;
  }
  // punkternes egne felter og kanter
  const fo = new Int32Array(nv + 1),
    eo = new Int32Array(nv + 1);
  for (let i = 0; i < Q.length; i++) fo[Q[i] + 1]++;
  for (let v = 0; v < nv; v++) {
    fo[v + 1] += fo[v];
    eo[v + 1] = eo[v] + val[v];
  }
  const fl = new Int32Array(Q.length),
    el = new Int32Array(ne * 2),
    fp = fo.slice(),
    ep = eo.slice();
  for (let i = 0; i < Q.length; i++) fl[fp[Q[i]]++] = i >> 2;
  for (let e = 0; e < ne; e++) {
    el[ep[E[e * 4]]++] = E[e * 4 + 1];
    el[ep[E[e * 4 + 1]]++] = E[e * 4];
  }
  const o = new Int32Array(n2 + 1),
    I = new Uint32Array(n2 * MAX),
    W = new Float32Array(n2 * MAX),
    acc = new Float32Array(nc),
    ram = new Int32Array(512);
  let m = 0,
    k = 0,
    ud = 0;
  const plus = (v, w) => {
      for (let q = S.o[v]; q < S.o[v + 1]; q++) {
        const c = S.i[q];
        if (acc[c] === 0) ram[m++] = c;
        acc[c] += S.w[q] * w;
      }
    },
    felt = (f, w) => {
      for (let j = f * 4; j < f * 4 + 4; j++) plus(Q[j], w);
    },
    gem = () => {
      // de tungeste først
      for (let a = 1; a < m; a++) {
        const c = ram[a],
          w = acc[c];
        let b = a - 1;
        while (b >= 0 && acc[ram[b]] < w) {
          ram[b + 1] = ram[b];
          b--;
        }
        ram[b + 1] = c;
      }
      const n = Math.min(m, MAX);
      let s = 0;
      for (let a = 0; a < n; a++) s += acc[ram[a]];
      for (let a = 0; a < n; a++) {
        I[k] = ram[a];
        W[k++] = acc[ram[a]] / s;
      }
      for (let a = 0; a < m; a++) acc[ram[a]] = 0;
      m = 0;
      o[++ud] = k;
    };
  for (let v = 0; v < nv; v++) {
    const n = val[v];
    if (nr[v] === 2) {
      plus(v, 0.75);
      plus(rand[v * 2], 0.125);
      plus(rand[v * 2 + 1], 0.125);
    } else if (nr[v] || n < 3) plus(v, 1);
    else {
      plus(v, (n - 3) / n + 1 / n);
      for (let q = eo[v]; q < eo[v + 1]; q++) plus(el[q], 1 / (n * n));
      for (let q = fo[v]; q < fo[v + 1]; q++) felt(fl[q], 1 / (4 * n * n));
    }
    gem();
  }
  for (let e = 0; e < ne; e++) {
    const kant = E[e * 4 + 3] < 0;
    plus(E[e * 4], kant ? 0.5 : 0.25);
    plus(E[e * 4 + 1], kant ? 0.5 : 0.25);
    if (!kant) {
      felt(E[e * 4 + 2], 0.0625);
      felt(E[e * 4 + 3], 0.0625);
    }
    gem();
  }
  for (let f = 0; f < nf; f++) {
    felt(f, 0.25);
    gem();
  }
  const Q2 = new Uint32Array(nf * 16);
  for (let f = 0, q = 0; f < nf; f++) {
    const [a, b, c, d] = [Q[f * 4], Q[f * 4 + 1], Q[f * 4 + 2], Q[f * 4 + 3]],
      [ab, bc, cd, da] = [FE[f * 4] + nv, FE[f * 4 + 1] + nv, FE[f * 4 + 2] + nv, FE[f * 4 + 3] + nv],
      m2 = nv + ne + f;
    Q2.set([a, ab, m2, da, ab, b, bc, m2, m2, bc, c, cd, da, m2, cd, d], q);
    q += 16;
  }
  return { nv: n2, Q: Q2, S: { o, i: I, w: W } };
}

/** Giver punkterne nye numre i den rækkefølge, felterne bruger dem, så naboer får numre tæt på hinanden. */
function omnummerer({ nv, Q, S }) {
  const ny = new Int32Array(nv).fill(-1),
    gl = new Int32Array(nv),
    o = new Int32Array(nv + 1),
    I = new Uint32Array(S.o[nv]),
    W = new Float32Array(S.o[nv]);
  let n = 0;
  for (let i = 0; i < Q.length; i++) {
    const v = Q[i];
    if (ny[v] < 0) {
      gl[n] = v;
      ny[v] = n++;
    }
    Q[i] = ny[v];
  }
  for (let v = 0, k = 0; v < nv; v++) {
    for (let q = S.o[gl[v]]; q < S.o[gl[v] + 1]; q++, k++) {
      I[k] = S.i[q];
      W[k] = S.w[q];
    }
    o[v + 1] = k;
  }
  return { nv, Q, S: { o, i: I, w: W } };
}

/** Naboerne om hvert punkt i rækkefølge, de skrå naboer og dem, der ligger to væk på en lige linje. */
function naboer(nv, Q) {
  const L = new Int32Array(nv * 24).fill(-1), // pr. felt om punktet: næste, forrige og modsatte hjørne
    n = new Uint8Array(nv);
  for (let i = 0; i < Q.length; i++) {
    const v = Q[i],
      f = i & ~3;
    if (n[v] > 7) continue;
    const k = (v * 8 + n[v]++) * 3;
    L[k] = Q[f | ((i + 1) & 3)];
    L[k + 1] = Q[f | ((i + 3) & 3)];
    L[k + 2] = Q[f | ((i + 2) & 3)];
  }
  const ring = new Int32Array(nv * 6).fill(-1),
    skraa = new Int32Array(nv * 6).fill(-1),
    antal = new Uint8Array(nv), // hvor mange i ringen
    lukket = new Uint8Array(nv);
  for (let v = 0; v < nv; v++) {
    const c = n[v],
      o = v * 24;
    let s = 0;
    // begynd ved kanten, hvis der er en
    for (let a = 0; a < c; a++) {
      let fri = true;
      for (let b = 0; b < c; b++) if (L[o + b * 3 + 1] === L[o + a * 3]) fri = false;
      if (fri) {
        s = a;
        break;
      }
    }
    const start = L[o + s * 3];
    let nu = start,
      r = 0;
    if (c) ring[v * 6 + r++] = nu;
    for (let g = 0; g < c; g++) {
      let a = 0;
      while (a < c && L[o + a * 3] !== nu) a++;
      if (a === c) break;
      if (g < 6) skraa[v * 6 + g] = L[o + a * 3 + 2];
      nu = L[o + a * 3 + 1];
      if (nu === start) {
        lukket[v] = 1;
        break;
      }
      if (r < 6) ring[v * 6 + r++] = nu;
    }
    antal[v] = r;
  }
  const over = new Int32Array(nv * 4).fill(-1);
  for (let v = 0; v < nv; v++)
    for (let j = 0; j < Math.min(4, antal[v]); j++) {
      const u = ring[v * 6 + j];
      if (!lukket[u] || antal[u] !== 4) continue;
      for (let q = 0; q < 4; q++) if (ring[u * 6 + q] === v) over[v * 4 + j] = ring[u * 6 + ((q + 2) & 3)];
    }
  return { ring, skraa, over, antal, lukket };
}

const HOVED = `precision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D;
uniform int uN, uH; uniform vec4 uP[2], uQ[2]; uniform int uSkel;
const uint INGEN = 0xffffffffu;
// 16 punkter i træk ligger i en blok på 4 x 4, for det er sådan, grafikkortet henter dem
ivec2 st(int i){ int b = i >> 4; return ivec2((b & ${B / 4 - 1}) * 4 + (i & 3), (b >> ${Math.log2(B / 4)}) * 4 + ((i >> 2) & 3)); }
int nr(ivec2 p){ return (((p.y >> 2) * ${B / 4} + (p.x >> 2)) << 4) + ((p.y & 3) << 2) + (p.x & 3); }
ivec2 st(uint i){ return st(int(i)); }
`;
const VS = 'in vec3 position; void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Det glatte underlag: hvert punkt er en blanding af op til 16 punkter i det grovere net. w = hvor langt det må flytte sig fra underlaget. */
const UNDER = `uniform sampler2D tK; uniform usampler2D tV; out vec4 ud;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); int i = nr(p); if (i >= uN) { ud = vec4(0.0); return; }
  vec4 s = vec4(0.0); float W = 0.0;
  for (int t = 0; t < 4; t++) { uvec4 e = texelFetch(tV, ivec2(p.x, p.y + t * uH), 0); for (int k = 0; k < 4; k++) { if (e[k] == 0u) break; float w = float(e[k] >> 18u); s += w * texelFetch(tK, st(e[k] & 262143u), 0); W += w; } if (e.w == 0u) break; }
  ud = s / max(W, 1.0);
}`;
/** Fladens egne retninger i et punkt, regnet fra naboerne. */
const RAMME = `uniform usampler2D tA;
vec3 fladen(sampler2D T, int i, vec3 x, out vec3 t){
  uvec4 a = texelFetch(tA, st(i), 0); vec3 n = vec3(0.0), foerste = texelFetch(T, st(a.x & 0x7fffffffu), 0).xyz - x, f = foerste; bool aaben = false; t = normalize(foerste + 1e-9);
  for (int k = 1; k < 4; k++) { if (a[k] == INGEN) { aaben = true; break; } vec3 g = texelFetch(T, st(a[k]), 0).xyz - x; n += cross(f, g); f = g; }
  if ((a.x & 0x80000000u) != 0u) { uvec4 e = texelFetch(tA, st(i) + ivec2(0, 3 * uH), 0); for (int k = 0; k < 2; k++) { if (e[k] == INGEN) break; vec3 g = texelFetch(T, st(e[k]), 0).xyz - x; n += cross(f, g); f = g; } aaben = e.w == 1u; }
  else if (!aaben) aaben = texelFetch(tA, st(i) + ivec2(0, 3 * uH), 0).w == 1u;
  if (!aaben) n += cross(f, foerste);
  return n / max(length(n), 1e-12);
}`;
/** Folderne fra forrige billede lægges på underlaget, som det er nu. */
const START = `${RAMME} uniform sampler2D tU, tO; uniform float uNy; out vec4 ud;
float hs(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); int i = nr(p); if (i >= uN) { ud = vec4(0.0); return; }
  vec4 u = texelFetch(tU, p, 0); vec3 t, n = fladen(tU, i, u.xyz, t); t = normalize(t - n * dot(t, n)); vec3 o = uNy > 0.5 ? vec3(0.0, 0.0, (hs(vec2(p)) - 0.5) * 0.0016) : texelFetch(tO, p, 0).xyz;
  ud = vec4(u.xyz + t * o.x + cross(n, t) * o.y + n * o.z, 0.0);
}`;
/** Ét skridt: hver tråd vil have sin egen længde. uP = (stræk, klem, bøj, hold: hvor hårdt folden trækkes tilbage mod underlaget), uQ = (længst væk, udglatning, andel af pladsen, hold på buler: det, naboerne også har flyttet sig).
 *  Bøjningen gør folderne brede, og holdet gør dem smalle. Tilsammen bestemmer de, hvor langt der er mellem to folder, ligesom i rigtigt stof. */
const SKRIDT = `${RAMME} uniform sampler2D tX, tU; uniform usampler2D tL; out vec4 ud;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); int i = nr(p); if (i >= uN) { ud = vec4(0.0); return; }
  int d = i < uSkel ? 0 : 1; vec4 P = uP[d], Q = uQ[d], u = texelFetch(tU, p, 0); vec3 x = texelFetch(tX, p, 0).xyz, s = vec3(0.0), m = vec3(0.0), bul = x - u.xyz; float W = 0.0, nm = 0.0, nb = 1.0;
  for (int r = 0; r < 3; r++) {
    uvec4 a = texelFetch(tA, p + ivec2(0, r * uH), 0), l = texelFetch(tL, p + ivec2(0, r * uH), 0); if (r == 0) a.x &= 0x7fffffffu;
    float w = r == 1 ? 0.45 : 1.0;
    for (int k = 0; k < 4; k++) {
      if (a[k] == INGEN) continue; vec3 v = texelFetch(tX, st(a[k]), 0).xyz - x; float q = max(length(v), 1e-6), L = float(l[k]) * 1e-6, c = (q - L) / q;
      float g = r == 2 ? (c < 0.0 ? P.z : 0.0) : (c > 0.0 ? P.x : P.y); s += v * (c * g * w); W += r == 2 ? P.z : w;
      if (r != 1) { vec3 q = texelFetch(tU, st(a[k]), 0).xyz; if (r == 0) { m += v - (q - u.xyz); nm += 1.0; } else { bul += v + x - q; nb += 1.0; } }
    }
  }
  x += s / max(W, 1.0) * 0.95 + m / max(nm, 1.0) * Q.y - bul / nb * Q.w;
  vec3 o = x - u.xyz; float len = length(o), r = Q.z > 0.0 ? min(Q.x, u.w * Q.z) : Q.x; o *= min(1.0, r / max(len, 1e-6)) * P.w; ud = vec4(u.xyz + o, u.w);
}`;
/** Folden i fladens egne retninger, så den kan huskes til næste billede, og stedet selv med foldens dybde i millimeter: det bygger det lille net videre på. */
const HUSK = `${RAMME} uniform sampler2D tX, tU; layout(location = 0) out vec4 husk; layout(location = 1) out vec4 ud; layout(location = 2) out vec4 nor;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); int i = nr(p); if (i >= uN) { ud = husk = nor = vec4(0.0); return; }
  vec3 x = texelFetch(tX, p, 0).xyz, u = texelFetch(tU, p, 0).xyz, tu, nu = fladen(tU, i, u, tu); tu = normalize(tu - nu * dot(tu, nu)); vec3 o = x - u; husk = vec4(dot(o, tu), dot(o, cross(nu, tu)), dot(o, nu), 0.0);
  uvec4 a = texelFetch(tA, p + ivec2(0, 2 * uH), 0); vec3 m = vec3(0.0), t; float k = 0.0; for (int j = 0; j < 4; j++) if (a[j] != INGEN) { m += texelFetch(tX, st(a[j]), 0).xyz - x; k += 1.0; }
  vec3 n = fladen(tX, i, x, t); float K = k > 0.0 ? dot(m / k, n) * 1000.0 : 0.0; ud = vec4(x, K); nor = vec4(n, K * 0.25);
}`;
/** Til sidst: fladens retning, hvor dybt i en fold punktet ligger, folden i fladens egne retninger, og hvor langt inde i en stor fold det er. */
const SLUT = `${RAMME} uniform sampler2D tX, tU; layout(location = 0) out vec4 ud; layout(location = 1) out vec4 fold;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); int i = nr(p); if (i >= uN) { ud = fold = vec4(0.0); return; }
  vec4 g = texelFetch(tU, p, 0); vec3 x = texelFetch(tX, p, 0).xyz, u = g.xyz, t, n = fladen(tX, i, x, t), tu, nu = fladen(tU, i, u, tu); tu = normalize(tu - nu * dot(tu, nu));
  uvec4 a = texelFetch(tA, p + ivec2(0, 2 * uH), 0); vec3 m = vec3(0.0); float k = 0.0;
  for (int j = 0; j < 4; j++) if (a[j] != INGEN) { m += texelFetch(tX, st(a[j]), 0).xyz - x; k += 1.0; }
  vec3 o = x - u; ud = vec4(n, k > 0.0 ? dot(m / k, n) * 1000.0 : 0.0); fold = vec4(dot(o, tu), dot(o, cross(nu, tu)), dot(o, nu), g.w);
}`;

/** De felter, et materiale skal have for at tegne tøjet. De bliver i materialet, også når tøjet skiftes. */
export const finFelter = () => ({
  tFX: { value: null },
  tFN: { value: null },
  tFP: { value: null }, // punkterne, som de lå i forrige billede
  uFlyt: { value: new Vector4() }, // og hvor langt kroppens tyngdepunkt har flyttet sig tilbage siden da. w = 0: tiden står stille
  uTyk: { value: 0.002 },
});
/** Fælles for alle materialer, der tegner tøjet: henter punktet og fladens retning. aF = (punkt, tykkelse indad). */
export const HENT = `attribute vec2 aF; uniform highp sampler2D tFX, tFN; uniform float uTyk;
vec3 finX, finN, finRaa; float finK, finC; ivec2 finQ;
void hentFin(){ int i = int(aF.x + 0.5), b = i >> 4; ivec2 q = finQ = ivec2((b & ${B / 4 - 1}) * 4 + (i & 3), (b >> ${Math.log2(B / 4)}) * 4 + ((i >> 2) & 3)); vec4 n = texelFetch(tFN, q, 0); vec4 x = texelFetch(tFX, q, 0); finN = n.xyz; finK = n.w; finC = x.w; finRaa = x.xyz; finX = x.xyz - finN * aF.y * uTyk; if (aF.y > 0.5) finN = -finN; }`;
/** Hvor langt er punktet flyttet siden forrige billede? (meter, fra nu og tilbage) */
export const FLYTTET = `uniform highp sampler2D tFP; uniform vec4 uFlyt;
vec3 flyttet(){ return uFlyt.w > 0.5 ? texelFetch(tFP, finQ, 0).xyz - finRaa + uFlyt.xyz : vec3(0.0); }`;
/** Gemmer punkterne til næste billede. */
const KOPI = 'uniform sampler2D tX; out vec4 ud; void main(){ ud = texelFetch(tX, ivec2(gl_FragCoord.xy), 0); }';

/**
 * Hvordan hvert stof folder. stor = folderne på 12 mm net, lille = rynkerne ovenpå på 6 mm net.
 * p = [stræk, klem, bøj, hold], q = [længst væk i meter, udglatning, andel af pladsen ind til kroppen, hold på buler]. mere = så meget af den ekstra længde, stoffet folder,
 * rynk = ekstra længde alle steder på det fine net: stift nylon rynker, blød bomuld næsten ikke.
 */
export const STOF = {
  skal: { stor: [[0.95, 0.8, 0.9, 0.995], [0.024, 0.05, 0.7, 0.005]], lille: [[0.95, 0.8, 0.4, 0.97], [0.003, 0.08, 0, 0.1]], mere: 1.2, rynk: 0.006 }, // prettier-ignore
  bomuld: { stor: [[0.95, 0.8, 1.3, 0.998], [0.022, 0.06, 0.7, 0.01]], lille: [[0.95, 0.7, 0.5, 0.96], [0.002, 0.12, 0, 0.1]], mere: 1, rynk: 0.006 }, // prettier-ignore
  denim: { stor: [[0.95, 0.8, 1.3, 0.995], [0.022, 0.05, 0.7, 0.005]], lille: [[0.95, 0.8, 0.5, 0.97], [0.003, 0.06, 0, 0.1]], mere: 1, rynk: 0.01 }, // prettier-ignore
  fleece: { stor: [[0.95, 0.8, 1.5, 0.996], [0.022, 0.09, 0.7, 0.01]], lille: [[0.95, 0.6, 0.6, 0.9], [0.001, 0.3, 0, 0]], mere: 0.8, rynk: 0 }, // prettier-ignore
  puffer: { stor: [[0.9, 0.7, 1.4, 0.985], [0.012, 0.18, 0.5, 0.02]], lille: [[0.95, 0.7, 1.2, 0.93], [0.0018, 0.3, 0, 0.05]], mere: 0.35, rynk: 0.006 }, // prettier-ignore
};
/** Stoffets tykkelse i meter, som den ses i kanterne. */
const TYK = { skal: 0.0016, bomuld: 0.0022, denim: 0.0028, fleece: 0.0036, puffer: 0.007 };

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/**
 * Hvor meget for langt stoffet er, [på langs ad ærmet, benet eller kroppen, rundt om]. Et ærme er syet længere end armen og holdes oppe af manchetten,
 * så det overskydende samler sig over håndleddet, og bukser lægger sig oven på støvlen. Tallene er målt på fotos af løst tøj: hver fjerde centimeter ligger i folder dér.
 */
function forLangt(G, zone, al, y) {
  const fit = Math.min(1.4, G.fit),
    top = (a, b, c, x) => ss(a, b, x) * ss(c, b, x),
    z = zone > 0.5 && zone < 5.5,
    rib = +G.manchet;
  if (G.kind === 'pants') {
    if (!z) return [0.015, 0.01];
    return [
      0.014 + 0.016 * top(0.3, 0.47, 0.66, al) + (0.026 + 0.032 * fit) * top(0.8, 0.92, 1.01, al),
      0.006 + 0.006 * fit + 0.14 * rib * top(0.84, 0.93, 0.985, al),
    ];
  }
  if (z) {
    const m = rib ? ss(0.915, 0.87, al) : ss(1.0, 0.95, al);
    // lige over manchetten er ærmet videre end ribben, og stoffet ligger i små læg på langs
    return [
      (0.08 + 0.11 * top(0.22, 0.47, 0.66, al) + (0.12 + 0.24 * fit) * top(0.45, 0.78, 0.93, al)) * m,
      (0.03 + 0.2 * rib * top(0.76, 0.87, 0.93, al)) * m,
    ];
  }
  const over = y - G.hem; // højde over kanten
  return [
    // brystet hænger glat ned fra skuldrene, og folderne samler sig længere nede
    (0.022 + 0.05 * ss(0.3, 0.12, y) + (rib ? 0.09 + 0.2 * fit : 0.045) * top(0.04, 0.11, 0.26, over)) *
      (rib ? ss(0.045, 0.075, over) : 1),
    (0.022 + 0.22 * rib * top(0.04, 0.068, 0.13, over)) * (rib ? ss(0.045, 0.06, over) : 1),
  ];
}

/** To eller tre lag stof på hinanden er stivere end ét: på lommer, lynlås og under et tryk folder det sig mindre. x, y, z = stedet, når tøjet sys. */
function stift(G, zone, x, y, z) {
  const inde = (v, a, b, k = 0.02) => ss(a - k, a + k, v) * ss(b + k, b - k, v);
  if (G.kind === 'pants') {
    if (G.type !== 'cargo' || zone < 0.5) return 1;
    const u = Math.abs(x) - 0.092 - Math.max(0, -0.06 - y) * 0.151,
      om = Math.atan2(-z, u) * 0.13,
      ned = (Math.abs(x) - 0.092) * 0.149 - (y + 0.06) * 0.989 - om * 0.26;
    return 1 - 0.8 * inde(om, -0.03, 0.182) * inde(ned, 0.2, 0.45);
  }
  // hvor ærmet er syet på, holdes de fine folder nede. Ellers bliver linjen, hvor bryst og ærme mødes, takket
  const hul = 1 - 0.85 * G.armhule(x, y);
  if (zone > 0.5) return hul;
  const l = G.type === 'hoodie' ? 0.6 * inde(Math.abs(x), 0, 0.165) * inde(y - G.hem, 0.064, 0.262) * +(z < 0) : 0,
    t = G.tryk[z < 0 ? 0 : 1] ? 0.45 * inde(Math.abs(x), -0.1, 0.15) * inde(y, 0.1, 0.33) : 0;
  return hul * (1 - Math.max(l, t));
}

export class Fin {
  /** dele = [[Garment, stoftype, materialets felter], ...]: bukser og overdel. */
  constructor(renderer, dele) {
    this.r = renderer;
    this.dele = dele.map((d) => d[0]);
    this.skrald = [];
    const k = this.dele[0].sk.k,
      stof = dele.map(([, s]) => STOF[s] ?? STOF.skal),
      // det grove net, som fysikken regner på
      grov = this.dele.map((G) => ({ nv: G.n, Q: G.quads, hvile: G.rest, info: G.info, dm: G.dm, kort: G.krymp }));
    this.grov = grov.reduce((L, q, i) => [...L, [L.length ? L[i - 1][0] + this.dele[i - 1].n : 0, this.dele[i]]], []);
    const nk = grov.reduce((s, q) => s + q.nv, 0),
      kh = raekker(nk);
    this.kd = new Float32Array(B * kh * 4);
    for (const [o, G] of this.grov) for (let i = 0; i < G.n; i++) this.kd[st(o + i) * 4 + 3] = G.dm[i];
    this.tK = this.#data(this.kd, kh, FloatType, RGBAFormat, 'RGBA32F');
    // Første deling. Den anden (#fint) laves først, når kameraet er tæt nok på til at se den
    this.stof = stof;
    this.k = k;
    this.trin = [];
    const A = this.#del(grov, 'stor', 0);
    A.u.tK.value = this.tK;
    this.geoFjern = this.#net(A, k);
    this.geo = null;
    /** Til materialerne, der tegner tøjet. */
    this.felter = dele.map(([, , f]) => f);
    dele.forEach(([, s, f]) => (f.uTyk.value = (TYK[s] ?? 0.002) * k));
    this.#vis(true);
    const m = new ShaderMaterial({
      uniforms: { tFX: { value: A.O.textures[1] }, tFN: { value: A.O.textures[2] }, uTyk: { value: 0.002 * k } },
      vertexShader: `${HENT} void main(){ hentFin(); gl_Position = projectionMatrix * modelViewMatrix * vec4(finX, 1.0); }`,
      fragmentShader: 'void main(){ gl_FragColor = vec4(1.0); }',
      side: DoubleSide,
    });
    m.colorWrite = false;
    m.allowOverride = false;
    this.dybde = m;
    this.skrald.push(m, ...this.geoFjern);
  }
  /** Deler hvert felt i nettet under i fire. */
  #del(under, navn, t) {
    const T = under.map((g) => {
        const n = g.nv;
        return omnummerer(
          del(
            n,
            g.Q,
            {
              o: Int32Array.from({ length: n + 1 }, (_, i) => i),
              i: Uint32Array.from({ length: n }, (_, i) => i),
              w: new Float32Array(n).fill(1),
            },
            n,
          ),
        );
      }),
      L = this.#lag(T, under, this.stof, t);
    L.u.uP.value = this.stof.map((q) => new Vector4(...q[navn][0]));
    L.u.uQ.value = this.stof.map((q) => new Vector4(...q[navn][1]));
    this.trin[t] = L;
    return L;
  }
  /** De små rynker. Koster et par hundrede millisekunder at bygge, så det sker kun, når de kan ses. */
  #fint() {
    this.geo = this.#net(this.#del(this.trin[0].dele, 'lille', 1), this.k);
    this.skrald.push(...this.geo);
  }
  /** Hvilket net materialerne slår op i. */
  #vis(fjern) {
    const [A, C] = this.trin;
    for (const f of this.felter) {
      f.tFX.value = fjern ? A.O.textures[1] : C.X[C.sidst].texture;
      f.tFN.value = fjern ? A.O.textures[2] : C.O.textures[0];
      f.tFP.value = (fjern ? A : C).F.texture;
    }
  }
  /** Så langt er kroppens tyngdepunkt flyttet siden forrige billede, set herfra og tilbage. null: tiden står stille, og så har stoffet heller ikke flyttet sig. */
  flyt(v) {
    for (const f of this.felter) v ? f.uFlyt.value.set(v.x, v.y, v.z, 1) : f.uFlyt.value.set(0, 0, 0, 0);
  }
  /** Geometrien til et net: én pr. stykke tøj, med en ombukket kant, hvor stoffet slutter, så det har en tykkelse. */
  #net({ n, dele }, k) {
    const F = [],
      RE = [],
      IN = [],
      IX = dele.map((d) => this.#kant(d, n, F, RE, IN)),
      nr = n + F.length / 2,
      af = new Float32Array(nr * 2),
      re = new Float32Array(nr * 3),
      inf = new Float32Array(nr * 2);
    for (let i = 0; i < n; i++) af[i * 2] = i;
    af.set(F, n * 2);
    for (const d of dele) {
      re.set(d.hvile, d.fra * 3);
      inf.set(d.info, d.fra * 2);
    }
    re.set(RE, n * 3);
    for (let i = 0; i < re.length; i++) re[i] /= k;
    inf.set(IN, n * 2);
    const at = { aF: new BufferAttribute(af, 2), rest: new BufferAttribute(re, 3), info: new BufferAttribute(inf, 2) };
    return IX.map((ix) => {
      const g = new BufferGeometry();
      for (const q in at) g.setAttribute(q, at[q]);
      // three vil have et sted og en retning, ellers tegner den fladerne kantede. De bruges ikke: shaderen henter begge dele i billederne
      g.setAttribute('position', at.rest);
      g.setAttribute('normal', at.rest);
      g.boundingSphere = new Sphere(new Vector3(), 2 * k);
      g.setIndex(new BufferAttribute(ix, 1));
      return g;
    });
  }
  #data(d, h, type, format, intern) {
    const t = new DataTexture(d, B, h, format, type);
    t.internalFormat = intern;
    t.minFilter = t.magFilter = NearestFilter;
    t.needsUpdate = true;
    this.skrald.push(t);
    return t;
  }
  /** Ét net: vægte til det grovere net under det, naboer, trådenes længde og de billeder, det regnes i. t = 0 for det store, 1 for det lille. */
  #lag(T, under, stof, t) {
    const n = T.reduce((s, q) => s + q.nv, 0),
      H = raekker(n),
      kr = B * H * 4,
      V = new Uint32Array(kr * 4),
      A = new Uint32Array(kr * 4).fill(INGEN),
      L = new Uint16Array(kr * 3),
      dele = [];
    let fra = 0,
      ned = 0;
    T.forEach(({ nv, Q, S }, d) => {
      const u = under[d],
        G = this.dele[d],
        hvile = new Float32Array(nv * 3),
        info = new Float32Array(nv * 2),
        dm = new Float32Array(nv),
        kort = new Float32Array(nv); // hvor meget kortere trådene er klippet foran skulderen (cloth.js)
      let O = t ? new Float32Array(nv * 5) : null; // stoffets overskud, blandet ligesom resten
      for (let v = 0; v < nv; v++) {
        let x = 0,
          y = 0,
          z = 0,
          a = 0,
          b = 0,
          m = 0;
        const p = st(v + fra) * 4;
        for (let q = S.o[v], j = 0; q < S.o[v + 1]; q++, j++) {
          const c = S.i[q],
            w = S.w[q];
          x += u.hvile[c * 3] * w;
          y += u.hvile[c * 3 + 1] * w;
          z += u.hvile[c * 3 + 2] * w;
          a += u.info[c * 2] * w;
          b += u.info[c * 2 + 1] * w;
          m += u.dm[c] * w;
          kort[v] += u.kort[c] * w;
          if (O) for (let i = 0; i < 5; i++) O[v * 5 + i] += u.O[c * 5 + i] * w;
          V[(j >> 2) * kr + p + (j & 3)] = ((Math.max(1, Math.round(w * 16383)) << 18) | (c + ned)) >>> 0;
        }
        hvile[v * 3] = x;
        hvile[v * 3 + 1] = y;
        hvile[v * 3 + 2] = z;
        info[v * 2] = a;
        info[v * 2 + 1] = b;
        dm[v] = m;
      }
      const N = naboer(nv, Q),
        { ring, skraa, over, antal, lukket } = N,
        f = this.#laengder(G, t, hvile, info, dm, kort, (O ??= this.#overskud(G, stof[d], nv, hvile, info)));
      for (let v = 0; v < nv; v++) {
        const o = st(v + fra) * 4;
        for (let j = 0; j < 4; j++) {
          const a = ring[v * 6 + j],
            b = skraa[v * 6 + j],
            c = over[v * 4 + j];
          if (a >= 0) ((A[o + j] = a + fra), (L[o + j] = f(v, a)));
          if (b >= 0) ((A[kr + o + j] = b + fra), (L[kr + o + j] = f(v, b)));
          if (c >= 0) ((A[2 * kr + o + j] = c + fra), (L[2 * kr + o + j] = f(v, c)));
        }
        for (let j = 4; j < 6; j++) if (ring[v * 6 + j] >= 0) A[3 * kr + o + j - 4] = ring[v * 6 + j] + fra;
        A[3 * kr + o + 3] = lukket[v] ? 0 : 1;
        if (antal[v] > 4) A[o] = (A[o] | 0x80000000) >>> 0;
      }
      dele.push({ nv, Q, hvile, info, dm, kort, O, fra, N });
      fra += nv;
      ned += u.nv;
    });
    const maal = (type, count = 1) => {
        const T = new WebGLRenderTarget(B, H, {
          type,
          format: RGBAFormat,
          minFilter: NearestFilter,
          magFilter: NearestFilter,
          generateMipmaps: false,
          depthBuffer: false,
          count,
        });
        this.skrald.push(T);
        return T;
      },
      U = maal(FloatType),
      X = [maal(FloatType), maal(FloatType)],
      F = maal(FloatType), // punkterne i forrige billede
      O = maal(t ? HalfFloatType : FloatType, t ? 2 : 3),
      v = (value) => ({ value }),
      u = {
        uN: v(n),
        uH: v(H),
        uSkel: v(dele[1]?.fra ?? n),
        uP: v(null),
        uQ: v(null),
        tK: v(null),
        tV: v(this.#data(V, H * 4, UnsignedIntType, RGBAIntegerFormat, 'RGBA32UI')),
        tA: v(this.#data(A, H * 4, UnsignedIntType, RGBAIntegerFormat, 'RGBA32UI')),
        tL: v(this.#data(L, H * 3, UnsignedShortType, RGBAIntegerFormat, 'RGBA16UI')),
        tU: v(U.texture),
        tO: v(O.textures[t]),
        tX: v(null),
        uNy: v(1),
      },
      pas = [UNDER, START, SKRIDT, t ? SLUT : HUSK, KOPI].map((fs) => {
        const m = new RawShaderMaterial({
          glslVersion: GLSL3,
          vertexShader: VS,
          fragmentShader: HOVED + fs,
          uniforms: u,
          depthTest: false,
          depthWrite: false,
          blending: NoBlending,
        });
        this.skrald.push(m);
        return m;
      });
    return { n, H, dele, U, X, O, F, u, pas, sidst: 0, ny: true, rund: -1 };
  }
  /**
   * Hvor meget for langt stoffet er i hvert punkt: [på langs, rundt om, cos og sin af drejningen, rynk]. Afhænger af, hvor på tøjet det sidder.
   * Retningen drejer lidt frem og tilbage hen over stoffet. Ellers ligger folderne som ringe på en gummislange.
   */
  #overskud(G, stof, nv, hvile, info) {
    const k = G.sk.k,
      O = new Float32Array(nv * 5);
    for (let v = 0; v < nv; v++) {
      const x = hvile[v * 3] / k,
        y = hvile[v * 3 + 1] / k,
        z = hvile[v * 3 + 2] / k,
        zone = info[v * 2],
        al = info[v * 2 + 1],
        // Knæet trækker i stoffet fra alle sider, så folderne på lår og læg løber på skrå ind mod det, og de krydser hinanden i knæhasen. Kun over støvlen ligger de på tværs
        u = x - Math.sign(x) * (0.092 + Math.max(0, -0.06 - y) * 0.151),
        kryds =
          G.kind === 'pants' && zone > 0.5
            ? (-u / (Math.abs(u) + 0.025)) * ((al - 0.47) / (Math.abs(al - 0.47) + 0.05)) * ss(0.92, 0.8, al)
            : 0,
        w = (stoej(x * 7 + 3, y * 7, z * 7) - 0.5) * (1.5 - 0.6 * Math.abs(kryds)) + 0.95 * kryds,
        styrke = (0.45 + 1.1 * stoej(x * 9 + 40, y * 9, z * 9)) * stift(G, zone, x, y, z),
        [paa, om] = forLangt(G, zone, al, y);
      O[v * 5] = paa * styrke * stof.mere;
      O[v * 5 + 1] = om * styrke * stof.mere;
      O[v * 5 + 2] = Math.cos(w);
      O[v * 5 + 3] = Math.sin(w);
      O[v * 5 + 4] = stof.rynk * (0.3 + styrke);
    }
    return O;
  }
  /** Hvor lang tråden mellem to punkter er, når den er glat, i mikrometer. Længden er stoffets egen, så den afhænger af, hvor på tøjet den sidder, og hvilken vej den løber. */
  #laengder(G, t, hvile, info, dm, kort, O) {
    const bukser = G.kind === 'pants',
      // Buksernes grove net er allerede syet for langt (slack i snit.js). Fik det fine net det hele med, lå låret i små riller
      slap = (G.slack - 1) * (bukser ? 0.35 : 1);
    return (a, b) => {
      const dx = hvile[b * 3] - hvile[a * 3],
        dy = hvile[b * 3 + 1] - hvile[a * 3 + 1],
        dz = hvile[b * 3 + 2] - hvile[a * 3 + 2],
        l = Math.sqrt(dx * dx + dy * dy + dz * dz),
        zone = info[a * 2],
        lem = zone > 0.5 && zone < 5.5,
        s = hvile[a * 3] + hvile[b * 3] < 0 ? -1 : 1,
        loes = Math.min(1, Math.min(dm[a], dm[b]) / 0.03),
        ax = lem ? (bukser ? 0.149 : 0.757) * s : 0,
        ay = lem ? (bukser ? -0.989 : -0.652) : -1,
        c = Math.min(1, Math.max(-1, (dx * ax + dy * ay) / (l || 1))),
        n = Math.sqrt(1 - c * c) * (dx * ay - dy * ax + dz > 0 ? 1 : -1),
        A = a * 5,
        B = b * 5,
        q = ((c * (O[A + 2] + O[B + 2]) - n * (O[A + 3] + O[B + 3])) / 2) ** 2, // cos² af vinklen mellem tråden og den drejede længderetning
        e = ((O[A] + O[B]) * q + (O[A + 1] + O[B + 1]) * (1 - q) + (t ? O[A + 4] + O[B + 4] : 0)) * 0.5 * loes;
      return Math.min(65535, Math.round(l * (1 + slap * loes) * (1 + e) * ((kort[a] + kort[b]) / 2) * 1e6));
    };
  }
  /** Trekanterne i et stykke tøj og kanten, der er bukket indad. Kantens punkter lægges i F, RE og IN. */
  #kant({ nv, Q, hvile, info, fra, N: { ring, antal, lukket } }, n, F, RE, IN) {
    const { ne, E } = kanter(Q),
      kant = [];
    for (let e = 0; e < ne; e++) if (E[e * 4 + 3] === -1) kant.push(e);
    const ix = new Uint32Array((Q.length / 4) * 6 + kant.length * 12);
    let k = 0;
    for (let i = 0; i < Q.length; i += 4) for (const j of [0, 1, 2, 0, 2, 3]) ix[k++] = Q[i + j] + fra;
    const nyt = new Map(),
      ny = (v, trin) => {
        // trin 1 = selve kanten, 2 = to rækker inde
        const id0 = v * 3 + trin;
        if (nyt.has(id0)) return nyt.get(id0);
        let u = v;
        if (trin === 2) {
          const i = antal[v] > 2 ? ring[v * 6 + 1] : v;
          u = i;
          if (lukket[i] && antal[i] === 4)
            for (let q = 0; q < 4; q++) if (ring[i * 6 + q] === v) u = ring[i * 6 + ((q + 2) & 3)];
        }
        const id = n + F.length / 2;
        F.push(u + fra, 1);
        RE.push(hvile[v * 3], hvile[v * 3 + 1], hvile[v * 3 + 2]);
        IN.push(info[v * 2], info[v * 2 + 1]);
        nyt.set(id0, id);
        return id;
      };
    for (const e of kant) {
      // kantens retning, som den er i feltet
      let a = E[e * 4],
        b = E[e * 4 + 1];
      const f = E[e * 4 + 2] * 4;
      for (let j = 0; j < 4; j++) if (Q[f + j] === b && Q[f + ((j + 1) & 3)] === a) [a, b] = [b, a];
      const a1 = ny(a, 1),
        b1 = ny(b, 1),
        a2 = ny(a, 2),
        b2 = ny(b, 2);
      for (const q of [b + fra, a + fra, a1, b + fra, a1, b1, b1, a1, a2, b1, a2, b2]) ix[k++] = q;
    }
    return ix;
  }
  #koer(m, til) {
    tegnPas(this.r, m, til);
  }
  /** Stoffet er flyttet uden at bevæge sig derhen: folderne begynder forfra. */
  nulstil() {
    for (const L of this.trin) L.ny = true;
  }
  /** Kaldes for hvert billede, når fysikken har flyttet de grove punkter. skridt = [store folder, små rynker]. fjern: de små rynker kan ikke ses, så de springes over. */
  regn(skridt = [8, 4], fjern = false) {
    if (!fjern && !this.geo) this.#fint();
    const { r } = this,
      foer = r.getRenderTarget(),
      auto = r.autoClear;
    for (const [o, G] of this.grov) {
      const x = G.K.x,
        d = this.kd;
      for (let i = 0; i < G.n; i++) {
        const a = st(o + i) * 4,
          b = i * 4;
        d[a] = x[b];
        d[a + 1] = x[b + 1];
        d[a + 2] = x[b + 2];
      }
    }
    this.tK.needsUpdate = true;
    r.autoClear = false;
    this.rund = (this.rund ?? 0) + 1;
    samlet(r, () => this.trin.forEach((L, t) => this.#folder(L, t, skridt[t], fjern)));
    this.#vis(fjern);
    r.setRenderTarget(foer);
    r.autoClear = auto;
  }
  /** Et trin af folderne: 0 = de store, 1 = de små rynker. */
  #folder(L, t, skridt, fjern) {
    if (t && fjern) return;
    const { U, X, O, F, u, pas } = L,
      gem = () => {
        u.tX.value = t ? X[L.sidst].texture : O.textures[1];
        this.#koer(pas[4], F);
      },
      fulgte = !L.ny && L.rund === this.rund - 1; // var nettet også med i forrige billede?
    if (fulgte) gem();
    if (t) u.tK.value = this.trin[0].O.textures[1];
    u.uNy.value = +L.ny;
    this.#koer(pas[0], U);
    this.#koer(pas[1], X[0]);
    let a = 0;
    for (let k = L.ny ? 40 : skridt; k > 0; k--) {
      u.tX.value = X[a].texture;
      a ^= 1;
      this.#koer(pas[2], X[a]);
    }
    u.tX.value = X[a].texture;
    this.#koer(pas[3], O);
    L.sidst = a;
    L.ny = false;
    L.rund = this.rund;
    if (!fulgte) gem(); // det begynder forfra og har ikke flyttet sig
  }
  dispose() {
    for (const q of this.skrald) q.dispose();
  }
}
/** Kan maskinen tegne i billeder med 32 bit kommatal? Ellers bruges fysikkens eget net. */
export const kanFin = (r) => !!r?.extensions?.has('EXT_color_buffer_float');
