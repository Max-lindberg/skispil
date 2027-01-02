import { Quaternion, Vector3 } from 'three';
import { AX, AY, AZ, DEG, clamp } from './math.js';
import { PoseSolver, solveLimb } from './pose.js';
import { grabZ, outline, rise } from './ski-shape.js';

/**
 * Finder den kropsstilling, hvor en hånd kan nå et bestemt sted på skien, ud fra kroppens mål og ledgrænser.
 * Ingen gemte stillinger: et nyt greb, en anden krop eller en anden ski giver sin egen løsning.
 * Løses som mindste kvadraters metode (Levenberg-Marquardt) over 11 tal.
 */
//            navn    udgang skala  min    max   (vinkler i grader, positive mod den hånd, der griber)
const PAR = [
  ['ext', 0.42, 0.11, 0.29, 0.93], // benlængde
  ['cx', 0, 0.09, -0.3, 0.3], // tyngdepunkt i forhold til fødderne
  ['cz', 0, 0.12, -0.5, 0.5],
  ['pp', 34, 30, -105, 100], // bækken: frem, side, vrid
  ['pr', 0, 15, -48, 48],
  ['py', 0, 20, -45, 45],
  ['sp', 30, 20, -28, 78], // ryg: frem, side, vrid
  ['ss', 0, 16, -46, 46],
  ['st', 0, 22, -66, 66],
  ['lift', 0, 0.06, -0.01, 0.2], // den grebne ski løftes mod hånden
  ['tilt', 0, 13, -32, 32], // og vippes
  ['hx', 0.56, 0.22, -0.2, 0.66], // den frie hånd i brystets ramme: udad, op, bagud
  ['hy', 0.27, 0.24, -0.5, 0.66],
  ['hz', 0.02, 0.24, -0.55, 0.55],
];
/** Så langt frem kan støvlens skaft lægges i et greb. Skal der mere til, rejser kroppen sig (pose.js), og så når hånden ikke ned. */
export const SKAFT = 0.64;
const N = PAR.length,
  _q = new Quaternion(),
  _q2 = new Quaternion(),
  _v = new Vector3(),
  _w = new Vector3(),
  _g = new Vector3(),
  _g0 = new Vector3(),
  _g1 = new Vector3(),
  // hvor meget hvert ønske vejer: balance om aksen, støt akse, samlet eller strakt, og at hånden når frem
  KB = 6,
  KS = 12,
  KI = 8,
  KR = 60;

/**
 * De akser, en krop kan rotere om i luften. 0 = næsten ingen rotation. x = på tværs af rytteren, y = langs kroppen, z = ud af brystet.
 * Den sidste, CORK, er ingen akse. I en cork ligger impulsmomentet skævt i forhold til kroppen, så kropslinjen kredser om det, mens han drejer om sig selv.
 * Farten afhænger da af inertien på tværs af kroppen, og stillingen er den samme, uanset hvor langt han er drejet.
 */
const h2 = Math.SQRT1_2;
export const AKSER = [null, [1, 0, 0], [0, 1, 0], [0, 0, 1], [h2, 0, h2], [h2, 0, -h2], [0, 0, 0]].map(
    (a) => a && new Vector3(...a),
  ),
  CORK = AKSER.length - 1;

/** Hele kroppens inerti om tyngdepunktet i en stilling: hver del regnes som en stang, og skiene følger fødderne. I = [xx, yy, zz, xy, xz, yz]. */
const LEN = (sk) => [
  0.17,
  0.18,
  0.27,
  0.22,
  sk.upper,
  sk.fore + 0.06,
  sk.upper,
  sk.fore + 0.06,
  sk.thigh,
  sk.shin,
  0.2,
  sk.thigh,
  sk.shin,
  0.2,
];
export function inerti(rider, S, p, I) {
  const m = S.sk.mass,
    l = (rider.delLen ??= LEN(S.sk)),
    board = rider.gear === 'board',
    ms = rider.shape.mass,
    ls = rider.shape.length,
    D = [];
  for (let i = 0; i < 14; i++) D.push([m[i], S.pos[i], _a.set(0, 1, 0).applyQuaternion(S.rot[i]).toArray(), l[i]]);
  if (board) D.push([ms * 1.1, p.foot[0].p.clone().add(p.foot[1].p).multiplyScalar(0.5), [1, 0, 0], ls]);
  else for (const f of p.foot) D.push([ms * 1.05, f.p, _a.set(0, 0, 1).applyQuaternion(f.q).toArray(), ls]);
  let M = 0,
    cx = 0,
    cy = 0,
    cz = 0;
  for (const [k, q] of D) {
    M += k;
    cx += k * q.x;
    cy += k * q.y;
    cz += k * q.z;
  }
  cx /= M;
  cy /= M;
  cz /= M;
  I.fill(0);
  for (const [k, q, a, len] of D) {
    const x = q.x - cx,
      y = q.y - cy,
      z = q.z - cz,
      s = (k * (len * len + 0.05)) / 12;
    I[0] += k * (y * y + z * z) + s * (1 - a[0] * a[0] + 0.1);
    I[1] += k * (x * x + z * z) + s * (1 - a[1] * a[1] + 0.1);
    I[2] += k * (x * x + y * y) + s * (1 - a[2] * a[2] + 0.1);
    I[3] -= k * x * y + s * a[0] * a[1];
    I[4] -= k * x * z + s * a[0] * a[2];
    I[5] -= k * y * z + s * a[1] * a[2];
  }
  return I;
}
const _I = new Float64Array(6),
  _a = new Vector3();
/** Hvor langt er kroppen fra at være i balance om aksen u? [skævhed x, y, z, hvor meget en anden akse er tungere]. Alt i forhold til inertien om u. */
export function skaev(rider, S, p, u, out) {
  const I = inerti(rider, S, p, _I),
    x = I[0] * u.x + I[3] * u.y + I[4] * u.z,
    y = I[3] * u.x + I[1] * u.y + I[5] * u.z,
    z = I[4] * u.x + I[5] * u.y + I[2] * u.z,
    k = x * u.x + y * u.y + z * u.z,
    tr = I[0] + I[1] + I[2];
  out[0] = (x - k * u.x) / k;
  out[1] = (y - k * u.y) / k;
  out[2] = (z - k * u.z) / k;
  // de to andre hovedakser: summen er resten af sporet, og forskellen findes af kvadraterne i planet på tværs af u
  const sum = tr - k,
    n = I[0] * I[0] + I[1] * I[1] + I[2] * I[2] + 2 * (I[3] * I[3] + I[4] * I[4] + I[5] * I[5]),
    sq = n - 2 * (x * x + y * y + z * z) + k * k; // sum af kvadrater i planet
  // En krop roterer støt om sin tungeste og sin letteste akse, men vælter ud af den midterste. Straf derfor kun det at ligge midt imellem.
  const df = Math.sqrt(Math.max(0, 2 * sq - sum * sum));
  out[3] = Math.max(0, Math.min((sum + df) / 2 / k - 0.97, 1.03 - (sum - df) / 2 / k));
  out.I = k;
  return out;
}

/** Cork: [hvor skævt den lette akse ligger på linjen fra skiene til brystet x, y, z, forskellen på de to tværakser]. I er inertien på tværs. */
export function paaTvaers(rider, S, p, out) {
  const I = inerti(rider, S, p, _I),
    tr = I[0] + I[1] + I[2];
  // Den letteste akse: gang gentagne gange med (tr·1 − I), så vokser den hurtigst
  _w.copy(S.pos[2]).sub(_a.copy(p.foot[0].p).add(p.foot[1].p).multiplyScalar(0.5)).normalize();
  _w.y += 0.6;
  _w.normalize();
  let { x, y, z } = _w;
  for (let q = 0; q < 24; q++) {
    const a = tr * x - (I[0] * x + I[3] * y + I[4] * z),
      b = tr * y - (I[3] * x + I[1] * y + I[5] * z),
      c = tr * z - (I[4] * x + I[5] * y + I[2] * z),
      l = 1 / Math.hypot(a, b, c);
    x = a * l;
    y = b * l;
    z = c * l;
  }
  const ax = I[0] * x + I[3] * y + I[4] * z,
    ay = I[3] * x + I[1] * y + I[5] * z,
    az = I[4] * x + I[5] * y + I[2] * z,
    let_ = ax * x + ay * y + az * z,
    sum = tr - let_,
    sq = I[0] * I[0] + I[1] * I[1] + I[2] * I[2] + 2 * (I[3] * I[3] + I[4] * I[4] + I[5] * I[5]) - let_ * let_;
  out[0] = y * _w.z - z * _w.y;
  out[1] = z * _w.x - x * _w.z;
  out[2] = x * _w.y - y * _w.x;
  out.I = sum / 2;
  out[3] = (0.35 * Math.sqrt(Math.max(1e-6, 2 * sq - sum * sum))) / sum;
  return out;
}

const maal = (rider, S, p, u, out) => (u.lengthSq() ? skaev(rider, S, p, u, out) : paaTvaers(rider, S, p, out));

/** Skriver stillingen x ind i et p-objekt til PoseSolver. */
export function writeGrab(rider, x, hand, si, p, G) {
  const sg = hand ? 1 : -1,
    board = rider.gear === 'board',
    fl = rider.footLocal;
  p.ext = x[0];
  p.comX = x[1] * sg;
  p.comZ = x[2];
  p.hipX = undefined;
  p.pelvis
    .setFromAxisAngle(AX, -x[3] * DEG)
    .premultiply(_q.setFromAxisAngle(AZ, -sg * x[4] * DEG))
    .multiply(_q.setFromAxisAngle(AY, sg * x[5] * DEG));
  p.spine
    .setFromAxisAngle(AX, -x[6] * DEG)
    .premultiply(_q.setFromAxisAngle(AZ, -sg * x[7] * DEG))
    .multiply(_q.setFromAxisAngle(AY, sg * x[8] * DEG));
  const spread = G.spread ?? 0,
    defExt = G.legs ?? 0.62 - 0.26 * (G.tuck ?? 0.9),
    legMax = rider.sk.thigh + rider.sk.shin,
    perSki = G.extL != null || G.extR != null || G.raiseL != null || G.raiseR != null,
    skiExt = [G.extL ?? defExt, G.extR ?? defExt],
    skiRaise = [G.raiseL ?? 0, G.raiseR ?? 0];
  for (let i = 0; i < 2; i++) {
    const f = p.foot[i],
      s = i ? 1 : -1;
    f.p.set(fl[i].x, 0, 0);
    f.q.setFromAxisAngle(AY, fl[i].yaw);
    if (board) continue;
    if (spread > 0) {
      f.p.x += s * spread * 0.2;
      f.q.multiply(_q.setFromAxisAngle(AY, -s * spread * 0.2));
    } else if (spread < 0) {
      // krydsede ski: den ene over den anden
      f.p.x += s * spread * 0.12;
      f.p.z += (i === si ? -1 : 1) * -spread * 0.1;
      f.q.multiply(_q.setFromAxisAngle(AY, s * -spread * 0.32));
    }
    if (perSki) {
      const avg = (skiExt[0] + skiExt[1]) / 2;
      f.p.y += skiRaise[i] + (avg - skiExt[i]) * legMax;
    }
    if (i === si || G.par) {
      f.p.y += x[9];
      f.q.multiply(_q.setFromAxisAngle(AX, x[10] * DEG));
    }
  }
  if (!board && (G.extL != null || G.extR != null)) p.ext = (skiExt[0] + skiExt[1]) / 2;
  if (board && (G.extF != null || G.extB != null)) {
    const gf = !!rider.stance?.goofy,
      ext = [0, 1].map((i) => ((i === 0) !== gf ? (G.extF ?? defExt) : (G.extB ?? defExt))),
      d0 = (0.34 + 0.62 * ext[0]) * legMax,
      d1 = (0.34 + 0.62 * ext[1]) * legMax,
      x0 = fl[0].x,
      x1 = fl[1].x;
    p.ext = (ext[0] + ext[1]) / 2;
    // Hoften lægges, så hvert knæ får sin egen afstand til anklen. Fødderne bliver på brættet.
    p.hipX = clamp(
      (d0 * d0 - d1 * d1 + x1 * x1 - x0 * x0) / (2 * (x1 - x0)),
      Math.min(x0, x1) + 0.05,
      Math.max(x0, x1) - 0.05,
    );
  }
  return p;
}

/** Punktet på skien i fodrammen for en given stilling. */
export function grabPoint(rider, p, si, along, side, out) {
  const L = rider.shape.length,
    z = grabZ(L, along),
    board = rider.gear === 'board';
  out.set(side * outline(rider.shape, z), 0.016 + rise(L, board, z), z);
  if (board) {
    out.z -= rider.stance.setback ?? 0;
    return out.applyQuaternion(_q.setFromAxisAngle(AY, rider.boardYaw));
  }
  return out.applyQuaternion(p.foot[si].q).add(p.foot[si].p);
}

export function solveGrab(rider, G, hand, si, side, akse = null, Im = 0, start = null, ki = KI) {
  const sk = rider.sk,
    S = new PoseSolver(sk),
    board = rider.gear === 'board',
    arm = (sk.upper + sk.grip) * 0.9,
    arch = G.arch ?? 0,
    p = {
      pelvis: new Quaternion(),
      spine: new Quaternion(),
      head: new Quaternion(),
      hand: [new Vector3(-0.3, -0.3, -0.2), new Vector3(0.3, -0.3, -0.2)],
      pole: [new Vector3(-0.5, -0.3, 0.8), new Vector3(0.5, -0.3, 0.8)],
      foot: [
        { p: new Vector3(), q: new Quaternion() },
        { p: new Vector3(), q: new Quaternion() },
      ],
      maxFlex: 9,
    },
    pref = PAR.map((a) => a[1]);
  pref[0] =
    G.extL != null || G.extR != null
      ? ((G.extL ?? G.legs ?? 0.62 - 0.26 * (G.tuck ?? 0.9)) + (G.extR ?? G.legs ?? 0.62 - 0.26 * (G.tuck ?? 0.9))) / 2
      : G.extF != null || G.extB != null
        ? ((G.extF ?? G.legs ?? 0.62 - 0.26 * (G.tuck ?? 0.9)) + (G.extB ?? G.legs ?? 0.62 - 0.26 * (G.tuck ?? 0.9))) /
          2
        : (G.legs ?? 0.62 - 0.26 * (G.tuck ?? 0.9));
  pref[3] = arch ? 30 - 95 * arch : 34 + (G.pitch ?? 0) * 0.6;
  pref[6] = arch ? 24 - 42 * arch : 30;
  pref[10] = board ? 0 : (G.pitch ?? 0) * 0.5;
  pref[11] = G.freeX ?? 0.56;
  pref[12] = G.freeY ?? 0.27;
  pref[13] = G.freeZ ?? 0.02;
  // Tweak: det, spilleren beder om, vejer tungere end resten
  const tx = G.tx ?? 0,
    ty = G.ty ?? 0,
    vgt = new Float64Array(N).fill(1);
  if (G.legs != null || G.extL != null || G.extR != null || G.extF != null || G.extB != null) vgt[0] = 2.8;
  if (G.freeX != null) vgt[11] = 3.2;
  if (G.freeY != null) vgt[12] = 3.2;
  if (G.freeZ != null) vgt[13] = 3.2;
  if (tx) {
    const s = hand ? 1 : -1;
    pref[5] -= 28 * tx * s;
    pref[8] += 48 * tx * s;
    vgt[5] = vgt[8] = 2.6;
  }
  if (ty) {
    pref[0] += 0.1;
    vgt[0] = 1.6;
    if (board) {
      const n = (rider.boardYaw > 0 ? -1 : 1) * (hand ? 1 : -1); // brættets næse i grebets retning
      pref[1] -= 0.15 * ty * n;
      pref[4] -= 20 * ty * n;
      vgt[1] = vgt[4] = 2.6;
    } else {
      pref[10] += 24 * ty;
      pref[3] += 12 * ty;
      vgt[10] = vgt[3] = 2.4;
    }
  }
  const nR = 1 + N + 12 + 6,
    bal = [0, 0, 0, 0],
    fri = 1 - hand,
    res = new Float64Array(nR),
    evalR = (x, out) => {
      writeGrab(rider, x, hand, si, p, G);
      p.hand[fri].set((fri ? 1 : -1) * x[11], x[12], x[13]);
      S.P.set(p.comX, 0.5, p.comZ); // samme udgangspunkt hver gang, ellers bliver hældningerne støj
      S.rise = 0;
      S.solve(p, 7);
      _v.copy(sk.off.shoulder[hand]).applyQuaternion(S.rot[2]).add(S.pos[2]);
      grabPoint(rider, p, si, G.along, side, _g);
      _g0.copy(_g);
      const D = _v.distanceTo(_g);
      let D2 = 0,
        k = 0;
      if (G.par) {
        // begge hænder: den anden griber sin egen ski på samme måde
        _v.copy(sk.off.shoulder[fri]).applyQuaternion(S.rot[2]).add(S.pos[2]);
        D2 = _v.distanceTo(grabPoint(rider, p, 1 - si, G.along, -side, _g1));
      }
      out[k++] = KR * Math.max(0, D - arm);
      for (let i = 0; i < N; i++) out[k++] = ((x[i] - pref[i]) / PAR[i][2] / 2.4) * vgt[i];
      for (let i = 0; i < 2; i++) {
        const l = 8 + i * 3;
        // ankel: skaftet kan kun hælde så meget
        _q.copy(S.rot[l + 2])
          .conjugate()
          .multiply(S.rot[l + 1]);
        _w.set(0, 1, 0).applyQuaternion(_q);
        const af = Math.atan2(-_w.z, _w.y) / DEG,
          al = Math.atan2(_w.x, _w.y) / DEG;
        out[k++] =
          0.12 * (Math.max(0, af - (board ? 36 : 29)) - Math.max(0, (board ? -16 : -5) - af)) +
          0.6 * Math.max(0, af - SKAFT / DEG + 2);
        out[k++] = 0.12 * (Math.max(0, al - (board ? 22 : 8)) - Math.max(0, -(board ? 22 : 8) - al));
        // hofte
        _q2.copy(S.rot[0]).conjugate().multiply(S.rot[l]);
        _w.set(0, -1, 0).applyQuaternion(_q2);
        const hf = Math.atan2(-_w.z, -_w.y) / DEG,
          ha = Math.asin(clamp(_w.x, -1, 1)) / DEG;
        out[k++] = 0.1 * (Math.max(0, hf - 122) - Math.max(0, -22 - hf));
        out[k++] = 0.1 * (Math.max(0, ha - 42) - Math.max(0, -42 - ha));
        // knæ: afstand mellem hofte og ankel skal kunne lade sig gøre
        _w.copy(sk.off.hip[i]).applyQuaternion(S.rot[0]).add(S.pos[0]);
        _g.copy(sk.off.bootAnkle)
          .applyQuaternion(S.rot[l + 2])
          .add(S.pos[l + 2]);
        const d = _w.distanceTo(_g),
          m = sk.thigh + sk.shin;
        out[k++] = 30 * (Math.max(0, d - 0.97 * m) - Math.max(0, 0.29 * m - d));
        out[k++] = i ? 0 : KR * Math.max(0, D2 - arm);
      }
      // armen kan kun række så langt
      out[k++] = 20 * Math.max(0, p.hand[fri].distanceTo(sk.off.shoulder[fri]) - (sk.upper + sk.grip) * 0.98);
      if (akse) {
        // grebets hånd ligger på skien
        S.rot[4 + hand * 2] && p.hand[hand].copy(_g0).sub(S.pos[2]).applyQuaternion(_q.copy(S.rot[2]).conjugate());
        if (G.par) p.hand[fri].copy(_g1).sub(S.pos[2]).applyQuaternion(_q);
        maal(rider, S, p, akse, bal);
        for (let i = 0; i < 3; i++) out[k++] = KB * bal[i];
        out[k++] = KS * bal[3];
        out[k++] = Im ? ki * Math.log(bal.I / Im) : 0; // så samlet eller strakt skal grebet være
      } else for (let i = 0; i < 5; i++) out[k++] = 0;
      return Math.max(D, D2);
    };
  let x = start ? start.slice() : pref.slice(),
    lam = 0.05;
  const cost = (r) => {
      let s = 0;
      for (let i = 0; i < nR; i++) s += r[i] * r[i];
      return s;
    },
    r2 = new Float64Array(nR),
    Jm = Array.from({ length: N }, () => new Float64Array(nR));
  let D = evalR(x, res),
    c = cost(res);
  for (let it = 0; it < 26; it++) {
    for (let j = 0; j < N; j++) {
      const h = PAR[j][2] * 0.02,
        y = x.slice();
      y[j] += h;
      evalR(y, r2);
      for (let i = 0; i < nR; i++) Jm[j][i] = (r2[i] - res[i]) / h;
    }
    let ok = false;
    for (let t = 0; t < 8 && !ok; t++) {
      const A = Array.from({ length: N }, () => new Float64Array(N + 1));
      for (let a = 0; a < N; a++) {
        for (let b = 0; b < N; b++) for (let i = 0; i < nR; i++) A[a][b] += Jm[a][i] * Jm[b][i];
        A[a][a] += lam * (A[a][a] + 1e-6);
        for (let i = 0; i < nR; i++) A[a][N] -= Jm[a][i] * res[i];
      }
      const dx = gauss(A),
        y = x.map((v, i) => clamp(v + dx[i], PAR[i][3], PAR[i][4])),
        D2 = evalR(y, r2),
        c2 = cost(r2);
      if (c2 < c) {
        ok = true;
        const gain = c - c2;
        x = y;
        c = c2;
        D = D2;
        res.set(r2);
        lam = Math.max(1e-4, lam * 0.3);
        if (gain < 1e-5) it = 99;
      } else lam *= 5;
    }
    if (!ok) break;
  }
  evalR(x, res);
  const out = writeGrab(rider, x, hand, si, p, G);
  out.x = x;
  out.cost = c; // hvor godt stillingen opfylder alle ønsker på én gang
  out.free = new Vector3((fri ? 1 : -1) * x[11], x[12], x[13]);
  out.I = akse ? maal(rider, S, p, akse, bal).I / rider.inertiK : 0;
  out.bal = akse ? bal.slice() : null;
  out.Iu = bal.I;
  out.gap = Math.max(0, D - (sk.upper + sk.grip)); // hvor meget armen mangler. 0 = grebet kan nås
  out.slack = sk.upper + sk.grip - D;
  // Albuen: prøv alle retninger rundt om armen, og tag den, skulderleddet har mest plads til.
  const sg = hand ? 1 : -1,
    sh = sk.off.shoulder[hand],
    t = grabPoint(rider, out, si, G.along, side, new Vector3())
      .sub(S.pos[2])
      .applyQuaternion(S.rot[2].clone().conjugate()),
    d = t.clone().sub(sh).normalize(),
    u = new Vector3(0, 0, 1).addScaledVector(d, -d.z).normalize(),
    v = new Vector3().crossVectors(d, u),
    Q0 = new Quaternion()
      .setFromAxisAngle(AX, 30 * DEG)
      .premultiply(new Quaternion().setFromAxisAngle(AZ, 40 * sg * DEG))
      .conjugate(),
    pole = new Vector3();
  let best = Infinity;
  for (let k = 0; k < 36; k++) {
    const a = (k / 36) * Math.PI * 2;
    pole.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
    solveLimb(sh, t, sk.upper, sk.grip, pole, 1, _q);
    _q.premultiply(Q0);
    let tw = 2 * Math.atan2(_q.y, _q.w);
    if (tw > Math.PI) tw -= 2 * Math.PI;
    if (tw < -Math.PI) tw += 2 * Math.PI;
    const sw = 2 * Math.acos(Math.min(1, Math.hypot(_q.y, _q.w))),
      cst =
        Math.max(0, Math.abs(tw) - 1.15) ** 2 * 6 +
        Math.max(0, sw - 1.6) ** 2 * 6 +
        tw * tw * 0.05 -
        pole.x * sg * 0.12;
    if (cst < best) {
      best = cst;
      out.pole[hand].copy(pole);
    }
  }
  out.shoulder = best;
  return out;
}

function gauss(A) {
  const n = A.length;
  for (let i = 0; i < n; i++) {
    let m = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r;
    [A[i], A[m]] = [A[m], A[i]];
    const d = A[i][i] || 1e-12;
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / d;
      if (f) for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c];
    }
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = A[i][n];
    for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c];
    x[i] = s / (A[i][i] || 1e-12);
  }
  return x;
}

/** Samlet, midt imellem, strakt og helt strakt: kroppens inerti i et greb for hver af akserne i AKSER. Et spin om kroppens længde er meget lettere end et flip. */
const FLIP = [6, 8, 10, 12],
  SPIN = [3, 4, 5.5],
  TRIN = [null, FLIP, SPIN, FLIP, FLIP, FLIP, FLIP],
  // Venstre hånd om en akse er spejlbilledet af højre hånd om den spejlede akse
  SPEJL = [0, 1, 2, 3, 5, 4, 6],
  NAAR = 0.012; // så meget må armen mangle, m

const led = (v = {}) =>
  new Quaternion()
    .setFromAxisAngle(AX, (v.lean ?? v.nod ?? v.bend ?? 0) * DEG)
    .multiply(_q.setFromAxisAngle(AY, (v.twist ?? v.turn ?? 0) * DEG))
    .multiply(_q.setFromAxisAngle(AZ, (v.side ?? v.tilt ?? 0) * DEG));
const kopiGreb = (P) => ({
  ...P,
  pelvis: P.pelvis.clone(),
  spine: P.spine.clone(),
  abdomen: P.abdomen?.clone(),
  chest: P.chest?.clone(),
  head: (P.head ?? _q0).clone(),
  free: P.free?.clone(),
  pole: P.pole?.map((q) => q.clone()),
  kneePole: P.kneePole?.map((q) => q?.clone() ?? null),
  foot: P.foot?.map((f) => ({ p: f.p.clone(), q: f.q.clone() })),
  x: P.x?.slice(),
});
const knaeExt = (base, deg) => clamp(base - (deg ?? 0) * 0.0052, 0.29, 0.93);
const ankler = (K) =>
  Math.max(
    Math.abs(K?.left?.ankle ?? 0),
    Math.abs(K?.right?.ankle ?? 0),
    Math.abs(K?.left?.edge ?? 0),
    Math.abs(K?.right?.edge ?? 0),
    Math.abs(K?.left?.turn ?? 0),
    Math.abs(K?.right?.turn ?? 0),
  );
/** Lægger brugerens kropsretninger oven på den løste grebsstilling. Hånden bliver på skien bagefter. */
export function medKrop(P, G, rider) {
  const K = G?.krop;
  if (!K) return P;
  const board = rider.gear === 'board',
    o = kopiGreb(P),
    pv = K.pelvis ?? {},
    L = K.left ?? {},
    R = K.right ?? {},
    legMax = rider.sk.thigh + rider.sk.shin,
    base = (o.ext ?? 0.5) + (pv.height ?? 0),
    ext = [knaeExt(base, L.knee), knaeExt(base, R.knee)];
  if (pv.lean || pv.side || pv.twist) o.pelvis.multiply(led(pv));
  o.comX = (o.comX ?? 0) + (pv.shiftX ?? 0);
  o.comZ = (o.comZ ?? 0) + (pv.shiftZ ?? 0);
  o.ext = board && !L.knee && !R.knee ? clamp(base, 0.29, 0.93) : (ext[0] + ext[1]) / 2;
  if (board && (L.knee || R.knee)) {
    const fl = rider.footLocal,
      d0 = (0.34 + 0.62 * ext[0]) * legMax,
      d1 = (0.34 + 0.62 * ext[1]) * legMax,
      x0 = fl[0].x,
      x1 = fl[1].x;
    o.hipX = clamp(
      (d0 * d0 - d1 * d1 + x1 * x1 - x0 * x0) / (2 * (x1 - x0 || 1e-6)),
      Math.min(x0, x1) + 0.05,
      Math.max(x0, x1) - 0.05,
    );
  }
  if (K.belly) o.abdomen = led(K.belly);
  if (K.chest) o.chest = led(K.chest);
  if (K.head) o.head = led(K.head);
  if (!board && ankler(K)) o.maxFlex = SKAFT + ankler(K) * DEG;
  if (board) {
    // Begge såler er skruet fast. Flyt skinnebenene over dem ved at
    // bøje knæene og lægge vægten frem eller tilbage over brættet.
    const flex = ((L.ankle ?? 0) + (R.ankle ?? 0)) * DEG * 0.5;
    o.comZ -= Math.sin(flex) * rider.sk.shin;
    o.ext = clamp(o.ext - flex * 0.2, 0.29, 0.93);
    o.maxFlex = SKAFT + Math.max(0, flex);
  }
  if (o.free && K.free) o.free.set(K.free.x ?? o.free.x, K.free.y ?? o.free.y, K.free.z ?? o.free.z);
  o.kneePole = [0, 1].map((i) => {
    const D = i ? R : L;
    if (!D.out && !D.swing && !(board && (D.ankle || D.edge))) return o.kneePole?.[i] ?? null;
    const sg = i ? 1 : -1;
    const pole = new Vector3(
      sg * Math.sin((D.out ?? 0) * 1.45 * DEG),
      Math.sin((D.swing ?? 0) * DEG) * 0.4,
      -Math.cos((D.swing ?? 0) * 1.25 * DEG),
    ).normalize();
    if (board) {
      pole.applyAxisAngle(AX, (D.ankle ?? 0) * DEG).applyAxisAngle(AY, (D.edge ?? 0) * DEG);
      pole.applyQuaternion(o.foot[i].q);
    }
    return pole;
  });
  if (!o.kneePole[0] && !o.kneePole[1]) o.kneePole = P.kneePole;
  for (const [i, D] of [
    [0, L],
    [1, R],
  ]) {
    const f = o.foot?.[i];
    if (!f) continue;
    if (!board) {
      f.p.x += D.skiX ?? 0;
      f.p.y += (D.raise ?? 0) + (o.ext - ext[i]) * legMax;
      f.p.z += D.skiZ ?? 0;
    }
    if (!board && (D.ankle || D.edge || D.turn)) f.q.multiply(led({ lean: D.ankle, side: D.edge, twist: D.turn }));
    if (o.pole?.[i] && (D.elbowX != null || D.elbowY != null || D.elbowZ != null))
      o.pole[i].set(D.elbowX ?? o.pole[i].x, D.elbowY ?? o.pole[i].y, D.elbowZ ?? o.pole[i].z).normalize();
  }
  return o;
}

/** En fundet stilling. Den gemmes, så den kun regnes én gang. */
function loestGreb(rider, i, G, si, side, akse = 0, Im = 0, start = null, id = 0) {
  const k = noegle(i, G, si, side, akse, Im, id);
  return (rider.grabCache[k] ??=
    i || rider.gear === 'board'
      ? Object.assign(solveGrab(rider, G, i, si, side, AKSER[akse], Im * rider.inertiK, start), {
          arg: grebArg(i, si, G),
        })
      : spejl(rider, G, loestGreb(rider, 1, modsat({ ...G, krop: null }), 1 - si, -side, SPEJL[akse], Im, start, id)));
}
export function grabPose(rider, i, G, si, side, akse = 0, Im = 0, start = null, id = 0) {
  return stilGreb(rider, loestGreb(rider, i, G, si, side, akse, Im, start, id), i, G, si, side);
}
const grebArg = (i, si, G) => [
    i,
    si,
    G.spread ?? 0,
    G.par ?? 0,
    G.extL,
    G.extR,
    G.raiseL,
    G.raiseR,
    G.extF,
    G.extB,
    G.legs,
    G.tuck,
  ],
  noegle = (i, G, si, side, akse, Im, id) =>
    `${i},${si},${side},${G.along},${G.pitch},${G.tuck},${G.spread},${G.arch},${G.legs},${G.extL},${G.extR},${G.raiseL},${G.raiseR},${G.extF},${G.extB},${G.freeX},${G.freeY},${G.freeZ},${G.tx ?? 0},${G.ty ?? 0},${G.par ?? 0},${akse},${Im},${id}`,
  /** Et tweak til venstre er et tweak til højre i spejlet, og benene bytter side. */
  modsat = (G) => {
    const o = { ...G };
    if (G.tx) o.tx = -G.tx;
    if (G.raiseL != null || G.raiseR != null || G.extL != null || G.extR != null) {
      o.raiseL = G.raiseR;
      o.raiseR = G.raiseL;
      o.extL = G.extR;
      o.extR = G.extL;
    }
    return o;
  };
/** Højre hånds stilling, vendt om til venstre hånd. Tallene i x regnes fra den hånd, der griber, så de er de samme. */
function spejl(rider, G, P) {
  const si = 1 - P.arg[1],
    p = krop(rider, G, P.x, 0, si);
  p.pole[0].copy(P.pole[1]).setX(-P.pole[1].x);
  const { x, cost, I, gap, slack, shoulder } = P;
  return Object.assign(p, {
    arg: grebArg(0, si, G),
    x,
    free: P.free.clone().setX(-P.free.x),
    cost,
    I,
    gap,
    slack,
    shoulder,
  });
}
/** Med faste fod- og rygvinkler beskriver hvert ben og hver gribende arm
 * en kugleskal, hvor bækkenet må være. Flyt det mindst muligt ind i dem
 * alle, før den sidste to-knogle-IK. Hverken støvler eller knogler strækkes. */
function fastGreb(rider, g, i, G, si, side) {
  const sk = rider.sk,
    S = (rider.grabSolver ??= new PoseSolver(sk)),
    p = { ...g, head: g.head ?? _q0, maxFlex: g.maxFlex ?? SKAFT, hand: [new Vector3(), new Vector3()] },
    greb = [[i, grabPoint(rider, p, si, G.along, side, new Vector3())]];
  if (G.par) greb.push([1 - i, grabPoint(rider, p, 1 - si, G.along, -side, new Vector3())]);
  p.hand[1 - i].copy(g.free);
  S.rise = 0;
  S.P.set(p.comX, 0.5, p.comZ);
  const haender = (hip) => {
    _q.copy(S.rot[2]).conjugate();
    for (const [h, target] of greb) p.hand[h].copy(target).sub(hip).add(S.pos[0]).sub(S.pos[2]).applyQuaternion(_q);
  };
  for (let n = 0; n < 4; n++) {
    S.solve(p, 4);
    haender(S.pos[0]);
  }
  const hofte = S.pos[0].clone(),
    krav = [],
    led = (target, root, a, b) =>
      krav.push({ c: target.clone().sub(root).add(S.pos[0]), min: Math.abs(a - b) + 0.021, max: (a + b) * 0.999 });
  for (let j = 0; j < 2; j++) {
    const boot = 10 + j * 3;
    led(
      _v.copy(sk.off.bootAnkle).applyQuaternion(S.rot[boot]).add(S.pos[boot]),
      _w.copy(sk.off.hip[j]).applyQuaternion(S.rot[0]).add(S.pos[0]),
      sk.thigh,
      sk.shin,
    );
  }
  for (const [h, target] of greb)
    led(target, _w.copy(sk.off.shoulder[h]).applyQuaternion(S.rot[2]).add(S.pos[2]), sk.upper, sk.grip);
  for (let n = 0; n < 48; n++) {
    let fejl = 0;
    for (const { c, min, max } of krav) {
      const d = _v.subVectors(hofte, c).length(),
        r = clamp(d, min, max);
      if (d === r) continue;
      fejl = Math.max(fejl, Math.abs(d - r));
      hofte.copy(c).addScaledVector(d ? _v : AY, d ? r / d : r);
    }
    if (fejl < 0.0001) break;
    if (n === 47) return null;
  }
  haender(hofte);
  p.fixedHip = hofte;
  return p;
}

/** Behold så meget af en ekstrem indstilling som muligt, hvis de ønskede
 * vinkler ikke kan nås ved at flytte hoften alene. Grundstillingen er urørt i cachen. */
function stilGreb(rider, base, i, G, si, side, vis = false) {
  if (!G.krop && !vis) return base;
  const g = medKrop(base, G, rider),
    proev = (p) => fastGreb(rider, p, i, G, si, side),
    fuld = proev(g);
  if (fuld) return fuld;
  let lo = 0,
    hi = 1,
    bedst = G.krop && proev(base);
  // En kort rytter med lange ski kan vælge den modsatte ende af skien
  // i en Nose eller Tail. Ret da overkroppen mod kanten som udgangspunkt.
  if (!bedst) {
    base = kopiGreb(base);
    base.spine.identity();
    for (const [j, f] of base.foot.entries()) {
      f.p.set(rider.footLocal[j].x, 0, 0);
      f.q.setFromAxisAngle(AY, rider.footLocal[j].yaw);
    }
    const retning = grabPoint(rider, base, si, G.along, side, new Vector3());
    if (G.par) retning.x = 0;
    retning.y -= 0.32;
    base.pelvis.setFromUnitVectors(AY, retning.normalize());
    bedst = proev(base);
  }
  for (let n = 0; n < 9; n++) {
    const t = (lo + hi) / 2,
      p = kopiGreb(g);
    p.pelvis.slerp(base.pelvis, 1 - t);
    p.spine.slerp(base.spine, 1 - t);
    p.abdomen?.slerp(_q0, 1 - t);
    p.chest?.slerp(_q0, 1 - t);
    for (let j = 0; j < 2; j++) {
      p.foot[j].p.lerp(base.foot[j].p, 1 - t);
      p.foot[j].q.slerp(base.foot[j].q, 1 - t);
    }
    const maal = proev(p);
    if (maal) {
      bedst = maal;
      lo = t;
    } else hi = t;
  }
  return bedst;
}

/** Den samme ledstilling i menuen og som mål for motorerne i et hop. */
export function grabKrop(rider, i, G, si, side, tx = 0, ty = 0, solver = rider.pose) {
  const g = tx || ty ? grabShape(rider, i, G, si, side, 0, undefined, tx, ty) : grabPose(rider, i, G, si, side),
    p = g.fixedHip ? g : stilGreb(rider, g, i, G, si, side, true);
  return solver.solve(p, 1);
}

/** En tom stilling, udfyldt fra tallene i x. */
function krop(rider, G, x, i, si) {
  const p = {
    pelvis: new Quaternion(),
    spine: new Quaternion(),
    pole: [new Vector3(-0.5, -0.3, 0.8), new Vector3(0.5, -0.3, 0.8)],
    foot: [0, 1].map(() => ({ p: new Vector3(), q: new Quaternion() })),
  };
  return writeGrab(rider, x, i, si, p, G);
}

/** Så meget mangler armen i stillingen x, når støvlen heller ikke må bøje mere, end den kan, m. */
function hul(rider, x, hand, si, side, G) {
  const sk = rider.sk,
    p = Object.assign(krop(rider, G, x, hand, si), { head: _q0, hand: _haand, maxFlex: SKAFT });
  if (_S?.sk !== sk) _S = new PoseSolver(sk);
  const S = _S;
  S.P.set(p.comX, 0.5, p.comZ);
  S.rise = 0;
  S.solve(p, 16);
  let d = 0;
  for (const [h, s, k] of G.par
    ? [
        [hand, si, side],
        [1 - hand, 1 - si, -side],
      ]
    : [[hand, si, side]]) {
    _v.copy(sk.off.shoulder[h]).applyQuaternion(S.rot[2]).add(S.pos[2]);
    d = Math.max(d, _v.distanceTo(grabPoint(rider, p, s, G.along, k, _g)) - (sk.upper + sk.grip));
  }
  return d;
}
let _S = null;
const _q0 = new Quaternion(),
  _haand = [new Vector3(-0.3, -0.3, -0.2), new Vector3(0.3, -0.3, -0.2)],
  // Udgangspunkter til de samlede og strakte greb: benlængde, løft, bækken og ryg. Fra kun ét sætter løseren sig fast, og så kunne Nose, Mute og Critical slet ikke strækkes
  FRA = [
    [0.9, 0.18, 0, 30],
    [0.9, 0, 80, 20],
    [0.9, 0.18, 80, 20],
    [0.6, 0, 40, 40],
    [0.45, 0.18, -40, 20],
  ];
/**
 * Det samme greb, mere samlet eller mere strakt. Han går fra den ene stilling til den anden, mens hånden sidder på skien,
 * så det er ikke nok, at stillingen er god: vejen dertil skal være kort, og hånden skal kunne nå skien hele vejen.
 */
function elastik(rider, i, G, si, side, akse, Im, fra, B) {
  const k = noegle(i, G, si, side, akse, Im, 'e'),
    c = rider.grabCache;
  if (c[k]) return c[k];
  if (!i && rider.gear !== 'board') {
    const [M1, B1] = [fra, B].map((P) => ({ x: P.x, I: P.I })); // kun tallene bruges, og de er ens i spejlet
    return (c[k] = spejl(rider, G, elastik(rider, 1, G, 1 - si, -side, SPEJL[akse], Im, M1, B1)));
  }
  let bedst = null,
    pris = Infinity;
  for (const s of [fra.x, B.x, ...FRA]) {
    const x = s.length === N ? s : fra.x.slice();
    if (s !== x) [x[0], x[9], x[3], x[6]] = s;
    const P = solveGrab(rider, G, i, si, side, AKSER[akse], Im * rider.inertiK, x, KI * 2);
    if (P.gap > NAAR) continue;
    let v = 0,
      h = 0;
    for (let q = 0; q < 11; q++) v += ((P.x[q] - fra.x[q]) / PAR[q][2]) ** 2 / 11;
    if (P.cost + 2.4 * v > pris) continue;
    for (const t of [0.25, 0.5, 0.75, 1])
      h = Math.max(
        h,
        hul(
          rider,
          fra.x.map((a, q) => a + (P.x[q] - a) * t),
          i,
          si,
          side,
          G,
        ),
      );
    const p = P.cost + 2.4 * v + 150 * Math.max(0, h - 0.015);
    if (h < 0.035 && p < pris) {
      pris = p;
      bedst = P;
    }
  }
  bedst ??= Object.assign(solveGrab(rider, G, i, si, side, AKSER[akse], Im * rider.inertiK, fra.x), { gap: 1 }); // der er ingen vej dertil, så han bliver, hvor han er
  return (c[k] = Object.assign(bedst, { arg: grebArg(i, si, G) }));
}

/**
 * Grebet, gjort så samlet eller så strakt, at hele kroppens inerti om rotationsaksen bliver In (målt som for en krop på 75 kg).
 * Hånden når stadig skien. Sådan styrer rytteren farten på sin rotation uden at slippe grebet.
 * tx og ty (-1 til 1) er spillerens tweak: hofte og skuldre hver sin vej, og spids eller hale skubbet ud.
 */
export function grabShape(rider, i, G, si, side, akse, In, tx = 0, ty = 0) {
  // Først en stilling, hvor hånden når skien. Med den som udgangspunkt findes den, der også er i balance. Omvendt sætter løseren sig fast med hånden i den tomme luft.
  const B = loestGreb(rider, i, G, si, side, 0);
  if (
    akse &&
    rider.paaVej &&
    !rider.grabCache[noegle(i, { ...G, tx: 0, ty: 0 }, si, side, akse, TRIN[akse].at(-1), akse === 2 ? 0 : 'e')]
  )
    akse = 0; // baggrundstråden er ikke nået hertil
  let M = B, // midt imellem
    A = B, // han er på vej fra A
    E = B, // til E,
    k = 0; // og så langt er han nået
  const T = TRIN[akse];
  if (akse) {
    const M0 = loestGreb(rider, i, G, si, side, akse, T[1]),
      M1 = loestGreb(rider, i, G, si, side, akse, T[1], B.x, 1);
    M = M0.gap > NAAR || (M1.gap < NAAR && M1.cost < M0.cost) ? M1 : M0; // to udgangspunkter, den bedste vinder
    if (M.gap > NAAR && M.gap > B.gap) M = B;
    A = E = M;
    if (In !== undefined && M !== B) {
      // Et spin om kroppens længde har én strakt stilling. Flips og corks har to efter hinanden, for de skal kunne bremses meget mere
      const op = In >= M.I;
      for (const Im of op ? T.slice(2) : [T[0]]) {
        const fra = k === 1 ? E : A, // forbi det første trin går han videre derfra
          P =
            akse === 2
              ? loestGreb(rider, i, G, si, side, akse, Im, fra.x)
              : elastik(rider, i, G, si, side, akse, Im, fra, B),
          d = P.I - fra.I;
        if (P.gap > NAAR || (op ? d : -d) < 0.15) continue;
        A = fra;
        E = P;
        k = clamp((In - A.I) / d, 0, 1);
        if (k < 1) break;
      }
    }
  }
  if (!k && !tx && !ty) return stilGreb(rider, A, i, G, si, side);
  const o = (rider.grabOut[i] ??= {
    x: M.x.slice(),
    pelvis: M.pelvis.clone(),
    spine: M.spine.clone(),
    free: M.free.clone(),
    pole: M.pole.map((p) => p.clone()),
    foot: M.foot.map((f) => ({ p: f.p.clone(), q: f.q.clone() })),
  });
  for (let q = 0; q < N; q++) o.x[q] = A.x[q] + (E.x[q] - A.x[q]) * k;
  o.free.copy(A.free).lerp(E.free, k);
  o.pole[i].copy(A.pole[i]).lerp(E.pole[i], k);
  o.gap = Math.max(A.gap, E.gap * k);
  // Tweaks: en løst stilling for hver retning, lagt oveni med pindens udslag
  for (const [v, a, b] of [
    [tx, Math.sign(tx), 0],
    [ty, 0, Math.sign(ty)],
  ]) {
    if (!v) continue;
    const w = Math.min(1, Math.abs(v)),
      P = loestGreb(rider, i, { ...G, tx: a, ty: b }, si, side, akse, akse ? T[1] : 0, M.x);
    if (P.gap > 0.02) continue;
    for (let q = 0; q < N; q++) o.x[q] = clamp(o.x[q] + (P.x[q] - M.x[q]) * w, PAR[q][3], PAR[q][4]);
    o.free.addScaledVector(P.free, w).addScaledVector(M.free, -w);
    o.pole[i].addScaledVector(P.pole[i], w).addScaledVector(M.pole[i], -w);
    o.gap = Math.max(o.gap, P.gap * w);
  }
  o.pole[i].normalize();
  writeGrab(rider, o.x, i, si, o, G);
  o.I = A.I + (E.I - A.I) * k;
  return stilGreb(rider, o, i, G, si, side);
}

/** Alt, der kan blive brug for med en hånd og et greb, så det ligger klar. */
export function loesAlt(rider, [i, G, si, side], akse) {
  for (const In of akse ? [0, 99] : [undefined]) grabShape(rider, i, G, si, side, akse, In); // 99 går hele vejen og finder begge de strakte
  for (const [a, b] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ])
    grabShape(rider, i, G, si, side, akse, undefined, a, b);
}
/**
 * Alle greb, rytteren kan lave: [hånd, greb, ski, side]. par = begge hænder på hver sin ski (Double Safety, Truckdriver, Double Tail).
 * Kun i de tre peger pinden på det samme greb for begge hænder.
 */
export function alleGreb(gear, grabs, goofy) {
  const L = [];
  if (gear === 'board')
    for (const h of ['front', 'back'])
      for (const G of Object.values(grabs.board[h]))
        L.push([(h === 'front') !== !!goofy ? 0 : 1, G, 0, G.side * (goofy ? -1 : 1)]);
  else
    for (const G of Object.values(grabs.ski))
      for (const i of [0, 1]) {
        const si = G.ski === 'same' ? i : 1 - i;
        L.push([i, G, si, G.side * (si ? 1 : -1)]);
      }
  if (gear !== 'board')
    for (const k of ['neutral', 'up', 'down'])
      for (const i of [0, 1]) L.push([i, { ...grabs.ski[k], par: 1 }, i, grabs.ski[k].side * (i ? 1 : -1)]);
  return L;
}
/** Stillinger mellem trådene: kun tal ud, og den fulde stilling bygget op igen på den anden side. */
export const pak = (P) => [
  P.arg,
  P.x,
  P.pole[P.arg[0]].toArray(),
  P.free.toArray(),
  P.cost,
  P.I,
  P.gap,
  P.slack,
  P.shoulder,
];
export function pakUd(rider, [arg, x, pole, free, cost, I, gap, slack, shoulder]) {
  const [i, si, spread, par, extL, extR, raiseL, raiseR, extF, extB, legs, tuck] = arg,
    p = krop(rider, { spread, par, extL, extR, raiseL, raiseR, extF, extB, legs, tuck }, x, i, si);
  p.pole[i].fromArray(pole);
  return Object.assign(p, { arg, x, free: new Vector3(...free), cost, I, gap, slack, shoulder });
}
