// Hvad koster tøjet, og opfører det sig som før? Kører rytterens rigtige bevægelser (hop med greb, sving, styrt) gennem jakke og bukser uden grafik.
// Efter de tre gamle tilfælde kommer alle nye overdele og buksetyper gennem hop med greb og styrt. De skal klare præcis de samme krav.
// node tests/sim/toj.mjs                 ms pr. billede, stræk, punkter inde i kroppen, løshed og blafren
// node tests/sim/toj.mjs gem=ref.bin     gem alle punkter som facit       mod=ref.bin   sammenlign med facit
// Kontrol: fase=1 lader vinden blafre i en anden takt. Forskellen til facit er så den, øjet alligevel ser fra gang til gang.
import { readFileSync, writeFileSync } from 'node:fs';
import { emptyInput, f, newSim, spawnOf, thrower } from './lib.mjs';
import { Garment } from '../../src/render/cloth.js';
import { OUTFITS } from '../../src/render/looks.js';
const A = Object.fromEntries(process.argv.slice(2).map((x) => x.split('='))),
  hz = +(A.hz ?? 120),
  sub = +(A.sub ?? (hz > 100 ? 3 : 5)),
  fase = +(A.fase ?? 0);
const stiff = (o) =>
  o.fabric === 'puffer'
    ? 1
    : o.fabric === 'fleece'
      ? 0.35
      : o.fabric === 'denim'
        ? 0.8
        : o.fabric === 'bomuld'
          ? 0.3
          : 0.5;
/** Optag kroppens stilling billede for billede. */
function optag(gear, navn, T, spil) {
  const sim = newSim({ gear });
  sim.respawn(spawnOf(sim, navn));
  const t0 = sim.time,
    Q = [];
  for (let i = 0; i < T * hz; i++) {
    sim.advance(1 / hz, { ...emptyInput(), ...spil(sim, sim.time - t0) });
    sim.drain();
    Q.push({ S: Float32Array.from(sim.snapshot()), t: sim.time });
  }
  return { gear, sk: sim.rider.sk, Q };
}
const kast = thrower('cork', 0.3, 0.6, { grab: 'handR', ga: 0.12, gb: 0.5 }),
  vild = thrower('back', 0.05, 1, {});
const S = [
  ['ski, cork med greb', optag('ski', 'Large', 7, kast), 'torden'],
  [
    'bræt, hurtige sving',
    optag('board', 'Powder', 6, (s, t) => ({ lean: Math.sin(t * 2.6) > 0 ? 1 : -1, crouch: t % 1.4 < 0.7 ? 1 : 0 })),
    'dyne',
  ],
  ['ski, styrt', optag('ski', 'XXL', 7, vild), 'halvfems'],
];
const ref = A.mod ? new Float32Array(readFileSync(A.mod).buffer.slice(0)) : null,
  gem = [];
let rp = 0,
  sumMs = 0,
  sumN = 0,
  ok = 0;
const tot = { d2: 0, n: 0, max: 0 };
const pak = (a, n) => {
  if (a.length === n * 3) return a;
  const r = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    r[i * 3] = a[i * 4];
    r[i * 3 + 1] = a[i * 4 + 1];
    r[i * 3 + 2] = a[i * 4 + 2];
  }
  return r;
};
const kap = (X, Y, Z, C, c) => {
  const dx = C[c + 3] - C[c],
    dy = C[c + 4] - C[c + 1],
    dz = C[c + 5] - C[c + 2],
    px = X - C[c],
    py = Y - C[c + 1],
    pz = Z - C[c + 2],
    u = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz + 1e-9)));
  return Math.hypot(px - dx * u, py - dy * u, pz - dz * u);
};
// hver ny overdel med to slags bukser. A.nye=0 springer dem over
const NYE =
  A.nye === '0' || ref || A.gem
    ? []
    : [
        ['hoodie', 'cargo', 'havregryn'],
        ['tee', 'scoop', 'skolegaard'],
        ['langærmet', 'linje', 'skovbund'],
        ['hoodie', 'panel', 'stenbrud'],
        ['tee', 'jeans', 'hvidvask'],
        ['tee', 'jogging', 'postkort'],
      ].flatMap(([j, p, look]) =>
        [S[0], S[2]].map(([navn, spor]) => {
          const O = OUTFITS[look];
          if (O.jacket.type !== j || O.pants.type !== p) throw new Error(`${look} er ikke ${j} og ${p}`);
          return [`${j} og ${p}, ${navn.slice(5)}`, spor, look, true];
        }),
      );
let okNye = 0;
for (const varm of [true, false])
  for (const [navn, { gear, sk, Q }, look, ny] of varm ? S : [...S, ...NYE]) {
    const O = OUTFITS[look] ?? Object.values(OUTFITS)[2],
      G = ['pants', 'jacket'].map(
        (k) =>
          new Garment(
            sk,
            k,
            { ...O[k], stiff: stiff(O[k]), ...(ny ? { jakke: O.jacket } : {}) },
            gear === 'board',
            0.025,
          ),
      ),
      ms = [0, 0];
    let L = null,
      v = [0, 0, 0],
      a = [0, 0, 0],
      fresh = true,
      n = 0,
      str = [],
      ind = 0,
      indN = 0,
      loes = 0,
      bl = 0,
      blN = 0,
      akt = 0,
      aktN = 0;
    const pre = G.map(() => null);
    Q.forEach(({ S, t }, i) => {
      const c = [0, 1, 2].map((q) => (S[q] + S[14 + q]) / 2),
        dt = 1 / hz;
      let g = [0, -9.81, 0],
        air = [0, 0, 0];
      if (!L) for (const q of G) q.reset();
      else {
        const nv = c.map((x, q) => (x - L[q]) * hz);
        if (fresh) {
          v = nv;
          fresh = false;
        }
        let na = nv.map((x, q) => (x - v[q]) * hz);
        const l = Math.hypot(...na);
        if (l > 45) na = na.map((x) => (x * 45) / l);
        a = a.map((x, q) => x + (na[q] - x) * 0.45);
        v = nv;
        g = [-a[0], -9.81 - a[1], -a[2]];
      }
      air = v.map((x) => -x);
      const env = { S, com: c, g: L ? g : [0, -9.81, 0], air, t: t + fase, gust: 0 };
      G.forEach((q, j) => {
        if (!L) for (let k = 0; k < 24; k++) q.step(1 / 60, env, 3);
        else {
          const t0 = performance.now();
          q.step(dt, env, sub);
          ms[j] += performance.now() - t0;
        }
      });
      if (L) n++;
      L = c;
      if (varm) return;
      if (i % 12 === 0)
        G.forEach((q) => {
          if (A.gem) gem.push(Float32Array.from(q.x));
          if (ref) {
            for (let k = 0; k < q.x.length; k += 3) {
              const d = Math.hypot(q.x[k] - ref[rp + k], q.x[k + 1] - ref[rp + k + 1], q.x[k + 2] - ref[rp + k + 2]);
              tot.d2 += d * d;
              tot.n++;
              if (d > tot.max) tot.max = d;
            }
            rp += q.x.length;
          }
        });
      if (i > hz / 2)
        G.forEach((q, j) => {
          const { x, w, dm, ci, cap0, cap1, caps, ea, eb, el, ek } = q,
            s0 = pak(q.s0, q.n),
            s1 = pak(q.s1, q.n),
            r = new Float32Array(x.length);
          for (let k = 0; k < x.length; k++) r[k] = x[k] - s1[k];
          if (pre[j])
            for (let k = 0; k < r.length; k += 3) {
              bl +=
                ((r[k] - pre[j][k]) ** 2 + (r[k + 1] - pre[j][k + 1]) ** 2 + (r[k + 2] - pre[j][k + 2]) ** 2) * hz * hz;
              blN++;
            }
          pre[j] = r;
          if (i % 12 === 0) {
            for (let e = 0; e < ea.length; e++)
              if (ek[e] > 0.9) {
                const p = ea[e] * 3,
                  o = eb[e] * 3;
                str.push(Math.hypot(x[p] - x[o], x[p + 1] - x[o + 1], x[p + 2] - x[o + 2]) / el[e]);
              }
            for (let k = 0; k < q.n; k++) {
              if (!w[k]) continue;
              const p = k * 3;
              loes += Math.hypot(r[p], r[p + 1], r[p + 2]);
              indN++;
              let d = 0;
              for (let z = 0; z < 3; z++) {
                const cc = ci[k * 4 + z],
                  s = kap(s1[p], s1[p + 1], s1[p + 2], cap1, cc * 7),
                  b = caps[cc].r;
                if (s > b) d = Math.max(d, b - kap(x[p], x[p + 1], x[p + 2], cap1, cc * 7));
                aktN++;
                if (Math.min(s, kap(s0[p], s0[p + 1], s0[p + 2], cap0, cc * 7)) - dm[k] < cap1[cc * 7 + 6] + 0.01)
                  akt++;
              }
              if (d > 0.003) ind++;
            }
          }
        });
    });
    if (varm) continue;
    str.sort((x, y) => x - y);
    const m = (ms[0] + ms[1]) / n;
    if (!ny) {
      sumMs += m;
      sumN++;
    }
    // I et greb er han foldet helt sammen i over et sekund, og så strækkes de 1 % strammeste tråde mere end i et styrt (målt 1,41-1,49)
    if (
      str[str.length >> 1] < 1.03 &&
      str[Math.floor(str.length * 0.99)] < (/greb/.test(navn) ? 1.52 : 1.4) &&
      ind / indN < 0.025 &&
      loes / indN > 0.03 &&
      loes / indN < 0.08 &&
      bl / blN > 0.25 &&
      bl / blN < 1.5
    )
      ny ? okNye++ : ok++;
    console.log(
      `${navn.padEnd(20)} ${f(m)} ms pr. billede (bukser ${G[0].n} punkter ${G[0].ea.length} tråde ${f(ms[0] / n)}, jakke ${G[1].n} punkter ${G[1].ea.length} tråde ${f(ms[1] / n)}) | stræk midt ${f(str[str.length >> 1], 3)}, 99 % under ${f(str[Math.floor(str.length * 0.99)], 3)} | inde i kroppen ${f((ind / indN) * 100)} % | løst ${f((loes / indN) * 1000, 1)} mm | blafrer ${f(Math.sqrt(bl / blN))} m/s | kan røre kroppen ${f((akt / aktN) * 100, 0)} %`,
    );
  }
console.log(`i alt ${f(sumMs / sumN)} ms pr. billede ved ${hz} Hz og ${sub} trin`);
if (ref)
  console.log(
    `forskel til facit: ${f(Math.sqrt(tot.d2 / tot.n) * 1000)} mm i snit (kvadratisk), højest ${f(tot.max * 1000, 1)} mm`,
  );
if (A.gem) {
  const N = gem.reduce((x, y) => x + y.length, 0),
    B = new Float32Array(N);
  let p = 0;
  for (const x of gem) {
    B.set(x, p);
    p += x.length;
  }
  writeFileSync(A.gem, Buffer.from(B.buffer));
  console.log(`gemt ${N} tal`);
}
if (NYE.length) console.log(`nye snit: ${okNye}/${NYE.length}`);
console.log(`tøj: ${ok}/${S.length}`);
process.exitCode = ok === S.length && okNye === NYE.length ? 0 : 1;
