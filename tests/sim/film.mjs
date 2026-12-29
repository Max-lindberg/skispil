// Billedark af ét kast: node tests/sim/film.mjs ski Medium spin 0.25 '{"pre":0.5,"n":32,"dt":0.06}' ud.png
// "from" starter ved en bestemt tid, "land" starter lidt før landingen.
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
import { frame, sheet } from './tegn.mjs';
const [, , gear = 'ski', spot = 'Medium', dir = 'spin', tau = '0.25', extra = '{}', out = 'ark.png'] = process.argv,
  X = JSON.parse(extra),
  sim = newSim({ gear, tw: X.tw });
sim.respawn(spawnOf(sim, spot, X));
const frames = [],
  spil = thrower(dir === 'carve' || dir === 'brake' ? 'none' : dir, +tau, X.amp ?? 1, X);
let start = 1e9;
const ev = run(
  sim,
  X.T ?? 14,
  (s, t) => {
    const c = s.ctrl,
      lip = c.lip,
      i = spil(s);
    if (start > 1e8) {
      if (X.from !== undefined) start = t >= X.from ? s.time : start;
      else if (X.air !== undefined) start = !c.grounded && c.airT > X.air ? s.time : start;
      else if (X.land !== undefined) start = !c.grounded && c.airT > 0.4 && (c.pred?.t ?? 9) < X.land ? s.time : start;
      else if (lip && lip.k.kind === (X.kind ?? 'kicker') && lip.t < (X.pre ?? 0.5)) start = s.time;
    }
    if (dir === 'carve') i.lean = X.lean ?? 1;
    if (dir === 'brake' && t > (X.from ?? 0)) i.brake = 1;
    return i;
  },
  {
    every: X.dt ?? 0.06,
    each: (s) => {
      if (s.time < start || frames.length >= (X.n ?? 32)) return;
      const c = s.ctrl;
      frames.push(
        frame(
          s,
          `${f(s.time - (spil.t0 < 1e8 ? spil.t0 : start))}s ${c.phase} ${f(c.load, 1)}g L${f(s.rider.L.length(), 0)} ${f(c.speed, 0)}m/s`,
        ),
      );
    },
    stop: () => frames.length >= (X.n ?? 32),
  },
);
console.log(
  ev
    .filter((e) => e.type !== 'spawn')
    .map(
      (e) =>
        `${f(e.t)} ${e.type} ${e.why ?? ''} ${e.navn ?? ''} ${e.trick ? e.trick.text + ' kval ' + f(e.trick.quality) : ''}`,
    )
    .join('\n'),
);
console.log(await sheet(frames, out, X.cols ?? 8));
