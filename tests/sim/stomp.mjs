// Lander han lige? Skævhed mellem ski og fart, og mellem krop og sne, i det øjeblik han rammer. node tests/sim/stomp.mjs ski
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const [, , gear = 'ski', v = ''] = process.argv,
  sim = newSim({ gear }),
  B = [],
  E = [],
  Q = [],
  S = [],
  md = (a, p = 0.5) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * p)];
let ok = 0,
  n = 0;
for (const spot of ['Medium', 'Large', 'XXL'])
  for (const dir of ['spin', 'left'])
    for (const amp of [0.3, 0.4, 0.5, 0.65, 0.8]) {
      sim.respawn(spawnOf(sim, spot));
      const base = thrower(dir, 0.28, amp);
      let o = null,
        foer = null;
      const ev = run(sim, 18, (s, t) => base(s, t), {
        each: (s) => {
          const c = s.ctrl;
          if (!c.grounded && base.state() === 'throw')
            foer = { ws: c.wspin, leg: c.legYaw * 57.3, head: (c.headErr ?? 0) * 57.3 };
        },
        stop: (s, t, e) => {
          const L = e.find((z) => z.type === 'land' && z.trick.air > 0.6);
          if (L && !o)
            o = {
              b: Math.abs(s.ctrl.beta ?? 0) * 57.3,
              e: (s.ctrl.err ?? 0) * 57.3,
              q: L.trick.quality,
              sp: Math.abs(L.trick.spinRaw),
              ...foer,
            };
          return e.some((z) => z.type === 'crash') || (o && s.ctrl.landT > 1.2);
        },
      });
      const cr = ev.some((e) => e.type === 'crash');
      n++;
      if (o && !cr) ok++;
      if (!o) {
        console.log(spot, dir, amp, 'intet');
        continue;
      }
      B.push(o.b);
      E.push(o.e);
      Q.push(o.q);
      S.push(Math.abs(o.sp - Math.round(o.sp / 180) * 180));
      if (v)
        console.log(
          `${spot.padEnd(6)} ${dir.padEnd(4)} ${amp}: drejet ${f(o.sp, 0)}°, ski mod fart ${f(o.b, 0)}°, krop mod sne ${f(o.e, 0)}°, drejer stadig ${f((o.ws ?? 0) * 57.3, 0)}°/s, hofter ${f(o.leg, 0)}°, landing ${f(o.q * 100, 0)} %${cr ? ' STYRT' : ''}`,
        );
    }
console.log(
  `${gear}: ski mod fart ${f(md(B), 0)}° i midten, 90 % under ${f(md(B, 0.9), 0)}° | krop mod sne ${f(md(E), 0)}°, 90 % under ${f(md(E, 0.9), 0)}° | overkrop fra halv omgang ${f(md(S), 0)}° | landing ${f(md(Q) * 100, 0)} % i midten, dårligste tiendedel under ${f(md(Q, 0.1) * 100, 0)} % | landet ${ok}/${n}`,
);
