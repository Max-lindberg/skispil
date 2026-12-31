// Mærket (↓ og ↑): kører han med den valgte fart fra første øjeblik, står han roligt og i balance, og bliver han stående uden styring?
// node tests/sim/maerke.mjs ski 9.81            starten på 12 steder ved 7 farter. Tilføj «v» for at se alle linjer, og en del af et steds navn for kun at prøve det
// node tests/sim/maerke.mjs ski 9.81 switch     det samme med halerne forrest. Han skal blive ved med at køre switch, til han letter
// node tests/sim/maerke.mjs ski gemt            tallene bag: trin, loft, gemte mærker, ødelagte værdier, switch og en bane, der er bygget om
import { Vector3 } from 'three';
import { DEFAULT_MAP, ballistic } from '../../src/core/terrain.js';
import { bakke, f, newSim, run } from './lib.mjs';

const [, , gear = 'ski', del = '9.81', ...rest] = process.argv,
  vis = rest.includes('v'),
  sw = rest.includes('switch'),
  kun = rest.find((a) => a !== 'v' && a !== 'switch'),
  M = await import('../../src/core/maerke.js').catch(() => null),
  LOFT = M?.LOFT ?? 120;
let ok = 0,
  n = 0,
  bremset = 0;
/** Én linje pr. krav. Ordet STYRT tæller som fejl i run.mjs. */
const say = (god, navn, t) => {
  n++;
  if (god) ok++;
  if (!god || vis) console.log(`${god ? 'godt ' : 'STYRT'} ${navn}: ${t}`);
};

// ------------------------------------------------------------------ starten
function starter(G) {
  const park = newSim({ gear, tw: { gravity: G } }),
    skraa = newSim({ gear, tw: { gravity: G }, map: bakke(28, 400) }),
    STED = [
      ['fladt', park, -33, 455, 0],
      ['stejlt, 28 grader', park, -33, 212, 0],
      ['på tværs mod højre', skraa, -60, 60, 60],
      ['på tværs mod venstre', skraa, 60, 60, -60],
      ['helt på tværs', skraa, -60, 60, 90],
      // Pudderet er fuldt af buler og træer. Her er linjerne nogenlunde jævne og fri, så det er starten, der måles
      ['pudder', park, -51, 345, 0],
      ['pudder på skrå', park, 66, 190, -40],
      ...park.terrain.kickers.map((k) => [`15 m før ${k.P.navn}`, park, k.x0 - k.n * 15, k.s0 - k.c * 15, k.o.yaw, k]),
      ...park.terrain.kickers
        .filter((k) => k.P.navn === 'XXL')
        .map((k) => ['på vej op ad XXL', park, k.x0 + k.n * k.L * 0.3, k.s0 + k.c * k.L * 0.3, k.o.yaw, k]),
    ];
  for (const [navn, sim, x, s, yaw, k] of STED)
    if (!kun || navn.includes(kun)) for (const v of [0, 10, 20, 40, 60, 80, LOFT]) start(sim, navn, x, s, yaw, k, v, G);
}

const RO = 0.35, // sekunder, hvor starten skal være rolig
  RET = 60, // grader. Så langt må skiene højst pege fra farten i den rolige start. Fra stilstand på tværs af en stejl bakke glider han først skråt ned, også forlæns (op til ca. 40 grader over 1,2 m/s), og 90 er på tværs
  HOLDT = { brake: 1, lean: 0.6, tx: 1, ty: -1, crouch: 1 },
  S1 = {},
  S2 = {},
  F = new Vector3(),
  W = new Vector3(),
  U = new Vector3(),
  Q = new Vector3();

/** Måler fra det øjeblik, den laves: farten 0,1 s efter og roen de første 0,35 s. `foelg` kaldes efter hvert fysikskridt. */
function maaler({ rider: r, ctrl: c, terrain: T }, G) {
  const nu = () => {
      // farten langs sneen. Strækker han benene, bevæger kroppen sig også op eller ned, og det er ikke fart
      W.copy(r.vcom).addScaledVector(c.n, -r.vcom.dot(c.n));
      const v = W.length();
      return { v: v * 3.6, fald: v > 0.1 ? -W.y / v : null }; // så stejlt går det ned den vej, han bevæger sig. På tværs glider han også sidelæns
    },
    p = [nu()],
    m = { v: p[0].v, op: 0, ned: 99, vip: 0, fra: 0, err: 0 };
  // ændringen i fart på de 0,1 s, når tyngdens træk langs sneen er regnet fra (km/t)
  m.tab = () => {
    if (!p[1]) return -99;
    const b = p[1].fald ?? 0;
    return p[1].v - p[0].v - (((p[0].fald ?? b) + b) / 2) * G * 0.36;
  };
  m.tekst = () =>
    `efter 0,1 s ${f(m.tab(), 1)}, tryk ${f(m.ned, 1)}-${f(m.op, 1)} g, vipper ${f(m.vip, 1)} rad/s, ${f(m.err, 0)} grader fra balancen`;
  m.foelg = (t) => {
    if (!p[1] && t >= 0.1) p.push(nu());
    if (t <= 0 || t > RO) return;
    const v = r.vcom.length();
    F.copy(v > 0.3 ? r.vcom : c.f).normalize();
    T.sample(r.feet.x + F.x * 0.5, r.feet.z + F.z * 0.5, S1);
    T.sample(r.feet.x - F.x * 0.5, r.feet.z - F.z * 0.5, S2);
    const krum = -(S1.nx - S2.nx) * F.x - (S1.ny - S2.ny) * F.y - (S1.nz - S2.nz) * F.z;
    W.copy(r.wb).addScaledVector(c.n, -r.wb.dot(c.n)); // at dreje om sneens egen akse er at svinge, ikke at vippe
    m.op = Math.max(m.op, c.load);
    m.ned = Math.min(m.ned, c.load);
    m.vip = Math.max(m.vip, W.length());
    m.fra = Math.max(m.fra, Math.abs(c.load - Math.max(0, c.n.y + (krum * v * v) / G))); // langt fra det tryk, sneens form selv giver ved den fart
    m.err = Math.max(m.err, (c.err ?? 0) * 57.3);
  };
  return m;
}

/**
 * Kører han den vej, mærket siger: med snuderne forrest, eller halerne i switch? Det gælder, til han letter første gang, og kun mens han kører mærkets vej.
 * Fra stilstand på vej op ad et hop glider han baglæns ned, og så vender det med rette.
 */
function vender({ rider: r, ctrl: c }, yaw) {
  const a = (yaw * Math.PI) / 180,
    skal = sw ? -1 : 1,
    q = { ret: 0, forkert: 0, luft: false };
  q.foelg = (t) => {
    if (!c.grounded && c.airT > 0.15) q.luft = true;
    if (q.luft || !c.grounded || t <= 0) return;
    U.copy(r.vcom).addScaledVector(c.n, -r.vcom.dot(c.n));
    const v = U.length();
    if (v < 1.2 || U.x * Math.sin(a) - U.z * Math.cos(a) <= 0) return; // under 1,2 m/s læser styringen heller ikke retningen
    if (c.sw !== skal) q.forkert++;
    if (t > RO) return;
    Q.copy(c.skiF).addScaledVector(c.n, -c.skiF.dot(c.n)).normalize();
    q.ret = Math.max(q.ret, Math.acos(Math.max(-1, Math.min(1, (skal * Q.dot(U)) / v))) * 57.3);
  };
  q.tekst = () =>
    `${sw ? 'halerne' : 'snuderne'} forrest${q.forkert ? `, men vendt i ${f(q.forkert / 480, 2)} s` : ''}, skiene højst ${f(q.ret, 0)} grader fra farten`;
  return q;
}

function start(sim, navn, x, s, yaw, k, v, G) {
  run(sim, 0.1, () => HOLDT); // man trykker ofte △, mens man stadig holder på knapperne fra forsøget før
  sim.respawn({ navn: 'Marker', x, s, yaw, v: v / 3.6, fart: v / 3.6, sw });
  const t0 = sim.time,
    m = maaler(sim, G),
    vej = vender(sim, yaw),
    cr = run(sim, 3, () => ({}), {
      every: 1 / 480,
      stop: (q, t, e) => e.some((z) => z.type === 'crash'),
      each: (q, t) => (m.foelg(t), vej.foelg(t)),
    }).find((e) => e.type === 'crash'),
    tid = sim.time - t0,
    h = k ? fald(sim, x, s, k, v / 3.6, G) : 0;
  // Så meget må trykket svinge i forhold til hans vægt. Fra stilstand flytter han en tredjedel af den fra det ene ben til det andet. Ved lav tyngde regnes med jordens, for hans vægt er lille, men benene er de samme
  const mer = 0.45 * Math.max(1, 9.81 / G);
  let fart = v ? Math.abs(m.tab()) <= 1 : m.tab() <= 1, // fra stilstand kan kanterne holde ham, og så får han ikke hele tyngdens træk. Han må bare ikke blive skubbet i gang
    rolig = m.fra <= mer && m.ned >= 0.15 && m.vip <= 0.8 && m.err <= 20, // et tryk på 0 betyder, at han hænger over sneen eller bliver kastet op
    K = null;
  // Er bakken urolig dér, eller bremser luft og sne meget, afgør kontrollen det: starten må ikke være dårligere end for én, der kommer kørende til samme sted med samme fart
  if ((!fart || !rolig) && (K = koerende(sim, x, s, yaw, v, G))) {
    if (!fart && (fart = m.tab() <= 1 && m.tab() >= K.tab() - 0.5)) bremset++;
    rolig ||=
      m.op <= K.op + mer &&
      m.ned >= Math.min(K.ned, Math.max(0.15, K.ned - mer)) &&
      m.vip <= Math.max(0.8, K.vip + 0.3) &&
      m.err <= Math.max(20, K.err + 5);
  }
  const fejl = [
    !(fart && Math.abs(m.v - v) < 0.5) && 'farten',
    !rolig && 'uro',
    cr && h <= 1.5 && 'styrt',
    (vej.forkert || vej.ret > RET) && 'vendt',
  ].filter(Boolean);
  say(
    !fejl.length,
    `${navn}, ${v} km/t${sw ? ', switch' : ''}`,
    `viser ${f(m.v, 1)}, ${m.tekst()}, ${f(m.fra)} g fra bakkens eget, ${vej.tekst()}${K ? ` | én, der kommer kørende: ${K.tekst()}` : ''}${k ? ` | hoppet svarer til et fald på ${f(h, 1)} m` : ''}${cr ? ` | faldt (${cr.why}) efter ${f(tid, 1)} s` : ''}${fejl.length ? ` <- ${fejl.join(', ')}` : ''}`,
  );
}

/** Kontrollen: én, der starter 10 m længere oppe og kommer kørende til stedet med samme fart, retning og stilling (forlæns eller switch). Svarer null, hvis det ikke kan lade sig gøre (fra stilstand kommer ingen kørende). */
function koerende(sim, x, s, yaw, v, G) {
  const { ctrl: c, rider: r } = sim,
    a = (yaw * Math.PI) / 180,
    ux = Math.sin(a),
    us = Math.cos(a);
  let v0 = v,
    y0 = yaw,
    dx = 0,
    vej = 10;
  for (let om = 0; om < 14 && vej > 2; om++) {
    sim.respawn({
      navn: '',
      x: x - ux * vej + us * dx,
      s: s - us * vej - ux * dx,
      yaw: y0,
      v: v0 / 3.6,
      fart: v0 / 3.6,
      sw,
    });
    let m = null,
      t0 = 0,
      side = 0,
      kurs = 0;
    run(sim, 6, () => ({}), {
      every: 1 / 480,
      stop: (q, t) => c.crashed || (m && t - t0 > RO),
      each: (q, t) => {
        const px = r.feet.x - x,
          ps = -r.feet.z - s;
        if (!m && px * ux + ps * us >= 0) {
          m = maaler(sim, G);
          t0 = t;
          side = px * us - ps * ux;
          kurs = (Math.atan2(c.travel.x, -c.travel.z) * 180) / Math.PI;
        }
        m?.foelg(t - t0);
      },
    });
    if (!m) return null;
    // Er han i luften, når der måles, er der intet at sammenligne med. Så starter han tættere på (Small ligger lige under toppen, og ved 120 km/t letter han over knækket)
    if (m.ned <= 0.02 && vej > 3) {
      vej *= 0.6;
      continue;
    }
    if (Math.abs(m.v - v) < 0.6 && Math.abs(side) < 0.3 && Math.abs(kurs - yaw) < 1.5) return m;
    if (!v0 && m.v > v) vej *= 0.7; // ned ad en stejl bakke giver 10 m for meget fart
    v0 = Math.max(0, v0 + (v - m.v) * 0.8);
    dx -= side * 0.4; // blødt, for ved lav tyngde rammer han 20 cm forskelligt fra gang til gang
    y0 += (yaw - kurs) * 0.4;
  }
  return null;
}

/** Så højt et fald svarer landingen til, hvis en rigtig skiløber kørte lige ud herfra. Over 1,5 m er for meget for benene (samme grænse, som når man bygger hop). */
function fald(sim, x, s, k, v, G) {
  const T = sim.terrain,
    vej = k.L + Math.hypot(k.x0 - x, k.s0 - s) * (s < k.s0 ? 1 : -1),
    v2 = v * v + 2 * G * (T.height(x, -s) - k.lipY) - 2 * (G * 0.065 + 0.0036 * v * v) * vej;
  if (v2 < 4) return 0; // når ikke op over kanten
  const th = (k.P.angle * Math.PI) / 180,
    u = Math.sqrt(v2 * (9.81 / G)); // samme bane som ved jordens tyngde med denne fart
  return ballistic(
    T,
    { x: k.lip.x, y: k.lip.y + 0.05, z: k.lip.z },
    { x: k.n * u * Math.cos(th), y: u * Math.sin(th), z: -k.c * u * Math.cos(th) },
  ).efh;
}

// ------------------------------------------------------------------ det, der gemmes
function gemt() {
  const sim = newSim({ gear }),
    saa = (fart) => sim.respawn({ navn: 'p', x: -33, s: 212, yaw: 0, v: fart, fart }), // en tom, stejl del af pisten
    kmt = () => sim.rider.vcom.length() * 3.6;
  saa(25);
  const a = sim.marker();
  sim.respawn(a);
  say(Math.abs(kmt() - 90) < 1, 'mærket husker farten', `sat ved 90 km/t, starter med ${f(kmt(), 1)}`);
  if (!M) return say(false, 'mærket gemmes', 'der er ingen kode til det');
  const { TRIN, find, gem, laes, nyt, saetFart, skru } = M,
    xxl = DEFAULT_MAP.spawns.find((q) => q.navn === 'XXL');
  say(
    TRIN === 2 && LOFT >= xxl.v * 3.6,
    'trin og loft',
    `trin ${TRIN} km/t, loft ${LOFT} km/t, XXL starter med ${f(xxl.v * 3.6, 0)}`,
  );
  const m = nyt(sim),
    trin = [];
  saetFart(m, 37);
  for (const d of [1, 1, -1, -1, -1]) trin.push((skru(m, d), M.kmt(m)));
  saetFart(m, 0);
  trin.push((skru(m, -1), M.kmt(m)));
  saetFart(m, LOFT);
  trin.push((skru(m, 1), M.kmt(m)));
  say(
    trin.join() === [38, 40, 38, 36, 34, 0, LOFT].join(),
    'skrues i lige tal og stopper ved enderne',
    `37 → ${trin.slice(0, 5).join(', ')}, bunden ${trin[5]}, toppen ${trin[6]}`,
  );

  // gem, luk, åbn: alt er der igen
  const L = [];
  saa(12);
  const eget = nyt(sim);
  gem(L, eget, null);
  saetFart(eget, 64);
  const igen = laes(JSON.parse(JSON.stringify(L))),
    g = find(igen, sim.terrain);
  sim.respawn(g ?? undefined);
  say(
    !!g &&
      Math.abs(kmt() - 64) < 0.5 &&
      Math.abs(sim.rider.feet.x - eget.x) < 0.2 &&
      Math.abs(-sim.rider.feet.z - eget.s) < 0.2 &&
      g.sat === eget.sat,
    'er der igen efter genindlæsning',
    `${f(kmt(), 1)} km/t ved x ${f(sim.rider.feet.x, 1)}, s ${f(-sim.rider.feet.z, 1)} (sat ved ${f(eget.x, 1)}, ${f(eget.s, 1)})`,
  );

  // switch: sat, mens han kører switch, starter han switch derfra, også efter genindlæsning. Et mærke fra før switch, eller slået fra i menuen, starter forlæns
  const stilling = () => {
      const c = sim.ctrl,
        d = Q.copy(c.skiF).addScaledVector(c.n, -c.skiF.dot(c.n)).normalize().dot(c.travel);
      return c.sw < 0 && d < -0.9 ? 'switch' : c.sw > 0 && d > 0.9 ? 'forlæns' : `skævt (${f(d)})`;
    },
    fra = (sp) => {
      sim.respawn(sp);
      const v = kmt();
      run(sim, 0.5);
      return { v, s: stilling() };
    };
  sim.respawn({ navn: 'p', x: -33, s: 212, yaw: 180, v: -10 }); // vendt op ad bakken med farten nedad, som én, der er landet switch
  run(sim, 1);
  const koert = stilling(),
    sm = nyt(sim),
    smGemt = laes(JSON.parse(JSON.stringify([sm])))[0],
    gl = laes([{ ...sm, sw: undefined }])[0],
    sv = [fra(sm), fra(smGemt), fra(gl), fra({ ...sm, sw: false })];
  say(
    koert === 'switch' &&
      sm.sw === true &&
      smGemt?.sw === true &&
      gl?.sw === false &&
      sv.map((q) => q.s).join() === 'switch,switch,forlæns,forlæns' &&
      sv.every((q) => Math.abs(q.v - sm.fart * 3.6) < 0.5),
    'mærket husker switch',
    `kørte ${koert} ved ${f(sm.fart * 3.6, 1)} km/t. Derfra: ${sv[0].s}, efter genindlæsning ${sv[1].s}, et gammelt mærke ${sv[2].s}, slået fra ${sv[3].s}, med ${sv.map((q) => f(q.v, 1)).join(', ')} km/t`,
  );
  // et lige hop fra et mærke i switch hedder Zero spin, og fra det samme mærke forlæns hedder det Straight air
  const md = sim.terrain.kickers.find((q) => q.P.navn === 'Medium');
  sim.respawn(DEFAULT_MAP.spawns.find((q) => q.navn === 'Medium'));
  run(sim, 20, () => ({}), {
    stop: (q) => (q.rider.feet.x - md.x0) * md.n + (-q.rider.feet.z - md.s0) * md.c >= -15,
  });
  const hm = nyt(sim),
    svaev = (sw) => {
      sim.respawn({ ...hm, sw });
      let l = null;
      const ev = run(sim, 10, () => ({}), {
          stop: (q, t, e) =>
            e.some((z) => z.type === 'crash') ||
            (!!(l ??= e.find((z) => z.type === 'land' && z.trick.air > 0.6)) && q.ctrl.landT > 1.2),
        }),
        cr = ev.find((z) => z.type === 'crash');
      return { navn: l?.trick.text ?? 'lettede aldrig', cr, s: stilling() };
    },
    hs = svaev(true),
    hf = svaev(false);
  say(
    hs.navn === 'Zero spin' &&
      hf.navn === 'Straight air' &&
      !hs.cr &&
      !hf.cr &&
      hs.s === 'switch' &&
      hf.s === 'forlæns',
    'et hop fra mærket',
    `15 m før Medium ved ${f(hm.fart * 3.6, 0)} km/t. Switch: «${hs.navn}», kører ${hs.s} bagefter${hs.cr ? `, faldt (${hs.cr.why})` : ''}. Forlæns: «${hf.navn}», kører ${hf.s}${hf.cr ? `, faldt (${hf.cr.why})` : ''}`,
  );

  // ødelagte værdier må aldrig vælte spillet
  const skidt = [undefined, null, 'x', 7, true, [], {}, NaN, Infinity, -1e9, 1e300, '12', [1], { a: 1 }],
    lister = [
      ...skidt,
      ...Object.keys(eget).flatMap((k) => skidt.map((v) => [{ ...eget, [k]: v }])),
      [null, 3, eget, 'x'],
    ];
  let brudt = 0,
    fundet = 0,
    foer = null;
  for (const q of lister)
    try {
      for (const z of laes(q))
        if (!(z.fart >= 0 && z.fart <= LOFT / 3.6 && z.sat >= 0 && z.sat <= LOFT / 3.6))
          throw new Error(`farten blev ${z.fart}`);
      const z = find(laes(q), sim.terrain);
      if (!z) continue;
      fundet++;
      sim.respawn(z);
      run(sim, 0.05);
      if (!Number.isFinite(sim.rider.com.y) || underSneen(sim)) throw new Error('rytteren er væk');
    } catch (e) {
      brudt++;
      foer ??= `${JSON.stringify(q)}: ${e.message}`;
    }
  say(
    !brudt && fundet > 0,
    'ødelagte gemte værdier',
    `${lister.length} forsøg, ${fundet} kunne stadig bruges, ${brudt} gik galt${foer ? ` (${foer})` : ''}`,
  );

  // en anden bane, og den samme bane bygget om
  const bane = (navn, ...objekter) => ({
      ...structuredClone(DEFAULT_MAP),
      name: navn,
      objects: [...structuredClone(DEFAULT_MAP.objects), ...objekter],
    }),
    paa = (b) => (sim.setMap(b), find(igen, sim.terrain)),
    hop = structuredClone(DEFAULT_MAP.objects.find((o) => o.type === 'kicker')),
    rail = structuredClone(DEFAULT_MAP.objects.find((o) => o.type !== 'kicker')),
    navn = DEFAULT_MAP.name;
  say(
    !paa(bane('en anden')) && !!paa(bane(navn)),
    'hører til sin egen bane',
    'væk på en anden bane, tilbage på den første',
  );
  const ved = (o, ds, dx = 0) => ({ ...o, x: eget.x + dx, s: eget.s + ds }),
    res = [];
  for (const [t, b, skal] of [
    ['et hop oven på mærket', bane(navn, ved(hop, -6)), false],
    ['midt i et hop', bane(navn, ved(hop, -20)), false],
    ['et hops landing dér', bane(navn, ved(hop, -30)), false],
    ['bagest på et hops landing', bane(navn, ved(hop, -60)), false],
    ['et rail hen over mærket', bane(navn, ved(rail, -3)), false],
    ['et hop begynder foran ham', bane(navn, ved(hop, 3)), true], // sneen under ham er den samme, og så er der ingen grund til at miste mærket
    ['et hop langt væk', bane(navn, ved(hop, 150, 30)), true],
    ['bygget tilbage', bane(navn), true],
  ]) {
    const z = paa(b);
    let godt = !!z === skal;
    if (z) {
      sim.respawn(z);
      godt &&= !underSneen(sim);
    }
    if (!godt) res.push(t);
  }
  say(
    !res.length,
    'banen er bygget om',
    res.length
      ? `forkert ved: ${res.join(', ')}`
      : 'mærket er væk, når der bygges oven på det, bliver, når der bygges et andet sted, og kommer igen',
  );
}
/** Står han dybere end sneen (pudder må han gerne synke i)? */
function underSneen(sim) {
  const p = sim.rider.feet;
  return p.y < sim.terrain.height(p.x, p.z) - 0.1;
}

if (del === 'gemt') gemt();
else starter(+del);
console.log(
  `${gear} ${del === 'gemt' ? 'gemte mærker' : `tyngde ${del}${sw ? ', switch' : ''}`}: ${ok}/${n}${bremset ? `. Ved ${bremset} af dem bremser luft og sne med over 1 km/t på 0,1 s, og mindst lige så meget for én, der kommer kørende` : ''}`,
);
