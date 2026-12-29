// Hårde sving med fuld venstre pind i høj fart. Skien er blød, så man kan se den bøje i en butter, men på kant skal den stadig holde sporet.
// Bøjer den for meget dér, drejer den skarpere, end han læner sig, snude og hale slipper, og han vælter. Kravet står i run.mjs.
// node tests/sim/haardesving.mjs ski [linjer]
import { bakke, f, newSim, run } from './lib.mjs';
const [, , gear = 'ski', vis] = process.argv,
  sim = newSim({ gear });
sim.setMap(bakke(18));
let n = 0,
  ok = 0,
  alt = 0;
for (const v of [7, 8, 9, 10, 11, 12, 13, 14])
  for (const T of [1.7, 1.4])
    for (const side of [1, -1]) {
      sim.respawn({ x: 0, s: 60, v, navn: 'c' });
      let skrid = 0,
        k = 0,
        til = 0;
      const ev = run(sim, 7, (_, t) => ((til = t), { lean: side * Math.sign(Math.sin((t / T) * Math.PI)) }), {
          each: () => {
            skrid += Math.max(...sim.rider.skis.map((s) => s.slip));
            k++;
          },
          stop: (_, t, ev) => ev.some((x) => x.type === 'crash'),
        }),
        cr = ev.find((x) => x.type === 'crash');
      n++;
      if (!cr) ok++;
      alt += skrid / k;
      if (vis === 'linjer' || cr)
        console.log(
          `${cr ? 'STYRT' : 'ok   '} ${gear} ${v} m/s, skifter hvert ${f(T, 1)} s, ${side > 0 ? 'højre' : 'venstre'} først: skrider ${f(skrid / k)} m/s i snit${cr ? `, ${cr.why} efter ${f(til, 1)} s` : ''}`,
        );
    }
if (vis !== 'linjer') console.log(`hårde sving: ${ok}/${n} bliver stående, skiene skrider ${f(alt / n)} m/s i snit`);
