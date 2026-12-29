// Hvad koster et billede? Kører samme løb med fast billedlængde og deler processortiden op i fysik, tøj, stænk og tegning.
// node tests/pris.mjs ski 120,60,30           den byggede fil
// node tests/pris.mjs ski 120 profil          kildekoden med Chromes egen måling af hver funktion
import { open } from './web.mjs';
const [, , gear = 'ski', hz = '120,60,30', mode = ''] = process.argv,
  prof = mode === 'profil',
  f = (x, d = 1) => x.toFixed(d).replace('.', ',');
const { page, log, close } = await open({
  w: 2560,
  h: 1440,
  url: prof ? undefined : new URL('../dist/index.html', import.meta.url).href,
});
await page.mouse.click(1500, 700);
await page.evaluate(() => {
  window.testing = true;
  window.game.autoSkarp = false;
  window.ui.menu && window.ui.close();
  window.store.data.coach = 9;
});
const cdp = await page.context().newCDPSession(page);
if (prof) {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
}
for (const h of hz.split(',').map(Number)) {
  if (prof) await cdp.send('Profiler.start');
  const r = await page.evaluate(
    async ({ h, gear }) => {
      const g = window.game,
        T = {},
        org = [],
        pak = (o, k, navn) => {
          const fn = o[k],
            egen = Object.hasOwn(o, k);
          org.push(() => {
            if (egen) o[k] = fn;
            else delete o[k];
          });
          o[k] = function (...a) {
            const t = performance.now(),
              r = fn.apply(this, a);
            T[navn] = (T[navn] ?? 0) + performance.now() - t;
            return r;
          };
        };
      window.manual = true;
      await g.applyRider(gear, false);
      g.respawn(g.map.spawns[1]);
      pak(g.sim, 'advance', 'fysik');
      pak(g.view, 'update', 'tøj og rytter');
      pak(g.spray, 'emit', 'stænk');
      pak(g.spray, 'step', 'stænk');
      pak(g.renderer, 'render', 'tegning');
      pak(g.world, 'focus', 'verden');
      pak(g.world, 'update', 'verden');
      pak(g.tracks, 'flush', 'spor');
      let n = 0,
        sum = 0;
      const N = Math.round(10 * h),
        D = [];
      await new Promise((done) => {
        const each = () => {
          const t = performance.now();
          window.step(1 / h);
          const d = performance.now() - t;
          if (n > h) {
            sum += d;
            D.push(d);
          } else for (const k in T) T[k] = 0;
          if (++n < N) requestAnimationFrame(each);
          else done();
        };
        requestAnimationFrame(each);
      });
      for (const x of org) x();
      window.manual = false;
      D.sort((a, b) => a - b);
      return { n: D.length, sum, T, p99: D[Math.floor(D.length * 0.99)] };
    },
    { h, gear },
  );
  console.log(
    `${gear} ${String(h).padStart(3)} Hz: ${f(r.sum / r.n)} ms pr. billede (99 % under ${f(r.p99)}) = ${f(((r.sum / r.n) * h) / 10, 0)} % af en kerne | ${Object.entries(
      r.T,
    )
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${f(v / r.n, 2)}`)
      .join(', ')}`,
  );
  if (prof) {
    const { profile } = await cdp.send('Profiler.stop'),
      N = new Map(profile.nodes.map((x) => [x.id, x])),
      S = new Map(),
      F = new Map();
    let tot = 0;
    profile.samples.forEach((id, i) => {
      const c = N.get(id).callFrame,
        dt = profile.timeDeltas[i] / 1000,
        fil = c.url ? c.url.split('/').pop().split('?')[0] : '';
      if (/idle|program/.test(c.functionName)) return;
      tot += dt;
      const k = `${c.functionName || '(uden navn)'} ${fil}:${c.lineNumber + 1}`;
      S.set(k, (S.get(k) ?? 0) + dt);
      F.set(fil || c.functionName, (F.get(fil || c.functionName) ?? 0) + dt);
    });
    const top = (m, n) =>
      [...m]
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([k, v]) => `   ${f((v / tot) * 100).padStart(5)} %  ${k}`)
        .join('\n');
    console.log('  pr. fil:\n' + top(F, 10) + '\n  pr. funktion:\n' + top(S, 26));
  }
}
console.log(log.length ? log.slice(0, 3).join(' / ') : 'ingen fejl');
await close();
