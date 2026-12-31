import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Quaternion, Sphere, Vector3 } from 'three';
import { FELT, KERNE } from './cloth-kernel.js';
import { cone, len, smin, surfaceNets, project } from './sdf.js';
import { BUKSER, HAETTEHUL, TOPPE, bukser, forneden, kant, overdel, skoed } from './snit.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  lerp = (a, b, t) => a + (b - a) * t,
  ss = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

/** Kroppens stilling, når tøjet "sys": oprejst med armene ud til siden og let spredte ben. */
export function canonical(sk) {
  const P = Array.from({ length: 14 }, () => ({ p: new Vector3(), q: new Quaternion() })),
    o = sk.off,
    Z = new Vector3(0, 0, 1),
    t = new Vector3();
  P[1].p.set(0, sk.toSpine1 + sk.abd / 2, 0);
  P[2].p.set(0, sk.toSpine1 + sk.abd + sk.chest / 2, 0);
  P[3].p.copy(P[2].p).add(o.chestNeck).sub(o.headBottom);
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1,
      a = 4 + i * 2,
      l = 8 + i * 3,
      sh = t.copy(P[2].p).add(o.shoulder[i]).clone();
    P[a].q.setFromAxisAngle(Z, s * 0.86);
    P[a].p.copy(o.upTop).applyQuaternion(P[a].q).negate().add(sh);
    const el = o.upBot.clone().applyQuaternion(P[a].q).add(P[a].p);
    P[a + 1].q.copy(P[a].q);
    P[a + 1].p.copy(o.foreTop).applyQuaternion(P[a].q).negate().add(el);
    P[l].q.setFromAxisAngle(Z, s * 0.15);
    P[l].p.copy(o.thTop).applyQuaternion(P[l].q).negate().add(o.hip[i]);
    const kn = o.thBot.clone().applyQuaternion(P[l].q).add(P[l].p);
    P[l + 1].q.copy(P[l].q);
    P[l + 1].p.copy(o.shTop).applyQuaternion(P[l].q).negate().add(kn);
    const an = o.shBot
      .clone()
      .applyQuaternion(P[l].q)
      .add(P[l + 1].p);
    P[l + 2].q.copy(P[l].q);
    P[l + 2].p.copy(o.bootAnkle).applyQuaternion(P[l].q).negate().add(an);
  }
  return P;
}

/** Kroppens kapsler, som stoffet ligger uden på: [del, a, b, radius] i delens egne koordinater. */
export function bodyCapsules(sk, board) {
  const f = sk.fat,
    C = [];
  const add = (part, a, b, r) => C.push({ part, a: new Vector3(...a), b: new Vector3(...b), r });
  add(0, [-0.06 * f, -0.02, 0.012], [0.06 * f, -0.02, 0.012], 0.104 * f);
  add(1, [-0.045 * f, 0, 0], [0.045 * f, 0, 0], 0.096 * f);
  add(2, [-0.065 * f, -0.05, 0], [0.065 * f, -0.05, 0], 0.104 * f);
  add(2, [-0.095 * f, 0.06, 0.004], [0.095 * f, 0.06, 0.004], 0.098 * f);
  for (let i = 0; i < 2; i++) {
    const a = 4 + i * 2,
      l = 8 + i * 3;
    add(a, [0, sk.upper / 2, 0], [0, -sk.upper / 2, 0], 0.054 * f);
    add(a + 1, [0, sk.fore / 2, 0], [0, sk.fore / 2 - sk.grip + 0.05, 0], 0.044 * f);
    add(l, [0, sk.thigh / 2 - 0.02, 0], [0, -sk.thigh / 2, 0], 0.08 * f);
    add(l + 1, [0, sk.shin / 2, 0], [0, -sk.shin / 2 + 0.16, 0], 0.062 * f);
    add(l + 1, [0, -sk.shin / 2 + 0.19, 0.004], [0, -sk.shin / 2 + 0.01, 0.004], board ? 0.07 : 0.077);
  }
  return C;
}

/** Mindste afstand mellem to kapslers midterlinjer (nok med fem punkter på hver). */
function segGap(A, a, B, b) {
  let m = 1e9;
  for (let i = 0; i <= 4; i++) {
    const u = i / 4,
      x = A[a] + (A[a + 3] - A[a]) * u,
      y = A[a + 1] + (A[a + 4] - A[a + 1]) * u,
      z = A[a + 2] + (A[a + 5] - A[a + 2]) * u;
    m = Math.min(m, Math.sqrt(axisDist2(x, y, z, B, b)));
  }
  return m;
}
function axisDist2(x, y, z, C, c) {
  const dx = C[c + 3] - C[c],
    dy = C[c + 4] - C[c + 1],
    dz = C[c + 5] - C[c + 2],
    px = x - C[c],
    py = y - C[c + 1],
    pz = z - C[c + 2];
  let u = (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz + 1e-9);
  u = u < 0 ? 0 : u > 1 ? 1 : u;
  return (px - dx * u) ** 2 + (py - dy * u) ** 2 + (pz - dz * u) ** 2;
}

const ELL = (x, z, a, b) => (len(x / a, z / b) - 1) * Math.min(a, b);

/** Snit. fit 0 = tætsiddende, 1 = meget løst. length = ekstra længde i meter. */
export function cut(kind, sk, o) {
  const P = canonical(sk),
    f = sk.fat,
    k = sk.k,
    fit = o.fit ?? 0.7,
    pt = (i, l) => {
      const v = l.clone().applyQuaternion(P[i].q).add(P[i].p);
      return [v.x, v.y, v.z];
    },
    off = sk.off;
  // de nye snit ligger i snit.js. Uden type er det jakken og bukserne, som de altid har været
  if (kind === 'jacket' && TOPPE[o.type]) return overdel(o.type, sk, o, P, pt);
  if (kind === 'pants' && BUKSER[o.type]) return bukser(o.type, sk, o, P, pt);
  if (kind === 'jacket') {
    const shY = P[2].p.y + off.shoulder[1].y,
      shW = sk.shoulderW,
      W = 0.15 * f + 0.034 + 0.05 * fit,
      D = 0.1 * f + 0.03 + 0.038 * fit,
      ru = 0.054 * f + 0.02 + 0.036 * fit,
      re = 0.047 * f + 0.02 + 0.036 * fit,
      rw = 0.042 + 0.012 + 0.016 * fit,
      hem = -0.11 * k - (o.length ?? 0.06),
      cinch = o.hem ?? 0.5, // elastik i kanten: 0 = hænger løst, 1 = samlet om hofterne
      tynd = Math.min(D, 0.1 * f + 0.034), // under hætten ligger ryggen tæt, så hætten hviler uden på stoffet
      H = HAETTEHUL,
      iHals = (x, z) => len(x / H.a, (z - H.z) / H.b),
      arms = [0, 1].map((i) => {
        const a = 4 + i * 2,
          s = pt(a, off.upTop),
          e = pt(a, off.upBot),
          w = pt(a + 1, new Vector3(0, sk.fore / 2 - sk.grip + 0.075, 0)),
          d = [w[0] - e[0], w[1] - e[1], w[2] - e[2]],
          l = len(...d);
        return {
          s,
          e,
          w,
          x: [w[0] + (d[0] / l) * 0.12, w[1] + (d[1] / l) * 0.12, w[2] + (d[2] / l) * 0.12],
          d: d.map((q) => q / l),
        };
      });
    const sleeve = (x, y, z, A) => smin(cone(x, y, z, A.s, A.e, ru, re), cone(x, y, z, A.e, A.x, re, rw), 0.05);
    const fn = (x, y, z) => {
      const t = clamp((y - hem) / (shY - hem), 0, 1),
        flare = 1 + 0.1 * fit * (1 - t) - 0.1 * ss(0.72, 1.05, t) - cinch * (0.07 + 0.1 * fit) * ss(0.17, 0.02, t);
      let d = ELL(x, z - 0.004, W * flare, (z > 0 ? lerp(D, tynd, ss(shY - 0.34, shY - 0.14, y)) : D) * flare);
      d = Math.max(d, y - shY - 0.012, hem - 0.05 - y);
      d = smin(
        d,
        cone(
          x,
          y,
          z,
          [-shW * 0.92, shY - 0.012, 0],
          [shW * 0.92, shY - 0.012, 0],
          0.07 * f + 0.018 * fit,
          0.07 * f + 0.018 * fit,
        ),
        0.09,
      );
      d = smin(d, sleeve(x, y, z, arms[0]), 0.05);
      d = smin(d, sleeve(x, y, z, arms[1]), 0.05);
      return smin(d, cone(x, y, z, [0, shY - 0.03, 0.012], [0, shY + 0.03, 0.01], 0.09, 0.062), 0.06);
    };
    const cutF = (x, y, z) => {
      if (y < hem) return true;
      if (y > shY - 0.06 && iHals(x, z) < 1) return true; // hætten eller kraven dækker hullet (snit.js)
      for (const A of arms)
        if (
          (x - A.w[0]) * A.d[0] + (y - A.w[1]) * A.d[1] + (z - A.w[2]) * A.d[2] > 0 &&
          len(x - A.w[0], y - A.w[1], z - A.w[2]) < 0.27
        )
          return true;
      return false;
    };
    const snap = (x, y, z) => {
      for (const A of arms) {
        const s = (x - A.w[0]) * A.d[0] + (y - A.w[1]) * A.d[1] + (z - A.w[2]) * A.d[2];
        if (Math.abs(s) < 0.05 && len(x - A.w[0], y - A.w[1], z - A.w[2]) < 0.17)
          return [x - A.d[0] * s, y - A.d[1] * s, z - A.d[2] * s];
      }
      if (Math.abs(y - hem) < 0.05) return [x, hem, z];
      const q = iHals(x, z) || 1,
        X = x / q,
        Z = H.z + (z - H.z) / q;
      let Y = y;
      for (let i = 0; i < 6; i++) Y -= clamp(fn(X, Y, Z), -0.01, 0.01);
      return [X, Y, Z];
    };
    const info = (x, y, z) => {
      const dl = sleeve(x, y, z, arms[0]),
        dr = sleeve(x, y, z, arms[1]),
        i = dl < dr ? 0 : 1,
        A = arms[i],
        s = Math.min(dl, dr),
        torso = Math.max(ELL(x, z, W, D), y - shY - 0.02),
        tot = sk.upper + sk.grip - 0.075,
        al = clamp(((x - A.s[0]) * A.d[0] + (y - A.s[1]) * A.d[1] + (z - A.s[2]) * A.d[2]) / tot, 0, 1),
        arm = ss(-0.03, 0.02, torso - s) * ss(0.02, 0.12, al),
        up = ss(shY - 0.1, shY + 0.035, y) * ss(0.2, 0.1, Math.abs(x)),
        low = clamp((shY - 0.16 - y) / (shY - 0.16 - hem), 0, 1),
        // halsen er syet til kraven, og ryggen ligger tæt under hætten
        hals = Math.max(
          ss(1.5, 1.12, iHals(x, z)) * ss(shY - 0.08, shY - 0.02, y),
          0.85 * ss(0.02, 0.07, z) * ss(0.19, 0.12, Math.abs(x)) * ss(shY - 0.3, shY - 0.2, y),
        );
      const body = lerp(
          0.026 + 0.05 * fit * ss(0, 0.6, low) + (0.05 + 0.07 * fit) * low * low * (1 - 0.72 * cinch),
          0.007,
          up,
        ),
        sl = lerp(0.02 + 0.045 * fit * Math.sin(Math.PI * clamp(al, 0, 1)) + 0.015, 0.005, ss(0.9, 0.99, al));
      return {
        zone: arm > 0.5 ? 1 + i : 0,
        along: arm > 0.5 ? al : 1 - low,
        d: lerp(lerp(body, sl, arm), 0.004, hals),
        arm,
        i,
      };
    };
    const ext = 0.24;
    return {
      fn,
      cutF,
      snap,
      info,
      P,
      min: [arms[0].x[0] - ext * 0.6, hem - 0.05, -0.32],
      max: [arms[1].x[0] + ext * 0.6, shY + 0.13, 0.32],
      bones: [0, 1, 2, 4, 5, 6, 7],
      slack: 1.02 + 0.045 * fit,
      gap: 0.012,
      skoed,
    };
  }
  // bukser
  const waist = sk.toSpine1 + 0.075,
    W = 0.13 * f + 0.02 + 0.03 * fit,
    D = 0.09 * f + 0.026 + 0.03 * fit,
    legs = [0, 1].map((i) => {
      const l = 8 + i * 3,
        a = pt(l, off.thTop),
        b = pt(l, off.thBot),
        e = pt(l + 1, off.shBot),
        d = [e[0] - b[0], e[1] - b[1], e[2] - b[2]],
        n = len(...d),
        u = d.map((q) => q / n),
        ex = forneden(o.length);
      return {
        a,
        b,
        e: [e[0] + u[0] * ex, e[1] + u[1] * ex, e[2] + u[2] * ex + 0.012],
        x: [e[0] + u[0] * (ex + 0.14), e[1] + u[1] * (ex + 0.14), e[2] + u[2] * (ex + 0.14) + 0.012],
        u,
      };
    }),
    // under en lang jakke ligger bukserne tættere, så de ikke stikker ud gennem den: smalle hofter og brede ben
    J = o.jakke ? kant(sk, o.jakke) : { w: 9, hem: 9 },
    rt = Math.min(0.08 * f + 0.02 + 0.042 * fit, J.w - sk.hipW - 0.022),
    rk = 0.064 * f + 0.022 + 0.052 * fit,
    rh = 0.082 + 0.012 + 0.052 * fit;
  const leg = (x, y, z, A) => smin(cone(x, y, z, A.a, A.b, rt, rk), cone(x, y, z, A.b, A.x, rk, rh * 1.03), 0.04);
  const fn = (x, y, z) => {
    let d = Math.max(ELL(x, z - 0.008, W, D), y - waist - 0.06, -0.16 - y);
    d = smin(d, leg(x, y, z, legs[0]), 0.035);
    return smin(d, leg(x, y, z, legs[1]), 0.035);
  };
  const cutF = (x, y, z) => {
    if (y > waist) return true;
    for (const A of legs)
      if (
        (x - A.e[0]) * A.u[0] + (y - A.e[1]) * A.u[1] + (z - A.e[2]) * A.u[2] > 0 &&
        len(x - A.e[0], z - A.e[2]) < 0.24
      )
        return true;
    return false;
  };
  const snap = (x, y, z) => {
    if (y > 0) return [x, waist, z];
    const A = legs[x < 0 ? 0 : 1],
      s = (x - A.e[0]) * A.u[0] + (y - A.e[1]) * A.u[1] + (z - A.e[2]) * A.u[2];
    return [x - A.u[0] * s, y - A.u[1] * s, z - A.u[2] * s];
  };
  const info = (x, y, z) => {
    const i = x < 0 ? 0 : 1,
      A = legs[i],
      tot = sk.thigh + sk.shin + forneden(o.length),
      al = clamp(((x - A.a[0]) * A.u[0] + (y - A.a[1]) * A.u[1] + (z - A.a[2]) * A.u[2]) / tot, 0, 1),
      hip = ss(-0.12, 0.02, y);
    return {
      zone: al > 0.12 ? 1 + i : 0,
      along: al > 0.12 ? al : 0,
      d:
        lerp(
          0.022 + 0.045 * fit * ss(0.05, 0.4, al) + 0.045 * fit * ss(0.55, 1, al),
          0.004,
          ss(waist - 0.09, waist - 0.015, y),
        ) *
        lerp(1, 0.6, hip) *
        lerp(1, 0.4, ss(J.hem - 0.08, J.hem + 0.06, y)),
      arm: 0,
      i,
    };
  };
  return {
    fn,
    cutF,
    snap,
    info,
    P,
    min: [legs[0].x[0] - 0.24, legs[0].x[1] - 0.05, -0.26],
    max: [legs[1].x[0] + 0.24, waist + 0.08, 0.28],
    bones: [0, 8, 9, 11, 12],
    slack: 1.02 + 0.05 * fit,
    gap: 0.004,
  };
}

const MODUL = new WebAssembly.Module(Uint8Array.from(atob(KERNE), (q) => q.charCodeAt(0))),
  HELTAL = new Set(['n', 'm', 'nt', 'nc', 'na', 'bukser']);
/** En regnekerne (cloth.c) med egen hukommelse. felter = {navn: [type, antal]}. Giver et vindue til hvert felt og de funktioner, der kan kaldes. */
function kerne(felter) {
  const sted = {},
    ud = {};
  let o = 1024 + FELT.length * 4;
  for (const [navn, [T, antal]] of Object.entries(felter)) {
    sted[navn] = o = (o + 15) & ~15;
    o += antal * T.BYTES_PER_ELEMENT;
  }
  const mem = new WebAssembly.Memory({ initial: Math.ceil(o / 65536) }),
    f = new WebAssembly.Instance(MODUL, {
      env: {
        __linear_memory: mem,
        __indirect_function_table: new WebAssembly.Table({ initial: 0, element: 'anyfunc' }),
      },
    }).exports,
    I = new Int32Array(mem.buffer, 1024, FELT.length),
    R = new Float32Array(mem.buffer, 1024, FELT.length);
  for (const [navn, [T, antal]] of Object.entries(felter)) ud[navn] = new T(mem.buffer, sted[navn], antal);
  FELT.forEach((navn, i) => (I[i] = sted[navn] ?? 0));
  ud.saet = (v) => {
    for (const q in v) (HELTAL.has(q) ? I : R)[NR[q]] = v[q];
  };
  ud.hud = () => f.hud(1024);
  ud.skridt = (sub) => f.skridt(1024, sub);
  ud.normaler = () => f.normaler(1024);
  return ud;
}
const NR = Object.fromEntries(FELT.map((q, i) => [q, i]));
/** Zone 4 og 5 er ærmerne på trøjen indenunder. For regnekernen er de bare venstre og højre arm. */
const lem = (zone) => (zone > 3 ? zone - 3 : zone);

/** Ét stykke stof: net, sømme mod kroppen og simulering (positionsbaseret, i kroppens eget faldende system). */
export class Garment {
  constructor(sk, kind, o = {}, board = false, h = 0.025) {
    const C = cut(kind, sk, o);
    this.kind = kind;
    this.sk = sk;
    // til det fine net (fin.js): hvor løst det er, hvor kanten sidder, og om den er samlet i en rib eller manchet
    this.slack = C.slack;
    this.type = o.type;
    this.tryk = [o.bryst, o.ryg].map((q) => !!q && q !== 'ingen');
    this.fit = o.fit ?? 0.7;
    this.hem = (-0.11 * sk.k - (o.length ?? 0.06)) / sk.k;
    this.manchet = kind === 'jacket' ? (TOPPE[o.type] ? TOPPE[o.type].rib > 0 : true) : !!BUKSER[o.type]?.elastik;
    // Et stykke tøj kan have flere lag (T-shirten har trøjens ærmer indenunder). De regnes som ét stykke stof, så et lag koster kun sine egne punkter.
    const keep = [],
      rest = [],
      lag = []; // hvilket lag hvert punkt hører til
    let n = 0;
    for (const D of C.lag ?? [C]) {
      const net = surfaceNets(D.fn, D.min, D.max, h * sk.k),
        p0 = net.pos,
        map = new Int32Array(p0.length / 3).fill(-1);
      project(D.fn, p0, 2, 0.002);
      for (let i = 0; i < net.quad.length; i += 4) {
        let x = 0,
          y = 0,
          z = 0;
        for (let j = 0; j < 4; j++) {
          const v = net.quad[i + j] * 3;
          x += p0[v] / 4;
          y += p0[v + 1] / 4;
          z += p0[v + 2] / 4;
        }
        if (D.cutF(x, y, z)) continue; // klip åbninger
        for (let j = 0; j < 4; j++) {
          const v = net.quad[i + j];
          if (map[v] < 0) {
            map[v] = n++;
            rest.push(p0[v * 3], p0[v * 3 + 1], p0[v * 3 + 2]);
            lag.push(D);
          }
          keep.push(map[v]);
        }
      }
    }
    const cnt = new Map();
    for (let i = 0; i < keep.length; i += 4)
      for (let j = 0; j < 4; j++) {
        const a = keep[i + j],
          b = keep[i + ((j + 1) & 3)],
          q = a < b ? a * 1e6 + b : b * 1e6 + a;
        cnt.set(q, (cnt.get(q) ?? 0) + 1);
      }
    const rim = new Set();
    for (const [q, c] of cnt) if (c === 1) rim.add(Math.floor(q / 1e6)).add(q % 1e6);
    for (const v of rim)
      [rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2]] = lag[v].snap(rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2]);
    this.n = n;
    this.rest = Float32Array.from(rest);
    this.quads = Uint32Array.from(keep);
    this.dm = new Float32Array(n);
    this.w = new Float32Array(n);
    const info = (this.info = new Float32Array(n * 2)),
      edgeN = new Uint8Array(n);
    // --- vægte mod knoglerne
    const segs = C.bones.map((b) => {
      const P = C.P[b],
        hl =
          b === 0
            ? 0.03
            : b === 1
              ? sk.abd / 2
              : b === 2
                ? sk.chest / 2
                : b === 4 || b === 6
                  ? sk.upper / 2
                  : b === 5 || b === 7
                    ? sk.fore / 2
                    : b === 8 || b === 11
                      ? sk.thigh / 2
                      : sk.shin / 2,
        a = new Vector3(0, hl, 0).applyQuaternion(P.q).add(P.p),
        c = new Vector3(0, -hl, 0).applyQuaternion(P.q).add(P.p);
      return { b, a: [a.x, a.y, a.z], c: [c.x, c.y, c.z], r: b === 0 ? 0.1 : b < 3 ? 0.1 : 0.05 };
    });
    this.bi = new Uint8Array(n * 4);
    this.bw = new Float32Array(n * 4);
    let W0 = new Float32Array(n * 14);
    for (let i = 0; i < n; i++) {
      const X = this.rest[i * 3],
        Y = this.rest[i * 3 + 1],
        Z = this.rest[i * 3 + 2],
        I = lag[i].info(X, Y, Z);
      info[i * 2] = I.zone;
      info[i * 2 + 1] = I.along;
      this.dm[i] = I.d * sk.k;
      let t = 0;
      for (const s of segs) {
        let g = 1;
        if (kind === 'jacket')
          g =
            s.b >= 4 ? (I.arm > 0.02 && (s.b < 6 ? 0 : 1) === I.i ? I.arm : 0) : (1 - I.arm) * (C.haeng?.(s.b, Z) ?? 1);
        else if (s.b === 1)
          g = ss(-0.02, 0.1, Y); // linningen bøjer med maven. Fulgte den kun bækkenet, stod den stift ud gennem ryggen af trøjen i et dybt greb
        else if (s.b) g = (s.b < 11 ? 0 : 1) === I.i ? 1 : 0;
        const d = Math.max(0.004, cone(X, Y, Z, s.a, s.c, 0, 0) - (s.b < 3 ? 0.05 : 0)),
          q = g * d ** -4;
        W0[i * 14 + s.b] = q;
        t += q;
      }
      for (let b = 0; b < 14; b++) W0[i * 14 + b] /= t || 1;
      if (C.skoed) {
        const [v, h] = C.skoed(X, Y, Z).map((q) => q * (1 - I.arm));
        for (let b = 0; b < 14; b++) W0[i * 14 + b] *= 1 - v - h;
        W0[i * 14 + 8] += v;
        W0[i * 14 + 11] += h;
      }
    }
    // --- tråde: langs kanter, på skrå og bøjning over to felter
    const seen = new Map(),
      E = [],
      add = (a, b, t) => {
        const k = a < b ? a * 1e6 + b : b * 1e6 + a;
        if (a === b || seen.has(k)) return;
        seen.set(k, 1);
        E.push([a, b, t]);
      },
      nb = Array.from({ length: n }, () => []);
    const ek = new Map();
    for (let i = 0; i < keep.length; i += 4)
      for (let j = 0; j < 4; j++) {
        const a = keep[i + j],
          b = keep[i + ((j + 1) & 3)],
          k = a < b ? a * 1e6 + b : b * 1e6 + a;
        ek.set(k, (ek.get(k) ?? 0) + 1);
        add(a, b, 0);
        if (!nb[a].includes(b)) nb[a].push(b);
        if (!nb[b].includes(a)) nb[b].push(a);
      }
    // Jævn overgang mellem knoglerne (skridt og armhuler), så nabopunkter aldrig rives fra hinanden.
    // Om skulderen er overgangen bredere: når armen svinger frem, skar bryst og ærme ellers ind i hinanden, og der stod en bule foran på skulderen
    const shY = sk.off.shoulder[1].y + sk.toSpine1 + sk.abd + sk.chest / 2,
      bred = Float32Array.from({ length: n }, (_, v) =>
        kind === 'jacket'
          ? ss(0.26, 0.15, len(Math.abs(this.rest[v * 3]) - sk.off.shoulder[1].x, this.rest[v * 3 + 1] - shY) / sk.k)
          : 0,
      );
    for (let it = 0; it < (kind === 'jacket' ? 50 : 10); it++) {
      const N = W0.slice();
      for (let v = 0; v < n; v++) {
        const l = nb[v],
          f = it < 10 ? 0.5 : 0.5 * bred[v];
        if (f)
          for (let b = 0; b < 14; b++) {
            let s = 0;
            for (const u of l) s += W0[u * 14 + b];
            N[v * 14 + b] = (1 - f) * W0[v * 14 + b] + (f * s) / (l.length || 1);
          }
      }
      W0 = N;
    }
    for (let v = 0; v < n; v++) {
      const l = Array.from({ length: 14 }, (_, b) => [W0[v * 14 + b], b])
          .sort((p, q) => q[0] - p[0])
          .slice(0, 4),
        t = l.reduce((q, e) => q + e[0], 0) || 1;
      l.forEach(([w, b], j) => {
        this.bi[v * 4 + j] = b;
        this.bw[v * 4 + j] = w / t;
      });
    }
    for (const [k, c] of ek)
      if (c === 1) {
        edgeN[Math.floor(k / 1e6)] = 1;
        edgeN[k % 1e6] = 1;
      }
    for (let i = 0; i < keep.length; i += 4) {
      add(keep[i], keep[i + 2], 1);
      add(keep[i + 1], keep[i + 3], 1);
    }
    for (let v = 0; v < n; v++)
      for (let i = 0; i < nb[v].length; i++)
        for (let j = i + 1; j < nb[v].length; j++) {
          const a = nb[v][i],
            b = nb[v][j],
            d = (q, r) => this.rest[q * 3 + r] - this.rest[v * 3 + r],
            c =
              (d(a, 0) * d(b, 0) + d(a, 1) * d(b, 1) + d(a, 2) * d(b, 2)) /
              (len(d(a, 0), d(a, 1), d(a, 2)) * len(d(b, 0), d(b, 1), d(b, 2)));
          if (c < -0.72) add(a, b, 2);
        }
    // tyngde: kanten (søm og elastik) vejer mere og hænger pænt. 0 sidder fast på kroppen.
    for (let i = 0; i < n; i++) this.w[i] = this.dm[i] < 0.0075 ? 0 : edgeN[i] ? 0.6 : 1;
    // 1 i syningen om ærmegabet og 0 et stykke derfra (fin.js). x, y = stedet, når tøjet sys, delt med kroppens størrelse
    this.armhule = (x, y) => ss(0.16, 0.09, len(Math.abs(x) - sk.off.shoulder[1].x / sk.k, y - (shY - 0.07) / sk.k));
    // Et stort tryk er en hinde af plast oven på stoffet, så dér bøjer det næsten ikke. Uden det lagde brystet sig i en fold hen over mærket
    const tryk = Float32Array.from({ length: n }, (_, v) => {
        const [x, y, z] = [0, 1, 2].map((q) => this.rest[v * 3 + q] / sk.k);
        return kind === 'jacket' && this.tryk[z < 0 ? 0 : 1]
          ? ss(0.19, 0.13, Math.abs(x)) * ss(0.06, 0.1, y) * ss(0.39, 0.34, y)
          : 0;
      }),
      haeng = kind === 'jacket' ? this.#haengende(C.P[2].p) : this.rest,
      krymp = (this.krymp = new Float32Array(n)),
      antal = new Uint8Array(n);
    // Bukserne er løse rundt om benet, men ikke på langs (snit.js): en tråd får sin del af det løse efter, hvilken vej den løber
    const paaLangs = (a, b, l) => {
      const r = this.rest,
        c = (r[a * 3 + 1] - r[b * 3 + 1]) / (l || 1);
      return (
        1 +
        c *
          c *
          (C.paaLangs((r[a * 3] + r[b * 3]) / 2, (r[a * 3 + 1] + r[b * 3 + 1]) / 2, (r[a * 3 + 2] + r[b * 3 + 2]) / 2) -
            1)
      );
    };
    // Blandet rækkefølge i faste portioner, så trækket ikke altid løber samme vej
    const stiff = o.stiff ?? 0.5,
      T = [];
    for (let step = 0; step < 7; step++)
      for (let i = step; i < E.length; i += 7) {
        const [a, b, t] = E[i],
          laengde = (r) => len(r[a * 3] - r[b * 3], r[a * 3 + 1] - r[b * 3 + 1], r[a * 3 + 2] - r[b * 3 + 2]),
          L0 = laengde(this.rest),
          L = Math.min(L0, laengde(haeng));
        if (t === 0)
          for (const v of [a, b]) {
            krymp[v] += L / L0;
            antal[v]++;
          }
        if (!(this.w[a] + this.w[b])) continue;
        const loose = Math.min(1, Math.min(this.dm[a], this.dm[b]) / 0.03);
        T.push([
          a,
          b,
          Math.max(0.3 * h * sk.k, L * (1 + (C.slack - 1) * loose * (C.paaLangs ? paaLangs(a, b, L0) : 1))),
          t === 0 ? 0.92 : t === 1 ? 0.3 : lerp(0.035 + 0.16 * stiff, 0.8, (tryk[a] + tryk[b]) / 2),
        ]);
      }
    for (let v = 0; v < n; v++) krymp[v] = antal[v] ? krymp[v] / antal[v] : 1;
    [this.ea, this.eb, this.el, this.ek] = [Uint32Array, Uint32Array, Float32Array, Float32Array].map((A, j) =>
      A.from(T, (e) => e[j]),
    );
    // --- kollisioner: de nærmeste kapsler pr. punkt
    this.caps = bodyCapsules(sk, board);
    // Skistøvlens skaft går højere op ad læggen end kroppens kapsel. Uden det her stikker den ud gennem buksebenet, når læggen ligger ned, og stoffet hviler på den.
    if (C.skaft && !board)
      for (const c of this.caps)
        if ((c.part === 9 || c.part === 12) && c.r > 0.07) ((c.a.y += C.skaft), (c.r += 0.007));
    const cw = this.caps.map((c) => {
      const P = C.P[c.part],
        a = c.a.clone().applyQuaternion(P.q).add(P.p),
        b = c.b.clone().applyQuaternion(P.q).add(P.p);
      return [a.toArray(), b.toArray()];
    });
    this.ci = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const X = this.rest[i * 3],
        Y = this.rest[i * 3 + 1],
        Z = this.rest[i * 3 + 2],
        own = lem(info[i * 2]);
      const l = cw
        .map(([a, b], j) => {
          let d = cone(X, Y, Z, a, b, 0, 0) - this.caps[j].r;
          const part = this.caps[j].part;
          if (kind === 'jacket') {
            if (part >= 8 && !(part === 8 || part === 11)) d += 9;
            if ((own === 1 && (part === 6 || part === 7)) || (own === 2 && (part === 4 || part === 5))) d += 9;
          } else if (part >= 4 && part <= 7) d += 9;
          return [d, j];
        })
        .sort((a, b) => a[0] - b[0]);
      for (let j = 0; j < 4; j++) this.ci[i * 4 + j] = l[j][1];
    }
    this.gap = C.gap;
    this.mave = C.mave ?? 0;
    this.zone = Uint8Array.from({ length: n }, (_, i) => lem(info[i * 2]));
    for (const c of this.caps) c.side = c.part >= 4 ? (c.part <= 5 || (c.part >= 8 && c.part <= 10) ? 1 : 2) : 0;
    this.armCaps = this.caps.flatMap((c, i) => (c.part >= 4 && c.part <= 7 ? [i] : [])); // arme og ben kan trykke på hinandens tøj
    this.legCaps = this.caps.flatMap((c, i) =>
      c.part === 8 || c.part === 9 || c.part === 11 || c.part === 12 ? [i] : [],
    );
    this.thighGap = C.laar ?? (kind === 'jacket' ? 0.03 : 0);
    // --- regnekernens hukommelse. Et punkt fylder fire tal dér (x, y, z, 0).
    const idx = new Uint32Array((keep.length / 4) * 6);
    for (let i = 0, k = 0; i < keep.length; i += 4) {
      idx[k++] = keep[i];
      idx[k++] = keep[i + 1];
      idx[k++] = keep[i + 2];
      idx[k++] = keep[i];
      idx[k++] = keep[i + 2];
      idx[k++] = keep[i + 3];
    }
    const F = Float32Array,
      U = Uint8Array,
      nc = this.caps.length,
      m = this.ea.length,
      K = (this.K = kerne({
        ...Object.fromEntries(['x', 'p', 's0', 's1', 'nr', 'rest', 'bw'].map((q) => [q, [F, n * 4]])),
        ...{
          w: [F, n],
          dm: [F, n],
          e: [F, m * 5],
          ci: [U, n * 4],
          zone: [U, n],
          bi: [U, n * 4],
          tri: [Uint16Array, idx.length],
          ud: [F, n * 3],
          un: [F, n * 3],
        },
        ...{
          side: [U, nc],
          cap0: [F, nc * 7],
          cap1: [F, nc * 7],
          B: [F, nc * 12],
          D: [F, nc * 12],
          R: [F, nc],
          inv: [F, nc * 3],
          arm: [Int32Array, this.armCaps.length * this.legCaps.length * 2],
        },
        ...{ an: [U, n], hc: [U, n * 3], hr: [F, n * 3], hd: [F, n * 12], M: [F, 14 * 16], fase: [F, 32] },
      }));
    for (const q of ['w', 'dm', 'ci', 'zone', 'bi', 'bw']) {
      K[q].set(this[q]);
      this[q] = K[q];
    }
    for (let i = 0; i < n; i++) K.rest.set(this.rest.subarray(i * 3, i * 3 + 3), i * 4);
    K.tri.set(idx);
    K.side.set(this.caps.map((q) => q.side));
    const ab = new Uint16Array(K.e.buffer, K.e.byteOffset, m * 10);
    for (let i = 0; i < m; i++) {
      const wa = this.w[this.ea[i]],
        wb = this.w[this.eb[i]];
      ab[i * 10] = this.ea[i];
      ab[i * 10 + 1] = this.eb[i];
      K.e.set([this.el[i], this.ek[i], wa / (wa + wb), wb / (wa + wb)], i * 5 + 1);
    }
    K.saet({ n, m, nt: idx.length / 3, nc, bukser: +(kind === 'pants') });
    [this.x, this.s0, this.s1, this.cap0, this.cap1, this.M] = [K.ud, K.s0, K.s1, K.cap0, K.cap1, K.M];
    // --- grafik
    const g = (this.geo = new BufferGeometry());
    this.aPos = new BufferAttribute(K.ud, 3);
    this.aPos.setUsage(DynamicDrawUsage);
    this.aNrm = new BufferAttribute(K.un, 3);
    this.aNrm.setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('normal', this.aNrm);
    const norm = new Float32Array(this.rest);
    for (let i = 0; i < norm.length; i++) norm[i] /= sk.k;
    g.setAttribute('rest', new BufferAttribute(norm, 3));
    g.setAttribute('info', new BufferAttribute(info, 2));
    g.setIndex(new BufferAttribute(idx, 1));
    g.boundingSphere = new Sphere(new Vector3(), 2 * sk.k); // punkterne regnes fra kroppens tyngdepunkt, så kuglen er altid den samme
    // omvendt hvilestilling pr. knogle
    this.inv = C.P.map((P) => ({ q: P.q.clone().conjugate(), p: P.p.clone() }));
    this.fresh = true;
  }

  /**
   * Punkterne, som de ligger, når armene hænger ned foran kroppen, som de gør næsten hele tiden. Tøjet er syet med armene ud til siden, og foran skulderen skubbes stoffet
   * så meget sammen, at det krøllede i en skarp kant. Derfor klippes trådene dér til den længde, de har i den her stilling. c = brystets plads, når tøjet sys.
   */
  #haengende(c) {
    const ud = this.rest.slice(),
      p = new Vector3(),
      s = new Vector3(),
      q = new Quaternion();
    for (let arm = 0; arm < 2; arm++) {
      s.copy(this.sk.off.shoulder[arm]).add(c);
      const side = Math.sign(s.x);
      q.setFromUnitVectors(new Vector3(0.757 * side, -0.652, 0), new Vector3(0.15 * side, -0.72, -0.67).normalize()); // målt, mens han kører
      for (let i = 0; i < this.n; i++) {
        let w = 0;
        for (let j = i * 4; j < i * 4 + 4; j++) if (this.bi[j] >> 1 === arm + 2) w += this.bw[j];
        if (!w) continue;
        p.fromArray(this.rest, i * 3)
          .sub(s)
          .applyQuaternion(q)
          .add(s);
        for (let k = 0; k < 3; k++) ud[i * 3 + k] += (p.getComponent(k) - this.rest[i * 3 + k]) * w;
      }
    }
    return ud;
  }

  /** Hver knogles drejning og flytning siden hvilestillingen, som fire søjler. S = [x,y,z,qx,qy,qz,qw] pr. del, c = tyngdepunkt. */
  #knogler(S, cx, cy, cz) {
    const M = this.M,
      q = _q,
      v = _v;
    for (let b = 0; b < 14; b++) {
      const e = b * 7,
        I = this.inv[b];
      q.set(S[e + 3], S[e + 4], S[e + 5], S[e + 6]).multiply(I.q);
      const { x, y, z, w } = q,
        m = b * 16;
      M[m] = 1 - 2 * (y * y + z * z);
      M[m + 1] = 2 * (x * y + z * w);
      M[m + 2] = 2 * (x * z - y * w);
      M[m + 4] = 2 * (x * y - z * w);
      M[m + 5] = 1 - 2 * (x * x + z * z);
      M[m + 6] = 2 * (y * z + x * w);
      M[m + 8] = 2 * (x * z + y * w);
      M[m + 9] = 2 * (y * z - x * w);
      M[m + 10] = 1 - 2 * (x * x + y * y);
      v.copy(I.p).applyQuaternion(q);
      M[m + 12] = S[e] - cx - v.x;
      M[m + 13] = S[e + 1] - cy - v.y;
      M[m + 14] = S[e + 2] - cz - v.z;
    }
  }
  #capsules(S, cx, cy, cz, out) {
    const q = _q,
      v = _v;
    this.caps.forEach((c, i) => {
      const e = c.part * 7;
      q.set(S[e + 3], S[e + 4], S[e + 5], S[e + 6]);
      v.copy(c.a).applyQuaternion(q);
      out[i * 7] = S[e] - cx + v.x;
      out[i * 7 + 1] = S[e + 1] - cy + v.y;
      out[i * 7 + 2] = S[e + 2] - cz + v.z;
      v.copy(c.b).applyQuaternion(q);
      out[i * 7 + 3] = S[e] - cx + v.x;
      out[i * 7 + 4] = S[e + 1] - cy + v.y;
      out[i * 7 + 5] = S[e + 2] - cz + v.z;
      out[i * 7 + 6] =
        c.r + this.gap + (c.part === 0 || c.part === 8 || c.part === 11 ? this.thighGap : c.part === 1 ? this.mave : 0);
    });
  }

  reset() {
    this.fresh = true;
  }

  /**
   * env: {S, com:[3], g:[3] tyngde set fra den faldende krop, air:[3] luftens fart forbi kroppen, t, gust}
   */
  step(dt, env, sub = 5) {
    const { K, s0, s1, cap0, cap1 } = this,
      [cx, cy, cz] = env.com;
    if (!this.fresh) {
      s0.set(s1);
      cap0.set(cap1);
    }
    this.#knogler(env.S, cx, cy, cz);
    this.#capsules(env.S, cx, cy, cz, cap1);
    K.hud();
    if (this.fresh) {
      s0.set(s1);
      cap0.set(cap1);
      K.x.set(s1);
      K.p.set(s1);
      K.normaler();
      this.fresh = false;
    }
    const h = Math.min(dt, 1 / 24) / sub,
      [gx, gy, gz] = env.g,
      [ax, ay, az] = env.air,
      sp = Math.hypot(ax, ay, az);
    // hvirvlernes takt i hele omgange
    for (let k = 1; k <= sub; k++) {
      const T = env.t + k * h;
      K.fase[k * 2 - 2] = ((T * (14 + sp * 2.1)) / (2 * Math.PI)) % 1;
      K.fase[k * 2 - 1] = ((1.7 - T * (9 + sp * 3.3)) / (2 * Math.PI)) % 1;
    }
    // en underarm tæt på et ben (greb): så skal buksestoffet vige for ærmet. [mit lem, det andet]
    let na = 0;
    for (const i of this.armCaps)
      for (const j of this.legCaps)
        if (segGap(cap1, i * 7, cap1, j * 7) < 0.24) K.arm.set(this.kind === 'pants' ? [j, i] : [i, j], 2 * na++);
    K.saet({ na, gx, gy, gz, ax, ay, az, h, damp: Math.exp(-2.2 * h), sp, gust: 0.32 + (env.gust ?? 0) });
    K.skridt(sub);
    K.normaler();
    this.aPos.needsUpdate = this.aNrm.needsUpdate = true;
  }
  dispose() {
    this.geo.dispose();
  }
}
const _q = new Quaternion(),
  _v = new Vector3();
