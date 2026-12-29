// Holder spillet jævnt 60 billeder i sekundet med skærmsynk, som i en almindelig browser? Tæller tabte billeder i et helt løb.
// node tests/synk.mjs [bredde højde]
import { open } from './web.mjs';
const [, , w = '2560', h = '1440'] = process.argv,
  { page, log, close } = await open({
    w: +w,
    h: +h,
    synk: true,
    url: new URL('../dist/index.html', import.meta.url).href,
  });
await page.mouse.click(+w * 0.6, +h * 0.5);
await page.evaluate(() => {
  window.testing = true;
  window.ui.menu && window.ui.close();
  window.store.data.coach = 9;
});
for (const gear of ['ski', 'board']) {
  const r = await page.evaluate(
    (gear) =>
      new Promise((done) => {
        const g = window.game;
        g.applyRider(gear, false);
        g.respawn(g.map.spawns[1]);
        const F = [],
          C = [];
        let last = 0,
          t0 = performance.now(),
          warm = 40;
        const st = window.step;
        const each = (t) => {
          if (last && warm-- < 0) F.push(t - last);
          last = t;
          if (performance.now() - t0 > 16000 || g.sim.rider.com.z < -440) {
            window.step = st;
            done({ F, C });
          } else requestAnimationFrame(each);
        };
        requestAnimationFrame(each);
      }),
    gear,
  );
  const a = r.F,
    s = [...a].sort((x, y) => x - y),
    sen = a.filter((x) => x > 17.5 + 1).length,
    f = (x, d = 1) => x.toFixed(d).replace('.', ',');
  console.log(
    `${gear} ${w}x${h}: ${a.length} billeder, ${f(1000 / (a.reduce((x, y) => x + y) / a.length))} i sekundet, ${sen} sene (${f((100 * sen) / a.length)} %), længste ${f(s.at(-1))} ms, midterste ${f(s[s.length >> 1])} ms, skarphed til sidst ${Math.round((await page.evaluate(() => window.game.skarp.k)) * 100)} %`,
  );
}
console.log([...new Set(log)].slice(0, 3).join(' / ') || 'ingen fejl');
await close();
