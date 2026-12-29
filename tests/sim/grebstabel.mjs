// Hvert greb i hver slags rotation: når hånden frem, og bliver den der? Knappen trykkes 0,12 s efter kanten og holdes hele vejen.
// node tests/sim/grebstabel.mjs ski Large 0.5 [greb,greb]
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
import { GRABS } from '../../src/core/config.js';
const [, , gear = 'ski', spot = 'Large', A = '0.5', kun = ''] = process.argv,
  sim = newSim({ gear }),
  RET = {
    neutral: [0, 0],
    up: [0, 1],
    down: [0, -1],
    away: [1, 0],
    cross: [-1, 0],
    crossUp: [-0.71, 0.71],
    crossDown: [-0.71, -0.71],
  },
  dirs = ['pop', 'spin', 'left', 'back', 'front', 'cork'];
const L =
  gear === 'board'
    ? ['front', 'back'].flatMap((h) =>
        Object.entries(GRABS.board[h]).map(([k, G]) => [h === 'front' ? 0 : 1, k, G.navn]),
      )
    : Object.entries(GRABS.ski).map(([k, G]) => [1, k, G.navn]);
let fik = 0,
  n = 0,
  land = 0;
const T = [],
  H = [];
for (const [i, k, navn] of L) {
  if (kun && !kun.split(',').includes(navn)) continue;
  const o = [];
  for (const d of dirs) {
    sim.respawn(spawnOf(sim, spot));
    const base = thrower(d, 0.28, +A);
    let [sx, sy] = RET[k];
    if (gear === 'board') {
      const toe = i === 0 ? sx : -sx;
      sx =
        k === 'cross' || k === 'crossUp' || k === 'crossDown'
          ? (i === 0 ? 1 : -1) * Math.abs(sx)
          : k === 'away'
            ? i === 0
              ? -1
              : 1
            : sx;
    } else sx *= i ? 1 : -1;
    let t0 = null,
      fat = null,
      holdt = 0,
      tl = 0,
      min = 9,
      hvad = null;
    const ev = run(
      sim,
      16,
      (s, t) => {
        const q = { ...base(s, t) },
          c = s.ctrl;
        if (!c.grounded && base.state() === 'throw' && c.airT > 0.12) {
          if (t0 === null) {
            t0 = s.time;
            tl = c.pred?.t ?? 0;
          }
          q[i ? 'handR' : 'handL'] = 1;
          q.lean = sx;
          q.fore = sy;
        }
        return q;
      },
      {
        each: (s) => {
          if (s.rider.grab[i]) {
            holdt += 1 / 60;
            hvad = s.rider.grab[i].name;
            fat ??= s.time - t0;
          } else if (t0 !== null && !s.ctrl.grounded) min = Math.min(min, s.ctrl.grabDist ?? 9);
        },
        stop: (s, t, e) =>
          e.some((z) => z.type === 'crash') ||
          (e.some((z) => z.type === 'land' && z.trick.air > 0.6) && s.ctrl.landT > 1),
      },
    );
    const ok = ev.some((e) => e.type === 'land' && e.trick.air > 0.6) && !ev.some((e) => e.type === 'crash');
    n++;
    if (ok) land++;
    if (fat !== null) {
      fik++;
      T.push(fat);
      H.push(holdt / Math.max(0.1, tl - fat));
    }
    o.push(
      `${d} ${fat === null ? `NEJ ${f(min * 100, 0)}cm` : `${f(fat)}s ${f((holdt / Math.max(0.1, tl - fat)) * 100, 0)}%`}${hvad && hvad !== navn ? '(' + hvad + ')' : ''}${ok ? '' : ' STYRT'}`.padEnd(
        22,
      ),
    );
  }
  console.log(navn.padEnd(11), o.join(''));
}
T.sort((a, b) => a - b);
console.log(
  `${gear} ${spot} kast ${A}: fat ${fik}/${n}, landet ${land}/${n}, tid til fat ${f(T[T.length >> 1])} s (90 % under ${f(T[Math.floor(T.length * 0.9)])}), holdt ${f((H.reduce((a, b) => a + b, 0) / H.length) * 100, 0)} % af tiden`,
);
