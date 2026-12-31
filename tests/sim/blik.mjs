// Hvor ser han hen? node tests/sim/blik.mjs [landing] [switch] [krav]     uden ord: det hele. `krav` fejler, hvis et mål ikke er nået
// Vinklen måles på hovedet selv og ikke på det mål, musklerne får: mellem næsen og det sted på sneen, der ligger 20 m fremme, den vej han kører.
import { BANER } from '../../src/core/baner.js';
import { bakke, f, newSim, run, thrower } from './lib.mjs';

const ord = process.argv.slice(2),
  krav = ord.includes('krav'),
  valgt = ['landing', 'switch'].filter((d) => ord.includes(d)),
  koer = (d) => !valgt.length || valgt.includes(d),
  D = 57.3,
  midt = (a, p = 0.5) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
let fejl = 0;
const maal = (navn, ok, tekst) => {
  if (krav && !ok) fejl++;
  console.log(`${krav ? (ok ? 'OK  ' : 'NEJ ') : '    '}${navn}: ${tekst}`);
};

/** Næsens retning mod det sted, han kører hen: [grader til siden, grader for lavt]. */
function skaev(sim) {
  const r = sim.rider,
    v = r.vcom,
    h = Math.hypot(v.x, v.z) || 1,
    n = r.axis(3, 2, v.clone()).negate(),
    [x, y, z] = [r.pos[9], r.pos[10], r.pos[11]],
    q = [x + (v.x / h) * 20, z + (v.z / h) * 20],
    op = Math.atan2(sim.terrain.height(...q) - y, 20),
    side = Math.atan2(n.x * v.z - n.z * v.x, n.x * v.x + n.z * v.z);
  return [side * D, (op - Math.asin(Math.max(-1, Math.min(1, n.y)))) * D];
}

if (koer('landing')) {
  const A = { ned: [], side: [] };
  let n = 0,
    styrt = 0;
  for (const [navn, steder] of [
    ['bjerg', ['The Wall', 'Big Air', 'Jump 4', 'Medium Jumps', 'Middle Jumps']],
    ['classic', ['Medium', 'Large', 'XXL']],
  ]) {
    const sim = newSim({ map: BANER[navn] });
    for (const kast of [null, ['back', 0.35, 0.55], ['spin', 0.3, 0.55]])
      for (const sted of steder) {
        sim.respawn(sim.terrain.map.spawns.find((q) => q.navn === sted));
        const spil = kast ? thrower(...kast) : () => ({}),
          ned = [],
          side = [];
        let luft = false;
        run(sim, 9, spil, {
          every: 0,
          each: (s) => {
            const c = s.ctrl;
            if (c.airT > 0.6) luft = true;
            if (luft && c.grounded && c.landT < 0.7 && !c.crashed) {
              const [a, b] = skaev(s);
              ned.push(b);
              side.push(Math.abs(a));
            }
          },
          stop: (s) => s.ctrl.crashed || (luft && s.ctrl.grounded && s.ctrl.landT > 1),
        });
        if (!ned.length) continue;
        n++;
        if (sim.ctrl.crashed) styrt++;
        A.ned.push(midt(ned, 0.5));
        A.side.push(midt(side, 0.5));
      }
  }
  maal(
    'landing',
    midt(A.ned) < 25,
    `${n} landinger, ${styrt} styrt. De første 0,7 s peger næsen ${f(midt(A.ned), 0)}° under det sted, han kører hen (9 af 10 under ${f(midt(A.ned, 0.9), 0)}°), og ${f(midt(A.side), 0)}° til siden`,
  );
}

if (koer('switch')) {
  const sim = newSim({ map: bakke(16) }),
    ned = [],
    side = [];
  sim.respawn({ navn: '', x: 0, s: 20, fart: 10, sw: true });
  run(sim, 5, () => ({}), {
    every: 0.05,
    each: (s, t) => {
      if (t < 2) return;
      const [a, b] = skaev(s);
      side.push(Math.abs(a));
      ned.push(b);
    },
  });
  maal(
    'switch',
    sim.ctrl.sw < 0 && midt(side) < 60 && Math.abs(midt(ned)) < 15,
    `sw ${sim.ctrl.sw}, næsen er ${f(midt(side), 0)}° fra fartretningen (øjnene tager resten) og ${f(midt(ned), 0)}° for lavt`,
  );
}

if (krav) console.log(fejl ? `FEJL ${fejl} krav ikke nået` : 'alt i orden');
process.exitCode = krav && fejl ? 1 : 0;
