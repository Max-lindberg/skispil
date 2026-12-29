// Et kast fra hoppet ned på et langt rør, billede for billede. node tests/sim/kastroer.mjs <3|4> <spin|left> <kraft> <sekunder før kanten> [spor: hvert n. billede] [dx] [v]
import { f, newSim, run, thrower } from './lib.mjs';
import { BANER } from '../../src/core/baner.js';
const [, , i = '3', dir = 'spin', amp = '0.35', tau = '0.25', spor = '0', DX = '0', V = '16.7'] = process.argv,
  G = 180 / Math.PI,
  sim = newSim({ map: BANER.claw }),
  rl = sim.terrain.rails[+i],
  r = sim.rider,
  g0 = rl.seg[0];
for (const v of V.split(',').map(Number))
  for (const dx of DX.split(',').map(Number))
    for (const a of amp.split(',').map(Number))
      for (const ta of tau.split(',').map(Number))
        for (const d of dir.split(',')) {
          sim.respawn({ navn: 'x', x: g0.ax + dx, s: 190, v });
          const k = thrower(d, ta, a);
          let t0 = null,
            n = 0,
            s1 = 0,
            s0 = null,
            land = null,
            selv = 0,
            tid = 0,
            kant = null,
            ls = 0,
            lv = 0;
          const hx = -g0.dz / Math.hypot(g0.dx, g0.dz),
            hz = g0.dx / Math.hypot(g0.dx, g0.dz),
            S_ = (p) => (p.x - g0.ax) * hx + (p.z - g0.az) * hz,
            kl = sim.terrain.laeber.find((l) => l.o?.midt && Math.abs(l.x0 - g0.ax) < 1);
          const ev = run(sim, 9, (s) => (t0 === null ? k(s) : {}), {
            every: 1 / 120,
            each: (s) => {
              const c = s.ctrl,
                on = c.onRail && c.rail?.rail === rl;
              if (!kant && !c.grounded && r.feet.z < kl.lip.z + 0.5)
                kant = [S_(r.com), r.vcom.x * hx + r.vcom.z * hz, S_(r.feet)];
              if (on) {
                if (t0 === null) {
                  ls = S_(r.com);
                  lv = r.vcom.x * hx + r.vcom.z * hz;
                }
                t0 ??= s.time;
                s0 ??= c.rail.s;
                s1 = Math.max(s1, c.rail.s);
                tid += 1 / 120;
                land ??= c.hjaelp.nu * G;
                if (s.time - t0 < 9 && rl.len - c.rail.s > 6)
                  selv = Math.max(
                    selv,
                    Math.abs(Math.atan2(Math.sin(c.hjaelp.nu - land / G), Math.cos(c.hjaelp.nu - land / G))) * G,
                  );
              }
              if (+spor && t0 !== null && n++ % +spor === 0) {
                const h = { x: -g0.dz, z: g0.dx },
                  hl = Math.hypot(h.x, h.z),
                  q = c.rail?.dir ?? g0,
                  side = (p) => ((p.x - g0.ax) * h.x + (p.z - g0.az) * h.z) / hl,
                  L = Math.hypot(q.dx, q.dz),
                  frem = ((r.com.x - r.feet.x) * q.dx + (r.com.z - r.feet.z) * q.dz) / L,
                  op = r.com.y - r.feet.y,
                  hv = c.hjaelp;
                console.log(
                  `t ${f(s.time - t0)} ${on ? 'RAIL' : c.grounded ? 'sne ' : 'luft'} s ${f(c.rail?.s ?? NaN, 1)} ski ${f(hv.nu * G, 0)}° (vil ${f(hv.th * G, 0)}°) drejer ${f(-r.wb.dot(c.n) * G, 0)}°/s | krop ${f(side(r.com))} fod ${f(side(r.feet))} til siden | krop ${f(frem)} foran, ${f(op)} over | vt side ${f((r.vcom.x * h.x + r.vcom.z * h.z) / hl, 1)} | err ${f(c.err * G, 0)}° last ${f(c.load)} crouch ${f(c.cr ?? c.crouchT ?? NaN)}`,
                );
              }
            },
            stop: (s, t, e) =>
              e.some((q) => q.type === 'crash') ||
              (t0 !== null && !s.ctrl.onRail && s.ctrl.grounded && s.ctrl.landT > 0.7) ||
              -r.com.z > -rl.pts.at(-1).z + 18,
          });
          const cr = ev.find((e) => e.type === 'crash'),
            ende = s1 > rl.len - 1.5;
          console.log(
            `rør ${i} ${d} ${a} ${ta} dx ${dx} v ${v}: ${t0 === null ? 'ramte ikke' : `kant ${f(kant?.[0])} m ${f(kant?.[1])} m/s, landet ${f(land, 0)}° ${f(s0, 1)} m inde og ${f(ls)} m til siden (${f(lv)} m/s), drejede højst ${f(selv, 0)}°, til ${f(s1, 1)} (${f(tid)} s)`} ${cr ? 'STYRT ' + cr.why + (ende ? ' efter enden' : '') : ende ? 'ENDEN' : t0 === null ? '' : 'FALDT AF'}`,
          );
        }
