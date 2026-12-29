// Bestemmer spilleren selv på rails? Alt måles på skiene og kroppen, aldrig på styringens egne tal.
// node tests/sim/railfri.mjs ski               alle dele        node tests/sim/railfri.mjs ski forbi v     én del med én linje pr. forsøg
// Et femte ord vælger ét rail (0-4). Delene:
//   forbi   uden pind, parallelt 0,6-2,5 m ved siden af: højst 0,2 m mod railet, og aldrig op på det
//   vaek    0-0,3 m skævt og venstre pind til siden fra 10 m før: mindst 85 % af den sideværts flytning, samme styring giver på samme sne uden rail
//   sigter  højst 0,25 m skævt og 2 grader, uden pind: op på railet og glid til enden
//   vinkel  lander på skrå eller på tværs, højre pind i midten: skiene drejer højst 15 grader af sig selv
//   pind    halv pind 30-60 grader, fuld pind 75-105 grader, og de bliver stående, når pinden slippes
//   kast    vredet op eller kastet før railet: slide i den retning
//   af/pop  venstre pind til siden, eller et pop: af i den side inden for 0,6 s uden styrt
//   ende    højre pind holdt ud over enden: han snurrer af
//   skaev   en skæv landing på railet: låsen må ikke redde alt
//   luft    fra hoppet foran ned på et langt rør i landingen: samme regler, og intet træk ved siden af
//   nul     'Rail lock' på 0: ingen hjælp overhovedet
//   indloeb kun til oplysning, ikke med i «alle»: hele turen fra s 190, hvor #linje også styrer op ad hoppet
import { BANER } from '../../src/core/baner.js';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { f, newSim, run, thrower } from './lib.mjs';
const [, , gear = 'ski', del = 'alle', vis = '', kunRail = ''] = process.argv,
  G = 180 / Math.PI,
  sim = newSim({ gear, map: BANER.claw }),
  mat = new Matrix4(),
  wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)),
  snit = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN),
  navn = (rl) => `${rl.o.shape}${rl.tube ? ' rør' : ' boks'}${rl.rampK ? '' : ' ' + f(rl.len, 0) + ' m'}`,
  styrt = (ev) => ev.find((e) => e.type === 'crash'),
  VED_ENDEN = 0.3; // sekunder. Her må han gøre klar til at slippe railet
let ok = 0,
  n = 0;
const tael = (god, tekst) => {
  n++;
  if (god) ok++;
  if (vis || (!god && vis !== 'tal')) console.log(`${god ? 'ok   ' : 'NEJ  '} ${tekst}`);
  return god;
};
/** ramp: true = dem med en snerampe foran, false = de lange rør i en landing, undefined = alle. */
const rails = (ramp) =>
  sim.terrain.rails.filter((r, i) => (kunRail === '' || +kunRail === i) && (ramp === undefined || !!r.rampK === ramp));

/** Punktet p i railets egen ramme ved starten: langs = meter fra enden, side = meter til højre for midten. */
const sted = (rl, p) => {
  const g = rl.seg[0],
    h = Math.hypot(g.dx, g.dz),
    ux = g.dx / h,
    uz = g.dz / h;
  return { langs: (p.x - g.ax) * ux + (p.z - g.az) * uz, side: (p.x - g.ax) * -uz + (p.z - g.az) * ux };
};
/** Det stykke af railet, der er nærmest p. */
const stykke = (rl, p) =>
  rl.seg.reduce(
    (b, q) => {
      const a = Math.abs((p.x - q.ax) * q.dx + (p.y - q.ay) * q.dy + (p.z - q.az) * q.dz - q.l / 2) - q.l / 2;
      return a < b.a ? { a, q } : b;
    },
    { a: 1e9 },
  ).q;
/** Så langt til højre for railet er p dér, hvor han er nu. */
const ud = (rl, p) => {
  const q = stykke(rl, p),
    h = Math.hypot(q.dx, q.dz);
  return ((p.x - q.ax) * -q.dz + (p.z - q.az) * q.dx) / h;
};
/** Så langt inde på railet er p. */
const inde = (rl, p) => {
  const q = stykke(rl, p);
  return q.run + (p.x - q.ax) * q.dx + (p.y - q.ay) * q.dy + (p.z - q.az) * q.dz;
};
/** Skienes vinkel mod railet set oppefra, i grader: 0 = lige frem, 90 = snuderne til højre, -90 = til venstre, 180 = baglæns. */
const vinkel = (rl) => {
  const r = sim.rider,
    q = stykke(rl, r.feet),
    h = Math.hypot(q.dx, q.dz),
    a = new Vector3(),
    b = new Vector3();
  r.skis.forEach((_, i) => a.add(r.skiDir(i, b)));
  return Math.atan2((a.x * -q.dz + a.z * q.dx) / h, (a.x * q.dx + a.z * q.dz) / h) * G;
};
/** Bærer dette rail skiene lige nu? */
const paa = (rl) => sim.rider.railN > 25 && sim.rider.railTouch?.rail === rl;

/**
 * Kør mod et rail. dx = meter til højre for midten, yaw = grader til højre, foer = meter før railet, spil(s, t, m) giver pinden, og m er det, der er målt indtil nu.
 * De lange rør har ingen rampe. Dér slippes han lige over røret i stedet, 9 m inde på det, hvor det er lige, og lidt langsommere, for det går stejlt nedad.
 */
function koer(rl, X = {}) {
  if (!rl.rampK) return slip(rl, { ...X, s: 9, v: (X.v ?? 12) - 2, side: X.dx ?? 0 });
  const { dx = 0, yaw = 0, v = 12, foer = rl.rampK.L + 4 } = X,
    g = rl.seg[0],
    y = (rl.o.yaw ?? 0) / G,
    c = Math.cos(y),
    s0 = Math.sin(y);
  sim.respawn({
    navn: 'rail',
    x: g.ax - s0 * foer + c * dx,
    s: -g.az - c * foer - s0 * dx,
    v,
    yaw: (rl.o.yaw ?? 0) + yaw,
  });
  return foelg(rl, X);
}
/** Slip ham lige over railet med skiene i vinklen th (grader, + = snuderne til højre) og farten v langs det. vs = fart til højre på tværs. */
function slip(rl, X = {}) {
  const { s = rl.rampK ? 1.5 : 9, th = 0, v = 12, vs = 0, over = 0.18, side = 0 } = X,
    r = sim.rider,
    q = rl.seg.find((k) => s <= k.run + k.l) ?? rl.seg.at(-1),
    a = s - q.run,
    h = Math.hypot(q.dx, q.dz),
    fart = new Vector3(q.dx, q.dy, q.dz).multiplyScalar(v).add(new Vector3(-q.dz / h, 0, q.dx / h).multiplyScalar(vs));
  sim.respawn({ navn: 'slip', x: q.ax + q.dx * a, s: -(q.az + q.dz * a), v });
  const op = new Vector3((-q.dx / h) * q.dy, h, (-q.dz / h) * q.dy),
    frem = new Vector3(q.dx, q.dy, q.dz).applyAxisAngle(op, -th / G),
    hoejre = new Vector3().crossVectors(frem, op),
    M = new Quaternion().setFromRotationMatrix(mat.makeBasis(hoejre, op, frem.clone().negate()));
  if (gear === 'board') M.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -r.boardYaw));
  r.place(
    r.pose,
    new Vector3(q.ax + q.dx * a - (q.dz / h) * side, q.ay + q.dy * a + over, q.az + q.dz * a + (q.dx / h) * side),
    M,
    fart,
  );
  return foelg(rl, X);
}
/**
 * Hele vejen fra hoppet foran et af de lange rør, fra s 190. dx = så langt til højre for røret starter han.
 * uden = slå sigtehjælpen fra, mens han kører op ad hoppet, så han letter dér, hvor han selv er kørt hen. Fra kanten er alt slået til igen.
 */
function fraHop(rl, X = {}) {
  const k = sim.terrain.laeber.find((l) => l.o?.midt && Math.abs(l.x0 - rl.seg[0].ax) < 1),
    fuld = sim.tw.railLock;
  sim.respawn({ navn: 'hop', x: rl.seg[0].ax + (X.dx ?? 0), s: 190, v: X.v ?? 16.7 });
  if (X.uden) sim.tw.railLock = 0;
  try {
    return foelg(rl, {
      ...X,
      hver: (s, t, m, L) => {
        if (m.let === undefined && !s.ctrl.grounded && s.rider.feet.z < k.lip.z + 0.5) {
          m.let = L.side;
          m.letT = t;
          m.letV =
            (s.rider.vcom.x * -rl.seg[0].dz + s.rider.vcom.z * rl.seg[0].dx) / Math.hypot(rl.seg[0].dx, rl.seg[0].dz); // hans egen fart til højre
          sim.tw.railLock = fuld;
        }
        X.hver?.(s, t, m, L);
      },
    });
  } finally {
    sim.tw.railLock = fuld;
  }
}
/** Følger ham på og efter railet. t = sekunder fra start, p0 = første gang railet bærer, p1 = sidste gang, spor = skienes vinkel undervejs. */
function foelg(rl, { spil = () => ({}), hver, efter = 1.2, slut = 22, T = 9 }) {
  const m = { p0: null, p1: null, s0: null, s1: null, spor: [], sideMod: 0 },
    r = sim.rider,
    start = Math.abs(sted(rl, r.com).side);
  m.ev = run(sim, T, (s, t) => spil(s, t, m) ?? {}, {
    every: 1 / 120,
    each: (s, t) => {
      const L = sted(rl, r.com);
      m.sideMod = Math.max(m.sideMod, start - Math.abs(L.side));
      if (paa(rl)) {
        const i = inde(rl, r.feet);
        m.p0 ??= t;
        m.s0 ??= i;
        m.p1 = t;
        m.s1 = Math.max(m.s1 ?? 0, i);
        m.spor.push({ t, s: i, th: vinkel(rl), rest: (rl.len - i) / Math.max(1, s.ctrl.speed) });
      }
      hver?.(s, t, m, L);
    },
    stop: (s, t, e) =>
      e.some((q) => q.type === 'crash') ||
      (m.p1 !== null && t - m.p1 > efter && s.ctrl.grounded && s.ctrl.landT > 0.7) ||
      sted(rl, r.com).langs > rl.len + slut,
  });
  m.cr = styrt(m.ev);
  m.enden = m.p0 !== null && !m.cr && m.s1 > rl.len - 0.7;
  m.helt = m.enden && m.s0 < Math.max(2.5, 0.25 * rl.len);
  m.navn = m.ev
    .filter((e) => e.type === 'rail')
    .map((e) => e.trick.text)
    .join(', ');
  // så meget drejer skiene af sig selv, fra lige efter de rammer, til han gør klar til at slippe
  m.land = m.spor.find((q) => q.t >= m.p0 + 0.02)?.th ?? NaN;
  const a = m.spor.filter((q) => q.t > m.p0 + 0.1 && q.rest > VED_ENDEN);
  m.selv = a.length ? Math.max(...a.map((q) => Math.abs(wrap((q.th - m.land) / G)) * G)) : NaN;
  return m;
}
/** Den samme sne uden rail og uden nogen hjælp: rampen ligger der, men der er intet at sigte efter og intet at ramme. */
function udenRail(fn) {
  const T = sim.terrain,
    gemt = T.rails,
    K = gemt.map((r) => r.rampK).filter(Boolean);
  T.rails = [];
  K.forEach((k) => (k.kind = 'sne'));
  try {
    return fn();
  } finally {
    T.rails = gemt;
    K.forEach((k) => (k.kind = 'railramp'));
  }
}
const faldt = (m) => (m.cr ? ', styrt ' + m.cr.why : '');

const DEL = {
  /** Kører han forbi, sker der intet. */
  forbi() {
    for (const rl of rails(true))
      for (const v of [10, 11.5, 12.9])
        for (const d of [-1, 1])
          for (const a of [0.6, 0.8, 1.0, 1.3, 1.7, 2.5]) {
            const m = koer(rl, { dx: d * a, v, slut: 0, efter: 9 });
            tael(
              m.sideMod <= 0.2 && m.p0 === null && !m.cr,
              `${navn(rl)} ${a} m til ${d > 0 ? 'højre' : 'venstre'} ved ${v} m/s: ${f(m.sideMod)} m mod railet${m.p0 !== null ? `, OP PÅ DET efter ${f(m.p0)} s` : ''}${faldt(m)}`,
            );
          }
  },

  /** Rører han venstre pind, vinder pinden. */
  vaek() {
    const A = [];
    for (const rl of rails(true))
      for (const v of [10, 12.9])
        for (const dx of [-0.3, 0, 0.3])
          for (const d of [-1, 1])
            for (const p of [0.35, 0.6, 1]) {
              const tur = () => {
                let fra = null,
                  til = null;
                koer(rl, {
                  dx,
                  v,
                  foer: 20,
                  slut: 0.02 - rl.len,
                  efter: 9,
                  spil: (s) => (sted(rl, s.rider.com).langs > -10 ? { lean: d * p } : {}),
                  hver: (s, t, m, L) => {
                    if (L.langs > -10) fra ??= L.side;
                    til = L.side;
                  },
                });
                return (til - fra) * d;
              };
              const med = tur(),
                uden = udenRail(tur);
              A.push(med / uden);
              tael(
                med >= 0.85 * uden,
                `${navn(rl)} ${v} m/s, ${dx} m skævt, pind ${f(d * p)}: ${f(med)} m til siden mod ${f(uden)} m uden rail (${f((med / uden) * 100, 0)} %)`,
              );
            }
    console.log(`     i snit ${f(snit(A) * 100, 0)} % af flytningen uden rail, værst ${f(Math.min(...A) * 100, 0)} %`);
  },

  /** Et godt, lige indløb uden pind: op og hele vejen. */
  sigter() {
    let op = 0,
      helt = 0,
      k = 0;
    for (const rl of rails(true))
      for (const v of [10, 11.5, 12.9])
        for (const dx of [-0.25, 0, 0.25])
          for (const yaw of [-2, 0, 2]) {
            const m = koer(rl, { dx, yaw, v });
            k++;
            if (m.p0 !== null) op++;
            if (m.helt) helt++;
            tael(
              m.helt,
              `${navn(rl)} ${v} m/s, ${dx} m skævt, ${yaw}°: ${m.p0 === null ? 'aldrig op på det' : `fra ${f(m.s0, 1)} til ${f(m.s1, 1)} af ${f(rl.len, 1)} m «${m.navn}»`}${faldt(m)}`,
            );
          }
    console.log(
      `     op på railet ${op}/${k} (${f((op / k) * 100, 0)} %, krav 95), til enden ${helt}/${k} (${f((helt / k) * 100, 0)} %, krav 90)`,
    );
  },

  /** Den vinkel, han lander med, beholdes. */
  vinkel() {
    const D = [];
    for (const rl of rails())
      for (const th of [-135, -90, -65, -45, -25, 0, 25, 45, 65, 90, 135, 180]) {
        if (rl.hw < 0.1 && th === 180) continue; // med fødderne i normal afstand falder han ned over et tyndt rør, så lige på det kører han selv op
        const m = rl.hw < 0.1 && th === 0 ? koer(rl, { v: 12 }) : slip(rl, { th, v: rl.rampK ? 12 : 14 });
        if (m.selv === m.selv) D.push(m.selv);
        tael(
          m.selv <= 15 && m.s1 > rl.len * 0.75 && !m.cr,
          `${navn(rl)} landet ${f(m.land, 0)}° (sluppet ${th}°): drejer højst ${f(m.selv, 0)}° af sig selv, til ${f(m.s1, 1)} af ${f(rl.len, 1)} m${faldt(m)}`,
        );
      }
    console.log(`     drejer af sig selv i snit ${f(snit(D), 0)}°, værst ${f(Math.max(...D), 0)}°`);
  },

  /** Højre pind drejer skiene trinløst, og de bliver stående, når den slippes. */
  pind() {
    for (const rl of rails())
      for (const v of [10, 12.9])
        for (const p of [-1, -0.5, 0.5, 1]) {
          const m = koer(rl, {
              v,
              spil: (s, t, q) => (q.p0 !== null && t > q.p0 + 0.1 && t < q.p0 + 0.62 ? { tx: p } : {}),
            }),
            a = m.spor.filter((q) => q.t > m.p0 + 0.47 && q.t < m.p0 + 0.62 && q.rest > VED_ENDEN),
            b = m.spor.filter((q) => q.t > m.p0 + 0.7 && q.rest > VED_ENDEN),
            th = snit(a.map((q) => q.th)) * Math.sign(p),
            efter = b.length ? Math.max(...b.map((q) => Math.abs(wrap((q.th - th * Math.sign(p)) / G)) * G)) : NaN,
            [lo, hi] = Math.abs(p) > 0.8 ? [75, 105] : [30, 60];
          tael(
            th >= lo && th <= hi && efter <= 15 && !m.cr,
            `${navn(rl)} ${v} m/s, højre pind ${p}: ${f(th, 0)}° (skal ${lo}-${hi}), flytter sig ${f(efter, 0)}° efter slip${faldt(m)}`,
          );
        }
  },

  /** Vredet op eller kastet før railet: slide i den retning, også på en boks. */
  kast() {
    const K = (d, amp) => thrower(d > 0 ? 'spin' : 'left', 0.2, amp, { kind: 'railramp', wind: 0.8 }),
      // vrider op fra et bestemt tidspunkt før kanten og holder pinden dér, til han har stået lidt på railet
      hold = (d, fra, til) => {
        let on = false;
        return (s, t, m) => ((on ||= s.ctrl.lip?.t < fra) && (m.p0 === null || t < m.p0 + til) ? { tx: d } : {});
      },
      H = [
        [
          'kast og slip',
          (d) => {
            const k = K(d, 1);
            return (s, t, m) => (m.p0 === null ? k(s) : {});
          },
        ],
        [
          'halvt kast',
          (d) => {
            const k = K(d, 0.6);
            return (s, t, m) => (m.p0 === null ? k(s) : {});
          },
        ],
        [
          'kast og hold',
          (d) => {
            const k = K(d, 1);
            return (s, t, m) => (m.p0 === null ? k(s) : t < m.p0 + 0.5 ? { tx: d } : {});
          },
        ],
        ['vredet op og holdt', (d) => hold(d, 0.8, 0.5)],
        ['sent, på kanten', (d) => hold(d, 0.12, 0.4)],
      ];
    for (const rl of rails(true))
      for (const v of [10, 12.5])
        for (const [hvad, lav] of H)
          for (const d of [-1, 1]) {
            const m = koer(rl, { v, spil: lav(d) }),
              a = m.spor
                .filter((q) => q.t > m.p0 + 0.3 && q.rest > VED_ENDEN)
                .map((q) => wrap((q.th * d - 90) / G) * G + 90),
              th = snit(a);
            tael(
              m.p0 !== null && th > 60 && th < 120 && !m.cr,
              `${navn(rl)} ${v} m/s, ${hvad} mod ${d > 0 ? 'højre' : 'venstre'}: ${m.p0 === null ? 'ramte ikke railet' : `${f(th, 0)}° den vej, til ${f(m.s1, 1)} af ${f(rl.len, 1)} m «${m.navn}»`}${faldt(m)}`,
            );
          }
  },

  /** Venstre pind til siden: han glider af i den side. */
  af() {
    for (const rl of rails())
      for (const [start, tx] of [
        ['50-50', 0],
        ['snuder til højre', 1],
        ['snuder til venstre', -1],
      ])
        for (const p of [-1, -0.6, 0.6, 1]) {
          let t0 = null;
          const m = koer(rl, {
              v: 12,
              efter: 1.3,
              spil: (s, t, q) => {
                if (q.p0 === null || t < q.p0 + 0.1) return {};
                if (t < q.p0 + 0.65) return { tx: t < q.p0 + 0.55 ? tx : 0 };
                t0 ??= t;
                return t < t0 + 0.6 ? { lean: p } : {};
              },
            }),
            tid = m.p1 - t0,
            side = ud(rl, sim.rider.com) * Math.sign(p);
          tael(
            t0 !== null && tid < 0.6 && side > 0.2 && !m.cr,
            `${navn(rl)} ${start}, venstre pind ${p}: ${t0 === null ? 'var aldrig på det' : `af efter ${f(tid)} s, ${f(side, 1)} m ude til den side`}${faldt(m)}`,
          );
        }
  },

  /** Et pop med L1/X: han hopper af, når han vil. */
  pop() {
    for (const rl of rails())
      for (const [start, tx] of [
        ['50-50', 0],
        ['snuder til højre', 1],
        ['snuder til venstre', -1],
      ])
        for (const lean of [-0.6, 0, 0.6])
          for (const naar of [0.35, 0.75]) {
            let t0 = null;
            const m = koer(rl, {
                v: 12,
                efter: 1.3,
                spil: (s, t, q) => {
                  if (q.p0 === null || t < q.p0 + 0.05) return {};
                  const u = t - q.p0 - naar;
                  if (u < 0) return { tx };
                  if (u < 0.15) return { crouch: 1 };
                  t0 ??= t;
                  return t < t0 + 0.3 ? { lean } : {};
                },
              }),
              tid = m.p1 - t0;
            tael(
              t0 !== null && tid < 0.6 && !m.cr,
              `${navn(rl)} ${start}, pop ${f(naar)} s inde${lean ? ` med venstre pind ${lean}` : ''}: ${t0 === null ? 'var aldrig på det' : `sidste gang på railet ${f(tid)} s efter`}${faldt(m)}`,
            );
          }
  },

  /** Holdes højre pind ud over enden, snurrer han af i stedet for at blive rettet lige. På tværs er 90 grader, så 90 out ender på 180 og 270 out på 360. */
  ende() {
    let stor = 0,
      k = 0;
    for (const rl of rails())
      for (const v of [11, 12.9])
        for (const d of [-1, 1]) {
          let drejet = 0,
            foer = null,
            nede = false;
          const m = koer(rl, {
            v,
            slut: 40,
            spil: (s, t, q) => (q.p0 !== null && t > q.p0 + 0.2 && !nede ? { tx: d } : {}),
            hver: (s, t, q) => {
              const a = Math.atan2(s.ctrl.skiF.x, -s.ctrl.skiF.z);
              if (q.p0 !== null && t > q.p1 + 0.1 && s.ctrl.grounded && s.ctrl.load > 0.3) nede = true;
              if (foer !== null && q.p0 !== null && !nede) drejet += wrap(a - foer) * G * d;
              foer = a;
            },
          });
          k++;
          if (drejet > 315 && !m.cr) stor++;
          tael(
            m.enden && drejet > 150,
            `${navn(rl)} ${v} m/s, holdt til ${d > 0 ? 'højre' : 'venstre'}: drejede ${f(drejet, 0)}° i alt, fra han ramte railet, til han landede${m.enden ? '' : ', nåede ikke enden'}${faldt(m)}`,
          );
        }
    console.log(`     270 out i ${stor}/${k}`);
  },

  /** Lander han med fart på tværs, må låsen redde lidt, men ikke det hele. */
  skaev() {
    const T = {};
    for (const rl of rails())
      for (const vs of [0.2, 0.6, 1, 1.5])
        for (const d of [-1, 1]) {
          const m = slip(rl, { vs: vs * d, v: rl.rampK ? 12 : 14 }),
            q = (T[vs] ??= [0, 0, 0]);
          q[0]++;
          if (m.enden) q[1]++;
          if (m.cr) q[2]++;
          tael(
            vs > 0.9 ? !m.enden : vs < 0.3 ? m.enden : true,
            `${navn(rl)} ${f(vs * d, 1)} m/s på tværs: til ${f(m.s1, 1)} af ${f(rl.len, 1)} m${faldt(m)}`,
          );
        }
    console.log(
      '     blev på hele vejen: ' +
        Object.entries(T)
          .map(([v, q]) => `${v} m/s på tværs ${q[1]}/${q[0]}${q[2] ? ` (${q[2]} styrt)` : ''}`)
          .join(', '),
    );
  },

  /** Fra hoppet foran ned på et langt rør. */
  luft() {
    for (const rl of rails(false)) {
      const del1 = [ok, n];
      for (const v of [16.2, 16.7, 17.2])
        for (const dx of [-0.2, 0, 0.2]) {
          const m = fraHop(rl, { dx, v });
          tael(
            m.enden && Math.abs(m.land) < 15 && m.selv <= 15,
            `${navn(rl)} lige på, ${v} m/s, ${dx} m skævt: ${m.p0 === null ? 'ramte ikke røret' : `landet ${f(m.land, 0)}° ${f(m.s0, 1)} m inde, drejer højst ${f(m.selv, 0)}° af sig selv, til ${f(m.s1, 1)} af ${f(rl.len, 1)} m «${m.navn}»`}${faldt(m)}`,
          );
        }
      const del2 = [ok, n];
      for (const v of [16.2, 17.2])
        for (const d of [-1, 1])
          for (const a of [0.8, 1.0, 1.3, 1.7, 2.5]) {
            let mod = 0;
            // Trækkes han? Han må gerne følge sin egen retning fra kanten, men ikke ende tættere på røret end den
            const m = fraHop(rl, {
              dx: d * a,
              v,
              uden: true,
              slut: 0,
              hver: (s, t, q, L) => {
                if (q.let !== undefined) mod = Math.max(mod, d * (q.let + q.letV * (t - q.letT) - L.side));
              },
            });
            tael(
              m.let !== undefined && mod <= 0.2 && m.p0 === null && !m.cr,
              `${navn(rl)} ved siden af, ${v} m/s, letter ${f(m.let)} m til højre: trækkes ${f(mod)} m mod røret${m.p0 !== null ? ', OP PÅ DET' : ''}${faldt(m)}`,
            );
          }
      const del3 = [ok, n];
      for (const dir of ['spin', 'left'])
        for (const amp of [0.2, 0.25, 0.3, 0.35, 0.4, 0.5])
          for (const tau of [0.25, 0.32]) {
            let drejet = 0,
              foer = null;
            const k = thrower(dir, tau, amp),
              m = fraHop(rl, {
                spil: (s, t, q) => (q.p0 === null ? k(s) : {}),
                hver: (s, t, q) => {
                  const a = Math.atan2(s.ctrl.skiF.x, -s.ctrl.skiF.z);
                  if (foer !== null && q.p0 === null) drejet += wrap(a - foer) * G * (dir === 'spin' ? 1 : -1);
                  foer = a;
                },
              });
            tael(
              m.enden && m.selv <= 15,
              `${navn(rl)} kast ${dir} ${f(amp)} sluppet ${f(tau)} s før kanten: ${m.p0 === null ? 'ramte ikke røret' : `drejet ${f(drejet, 0)}°, landet ${f(m.land, 0)}°, drejer højst ${f(m.selv, 0)}° af sig selv, til ${f(m.s1, 1)} af ${f(rl.len, 1)} m «${m.navn}»`}${faldt(m)}`,
            );
          }
      console.log(
        `     ${navn(rl)}: lige på ${del2[0] - del1[0]}/${del2[1] - del1[1]}, ved siden af ${del3[0] - del2[0]}/${del3[1] - del2[1]}, kast ${ok - del3[0]}/${n - del3[1]}`,
      );
    }
  },

  /** Skyderen på 0: han kører lige frem, også når han næsten rammer. */
  nul() {
    const fuld = sim.tw.railLock;
    sim.tw.railLock = 0;
    for (const rl of rails(true))
      for (const v of [10, 12.9])
        for (const dx of [-0.3, -0.15, 0.15, 0.3]) {
          const m = koer(rl, { dx, v, slut: -rl.len, efter: 9 });
          tael(
            m.sideMod <= 0.05 && !m.cr,
            `${navn(rl)} ${v} m/s, ${dx} m skævt: ${f(m.sideMod)} m mod railet${faldt(m)}`,
          );
        }
    sim.tw.railLock = fuld;
  },
};
/** Til oplysning: her er al hjælp slået til fra s 190. Op ad hoppet er det #linje i controller.js, der styrer, og ikke hjælpen omkring rails. */
function indloeb() {
  for (const rl of rails(false))
    for (const d of [-1, 1])
      for (const a of [0.4, 0.8, 1.2, 1.5, 1.8, 2.5]) {
        const m = fraHop(rl, { dx: d * a, slut: 0 });
        console.log(
          `     ${navn(rl)} startet ${f(a * d, 1)} m til højre: letter ${f(m.let)} m til højre${m.p0 !== null ? ' og lander på røret' : ''}${faldt(m)}`,
        );
      }
}
if (del === 'indloeb') indloeb();
for (const [k, fn] of Object.entries(DEL)) {
  if (del !== 'alle' && !del.split(',').includes(k)) continue;
  const a = ok,
    b = n;
  fn();
  console.log(`${gear} ${k}: ${ok - a}/${n - b}`);
}
if (del === 'alle' || del.includes(',')) console.log(`railfri ${gear}: ${ok}/${n}`);
