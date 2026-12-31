// Begge hænder på én gang: han skal altid få fat i noget. Peger pinden på det samme greb for begge hænder, skal de begge have fat (Double Safety, Truckdriver, Double Tail).
// node tests/sim/tohaand.mjs [hop, XXL] [kast, 0.6]
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const [, , hop = 'XXL', amp = '0.6'] = process.argv,
  sim = newSim({ gear: 'ski' }),
  PIND = { midt: [0, 0], op: [0, 1], ned: [0, -1], højre: [1, 0], venstre: [-1, 0], 'skråt op': [0.7, 0.7] };
let ok = 0,
  n = 0;
for (const dir of ['pop', 'spin', 'left', 'back', 'front', 'cork'])
  for (const [navn, [x, y]] of Object.entries(PIND)) {
    sim.respawn(spawnOf(sim, hop));
    const base = thrower(dir, 0.28, +amp),
      T = [0, 0, 0]; // sekunder med ingen, én og to hænder på skien
    let t0 = null;
    const ev = run(
      sim,
      14,
      (s, t) => {
        const q = { ...base(s, t) };
        if (!s.ctrl.grounded && base.state() === 'throw' && s.ctrl.airT > 0.12) {
          t0 ??= s.time;
          q.handL = q.handR = Math.min(1, 0.2 + (s.time - t0) / 0.08);
          q.lean = x;
          q.fore = y;
        }
        return q;
      },
      {
        every: 1 / 120,
        each: (s) => {
          if (t0 !== null && !s.ctrl.grounded && base.state() === 'throw')
            T[s.rider.grab.filter(Boolean).length] += 1 / 120;
        },
        stop: (s, t, e) => e.some((z) => z.type === 'crash') || (base.state() === 'done' && s.ctrl.landT > 1),
      },
    );
    const to = !x, // pinden lige op, lige ned eller i midten: det samme greb til begge
      god = to ? T[2] > 0.25 : T[1] + T[2] > 0.25;
    n++;
    if (god) ok++;
    console.log(
      `${god ? 'ok ' : 'NEJ'} ${dir.padEnd(5)} pind ${navn.padEnd(8)} én hånd ${f(T[1])} s, begge ${f(T[2])} s | ${ev.find((e) => e.type === 'land' && e.trick.air > 0.6)?.trick.text ?? `styrt: ${ev.find((e) => e.type === 'crash')?.why}`}`,
    );
  }
console.log(`begge hænder ${ok}/${n}`);
