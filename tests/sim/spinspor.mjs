// Et spin med greb, skridt for skridt: hvor meget mangler der til en hel eller halv omgang, og hvor hurtigt drejer han? node tests/sim/spinspor.mjs board Large spin 0.5 Indy
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const [, , gear = 'board', spot = 'Large', dir = 'spin', A = '0.5', hand = 'handR', fra = '0.12', til = '9'] =
    process.argv,
  sim = newSim({ gear });
sim.respawn(spawnOf(sim, spot));
const base = thrower(dir, 0.28, +A);
let k = 0;
const V3 = sim.rider.com.constructor;
const ev = run(
  sim,
  16,
  (s, t) => {
    const q = { ...base(s, t) },
      c = s.ctrl;
    if (hand !== '-' && !c.grounded && base.state() === 'throw' && c.airT > +fra && c.airT < +til) q[hand] = 1;
    return q;
  },
  {
    each: (s) => {
      const c = s.ctrl,
        r = s.rider;
      if (!c.grounded && base.state() === 'throw' && k++ % 6 === 0) {
        const UP = new V3(0, 1, 0),
          bx = new V3(r.pos[6] - r.feet.x, r.pos[7] - r.feet.y, r.pos[8] - r.feet.z).normalize(),
          nl = c.pred ? new V3(c.pred.nx, c.pred.ny, c.pred.nz) : UP,
          lh = r.L.clone().normalize(),
          g = (a, b) => f(Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * 57.3, 0),
          P = c.grabP[1] ?? c.grabP[0],
          q = c.qF.clone().conjugate(),
          lf = lh.clone().applyQuaternion(q),
          w = r.wb,
          wf = w.clone().applyQuaternion(q);
        const pp = c.lineP ?? bx,
          nL = new V3().copy(lh).multiplyScalar(Math.sign(lh.dot(pp)) || 1),
          S2 = P
            ? `model: hovedakse ${(() => {
                const M = c.grabP[1] ?? c.grabP[0];
                return M.bal ? f(Math.atan(Math.hypot(...M.bal.slice(0, 3))) * 57.3, 0) : '-';
              })()}°`
            : '';
        console.log(
          `luft ${f(c.airT)} tilbage ${f(c.pred?.t)} | hovedakse fra landing ${g(pp, nl)}°, fra kropslinje ${g(pp, bx)}°, fra ski ${g(pp, c.skiN)}°, L fra landing ${g(nL, nl)}°, L fra hovedakse ${g(nL, pp)}° ${S2} | krop ${g(bx, nl)}° ski ${g(c.skiN, nl)}° fra landingen, L ${f(r.L.length(), 1)} hælder ${g(lh, UP)}° | mål ${f((c.spinGoal ?? 0) * 57.3, 0)}° regnet ${f((c.spun ?? 0) * 57.3, 0)}° behov ${f(c.spinNeed)} fart om krop ${f(w.dot(bx) * 57.3, 0)} om L ${f(w.dot(lh) * 57.3, 0)} om lodret ${f(w.y * 57.3, 0)} inerti-ønske ${f(c.grabI, 1)} har ${f(P?.I, 1)} arme ${f(c.armsIn)} ski mod fart ${f((c.headErr ?? 0) * 57.3, 0)}° | akse ${P?.ak ?? '-'} vægt ${f(c.grabW[1], 1)} greb ${r.grab[0]?.name ?? r.grab[1]?.name ?? '-'} ben ${f(c.p.ext)} drejet ${f((s.tricks.air?.spin ?? 0) * 57.3, 0)}°`,
        );
      }
    },
    stop: (s, t, e) =>
      e.some((z) => z.type === 'crash') || (e.some((z) => z.type === 'land' && z.trick.air > 0.6) && s.ctrl.landT > 1),
  },
);
const L = ev.find((e) => e.type === 'land' && e.trick.air > 0.6)?.trick,
  X = ev.find((e) => e.type === 'crash');
console.log(
  L ? `land ${L.text} spin ${f(L.spinRaw ?? L.spin, 0)}°, landing ${f((L.quality ?? 0) * 100, 0)} %` : 'ingen landing',
  X ? `STYRT ${X.why} ${f(sim.ctrl.landT)} s efter` : '',
);
