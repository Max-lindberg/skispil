// En tur ned gennem parken uden styring: hvilke hop rammer han, hvor langt flyver han, og hvor hårdt lander han?
// node tests/sim/parktur.mjs [x,x,...] ['{"s":3,"v":0,"slut":650}'] [v = spor]
import { f, newSim, run } from './lib.mjs';
import { BANER } from '../../src/core/baner.js';
const xs = (process.argv[2] ?? '0').split(',').map(Number),
  X = JSON.parse(process.argv[3] ?? '{}'),
  vis = process.argv[4] === 'v',
  sim = newSim({ map: BANER[X.bane ?? 'claw'] }),
  T = sim.terrain;
let ok = 0;
for (const x of xs) {
  sim.respawn({ navn: 'x', x, s: X.s ?? 3, v: X.v ?? T.map.spawns[0].v ?? 0 }); // samme startfart som i spillet
  const L = [],
    spor = [];
  let luft = null;
  const ev = run(sim, 100, () => X.inp ?? {}, {
    every: 1 / 120,
    each: (s, t) => {
      const c = s.ctrl,
        r = s.rider,
        S = -r.com.z;
      if (!c.grounded && !luft) luft = { s: S, x: r.com.x, v: c.speed, t: s.time, y: r.com.y, lip: L.sidst };
      if (c.lip?.k) L.sidst = c.lip.k.P?.navn ?? 'rail';
      if (luft) luft.top = Math.max(luft.top ?? -1e9, r.com.y);
      if (c.grounded && luft) {
        const a = s.time - luft.t;
        if (a > 0.3)
          L.push(
            `${luft.lip ?? 'bule'} s ${f(luft.s, 0)} ${f(luft.v * 3.6, 0)} km/t luft ${f(a, 2)} s ${f(S - luft.s, 0)} m, lander s ${f(S, 0)} x ${f(r.com.x, 1)}`,
          );
        luft = null;
      }
      if (vis && Math.floor(S / 10) !== spor.n) {
        spor.n = Math.floor(S / 10);
        spor.push(`${f(S, 0)}: ${f(c.speed * 3.6, 0)} km/t x ${f(r.com.x, 1)} ${c.phase} last ${f(c.load, 1)}`);
      }
    },
    stop: (s, t, e) =>
      e.some((q) => q.type === 'crash') || -s.rider.com.z > (X.slut ?? 660) || (t > 12 && s.ctrl.speed < 0.6),
  });
  const cr = ev.find((e) => e.type === 'crash');
  if (!cr) ok++;
  console.log(
    `\n== x ${x}: ${cr ? `STYRT ${cr.why} ved s ${f(-sim.rider.com.z, 0)}` : `helt ned til s ${f(-sim.rider.com.z, 0)}`} på ${f(sim.time, 0)} s\n  ${L.join('\n  ')}\n  ${ev
      .filter((e) => e.type === 'land' && e.trick.air > 0.6)
      .map((e) => `kval ${f(e.trick.quality)}`)
      .join(' ')}${vis ? '\n    ' + spor.join('\n    ') : ''}`,
  );
}
console.log(`\nuden styring ${ok}/${xs.length}`);
