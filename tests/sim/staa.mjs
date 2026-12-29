// Bremse til stop på stejl bakke, stå stille i 3 s, slippe og køre igen. node tests/sim/staa.mjs board
import { f, newSim, run } from './lib.mjs';
const [, , gear = 'board', vis = '', vs = '172', vl = '0', fra = '-0.3', til = '99', hv = '15'] = process.argv,
  sim = newSim({ gear });
let ok = 0,
  n = 0;
for (const s0 of [90, 172, 225])
  for (const lean of [0, 0.5, -0.5]) {
    sim.respawn({ navn: 'b', x: -33, s: s0 - 6, v: 9 });
    const T0 = sim.time;
    let ts = null,
      s1 = 0,
      creep = 0,
      vEnd = 0,
      k = 0;
    const ev = run(sim, 30, (s, t) => (ts === null || t < ts + 3 ? { brake: t > 0.4 ? 1 : 0, lean } : { lean: 0 }), {
      each: (s) => {
        const q = s.time - T0,
          c = s.ctrl,
          z = -s.rider.com.z;
        if (ts === null && q > 0.8 && c.speed < 0.35) {
          ts = q;
          s1 = z;
        }
        if (ts !== null && q < ts + 3) creep = Math.abs(z - s1);
        if (ts !== null && q > ts + 7) vEnd = Math.max(vEnd, c.speed);
        if (
          vis &&
          s0 === +vs &&
          lean === +vl &&
          (ts !== null ? q - ts : q - 100) > +fra &&
          (ts === null || q - ts < +til) &&
          k++ % +hv === 0
        )
          console.log(
            `t ${f(ts === null ? q : q - ts, 2)} ski ${s.rider.skis.map((x) => `${f(x.load / s.rider.totalNow / 9.81, 1)}@${f(Math.atan2(s.rider.skiDir(x.i, x._d ?? (x._d = c.f.clone())).x, -x._d.z) * 57.3, 0)}°${x.released ? 'løs' : ''}`).join(' ')} fod ${f(Math.hypot(s.rider.pos[30] - s.rider.pos[39], s.rider.pos[32] - s.rider.pos[41]))} v ${f(c.speed)} beta ${f(c.beta * 57, 0)}° brakeL ${f(c.brakeL ?? 0)} last ${f(c.load)} krop bag ${f(-Math.asin(c.a.dot(c.f)) * 57.3, 0)}° kurs ${f(Math.atan2(c.skiF.x, -c.skiF.z) * 57.3, 0)}° hjælp ${f(c.assistNm, 0)}`,
          );
      },
      stop: (s, t, e) => e.some((x) => x.type === 'crash') || (ts !== null && t > ts + 8),
    });
    const cr = ev.find((e) => e.type === 'crash'),
      good = !cr && ts !== null && creep < 0.5 && vEnd > 3;
    n++;
    if (good) ok++;
    console.log(
      `${gear} s ${s0} pind ${lean}: ${cr ? `STYRT ${cr.why} ${ts === null ? 'under bremsning' : 'efter stop'}` : ts === null ? 'stoppede aldrig' : `stoppede på ${f(ts - 0.4, 1)} s, krøb ${f(creep)} m på 3 s, 5 s efter slip: ${f(vEnd, 1)} m/s`}`,
    );
  }
console.log(`${gear}: ${ok}/${n}`);
