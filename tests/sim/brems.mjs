// Hvor hurtigt stopper man? node tests/sim/brems.mjs board 12
import { f, newSim, run } from './lib.mjs';
const [, , gear = 'board', v = '12', vis = ''] = process.argv,
  sim = newSim({ gear, tw: JSON.parse(process.env.TW ?? '{}') });
for (const s0 of [90, 172, 225])
  for (const side of [0, 0.3, -0.3]) {
    sim.respawn({ navn: 'b', x: -33, s: s0 - 6, v: +v });
    let n = 0,
      stop = null,
      s1 = 0,
      Fm = 0,
      nn = 0,
      lift = 0;
    const T0 = sim.time;
    const ev = run(sim, 14, (s, t) => (t < 0.5 ? {} : { brake: 1, lean: side }), {
      each: (s) => {
        const c = s.ctrl,
          r = s.rider,
          q = s.time - T0;
        if (q < 0.5) s1 = -r.com.z;
        Fm = Math.max(Fm, q > 0.8 ? c.load : 0);
        if (q > 1 && c.speed > 1) {
          nn++;
          if (c.load < 0.1) lift++;
        }
        if (stop === null && q > 0.6 && c.speed < 0.6) stop = [q - 0.5, -r.com.z - s1];
        if (
          vis &&
          s0 === +(process.argv[5] ?? 90) &&
          side === +(process.argv[6] ?? 0) &&
          q > 1 &&
          n++ % (process.argv[7] ?? 3) === 0 &&
          q < +(process.argv[8] ?? 3)
        )
          console.log(
            `t ${f(q)} v ${f(c.speed, 1)} beta ${f(c.beta * 57.3, 0)}° bremsekant ${f(-Math.atan2(c.skiN.dot(c.f), c.skiN.dot(c.n)) * 57.3, 0)}° krop bag ${f(-Math.asin(c.a.dot(c.f)) * 57.3, 0)}° (vil ${f(-Math.asin(c.aDes.dot(c.f)) * 57.3, 0)}°) vn ${f(r.vcom.dot(c.n), 1)} højde ${f(r.com.y - r.feet.y)} cr ${f(c.crouch)} hjælp ${f(c.assistNm, 0)} brems ${f(-r.Fc.dot(c.f) / r.totalNow / 9.81)} g mu ${f(-r.Fc.dot(c.f) / Math.max(1, r.Fc.dot(c.n)))} w ${f(r.wb.dot(c.right), 1)} yaw ${f(r.wb.dot(c.n), 1)} phiB ${f(c.phiB * 57.3, 0)} brakeL ${f(c.brakeL ?? 0)} last ${f(c.load)} synk ${f(r.skis[0].sink ?? NaN)}`,
          );
      },
      stop: (s, t, e) => e.some((x) => x.type === 'crash') || stop !== null,
    });
    const cr = ev.find((e) => e.type === 'crash');
    console.log(
      `${gear} fra s ${s0} pind ${side}: ${cr ? 'STYRT ' + cr.why : stop ? `stod stille efter ${f(stop[0], 1)} s og ${f(stop[1], 0)} m` : `kører stadig ${f(sim.ctrl.speed, 1)} m/s efter ${f(-sim.rider.com.z - s1, 0)} m`}, letter ${f((100 * lift) / Math.max(1, nn), 0)} % af tiden, højeste tryk ${f(Fm, 1)} g`,
    );
  }
