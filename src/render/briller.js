import {
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { krabbe } from './logo.js';
import { brugMoenster, moenstre } from './moenster.js';

/**
 * Store retro-goggles fra halvfemserne. Stellet er en profil, der føres rundt om et omrids på en buet flade, så kanterne er skarpe og tykkelsen kan ses.
 * Skummet bagtil søger selv ind til ansigtet, hjelmen eller huen, så der aldrig er en sprække. Remmen spændes som en rigtig elastik om hjelmen.
 * Alle mål er i meter i hovedets egne koordinater: y er op, og ansigtet vender mod -z.
 */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  lerp = (a, b, t) => a + (b - a) * t,
  ss = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  },
  len = Math.hypot;

// ------------------------------------------------------------------ valgene
/** Stel, glas og rem vælges hver for sig. «egen» bruger farverne frame, lens/kant og strap/strap2 i outfittet. */
export const STEL = {
  sten: { navn: 'Stone camo', c: '#8f8e8b', ru: 0.55, moenster: ['#b5b4b1', '#6b6a6a', '#93918d', '#3d3c3e'] },
  sort: { navn: 'Black', c: '#26272a', ru: 0.5 },
  graa: { navn: 'Silver gray', c: '#a3a8b0', ru: 0.36, me: 0.35 },
  hvid: { navn: 'White', c: '#e9e7e0', ru: 0.42 },
  egen: { navn: 'Custom color' },
};
/** midt og kant er spejlets farve midt i glasset og yderst. spejl = hvor meget det spejler. */
export const GLAS = {
  guld: { navn: 'Gold mirror', midt: '#c9b27e', kant: '#8f7a50', spejl: 1 },
  obsidian: { navn: 'Obsidian', midt: '#84868f', kant: '#46484f', spejl: 0.8 },
  soelv: { navn: 'Silver mirror', midt: '#f3f6fa', kant: '#b9c2ce', spejl: 1 },
  blaa: { navn: 'Sun blue', midt: '#ffebbd', kant: '#2f6bff', spejl: 1 },
  pink: { navn: 'Pink glow', midt: '#ffb3bd', kant: '#ffab55', spejl: 1 },
  egen: { navn: 'Custom color', spejl: 1 },
};
export const REM = {
  skraa: { navn: 'Black and white', c1: '#121316', c2: '#f3f1ea' },
  marine: { navn: 'Navy', c1: '#2b3158', c2: '#f3f3ef' },
  sten: { navn: 'Stone camo', c1: '#93918d', c2: '#17181a', sten: true },
  ren: { navn: 'All black', c1: '#121316', c2: '#3a3d43' },
  egen: { navn: 'Custom color' },
};

// ------------------------------------------------------------------ formen
/** Halvdelen af omridset: x = meter ud ad glassets bue, y = højde. Næsten flad foroven, bredest på midten og et spidst hak til næsen. */
const OMRIDS = [
  [0, 0.063],
  [0.022, 0.0628],
  [0.044, 0.0608],
  [0.0625, 0.0553],
  [0.0765, 0.0448],
  [0.0858, 0.029],
  [0.0893, 0.0115],
  [0.088, -0.0065],
  [0.0822, -0.0225],
  [0.0715, -0.0363],
  [0.057, -0.0452],
  [0.042, -0.0468],
  [0.03, -0.0412],
  [0.0212, -0.0295],
  [0.0145, -0.0168],
  [0.0078, -0.0068],
  [0, -0.0032],
];
const HA = 0.0965, // glasfladen set ovenfra er en ellipse: bredde og dybde
  HB = 0.074,
  HZ = -0.0655,
  MIDT = 0.009;
/** Vinklen på ellipsen, når man har gået u meter ud ad den. */
const BUE = (() => {
  const T = [0];
  for (let i = 1; i <= 400; i++) {
    const a = ((i - 0.5) / 400) * 1.5708;
    T.push(T[i - 1] + len(HA * Math.cos(a), HB * Math.sin(a)) * (1.5708 / 400));
  }
  return (u) => {
    const s = Math.abs(u);
    let i = 1;
    while (i < 400 && T[i] < s) i++;
    return Math.sign(u) * ((i - 1 + (s - T[i - 1]) / (T[i] - T[i - 1])) / 400) * 1.5708;
  };
})();
/** Stedet på glasfladen og dens retninger: ud ad buen, op og fremad. */
function flade(u, v) {
  const at = (p, q) => {
    const a = BUE(p),
      r = 1 - (q - MIDT) ** 2 * 1.9;
    return [HA * r * Math.sin(a), q, HZ - HB * r * Math.cos(a) - (q - MIDT) * 0.12];
  };
  const P = at(u, v),
    e = 0.0004,
    d = (A, B) => {
      const D = [A[0] - B[0], A[1] - B[1], A[2] - B[2]],
        l = len(...D);
      return D.map((x) => x / l);
    },
    U = d(at(u + e, v), at(u - e, v)),
    W = d(at(u, v + e), at(u, v - e)),
    N = [W[1] * U[2] - W[2] * U[1], W[2] * U[0] - W[0] * U[2], W[0] * U[1] - W[1] * U[0]];
  return { P, U, W, N };
}
/** Punkter hele vejen rundt med lige stor afstand og retningen væk fra glasset. */
const RUNDT = (() => {
  const H = [
      ...OMRIDS,
      ...OMRIDS.slice(1, -1)
        .reverse()
        .map(([x, y]) => [-x, y]),
    ],
    n = H.length,
    T = [];
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [H[(i + n - 1) % n], H[i], H[(i + 1) % n], H[(i + 2) % n]];
    for (let j = 0; j < 24; j++) {
      const t = j / 24;
      T.push(
        [0, 1].map(
          (k) =>
            0.5 *
            (2 * b[k] +
              (c[k] - a[k]) * t +
              (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
              (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3),
        ),
      );
    }
  }
  const L = [0];
  for (let i = 0; i < T.length; i++)
    L.push(L[i] + len(T[(i + 1) % T.length][0] - T[i][0], T[(i + 1) % T.length][1] - T[i][1]));
  const ud = [],
    M = 144;
  for (let j = 0, i = 0; j < M; j++) {
    const s = (j / M) * L.at(-1);
    while (L[i + 1] < s) i++;
    const t = (s - L[i]) / (L[i + 1] - L[i]),
      a = T[i],
      b = T[(i + 1) % T.length];
    ud.push({ u: a[0] + (b[0] - a[0]) * t, v: a[1] + (b[1] - a[1]) * t, s });
  }
  ud.forEach((p, j) => {
    const a = ud[(j + M - 1) % M],
      b = ud[(j + 1) % M],
      l = len(b.u - a.u, b.v - a.v);
    p.nu = -(b.v - a.v) / l;
    p.nv = (b.u - a.u) / l;
  });
  // med uret set forfra: normalen skal pege udad
  if (ud[0].nv < 0) for (const p of ud) [p.nu, p.nv] = [-p.nu, -p.nv];
  return ud;
})();
const BRED = 0.0098;
/** Stellets tværsnit: [ud fra omridset, frem fra glasfladen]. Fra læben ved glasset, over forkanten og ned ad siden. */
const PROFIL = [
  [-1, -0.004],
  [-1, 0.0022],
  [-0.86, 0.0044],
  [-0.55, 0.0058],
  [-0.22, 0.0052],
  [-0.03, 0.003],
  [0.03, -0.001],
  [0.05, -0.0075],
  [-0.06, -0.0088],
  [-0.06, -0.0108],
  [0.05, -0.0122],
  [0.02, -0.0195],
];

const net = (P, uv, idx, ekstra) => {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  for (const [n, [a, k]] of Object.entries(ekstra ?? {})) g.setAttribute(n, new Float32BufferAttribute(a, k));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};
/** Et punkt a meter ud fra omridset og d meter frem. */
const uden = (p, a, d) => {
  const F = flade(p.u + p.nu * a, p.v + p.nv * a);
  return F.P.map((x, i) => x + F.N[i] * d);
};

/**
 * Bygger brillen til et bestemt hoved. ansigt og hat er afstandsfunktioner (hat = hjelmens eller huens yderside).
 * Svarer med {stel, skum, glas, rem} og mål til prøven: huller = steder, hvor skummet ikke når ind.
 */
export function retro(ansigt, hat) {
  const M = RUNDT.length,
    hoved = (x, y, z) => Math.min(ansigt(x, y, z), hat(x, y, z)),
    P = [],
    uv = [],
    idx = [],
    n = PROFIL.length;
  // --- stel
  for (let j = 0; j <= M; j++) {
    const p = RUNDT[j % M];
    PROFIL.forEach(([a, d], i) => {
      P.push(...uden(p, a * BRED, d));
      uv.push(j === M ? RUNDT[M - 1].s + 0.002 : p.s, i * 0.0035);
    });
  }
  for (let j = 0; j < M; j++)
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
    }
  let stel = net(P, uv, idx);
  soemloes(stel, n, M);
  // --- skum: fra stellets bagkant og ind, til det rammer hovedet
  const S = [],
    suv = [],
    sidx = [],
    ringe = 5;
  let huller = 0,
    dybest = 0;
  for (let j = 0; j <= M; j++) {
    const p = RUNDT[j % M],
      A = uden(p, PROFIL.at(-1)[0] * BRED - 0.0008, PROFIL.at(-1)[1] + 0.001),
      mod = [-A[0] * 0.92, (0.012 - A[1]) * 0.35, 0.03 - A[2]],
      l = len(...mod),
      D = mod.map((x) => x / l);
    let t = 0,
      ramt = false;
    for (let k = 0; k < 60 && t < 0.09; k++) {
      const d = hoved(A[0] + D[0] * t, A[1] + D[1] * t, A[2] + D[2] * t);
      if (d < 0.0004) {
        ramt = true;
        break;
      }
      t += Math.max(0.0004, d * 0.8);
    }
    if (!ramt && j < M) huller++;
    dybest = Math.max(dybest, t);
    // et stykke ind, så huden trykker mod skummet, også hvor det rammer næsen på skrå
    for (let k = 0; k < 20 && (k < 4 || hoved(A[0] + D[0] * t, A[1] + D[1] * t, A[2] + D[2] * t) > -0.003); k++)
      t += 0.001;
    for (let i = 0; i < ringe; i++) {
      const q = i / (ringe - 1),
        ud = 0.0028 * Math.sin(q * Math.PI); // skummet buler lidt ud
      S.push(A[0] + D[0] * t * q + p.nu * ud, A[1] + D[1] * t * q + p.nv * ud, A[2] + D[2] * t * q);
      suv.push(p.s, q * t);
    }
  }
  for (let j = 0; j < M; j++)
    for (let i = 0; i < ringe - 1; i++) {
      const a = j * ringe + i;
      sidx.push(a, a + 1, a + ringe, a + 1, a + ringe + 1, a + ringe);
    }
  const skum = net(S, suv, sidx);
  soemloes(skum, ringe, M);
  // --- glas: ringe fra midten og ud til stellets læbe
  const G = [],
    guv = [],
    ned = [],
    kant = [],
    gidx = [],
    C = [0, 0.017],
    R = 16,
    I = RUNDT.map((p) => [p.u - p.nu * BRED * 0.97, p.v - p.nv * BRED * 0.97]),
    // glassets overkant over et bestemt sted: hullerne hænger ned fra den
    top = (u) => {
      let b = 0.05;
      for (let j = 0; j < M; j++) {
        const [a, c] = [I[j], I[(j + 1) % M]];
        if (a[1] > 0.02 && c[1] > 0.02 && (a[0] - u) * (c[0] - u) <= 0 && a[0] !== c[0])
          b = a[1] + ((c[1] - a[1]) * (u - a[0])) / (c[0] - a[0]);
      }
      return b;
    };
  for (let r = 0; r <= R; r++)
    for (let j = 0; j <= M; j++) {
      const q = Math.sin(((r / R) * Math.PI) / 2) ** 0.9, // tættere ud mod kanten
        [u1, v1] = I[j % M],
        u = lerp(C[0], u1, q),
        v = lerp(C[1], v1, q),
        F = flade(u, v),
        d = 0.0012 + 0.0032 * (1 - q * q);
      G.push(...F.P.map((x, i) => x + F.N[i] * d));
      guv.push(u, v);
      ned.push(top(u) - v);
      kant.push((1 - q) * len(u1 - C[0], v1 - C[1]));
    }
  for (let r = 0; r < R; r++)
    for (let j = 0; j < M; j++) {
      const a = r * (M + 1) + j,
        b = a + M + 1;
      if (r) gidx.push(a, b, a + 1);
      gidx.push(a + 1, b, b + 1);
    }
  const glas = net(G, guv, gidx, { ned: [ned, 1], kant: [kant, 1] });
  // glasset er en glat flade: brug fladens egen retning og ikke trekanternes
  const nn = glas.attributes.normal;
  for (let i = 0; i < nn.count; i++) {
    const F = flade(guv[i * 2], guv[i * 2 + 1]),
      bul = 5.2; // ekstra krumning i spejlingen, så himlen ikke ligger fladt
    const v = [0, 1, 2].map((q) => F.N[q] + F.U[q] * guv[i * 2] * bul * 0.4 + F.W[q] * (guv[i * 2 + 1] - MIDT) * bul),
      l = len(...v);
    nn.setXYZ(i, v[0] / l, v[1] / l, v[2] / l);
  }
  const { rem, beslag } = remForm(hat);
  stel = mergeGeometries([stel, beslag]);
  return { stel, skum, glas, rem, huller, dybest };
}
/** Første og sidste række er samme sted: giv dem samme retning, så der ikke er en streg. */
function soemloes(g, n, M) {
  const N = g.attributes.normal,
    v = new Vector3();
  for (let i = 0; i < n; i++) {
    const a = i,
      b = M * n + i;
    v.set(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
    N.setXYZ(a, v.x, v.y, v.z);
    N.setXYZ(b, v.x, v.y, v.z);
  }
}

/** Remmen: den strammeste vej fra stellets ene side, bag om hjelmen eller huen og frem til den anden. */
function remForm(hat) {
  const H = 0.0205, // halv højde
    raekker = [-1, -0.94, 0, 0.94, 1],
    ende = [1, 0.9].map((q) => flade(0.0885 * q, 0.009)),
    e = ende[0].P.map((x, i) => x - ende[0].N[i] * 0.0135),
    v0 = Math.atan2(e[0], e[2]),
    n = 108,
    r0 = len(e[0], e[2]);
  const linjer = raekker.map((s) => {
    const Q = [];
    for (let i = 0; i <= n; i++) {
      const a = lerp(-v0, v0, i / n),
        k = ss(1, 0.35, Math.abs(a) / v0),
        y = lerp(0.009, 0.036, k) + s * H * lerp(0.86, 1, ss(1, 0.86, Math.abs(a) / v0)),
        sx = Math.sin(a),
        cz = Math.cos(a);
      let r = 0.19;
      for (let q = 0; q < 50; q++) {
        const d = hat(sx * r, y, cz * r);
        if (d < 0.0006 || r < 0.05) break;
        r -= Math.max(0.0005, d * 0.8);
      }
      Q.push([sx * Math.max(r, 0.05), cz * Math.max(r, 0.05), y, a]);
    }
    for (const [i, t] of [
      [0, -1],
      [n, 1],
    ])
      [Q[i][0], Q[i][1]] = [Math.sin(t * v0) * r0, Math.cos(t * v0) * r0];
    // stram som en elastik: spring over alt, der ligger inde i en ret linje mellem to naboer
    const K = [];
    for (const p of Q) {
      while (K.length > 1) {
        const [a, b] = [K.at(-2), K.at(-1)];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < 0) break;
        K.pop();
      }
      K.push(p);
    }
    let j = 0;
    return Q.map((p) => {
      while (j < K.length - 2 && K[j + 1][3] < p[3]) j++;
      const [a, b] = [K[j], K[Math.min(j + 1, K.length - 1)]],
        sx = Math.sin(p[3]),
        cz = Math.cos(p[3]),
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        t = a === b ? 0 : (a[0] * dz - a[1] * dx) / (sx * dz - cz * dx);
      return [sx * (t || len(p[0], p[1])), p[2], cz * (t || len(p[0], p[1]))];
    });
  });
  // længden langs remmen til grafikken
  const S = [0];
  for (let i = 1; i <= n; i++) S.push(S[i - 1] + len(...linjer[2][i].map((x, q) => x - linjer[2][i - 1][q])));
  const L = S[n],
    lav = (fra, til, tyk, bred, farve) => {
      const P = [],
        uv = [],
        idx = [],
        // ydersiden og de to kanter; indersiden ses aldrig
        F = [
          [-1, 0],
          [-1, 1],
          [-0.94, 1.25],
          [0, 1.25],
          [0.94, 1.25],
          [1, 1],
          [1, 0],
        ],
        m = F.length;
      for (let i = fra; i <= til; i++) {
        const c = linjer[2][i],
          l = len(c[0], c[2]) || 1;
        for (const [s, d] of F) {
          const q = Math.round((Math.max(-1, Math.min(1, s)) + 1) * 2),
            p = linjer[Math.min(4, q === 1 ? 1 : q)][i],
            y = c[1] + (p[1] - c[1]) * bred,
            o = d * tyk + 0.0006;
          P.push(p[0] + (c[0] / l) * o, y, p[2] + (c[2] / l) * o);
          uv.push(farve ? s * 0.02 : S[i] / L, farve ? S[i] : (s + 1) / 2);
        }
      }
      for (let i = 0; i < til - fra; i++)
        for (let j = 0; j < m - 1; j++) {
          const a = i * m + j;
          idx.push(a, a + m, a + 1, a + 1, a + m, a + m + 1);
        }
      return net(P, uv, idx);
    };
  const kort = Math.max(3, Math.round(n * 0.05)),
    rem = lav(1, n - 1, 0.0024, 1, false),
    // beslaget, som holder remmen fast på stellet
    beslag = mergeGeometries([lav(0, kort, 0.0046, 1.07, true), lav(n - kort, n, 0.0046, 1.07, true)]);
  return { rem, beslag, L };
}

// ------------------------------------------------------------------ materialer
/** Mønstret i flisen, brugt på hårde dele. skala = hvor meget mindre end på tøjet. */
const stenPaa = (m, farver, skala) => {
  brugMoenster('sten');
  const u = { uMoen: { value: moenstre() }, uS: { value: farver.map((c) => new Color(c)) } };
  m.defines = { ...m.defines, USE_UV: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform mediump sampler2DArray uMoen; uniform vec3 uS[4];')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n{ vec4 q = texture(uMoen, vec3(vUv * ${skala.toFixed(2)}, 3.0)); vec3 w = clamp((q.rgb - 0.5) * 2.0 + 0.5, 0.0, 1.0); float r = max(0.0, 1.0 - w.r - w.g - w.b); diffuseColor.rgb = (uS[0] * r + uS[1] * w.r + uS[2] * w.g + uS[3] * w.b) / max(r + w.r + w.g + w.b, 0.001) * 2.0 * q.a; }`,
      );
  };
  m.customProgramCacheKey = () => 'sten' + skala;
  return m;
};
export function stelMateriale(g) {
  const s = STEL[g.stel] ?? STEL.egen,
    m = new MeshStandardMaterial({ color: s.c ?? g.frame, roughness: s.ru ?? 0.45, metalness: s.me ?? 0 });
  return s.moenster ? stenPaa(m, s.moenster, 4.6) : m;
}
export const skumMateriale = () => new MeshStandardMaterial({ color: '#1a1b1e', roughness: 1 });

/**
 * Spejlglasset: én farve på midten og en anden i kanten, og en spejling af himmel, fjelde og sne. Lufthullerne foroven er skåret med shaderen,
 * så de er lige skarpe på alle afstande: mørkt indeni og en lys kant forneden, hvor glassets tykkelse fanger lyset.
 */
export function glasMateriale(g) {
  const q = GLAS[g.glas] ?? GLAS.egen,
    midt = new Color(q.midt ?? g.lens),
    kant = new Color(q.kant ?? g.kant ?? g.lens),
    m = new MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.9,
      roughness: 0.07,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
    }),
    u = { uMidt: { value: midt }, uKantF: { value: kant }, uSpejl: { value: q.spejl } };
  m.envMapIntensity = 1.1;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float ned; attribute float kant; varying vec3 vG; varying float vK;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = vec3(uv, ned); vK = kant;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vG; varying float vK; uniform vec3 uMidt, uKantF; uniform float uSpejl; float hul, laebe;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        { float k = smoothstep(0.024, 0.0015, vK + 0.004 * sin(vG.x * 90.0)); diffuseColor.rgb = mix(uMidt, uKantF, k);
          // ti halvrunde huller på række lige under stellet
          float x = vG.x / 0.0136, c = abs(x) < 5.0 ? (fract(x) - 0.5) * 0.0136 : 1.0, d = length(vec2(c, max(vG.z - 0.0010, 0.0))) - 0.0054, a = max(fwidth(d), 0.00015);
          hul = 1.0 - smoothstep(-a, a, d); laebe = (1.0 - smoothstep(0.0, 0.0011, abs(d - 0.0004))) * smoothstep(0.0015, 0.004, vG.z); }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{ vec3 r = (vec4(reflect(-normalize(vViewPosition), normal), 0.0) * viewMatrix).xyz; float y = r.y, az = atan(r.x, -r.z);
          vec3 b = diffuseColor.rgb;
          float fjeld = 0.05 + 0.055 * abs(sin(az * 2.3 + 0.6)) + 0.03 * abs(sin(az * 5.9 + 1.0));
          // sneen er lige så lys som himlen, så glasset er lyst, også når han kigger ned. Kun fjeldene ligger som et mørkt bånd imellem
          vec3 himmel = mix(b * 1.10, b * 0.50, smoothstep(0.05, 0.85, y)), sne = mix(b * 1.04, b * 0.66, smoothstep(0.0, -0.80, y));
          vec3 g = mix(sne, himmel, smoothstep(-0.015, 0.015, y)); g = mix(g, b * 0.40, smoothstep(-0.012, 0.004, y) * smoothstep(0.012, -0.004, y - fjeld));
          g += vec3(1.0, 0.95, 0.85) * exp(-pow((y - 0.01) * 26.0, 2.0)) * 0.22 * uSpejl;
          // spejlingen følger lyset på stedet, så glasset ikke gløder om natten
          float lys = clamp(dot(irradiance, vec3(0.3, 0.6, 0.1)) * 0.3183 * 1.6, 0.05, 1.15);
          outgoingLight = outgoingLight * 0.34 * uSpejl + g * mix(0.75, 0.92, uSpejl) * lys;
          outgoingLight = mix(outgoingLight, vec3(0.006), hul) + laebe * b * 0.5; }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'retroglas';
  return m;
}

/** Remmens grafik. Hele remmen lægges ud: venstre ende, bag om nakken og højre ende. */
function remTegning(g) {
  const q = REM[g.rem] ?? REM.egen,
    c1 = q.c1 ?? g.strap,
    c2 = q.c2 ?? g.strap2 ?? '#f3f1ea',
    W = 2048,
    H = 168,
    c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const k = c.getContext('2d');
  k.fillStyle = c1;
  k.fillRect(0, 0, W, H);
  if (q.sten) {
    // stenen trykt på elastikken: brede pletter i tre farver
    let s = 9;
    const R = () => ((s = (s * 16807) % 2147483647) & 0xffff) / 65536;
    for (let i = 0; i < 420; i++) {
      k.fillStyle = ['#6b6a6a', '#b5b4b1', '#7d7b78', '#3d3c3e'][Math.floor(R() * 4)];
      const x = R() * W,
        y = R() * H,
        b = 14 + R() * 60;
      k.beginPath();
      k.moveTo(x, y);
      for (let j = 1; j < 9; j++)
        k.lineTo(x + Math.sin(j * 0.8) * b * (0.6 + R() * 0.7), y + Math.cos(j * 0.8) * b * 0.3 * (0.5 + R() * 0.8));
      k.fill();
    }
  }
  if (g.rem !== 'ren')
    for (const s of [0, 1]) {
      // skarpe skrå striber, som bliver tyndere bagud. De spejles, så de peger samme vej på begge sider
      k.save();
      if (s) {
        k.translate(W, 0);
        k.scale(-1, 1);
      }
      k.fillStyle = c2;
      let x = 96;
      for (const [b, luft] of [
        [118, 22],
        [46, 18],
        [30, 16],
        [18, 14],
        [11, 13],
        [7, 12],
        [4, 11],
      ]) {
        k.beginPath();
        k.moveTo(x, H);
        k.lineTo(x + b, H);
        k.lineTo(x + b + 104, 0);
        k.lineTo(x + 104, 0);
        k.fill();
        x += b + luft;
      }
      k.restore();
    }
  for (const x of [W * 0.5]) krabbe(k, x, H * 0.5, 440, c2, 'ord');
  for (const x of [W * 0.355, W * 0.645]) krabbe(k, x, H * 0.5, 118, c2, 'lille');
  // vævede kanter
  k.fillStyle = 'rgba(0,0,0,.28)';
  k.fillRect(0, 0, W, 7);
  k.fillRect(0, H - 7, W, 7);
  return c;
}
export function remMateriale(g) {
  const t = new CanvasTexture(remTegning(g));
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return new MeshStandardMaterial({ map: t, roughness: 0.9 });
}
/** Til tests/toejark.mjs. */
export const ark = () =>
  Object.fromEntries(
    Object.keys(REM)
      .filter((k) => k !== 'egen')
      .map((k) => [k, () => remTegning({ rem: k })]),
  );
