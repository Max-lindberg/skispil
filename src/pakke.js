import { BOARDS, BODY, SKIS, STANCE } from './core/config.js';
import {
  BRILLER,
  BUKSETYPER,
  FABRICS,
  GLAS,
  HEADS,
  MOTIVER,
  OVERDELE,
  PATTERNS,
  REM,
  STAVE,
  STEL,
  TOPSHEETS,
  fuld,
  stave,
} from './render/looks.js';

/**
 * Det, spillerne sender til hinanden:
 *   stillingen   hvor alle kroppens dele er lige nu, 262 byte, 30 gange i sekundet. Aldrig taster: hver spiller regner sin egen fysik
 *   kortet       krop, ski og tøj, én gang og når noget bliver ændret
 *   beskeden     spillerens nummer og en linje tekst i chatten
 * Alt, der kommer ind, er fra fremmede. Derfor bliver hvert tal holdt inden for det, menuerne tillader, og hvert ord skal være et, spillet selv kender.
 */

/** Rummet, alle er i. Skal have et nyt tal, når pakkerne ændrer sig, så en fane med en gammel udgave ikke møder en ny. */
export const RUM = 'bakken-1';

// ---------------- stillingen
const HOVED = 22,
  KROPPE = { ski: 24, board: 19 },
  klem = (x, a, b) => Math.max(a, Math.min(b, x));

/** S = [x, y, z, qx, qy, qz, qw] pr. del. t = afsenderens ur i tiendedele af millisekunder. */
export function pak(nr, t, S) {
  const n = S.length / 7,
    b = new ArrayBuffer(HOVED + n * 10),
    d = new DataView(b);
  d.setUint32(0, nr, true);
  d.setUint32(4, t, true);
  d.setUint8(9, n);
  for (let q = 0; q < 3; q++) d.setFloat32(10 + q * 4, S[q], true);
  for (let i = 0, o = HOVED; i < n; i++, o += 10) {
    const e = i * 7;
    // stedet i hele millimeter fra bækkenet
    for (let q = 0; q < 3; q++) d.setInt16(o + q * 2, klem(Math.round((S[e + q] - S[q]) * 1000), -32767, 32767), true);
    // drejningen: det største af de fire tal kan regnes ud fra de tre andre
    let m = 0;
    for (let q = 1; q < 4; q++) if (Math.abs(S[e + 3 + q]) > Math.abs(S[e + 3 + m])) m = q;
    const tegn = S[e + 3 + m] < 0 ? -1 : 1;
    let v = m;
    for (let q = 0, sh = 2; q < 4; q++) {
      if (q === m) continue;
      v |= klem(Math.round((S[e + 3 + q] * tegn * Math.SQRT1_2 + 0.5) * 1023), 0, 1023) << sh;
      sh += 10;
    }
    d.setUint32(o + 6, v >>> 0, true);
  }
  return b;
}
/** Den samme pakke går til alle, men hver får sin besked med: ser = «jeg tegner dig, så send mig alle stillinger», og mangler = «jeg har ikke fået dit kort». */
export const hilsen = (b, ser, mangler) => new DataView(b).setUint8(8, (ser ? 1 : 0) | (mangler ? 2 : 0));

/** Giver {nr, t (sekunder), ser, mangler, S} eller null, hvis det ikke er en rigtig stilling. */
export function pakUd(b) {
  if (!(b instanceof ArrayBuffer) || b.byteLength < HOVED) return null;
  const d = new DataView(b),
    n = d.getUint8(9);
  if (!Object.values(KROPPE).includes(n) || b.byteLength !== HOVED + n * 10) return null;
  const S = new Float32Array(n * 7),
    c = [10, 14, 18].map((o) => d.getFloat32(o, true));
  if (!c.every((x) => Math.abs(x) < 5000)) return null; // også NaN
  for (let i = 0, o = HOVED; i < n; i++, o += 10) {
    const e = i * 7,
      v = d.getUint32(o + 6, true),
      m = v & 3;
    for (let q = 0; q < 3; q++) S[e + q] = c[q] + d.getInt16(o + q * 2, true) / 1000;
    let sum = 0;
    for (let q = 0, sh = 2; q < 4; q++) {
      if (q === m) continue;
      const x = (((v >>> sh) & 1023) / 1023 - 0.5) * Math.SQRT2;
      S[e + 3 + q] = x;
      sum += x * x;
      sh += 10;
    }
    S[e + 3 + m] = Math.sqrt(Math.max(0, 1 - sum));
    const l = Math.sqrt(Math.max(1, sum)); // er tallene ikke en drejning, bliver de det her
    for (let q = 3; q < 7; q++) S[e + q] /= l;
  }
  const h = d.getUint8(8);
  return { nr: d.getUint32(0, true), t: d.getUint32(4, true) / 1e4, ser: !!(h & 1), mangler: !!(h & 2), S };
}

/** Stillingen mellem A og B. k = 0 er A, og 1 er B. */
export function mellem(A, B, k, S) {
  if (Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) > 2.2) k = 0; // han er begyndt forfra et andet sted. Ingen flyvetur derhen
  for (let j = 0; j < S.length; j += 7) {
    for (let q = 0; q < 3; q++) S[j + q] = A[j + q] + (B[j + q] - A[j + q]) * k;
    let p = 0,
      l = 0;
    for (let q = 3; q < 7; q++) p += A[j + q] * B[j + q];
    const s = p < 0 ? -1 : 1;
    for (let q = 3; q < 7; q++) {
      S[j + q] = A[j + q] + (B[j + q] * s - A[j + q]) * k;
      l += S[j + q] ** 2;
    }
    l = 1 / Math.sqrt(l || 1);
    for (let q = 3; q < 7; q++) S[j + q] *= l;
  }
  return k;
}

// ---------------- beskeden
export const BESKED = 140; // tegn
/** Én linje synlig tekst: ingen linjeskift, usynlige tegn eller tegn, der vender skriften om, og højst to accenter oven på hinanden. */
export const rensTekst = (s, max) =>
  typeof s !== 'string'
    ? ''
    : [
        ...s
          .slice(0, 1000)
          .replace(/[\s\u115f\u1160\u2800\u3164\uffa0]+/gu, ' ')
          .replace(/(?!\u200d)[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/gu, '') // \u200d holder sammensatte emojier sammen
          .replace(/(\p{M}{2})\p{M}+/gu, '$1'),
      ]
        .slice(0, max)
        .join('')
        .replace(/^[\s\u200d]+|[\s\u200d]+$/gu, '');
/** Fra en anden: {t = teksten, p = hans nummer, k = hvornår han tog det}. Uden tekst fortæller han kun sit nummer. null, hvis der hverken er tekst eller nummer. */
export function laesBesked(d) {
  const o = d !== null && typeof d === 'object' ? d : {},
    t = rensTekst(o.t, BESKED);
  const p = Number.isInteger(o.p) && o.p > 0 && o.p < 1000 && Number.isFinite(o.k) ? o.p : 0;
  return t || p ? { t, p, k: p ? o.k : 0 } : null;
}

// ---------------- kortet
const tal = (min, max, std) => (v) => (Number.isFinite(v) ? klem(v, min, max) : std),
  ord = (L, std) => (v) => (typeof v === 'string' && Object.hasOwn(L, v) ? v : std),
  farve = (std) => (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : std),
  ja = (std) => (v) => (typeof v === 'boolean' ? v : std),
  // felter uden en standard må mangle: så vælger tegningen selv
  STOF = {
    c1: farve('#8a8d92'),
    c2: farve('#5c5f66'),
    c3: farve('#33363c'),
    c4: farve(),
    traad: farve(),
    pattern: ord(PATTERNS, 'ren'),
    fabric: ord(FABRICS, 'skal'),
    fit: tal(0, 1.5, 0.8),
  },
  INDRE = { pattern: ord(PATTERNS, 'ren'), c1: farve(), c2: farve(), c3: farve(), c4: farve() },
  TO = { c1: farve('#1c2026'), c2: farve('#3a4048') },
  LOOK = {
    jacket: {
      ...STOF,
      type: ord(OVERDELE, 'jakke'),
      length: tal(-0.02, 0.3, 0.06),
      hem: tal(0, 1, 0.6),
      hood: tal(0, 1, 1),
      bryst: ord(MOTIVER, 'ingen'),
      ryg: ord(MOTIVER, 'ingen'),
      tryk: farve(),
      under: INDRE,
      foer: INDRE,
    },
    pants: {
      ...STOF,
      type: ord(BUKSETYPER, 'park'),
      length: tal(-0.05, 0.1, 0.02),
      ben: ord({ nr: 1, ingen: 1 }, 'ingen'),
    },
    head: { type: ord(HEADS, 'beanie'), ...TO },
    goggles: {
      form: ord(BRILLER, 'gammel'),
      stel: ord(STEL, 'sort'),
      glas: ord(GLAS, 'obsidian'),
      rem: ord(REM, 'ren'),
      frame: farve('#0d0f12'),
      lens: farve('#ff7a1a'),
      strap: farve('#e8ecf1'),
      strap2: farve(),
      kant: farve(),
    },
    mask: { on: ja(true), c1: farve('#1b1f26') },
    gloves: TO,
    boots: TO,
    gear: {
      c1: farve('#0f1319'),
      c2: farve('#ff5a1f'),
      c3: farve('#f4f1ea'),
      bind: farve('#15181d'),
      style: ord(TOPSHEETS, 'ren'),
    },
    poles: { type: ord(STAVE, 'ingen'), c1: farve('#17181b'), c2: farve('#17181b'), c3: farve('#f4f1ea') },
    skin: farve('#d9a07a'),
  },
  BODYER = {
    height: tal(1.5, 2.05, BODY.height),
    weight: tal(45, 115, BODY.weight),
    arms: tal(0.88, 1.18, 1),
    legs: tal(0.88, 1.14, 1),
  },
  form = (std, [t0, t1], [w0, w1], [l0, l1]) => ({
    length: tal(l0, l1, std.length),
    tip: tal(t0, t1, std.tip),
    waist: tal(w0, w1, std.waist),
    tail: tal(t0, t1, std.tail),
    pin: tal(1.2, 5),
    flex: tal(0.3, 2.5, 1),
    rocker: tal(0, 9, std.rocker),
    mass: tal(1, 4, std.mass),
  }),
  staa = (std) => ({
    width: tal(0.2, 0.68, std.width),
    lean: tal(-30, 30, std.lean),
    crouch: tal(0, 0.75, std.crouch),
    arms: tal(0, 1, std.arms),
    setback: tal(-0.06, 0.06, 0),
    loes: tal(0, 1),
    front: tal(-30, 30, std.front),
    back: tal(-30, 30, std.back),
    goofy: ja(std.goofy),
  }),
  RYTTER = {
    ski: {
      body: BODYER,
      shape: form(SKIS.park, [0.09, 0.17], [0.06, 0.14], [1.4, 2.05]),
      stance: { ski: staa(STANCE.ski) },
    },
    board: {
      body: BODYER,
      shape: form(BOARDS.twin, [0.24, 0.36], [0.2, 0.31], [1.3, 1.75]),
      stance: { board: staa(STANCE.board) },
    },
  };
/** Kun de felter, der står i skemaet, og kun med værdier, det godkender. */
function rens(skema, v) {
  const ud = {};
  for (const k in skema) {
    const r = skema[k],
      x = v !== null && typeof v === 'object' && Object.hasOwn(v, k) ? v[k] : undefined,
      y = typeof r === 'function' ? r(x) : rens(r, x);
    if (y !== undefined) ud[k] = y;
  }
  return ud;
}

/** Et kort tal for banen. To spillere kan kun se hinanden, når de kører på den samme. */
export function baneNr(map) {
  let h = 2166136261;
  const s = JSON.stringify(map);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** Mit eget kort: hvem de andre skal tegne. Navne på grabs og ski er ens egne og bliver hjemme. */
export const mitKort = (cfg, look, bane) =>
  laesKort({ gear: cfg.gear, bane, cfg, look: { ...fuld(look), poles: stave(look) } });
/** Et kort fra en anden: {bane, n = antal dele, cfg, look}. */
export function laesKort(d) {
  const o = d !== null && typeof d === 'object' ? d : {},
    gear = o.gear === 'board' ? 'board' : 'ski';
  return {
    gear,
    bane: Number.isInteger(o.bane) ? o.bane : 0,
    n: KROPPE[gear],
    cfg: { gear, ...rens(RYTTER[gear], o.cfg) },
    look: rens(LOOK, o.look),
  };
}
