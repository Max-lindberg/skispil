// Regner farten igennem fra top til bund på en bane og tegner den fra siden. Et hurtigt overslag, før den rigtige fysik køres.
// node tools/linje.mjs [ud.svg] [x=0,-24] [v0=3] [pop=1] [s0=3]
import { writeFileSync } from 'node:fs';
import { LILLE } from '../src/core/baner.js';
import { Terrain, ballistic, DEFAULT_MAP } from '../src/core/terrain.js';
const A = Object.fromEntries(process.argv.slice(3).map((q) => q.split('='))),
  t = new Terrain(A.bane === 'gammel' ? DEFAULT_MAP : LILLE),
  G = 9.81,
  GLID = 0.065,
  DRAG = 0.0045,
  /* målt på den rigtige fysik */ pop = +(A.pop ?? 1),
  ud = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : null;
if (A.laeber)
  for (const k of t.kickers) {
    const a0 = Math.atan((t.ground(k.x0, k.s0) - t.ground(k.x0 - k.n * 0.5, k.s0 - k.c * 0.5)) / 0.5),
      R = (k.L - k.P.straight) / ((k.P.angle * Math.PI) / 180 - a0);
    console.log(
      `${k.P.navn.padEnd(8)} x ${k.o.x} kant s ${k.o.s} begynder s ${k.s0.toFixed(0)}, længde ${k.L.toFixed(1)} m, kanten rejser sig ${k.rejst.toFixed(1)} m og står ${(k.lipY - t.base(k.o.x, k.o.s)).toFixed(1)} m over bakken, radius ${R.toFixed(0)} m, gab ${k.P.gap.toFixed(1)} m, bordet når ${(k.lipY - t.ground(k.o.x + k.n * 1, k.o.s + k.c * 1)).toFixed(1)} m under kanten`,
    );
  }
const H = (x, s) => t.height(x, -s),
  f = (x, d = 1) => x.toFixed(d),
  xs = (A.x ?? '0').split(',').map(Number),
  spor = [];
for (const x of xs) {
  let s = +(A.s0 ?? 3),
    v = +(A.v0 ?? 1),
    y = H(x, s),
    T = 0;
  const P = [[s, y, 0]],
    linje = [];
  let naeste = 0;
  while (s < t.len && T < 90) {
    const ds = 0.1,
      m = (H(x, s + 0.05) - H(x, s - 0.05)) / 0.1,
      m2 = (H(x, s + 0.35) - H(x, s + 0.15)) / 0.2,
      c = 1 / Math.hypot(1, m),
      kap = ((m2 - m) / 0.25) * c ** 3,
      N = G * c + v * v * kap,
      K = t.sample(x, -s, {});
    if (N < 0 || m2 - m < -0.5) {
      // slipper sneen
      const th = Math.atan(m),
        k = K.ramp ? K.k : null,
        p = k ? pop : 0,
        vx = v * Math.cos(th) - p * Math.sin(th),
        vy = v * Math.sin(th) + p * Math.cos(th),
        b = ballistic(t, { x, y: H(x, s) + 0.03, z: -s }, { x: 0, y: vy, z: -vx }, 0.0042, 1 / 120, 6),
        d = -b.z - s;
      if (b.t > 0.35)
        linje.push(
          `${k ? (k.P?.navn ?? 'rail') : 'knæk'} s ${f(s, 0)} v ${f(v)} (${f(v * 3.6, 0)} km/t) luft ${f(b.t, 2)} s, ${f(d, 0)} m${k?.P ? `, ${f(d - k.P.gap)} efter knæk` : ''}, fald ${f(b.efh, 2)} m`,
        );
      let q = { x, y: H(x, s), vx, vy };
      for (let a = 0; a < b.t; a += 0.05) {
        P.push([s + vx * a, q.y + vy * a - 4.9 * a * a, 1]);
      }
      T += b.t;
      s = -b.z + 0.01;
      const tx = 1 / Math.hypot(1, (b.nz / b.ny) * 1);
      v = Math.max(
        0.5,
        -b.vz * b.ny - b.vy * -b.nz * -1
          ? Math.hypot(b.vx, b.vy, b.vz) * Math.sqrt(Math.max(0, 1 - (b.vn / Math.hypot(b.vx, b.vy, b.vz)) ** 2))
          : v,
      );
      P.push([s, H(x, s), 0]);
      continue;
    }
    const a = -G * m * c - GLID * N - DRAG * v * v;
    v = Math.sqrt(Math.max(0.05, v * v + (2 * a * ds) / c));
    T += ds / c / Math.max(0.3, v);
    s += ds;
    if (v < 0.4 && s > 40) {
      linje.push(`STÅR STILLE ved s ${f(s, 0)}`);
      break;
    }
    if (s >= naeste) {
      P.push([s, H(x, s), 0]);
      if (naeste % 40 === 0) linje.push(`   s ${naeste} fart ${f(v * 3.6, 0)} km/t`);
      naeste += 2;
    }
  }
  console.log(
    `\n== x ${x}: ${f(T, 0)} s, fald i alt ${f(H(x, +(A.s0 ?? 3)) - H(x, Math.min(s, t.len)), 0)} m\n` +
      (A.v ? linje : linje.filter((q) => !q.startsWith('   '))).join('\n'),
  );
  spor.push([x, P]);
}
if (ud) {
  const W = 2400,
    k = W / (t.len + 20),
    y0 = H(0, 0) + 6,
    Y = (y) => (y0 - y) * k * 1.0 + 10,
    X = (s) => (s + 10) * k,
    h = Y(H(0, t.len)) + 60,
    F = ['#ff5a1f', '#1f6feb', '#18a558', '#b04ad8'];
  let o = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Math.ceil(h * 1)}"><rect width="100%" height="100%" fill="#eef3f8"/>`;
  spor.forEach(([x, P], i) => {
    let g = '';
    for (let s = -8; s < t.len; s += 0.5) g += `${X(s).toFixed(1)},${Y(H(x, s)).toFixed(1)} `;
    o += `<polyline points="${g}" fill="none" stroke="${i ? F[i] : '#12161c'}" stroke-width="${i ? 1 : 2}" opacity="${i ? 0.6 : 1}"/>`;
    let u = [];
    for (const p of P) {
      if (p[2]) u.push(p);
      else if (u.length) {
        o += `<polyline points="${u.map((q) => `${X(q[0]).toFixed(1)},${Y(q[1] + 0.9).toFixed(1)}`).join(' ')}" fill="none" stroke="${F[i]}" stroke-width="2.5" stroke-dasharray="7 4"/>`;
        u = [];
      }
    }
  });
  for (let s = 0; s < t.len; s += 50)
    o += `<text x="${X(s)}" y="${Y(H(0, s)) + 34}" font-size="18" fill="#667">${s}</text>`;
  writeFileSync(ud, o + '</svg>');
}
