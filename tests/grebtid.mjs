// Hakker spillet, når hånden rækker ud? Kører hop med hvert greb i Chrome og måler det længste fysikbillede i luften: med stillingerne klar fra baggrundstråden og uden.
// node tests/grebtid.mjs [--kilde]
import { open } from './web.mjs';
const f = (x, d = 1) => x.toFixed(d).replace('.', ','),
  { page, log, close } = await open({
    w: 900,
    h: 600,
    url: process.argv.includes('--kilde') ? undefined : new URL('../dist/index.html', import.meta.url).href,
  });
await page.mouse.click(600, 300);
await page.evaluate(() => {
  window.testing = true;
  window.ui.menu && window.ui.close();
  window.store.data.coach = 9;
  window.manual = true;
});
let bad = 0;
for (const gear of ['ski', 'board']) {
  const r = await page.evaluate(async (gear) => {
    const g = window.game,
      s = g.sim,
      rt = (ms) => new Promise((r) => setTimeout(r, ms)),
      E = { lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0 };
    g.applyRider(gear, false);
    const t0 = performance.now();
    while (s.rider.paaVej && performance.now() - t0 < 60000) await rt(30);
    const klar = performance.now() - t0,
      gemt = s.rider.grabCache,
      sp = g.map.spawns.find((q) => q.navn === 'Medium');
    const hop = (hand, lean, fore) => {
      s.respawn(sp);
      let max = 0,
        nye = 0,
        fat = null,
        mt = 0;
      for (let i = 0; i < 60 * 12; i++) {
        const c = s.ctrl,
          luft = !c.grounded && c.airT > 0.1,
          spin =
            c.lip?.k.kind === 'kicker' && c.lip.t < 1.2 && c.grounded ? (c.lip.t > 0.3 ? -0.5 : 0.5) : luft ? 0.5 : 0,
          n = Object.keys(s.rider.grabCache).length,
          t = performance.now();
        s.advance(1 / 60, { ...E, tx: spin, [hand]: luft ? 1 : 0, lean: luft ? lean : 0, fore: luft ? fore : 0 });
        const d = performance.now() - t;
        if (luft && d > max) {
          max = d;
          mt = c.airT;
        }
        nye += Object.keys(s.rider.grabCache).length - n;
        const G = s.rider.grab[0] ?? s.rider.grab[1];
        if (G) fat = G.name;
        if (fat && c.grounded) break;
      }
      return { fat, max, nye, mt };
    };
    const L = [
        ['handL', 0, 0],
        ['handR', 0, 0.9],
        ['handL', 0.9, 0],
        ['handR', -0.8, 0.6],
        ['handL', 0, -0.9],
        ['handR', 0.9, 0],
      ],
      O = [];
    for (const q of L) {
      const K = [],
        U = [];
      for (let i = 0; i < 3; i++) {
        s.rider.grabCache = gemt;
        K.push(hop(...q));
        await rt(20);
        s.rider.grabCache = {};
        U.push(hop(...q));
        await rt(20);
      }
      s.rider.grabCache = gemt;
      const m = (A) => A.sort((a, b) => a.max - b.max)[1];
      O.push({ navn: K[0].fat, klar: m(K), uden: m(U), nye: Math.max(...K.map((k) => k.nye)) });
    }
    return { klar, O, n: Object.keys(gemt).length };
  }, gear);
  const m = Math.max(...r.O.map((o) => o.klar.max)),
    u = Math.max(...r.O.map((o) => o.uden.max)),
    ok = r.O.every((o) => o.navn) && r.O.every((o) => o.nye === 0) && m < 12;
  if (!ok) bad++;
  console.log(
    `${ok ? 'OK  ' : 'FEJL'} ${gear.padEnd(5)} ${r.n} stillinger klar på ${f(r.klar / 1000)} s | længste fysikbillede i luften ${f(m)} ms mod ${f(u)} ms uden baggrundstråden | ${r.O.map((o) => `${o.navn ?? 'INTET'} ${f(o.klar.max)}/${f(o.uden.max)}${o.nye ? ` (${o.nye} nye!)` : ''}`).join(', ')}`,
  );
}
console.log(log.length ? log.slice(0, 3).join(' / ') : 'ingen fejl');
await close();
process.exitCode = bad || log.length ? 1 : 0;
