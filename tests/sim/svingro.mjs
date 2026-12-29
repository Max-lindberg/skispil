// Konstant sving: hvor roligt, hvor skarpt og hvor meget sideglid? node tests/sim/svingro.mjs ski '{"off":"balL"}'
import { bakke, f, newSim, run } from './lib.mjs';
const [, , gear = 'ski', extra = '{}'] = process.argv,
  X = JSON.parse(extra);
globalThis.DBG = { ...Object.fromEntries((X.off ?? '').split(',').map((k) => [k, true])), ...(X.dbg ?? {}) };
const sim = newSim({ gear, tw: X.tw, map: bakke(X.grad ?? 20) });
let out = [];
for (const v of X.v ?? [8, 13])
  for (const L of X.L ?? [0.3, 0.6, 0.9]) {
    sim.respawn({ x: 0, s: 60, v, navn: 'c' });
    const F = [];
    let slip = 0,
      n = 0,
      turn = 0,
      phi = 0,
      body = 0,
      frc = 0,
      vv = 0;
    const ev = run(sim, 2.6, () => ({ lean: L }), {
      every: 1 / 240,
      each: (s, t) => {
        if (t < 0.9) return;
        const c = s.ctrl,
          r = s.rider,
          a = r.com.clone().sub(r.feet);
        F.push(r.Fn / (r.total * 9.81));
        slip += Math.max(...r.skis.map((k) => k.slip));
        turn += Math.abs(c.turnF);
        phi += c.phi;
        body += Math.atan2(a.dot(c.right), a.dot(c.n));
        frc += Math.atan2(c.dc.dot(c.right), c.dc.dot(c.n));
        vv += c.speed;
        n++;
      },
      stop: (s, t, e) => e.some((x) => x.type === 'crash'),
    });
    const m = F.reduce((a, b) => a + b, 0) / F.length,
      sd = Math.sqrt(F.reduce((a, b) => a + (b - m) ** 2, 0) / F.length),
      cr = ev.find((e) => e.type === 'crash');
    out.push(
      `v${v} L${L}: sd ${f(sd)} r ${f(vv / turn, 0)}m slip ${f(slip / n, 1)} krop ${f((body / n) * 57.3, 0)}/${f((phi / n) * 57.3, 0)}/${f((frc / n) * 57.3, 0)}°${cr ? ' STYRT' : ''}`,
    );
  }
console.log((X.navn ?? (X.dbg ? JSON.stringify(X.dbg) : (X.off ?? gear))).padEnd(12), out.join(' | '));
