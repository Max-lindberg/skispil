// Holder spillet farten, når maskinen er presset? To spil kører samtidig i 2560x1440 uden loft over farten, så de slås om grafikkortet. node tests/presset.mjs [lys]
import { open } from './web.mjs';
const [, , lys = 'overskyet'] = process.argv,
  url = new URL('../dist/index.html', import.meta.url).href,
  f = (x) => Math.round(x),
  P = [await open({ w: 2560, h: 1440, url }), await open({ w: 2560, h: 1440, url })];
const koer = (page, auto, sek) =>
  page.evaluate(
    async ({ auto, sek, lys }) => {
      const g = window.game;
      window.testing = true;
      window.ui.menu && window.ui.close();
      window.store.data.coach = 9;
      g.autoSkarp = auto;
      if (g.time0 !== lys) g.setTime(lys);
      g.respawn(g.map.spawns[1]);
      const F = [],
        K = [];
      let last = 0;
      const t0 = performance.now();
      await new Promise((done) => {
        const each = (t) => {
          const s = (performance.now() - t0) / 1000;
          if (last && s > 6) {
            F.push(t - last);
            K.push(g.skarp.k);
          }
          last = t;
          if (s > 6 + sek) done();
          else {
            if (-g.sim.rider.com.z > 420 || g.sim.ctrl.crashT > 1) g.respawn(g.map.spawns[1]);
            requestAnimationFrame(each);
          }
        };
        requestAnimationFrame(each);
      });
      F.sort((a, b) => a - b);
      return {
        fps: 1000 / (F.reduce((a, b) => a + b, 0) / F.length),
        p99: 1000 / F[Math.floor(F.length * 0.99)],
        k: K.reduce((a, b) => a + b, 0) / K.length,
      };
    },
    { auto, sek, lys },
  );
const A = await Promise.all(P.map((p) => koer(p.page, false, 10))),
  B = await Promise.all(P.map((p) => koer(p.page, true, 14))),
  vis = (R) => R.map((r) => `${f(r.fps)} billeder/s, 99 % over ${f(r.p99)}, skarphed ${f(r.k * 100)} %`).join(' | ');
await P[1].close();
const C = await koer(P[0].page, true, 12); // det andet spil er lukket: kommer skarpheden tilbage?
console.log(`${lys}, fast skarphed:      ${vis(A)}`);
console.log(`${lys}, skarphed tilpasses: ${vis(B)}`);
console.log(`alene igen:                    ${vis([C])}`);
const slut = await P[0].page.evaluate(() => window.game.skarp.k),
  log = P.flatMap((p) => p.log),
  ok = B.every((r) => r.fps >= 72) && slut > 0.9 && !log.length;
console.log(log.length ? log.slice(0, 3).join(' / ') : 'ingen fejl i konsollen');
console.log(`${ok ? 'OK' : 'FEJL'}: presset maskine (${f(slut * 100)} % skarphed til sidst)`);
await P[0].close();
process.exitCode = ok ? 0 : 1;
