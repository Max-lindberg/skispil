// Er siderne af hoppene i den store park glatte? Går langs hver yderside i 1 m, 1,5 m ... under bordets højde og finder, hvor langt ude væggen står dér.
// På en skåret væg er det en lige linje fra tilløbet til knækket. Et hak mellem afsæt og bord, en søjle eller et trin ses som et spring.
// node tests/sim/vaeg.mjs [v=1 (vis hvert hop)] [bane=bjerg]
import { Terrain } from '../../src/core/terrain.js';
import { BANER } from '../../src/core/baner.js';
import { f } from './lib.mjs';
const A = Object.fromEntries(process.argv.slice(2).map((q) => q.split('='))),
  T = new Terrain(BANER[A.bane ?? 'bjerg']),
  DS = 0.05,
  KRAV = 0.06; // m. Så meget må væggen højst springe til siden på 20 cm
let ok = 0,
  n = 0,
  vaerst = 0;
const grupper = new Map();
for (const k of T.laeber) {
  if (!grupper.has(k.gr)) grupper.set(k.gr, []);
  grupper.get(k.gr).push(k);
}
for (const [, L] of grupper) {
  L.sort((a, b) => a.o.x - b.o.x);
  for (const d of [-1, 1]) {
    const k = d < 0 ? L[0] : L.at(-1),
      kant = k.o.x + d * k.halfW,
      daek = T.bund(k.o.x, k.o.s + 0.6), // bordets højde lige bag kanten
      slut = k.s0 + k.knuckle - 1.5;
    let hop = 0,
      hvor = 0;
    const hoej = daek - T.base(k.o.x, k.o.s); // så højt står bordet over bakken
    for (const ned of [0.25, 0.4, 0.55, 0.7].map((q) => q * hoej)) {
      const ude = [];
      for (let s = k.o.s - 7; s < slut; s += DS) {
        const y = daek - ned - Math.tan(0.087) * (s - k.o.s);
        if (s < k.o.s && T.ground(kant - d * 0.3, s) < y + 0.12) continue; // så højt når afsættet ikke endnu
        // først ude, hvor sneen er lavere, og så ind mod væggen
        let e = hoej / (k.P.navn === 'Corner' ? 0.45 : 1.1) + 1;
        while (e > -1.5 && T.ground(kant + d * e, s) < y) e -= 0.02;
        ude.push([s, e]);
      }
      for (let i = 4; i < ude.length; i++) {
        // spring på 20 cm, når væggens egen retning over 2 m er trukket fra
        const a = ude[Math.max(0, i - 24)],
          b = ude[Math.min(ude.length - 1, i + 20)],
          r = (b[1] - a[1]) / (b[0] - a[0]),
          q = Math.abs(ude[i][1] - ude[i - 4][1] - r * 4 * DS);
        if (q > hop) ((hop = q), (hvor = ude[i][0]));
      }
    }
    n++;
    if (hop <= KRAV) ok++;
    vaerst = Math.max(vaerst, hop);
    if (A.v)
      console.log(
        `  ${k.P.navn.padEnd(7)} x ${f(k.o.x, 1).padStart(5)} s ${f(k.o.s, 0).padStart(4)} ${d < 0 ? 'venstre' : 'højre  '}: største spring ${f(hop * 100, 0).padStart(4)} cm ved s ${f(hvor, 1)}`,
      );
  }
}
console.log(`== største spring ${f(vaerst * 100, 0)} cm, glatte sider ${ok}/${n}`);
process.exitCode = ok < n ? 1 : 0;
