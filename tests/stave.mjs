// Skistavene: går de gennem krop, ski, støvler eller sne, ryster de, og er bevægelsen den samme ved alle billedhastigheder?
// Rytterens rigtige bevægelser optages én gang og spilles for to slags stave: én, der er limet til hånden, og dem i spillet. Samme tal for begge.
// Kroppen måles på fysikkens kapsler, støvler og bindinger på de tegnede net, skien på den tegnede bue og stoffet på tøjets egne punkter.
// node tests/stave.mjs                alt
// node tests/stave.mjs kun=spin       kun tilfælde med ordet i navnet     toej=0  uden stof (hurtigere)     type=barn  de korte børnestave
// node tests/stave.mjs spor=1         skriver de værste billeder ud
import { Quaternion, Vector3 } from 'three';
import { emptyInput, f, newSim, spawnOf, thrower } from './sim/lib.mjs';
import { Bue } from '../src/render/bue.js';
import { Garment, bodyCapsules } from '../src/render/cloth.js';
import { OUTFITS, fuld } from '../src/render/looks.js';
import { LAENGDE, Stave, stavnet } from '../src/render/stave.js';
import { binding, skaft, stoevle } from '../src/render/udstyr.js';
const A = Object.fromEntries(process.argv.slice(2).map((x) => x.split('='))),
  HZ = 120, // så ofte optages kroppen
  type = A.type ?? 'kort',
  look = fuld(OUTFITS[A.look ?? 'havregryn']),
  G = 57.2958,
  SKAFT = 0.007, // skaftets radius øverst
  FRI = 0.12, // de øverste centimeter er grebet inde i hånden
  V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z),
  clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ------------------------------------------------------------------ bevægelserne
const lige = { x: -33, s: 60, v: 12 },
  SIT = [
    ['ligeud', lige, 4, () => ({})],
    // Med fuldt udslag falder han i godt halvdelen af de her sving, og efter et fald i et sving kan staven stå 40-90 cm nede i sneen.
    // Så målte prøven, om han var heldig, og ikke staven. Med 0,7 bliver han stående fra alle 12 starter, der er prøvet.
    ['sving', { x: -30, s: 60, v: 15 }, 5, (s, t) => ({ lean: t > 0.4 ? (t % 2.4 < 1.2 ? -0.7 : 0.7) : 0 })],
    ['garderoben', null, 5, () => ({})],
    ['spin, højre hånd', 'Large', 5.5, thrower('spin', 0.3, 0.5, { grab: 'handR', ga: 0.12, gb: 0.42 })],
    ['spin, venstre hånd', 'Large', 5.5, thrower('left', 0.3, 0.5, { grab: 'handL', ga: 0.12, gb: 0.42, lean: 1 })],
    ['backflip', 'XXL', 6.5, thrower('back', 0.35, 0.8, {})],
    ['rail', 'Rails', 6, (s) => ({ tx: s.ctrl.onRail ? 0.8 : 0 })],
    [
      'butter',
      { x: -33, s: 60, v: 9 },
      4.5,
      (s, t) => ({ fore: t > 1.2 && t < 3.2 ? 1 : 0, tx: t > 1.6 && t < 2.6 ? 0.7 : 0 }),
    ],
    ['styrt', 'XXL', 7, thrower('back', 0.05, 1, {})],
    // og nogle flere, som spillere også gør
    ['cork med greb', 'XXL', 6.5, thrower('cork', 0.3, 0.7, { grab: 'handR', ga: 0.2, gb: 0.5, fore: 0.6 })],
    ['ned i knæ og bremse', lige, 4.5, (s, t) => ({ crouch: t > 0.6 && t < 2 ? 1 : 0, brake: t > 2.4 ? 1 : 0 })],
    ['tail butter', { x: -33, s: 60, v: 9 }, 4, (s, t) => ({ fore: t > 1.2 ? -1 : 0 })],
  ].filter(([n]) => !A.kun || new RegExp(A.kun).test(n));

/** Kroppens stilling 120 gange i sekundet, og hvad den laver imens. */
const sim = newSim({}); // fysikken har kun hukommelse til nogle få, så alle deler den samme
function optag([navn, sp, T, spil]) {
  const ud = [];
  sim.respawn(
    sp === null ? sim.terrain.map.spawns[0] : typeof sp === 'string' ? spawnOf(sim, sp) : { navn: '', ...sp },
  );
  const t0 = sim.time;
  for (let i = 0; i <= T * HZ; i++) {
    if (i && sp !== null) sim.advance(1 / HZ, { ...emptyInput(), ...spil(sim, sim.time - t0) });
    sim.drain();
    ud.push({
      S: Float32Array.from(sim.snapshot()),
      grab: sim.rider.grab.map((g) => +!!g),
      luft: !sim.ctrl.grounded && !sim.ctrl.onRail && !sim.ctrl.crashed,
      styrt: sim.ctrl.crashed,
    });
  }
  return {
    navn,
    T,
    B: ud,
    sim,
    sk: sim.rider.sk,
    sh: sim.rider.shape,
    segs: sim.rider.skis[0].segs.map((s) => ({ zc: s.zc, len: s.len })),
  };
}

// ------------------------------------------------------------------ det, stavene ikke må gå igennem
/** Et lukket net som et gitter med afstanden til overfladen. Under 0 er inde i det. h = maskerne i meter. */
function felt(g, h = 0.0032) {
  const P = g.attributes.position,
    I = g.index.array,
    kant = 0.02,
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.count * 3; i++) {
    lo[i % 3] = Math.min(lo[i % 3], P.array[i] - kant);
    hi[i % 3] = Math.max(hi[i % 3], P.array[i] + kant);
  }
  const [nx, ny, nz] = [0, 1, 2].map((q) => Math.ceil((hi[q] - lo[q]) / h) + 1),
    w = new Float32Array((nx + 1) * ny * nz),
    ix = (i, j, k) => i + (nx + 1) * (j + ny * k);
  // hvor mange lag ligger et punkt inde i? Tæl fladerne på en ret linje langs x
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((q) =>
        [0, 1, 2].map((r) => (P.array[I[t + q] * 3 + r] - lo[r]) / h - (r ? 0.0137 * r : 0)),
      ),
      ar = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    if (Math.abs(ar) < 1e-12) continue;
    for (let j = Math.ceil(Math.min(a[1], b[1], c[1])); j <= Math.max(a[1], b[1], c[1]); j++)
      for (let k = Math.ceil(Math.min(a[2], b[2], c[2])); k <= Math.max(a[2], b[2], c[2]); k++) {
        const u = ((j - a[1]) * (c[2] - a[2]) - (k - a[2]) * (c[1] - a[1])) / ar,
          v = ((b[1] - a[1]) * (k - a[2]) - (b[2] - a[2]) * (j - a[1])) / ar;
        if (u < 0 || v < 0 || u + v > 1) continue;
        w[ix(clamp(Math.ceil(a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0])), 0, nx), j, k)] += Math.sign(ar);
      }
  }
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++) for (let i = nx - 1; i >= 0; i--) w[ix(i, j, k)] += w[ix(i + 1, j, k)];
  // afstanden til den nærmeste celle på den anden side, én akse ad gangen
  const edt = (fra) => {
    let D = new Float32Array(w.length);
    for (let i = 0; i < w.length; i++) D[i] = w[i] > 0.5 === fra ? 0 : 1e9;
    for (const [n, trin, A2, s2, A3, s3] of [
      [nx, 1, ny, nx + 1, nz, (nx + 1) * ny],
      [ny, nx + 1, nx, 1, nz, (nx + 1) * ny],
      [nz, (nx + 1) * ny, nx, 1, ny, nx + 1],
    ]) {
      const E = new Float32Array(w.length);
      for (let a = 0; a < A2; a++)
        for (let b = 0; b < A3; b++) {
          const o = a * s2 + b * s3;
          for (let i = 0; i < n; i++) {
            let m = D[o + i * trin];
            for (let r = 1; r * r < m && r < 28; r++) {
              if (i >= r) m = Math.min(m, D[o + (i - r) * trin] + r * r);
              if (i + r < n) m = Math.min(m, D[o + (i + r) * trin] + r * r);
            }
            E[o + i * trin] = m;
          }
        }
      D = E;
    }
    return D;
  };
  const inde = edt(false),
    ude = edt(true);
  return (x, y, z) => {
    const i = Math.round((x - lo[0]) / h),
      j = Math.round((y - lo[1]) / h),
      k = Math.round((z - lo[2]) / h);
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return 1;
    const q = ix(i, j, k);
    return (w[q] > 0.5 ? 0.5 - Math.sqrt(inde[q]) : Math.sqrt(ude[q]) - 0.5) * h;
  };
}
const FELT = {};
/** Støvler og bindinger som de er tegnet: [krop, felt]. */
const haarde = (sk) => {
  FELT.s ??= [stoevle(true), skaft(sk, true), binding(true)].map((g) => felt(g));
  return [0, 1].flatMap((i) => [
    [10 + i * 3, FELT.s[0]],
    [9 + i * 3, FELT.s[1]],
    [16 + i * 5, FELT.s[2]],
  ]);
};
const _q = new Quaternion(),
  _p = V();
const lokal = (S, del, p) =>
  _p
    .copy(p)
    .sub({ x: S[del * 7], y: S[del * 7 + 1], z: S[del * 7 + 2] })
    .applyQuaternion(_q.set(-S[del * 7 + 3], -S[del * 7 + 4], -S[del * 7 + 5], S[del * 7 + 6]));

/** Måler ét billede: hvor dybt er skaftet inde i noget? (meter, under 0 er fri luft) */
function dybder(o, S, s, L) {
  const ud = { krop: -1, støvle: -1, ski: -1 },
    a = s.a1,
    d = s.vis,
    pkt = (l) => V().copy(a).addScaledVector(d, l),
    // håndled, midten af hånden og knoerne: presser hånden selv ind i låret, må staven ligge lige så dybt ved siden af den
    haand = [0, 0.045, 0.09].map((y) =>
      V(0, -o.sk.fore / 2 - y, 0)
        .applyQuaternion(s.q1)
        .add({ x: S[s.del * 7], y: S[s.del * 7 + 1], z: S[s.del * 7 + 2] }),
    );
  // kroppen: afstanden mellem to linjestykker, tæt nok med et punkt for hver centimeter
  for (const c of o.kapsler) {
    if (c.part === s.del) continue; // hånden, der holder den
    const e = c.part * 7;
    _q.set(S[e + 3], S[e + 4], S[e + 5], S[e + 6]);
    const A0 = c.a
        .clone()
        .applyQuaternion(_q)
        .add({ x: S[e], y: S[e + 1], z: S[e + 2] }),
      AB = c.b
        .clone()
        .applyQuaternion(_q)
        .add({ x: S[e], y: S[e + 1], z: S[e + 2] })
        .sub(A0),
      ll = AB.lengthSq() || 1e-9,
      dyb = (p) =>
        c.r -
        p
          .sub(A0)
          .addScaledVector(AB, -clamp(p.dot(AB) / ll, 0, 1))
          .length(),
      h = Math.max(...haand.map((p) => dyb(p.clone())));
    for (let l = FRI; l <= L; l += 0.01)
      ud.krop = Math.max(ud.krop, dyb(pkt(l)) + SKAFT - (h > 0 ? (h + 0.012) * clamp((0.42 - l) / 0.28, 0, 1) : 0));
  }
  for (const [del, fl] of o.haarde)
    for (let l = FRI; l <= L; l += 0.006) {
      const q = lokal(S, del, pkt(l));
      if (q.lengthSq() < 0.12) ud.støvle = Math.max(ud.støvle, SKAFT - 0.001 - fl(q.x, q.y, q.z));
    }
  // den tegnede ski: skiver på to centimeter hen ad buen
  for (let i = 0; i < 2; i++) {
    o.bue.regn(S, 14 + i * 5, (j, p, q) => (o.led[j] = [p.clone(), q.clone().conjugate()]));
    const m = pkt(L / 2),
      c = o.led[o.led.length >> 1][0];
    if (m.distanceTo(c) > L / 2 + 1.1) continue;
    for (let l = FRI; l <= L; l += 0.01) {
      const p = pkt(l);
      for (let j = 0; j < o.led.length; j++) {
        const [c, q] = o.led[j],
          r = p.clone().sub(c).applyQuaternion(q),
          z = r.z + o.bue.led[j].z,
          ned = j ? (o.bue.led[j - 1].z + o.bue.led[j].z) / 2 : o.sh.length / 2,
          op = j < o.led.length - 1 ? (o.bue.led[j + 1].z + o.bue.led[j].z) / 2 : -o.sh.length / 2;
        if (z > ned || z < op) continue;
        const w = o.halv(z),
          rejs = o.rejs(z),
          dx = Math.abs(r.x) - w,
          dy = Math.max(-0.012 + rejs - r.y, r.y - (0.008 + rejs)),
          sd = dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
        ud.ski = Math.max(ud.ski, SKAFT - 0.001 - sd);
      }
    }
  }
  return ud;
}
/** Skaftet gennem stoffet: hvor langt et stykke ligger inde bag det, og hvor dybt? */
function stof(tojet, s, L) {
  const a = s.a1,
    d = s.vis;
  let laengst = 0,
    dyb = 0;
  for (const q of tojet) {
    const { x } = q,
      I = q.quads,
      T = [];
    const o = [a.x - q.midt[0], a.y - q.midt[1], a.z - q.midt[2]],
      D = [d.x, d.y, d.z];
    for (let i = 0; i < I.length; i += 4)
      for (const [p1, p2, p3] of [
        [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3],
        [I[i] * 3, I[i + 2] * 3, I[i + 3] * 3],
      ]) {
        // hurtigt nej: ligger trekanten for langt fra linjen?
        const px = x[p1] - o[0],
          py = x[p1 + 1] - o[1],
          pz = x[p1 + 2] - o[2],
          t = px * D[0] + py * D[1] + pz * D[2];
        if (px * px + py * py + pz * pz - t * t > 0.0036 || t < FRI - 0.06 || t > L + 0.06) continue;
        const ax = x[p2] - x[p1],
          ay = x[p2 + 1] - x[p1 + 1],
          az = x[p2 + 2] - x[p1 + 2],
          bx = x[p3] - x[p1],
          by = x[p3 + 1] - x[p1 + 1],
          bz = x[p3 + 2] - x[p1 + 2],
          hx = D[1] * bz - D[2] * by,
          hy = D[2] * bx - D[0] * bz,
          hz = D[0] * by - D[1] * bx,
          det = ax * hx + ay * hy + az * hz;
        if (Math.abs(det) < 1e-12) continue;
        const u = -(px * hx + py * hy + pz * hz) / det,
          qx = -(py * az - pz * ay),
          qy = -(pz * ax - px * az),
          qz = -(px * ay - py * ax),
          v = (D[0] * qx + D[1] * qy + D[2] * qz) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const l = (bx * qx + by * qy + bz * qz) / det;
        if (l > FRI && l < L) T.push(l);
      }
    T.sort((p, r) => p - r);
    if (T.length % 2) {
      // et ulige antal huller: enten er spidsen inde i tøjet, eller også er skaftet kommet ud gennem en åbning
      let m = 1e9;
      for (let k = 0; k < q.n; k++)
        m = Math.min(
          m,
          Math.hypot(x[k * 3] - o[0] - D[0] * L, x[k * 3 + 1] - o[1] - D[1] * L, x[k * 3 + 2] - o[2] - D[2] * L),
        );
      if (m > 0.12) T.pop();
    }
    for (let i = 0; i < T.length; i += 2) {
      const l0 = T[i],
        l1 = T[i + 1] ?? L;
      if (l1 - l0 < 0.004) continue;
      laengst = Math.max(laengst, l1 - l0);
      for (let l = l0; l < l1; l += 0.02) {
        let m = 1e9;
        const X = o[0] + D[0] * l,
          Y = o[1] + D[1] * l,
          Z = o[2] + D[2] * l;
        for (let k = 0; k < q.n; k++) {
          const p = k * 3,
            e = (x[p] - X) ** 2 + (x[p + 1] - Y) ** 2 + (x[p + 2] - Z) ** 2;
          if (e < m) m = e;
        }
        dyb = Math.max(dyb, Math.sqrt(m));
      }
    }
  }
  return [laengst, dyb];
}

// ------------------------------------------------------------------ målingen
const WIND = [1.6, 0, 0.5],
  loes = [0.03 + 0.03 * (look.jacket.fit ?? 1), 0.035 + 0.045 * (look.pants.fit ?? 1)];
const nye = (o, lim) => {
  const s = new Stave();
  s.saet(o.sk, o.segs, o.sh, type, loes);
  s.lim = lim;
  return s;
};
const tid = [];
/** Kører stavene gennem en optagelse. trin = liste over, hvor mange optagne billeder der går mellem hvert tegnet billede. hver(i, dt) kaldes efter hvert. */
function koer(o, st, trin, hver) {
  const jord = (x, z) => o.sim.terrain.visible(x, z);
  let i = 0,
    n = 0,
    dt = 0;
  while (i < o.B.length) {
    const b = o.B[i],
      X = { g: 9.81, wind: WIND, grab: b.grab, jord, frisk: i === 0 },
      t = performance.now();
    st.step(b.S, dt, X);
    if (i > HZ && !st.lim) tid.push(performance.now() - t);
    hver?.(i, dt, b);
    const s = trin[n++ % trin.length];
    i += s;
    dt = s / HZ;
  }
}
const toej = A.toej !== '0';
function maal(o, lim) {
  const st = nye(o, lim),
    R = {
      krop: -1,
      støvle: -1,
      ski: -1,
      sne: -1,
      stof: 0,
      stofN: 0,
      dyb: 0,
      over: 0, // billeder, hvor staven er for langt inde i noget
      traek: 0, // og så mange i træk
      ryst: 0,
      acc: 0,
      slip: 0,
      slipN: 0,
      slipMax: 0,
      n: 0,
      fart: 0,
      slemt: {},
    },
    H = st.S.map(() => ({ d: null, w: null, flip: 0, inde: 0 }));
  const L = st.L;
  koer(o, st, [2], (i, dt, b) => {
    st.S.forEach((s, k) => {
      const D = dybder(o, b.S, s, L);
      D.sne = o.sim.terrain.visible(s.a1.x + s.vis.x * L, s.a1.z + s.vis.z * L) - (s.a1.y + s.vis.y * L);
      const inde = Math.max(D.krop, D.støvle, D.ski, D.sne - 0.015) > 0.005;
      R.over += +inde;
      R.traek = Math.max(R.traek, (H[k].inde = inde ? H[k].inde + 1 : 0));
      for (const q of ['krop', 'støvle', 'ski', 'sne'])
        if (D[q] > R[q]) {
          R[q] = D[q];
          R.slemt[q] = `${f(i / HZ)} s ${k ? 'højre' : 'venstre'}`;
        }
      if (o.stof && i > 0) {
        const [l, y] = stof(o.stof[i / 2], s, L);
        R.stofN++;
        if (l > 0.02) R.stof++;
        if (y > R.dyb) {
          R.dyb = y;
          R.slemt.stof = `${f(i / HZ)} s ${k ? 'højre' : 'venstre'}`;
        }
      }
      const h = H[k];
      if (h.d) {
        const w = V().crossVectors(h.d, s.vis).divideScalar(dt);
        if (h.w) {
          // en rystelse: farten vender to billeder i træk
          const vender = w.dot(h.w) < 0 && w.length() > 0.02 && h.w.length() > 0.02;
          if (vender && h.flip) {
            R.ryst++;
            R.slemt.ryst = `${f(i / HZ)} s ${k ? 'højre' : 'venstre'}`;
          }
          h.flip = vender;
          const a = w.distanceTo(h.w) / dt;
          if (b.luft && a > R.acc) {
            R.acc = a;
            R.slemt.acc = `${f(i / HZ)} s ${k ? 'højre' : 'venstre'}`;
          }
        }
        h.w = w;
        R.fart = Math.max(R.fart, w.length());
      }
      h.d = s.vis.clone();
      const fast = s.hold[0].clone().applyQuaternion(s.q1).angleTo(s.vis) * G;
      R.slip += fast;
      R.slipN++;
      R.slipMax = Math.max(R.slipMax, fast);
    });
  });
  return R;
}
/** Tøjet følger kroppen for sig selv, ens for begge slags stave. */
function sytoej(o) {
  const G2 = ['pants', 'jacket'].map(
      (k) => new Garment(o.sk, k, { ...look[k], stiff: 0.4, jakke: look.jacket }, false, 0.025),
    ),
    ud = [];
  let L = null,
    v = [0, 0, 0],
    a = [0, 0, 0];
  for (let i = 0; i < o.B.length; i += 2) {
    const S = o.B[i].S,
      dt = 2 / HZ,
      c = [0, 1, 2].map((q) => (S[q] + S[14 + q]) / 2);
    if (!L) for (const q of G2) q.reset();
    else {
      const nv = c.map((x, q) => (x - L[q]) / dt);
      let na = nv.map((x, q) => (x - v[q]) / dt);
      const l = Math.hypot(...na);
      if (l > 45) na = na.map((x) => (x * 45) / l);
      a = i > 2 ? a.map((x, q) => x + (na[q] - x) * 0.45) : a;
      v = nv;
    }
    const env = { S, com: c, g: [-a[0], -9.81 - a[1], -a[2]], air: v.map((x, q) => WIND[q] - x), t: i / HZ, gust: 0 };
    for (const q of G2) for (let k = L ? 1 : 24; k--;) q.step(L ? dt : 1 / 60, env, L ? 5 : 3);
    L = c;
    ud.push(G2.map((q) => ({ x: Float32Array.from(q.x), n: q.n, quads: q.quads, midt: c })));
  }
  return ud;
}
/** Største forskel i retning mellem 120 billeder i sekundet og andre hastigheder, i grader. */
function ens(o) {
  const spor = (trin) => {
      const st = nye(o, false),
        m = new Map();
      koer(o, st, trin, (i) =>
        m.set(
          i,
          st.S.map((s) => s.vis.clone()),
        ),
      );
      return m;
    },
    ref = spor([1]);
  return [[2], [4], [1, 3, 2, 4, 1, 1, 4, 2]].map((trin) => {
    let m = 0;
    for (const [i, P] of spor(trin)) P.forEach((d, k) => (m = Math.max(m, d.angleTo(ref.get(i)[k]) * G)));
    return m;
  });
}

/** Et tilfælde billede for billede: hvor langt fra hvilestillingen er staven, hvad er den tættest på, og hvor skilles 60 fra 120 billeder i sekundet? */
function skriv(o) {
  const a = nye(o, false),
    b = nye(o, false),
    B = new Map(),
    trin = +(A.mod ?? 2), // sammenlign med hvert andet (60) eller hvert fjerde (30) billede
    navn = [
      'bækken',
      'mave',
      'bryst',
      'hoved',
      'v overarm',
      'v underarm',
      'h overarm',
      'h underarm',
      'v lår',
      'v skinneben',
      'v støvle',
      'h lår',
      'h skinneben',
      'h støvle',
    ];
  koer(o, b, [trin], (i) =>
    B.set(
      i,
      b.S.map((s) => s.vis.clone()),
    ),
  );
  koer(o, a, [1], (i, dt, q) => {
    if (i % (A.taet ? 4 : 8)) return;
    const naer = (s, d) => {
      let m = 1e9,
        hvad = '';
      for (const c of o.kapsler) {
        if (c.part === s.del) continue;
        const e = c.part * 7;
        _q.set(q.S[e + 3], q.S[e + 4], q.S[e + 5], q.S[e + 6]);
        const A0 = c.a
            .clone()
            .applyQuaternion(_q)
            .add({ x: q.S[e], y: q.S[e + 1], z: q.S[e + 2] }),
          AB = c.b
            .clone()
            .applyQuaternion(_q)
            .add({ x: q.S[e], y: q.S[e + 1], z: q.S[e + 2] })
            .sub(A0);
        for (let l = FRI; l <= a.L; l += 0.02) {
          const p = V().copy(s.a1).addScaledVector(d, l).sub(A0),
            t = clamp(p.dot(AB) / AB.lengthSq(), 0, 1),
            g = p.addScaledVector(AB, -t).length() - c.r - SKAFT;
          if (g < m) ((m = g), (hvad = navn[c.part]));
        }
      }
      return `${hvad.padEnd(12)} ${f(m * 100, 0).padStart(3)} cm`;
    };
    const ud = a.S.map((s, k) => {
      const h = s.vis.clone().applyQuaternion(s.q1.clone().conjugate()),
        R = s.hold[0].clone().applyQuaternion(s.q1);
      return `${q.grab[k] ? 'G' : ' '} ${f(R.angleTo(s.vis) * G, 0).padStart(3)}° fra hvile, i hånden ${h
        .toArray()
        .map((x) => f(x, 1).padStart(4))
        .join(
          ' ',
        )} tættest ${naer(s, s.vis)} (hvile ${naer(s, R)}), forskel ${f(s.vis.angleTo(B.get(i)[k]) * G, 0).padStart(3)}°`;
    });
    console.log(`${f(i / HZ).padStart(5)} ${q.luft ? 'luft' : q.styrt ? 'styr' : '    '} V ${ud[0]} | H ${ud[1]}`);
  });
}

if (A.spor === '3') {
  // virker målingen af stoffet? Et skaft lige gennem begge lår skal give fire huller
  const o = { ...optag(SIT[0]) };
  o.stof = sytoej(o);
  const n = 120,
    S = o.B[n].S,
    p = V(S[56], S[57], S[58]),
    q = V(S[77], S[78], S[79]),
    d = q.clone().sub(p).normalize();
  for (const [navn, a] of [
    ['gennem lårene', p.clone().addScaledVector(d, -0.45)],
    ['en meter foran', p.clone().addScaledVector(d, -0.45).add({ x: 0, y: 0, z: -1 })],
  ])
    console.log(
      navn,
      stof(o.stof[n / 2], { a1: a, vis: d }, 0.964)
        .map((x) => f(x, 3))
        .join(' m langt, '),
      'dybt; punkter fra',
      f(o.stof[n / 2][0].x[0], 2),
      'midt',
      o.stof[n / 2][0].midt.map((x) => f(x, 1)).join(' '),
    );
  process.exit(0);
}
let fejl = 0;
const krav = (navn, ok, tekst) => {
    if (!ok) fejl++;
    console.log(`${ok ? 'OK  ' : 'FEJL'} ${navn}: ${tekst}`);
  },
  O = SIT.map((s) => {
    const o = optag(s),
      zt = 0.42 * o.sh.length;
    o.kapsler = [...bodyCapsules(o.sk, false), { part: 3, a: V(0, 0.03, 0.01), b: V(0, 0.05, 0.01), r: 0.13 }];
    o.haarde = haarde(o.sk);
    o.bue = new Bue(o.segs);
    o.led = [];
    o.halv = (z) =>
      (o.sh.waist + ((z < 0 ? o.sh.tip : o.sh.tail) - o.sh.waist) * Math.min(1, Math.abs(z) / zt) ** 2) / 2;
    o.rejs = (z) =>
      clamp((Math.abs(z) - 0.93 * zt) / (o.sh.length / 2 - 0.93 * zt), 0, 1) ** 2 * (z < 0 ? 0.085 : 0.06);
    if (toej) o.stof = sytoej(o);
    return o;
  }),
  mm = (x) => (x < 0 ? '-' : f(x * 1000, 0)).padStart(5),
  tot = {};
if (A.spor === '2') {
  for (const o of O) (console.log('\n## ' + o.navn), skriv(o));
  process.exit(0);
}
for (const lim of [true, false]) {
  console.log(
    `\n${lim ? 'LIMET TIL HÅNDEN' : 'STAVENE I SPILLET'}\n${''.padEnd(20)} inde i (mm):  krop støvle  ski  sne | for langt inde        | gennem stoffet      | rystelser | ryk i luften rad/s² | drejer i hånden`,
  );
  const t = (tot[lim] = {
    krop: -1,
    støvle: -1,
    ski: -1,
    sne: -1,
    traek: 0,
    over: 0,
    alle: 0,
    ryst: 0,
    acc: 0,
    stof: 0,
    stofN: 0,
  });
  for (const o of O) {
    const R = maal(o, lim);
    for (const q of ['krop', 'støvle', 'ski', 'sne', 'acc', 'traek']) t[q] = Math.max(t[q], R[q]);
    for (const q of ['ryst', 'stof', 'stofN', 'over']) t[q] += R[q];
    t.alle += R.slipN;
    console.log(
      `${o.navn.padEnd(20)}               ${mm(R.krop)} ${mm(R.støvle)} ${mm(R.ski)} ${mm(R.sne)} | ${String(R.over).padStart(3)} billeder, ${String(R.traek).padStart(2)} i træk | ${toej ? `${f((100 * R.stof) / R.stofN, 0).padStart(3)} %, dybest ${f(R.dyb * 1000, 0).padStart(3)} mm` : '-'.padStart(20)} | ${String(R.ryst).padStart(9)} | ${f(R.acc, 0).padStart(19)} | snit ${f(R.slip / R.slipN, 0)}°, højst ${f(R.slipMax, 0)}°`,
    );
    if (A.spor) console.log('   ', JSON.stringify(R.slemt));
  }
}
console.log('');
const t = tot.false,
  dybest = Math.max(t.krop, t.støvle, t.ski);
// Kravene herunder er sat efter mange kast og ikke efter de tolv i listen. Når kroppen bevæger sig en smule anderledes, strejfer staven støvlen eller låret et andet sted,
// så ét kast alene kan ligge hvor som helst. Målt på koden før butter-ændringerne: 18 forskellige kast gav op til 80 mm i ét billede, og 18 starter med få centimeter imellem
// gav op til 7,8° mellem billedhastighederne og én rystelse (2° i ét billede). Målt med dem: 30 mm, 8,2° og én rystelse.
krav(
  'krop, støvler og ski',
  dybest <= 0.04 && t.traek <= 2 && t.over <= 0.005 * t.alle,
  `mere end 5 mm inde i ${t.over} af ${t.alle} billeder, højst ${t.traek} i træk og højst ${mm(dybest).trim()} mm (krav 0,5 %, 2 og 40; limet ${tot.true.over}, ${tot.true.traek} og ${mm(Math.max(tot.true.krop, tot.true.støvle, tot.true.ski)).trim()})`,
);
krav('sne', t.sne <= 0.02, `højst ${mm(t.sne).trim()} mm (krav 20, limet ${mm(tot.true.sne).trim()})`);
krav('rystelser', t.ryst <= 1, `${t.ryst} (krav 1, limet ${tot.true.ryst})`);
krav('største ryk i luften', t.acc <= 900, `${f(t.acc, 0)} rad/s² (krav 900, limet ${f(tot.true.acc, 0)})`);
if (toej)
  console.log(
    `     gennem stoffet i ${f((100 * t.stof) / t.stofN, 1)} % af billederne (limet ${f((100 * tot.true.stof) / tot.true.stofN, 1)} %)`,
  );

// samme bane ved alle billedhastigheder
const E = O.map((o) => [o.navn, ...ens(o)]);
for (const [i, navn] of [
  [1, '60 mod 120 billeder i sekundet'],
  [2, '30 mod 120 billeder i sekundet'],
  [3, 'ujævne billeder på 8-33 ms'],
]) {
  const v = E.reduce((a, b) => (b[i] > a[i] ? b : a));
  krav(navn, v[i] <= 9, `højst ${f(v[i], 1)}° (${v[0]}, krav 9°)`);
}
if (A.spor)
  for (const e of E)
    console.log(
      '   ',
      e[0].padEnd(20),
      e
        .slice(1)
        .map((x) => f(x, 1))
        .join('  '),
    );

// hop i tiden
for (const o of O.filter((o) => /spin|backflip|ligeud/.test(o.navn))) {
  const jord = (x, z) => o.sim.terrain.visible(x, z),
    midt = Math.floor(o.B.length * 0.55),
    X = (i, frisk = false) => ({ g: 9.81, wind: WIND, grab: o.B[i].grab, jord, frisk }),
    st = nye(o, false),
    d = () => st.S.map((s) => s.vis.clone()),
    // hvor meget staven flytter sig i hånden fra billede til billede
    iHaand = () => st.S.map((s) => s.vis.clone().applyQuaternion(s.q1.clone().conjugate())),
    skift = (a, b) => Math.max(...a.map((p, k) => p.angleTo(b[k]) * G)),
    spring = (fra, n) => {
      let m = 0,
        p = iHaand();
      for (let i = 1; i <= n; i++) {
        st.step(o.B[fra + i * 2].S, 1 / 60, X(fra + i * 2));
        const q = iHaand();
        m = Math.max(m, skift(p, q));
        p = q;
      }
      return m;
    };
  koer(o, st, [2]);
  // spoling til midt i et svæv, og videre derfra
  st.step(o.B[midt].S, 0, X(midt, true));
  const a = d();
  for (let i = 0; i < 10; i++) st.step(o.B[midt].S, 0, X(midt));
  const stille = skift(a, d()),
    efter = spring(midt, 30);
  // den samme strækning uden hop
  const st2 = nye(o, false);
  let uden = 0,
    p = null;
  koer(o, st2, [2], (i) => {
    const q = st2.S.map((s) => s.vis.clone().applyQuaternion(s.q1.clone().conjugate()));
    if (p && i > midt - 2 && i <= midt + 60) uden = Math.max(uden, skift(p, q));
    p = q;
  });
  // baglæns, et langt stop og et spring på 40 meter
  let tal = true;
  for (const [i, dt] of [
    [10, -2],
    [midt, 3],
    [20, 1 / 60],
    [o.B.length - 1, 1 / 60],
    [5, 0],
    [5, NaN],
  ]) {
    st.step(o.B[i].S, dt, X(i));
    tal &&= st.S.every((s) => Number.isFinite(s.vis.x + s.w.x + s.d.x) && Math.abs(s.vis.length() - 1) < 1e-6);
  }
  st.step(o.B[10].S, -1, X(10));
  const c = d();
  st.step(o.B[10].S, 0, X(10));
  krav(
    `hop i tiden, ${o.navn}`,
    stille < 1e-4 && tal && skift(c, d()) < 1e-4 && efter <= Math.max(6, uden * 1.3),
    `står stille ved dt = 0 (${f(stille, 4)}°), efter hoppet højst ${f(efter, 1)}° pr. billede i hånden (uden hop ${f(uden, 1)}°)${tal ? '' : ', TAL GIK I STYKKER'}`,
  );
}

// pris
tid.sort((a, b) => a - b);
const snit = tid.reduce((a, b) => a + b, 0) / tid.length;
krav(
  'processortid',
  tid[tid.length >> 1] <= 0.1,
  `midt ${f(tid[tid.length >> 1], 3)} ms pr. billede for begge, snit ${f(snit, 3)}, 99 % under ${f(tid[Math.floor(tid.length * 0.99)], 3)} (krav 0,1)`,
);
for (const t of Object.keys(LAENGDE)) {
  const [n, g] = [false, true].map((grov) => (stavnet(t, grov).index.count / 3) * 2);
  krav(`trekanter, ${t}`, n <= 6000 && g <= 1000, `${n} tæt på og ${g} på afstand for begge (krav 6.000 og 1.000)`);
}
// stavene må ikke røre ved kroppen, de får at se
{
  const o = O[0],
    S = Float32Array.from(o.B[60].S),
    st = nye(o, false);
  st.step(S, 0, { frisk: true, jord: (x, z) => o.sim.terrain.visible(x, z) });
  for (let i = 0; i < 30; i++) st.step(S, 1 / 60, { grab: [1, 0], jord: (x, z) => o.sim.terrain.visible(x, z) });
  krav(
    'kroppen',
    S.every((x, i) => x === o.B[60].S[i]),
    'er præcis den samme bagefter',
  );
}
console.log(fejl ? `\n${fejl} krav fejlede` : '\nAlle krav er bestået');
process.exitCode = fejl ? 1 : 0;
