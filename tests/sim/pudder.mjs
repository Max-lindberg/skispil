// Pudder med sving i forskellig styrke og takt: bliver man stående, og svinger man?
import { f, newSim, run, spawnOf } from './lib.mjs';
let ok = 0,
  n = 0;
for (const gear of ['ski', 'board']) {
  const sim = newSim({ gear }),
    L = [];
  for (const a of [0, 0.4, 0.7, 1])
    for (const p of [1.2, 1.8]) {
      sim.respawn(spawnOf(sim, 'Powder'));
      let x0 = 1e9,
        x1 = -1e9,
        air = 0,
        k = 0;
      const ev = run(sim, 8, (s, t) => ({ lean: a * Math.sin((t / p) * Math.PI) }), {
          each: (s) => {
            x0 = Math.min(x0, s.rider.com.x);
            x1 = Math.max(x1, s.rider.com.x);
            k++;
            if (!s.ctrl.grounded) air++;
          },
          stop: (s, t, e) => e.some((q) => q.type === 'crash'),
        }),
        c = ev.find((e) => e.type === 'crash');
      n++;
      if (!c) ok++;
      L.push(
        `${a}/${p}: ${c ? 'STYRT ' + c.why : 'ok'} v ${f(sim.ctrl.speed, 0)} bredde ${f(x1 - x0, 0)} luft ${f((air / k) * 100, 0)}%`,
      );
    }
  console.log(gear, L.join(' | '));
}
console.log(`${ok}/${n}`);
