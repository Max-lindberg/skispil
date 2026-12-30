// Den korte prøve, før noget lægges på nettet: starter den byggede fil i Chrome, og kan man køre fra hvert startsted uden fejl?
// npm run build && npm run smoke [-- billede.png]
// Virker også uden grafikkort (på GitHub), så den måler ikke billeder i sekundet. Det gør park.mjs og spil.mjs.
import { open } from './web.mjs';

const t0 = Date.now(),
  tid = () => `${((Date.now() - t0) / 1000).toFixed(0)} s`,
  // ?kold springer det usynlige løb under indlæsningen over. Det gør kun de første billeder hurtigere, og uden grafikkort tager det flere minutter
  { page, log, close } = await open({
    w: 960,
    h: 540,
    url: new URL('../dist/index.html?kold', import.meta.url).href,
    bane: 'egen',
  });
page.setDefaultTimeout(240000);
let fejl = 0;
const say = (ok, navn, txt = '') => {
  if (!ok) fejl++;
  console.log(`${ok ? 'OK  ' : 'FEJL'} ${navn.padEnd(24)} ${txt}`);
};

const klar = await page.evaluate(() => !!window.ready);
say(klar, 'spillet starter', `efter ${tid()}`);
if (klar) {
  // Ingen har rørt noget, så intet må være trykket ned. Tager indlæsningen lang tid, kunne tastaturet før starte med et kæmpe udslag
  const ud = await page.evaluate(() => {
    const i = window.game.input.read(0);
    return Math.max(...Object.values(i).map(Math.abs));
  });
  say(ud === 0, 'styringen er i ro', ud ? `udslag ${ud.toFixed(1)}, og fuld pind er 1` : '');
  const steder = await page.evaluate(() => {
    window.testing = window.manual = true;
    window.store.data.coach = 9; // uden træneren
    if (window.ui.menu) window.ui.close();
    return window.game.map.spawns.map((s) => s.navn);
  });
  // Uden grafikkort tager ét billede op mod et minut, så dér tegnes kun hvert ottende sted og det sidste. Fysikken køres fra dem alle
  const hver = process.env.CI ? 8 : 1;
  for (const [i, navn] of steder.entries()) {
    const r = await page.evaluate(
      ({ navn, billede }) => {
        const g = window.game,
          post = g.post,
          tegn = post.render;
        g.respawn(g.map.spawns.find((s) => s.navn === navn));
        const fra = -g.sim.rider.com.z,
          m = () => -g.sim.rider.com.z - fra;
        let n = 0;
        post.render = () => {}; // fysikken regnes hele vejen, men kun det sidste billede tegnes
        try {
          // fra Top begynder han i stilstand, så dér tager de første 40 meter længere tid
          while (n < 900 && m() < 40 && !g.sim.ctrl.crashed) (window.step(1 / 60), n++);
        } finally {
          post.render = tegn;
        }
        if (billede) window.step(1 / 60);
        return { m: m(), sek: n / 60, styrt: g.sim.ctrl.crashed };
      },
      { navn, billede: i % hver === 0 || i === steder.length - 1 },
    );
    say(
      !r.styrt && r.m >= 40,
      `kør fra ${navn}`,
      `${r.styrt ? 'styrt efter ' : ''}${r.m.toFixed(0)} m på ${r.sek.toFixed(1)} s`,
    );
  }
  if (process.argv[2]) await page.screenshot({ path: process.argv[2] });
}
// uden grafikkort advarer Chrome om, at det går langsomt. Kun rigtige fejl tæller
const slemt = [...new Set(log.filter((l) => !l.startsWith('warning')))];
say(!slemt.length, 'ingen fejl i konsollen', slemt.slice(0, 5).join('\n     '));
await close();
console.log(fejl ? `${fejl} fejlede på ${tid()}` : `alt i orden på ${tid()}`);
process.exitCode = fejl ? 1 : 0;
