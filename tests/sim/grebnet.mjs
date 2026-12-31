// Grabs, som spilleren mærker dem: tager hånden fat, når han trykker, og bliver den der, til han selv slipper eller skal lande?
// Han kaster som et menneske (skævt, for tidligt eller for sent, tit med pinden i bund), trykker fra lige før kanten til langt inde i svævet og holder for det meste knappen helt til landingen.
// Hver fejl får en årsag, så man kan se, hvad der skal rettes. Det sidste tal er det, spilleren mærker: han fik det greb, han bad om, i tide, og beholdt det.
//
//   node tests/sim/grebnet.mjs [bane: classic|bjerg|claw] [hop, en regex] [forsøg pr. hop, 12] ['{"v":1,"fro":1,"dirs":["back"],"kun":3,"spor":1}']
//
// v = vis alle forsøg (ellers kun fejlene), fro = et andet sæt kast, kun = ét bestemt forsøg, spor = skriv det ud skridt for skridt, uden = samme kast uden greb,
// fil = gem hvert forsøg som en linje JSON, så to udgaver kan sammenlignes kast for kast,
// kort = han trykker kun kort (0,12-0,45 s) og slipper igen: han skal stadig få sit greb
import { appendFileSync, writeFileSync } from 'node:fs';
import { f, newSim, run } from './lib.mjs';
import { BANER } from '../../src/core/baner.js';
import { WIND } from './player.mjs';

const [, , bane = 'classic', hop = '.', N = '12', extra = '{}'] = process.argv,
  X = JSON.parse(extra),
  sim = newSim({ map: BANER[bane], ...(X.tw && { tw: X.tw }) }),
  T = sim.terrain,
  // Så meget kan han forvente. Hånden skal være fremme 0,5 s efter trykket, og han skal bruge ca. 0,55 s til at folde sig ud før sneen.
  FREM = 0.5,
  UD = 0.55,
  DIRS = X.dirs ?? ['pop', 'spin', 'left', 'back', 'front', 'cork', 'corkF'];

/** Hvor han starter: på den gamle bane fra hoppets eget startsted, og ellers lige før hoppet med den fart, linjen har dér. */
const steder = () => {
  if (bane === 'classic')
    return ['Medium', 'Large', 'XXL', 'XXXL'].map((navn) => ({ navn, sp: T.map.spawns.find((s) => s.navn === navn) }));
  return T.laeber.map((k) => {
    const s = Math.max(4, k.s0 - 7),
      P = T.linjer,
      l = P && (k.o.s > T.map.samles + 26 ? P.L.length : P.ved(k.o.x, k.o.s)),
      v = P
        ? (T.map.spawns.filter((q) => q.linje === l && q.s <= s + 8).at(-1)?.v ?? 12)
        : Math.sqrt(k.vKant ** 2 + 2 * 9.81 * (k.lip.y - T.height(k.o.x, -s)) + 1.8 * (k.L + 7));
    return {
      navn: `${k.o.gr ?? k.gr} ${k.o.navn} x ${k.o.x}`,
      sp: { navn: 'x', x: k.o.x - Math.tan(k.yaw) * (k.o.s - s), s, v, ...(k.o.yaw && { yaw: k.o.yaw }) },
    };
  });
};

let s0 = 1;
const rnd = () => (s0 = (s0 * 16807) % 2147483647) / 2147483647,
  r = (a, b) => a + (b - a) * rnd(),
  valg = (...L) => L[Math.floor(rnd() * L.length)];

/** Et forsøg er kun tal, så det samme kan køres i to udgaver af spillet. */
const nytForsoeg = (q) => {
  const dir = DIRS[q % DIRS.length],
    a = Math.floor(rnd() * 9),
    m = r(0.6, 1);
  return {
    dir,
    tau: r(0.14, 0.4),
    amp: rnd() < 0.5 ? 1 : r(0.45, 1),
    skaev: r(-15, 15), // grader
    slip: rnd() < 0.5, // slipper han højre pind igen efter kastet?
    haand: valg(0, 1),
    tryk: r(-0.2, 0.7), // sekunder efter kanten
    hold: rnd() < 0.65 ? 9 : r(0.5, 1.2),
    x: a === 8 ? 0 : Math.cos((a * Math.PI) / 4) * m,
    y: a === 8 ? 0 : Math.sin((a * Math.PI) / 4) * m,
    pind: r(-0.12, 0.12), // venstre pind kommer lidt før eller efter knappen
  };
};

/** Kaster, som `thrower` gør, men skævt. */
const kaster = (F) => {
  const [wx, wy] = WIND[F.dir],
    c = Math.cos((F.skaev * Math.PI) / 180),
    s = Math.sin((F.skaev * Math.PI) / 180),
    w = [(wx * c - wy * s) * F.amp, (wx * s + wy * c) * F.amp];
  let st = 'vent',
    luft = 0;
  const g = (sim) => {
    const k = sim.ctrl,
      K = k.lip?.k.kind === 'kicker';
    if (st === 'vent') {
      if (K && k.lip.t < F.tau) st = 'kast';
      else return K && k.lip.t < 1.4 ? { tx: w[0], ty: w[1], crouch: F.dir === 'pop' ? 1 : 0 } : {};
    }
    if (st === 'kast') {
      if (!k.grounded) luft = Math.max(luft, k.airT);
      else if (luft > 0.3) st = 'landet';
    }
    if (st === 'landet' || (F.slip && luft > 0.25)) return {};
    return { tx: -w[0], ty: -w[1] };
  };
  g.st = () => st;
  return g;
};

const koer = (sp, F, greb, spor) => {
  sim.respawn(sp);
  const g = kaster(F),
    i = F.haand,
    L = []; // hvert skridt i luften, mens knappen er nede
  let ned = null, // knappen gik ned (tiden i sim)
    kant = null, // det, han tog med fra kanten
    n = 0;
  const ev = run(
    sim,
    14,
    (s) => {
      const q = g(s),
        c = s.ctrl,
        luft = !c.grounded && g.st() === 'kast';
      if (!greb || g.st() === 'landet') return q;
      if (ned === null) {
        const foer = c.grounded && c.lip?.k.kind === 'kicker' && F.tryk < 0 && c.lip.t < -F.tryk;
        if (foer || (luft && c.airT >= Math.max(0.01, F.tryk))) ned = s.time;
      }
      if (ned === null) return q;
      const t = s.time - ned;
      if (t < F.hold) q[i ? 'handR' : 'handL'] = Math.min(1, 0.2 + t / 0.08); // aftrækkeren er et øjeblik om at komme ned
      if (t > F.pind && t < F.hold) {
        const k = Math.min(1, (t - F.pind) / 0.06); // og det er pinden også
        q.lean = F.x * k;
        q.fore = F.y * k;
      }
      return q;
    },
    {
      every: 1 / 120,
      each: (s) => {
        const c = s.ctrl,
          R = s.rider;
        if (c.grounded || g.st() !== 'kast' || c.airT > 9) return;
        if (!kant && c.airT > 0.12) {
          const a = c.throwAmp ?? { x: 0, y: 0 };
          kant = {
            L: R.L.length() / R.inertiK,
            plan: (Math.hypot(a.x * 26, a.y * 40) * s.tw.throwPower) / R.inertiK,
            goal: c.flipGoal,
            flip: !!c.flipping,
            al: c.lineB ? Math.abs(c.lineB.dot(R.L)) / R.L.length() : 0,
            rest: c.rest,
            left: c.pred?.t,
          };
        }
        const h = s.input[i ? 'handR' : 'handL'] > 0.35;
        L.push({
          t: s.time,
          h,
          fat: !!R.grab[i],
          navn: R.grab[i]?.name,
          raek: c.reach[i],
          d: c.grabDist,
          left: c.pred?.t ?? 9,
          aaben: c.airT > 0.2 && c.openIn !== undefined ? c.openIn : 9,
          glap: !!c.glap,
          f: R.grab[i]?.f ?? 0,
          flip: !!c.flipping,
          rest: c.rest, // så meget mangler han af rotationen
        });
        if (spor && n++ % 6 === 0)
          console.log(
            `   luft ${f(c.airT)} tilbage ${f(c.pred?.t)} ${c.flipping ? 'flip' : 'spin'} mangler ${f((c.rest ?? 0) * 57.3, 0)}° åbne ${f((c.openIn ?? 0) * 57.3, 0)}° behov ${f(c.flipping ? c.flipNeed : c.spinNeed)} | L ${f(R.L.length() / R.inertiK, 1)} w ${f(R.wb.length(), 1)} inerti ${f(R.L.length() / Math.max(0.1, R.wb.length()) / R.inertiK, 1)} vil ${f(c.grabI, 1)} | knap ${h ? 1 : 0} ræk ${f(c.reach[i], 1)} ${R.grab[i] ? `FAT ${R.grab[i].name} ${f(R.grab[i].f, 0)} N` : `afstand ${f(c.grabDist)}`} hul ${f(c.grabP[i]?.gap, 3)} akse ${c.grabKey[i]?.ak ?? '-'} vægt ${f(c.grabW[i])} ${c.saved[i] ? 'SLUPPET' : ''}`,
          );
      },
      stop: (s, t, e) =>
        e.some((z) => z.type === 'crash') || (g.st() === 'landet' && s.ctrl.landT > 1.1 && s.ctrl.grounded),
    },
  );
  const cr = ev.find((e) => e.type === 'crash'),
    la = ev.filter((e) => e.type === 'land').sort((a, b) => b.trick.air - a.trick.air)[0];
  return {
    L,
    kant,
    ok: !cr,
    why: cr?.why,
    txt: la?.trick.text ?? ev.find((e) => e.type === 'bail')?.trick?.text ?? '-',
  };
};

/** Det greb, pinden peger på, når den er helt ude. */
const vilHave = ({ x, y, haand }) => {
  const ud = x * (haand ? 1 : -1); // udad til hans egen side
  if (Math.hypot(x, y) < 0.4) return 'Safety';
  if (ud < -0.45) return y > 0.45 ? 'Critical' : y < -0.45 ? 'Japan' : 'Mute';
  if (ud > 0.6 && Math.abs(y) < 0.5) return 'Stale';
  return y > 0 ? 'Nose' : 'Tail';
};

/** Hvad oplevede han? Tiden til landing er den rigtige, målt bagefter, og ikke den, rytteren regnede med. */
const doem = (F, L) => {
  const slut = L.at(-1)?.t ?? 0,
    ned = L.findIndex((q) => q.h);
  if (ned < 0) return { slags: 'intet' };
  const t0 = L[ned].t,
    rest = slut - t0, // så lang tid var der tilbage, da han trykkede
    knap = Math.min(F.hold, rest), // så længe holdt han knappen i luften
    k = L.findIndex((q, j) => j >= ned && q.fat),
    o = { rest, knap, vil: vilHave(F), navn: k < 0 ? null : L[k].navn, frem: k < 0 ? null : L[k].t - t0, holdt: 0 };
  if (X.kort) {
    if (rest < FREM + UD) return { ...o, slags: 'for sent' };
    return k < 0
      ? { ...o, slags: 'aldrig', hvorfor: 'han slap knappen, før hånden var fremme' }
      : { ...o, slags: 'ok' };
  }
  if (k < 0 || o.frem > FREM + 0.001) {
    // Der skal være tid til at nå skien og stadig have noget ud af det
    if (rest < FREM + UD - 0.1 || knap < FREM) return { ...o, slags: k < 0 ? 'for sent' : 'ok' };
    const V = L.slice(ned, k < 0 ? undefined : k).filter((q) => q.h && slut - q.t > UD),
      n = V.length || 1,
      raekker = V.filter((q) => q.raek > 0);
    const d = Math.min(...raekker.map((q) => q.d), 9);
    return {
      ...o,
      slags: k < 0 ? 'aldrig' : 'sent',
      hvorfor:
        raekker.length > n * 0.5
          ? `nåede kun ${f(d * 100, 0)} cm fra`
          : V.filter((q) => q.raek === 0 && q.aaben < 9 && q.aaben < 0.05).length > n * 0.3
            ? 'venter på rotationen'
            : V.some((q) => q.raek === 0 && slut - q.t - q.left > 0.2)
              ? 'tror, han lander'
              : 'venter på tiden',
    };
  }
  // hvor længe sad hånden, og hvor længe burde den?
  const til = Math.min(t0 + F.hold, slut - UD),
    burde = L.filter((q, j) => j >= k && q.t < til);
  o.holdt = L.filter((q) => q.fat).length / 120;
  o.andel = burde.length ? burde.filter((q) => q.fat).length / burde.length : 1;
  const tab = L.findIndex((q, j) => j > k && !q.fat && L[j - 1].fat && q.h && q.t < til - 0.02);
  if (tab < 0) return { ...o, slags: 'ok' };
  const a = L[tab - 1];
  return {
    ...o,
    slags: 'tabt',
    efter: a.t - L[k].t,
    foer: slut - a.t,
    hvorfor:
      L[tab].glap && !L[tab - 1].glap
        ? `revet af, ${f(a.f, 0)} N`
        : a.aaben < 0.05
          ? 'rotationen'
          : slut - a.t - a.left > 0.15
            ? `tror, han lander om ${f(a.left)} s`
            : 'tiden',
  };
};

const S = {},
  AARSAG = {},
  tael = (o, k, b) => {
    const q = (o[k] ??= [0, 0]);
    q[1]++;
    if (b) q[0]++;
  };
if (X.fil) writeFileSync(X.fil, '');
let nr = 0,
  forsoeg = 0;
const alt = { fat: [0, 0], blev: [0, 0], ret: [0, 0], hel: [0, 0], land: [0, 0], andel: [] };
for (const [h, { navn, sp }] of steder().entries()) {
  if (!new RegExp(hop).test(navn)) continue;
  s0 = ((X.fro ?? 1) * 7919 + h * 104729) % 2147483647;
  for (let q = 0; q < 9; q++) rnd();
  for (let q = 0; q < +N; q++) {
    const F = nytForsoeg(q),
      id = nr++;
    if (X.kort) {
      F.hold = 0.12 + 0.33 * ((q * 0.618) % 1);
      F.tryk = Math.max(0.1, F.tryk);
    }
    if (X.kun !== undefined && X.kun !== id) continue;
    const K = koer(sp, F, !X.uden, X.spor),
      D = doem(F, K.L);
    forsoeg++;
    if (X.fil)
      appendFileSync(
        X.fil,
        JSON.stringify({
          id: `${bane} ${navn} ${q}`,
          ...F,
          ...D,
          landet: K.ok,
          txt: K.txt,
          luft: K.L.length / 120,
          slutrest: K.L.findLast((q) => q.left > 0.05)?.rest,
          ...(K.kant && { kant: K.kant }),
        }) + '\n',
      );
    tael(alt, 'land', K.ok);
    const s = (S[F.dir] ??= { fat: [0, 0], blev: [0, 0], land: [0, 0] });
    tael(s, 'land', K.ok);
    if (['ok', 'tabt', 'sent', 'aldrig'].includes(D.slags)) {
      const fat = D.slags === 'ok' || D.slags === 'tabt';
      tael(alt, 'fat', fat);
      tael(s, 'fat', fat);
      tael(alt, 'hel', D.slags === 'ok' && D.navn === D.vil);
      if (fat) {
        tael(alt, 'blev', D.slags === 'ok');
        tael(alt, 'ret', D.navn === D.vil);
        tael(s, 'blev', D.slags === 'ok');
        alt.andel.push(D.andel ?? 1);
      }
      if (D.hvorfor) {
        const a = `${D.slags}: ${D.hvorfor.replace(/[\d.,]+/g, '#')}`;
        AARSAG[a] = (AARSAG[a] ?? 0) + 1;
      }
    }
    if (X.v || X.spor || (D.hvorfor && !X.stille))
      console.log(
        `${String(id).padStart(3)} ${navn} | ${F.dir.padEnd(5)} ${f(F.amp)} skæv ${f(F.skaev, 0)}° | tryk ${f(F.tryk)} pind ${f(F.x, 1)}/${f(F.y, 1)} ${F.haand ? 'højre' : 'venstre'}, ${f(D.rest)} s tilbage, holder ${F.hold > 8 ? 'til landing' : f(F.hold)} | ${D.navn ?? '-'}${D.navn && D.navn !== D.vil ? ` (ville have ${D.vil})` : ''} ${D.frem === null || D.frem === undefined ? '' : `efter ${f(D.frem)}`} holdt ${f(D.holdt ?? 0)} | ${D.slags.toUpperCase()}${D.hvorfor ? `: ${D.hvorfor}` : ''}${D.slags === 'tabt' ? ` (${f(D.efter)} s inde, ${f(D.foer)} s før sneen)` : ''} | ${K.ok ? K.txt : 'STYRT ' + K.why}`,
      );
  }
}
const pc = ([a, b]) => `${a}/${b} (${f((100 * a) / Math.max(1, b), 0)} %)`;
console.log(
  Object.entries(S)
    .map(([k, s]) => `  ${k.padEnd(6)} fat ${pc(s.fat)}, blev ${pc(s.blev)}, landet ${pc(s.land)}`)
    .join('\n'),
);
for (const [k, n] of Object.entries(AARSAG).sort((a, b) => b[1] - a[1]))
  console.log(`  ${String(n).padStart(3)} × ${k}`);
console.log(
  `${bane} ${forsoeg} forsøg: tog fat ${pc(alt.fat)}, det rigtige ${pc(alt.ret)}, blev siddende ${pc(alt.blev)}, sad ${f((100 * alt.andel.reduce((a, b) => a + b, 0)) / Math.max(1, alt.andel.length), 0)} % af tiden, landet ${pc(alt.land)}, i orden ${alt.hel.join('/')}`,
);
