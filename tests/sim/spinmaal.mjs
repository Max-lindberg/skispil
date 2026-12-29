// Hvad giver et spin-kast? Impulsmoment mod mål, samlet drejning, skævhed i landingen og den inerti, kroppen har haft undervejs.
// node tests/sim/spinmaal.mjs ski [hånd]
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const [, , gear = 'ski', hand = '-'] = process.argv,
  sim = newSim({ gear }),
  V3 = sim.rider.com.constructor;
let ok = 0,
  n = 0;
const E = [],
  K = [],
  G = [];
for (const spot of ['Medium', 'Large', 'XXL'])
  for (const dir of ['spin', 'left'])
    for (const amp of [0.2, 0.3, 0.4, 0.5, 0.65, 0.8, 1]) {
      sim.respawn(spawnOf(sim, spot));
      const base = thrower(dir, 0.28, amp);
      let o = null,
        sid = null;
      const ev = run(
        sim,
        18,
        (s, t) => {
          const q = { ...base(s, t) },
            c = s.ctrl;
          if (hand !== '-' && !c.grounded && base.state() === 'throw' && c.airT > 0.15) q[hand] = 1;
          return q;
        },
        {
          each: (s) => {
            const c = s.ctrl,
              r = s.rider;
            if (!c.grounded && base.state() === 'throw') {
              if (!o && c.airT > 0.1)
                o = {
                  L: r.L.length(),
                  Ly: r.L.y,
                  maal: (c.spinGoal ?? 0) * 57.3,
                  goal: Math.abs(c.throwAmp.x * 26),
                  T: c.pred?.t + c.airT,
                };
              if (c.pred && !c.pred.none) {
                const nl = new V3(c.pred.nx, c.pred.ny, c.pred.nz),
                  bx = new V3(r.pos[6] - r.feet.x, r.pos[7] - r.feet.y, r.pos[8] - r.feet.z).normalize();
                sid = {
                  krop: Math.acos(Math.min(1, bx.dot(nl))) * 57.3,
                  ski: Math.acos(Math.min(1, c.skiN.dot(nl))) * 57.3,
                };
              }
            }
          },
          stop: (s, t, e) =>
            e.some((z) => z.type === 'crash') ||
            (e.some((z) => z.type === 'land' && z.trick.air > 0.6) && s.ctrl.landT > 1.2),
        },
      );
      const L = ev.find((e) => e.type === 'land' && e.trick.air > 0.6)?.trick,
        X = ev.find((e) => e.type === 'crash'),
        B = ev.find((e) => e.type === 'bail')?.trick,
        T = L ?? B;
      if (!o || !T) {
        console.log(spot, dir, amp, 'intet', X?.why);
        continue;
      }
      const sp = Math.abs(T.spinRaw ?? T.spin),
        off = Math.abs(sp - Math.round(sp / 180) * 180);
      n++;
      if (L && !X) ok++;
      E.push(off);
      if (sid) K.push(sid.krop);
      if (o.maal) G.push(sp / o.maal);
      console.log(
        `${gear} ${spot.padEnd(6)} ${dir.padEnd(4)} ${f(amp)}: L ${f(o.L, 1)} (lodret ${f(Math.abs(o.Ly), 1)}, mål ${f(o.goal, 1)}) tid ${f(o.T)} s, drejet ${f(sp, 0)}°, ${f(off, 0)}° fra halv omgang, inerti ${f((o.L * o.T) / (sp / 57.3), 1)} | lige før: krop ${f(sid?.krop, 0)}° ski ${f(sid?.ski, 0)}° | ${X ? 'STYRT ' + X.why : `${L.text} landing ${f((L.quality ?? 0) * 100, 0)} %`}`,
      );
    }
E.sort((a, b) => a - b);
K.sort((a, b) => a - b);
G.sort((a, b) => a - b);
console.log(
  `${gear} ${hand}: landet ${ok}/${n}, afstand til halv omgang ${f(E[E.length >> 1], 0)}° i midten, 90 % under ${f(E[Math.floor(E.length * 0.9)], 0)}° | drejet i forhold til mål ${f(G[G.length >> 1])} (${f(G[Math.floor(G.length * 0.1)])}-${f(G[Math.floor(G.length * 0.9)])}) | kroppen skæv i landingen ${f(K[K.length >> 1], 0)}°, 90 % under ${f(K[Math.floor(K.length * 0.9)], 0)}°`,
);
