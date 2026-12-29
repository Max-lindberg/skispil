// Styringen med tomlerne på en telefon mod den rigtige fysik, på de samme hop som controlleren.
// En tommelfinger er skæv og urolig, og den bevæger sig i ryk på en tiendedel sekund. Tit slipper den glasset, mens den stadig svirper.
// Andre gange standser den et øjeblik først, eller den bliver liggende, til han er i luften. Hver femte gang hakker telefonen, så fingeren kun meldes 12 gange i sekundet.
// node tests/sim/tommel.mjs [kast pr. trick] [v = vis dem, der gik galt] [sted=Wall,Medium] [sluk=svirp]
import { emptyInput, f, newSim, run, thrower } from './lib.mjs';
import { WIND } from './player.mjs';
import { DEFAULT_MAP } from '../../src/core/terrain.js';
import { Tommel, felter, paaVej } from '../../src/tommel.js';

const N = +(process.argv[2] ?? 12),
  vis = process.argv.includes('v'),
  arg = (n) =>
    process.argv
      .find((a) => a.startsWith(n + '='))
      ?.slice(n.length + 1)
      .split(','),
  sluk = arg('sluk') ?? [];
let a = 20261229;
const R = () => (a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296,
  U = (x, y) => x + (y - x) * R();
const blød = (u) => {
  u = Math.max(0, Math.min(1, u));
  return u * u * u * (10 - 15 * u + 6 * u * u);
}; // sådan bevæger en hånd sig fra et sted til et andet

/** Et menneskes forsøg: hvor langt, hvor hurtigt, hvor skævt og hvornår. Trækkes én gang, så begge slags styring får det samme. */
const forsoeg = (dir, stor) => ({
  dir,
  stor,
  tau: U(0.14, 0.45),
  foer: U(0.6, 1.2),
  d1: U(40, 80),
  t1: U(0.12, 0.24),
  skaev1: U(-22, 22),
  d2: stor ? U(95, 135) : U(62, 92),
  t2: U(0.08, 0.15),
  skaev2: U(-22, 22),
  slip: ((u) => (u < 0.5 ? U(0.75, 1) : u < 0.8 ? U(1, 2.2) : null))(R()),
  ryst: U(0.4, 1.6),
  greb: R() < 0.45 ? (R() < 0.5 ? 'handL' : 'handR') : null,
  gt: U(0.14, 0.32),
  gs: U(0.2, 0.55),
  lv: U(-9, 9),
  hastig: U(0, 6),
  hak: R() < 0.2 ? 5 : 1,
});

function tomler(q) {
  const v = new Tommel(),
    h = new Tommel({ svirp: !sluk.includes('svirp') }),
    knap = { pop: 0, brake: 0, handL: 0, handR: 0 },
    w = WIND[q.dir],
    drej = (x, y, g) => {
      const c = Math.cos(g / 57.3),
        s = Math.sin(g / 57.3);
      return [x * c - y * s, x * s + y * c];
    };
  let t0 = null,
    tk = null,
    sluppet = null,
    p = [650, 290],
    fra = null,
    lagt = false,
    nr = 0;
  const [ux, uy] = drej(w[0], -w[1], q.skaev1),
    [kx, ky] = drej(-w[0], w[1], q.skaev2);
  return (s) => {
    const c = s.ctrl,
      t = s.time,
      l = c.lip,
      K = l && l.k.kind === 'kicker';
    if (t0 === null && K && l.t < q.tau + q.foer) {
      t0 = t;
      h.ned(...p, t);
      fra = p;
    }
    if (t0 !== null && tk === null && K && l.t < q.tau && t - t0 > 0.1) {
      tk = t;
      fra = [...p];
    }
    if (h.paa) {
      const j = [Math.sin(t * 31 + q.hastig) * q.ryst, Math.cos(t * 27 + q.hastig) * q.ryst];
      if (tk === null) {
        const u = blød((t - t0) / q.t1) * q.d1;
        p = [fra[0] + ux * u + j[0], fra[1] + uy * u + j[1]];
      } else {
        const u = blød((t - tk) / q.t2) * q.d2;
        p = [fra[0] + kx * u, fra[1] + ky * u];
      }
      const op = tk !== null && ((q.slip && (t - tk) / q.t2 >= q.slip) || (!c.grounded && c.airT > 0.1));
      if (op || nr++ % q.hak === 0) h.flyt(...p, t);
      if (op) {
        h.op(t);
        sluppet = t;
      }
    }
    // venstre tommel hviler lidt skævt på glasset
    if (!lagt) {
      v.ned(150, 290, t);
      lagt = true;
    } else v.flyt(150 + q.lv, 290 + Math.sin(t * 2) * 5, t);
    if (q.greb) {
      const T = c.pred?.t ?? 9;
      knap[q.greb] = sluppet !== null && t - sluppet > q.gt && !c.grounded && T > q.gs ? 1 : 0;
    }
    h.tick(1 / 60, paaVej(c));
    return { ...emptyInput(), ...felter(v, h, knap) };
  };
}
/** Den samme idé på controlleren: pinden føres lige så langt og lige så skævt over på samme tid, og den holdes, til han er i luften. */
function controller(q) {
  const w = WIND[q.dir],
    drej = (x, y, g) => {
      const c = Math.cos(g / 57.3),
        s = Math.sin(g / 57.3);
      return [x * c - y * s, x * s + y * c];
    },
    A = Math.min(1, q.d1 / 54),
    B = Math.min(1, (q.d2 - Math.min(54, q.d1)) / 54),
    [ux, uy] = drej(w[0], w[1], -q.skaev1),
    [kx, ky] = drej(-w[0], -w[1], -q.skaev2);
  let tk = null;
  return (s) => {
    const c = s.ctrl,
      l = c.lip,
      K = l && l.k.kind === 'kicker',
      T = c.pred?.t ?? 9,
      i = {};
    if (tk === null && K && l.t < q.tau) tk = s.time;
    if (tk === null) {
      if (K && l.t < q.tau + q.foer) Object.assign(i, { tx: ux * A, ty: uy * A });
    } else {
      const u = blød((s.time - tk) / q.t2);
      if (c.grounded || c.airT < 0.25)
        Object.assign(i, { tx: ux * A * (1 - u) + kx * B * u, ty: uy * A * (1 - u) + ky * B * u });
    }
    if (q.greb && !c.grounded && c.airT > 0.2 && T > q.gs) i[q.greb] = 1;
    return i;
  };
}
/** Spillets eget navn på tricket afgør, hvad det blev til. En cork må gerne ende som et flip med en halv omgang i. */
const slags = (T) =>
    !T
      ? '-'
      : /flip/i.test(T.text)
        ? 'flip'
        : /^\d/.test(T.text)
          ? 'spin'
          : /cork|rodeo|misty|bio/i.test(T.text)
            ? 'cork'
            : 'lige',
  rigtig = (d, T) =>
    ({ spin: ['spin'], left: ['spin'], back: ['flip'], front: ['flip'], cork: ['cork', 'flip'] })[d].includes(slags(T));
const PARK = (await import('../../src/core/baner.js').catch(() => ({}))).PARK; // findes først, når den nye park er lagt ind
const steder = [
    [DEFAULT_MAP, 'Medium'],
    [DEFAULT_MAP, 'Large'],
    ...(PARK
      ? [
          [PARK, 'Wall'],
          [PARK, 'Big Air'],
        ]
      : []),
  ].filter((s) => arg('sted')?.includes(s[1]) ?? true),
  sum = {};
for (const [map, sted] of steder) {
  const sim = newSim({ map }),
    sp = map.spawns.find((s) => s.navn === sted),
    ud = { tomler: {}, controller: {} },
    L = [];
  for (const dir of ['spin', 'left', 'back', 'front', 'cork'])
    for (let k = 0; k < N; k++) {
      const q = forsoeg(dir, k % 2 === 0);
      for (const [navn, lav] of [
        ['tomler', tomler],
        ['controller', controller],
      ]) {
        sim.respawn({ ...sp });
        const ev = run(sim, 14, lav(q), {
          stop: (s, t, e) =>
            e.some((x) => x.type === 'crash') ||
            (e.some((x) => x.type === 'land' && x.trick.air > 0.6) && s.ctrl.landT > 1.1),
        });
        const land = ev.find((e) => e.type === 'land' && e.trick.air > 0.6)?.trick,
          T = land ?? ev.find((e) => e.type === 'bail')?.trick,
          cr = ev.find((e) => e.type === 'crash'),
          o = (ud[navn][dir] ??= { n: 0, land: 0, slags: 0, greb: 0, gn: 0, rot: 0, stor: 0, lille: 0 }),
          rot = Math.max(Math.abs(T?.spinRaw ?? 0), Math.abs(T?.flipRaw ?? 0));
        o.n++;
        if (land && !cr) o.land++;
        if (rigtig(dir, T)) o.slags++;
        if (q.greb) {
          o.gn++;
          if (T?.grabs?.some((g) => g.t > 0.25)) o.greb++;
        }
        o.rot += rot;
        o[q.stor ? 'stor' : 'lille'] += rot;
        if (navn === 'tomler' && (cr || !land || !rigtig(dir, T)))
          L.push(
            `   ${dir} ${q.stor ? 'stort' : 'lille'} tau ${f(q.tau)} skæv ${f(q.skaev1, 0)}/${f(q.skaev2, 0)} ${q.slip ? 'slap ved ' + f(q.slip) : 'holdt'} ${q.greb ?? ''} -> ${T?.text ?? '-'} spin ${f(T?.spinRaw, 0)} flip ${f(T?.flipRaw, 0)}${cr ? ' STYRT ' + cr.why : ''}`,
          );
      }
    }
  for (const navn of ['tomler', 'controller']) {
    const o = Object.values(ud[navn]),
      s = (k) => o.reduce((p, x) => p + x[k], 0);
    const S = (sum[navn] ??= { n: 0, land: 0, slags: 0, greb: 0, gn: 0, rot: 0, stor: 0, lille: 0 });
    for (const k in S) S[k] += s(k);
    console.log(
      `${sted.padEnd(9)} ${navn.padEnd(11)} landet ${s('land')}/${s('n')}  rigtig slags ${s('slags')}/${s('n')}  greb ${s('greb')}/${s('gn')}  drejet: lille svirp ${f((2 * s('lille')) / s('n'), 0)}°, stort ${f((2 * s('stor')) / s('n'), 0)}°  | ${Object.entries(
        ud[navn],
      )
        .map(([d, x]) => `${d} ${x.land}/${x.slags} af ${x.n}`)
        .join(', ')}`,
    );
  }
  if (vis) console.log(L.join('\n'));
}
for (const [navn, S] of Object.entries(sum))
  console.log(
    `I ALT     ${navn.padEnd(11)} landet ${S.land}/${S.n}  rigtig slags ${S.slags}/${S.n}  greb ${S.greb}/${S.gn}  drejet: lille svirp ${f((2 * S.lille) / S.n, 0)}°, stort ${f((2 * S.stor) / S.n, 0)}°`,
  );
const T = sum.tomler,
  C = sum.controller,
  ok =
    T.land >= C.land - 0.06 * C.n &&
    T.slags >= C.slags - 0.06 * C.n &&
    T.greb >= C.greb - 0.1 * C.gn &&
    T.rot >= 0.85 * C.rot &&
    T.rot <= 1.15 * C.rot;
console.log(ok ? 'OK: tomlerne gør det samme som controlleren' : 'FEJL: tomlerne er ikke gode nok');
process.exitCode = ok ? 0 : 1;
