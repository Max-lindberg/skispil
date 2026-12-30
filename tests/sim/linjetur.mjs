// En tur ned ad hver linje i den store park med den rigtige fysik. Rytteren følger bare linjen og gør ellers ingenting.
// Fra midten (off 0) holder han sig på midten. Fra siden holder han kun retningen: skubbes han ud af et hop, bliver han derude og styrer først ind igen ved linjens kant.
// node tests/sim/linjetur.mjs [linje,linje] [off,off] ['{"slut":1400,"start":"The Wall","hjaelp":1,"styr":1}'] [v = spor]
import { f, newSim, run } from './lib.mjs';
import { BANER } from '../../src/core/baner.js';
const X = JSON.parse(process.argv[4] ?? '{}'),
  sim = newSim({ map: BANER[X.bane ?? 'bjerg'], ...(X.hjaelp !== undefined && { tw: { speedHelp: X.hjaelp } }) }),
  T = sim.terrain,
  P = T.linjer,
  linjer = (process.argv[2] ?? P.L.map((_, i) => i).join()).split(',').map(Number),
  offs = (process.argv[3] ?? '0').split(',').map(Number),
  vis = process.argv[5] === 'v';
/** Styrer mod et punkt et stykke fremme på linjen. */
export const foelg = (sim, l, off) => {
  const r = sim.rider,
    s = -r.com.z,
    v = Math.max(5, sim.ctrl.speed),
    frem = 0.9 * v,
    M = P.midte(l, s + frem),
    B = P.bredde(l, s + frem) - 2.2,
    d = r.com.x - P.midte(l, s), // så langt til siden er han nu
    dx = M + (off ? Math.max(-B, Math.min(B, d)) : 0) - r.com.x,
    vx = r.vcom.x,
    vs = Math.max(2, -r.vcom.z),
    skal = Math.atan2(dx, frem),
    er = Math.atan2(vx, vs);
  return sim.ctrl.grounded ? Math.max(-0.75, Math.min(0.75, (skal - er) * 2.4)) : 0;
};
let ok = 0,
  n = 0;
for (const l of linjer)
  for (const off of offs) {
    const st = X.start ? T.map.spawns.find((q) => q.navn === X.start) : null,
      sp = X.s ?? st?.s ?? 3;
    sim.respawn({ navn: 'x', x: P.midte(l, sp) + off, s: sp, v: X.v ?? 5.56 });
    const L = [],
      spor = [];
    let luft = null,
      rail = null,
      navn;
    const ev = run(sim, 220, () => ({ lean: X.styr === 0 ? 0 : foelg(sim, l, off) }), {
      every: 1 / 120,
      each: (s) => {
        const c = s.ctrl,
          r = s.rider,
          S = -r.com.z;
        if (c.onRail && !rail) L.push(`  rail  s ${f(S, 0)} ${f(c.speed * 3.6, 0)} km/t ${c.rail?.rail.o.shape}`);
        rail = c.onRail;
        if (!c.grounded && !c.onRail && !luft) luft = { s: S, v: c.speed, t: s.time, x: r.com.x, k: navn };
        navn = c.lip?.k ?? navn;
        if ((c.grounded || c.onRail) && luft) {
          const a = s.time - luft.t,
            k = luft.k?.P ? luft.k : null,
            kn = k ? (r.com.x - k.x0) * k.n + (S - k.s0) * k.c - k.knuckle : 0;
          if (a > 0.35)
            L.push(
              `  ${(k && Math.abs(luft.s - k.o.s) < 6 ? k.P.navn : 'knæk').padEnd(7)}s ${f(luft.s, 0)} ${f(luft.v * 3.6, 0)} km/t luft ${f(a, 2)} s ${f(S - luft.s, 0)} m${k && Math.abs(luft.s - k.o.s) < 6 ? ` (${f(kn, 1)} efter knæk)` : ''}, x ${f(r.com.x - P.midte(l, S) - off, 1)}`,
            );
          luft = null;
        }
        if (vis && Math.floor(S / 20) !== spor.n) {
          spor.n = Math.floor(S / 20);
          spor.push(
            `${f(S, 0)}: ${f(c.speed * 3.6, 0)} km/t x ${f(r.com.x - P.midte(l, S) - off, 1)} ${c.phase} last ${f(c.load, 1)}`,
          );
        }
      },
      stop: (s, t, e) =>
        e.some((q) => q.type === 'crash') || -s.rider.com.z > (X.slut ?? T.len - 90) || (t > 12 && s.ctrl.speed < 0.6),
    });
    const cr = ev.find((e) => e.type === 'crash'),
      slut = -sim.rider.com.z,
      nede = !cr && slut > (X.slut ?? T.len - 90) - 70;
    n++;
    if (nede) ok++;
    console.log(
      `== ${P.L[l].navn} ${off}: ${cr ? `STYRT ${cr.why} ved s ${f(slut, 0)}` : nede ? 'helt ned' : `gik i stå ved s ${f(slut, 0)}`} på ${f(sim.time, 0)} s${X.kort ? '' : '\n' + L.join('\n')}${vis ? '\n    ' + spor.join('\n    ') : ''}`,
    );
  }
console.log(`\nhele vejen ned: ${ok}/${n}`);
