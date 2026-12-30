import {
  Camera,
  DataArrayTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoBlending,
  BufferAttribute,
  BufferGeometry,
  RGBAFormat,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  WebGLRenderTarget,
} from 'three';
import { stoej } from './moenster.js';

/**
 * Stoffernes egen overflade, tråd for tråd: nylon, dun-nylon, fleece, denim og strikket bomuld, og til sidst krøllet, som stift stof får af at blive brugt.
 * Hvert stof er en flise på 32 mm (krøl: 32 cm), der gentages uden kant. r og g er fladens hældning på de to led, b er hvor lys tråden er, og a er hvor højt den ligger.
 * Hældningen kan mindskes rigtigt på afstand, og det kan en højde ikke: derfor er stoffet roligt langt væk og skarpt tæt på.
 */
export const VAEV = { skal: 0, puffer: 1, fleece: 2, denim: 3, bomuld: 4, kroel: 5, laeder: 6, ridser: 7, meleret: 8 };
export const FLISE_M = 0.032,
  KROEL_M = 0.32,
  MELERET = 0.32; // hvor meget af den mørke farve der er i meleret garn
const N = 512,
  STEJL = 1; // den største hældning, der er plads til

const rand = (froe) => {
    let s = froe * 7919 + 17;
    return () => ((s = (s * 16807) % 2147483647) & 0xffffff) / 16777216;
  },
  rk = (n, f) => {
    const R = rand(f);
    return Float32Array.from({ length: n }, R);
  };

/** Fra højde i meter og lyshed (0,5 = stoffets egen) til en flise. */
function saml(H, T, side) {
  const ud = new Uint8Array(N * N * 4),
    m = N - 1,
    k = N / side / 2 / STEJL;
  let lav = 1e9,
    hoej = -1e9;
  for (let i = 0; i < H.length; i++) {
    if (H[i] < lav) lav = H[i];
    if (H[i] > hoej) hoej = H[i];
  }
  const b = (v) => Math.max(0, Math.min(255, Math.round(v)));
  for (let y = 0, i = 0; y < N; y++)
    for (let x = 0; x < N; x++, i++) {
      ud[i * 4] = b(127.5 + 127 * k * (H[y * N + ((x + 1) & m)] - H[y * N + ((x - 1) & m)]));
      ud[i * 4 + 1] = b(127.5 + 127 * k * (H[((y + 1) & m) * N + x] - H[((y - 1) & m) * N + x]));
      ud[i * 4 + 2] = b(255 * T[i]);
      ud[i * 4 + 3] = b((255 * (H[i] - lav)) / (hoej - lav));
    }
  return ud;
}
const rund = (d) => (d < 1 ? Math.sqrt(1 - d * d) : 0);

const TEGN = {
  /** Taslan: lærredsvævet nylon af lidt ujævnt garn. */
  skal() {
    const H = new Float32Array(N * N),
      T = new Float32Array(N * N),
      nx = 72,
      ny = 64,
      kx = rk(nx, 3),
      ky = rk(ny, 5),
      L = stoej(24, 24, 7, 3);
    for (let y = 0, i = 0; y < N; y++)
      for (let x = 0; x < N; x++, i++) {
        const u = (x / N) * nx,
          v = (y / N) * ny,
          a = u | 0,
          b = v | 0,
          p = Math.cos(Math.PI * (u - a - 0.5)),
          q = Math.cos(Math.PI * (v - b - 0.5)),
          over = (a + b) & 1,
          k = over ? kx[a] : ky[b];
        H[i] = (over ? p * (0.55 + 0.45 * q) : q * (0.5 + 0.5 * p)) * (0.94 + 0.12 * k) * 6.5e-5 + L[i] * 5e-5;
        T[i] = 0.5 + (k - 0.5) * 0.025 + (over ? 0.012 : -0.012) + L[i] * 0.05; // større forskel på trådene giver et tern, fordi flisen gentages
      }
    return saml(H, T, FLISE_M);
  },
  /** Tyndt, tæt nylon om dun: næsten glat, men med bittesmå krøller. */
  puffer() {
    const a = stoej(9, 9, 11, 3),
      b = stoej(150, 130, 13, 1),
      H = a.map((v, i) => (0.35 - Math.abs(v)) * 1.9e-4 + b[i] * 1.6e-5);
    return saml(
      H,
      a.map((v) => 0.5 + v * 0.03),
      FLISE_M,
    );
  },
  /** Fleece: tætte, bløde totter på et par millimeter. */
  fleece() {
    const a = stoej(13, 13, 17, 2),
      b = stoej(34, 34, 19, 2),
      c = stoej(110, 110, 23, 1),
      H = a.map((v, i) => (0.5 - Math.abs(v) * 1.3 + (0.35 - Math.abs(b[i])) * 0.7) * 7e-4 + c[i] * 7e-5);
    return saml(
      H,
      H.map((v, i) => 0.42 + v * 210 + c[i] * 0.09),
      FLISE_M,
    );
  },
  /** Denim: tre tråde blå kæde over én hvid islæt, forskudt én tråd for hver række. Det giver de skrå linjer. Hver kædetråd er farvet lidt forskelligt. */
  denim() {
    const H = new Float32Array(N * N),
      T = new Float32Array(N * N),
      nx = 72,
      ny = 56,
      kx = rk(nx, 29),
      L = stoej(72, 3, 31, 2),
      F = stoej(120, 60, 37, 2);
    for (let y = 0, i = 0; y < N; y++)
      for (let x = 0; x < N; x++, i++) {
        const u = (x / N) * nx,
          v = (y / N) * ny,
          a = u | 0,
          b = v | 0,
          p = rund(Math.abs(u - a - 0.5) * 2.1),
          q = rund(Math.abs(v - b - 0.5) * 2.1),
          k = (a + b) & 3;
        if (k === 0) {
          H[i] = q * (0.45 + 0.35 * p) * 1.3e-4;
          T[i] = 0.74 + F[i] * 0.2;
        } else {
          const t = (k - 1 + v - b) / 3;
          H[i] = p * (0.5 + 0.5 * Math.sin(Math.PI * t)) * 1.7e-4;
          T[i] = 0.43 + (kx[a] - 0.5) * 0.06 + L[i] * 0.16 + F[i] * 0.12;
        }
        H[i] += F[i] * 3e-5;
      }
    return saml(H, T, FLISE_M);
  },
  /** Strikket bomuld, som ydersiden af en hættetrøje: masker som små V'er i lodrette rækker, med lidt løse fibre på tværs. */
  bomuld() {
    const H = new Float32Array(N * N),
      T = new Float32Array(N * N),
      nx = 36,
      ny = 44,
      K = rk(nx * ny, 41),
      F = stoej(70, 130, 43, 3, 0.7),
      G = stoej(10, 10, 47, 2);
    for (let y = 0, i = 0; y < N; y++)
      for (let x = 0; x < N; x++, i++) {
        const u = (x / N) * nx,
          v = (y / N) * ny + G[i] * 0.35,
          a = u | 0,
          b = Math.floor(v),
          t = v - b,
          f = u - a,
          e = 0.13 + 0.31 * t, // benet løber ind mod midten, nedad
          l = Math.max(rund(Math.abs(f - e) / 0.2), rund(Math.abs(1 - f - e) / 0.2)),
          k = K[((b + ny) % ny) * nx + a];
        H[i] = l * (0.72 + 0.28 * Math.sin(Math.PI * t)) * 1.35e-4 + F[i] * 7e-5;
        T[i] = 0.44 + l * 0.07 + (k - 0.5) * 0.1 + F[i] * 0.16;
      }
    return saml(H, T, FLISE_M);
  },
  /** Meleret garn: lyse og mørke fibre spundet sammen. Garnet løber på tværs, så hver række masker har sine egne korte streger. b = hvor mørkt, i snit MELERET. */
  meleret() {
    const T = new Float32Array(N * N),
      R = rand(103),
      ny = 44, // samme rækker som i bomuld
      raekke = (n) => Array.from({ length: ny }, () => Float32Array.from({ length: n }, R)),
      A = raekke(18),
      B = raekke(47),
      G = stoej(10, 10, 47, 2),
      paa = (L, x) => {
        const u = (x / N) * L.length,
          i = Math.floor(u),
          f = u - i,
          k = f * f * (3 - 2 * f);
        return L[i % L.length] * (1 - k) + L[(i + 1) % L.length] * k;
      };
    for (let y = 0, i = 0; y < N; y++)
      for (let x = 0; x < N; x++, i++) {
        const b = (Math.floor((y / N) * ny + G[i] * 0.35) + ny) % ny;
        T[i] = Math.min(1, Math.max(0, (paa(A[b], x) * 0.5 + paa(B[b], x) * 0.5 - 0.3) * 1.5));
      }
    // løse fibre på kryds og tværs, flest på langs
    for (let q = 0; q < 1500; q++) {
      const l = 14 + R() * 50,
        moerk = R() < 0.55;
      let x = R() * N,
        y = R() * N,
        v = 1.57 + (R() - 0.5) * 2.4;
      for (let s = 0; s < l; s++) {
        const i = ((y | 0) & (N - 1)) * N + ((x | 0) & (N - 1));
        T[i] += ((moerk ? 1 : 0) - T[i]) * 0.38;
        v += (R() - 0.5) * 0.12;
        x += Math.cos(v);
        y += Math.sin(v);
      }
    }
    let s = 0;
    for (const v of T) s += v;
    const k = (MELERET * T.length) / s;
    return saml(
      T,
      T.map((v) => v * k),
      FLISE_M,
    );
  },
  /** Narv på læder: små puder med furer imellem. */
  laeder() {
    const H = new Float32Array(N * N),
      T = new Float32Array(N * N),
      n = 26,
      kx = rk(n * n, 71),
      ky = rk(n * n, 73),
      kh = rk(n * n, 79),
      F = stoej(60, 60, 83, 2),
      G = stoej(8, 8, 89, 2);
    for (let y = 0, i = 0; y < N; y++)
      for (let x = 0; x < N; x++, i++) {
        const u = (x / N) * n + G[i] * 0.8,
          v = (y / N) * n + F[i] * 0.4,
          a = Math.floor(u),
          b = Math.floor(v);
        let d1 = 9,
          d2 = 9,
          h = 0;
        for (let q = -1; q <= 1; q++)
          for (let p = -1; p <= 1; p++) {
            const c = ((b + q + n) % n) * n + ((a + p + n) % n),
              dx = a + p + kx[c] - u,
              dy = b + q + ky[c] - v,
              d = dx * dx + dy * dy;
            if (d < d1) ((d2 = d1), (d1 = d), (h = kh[c]));
            else if (d < d2) d2 = d;
          }
        const k = Math.min(1, (Math.sqrt(d2) - Math.sqrt(d1)) * 3.2);
        H[i] = (k * (2 - k) * (0.7 + 0.3 * h) + F[i] * 0.25) * 1.5e-4;
        T[i] = 0.43 + 0.09 * k + (h - 0.5) * 0.04;
      }
    return saml(H, T, FLISE_M);
  },
  /** Plast og metal i brug: fine ridser på kryds og tværs og en svag appelsinhud. */
  ridser() {
    const H = stoej(14, 14, 97, 2).map((v) => v * 3.5e-5),
      T = new Float32Array(N * N).fill(0.5),
      R = rand(101);
    for (let q = 0; q < 190; q++) {
      const l = 12 + R() * R() * 260,
        a = R() * 6.283,
        dyb = (0.25 + R()) * 9e-6,
        b = (R() - 0.5) * 0.01;
      let x = R() * N,
        y = R() * N,
        v = a;
      for (let s = 0; s < l; s++) {
        const i = ((y | 0) & (N - 1)) * N + ((x | 0) & (N - 1)),
          k = Math.min(1, s / 8, (l - s) / 8);
        H[i] -= dyb * k;
        T[i] = Math.min(0.62, T[i] + 0.05 * k);
        v += b * 0.1;
        x += Math.cos(v);
        y += Math.sin(v);
      }
    }
    return saml(H, T, FLISE_M);
  },
  /** Krøl: skarpe knæk med glatte felter imellem, som i stof, der har været foldet mange gange. */
  kroel() {
    const a = stoej(5, 7, 53, 2),
      b = stoej(11, 13, 59, 2),
      c = stoej(27, 30, 61, 2),
      k = (v) => 0.4 - Math.sqrt(v * v + 0.0009), // spidsen rundes en smule af
      H = a.map((v, i) => k(v) * 6.5e-3 + k(b[i] + v * 0.4) * 3.2e-3 + k(c[i] + v * 0.3) * 1.1e-3);
    return saml(
      H,
      a.map((v, i) => 0.5 + k(b[i]) * 0.05),
      KROEL_M,
    );
  },
};

let tex = null;
const klar = new Set();
/** Teksturen med alle stofferne. Den findes kun én gang. */
export function vaevninger() {
  if (!tex) {
    const lag = Object.keys(VAEV).length,
      d = new Uint8Array(N * N * 4 * lag);
    for (let i = 0; i < d.length; i++) d[i] = 128;
    tex = new DataArrayTexture(d, N, N, lag);
    Object.assign(tex, {
      format: RGBAFormat,
      type: UnsignedByteType,
      wrapS: RepeatWrapping,
      wrapT: RepeatWrapping,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: true,
      anisotropy: 8,
    });
    tex.needsUpdate = true;
  }
  return tex;
}
/** Sørger for, at et stof er vævet. Det sker først, når noget bruger det, så spillet starter hurtigt. */
export function brugVaev(...navne) {
  const t = vaevninger();
  for (const n of navne) {
    const l = VAEV[n];
    if (l === undefined || klar.has(n)) continue;
    t.image.data.set(TEGN[n](), l * N * N * 4);
    klar.add(n);
    t.needsUpdate = true;
  }
}

/** Stofferne, der er vævet indtil nu. */
export const vaevede = () => [...klar];
/** I en anden spillers tråd (anden-traad.js): dem her har skærmen allerede, så de skal ikke væves igen. */
export const harVaevet = (navne) => navne.forEach((n) => klar.add(n));
/** Et stof som rå punkter. */
export const vaevet = (n) => vaevninger().image.data.slice(VAEV[n] * N * N * 4, (VAEV[n] + 1) * N * N * 4);
/** Et stof, der er vævet i en anden spillers tråd. Kun det nye lag sendes til grafikkortet. */
export function laegVaev(n, punkter) {
  const l = VAEV[n];
  if (l === undefined || klar.has(n)) return;
  const t = vaevninger();
  t.image.data.set(punkter, l * N * N * 4);
  klar.add(n);
  t.addLayerUpdate(l);
  t.needsUpdate = true;
}

/** Den største højdeforskel pr. punkt i et relief, i meter. */
export const RELIEF = 0.0015;
let R = null;
/**
 * Fra en tegning med højder til hældninger, regnet på grafikkortet. rg = hældning pr. punkt, b = hvor dybt punktet ligger i forhold til det omkring (0,5 = ens).
 * kanal = den farve, højden ligger i, dyb = højden fra sort til hvid i meter. tryk: b og a er i stedet trykkets frotté og dækning (tryk.js).
 */
export function relief(renderer, t, kanal, dyb, til = null, tryk = false) {
  if (!R) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const m = new ShaderMaterial({
      uniforms: { t: { value: null }, k: { value: null }, d: { value: 0 }, p: { value: 0 } },
      vertexShader:
        'varying vec2 u; void main(){ u = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `precision highp float; varying vec2 u; uniform sampler2D t; uniform vec4 k; uniform float d, p;
        float h(float x, float y){ return dot(textureLod(t, u + vec2(x, y) / vec2(textureSize(t, 0)), 0.0), k) * d; }
        void main(){
          float a = h(-1.0, -1.0), b = h(0.0, -1.0), c = h(1.0, -1.0), l = h(-1.0, 0.0), m = h(0.0, 0.0), r = h(1.0, 0.0), e = h(-1.0, 1.0), f = h(0.0, 1.0), g = h(1.0, 1.0);
          vec2 s = vec2(c + 2.0 * r + g - a - 2.0 * l - e, e + 2.0 * f + g - a - 2.0 * b - c) / 8.0; float o = 0.0;
          for (int i = 0; i < 8; i++) { float v = float(i) * 0.785398; o += h(cos(v) * 3.0, sin(v) * 3.0) + h(cos(v + 0.4) * 7.0, sin(v + 0.4) * 7.0); }
          gl_FragColor = vec4(0.5 + 0.5 * s / ${RELIEF}, 0.5 + (o / 16.0 - m) * 125.0, 1.0); if (p > 0.5) gl_FragColor.ba = textureLod(t, u, 0.0).br;
        }`,
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
    });
    R = { s: new Scene(), c: new Camera(), m };
    const q = new Mesh(g, m);
    q.frustumCulled = false;
    R.s.add(q);
  }
  const { width: w, height: h } = t.image,
    T =
      til ??
      new WebGLRenderTarget(w, h, {
        format: RGBAFormat,
        type: UnsignedByteType,
        generateMipmaps: true,
        minFilter: LinearMipmapLinearFilter,
        magFilter: LinearFilter,
        wrapS: t.wrapS,
        wrapT: t.wrapT,
        anisotropy: 8,
        depthBuffer: false,
      }),
    foer = renderer.getRenderTarget(),
    u = R.m.uniforms;
  u.t.value = t;
  u.k.value = [0, 1, 2, 3].map((i) => +(i === kanal));
  u.d.value = dyb;
  u.p.value = +tryk;
  renderer.setRenderTarget(T);
  renderer.render(R.s, R.c);
  renderer.setRenderTarget(foer);
  return T;
}
