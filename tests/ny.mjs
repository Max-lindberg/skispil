// Den første minut for en ny spiller: åbn filen, start, og rør ingenting. node tests/ny.mjs [mappe]
import { mkdirSync } from 'node:fs';
import { open } from './web.mjs';
const dir = process.argv[2] ?? (process.env.TMPDIR ?? '/tmp') + '/ski/ny';
mkdirSync(dir, { recursive: true });
const { page, log, close } = await open({
  w: 1440,
  h: 860,
  synk: true,
  bane: 'egen',
  url: new URL('../dist/index.html', import.meta.url).href,
});
const s = async (n) => {
  await page.screenshot({ path: `${dir}/${n}.png` });
  console.log(
    n,
    await page.evaluate(() => {
      const g = window.game,
        c = g.sim.ctrl;
      return `[trin ${window.store.data.coach} throwT ${c.throwT.toFixed(2)} airT ${c.airT.toFixed(2)} spin ${((g.sim.tricks.air?.spin ?? 0) * 57.3).toFixed(0)}] s ${(-g.sim.rider.com.z).toFixed(0)} fart ${(c.speed * 3.6).toFixed(0)} km/t ${c.phase}, menu ${window.ui.menu ? 'åben' : 'lukket'}, træner: ${document.querySelector('.coach')?.hidden ? '-' : document.querySelector('.coach')?.textContent.trim()}`;
    }),
  );
};
console.log(
  await page.evaluate(
    () =>
      `sikker kontekst ${isSecureContext}, getGamepads ${typeof navigator.getGamepads}, VideoEncoder ${typeof VideoEncoder}, gemt bane ${JSON.parse(localStorage.getItem('tordenparken-1') ?? '{}').map ? 'ja' : 'nej'}`,
  ),
);
await page.waitForTimeout(700);
await s('0-menu');
const b = page.locator('.menu button.hot').first();
console.log('knap:', await b.textContent().catch(() => 'ingen'));
await b.click();
for (const [n, t] of [
  ['1', 1200],
  ['2', 2500],
  ['3', 2500],
  ['4', 2500],
  ['5', 3000],
  ['6', 4000],
]) {
  await page.waitForTimeout(t);
  await s(n);
}
// og nu som træneren siger, kun med tastaturet. Tasterne trykkes i spillets egen takt, så timingen er præcis.
await page.evaluate(() => {
  const g = window.game,
    ned = new Set(),
    tast = (k, til) => {
      if (til === ned.has(k)) return;
      til ? ned.add(k) : ned.delete(k);
      dispatchEvent(new KeyboardEvent(til ? 'keydown' : 'keyup', { code: k, bubbles: true }));
    };
  window.log2 = [];
  let sidst = window.store.data.coach,
    hop = 0,
    luft = false;
  g.hooks.push(() => {
    const c = g.sim.ctrl,
      l = c.lip?.k.kind === 'kicker' ? c.lip.t : 9,
      n = window.store.data.coach;
    if (n !== sidst) {
      window.log2.push(
        `trin ${sidst} klaret ved s ${(-g.sim.rider.com.z).toFixed(0)}, nu: ${n > 4 ? 'færdig' : document.querySelector('.coach').textContent}`,
      );
      sidst = n;
    }
    if (luft && c.grounded) hop++;
    luft = !c.grounded && c.airT > 0.6;
    if (c.crashed && c.crashT > 1) tast('KeyR', true);
    else tast('KeyR', false);
    if (n <= 1) {
      tast('ArrowLeft', c.grounded && l < 1 && l > 0.3);
      tast('ArrowRight', (c.grounded && l <= 0.3) || (!c.grounded && c.airT < 0.5));
    } else {
      tast('ArrowLeft', false);
      tast('ArrowRight', false);
    }
    if (n === 2) {
      tast('Space', c.grounded && l < 0.8 && l > 0.12);
      tast('KeyE', !c.grounded && c.airT > 0.15 && c.airT < 1.2);
    } else {
      tast('Space', false);
      tast('KeyE', false);
    }
    tast('KeyD', n === 3 && c.grounded && c.landT > 0.5);
    // Træneren siger: vælg et rail-sted. Nummeret findes efter navnet, for stederne skifter plads, når parken ændres
    const nr = window.ui.kort.paaLinjen().findIndex((q) => /Rails/.test(q.navn)) + 1;
    tast(`Digit${nr}`, n === 4 && !c.onRail && !window.tilRail && (window.tilRail = true));
  });
});
await page.keyboard.press('KeyR');
for (let i = 7; i < 22; i++) {
  await page.waitForTimeout(1500);
  await s(String(i));
  if (await page.evaluate(() => window.store.data.coach > 4)) break;
}
await page.waitForTimeout(700);
await s('slut');
console.log((await page.evaluate(() => window.log2)).join('\n'));
const færdig = await page.evaluate(() => window.store.data.coach > 4);
console.log(log.length ? log.slice(0, 4).join('\n') : 'ingen fejl i konsollen');
console.log(
  færdig && !log.length ? 'OK: en ny spiller kommer gennem alle trænerens trin' : 'FEJL: træneren blev ikke færdig',
);
await close();
process.exitCode = færdig && !log.length ? 0 : 1;
