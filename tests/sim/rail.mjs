// Kører mod hvert rail, holder linjen og måler, hvor langt der glides: node tests/sim/rail.mjs ski '{"v":7,"pop":0}'
import { f, newSim, run } from './lib.mjs';
const [, , gear = 'ski', extra = '{}'] = process.argv,
  X = JSON.parse(extra),
  sim = newSim({ gear, tw: X.tw, map: X.bane ? (await import('../../src/core/baner.js')).BANER[X.bane] : undefined });
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** Fører: hold midten af railet i sigte med venstre pind. */
export function linje(rl, X = {}) {
  let wind = false;
  return (s) => {
    const r = s.rider,
      c = s.ctrl,
      a = rl.pts[0],
      g = rl.seg[0],
      hd = Math.hypot(g.dx, g.dz),
      ux = g.dx / hd,
      uz = g.dz / hd;
    const lat = (r.com.x - a.x) * -uz + (r.com.z - a.z) * ux,
      vlat = r.vcom.x * -uz + r.vcom.z * ux,
      dist = -((r.feet.x - a.x) * ux + (r.feet.z - a.z) * uz);
    const i = { lean: c.grounded && !c.onRail && dist > 0.8 ? clamp(-(lat * 0.2 + vlat * 0.3), -0.4, 0.4) : 0 };
    if (X.pop && c.grounded && !c.onRail) i.crouch = dist < 6 && dist > X.pop ? 1 : 0;
    if (X.tx && dist < 1.5) i.tx = X.tx;
    return i;
  };
}
const rails = sim.terrain.rails.map((r, i) => [r, i]).filter(([, i]) => X.i === undefined || X.i === i);
let ok = 0;
for (const [rl, i] of rails) {
  const a = rl.pts[0],
    spil = linje(rl, X),
    lang = rl.o.shape === 'long';
  // de lange rør ligger i en landing: dér kommer han fra hoppet foran, med den fart startstedet har
  const st = lang ? sim.terrain.map.spawns.filter((q) => Math.abs(q.x - a.x) < 0.5 && q.s < -a.z).pop() : null;
  sim.respawn({ navn: 'rail', x: a.x + (X.dx ?? 0), s: st?.s ?? -a.z - (X.back ?? 12), v: st?.v ?? X.v ?? 7 });
  let smin = 1e9,
    smax = -1,
    t = 0,
    ang = 0,
    n = 0,
    first = null,
    vin = 0;
  const ev = run(sim, 9, spil, {
    each: (s) => {
      const c = s.ctrl;
      if (c.onRail && c.rail?.rail === rl) {
        if (!first) {
          first = s.time;
          vin = c.speed;
        }
        smin = Math.min(smin, c.rail.s);
        smax = Math.max(smax, c.rail.s);
        t += 1 / 60;
        if (c.railAng < 9) {
          ang += c.railAng * 57.3;
          n++;
        }
      }
    },
    stop: (s, t, e) =>
      e.some((x) => x.type === 'crash') ||
      (first && s.ctrl.railT > 1.3 && s.ctrl.grounded) ||
      -s.rider.com.z > -a.z + rl.len + 25,
  });
  const cr = ev.find((e) => e.type === 'crash'),
    p = first ? (smax - smin) / rl.len : 0,
    full = smax > rl.len - 0.7 && smin < Math.max(2.5, (lang ? 0.6 : 0.25) * rl.len) && !cr;
  if (full) ok++;
  console.log(
    `${gear} ${i} ${rl.o.shape.padEnd(8)}${rl.tube ? 'rør ' : 'boks'} ${f(rl.len, 1).padStart(5)} m | glid ${f(p * 100, 0).padStart(4)} % fra ${f(smin === 1e9 ? NaN : smin, 1)} til ${f(smax, 1)} | tid ${f(t)} s fart ind ${f(vin, 1)} vinkel ${f(ang / Math.max(1, n), 0)}° | ${full ? 'HELE VEJEN' : cr ? 'STYRT ' + cr.why : 'af'} ${ev
      .filter((e) => e.type === 'rail')
      .map((e) => e.trick.text + ' ' + f(e.trick.done * 100, 0) + '%')
      .join(', ')}`,
  );
}
console.log(`rails hele vejen ${ok}/${rails.length}`);
