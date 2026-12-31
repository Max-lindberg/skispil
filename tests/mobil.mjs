// Spillet på en telefon: er der plads til tomlerne på alle skærme, og virker fingre, fuld skærm, vending og controller?
// node tests/mobil.mjs [mappe til billeder]     Bruger den byggede fil. Selve kastene med tommelfingeren prøves i tests/sim/tommel.mjs
import { mkdirSync } from 'node:fs';
import { open } from './web.mjs';
const dir = process.argv[2] ?? (process.env.TMPDIR ?? '/tmp') + '/ski/mobil',
  url = new URL('../dist/index.html', import.meta.url).href;
mkdirSync(dir, { recursive: true });
let fejl = 0;
const say = (navn, ok, t = '') => {
  if (!ok) fejl++;
  console.log(`${ok ? 'OK  ' : 'FEJL'} ${navn.padEnd(52)} ${t}`);
};
// [navn, bredde, højde, kant i siderne, kant i bunden]. Kanterne er dem, telefonen selv holder fri til kamera og streg
const SKAERME = [
  ['iPhone 17 fra hjemmeskærmen', 874, 402, 62, 20],
  ['iPhone 17 i Safari med to faner', 874, 292, 62, 20],
  ['iPhone 17 Pro Max', 956, 440, 62, 20],
  ['iPhone 13 mini', 812, 375, 50, 21],
  ['iPhone SE', 667, 375, 0, 0],
  ['iPhone SE i Safari', 667, 292, 0, 0],
  ['lille Android i Chrome', 640, 304, 0, 0],
  ['Android', 800, 360, 0, 0],
  ['Pixel', 915, 412, 40, 0],
  ['iPad mini', 1133, 744, 0, 20],
  ['iPad 13', 1376, 1032, 0, 20],
];
const FAELLES = () => {
  window.finger = (type, id, x, y, ur) => {
    const e = new PointerEvent(type, {
      pointerId: id,
      pointerType: 'touch',
      clientX: x,
      clientY: y,
      bubbles: true,
      cancelable: true,
    });
    if (ur) Object.defineProperty(e, 'timeStamp', { value: ur });
    (document.elementFromPoint(x, y) ?? document.body).dispatchEvent(e);
  };
  window.midt = (k) => {
    const r = document.querySelector(`[data-k=${k}]`).getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
};
const telefon = (init) =>
  open({ w: 874, h: 402, dpr: 2, url, bane: 'egen', synk: true, init, ctx: { isMobile: true, hasTouch: true } });

{
  // ---- en Android-telefon
  const { page, ctx, log, close } = await telefon(FAELLES),
    cdp = await ctx.newCDPSession(page),
    ev = (f, a) => page.evaluate(f, a),
    vent = (t) => page.waitForTimeout(t),
    til = (f, t = 20000) =>
      page.waitForFunction(f, null, { timeout: t }).then(
        () => true,
        () => false,
      );
  const rigtig = (type, P) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: P.map(([x, y, id]) => ({ x, y, id })) }); // gennem browserens egen vej for fingre
  const a = await ev(() => ({
    last: window.game.input.last,
    spor: window.game.tracks.tex?.image?.width,
    px: window.game.canvas.width * window.game.canvas.height,
    q: window.game.quality,
    vist: window.ui.touch.vist,
  }));
  say(
    'starter i menuen med styringen gemt',
    a.last === 'touch' && !a.vist && a.q === 'lav' && a.px <= 1.25e6,
    `${(a.px / 1e6).toFixed(2)} mio. punkter, spor ${a.spor}`,
  );
  await page.tap('.menu section .hot');
  say('et tryk på Ride starter spillet', await til(() => window.game.mode === 'play' && window.ui.touch.vist));
  say('og går i fuld skærm', await til(() => !!document.fullscreenElement, 6000));
  await ev(() => ((window.testing = true), (window.store.data.coach = 0), window.ui.antal(12)));

  // ---- plads: ingen knap over en anden, alt inden for kanterne, og alt stort nok til en finger
  for (const [navn, w, h, side, bund] of SKAERME) {
    await page.setViewportSize({ width: w, height: h });
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {
      insets: { top: 0, left: side, right: side, bottom: bund },
    });
    await ev(() => dispatchEvent(new Event('resize')));
    await vent(350);
    const r = await ev(() => {
      window.ui.big('720 Safety', 'Clean · 1.8 s of air');
      const R = (e) => {
          const b = e.getBoundingClientRect();
          return [b.x, b.y, b.right, b.bottom].map(Math.round);
        },
        T = window.ui.touch,
        d = T.v.r,
        ring = (p) => [p[0] - d, p[1] - d, p[0] + d, p[1] + d].map(Math.round),
        o = {};
      for (const e of document.querySelectorAll('.lag [data-k]')) o[e.dataset.k] = R(e);
      o.venstre = ring(T.plads.v);
      o.hoejre = ring(T.plads.h);
      for (const n of ['speed', 'coach']) {
        const e = document.querySelector('.' + n);
        if (e && getComputedStyle(e).display !== 'none' && e.offsetWidth) o[n] = R(e);
      }
      return {
        o,
        inner: [innerWidth, innerHeight],
        rul: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
      };
    });
    const N = Object.keys(r.o),
      galt = [];
    for (let i = 0; i < N.length; i++) {
      const p = r.o[N[i]],
        b = p[2] - p[0],
        q = p[3] - p[1];
      if (p[0] < side || p[1] < 0 || p[2] > w - side || p[3] > h - bund + 1) galt.push(`${N[i]} uden for ${p}`);
      if (!['speed', 'coach'].includes(N[i]) && Math.min(b, q) < 43) galt.push(`${N[i]} er kun ${Math.min(b, q)}`);
      for (let j = i + 1; j < N.length; j++) {
        const s = r.o[N[j]];
        if (Math.min(p[2], s[2]) - Math.max(p[0], s[0]) > 0 && Math.min(p[3], s[3]) - Math.max(p[1], s[1]) > 0)
          galt.push(`${N[i]} over ${N[j]}`);
      }
    }
    say(
      `plads: ${navn} ${w}x${h}`,
      !galt.length && r.rul[0] <= w && r.rul[1] <= h,
      galt.join(', ') || `ring ${r.o.venstre[2] - r.o.venstre[0]}, luffe ${r.o.handR[2] - r.o.handR[0]}`,
    );
    await page.screenshot({ path: `${dir}/${w}x${h}.png` });
  }
  await page.setViewportSize({ width: 874, height: 402 });
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 62, right: 62, bottom: 20 } });
  await ev(() => dispatchEvent(new Event('resize')));
  await vent(300);

  // ---- to tomler på én gang, gennem browserens egen vej
  await ev(() => window.game.respawn(window.game.map.spawns[0]));
  await rigtig('touchStart', [[150, 300, 1]]);
  await rigtig('touchStart', [
    [150, 300, 1],
    [720, 300, 2],
  ]);
  await rigtig('touchMove', [
    [185, 300, 1],
    [670, 303, 2],
  ]);
  await vent(120);
  const b = await ev(() => {
    const { lean, tx, ty } = window.game.sim.input;
    return { lean, tx, ty };
  });
  say(
    'to tomler på én gang: sving og vrid',
    b.lean > 0.35 && b.tx < -0.75 && Math.abs(b.ty) < 0.05,
    `sving ${b.lean.toFixed(2)}, vrid ${b.tx.toFixed(2)}, lodret ${b.ty.toFixed(2)}`,
  );
  await rigtig('touchEnd', []);
  const kl = await ev((k) => {
    const e = document.querySelector('[data-k=handR]'),
      [x, y] = window.midt('handR');
    window.finger('pointerdown', 9, x, y);
    return new Promise((r) =>
      setTimeout(() => {
        const c = getComputedStyle(e).backgroundColor;
        window.finger('pointerup', 9, x, y);
        r(c);
      }, 250),
    );
  });
  say('en trykket knap lyser op', /^rgb\((255, 90, 31|\d+, \d+, \d+)\)$/.test(kl), kl);
  say(
    'pindene går tilbage til midten',
    await til(() => {
      const i = window.game.sim.input;
      return !i.lean && !i.tx && !i.ty;
    }, 3000),
  );

  // ---- et helt trick: vrid, svirp, slip, og en luffe i luften
  const t = await ev(
    () =>
      new Promise((done) => {
        const g = window.game,
          c = g.sim.ctrl,
          T = window.ui.touch,
          X = innerWidth * 0.8,
          Y = innerHeight * 0.72,
          M = window.midt('handR'),
          ud = {};
        let fase = 0,
          t0 = 0;
        g.on('events', (E) => {
          for (const e of E)
            if (!ud.trick && ((e.type === 'land' && e.trick.air > 0.6) || e.type === 'crash'))
              Object.assign(ud, {
                type: e.type,
                trick: e.trick?.text ?? 'styrt',
                spin: Math.abs(e.trick?.spinRaw ?? 0),
                greb: e.trick?.grabs?.length ?? 0,
              });
        });
        g.respawn(g.map.spawns.find((s) => s.navn === 'Big Air') ?? g.map.spawns.find((s) => s.navn === 'Large'));
        const slut = performance.now() + 40000,
          f = () => {
            const l = c.lip,
              s = g.sim.time,
              u = s - t0;
            if (fase === 0 && l?.k.kind === 'kicker' && l.t < 1.3) {
              window.finger('pointerdown', 7, X, Y);
              fase = 1;
              t0 = s;
            } else if (fase === 1) {
              window.finger('pointermove', 7, X - 58 * Math.min(1, u / 0.15), Y + 6);
              if (l && l.t < 0.3 && u > 0.2) {
                fase = 2;
                t0 = s;
              }
            } else if (fase === 2) {
              const k = Math.min(1, u / 0.11);
              window.finger('pointermove', 7, X - 58 + 125 * k, Y + 6 - 16 * k);
              if (k === 1) {
                window.finger('pointerup', 7, X + 67, Y - 10);
                ud.staar = T.h.x;
                fase = 3;
              }
            } else if (fase === 3 && !c.grounded && c.airT > 0.3) {
              window.finger('pointerdown', 8, ...M);
              fase = 4;
            } else if (fase === 4 && c.airT > 0.95) {
              window.finger('pointerup', 8, ...M);
              fase = 5;
            }
            ud.trick || performance.now() > slut ? done({ ...ud, fase }) : requestAnimationFrame(f);
          };
        f();
      }),
  );
  say(
    'vrid, svirp og en luffe i luften giver et trick',
    t.type === 'land' && t.spin > 250 && t.greb > 0,
    `${t.trick}, drejet ${Math.round(t.spin)}°, fase ${t.fase}`,
  );
  say('pinden bliver stående efter svirpet', t.staar > 0.8, `${(t.staar ?? 0).toFixed(2)}`);

  // et helt svirp i én eneste flytning, som når telefonen hakker, og et, hvor fingerens ur står stille. Begge dele er set i Safari
  for (const stop of [false, true]) {
    const hak = await ev(async (stop) => {
      const ur = stop ? performance.now() : 0;
      const g = window.game,
        T = window.ui.touch,
        X = innerWidth * 0.8,
        Y = innerHeight * 0.72,
        v = (ms) => new Promise((r) => setTimeout(r, ms));
      g.respawn(g.map.spawns[0]);
      window.finger('pointerdown', 11, X, Y, ur);
      window.finger('pointermove', 11, X - 60, Y, ur);
      await v(300);
      window.finger('pointermove', 11, X + 62, Y, ur);
      window.finger('pointerup', 11, X + 62, Y, ur);
      const lige = T.h.x;
      await v(150);
      const lidt = T.h.x;
      await v(700);
      return { lige, lidt, senere: T.h.x };
    }, stop);
    say(
      stop ? 'og selv om fingerens ur står stille' : 'et svirp tæller, selv om telefonen hakker',
      hak.lige > 0.8 && hak.lidt > 0.8 && hak.senere === 0,
      JSON.stringify(hak),
    );
  }

  // ---- styrt: et kort tryk giver et nyt forsøg, men en finger, der allerede lå på glasset, gør ikke
  await ev(() => {
    window.finger('pointerdown', 5, 200, 300);
    window.game.sim.ctrl.crash('krop');
  });
  await vent(1300);
  await ev(() => window.finger('pointerup', 5, 200, 300));
  await vent(250);
  say('en finger, der slippes efter et styrt, starter ikke forfra', await ev(() => window.game.sim.ctrl.crashed));
  await rigtig('touchStart', [[500, 200, 4]]);
  await rigtig('touchEnd', []);
  say('et tryk efter et styrt giver et nyt forsøg', await til(() => !window.game.sim.ctrl.crashed, 4000));

  // ---- menu, fuld skærm, controller og vending
  await ev(() => (window.testing = false));
  await page.tap('[data-k=menu]');
  say(
    'menuknappen holder pause og gemmer styringen',
    await til(() => window.game.mode === 'pause' && document.querySelector('.lag').hidden, 4000),
  );
  await page.tap('.menu nav button:last-child');
  say('trekanten kører videre', await til(() => window.game.mode === 'play', 4000));
  await ev(() => document.exitFullscreen());
  say(
    'lukker telefonen selv fuld skærm, holder spillet pause',
    await til(() => window.game.mode === 'pause' && !document.fullscreenElement, 5000),
  );
  await page.tap('.menu nav button:last-child');
  await til(() => window.game.mode === 'play');
  say('og går i fuld skærm igen, når man kører videre', await til(() => !!document.fullscreenElement, 5000));
  await page.tap('[data-k=fuld]');
  await vent(500);
  say(
    'knappen lukker fuld skærm uden pause, og det huskes',
    await ev(() => !document.fullscreenElement && window.game.mode === 'play' && window.store.data.fuld === false),
  );
  await page.tap('[data-k=fuld]');
  say(
    'og åbner den igen',
    await til(
      () => !!document.fullscreenElement && window.game.mode === 'play' && window.store.data.fuld === true,
      5000,
    ),
  );
  await ev(() => {
    const p = {
      id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0.8, 0, 0, 0],
      buttons: Array.from({ length: 18 }, () => ({ value: 0, pressed: false })),
    };
    navigator.getGamepads = () => [p];
    window.pind = p;
  });
  say(
    'en controller overtager, og tomlerne gemmes',
    await til(
      () =>
        window.game.input.last === 'pad' && document.querySelector('.lag').hidden && window.game.sim.input.lean > 0.5,
      4000,
    ),
  );
  await ev(() => window.pind.axes.fill(0));
  await vent(100);
  await rigtig('touchStart', [[500, 200, 6]]);
  await rigtig('touchEnd', []);
  say(
    'et tryk på skærmen giver tomlerne tilbage',
    await til(() => window.game.input.last === 'touch' && !document.querySelector('.lag').hidden, 4000),
  );
  await ev(() => (navigator.getGamepads = () => []));
  await page.setViewportSize({ width: 402, height: 874 });
  say(
    'stående: pause og «vend telefonen»',
    await til(
      () => window.game.mode === 'pause' && getComputedStyle(document.querySelector('.vend')).display !== 'none',
      5000,
    ),
  );
  await page.screenshot({ path: `${dir}/staaende.png` });
  await page.setViewportSize({ width: 874, height: 402 });
  say(
    'på tværs igen: beskeden er væk',
    await til(() => getComputedStyle(document.querySelector('.vend')).display === 'none', 5000),
  );

  // ---- menuerne: alt kan rammes, og intet stikker ud til siden
  for (const [w, h] of [
    [874, 402],
    [640, 304],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await vent(300);
    const smaa = await ev(async () => {
      const S = {};
      window.ui.menu || window.ui.open();
      for (const b of document.querySelectorAll('.menu nav [data-t]')) {
        window.ui.show(b.dataset.t);
        await new Promise((r) => setTimeout(r, 120));
        const s = document.querySelector('.menu section'),
          m = document.querySelector('.menu').getBoundingClientRect();
        if (s.scrollWidth > s.clientWidth + 1) S[b.dataset.t + ' bred'] = s.scrollWidth - s.clientWidth;
        for (const e of s.querySelectorAll('button,select')) {
          const r = e.getBoundingClientRect();
          if (r.width && (r.height < 32 || r.width < 32))
            S[b.dataset.t + ' lille'] =
              (S[b.dataset.t + ' lille'] ?? '') +
              ` ${e.textContent.slice(0, 14) || e.className}:${Math.round(r.width)}x${Math.round(r.height)}`;
          if (r.right > m.right + 1) S[b.dataset.t + ' ude'] = e.textContent.slice(0, 20);
        }
      }
      return S;
    });
    say(`menuerne ${w}x${h}`, !Object.keys(smaa).length, JSON.stringify(smaa).slice(0, 700));
  }
  say('ingen fejl i konsollen', !log.length, [...new Set(log)].join(' | ').slice(0, 900));
  await close();
}
for (const hjemme of [false, true]) {
  // ---- iPhone: ingen fuldskærm i Safari, men en vejledning, og den er væk, når spillet er åbnet fra hjemmeskærmen
  const { page, log, close } = await telefon(
      `Object.defineProperty(navigator, 'standalone', { value: ${hjemme} }); (${FAELLES})()`,
    ),
    r = await page.evaluate(() => ({
      knap: !!document.querySelector('[data-k=fuld]'),
      faner: ['kør', 'lyd'].map((k) => {
        window.ui.show(k);
        return {
          hjem: document.querySelector('.menu section .hjem')?.textContent ?? '',
          knap: [...document.querySelectorAll('.menu section button')].some((b) => /full screen/i.test(b.textContent)),
        };
      }),
    }));
  say(
    hjemme ? 'iPhone fra hjemmeskærmen: ingen vejledning' : 'iPhone i Safari: vejledning og ingen død knap',
    !r.knap && r.faner.every((f) => !f.knap && !!f.hjem === !hjemme),
    r.faner.map((f) => f.hjem || 'intet').join(' / '),
  );
  say('  ingen fejl', !log.length, log.join(' | ').slice(0, 500));
  await close();
}
{
  // ---- og på en computer er alt, som det var
  const { page, ctx, log, close } = await open({ w: 1440, h: 860, url, bane: 'egen', synk: true }),
    r = await page.evaluate(() => ({
      kl: document.documentElement.className,
      last: window.game.input.last,
      px: window.game.maxPixels,
      q: window.game.quality,
      spor: window.game.tracks.tex?.image?.width,
      skygge: window.game.world.skygger.naer.width,
      lag: document.querySelector('.lag').hidden,
      vend: getComputedStyle(document.querySelector('.vend')).display,
      zoom: document.getElementById('ui').style.zoom,
      fart: window.game.skarp.fart,
      bund: window.game.skarp.bund,
    }));
  say(
    'computer: uændret opløsning, spor, taster og menu',
    !r.kl &&
      r.last === 'tast' &&
      r.px === 2560 * 1440 &&
      r.q === 'høj' &&
      (r.spor ?? 3840) === 3840 &&
      r.skygge === 4096 &&
      r.lag &&
      r.vend === 'none' &&
      +r.zoom > 0.7 &&
      r.fart === 80 &&
      r.bund === 0.6,
    JSON.stringify(r),
  );
  const F = () => !!document.fullscreenElement;
  await page.click('.menu section button:has-text("Full screen")');
  const ind = await page.waitForFunction(F, null, { timeout: 5000 }).then(
    () => true,
    () => false,
  );
  await page.waitForTimeout(300);
  await page.click('.menu section button:has-text("Exit full screen")');
  const ud = await page
    .waitForFunction(() => !document.fullscreenElement, null, { timeout: 5000 })
    .then(
      () => true,
      () => false,
    );
  say('computer: fuld skærm fra menuen, og ud igen', ind && ud);

  // ---- det samme som en indstilling, og Esc, som browseren tager for sig selv i fuld skærm
  const cdp = await ctx.newCDPSession(page),
    ev = (f, a) => page.evaluate(f, a),
    vent = (t) => page.waitForTimeout(t),
    til = (f, t = 5000) =>
      page.waitForFunction(f, null, { timeout: t }).then(
        () => true,
        () => false,
      ),
    stand = () =>
      ev(() => ({
        fuld: !!document.fullscreenElement,
        mode: window.game.mode,
        menu: !!window.ui.menu,
        fokus: document.activeElement.textContent.trim().slice(0, 40),
      })),
    // Med Mac'ens egen tastekode går tasten gennem browseren først, som når et menneske trykker. page.keyboard går uden om, og så ser alt rigtigt ud
    esc = async (ms = 0) => {
      const send = (type, mere) =>
        cdp.send('Input.dispatchKeyEvent', {
          type,
          key: 'Escape',
          code: 'Escape',
          windowsVirtualKeyCode: 27,
          nativeVirtualKeyCode: 53,
          ...mere,
        });
      await send('rawKeyDown');
      for (let t = 0; t < ms; t += 100) {
        await vent(100);
        await send('rawKeyDown', { autoRepeat: true });
      }
      await send('keyUp');
      await vent(500);
      return stand();
    },
    menu = (fane) => ev((k) => (window.ui.menu ? window.ui.show(k) : window.ui.open(k)), fane),
    // i fuld skærm og på vej ned ad bakken, begge dele med rigtige klik
    koer = async () => {
      await menu('kør');
      if (!(await stand()).fuld) await page.click('.menu section button:has-text("Full screen")');
      await til(F);
      await page.click('.menu nav button:last-child');
      await til(() => window.game.mode === 'play');
    },
    knap = page.locator('.menu section button', { hasText: 'Full screen' }),
    kryds = () =>
      ev(() => {
        const b = [...document.querySelectorAll('.menu section button')].find((b) =>
          /full screen/i.test(b.textContent),
        );
        b?.focus();
        return !!b && window.ui.pad('cross');
      });
  let s = await stand();
  const doed = [];
  for (const k of await ev(() => [...document.querySelectorAll('.menu nav [data-t]')].map((b) => b.dataset.t))) {
    await menu(k);
    await page.keyboard.press('Escape');
    if ((await stand()).menu) doed.push(k);
  }
  say('computer: Esc lukker menuen på alle faner', !doed.length, doed.join(', '));

  await menu('kør');
  await page.click('.menu nav [data-t=lyd]');
  const T = [];
  if (await knap.count())
    for (const skal of ['on', 'off']) {
      await knap.click();
      // teksten skifter, når browseren siger til (fullscreenchange), og det er først et billede senere
      await knap
        .filter({ hasText: `: ${skal}` })
        .waitFor({ timeout: 5000 })
        .catch(() => {});
      T.push(`${await knap.textContent()} (${(await stand()).fuld})`);
    }
  say(
    'computer: Full screen under Sound & graphics',
    T.join() === 'Full screen: on (true),Full screen: off (false)',
    T.join(' → ') || 'der er ingen knap',
  );
  await kryds();
  await til(F);
  await vent(300);
  s = await stand();
  say('  med ✕ på controlleren, og den bliver på knappen', s.fuld && s.fokus === 'Full screen: on', JSON.stringify(s));

  await koer();
  s = await esc();
  say('  Esc i fuld skærm åbner menuen', s.fuld && s.menu && s.mode === 'pause', JSON.stringify(s));
  await koer();
  await esc();
  s = await esc();
  say('  og lukker den igen', s.fuld && !s.menu && s.mode === 'play', JSON.stringify(s));
  await koer();
  s = await esc(2200);
  say('  holdes Esc nede, lukker fuld skærm, og menuen er åben', !s.fuld && s.menu, JSON.stringify(s));

  // Safari giver ikke Esc fra sig. Dér lukker fuld skærm, uden at spillet får tasten
  await koer();
  await ev(() => document.exitFullscreen());
  await til(() => !document.fullscreenElement);
  await vent(200);
  s = await stand();
  say('  lukker browseren den selv, åbner menuen', !s.fuld && s.menu && s.mode === 'pause', JSON.stringify(s));

  // Safari siger også nej til et tryk på en controller, og så skal knappen sige det
  for (const k of ['kør', 'lyd']) {
    await menu(k);
    await ev(() => (document.documentElement.requestFullscreen = () => Promise.reject(new TypeError('nej'))));
    await kryds();
    await vent(200);
    s = await stand();
    say(`  siger browseren nej, står det på knappen (${k})`, !s.fuld && /mouse/.test(s.fokus), JSON.stringify(s));
  }
  say('  ingen fejl', !log.length, log.join(' | ').slice(0, 500));
  await close();
}
console.log(fejl ? `${fejl} fejl` : 'Spillet virker på en telefon');
process.exitCode = fejl ? 1 : 0;
