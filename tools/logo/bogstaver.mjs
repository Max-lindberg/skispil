// Bogstaverne: tunge blokke, hullerne er smalle snit, spidser hvor krabben har pigge. Ordet kan knækkes i et V som vinklerne i skjoldet.
import { UD, flyt, g, minus, png, sti, svg, tf } from './pen.mjs';
const s = 52,
  m = 18,
  w = 2 * s + m,
  a = s + m; // stamme, snit, bredde, højre stammes venstre kant
const H = 220;
const hul = (y0, y1) => sti([s, y0], 0, [a, y0 - 9], 0, [a, y1 + 9], 0, [s, y1], 0); // snit, der er lidt skævt i enderne
export const BOG = {
  // kæber: spidserne peger mod hinanden som på kloen
  C: {
    b: w + 2,
    d: sti(
      [0, -168],
      { u: 88, i: 8 },
      [44, -H],
      0,
      [w - 6, -H],
      -0.05,
      [w + 4, -128],
      -0.04,
      [a, -160],
      0,
      [a, -178],
      0,
      [s, -168],
      0,
      [s, -52],
      0,
      [a, -42],
      0,
      [a, -60],
      -0.04,
      [w + 4, -92],
      { u: -90, i: 180 },
      [w - 42, 0],
      0,
      [44, 0],
      { u: 172, i: 92 },
      [0, -52],
      0,
    ),
  },
  R: {
    b: w + 10,
    d: minus(
      sti(
        [-6, -H],
        0,
        [w - 42, -H],
        { u: 0, i: -90 },
        [w, -170],
        0,
        [w, -146],
        { u: -90, i: 214 },
        [w - 20, -108],
        { u: -36, i: -88 },
        [w, -66],
        0,
        [w, -30],
        { u: -88, i: -64 },
        [w + 12, 8],
        -0.05,
        [a, -14],
        0,
        [a, -90],
        0,
        [s, -82],
        0,
        [s, 0],
        0,
        [0, 0],
        0,
        [0, -208],
        0,
      ),
      hul(-174, -128),
    ),
  },
  A: {
    b: w,
    d: minus(
      sti(
        [0, 0],
        0,
        [0, -168],
        -0.05,
        [w / 2 + 4, -H - 22],
        -0.05,
        [w, -168],
        0,
        [w, 0],
        0,
        [a, 0],
        0,
        [a, -62],
        0,
        [s, -54],
        0,
        [s, 0],
        0,
      ),
      sti([s, -156], 0, [s + m * 0.6, -180], 0, [a, -160], 0, [a, -106], 0, [s, -98], 0),
    ),
  },
  B: {
    b: w,
    d: minus(
      sti(
        [-6, -H],
        0,
        [w - 44, -H],
        { u: 0, i: -90 },
        [w - 2, -172],
        0,
        [w - 2, -148],
        { u: -90, i: 214 },
        [w - 20, -112],
        { u: -34, i: -90 },
        [w, -70],
        0,
        [w, -48],
        { u: -90, i: 180 },
        [w - 46, 0],
        0,
        [0, 0],
        0,
        [0, -208],
        0,
      ),
      hul(-174, -132),
      hul(-84, -40),
    ),
  },
  P: {
    b: w,
    d: minus(
      sti(
        [-6, -H],
        0,
        [w - 44, -H],
        { u: 0, i: -90 },
        [w, -170],
        0,
        [w, -114],
        { u: -90, i: 180 },
        [w - 46, -68],
        0,
        [s, -68],
        0,
        [s, -30],
        -0.05,
        [2, 12],
        0,
        [0, -208],
        0,
      ),
      hul(-174, -108),
    ),
  },
  K: {
    b: w + 10,
    d: sti(
      [-6, -H],
      0,
      [s, -H],
      0,
      [s, -126],
      0,
      [a, -134],
      0,
      [a, -196],
      -0.05,
      [w + 10, -H - 22],
      { u: -100, i: -90 },
      [w, -170],
      0,
      [w, -152],
      { u: -90, i: 214 },
      [w - 24, -110],
      { u: -36, i: -88 },
      [w, -66],
      0,
      [w, -30],
      { u: -88, i: -64 },
      [w + 12, 8],
      -0.05,
      [a, -14],
      0,
      [a, -90],
      0,
      [s, -82],
      0,
      [s, 0],
      0,
      [0, 0],
      0,
      [0, -208],
      0,
    ),
  },
};
/** Sætter et ord. form(x, y) flytter hvert punkt, når hele ordet skal knækkes. */
export function saet(ord, { mel = 9, form = (x, y) => [x, y], hul = 40 } = {}) {
  let x = 0;
  const L = [];
  for (const c of ord) {
    if (c === ' ') {
      x += hul - mel;
      continue;
    }
    const B = BOG[c];
    L.push({ c, x, b: B.b, d: tf(B.d, { x }) });
    x += B.b + mel;
  }
  const b = x - mel;
  for (const q of L) q.d = flyt(q.d, (p, y) => form(p - b / 2, y)); // midt i 0
  return { L, b };
}
export const vknaek = (k) => (x, y) => [x, y - Math.abs(x) * k];
if (process.argv[1].endsWith('bogstaver.mjs')) {
  const A = saet('CRAB PARK'),
    B = saet('CRAB PARK', { form: vknaek(0.2) }),
    W = A.b + 100;
  png(
    UD + 'bogstaver.png',
    svg(
      [-W / 2, -270, W, 700],
      `<rect x="${-W / 2}" y="-270" width="${W}" height="700" fill="#fff"/>${g(A.L.map((q) => q.d))}<g transform="translate(0 400)">${g(B.L.map((q) => q.d))}</g>`,
    ),
    1500,
  );
  console.log(A.b);
}
