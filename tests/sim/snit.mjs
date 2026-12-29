// Hvert snit for sig: antal punkter og tråde, huller i kanten og største hop. node tests/sim/snit.mjs
import { makeSkeleton } from '../../src/core/pose.js';
import { BODY } from '../../src/core/config.js';
import { Garment } from '../../src/render/cloth.js';
import { BUKSER, TOPPE } from '../../src/render/snit.js';
const f = (x, d = 2) => x.toFixed(d),
  sk = makeSkeleton(BODY);
/** Åbningerne i stoffet: hver sammenhængende kant er ét hul (hals, bund, to håndled ...). */
function aabninger(G) {
  const Q = G.quads,
    E = new Map();
  for (let i = 0; i < Q.length; i += 4)
    for (let j = 0; j < 4; j++) {
      const a = Q[i + j],
        b = Q[i + ((j + 1) & 3)],
        k = Math.min(a, b) * 1e6 + Math.max(a, b);
      E.set(k, (E.get(k) ?? 0) + 1);
    }
  const N = new Map();
  for (const [k, c] of E)
    if (c === 1) {
      const a = Math.floor(k / 1e6),
        b = k % 1e6;
      (N.get(a) ?? N.set(a, []).get(a)).push(b);
      (N.get(b) ?? N.set(b, []).get(b)).push(a);
    }
  const set = new Set(),
    ud = [];
  for (const s of N.keys()) {
    if (set.has(s)) continue;
    const L = [],
      st = [s];
    set.add(s);
    while (st.length) {
      const v = st.pop();
      L.push(v);
      for (const u of N.get(v))
        if (!set.has(u)) {
          set.add(u);
          st.push(u);
        }
    }
    ud.push(L);
  }
  return ud;
}
const vis = (navn, G) => {
  const H = aabninger(G);
  let lang = 0;
  for (const x of G.el) lang = Math.max(lang, x);
  let nan = 0;
  for (const x of G.rest) if (!Number.isFinite(x)) nan++;
  console.log(
    `${navn.padEnd(22)} ${String(G.n).padStart(5)} punkter ${String(G.ea.length).padStart(6)} tråde | ${H.length} åbninger: ${H.map(
      (l) => {
        let s = [0, 0, 0];
        for (const v of l) for (let q = 0; q < 3; q++) s[q] += G.rest[v * 3 + q] / l.length;
        return `${l.length} (${s.map((q) => f(q)).join(' ')})`;
      },
    ).join(', ')} | længste tråd ${f(lang * 100, 1)} cm${nan ? ' NaN ' + nan : ''}`,
  );
  return G;
};
/** Hvor mange åbninger stykket skal have: hals, bund og to håndled (og to rør med to ender under en T-shirt), eller linning og to ben. En mere er et hul. */
export const SKAL = (type) => (type === 'tee' ? 8 : type in TOPPE || type === 'jakke' ? 4 : 3);
if (process.argv[1].endsWith('snit.mjs')) {
  const { OUTFITS, fuld } = await import('../../src/render/looks.js');
  let ok = 0,
    n = 0;
  // hvert sæt, som det ligger i menuen, og de samme snit i de yderste mål, man kan vælge
  const S = Object.entries(OUTFITS).map(([k, o]) => [k, fuld(o)]);
  for (const fit of [0, 0.7, 1.15, 1.4])
    for (const length of [-0.02, 0.3]) {
      const j = Object.keys(TOPPE),
        p = Object.keys(BUKSER);
      for (let i = 0; i < 6; i++)
        S.push([
          `fit ${fit} længde ${length}`,
          {
            jacket: { type: j[i % 3], fit, length, hem: i % 2 },
            pants: { type: p[i], fit, length: Math.min(0.08, length) },
          },
        ]);
    }
  for (const [k, o] of S)
    for (const kind of ['jacket', 'pants']) {
      const type = o[kind].type,
        G = new Garment(sk, kind, {
          ...o[kind],
          jakke: kind === 'pants' && type !== 'park' ? o.jacket : null,
          stiff: 0.4,
        }),
        H = aabninger(G).length,
        skal = SKAL(type);
      n++;
      if (H === skal) ok++;
      else console.log(`FEJL ${k} ${type}: ${H} åbninger i stedet for ${skal}`);
    }
  console.log(`snit uden huller: ${ok}/${n}`);
  process.exitCode = ok === n ? 0 : 1;
  for (const fit of [0.8, 1.1, 1.4]) {
    console.log('fit', fit);
    for (const type of ['jakke', ...Object.keys(TOPPE)])
      vis(type, new Garment(sk, 'jacket', { type, fit, length: 0.08, hood: 1, hem: 1, stiff: 0.35 }));
    for (const type of ['park', ...Object.keys(BUKSER)])
      vis(
        type,
        new Garment(sk, 'pants', {
          type,
          fit,
          length: 0.06,
          jakke: { type: 'hoodie', fit: 1.1, length: 0.08, hem: 1 },
          stiff: 0.5,
        }),
      );
  }
}
