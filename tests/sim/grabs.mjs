// Prøver alle grabs: når hånden kanten, hvor længe holdes grebet, og landes hoppet?
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const [, , gear = 'ski', spot = 'Large', dir = 'pop', amp = '1', gb = '0.42'] = process.argv,
  sim = newSim({ gear });
// for ski: x = udad fra kroppen. For bræt: x = væk fra den kant, hånden skal række over til.
const pinde = {
    neutral: [0, 0],
    frem: [0, 1],
    tilbage: [0, -1],
    ud: [1, 0],
    ind: [-1, 0],
    indFrem: [-0.75, 0.75],
    indTilbage: [-0.75, -0.75],
  },
  set = new Set();
let ok = 0,
  n = 0;
for (const hand of ['handL', 'handR'])
  for (const [navn, [x, y]] of Object.entries(pinde)) {
    const sg = hand === 'handL' ? -1 : 1;
    sim.respawn(spawnOf(sim, spot));
    const spil = thrower(dir, 0.3, +amp, { grab: hand, lean: x * sg, fore: y, ga: 0.12, gb: +gb });
    let min = 9,
      held = 0,
      maxF = 0;
    const ev = run(sim, 16, spil, {
      each: (s) => {
        const c = s.ctrl,
          i = hand === 'handL' ? 0 : 1;
        if (c.reach[i] > 0) min = Math.min(min, c.grabDist ?? 9);
        const g = s.rider.grab[i];
        if (g) {
          held += 1 / 60;
          maxF = Math.max(maxF, g.f ?? 0);
        }
      },
      stop: (s, t, e) =>
        e.some((q) => q.type === 'crash') ||
        (e.some((q) => q.type === 'land' && q.trick.air > 0.6) && s.ctrl.landT > 1),
    });
    const g = ev.find((e) => e.type === 'grab'),
      land = ev.find((e) => e.type === 'land' && e.trick.air > 0.6),
      cr = ev.find((e) => e.type === 'crash');
    n++;
    if (g && held > 0.35 && land && !cr && !set.has(hand + g.navn)) ok++;
    if (g) set.add(hand + g.navn); // hvert greb skal være sit eget
    console.log(
      `${gear} ${hand} ${navn.padEnd(10)} ${(g?.navn ?? 'ingen').padEnd(11)} holdt ${f(held)} s  mindste afstand ${f(min)} m  kraft ${f(maxF, 0)} N  slap ${ev.filter((e) => e.type === 'slip-grab').length}  ${land?.trick.text ?? cr?.why ?? '-'}  ${cr ? 'STYRT ' + cr.why : 'landet'}`,
    );
  }
console.log(`grabs ok ${ok}/${n}`);
