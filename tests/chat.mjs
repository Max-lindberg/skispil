// Chatten uden net (falsknet.js): skrive, læse, styre imens, slå fra, og hvad en fremmed kan finde på at sende. Computer og telefon.
// node tests/chat.mjs [mappe til billeder]
import { open } from './web.mjs';

const mappe = process.argv[2];
let fejl = 0;
const say = (ok, navn, txt = '') => {
  if (!ok) fejl++;
  console.log(`${ok ? 'OK  ' : 'FEJL'} ${navn.padEnd(46)} ${txt}`);
};
const klar = (page) =>
  page.evaluate(async () => {
    window.testing = true;
    window.store.data.coach = 9;
    window.ui.close();
    const { falskNet } = await import('/tests/falsknet.js');
    await falskNet({ sek: 1 });
    window.N.ind('steez', { x: 4 });
    window.N.ind('dyne', { x: -4 });
    window.skriv = (id, p, t) => window.N.ved.besked(id, { t, p, k: p });
    window.navne = () => [...document.querySelectorAll('.chat p b')].map((b) => b.textContent).join(' ');
    window.linjer = () => [...document.querySelectorAll('.chat p')].map((p) => p.querySelector('span')?.textContent ?? p.textContent); // prettier-ignore
  });
const til = (page, g, x, timeout = 20000) =>
  page.waitForFunction(g, x, { timeout, polling: 50 }).then(
    () => true,
    () => false,
  );

for (const telefon of [false, true]) {
  console.log(telefon ? '--- telefon' : '--- computer');
  const { page, log, close } = await open(
      telefon
        ? { w: 874, h: 402, dpr: 2, bane: 'egen', synk: true, ctx: { isMobile: true, hasTouch: true } }
        : { w: 1280, h: 800, bane: 'egen', synk: true },
    ),
    ev = (f, x) => page.evaluate(f, x),
    billede = (n) => mappe && page.screenshot({ path: `${mappe}/${telefon ? 'telefon' : 'computer'}-${n}.png` }),
    aabn = () => (telefon ? page.tap('[data-k=chat]') : page.keyboard.press('Enter'));
  page.setDefaultTimeout(60000);
  try {
    await klar(page);
    say(await til(page, () => window.ui.chat.antal === 3), 'på nettet med to andre');
    if (telefon) await til(page, () => !document.querySelector('.lag').hidden);

    // ---- læse
    await ev(() => {
      window.skriv('p1', 1, 'Who wants to hit Pro Line?');
      window.skriv('p2', 2, '<img src=x onerror="window.hul=1"> <b>hi</b>');
    });
    await page.waitForTimeout(400);
    say(
      await ev(() => window.linjer().length === 2 && !document.querySelector('.chat img') && !window.hul),
      'HTML fra en fremmed er bare tekst',
    );
    await billede('laes');

    // ---- skrive: Tasterne må ikke styre spillet
    await aabn();
    say(
      await til(page, () => window.ui.chat.aaben && document.activeElement === window.ui.chat.felt),
      'feltet er åbent',
    );
    say(await til(page, () => window.game.sim.input.brake === 1), 'rytteren bremser imens');
    const kamera = await ev(() => window.game.cam.view);
    await page.keyboard.type('crab gnar wasd ');
    await page.waitForTimeout(200);
    await billede('skriv');
    say(
      await ev(
        (k) =>
          window.game.cam.view === k &&
          window.game.gear === 'ski' &&
          window.game.mode === 'play' &&
          !window.game.sim.input.lean &&
          !window.game.sim.input.handR,
        kamera,
      ),
      'bogstaverne styrer ikke spillet',
    );
    await page.keyboard.press('Enter');
    say(
      await ev(
        () =>
          window.N.beskeder.length === 1 &&
          window.N.beskeder[0].t === 'crab gnar wasd' &&
          window.N.beskeder[0].p === 3 &&
          !window.ui.chat.aaben,
      ),
      'beskeden er sendt, og feltet er lukket',
      await ev(() => JSON.stringify(window.N.beskeder)),
    );
    say(
      await ev(() => window.navne() === 'Player 1: Player 2: Player 3:'),
      'der står Player og nummeret foran',
      await ev(() => window.navne()),
    );
    // to har taget det samme nummer: den første beholder det, og linjerne følger med
    await ev(() => window.N.ved.besked('p2', { p: 3, k: 5 }));
    say(await ev(() => window.navne() === 'Player 1: Player 3: Player 2:'), 'han var først, så jeg skifter', await ev(() => window.navne())); // prettier-ignore
    await ev(() => window.N.ved.besked('p2', { p: 2, k: 9e15 }));
    say(
      await ev(() => window.game.andre.p === 2 && window.N.numre.at(-1).p === 2),
      'jeg var først, så jeg beholder det',
    );
    await ev(() => window.N.ved.besked('p2', { p: 3, k: 9e15 }));
    say(await til(page, () => window.game.sim.input.brake === 0), 'og han kører videre');
    if (telefon) say(await til(page, () => !document.querySelector('.lag').hidden), 'tomlerne er tilbage');

    // ---- kladden bliver stående, når man lukker
    await aabn();
    await page.keyboard.type('later');
    if (telefon) await page.touchscreen.tap(437, 380);
    else await page.keyboard.press('Escape');
    say(
      await ev(() => !window.ui.chat.aaben && !window.ui.menu),
      telefon ? 'et tryk udenfor lukker' : 'Esc lukker kun chatten',
    );
    await aabn();
    say(await ev(() => window.ui.chat.felt.value === 'later'), 'kladden er der stadig');

    // ---- slå én fra
    await page.locator('.chat p', { hasText: '<b>hi' }).locator('button').click();
    await ev(() => window.skriv('p2', 3, 'hello?'));
    say(
      await ev(() => !window.linjer().some((t) => /hi<|hello/.test(t)) && window.ui.chat.aaben),
      'Mute fjerner ham, og feltet er stadig åbent',
      (await ev(() => window.linjer())).join(' | '),
    );
    await ev(() => window.ui.chat.luk());

    // ---- en, der skriver alt for meget
    const f = await ev(() => {
      const foer = window.linjer().length;
      for (let i = 0; i < 2000; i++) window.skriv('p1', 1, `spam ${i} ${'W'.repeat(140)}`);
      for (const d of [null, 5, 'x', [], {}, { t: {} }, { t: ' ' }]) window.N.ved.besked('p1', d);
      window.N.ved.besked('ukendt', { t: 'ghost' });
      return window.linjer().length - foer;
    });
    say(f <= 5, '2.000 beskeder på én gang', `${f} vist`);
    const r = await ev(() => {
      const q = document.querySelector('.chat').getBoundingClientRect();
      return [q.left, q.top, q.right, q.bottom].map(Math.round);
    });
    say(r[0] >= 0 && r[1] >= 0 && r[2] <= (telefon ? 874 : 1280) && r[3] <= (telefon ? 402 : 800), 'lange ord bliver på skærmen', String(r)); // prettier-ignore
    await billede('spam');
    const sendt = await ev(() => {
      const n = window.N.beskeder.length;
      for (let i = 0; i < 20; i++) window.game.andre.sig(`x${i}`);
      return window.N.beskeder.length - n;
    });
    say(sendt >= 4 && sendt <= 5, 'den samme grænse gælder mig selv', `${sendt} af 20 sendt`);

    // ---- menuen lukker chatten, og chatten kan slås fra
    await aabn();
    await ev(() => window.ui.open('lyd'));
    say(await til(page, () => !window.ui.chat.aaben), 'menuen lukker chatten');
    await page.locator('.menu button', { hasText: 'Chat: on' }).scrollIntoViewIfNeeded();
    await billede('menu');
    await page.locator('.menu button', { hasText: 'Chat: on' }).click();
    await ev(() => (window.ui.close(), window.skriv('p1', 1, 'still there?')));
    if (!telefon) await page.keyboard.press('Enter');
    say(
      await ev(() => !window.linjer().length && !window.ui.chat.aaben && window.ui.touch.chatKn.hidden),
      'slået fra: intet ses, og intet åbner',
    );
    await page.waitForTimeout(500);
    say(
      await ev(() => {
        const d = JSON.parse(localStorage.getItem('tordenparken-1'));
        return d.snak === false;
      }),
      'valget er gemt',
    );
  } catch (e) {
    fejl++;
    console.log('FEJL', (e.stack ?? e).slice(0, 1500));
  }
  say(!log.length, 'ingen fejl i konsollen', [...new Set(log)].slice(0, 5).join('\n     '));
  await close();
}
console.log(fejl ? `${fejl} fejlede` : 'alt i orden');
process.exitCode = fejl ? 1 : 0;
