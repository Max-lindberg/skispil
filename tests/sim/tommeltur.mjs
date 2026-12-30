// Hele turen fra Top med to tommelfingre: sigter efter et tilfældigt rail og et tilfældigt afsæt i hver række, vrider op i god tid og svirper.
// Har han fart nok til at komme over bordet? Den, der intet rører, har altid mest fart, så prøven uden styring kan ikke se det.
// node tests/sim/tommeltur.mjs [ture] [frø] [v = vis hver tur]
import { emptyInput, f, newSim, run } from './lib.mjs';
import { LILLE } from '../../src/core/baner.js';
import { Tommel, felter, paaVej } from '../../src/tommel.js';

const N = +(process.argv[2] ?? 12),
  vis = process.argv.includes('v'),
  tw = process.env.HJ ? { speedHelp: +process.env.HJ } : {}, // HJ=0 slår farthjælpen fra
  sim = newSim({ map: LILLE, tw }),
  top = LILLE.spawns.find((s) => s.navn === 'Top'),
  v0 = process.env.V0 ? +process.env.V0 : (top.v ?? 0);
let a = 7919 * +(process.argv[3] ?? 1);
const R = () => (a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296,
  U = (x, y) => x + (y - x) * R(),
  valg = (L) => L[Math.floor(R() * L.length)],
  blød = (u) => ((u = Math.max(0, Math.min(1, u))), u * u * u * (10 - 15 * u + 6 * u * u)),
  R0 = 55; // pindens radius på en iPhone på tværs
// række: [navn, knækket, afsættenes x]
const RAEKKER = [
    ['Wall', 179.5, [0, -7.4, 7.4, -14.3, 14.3]],
    ['Tubes', 246.5, [0, -7.4, 7.4, -14.3, 14.3]],
    ['Big Air', 345.5, [0, -7.4, 7.4, -14.3, 14.3]],
  ],
  sum = RAEKKER.map(() => ({ n: 0, over: 0, langt: 0, fart: 0 }));
let styrt = 0,
  tid = 0,
  nede = 0;

/** Et menneskes tur: hvor det vil hen, hvor hårdt og hvor skævt det styrer, og hvad det gør på hvert hop. */
const tur = () => ({
  rail: valg([-7.4, 0, 7.4, 3.7, -3.7]),
  nabo: RAEKKER.map(() => (R() < 0.35 ? valg([-1, 1]) : 0)),
  styrke: U(0.5, 0.95),
  skaev: U(-28, 28),
  traeg: U(0.12, 0.28),
  hvil: [U(-6, 6), U(-6, 8)],
  kast: RAEKKER.map(() => ({
    dir: valg([
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [0.7, 0.7],
    ]),
    foer: U(0.6, 2.2),
    tau: U(0.14, 0.45),
    d1: U(40, 75),
    d2: U(65, 125),
    t2: U(0.08, 0.15),
    skaev: U(-20, 20),
    slip: U(0.75, 1.8),
    greb: R() < 0.6 ? valg(['handL', 'handR']) : null,
  })),
});
function spiller(q) {
  const v = new Tommel({ r: R0 }),
    h = new Tommel({ r: R0, svirp: true }),
    knap = { pop: 0, brake: 0, handL: 0, handR: 0 };
  let paa = false,
    e = 0,
    fase = 0,
    t0 = 0,
    p = [0, 0],
    nr = -1;
  q.hop = [];
  return (s, t) => {
    const c = s.ctrl,
      r = s.rider,
      d = -r.com.z,
      i = d < 97 ? -1 : d < 186 ? 0 : d < 254 ? 1 : 2;
    // Når han er landet, vælger han det nærmeste afsæt, og hver tredje gang naboen
    if (i >= 0 && q.hop[i] === undefined && c.grounded) {
      const L = [...RAEKKER[i][2]].sort((a, b) => a - b),
        n = L.indexOf(L.reduce((a, b) => (Math.abs(b - r.com.x) < Math.abs(a - r.com.x) ? b : a)));
      q.hop[i] = L[Math.max(0, Math.min(L.length - 1, n + q.nabo[i]))];
    }
    const maal = i < 0 ? q.rail : (q.hop[i] ?? r.com.x);
    // venstre tommel: sigter mod sit afsæt, men ser først fejlen lidt senere og er skæv
    const vil =
      c.grounded && !c.onRail && c.landT > 0.35
        ? Math.max(-1, Math.min(1, (maal - r.com.x) * 0.13 - r.vcom.x * 0.3))
        : 0;
    e += (vil - e) * (1 / 60 / q.traeg);
    const u = (Math.abs(e) < 0.07 ? 0 : e) * R0 * q.styrke;
    if (!paa) (v.ned(150, 290, t), (paa = true));
    v.flyt(
      150 + u + q.hvil[0] * (u ? 0 : 1),
      290 + Math.abs(u) * Math.tan(q.skaev / 57.3) + q.hvil[1] * (u ? 0 : 1),
      t,
    );
    // højre tommel: vrider op, holder, og svirper lige før kanten
    if (i !== nr) ((nr = i), (fase = 0));
    const K = i >= 0 ? q.kast[i] : null,
      l = c.lip?.k.kind === 'kicker' ? c.lip : null,
      x0 = 720,
      y0 = 290;
    if (K) {
      const [dx, dy] = K.dir,
        cs = Math.cos(K.skaev / 57.3),
        sn = Math.sin(K.skaev / 57.3),
        ax = dx * cs - dy * sn,
        ay = dx * sn + dy * cs,
        naer = RAEKKER[i][1] - 12 - d;
      if (fase === 0 && c.grounded && naer > 0 && naer / Math.max(3, c.speed) < K.tau + K.foer)
        (h.ned(x0, y0, t), (fase = 1), (t0 = t));
      if (fase === 1) {
        const k = blød((t - t0) / 0.2) * K.d1;
        p = [x0 + ax * k, y0 + ay * k];
        h.flyt(...p, t);
        if ((l && l.t < K.tau && t - t0 > 0.25) || naer < -6) ((fase = 2), (t0 = t));
      } else if (fase === 2) {
        const w = (t - t0) / K.t2,
          k = blød(w) * K.d2;
        h.flyt(p[0] - ax * k, p[1] - ay * k, t);
        if (w >= K.slip) (h.op(t), (fase = 3), (t0 = t));
      } else if (fase === 3) {
        if (K.greb) knap[K.greb] = !c.grounded && t - t0 > 0.2 && (c.pred?.t ?? 9) > 0.4 ? 1 : 0;
        if (c.grounded && t - t0 > 0.6) ((fase = 4), (knap.handL = knap.handR = 0));
      }
    }
    h.tick(1 / 60, paaVej(c));
    return { ...emptyInput(), ...felter(v, h, knap) };
  };
}
for (let k = 0; k < N; k++) {
  const q = tur(),
    L = [],
    naaet = [];
  sim.respawn({ ...top, v: v0 });
  let slut = 0,
    foer = 0;
  const ev = run(sim, 60, spiller(q), {
      every: 1 / 240,
      each: (s, t) => {
        const c = s.ctrl,
          d = -s.rider.com.z;
        RAEKKER.forEach(([navn, kn], i) => {
          if (foer < kn - 34 && d >= kn - 34) naaet[i] = { fart: c.speed * 3.6 };
          if (foer < kn && d >= kn && naaet[i]) naaet[i].over = !c.grounded && !c.onRail && c.airT > 0.2;
          if (naaet[i]?.over && naaet[i].lander === undefined && c.grounded && d > kn) naaet[i].lander = d - kn;
        });
        foer = d;
        slut = t;
      },
      stop: (s, t, e) => -s.rider.com.z > 385 || e.some((x) => x.type === 'crash') || (t > 8 && s.ctrl.speed < 0.8),
    }),
    cr = ev.find((e) => e.type === 'crash');
  RAEKKER.forEach(([navn], i) => {
    const o = naaet[i];
    if (!o) return;
    sum[i].n++;
    sum[i].fart += o.fart;
    if (o.over) sum[i].over++;
    if (o.lander > 30) sum[i].langt++;
    L.push(
      `${navn} x ${q.hop[i]} ${f(o.fart, 0)} km/t ${o.over ? 'OVER' + (o.lander !== undefined ? ' +' + f(o.lander, 0) + ' m' : '') : 'for kort'}`,
    );
  });
  if (cr) styrt++;
  else if (-sim.rider.com.z > 380) (nede++, (tid += slut));
  if (vis)
    console.log(
      `tur ${k + 1}: styrke ${f(q.styrke)} skæv ${f(q.skaev, 0)}° | ${L.join(' | ')}${cr ? ` | STYRT ${cr.why} ved ${f(-sim.rider.com.z, 0)}` : ` | nede på ${f(slut, 0)} s`}`,
    );
}
const o = sum.reduce((p, x) => p + x.over, 0),
  n = sum.reduce((p, x) => p + x.n, 0);
console.log(
  `${sum.map((x, i) => `${RAEKKER[i][0]} ${x.over}/${x.n} (${f(x.fart / Math.max(1, x.n), 0)} km/t, for langt ${x.langt})`).join(', ')}, hele vejen ned ${nede}/${N}${nede ? ` på ${f(tid / nede, 0)} s` : ''}, styrt ${styrt}`,
);
console.log(`over bordet med tomlerne ${o}/${n}`);
