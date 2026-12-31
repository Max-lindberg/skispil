import { BufferAttribute, BufferGeometry, Color, DoubleSide, MeshStandardMaterial } from 'three';
import { ansigt, haarfarve } from './hoved.js';

/**
 * Håret, der stikker ud i nakken og bag ørerne under hue og hjelm. Uden det slutter hovedet i en glat, malet kant, og det er det sted, kameraet ser på hele turen.
 * Det er lagt i lokker: hver lok følger hovedet og halsen ned og svajer ud i spidsen, og hårene i den samler sig, som de gør, når håret har ligget under en hue.
 * Tæt på er hvert hår et bånd for sig. På afstand er en lok tre brede bånd, for et hår, der er smallere end et billedpunkt, bliver til flimmer.
 */
const TRIN = 5; // rækker ned ad et hår

const lager = {};
export function haar(farve, grov = false) {
  const g = (lager[+grov] ??= form(grov)).clone(),
    c0 = haarfarve(farve),
    R = tal(5),
    n = g.attributes.position.count,
    C = new Float32Array(n * 3);
  // hvert hår har sin egen tone, og spidserne er bleget af solen
  for (let i = 0; i < n; i += 2 * TRIN) {
    const k = 0.7 + 0.75 * R(),
      gyld = 0.12 * R();
    for (let j = 0; j < 2 * TRIN; j++) {
      const t = (j >> 1) / (TRIN - 1),
        l = k * (0.75 + 0.75 * t);
      C.set([c0.r * l * (1 + gyld), c0.g * l, c0.b * l * (1 - gyld)], (i + j) * 3);
    }
  }
  g.setAttribute('color', new BufferAttribute(C, 3));
  return g;
}
const tal = (s) => () => ((s = (s * 16807) % 2147483647) & 0xffff) / 65536;

function form(grov) {
  const fn = ansigt(false),
    R = tal(11),
    P = [],
    N = [],
    T = [],
    I = [],
    LOKKER = 92,
    pr = grov ? 3 : 15;
  /** Hovedets overflade i en retning, set fra dets akse. */
  const ud = (f, y) => {
    let r = 0.12;
    for (let i = 0; i < 9; i++) r -= fn(Math.sin(f) * r, y, 0.004 + Math.cos(f) * r) * 0.92;
    return r;
  };
  for (let l = 0; l < LOKKER; l++) {
    // vinklen er 0 midt i nakken og 1,75 lige foran øret. Der er tyndt lige over øret, for dér ligger håret bag det
    const s = l % 2 ? 1 : -1,
      f = s * 1.78 * Math.sqrt((l + R()) / LOKKER) ** 1.15,
      af = Math.abs(f),
      oere = af > 1.2 && af < 1.66;
    if (oere && R() < 0.8) continue;
    const y0 = 0.012 - 0.026 * Math.max(0, Math.cos(f)) + 0.006 * R(),
      L = (af > 1.6 ? 0.026 : 0.05) + (0.022 * R() + 0.014 * Math.cos(f)) * (af > 1.6 ? 0.4 : 1),
      sving = (R() - 0.5) * 0.5 + (af > 1.6 ? -0.12 * s : 0.05 * s), // hen ad hovedet
      flip = 0.002 + 0.016 * R() ** 1.6, // hvor langt spidsen står ud
      lag = 0.0012 + 0.0055 * R(),
      G = [];
    for (let i = 0; i < TRIN; i++) {
      const t = i / (TRIN - 1),
        y = y0 - L * t * (1 - 0.1 * t),
        a = f + sving * t * t,
        r = ud(a, y) + lag + flip * t ** 2.6;
      G.push([a, y, r]);
    }
    for (let h = 0; h < pr; h++) {
      const q = grov ? h - 1 : (R() + R() - 1) * 1.3, // sted på tværs af lokken
        b = (R() - 0.35) * 0.0035,
        kort = 0.72 + 0.34 * R(),
        kroel = (R() - 0.5) * 0.0045,
        w0 = grov ? 0.0021 : 0.00042 + 0.0002 * R(),
        v0 = P.length / 3,
        K = [];
      for (let i = 0; i < TRIN; i++) {
        const t = (i / (TRIN - 1)) * kort * (TRIN - 1),
          i0 = Math.min(TRIN - 2, Math.floor(t)),
          e = t - i0,
          [a, y, r] = [0, 1, 2].map((c) => G[i0][c] + (G[i0 + 1][c] - G[i0][c]) * e),
          u = i / (TRIN - 1),
          br = (grov ? 0.0044 : 0.0052) * q * (1 - 0.72 * u * u) + kroel * Math.sin(u * 3.1 + h), // hårene samler sig i spidsen
          rr = r + b * (1 - 0.6 * u),
          aa = a + br / 0.085;
        K.push([Math.sin(aa) * rr, y + kroel * 0.5 * u, 0.004 + Math.cos(aa) * rr, aa]);
      }
      for (let i = 0; i < TRIN; i++) {
        const [x, y, z, a] = K[i],
          m = K[Math.max(0, i - 1)],
          o = K[Math.min(TRIN - 1, i + 1)],
          d = [o[0] - m[0], o[1] - m[1], o[2] - m[2]],
          dl = Math.hypot(...d) || 1,
          u = i / (TRIN - 1),
          w = w0 * (1 - 0.82 * u ** 2.2),
          c = Math.cos(a) * w,
          n = Math.sin(a) * w;
        P.push(x - c, y, z + n, x + c, y, z - n);
        for (let k = 0; k < 2; k++) {
          N.push(Math.sin(a) + (k ? 0.5 : -0.5) * Math.cos(a), 0.12, Math.cos(a) + (k ? -0.5 : 0.5) * Math.sin(a)); // rundt som en tråd
          T.push(d[0] / dl, d[1] / dl, d[2] / dl);
        }
        if (i) {
          const v = v0 + i * 2;
          I.push(v - 2, v, v - 1, v - 1, v, v + 1);
        }
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(P), 3));
  g.setAttribute('normal', new BufferAttribute(Float32Array.from(N), 3));
  g.setAttribute('langs', new BufferAttribute(Float32Array.from(T), 3));
  g.setIndex(new BufferAttribute(Uint32Array.from(I), 1));
  g.normalizeNormals();
  return g;
}

/** Hår skinner i et bånd på tværs af strået, og i modlys går solen igennem det: spidserne gløder. */
export function haarMateriale() {
  const m = new MeshStandardMaterial({
    color: new Color(1, 1, 1),
    vertexColors: true,
    roughness: 0.62,
    side: DoubleSide,
  });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 langs; varying vec3 vLa; varying float vNed;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLa = normalMatrix * langs; vNed = position.y;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLa; varying float vNed;')
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // inde under huen er der mørkt mellem hårene
        reflectedLight.indirectDiffuse *= smoothstep(0.022, -0.03, vNed) * 0.75 + 0.25;
        #if NUM_DIR_LIGHTS > 0
        { vec3 T = normalize(vLa), L = directionalLights[0].direction, V = geometryViewDir, lys = directionalLights[0].color * solSkygge(gP + uSolD * 0.012, uSolD); float tl = dot(T, L), tv = dot(T, V), sl = sqrt(max(0.0, 1.0 - tl * tl)), sv = sqrt(max(0.0, 1.0 - tv * tv)), k = max(0.0, sl * sv - tl * tv), bag = pow(clamp(dot(V, -L), 0.0, 1.0), 4.0);
          reflectedLight.directSpecular *= 0.3;
          reflectedLight.directSpecular += lys * (pow(max(0.0, sl * sv - tl * tv - 0.02), 60.0) * 0.045 + pow(k, 14.0) * 0.10 * sqrt(diffuseColor.rgb)) * clamp(dot(geometryNormal, L) + 0.35, 0.0, 1.0);
          reflectedLight.directDiffuse += lys * sqrt(diffuseColor.rgb) * diffuseColor.rgb * sl * bag * 1.6; }
        #endif`,
      );
  };
  m.customProgramCacheKey = () => 'haar';
  return m;
}
