// Hele bredden af hver linje i den store park: en rytter, der kun holder retningen, sættes af lige før hver ting og kører, til han er forbi den.
// Meget hurtigere end hele ture (linjetur.mjs), og hver ting får de samme forsøg hver gang, så to udgaver kan sammenlignes.
// node tests/sim/bredde.mjs [linje=0,1,2,3,4,5 (5 = Jib Park)] [dx=1] [k=1 (gange farten)] [fra=0] [til=2000] [v=1 (vis hvert styrt)] [styr=0 (rører ingenting) eller 1 (holder retningen hele vejen). Ellers styrer han kun i svingene] [off=-6,12 (kun de her steder)]
import { f, newSim, run } from './lib.mjs';
import { BANER } from '../../src/core/baner.js';
const A = Object.fromEntries(process.argv.slice(2).map((q) => q.split('='))),
  map = structuredClone(BANER[A.bane ?? 'bjerg']);
if (A.bord) for (const o of map.objects) if (o.type === 'bord') Object.assign(o, JSON.parse(A.bord)); // prøv andre mål på bordene
const sim = newSim({ map }),
  T = sim.terrain,
  P = T.linjer,
  dx = +(A.dx ?? 1),
  FART = map.spawns;
let n = 0,
  galt = 0;
for (const l of (A.linje ?? '0,1,2,3,4,5').split(',').map(Number)) {
  const jib = l >= P.L.length,
    // [begynder, slutter] for hver ting på linjen
    ting = [
      ...T.kickers.map((k) => ({
        x: k.o.x,
        a: k.o.s - k.L,
        b: k.s0 + k.knuckle + 14,
        navn: `${k.P?.navn ?? 'hop'} ${f(k.o.s, 0)}`,
      })),
      ...T.rails.map((r) => ({
        x: r.o.x,
        a: r.o.s - (r.rampK?.L ?? 6),
        b: r.o.s + r.len + 4,
        navn: `rail ${f(r.o.s, 0)}`,
      })),
      ...T.former
        .filter((q) => q.type === 'knaek' || q.o.type === 'knaek')
        .map((q) => ({ x: q.o.x, a: q.o.s - 12, b: q.o.s + 24, navn: 'knæk' })),
    ].filter((q) => (jib ? q.a > map.samles + 20 : q.a <= map.samles + 20 && P.ved(q.x, q.a) === l)),
    R = [];
  for (const q of ting.sort((a, b) => a.a - b.a)) {
    const g = R.at(-1);
    if (g && q.a < g.a + 14) {
      g.b = Math.max(g.b, q.b);
      g.navn += `, ${q.navn}`;
    } else R.push({ ...q });
  }
  const fart = FART.filter((q) => q.linje === l).sort((a, b) => a.s - b.s);
  let ln = 0,
    lg = 0;
  for (const g of R) {
    if (g.a < +(A.fra ?? 0) || g.a > +(A.til ?? 2000)) continue;
    const s0 = Math.max(4, g.a - 7),
      v = (fart.filter((q) => q.s <= s0 + 8).at(-1)?.v ?? 13) * +(A.k ?? 1),
      [m0, b0] = jib ? [0, P.kanter(s0)[1] - 6] : [P.midte(l, s0), P.bredde(l, s0) - 1],
      fald = [];
    const steder = A.off
      ? A.off.split(',').map(Number)
      : Array.from({ length: 2 * Math.floor(b0 / dx) + 1 }, (_, i) => (i - Math.floor(b0 / dx)) * dx);
    for (const off of steder) {
      sim.respawn({ navn: 'x', x: m0 + off, s: s0, v, yaw: jib ? 0 : P.retning(l, s0) });
      const ev = run(
        sim,
        14,
        () => {
          const r = sim.rider,
            s = -r.com.z,
            w = Math.max(5, sim.ctrl.speed),
            fr = 0.9 * w,
            c = jib ? 0 : P.midte(l, s),
            c1 = jib ? 0 : P.midte(l, s + fr),
            B = jib ? 80 : P.bredde(l, s + fr) - 2.2,
            d = r.com.x - c,
            skal = Math.atan2(c1 + Math.max(-B, Math.min(B, d)) - r.com.x, fr),
            er = Math.atan2(r.vcom.x, Math.max(2, -r.vcom.z)),
            // en rigtig spiller styrer i svingene og slipper pinden på de lige stykker, og så retter hjælpen i #linje ham ind
            lige = jib || Math.abs(P.midte(l, s + 25) - c) < 0.4,
            slip = A.styr === '0' || (A.styr !== '1' && lige && Math.abs(skal - er) < 0.12);
          return { lean: sim.ctrl.grounded && !slip ? Math.max(-0.75, Math.min(0.75, (skal - er) * 2.4)) : 0 };
        },
        { stop: (s, t, e) => e.some((q) => q.type === 'crash') || -s.rider.com.z > g.b + 22 },
      );
      const cr = ev.find((e) => e.type === 'crash');
      n++;
      ln++;
      if (cr) {
        galt++;
        lg++;
        fald.push(`${f(off, dx < 1 ? 1 : 0)} ${cr.why} s ${f(-sim.rider.com.z, 0)}`);
      }
    }
    if (fald.length && A.v !== '0')
      console.log(
        `  ${P.L[l]?.navn ?? 'Jib Park'} s ${f(s0, 0)} ${f(v * 3.6, 0)} km/t [${g.navn}]: ${fald.join(' | ')}`,
      );
  }
  console.log(`== ${P.L[l]?.navn ?? 'Jib Park'}: ${ln - lg} af ${ln} på benene`);
}
console.log(`i alt ${n - galt}/${n}`);
