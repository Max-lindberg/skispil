import {
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { maerker } from './hjelm.js';
import { krabbe } from './logo.js';
import { KUPLER } from './himmel.js';
import { brugMoenster, moenstre } from './moenster.js';
import { FLISE_M, brugVaev, vaevninger } from './vaev.js';

/**
 * To slags store goggles: retro fra halvfemserne med tykt stel, og en uden stel, hvor det store glas går helt ud til kanten og lige op under hjelmen.
 * Stellet er en profil, der føres rundt om et omrids på en buet flade, så kanterne er skarpe og tykkelsen kan ses.
 * Skummet bagtil søger selv ind til ansigtet, hjelmen eller huen, så der aldrig er en sprække. Remmen spændes som en rigtig elastik om hoved, hjelm eller hue.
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
  nat: { navn: 'Midnight', midt: '#2b3446', kant: '#0d1015', spejl: 1 },
  is: { navn: 'Ice blue', midt: '#8ccaff', kant: '#2f74e8', spejl: 1 },
  egen: { navn: 'Custom color', spejl: 1 },
};
export const REM = {
  skraa: { navn: 'Black and white', c1: '#121316', c2: '#f3f1ea' },
  marine: { navn: 'Navy', c1: '#2b3158', c2: '#f3f3ef' },
  sten: { navn: 'Stone camo', c1: '#93918d', c2: '#17181a', sten: true },
  ren: { navn: 'All black', c1: '#121316', c2: '#3a3d43' },
  ord: { navn: 'Big logo', c1: '#121316', c2: '#eceae4' },
  egen: { navn: 'Custom color' },
};

// ------------------------------------------------------------------ formen
/**
 * omrids: halvdelen af kanten: x = meter ud ad glassets bue, y = højde. Spejles i den anden side.
 * ha, hb, hz: glasfladen set ovenfra er en ellipse: halv bredde, dybde og midtens plads. krum og haeld: hvor meget den buer og hælder op og ned.
 * profil: stellets tværsnit: [ud fra omridset i stellets bredde, frem fra glasfladen], fra læben ved glasset, over forkanten og ned ad siden.
 * glas: hvor glasset ender, talt som i profilen. bul: ekstra krumning i spejlingen ud ad og op ad. rem: hvor remmen sidder på omridset, og hvor langt bag glasset. beslag: om den holdes af et beslag.
 */
const FORM = {
  // næsten flad foroven, bredest på midten og et spidst hak til næsen
  retro: {
    omrids: [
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
    ],
    ha: 0.0965,
    hb: 0.074,
    hz: -0.0655,
    midt: 0.009,
    krum: 1.9,
    haeld: 0.12,
    profil: [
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
    ],
    glas: -0.97,
    bule: 0.0032,
    bul: [2.08, 5.2],
    rem: [0.0885, 0.0135],
    beslag: true,
  },
  // Glasset er et stykke af et rør. Overkanten følger hjelmens kant og ligger lige inden for den, og det næstyderste i profilen er glassets egen tykkelse
  vid: {
    omrids: [
      [0, 0.0608],
      [0.025, 0.0604],
      [0.05, 0.0588],
      [0.072, 0.0556],
      [0.088, 0.0502],
      [0.0995, 0.0402],
      [0.1055, 0.026],
      [0.1075, 0.0095],
      [0.1062, -0.006],
      [0.0995, -0.019],
      [0.086, -0.0288],
      [0.069, -0.0366],
      [0.053, -0.0418],
      [0.0385, -0.0416],
      [0.0275, -0.0345],
      [0.0195, -0.0235],
      [0.0115, -0.0145],
      [0, -0.0105],
    ],
    ha: 0.094,
    hb: 0.088,
    hz: -0.0385,
    midt: 0.009,
    krum: 0.5,
    haeld: 0.07,
    profil: [
      [-0.02, 0.0013],
      [0.02, 0.0009],
      [0.02, -0.0006],
      [-0.03, -0.0011],
      [-0.26, -0.0013],
      [-0.3, -0.003],
      [-0.2, -0.0042],
      [-0.18, -0.0105],
      [-0.26, -0.0118],
      [-0.26, -0.0135],
      [-0.18, -0.0146],
      [-0.24, -0.0175],
    ],
    glas: -0.02,
    bule: 0,
    bul: [0.6, 2.2],
    rem: [0.1045, 0.0095],
  },
};
const BRED = 0.0098,
  former = {};
/** Regner formen ud én gang: fladen, punkterne rundt om kanten og stellet. Over en hue sidder glasset lidt længere ude, for huen fylder. */
function lav(navn, hue) {
  const F = FORM[navn],
    k = navn === 'vid' && hue,
    ha = F.ha + (k ? 0.006 : 0),
    hb = F.hb + (k ? 0.004 : 0),
    hz = F.hz - (k ? 0.004 : 0);
  /** Vinklen på ellipsen, når man har gået u meter ud ad den. */
  const T = [0];
  for (let i = 1; i <= 400; i++) {
    const a = ((i - 0.5) / 400) * 1.5708;
    T.push(T[i - 1] + len(ha * Math.cos(a), hb * Math.sin(a)) * (1.5708 / 400));
  }
  const bue = (u) => {
    const s = Math.abs(u);
    let i = 1;
    while (i < 400 && T[i] < s) i++;
    return Math.sign(u) * ((i - 1 + (s - T[i - 1]) / (T[i] - T[i - 1])) / 400) * 1.5708;
  };
  /** Stedet på glasfladen og dens retninger: ud ad buen, op og fremad. */
  const flade = (u, v) => {
    const at = (p, q) => {
      const a = bue(p),
        r = 1 - (q - F.midt) ** 2 * F.krum;
      return [ha * r * Math.sin(a), q, hz - hb * r * Math.cos(a) - (q - F.midt) * F.haeld];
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
  };
  /** Et punkt a gange stellets bredde ud fra omridset og d meter frem. */
  const uden = (p, a, d) => {
    const q = flade(p.u + p.nu * a * BRED, p.v + p.nv * a * BRED);
    return q.P.map((x, i) => x + q.N[i] * d);
  };
  return { ...F, flade, uden, rundt: rundt(F.omrids) };
}
/** Punkter hele vejen rundt med lige stor afstand og retningen væk fra glasset. */
function rundt(omrids) {
  const H = [
      ...omrids,
      ...omrids
        .slice(1, -1)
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
}

const net = (P, uv, idx, ekstra) => {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  for (const [n, [a, k]] of Object.entries(ekstra ?? {})) g.setAttribute(n, new Float32BufferAttribute(a, k));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};
/**
 * Bygger brillen til et bestemt hoved. ansigt og hat er afstandsfunktioner (hat = hjelmens eller huens yderside), og hue siger, om det er en hue.
 * Svarer med {stel, skum, glas, rem} og mål til prøven: huller = steder, hvor skummet ikke når ind.
 */
export function byg(form, ansigt, hat, hue = false) {
  const F = (former[form + hue] ??= lav(form, hue)),
    { flade, uden, rundt: RUNDT, profil } = F,
    M = RUNDT.length,
    hoved = (x, y, z) => Math.min(ansigt(x, y, z), hat(x, y, z)),
    P = [],
    uv = [],
    idx = [],
    n = profil.length;
  // --- stel
  for (let j = 0; j <= M; j++) {
    const p = RUNDT[j % M];
    profil.forEach(([a, d], i) => {
      P.push(...uden(p, a, d));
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
      A = uden(p, profil.at(-1)[0] - 0.08, profil.at(-1)[1] + 0.001),
      mod = [-A[0] * 0.92, (0.012 - A[1]) * 0.35, 0.03 - A[2]],
      l = len(...mod),
      D = mod.map((x) => x / l);
    let t = 0,
      ramt = false;
    for (let k = 0; k < 90 && t < 0.09; k++) {
      const d = hoved(A[0] + D[0] * t, A[1] + D[1] * t, A[2] + D[2] * t);
      if (d < -0.0015) {
        ramt = true; // strejfer den kun hjelmens kant, fortsætter den ind til panden
        break;
      }
      t += Math.max(0.0006, d * 0.8);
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
      suv.push(p.s, q);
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
    I = RUNDT.map((p) => [p.u + p.nu * BRED * F.glas, p.v + p.nv * BRED * F.glas]),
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
        S = flade(u, v),
        d = 0.0012 + F.bule * (1 - q * q);
      G.push(...S.P.map((x, i) => x + S.N[i] * d));
      guv.push(u, v);
      ned.push(top(u) - v);
      kant.push(tilKant(I, u, v)); // målt vinkelret ind fra kanten: målt fra midten blev der en mørk trekant over næsen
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
    const S = flade(guv[i * 2], guv[i * 2 + 1]),
      // ekstra krumning i spejlingen, så himlen ikke ligger fladt
      v = [0, 1, 2].map((q) => S.N[q] + S.U[q] * guv[i * 2] * F.bul[0] + S.W[q] * (guv[i * 2 + 1] - F.midt) * F.bul[1]),
      l = len(...v);
    nn.setXYZ(i, v[0] / l, v[1] / l, v[2] / l);
  }
  // til en hjelm går remmen på glasset uden stel ind under skallen og rundt om hovedet
  const { rem, beslag } = remForm(F, form === 'vid' && !hue ? (x, y, z) => ansigt(x, y, z) - 0.002 : hat);
  if (beslag) stel = mergeGeometries([stel, beslag]);
  return { stel, skum, glas, rem, huller, dybest };
}
/** Afstanden fra et sted på glasset ind til kanten. */
function tilKant(I, u, v) {
  let b = 1;
  for (let j = 0; j < I.length; j++) {
    const [x, y] = I[j],
      [p, q] = I[(j + 1) % I.length],
      t = clamp(((u - x) * (p - x) + (v - y) * (q - y)) / ((p - x) ** 2 + (q - y) ** 2), 0, 1);
    b = Math.min(b, len(x + (p - x) * t - u, y + (q - y) * t - v));
  }
  return b;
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

/** Remmen: den strammeste vej fra stellets ene side, bag om det, den ligger på, og frem til den anden. */
function remForm({ flade, rem: [ru, rd], beslag }, hat) {
  const H = 0.0205, // halv højde
    raekker = [-1, -0.94, 0, 0.94, 1],
    ende = flade(ru, 0.009),
    e = ende.P.map((x, i) => x - ende.N[i] * rd),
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
    rem = lav(beslag ? 1 : 0, beslag ? n - 1 : n, 0.0024, 1, false);
  return {
    rem,
    // beslaget, som holder remmen fast på stellet. Uden stel er den syet fast bag glasset
    beslag: beslag && mergeGeometries([lav(0, kort, 0.0046, 1.07, true), lav(n - kort, n, 0.0046, 1.07, true)]),
    L,
  };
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
  return brugt(s.moenster ? stenPaa(m, s.moenster, 4.6) : m);
}
/** Plast, der har ligget i en taske: fine ridser, matte pletter og et par snekorn, der er frosset fast foroven. */
function brugt(m) {
  const f = m.onBeforeCompile,
    k = Object.hasOwn(m, 'customProgramCacheKey') ? m.customProgramCacheKey() : 'glat';
  brugVaev('ridser');
  m.defines = { ...m.defines, USE_UV: '' };
  m.onBeforeCompile = (s, r) => {
    f.call(m, s, r);
    s.uniforms.uVaev = { value: vaevninger() };
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform mediump sampler2DArray uVaev; vec4 gRi; float gFnug;
        float hB(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float nB(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hB(i), hB(i + vec2(1, 0)), f.x), mix(hB(i + vec2(0, 1)), hB(i + vec2(1, 1)), f.x), f.y); }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `gRi = textureGrad(uVaev, vec3(vUv / ${FLISE_M}, 7.0), dFdx(vUv) / ${FLISE_M}, dFdy(vUv) / ${FLISE_M}); float slidt = nB(vUv * vec2(60.0, 90.0)); diffuseColor.rgb *= (0.80 + 0.40 * gRi.b) * (0.93 + 0.14 * slidt);
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (slidt - 0.45) * 0.30, 0.15, 1.0);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        { vec2 e = (gRi.xy * 255.0 - 128.0) / 127.0 * 0.7, h = vec2(dot(e, dFdx(vUv)), dot(e, dFdy(vUv))); vec3 P = -vViewPosition, dX = dFdx(P), dY = dFdy(P), r1 = cross(dY, normal), r2 = cross(normal, dX); float det = dot(dX, r1); normal = normalize(abs(det) * normal - sign(det) * (h.x * r1 + h.y * r2));
          float op = (vec4(normal, 0.0) * viewMatrix).y; gFnug = smoothstep(0.62, 0.74, nB(vUv * 420.0) * 0.55 + nB(vUv * 130.0) * 0.45 + 0.16 * smoothstep(0.2, 0.9, op) - 0.10);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.88, 0.94), gFnug * 0.9); roughnessFactor = mix(roughnessFactor, 0.85, gFnug); }`,
      );
  };
  m.customProgramCacheKey = () => k + ' brugt';
  return m;
}
/** Skummet i tre lag: tæt og sort mod stellet, gråt i midten og blødt og sort mod huden. */
export function skumMateriale() {
  const m = new MeshStandardMaterial({ color: '#1a1b1e', roughness: 1 });
  m.defines = { USE_UV: '' };
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.072, 0.068), smoothstep(0.26, 0.34, vUv.y) * smoothstep(0.62, 0.55, vUv.y)) * (0.70 + 0.55 * fract(sin(dot(floor(vUv * vec2(2200.0, 60.0)), vec2(12.9898, 78.233))) * 43758.5453));',
    );
  };
  m.customProgramCacheKey = () => 'skum';
  return m;
}

/**
 * Spejlglasset. Det spejler det, der er der: himlen med de rigtige skyer (KUPLER i himmel.js), solen, fjeldene, skovens mørke bånd og sneen foran ham med hans egen skygge og skisnuderne.
 * Belægningen er tynde lag, så farven skifter, når man ser skråt på den. Fedtede fingre og ridser kan kun ses dér, hvor solen står i glasset.
 * Lufthullerne foroven er skåret med shaderen, så de er lige skarpe på alle afstande: mørkt indeni og en lys kant forneden, hvor glassets tykkelse fanger lyset.
 * Glasset uden stel har ingen huller, men en smal sort kant trykt på bagsiden og et lille mærke i hjørnet.
 */
export function glasMateriale(g) {
  const q = GLAS[g.glas] ?? GLAS.egen,
    midt = new Color(q.midt ?? g.lens),
    kant = new Color(q.kant ?? g.kant ?? g.lens),
    m = new MeshStandardMaterial({ color: 0xffffff, metalness: 0.9, roughness: 0.07 }),
    vid = g.form === 'vid',
    u = {
      uMidt: { value: midt },
      uKantF: { value: kant },
      uSpejl: { value: q.spejl },
      uVaev: { value: vaevninger() },
      ...KUPLER,
    };
  brugVaev('ridser');
  m.defines = { ...m.defines, SNE: vid ? '0.965' : '0.925' };
  if (vid) {
    m.defines.VID = '';
    u.uMk = { value: maerker() };
  }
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
        `#include <common>
        varying vec3 vG; varying float vK; uniform vec3 uMidt, uKantF; uniform float uSpejl; uniform sampler2D uLDome; uniform mediump sampler2DArray uVaev; float hul, laebe, mrk = 0.0;
        #ifdef VID
        uniform sampler2D uMk;
        #endif
        float h1(float x){ return fract(sin(x * 91.345) * 47453.5453); }
        float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }
        float hG(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float nG(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hG(i), hG(i + vec2(1, 0)), f.x), mix(hG(i + vec2(0, 1)), hG(i + vec2(1, 1)), f.x), f.y); }
        // omgivelserne, som glasset ser dem i retningen r. sne og himmel = hvor lys sneen og skyggen på den er
        vec3 omgivelser(vec3 r, vec3 sne, vec3 skygge){
          float az = atan(r.x, -r.z), y = r.y, w = max(fwidth(y), 0.002);
          vec2 k = kuppel(normalize(vec3(r.x, max(y, 0.004), r.z))); vec4 sky = textureLod(uLDome, k, 0.0); vec3 him = textureLod(uLHim, k, 0.0).rgb * sky.a + sky.rgb, dis = textureLod(uLHim, vec2(k.x, 0.14), 0.0).rgb;
          // to rækker fjelde: den bagerste næsten væk i disen, den forreste med mørke klippebånd i sneen
          float a = 0.055 + 0.075 * n1(az * 2.3 + 3.0) + 0.030 * n1(az * 6.7 + 1.0) + 0.012 * n1(az * 19.0), b = 0.030 + 0.085 * n1(az * 1.7 + 9.0) + 0.028 * n1(az * 8.3) + 0.010 * n1(az * 27.0);
          vec3 c = mix(him, mix(skygge * 0.75, dis, 0.72), smoothstep(w, -w, y - a));
          float klip = smoothstep(0.45, 0.7, nG(vec2(az * 34.0 + y * 60.0, y * 46.0)) * 0.6 + nG(vec2(az * 90.0, y * 130.0)) * 0.4 + 1.2 * (0.35 - y / max(b, 0.01)) * 0.5); c = mix(c, mix(mix(skygge * 1.05, vec3(0.03, 0.035, 0.045), klip), dis, 0.38), smoothstep(w, -w, y - b));
          // skoven: et mørkt bånd med takkede toppe og sne imellem
          float t = abs(fract(az * 46.0) - 0.5) * 2.0, t2 = abs(fract(az * 71.0 + 0.3) - 0.5) * 2.0, sk = 0.006 + 0.014 * n1(az * 5.0 + 2.0) + 0.014 * max((1.0 - t) * h1(floor(az * 46.0)), (1.0 - t2) * h1(floor(az * 71.0 + 0.3)));
          c = mix(c, mix(vec3(0.012, 0.017, 0.018) + skygge * 0.10, dis, 0.13), smoothstep(w, -w, y - sk) * 0.94);
          if (y < 0.0) {
            // jorden foran ham, set fra øjnene 1,6 m oppe: riller efter pistemaskinen, bølger, hans egen skygge, skiene og kroppen lige nedenunder
            vec2 q = r.xz / min(y, -0.01) * -1.6; float f = length(q), px = fwidth(q.x) * 22.0, lys = 1.0;
            lys -= 0.13 * (0.5 + 0.5 * sin(q.x * 70.0)) * smoothstep(1.4, 0.4, px) + 0.16 * (nG(q * vec2(0.55, 0.3) + 7.0) - 0.4) + 0.10 * (nG(q * 2.3) - 0.5) * smoothstep(9.0, 2.0, f);
            vec2 e = -uLSol.xz / max(uLSol.y, 0.2) * 1.7; float tt = clamp(dot(q, e) / max(dot(e, e), 0.01), 0.0, 1.0), ss = length(q - e * tt) / mix(0.24, 0.17, tt); vec3 g = mix(sne * lys, skygge, smoothstep(1.25, 0.8, ss) * step(0.02, uLSol.y));
            g *= 1.0 - 0.72 * smoothstep(0.60, 0.28, f);
            for (int i = -1; i < 2; i += 2) { float ski = smoothstep(0.066, 0.052, abs(q.x - float(i) * 0.16)) * smoothstep(-0.94, -0.86, q.y) * smoothstep(1.05, 0.95, abs(q.y)); g = mix(g, uKantF * 0.02 + skygge * 0.10, ski); }
            c = mix(c, mix(g, dis, 0.30 * smoothstep(20.0, 160.0, f)), smoothstep(0.0, -w - 0.004, y));
          }
          return c;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        { float k = smoothstep(0.024, 0.0015, vK + 0.004 * sin(vG.x * 90.0)); diffuseColor.rgb = mix(uMidt, uKantF, k);
          #ifdef VID
            float a = max(fwidth(vK), 0.00015); vec2 e = vec2(0.0715 - vG.x, vG.y - 0.0462) / 0.0165;
            hul = smoothstep(0.0017 + a, 0.0017 - a, vK); laebe = 0.0; mrk = texture2D(uMk, vec2(0.5, 0.75) + e).a * step(abs(e.x), 0.5) * step(abs(e.y), 0.2); }
          #else
          // ti halvrunde huller på række lige under stellet
          float x = vG.x / 0.0136, c = abs(x) < 5.0 ? (fract(x) - 0.5) * 0.0136 : 1.0, d = length(vec2(c, max(vG.z - 0.0010, 0.0))) - 0.0054, a = max(fwidth(d), 0.00015);
          hul = 1.0 - smoothstep(-a, a, d); laebe = (1.0 - smoothstep(0.0, 0.0011, abs(d - 0.0004))) * smoothstep(0.0015, 0.004, vG.z); }
          #endif`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{ vec3 V = normalize(vViewPosition), r = (vec4(reflect(-V, normal), 0.0) * viewMatrix).xyz; float nv = clamp(dot(normal, V), 0.0, 1.0), skraa = 1.0 - nv;
          vec3 b = diffuseColor.rgb, op = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, himl = getIBLIrradiance(op) * RECIPROCAL_PI, sne = 0.86 * (himl + uLSolC * RECIPROCAL_PI * max(uLSol.y, 0.05)), lysN = vec3(dot(irradiance, vec3(0.3, 0.6, 0.1)));
          vec3 om = omgivelser(r, sne, 0.86 * himl);
          // belægningen: farven glider rundt, når lyset går den lange vej gennem lagene, og helt på skrå spejler alt glas hvidt
          vec3 farve = mix(vec3(1.0), 0.45 + 1.1 * (0.5 + 0.5 * cos(6.28319 * (vec3(0.02, 0.35, 0.70) + 1.25 * skraa * skraa))), 0.6 * uSpejl * smoothstep(0.05, 0.6, skraa));
          vec3 R = mix(b * farve * mix(0.55, 0.98, uSpejl), vec3(1.0), pow(skraa, 5.0));
          // fedt og fine ridser spreder solens spejling ud
          vec2 p = vG.xy; float fedt = smoothstep(0.42, 0.78, nG(p * vec2(75.0, 110.0) + 3.0) * 0.6 + nG(p * vec2(210.0, 260.0)) * 0.4), stoev = nG(p * 900.0), ridse = smoothstep(0.03, 0.10, textureGrad(uVaev, vec3(p / ${FLISE_M}, 7.0), dFdx(p) / ${FLISE_M}, dFdy(p) / ${FLISE_M}).b - 0.5);
          float sd = max(dot(r, uLSol), 0.0), fri = gSol * smoothstep(-0.01, 0.01, r.y);
          vec3 glimt = uLSolC * fri * (smoothstep(0.9988, 0.99965, sd) * 26.0 + pow(sd, 1400.0) * 2.2 + pow(sd, 60.0) * (0.035 + 0.16 * fedt + 0.05 * stoev) + pow(sd, 22.0) * ridse * 0.22);
          outgoingLight = om * R + glimt * mix(b, vec3(1.0), 0.45) + b * b * lysN * 0.3183 * mix(0.20, 0.05, uSpejl) + lysN * 0.3183 * (0.010 + 0.030 * fedt * skraa);
          // små snefnug, der er smeltet fast, mest oppe ved stellet
          { vec2 c = vG.xy / 0.0024, i = floor(c); vec3 h = fract(sin(vec3(dot(i, vec2(127.1, 311.7)), dot(i, vec2(269.5, 183.3)), dot(i, vec2(419.2, 371.9)))) * 43758.5453); float d = length(fract(c) - 0.25 - 0.5 * h.xy + 0.10 * (nG(vG.xy * 1500.0) - 0.5)), a = smoothstep(0.16, 0.06, d / (0.25 + h.x)) * step(SNE + 0.07 * smoothstep(0.0, 0.03, vK), h.z); outgoingLight = mix(outgoingLight, lysN * 0.29, a * 0.8); }
          #ifdef VID
            outgoingLight = mix(outgoingLight * (1.0 - 0.86 * hul), lysN * 0.24, mrk * 0.9);
          #else
            outgoingLight = mix(outgoingLight, vec3(0.006), hul) + laebe * b * lysN * 0.22;
          #endif
          reflectedLight.indirectDiffuse = outgoingLight * 0.15; reflectedLight.indirectSpecular = vec3(0.0); } // skyggen i krogene dæmper kun en smule: et spejl lyser også inde ved kanten
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'retroglas4';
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
  if (g.rem !== 'ren' && g.rem !== 'ord')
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
  // ordet helt fremme ved glasset, så det løber ind under hjelmen
  if (g.rem === 'ord') for (const x of [282, W - 282]) krabbe(k, x, H * 0.5, 520, c2, 'ord');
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
  const m = new MeshStandardMaterial({ map: t, roughness: 0.9 });
  // Elastikken er vævet på langs med en gummitråd i hver ribbe, og trykket er strakt med den: det slår små revner på tværs og er slidt mat i kanten
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        float gRibbe; float hE(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float nE(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hE(i), hE(i + vec2(1, 0)), f.x), mix(hE(i + vec2(0, 1)), hE(i + vec2(1, 1)), f.x), f.y); }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        { vec2 p = vMapUv * vec2(0.46, 0.041); float px = max(length(dFdx(p)), length(dFdy(p))), t = smoothstep(0.0010, 0.0004, px), a = p.y / 0.00155, b = p.x / 0.0011 + 0.5 * step(0.5, fract(a * 0.5));
          gRibbe = 0.5 - 0.5 * cos(6.28319 * a); float traad = 0.5 - 0.5 * cos(6.28319 * b), l = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)), revne = smoothstep(0.60, 0.72, nE(vec2(p.x * 900.0, p.y * 160.0)) * 0.7 + nE(p * 260.0) * 0.3) * smoothstep(0.25, 0.6, l);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07), revne * mix(0.12, 0.55, t)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.72 + 0.012, nE(p * 70.0) * 0.7) * mix(0.80, (0.50 + 0.38 * gRibbe) * (0.82 + 0.26 * traad), t); gRibbe *= t; }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        { float H = gRibbe * 0.00028; vec2 h = vec2(dFdx(H), dFdy(H)); vec3 P = -vViewPosition, dX = dFdx(P), dY = dFdy(P), r1 = cross(dY, normal), r2 = cross(normal, dX); float det = dot(dX, r1); normal = normalize(abs(det) * normal - sign(det) * (h.x * r1 + h.y * r2)); }`,
      );
  };
  m.customProgramCacheKey = () => 'elastik';
  return m;
}
/** Til tests/toejark.mjs. */
export const ark = () =>
  Object.fromEntries(
    Object.keys(REM)
      .filter((k) => k !== 'egen')
      .map((k) => [k, () => remTegning({ rem: k })]),
  );
