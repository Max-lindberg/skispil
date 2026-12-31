// Butters: løft, bøjning, tryk efter pinden, spin på enden, ud over kanten og press på rails. Alt måles på kroppene og sneen, aldrig på styringens egne tal.
// node tests/sim/butter.mjs ski            alle dele        node tests/sim/butter.mjs ski spin v     én del med én linje pr. forsøg
// dele: form, smaeld, holder, skub, baglaens, skift, drej, rod, spin, kant, hop, pop, rail, skraa. Et femte ord vælger kun nogle af forsøgene: Medium:-1,Large:-1 (kant og pop: sted og ende), park,carve (holder: form) noodle,1:360 (spin: form, ende og drejning) eller 7 (rail: fart)
import { BOARDS, SKIS } from '../../src/core/config.js';
import { defaultRider } from '../../src/core/sim.js';
import { bakke, f, newSim, run, spawnOf } from './lib.mjs';
const [, , gear = 'ski', del = 'alle', vis = '', kun = ''] = process.argv,
  G = 180 / Math.PI,
  sim = newSim({ gear }),
  park = sim.terrain.map,
  FORM = gear === 'ski' ? SKIS : BOARDS,
  std = gear === 'ski' ? 'park' : 'twin',
  bloed = gear === 'ski' ? 'noodle' : 'jib',
  haard = gear === 'ski' ? 'carve' : 'stiff',
  snit = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN),
  klem = (x, a, b) => Math.max(a, Math.min(b, x)),
  wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)),
  styrt = (ev) => ev.find((e) => e.type === 'crash'),
  navne = (ev) => ev.filter((e) => e.type === 'trick').map((e) => e.trick.text);
let ok = 0,
  n = 0;
const tael = (god, tekst) => {
  n++;
  if (god) ok++;
  if (vis || !god) console.log(`${god ? 'ok   ' : 'STYRT'} ${tekst}`);
};
const med = (form, tw = {}) => {
  sim.setRider({ ...defaultRider(gear), shape: { ...FORM[form] } }, false);
  Object.assign(sim.tw, { flex: 1, ...tw });
};

/** Skiens tilstand lige nu. ende: 1 = snuden trykkes, -1 = halen. Højder i cm over sneen, bøjning i grader mellem midten og den trykkede ende, andel = den del af vægten, der ligger uden for støvlen på den trykkede ende. */
function skiNu(ende) {
  const r = sim.rider,
    o = { fri: 0, trykket: 0, boj: 0, andel: 0 },
    N = r.skis.length,
    h = (i) => (r.pos[i * 3 + 1] - sim.terrain.visible(r.pos[i * 3], r.pos[i * 3 + 2])) * 100;
  for (const k of r.skis) {
    const a = k.segs[ende > 0 ? 0 : 4].idx,
      b = k.segs[ende > 0 ? 4 : 0].idx,
      m = k.mid * 9,
      e = b * 9,
      op = r.R[e + 2] * r.R[m + 1] + r.R[e + 5] * r.R[m + 4] + r.R[e + 8] * r.R[m + 7];
    o.fri += h(a) / N;
    o.trykket += h(b) / N;
    o.boj += (Math.asin(klem(-ende * op, -1, 1)) * G) / N;
  }
  for (const c of r.contacts) if (c.zs * ende < -0.14 * r.shape.length) o.andel += c.N / (r.totalNow * sim.tw.gravity);
  return o;
}
/** Så langt ude over den trykkede ende er tyngdepunktet, i cm fra støvlen langs skien. */
const ude = (ende) => {
  const { rider: r, ctrl: c } = sim,
    d = c.skiF.clone().addScaledVector(c.n, -c.skiF.dot(c.n)).normalize();
  return r.com.clone().sub(r.feet).dot(d) * ende * 100;
};
/** Skiens retning set oppefra, i radianer. Lægges sammen undervejs, så en hel omgang tæller som 360. */
const retning = () => Math.atan2(-sim.ctrl.skiF.x, -sim.ctrl.skiF.z);
/** Kører på en tom, jævn bakke. grader = hældningen. */
function plads(grader, v, yaw = 0) {
  if (sim.terrain.map.name !== 'prøve' + grader) sim.setMap({ ...bakke(grader), name: 'prøve' + grader });
  sim.respawn({ navn: 'b', x: 0, s: 60, v, yaw });
}
const hjem = () => sim.terrain.map !== park && sim.setMap(park);

/** Holder pinden frem eller tilbage i T sekunder og måler. Fører den så roligt hjem (0,4 s), og måler hvor længe der går, til skien ligger fladt igen. Et hurtigt slip er et pop, og det måles i `smaeld`. */
function hold(fore, { T = 1.5, lean = 0, grader = 9, v = 8, efter = 1.6 } = {}) {
  plads(grader, v);
  const t0 = 0.6,
    e = Math.sign(fore),
    L = [],
    B = [],
    A = [],
    H = [];
  const hvile = []; // den frie endes højde før trykket: en pudderski ligger højere end en parkski
  let flad = null,
    max = 0,
    sidst = 0;
  const hjemad = (t) => fore * klem(1 - (t - t0 - T) / 0.4, 0, 1);
  const ev = run(sim, t0 + T + efter, (s, t) => (t < t0 ? {} : t < t0 + T ? { fore, lean } : { fore: hjemad(t) }), {
    every: 1 / 120,
    each: (s, t) => {
      const q = skiNu(e);
      if (t > t0 + T - 0.7 && t < t0 + T) {
        L.push(q.fri);
        B.push(q.boj);
        A.push(q.andel);
        H.push(q.trykket);
      }
      if (t > 0.3 && t < t0) hvile.push(q.fri);
      if (t > t0 && t < t0 + T) max = Math.max(max, q.fri);
      if (t >= t0 + T) {
        if (q.fri > snit(hvile) + 2.7) sidst = t - t0 - T;
        flad = sidst;
      }
    },
    stop: (s, t, e) => !!styrt(e),
  });
  return {
    luft: ev.some((x) => x.type === 'land' && x.trick.air > 0.2),
    fri: snit(L),
    boj: snit(B),
    andel: snit(A),
    trykket: snit(H),
    paa: A.filter((x) => x > 0.35).length / Math.max(1, A.length),
    max,
    flad,
    cr: styrt(ev),
    ev,
  };
}

const KAST = {
  ski: {
    Medium: [
      [180, 0.33],
      [360, 0.5],
    ],
    Large: [
      [180, 0.23],
      [360, 0.42],
    ],
  },
  board: {
    Medium: [
      [180, 0.3],
      [360, 0.56],
    ],
    Large: [
      [180, 0.2],
      [360, 0.4],
    ],
  },
};
/** Kører op ad et hop med pinden trykket fra `start` til `slip` sekunder før kanten. e = 0 er det samme hop uden butter. kast = { amp, tau, side } vrider op og kaster tau sekunder før.
 *  Giver middel af de sidste 0,3 s på sneen (fri = den løftede ende, ude = kroppen ud over den trykkede ende, cm), farten opad på kanten og landingen. */
function opad(spot, e, { start = 1.1, slip = 0, kast = null } = {}) {
  med(std);
  sim.respawn(spawnOf(sim, spot));
  const L = [];
  let paa = false,
    af = null,
    op = null,
    kastet = false;
  const ev = run(
    sim,
    16,
    (s, t) => {
      const c = s.ctrl,
        l = c.lip?.k.kind === 'kicker' ? c.lip : null,
        i = {};
      if (l && l.t < start) paa = true;
      if (af === null && paa && !c.grounded && c.airT > 0.05) af = t;
      if (paa && af === null && !(l && l.t < slip)) i.fore = e;
      if (kast) {
        if (l && l.t < kast.tau) kastet = true;
        if (!kastet) i.tx = l && l.t < 1 ? -kast.amp * kast.side : 0;
        else if (af === null || t < af + 0.4) i.tx = kast.amp * kast.side;
      }
      return i;
    },
    {
      every: 1 / 240,
      each: (s) => {
        const c = s.ctrl;
        if (op === null && paa && !c.grounded && c.airT > 0.03) op = s.rider.vcom.y;
        if (af === null && c.grounded && c.lip?.k.kind === 'kicker' && c.lip.t < 0.3)
          L.push([skiNu(e || 1).fri, ude(e || 1)]);
      },
      stop: (s, t, ev) => !!styrt(ev) || (ev.some((x) => x.type === 'land' && x.trick.air > 0.4) && s.ctrl.landT > 1.2),
    },
  );
  return {
    fri: snit(L.map((q) => q[0])),
    ude: snit(L.map((q) => q[1])),
    op,
    cr: styrt(ev),
    L: ev.find((x) => x.type === 'land' && x.trick.air > 0.4)?.trick,
  };
}

const DEL = {
  /** Løft, bøjning, halv pind, tilbage til fladt og forskellen på bløde og stive ski. */
  form() {
    const boj = {};
    for (const form of Object.keys(FORM)) {
      med(form);
      for (const s of [1, -1]) {
        const a = hold(s),
          b = hold(s * 0.5),
          k = b.fri / a.fri,
          navn = `${gear} ${FORM[form].navn} ${s > 0 ? 'frem   ' : 'tilbage'}`;
        boj[form + s] = a.boj;
        tael(
          !a.cr && a.fri >= 15 && a.paa >= 0.95 && a.trykket < 6,
          `${navn} løft ${f(a.fri, 1)} cm (højst ${f(a.max, 1)}), den trykkede ende ${f(a.trykket, 1)} cm over sneen med ${f(a.andel * 100, 0)} % af vægten, på sneen ${f(a.paa * 100, 0)} % af tiden${a.cr ? ', ' + a.cr.why : ''}`,
        );
        if (form === std) tael(a.boj >= (gear === 'ski' ? 25 : 12), `${navn} bøjning ${f(a.boj, 1)}°`); // under 20° kan bøjningen ikke ses fra spillets kamera
        tael(!b.cr && k >= 0.35 && k <= 0.7, `${navn} halv pind giver ${f(k * 100, 0)} % (${f(b.fri, 1)} cm)`);
        tael(
          !a.cr && a.fri >= 10 && a.flad !== null && a.flad <= 1.15 && !a.luft,
          `${navn} fladt igen ${f(a.flad)} s efter, at pinden begynder at gå hjem${a.luft ? ', men han røg i luften' : ''}`,
        );
      }
    }
    for (const s of [1, -1])
      tael(
        boj[bloed + s] > boj[std + s] + 1 && boj[haard + s] < boj[std + s] - 1,
        `${gear} ${s > 0 ? 'frem' : 'tilbage'}: ${FORM[bloed].navn} ${f(boj[bloed + s], 1)}° > ${FORM[std].navn} ${f(boj[std + s], 1)}° > ${FORM[haard].navn} ${f(boj[haard + s], 1)}°`,
      );
    const x = [0.5, 1, 2].map((flex) => (med(std, { flex }), hold(1).boj));
    tael(
      x[0] > x[1] + 1 && x[1] > x[2] + 1,
      `${gear} Skistivhed 0,5 / 1 / 2 giver ${x.map((q) => f(q, 1)).join('° / ')}°`,
    );
    med(std);
  },

  /** Poppet: slipper han enden hurtigt, smider den bøjede ski ham op. Det skal virke hver gang, give mere, jo længere skien er ladt op, og komme højere end et almindeligt hop samme sted. Med et kast bestemmer kastets størrelse, om det bliver til 180 eller 360, og slippet kun, hvornår han popper. */
  smaeld() {
    if (gear === 'board') return;
    const flyv = (T, inp) => {
        let i = 0,
          t0 = 0,
          h = 0,
          sum = 0,
          h0 = null,
          best = { luft: 0, cm: 0 };
        const ev = run(sim, T, inp, {
          every: 1 / 240,
          each: (s, t) => {
            const r = s.rider,
              w = retning();
            if (h0 !== null) sum += wrap(w - h0);
            h0 = w;
            if (r.Fn > 40) return void (i = 0);
            if (!i++) ((t0 = t), (h = 0));
            h = Math.max(h, (r.feet.y - 0.1 - s.terrain.visible(r.feet.x, r.feet.z)) * 100);
            if (t - t0 > best.luft) best = { luft: t - t0, cm: h };
          },
          stop: (s, t, ev) => !!styrt(ev),
        });
        return {
          ...best,
          cr: styrt(ev),
          rot: sum * G,
          kval: ev.filter((q) => q.type === 'land').at(-1)?.trick.quality ?? 0,
        };
      },
      hop = {},
      sted = `${std},${bloed},${haard}`.split(',').filter((q) => !kun || kun.split(',').includes(q));
    for (const form of sted) {
      med(form);
      for (const [grader, v] of [
        [9, 7],
        [18, 12],
      ]) {
        const her = `${gear} ${FORM[form].navn} ${grader}° ${v} m/s`;
        plads(grader, v);
        const alm = flyv(2.6, (s, t) => ({ crouch: t > 0.6 && t < 1.1 ? 1 : 0 }));
        for (const e of [1, -1]) {
          const navn = `${her} ${e > 0 ? 'nose' : 'tail'} butter`,
            r = [0.35, 0.6, 1.1].map(
              (T) => (plads(grader, v), flyv(T + 2.4, (s, t) => ({ fore: t > 0.6 && t < 0.6 + T ? e : 0 }))),
            );
          for (const [i, T] of [0.35, 0.6, 1.1].entries())
            tael(
              !r[i].cr && r[i].cm > alm.cm * (T > 0.5 ? 1.3 : 1),
              `${navn} ladt op i ${f(T)} s: ${f(r[i].cm, 0)} cm og ${f(r[i].luft)} s mod hoppets ${f(alm.cm, 0)} cm og ${f(alm.luft)} s${r[i].cr ? ', ' + r[i].cr.why : ''}`,
            );
          plads(grader, v);
          const knap = flyv(3.6, (s, t) => ({ fore: t > 0.6 && t < 2 ? e : 0, crouch: t > 1 && t < 1.6 ? 1 : 0 }));
          tael(
            !knap.cr && knap.cm > alm.cm * 1.3,
            `${navn} og hopknappen: ${f(knap.cm, 0)} cm${knap.cr ? ', ' + knap.cr.why : ''}`,
          );
          plads(grader, v);
          const ro = flyv(3.2, (s, t) => ({ fore: e * klem(t < 1.6 ? (t - 0.6) * 9 : 1 - (t - 1.6) / 0.5, 0, 1) }));
          tael(!ro.cr && ro.luft < 0.2, `${navn} med pinden ført roligt hjem: ${f(ro.luft)} s i luften (højst 0.2)`);
          for (const [maal, amp] of [
            [180, 0.5],
            [360, 1],
          ])
            for (const slip of [-0.1, 0, 0.15, 0.25, 0.4]) {
              const side = (hop.n = -(hop.n ?? 1));
              plads(grader, v);
              const a = flyv(4.2, (s, t) => ({
                fore: t > 0.6 && t < 1.5 + slip ? e : 0,
                tx: t < 1 ? 0 : t < 1.5 ? -side * amp : t < 1.95 ? side * amp : 0,
              }));
              tael(
                !a.cr && Math.abs(-a.rot * side - maal) < 35 && a.luft > 0.15,
                `${navn} ${maal}, sluppet ${f(slip)} s efter kastet: drejede ${f(-a.rot * side, 0)}°, ${f(a.cm, 0)} cm og ${f(a.luft)} s i luften, landede ${f(a.kval)}${a.cr ? ', ' + a.cr.why : ''}`,
              );
            }
        }
      }
    }
    med(std);
  },

  /** Bliver han stående? Alle former, fire farter, frem og tilbage, lige ud og med lidt sving. */
  holder() {
    for (const form of Object.keys(FORM)) {
      if (kun && !kun.split(',').includes(form)) continue;
      med(form);
      for (const v of [5, 8, 12, 16])
        for (const s of [1, -1])
          for (const lean of [0, 0.25, -0.25]) {
            const a = hold(s, { v, lean, T: 1.8, grader: v > 10 ? 14 : 9 });
            tael(
              !a.cr && a.fri > 10,
              `${gear} ${form} ${v} m/s ${s > 0 ? 'frem' : 'tilbage'} sving ${lean}: løft ${f(a.fri, 1)} cm, bøjning ${f(a.boj, 1)}°${a.cr ? ', ' + a.cr.why : ''}`,
            );
          }
    }
    med(std);
  },

  /** Et menneske med en pind er aldrig helt symmetrisk. Butteren holdes i 4 s efter et lille ryk til siden lige før (lean 0,5 i 0,4 s) og med pinden lidt på skrå undervejs.
   *  Kroppens hældning på tværs af skien må højst være 8 grader fra 1,5 s inde i butteren og resten af vejen. */
  skub() {
    for (const form of Object.keys(FORM)) {
      if (kun && !kun.split(',').includes(form)) continue;
      med(form);
      for (const v of [5, 8, 12, 16])
        for (const e of [1, -1])
          for (const [foer, under] of [
            [0.5, 0],
            [-0.5, 0],
            [0, 0],
            [0, 0.25],
            [0, -0.25],
          ]) {
            plads(v > 10 ? 14 : 9, v);
            const r = sim.rider,
              V = r.com.constructor,
              L = [];
            let side = 0,
              alt = 0;
            const ev = run(sim, 5, (_, t) => (t < 0.6 ? {} : t < 1 ? { lean: foer } : { fore: e, lean: under }), {
              every: 1 / 120,
              each: (s, t) => {
                if (t < 1) return;
                const n = s.ctrl.n,
                  rel = r.com.clone().sub(r.feet);
                let m = 0;
                for (let i = 0; i < r.skis.length; i++) {
                  const h = r.skiDir(i, new V());
                  h.addScaledVector(n, -h.dot(n));
                  m = Math.max(
                    m,
                    Math.abs(Math.atan2(rel.dot(new V().crossVectors(h.normalize(), n)), rel.dot(n))) * G,
                  );
                }
                alt = Math.max(alt, m);
                if (t > 2.5) ((side = Math.max(side, m)), L.push(skiNu(e).fri));
              },
              stop: (s, t, ev) => !!styrt(ev),
            });
            const cr = styrt(ev);
            tael(
              !cr && side < 8 && snit(L) > 10,
              `${gear} ${form} ${v} m/s ${e > 0 ? 'frem' : 'tilbage'} ${foer ? `efter ryk ${foer}` : `med sving ${under}`}: højst ${f(side, 1)}° til siden fra 1,5 s (${f(alt, 1)}° i alt), løft ${f(snit(L), 1)} cm${cr ? ', ' + cr.why : ''}`,
            );
          }
    }
    med(std);
  },

  /** Kører han baglæns, trykker pind frem på den ende, der peger i fartretningen. Det er skiens hale, og navnet følger skien. */
  baglaens() {
    med(std);
    for (const v of [6, 9, 12])
      for (const s of [1, -1])
        for (const lean of [0, 0.25, -0.25]) {
          plads(v > 10 ? 14 : 9, -v, 180); // vendt op ad bakken med farten nedad
          const e = -s,
            L = [];
          let bag = 0;
          const ev = run(sim, 5, (_, t) => (t > 0.8 && t < 2.6 ? { fore: s, lean } : {}), {
            // slippet er hurtigt, så han popper, og navnet kommer først, når han er landet
            each: (q, t) => {
              if (t < 0.7) bag = Math.cos(wrap(retning() - Math.atan2(-q.ctrl.travel.x, -q.ctrl.travel.z)));
              if (t > 1.9 && t < 2.6) L.push(skiNu(e));
            },
            stop: (_, t, ev) => !!styrt(ev),
          });
          const cr = styrt(ev),
            fri = snit(L.map((q) => q.fri)),
            andel = snit(L.map((q) => q.andel)),
            N = navne(ev),
            vil = `Switch ${e > 0 ? 'Nose' : 'Tail'} butter`;
          tael(
            !cr && bag < -0.9 && fri > 10 && andel > 0.6 && N.includes(vil),
            `${gear} baglæns ${v} m/s pinden ${s > 0 ? 'frem' : 'tilbage'} sving ${lean}: ${e > 0 ? 'halen' : 'snuden'} løftet ${f(fri, 1)} cm, ${f(andel * 100, 0)} % af vægten på ${e > 0 ? 'snuden' : 'halen'}, navn «${N.join(', ')}»${cr ? ', ' + cr.why : ''}`,
          );
        }
  },

  /** Overgange: lige ud af et hårdt sving, fra snude til hale uden pause, og to korte tryk efter hinanden. */
  skift() {
    med(std);
    const prov = (navn, v, T, script, e, a, b) => {
      plads(v > 10 ? 14 : 9, v);
      const L = [],
        ev = run(sim, T, (_, t) => script(t), {
          each: (_, t) => t > a && t < b && L.push(skiNu(e).fri),
          stop: (_, t, ev) => !!styrt(ev),
        }),
        cr = styrt(ev),
        fri = snit(L);
      tael(!cr && fri > 10, `${gear} ${v} m/s ${navn}: løft ${f(fri, 1)} cm${cr ? ', ' + cr.why : ''}`);
    };
    for (const v of [8, 12])
      for (const e of [1, -1]) {
        const n = e > 0 ? 'nose butter' : 'tail butter';
        for (const s of [1, -1])
          prov(
            `${n} lige ud af et sving til ${s > 0 ? 'højre' : 'venstre'}`,
            v,
            4.8,
            (t) => (t < 0.5 ? {} : t < 1.7 ? { lean: s * 0.9 } : t < 3.6 ? { fore: e } : {}),
            e,
            2.9,
            3.6,
          );
        prov(
          `${n} og så direkte til den anden ende`,
          v,
          4.6,
          (t) => (t < 0.6 ? {} : t < 1.9 ? { fore: e } : t < 3.4 ? { fore: -e } : {}),
          -e,
          2.8,
          3.4,
        );
        // På ski popper han op efter det første tryk og holder pinden igen, før han er landet. Så skal butteren komme igen, når han er på plads.
        prov(
          `${n} to gange med 0,25 s imellem`,
          v,
          5.4,
          (t) => ((t > 0.6 && t < 1.5) || (t > 1.75 && t < 4.7) ? { fore: e } : {}),
          e,
          gear === 'ski' ? 4 : 2.6,
          gear === 'ski' ? 4.6 : 3.2,
        );
      }
  },

  /** Venstre pind holdt på skrå i 4 s: han drejer roligt rundt på enden og bliver stående, også når han slipper. */
  drej() {
    for (const form of [std, bloed]) {
      med(form);
      for (const v of [6, 10])
        for (const e of [1, -1])
          for (const lean of [0.35, -0.35, 0.5, -0.5]) {
            plads(10, v);
            let sum = 0,
              h0 = null,
              w = 0;
            const ev = run(
                sim,
                6,
                (_, t) => (t > 0.8 && t < 4.8 ? { fore: e * Math.sqrt(1 - lean * lean), lean } : {}),
                {
                  each: (_, t) => {
                    const h = retning();
                    if (h0 !== null) ((sum += wrap(h - h0)), (w = Math.max(w, Math.abs(wrap(h - h0)) * 60)));
                    h0 = h;
                  },
                  stop: (_, t, ev) => !!styrt(ev),
                },
              ),
              cr = styrt(ev),
              rot = -sum * G * Math.sign(lean);
            tael(
              !cr && rot > (Math.abs(lean) > 0.4 ? 60 : -5),
              `${gear} ${form} ${v} m/s ${e > 0 ? 'nose' : 'tail'} butter med pinden ${lean} til siden i 4 s: drejede ${f(rot, 0)}° (højst ${f(w * G, 0)}°/s)${cr ? ', ' + cr.why : ''}`,
            );
          }
    }
    med(std);
  },

  /** En, der bare kaster rundt med begge pinde på en tom bakke i 20 sekunder. Han må gerne vælte, men ikke oftere, end at det er til at spille.
   *  Butters må heller ikke gøre det værre. Derfor køres de samme forløb også med frem og tilbage slået fra, så der aldrig kommer en butter. */
  rod() {
    med(std);
    const N = 20,
      fald = [[], []];
    for (let k = 1; k <= N; k++)
      for (const uden of [0, 1]) {
        let r = k * 7919;
        const nyt = () => ((r = (r * 1103515245 + 12345) % 2147483648), r / 2147483648);
        let til = 0,
          inp = {};
        plads(12, 8);
        const ev = run(
            sim,
            20,
            (_, t) => {
              if (t >= til) {
                til = t + 0.25 + nyt() * 1.1;
                const a = nyt() * Math.PI * 2,
                  m = nyt() < 0.25 ? 0 : 0.4 + 0.6 * nyt();
                inp = { lean: Math.cos(a) * m, fore: Math.sin(a) * m, tx: nyt() < 0.3 ? nyt() * 2 - 1 : 0 };
              }
              return uden ? { ...inp, fore: 0 } : inp;
            },
            { stop: (_, t, ev) => !!styrt(ev) },
          ),
          cr = styrt(ev);
        if (cr) fald[uden].push(`nr. ${k} ${cr.why}`);
      }
    const [a, b] = fald.map((q) => N - q.length);
    tael(
      a >= 0.8 * N && a >= b - 2,
      `${gear} tilfældige pinde i 20 s: ${a}/${N} bliver stående${fald[0].length ? ' (' + fald[0].join(', ') + ')' : ''}, og ${b}/${N}, når der aldrig kommer en butter${fald[1].length ? ' (' + fald[1].join(', ') + ')' : ''}`,
    );
  },

  /** Vrid op med højre pind på snuden eller halen, og kast. Et lille kast skal give 180 og et stort 360. */
  spin() {
    const ord = kun ? kun.split(',') : [],
      form = ord.find((o) => FORM[o]) ?? std,
      valgt = ord.filter((o) => o.includes(':'));
    med(form);
    for (const e of [1, -1])
      for (const v of [6, 9, 12])
        for (const side of [1, -1])
          for (const [maal, amp] of [
            [180, 0.45],
            [180, 0.6],
            [360, 0.85],
            [360, 1],
          ]) {
            if (valgt.length && !valgt.includes(`${e}:${maal}`)) continue;
            plads(v > 10 ? 13 : 9, v);
            const kast = 1.35;
            let sum = 0,
              h0 = null,
              loeft = [];
            const ev = run(
              sim,
              5,
              (s, t) => ({
                fore: t > 0.6 && t < kast + (maal > 200 ? 1.15 : 0.7) ? e : 0,
                tx: t < 0.85 ? 0 : t < kast ? -side * amp : t < kast + 0.35 ? side * amp : 0,
              }),
              {
                each: (s, t) => {
                  const h = retning();
                  if (h0 !== null && t > 0.85) sum += wrap(h - h0);
                  h0 = h;
                  if (t > kast && t < kast + 0.5) loeft.push(skiNu(e).fri);
                },
                stop: (s, t, ev) => !!styrt(ev),
              },
            );
            const cr = styrt(ev),
              rot = -sum * G * side,
              N = navne(ev),
              vil = `${e > 0 ? 'Nose' : 'Tail'} butter ${maal}`;
            tael(
              !cr && Math.abs(rot - maal) < 30 && N.includes(vil),
              `${gear} ${form} ${vil} ${v} m/s kast ${f(side * amp)}: drejede ${f(rot, 0)}°, løft ${f(snit(loeft), 0)} cm, navn «${N.join(', ')}»${cr ? ', ' + cr.why : ''}`,
            );
          }
    // venstre pind til siden drejer roligt, og han kører videre bagefter
    if (!valgt.length)
      for (const e of [1, -1])
        for (const side of [1, -1]) {
          plads(9, 8);
          let sum = 0,
            h0 = null,
            w = 0;
          const ev = run(
            sim,
            4.2,
            (s, t) => (t > 0.6 && t < 2.6 ? { fore: e * 0.75, lean: t > 1 ? side * 0.65 : 0 } : {}),
            {
              each: (s, t) => {
                const h = retning();
                if (h0 !== null) {
                  sum += wrap(h - h0);
                  if (t > 1.2 && t < 2.6) w = Math.max(w, Math.abs(wrap(h - h0)) * 60);
                }
                h0 = h;
              },
              stop: (s, t, ev) => !!styrt(ev),
            },
          );
          const cr = styrt(ev),
            rot = -sum * G * side;
          tael(
            !cr && rot > 60 && w < 5,
            `${gear} ${form} ${e > 0 ? 'Nose' : 'Tail'} butter med venstre pind til ${side > 0 ? 'højre' : 'venstre'}: drejede ${f(rot, 0)}° roligt (højst ${f(w * G, 0)}°/s)${cr ? ', ' + cr.why : ''}`,
          );
        }
    med(std);
  },

  /** Trykket holdes helt ud over kanten på Medium og Large, og kastet giver 180 og 360. Skien popper på kanten, så der er mere luft end uden butter, og det samme kast når længere rundt (0,7 på Medium er 540). Kastets størrelse er valgt efter spillets egen regel (`#fit`): et bræt drejer lettere end ski, og Large giver længere tid. */
  kant() {
    hjem();
    for (const spot of ['Medium', 'Large'])
      for (const e of [1, -1])
        for (const side of [1, -1])
          for (const [maal, amp] of KAST[gear][spot])
            for (const tau of [0.24, 0.32]) {
              if (kun && !kun.split(',').includes(`${spot}:${e}`)) continue;
              sim.respawn(spawnOf(sim, spot));
              let kastet = null,
                af = null,
                spor = [],
                sum = 0,
                h0 = null;
              const ev = run(
                sim,
                16,
                (s, t) => {
                  const c = s.ctrl,
                    l = c.lip?.k.kind === 'kicker' ? c.lip : null,
                    i = {};
                  if (kastet === null && l && l.t < tau) kastet = t;
                  if (af === null && kastet !== null && !c.grounded && c.airT > 0.05) af = t;
                  if (af === null || t < af + 0.1) i.fore = l || kastet !== null ? ((l?.t ?? 0) < 1.1 ? e : 0) : 0;
                  if (kastet === null) i.tx = l && l.t < 1 ? -side * amp : 0;
                  else if (af === null || t < af + 0.4) i.tx = side * amp;
                  return i;
                },
                {
                  every: 1 / 240,
                  each: (s) => {
                    if (af === null && s.ctrl.lip?.k.kind === 'kicker' && s.ctrl.lip.t < 0.3)
                      spor.push({ ...skiNu(e), ude: ude(e) });
                    const h = retning();
                    if (h0 !== null && kastet !== null) sum += wrap(h - h0);
                    h0 = h;
                  },
                  stop: (s, t, ev) =>
                    !!styrt(ev) || (ev.some((x) => x.type === 'land' && x.trick.air > 0.6) && s.ctrl.landT > 1.2),
                },
              );
              const cr = styrt(ev),
                L = ev.find((x) => x.type === 'land' && x.trick.air > 0.6)?.trick,
                loeft = snit(spor.map((q) => q.fri)),
                trykket = snit(spor.map((q) => q.andel)),
                rot = -sum * G * side,
                vil = `${e > 0 ? 'Nose' : 'Tail'} butter ${maal}`;
              tael(
                !cr && L && L.text === vil && Math.abs(rot - maal) < 35 && loeft > 8 && trykket > 0.35,
                `${gear} ${spot} ${vil} kast ${f(side * amp)} ${f(tau)} s før: løft på kanten ${f(loeft, 0)} cm, kroppen ${f(snit(spor.map((q) => q.ude)), 0)} cm ude, ${f(trykket * 100, 0)} % af vægten på enden, «${L?.text ?? 'ingen landing'}» skiene drejede ${f(rot, 0)}° på ${f(L?.air)} s i luften${cr ? ', ' + cr.why : ''}`,
              );
            }
  },

  /** Nose butter op ad hoppet: halerne skal kunne ses de sidste 0,3 s før kanten, også når der trykkes sent. Med kast fra 0,35 til fuld pind, begge veje, skal han lande. */
  hop() {
    hjem();
    for (const spot of ['Medium', 'Large', 'XXL']) {
      for (const [start, krav] of [
        [1, 30],
        [0.6, 30],
        [0.4, 15],
      ]) {
        const a = opad(spot, 1, { start });
        tael(
          !a.cr && !!a.L && a.fri >= krav,
          `${gear} ${spot} nose butter, trykket ${f(start, 1)} s før kanten: halerne ${f(a.fri, 0)} cm oppe (mindst ${krav}), kroppen ${f(a.ude, 0)} cm ude, ${f(a.L?.air)} s i luften${a.cr ? ', ' + a.cr.why : ''}`,
        );
      }
      const F = [];
      let m = 0;
      for (const start of [1, 0.6])
        for (const amp of [0.35, 0.5, 0.7, 1])
          for (const [tau, side] of [
            [0.24, 1],
            [0.34, -1],
          ]) {
            const a = opad(spot, 1, { start, kast: { amp, tau, side } });
            m++;
            if (a.cr || !a.L) F.push(`${f(amp * side)} trykket ${f(start, 1)} s før: ${a.cr?.why ?? 'ingen landing'}`);
          }
      const tekst = `${gear} ${spot} nose butter med kast: ${m - F.length}/${m} landet${F.length ? ' (' + F.join(', ') + ')' : ''}`;
      if (spot === 'XXL') vis && console.log(`      ${tekst}, uden krav`);
      else tael((m - F.length) / m >= 0.85, `${tekst}, mindst 85 %`);
    }
  },

  /** Slippes pinden på vej op ad hoppet, retter skien sig ud og giver et lille pop. Lige meget hvornår han slipper, skal det give mindst lige så meget luft som det samme hop uden butter (0,04 s er målingens egen usikkerhed: hoppet uden butter giver 2,20-2,22 s på XXL, alt efter hvad der blev kørt før, og luften tælles i skridt af 1/120 s i begge ender). */
  pop() {
    hjem();
    for (const spot of ['Medium', 'Large', 'XXL']) {
      const uden = opad(spot, 0);
      for (const e of [1, -1]) {
        if (kun && !kun.split(',').includes(`${spot}:${e}`)) continue;
        const holdt = opad(spot, e);
        for (const slip of [0.9, 0.75, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1]) {
          const a = opad(spot, e, { slip });
          tael(
            !a.cr && !!a.L && a.L.air >= uden.L.air - 0.04,
            `${gear} ${spot} ${e > 0 ? 'nose' : 'tail'} butter sluppet ${f(slip)} s før kanten: ${f(a.L?.air)} s i luften mod ${f(uden.L?.air)} uden butter og ${f(holdt.L?.air)} holdt, op med ${f(a.op)} m/s mod ${f(uden.op)} og ${f(holdt.op)}, «${a.L?.text}»${a.cr ? ', ' + a.cr.why : ''}`,
          );
        }
      }
    }
  },

  /** Nose press og tail press på alle syv rails og bokse med tre slags fart. */
  rail() {
    hjem();
    for (const v of [6, 7, 8.5])
      for (const e of [1, -1])
        for (const rl of sim.terrain.rails) {
          if (kun && !kun.split(',').includes(`${v}`)) continue;
          const a = rl.pts[0],
            g = rl.seg[0],
            hd = Math.hypot(g.dx, g.dz),
            ux = g.dx / hd,
            uz = g.dz / hd;
          sim.respawn({ navn: 'rail', x: a.x, s: -a.z - 12, v });
          let foerst = null,
            smax = -1,
            smin = 1e9,
            pres = 0,
            alt = 0,
            haeld = [];
          const ev = run(
            sim,
            9,
            (s) => {
              const r = s.rider,
                c = s.ctrl,
                lat = (r.com.x - a.x) * -uz + (r.com.z - a.z) * ux,
                vl = r.vcom.x * -uz + r.vcom.z * ux,
                d = -((r.feet.x - a.x) * ux + (r.feet.z - a.z) * uz);
              return {
                lean: c.grounded && !c.onRail && d > 0.8 ? klem(-(lat * 0.2 + vl * 0.3), -0.4, 0.4) : 0,
                fore: c.onRail && c.rail?.rail === rl ? e : 0,
              };
            },
            {
              each: (s) => {
                const c = s.ctrl,
                  r = s.rider;
                if (!c.onRail || c.rail?.rail !== rl) return;
                foerst ??= s.time;
                smin = Math.min(smin, c.rail.s);
                smax = Math.max(smax, c.rail.s);
                // skiens hældning langs sig selv mod railets plan: positiv, når den frie ende er løftet
                let v = 0;
                for (const k of r.skis)
                  v +=
                    (Math.asin(
                      klem(
                        -(r.R[k.mid * 9 + 2] * c.n.x + r.R[k.mid * 9 + 5] * c.n.y + r.R[k.mid * 9 + 8] * c.n.z),
                        -1,
                        1,
                      ),
                    ) *
                      G) /
                    r.skis.length;
                haeld.push(-e * v);
                alt++;
                if (-e * v > 5) pres++;
              },
              stop: (s, t, ev) =>
                !!styrt(ev) || (foerst && s.ctrl.railT > 1.3 && s.ctrl.grounded) || -s.rider.com.z > -a.z + rl.len + 25,
            },
          );
          const cr = styrt(ev),
            helt = !cr && smax > rl.len - 0.7 && smin < Math.max(2.5, 0.25 * rl.len),
            N = navne(ev),
            vil = `${e > 0 ? 'Nose' : 'Tail'} press`;
          tael(
            helt && pres / alt >= 0.6 && N.includes(vil),
            `${gear} ${rl.o.shape} ${rl.tube ? 'rør' : 'boks'} ${f(rl.len, 0)} m ${v} m/s ${vil}: ${helt ? 'hele vejen' : `fra ${f(smin, 1)} til ${f(smax, 1)}`}, press ${f((pres / alt) * 100, 0)} % af tiden, hældning ${f(snit(haeld), 1)}°, «${N.join(', ')}»${cr ? ', ' + cr.why : ''}`,
          );
        }
  },

  /** Det, der ikke må blive til en butter: sving med pinden lidt på skrå, og pinden holdt nede efter et greb. */
  skraa() {
    for (const [lean, fore] of [
      [0.9, 0.3],
      [-0.9, 0.3],
      [0.9, -0.3],
      [-0.9, -0.3],
      [0.6, 0.2],
      [0, 0.12],
    ])
      for (const v of [8, 14]) {
        plads(15, v);
        let fri = 0,
          uden = 0;
        const koer = (fo) => {
          let m = 0;
          plads(15, v);
          const ev = run(sim, 4, (s, t) => (t > 0.6 && t < 3 ? { lean, fore: fo } : {}), {
            each: () => (m = Math.max(m, Math.abs(skiNu(1).fri - skiNu(-1).fri))),
            stop: (s, t, e) => !!styrt(e),
          });
          return { m, ev };
        };
        const a = koer(fore),
          b = koer(0);
        fri = a.m;
        uden = b.m;
        tael(
          !styrt(a.ev) && fri < uden + 4 && !navne(a.ev).some((x) => /butter/.test(x)),
          `${gear} sving ${lean} med pinden ${fore} på skrå ved ${v} m/s: forskel på enderne ${f(fri, 1)} cm mod ${f(uden, 1)} cm uden${styrt(a.ev) ? ', ' + styrt(a.ev).why : ''}`,
        );
      }
    // pinden vælger et greb i luften og bliver holdt nede gennem landingen
    hjem();
    for (const spot of ['Medium', 'Large'])
      for (const fore of [1, -1])
        for (const greb of [0, 1]) {
          // I luften vipper pinden benene, så han kan lande på snuder eller haler. Derfor sammenlignes med det samme hop, hvor pinden slippes i det øjeblik, han rører sneen.
          // Pinden har altid flyttet vægten 10 cm frem eller tilbage, og det alene giver op til 8 cm forskel. En butter giver over 15.
          const hop = (hold) => {
            med(std); // frisk rytter: det samme hop falder ellers lidt forskelligt ud efter forhistorien, også i den gamle kode
            sim.respawn(spawnOf(sim, spot));
            let luft = false,
              ned = false,
              sum = 0,
              k = 0;
            const ev = run(
              sim,
              16,
              (s) => {
                const c = s.ctrl;
                if (!c.grounded && c.airT > 0.2) luft = true;
                if (luft && c.grounded) ned = true;
                return luft && (hold || !ned) ? { fore, handR: greb && !ned ? 1 : 0 } : {};
              },
              {
                every: 1 / 120,
                each: (s) => {
                  if (ned && s.ctrl.landAir > 0.6 && s.ctrl.landT < 0.55)
                    ((sum += Math.abs(skiNu(1).fri - skiNu(-1).fri)), k++);
                },
                stop: (s, t, ev) =>
                  !!styrt(ev) || (ev.some((x) => x.type === 'land' && x.trick.air > 0.6) && s.ctrl.landT > 2.2),
              },
            );
            return { snit: sum / Math.max(1, k), cr: styrt(ev) };
          };
          const a = hop(true),
            b = hop(false);
          tael(
            (!a.cr || !!b.cr) && a.snit < b.snit + 10,
            `${gear} ${spot} pinden ${fore > 0 ? 'frem' : 'tilbage'} ${greb ? 'med greb' : 'uden greb'} holdt gennem landingen: forskel på enderne det første halve sekund ${f(a.snit, 1)} cm mod ${f(b.snit, 1)} cm, når den slippes${a.cr ? ', ' + a.cr.why : ''}${b.cr ? ' (styrter også uden: ' + b.cr.why + ')' : ''}`,
          );
        }
  },
};
for (const [k, fn] of Object.entries(DEL)) {
  if (del !== 'alle' && !del.split(',').includes(k)) continue;
  const a = ok,
    b = n;
  fn();
  if (vis !== 'linjer') console.log(`${gear} ${k}: ${ok - a}/${n - b}`);
}
if (vis !== 'linjer') console.log(`butter ${gear}: ${ok}/${n}`); // samlingen i run.mjs beder om `linjer` og tæller selv
