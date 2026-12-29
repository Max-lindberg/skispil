// Skriver src/render/logo.js ud fra tegningen af krabben og ordet. Den bruger pakken paper, som spillet ikke selv har brug for:
// npm install --no-save paper && node tools/logo/byg.mjs
// Krabben er i k10.mjs, bogstaverne i bogstaver.mjs og den lille udgave til 16-32 px i lille2.mjs.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { kasse, omrids, smaahuller, spidser } from './pen.mjs';
import { BOG } from './bogstaver.mjs';
const { tegning } = await import(process.argv[2] ?? './final.mjs');
const UDFIL = process.argv[3] ?? fileURLToPath(new URL('../../src/render/logo.js', import.meta.url));
const ud1 = (d) =>
  d
    .replace(/-?\d+\.\d+/g, (v) => String(+(+v).toFixed(1)))
    .replace(/ -/g, '-')
    .replace(/([A-Z]) /g, '$1');
const T = tegning(); // { krabbe: [...], oejne: [...], ordV: [...], ord: [...], lille: [...] }
const vb = (L, m) => {
  const [x, y, w, h] = kasse(L.join(''));
  return [Math.floor(x - m), Math.floor(y - m), Math.ceil(w + 2 * m), Math.ceil(h + 2 * m)];
};
const kv = (v) => {
  const m = Math.max(v[2], v[3]);
  return [Math.round(v[0] - (m - v[2]) / 2), Math.round(v[1] - (m - v[3]) / 2), m, m];
}; // kvadrat til ikoner
/** Omridset, hvor småhuller under 600 enheder² er lukket, så baggrunden ikke titter frem som snavs mellem benene. */
const tæt = (L) => {
  const o = omrids(L.join(''));
  return (
    o +
    smaahuller(o, 16, 600)
      .filter((h) => h.areal > 8)
      .map((h) => h.d)
      .join('')
  );
};
const linje = (navn, d) => `const ${navn} =\n  '${ud1(d.join(''))}';\n`;
const js = `/**
 * Crab Park: krabben, ordet og det samlede mærke som rene stier. Ingen import, så filen kan bruges i menuen, på flag, på ski og på tøj.
 *
 * Hvorfor den ser sådan ud:
 * - Krabben står forfra med paraderne oppe. Den ene klo er størst, og skulderen under den er løftet, men fødderne står fast.
 * - Vinklerne i skjoldet peger ned ad bakken. I det samlede mærke er ordet knækket i samme vinkel.
 * - Krabben har otte gående ben, og CRAB PARK har otte bogstaver: hvert ben holder fast i sit.
 * - C'et er kloens kæber, P'et er en klinge, og hullerne i bogstaverne er snit som i skjoldet.
 * - Alt er én farve. Led og plader er huller, så mærket kan trykkes, skæres i folie og lægges oven på hvad som helst.
 *
 * Tegningen er lavet i enheder, hvor krabben er ca. 1100 bred, og x = 0 er midten af kroppen.
 */
${linje('KROP', T.krabbe)}/** Det hvide i øjnene, hvis de skal have deres egen farve. */
${linje('OEJNE', T.oejne)}/** Ordet under krabben, knækket i et V og skåret fri af benspidserne. */
${linje('ORD_V', T.ordV)}/** Ordet på en lige linje: skilte, ski og teksten øverst under kørslen. */
${linje('ORD', T.ord)}/** Forenklet til 16-32 px: tre ben i hver side, én tand pr. klo og ingen fine snit. */
${linje('LILLE', T.lille)}/** Ét bogstav ad gangen: [bredde, sti]. Grundlinjen er y = 0, og højden er 220. */
const BOGSTAVER = {
${Object.entries(BOG)
  .map(([c, b]) => `  ${c}: [${b.b}, '${ud1(b.d)}'],`)
  .join('\n')}
};
/** Ydre omrids uden huller, til en bagfarve under mærket. */
${linje('O_KROP', [tæt(T.krabbe)])}${linje('O_ORD_V', [tæt(T.ordV)])}${linje('O_ORD', [tæt(T.ord)])}${linje('O_LILLE', [tæt(T.lille)])}/** Alle skarpe spidser på omridset: x, y og retningen ud af spidsen. Længden siger, hvor langt kanten rager ud dér, målt i kantens bredde. */
${[
  ['S_KROP', T.krabbe],
  ['S_ORD_V', T.ordV],
  ['S_ORD', T.ord],
  ['S_LILLE', T.lille],
]
  .map(([n, d]) => `// prettier-ignore\nconst ${n} = [${spidser(omrids(d.join(''))).join(', ')}];\n`)
  .join(
    '',
  )}const krabben = { viewBox: ${JSON.stringify(vb(T.krabbe, 14))}, sti: KROP, omrids: O_KROP, spidser: S_KROP, oejne: OEJNE };
/** Alle fire udgaver. \`KRABBE.sti\` og \`KRABBE.viewBox\` er krabben alene. */
export const KRABBE = {
  ...krabben,
  ordV: ORD_V, // ordet alene, som det sidder under krabben
  bogstaver: BOGSTAVER,
  krabbe: krabben,
  samlet: { viewBox: ${JSON.stringify(vb([...T.krabbe, ...T.ordV], 14))}, sti: KROP + ORD_V, omrids: O_KROP + O_ORD_V, spidser: [...S_KROP, ...S_ORD_V], oejne: OEJNE },
  ord: { viewBox: ${JSON.stringify(vb(T.ord, 8))}, sti: ORD, omrids: O_ORD, spidser: S_ORD },
  lille: { viewBox: ${JSON.stringify(kv(vb(T.lille, 6)))}, sti: LILLE, omrids: O_LILLE, spidser: S_LILLE },
};

const valg = (f) => (typeof f === 'string' ? { krop: f } : { krop: '#fff', ...f });
const gemt = new Map();
const vej = (d) => gemt.get(d) ?? (gemt.set(d, new Path2D(d)), gemt.get(d));

/**
 * Kanten rundt om mærket er en streg med runde hjørner, og den gør en klo til en tommelfinger. Derfor får hver spids en lille trekant udenpå,
 * som rører stregens runding på begge sider, så kanten er lige så skarp som tegningen. k er kantens bredde.
 */
function kantspidser(L, k) {
  const r = (v) => Math.round(v * 10) / 10;
  let d = '';
  for (let i = 0; i < L.length; i += 4) {
    const [x, y, u, v] = L.slice(i, i + 4),
      m = Math.hypot(u, v),
      a = k / (m * m),
      b = (k * Math.sqrt(m * m - 1)) / (m * m);
    d += \`M\${r(x + u * a - v * b)} \${r(y + v * a + u * b)}L\${r(x + u * k)} \${r(y + v * k)}L\${r(x + u * a + v * b)} \${r(y + v * a - u * b)}Z\`;
  }
  return d;
}
const kant = (F) => F.kant ?? 16;

/**
 * Tegner mærket på et canvas. (x, y) er midten, og bredde er hele mærkets bredde.
 * farver: en farve, eller { krop, bag, kant, oeje }. bag fylder hullerne og lægger en kant på kant enheder (standard 16) rundt om, så mærket kan ses på et mønster.
 * udgave: 'krabbe', 'samlet', 'ord' eller 'lille'. Svarer med højden, der blev tegnet.
 */
export function krabbe(g, x, y, bredde, farver = '#fff', udgave = 'krabbe') {
  const U = KRABBE[udgave] ?? krabben,
    [vx, vy, w, h] = U.viewBox,
    k = bredde / w,
    F = valg(farver);
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.translate(-vx - w / 2, -vy - h / 2);
  if (F.bag) {
    g.fillStyle = g.strokeStyle = F.bag;
    g.lineJoin = 'round';
    g.lineWidth = 2 * kant(F);
    g.stroke(vej(U.omrids));
    g.fill(vej(U.omrids));
    g.fill(vej(kantspidser(U.spidser, kant(F))));
  }
  if (F.oeje && U.oejne) {
    g.fillStyle = F.oeje;
    g.fill(vej(U.oejne));
  }
  g.fillStyle = F.krop;
  g.fill(vej(U.sti), 'evenodd');
  g.restore();
  return h * k;
}

/** Indmaden i en svg: bagfarve med kant, øjne og krop. klip er en ekstra attribut til bagfarven (startbilledet bruger den). */
export function maerke(udgave, farver, klip = '') {
  const U = KRABBE[udgave] ?? krabben,
    F = valg(farver);
  return (
    (F.bag ? \`<g fill="\${F.bag}"\${klip}><path d="\${U.omrids}" stroke="\${F.bag}" stroke-width="\${2 * kant(F)}" stroke-linejoin="round"/><path d="\${kantspidser(U.spidser, kant(F))}"/></g>\` : '') +
    (F.oeje && U.oejne ? \`<path d="\${U.oejne}" fill="\${F.oeje}"/>\` : '') +
    \`<path d="\${U.sti}" fill="\${F.krop}" fill-rule="evenodd"/>\`
  );
}

/**
 * Mærket som SVG-tekst til HTML. ord: true = krabbe med ord, false = krabben alene, 'kun' = ordet alene. udgave går forud for ord.
 * farver som i krabbe(). Uden farver følger mærket tekstens farve. titel: '' skjuler det for skærmlæsere, når navnet står ved siden af.
 */
export function logoSvg({ ord = true, udgave = ord === 'kun' ? 'ord' : ord ? 'samlet' : 'krabbe', farver = 'currentColor', klasse = '', titel = 'Crab Park' } = {}) {
  const F = valg(farver),
    [x, y, w, h] = (KRABBE[udgave] ?? krabben).viewBox,
    e = F.bag ? 2 * kant(F) : 0; // plads til kanten og dens spidser
  return \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="\${x - e} \${y - e} \${w + 2 * e} \${h + 2 * e}"\${klasse ? \` class="\${klasse}"\` : ''} \${titel ? \`role="img" aria-label="\${titel}"\` : 'aria-hidden="true"'}>\${maerke(udgave, F)}</svg>\`;
}
`;
writeFileSync(UDFIL, js);
console.log('logo.js', js.length, 'tegn');
