// Efterlader et skift af tøj, redskab eller lys noget på grafikkortet? Tæller geometrier og teksturer pr. skift, når alt er varmet op. node tests/laek.mjs
import { open } from './web.mjs';
const { page, log, close } = await open({ w: 900, h: 600, url: new URL('../dist/index.html', import.meta.url).href });
await page.evaluate(() => {
  window.testing = true;
  window.ui.menu && window.ui.close();
  window.store.data.coach = 9;
});
const r = await page.evaluate(async () => {
  const g = window.game,
    O = [],
    vent = (n) =>
      new Promise((d) => {
        const f = () => (n-- ? requestAnimationFrame(f) : d());
        f();
      }),
    tal = () => [g.renderer.info.memory.geometries, g.renderer.info.memory.textures, g.renderer.info.programs.length];
  // Han stilles tilbage på toppen før hvert skift. Ellers ruller han, og hvert hop, der kommer i syne for første gang, tæller som noget, der er efterladt.
  const skift = async (fn, i) => {
    g.respawn(g.map.spawns[0]);
    await fn(i);
    await vent(5);
  };
  const prøv = async (navn, fn) => {
    for (let i = 0; i < 8; i++) await skift(fn, i);
    const a = tal();
    for (let i = 0; i < 8; i++) await skift(fn, i);
    const b = tal();
    O.push({ navn, d: b.map((x, i) => (x - a[i]) / 8) });
  };
  await prøv('samme rytter bygget igen', () => g.applyRider('ski', false));
  await prøv('ski og snowboard', (i) => g.applyRider(i % 2 ? 'ski' : 'board', false));
  await prøv('lys', (i) => g.setTime(['nat', 'formiddag', 'solnedgang', 'overskyet'][i % 4]));
  return O;
});
let fejl = 0;
for (const { navn, d } of r) {
  const ok = d.every((x) => x <= 0.01);
  if (!ok) fejl++;
  console.log(
    `${ok ? 'OK  ' : 'FEJL'} ${navn.padEnd(26)} pr. skift: ${d[0]} geometrier, ${d[1]} teksturer, ${d[2]} programmer`,
  );
}
console.log(log.length ? log.slice(0, 3).join(' / ') : 'ingen fejl i konsollen');
await close();
process.exitCode = fejl || log.length ? 1 : 0;
