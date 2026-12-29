// Kan alt i tøjmenuen nås og ændres med controlleren? Går fra knap til knap med krydset, præcis som ui.pad gør det, og trykker på alting.
// node tests/toejmenu.mjs billeder/menu.png
import { open } from './web.mjs';
const ud = process.argv[2],
  { page, log, close } = await open({ w: 1440, h: 900 });
await page.evaluate(() => {
  window.manual = true;
  window.testing = true;
  for (let i = 0; i < 60; i++) window.step(1 / 60);
  window.game.input.last = 'pad';
  window.ui.open('tøj');
});
const R = await page
  .evaluate(async () => {
    const ui = window.ui,
      g = window.game,
      vent = (ms) => new Promise((r) => setTimeout(r, ms)),
      navn = (e) => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 40);
    const alle = () =>
      [...ui.sec.querySelectorAll('button,input,select')].filter((e) => e.offsetParent && e.type !== 'color');
    // hvilke knapper kan nås fra den første?
    const naa = () => {
      const A = alle(),
        set = new Set([A[0]]),
        k = [A[0]];
      while (k.length) {
        const e = k.pop();
        for (const r of ['up', 'down', 'left', 'right']) {
          if ((e.trin || e.type === 'range') && (r === 'left' || r === 'right')) continue;
          e.focus({ preventScroll: true });
          ui.pad(r);
          const n = document.activeElement;
          if (!set.has(n) && A.includes(n)) {
            set.add(n);
            k.push(n);
          }
        }
      }
      return { alle: A.length, naaet: set.size, mangler: A.filter((e) => !set.has(e)).map(navn) };
    };
    const ud = { standard: naa() };
    // hver vælger hele vejen rundt med krydset: skal komme tilbage til det samme og have vist alle værdier undervejs
    const trin = [];
    for (const e of alle().filter((e) => e.trin)) {
      const start = e.querySelector('b').textContent,
        set = new Set([start]);
      let n = 0;
      do {
        e.focus();
        ui.pad('right');
        n++;
        set.add(e.querySelector('b').textContent);
      } while (e.querySelector('b').textContent !== start && n < 30);
      ui.pad('left');
      const til = e.querySelector('b').textContent;
      ui.pad('right');
      trin.push({
        navn: navn(e),
        valg: set.size,
        omgang: n,
        retur: e.querySelector('b').textContent === start && (n === 1 || til !== start),
      });
      await vent(5);
    }
    ud.trin = trin;
    await vent(200);
    // en farve: ✕ åbner paletten, krydset vælger, ✕ sætter
    const f = alle().find((e) => e.classList.contains('farve'));
    f.focus();
    ui.pad('cross');
    const iPalet = document.activeElement.parentElement?.className === 'palet';
    ui.pad('right');
    ui.pad('cross');
    ud.farve = {
      aaben: iPalet,
      sat: g.look.jacket.c1,
      forventet: document.activeElement.getAttribute('aria-label')?.slice(6),
      palet: naa(),
    };
    // hvert færdigt sæt og hver kombination af snit giver sin egen menu, og alt skal stadig kunne nås
    ud.saet = [];
    const kort = () => alle().filter((e) => e.classList.contains('fit'));
    for (let i = 0; i < kort().length; i++) {
      const b = kort()[i];
      b.focus();
      ui.pad('cross');
      await vent(90);
      const n = naa();
      ud.saet.push([g.look.navn, b.classList.contains('sel') && document.activeElement !== null, n.alle, n.naaet]);
    }
    // overrask mig 40 gange: ingen fejl, og figuren kan bygges
    const o = alle().find((e) => e.textContent === 'Surprise me');
    for (let i = 0; i < 40; i++) {
      o.click();
      if (i % 8 === 0) await vent(100);
    }
    await vent(150);
    ud.tilfaeldigt = g.look.navn;
    // gem, vælg og slet et eget outfit uden tastatur
    const foer = Object.keys(window.store.data.outfits).length;
    alle()
      .find((e) => e.textContent === 'Save as outfit')
      .focus();
    ui.pad('cross');
    const efter = Object.keys(window.store.data.outfits).length,
      s = () => alle().find((e) => /delete/i.test(e.textContent));
    s()?.click();
    s()?.click();
    ud.egne = [foer, efter, Object.keys(window.store.data.outfits).length];
    kort()[0].click();
    await vent(200);
    ui.sec.scrollTop = 0;
    return ud;
  })
  .catch((e) => ({ fejl: e.message }));
const skud = async (top, n) => {
  await page.evaluate((t) => {
    window.ui.sec.scrollTop = t;
    for (let i = 0; i < 25; i++) window.step(1 / 60);
  }, top);
  await page.waitForTimeout(300);
  if (ud) await page.screenshot({ path: ud.replace('.png', `_${n}.png`) });
};
if (!R.fejl) {
  const H = await page.evaluate(() =>
    [...window.ui.sec.querySelectorAll('h3')].map((e) => [e.textContent, e.offsetTop]),
  );
  await skud(0, 'top');
  for (const [t, y] of H) if (['Top', 'Goggles'].includes(t)) await skud(y - 20, t.toLowerCase());
  await page.evaluate(() => {
    const f = [...window.ui.sec.querySelectorAll('.farve')].find((e) => e.offsetParent);
    f.click();
  });
  await skud(H.find((h) => h[0] === 'Top')[1] + 60, 'palet');
}
let ok = 0,
  n = 0;
const tjek = (navn, god, t) => {
  n++;
  if (god) ok++;
  console.log(`${god ? 'ok  ' : 'FEJL'} ${navn}: ${t}`);
};
if (R.fejl) tjek('menuen', false, R.fejl);
else {
  tjek(
    'alt kan nås med krydset',
    R.standard.alle === R.standard.naaet,
    `${R.standard.naaet} af ${R.standard.alle} ${R.standard.mangler.join(', ')}`,
  );
  tjek(
    'vælgere går hele vejen rundt',
    R.trin.every((t) => t.valg === t.omgang && t.retur),
    R.trin.map((t) => `${t.navn} ${t.valg}`).join(', '),
  );
  tjek(
    'farve med palet',
    R.farve.aaben && R.farve.sat === R.farve.forventet && R.farve.palet.alle === R.farve.palet.naaet,
    `${R.farve.sat}, ${R.farve.palet.naaet} af ${R.farve.palet.alle} knapper ${R.farve.palet.mangler.join(', ')}`,
  );
  tjek(
    'hvert sæt kan vælges, og hele dets menu kan nås',
    R.saet.length >= 20 && R.saet.every((s) => s[1] && s[2] === s[3]),
    R.saet.map((s) => `${s[0]} ${s[3]}/${s[2]}${s[1] ? '' : ' IKKE VALGT'}`).join(', '),
  );
  tjek('overrask mig 40 gange', R.tilfaeldigt === 'Random', R.tilfaeldigt);
  tjek('gem og slet eget outfit', R.egne[1] === R.egne[0] + 1 && R.egne[2] === R.egne[0], R.egne.join(' → '));
}
const L = [...new Set(log)];
tjek('ingen fejl i konsollen', !L.length, L.slice(0, 4).join('\n') || 'ren');
console.log(`tøjmenu: ${ok}/${n}`);
await close();
process.exitCode = ok === n ? 0 : 1;
