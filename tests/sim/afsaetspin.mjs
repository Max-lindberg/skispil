// Rammer afsættet det spin, det sigter efter? node tests/sim/afsaetspin.mjs ski
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const [, , gear = 'ski'] = process.argv,
  sim = newSim({ gear }),
  IM = gear === 'board' ? 2.68 : 3.2,
  G = [];
for (const spot of ['Medium', 'Large', 'XXL'])
  for (const dir of ['spin'])
    for (const tau of [0.2, 0.28, 0.36])
      for (const amp of [0.25, 0.35, 0.45, 0.55, 0.65, 0.8, 1]) {
        sim.respawn(spawnOf(sim, spot));
        const base = thrower(dir, tau, amp);
        let o = null,
          plan = null;
        run(sim, 18, (s, t) => base(s, t), {
          each: (s) => {
            const c = s.ctrl;
            if (c.grounded && base.state() === 'throw' && c.throwAmp)
              plan = {
                goal: c.spinGoal * 57.3,
                T: c.throwTair,
                m: Math.hypot(c.throwAmp.x, c.throwAmp.y) * 26,
                raw: amp,
              };
            if (!o && !c.grounded && base.state() === 'throw' && c.airT > 0.12)
              o = {
                L: Math.abs(s.rider.L.dot(c.lineB)),
                Lh: Math.sqrt(Math.max(0, s.rider.L.lengthSq() - s.rider.L.dot(c.lineB) ** 2)),
                T: c.pred.t + c.airT,
              };
          },
          stop: (s, t, e) => e.some((z) => z.type === 'crash') || o,
        });
        if (!o || !plan) continue;
        const A = ((o.L * o.T) / IM / sim.rider.inertiK) * 57.3;
        G.push(A / plan.goal);
        console.log(
          `${spot.padEnd(6)} tau ${tau} kast ${amp}: mål ${f(plan.goal, 0)}° → venter ${f(A, 0)}° (${f(A / plan.goal)}) | L ${f(o.L, 1)} af ønsket ${f(plan.m, 1)} (${f(o.L / plan.m)}), på tværs ${f(o.Lh, 1)} | svæv ${f(o.T)} s`,
        );
      }
G.sort((a, b) => a - b);
console.log(
  `${gear}: venter/mål ${f(G[G.length >> 1])} i midten, ${f(G[Math.floor(G.length * 0.1)])}-${f(G[Math.floor(G.length * 0.9)])}`,
);
