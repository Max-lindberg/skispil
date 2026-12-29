// En sjusket spiller: slipper for tidligt eller sent, holder pinden skævt og er urolig på venstre hånd.
// node tests/sim/sjusk.mjs ski Medium 24      viser hvor mange der lander, og hvorfor resten falder
import { f, newSim, run, spawnOf } from './lib.mjs';
import { WIND } from './player.mjs';
const [, , gear = 'ski', sted = 'Medium', N = '24', extra = '{}'] = process.argv,
  X = JSON.parse(extra),
  sim = newSim({ gear, tw: X.tw });
let a = 4711 + (X.seed ?? 0) * 97;
const R = () => (a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296,
  U = (x, y) => x + (y - x) * R();
const out = {},
  why = {},
  log = [];
for (const dir of X.dirs ?? ['pop', 'spin', 'left', 'back', 'front', 'cork'])
  for (let k = 0; k < +N; k++) {
    const w = WIND[dir],
      rot = U(-0.26, 0.26),
      amp = U(0.35, 1),
      tau = U(0.06, 0.5),
      hold = U(0.25, 1.4),
      wind = U(0.5, 1.6),
      wx = (w[0] * Math.cos(rot) - w[1] * Math.sin(rot)) * amp,
      wy = (w[0] * Math.sin(rot) + w[1] * Math.cos(rot)) * amp,
      p1 = U(0, 6),
      p2 = U(1.2, 2.6),
      lw = U(0, 0.25),
      grab = R() < 0.4 ? (R() < 0.5 ? 'handL' : 'handR') : null,
      ga = U(0.1, 0.5),
      gb = U(0.15, 0.5),
      back = U(-0.06, 0.12);
    const sp = spawnOf(sim, sted);
    sp.x += U(-1, 1);
    sim.respawn(sp);
    let thrown = -1,
      air = false;
    const ev = run(
      sim,
      16,
      (s, t) => {
        const c = s.ctrl,
          l = c.lip,
          K = l && l.k.kind === 'kicker',
          i = { lean: c.grounded ? Math.sin(t * p2 + p1) * lw : 0 };
        if (thrown < 0) {
          if (K && l.t < tau) thrown = t;
          else if (K && l.t < wind) {
            i.tx = wx;
            i.ty = wy;
            if (dir === 'pop') i.crouch = 1;
          }
        }
        if (thrown >= 0 && !air) {
          /* pinden føres over på 0,1 s */ const q = Math.min(1, (t - thrown) / 0.1),
            h = t - thrown < hold ? 1 : 0;
          i.tx = wx * (1 - 2 * q) * h;
          i.ty = wy * (1 - 2 * q) * h;
        }
        if (!c.grounded && grab && c.airT > ga && (c.pred?.t ?? 9) > gb) i[grab] = 1;
        if (c.grounded && thrown >= 0 && t - thrown > 0.9) air = true;
        return i;
      },
      {
        stop: (s, t, e) =>
          e.some((x) => x.type === 'crash') ||
          (e.some((x) => x.type === 'land' && x.trick.air > 0.6) && s.ctrl.landT > 1.2),
      },
    );
    const c = ev.find((e) => e.type === 'crash'),
      L = ev.find((e) => e.type === 'land' && e.trick.air > 0.6) ?? ev.find((e) => e.type === 'bail'),
      o = (out[dir] ??= [0, 0]);
    o[1]++;
    if (!c) o[0]++;
    else {
      why[`${dir} ${c.why}`] = (why[`${dir} ${c.why}`] ?? 0) + 1;
      log.push(
        `  ${dir} amp ${f(amp)} tau ${f(tau)} slip ${f(hold)} skæv ${f(rot * 57, 0)}° ${grab ?? ''} -> ${L?.trick?.text ?? 'ingen luft'} spin ${f(L?.trick?.spinRaw, 0)} flip ${f(L?.trick?.flipRaw, 0)} STYRT ${c.why}${sim.ctrl.airT > 0.05 ? ' i luften' : ''}`,
      );
    }
  }
const t = Object.values(out).reduce((p, q) => [p[0] + q[0], p[1] + q[1]], [0, 0]);
console.log(
  `${gear} ${sted}`.padEnd(14),
  `${t[0]}/${t[1]}`,
  Object.entries(out)
    .map(([k, v]) => `${k} ${v[0]}/${v[1]}`)
    .join('  '),
);
if (X.v) console.log(log.join('\n'));
