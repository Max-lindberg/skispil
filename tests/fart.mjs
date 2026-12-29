// Er det lyset, rækkefølgen eller Mac'en? Kører samme løb flere gange i valgfri rækkefølge og måler urtid og processortid pr. billede.
// node tests/fart.mjs overskyet,formiddag,overskyet,formiddag [bredde højde]
import { open } from './web.mjs';
const [, , liste = 'overskyet,formiddag,overskyet,formiddag', w = '2560', h = '1440'] = process.argv,
  { page, log, close } = await open({ w: +w, h: +h, url: new URL('../dist/index.html', import.meta.url).href });
await page.mouse.click(+w * 0.6, +h * 0.5);
await page.evaluate(() => {
  window.testing = true;
  window.game.autoSkarp = false;
  window.ui.menu && window.ui.close();
  window.store.data.coach = 9;
});
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
const f = (x, d = 1) => x.toFixed(d).replace('.', ','),
  met = async () =>
    Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
for (const lys of liste.split(',')) {
  const m0 = await met(),
    r = await page.evaluate(
      (lys) =>
        new Promise((done) => {
          const g = window.game;
          g.setTime(lys);
          g.applyRider('ski', false);
          g.respawn(g.map.spawns[1]);
          const F = [],
            J = [];
          const st = g.frame.bind(g);
          g.frame = (dt) => {
            const t = performance.now();
            st(dt);
            J.push(performance.now() - t);
          };
          let last = 0,
            t0 = performance.now(),
            n = 0;
          const each = (t) => {
            if (last && n++ > 20) F.push(t - last);
            last = t;
            if (performance.now() - t0 > 14000) {
              delete g.frame;
              const i = g.renderer.info;
              done({
                F,
                J,
                tri: i.render.triangles,
                calls: i.render.calls,
                geo: i.memory.geometries,
                tex: i.memory.textures,
                optaget: window.replay.frames?.length ?? window.replay.n ?? -1,
              });
            } else requestAnimationFrame(each);
          };
          requestAnimationFrame(each);
        }),
      lys,
    ),
    m1 = await met();
  const s = [...r.F].sort((a, b) => a - b),
    j = r.J.reduce((a, b) => a + b, 0) / r.J.length;
  console.log(
    `${lys.padEnd(10)} ${f(1000 / (r.F.reduce((a, b) => a + b, 0) / r.F.length), 0)} billeder/s, 99 % over ${f(1000 / s[Math.floor(s.length * 0.99)], 0)} | spillets egen kode ${f(j)} ms, hovedtråden i alt ${f(((m1.TaskDuration - m0.TaskDuration) * 1000) / r.F.length)} ms pr. billede | ${(r.tri / 1e6).toFixed(2)} mio trekanter, ${r.calls} kald, ${r.geo} geometrier, ${r.tex} teksturer | hukommelse ${f(m1.JSHeapUsedSize / 1e6, 0)} MB, lyttere ${m1.JSEventListeners}, noder ${m1.Nodes}`,
  );
}
console.log(log.length ? log.slice(0, 3).join(' / ') : 'ingen fejl');
await close();
