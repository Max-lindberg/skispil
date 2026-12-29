// Crab Park i den byggede fil: billeder af startbillede, menu, kørsel, flag, portal og ski, og prøver af navnet, gamle baner og gemte valg.
// node tests/crabpark.mjs [mappe] [1440x860,2560x1440] [start,menu,koersel,flag,portal,skitop,skibund,luft,navn]
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { BANER } from '../src/core/baner.js';
import { CHROME, GPU } from './chrome.mjs';
const dir = process.argv[2] ?? (process.env.TMPDIR ?? '/tmp') + '/ski/crabpark',
  maal = (process.argv[3] ?? '1440x860,2560x1440').split(','),
  kun = process.argv[4]?.split(','),
  med = (n) => !kun || kun.includes(n);
mkdirSync(dir, { recursive: true });
const url = new URL('../dist/index.html', import.meta.url).href,
  PLAYER =
    'data:text/javascript;base64,' + readFileSync(new URL('./sim/player.mjs', import.meta.url)).toString('base64');
let fejl = 0;
const say = (n, ok, t = '') => {
  if (!ok) fejl++;
  console.log(`${ok ? 'OK  ' : 'FEJL'} ${n.padEnd(34)} ${t}`);
};
const b = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    ...GPU,
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--enable-gpu-rasterization',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
/** Holder indlæsningen tilbage, til window.slip() kaldes, så startbilledet kan ses i ro. */
const HOLD = () => {
  const l = FontFaceSet.prototype.load;
  let slip;
  const v = new Promise((r) => (slip = r));
  window.slip = slip;
  FontFaceSet.prototype.load = function (...a) {
    return v.then(() => l.apply(this, a));
  };
};
const nySide = async (w, h, init = []) => {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, acceptDownloads: true }),
    page = await ctx.newPage(),
    log = [];
  page.on('console', (m) => m.type() === 'error' && log.push(m.text().slice(0, 300)));
  page.on('pageerror', (e) => log.push('FEJL: ' + (e.stack ?? e).slice(0, 500)));
  for (const i of [].concat(init)) await page.addInitScript(i);
  return { ctx, page, log };
};
const klar = (page) => page.waitForFunction(() => window.ready, null, { timeout: 280000 }); // god tid: på en presset maskine kan starten tage flere minutter

for (const m of maal) {
  const [w, h] = m.split('x').map(Number),
    { ctx, page, log } = await nySide(w, h, HOLD),
    snap = async (n) => {
      const f = `${dir}/${n}_${w}.png`;
      await page.screenshot({ path: f });
      console.log('    ', f);
    };
  await page.goto(url, { waitUntil: 'commit' });
  await page.waitForSelector('.load svg');
  await page.waitForTimeout(1500);
  if (med('start')) {
    await snap('start');
    say(
      `${m} startbillede`,
      await page.evaluate(
        () =>
          document.title === 'Crab Park' &&
          document.querySelectorAll('.load .kaebe svg').length === 2 &&
          document.querySelector('.load span').textContent === 'Grooming the slope',
      ),
      await page.title(),
    );
  }
  await page.evaluate(() => window.slip());
  await klar(page);
  if (med('start')) {
    await page.waitForTimeout(260);
    await snap('aabner');
  }
  await page.waitForFunction(() => !document.querySelector('.load'), null, { timeout: 20000 });
  await page.waitForTimeout(900);
  if (med('menu')) {
    await snap('menu');
    say(
      `${m} menuens hoved`,
      await page.evaluate(
        () =>
          document.querySelector('.menu h1 svg')?.getAttribute('aria-label') === 'Crab Park' &&
          !/torden/i.test(document.body.innerText),
      ),
      'mærket øverst',
    );
  }
  await page.evaluate(async (P) => {
    window.testing = true;
    window.manual = true;
    window.store.data.coach = 9;
    window.P = await import(P);
    window.ui.menu && window.ui.close();
  }, PLAYER);
  await page.evaluate((m) => window.game.setMap({ ...m, name: 'Crab Park' }), BANER.classic); // flagene, portalen og hoppet Large står på den første park
  const skridt = (n, inp = {}) =>
    page.evaluate(
      ([n, inp]) => {
        const g = window.game,
          E = { lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0 };
        const f = window.spil;
        g.input.read = () => ({ ...E, ...inp, ...(f ? f(g.sim) : {}) });
        for (let i = 0; i < n; i++) g.frame(1 / 60);
      },
      [n, inp],
    );
  /** Fast kamera: fra og mod i verden, med 40 billeder til udjævningen over tid. */
  const kig = (fra, mod, fov = 45, op = [0, 1, 0]) =>
    page.evaluate(
      ([fra, mod, fov, op]) => {
        const g = window.game;
        for (let i = 0; i < 40; i++)
          g.draw(g.S, g.fx, 0, 1 / 60, (c) => {
            c.fov = fov;
            c.position.set(...fra);
            c.up.set(...op);
            c.lookAt(...mod);
            c.updateProjectionMatrix();
            c.updateMatrixWorld();
          });
      },
      [fra, mod, fov, op],
    );
  // teksten toner ud af sig selv, så den vises igen lige før hvert billede
  const hint = async () => {
    await page.evaluate(() => window.ui.showHint());
    await page.waitForTimeout(450);
  };
  if (med('koersel')) {
    await page.evaluate(() => {
      window.game.respawn(window.game.map.spawns[1]);
    });
    await skridt(105);
    await hint();
    await snap('koersel');
    say(
      `${m} teksten øverst til venstre`,
      await page.evaluate(() => !!document.querySelector('.hint .krab') && !!document.querySelector('.hint .ord')),
      'krabbe og ord',
    );
    await page.evaluate(() => {
      const g = window.game,
        m = structuredClone(g.map);
      m.name = 'Min egen bane';
      g.setMap(m);
      g.setTime('nat');
    });
    await skridt(105);
    await hint();
    await snap('koersel_nat');
    say(
      `${m} egen bane viser sit eget navn`,
      await page.evaluate(
        () =>
          document.querySelector('.hint strong')?.textContent === 'Min egen bane' &&
          !document.querySelector('.hint .ord'),
      ),
      'Min egen bane',
    );
    await page.evaluate(() => {
      const g = window.game,
        m = structuredClone(g.map);
      m.name = 'Crab Park';
      g.setMap(m);
      g.setTime('formiddag');
      window.ui.showHint();
    });
  }
  if (med('flag') || med('portal') || kun?.includes('lys')) {
    await page.evaluate(() => {
      const g = window.game;
      g.respawn(g.map.spawns[1]);
    });
    await skridt(2);
    const F = await page.evaluate(() =>
      window.game.world.flags.map((f) => {
        f.updateWorldMatrix(true, false);
        const e = f.matrixWorld.elements;
        return [e[12], e[13], e[14]];
      }),
    );
    if (med('flag')) {
      const [p, q] = [F[2], F[3]];
      await kig([p[0] + 0.5, p[1] + 0.35, p[2] + 3.1], [p[0], p[1] + 0.1, p[2]], 60);
      await snap('flag_moerk');
      await kig([q[0] - 0.5, q[1] + 0.35, q[2] + 3.1], [q[0], q[1] + 0.1, q[2]], 60);
      await snap('flag_orange');
      await kig([(p[0] + q[0]) / 2, p[1] + 1.6, p[2] + 15], [(p[0] + q[0]) / 2, p[1] + 0.2, p[2]], 50);
      await snap('hop');
    }
    if (kun?.includes('lys'))
      for (const T of ['middag', 'solnedgang', 'overskyet', 'nat', 'formiddag']) {
        const [p, q] = [F[2], F[3]];
        await page.evaluate((T) => window.game.setTime(T), T);
        await kig([p[0] + 0.5, p[1] + 0.35, p[2] + 3.1], [p[0], p[1] + 0.1, p[2]], 60);
        await snap('lys_m_' + T);
        await kig([q[0] - 0.5, q[1] + 0.35, q[2] + 3.1], [q[0], q[1] + 0.1, q[2]], 60);
        await snap('lys_o_' + T);
      }
    if (med('portal')) {
      const G = await page.evaluate(() => {
        const g = window.game;
        let k = null;
        g.world.props.traverse((o) => {
          if (o.isMesh && o.material?.alphaTest === 0.5) {
            o.updateWorldMatrix(true, false);
            k = [...o.matrixWorld.elements].slice(12, 15);
          }
        });
        return k;
      });
      await kig([G[0] + 5, G[1] - 3.6, G[2] - 13], [G[0], G[1] - 2.4, G[2]], 52);
      await snap('portal');
    }
  }
  /** Kameraet over eller under en ski. side 1 = oversiden, -1 = bunden. */
  const ski = (side, afst, fov, i = 0) =>
    page
      .evaluate(
        ([side, i]) => {
          const S = window.game.S,
            e = (14 + i * 5 + 2) * 7,
            [x, y, z, a, b, c, w] = S.slice(e, e + 7),
            rot = (v) => {
              const [p, q, r] = v,
                tx = 2 * (b * r - c * q),
                ty = 2 * (c * p - a * r),
                tz = 2 * (a * q - b * p);
              return [p + w * tx + b * tz - c * ty, q + w * ty + c * tx - a * tz, r + w * tz + a * ty - b * tx];
            };
          return { p: [x, y, z], op: rot([0, side, 0]), frem: rot([0, 0, -1]), hoejre: rot([1, 0, 0]) };
        },
        [side, i],
      )
      .then((s) =>
        kig(
          s.p.map((v, k) => v + s.op[k] * afst + s.frem[k] * 0.01),
          s.p,
          fov,
          s.hoejre.map((v) => -v * side),
        ),
      );
  if (med('skitop')) {
    await page.evaluate(() => {
      window.spil = null;
      window.game.respawn(window.game.map.spawns[1]);
    });
    await skridt(50);
    await ski(1, 1.55, 42);
    await snap('skitop');
  }
  if (med('skibund') || med('luft')) {
    await page.evaluate(() => {
      const g = window.game;
      window.spil = window.P.thrower('back', 0.35, 0.65);
      g.respawn(g.map.spawns.find((s) => s.navn === 'Large'));
    });
    for (let i = 0; i < 400; i++) {
      await skridt(2);
      if (
        await page.evaluate(() => {
          const c = window.game.sim.ctrl;
          return !c.grounded && c.airT > 0.34;
        })
      )
        break;
    }
    if (med('luft')) {
      const s = await page.evaluate(() => {
        const g = window.game,
          c = g.com;
        return [c.x, c.y, c.z];
      });
      await kig([s[0] + 1.5, s[1] - 1.9, s[2] - 2.9], [s[0], s[1] - 0.25, s[2]], 52);
      await snap('luft');
    }
    if (med('skibund')) {
      await skridt(26);
      await ski(-1, 1.7, 42);
      await snap('skibund');
    }
    await page.evaluate(() => {
      window.spil = null;
    });
  }
  say(`${m} ingen fejl i konsollen`, !log.length, log[0] ?? 'tom');
  await ctx.close();
}

if (med('fejl')) {
  // uden grafikkort skal startbilledet blive stående og sige hvorfor
  const { ctx, page } = await nySide(1440, 860, () => {
    const f = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (t, ...a) {
      return /webgl/.test(t) ? null : f.call(this, t, ...a);
    };
  });
  await page.goto(url);
  await page.waitForSelector('.load.fejl', { timeout: 60000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/fejl_1440.png` });
  console.log('    ', `${dir}/fejl_1440.png`);
  const q = await page.evaluate(() => {
    const r = document.querySelector('.load span').getBoundingClientRect();
    return {
      t: document.querySelector('.load span').textContent,
      inde: r.top > 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
      aaben: document.querySelector('.load').classList.contains('aaben'),
    };
  });
  say('fejl under start kan læses', q.t !== 'Grooming the slope' && q.inde && !q.aaben, q.t);
  await ctx.close();
}

if (med('navn')) {
  // En gemt standardbane med det gamle navn følger med til det nye. En ombygget beholder sit, og en fil med det gamle navn kan åbnes.
  const { ctx, page, log } = await nySide(1300, 800);
  await page.goto(url);
  await klar(page);
  const gl = await page.evaluate((m) => {
    m.name = 'Tordenparken';
    /* den første park: det er den, der hed sådan */ const o = structuredClone(m);
    o.objects.pop();
    return {
      m,
      o,
      ok: window.ui.importMap(JSON.stringify(m)),
      navn: window.game.map.name,
      ting: window.game.map.objects.length,
      afvist: window.ui.importMap('{"format":"andet"}'),
      besked: document.querySelector('.toast').textContent,
    };
  }, BANER.classic);
  say(
    'fil fra Tordenparken kan åbnes',
    gl.ok && gl.navn === 'Tordenparken' && gl.ting === gl.m.objects.length,
    `${gl.navn}, ${gl.ting} ting`,
  );
  say('fejlteksten har det nye navn', !gl.afvist && gl.besked === 'The file is not a Crab Park map.', gl.besked);
  const gem = async (d) => {
    await page.evaluate((d) => {
      window.store.write = () => {};
      clearTimeout(window.store.t);
      localStorage.setItem('tordenparken-1', JSON.stringify(d));
    }, d);
    await page.reload();
    await klar(page);
    return page.evaluate(() => ({
      navn: window.game.map.name,
      ting: window.game.map.objects.length,
      jakke: window.game.look.jacket.c1,
      egne: Object.keys(window.store.data.maps ?? {}),
      fits: Object.keys(window.store.data.outfits ?? {}),
    }));
  };
  const look = await page.evaluate(() => {
    const l = structuredClone(window.game.look);
    l.jacket.c1 = '#123456';
    return l;
  });
  const s1 = await gem({ v: 3, map: gl.m, look, maps: { gammel: gl.o }, outfits: { mit: look } });
  say('gemt standardbane får nyt navn', s1.navn === 'Crab Park', s1.navn);
  say(
    'outfit og egne baner er der endnu',
    s1.jakke === '#123456' && s1.egne.includes('gammel') && s1.fits.includes('mit'),
    `jakke ${s1.jakke}, baner ${s1.egne}, outfits ${s1.fits}`,
  );
  const s2 = await gem({ v: 3, map: gl.o, look });
  say(
    'ombygget bane beholder sit navn',
    s2.navn === 'Tordenparken' && s2.ting === gl.o.objects.length,
    `${s2.navn}, ${s2.ting} ting`,
  );
  say(
    'ikon i browserfanen',
    await page.evaluate(async () => {
      const l = document.querySelector('link[rel=icon]').href,
        i = new Image();
      i.src = l;
      await i.decode();
      return l.startsWith('data:image/svg+xml,') && i.width > 0;
    }),
    'data-URI, kan tegnes',
  );
  say('ingen fejl i konsollen', !log.length, log[0] ?? 'tom');
  await ctx.close();
}
await b.close();
console.log(
  fejl ? `${fejl} fejl` : 'Crab Park er på plads',
  '|',
  dir.startsWith('/') ? dir : fileURLToPath(new URL(dir, 'file://' + process.cwd() + '/')),
);
process.exitCode = fejl ? 1 : 0;
