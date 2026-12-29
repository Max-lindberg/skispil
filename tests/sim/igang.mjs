// Fra stilstand uden styring: hvor skævt kører man? node tests/sim/igang.mjs board [v]
import { f, newSim, run } from './lib.mjs';
const [, , gear = 'board', v = ''] = process.argv,
  sim = newSim({ gear }),
  A = [];
for (const [x, s, v0] of [
  [12, 5, 0],
  [0, 5, 0],
  [-33, 90, 0],
  [-33, 172, 0],
  [12, 5, 1],
  [12, 5, 2],
  [12, 5, 3],
]) {
  sim.respawn({ navn: 'p', x, s, v: v0 });
  let n = 0,
    wm = 0;
  run(sim, 12, () => ({}), {
    each: (q) => {
      const c = q.ctrl,
        r = q.rider;
      if (c.speed < 5) wm = Math.max(wm, Math.abs(r.wb.y));
      if (v && x === 12 && v0 === 0 && c.speed < 3.5 && n++ % 6 === 0)
        console.log(
          `t ${f(q.time)} v ${f(c.speed)} x ${f(r.com.x)} beta ${f(c.beta * 57.3, 1)}° kurs ${f(Math.atan2(r.vcom.x, -r.vcom.z) * 57.3, 1)}° phiB ${f((c.phiB ?? 0) * 57.3, 1)}° phiCmd ${f((c.phiCmd ?? 0) * 57.3, 1)}° phiI ${f((c.phiI ?? 0) * 57.3, 1)}° turnF ${f(c.turnF ?? NaN)} yaw ${f(r.wb.y)} last ${f(c.load)} hjælp ${f(c.assistNm, 0)}`,
        );
    },
    stop: (q) => -q.rider.com.z > s + 38,
  });
  const d = Math.atan2(sim.rider.vcom.x, -sim.rider.vcom.z) * 57.3;
  A.push(Math.abs(sim.rider.com.x - x));
  console.log(
    `${gear} x ${x} s ${s} v ${v0}: ${f(sim.rider.com.x - x)} m til siden efter 38 m, kurs ${f(d, 1)}°, hurtigste drej ${f(wm, 1)} rad/s${sim.ctrl.crashed ? ' STYRT' : ''}`,
  );
}
