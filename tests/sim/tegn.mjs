// Tegner stillbilleder af simuleringen (side + bagfra) som PNG, så bevægelsen kan ses uden spillet.
import { chromium } from 'playwright-core';
import { CHROME } from '../chrome.mjs';
const LINKS = [
  [0, 1],
  [1, 2],
  [2, 3],
];
export function frame(sim, label = '') {
  const r = sim.rider;
  r.read();
  const P = (i) => [r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]],
    ends = (i, h) => {
      const m = i * 9,
        R = r.R,
        a = P(i);
      return [
        [a[0] + R[m + 1] * h, a[1] + R[m + 4] * h, a[2] + R[m + 7] * h],
        [a[0] - R[m + 1] * h, a[1] - R[m + 4] * h, a[2] - R[m + 7] * h],
      ];
    },
    axz = (i, h) => {
      const m = i * 9,
        R = r.R,
        a = P(i);
      return [
        [a[0] + R[m + 2] * h, a[1] + R[m + 5] * h, a[2] + R[m + 8] * h],
        [a[0] - R[m + 2] * h, a[1] - R[m + 5] * h, a[2] - R[m + 8] * h],
      ];
    },
    axx = (i, h) => {
      const m = i * 9,
        R = r.R,
        a = P(i);
      return [
        [a[0] + R[m] * h, a[1] + R[m + 3] * h, a[2] + R[m + 6] * h],
        [a[0] - R[m] * h, a[1] - R[m + 3] * h, a[2] - R[m + 6] * h],
      ];
    };
  const L = [];
  for (const [a, b] of LINKS) L.push([P(a), P(b), '#444', 12]);
  L.push([...axx(2, 0.17), '#444', 10], [...axx(0, 0.09), '#444', 10]);
  const sk = r.sk;
  for (const [i, h, c, w] of [
    [4, sk.upper / 2, '#d33', 7],
    [5, sk.fore / 2 + 0.06, '#f77', 6],
    [6, sk.upper / 2, '#26c', 7],
    [7, sk.fore / 2 + 0.06, '#6af', 6],
    [8, sk.thigh / 2, '#d33', 9],
    [9, sk.shin / 2, '#f77', 8],
    [11, sk.thigh / 2, '#26c', 9],
    [12, sk.shin / 2, '#6af', 8],
  ])
    L.push([...ends(i, h), c, w]);
  for (const s of r.skis) for (const g of s.segs) L.push([...axz(g.idx, g.len / 2), s.i ? '#26c' : '#d33', 4]);
  // næsen: lille streg frem fra hovedet
  const hd = P(3),
    m = 27;
  L.push([hd, [hd[0] - r.R[m + 2] * 0.18, hd[1] - r.R[m + 5] * 0.18, hd[2] - r.R[m + 8] * 0.18], '#0a0', 5]);
  const c = r.com,
    ground = [],
    gx = [];
  for (let d = -1.4; d <= 1.4; d += 0.1) {
    ground.push([-(c.z + d), sim.terrain.visible(c.x, c.z + d)]);
    gx.push([c.x + d, sim.terrain.visible(c.x + d, c.z)]);
  }
  return { L, hd, c: [c.x, c.y, c.z], ground, gx, label };
}
export async function sheet(frames, file, cols = 8) {
  const W = 200,
    H = 210,
    S = 82;
  let svg = '';
  frames.forEach((F, k) => {
    const X = (k % cols) * W,
      Y = Math.floor(k / cols) * H * 2,
      side = (p) => [X + W / 2 + -(p[2] - F.c[2]) * S, Y + H * 0.52 - (p[1] - F.c[1]) * S],
      back = (p) => [X + W / 2 + (p[0] - F.c[0]) * S, Y + H * 1.52 - (p[1] - F.c[1]) * S];
    let g = `<rect x="${X}" y="${Y}" width="${W}" height="${H * 2}" fill="${k % 2 ? '#f4f7fb' : '#fff'}"/>`;
    const clip = (oy) =>
      `<clipPath id="c${k}${oy}"><rect x="${X}" y="${Y + oy}" width="${W}" height="${H}"/></clipPath>`;
    g += clip(0) + clip(H);
    for (const [pr, oy, gr] of [
      [side, 0, F.ground.map(([a, y]) => [X + W / 2 + (a + F.c[2]) * S, Y + H * 0.52 - (y - F.c[1]) * S])],
      [back, H, F.gx.map(([a, y]) => [X + W / 2 + (a - F.c[0]) * S, Y + H * 1.52 - (y - F.c[1]) * S])],
    ]) {
      g += `<g clip-path="url(#c${k}${oy})"><polyline points="${gr.map((p) => p.join(',')).join(' ')}" fill="none" stroke="#9bd" stroke-width="3"/>`;
      const lines = F.L.map(([a, b, c, w]) => ({
        d: oy ? -(a[2] + b[2]) : a[0] + b[0],
        a: pr(a),
        b: pr(b),
        c,
        w,
      })).sort((p, q) => p.d - q.d);
      for (const l of lines)
        g += `<line x1="${l.a[0]}" y1="${l.a[1]}" x2="${l.b[0]}" y2="${l.b[1]}" stroke="${l.c}" stroke-width="${l.w}" stroke-linecap="round" opacity="0.85"/>`;
      const h = pr(F.hd);
      g += `<circle cx="${h[0]}" cy="${h[1]}" r="9" fill="none" stroke="#111" stroke-width="2"/></g>`;
    }
    g += `<text x="${X + 5}" y="${Y + 14}" font-size="11" font-family="Helvetica">${F.label}</text>`;
    svg += g;
  });
  const w = cols * W,
    h = Math.ceil(frames.length / cols) * H * 2;
  const b = await chromium.launch({ executablePath: CHROME, headless: true }),
    p = await b.newPage({ viewport: { width: w, height: h } });
  await p.setContent(
    `<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${svg}</svg>`,
  );
  await p.screenshot({ path: file });
  await b.close();
  return file;
}
