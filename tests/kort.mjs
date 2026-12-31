// Kortet over parken i det rigtige spil: tastatur, PS4-controller, mus og telefon, og at man starter dér, hvor man peger.
// npm run build && node tests/kort.mjs [mappe til billeder]
import { mkdirSync } from 'node:fs';
import { open } from './web.mjs';
const dir = process.argv[2] ?? (process.env.TMPDIR ?? '/tmp') + '/ski/kort',
  url = new URL('../dist/index.html', import.meta.url).href;
mkdirSync(dir, { recursive: true });
let fejl = 0;
const say = (navn, ok, t = '') => {
    if (!ok) fejl++;
    console.log(`${ok ? 'OK  ' : 'FEJL'} ${navn.padEnd(52)} ${t}`);
  },
  /** Hvad er valgt, hvor er rytteren, og er kortet åbent? */
  STATUS = () => {
    const g = window.game,
      K = window.ui.kort;
    return {
      aaben: K.aaben,
      mode: g.mode,
      navn: K.aaben ? K.steder[K.valgt].navn : g.sim.spawn.navn,
      sted: K.aaben ? K.steder[K.valgt] : null,
      x: g.com.x,
      s: -g.com.z,
      v: g.sim.ctrl.speed,
      hud: !document.querySelector('.hud').classList.contains('off'),
      input: g.input.enabled,
    };
  },
  PAD = () => {
    const N = [
      'cross',
      'circle',
      'square',
      'triangle',
      'l1',
      'r1',
      'l2',
      'r2',
      'share',
      'options',
      'l3',
      'r3',
      'up',
      'down',
      'left',
      'right',
      'ps',
      'touch',
    ];
    window.pads = [null, null, null, null];
    navigator.getGamepads = () => window.pads;
    window.taend = () => {
      const p = (window.pads[0] = {
          id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)',
          index: 0,
          connected: true,
          mapping: 'standard',
          axes: [0, 0, 0, 0],
          buttons: N.map(() => ({ value: 0, pressed: false })),
        }),
        e = new Event('gamepadconnected');
      e.gamepad = p;
      dispatchEvent(e);
    };
    const vent = (t) => new Promise((r) => setTimeout(r, t));
    window.tryk = async (n) => {
      const i = N.indexOf(n);
      for (const v of [1, 0]) {
        window.pads[0].buttons[i] = { value: v, pressed: v > 0.5 };
        await vent(110);
        for (let k = 0; k < 2; k++) await new Promise(requestAnimationFrame); // knapperne læses, når der tegnes, og det kan tage længere end 110 ms
      }
    };
    window.pind = async (x, y, t) => {
      window.pads[0].axes = [x, y, 0, 0];
      await vent(t);
      window.pads[0].axes = [0, 0, 0, 0];
      await vent(120);
    };
  };

{
  // ---- computeren: tastatur, controller og mus
  const { page, log, close } = await open({ w: 1440, h: 860, init: PAD, url, bane: 'egen', synk: true }),
    st = () => page.evaluate(STATUS),
    vent = (t) => page.waitForTimeout(t),
    tast = async (...K) => {
      for (const k of K) {
        await page.keyboard.press(k);
        await vent(60);
      }
    };
  page.setDefaultTimeout(120000);
  await vent(700);
  await page.locator('.menu button.hot').first().click();
  await vent(400);
  let a = await st();
  say('man starter på toppen af bjerget', a.navn === 'Top' && a.s < 25, `${a.navn}, s ${a.s.toFixed(0)}`);
  await tast('Tab');
  await vent(300);
  a = await st();
  const n = await page.locator('.naal').count(),
    vist = await page.evaluate(() => window.game.map.spawns.length);
  say('Tab åbner kortet med alle steder', a.aaben && n === vist && n > 25 && !a.hud, `${n} steder`);
  say('toppen er valgt fra start', a.navn === 'Top');
  await vent(1800);
  await page.screenshot({ path: `${dir}/top.png` });
  const foer = await st();
  await vent(500);
  a = await st();
  say('spillet står stille imens', Math.abs(a.s - foer.s) < 0.01);
  // vender kortet rigtigt? Det levende billede kan ikke være spejlet, så kortet skal have samme højre og venstre og samme op og ned som det
  const vej = await page.evaluate(() => {
    const g = window.game,
      K = window.ui.kort,
      T = g.sim.terrain,
      P = K.steder.map((s, i) => {
        const f = g.com.clone().set(s.x, T.base(s.x, s.s), -s.s).project(g.camera),
          n = K.naale[i].getBoundingClientRect();
        return { linje: s.linje, x: s.x, s: s.s, f, kx: n.left + n.width / 2, ky: n.top + n.height / 2 };
      }),
      r = { side: 0, sider: 0, op: 0, oppe: 0 };
    for (const p of P) {
      // samme afstand nede ad bakken, for dronen svajer
      for (const q of P)
        if (q.x > p.x + 20 && Math.abs(q.s - p.s) < 40) {
          r.sider++;
          if (q.f.x > p.f.x && q.kx > p.kx) r.side++;
        }
      for (const q of P)
        if (q.linje === p.linje && q.s > p.s + 60 && q.s < 700) {
          r.oppe++;
          if (q.f.y > p.f.y && q.ky < p.ky) r.op++;
        }
    }
    return r;
  });
  say(
    'kortet vender som det levende billede',
    vej.side === vej.sider && vej.op === vej.oppe && vej.sider > 20 && vej.oppe > 20,
    `højre/venstre ${vej.side}/${vej.sider}, op/ned ${vej.op}/${vej.oppe}`,
  );
  await tast('ArrowUp', 'ArrowUp', 'ArrowUp');
  a = await st();
  say('pil op følger Pro Line ned ad bakken', a.sted.linje === 2 && a.sted.s > 200, a.navn);
  await tast('ArrowRight');
  const m = await st();
  await tast('ArrowRight');
  const e = await st();
  await tast('ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft');
  a = await st();
  say(
    'pil til siden skifter linje',
    m.sted.linje === 3 && e.sted.linje === 4 && a.sted.linje === 0,
    `${m.navn}, ${e.navn}, ${a.navn}`,
  );
  await tast(...Array(12).fill('ArrowUp'));
  a = await st();
  say('til Jib Park fra enhver linje', a.sted.linje === 5, a.navn);
  await tast(...Array(40).fill('ArrowDown'));
  a = await st();
  say('og helt tilbage til toppen igen', a.navn === 'Top');
  // hvert sted skal kunne nås med piletasterne alene
  const naaet = await page.evaluate(() => {
    const K = window.ui.kort,
      set = new Set([0]),
      koe = [0];
    while (koe.length) {
      const i = koe.pop();
      for (const r of ['up', 'down', 'left', 'right']) {
        K.valgt = i;
        K.gaa(r);
        if (!set.has(K.valgt)) {
          set.add(K.valgt);
          koe.push(K.valgt);
        }
      }
    }
    const mangler = K.steder.filter((_, i) => !set.has(i)).map((s) => s.navn);
    K.gaa('up');
    return mangler;
  });
  say('piletasterne kan nå alle steder', !naaet.length, naaet.join(', '));
  await tast('Escape');
  await vent(150);
  a = await st();
  say(
    'Esc lukker, og han står, hvor han var',
    !a.aaben && a.mode === 'play' && a.hud && a.input && Math.abs(a.s - foer.s) < 6,
    `s ${foer.s.toFixed(0)} og ${a.s.toFixed(0)}`,
  );

  // musen: ét klik vælger, og knappen starter
  await tast('Tab');
  await vent(200);
  const maal = await page.evaluate(() => window.ui.kort.steder.findIndex((s) => s.navn === 'Halfpipe'));
  await page.locator('.naal').nth(maal).click();
  await vent(1500);
  a = await st();
  const info = await page.locator('.kortinfo').innerText();
  say('et klik vælger stedet', a.aaben && a.navn === 'Halfpipe' && /104 m/.test(info), info.replace(/\n+/g, ' / '));
  await page.screenshot({ path: `${dir}/halfpipe.png` });
  await page.locator('.kortinfo button').click();
  await vent(250);
  a = await st();
  const hp = await page.evaluate(() => window.game.map.spawns.find((s) => s.navn === 'Halfpipe'));
  say(
    'Drop in starter dér med linjens fart',
    !a.aaben && a.mode === 'play' && a.s > hp.s && a.s < hp.s + 14 && a.v > hp.v - 3,
    `s ${a.s.toFixed(0)}, ${(a.v * 3.6).toFixed(0)} km/t`,
  );
  await tast('KeyR');
  await vent(120);
  a = await st();
  say('R starter samme sted igen', a.navn === 'Halfpipe' && a.s < hp.s + 10);

  // controlleren
  await page.evaluate(() => window.taend());
  await vent(400);
  const tryk = (k) => page.evaluate((k) => window.tryk(k), k);
  await page.evaluate(() => window.ui.menu && window.ui.close());
  await tryk('touch');
  a = await st();
  say('touchpad åbner kortet', a.aaben && a.navn === 'Halfpipe');
  await tryk('down');
  a = await st();
  say('krydset flytter valget', a.navn === 'Lower Pro Rails', a.navn);
  await page.evaluate(() => window.pind(0, -1, 60));
  a = await st();
  say('pinden frem går ned ad bakken', a.navn === 'Halfpipe', a.navn);
  await page.evaluate(() => window.pind(0, 1, 60));
  await page.evaluate(() => window.pind(1, 0, 60));
  a = await st();
  say('venstre pind flytter det også', a.sted.linje === 2, a.navn);
  await tryk('cross');
  await vent(150);
  a = await st();
  const lp = await page.evaluate(() => window.game.sim.spawn);
  say('kryds starter dér', !a.aaben && lp.linje === 2 && Math.abs(a.s - lp.s) < 16, lp.navn);
  await tryk('right');
  const r1 = await page.evaluate(() => window.game.sim.spawn);
  say('krydset til højre er næste sted på linjen', r1.linje === 2 && r1.s > lp.s, `${lp.navn} og så ${r1.navn}`);
  await tryk('touch');
  await tryk('circle');
  a = await st();
  say('cirkel lukker kortet', !a.aaben && a.mode === 'play');
  await tryk('options');
  await page.evaluate(() =>
    [...document.querySelectorAll('.menu button')].find((b) => /Open the map/.test(b.textContent)).click(),
  );
  a = await st();
  say('menuen har også kortet', a.aaben && !(await page.locator('.menu').count()));
  await tryk('circle');

  // en bane uden linjer
  for (const navn of ['Crab Park Mini', 'Crab Park Classic']) {
    await page.evaluate(async (navn) => {
      window.ui.open('bane');
      [...document.querySelectorAll('.menu .list > div')]
        .find((d) => d.firstChild.textContent === navn)
        .querySelector('button')
        .click();
    }, navn);
    await vent(400);
    await page.evaluate(() => window.ui.menu && window.ui.close());
    await tryk('touch');
    await vent(700);
    const antal = await page.locator('.naal').count(),
      b = await st();
    // er bakken også tegnet? Uden linjeknapper har kortet før haft højden 0
    const tegnet = await page.evaluate(() => {
      const c = document.querySelector('.pistekort canvas'),
        r = c.getBoundingClientRect(),
        d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 400) if (d[i] > 200) n++;
      return { h: r.height, fyldt: n / (d.length / 400) };
    });
    say(
      `kortet virker på ${navn}`,
      b.aaben &&
        antal === (await page.evaluate(() => window.game.map.spawns.length)) &&
        tegnet.h > 400 &&
        tegnet.fyldt > 0.98,
      `${antal} steder, kortet er ${tegnet.h.toFixed(0)} højt`,
    );
    await page.screenshot({ path: `${dir}/${navn.replace(/ /g, '')}.png` });
    await tryk('up');
    await tryk('cross');
    a = await st();
    say('  og man kan starte derfra', !a.aaben && a.navn !== 'Top', a.navn);
  }
  say('konsollen er tom', !log.length, log.slice(0, 3).join(' | ').slice(0, 300));
  await close();
}
{
  // ---- telefonen: kan alt være der, og kan en finger ramme det?
  const { page, log, close } = await open({
    w: 844,
    h: 390,
    dpr: 2,
    url,
    bane: 'egen',
    synk: true,
    ctx: { isMobile: true, hasTouch: true },
  });
  page.setDefaultTimeout(120000);
  for (const [w, h] of [
    [844, 390],
    [667, 292],
    [640, 304],
    [1133, 744],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      window.ui.open('kør');
      [...document.querySelectorAll('.menu button')].find((b) => /Open the map/.test(b.textContent)).click();
    });
    await page.waitForTimeout(900);
    const r = await page.evaluate(() => {
      const B = (e) => e.getBoundingClientRect(),
        ude = [];
      for (const e of document.querySelectorAll(
        '.kortside header button, .linjer button, .pistekort, .kortinfo, .kortinfo button, .naal i',
      )) {
        const q = B(e);
        if (q.left < -1 || q.top < -1 || q.right > innerWidth + 1 || q.bottom > innerHeight + 1)
          ude.push(e.className || e.textContent);
      }
      const k = B(document.querySelector('.kortinfo button')),
        l = [...document.querySelectorAll('.linjer button')].map((e) => B(e).height),
        i = B(document.querySelector('.kortinfo')),
        s = B(document.querySelector('.kortside'));
      return {
        ude,
        knap: k.height,
        linje: Math.min(...l),
        oven: i.left < s.right - 1,
        kort: B(document.querySelector('.pistekort')).height,
      };
    });
    say(
      `${w} × ${h}: alt er på skærmen`,
      !r.ude.length && !r.oven && r.kort > h * 0.45,
      [...new Set(r.ude)].slice(0, 4).join(', ') || `kortet er ${r.kort.toFixed(0)} højt`,
    );
    say(
      '  en finger kan ramme knapperne',
      r.knap >= 36 && r.linje >= 30,
      `Drop in ${r.knap.toFixed(0)}, linjer ${r.linje.toFixed(0)}`,
    );
    await page.screenshot({ path: `${dir}/telefon${w}.png` });
    await page.tap('.linjer button:nth-child(2)');
    await page.waitForTimeout(250);
    await page.tap('.kortinfo button');
    await page.waitForTimeout(350);
    const q = await page.evaluate(STATUS);
    say('  et tryk på linjen og på Drop in starter', !q.aaben && q.mode === 'play' && q.navn === 'Top Rails', q.navn);
  }
  say('konsollen er tom på telefonen', !log.length, log.slice(0, 3).join(' | ').slice(0, 300));
  await close();
}
console.log(fejl ? `${fejl} fejl` : 'kortet er i orden');
process.exitCode = fejl ? 1 : 0;
