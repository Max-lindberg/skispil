// Vægt i landingen, opbremsning ud af et sving, hvor hurtigt kanten svarer, og bindinger, der udløser.
// node tests/sim/landing.mjs [fald|hop|brems|kant|binding|dybde ...] [v] [krav]     uden ord: det hele. `v` viser hvert forsøg, og `krav` fejler, hvis et mål ikke er nået
// Kraften måles på tyngdepunktets egen opbremsning (snit over 10 ms) og ikke på det, spillet selv tror, den er.
import { BANER } from '../../src/core/baner.js';
import { DEFAULT_MAP } from '../../src/core/terrain.js';
import { DT, bakke, f, newSim, run, thrower } from './lib.mjs';

const ord = process.argv.slice(2),
  vis = ord.includes('v'),
  krav = ord.includes('krav'),
  DELE = ['fald', 'hop', 'brems', 'kant', 'binding', 'dybde'],
  valgt = DELE.filter((d) => ord.includes(d)),
  koer = (d) => !valgt.length || valgt.includes(d),
  D = 57.3,
  midt = (a, p = 0.5) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
let fejl = 0;
const maal = (navn, ok, tekst) => {
  if (!ok) fejl++;
  console.log(`${ok ? 'OK ' : 'NEJ'} ${navn}: ${tekst}`);
};

/** Måler alle landinger på en tur. Hver får: fart ind mod sneen, højeste kraft, tid over 3 g, hvor langt kroppen synker, og om han letter igen. */
export function maaler(sim) {
  const ud = [];
  let foer = null,
    L = null,
    luft = 0,
    vn = 0,
    stil = { x: 0, n: 0 };
  const q = {},
    ring = [];
  const slut = () => {
    if (!L) return;
    const { h, o, g } = L;
    if (h.length > 60) {
      const lav = h.reduce((a, x, i) => (i < 0.75 / DT && x < h[a] ? i : a), 0),
        lavO = o.reduce((a, x, i) => (i < 0.75 / DT && x < o[a] ? i : a), 0),
        top = g.reduce((a, x, i) => (i < 0.5 / DT && x > g[a] ? i : a), 0),
        efter = g.slice(top, Math.round(0.8 / DT)),
        op = h.findIndex((x, i) => i > lav && x > h[lav] + 0.8 * (L.stil - h[lav]));
      ud.push({
        vn: L.vn,
        luft: L.luft,
        top: g[top],
        topT: top * DT * 1000,
        over3: g.slice(0, Math.round(0.8 / DT)).filter((x) => x > 3).length * DT * 1000,
        ben: h[0] - h[lav], // så meget folder benene sig
        benT: lav * DT * 1000,
        vej: o[0] - o[lavO], // og så langt synker tyngdepunktet i alt, med sneen
        lavest: h[lav],
        let: efter.filter((x) => x < 0.15).length * DT * 1000, // så længe er han vægtløs igen
        op: Math.max(0, ...L.v.slice(lavO, lavO + Math.round(0.5 / DT))), // så hurtigt ryger tyngdepunktet op bagefter, m/s
        rejst: op < 0 ? 9999 : op * DT * 1000,
        dyb: L.dyb * 100,
        s: L.s,
        navn: L.navn,
        styrt: L.styrt,
        spor: vis === 2 ? g : null,
      });
    }
    L = null;
  };
  const hvert = (s) => {
    const r = s.rider,
      c = s.ctrl,
      M = s.tw.gravity;
    s.terrain.sample(r.feet.x, r.feet.z, q);
    const v = r.vcom,
      nv = v.x * q.nx + v.y * q.ny + v.z * q.nz;
    let a = 1;
    if (foer) a = (((v.x - foer.x) * q.nx + (v.y - foer.y) * q.ny + (v.z - foer.z) * q.nz) / DT + M * q.ny) / M;
    foer = { x: v.x, y: v.y, z: v.z };
    ring.push(a);
    if (ring.length > 5) ring.shift();
    const g = ring.reduce((x, y) => x + y, 0) / ring.length,
      h = (r.com.x - r.feet.x) * q.nx + (r.com.y - r.feet.y) * q.ny + (r.com.z - r.feet.z) * q.nz,
      over = (r.com.y - s.terrain.height(r.com.x, r.com.z)) * q.ny;
    let dyb = 0;
    for (const k of r.contacts) if (!k.tip && k.N > 0) dyb = Math.max(dyb, k.d);
    const roerer = r.Fn > 40;
    if (!L) {
      if (roerer && luft > 0.06 && r.railN < 1)
        L = {
          vn,
          luft,
          h: [],
          o: [],
          g: [],
          v: [],
          dyb: 0,
          s: -r.com.z,
          stil: stil.n ? stil.x / stil.n : 0.8,
          styrt: false,
        };
      else if (!roerer) vn = -nv;
      else if (c.landT > 1.5 || c.landAir < 0.3) {
        stil.x += h;
        stil.n++;
      }
    }
    if (L) {
      L.h.push(h);
      L.o.push(over);
      L.g.push(g);
      L.v.push(nv);
      if (L.h.length * DT < 0.35) L.dyb = Math.max(L.dyb, dyb);
      L.styrt ||= c.crashed;
      if (L.h.length * DT > 1.6 || (c.airT > 0.35 && L.h.length * DT > 0.5)) slut();
    }
    luft = roerer ? 0 : luft + DT;
  };
  return { ud, hvert, slut };
}
const linje = (navn, l) =>
  `${navn.padEnd(26)} ${f(l.vn, 1)} m/s ind, ${f(l.luft)} s luft | top ${f(l.top, 1).padStart(4)} g efter ${f(l.topT, 0).padStart(3)} ms, over 3 g i ${f(l.over3, 0).padStart(3)} ms | ben ${f(l.ben * 100, 0)} cm på ${f(l.benT, 0)} ms, i alt ${f(l.vej * 100, 0)} cm, ski ${f(l.dyb, 1)} cm nede | vægtløs ${f(l.let, 0)} ms, op ${f(l.op, 1)} m/s, rejst efter ${f(l.rejst, 0)} ms${l.styrt ? ' STYRT' : ''}`;
const samlet = (navn, A) => {
  if (!A.length) return console.log(`   ${navn}: ingen landinger`);
  const m = (k, p) =>
      f(
        midt(
          A.map((l) => l[k]),
          p,
        ),
        k === 'vn' || k === 'top' || k === 'op' ? 1 : 0,
      ),
    cm = (k, p) =>
      f(
        midt(
          A.map((l) => l[k]),
          p,
        ) * 100,
        0,
      );
  console.log(
    `   ${navn}: ${A.length} landinger, ${m('vn')} m/s ind | top ${m('top')} g (9 af 10 under ${m('top', 0.9)}) efter ${m('topT')} ms, over 3 g i ${m('over3')} ms | ben ${cm('ben')} cm, i alt ${cm('vej')} cm, ski ${m('dyb')} cm (${m('dyb', 0.9)}) | vægtløs ${m('let')} ms (${m('let', 0.9)}), op ${m('op')} m/s | rejst efter ${m('rejst')} ms | styrt ${A.filter((l) => l.styrt).length}`,
  );
};

/** Giver hele kroppen et skub væk fra sneen, så han kommer ned igen med samme fart. */
function kastOp(sim, vn, snur = 0, dreje = 0) {
  const r = sim.rider,
    n = sim.ctrl.n.clone(),
    v = r.phys.v,
    w = r.phys.v2,
    op = vn + 0.5 * sim.tw.gravity * 0.02;
  r.read();
  const ax = sim.ctrl.right.clone().multiplyScalar(snur).addScaledVector(n, dreje);
  for (let i = 0; i < r.n; i++) {
    const a = i * 3,
      x = r.pos[a] - r.com.x,
      y = r.pos[a + 1] - r.com.y,
      z = r.pos[a + 2] - r.com.z;
    v.Set(
      r.vcom.x + n.x * op + ax.y * z - ax.z * y,
      r.vcom.y + n.y * op + ax.z * x - ax.x * z,
      r.vcom.z + n.z * op + ax.x * y - ax.y * x,
    );
    r.bodies[i].SetLinearVelocity(v);
    w.Set(ax.x, ax.y, ax.z);
    r.bodies[i].SetAngularVelocity(w);
  }
}

if (koer('fald')) {
  console.log('Fald med en bestemt fart ind mod sneen, 13 m/s frem på en jævn bakke på 22 grader:');
  const sim = newSim({ map: bakke(22, 30) });
  for (const [sted, x] of [
    ['piste', 0],
    ['pudder', 55],
  ])
    for (const vn of [0.5, 1.5, 3, 4, 5, 6.5, 8, 11]) {
      sim.respawn({ navn: 'f', x, s: 20, v: 13 });
      const m = maaler(sim),
        t0 = sim.time;
      let kastet = false;
      run(sim, 5.5, () => ({}), {
        every: 0,
        each: (s) => {
          if (!kastet && s.time - t0 > 1.2) {
            kastet = true;
            kastOp(s, vn);
          }
          if (kastet) m.hvert(s);
        },
        stop: (s) => m.ud.length > 0 || (s.ctrl.crashed && s.ctrl.crashT > 1.7),
      });
      m.slut();
      if (m.ud[0]) console.log('   ' + linje(`${sted} ${vn}`, m.ud[0]));
      else console.log(`   ${sted} ${vn}: ingen landing målt`);
      const l = m.ud[0];
      if (krav && l && sted === 'piste') {
        if (vn === 4 || vn === 5)
          maal(
            `fald ${vn}`,
            l.top < 7.5 && l.ben > 0.24 && l.let < 60 && !l.styrt,
            `${f(l.top, 1)} g, ben ${f(l.ben * 100, 0)} cm`,
          );
        if (vn === 11) maal('fald 11', l.styrt, 'så hårdt kan ben ikke tage');
      }
    }
}

if (koer('hop')) {
  console.log('Rigtige hop på alle baner:');
  const alt = { uden: [], flip: [], spin: [] };
  for (const [navn, map, steder] of [
    ['bjerg', BANER.bjerg, ['The Wall', 'Big Air', 'Jump 4', 'Medium Jumps', 'Middle Jumps']],
    ['claw', BANER.claw, ['Wall', 'Big Air', 'Knuckle']],
    ['classic', DEFAULT_MAP, ['Medium', 'Large', 'XXL', 'XXXL']],
  ]) {
    const sim = newSim({ map });
    for (const [slags, kast] of [
      ['uden', null],
      ['flip', ['back', 0.35, 0.55]],
      ['flip', ['front', 0.35, 0.55]],
      ['spin', ['spin', 0.3, 0.55]],
      ['spin', ['cork', 0.35, 0.55]],
    ])
      for (const sted of steder) {
        const sp = sim.terrain.map.spawns.find((q) => q.navn === sted);
        if (!sp) {
          console.log(`   ${navn} har intet ${sted}`);
          continue;
        }
        sim.respawn(sp);
        const m = maaler(sim),
          sp2 = kast ? thrower(...kast) : () => ({});
        run(sim, kast ? 9 : 14, sp2, {
          every: 0,
          each: (s) => m.hvert(s),
          stop: (s) => (s.ctrl.crashed && s.ctrl.crashT > 0.8) || (kast && m.ud.some((l) => l.luft > 0.6)),
        });
        m.slut();
        for (const l of m.ud.filter((q) => q.luft > 0.5)) {
          alt[slags].push(l);
          if (vis) console.log('   ' + linje(`${navn} ${sted} ${kast?.[0] ?? '-'}`, l));
        }
      }
  }
  for (const [k, A] of Object.entries(alt)) samlet(k, A);
}

if (koer('brems')) {
  // rådets ni: sving frem og tilbage, slip pinden, og brems helt i ni forskellige øjeblikke
  const sim = newSim({ map: BANER.bjerg });
  let n = 0,
    c = 0;
  const T = [];
  for (let tb = 4; tb < 7.4; tb += 0.4) {
    sim.respawn({ navn: '', x: 30, s: 30, v: 13 });
    const t0 = sim.time;
    let vb = 0;
    const ev = run(
      sim,
      tb + 3,
      (s) => {
        const t = s.time - t0;
        if (t < tb) vb = s.ctrl.speed;
        return { lean: t < tb ? 0.95 * Math.sin((t / 2.8) * 2 * Math.PI) : 0, brake: t >= tb ? 1 : 0 };
      },
      { stop: (s, t, e) => e.some((x) => x.type === 'crash') },
    );
    const cr = ev.some((e) => e.type === 'crash');
    n++;
    if (cr) c++;
    T.push(f(vb * 3.6, 0) + (cr ? 'X' : ''));
  }
  console.log(`   brems ud af et sving på bjerget: ${c} af ${n} vælter (km/t, X = vælter): ${T.join(' ')}`);
  if (krav) maal('brems på bjerget', c === 0, `${c} af ${n}`);
  // og på en jævn bakke: fire farter, begge veje, pinden sluppet, holdt eller lagt over, tidligt og sent i svinget
  const B = newSim({ map: bakke(16) }),
    R = {};
  for (const v of [7, 10, 13.5, 16.7])
    for (const side of [-1, 1])
      for (const pind of ['slippes', 'holdes', 'modsat'])
        for (const sving of [0.7, 1.2, 2]) {
          B.respawn({ navn: '', x: 0, s: 20, v });
          const t0 = B.time,
            tb = 0.5 + sving;
          let vb = 0,
            foer = false,
            stop = null;
          run(
            B,
            tb + 6,
            (s) => {
              const t = s.time - t0;
              if (t < 0.5) return {};
              if (t < tb) {
                vb = s.ctrl.speed;
                return { lean: side };
              }
              return { brake: 1, lean: pind === 'slippes' ? 0 : pind === 'holdes' ? side : -side };
            },
            {
              each: (s, t) => {
                if (s.ctrl.crashed && t < tb) foer = true;
                if (t > tb && stop === null && s.ctrl.speed < 0.8) stop = t - tb;
              },
              stop: (s) => s.ctrl.crashed || stop !== null,
            },
          );
          const k = (R[pind] ??= { n: 0, c: 0, stop: [], hvor: [] });
          if (foer) continue;
          k.n++;
          if (B.ctrl.crashed) {
            k.c++;
            k.hvor.push(`${f(vb * 3.6, 0)}${side < 0 ? 'v' : 'h'}${sving}`);
          } else k.stop.push(stop ?? 9);
        }
  for (const [k, q] of Object.entries(R)) {
    console.log(
      `   brems ud af et sving, pinden ${k}: ${q.c} af ${q.n} vælter ${q.hvor.join(' ')}, står stille efter ${f(midt(q.stop) ?? NaN, 1)} s`,
    );
    if (krav) maal(`brems, pinden ${k}`, q.c === 0, `${q.c} af ${q.n}`);
  }
}

if (koer('kant')) {
  const sim = newSim({ map: bakke(16) });
  const A = [];
  for (const v of [8, 14, 19])
    for (const side of [1, -1]) {
      sim.respawn({ navn: '', x: 0, s: 20, v });
      const t0 = sim.time,
        ts = 0.8,
        X = { y10: null, k10: null, k15: null, k17: null, krop10: null, dr: [] };
      let h0 = null;
      run(sim, ts + 1.6, (s, t) => ({ lean: t >= ts ? side : 0 }), {
        every: 0,
        each: (s) => {
          const t = s.time - t0 - ts,
            r = s.rider,
            c = s.ctrl,
            K = r.skis.map(
              (k) => Math.asin(Math.min(1, Math.max(0, r.skiUp(k.i, c.a.clone()).dot(c.right) * side))) * D,
            ),
            e = Math.min(...K),
            yder = K[side > 0 ? 0 : 1], // yderskien bærer svinget og kantes først
            h = Math.atan2(r.vcom.x, -r.vcom.z);
          if (t < 0) return;
          if (X.y10 === null && yder > 10) X.y10 = t * 1000;
          if (X.k10 === null && e > 10) X.k10 = t * 1000;
          if (X.k15 === null && e > 15) X.k15 = t * 1000;
          if (X.k17 === null && e > 17.5) X.k17 = t * 1000;
          if (X.krop10 === null && c.phiB * side > 10 / D) X.krop10 = t * 1000;
          X.dr.push([t, h0 === null ? 0 : (Math.abs(h - h0) / DT) * D]);
          h0 = h;
        },
        stop: (s) => s.ctrl.crashed,
      });
      const jaevn = X.dr.map(
          (_, i, a) => a.slice(Math.max(0, i - 12), i + 1).reduce((q, y) => q + y[1], 0) / Math.min(i + 1, 13),
        ),
        mx = Math.max(...jaevn),
        halv = X.dr[jaevn.findIndex((q) => q > mx / 2)][0] * 1000;
      A.push(X);
      console.log(
        `   ${v} m/s, fuld pind ${side > 0 ? 'højre' : 'venstre'}: yderskien 10° på kant efter ${f(X.y10 ?? NaN, 0)} ms, begge ${f(X.k10 ?? NaN, 0)} ms, 15° ${f(X.k15 ?? NaN, 0)}, 17,5° ${f(X.k17 ?? NaN, 0)} | kroppen 10° efter ${f(X.krop10 ?? NaN, 0)} | halv drejning efter ${f(halv, 0)} ms, højst ${f(mx, 0)} grader/s${sim.ctrl.crashed ? ' STYRT' : ''}`,
      );
    }
  if (krav)
    maal(
      'kanten',
      A.every((x) => x.y10 !== null && x.y10 <= 120),
      `yderskien 10° efter højst ${f(Math.max(...A.map((x) => x.y10 ?? 9999)), 0)} ms`,
    );
}

if (koer('binding')) {
  // styrt med fart på: løsner skien sig, ligger den på sneen bagefter, og er alt på plads igen ved næste start?
  const sim = newSim({ map: BANER.bjerg }),
    r = sim.rider,
    S = [];
  let af = 0,
    begge = 0,
    n = 0;
  for (const [navn, vn, snur, dreje, v] of [
    ['på hovedet', 4, 3.6, 0, 15],
    ['på ryggen', 4, 1.9, 0, 14],
    ['på maven', 4, -1.9, 0, 16],
    ['for stort fald', 11, 0, 0, 16],
    ['cork på siden', 5, 2.2, 1.5, 18],
    ['langsomt', 2, 4, 0, 6],
    ['på tværs', 3.5, 0, 2.1, 19],
    ['for lidt frontflip', 5, -3, 0, 17],
  ]) {
    sim.respawn({ navn: '', x: 0, s: 40, v });
    const t0 = sim.time;
    let kastet = false;
    const ev = run(sim, 9, () => ({}), {
      every: 0,
      each: (s) => {
        if (!kastet && s.time - t0 > 0.8) {
          kastet = true;
          kastOp(s, vn, snur, dreje);
        }
      },
      stop: (s) => s.ctrl.crashed && s.ctrl.crashT > 5,
    });
    const cr = ev.find((e) => e.type === 'crash'),
      B = ev.filter((e) => e.type === 'binding');
    r.read();
    const loese = r.skis.filter((s) => s.released),
      ligger = loese.map((s) => {
        const a = s.mid * 3;
        return {
          v: Math.hypot(r.vel[a], r.vel[a + 1], r.vel[a + 2]),
          h: r.pos[a + 1] - sim.terrain.height(r.pos[a], r.pos[a + 2]),
          d: Math.hypot(r.pos[a] - r.com.x, r.pos[a + 2] - r.com.z),
        };
      });
    if (cr) n++;
    if (cr && loese.length) af++;
    if (loese.length === 2) begge++;
    S.push(...ligger);
    console.log(
      `   ${navn.padEnd(16)} ${cr ? `styrt (${cr.why}) ved ${f(cr.fart * 3.6, 0)} km/t` : 'intet styrt'}, ski af: ${loese.length}${B.map((b) => ` ${b.ski ? 'højre' : 'venstre'} efter ${f((b.t - (cr?.t ?? b.t)) * 1000, 0)} ms`).join(',')}${ligger.map((q) => ` | ligger ${f(q.d, 1)} m væk, ${f(q.h * 100, 0)} cm over sneen, ${f(q.v, 1)} m/s`).join('')}`,
    );
  }
  console.log(`   i alt: ${af} af ${n} styrt løsner mindst én ski, ${begge} begge`);
  sim.respawn({ navn: '', x: 0, s: 40, v: 14 });
  run(sim, 2, () => ({}));
  const hele = !r.skis.some((s) => s.released) && !sim.ctrl.crashed;
  if (krav) {
    maal('bindinger', af >= n / 2, `${af} af ${n} styrt`);
    maal('ski på igen', hele, 'han kører videre med begge ski efter en ny start');
    maal(
      'løse ski ligger på sneen',
      S.every((q) => q.h > -0.12 && q.h < 0.6),
      S.map((q) => f(q.h * 100, 0)).join(' ') + ' cm',
    );
  } else console.log(`   begge ski på igen efter en ny start: ${hele ? 'ja' : 'NEJ'}`);
}

if (koer('dybde')) {
  // hvor meget af skien er under den sne, man ser, det første kvarte sekund? Oversiden af skien ligger 2,4 cm over sålen
  const sim = newSim({ map: BANER.bjerg }),
    r = sim.rider,
    A = [];
  for (const [sted, kast] of [
    ['Jump 4', null],
    ['The Wall', null],
    ['Big Air', null],
    ['Jump 4', ['back', 0.35, 0.55]],
    ['Jump 4', ['spin', 0.3, 0.55]],
  ]) {
    sim.respawn(sim.terrain.map.spawns.find((q) => q.navn === sted));
    const sp = kast ? thrower(...kast) : () => ({});
    let t1 = null,
      under = 0,
      n = 0,
      dyb = 0;
    const hvor = [];
    run(sim, 10, sp, {
      every: 0,
      each: (s) => {
        if (t1 === null && r.Fn > 40 && s.ctrl.airT > 0.5) t1 = s.time;
        if (t1 === null || s.time - t1 > 0.25) return;
        const dele = [];
        for (const k of r.skis)
          for (const g of k.segs) {
            const a = g.idx * 3,
              d = (s.terrain.visible(r.pos[a], r.pos[a + 2]) - r.pos[a + 1]) * 100 - 1.2; // så langt er oversiden nede
            dyb = Math.max(dyb, d);
            n += g.len;
            if (d > 0) under += g.len;
            dele.push(f(d, 1));
          }
        if (Math.round((s.time - t1) / DT) === 48) hvor.push(...dele);
      },
      stop: (s) => t1 !== null && s.time - t1 > 0.3,
    });
    A.push(under / n);
    console.log(
      `   ${sted} ${kast?.[0] ?? '-'}: ${f((100 * under) / n, 0)} % af skiene under den synlige sne det første kvarte sekund, dybest ${f(dyb, 1)} cm. Efter 0,1 s, hale til snude: ${hvor.join(' ')}`,
    );
  }
  if (krav) maal('ski oven på sneen', Math.max(...A) < 0.1, A.map((x) => f(100 * x, 0)).join(' ') + ' %');
}
if (krav) console.log(fejl ? `FEJL ${fejl} krav ikke nået` : 'alt i orden');
process.exitCode = krav && fejl ? 1 : 0;
