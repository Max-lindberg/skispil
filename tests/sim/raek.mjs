// Kan alle grabs nås? Regner kropsstillingen ud for hvert greb og viser, hvor meget armen har til gode.
// node tests/sim/raek.mjs [ski]: med ski prøves hver stilling, spillet kan finde på, i stedet: begge hænder, alle akser, fra samlet til helt strakt,
// og sådan som spillet udfører den, med støvlens grænse. Mangler armen noget dér, når hånden aldrig skien, og grebet udebliver.
import { performance } from 'node:perf_hooks';
import { Quaternion, Vector3 } from 'three';
import { GRABS } from '../../src/core/config.js';
import { PoseSolver } from '../../src/core/pose.js';
import { AKSER, SKAFT, alleGreb, grabPoint } from '../../src/core/reach.js';
import { f, newSim } from './lib.mjs';

/** Så meget mangler hånden (eller den værste af dem, når begge griber) i at nå skien, når kroppen står i stillingen g, m. */
function mangler(r, g, i, si, side, { along, par }) {
  const sk = r.sk,
    S = new PoseSolver(sk),
    t = [new Vector3(), new Vector3()],
    H = par ? [0, 1] : [i],
    p = {
      ...g,
      head: new Quaternion(),
      hand: [new Vector3(-0.3, -0.3, -0.2), new Vector3(0.3, -0.3, -0.2)],
      maxFlex: SKAFT,
    };
  p.hand[1 - i].copy(g.free);
  for (let q = 0; q < 40; q++) {
    S.solve(p, 2);
    for (const h of H) {
      grabPoint(r, p, h === i ? si : 1 - si, along, h === i ? side : -side, t[h]);
      p.hand[h].copy(t[h]).sub(S.pos[2]).applyQuaternion(S.rot[2].clone().conjugate());
    }
  }
  const skulder = (h) => sk.off.shoulder[h].clone().applyQuaternion(S.rot[2]).add(S.pos[2]);
  return Math.max(...H.map((h) => skulder(h).distanceTo(t[h]))) - (sk.upper + sk.grip);
}
if (process.argv[2] === 'ski') {
  const r = newSim({ gear: 'ski' }).rider;
  let ok = 0,
    n = 0;
  for (let ak = 0; ak < AKSER.length; ak++)
    for (const [i, G, si, side] of alleGreb('ski', GRABS, false))
      for (const In of !ak ? [undefined] : ak === 2 ? [2.8, 3.5, 4.5, 6] : [4, 5, 6, 7, 8, 9, 9.5, 10, 10.5, 11, 12]) {
        const m = mangler(r, r.grabShape(i, G, si, side, ak, In), i, si, side, G);
        n++;
        if (m < 0.05) ok++;
        else
          console.log(
            `NEJ ${G.navn} med ${G.par ? 'begge hænder' : i ? 'højre hånd' : 'venstre hånd'}, akse ${ak}, inerti ${In}: armen mangler ${f(m * 100, 0)} cm`,
          );
      }
  console.log(`hånden kan nå skien i ${ok}/${n}`);
  process.exit();
}
for (const gear of ['ski', 'board']) {
  const r = newSim({ gear }).rider,
    sets = gear === 'ski' ? { ski: GRABS.ski } : GRABS.board;
  for (const [hn, set] of Object.entries(sets))
    for (const [key, G] of Object.entries(set)) {
      const i = gear === 'ski' ? 1 : hn === 'front' ? 0 : 1,
        si = gear === 'ski' ? (G.ski === 'same' ? i : 1 - i) : 0,
        side = gear === 'ski' ? G.side * (si ? 1 : -1) : G.side;
      const t = performance.now(),
        p = r.grabPose(i, G, si, side),
        x = p.x;
      console.log(
        `${gear} ${hn.padEnd(5)} ${key.padEnd(9)} ${G.navn.padEnd(10)} til gode ${f(p.slack * 100, 1).padStart(6)} cm | ben ${f(x[0])} com ${f(x[1])}/${f(x[2])} bækken frem ${f(x[3], 0)} side ${f(x[4], 0)} vrid ${f(x[5], 0)} ryg frem ${f(x[6], 0)} side ${f(x[7], 0)} vrid ${f(x[8], 0)} løft ${f(x[9])} vip ${f(x[10], 0)} | ${f(performance.now() - t, 1)} ms`,
      );
    }
}
