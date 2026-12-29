// K10: den endelige tegning. Alt, der mødes, har samme mellemrum (11-12), og intet krydser. K1-K9 ligger ved siden af.
import { UD, flyt, g, kasse, minus, png, rens, saml, spejl, sti, svg, tf } from './pen.mjs';
import { saet } from './bogstaver.mjs';
export const par = (L) => [...[L].flat(), ...[L].flat().map(spejl)];
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const N = (a, b) => {
  const l = dist(a, b);
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
};
const P = (o, a, b, u, v) => [o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b];
/** Snit, spidst i begge ender. k krummer det. */
const snit = (a, b, t, k = 0, sk = 0.3) => {
  const v = t / dist(a, b) / 2;
  return sti(a, [v + k, sk], b, [v - k, -sk]);
};
/** Skulderen op i den stærke side. Fødderne (y over 340) står fast. */
export const LOEFT = 0.075;
export const loeft = (d) =>
  flyt(d, (x, y) => {
    const t = Math.max(0, Math.min(1, (340 - y) / 420));
    return [x, y - LOEFT * x * t * t * (3 - 2 * t)];
  });

// ---------------------------------------------------------------- klo: ledkugle i (0,0), fingre op, yderside til højre
export function klo({ aaben = 0 } = {}) {
  const haand = minus(
    sti(
      [-40, -14],
      { u: 164, i: 84 },
      [-118, -120],
      { u: -42, i: 24 },
      [-6, -172],
      0.03, // håndfladen og skålen til den løse finger
      [46, -208],
      0.07,
      [10, -258],
      -0.09,
      [84, -258],
      0.07,
      [60, -310],
      -0.09,
      [108, -308],
      0.06,
      [97, -345],
      -0.06,
      [122, -348], // tre savtakker, størst inderst
      { u: 84, i: 204 },
      [6, -450],
      { u: 34, i: -89 },
      [192, -272], // krogen og ryggen
      { u: -91, i: -104 },
      [178, -196],
      -0.06,
      [232, -226],
      0.02,
      [160, -134],
      -0.06,
      [204, -148],
      0.03,
      [126, -76],
      { u: 224, i: 190 }, // to torne
      [42, -14],
      0.36,
    ),
    snit([92, -92], [152, -300], 14, -0.1, 0.05),
  );
  const finger = tf(
    minus(
      sti(
        [-128, -132],
        { u: 114, i: 79 },
        [-158, -270],
        { u: 79, i: -26 },
        [-24, -432],
        { u: 200, i: 274 },
        [-98, -336],
        -0.05,
        [-66, -312],
        -0.08,
        [-104, -280],
        -0.08,
        [-44, -252],
        -0.08,
        [-88, -218],
        -0.08,
        [-14, -186],
        { u: 203, i: 136 },
      ),
      snit([-122, -188], [-108, -352], 11, 0.15, 0.05),
    ),
    { drej: -aaben, cx: -70, cy: -158 },
  );
  return [haand, finger];
}
// ---------------------------------------------------------------- ben: lår og segl. rand = samme form gjort større, til mellemrummet
export function ben(h, k, t, w, { bl = 0.12, bs = 0.18, wh = 0.7, trin = 9, led = 11 } = {}) {
  const e = N(h, k),
    n = [e[1], -e[0]],
    f = N(k, t),
    ind = [k[0] - (e[0] - f[0]) * w * 0.52 - n[0] * w * 0.6, k[1] - (e[1] - f[1]) * w * 0.52 - n[1] * w * 0.6],
    u = N(ind, k),
    q = [u[1], -u[0]];
  const laar = sti(
    P(h, 0, w * wh * 0.5, e, n),
    bl,
    P(k, 0, led * 0.5, u, q),
    0,
    P(ind, 0, led * 0.5, u, q),
    -bl * 0.55,
    P(h, 0, -w * wh * 0.5, e, n),
    0,
  );
  const under = P(ind, -10, 0, u, q),
    laarRand = sti(
      P(h, -30, w * wh * 0.5 + 10, e, n),
      bl,
      P(k, 60, 0, e, n),
      0,
      P(under, 60, -4, e, n),
      -0.02,
      under,
      -bl * 0.55,
      P(h, -30, -w * wh * 0.5 - 10, e, n),
      0,
    );
  const A = P(k, trin, -led * 0.35, u, q),
    B = P(ind, 0, -led * 0.5, u, q),
    segl = sti(A, bs, t, -bs * 0.96, B, 0);
  const L = dist(A, t),
    x = N(A, t),
    y = [x[1], -x[0]],
    tt = (1 / 3) * (1 - (2 * bs) ** 2),
    c = [A[0] + x[0] * L * (1 - tt) + y[0] * L * (bs / 0.75), A[1] + x[1] * L * (1 - tt) + y[1] * L * (bs / 0.75)],
    z = N(c, t),
    r = [z[1], -z[0]];
  const rand = sti(P(A, 14, 4, u, q), bs, P(t, 13, 8, z, r), 0, P(t, 13, -8, z, r), -bs * 0.96, P(B, -14, -4, u, q), 0);
  return { laar, laarRand, segl, rand };
}
export const BEN = [
  ben([254, 82], [482, 12], [516, 336], 68, { bs: 0.16 }),
  ben([220, 112], [430, 99], [374, 366], 64, { bs: 0.19 }),
  ben([158, 146], [328, 190], [240, 398], 57, { bs: 0.2 }),
  ben([90, 182], [200, 256], [112, 416], 48, { bs: 0.2 }),
];
// ---------------------------------------------------------------- skjold
const HOEJRE = { c: [268, -78], s: 1.1, drej: 14, aaben: 10 },
  VENSTRE = { c: [256, -80], s: 0.75, drej: 14, aaben: -7 };
const halv = ({ c: [cx, cy], s }) => {
  const r = 41 * s + 12;
  return sti(
    [0, -108],
    -0.08,
    [42, -76],
    { u: -74, i: 74 },
    [128, -74],
    0,
    [146, -130],
    { u: -84, i: -16 },
    [cx - r, cy - 9], // næsepig, øjets skål, brynpig
    { u: -80, i: 80 },
    [cx + r, cy + 3],
    0,
    [cx + r + 28, cy + 14],
    -0.05,
    [410, -104],
    -0.09,
    [398, -24],
    0,
    [476, -56],
    -0.04, // kloens skål og to skulderpigge
    [312, 76],
    0.06,
    [0, 236],
    0,
  );
};
/** De tre vinkler. Hver er tykkest i midten og ender i en spids. */
const VINKLER = [
  sti([0, 34], [0.06, 0.2], [250, -18], [-0.02, 0], [0, 63], 0),
  sti([0, 89], [0.06, 0.2], [240, 34], [-0.02, 0], [0, 115], 0),
  sti([0, 142], [0.06, 0.2], [192, 88], [-0.02, 0], [0, 164], 0),
];
// ---------------------------------------------------------------- øje på stilk
const HVIDT = sti([38, -145], 0, [138, -209], { u: -86, i: 158 });
const OEJE = saml(
  minus(
    sti(
      [54, -90],
      { u: 96, i: 128 },
      [46, -122],
      0,
      [6, -142],
      0.02,
      [156, -238],
      { u: -103, i: -140 },
      [112, -128],
      { u: -84, i: -76 },
      [116, -88],
      0.34,
    ),
    HVIDT,
  ),
  sti([76, -174], 0, [94, -184], 0.1, [84, -120], 0.1),
);

export function krop() {
  const skjold = minus(saml(halv(HOEJRE), spejl(halv(VENSTRE))), ...par(VINKLER));
  const saetKlo = ({ c, s, drej, aaben }) => klo({ aaben }).map((d) => tf(d, { drej, sk: s, x: c[0], y: c[1] }));
  const bag = sti([500, -56], -0.04, [319, 88], 0.06, [0, 249], 0, [0, -200], 0, [500, -200], 0); // skjoldets underkant, 12 længere ude
  const b = BEN.flatMap((q, i) => [rens(minus(q.laar, bag, ...(i ? [BEN[i - 1].laarRand] : [])), 80), q.segl]);
  return [skjold, ...par([OEJE]), ...saetKlo(HOEJRE), ...saetKlo(VENSTRE).map(spejl), ...par(b)].map(loeft);
}
export const oejne = () => par([HVIDT]).map(loeft);
/** Ordet knækket i et V, med plads til de otte benspidser. */
export function ordV({ k = 1.04, y0 = 634, v = 0.2 } = {}) {
  const R = par(BEN.map((q) => q.rand)).map(loeft);
  return saet('CRAB PARK', { form: (x, y) => [x * k, y * k + y0 - Math.abs(x * k) * v] }).L.map((q) =>
    rens(minus(q.d, ...R), 60),
  );
}
if (process.argv[1].endsWith('k10.mjs')) {
  const alt = [...krop(), ...ordV()],
    [x, y, w, h] = kasse(alt.join(''));
  png(
    UD + 'k10.png',
    svg(
      [x - 30, y - 30, w + 60, h + 60],
      `<rect x="${x - 30}" y="${y - 30}" width="${w + 60}" height="${h + 60}" fill="#fff"/>${g(alt)}`,
    ),
    1300,
  );
  console.log(x, y, w, h);
}
