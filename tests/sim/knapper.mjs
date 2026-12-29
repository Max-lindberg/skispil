// En ny spiller prøver én knap ad gangen: holder den, trykker løs på den eller rører rundt med musen. Man må ikke vælte af at prøve knapperne.
// node tests/sim/knapper.mjs ski
import { bakke, f, newSim, run } from './lib.mjs';
const [, , gear = 'ski', vis = ''] = process.argv,
  sim = newSim({ gear }),
  tryk = (t, p, d = 0.5) => (t % p < p * d ? 1 : 0),
  S = Math.sin,
  C = Math.cos;
const M = {
  'hold W': () => ({ fore: 1 }),
  'hold S': () => ({ fore: -1 }),
  'skift W og S': (t) => ({ fore: tryk(t, 1) * 2 - 1 }),
  'hold mellemrum': () => ({ crouch: 1 }),
  'tryk mellemrum 1/s': (t) => ({ crouch: tryk(t, 1) }),
  'tryk mellemrum 2/s': (t) => ({ crouch: tryk(t, 0.5) }),
  'hold venstre klik': () => ({ handL: 1 }),
  'hold begge klik': () => ({ handL: 1, handR: 1 }),
  'mus til siden': () => ({ tx: 0.8 }),
  'mus tilbage': () => ({ ty: -0.8 }),
  'mus frem': () => ({ ty: 0.8 }),
  'mus rundt langsomt': (t) => ({ tx: S(t * 1.5), ty: C(t * 1.5) }),
  'mus fra side til side': (t) => ({ tx: S(t * 2.5) }),
  'mus rykker hårdt': (t) => ({ tx: tryk(t, 1.6) * 2 - 1 }),
  'mus op og ned hårdt': (t) => ({ ty: tryk(t, 1.6) * 2 - 1 }),
  'tryk brems 1/s': (t) => ({ brake: tryk(t, 1) }),
  'tryk brems hvert 3. s': (t) => ({ brake: tryk(t, 3, 0.3) }),
  'brems og sving': (t) => ({ brake: tryk(t, 2), lean: S(t * 1.5) > 0 ? 1 : -1 }),
  'sving og mus': (t) => ({ lean: S(t * 2) > 0 ? 1 : -1, tx: S(t * 1.3) }),
  'sving og mellemrum': (t) => ({ lean: S(t * 2) > 0 ? 1 : -1, crouch: tryk(t, 1.4) }),
};
let ok = 0,
  n = 0;
const bad = [];
for (const [grad, v] of [
  [11, 0],
  [17, 8],
  [22, 15],
]) {
  sim.setMap(bakke(grad));
  for (const [navn, fn] of Object.entries(M)) {
    if (vis && vis !== `${grad} ${navn}`) continue;
    sim.respawn({ navn: 'k', x: 0, s: 40, v });
    const T0 = sim.time,
      q = { lean: 0, fore: 0, tx: 0, ty: 0 };
    let k = 0;
    const ev = run(
      sim,
      10,
      (s, t) => {
        const i = { ...fn(t) };
        for (const a of ['lean', 'fore']) q[a] += Math.max(-0.092, Math.min(0.092, (i[a] ?? 0) - q[a]));
        return { ...i, lean: q.lean, fore: q.fore };
      },
      {
        each: (s) => {
          const c = s.ctrl;
          if (vis && k++ % 6 === 0)
            console.log(
              `t ${f(s.time - T0, 1)} v ${f(c.speed, 1)} ${c.phase} last ${f(c.load)} luft ${f(c.airT)} beta ${f(c.beta * 57, 0)} krop ${f(c.phiB * 57, 0)}/${f(-Math.asin(c.a.dot(c.f)) * 57, 0)}° cr ${f(c.crouch)} højde ${f(s.rider.com.y - s.rider.feet.y)} w ${f(s.rider.wb.x, 1)} ${f(s.rider.wb.y, 1)} ${f(s.rider.wb.z, 1)} hjælp ${f(c.assistNm, 0)}`,
            );
        },
        stop: (s, t, e) => e.some((x) => x.type === 'crash'),
      },
    );
    const c = ev.find((e) => e.type === 'crash');
    n++;
    if (!c) ok++;
    else bad.push(`  ${grad}° ${navn}: ${c.why} efter ${f(sim.time - T0, 1)} s ved ${f(sim.ctrl.speed, 0)} m/s`);
  }
}
console.log(bad.join('\n'));
console.log(`${gear}: ${ok}/${n}`);
