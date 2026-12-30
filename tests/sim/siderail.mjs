// Kører han ind i siden på et rail, skal han stadig mærke det. Og falder han på et, må han ikke synke igennem. node tests/sim/siderail.mjs [v]
import { f, newSim, run } from './lib.mjs';
import { BANER } from '../../src/core/baner.js';
const sim = newSim({ map: BANER.claw }),
  r = sim.rider,
  G = 180 / Math.PI;
let n = 0,
  ramt = 0,
  gennem = 0;
for (const [i, rl] of sim.terrain.rails.entries())
  for (const del of [0.35, 0.6])
    for (const vin of [15, 30, 45])
      for (const side of [-1, 1])
        for (const v of [8, 14]) {
          const q = rl.seg.find((q) => q.run + q.l >= rl.len * del) ?? rl.seg.at(-1),
            px = q.ax + q.dx * (rl.len * del - q.run),
            pz = q.az + q.dz * (rl.len * del - q.run),
            o = {};
          sim.terrain.sample(px, pz, o);
          const hoj = q.ay + q.dy * (rl.len * del - q.run) - o.h;
          const a = (vin * Math.PI) / 180,
            frem = 3,
            x = px + side * frem * Math.sin(a),
            s = -pz - frem * Math.cos(a);
          sim.respawn({ navn: 'x', x, s, v, yaw: -side * vin });
          /* grader, + er mod højre */ let kryds = false;
          const ev = run(sim, 1.6, () => ({}), {
            every: 1 / 120,
            each: () => {
              const sd = (r.com.x - px) * side;
              if (sd < -0.4) kryds = true;
            },
            stop: (q, t, e) => e.some((z) => z.type === 'crash'),
          });
          const cr = ev.find((e) => e.type === 'crash');
          n++;
          if (cr) ramt++;
          else if (kryds) gennem++;
          if (process.argv[2])
            console.log(
              `rail ${i} ${rl.o.shape} ${f(hoj)} m højt, ${vin}° fra ${side > 0 ? 'højre' : 'venstre'} ${v} m/s: ${cr ? 'styrt ' + cr.why : kryds ? 'kom over på den anden side' : 'blev på sin side'}`,
            );
        }
console.log(
  `${n} gange ind i siden: styrt ${ramt}, over på den anden side ${gennem}, blev ${n - ramt - gennem}\n${ramt >= 35 ? 1 : 0}/1`,
); // 73 af 120, efter at stolperne og railets indre er blevet faste. 38, da skiene gik igennem dem
