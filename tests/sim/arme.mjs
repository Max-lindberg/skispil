// Er armene lange og løse, og svinger de med højre pind, eller er de bukkede som på en T-rex? Måler de rigtige kroppe, ikke det, styringen beder om.
// node tests/sim/arme.mjs ski [v]
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const [, , gear = 'ski', v = ''] = process.argv,
  sim = newSim({ gear }),
  r = sim.rider,
  V3 = r.com.constructor,
  D = 57.3;
const pt = (i) => new V3(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]),
  ax = (i, k) => r.axis(i, k, new V3()),
  haand = (i) => r.point(5 + i * 2, r.sk.off.grip, new V3());
/** Albuens bøjning i grader, og hånden set fra bækkenet: højde, ud til egen side, frem. Alt i cm og i brystets egen retning, men lodret efter sneen. */
function maal() {
  const c = sim.ctrl,
    n = c.grounded ? c.skiN.clone().normalize() : ax(2, 1),
    side = ax(2, 0).addScaledVector(n, -ax(2, 0).dot(n)).normalize(),
    frem = new V3().crossVectors(n, side).normalize(),
    b = pt(0);
  return [0, 1].map((i) => {
    const h = haand(i).sub(b);
    return {
      alb: Math.acos(Math.min(1, Math.max(-1, ax(4 + i * 2, 1).dot(ax(5 + i * 2, 1))))) * D,
      op: h.dot(n) * 100,
      ud: h.dot(side) * (i ? 1 : -1) * 100,
      frem: h.dot(frem) * 100,
      x: h.dot(side) * 100,
    };
  });
}
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1],
  snit = (a) => a.reduce((x, y) => x + y, 0) / a.length,
  P9 = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.9)],
  krav = [],
  K = (navn, ok, tekst) => {
    krav.push(ok);
    if (v || !ok) console.log(`${ok ? 'ok   ' : 'STYRT'} ${navn}: ${tekst}`);
  };
const FLAD = { navn: '', x: -33, s: 60, v: 10 };
{
  // 1) kører bare
  sim.respawn(FLAD);
  const L = [];
  run(sim, 6, () => ({}), {
    each: (s, t) => {
      if (t > 2.5 && s.ctrl.grounded) L.push(maal());
    },
  });
  const alb = L.flat().map((q) => q.alb),
    op = L.flat().map((q) => q.op),
    ud = [0, 1].map((i) => med(L.map((q) => q[i].ud)));
  K('ro: lange arme', P9(alb) < 42, `albuen ${f(med(alb), 0)}° i midten, 90 % under ${f(P9(alb), 0)}° (krav 42)`);
  K('ro: hænderne lavt', P9(op) < 6, `${f(med(op), 0)} cm i forhold til bækkenet (krav højst 6)`);
  K('ro: hænderne kan ses bagfra', Math.min(...ud) > 24, `${ud.map((q) => f(q, 0)).join(' og ')} cm ud (krav 24)`);
}
// Linjen fra venstre til højre hånd, set oppefra i forhold til køreretningen. Den viser, hvor langt begge arme er svunget rundt.
const linje = () => {
    const c = sim.ctrl,
      n = c.skiN.clone().normalize(),
      fr = c.travel.clone().addScaledVector(n, -c.travel.dot(n)).normalize(),
      si = new V3().crossVectors(fr, n).normalize(),
      d = haand(1).sub(haand(0));
    return Math.atan2(d.dot(fr), d.dot(si)) * D;
  },
  wrap = (x) => ((x + 540) % 360) - 180;
for (const [navn, k] of [
  ['venstre', -1],
  ['højre', 1],
]) {
  // 2) pinden til siden og tilbage: begge arme svinger med, og de er lange hele vejen
  sim.respawn(FLAD);
  const L = [],
    S = [];
  let l0 = 0;
  run(sim, 3.6, (s, t) => ({ tx: t > 2.5 && t < 3.3 ? k : 0 }), {
    each: (s, t) => {
      if (t <= 2.5) l0 = linje();
      else if (t < 3.3) {
        L.push(...maal().map((q) => q.alb));
        S.push([t - 2.5, wrap(linje() - l0) * -k]);
      }
    },
  });
  const naar = (x) => S.find((q) => q[1] > x)?.[0] ?? 9,
    slut = S[S.length - 1][1];
  K(`pind ${navn}: lange arme`, P9(L) < 55, `albuen ${f(med(L), 0)}° i midten, 90 % under ${f(P9(L), 0)}° (krav 55)`);
  K(
    `pind ${navn}: med det samme`,
    naar(12) < 0.17,
    `12° efter ${f(naar(12), 2)} s (krav 0,17), 60° efter ${f(naar(60), 2)} s`,
  );
  K(`pind ${navn}: svinger langt`, slut > 90, `${f(slut, 0)}° rundt (krav 90)`);
}
for (const [spot, dir, amp] of [
  ['Large', 'pop', 1],
  ['Large', 'spin', 0.45],
  ['Large', 'left', 0.45],
  ['XXL', 'spin', 0.7],
  ['Large', 'back', 0.65],
  ['XXL', 'cork', 0.7],
]) {
  // 3) i luften
  sim.respawn(spawnOf(sim, spot));
  const kast = thrower(dir, 0.3, amp),
    L = [];
  const ev = run(sim, 14, (s) => kast(s), {
    each: (s) => {
      const c = s.ctrl;
      if (!c.grounded && c.airT > 0.35 && (c.pred?.t ?? 9) > 0.25) L.push(maal());
    },
    stop: (s, t, e) => e.some((x) => x.type === 'crash' || (x.type === 'land' && x.trick.air > 0.6)),
  });
  const alb = L.flat().map((q) => q.alb),
    T = ev.find((x) => x.type === 'land')?.trick;
  K(
    `luft ${spot} ${dir} ${amp}`,
    P9(alb) < 60,
    `albuen ${f(med(alb), 0)}° i midten, 90 % under ${f(P9(alb), 0)}° (krav 60), hænder ${f(med(L.flat().map((q) => q.op)), 0)} cm op og ${f(med(L.flat().map((q) => q.ud)), 0)} cm ud | ${T?.text ?? 'styrt'}`,
  );
}
console.log(`${krav.filter(Boolean).length}/${krav.length}`);
