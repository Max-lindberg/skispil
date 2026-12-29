// Den lille krabbe til 16-32 px, tegnet ud fra K10: samme holdning, men tre ben i ét stykke, én tand pr. finger og to vinkler.
// 1 punkt i 32 px er 35 enheder her, så intet hul og ingen streng er smallere end ca. 30.
import { execFileSync } from 'node:child_process';
import { UD, g, kasse, minus, omrids, png, saml, spejl, sti, svg, tf } from './pen.mjs';
import { loeft, par } from './k10.mjs';
/** Hele kloen i ét stykke. Gabet er et zigzag: håndens tand sidder højt, og fingerens sidder lavt, så de aldrig gror sammen. */
export const lilleKlo = () =>
  minus(
    sti(
      [-42, -8],
      { u: 160, i: 92 },
      [-162, -230],
      { u: 88, i: -14 },
      [-20, -452],
      0.05,
      [28, -458],
      { u: 22, i: -90 },
      [204, -262],
      { u: -90, i: 200 },
      [42, -8],
      0.36,
    ),
    sti(
      [-12, -478],
      { u: 216, i: 270 },
      [-104, -322],
      0,
      [-32, -248],
      0,
      [-62, -216],
      0,
      [12, -158],
      0,
      [80, -224],
      0,
      [44, -296],
      0,
      [128, -330],
      { u: 90, i: 192 },
      [20, -478],
      0,
    ),
  );
/** Et ben i ét stykke: hofte, knæ og en spids. h, k og t er hofte, knæ og tå, og w er tykkelsen ved knæet. */
function ben(h, k, t, w, bs) {
  const N = (a, b) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    },
    e = N(h, k),
    n = [e[1], -e[0]],
    f = N(k, t);
  const ind = [k[0] - (e[0] - f[0]) * w * 0.52 - n[0] * w * 0.6, k[1] - (e[1] - f[1]) * w * 0.52 - n[1] * w * 0.6],
    hy = (d) => [h[0] + n[0] * w * d, h[1] + n[1] * w * d];
  return {
    d: sti(hy(0.42), 0.1, k, bs, t, -bs * 0.96, ind, -0.05, hy(-0.42), 0),
    under: sti(hy(0.42), 0.1, k, 0, ind, -0.05, hy(-0.42), 0),
  };
}
export function lilleKrabbe() {
  const H = { c: [298, -92], s: 1.12, drej: 14 },
    V = { c: [280, -90], s: 0.86, drej: 15 };
  const halv = ({ c: [cx, cy], s }) => {
    const r = 41 * s + 30;
    return sti(
      [0, -72],
      0,
      [150, -104],
      0,
      [cx - r, cy - 2],
      { u: -80, i: 80 },
      [cx + r, cy + 14],
      0,
      [494, -66],
      -0.05,
      [318, 82],
      0.06,
      [0, 240],
      0,
    );
  };
  const vinkel = (y, b, t) => sti([0, y], [0.03, 0.2], [b, y - b * 0.2], 0, [0, y + t], 0);
  const skjold = minus(saml(halv(H), spejl(halv(V))), ...par([vinkel(18, 262, 46), vinkel(112, 222, 44)]));
  const oje = sti([12, -128], 0.02, [156, -244], { u: -98, i: -160 }, [82, -122], 0.04); // en skrå klinge, der hænger over skjoldet
  const klo = ({ c, s, drej }) => tf(lilleKlo(), { drej, sk: s, x: c[0], y: c[1] });
  const bag = sti([530, -72], -0.05, [336, 104], 0.06, [0, 270], 0, [0, -200], 0, [530, -200], 0); // skjoldets underkant, 30 længere ude
  const L = [
    ben([250, 92], [488, 24], [524, 352], 92, 0.16),
    ben([192, 158], [398, 164], [342, 404], 86, 0.2),
    ben([92, 208], [236, 278], [140, 446], 80, 0.21),
  ];
  const b = L.map((q, i) =>
    minus(q.d, bag, ...(i ? [tf(L[i - 1].under, { y: 32 }), tf(L[i - 1].under, { y: 14 })] : [])),
  );
  return [skjold, klo(H), spejl(klo(V)), ...par([oje, ...b])].map(loeft);
}
if ((process.argv[1] ?? '').endsWith('lille2.mjs')) {
  const K = lilleKrabbe(),
    [x, y, w, h] = kasse(K.join('')),
    m = Math.max(w, h),
    vb = [x - (m - w) / 2 - 12, y - (m - h) / 2 - 12, m + 24, m + 24],
    bund = (f) => `<rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="${f}"/>`;
  png(UD + 'lille2.png', svg(vb, bund('#fff') + g(K)), 700);
  const L = [];
  for (const [n, b, f] of [
    ['l', '#ffffff', '#12161c'],
    ['m', '#12161c', '#f4f1ea'],
    ['o', '#12161c', '#ff5a1f'],
  ])
    for (const p of [32, 24, 16]) {
      png(`${UD}l${n}${p}.png`, svg(vb, bund(b) + g(K, f)), p);
      L.push(`${UD}l${n}${p}.png`);
    }
  execFileSync('magick', [...L, '-filter', 'point', '-resize', '256x256', UD + 'zoom_%d.png']);
  execFileSync('magick', [
    'montage',
    ...L.map((_, i) => `${UD}zoom_${i}.png`),
    '-tile',
    '3x',
    '-geometry',
    '256x256+6+6',
    '-background',
    '#888',
    UD + 'lille_zoom.png',
  ]);
  execFileSync('magick', [
    UD + 'lille2.png',
    '(',
    UD + 'lille_zoom.png',
    '-resize',
    'x700',
    ')',
    '+append',
    UD + 'lille2_ark.png',
  ]);
  void omrids;
  console.log(w, h);
}
