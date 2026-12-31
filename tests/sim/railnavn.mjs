// Hedder en tur over et rail det rigtige? Dommeren ser kun på skiernes vinkel mod farten: da han kørte til, da han stod på railet, lige før han slap det, og da han kørte videre.
// node tests/sim/railnavn.mjs [v]
import { newSim, run, thrower } from './lib.mjs';
import { BANER } from '../../src/core/baner.js';
const sim = newSim({ map: BANER.claw }),
  r = sim.rider,
  G = 180 / Math.PI,
  vis = process.argv[2],
  wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)),
  f = r.com.clone(),
  g = r.com.clone(),
  kurs = () => {
    r.skiDir(0, f).add(r.skiDir(1, g));
    return Math.atan2(f.x, -f.z) - Math.atan2(r.vcom.x, -r.vcom.z);
  },
  midt = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
let n = 0,
  ok = 0;

/** Højre pind på railet: u = sekunder siden han landede på det, rest = sekunder til enden. */
const PIND = {
  lige: () => ({}),
  'slide højre': (u) => ({ tx: u > 0.1 && u < 0.6 ? 1 : 0 }),
  'slide venstre': (u) => ({ tx: u > 0.1 && u < 0.6 ? -1 : 0 }),
  'holdt højre': (u) => ({ tx: u > 0.1 ? 1 : 0 }),
  'holdt venstre': (u) => ({ tx: u > 0.1 ? -1 : 0 }),
  'højre og så venstre af': (u, rest) => ({ tx: rest < 0.45 ? -1 : u > 0.1 && u < 0.6 ? 1 : 0 }),
};
function tur(navn, rl, start, kast, pind) {
  sim.respawn(start);
  const S = [];
  let paa = null,
    af = null,
    H = start.sw ? Math.PI : 0,
    p = H;
  const ev = run(
    sim,
    12,
    (s) => {
      if (paa === null) return kast?.(s) ?? {};
      const c = s.ctrl;
      return S.at(-1).t - af > 0.15 ? {} : PIND[pind](S.at(-1).t - paa, (rl.len - c.rail.s) / Math.max(1, c.speed));
    },
    {
      every: 1 / 120,
      each: (s, t) => {
        const k = kurs();
        H += wrap(k - p);
        p = k;
        if (s.ctrl.onRail && s.ctrl.rail?.rail === rl) {
          paa ??= t;
          af = t;
        }
        S.push({ t, H: H * G, sne: s.ctrl.grounded && !s.ctrl.onRail });
      },
      stop: (s, t, e) => e.some((q) => q.type === 'crash') || (paa !== null && t - af > 1.6),
    },
  );
  const cr = ev.find((e) => e.type === 'crash'),
    T = ev.find((e) => e.type === 'trick' && e.trick.rail)?.trick;
  // faldt han, strejfede han det kun, eller kørte han på sneen midtvejs, er der intet facit
  if (cr || paa === null || af - paa < 0.8 || S.filter((q) => q.sne && q.t > paa && q.t < af).length > 36) return;
  const i = (a, b) => S.filter((q) => q.t >= a && q.t <= b).map((q) => q.H),
    fra = start.sw ? 180 : 0,
    kvart = (a) => Math.round(a / 90) * 90,
    ind = kvart(midt(i(paa + 0.05, paa + 0.1))), // da han ramte railet
    plads = kvart(midt(i(paa + 0.35, paa + 0.6))), // og når skierne har fundet deres plads
    op = ind % 180 === 0 && (ind === fra || Math.sign(plads - ind) === Math.sign(ind - fra)) ? plads : ind, // det sidste skub samme vej hører med til spinnet
    sidst = kvart(midt(i(af - 0.75, af - 0.42))), // før han sætter af mod enden
    til = Math.round(midt(i(af + 1.1, af + 1.5)) / 180) * 180,
    on = Math.abs(op - fra),
    ud = til - sidst,
    t = T?.text ?? '-',
    tal = (re) => +(t.match(re)?.[1] ?? 0),
    front = (((sidst + Math.sign(ud) * 90) % 360) + 360) % 360 === 0,
    slide = sidst % 180 !== 0,
    fed = /Fed$/.test(t);
  const god =
    /^Switch/.test(t) === !!start.sw &&
    tal(/(\d+) on/) === (on >= 180 ? on : 0) &&
    (fed || tal(/(\d+) out/) === (Math.abs(ud) >= 180 ? Math.abs(ud) : 0)) &&
    /swap|Fed/.test(t) === Math.abs(sidst - op) >= 180 &&
    (!/pretzel/.test(t) || Math.sign(ud) !== Math.sign(op - fra)) &&
    (!/front \d+ out/i.test(t) || front) &&
    (!/blind \d+ out/i.test(t) || !front) &&
    (!/^(Switch )?50-50$/.test(t) || !slide) &&
    (!/Railslide/.test(t) || slide || op % 180 !== 0);
  n++;
  if (god) ok++;
  if (!god || vis)
    console.log(
      `${god ? 'godt ' : 'NEJ  '} ${navn}: «${t}». Skierne: ${fra}° til, ${op}° på railet, ${sidst}° før enden, ${til}° bagefter`,
    );
}
// ned på rørene efter de store hop, med spin
for (const i of [3, 4])
  for (const d of ['spin', 'left'])
    [
      [0, 0.3, 'lige'],
      [0.2, 0.3, 'holdt højre'],
      [0.32, 0.35, 'lige'],
      [0.4, 0.25, 'holdt højre'],
      [0.55, 0.32, 'holdt venstre'],
      [0.8, 0.3, 'lige'],
    ].forEach(([a, ta, pind]) => {
      const rl = sim.terrain.rails[i];
      tur(`rør ${i} ${d} ${a} ${pind}`, rl, { navn: 'x', x: rl.seg[0].ax, s: 190, v: 16.7 }, a ? thrower(d, ta, a) : null, pind); // prettier-ignore
    });
// og op på dem fra sneen, forlæns og i switch
for (const i of [0, 1, 2])
  for (const sw of [false, true])
    for (const pind of Object.keys(PIND)) {
      const rl = sim.terrain.rails[i],
        q = rl.seg[0],
        foer = rl.rampK.L + 5,
        y = (rl.o.yaw ?? 0) / G;
      tur(`rail ${i}${sw ? ' switch' : ''} ${pind}`, rl, { navn: 'x', x: q.ax - Math.sin(y) * foer, s: -q.az - Math.cos(y) * foer, v: 12, yaw: rl.o.yaw ?? 0, sw }, null, pind); // prettier-ignore
    }
console.log(`${ok}/${n}`);
