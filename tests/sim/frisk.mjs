// Et helt nyt spil igen og igen med vilde knapper: finder tal, der først får en værdi senere i turen, og som gør kroppen til NaN, hvis man fx holder bremsen inde, fra før man lander.
// Hvert spil kører i sin egen proces, for det er kun i et helt nyt spil, fejlen kan ses.
// node tests/sim/frisk.mjs [antal pr. bane] [frø]
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BANER } from '../../src/core/baner.js';
import { newSim } from './lib.mjs';
const [, , antal = '8', froe = '1', bane, nr] = process.argv;

async function et(bane, k) {
  let a = +froe * 7919 + k * 104729 + 13;
  const R = () => (a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296,
    pick = (l) => l[Math.floor(R() * l.length)],
    sim = newSim({ map: BANER[bane] }),
    sp = { ...pick(sim.terrain.map.spawns) },
    S = new Float32Array(sim.rider.n * 7),
    vild = k % 3; // 0 = bremser meget, 1 = kaster meget, 2 = lidt af det hele
  if (k % 2) sp.v = 9;
  let i = {},
    hold = 0,
    sidst = '';
  try {
    sim.respawn(sp);
    for (let n = 0; n < 60 * 14; n++) {
      if (hold-- <= 0) {
        hold = 3 + R() * 50;
        const s = () => (R() < 0.35 ? 0 : R() < 0.4 ? pick([-1, 1]) : R() * 2 - 1);
        i = {
          lean: s(),
          fore: vild === 1 ? s() : 0,
          tx: vild ? s() : 0,
          ty: vild ? s() : 0,
          crouch: R() < 0.5 ? R() : 0,
          handL: R() < 0.2 ? 1 : 0,
          handR: R() < 0.2 ? 1 : 0,
          brake: R() < [0.6, 0.1, 0.25][vild] ? 1 : 0,
        };
        if (sim.ctrl.crashed && R() < 0.3) sim.respawn(sp);
      }
      sidst = `${(n / 60).toFixed(1)} s, ${JSON.stringify(i)}`;
      sim.advance(1 / 60, i);
      sim.snapshot(S);
      if (!S.every(Number.isFinite)) throw new Error('NaN');
    }
  } catch (e) {
    console.log(`FEJL ${bane} nr. ${k} fra ${sp.navn}: ${e.message} efter ${sidst}`);
    process.exitCode = 1;
  }
}

if (bane) await et(bane, +nr);
else {
  const koe = ['bjerg', 'claw', 'classic'].flatMap((b) => Array.from({ length: +antal }, (_, k) => [b, k])),
    alle = koe.length;
  let fejl = 0;
  const arbejd = async () => {
    for (let q; (q = koe.shift());)
      await new Promise((ok) =>
        execFile(process.execPath, [fileURLToPath(import.meta.url), antal, froe, ...q.map(String)], (e, ud) => {
          if (e) (fejl++, console.log(ud.trim() || e.message));
          ok();
        }),
      );
  };
  await Promise.all([arbejd(), arbejd(), arbejd()]);
  console.log(`${alle} nye spil på tre baner, ${fejl} gik i stå`);
  process.exitCode = fejl ? 1 : 0;
}
