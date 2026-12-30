// Giver checkMap() hver bane uændret tilbage? Ellers mister en gemt eller delt bane noget. node tools/tjekbane.mjs
import { createServer } from 'vite';
import { BANER } from '../src/core/baner.js';
const el = () => ({
  style: {},
  getContext: () => null,
  append() {},
  setAttribute() {},
  classList: { add() {}, toggle() {} },
});
globalThis.document ??= { createElement: el, addEventListener() {}, documentElement: el(), body: el() };
globalThis.window ??= globalThis;
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const S = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
let galt = 0;
try {
  const { checkMap } = await S.ssrLoadModule('/src/ui/editor.js'),
    ren = (o) => JSON.parse(JSON.stringify(o));
  for (const [navn, m] of Object.entries(BANER)) {
    const L = [],
      se = (a, b, p) => {
        if (a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9)) return;
        if (a && b && typeof a === 'object' && typeof b === 'object')
          for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) se(a[k], b[k], `${p}.${k}`);
        else L.push(`${p}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
      };
    const ud = ren(checkMap(ren(m)));
    se(ren(m), ud, navn);
    // et felt, der kun kommer til med sin standardværdi, ændrer ikke banen
    const T = L.filter((q) => !q.includes(': undefined ->') && !q.endsWith('.yaw: 0 -> undefined'));
    console.log(
      `${navn}: ${m.objects.length} ting, ${T.length ? `${T.length} ændret` : 'intet ændret'}, ${L.length - T.length} standardværdier lagt til`,
    );
    console.log(
      T.slice(0, 20)
        .map((q) => '  ' + q)
        .join('\n'),
    );
    galt += T.length;
  }
} finally {
  await S.close();
}
process.exitCode = galt ? 1 : 0;
