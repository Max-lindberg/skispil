import {
  Bone,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  SRGBColorSpace,
  Skeleton,
  SkinnedMesh,
  TorusGeometry,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STANCE } from '../core/config.js';
import { makeSkeleton } from '../core/pose.js';
import { Bue } from './bue.js';
import { glasMateriale, remMateriale, retro, skumMateriale, stelMateriale } from './briller.js';
import { Garment } from './cloth.js';
import { luft } from './himmel.js';
import { LAG } from './skygge.js';
import { KRABBE, krabbe } from './logo.js';
import { fuld } from './looks.js';
import { box, cone, ellipsoid, len, smaxf, smin, solid } from './sdf.js';
import { TOPPE, haette } from './snit.js';
import { klaed, stofMateriale, strik } from './stof.js';

const V = (x, y, z) => new Vector3(x, y, z),
  clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  lerp = (a, b, t) => a + (b - a) * t,
  DEG = Math.PI / 180;

/** Farver pr. zone på faste dele (støvler, hjelm, luffer). */
function paint(g, pal) {
  const z = g.attributes.zone,
    c = new Float32Array(z.count * 3),
    P = pal.map((h) => new Color(h));
  for (let i = 0; i < z.count; i++) {
    const q = P[Math.round(z.getX(i))] ?? P[0];
    c[i * 3] = q.r;
    c[i * 3 + 1] = q.g;
    c[i * 3 + 2] = q.b;
  }
  g.setAttribute('color', new BufferAttribute(c, 3));
  return g;
}

/** Den første af farverne, der kan læses på bunden (kontrast 2,6). Ellers den tydeligste af mærkets egne to, for man vælger selv sine farver i menuen. */
function tydelig(bund, ...valg) {
  const lys = (f) => (_f.set(f), 0.2126 * _f.r + 0.7152 * _f.g + 0.0722 * _f.b) + 0.05,
    b = lys(bund),
    k = (f) => Math.max(lys(f), b) / Math.min(lys(f), b);
  return valg.find((f) => k(f) >= 2.6) ?? (k('#f4f1ea') > k('#12161c') ? '#f4f1ea' : '#12161c');
}
const _f = new Color();
/**
 * Grafik på oversiden og bunden af ski og bræt. Øverst i billedet er snuden.
 * Billedet strækkes ud over hele skien, så mærket tegnes i meter ud fra skiens egne mål (sh). Ellers blev krabben trukket lang.
 */
export function topsheet(o, board, base = false, sh = { length: 1.8, tip: 0.12, tail: 0.115, waist: 0.09 }) {
  const W = board ? 512 : 256,
    H = 2048,
    maerke = (z, tegn) => {
      g.save();
      g.translate(W / 2, H * (0.5 + z / sh.length));
      g.scale(W / Math.max(sh.tip, sh.tail), H / sh.length);
      tegn();
      g.restore();
    },
    c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d'),
    R = (() => {
      let s = 5;
      return () => ((s = (s * 16807) % 2147483647) & 0xffff) / 65536;
    })();
  const { c1, c2, c3, style } = o;
  g.fillStyle = base ? c2 : c1;
  g.fillRect(0, 0, W, H);
  if (base) {
    const f = tydelig(c2, c1, c3);
    if (board) {
      maerke(-0.4, () => krabbe(g, 0, 0, sh.waist * 0.94, f));
      maerke(0.24, () => (g.rotate(-Math.PI / 2), krabbe(g, 0, 0, sh.length * 0.44, f, 'ord')));
    } else {
      // ét bogstav ad gangen ned gennem hele bunden: CRAB foran bindingen og PARK bagved, så det kan læses, når han viser bunden i luften
      const k = (sh.waist * 0.86) / 126,
        trin = (sh.length * 0.8 - 0.05) / 8;
      g.fillStyle = f;
      [...'CRABPARK'].forEach((b, i) =>
        maerke((i - 3.5) * trin + (i < 4 ? -0.025 : 0.025), () => {
          g.scale(k, k);
          g.translate(-KRABBE.bogstaver[b][0] / 2, 110);
          g.fill(new Path2D(KRABBE.bogstaver[b][1]), 'evenodd');
        }),
      );
    }
  } else if (style === 'fade') {
    const q = g.createLinearGradient(0, 0, 0, H);
    q.addColorStop(0, c2);
    q.addColorStop(0.45, c1);
    q.addColorStop(1, c3);
    g.fillStyle = q;
    g.fillRect(0, 0, W, H);
  } else if (style === 'lyn') {
    g.fillStyle = c2;
    g.beginPath();
    const n = 9;
    for (let i = 0; i <= n; i++) g.lineTo(i % 2 ? W * 0.78 : W * 0.3, (i / n) * H);
    for (let i = n; i >= 0; i--) g.lineTo((i % 2 ? W * 0.78 : W * 0.3) - W * 0.26, (i / n) * H + 40);
    g.fill();
    g.fillStyle = c3;
    g.beginPath();
    for (let i = 0; i <= n; i++) g.lineTo((i % 2 ? W * 0.78 : W * 0.3) + W * 0.05, (i / n) * H);
    for (let i = n; i >= 0; i--) g.lineTo((i % 2 ? W * 0.78 : W * 0.3) + W * 0.11, (i / n) * H + 10);
    g.fill();
  } else if (style === 'flammer') {
    for (const [f, col] of [
      [1, c3],
      [0.72, c2],
    ]) {
      g.fillStyle = col;
      for (const d of [0, 1]) {
        g.beginPath();
        g.moveTo(0, d ? H : 0);
        for (let i = 0; i <= 6; i++) {
          const x = (i / 6) * W,
            y = (i % 2 ? 0.34 : 0.17) * H * f * (0.85 + R() * 0.3);
          g.lineTo(x, d ? H - y : y);
        }
        g.lineTo(W, d ? H : 0);
        g.fill();
      }
    }
  } else if (style === 'topo') {
    g.strokeStyle = c2;
    g.lineWidth = 5;
    for (let k = 0; k < 7; k++) {
      const x = R() * W,
        y = R() * H;
      for (let r = 20; r < 340; r += 26) {
        g.beginPath();
        for (let a = 0; a <= 40; a++) {
          const t = (a / 40) * 6.283,
            q = r * (1 + 0.22 * Math.sin(t * 3 + k) + 0.1 * Math.sin(t * 5 + k * 2));
          g.lineTo(x + Math.cos(t) * q * 0.8, y + Math.sin(t) * q * 1.6);
        }
        g.stroke();
      }
    }
  } else if (style === 'splat') {
    for (let i = 0; i < 160; i++) {
      g.fillStyle = R() > 0.45 ? c2 : c3;
      const x = R() * W,
        y = R() * H,
        r = R() ** 3 * W * 0.3 + 3;
      g.beginPath();
      g.ellipse(x, y, r, r * (1 + R()), R() * 3, 0, 7);
      g.fill();
    }
  } else if (style === 'tern') {
    const n = board ? 8 : 4,
      q = W / n;
    for (let j = 0; j < H / q; j++)
      for (let i = 0; i < n; i++) {
        if ((i + j) % 2) continue;
        g.fillStyle = j * q < H * 0.3 || j * q > H * 0.7 ? c2 : c1;
        g.fillRect(i * q, j * q, q, q);
      }
    g.fillStyle = c3;
    g.fillRect(0, H * 0.3, W, 14);
    g.fillRect(0, H * 0.7, W, 14);
  } else if (style === 'striber') {
    g.fillStyle = c2;
    g.fillRect(W * 0.18, 0, W * 0.16, H);
    g.fillStyle = c3;
    g.fillRect(W * 0.4, 0, W * 0.06, H);
  }
  if (!base) {
    // krabben med kløerne mod snuden og ordet på langs. Begge har en kant i skiens bundfarve, så de kan ses på alle mønstre
    const F = { krop: tydelig(c1, c3, c2), bag: c1, kant: 22 },
      L = sh.length,
      ord = (z, b) => maerke(z, () => (g.rotate(-Math.PI / 2), krabbe(g, 0, 0, b, F, 'ord')));
    if (board) {
      maerke(-0.25 * L, () => krabbe(g, 0, 0, sh.waist * 0.86, F));
      ord(0.02 * L, 0.3 * L);
    } else {
      maerke(-0.36 * L, () => krabbe(g, 0, 0, sh.waist * 1.06, { ...F, kant: 46 })); // lille mærke, så kanten skal være bredere for at skille det fra mønstret
      ord(-0.224 * L, 0.168 * L); // begynder lige foran bindingens tåstykke
      ord(0.31 * L, 0.2 * L);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Omrids: halv bredde ved z (snude = -z). */
export function outline(sh, z) {
  const L = sh.length,
    zt = 0.42 * L,
    a = Math.abs(z),
    end = z < 0 ? sh.tip : sh.tail,
    t = Math.min(1, a / zt),
    w = (sh.waist + (end - sh.waist) * t * t) / 2;
  if (a <= zt * 0.985) return w;
  const q = clamp((a - zt * 0.985) / (L / 2 - zt * 0.985), 0, 1),
    p = sh.pin ?? 2.1;
  return w * Math.max(0, 1 - q ** p) ** 0.5;
}

/** Ski eller bræt som bøjeligt net, der følger fysikkens fem segmenter. */
function skiMesh(sh, segs, board, look, mats) {
  const L = sh.length,
    n = 72,
    zt = 0.42 * L,
    th = board ? 0.013 : 0.02,
    rise = (z) => {
      const a = Math.abs(z),
        s0 = zt * (board ? 0.94 : 0.93),
        q = clamp((a - s0) / (L / 2 - s0), 0, 1);
      return q * q * (board ? 0.075 : z < 0 ? 0.085 : 0.06);
    },
    half = (z) => th * lerp(1, 0.5, clamp((Math.abs(z) - 0.12 * L) / (0.38 * L), 0, 1)),
    mx = Math.max(sh.tip, sh.tail) / 2,
    bue = new Bue(segs),
    parts = [];
  // tværsnit: [x-andel, x-tillæg, y 0=bund 1=top], gruppe
  const strips = [
    {
      m: 0,
      pts: [
        [-0.965, 1],
        [-0.5, 1],
        [0, 1.03],
        [0.5, 1],
        [0.965, 1],
      ],
      uv: 1,
    },
    {
      m: 1,
      pts: [
        [-1, 0.16],
        [-1, 0.75],
        [-0.965, 1],
      ],
    },
    {
      m: 1,
      pts: [
        [0.965, 1],
        [1, 0.75],
        [1, 0.16],
      ],
    },
    {
      m: 3,
      pts: [
        [-1, 0],
        [-1, 0.16],
      ],
    },
    {
      m: 3,
      pts: [
        [1, 0.16],
        [1, 0],
      ],
    },
    {
      m: 2,
      pts: [
        [1, 0],
        [0, 0],
        [-1, 0],
      ],
      uv: 1,
    },
  ];
  const zs = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      u =
        t < 0.14
          ? (1 - Math.cos((t / 0.14) * 1.5708)) * 0.08
          : t > 0.86
            ? 1 - (1 - Math.cos(((1 - t) / 0.14) * 1.5708)) * 0.08
            : 0.08 + ((t - 0.14) / 0.72) * 0.84;
    zs.push(L / 2 - u * L);
  }
  zs[0] = L / 2 - 0.0008;
  zs[n] = -L / 2 + 0.0008;
  for (const s of strips) {
    const p = [],
      uv = [],
      idx = [],
      si = [],
      sw = [],
      M = s.pts.length;
    for (const z of zs) {
      const w = outline(sh, z),
        h = half(z),
        y0 = -0.012 + rise(z);
      const [a, b, t] = bue.led2(z);
      for (const [fx, fy] of s.pts) {
        const x = fx * w;
        p.push(x, y0 + fy * h, z);
        uv.push(0.5 + (s.m === 2 ? -1 : 1) * (x / mx) * 0.5, 0.5 - z / L);
        si.push(a, b, 0, 0);
        sw.push(1 - t, t, 0, 0);
      }
    }
    for (let i = 0; i < n; i++)
      for (let k = 0; k < M - 1; k++) {
        const a = i * M + k;
        idx.push(a, a + 1, a + M, a + 1, a + M + 1, a + M);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new Float32BufferAttribute(sw, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push([g, s.m]);
  }
  const bones = bue.led.map(() => {
      const b = new Bone();
      b.matrixAutoUpdate = false;
      b.matrixWorldAutoUpdate = false;
      return b;
    }),
    sk = new Skeleton(
      bones,
      bue.led.map((l) => new Matrix4().makeTranslation(0, 0, -l.z)),
    ),
    G = new Group();
  for (let k = 0; k < 4; k++) {
    const g = mergeGeometries(parts.filter((q) => q[1] === k).map((q) => q[0])),
      m = new SkinnedMesh(g, mats[k]);
    m.bind(sk, new Matrix4());
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
    G.add(m);
  }
  return { group: G, bones, bue };
}

// ------------------------------------------------------------------ faste dele

/** Tegner noget et stykke længere væk fra kameraet, end det er, uden at det flytter sig på skærmen. Så dækker stoffet foran det altid. hvor = GLSL-udtryk fra 0 til 1. */
function bagved(m, navn, meter, hvor) {
  m.onBeforeCompile = (s) =>
    (s.vertexShader = s.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
    { vec4 q = projectionMatrix * vec4(mvPosition.xyz * (1.0 + ${meter.toFixed(3)} * ${hvor} / length(mvPosition.xyz)), 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }`,
    ));
  m.customProgramCacheKey = () => `bagved ${navn} ${meter} ${hvor}`;
  return m;
}

function skiBoot() {
  const fn = (x, y, z) => {
    let d = cone(x * 1.02, y, z, [0, -0.008, -0.1], [0, 0.0, 0.082], 0.047, 0.05);
    d = smin(d, cone(x, y, z, [0, 0.0, -0.045], [0, 0.075, 0.045], 0.05, 0.056), 0.03);
    d = smaxf(d, -0.052 - y, 0.012);
    d = Math.min(d, box(x, y, z, 0, -0.063, 0, 0.035, 0.014, 0.155, 0.006));
    // spænder
    for (const [zz, yy, a] of [
      [-0.075, 0.03, 0.35],
      [-0.03, 0.052, 0.7],
    ]) {
      const c = Math.cos(a),
        s = Math.sin(a),
        Y = (y - yy) * c + (z - zz) * s,
        Zz = -(y - yy) * s + (z - zz) * c;
      d = Math.min(d, box(x, Y, Zz, 0.012, 0.004, 0, 0.034, 0.005, 0.009, 0.003));
    }
    return d;
  };
  return solid(fn, [-0.075, -0.09, -0.175], [0.075, 0.15, 0.175], 0.0085, (x, y, z) =>
    y < -0.047
      ? 1
      : z < -0.105
        ? 1
        : (Math.abs(z + 0.082) < 0.012 || Math.abs(z + 0.046) < 0.014) && y > 0.022 && y < 0.075
          ? 2
          : 0,
  );
}
function skiCuff(sk) {
  const b = -sk.shin / 2,
    fn = (x, y, z) => {
      let d = cone(x, y, z * 0.95, [0, b + 0.01, 0.004], [0, b + 0.24, 0.0], 0.062, 0.07);
      d = Math.max(d, y - (b + 0.235 + z * 0.35));
      d = Math.max(d, -cone(x, y, z, [0, b + 0.05, 0], [0, b + 0.4, 0], 0.052, 0.058));
      for (const yy of [0.07, 0.125, 0.18])
        d = Math.min(d, box(x, y, z, 0.0, b + yy, -0.059, 0.034, 0.008, 0.009, 0.003)); // spænder: flade nok til at blive under buksebenet
      return d;
    };
  return solid(fn, [-0.09, b - 0.07, -0.1], [0.09, b + 0.3, 0.1], 0.0095, (x, y, z) =>
    z < -0.056 && Math.abs(x) < 0.04 && [0.07, 0.125, 0.18].some((q) => Math.abs(y - b - q) < 0.011)
      ? 2
      : y > b + 0.2
        ? 1
        : 0,
  );
}
function boardBoot() {
  const fn = (x, y, z) => {
    let d = cone(x, y, z, [0, -0.014, -0.098], [0, -0.004, 0.08], 0.053, 0.054);
    d = smin(d, cone(x, y, z, [0, 0.0, -0.05], [0, 0.08, 0.042], 0.054, 0.06), 0.035);
    d = smaxf(d, -0.054 - y, 0.012);
    d = smin(d, box(x, y, z, 0, -0.063, -0.004, 0.047, 0.013, 0.15, 0.012), 0.012);
    return d - 0.0016 * Math.sin(y * 210) * (z < -0.02 && y > 0 ? 1 : 0);
  };
  return solid(fn, [-0.08, -0.09, -0.18], [0.08, 0.16, 0.175], 0.0085, (x, y, z) =>
    y < -0.05 ? 1 : Math.abs(x) < 0.02 && z < 0.0 && y > 0.02 ? 2 : z < -0.095 || z > 0.075 ? 1 : 0,
  );
}
function boardCuff(sk) {
  const b = -sk.shin / 2,
    fn = (x, y, z) => {
      let d = cone(x, y, z * 0.92, [0, b + 0.0, 0.006], [0, b + 0.2, -0.002], 0.062, 0.06);
      d = Math.max(d, y - (b + 0.18 + z * 0.08)); // lav bagtil, ellers stikker kanten gennem buksebenet
      return (
        Math.max(d, -cone(x, y, z, [0, b + 0.05, 0], [0, b + 0.4, 0], 0.05, 0.05)) -
        0.0014 * Math.sin(y * 190) * (z < -0.03 ? 1 : 0)
      );
    };
  return solid(fn, [-0.09, b - 0.07, -0.1], [0.09, b + 0.27, 0.1], 0.0095, (x, y, z) =>
    Math.abs(x) < 0.02 && z < 0 ? 2 : y > b + 0.165 ? 1 : 0,
  );
}

export const helmetShell = (x, y, z) => {
  let d = ellipsoid(x, y, z, 0, 0.038, 0.01, 0.109, 0.113, 0.135);
  const cut = 0.018 - y + (z > 0.02 ? -0.045 : 0) + Math.max(0, -z) * 0.32; // underkant: lav i nakken, høj over brillen
  d = smaxf(d, cut, 0.012);
  for (const s of [-1, 1]) d = smin(d, ellipsoid(x, y, z, s * 0.093, -0.022, 0.018, 0.02, 0.05, 0.042), 0.012);
  return d;
};
function helmet() {
  const fn = (x, y, z) => {
    let d = helmetShell(x, y, z);
    d = smaxf(d, -ellipsoid(x, y, z, 0, 0.012, 0.0, 0.092, 0.115, 0.112), 0.006);
    // luftkanaler
    for (const [cx, w] of [
      [0, 0.0055],
      [-0.04, 0.005],
      [0.04, 0.005],
    ])
      d = smaxf(d, -cone(x, y, z, [cx, 0.16, -0.055], [cx * 1.15, 0.155, 0.05], w, w), 0.004);
    return d;
  };
  return solid(fn, [-0.135, -0.09, -0.15], [0.135, 0.17, 0.165], 0.0088, (x, y, z) =>
    Math.abs(x) > 0.088 && y < 0.02 ? 1 : y < 0.012 && z > 0.05 ? 1 : 0,
  );
}
function beanie(pom) {
  const fn = (x, y, z) => {
    let d = ellipsoid(x, y, z, 0, 0.048, 0.008, 0.099, 0.118, 0.12);
    d = Math.max(d, 0.004 - y + Math.max(0, -z) * 0.28 - Math.max(0, z) * 0.14);
    const yb = 0.032 - z * 0.2,
      band = Math.max(ellipsoid(x, y, z, 0, 0.03, 0.008, 0.108, 0.16, 0.128), Math.abs(y - yb) - 0.026);
    d = smin(d, band, 0.006);
    d = Math.max(d, -ellipsoid(x, y, z, 0, 0.0, 0.0, 0.086, 0.118, 0.1)); // ribberne laves i strik() i stof.js: som net blev de hakkede på toppen
    if (pom)
      d = Math.min(
        d,
        len(x, y - 0.187, z - 0.012) - 0.036 - 0.005 * Math.sin(x * 210) * Math.sin(y * 190) * Math.sin(z * 200),
      );
    return d;
  };
  return solid(fn, [-0.13, -0.07, -0.14], [0.13, 0.24, 0.16], 0.0075, (x, y, z) =>
    y > 0.158 ? 1 : Math.abs(y - (0.032 - z * 0.2)) < 0.027 ? 1 : 0,
  );
}
/** Ansigtet med eller uden halsedisse som afstandsfunktion. Brillens skum søger ind til den. */
export const ansigt = (mask) => (x, y, z) => {
  let d = ellipsoid(x, y, z, 0, 0.012, 0.004, 0.077, 0.108, 0.094);
  d = smin(d, ellipsoid(x, y, z, 0, -0.058, -0.03, 0.054, 0.05, 0.057), 0.035);
  d = smin(d, cone(x, y, z, [0, 0.022, -0.09], [0, -0.022, -0.106], 0.008, 0.0125), 0.014);
  d = smin(d, ellipsoid(x, y, z, 0, -0.053, -0.083, 0.02, 0.0065, 0.009), 0.007);
  d = smin(d, ellipsoid(x, y, z, 0, -0.085, -0.075, 0.02, 0.014, 0.014), 0.018);
  d = smin(d, cone(x, y, z, [0, -0.05, 0.012], [0, -0.2, 0.014], 0.05, 0.054), 0.025);
  if (mask) {
    let m = smin(
      ellipsoid(x, y, z, 0, -0.045, -0.024, 0.071, 0.068, 0.084),
      ellipsoid(x, y, z, 0, -0.02, 0.0, 0.086, 0.06, 0.099),
      0.03,
    );
    m = smin(m, cone(x, y, z, [0, -0.02, -0.1], [0, -0.03, -0.108], 0.012, 0.014), 0.02);
    m = smin(m, cone(x, y, z, [0, -0.09, 0.0], [0, -0.21, 0.01], 0.066, 0.078), 0.03);
    m += 0.0022 * Math.sin(y * 120 + Math.cos(x * 40) * 1.4) * (y < -0.07 ? 1 : 0);
    m = Math.max(m, y + 0.006 + Math.max(0, z) * -0.1);
    d = Math.min(d, m);
  }
  return Math.max(d, -0.205 - y);
};
function face(mask) {
  return solid(ansigt(mask), [-0.105, -0.215, -0.135], [0.105, 0.13, 0.12], 0.0072, (x, y, z) =>
    mask && y < -0.0055 ? 1 : 0,
  );
}
/** Huen uden riller: det, brillen og remmen ligger på. */
export const hueF = (x, y, z) =>
  Math.min(
    Math.max(
      ellipsoid(x, y, z, 0, 0.048, 0.008, 0.099, 0.118, 0.12),
      0.004 - y + Math.max(0, -z) * 0.28 - Math.max(0, z) * 0.14,
    ),
    Math.max(ellipsoid(x, y, z, 0, 0.03, 0.008, 0.108, 0.16, 0.128), Math.abs(y - (0.032 - z * 0.2)) - 0.026),
  );
const brilleform = {};
/** Retro-brillen til et bestemt hoved. Formen huskes, for den afhænger kun af hjelm eller hue og halsedisse. */
function brille(hue, mask) {
  const k = `${+hue}${+mask}`,
    B = (brilleform[k] ??= retro(ansigt(mask), hue ? hueF : helmetShell));
  return ['stel', 'skum', 'glas', 'rem'].map((n) => B[n].clone());
}
function goggles() {
  const shell = (x, y, z, e) => ellipsoid(x, y, z, 0, 0.004, 0.002, 0.092 + e, 0.115 + e, 0.108 + e),
    fr = (x, y, z) => {
      let d = Math.max(shell(x, y, z, 0.017), -shell(x, y, z, -0.012));
      const nose = Math.max(0, 0.026 - Math.abs(x)) * 0.55;
      d = smaxf(d, box(x, y, z, 0, 0.012 + nose * 0.5, -0.08, 0.083, 0.041 - nose * 0.5, 0.07, 0.024), 0.006);
      return d;
    },
    le = (x, y, z) => {
      const nose = Math.max(0, 0.024 - Math.abs(x)) * 0.55;
      return smaxf(
        Math.max(shell(x, y, z, 0.0205), -shell(x, y, z, 0.012)),
        box(x, y, z, 0, 0.0125 + nose * 0.5, -0.09, 0.075, 0.0325 - nose * 0.5, 0.07, 0.02),
        0.003,
      );
    };
  return [
    solid(fr, [-0.115, -0.06, -0.15], [0.115, 0.085, 0.02], 0.0058, () => 0),
    solid(le, [-0.105, -0.05, -0.15], [0.105, 0.075, 0.0], 0.0052, () => 0),
  ];
}
function strap(type) {
  const fn = (x, y, z) => {
    const s =
        type === 'helmet'
          ? helmetShell(x, y, z) - 0.0035
          : ellipsoid(x, y, z, 0, 0.03, 0.008, 0.111, 0.163, 0.131) - 0.001,
      yb = 0.02 + clamp((z + 0.06) * 0.12, 0, 0.022);
    return Math.max(Math.abs(s) - 0.0028, Math.abs(y - yb) - 0.0175, -0.088 - z);
  };
  return solid(fn, [-0.14, -0.03, -0.11], [0.14, 0.085, 0.17], 0.0058, () => 0);
}
function gloveParts(sk, s) {
  const y = -sk.fore / 2,
    m = -s, // håndfladens side
    pal = (x, yy, z) => {
      let d = ellipsoid(x, yy, z, m * 0.002, y - 0.052, 0.0, 0.027, 0.056, 0.047);
      d = smin(d, cone(x, yy, z, [m * 0.006, y - 0.028, -0.03], [m * 0.024, y - 0.082, -0.056], 0.019, 0.0165), 0.014);
      d = smin(d, cone(x, yy, z, [0, y + 0.075, 0], [0, y - 0.012, 0], 0.05, 0.04), 0.012);
      const r = Math.abs(yy - y - 0.004) - 0.006;
      return d + 0.004 * Math.exp(-((r * 180) ** 2) * 0.2) * (yy > y - 0.01 ? 1 : 0);
    },
    fin = (x, yy, z) => {
      let d = cone(x, yy, z * 0.52, [0, 0.0, 0.002], [m * 0.006, -0.066, 0.002], 0.0225, 0.0195);
      for (const q of [-0.016, 0.004, 0.022]) d += 0.0016 * Math.exp(-(((z - q) / 0.0035) ** 2));
      return d;
    };
  return [
    solid(pal, [-0.075, y - 0.13, -0.09], [0.075, y + 0.1, 0.075], 0.0078, (x, yy, z) =>
      yy > y + 0.045 ? 1 : x * m > 0.012 && yy < y - 0.01 ? 1 : 0,
    ),
    solid(fin, [-0.045, -0.1, -0.06], [0.045, 0.035, 0.06], 0.0072, (x) => (x * m > 0.008 ? 1 : 0)),
  ];
}

/** Hvor stift et stof er at bøje. */
export const STIV = { puffer: 1, fleece: 0.35, bomuld: 0.3, denim: 0.8 };
const M = (g, mat) => {
  const m = new Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  m.frustumCulled = false;
  return m;
};

/** Hud: lyset trænger et stykke ind og kommer rødt ud igen, så skyggekanten bliver blød og varm. Kun der, hvor farven er hudens, for halsedisse og ansigt er ét net. */
function hud(m, farve) {
  const c = new Color(farve);
  m.onBeforeCompile = (s) => {
    s.uniforms.uHud = { value: c };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHud; float gHud;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        gHud = smoothstep(0.20, 0.06, distance(diffuseColor.rgb, uHud)); { float l = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(l), diffuseColor.rgb, 0.70) * vec3(1.04, 0.97, 0.98), gHud); }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        { float w = dot(geometryNormal, directionalLights[0].direction); vec3 k = vec3(0.42, 0.16, 0.09); vec3 om = clamp((w + k) / (1.0 + k), 0.0, 1.0) - clamp(w, 0.0, 1.0); reflectedLight.directDiffuse += directionalLights[0].color * gSol * om * diffuseColor.rgb * RECIPROCAL_PI * gHud; }
        #endif`,
      );
  };
  m.customProgramCacheKey = () => 'hud';
  return m;
}

/**
 * Alt det synlige ved rytteren. Tegnes udelukkende ud fra en tilstand S (alle kroppes sted og drejning), så live og replay er samme kode.
 */
export class RiderView {
  constructor(scene, cfg, look) {
    this.scene = scene;
    this.root = new Group();
    scene.add(this.root);
    this.v = V(0, 0, 0);
    this.a = V(0, 0, 0);
    this.baekken = new Quaternion();
    this.last = null;
    this.curl = [0.6, 0.6];
    this.set(cfg, look);
  }
  dispose() {
    this.root.traverse((o) => {
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.skeleton?.dispose();
    });
    this.root.clear();
  }

  set(cfg, look) {
    this.dispose();
    this.cfg = cfg;
    this.look = look;
    look = fuld(look); // gamle outfits mangler nogle felter: her får de det, de betød dengang
    const sk = (this.sk = makeSkeleton(cfg.body)),
      board = (this.board = cfg.gear === 'board'),
      st = cfg.stance[cfg.gear] ?? STANCE[cfg.gear],
      R = this.root;
    this.parts = [];
    const put = (part, obj) => {
      obj.matrixAutoUpdate = false;
      R.add(obj);
      this.parts.push({ part, obj });
      return obj;
    };
    const vc = (rough, metal = 0) =>
      new MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal });

    // --- hoved
    const H = new Group(),
      isH = look.head.type === 'helmet';
    H.add(M(paint(face(look.mask.on), [look.skin, look.mask.c1]), hud(vc(0.58), look.skin)));
    H.add(
      M(
        paint(isH ? helmet() : beanie(look.head.type === 'pom'), [look.head.c1, look.head.c2]),
        isH ? vc(0.34) : strik(vc(0.95)),
      ),
    );
    if (look.goggles.form === 'retro') {
      const [stel, skum, glas, rem] = brille(!isH, look.mask.on);
      H.add(
        M(stel, stelMateriale(look.goggles)),
        M(skum, skumMateriale()),
        M(glas, glasMateriale(look.goggles)),
        M(rem, remMateriale(look.goggles)),
      );
    } else this.#smalBrille(H, look, isH);
    H.scale.setScalar(Math.sqrt(sk.k));
    const HG = new Group();
    HG.add(H);
    put(3, HG);
    this.head = H;

    // --- undertrøje og fyld, så man aldrig ser lige igennem jakken
    const fz = sk.fat,
      // Bukserne tegnes et stykke bag overdelen (stof.js), og fyldet skal ligge bag bukserne igen. Ellers ser man det mørke fyld i stedet for buksebagen,
      // når trøjen letter i et greb. Fra brystet og op til halsen skal det blive, hvor det er.
      // Under en T-shirt er fyldet kroppen af den langærmede trøje: den kan ses, når man kigger op i det korte ærme.
      indre =
        TOPPE[look.jacket.type]?.slut < 1
          ? new Color(look.jacket.under?.c1 ?? look.jacket.c3).multiplyScalar(0.3)
          : new Color(look.jacket.c3).multiplyScalar(0.16),
      under = [1, 1, -0.02].map((op) =>
        bagved(
          new MeshStandardMaterial({ color: indre, roughness: 0.95 }),
          'fyld',
          0.28,
          `(0.18 + 0.82 * smoothstep(${(op + 0.08).toFixed(3)}, ${op.toFixed(3)}, position.y))`,
        ),
      ),
      fill = (part, fn, r, mat = under[part], h = 0.022) =>
        put(
          part,
          M(
            solid(fn, [-r, -r, -r], [r, r, r], h, () => 0),
            mat,
          ),
        ),
      T = TOPPE[look.jacket.type],
      krave = (x, y, z) => cone(x, y, z, [0, 0.08, 0.004], [0, 0.17 * sk.k, 0.0], 0.082, 0.07),
      skuldre = (x, y, z) =>
        cone(
          x,
          y,
          z,
          [-sk.shoulderW * 0.86, 0.082 * sk.k, 0],
          [sk.shoulderW * 0.86, 0.082 * sk.k, 0],
          0.05 * fz,
          0.05 * fz,
        );
    fill(
      2,
      (x, y, z) =>
        smin(
          ellipsoid(x, y, z, 0, -0.01, 0.0, 0.142 * fz, 0.15, 0.094 * fz),
          T?.hals === 'rund' ? skuldre(x, y, z) : smin(skuldre(x, y, z), krave(x, y, z), 0.05),
          0.05,
        ),
      0.27,
    );
    // en rund hals viser huden: kravebenet og halsens rod, lige under halslinningen
    if (T?.hals === 'rund')
      fill(
        2,
        (x, y, z) =>
          smin(
            ellipsoid(x, y, z, 0, 0.088 * sk.k, 0.0, 0.098 * fz, 0.062, 0.082 * fz),
            cone(x, y, z, [0, 0.09, 0.01], [0, 0.17 * sk.k, 0.014], 0.062, 0.05),
            0.05,
          ),
        0.2,
        look.mask.on
          ? new MeshStandardMaterial({ color: look.mask.c1, roughness: 0.72 })
          : hud(new MeshStandardMaterial({ color: look.skin, roughness: 0.58 }), look.skin),
        0.012,
      );
    fill(1, (x, y, z) => ellipsoid(x, y, z, 0, 0, 0, 0.13 * fz, 0.14, 0.09 * fz), 0.2);
    fill(0, (x, y, z) => ellipsoid(x, y, z, 0, -0.01, 0.006, 0.142 * fz, 0.12, 0.1 * fz), 0.2);

    // --- luffer
    this.fingers = [];
    for (let i = 0; i < 2; i++) {
      const [p, f] = gloveParts(sk, i ? 1 : -1),
        g = new Group(),
        mat = vc(0.7);
      g.add(M(paint(p, [look.gloves.c1, look.gloves.c2]), mat));
      const fi = M(paint(f, [look.gloves.c1, look.gloves.c2]), mat);
      fi.position.set(0, -sk.fore / 2 - 0.09, 0);
      g.add(fi);
      this.fingers.push(fi);
      put(5 + i * 2, g);
    }

    // --- støvler
    // Skaftet tegnes 8 cm bag buksebenet, så et spænde aldrig stikker ud gennem stoffet, når læggen ligger ned. Nede ved sålen bliver støvlen, hvor den er
    const mb = bagved(vc(0.38), 'stoevle', 0.06, 'smoothstep(-0.01, 0.05, position.y)'),
      ms = bagved(vc(0.38), 'skaft', 0.08, '1.0'),
      metal = (this.mMetal ??= new MeshStandardMaterial({ color: 0xaab2bb, metalness: 0.9, roughness: 0.32 })),
      pb = [look.boots.c1, look.boots.c2, board ? '#d9dde2' : '#9aa3ad'];
    const lower = paint(board ? boardBoot() : skiBoot(), pb),
      cuff = paint(board ? boardCuff(sk) : skiCuff(sk), pb);
    for (let i = 0; i < 2; i++) {
      put(10 + i * 3, M(lower, mb));
      put(9 + i * 3, M(cuff, ms));
    }

    // --- ski / bræt
    const sh = cfg.shape,
      frac = board ? [0.17, 0.21, 0.24, 0.21, 0.17] : [0.16, 0.2, 0.28, 0.2, 0.16],
      segs = [];
    let z = sh.length / 2;
    for (let j = 0; j < 5; j++) {
      const l = frac[j] * sh.length;
      segs.push({ zc: z - l / 2, len: l });
      z -= l;
    }
    this.segs = segs;
    const g = look.gear,
      mats = [
        new MeshPhysicalMaterial({
          map: topsheet(g, board, false, sh),
          roughness: 0.32,
          clearcoat: 0.6,
          clearcoatRoughness: 0.12,
        }),
        new MeshStandardMaterial({ color: g.c1, roughness: 0.5 }),
        new MeshStandardMaterial({ map: topsheet(g, board, true, sh), roughness: 0.28 }),
        new MeshStandardMaterial({ color: 0x9aa2aa, metalness: 0.95, roughness: 0.3 }),
      ];
    this.skis = [];
    for (let i = 0; i < (board ? 1 : 2); i++) {
      const s = skiMesh(sh, segs, board, look, mats);
      R.add(s.group);
      this.skis.push(s);
    }
    this.nb = 14 + (board ? 5 : 10);

    // --- bindinger (følger skien, så de bliver på den, når støvlen slipper)
    const dark = new MeshStandardMaterial({ color: g.bind, roughness: 0.45, metalness: 0.15 }),
      B = (w, h, d, x, y, zz, r = 0) => {
        const q = new BoxGeometry(w, h, d);
        if (r) q.rotateX(r);
        return q.translate(x, y, zz);
      };
    if (!board) {
      const black = mergeGeometries([
          B(0.062, 0.012, 0.13, 0, 0.016, -0.165),
          B(0.05, 0.034, 0.062, 0, 0.036, -0.186),
          B(0.066, 0.02, 0.03, 0, 0.05, -0.156),
          B(0.058, 0.012, 0.15, 0, 0.016, 0.17),
          B(0.046, 0.05, 0.05, 0, 0.042, 0.176),
          B(0.036, 0.016, 0.085, 0, 0.07, 0.196, -0.5),
        ]),
        met = mergeGeometries([
          new CylinderGeometry(0.007, 0.007, 0.05, 8).translate(0, 0.045, -0.2),
          B(0.012, 0.012, 0.09, -0.044, 0.026, 0.12),
          B(0.012, 0.012, 0.09, 0.044, 0.026, 0.12),
        ]);
      for (let i = 0; i < 2; i++) {
        const q = new Group();
        q.add(M(black, dark), M(met, metal));
        put(14 + i * 5 + 2, q);
      }
    } else {
      const gf = st.goofy,
        yaw0 = (gf ? -90 : 90) * DEG;
      const plate = mergeGeometries([
          B(0.118, 0.014, 0.25, 0, 0.02, 0.0),
          B(0.012, 0.045, 0.2, -0.062, 0.042, 0.02),
          B(0.012, 0.045, 0.2, 0.062, 0.042, 0.02),
          ...[-1, 1].map((s) => B(0.03, 0.12, 0.012, s * 0.04, 0.1, 0.14, 0.12)),
          B(0.104, 0.1, 0.012, 0, 0.21, 0.133, 0.1),
          B(0.09, 0.07, 0.012, 0, 0.075, 0.138, 0.1),
        ]),
        band = (r, w, y, zz, tilt) => {
          const t = new TorusGeometry(r, w * 0.5, 4, 22, Math.PI * 0.98);
          t.scale(1, 1.0, 1);
          t.applyMatrix4(new Matrix4().makeScale(1, 1, 3.4));
          t.rotateX(tilt);
          return t.translate(0, y, zz);
        },
        straps = mergeGeometries([band(0.068, 0.012, 0.09, -0.012, -0.62), band(0.063, 0.01, 0.045, -0.098, -0.25)]);
      for (let i = 0; i < 2; i++) {
        const front = (i === 0) !== !!gf,
          zb = ((front ? -1 : 1) * st.width) / 2 + (st.setback || 0),
          j = front ? 3 : 1,
          bind = (front ? st.front : st.back) * DEG * (gf ? -1 : 1),
          o = new Group(),
          q = new Group();
        q.add(M(plate, dark), M(straps, new MeshStandardMaterial({ color: g.c2, roughness: 0.6 })));
        q.position.set(0, -0.012, zb - segs[j].zc);
        q.rotation.y = bind - yaw0;
        o.add(q);
        put(14 + j, o);
      }
    }

    // --- tøj
    this.garments = [];
    for (const [kind, o] of [
      ['pants', look.pants],
      ['jacket', look.jacket],
    ]) {
      const G = new Garment(
          sk,
          kind,
          { ...o, jakke: kind === 'pants' ? look.jacket : null, stiff: STIV[o.fabric] ?? 0.5 },
          board,
          0.025,
        ),
        m = (this['m' + kind] ??= stofMateriale(kind)),
        me = M(G.geo, m);
      R.add(me);
      this.garments.push(G);
    }
    this.haette = null;
    if (T?.hals === 'krave') {
      const g = haette(sk, look.jacket),
        P = g.attributes.position,
        n = P.count,
        rest = new Float32Array(n * 3),
        info = new Float32Array(n * 2),
        by = sk.toSpine1 + sk.abd + sk.chest / 2; // brystets højde, når tøjet er syet
      for (let i = 0; i < n; i++) {
        rest.set([P.getX(i) / sk.k, (P.getY(i) + by) / sk.k, P.getZ(i) / sk.k], i * 3);
        info[i * 2] = 6 + g.attributes.zone.getX(i);
      }
      g.setAttribute('rest', new BufferAttribute(rest, 3));
      g.setAttribute('info', new BufferAttribute(info, 2));
      const G = new Group();
      G.add(M(g, this.mjacket));
      put(2, G);
      this.haette = {
        g,
        P0: P.array.slice(),
        N0: g.attributes.normal.array.slice(),
        v: 0,
        a: 0,
        vist: 0,
        y: sk.off.shoulder[1].y + 0.06,
      };
    }
    // Stoffet skal vide, hvilken side af kroppen kameraet ser, så den fjerne side af trøjens kant kan ligge bagest (stof.js). Hætten deler materiale med trøjen
    // og kan blive tegnet først, så begge skal sætte retningen. Ellers er den ét billede for gammel.
    for (const m of [this.mjacket, this.mpants]) {
      const kam = (r, s, cam) =>
        this.last &&
        m.userData.u.uKam.value
          .setFromMatrixPosition(cam.matrixWorld)
          .sub(this.last)
          .normalize()
          .applyQuaternion(this.baekken);
      R.traverse((o) => o.material === m && (o.onBeforeRender = kam));
    }
    this.recolor(this.look);
    R.traverse((o) => {
      if (o.castShadow) o.layers.enable(LAG.rytter);
      [].concat(o.material ?? []).forEach((m) => luft(m, true));
    });
    this.last = null;
  }

  /** Brillen, som den var før retro-stellet. Bruges af gemte outfits og af «Smal» i menuen. */
  #smalBrille(H, look, isH) {
    const [fr, le] = goggles();
    H.add(M(fr, new MeshStandardMaterial({ color: look.goggles.frame, roughness: 0.45 })));
    const lens = new MeshPhysicalMaterial({
      color: look.goggles.lens,
      metalness: 0.92,
      roughness: 0.07,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      iridescence: 0.7,
      iridescenceIOR: 1.8,
    });
    lens.envMapIntensity = 1.2;
    lens.onBeforeCompile = (s) => {
      // spejlglas: himmel foroven, lys horisont, mørk sne forneden
      s.fragmentShader = s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `{ vec3 r = (vec4(reflect(-normalize(vViewPosition), normal), 0.0) * viewMatrix).xyz; float y = r.y;
          vec3 b = diffuse; vec3 g = mix(b * 0.10, b * 1.05, smoothstep(-0.35, 0.02, y)); g = mix(g, mix(b.gbr, b, 0.45) * 0.5, smoothstep(0.03, 0.6, y)); g += vec3(1.0, 0.95, 0.85) * exp(-pow((y - 0.03) * 16.0, 2.0)) * 0.55;
          outgoingLight = outgoingLight * 0.35 + g * 0.85; }
        #include <opaque_fragment>`,
      );
    };
    H.add(M(le, lens));
    H.add(M(strap(isH ? 'helmet' : 'hue'), new MeshStandardMaterial({ color: look.goggles.strap, roughness: 0.85 })));
  }

  recolor(look) {
    this.look = look;
    const L = fuld(look);
    for (const k of ['pants', 'jacket']) klaed(this['m' + k], k, L, this.sk);
  }

  visible(v) {
    this.root.visible = v;
  }

  /** Hætten hænger i nakken som en tung pose: den letter i et flip og falder tilbage på ryggen i landingen. */
  #sving(S, dt, g) {
    const H = this.haette;
    if (!H) return;
    if (dt > 0.12 || dt < 0 || !this.last) H.a = H.v = 0;
    else if (dt > 0) {
      // tyngden, som den føles i brystets egne retninger, når kroppen falder og drejer
      _a.set(-this.a.x, -g - this.a.y, -this.a.z).applyQuaternion(_q.set(S[17], S[18], S[19], S[20]).conjugate());
      const kraft = clamp((-0.105 * _a.z - 0.055 * _a.y) / 0.54, -2.4, 1.2),
        n = Math.ceil(dt * 120);
      for (let i = 0; i < n; i++) {
        H.v += (kraft * 62 - H.a * 46 - H.v * 8) * (dt / n);
        H.a += (H.v * dt) / n;
        if (H.a > 0) [H.a, H.v] = [0, Math.min(0, -H.v * 0.2)];
        if (H.a < -0.75) [H.a, H.v] = [-0.75, 0];
      }
    }
    if (Math.abs(H.a - H.vist) < 0.004) return;
    H.vist = H.a;
    const P = H.g.attributes.position,
      N = H.g.attributes.normal;
    for (let i = 0; i < P.array.length; i += 3) {
      const z = H.P0[i + 2] - 0.075,
        y = H.P0[i + 1] - H.y,
        w = clamp((z - 0.012) / 0.05, 0, 1),
        a = H.a * w * w * (3 - 2 * w),
        c = Math.cos(a),
        s = Math.sin(a);
      P.array[i + 1] = H.y + y * c - z * s;
      P.array[i + 2] = 0.075 + y * s + z * c;
      N.array[i + 1] = H.N0[i + 1] * c - H.N0[i + 2] * s;
      N.array[i + 2] = H.N0[i + 1] * s + H.N0[i + 2] * c;
    }
    P.needsUpdate = N.needsUpdate = true;
  }

  /** dt = spiltid siden sidst. S = [x,y,z,qx,qy,qz,qw] pr. krop. */
  update(S, dt, { wind = [0, 0, 0], g = 9.81, t = 0, grab = [0, 0], gust = 0, sub = 5 } = {}) {
    if (S.length < this.nb * 7) return;
    for (const { part, obj } of this.parts) {
      const e = part * 7;
      obj.matrix.compose(_p.set(S[e], S[e + 1], S[e + 2]), _q.set(S[e + 3], S[e + 4], S[e + 5], S[e + 6]), _one);
      obj.matrixWorldNeedsUpdate = true;
    }
    this.#sving(S, dt, g);
    this.skis.forEach((s, i) => s.bue.regn(S, 14 + i * 5, (j, p, q) => s.bones[j].matrixWorld.compose(p, q, _one)));
    for (let i = 0; i < 2; i++) {
      const k = 1 - Math.exp(-Math.max(dt, 0.001) * 14);
      this.curl[i] += ((grab[i] ? 1.75 : 0.62) - this.curl[i]) * k;
      this.fingers[i].rotation.z = (i ? -1 : 1) * this.curl[i];
    }
    // stoffet regnes i et system, der falder med kroppen
    this.baekken.set(-S[3], -S[4], -S[5], S[6]); // fra verden til bækkenets egne retninger
    const c = _c.set((S[0] + S[14]) / 2, (S[1] + S[15]) / 2, (S[2] + S[16]) / 2),
      L = this.last;
    if (!L || dt > 0.12 || dt < 0 || L.distanceTo(c) > 2.5) {
      for (const G of this.garments) G.reset();
      this.v.set(0, 0, 0);
      this.a.set(0, 0, 0);
      this.settle = 24;
      this.last = c.clone();
      this.fresh = true;
    } else if (dt > 1e-5) {
      _n.copy(c).sub(L).divideScalar(dt);
      if (this.fresh) {
        this.v.copy(_n);
        this.fresh = false;
      }
      _a.copy(_n).sub(this.v).divideScalar(dt).clampLength(0, 45);
      this.a.lerp(_a, 0.45);
      this.v.copy(_n);
      L.copy(c);
    } else if (!this.settle) return;
    const env = {
      S,
      com: [c.x, c.y, c.z],
      g: [-this.a.x, -g - this.a.y, -this.a.z],
      air: [wind[0] - this.v.x, wind[1] - this.v.y, wind[2] - this.v.z],
      t,
      gust,
    };
    if (this.settle) {
      // lad tøjet falde på plads efter genstart
      env.g = [0, -g, 0];
      for (let k = 0; k < this.settle; k++) for (const G of this.garments) G.step(1 / 60, env, 3);
      this.settle = 0;
    } else for (const G of this.garments) G.step(dt, env, sub);
    this.root.children.forEach((o) => {
      if (o.isMesh && o.geometry.attributes.rest) {
        o.position.copy(c);
      }
    });
  }
}
const _p = V(0, 0, 0),
  _q = new Quaternion(),
  _one = V(1, 1, 1),
  _c = V(0, 0, 0),
  _n = V(0, 0, 0),
  _a = V(0, 0, 0);
