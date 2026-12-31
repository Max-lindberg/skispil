// Et kort tryk på grab i et flip: hånden skal nå skien, og han skal lande. De fire flips ligger lige under en dobbelt, for det er dér, det går galt:
// grebet folder ham sammen, og regner han forkert, går han efter en omgang mere, end han kan nå, så et backflip bliver til en halv dobbelt og et styrt.
// node tests/sim/kortgreb.mjs [v = vis alle]
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const vis = process.argv[2],
  sim = newSim({ gear: 'ski' }),
  FLIPS = [
    ['Large', 'back', 0.28, 0.8],
    ['Large', 'front', 0.35, 1],
    ['XXL', 'back', 0.35, 0.6],
    ['XXL', 'front', 0.35, 0.9],
  ],
  PIND = [
    [0, -1],
    [1, 0],
    [-1, 0],
  ];

/** Fingeren er nede fra `ned` til `op`, sekunder efter start. Uden dem er det det samme kast uden greb, og så gives tiden for kanten med tilbage. */
function kast([sted, dir, tau, amp], ned, op, [x, y] = [0, 0]) {
  sim.respawn(spawnOf(sim, sted));
  const base = thrower(dir, tau, amp);
  let kant = null,
    sad = 0;
  const ev = run(
    sim,
    14,
    (s, t) => {
      const q = { ...base(s, t) };
      if (!s.ctrl.grounded && base.state() === 'throw') kant ??= t - s.ctrl.airT;
      if (t > ned && t < op) {
        q.handR = 1;
        if (kant !== null) ((q.lean = x), (q.fore = y));
      }
      return q;
    },
    {
      every: 1 / 120,
      each: (s) => {
        if (s.rider.grab[1]) sad += 1 / 120;
      },
      stop: (s, t, e) => e.some((z) => z.type === 'crash') || (base.state() === 'done' && s.ctrl.landT > 1),
    },
  );
  const T = ev.find((e) => e.type === 'land' && e.trick.air > 0.6)?.trick;
  return { kant, sad, navn: T?.text ?? '-', landet: !!T && !ev.some((e) => e.type === 'crash') };
}

let ok = 0,
  n = 0;
for (const F of FLIPS) {
  const uden = kast(F);
  let q = 0;
  // ned: før kanten, lige efter, og midt i det første. op: så længe efter, at fingeren kom ned (før kanten: så længe efter kanten)
  for (const ned of [-0.12, 0.1, 0.25, 0.45])
    for (const hold of [0.15, 0.28, 0.42]) {
      const K = kast(F, uden.kant + ned, uden.kant + Math.max(0, ned) + hold, PIND[q++ % 3]),
        god = K.landet && K.sad > 0.12;
      n++;
      if (god) ok++;
      if (!god || vis)
        console.log(
          `${god ? 'ok ' : 'NEJ'} ${F.join(' ').padEnd(19)} ned ${f(ned).padStart(5)} s, slap ${f(Math.max(0, ned) + hold)} s: ${K.navn} (uden greb ${uden.navn}${uden.landet ? '' : ', STYRT'}), hånden sad ${f(K.sad)} s${K.landet ? '' : ', STYRT'}`,
        );
    }
}
console.log(`korte greb ${ok}/${n}`);
