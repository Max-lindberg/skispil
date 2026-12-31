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
import { byg, glasMateriale, remMateriale, skumMateriale, stelMateriale } from './briller.js';
import { Garment, bodyCapsules } from './cloth.js';
import { Fin, kanFin } from './fin.js';
import { luft } from './himmel.js';
import { LAG } from './skygge.js';
import { KRABBE, krabbe } from './logo.js';
import { fuld, stave } from './looks.js';
import { box, cone, ellipsoid, len, smaxf, smin, solid } from './sdf.js';
import { TOPPE, haette, krave } from './snit.js';
import { helmetShell, hjelm, hjelmMateriale, kuppel, maerkefarve } from './hjelm.js';
import { ansigt, hoved, hud } from './hoved.js';
import { haar, haarMateriale } from './menneske-haar.js';
import { Liftkort } from './menneske-kort.js';
import { skiMaterialer } from './menneske-ski.js';
import { oploeft } from './oploeft.js';
import { FX } from './spray.js';
import { Snore } from './snore.js';
import { Stave } from './stave.js';
import { KNO, binding, delMateriale, handske, skaft, stoevle } from './udstyr.js';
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
  } else if (style === 'kant') {
    // Mørk med en lys streg hele vejen rundt. Bagfra ser man kun halerne, og uden stregen ligner de to bare fødder. Dér ses den på fem meters afstand, så den er dobbelt så bred
    const L = sh.length,
      rand = (b) => {
        const ind = b / 2 + 0.002,
          N = 90;
        g.beginPath();
        for (let i = 0; i <= 2 * N; i++) {
          const z = (Math.abs(i - N) / N - 0.5) * L;
          g.lineTo((i < N ? 1 : -1) * Math.max(0, outline(sh, z) - ind), z * (1 - (2 * ind) / L));
        }
        g.closePath();
        g.lineWidth = b;
      };
    maerke(0, () => {
      rand(0.007);
      g.save();
      g.clip();
      g.fillStyle = c3;
      g.fillRect(-1, -L, 2, 0.563 * L);
      g.fillRect(-1, -0.43 * L, 2, 0.013);
      g.fillRect(-1, 0.405 * L, 2, 0.045);
      g.restore();
      g.strokeStyle = c2;
      g.stroke();
      g.beginPath();
      g.rect(-1, 0.15 * L, 2, L);
      g.clip();
      rand(0.014);
      g.stroke();
    });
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
      if (style === 'kant') maerke(0.325 * L, () => krabbe(g, 0, 0, sh.waist * 0.78, { ...F, krop: c2, kant: 0 }));
      else ord(0.31 * L, 0.2 * L);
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
  const f = m.onBeforeCompile,
    k = Object.hasOwn(m, 'customProgramCacheKey') ? m.customProgramCacheKey() : '';
  m.onBeforeCompile = (s, r) => {
    f.call(m, s, r);
    s.vertexShader = s.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
    { vec4 q = projectionMatrix * vec4(mvPosition.xyz * (1.0 + ${meter.toFixed(3)} * ${hvor} / length(mvPosition.xyz)), 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }`,
    );
  };
  m.customProgramCacheKey = () => `${k} bagved ${navn} ${meter} ${hvor}`;
  return m;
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

function beanie(pom, grov = false) {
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
  return solid(
    fn,
    [-0.135, -0.075, -0.145],
    [0.135, 0.245, 0.165],
    grov ? 0.0125 : 0.0075,
    (x, y, z) => (y > 0.158 ? 1 : Math.abs(y - (0.032 - z * 0.2)) < 0.027 ? 1 : 0),
    true,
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
/** Brillen til et bestemt hoved. Den huskes, for den afhænger kun af formen, hjelm eller hue og halsedisse. */
function brille(form, hue, mask) {
  const k = `${form}${+hue}${+mask}`,
    B = (brilleform[k] ??= byg(form, ansigt(mask), hue ? hueF : helmetShell, hue));
  return ['stel', 'skum', 'glas', 'rem'].map((n) => B[n].clone());
}
/** Den smalle brille: stel og glas med en tynd kant imellem. */
function goggles() {
  const shell = (x, y, z, e) => ellipsoid(x, y, z, 0, 0.004, 0.002, 0.092 + e, 0.115 + e, 0.108 + e),
    naese = (x, b) => 0.55 * Math.sqrt(Math.max(0, b - Math.abs(x)) ** 2 + 0.00002) * +(Math.abs(x) < b + 0.02), // rund og ikke spids over næsen
    fr = (x, y, z) => {
      let d = smaxf(shell(x, y, z, 0.017), -shell(x, y, z, -0.012), 0.003);
      const nose = naese(x, 0.026);
      d = smaxf(d, box(x, y, z, 0, 0.012 + nose * 0.5, -0.08, 0.083, 0.041 - nose * 0.5, 0.07, 0.024), 0.006);
      return d;
    },
    le = (x, y, z) => {
      const nose = naese(x, 0.024);
      return smaxf(
        smaxf(shell(x, y, z, 0.0205), -shell(x, y, z, 0.012), 0.002),
        box(x, y, z, 0, 0.0125 + nose * 0.5, -0.09, 0.075, 0.0325 - nose * 0.5, 0.07, 0.02),
        0.003,
      );
    };
  return (smal.brille ??= [
    solid(fr, [-0.115, -0.06, -0.15], [0.115, 0.085, 0.02], 0.0036, () => 0, true),
    solid(le, [-0.105, -0.05, -0.15], [0.105, 0.075, 0.0], 0.0032, () => 0, true),
  ]);
}
const smal = {};
/** Remmen til den smalle brille: en vævet elastik, der ligger uden på hjelmen eller huen. */
function strap(type) {
  const fn = (x, y, z) => {
    const s = type === 'helmet' ? kuppel(x, y, z) - 0.005 : hueF(x, y, z) - 0.0055,
      yb = 0.02 + clamp((z + 0.06) * 0.12, 0, 0.022);
    return smaxf(Math.abs(s) - 0.0024, Math.max(Math.abs(y - yb) - 0.0175, -0.088 - z), 0.002);
  };
  return (smal[type] ??= solid(fn, [-0.14, -0.03, -0.11], [0.14, 0.085, 0.17], 0.0034, () => 0, true));
}
/** Hvor stift et stof er at bøje. */
export const STIV = { puffer: 1, fleece: 0.35, bomuld: 0.3, denim: 0.8 };
const M = (g, mat) => {
  const m = new Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  m.frustumCulled = false;
  return m;
};

/**
 * Alt det synlige ved rytteren. Tegnes udelukkende ud fra en tilstand S (alle kroppes sted og drejning), så live og replay er samme kode.
 */
export class RiderView {
  constructor(scene, cfg, look, renderer = null) {
    this.scene = scene;
    this.gl = renderer;
    this.r = kanFin(renderer) ? renderer : null; // uden den tegnes tøjet med fysikkens eget net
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
      o.userData.fjern?.dispose();
      o.userData.naer?.dispose();
      o.material?.map?.dispose();
      o.skeleton?.dispose();
    });
    this.fin?.dispose();
    this.fin = null;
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

    /** Materialet til en ting i udstyr.js. Det bliver ved med at være det samme, så kun farverne skal skiftes. */
    const udstyr = (navn, palet, lav = (m) => m) => {
      const m = (this[navn] ??= lav(delMateriale(palet)));
      m.userData.palet(palet);
      return m;
    };

    /** En ting i to udgaver: en grov til afstand og skygger og en fin til nærbilleder. Den fine laves først, når kameraet kommer tæt på (#naer). */
    const lod = (lav, mat) => {
      const fjern = lav(true),
        m = M(fjern, mat);
      Object.assign(m.userData, { fjern, lav });
      this.lod.push(m);
      return m;
    };
    this.lod = [];

    // --- hoved
    const H = new Group(),
      isH = look.head.type === 'helmet';
    H.add(
      lod(
        (grov) => paint(hoved(look.mask.on, grov), [look.skin, look.mask.c1]),
        (this.mHud = hud(vc(0.58), look.skin, true)),
      ),
    );
    if (!look.mask.on) H.add(lod((grov) => haar(look.skin, grov), haarMateriale()));
    H.add(
      isH
        ? lod((grov) => hjelm(look.mask.on, grov), this.#hjelmfarver(look.head))
        : lod(
            (grov) => paint(beanie(look.head.type === 'pom', grov), [look.head.c1, look.head.c2]),
            (this.mHue = strik(vc(0.95))),
          ),
    );
    if (look.goggles.form !== 'gammel') {
      const [stel, skum, glas, rem] = brille(look.goggles.form, !isH, look.mask.on);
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
          `(0.18 + 0.82 * max(smoothstep(${(op + 0.08).toFixed(3)}, ${op.toFixed(3)}, position.y), smoothstep(0.1, 0.13, abs(position.x))))`,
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
      halsroer = (x, y, z) => cone(x, y, z, [0, 0.07, 0.006], [0, 0.112 * sk.k, 0.01], 0.08, 0.06), // op til halsens rod. Højere oppe dækkede den hagen, når han bøjer hovedet
      skuldre = (x, y, z) =>
        cone(
          x,
          y,
          z,
          [-sk.shoulderW * 0.78, 0.08 * sk.k, 0],
          [sk.shoulderW * 0.78, 0.08 * sk.k, 0],
          0.043 * fz,
          0.043 * fz,
        );
    fill(
      2,
      (x, y, z) =>
        smin(
          ellipsoid(x, y, z, 0, -0.01, 0.0, 0.142 * fz, 0.15, 0.094 * fz),
          T?.hals === 'rund' ? skuldre(x, y, z) : smin(skuldre(x, y, z), halsroer(x, y, z), 0.05),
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
    // Hånden, inderste og yderste fingerled. Håndleddet tegnes 5 cm bag manchetten, for ærmet falder ind omkring det, når det folder sig
    const mHaand = udstyr(
        'mHaand',
        [
          [look.gloves.c1, 'stof'],
          [look.gloves.c2, 'laeder'],
          [look.gloves.c1, 'neopren'],
          [look.gloves.c2, 'gummi'],
        ],
        (m) =>
          bagved(
            m,
            'haand',
            0.05,
            `smoothstep(${(-sk.fore / 2 - 0.02).toFixed(3)}, ${(-sk.fore / 2 + 0.02).toFixed(3)}, position.y)`,
          ),
      ),
      mFinger = udstyr('mFinger', [
        [look.gloves.c1, 'stof'],
        [look.gloves.c2, 'laeder'],
      ]);
    this.fingers = [];
    for (let i = 0; i < 2; i++) {
      const H = (grov) => handske(sk, i ? 1 : -1, grov),
        g = new Group(),
        a = new Group(),
        b = new Group();
      a.position.set(0, -sk.fore / 2 - KNO, 0);
      b.position.set(0, -H(true).led, 0);
      a.add(
        lod((grov) => H(grov).inder, mFinger),
        b,
      );
      b.add(lod((grov) => H(grov).yder, mFinger));
      g.add(
        lod((grov) => H(grov).haand, mHaand),
        a,
      );
      this.fingers.push([a, b]);
      put(5 + i * 2, g);
    }

    // --- støvler
    // Skaftet tegnes 13 cm bag buksebenet, så et spænde aldrig stikker ud gennem stoffet, når læggen ligger ned. Hælen skubbes 6 cm: dér ligger buksekanten helt tæt.
    // Snuden og sålen bliver, hvor de er, ellers ser man skien gennem støvlen
    const skal = [
        [look.boots.c1, 'plast'],
        [look.boots.c2, 'gummi'],
        ['#b4b9bf', 'metal'],
      ],
      mb = board
        ? bagved(vc(0.38), 'stoevle', 0.06, 'smoothstep(-0.01, 0.05, position.y)')
        : udstyr('mStoevle', skal, (m) =>
            bagved(
              m,
              'stoevle',
              0.1,
              'max(smoothstep(-0.01, 0.05, position.y), 0.6 * smoothstep(-0.06, -0.035, position.y) * smoothstep(-0.05, 0.01, position.z))',
            ),
          ),
      ms = board
        ? bagved(vc(0.38), 'skaft', 0.08, '1.0')
        : udstyr('mSkaft', skal, (m) => bagved(m, 'skaft', 0.13, '1.0')),
      metal = (this.mMetal ??= new MeshStandardMaterial({ color: 0xaab2bb, metalness: 0.9, roughness: 0.32 })),
      pb = [look.boots.c1, look.boots.c2, board ? '#d9dde2' : '#9aa3ad'];
    const [nede, oppe] = board ? [paint(boardBoot(), pb), paint(boardCuff(sk), pb)] : [];
    for (let i = 0; i < 2; i++) {
      put(10 + i * 3, board ? M(nede, mb) : lod(stoevle, mb));
      put(9 + i * 3, board ? M(oppe, ms) : lod((grov) => skaft(sk, grov), ms));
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
      { mats, pud } = skiMaterialer(g, topsheet(g, board, false, sh), topsheet(g, board, true, sh), sh);
    this.skiPud = pud;
    this.skis = [];
    for (let i = 0; i < (board ? 1 : 2); i++) {
      const s = skiMesh(sh, segs, board, look, mats);
      R.add(s.group);
      this.skis.push(s);
    }
    this.nb = 14 + (board ? 5 : 10);
    const valgt = stave(look);
    this.stave =
      board || valgt.type === 'ingen' ? null : (this.stavene ??= new Stave()).byg(R, lod, sk, segs, sh, valgt, look);
    // Alle dele som kapsler, så udjævningen over tid kan regne ud, hvor hvert punkt på ham var i forrige billede (krop.js)
    this.former = [
      ...bodyCapsules(sk, board).map((c) => [c.part, c.a, c.b, c.r]),
      [3, V(0, 0.03, 0.01), V(0, 0.05, 0.01), 0.13],
      ...[10, 13].map((d) => [d, V(0, -0.022, -0.1), V(0, -0.022, 0.105), 0.056]),
      ...[14, 19]
        .slice(0, board ? 1 : 2)
        .flatMap((d) => segs.map((s, j) => [d + j, V(0, 0, -s.len / 2), V(0, 0, s.len / 2), 0.012])),
      ...(this.stave ? [-1, -2].map((d) => [d, V(0, 0.036, 0), V(0, -this.stave.L, 0), 0.007, 0.025]) : []),
    ];

    // --- bindinger (følger skien, så de bliver på den, når støvlen slipper)
    const dark = new MeshStandardMaterial({ color: g.bind, roughness: 0.45, metalness: 0.15 }),
      B = (w, h, d, x, y, zz, r = 0) => {
        const q = new BoxGeometry(w, h, d);
        if (r) q.rotateX(r);
        return q.translate(x, y, zz);
      };
    if (!board) {
      const m = udstyr('mBinding', [
        [g.bind, 'plast'],
        ['#1b1c1f', 'mat'],
        ['#a9afb6', 'metal'],
        ['#e8e4d8', 'mat'],
      ]);
      for (let i = 0; i < 2; i++) put(14 + i * 5 + 2, new Group().add(lod(binding, m)));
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
    const net = [];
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
        m = (this['m' + kind] ??= stofMateriale(kind, !!this.r));
      net.push([G, o.fabric ?? 'skal', m.userData.u, m]);
      this.garments.push(G);
    }
    if (this.r) this.fin = new Fin(this.r, net);
    net.forEach(([G, , , m], nr) => {
      const me = M(this.fin?.geoFjern[nr] ?? G.geo, m);
      if (this.fin) {
        Object.assign(me.userData, { dybde: this.fin.dybde, fjern: me.geometry, nr });
        this.lod.push(me);
      }
      R.add(me);
    });
    this.scene.userData.rytterLod = this.lod; // skygge.js tegner altid den grove udgave
    this.haette = this.snore = null;
    // de andre spillere er for langt væk til, at man kan se kortet, og de bygges uden grafikkort
    this.kort = this.r ? new Liftkort(this.garments[0], sk.k) : null;
    if (this.kort) R.add(this.kort.net);
    if (T?.hals !== 'rund') {
      const slaaetNed = T || look.jacket.hood, // en jakke har enten en hætte eller en krave
        by = sk.toSpine1 + sk.abd + sk.chest / 2, // brystets højde, når tøjet er syet
        udg = [], // [fin, grov]: hætten vipper, så hver udgave skal vide, hvordan den ser ud i hvile
        lav = (grov) => {
          const g = slaaetNed ? haette(sk, look.jacket, grov) : krave(sk, look.jacket),
            P = g.attributes.position,
            n = P.count,
            rest = new Float32Array(n * 3),
            info = new Float32Array(n * 2);
          for (let i = 0; i < n; i++) {
            rest.set([P.getX(i) / sk.k, (P.getY(i) + by) / sk.k, P.getZ(i) / sk.k], i * 3);
            info[i * 2] = 6 + g.attributes.zone.getX(i);
          }
          g.setAttribute('rest', new BufferAttribute(rest, 3));
          g.setAttribute('info', new BufferAttribute(info, 2));
          udg[+grov] = { g, P0: P.array.slice(), N0: g.attributes.normal.array.slice(), vist: 0 };
          return g;
        },
        G = new Group();
      this.mhaette ??= this.r ? stofMateriale('jacket', false, this.mjacket.userData.u) : this.mjacket;
      const m = slaaetNed ? lod(lav, this.mhaette) : M(lav(false), this.mhaette);
      G.add(m);
      put(2, G);
      if (this.r && T) {
        // snorene kommer ud af et hul på hver side af lynlåsen
        const y0 = sk.off.shoulder[1].y,
          farve = look.jacket.traad ?? '#e4e1d8';
        this.snore = new Snore(
          [-1, 1].map((s) => [s * 0.046 * sk.k, y0 + 0.036 * sk.k, -0.106 * sk.k]),
          [0.25 * sk.k, 0.232 * sk.k],
          this.garments[1],
          sk.k,
        );
        const m = M(
          this.snore.geo,
          udstyr('mSnor', [
            [farve, 'stof'],
            ['#b4b9bf', 'metal'],
          ]),
        );
        R.add(m);
        this.snore.net = m;
      }
      if (slaaetNed) this.haette = { m, udg, v: 0, a: 0, y: sk.off.shoulder[1].y + 0.06 };
    }
    // Stoffet skal vide, hvilken side af kroppen kameraet ser, så den fjerne side af trøjens kant kan ligge bagest (stof.js). Hætten deler materiale med trøjen
    // og kan blive tegnet først, så begge skal sætte retningen. Ellers er den ét billede for gammel.
    for (const m of [this.mjacket, this.mpants]) {
      const kam = (r, s, cam) => {
        if (!this.last || !cam.isPerspectiveCamera) return;
        const v = m.userData.u.uKam.value.setFromMatrixPosition(cam.matrixWorld).sub(this.last);
        this.afstand = v.length();
        // hvor mange billedpunkter en meter fylder
        this.punkter =
          ((cam.projectionMatrix.elements[5] / this.afstand) * (r.getRenderTarget() ?? r.domElement).height) / 2;
        v.normalize().applyQuaternion(this.baekken);
      };
      R.traverse((o) => o.material?.userData?.u === m.userData.u && (o.onBeforeRender = kam));
    }
    this.recolor(this.look);
    R.traverse((o) => {
      if (o.castShadow) o.layers.enable(LAG.rytter);
      [].concat(o.material ?? []).forEach((m) => luft(m, true));
    });
    this.last = null;
  }

  /** Hjelmens farver: skallen er mat, og foring, remme og spænder er altid sorte. Detaljefarven er mærkets, når den kan ses på skallen. */
  #hjelmfarver(h) {
    const p = [
        [h.c1, 'mat'],
        ['#1b1c1f', 'stof'],
        ['#a3a8ae', 'metal'],
        ['#151619', 'mat'],
      ],
      m = (this.mHjelm ??= hjelmMateriale(p));
    m.userData.palet(p);
    m.userData.u.uTryk.value.set(maerkefarve(h.c1, h.c2));
    return m;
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
    for (const k of ['pants', 'jacket']) klaed(this['m' + k], k, L, this.sk, this.gl);
    this.stave?.farver(stave(L));
  }

  visible(v) {
    this.root.visible = v;
  }

  /**
   * Hvilken udgave af rytteren der tegnes. Tæt på er det den fine. Længere væk er de små rynker mindre end et billedpunkt, og så er den grove nok.
   * Der er lidt slør på grænsen, så den ikke skifter frem og tilbage.
   */
  #langtVaek() {
    const f = this.fjern;
    return !(this.punkter > (f ? 430 : 380) && this.afstand < (f ? 3.1 : 3.4));
  }
  /** Sætter udgaven. De fine laves nogle stykker ad gangen, så billedet ikke går i stå. alt = lav dem alle nu. */
  #udgave(alt = false) {
    const t = performance.now();
    for (const o of this.lod) {
      const u = o.userData;
      if (!this.fjern) {
        if (u.nr !== undefined) u.naer = this.fin.geo[u.nr];
        else if (!u.naer && (alt || performance.now() - t < 12)) u.naer = u.lav(false);
      }
      o.geometry = this.fjern ? u.fjern : (u.naer ?? u.fjern);
    }
  }
  /** Laver de fine udgaver med det samme. Til billeder og video, hvor intet må skifte undervejs. */
  fint() {
    this.fjern = false;
    this.fin?.regn([8, 4], false);
    this.#udgave(true);
  }

  /**
   * Sne på tøj og udstyr. Skiene kaster den op, mest når de skrider eller går i løs sne, og den sætter sig på ben, støvler og oven på skiene. Et fald dækker det hele.
   * I luften glider den bagud af skiene, og i landingen ryster det løse af. Resten falder af eller smelter på et minuts tid.
   * fx = fysikkens tal (FX i spray.js). Uden dem, i menuen og på portrætter, ser han ud som efter et par ture.
   */
  #pudder(S, dt, jord, styrt, fx) {
    const P = (this.pud ??= { ben: 0.4, ski: 0.62, glid: 0, luft: 0 });
    if (jord && dt > 0) {
      const h = Math.min(S[1] - jord(S[0], S[2]), S[15] - jord(S[14], S[16]));
      if (styrt && h < 0.45) this.sne = Math.min(0.72, this.sne + dt * 0.6);
      else this.sne *= Math.exp(-dt / 14);
    }
    if (fx && dt > 0) {
      const nede = fx[FX.ground] > 0.5,
        skrid = Math.abs(fx[FX.ski + 1]) + Math.abs(fx[FX.ski + 7]), // meter i sekundet på tværs
        dyb = Math.max(fx[FX.ski + 2], fx[FX.ski + 8]), // hvor dybt skiene ligger
        kast = nede ? clamp(fx[FX.speed] / 16, 0, 1.4) * (0.1 + Math.min(1, skrid * 0.16) + Math.min(1, dyb * 7)) : 0;
      if (nede && P.luft > 0.35) {
        P.ben *= 0.8;
        P.ski *= 0.55;
      }
      P.luft = nede ? 0 : P.luft + dt;
      P.ben += dt * (kast * 0.16 * (1 - P.ben) - (P.ben - 0.25) / (nede ? 35 : 9));
      if (nede) P.glid *= Math.exp(-dt * 3);
      else P.glid = Math.min(0.5, P.glid + dt * Math.max(0, P.luft - 0.15) * 0.9);
      P.ski += dt * (kast * 0.2 * (1 - P.ski) - (nede ? (P.ski - 0.3) / 60 : P.ski * clamp(P.luft * 1.6, 0, 1.1)));
      P.ben = clamp(P.ben, 0.2, 1);
      P.ski = clamp(P.ski, 0.08, 1);
    }
    const n = this.sne ?? 0,
      b = Math.max(P.ben, n);
    // hvor tæt armene hænger ind til kroppen og benene på hinanden: dér er der mørkt imellem
    _q.set(S[17], S[18], S[19], S[20]).conjugate();
    const ben = clamp((0.5 - Math.hypot(S[63] - S[84], S[64] - S[85], S[65] - S[86])) / 0.24, 0, 1);
    this.mjacket.userData.u.uSne.value.set(n, n);
    this.mjacket.userData.u.uBrug.value.set(P.ben, 0.65, armTaet(S, 5), armTaet(S, 7));
    this.mpants.userData.u.uSne.value.set(n, Math.max(0.24, n));
    this.mpants.userData.u.uBrug.value.set(P.ben, 0.65, ben, ben);
    this.skiPud.value.set(Math.max(P.ski, n), P.glid, 0.35 + 0.4 * b);
    for (const [m, v] of [
      [this.mStoevle, 0.34 + 0.44 * b],
      [this.mSkaft, 0.26 + 0.4 * b],
      [this.mBinding, 0.44 + 0.5 * b],
      [this.mHaand, Math.max(0.16, n)],
      [this.mFinger, Math.max(0.2, n)],
      [this.stave?.mat, 0.12 + 0.3 * b],
      [this.mHjelm, Math.max(0.1, n * 0.8)],
    ])
      if (m) m.userData.u.uSne.value = v;
    if (this.mHue) this.mHue.userData.sne.value = Math.max(0.1, n);
    if (this.mHud) this.mHud.userData.frost.value = Math.max(0.2, n); // rim fra ånden i skægstubbene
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
    // Kun den udgave, der tegnes, bliver bøjet. Den grove kaster skyggen, og dér kan man ikke se forskel
    const U = H.udg.find((q) => q?.g === H.m.geometry);
    if (Math.abs(H.a - U.vist) < 0.004) return;
    U.vist = H.a;
    const { P0, N0 } = U,
      P = U.g.attributes.position,
      N = U.g.attributes.normal;
    for (let i = 0; i < P0.length; i += 3) {
      const z = P0[i + 2] - 0.075,
        y = P0[i + 1] - H.y,
        w = clamp((z - 0.012) / 0.05, 0, 1),
        a = H.a * w * w * (3 - 2 * w),
        c = Math.cos(a),
        s = Math.sin(a);
      P.array[i + 1] = H.y + y * c - z * s;
      P.array[i + 2] = 0.075 + y * s + z * c;
      N.array[i + 1] = N0[i + 1] * c - N0[i + 2] * s;
      N.array[i + 2] = N0[i + 1] * s + N0[i + 2] * c;
    }
    P.needsUpdate = N.needsUpdate = true;
  }

  /** dt = spiltid siden sidst. S = [x,y,z,qx,qy,qz,qw] pr. krop. */
  /** jord(x, z) = sneens højde, styrt = om han er faldet, og fx = fysikkens tal. De bruges kun til sneen på tøj og ski. */
  update(
    S,
    dt,
    { wind = [0, 0, 0], g = 9.81, t = 0, grab = [0, 0], gust = 0, sub = 5, jord = null, styrt = false, fx = null } = {},
  ) {
    if (S.length < this.nb * 7) return;
    if (jord) S = this.op = oploeft(S, jord, jord.pudder, this.op); // sålen ligger oven på sneen
    for (const { part, obj } of this.parts) {
      const e = part * 7;
      obj.matrix.compose(_p.set(S[e], S[e + 1], S[e + 2]), _q.set(S[e + 3], S[e + 4], S[e + 5], S[e + 6]), _one);
      obj.matrixWorldNeedsUpdate = true;
    }
    this.#sving(S, dt, g);
    this.skis.forEach((s, i) => s.bue.regn(S, 14 + i * 5, (j, p, q) => s.bones[j].matrixWorld.compose(p, q, _one)));
    for (let i = 0; i < 2; i++) {
      const k = 1 - Math.exp(-Math.max(dt, 0.001) * 14);
      this.curl[i] += ((grab[i] ? 1.75 : this.stave ? 1.15 : 0.62) - this.curl[i]) * k;
      const [a, b] = this.fingers[i];
      a.rotation.z = (i ? -0.55 : 0.55) * this.curl[i];
      b.rotation.z = (i ? -0.8 : 0.8) * this.curl[i];
    }
    this.stave?.step(S, dt, { g, wind, grab, jord, frisk: !this.last });
    // stoffet regnes i et system, der falder med kroppen
    this.baekken.set(-S[3], -S[4], -S[5], S[6]); // fra verden til bækkenets egne retninger
    const c = _c.set((S[0] + S[14]) / 2, (S[1] + S[15]) / 2, (S[2] + S[16]) / 2),
      L = this.last;
    if (!L || dt > 0.12 || dt < 0 || L.distanceTo(c) > 2.5) {
      for (const G of this.garments) G.reset();
      this.fin?.nulstil();
      this.fin?.flyt(null);
      this.v.set(0, 0, 0);
      this.a.set(0, 0, 0);
      this.settle = 24;
      this.last = c.clone();
      this.fresh = true;
      this.sne = 0;
    } else if (dt > 1e-5) {
      _n.copy(c).sub(L).divideScalar(dt);
      if (this.fresh) {
        this.v.copy(_n);
        this.fresh = false;
      }
      _a.copy(_n).sub(this.v).divideScalar(dt).clampLength(0, 45);
      this.a.lerp(_a, 0.45);
      this.v.copy(_n);
      this.fin?.flyt(_p.copy(L).sub(c));
      L.copy(c);
    } else if (!this.settle) {
      this.fin?.flyt(null);
      return;
    }
    this.#pudder(S, dt, jord, styrt, fx);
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
      if (this.snore) this.snore.frisk = true;
      if (this.kort) this.kort.frisk = true;
    } else for (const G of this.garments) G.step(dt, env, sub);
    this.kort?.step(dt, env);
    if (this.snore) {
      this.snore.step(dt, env);
      this.snore.net.position.copy(c);
    }
    this.fjern = this.#langtVaek();
    // Folderne huskes fra billede til billede, så nogle få skridt er nok til at følge med. Tæt på tages der flere, for dér kan man se, om stoffet hænger bagefter
    this.fin?.regn(this.fjern ? [sub > 4 ? 4 : 3, 0] : sub > 4 ? [8, 4] : sub > 3 ? [6, 3] : [4, 2], this.fjern);
    this.#udgave();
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
/** Hvor tæt armen med del d hænger ind til kroppen, fra 0 til 1. _q drejer fra verden til kroppens egne retninger. */
function armTaet(S, d) {
  _a.set(S[d * 7] - S[14], S[d * 7 + 1] - S[15], S[d * 7 + 2] - S[16]).applyQuaternion(_q);
  return clamp((0.47 - Math.abs(_a.x)) / 0.2, 0, 1);
}
