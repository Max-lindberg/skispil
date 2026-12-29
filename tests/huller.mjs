// Stikker noget ud gennem tøjet? Hver del af figuren tegnes i sin egen rene farve, og så tælles de pletter af bukser, krop, støvle eller hud, som er helt
// omringet af et stykke tøj, i kvadratcentimeter. Måles gennem hele bevægelsen og fra tolv vinkler: otte rundt om og fire skråt ovenfra.
// node tests/huller.mjs [sæt,sæt | nye | alle] [situationer] [billeder/navn]     den værste vinkel for hver situation gemmes som billede
import { writeFileSync } from 'node:fs';
import { OUTFITS } from '../src/render/looks.js';
import { scene } from './toejscene.mjs';
const NYE = Object.keys(OUTFITS).filter((k) => OUTFITS[k].jacket.type),
  [, , hvem = 'nye', hvor = 'staa,sving,nose,grab,mute,styrt', ud = ''] = process.argv;
const L = hvem === 'nye' ? NYE : hvem === 'alle' ? Object.keys(OUTFITS) : hvem.split(','),
  GRAENSE = 2; // cm²: en plet på 14 × 14 mm
const { page, log, close } = await scene({ w: 320, h: 320, dpr: 1, gear: 'ski' });
await page.evaluate(async () => {
  const { maaler } = await import('/tests/huller-side.js'),
    g = window.game,
    M = maaler(g);
  window.huller = async (look, sit) => {
    const R = { billeder: 0, over: 0, sum: 0, vaerst: null, slags: {} };
    let n = 0;
    window.hver = (i, t) => {
      if (i === 0) M.klar();
      if (t < 0.5 || ++n % 14) return; // ca. fire gange i sekundet
      for (let k = 0; k < 12; k++) {
        const yaw = k < 8 ? (k * Math.PI) / 4 + 0.2 : ((k - 8) * Math.PI) / 2 + 0.6,
          pitch = k < 8 ? 0.08 : 0.65;
        M.tag(yaw, pitch, g.S);
        const Q = M.maal().filter((p) => p.cm2 >= 0.5),
          P = Q.filter((p) => !p.fold);
        R.billeder++;
        const s = P.reduce((a, p) => a + p.cm2, 0);
        R.sum += s;
        for (const p of Q) {
          const q = (R.slags[p.slags] ??= [0, 0]);
          q[0]++;
          q[1] = Math.max(q[1], p.cm2);
        }
        const v = P.reduce((a, p) => Math.max(a, p.cm2), 0);
        if (v >= 2) R.over++;
        if (!R.vaerst || v > R.vaerst.cm2)
          R.vaerst = {
            cm2: v,
            t,
            yaw,
            pitch,
            hvad: P.sort((a, b) => b.cm2 - a.cm2)[0]?.slags + ' [' + P[0]?.sted + ']',
            url: v >= 1 ? M.billede(P.slice(0, 4)) : null,
          };
      }
    };
    const s = await window.koer(look, sit, 'formiddag', null);
    window.hver = null;
    return { ...R, s };
  };
});
let vaerst = 0,
  over = 0,
  billeder = 0;
const alle = {};
for (const l of L)
  for (const s of hvor.split(',')) {
    const r = await page
      .evaluate(([l, s]) => window.huller(l, s), [l, s])
      .catch((e) => ({ fejl: e.message.slice(0, 400) }));
    if (r.fejl) {
      console.log(l, s, 'FEJL', r.fejl);
      log.push(r.fejl);
      continue;
    }
    vaerst = Math.max(vaerst, r.vaerst?.cm2 ?? 0);
    over += r.over;
    billeder += r.billeder;
    for (const [k, [a, b]] of Object.entries(r.slags)) {
      const q = (alle[k] ??= [0, 0]);
      q[0] += a;
      q[1] = Math.max(q[1], b);
    }
    if (ud && r.vaerst?.url) writeFileSync(`${ud}_${l}_${s}.png`, Buffer.from(r.vaerst.url.split(',')[1], 'base64'));
    console.log(
      `${l.padEnd(12)} ${s.padEnd(6)} ${String(r.over).padStart(3)} af ${String(r.billeder).padStart(3)} billeder med en plet over ${GRAENSE} cm², værst ${(r.vaerst?.cm2 ?? 0).toFixed(1)} cm² ${r.vaerst?.cm2 >= 0.5 ? `${r.vaerst.hvad} (t ${r.vaerst.t.toFixed(1)}, drejning ${r.vaerst.yaw.toFixed(1)}, højde ${r.vaerst.pitch})` : ''} | ${r.s}`,
    );
  }
for (const [k, [a, b]] of Object.entries(alle).sort((x, y) => y[1][1] - x[1][1]))
  console.log(`  ${k.padEnd(28)} ${String(a).padStart(4)} gange, størst ${b.toFixed(1)} cm²`);
console.log(
  `huller: ${billeder - over}/${billeder} billeder uden, værst ${vaerst.toFixed(1)} cm²`,
  [...new Set(log)].slice(0, 4).join('\n'),
);
await close();
process.exitCode = over || log.length ? 1 : 0;
