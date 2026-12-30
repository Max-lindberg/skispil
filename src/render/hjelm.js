import { BufferAttribute, BufferGeometry, CanvasTexture, Color, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ansigt } from './hoved.js';
import { krabbe } from './logo.js';
import { box, len, smaxf, smin } from './sdf.js';
import { del, delMateriale, husk } from './udstyr.js';

/**
 * Hjelmen: én rund, mat skal som på en skaterhjelm. Den går lavt ned over panden, så det store glas sidder lige op under kanten, og har en bue over øret.
 * Skallen er regnet ud som en flade, så kanten er skarp og jævn hele vejen rundt. Luftåbningerne og mærket sættes på i shaderen og er lige skarpe på alle afstande.
 * Alle mål er i meter i hovedets egne koordinater: y er op, og ansigtet vender mod -z. Vinklen rundt er 0 foran, 90 grader ved øret og 180 i nakken.
 */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  lerp = (a, b, t) => a + (b - a) * t,
  ss = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  },
  GRAD = Math.PI / 180,
  plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  prik = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  kryds = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  enhed = (a) => {
    const l = len(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };

// ------------------------------------------------------------------ skallen
const A = 0.1095, // halv bredde og halv længde
  C = 0.1385,
  Z0 = 0.007,
  Y0 = 0.024, // her er den bredest
  OP = 0.1235, // og så langt er der op til toppen
  Q = 2.3; // over 2 er rundere i siderne end en ellipse
/** Hvor hurtigt skallen går indad under det bredeste sted: næsten lodret i siden og ind mod nakken bagtil. c = cosinus til vinklen rundt. */
const ned = (c) => lerp(0.2, 0.115, ss(0.15, -0.75, c));
/** Blød kurve gennem punkterne, som aldrig svinger ud over dem. */
const kurve = (K) => {
  const d = K.slice(1).map((k, i) => (k[1] - K[i][1]) / (k[0] - K[i][0])),
    m = K.map((_, i) => (i && i < d.length && d[i - 1] * d[i] > 0 ? 2 / (1 / d[i - 1] + 1 / d[i]) : 0));
  return (x) => {
    let i = 0;
    while (i < K.length - 2 && x > K[i + 1][0]) i++;
    const h = K[i + 1][0] - K[i][0],
      t = clamp((x - K[i][0]) / h, 0, 1),
      u = 1 - t;
    return (
      K[i][1] * (1 + 2 * t) * u * u +
      m[i] * h * t * u * u +
      K[i + 1][1] * t * t * (3 - 2 * t) -
      m[i + 1] * h * t * t * u
    );
  };
};
/** Kantens højde rundt om hovedet: lige over glasset, ned i en tap foran øret, op i en bue over det og lavt i nakken. */
const KANT = kurve([
  [0, 0.0598],
  [14, 0.0593],
  [27, 0.0578],
  [39, 0.0546],
  [47, 0.05],
  [54, 0.0435],
  [60, 0.0345],
  [66, 0.0235],
  [72, 0.0135],
  [77, 0.0085],
  [80.5, 0.0075],
  [84, 0.0095],
  [88.5, 0.0175],
  [94, 0.0245],
  [99, 0.0255],
  [104, 0.0225],
  [110, 0.012],
  [117, -0.003],
  [125, -0.0165],
  [135, -0.028],
  [147, -0.0355],
  [162, -0.0392],
  [180, -0.04],
]);
const kant = (f) => KANT(Math.abs(f) / GRAD);
/** Stedet på skallen: f = vinklen rundt, p = vinklen op. */
const punkt = (f, p) => {
  const cp = Math.cos(p),
    sp = Math.sin(p),
    r = (Math.abs(cp) ** Q + Math.abs(sp) ** Q) ** (-1 / Q),
    c = Math.cos(f),
    v = r * sp;
  return [A * r * cp * Math.sin(f), Y0 + v * (v > 0 ? OP : ned(c)), Z0 - C * r * cp * c];
};
const retning = (f, p) => {
  const e = 1e-3,
    a = punkt(f - e, p),
    b = punkt(f + e, p),
    c = punkt(f, p - e),
    d = punkt(f, p + e);
  return enhed(kryds(plus(d, c, -1), plus(b, a, -1)));
};
/** Vinklen op til en bestemt højde. */
const til = (f, y) => {
  const v = (y - Y0) / (y > Y0 ? OP : ned(Math.cos(f)));
  return Math.atan2(v, Math.max(0, 1 - Math.abs(v) ** Q) ** (1 / Q));
};
/** Vinklerne op, når man går L meter fra kanten og op ad skallen. L er stigende, og tal over 1 er hele vejen til toppen plus 1. */
function opad(f, L) {
  const p0 = til(f, kant(f)),
    n = 150,
    T = [0];
  for (let i = 1, a = punkt(f, p0); i <= n; i++) {
    const b = punkt(f, lerp(p0, Math.PI / 2, i / n));
    T.push(T[i - 1] + len(...plus(b, a, -1)));
    a = b;
  }
  let i = 0;
  return L(T[n]).map((s) => {
    while (i < n - 1 && T[i + 1] < s) i++;
    return lerp(p0, Math.PI / 2, (i + (s - T[i]) / (T[i + 1] - T[i])) / n);
  });
}
/** Skallens yderside som afstand, uden kant forneden. */
export const kuppel = (x, y, z) => {
  const X = x / A,
    Z = (z - Z0) / C,
    H = Math.max(len(X, Z), 1e-6),
    b = y > Y0 ? OP : ned(-Z / H),
    v = (y - Y0) / b,
    F = Math.max((H ** Q + Math.abs(v) ** Q) ** (1 / Q), 0.05),
    k = F ** (1 - Q),
    h = k * H ** (Q - 2);
  return (F - 1) / len((h * X) / A, (k * Math.abs(v) ** (Q - 1)) / b, (h * Z) / C);
};
/** Hele hjelmen som afstand: det, skummet på brillen og en rem uden på hjelmen ligger an imod. */
export const helmetShell = (x, y, z) => {
  const f = Math.atan2(x / A, (Z0 - z) / C);
  return smaxf(kuppel(x, y, z), (kant(f) - y) * 0.8, 0.006);
};

// ------------------------------------------------------------------ luftåbninger og mærker
/** Et mål på skallen: midten, retningen mod højre set udefra, op og ud. */
const ramme = (f, p) => {
  const c = punkt(f, p),
    n = retning(f, p),
    u = enhed(kryds([0, 1, 0], n));
  return { c, u, w: kryds(n, u), n };
};
/** To åbninger over panden og to bagtil. Hver er et trapez: [halv bredde nederst, øverst, halv højde]. Spejles i den anden side. */
const LUFT = [
    { ...ramme(30 * GRAD, opad(30 * GRAD, () => [0.0295])[0]), m: [0.0245, 0.0195, 0.0052] },
    { ...ramme(146 * GRAD, til(146 * GRAD, 0.083)), m: [0.0185, 0.0235, 0.0052] },
  ],
  HJ = 0.0032; // hjørnernes runding
const luft = (x, y, [b0, b1, h]) => {
  const dx = Math.abs(x) - lerp(b0, b1, clamp((y / h) * 0.5 + 0.5, 0, 1)) + HJ,
    dy = Math.abs(y) - h + HJ;
  return len(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - HJ;
};
/** Ordet under den ene åbning og krabben bagpå, med bredden i meter. */
const MAERKER = [
  { ...ramme(-30 * GRAD, opad(-30 * GRAD, () => [0.0152])[0]), b: 0.049 },
  { ...ramme(180 * GRAD, til(180 * GRAD, 0.036)), b: 0.04 },
];

// ------------------------------------------------------------------ net
/** Et net af rækker. P[r][k] er punktet i række r. Lukket hele vejen rundt, og top er et enkelt punkt over den sidste række. */
function net(P, pal, { top = null, rundt = true, slid = null, omvendt = false } = {}) {
  const R = P.length,
    n = P[0].length,
    pos = new Float32Array((R * n + (top ? 1 : 0)) * 3),
    d = new Float32Array((R * n + (top ? 1 : 0)) * 4),
    I = [],
    t = (a, b, c) => (omvendt ? I.push(a, c, b) : I.push(a, b, c));
  P.forEach((q, r) =>
    q.forEach((p, k) => {
      const i = r * n + k;
      pos.set(p, i * 3);
      d.set([pal, pal, -1, slid?.[r] ?? 0], i * 4);
    }),
  );
  const m = rundt ? n : n - 1;
  for (let r = 0; r < R - 1; r++)
    for (let k = 0; k < m; k++) {
      const a = r * n + k,
        b = r * n + ((k + 1) % n);
      t(a, a + n, b + n);
      t(a, b + n, b);
    }
  if (top) {
    pos.set(top, R * n * 3);
    d.set([pal, pal, -1, 0], R * n * 4);
    for (let k = 0; k < m; k++) t((R - 1) * n + k, R * n, (R - 1) * n + ((k + 1) % n));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('del', new BufferAttribute(d, 4));
  g.setIndex(new BufferAttribute(new Uint32Array(I), 1));
  g.computeVertexNormals();
  return g;
}

/** Skallen med rund kant og foringen inden i den. Foringen går helt ind til hovedet, så der aldrig er et mørkt hul under hjelmen. */
function skal(mask, grov) {
  const n = grov ? 56 : 144,
    op = grov ? 9 : 20, // rækker fra læben til toppen
    laeber = grov ? [0, 0.004, 0.008, 0.015] : [0, 0.0014, 0.0028, 0.0042, 0.0056, 0.007, 0.0088, 0.0112, 0.0155],
    fn = ansigt(mask),
    ydre = [],
    rand = [],
    foer = [];
  for (let k = 0; k < n; k++) {
    const f = ((k + 0.5) / n) * 2 * Math.PI - Math.PI, // ingen søjle midt for, så de to sider er ens
      g = Math.abs(f) / GRAD,
      frem = 1 - ss(52, 76, g), // læben, der stikker lidt frem over glasset
      ud = (s) => 0.0007 + 0.0021 * frem * (1 - ss(0.0042, 0.0078, s)) - 0.0007 * ss(0.002, 0.012, s),
      L = opad(f, (hel) => [...laeber, ...Array.from({ length: op }, (_, i) => lerp(0.0155, hel, (i + 1) / (op + 1)))]),
      S = [...laeber, ...Array(op).fill(1)],
      soejle = L.map((p, i) => plus(punkt(f, p), retning(f, p), ud(S[i])));
    soejle.forEach((p, r) => (ydre[r] ??= []).push(p));
    // kantens egne retninger: ud fra skallen og væk fra den, vinkelret på kanten også dér, hvor den er stejl
    const E = soejle[0],
      N = retning(f, L[0]),
      e = 0.004,
      naer = (h) => punkt(h, til(h, kant(h))),
      D = enhed(kryds(N, plus(naer(f + e), naer(f - e), -1))),
      t = ud(0) + 0.0026,
      paa = (a, b) => plus(plus(E, N, a), D, b);
    [
      [0, 0],
      [-0.1 * t, 0.0008],
      [-0.32 * t, 0.00135],
      [-0.68 * t, 0.00135],
      [-0.92 * t, 0.0007],
      [-t, -0.0004],
      [-t, -0.007],
    ].forEach(([a, b], r) => (rand[r] ??= []).push(paa(a, b)));
    // foringen: hårdt skum yderst, en rille og en blød pude ind mod hovedet
    const ind = enhed([-N[0], -N[1] * 0.3, -N[2]]);
    let b = 0;
    for (let i = 0; i < 40 && b < 0.075; i++) {
      const d = fn(...plus(plus(E, ind, b), D, 0.001));
      if (d < 0.0005) break;
      b += Math.max(0.0006, d * 0.85);
    }
    const skum = Math.min(0.015, b * 0.55),
      inde = (a, c) => plus(plus(E, ind, a), D, c);
    [
      [t + 0.0002, -0.007],
      [t + 0.0002, -0.0002],
      [t + 0.0012, 0.0008],
      [t + skum * 0.55, 0.0012],
      [t + skum, 0.0009],
      [t + skum + 0.0006, -0.0014],
      [t + skum + 0.0014, -0.0014],
      [t + skum + 0.0026, 0.0014],
      [lerp(t + skum, b, 0.6), 0.0026],
      [Math.max(t + skum + 0.003, b - 0.0008), 0.0012],
      [b + 0.003, -0.004],
    ].forEach(([a, c], r) => (foer[r] ??= []).push(inde(a, c)));
  }
  return [
    net(ydre, 0, { top: punkt(0, Math.PI / 2), slid: grov ? null : laeber.map((s) => 0.07 * (1 - ss(0, 0.004, s))) }),
    net(rand, 0, { omvendt: true, slid: [0.12, 0.16, 0.1, 0, 0, 0, 0] }),
    net(foer, 1, { omvendt: true, slid: [-0.2, -0.12, 0, 0, 0, -0.25, -0.25, 0, 0, -0.1, -0.2] }),
  ];
}
/** Lommen bag en luftåbning: vægge ind gennem skallen og skummet og et mørkt net i bunden. Selve hullet skæres i shaderen. */
function lommer(grov) {
  const n = grov ? 14 : 36,
    ud = [];
  for (const { c, u, w, n: N, m } of LUFT)
    for (const s of [1, -1]) {
      const sp = (p) => [p[0] * s, p[1], p[2]],
        ring = [];
      for (let k = 0; k < n; k++) {
        // ud fra midten, til vi rammer omridset
        const a = (k / n) * 2 * Math.PI,
          ca = Math.cos(a) * m[0],
          sa = Math.sin(a) * m[2];
        let l = 0,
          h = 2;
        for (let i = 0; i < 18; i++) {
          const q = (l + h) / 2;
          if (luft(ca * q, sa * q, m) < 0) l = q;
          else h = q;
        }
        ring.push([ca * l, sa * l]);
      }
      const lag = (dyb, k) =>
          ring.map(([x, y]) => {
            let p = plus(plus(c, u, x * k), w, y * k);
            for (let i = 0; i < 4; i++) p = plus(p, N, -kuppel(...p)); // ned på den buede skal
            return sp(plus(p, N, -dyb));
          }),
        P = [lag(0.0002, 1.012), lag(0.003, 0.99), lag(0.0032, 0.95), lag(0.012, 0.9)],
        bund = sp(plus(c, N, -0.012));
      ud.push(
        net(P, 3, { omvendt: s > 0, slid: [0.1, 0, -0.1, -0.2] }),
        net([lag(0.0118, 0.91)], 1, { top: bund, omvendt: s > 0, slid: [-0.2] }),
      );
    }
  return ud;
}

// ------------------------------------------------------------------ remme
/** Jævn kurve gennem punkterne, n steder. */
function vej(K, n) {
  const at = (i) => K[clamp(i, 0, K.length - 1)];
  return Array.from({ length: n + 1 }, (_, j) => {
    const x = (j / n) * (K.length - 1),
      i = Math.min(K.length - 2, Math.floor(x)),
      t = x - i,
      [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    return [0, 1, 2].map(
      (q) =>
        0.5 *
        (2 * b[q] +
          (c[q] - a[q]) * t +
          (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t +
          (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3),
    );
  });
}
const haeldning = (fn, p) => {
  const e = 0.0008;
  return enhed(
    [0, 1, 2].map((k) => fn(...p.map((x, i) => x + (i === k) * e)) - fn(...p.map((x, i) => x - (i === k) * e))),
  );
};
/** Punkterne, skubbet ud, så de ligger mindst fri meter uden på hovedet. */
const ude = (V, fn, fri) =>
  V.map((p) => {
    for (let i = 0; i < 3; i++) {
      const d = fn(...p);
      if (d >= fri) break;
      p = plus(p, haeldning(fn, p), fri - d);
    }
    return p;
  });
/** Et vævet bånd langs en bane: b = halv bredde, t = tykkelse. Det lægger sig uden på hovedet (fn) og går aldrig ind i det. rund = en polstret rem med bløde kanter. */
function baand(K, b, t, fn, { n = 24, pal = 1, rund = false, luft: fri = 0.0005 } = {}) {
  const V = ude(vej(K, n), fn, fri),
    // rundt om båndet: [på tværs, udad]. Flade sider har hver sine punkter, så kanten er skarp
    F = rund
      ? Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * 2 * Math.PI,
            k = (q) => Math.sign(q) * Math.abs(q) ** 0.55;
          return [k(Math.cos(a)), 0.5 + 0.5 * k(Math.sin(a))];
        })
      : [
          ...[1, 0.5, 0, -0.5, -1].map((s) => [s, 1]), // også punkter på midten, så kæben ikke stikker igennem
          [-1, 1],
          [-1, 0],
          [-1, 0],
          [1, 0],
          [1, 0],
          [1, 1],
        ],
    P = V.map((p, i) => {
      const T = enhed(plus(V[Math.min(n, i + 1)], V[Math.max(0, i - 1)], -1)),
        N0 = haeldning(fn, p),
        B = enhed(kryds(T, N0)),
        N = kryds(B, T);
      return F.map(([s, h]) => {
        let q = plus(p, B, b * s);
        const d = fn(...q);
        if (d < fri) q = plus(q, haeldning(fn, q), fri - d);
        return plus(q, N, h * t);
      });
    });
  // enderne lukkes ved at samle dem i midten
  const luk = (r) => {
    const m = r.reduce((a, p) => plus(a, p, 1 / r.length), [0, 0, 0]);
    return r.map(() => m);
  };
  return net([luk(P[0]), ...P, luk(P[n])], pal, { omvendt: true });
}
/** Punktet og retningerne et stykke hen ad en bane, til spænder på to gange l x b meter. Det løftes, så spændet ligger oven på det højeste sted af huden under det. */
export const sted = (K, x, fn, l, b) => {
  const V = ude(vej(K, 60), fn, 0.0005),
    i = Math.round(x * 60),
    p = V[i],
    T = enhed(plus(V[Math.min(60, i + 1)], V[Math.max(0, i - 1)], -1)),
    B = enhed(kryds(T, haeldning(fn, p))),
    N = kryds(B, T);
  let op = 0;
  for (const s of [-1, -0.5, 0, 0.5, 1])
    for (const t of [-1, -0.5, 0, 0.5, 1])
      for (let h = 0.01; h > op; h -= 0.0003) if (fn(...plus(plus(plus(p, T, s * l), B, t * b), N, h)) < 0) op = h;
  return { p: plus(p, N, op), T, B, N, op };
};
/** En ting i sit eget koordinatsystem: x langs remmen, y på tværs og z udad. */
const paa =
  ({ p, T, B, N }, fn) =>
  (x, y, z) => {
    const q = [x - p[0], y - p[1], z - p[2]];
    return fn(prik(q, T), prik(q, B), prik(q, N));
  };
/** Remmenes baner på højre side (s = 1) eller venstre (s = -1): ned foran øret og under hagen, og bag om øret. */
export const FORAN = (s) => [
    [s * 0.1005, 0.0165, -0.0135],
    [s * 0.0945, 0.003, -0.0138],
    [s * 0.0868, -0.0135, -0.0148],
    [s * 0.0762, -0.0325, -0.0172],
    [s * 0.0635, -0.0525, -0.0218],
    [s * 0.0495, -0.0715, -0.0292],
    [s * 0.0335, -0.089, -0.0388],
    [s * 0.0165, -0.1015, -0.0478],
    [0, -0.1055, -0.0515],
  ],
  BAG = (s) => [
    [s * 0.0985, 0.0045, 0.058],
    [s * 0.0905, -0.017, 0.0505],
    [s * 0.08, -0.036, 0.039],
    [s * 0.069, -0.051, 0.0145],
    [s * 0.0585, -0.0605, -0.0155],
  ];
/** Hageremmen: et bånd ned foran øret, et bag om det, en polstring under hagen, og et spænde med en løs ende i venstre side. */
function hagerem(mask, grov) {
  const fn = ansigt(mask),
    BR = 0.0085,
    n = grov ? 10 : 34,
    hage = [...FORAN(1).slice(6), ...FORAN(-1).slice(6, 8).reverse()],
    D = [];
  for (const s of [1, -1])
    D.push(baand(FORAN(s), BR, 0.0014, fn, { n }), baand(BAG(s), BR * 0.9, 0.0012, fn, { n: grov ? 6 : 18 }));
  D.push(baand(hage, 0.0112, 0.0044, fn, { n: grov ? 6 : 26, rund: true, luft: 0.0016 }));
  // spændet og den løse ende
  const S = sted(FORAN(-1), 0.66, fn, 0.0142, 0.0104),
    spaende = paa(S, (x, y, z) => {
      let d = box(x, y, z, 0, 0, 0.0036, 0.0142, 0.0104, 0.0038, 0.0024);
      d = smaxf(d, -box(x, y, z, 0.0022, 0, 0.0076, 0.0009, 0.02, 0.0016, 0.0002), 0.0006); // samlingen mellem de to halvdele
      d = smaxf(d, -box(x, Math.abs(y), z, -0.0062, 0.0112, 0.0036, 0.0036, 0.0022, 0.006, 0.0018), 0.0012); // hak til fingrene
      for (const q of [0.0062, 0.0086, 0.011])
        d = smaxf(d, -box(x, y, z, q, 0, 0.0076, 0.0006, 0.0066, 0.0008, 0.0002), 0.0005);
      return d;
    }),
    e = 0.019,
    [sx, sy, sz] = S.p,
    ende = [
      [sx - 0.0016, sy - 0.004, sz - 0.0022],
      [sx - 0.004, sy - 0.0165, sz - 0.0052],
      [sx - 0.0045, sy - 0.0315, sz - 0.0058],
      [sx - 0.0032, sy - 0.0465, sz - 0.0045],
    ];
  D.push(
    del(spaende, [sx - e, sy - e, sz - e], [sx + e, sy + e, sz + e], grov ? 0.0022 : 0.00115, 3),
    baand(ende, 0.0074, 0.0013, fn, { n: grov ? 4 : 12 }),
  );
  // skyderen, hvor de to bånd mødes
  for (const s of [1, -1]) {
    const G = sted(FORAN(s), 0.525, fn, 0.005, 0.01),
      [x, y, z] = G.p,
      r = 0.0145;
    D.push(
      del(
        paa(G, (a, b, c) =>
          smin(
            box(a, b, c, 0, 0, 0.0014, 0.0052, 0.0106, 0.0017, 0.0012),
            box(a, b, c, -0.002, 0, 0.0022, 0.0014, 0.0106, 0.0017, 0.001),
            0.001,
          ),
        ),
        [x - r, y - r, z - r],
        [x + r, y + r, z + r],
        grov ? 0.0022 : 0.0012,
        3,
      ),
    );
  }
  return D;
}
/** Nitterne i skallen: en lille skive med et hul til nøglen. */
function nitter(grov) {
  const ud = [];
  for (const [f, y] of [
    [79.5, 0.0215],
    [121, 0.004],
  ])
    for (const s of [1, -1]) {
      const { c, n } = ramme(s * f * GRAD, til(f * GRAD, y)),
        r = 0.0062;
      ud.push(
        del(
          (x, y, z) => {
            const q = [x - c[0], y - c[1], z - c[2]],
              h = prik(q, n),
              a = Math.sqrt(Math.max(0, prik(q, q) - h * h));
            return smaxf(smaxf(a - 0.0036, Math.abs(h) - 0.0011, 0.0008), -Math.max(a - 0.0015, 0.0002 - h), 0.0004);
          },
          c.map((q) => q - r),
          c.map((q) => q + r),
          grov ? 0.0018 : 0.0008,
          2,
        ),
      );
    }
  return ud;
}

/** Hele hjelmen. Palet: 0 = skal, 1 = foring og remme, 2 = nitter, 3 = spænder og sort plast. */
export const hjelm = (mask, grov = false) =>
  husk(`hjelm ${+mask}`, grov, () => {
    const g = mergeGeometries([...skal(mask, grov), ...lommer(grov), ...hagerem(mask, grov), ...nitter(grov)]);
    return g;
  });

// ------------------------------------------------------------------ materiale
let tryk = null;
/** Mærkerne som ét billede: ordet øverst og krabben nederst til venstre. Kun gennemsigtigheden bruges, så farven kan være hvad som helst. */
export function maerker() {
  if (tryk) return tryk;
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d');
  krabbe(g, 512, 256, 1000, '#fff', 'ord');
  krabbe(g, 256, 768, 480, '#fff', 'krabbe');
  tryk = new CanvasTexture(c);
  tryk.anisotropy = 8;
  return tryk;
}
export const lys = (f) => {
  const c = new Color(f);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b + 0.05;
};
/** Mærkets farve: detaljefarven, hvis den kan ses på skallen, og ellers lysegrå eller sort. */
export const maerkefarve = (skal, detalje) => {
  const a = lys(skal),
    b = lys(detalje);
  return Math.max(a, b) / Math.min(a, b) > 2.4 ? detalje : a > 0.3 ? '#1b1c1f' : '#b4b8bd';
};
export function hjelmMateriale(palet) {
  const m = delMateriale(palet),
    u = m.userData.u;
  Object.assign(u, {
    uMk: { value: maerker() },
    uTryk: { value: new Color() },
    uLuft: { value: LUFT.flatMap((l) => [l.c, l.u, l.w, l.m].map((q) => new Vector3(...q))) },
    uMrk: { value: MAERKER.flatMap((l) => [l.c, l.u, l.w].map((q) => new Vector3(...q))) },
  });
  m.defines = { ...m.defines, HJELM: '', MB0: MAERKER[0].b.toFixed(4), MB1: MAERKER[1].b.toFixed(4) };
  return m;
}
