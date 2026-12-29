// Carving, bremsning, pudder, switch og styrt: måler det, man kan mærke.
import { bakke, f, newSim, run, spawnOf } from './lib.mjs';
const [, , gear = 'ski'] = process.argv,
  sim = newSim({ gear }),
  c = () => sim.ctrl,
  r = () => sim.rider;
const say = (n, t) => console.log(`${gear} ${n.padEnd(26)} ${t}`),
  crash = (ev) => {
    const e = ev.find((x) => x.type === 'crash');
    return e ? 'STYRT ' + e.why : 'stående';
  };
// 1: lige ud fra toppen
{
  sim.respawn(spawnOf(sim, 'Top'));
  let mx = 0;
  const x0 = sim.spawn.x;
  const ev = run(sim, 6, () => ({}), { each: (s) => (mx = Math.max(mx, Math.abs(r().com.x - x0))) });
  say('lige ud 6 s', `fart ${f(c().speed, 1)} m/s, drift ${f(mx)} m, ${crash(ev)}`);
}
// 2: carving: skiftevis højre/venstre på en jævn bakke
const park = sim.terrain.map;
sim.setMap(bakke(18));
for (const L of [0.5, 1]) {
  sim.respawn({ x: 0, s: 60, v: 9, navn: 'c' });
  let xs = [],
    slip = 0,
    n = 0,
    phi = 0,
    turn = 0;
  const ev = run(sim, 7, (s, t) => ({ lean: L * Math.sign(Math.sin((t / 1.7) * Math.PI)) }), {
    each: (s) => {
      xs.push(r().com.x);
      slip += Math.max(...r().skis.map((k) => k.slip));
      phi = Math.max(phi, Math.abs(c().phi));
      turn = Math.max(turn, Math.abs(c().turnF ?? 0));
      n++;
    },
  });
  let sv = 0,
    d = 0;
  for (let i = 6; i < xs.length; i++) {
    const q = Math.sign(xs[i] - xs[i - 6]);
    if (q && q !== d) {
      if (d) sv++;
      d = q;
    }
  }
  say(
    `carving pind ${L}`,
    `${sv} sving, bredde ${f(Math.max(...xs) - Math.min(...xs), 1)} m, kantvinkel ${f(phi * 57.3, 0)}°, sideglid ${f(slip / n)} m/s, fart ${f(c().speed, 1)}, ${crash(ev)}`,
  );
}
// 3: bremsning
{
  sim.respawn({ x: 0, s: 60, v: 12, navn: 'b' });
  let t0 = null;
  const ev = run(sim, 8, (s, t) => (t > 0.5 ? { brake: 1 } : {}), {
    stop: (s, t) => {
      if (t > 0.6 && c().speed < 0.8) {
        t0 = t - 0.5;
        return true;
      }
    },
  });
  say('bremse fra 12 m/s', `${t0 ? 'standset på ' + f(t0, 1) + ' s' : 'fart ' + f(c().speed, 1)}, ${crash(ev)}`);
}
// 4: pudder
sim.setMap(park);
{
  sim.respawn(spawnOf(sim, 'Powder'));
  let dp = 0;
  const ev = run(sim, 7, (s, t) => ({ lean: 0.5 * Math.sin(t * 1.6) }), {
    each: () => (dp = Math.max(dp, ...r().skis.map((k) => k.powder))),
  });
  say('pudder med sving', `synker ${f(dp * 100, 0)} cm, fart ${f(c().speed, 1)}, ${crash(ev)}`);
}
// 5: switch
{
  sim.respawn({ x: -33, s: 176, v: 9, navn: 's', yaw: 0 });
  const q = sim.rider;
  const ev = run(sim, 1, () => ({}));
  say('kører', `sw ${c().sw}, ${crash(ev)}`);
}
// 6: styrt og genstart
{
  sim.respawn({ x: 12, s: 192, v: 17, navn: 'k' });
  const ev = run(sim, 9, (s) => (c().grounded ? {} : { ty: 1, crouch: 1, tx: -1 }), {});
  const h = r().com.y - sim.terrain.height(r().com.x, r().com.z);
  let e = ev.find((x) => x.type === 'crash');
  if (!e) {
    sim.ctrl.crash('prøve');
    run(sim, 3, () => ({}));
  }
  const bad = Array.from(r().pos).some((x) => !Number.isFinite(x));
  say(
    'styrt',
    `${e ? e.why : 'tvunget'}, krop ${f(h)} m over sneen, NaN ${bad}, ski løsnet ${ev.filter((x) => x.type === 'release').length}`,
  );
  sim.respawn(spawnOf(sim, 'Top'));
  const e2 = run(sim, 3, () => ({}));
  say('genstart', `fart ${f(c().speed, 1)}, ${crash(e2)}`);
}
