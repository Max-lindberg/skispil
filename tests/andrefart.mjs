// Hvad koster de andre spillere, og hakker spillet, når de kommer til? Kører kildekoden med andre uden net (falsknet.js).
// node tests/andrefart.mjs [1,3,6] [bredde x højde] [runder]
import { open } from './web.mjs';

const [, , antal = '1,3,6', maal = '2560x1440', runder = '2'] = process.argv,
  [w, h] = maal.split('x').map(Number),
  f = (x, d = 1) => x.toFixed(d).replace('.', ','),
  { page, log, close } = await open({ w, h, bane: 'egen' }),
  LOOKS = ['steez', 'dyne', 'penalhus', 'nordlys', 'halvfems', 'havregryn', 'skovbund', 'stenbrud'];
await page.evaluate(async () => {
  window.testing = true;
  window.store.data.coach = 9;
  if (window.ui.menu) window.ui.close();
  const g = window.game,
    { falskNet } = await import('/tests/falsknet.js'),
    kast = (sim) => (sim.time % 3 < 0.5 ? { tx: -0.7 } : sim.time % 3 < 0.8 ? { tx: 0.8 } : {});
  g.autoSkarp = false;
  g.input.read = () => ({ lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0, ...kast(g.sim) });
  await falskNet({ sek: 9, styr: kast });
  g.hooks.push((dt) => window.D?.push(dt * 1000));
});
/** Kører den samme tur, og giver tiden pr. billede. */
const tur = (sek) =>
    page.evaluate(async (sek) => {
      const g = window.game;
      g.respawn(g.map.spawns.find((s) => s.navn === 'The Wall'));
      await new Promise((r) => setTimeout(r, 400));
      window.D = [];
      const t = performance.now();
      await new Promise((r) => setTimeout(r, sek * 1000));
      const D = window.D.sort((a, b) => a - b),
        s = (performance.now() - t) / 1000;
      window.D = null;
      return { fps: D.length / s, midt: D[D.length >> 1], p99: D[Math.floor(D.length * 0.99)], max: D.at(-1) };
    }, sek),
  vis = (n, r) =>
    console.log(
      `${String(n).padStart(2)} andre: ${f(r.fps, 0).padStart(4)} billeder/s | ${f(r.midt)} ms i midten, ${f(r.p99)} ms i den værste hundrededel, længste ${f(r.max)} ms`,
    );
try {
  for (let i = 0; i < +runder; i++) {
    vis(0, await tur(6));
    let n = 0;
    for (const N of antal.split(',').map(Number)) {
      while (n < N) {
        // ét ad gangen, mens man kører: hvor langt er det længste billede, fra han melder sig, til han står der?
        const r = await page.evaluate(
          async ({ look, n }) => {
            const g = window.game,
              t = performance.now();
            g.respawn(g.map.spawns.find((s) => s.navn === 'The Wall'));
            await new Promise((r) => setTimeout(r, 300));
            window.D = [];
            window.N.ind(look, { x: (n % 2 ? -1 : 1) * (1.6 + (n >> 1) * 1.3), tid: 0.6 * n });
            while (window.N.klar() < n + 1 && performance.now() - t < 40000)
              await new Promise((r) => setTimeout(r, 20));
            const D = window.D.sort((a, b) => a - b);
            window.D = null;
            return {
              s: (performance.now() - t) / 1000 - 0.3,
              D: D.slice(-3).reverse(),
              midt: D[D.length >> 1],
              klar: window.N.klar(),
            };
          },
          { look: LOOKS[n % LOOKS.length], n },
        );
        n++;
        console.log(`   nr. ${n} er der efter ${f(r.s)} s. Længste billeder imens: ${r.D.map((x) => f(x)).join(', ')} ms (${f(r.midt)} i midten)${r.klar === n ? '' : `  KUN ${r.klar} KLAR`}`); // prettier-ignore
      }
      vis(n, await tur(6));
    }
    await page.evaluate(async () => {
      while (window.N.L.length) window.N.ud();
      await new Promise((r) => setTimeout(r, 1500));
    });
  }
  vis(0, await tur(6));
} catch (e) {
  console.log('FEJL', (e.stack ?? e).slice(0, 1200));
}
console.log(log.length ? [...new Set(log)].slice(0, 5).join('\n') : 'ingen fejl i konsollen');
await close();
