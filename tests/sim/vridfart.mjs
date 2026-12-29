// Må overkroppen koste fart? Holder højre pind stille i otte retninger på en jævn bakke og ser, hvad farten er efter 4 s mod slet ikke at røre den.
// node tests/sim/vridfart.mjs [v = vis alle]
import { bakke, f, newSim, run } from './lib.mjs';
const vis = process.argv.includes('v'),
  sim = newSim({ map: bakke(9) }),
  RETN = [
    ['intet', 0, 0],
    ['højre', 1, 0],
    ['venstre', -1, 0],
    ['op', 0, 1],
    ['ned', 0, -1],
    ['skråt op', 0.7, 0.7],
    ['skråt ned', -0.7, -0.7],
    ['halvt ned', 0, -0.55],
    ['halvt op', 0, 0.55],
  ];
let ok = 0,
  n = 0;
for (const v of [8, 12, 17]) {
  let ref = 0;
  for (const [navn, tx, ty] of RETN) {
    sim.respawn({ navn: 'x', x: 0, s: 20, v });
    const ev = run(sim, 5, (s, t) => (t > 1 ? { tx, ty } : {})),
      slut = sim.rider.vcom.length(),
      cr = ev.some((e) => e.type === 'crash');
    if (!tx && !ty) ref = slut;
    else {
      n++;
      if (!cr && Math.abs(slut - ref) < 0.45) ok++;
    }
    if (vis || cr || Math.abs(slut - ref) >= 0.45)
      console.log(
        `   ${f(v * 3.6, 0)} km/t, ${navn.padEnd(10)} efter 4 s ${f(slut * 3.6, 1)} km/t, forskel ${f((slut - ref) * 3.6, 1)}${cr ? ' STYRT' : ''}`,
      );
  }
}
console.log(`overkroppen koster ingen fart ${ok}/${n}`);
