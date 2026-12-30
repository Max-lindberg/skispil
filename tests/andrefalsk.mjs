// De andre spillere uden net (falsknet.js): hvem bliver tegnet, og kan noget udefra vælte spillet eller fylde hukommelsen?
// node tests/andrefalsk.mjs [mappe til billeder]
import { open } from './web.mjs';

const mappe = process.argv[2],
  { page, log, close } = await open({ w: 960, h: 540, bane: 'egen' });
let fejl = 0;
const say = (ok, navn, txt = '') => {
    if (!ok) fejl++;
    console.log(`${ok ? 'OK  ' : 'FEJL'} ${navn.padEnd(38)} ${txt}`);
  },
  vent = (g, x, timeout = 240000) =>
    page.waitForFunction(g, x, { timeout, polling: 50 }).then(
      () => true,
      () => false,
    ),
  tegnet = () => page.evaluate(() => [...window.game.andre.L.values()].filter((r) => r.fig?.anden?.rod.visible).map((r) => r.id)); // prettier-ignore
page.setDefaultTimeout(90000);
try {
  await page.evaluate(async () => {
    window.testing = true;
    window.store.data.coach = 9;
    if (window.ui.menu) window.ui.close();
    const g = window.game,
      { falskNet } = await import('/tests/falsknet.js');
    g.autoSkarp = false;
    g.input.read = () => ({ lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 1 });
    await falskNet({ sek: 4 });
    /** Én, der står stille x meter til siden for mig og z meter nede ad bakken. */
    window.staar = (look, x, z = 0, mere = {}) =>
      window.N.ind(look, {
        fast: (S) => {
          const U = (window.fast ??= g.S.slice()).slice();
          for (let e = 0; e < U.length; e += 7) {
            U[e] += x;
            U[e + 2] -= z;
            U[e + 1] += g.sim.terrain.visible(U[0], U[2]) - g.sim.terrain.visible(window.fast[0], window.fast[2]);
          }
          return U;
        },
        ...mere,
      });
    g.respawn({ ...g.map.spawns.find((s) => s.navn === 'The Wall'), v: 0 });
  });
  await page.waitForTimeout(700);
  const max = await page.evaluate(() => window.game.andre.max);

  // ---- flere, end der må tegnes: de nærmeste vinder, og alle tæller med
  await page.evaluate(() => {
    const L = Object.keys(window.data.OUTFITS);
    for (let i = 0; i < 11; i++) window.staar(L[i], i % 2 ? -2 - i * 1.5 : 2 + i * 1.5, 4 + i);
  });
  say(await vent((n) => window.N.klar() === n, max), `de ${max} nærmeste af 11 tegnes`, (await tegnet()).join(' '));
  // jeg glider lidt imens, så det er afstanden lige nu, der tæller. En, der allerede er tegnet, beholder sin plads, til en anden er 30 % tættere på
  const [ude, inde] = await page.evaluate(() => {
    const g = window.game,
      A = [[], []];
    for (const r of g.andre.L.values()) {
      const S = r.P.at(-1).S;
      A[+!!r.fig?.anden?.rod.visible].push(Math.hypot(S[0] - g.com.x, S[1] - g.com.y, S[2] - g.com.z));
    }
    return [Math.min(...A[0]), Math.max(...A[1])];
  });
  say(
    inde * 0.7 < ude + 0.1,
    'og det er de rigtige',
    `den fjerneste tegnede er ${inde.toFixed(1)} m væk, den nærmeste udeladte ${ude.toFixed(1)} m`,
  );
  say(await vent(() => document.querySelector('.antal').textContent === '12 online'), 'alle tæller med', await page.evaluate(() => document.querySelector('.antal').textContent)); // prettier-ignore
  if (mappe) await page.screenshot({ path: `${mappe}/mange.png` });
  // den fjerneste kommer helt tæt på og får en plads
  await page.evaluate(() => {
    const q = window.N.L.at(-1),
      U = q.fast(window.game.S),
      [dx, dz] = [window.fast[0] + 1.8 - U[0], window.fast[2] - U[2]];
    for (let e = 0; e < U.length; e += 7) {
      U[e] += dx;
      U[e + 2] += dz;
    }
    q.fast = () => U;
  });
  say(await vent((id) => [...window.game.andre.L.values()].some((r) => r.id === id && r.fig?.vis === 1), 'p11'), 'en, der kommer tæt på, får en plads'); // prettier-ignore
  say((await tegnet()).length <= max, `aldrig flere end ${max}`, `${(await tegnet()).length}`);
  // grafikkortet er presset: de andre må vige, til der er én tilbage. Bagefter kommer de igen
  await page.evaluate(() => {
    const g = window.game;
    g.tilpas = () => {};
    g.skarp.k = 0.7;
  });
  say(await vent(() => window.game.andre.loft === 1 && [...window.game.andre.L.values()].filter((r) => r.fig).length === 1), 'de andre viger for ens eget billede', (await tegnet()).join(' ')); // prettier-ignore
  await page.evaluate(() => {
    const g = window.game;
    g.skarp.k = 1;
    g.andre.presset -= 60;
  });
  say(await vent(() => window.N.klar() === 2), 'og kommer igen, når der er luft', (await tegnet()).join(' '));
  await page.evaluate(() => {
    delete window.game.tilpas;
    window.game.andre.loft = window.game.andre.max;
  });

  // ---- samme sted som mig selv: han toner væk
  await page.evaluate(() => {
    while (window.N.L.length) window.N.ud();
  });
  await vent(() => !window.game.andre.L.size);
  // han følger med mig, for med bremsen i glider man stadig lidt til siden
  await page.evaluate(() => {
    window.side = 0.1;
    window.N.ind('steez', {
      fast: (S) => {
        const U = S.slice();
        for (let e = 0; e < U.length; e += 7) U[e] += window.side;
        return U;
      },
    });
  });
  await vent(() => [...window.game.andre.L.values()][0]?.fig?.vis === 1);
  say(!(await tegnet()).length, 'oven i mig selv ses han ikke');
  await page.evaluate(() => (window.side = 1));
  say(
    await vent(() => [...window.game.andre.L.values()][0].fig.anden.u.uVis.value > 0.99, null, 5000),
    'en meter væk ses han helt',
  );
  // hans skygge på sneen skal ligne min egen: samme farve og samme mørke, i alle slags lys. På ren sne, for ved starten er der malet en krabbe
  await page.evaluate(async () => {
    const g = window.game,
      gl = g.renderer.getContext(),
      w = g.map.spawns.find((s) => s.navn === 'The Wall');
    while (window.N.L.length) window.N.ud();
    g.respawn({ x: w.x + 9, s: w.s - 22, v: 0 });
    await new Promise((ok) => setTimeout(ok, 1500));
    window.fast = null;
    window.staar('steez', 2.2);
    /** Farven midt i skyggen fra en krop med midten m. fra = uden de andres skygger. */
    window.iSkyggen = (m, fra) => {
      const D = g.world.dir,
        p = m.clone();
      for (let i = 0; i < 9000 && p.y > g.sim.terrain.visible(p.x, p.z); i++) p.addScaledVector(D, -0.01);
      const ud = p.clone().sub(m).setY(0).normalize(),
        S = g.andre.skygge,
        px = new Uint8Array(10 * 10 * 4);
      if (fra) S.tegn = () => Object.getPrototypeOf(S).tegn.call(S, []);
      // kameraet springer, og først efter omkring et sekund er billedets lysstyrke faldet til ro
      for (let i = 0; i < 80; i++)
        g.draw(g.S, g.fx, 1 / 60, 1 / 60, (c) => {
          c.up.set(0, 1, 0);
          c.position.set(p.x + ud.x * 2.5, p.y + 3, p.z + ud.z * 2.5);
          c.lookAt(p);
        });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(
        gl.drawingBufferWidth / 2 - 5,
        gl.drawingBufferHeight / 2 - 5,
        10,
        10,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        px,
      );
      delete S.tegn;
      return [0, 1, 2].map((q) => px.reduce((s, x, i) => (i % 4 === q ? s + x : s), 0) / 100);
    };
  });
  await vent(() => window.N.klar() === 1);
  for (const tid of ['formiddag', 'middag', 'solnedgang', 'overskyet', 'nat']) {
    const q = await page.evaluate(async (tid) => {
      const g = window.game;
      g.setTime(tid);
      await new Promise((ok) => setTimeout(ok, 1200));
      window.manual = true;
      await new Promise((ok) => setTimeout(ok, 100));
      const m = [...g.andre.L.values()][0].fig.anden.midte.clone(),
        r = [window.iSkyggen(g.com.clone()), window.iSkyggen(m), window.iSkyggen(m, true)];
      window.manual = false;
      return r;
    }, tid);
    const [min, hans, uden] = q,
      skilt = Math.max(...min.map((x, i) => Math.abs(x - hans[i])));
    say(skilt < 14 && hans[1] < uden[1] - 3, `hans skygge ligner min, ${tid}`, `min ${min.map((x) => x.toFixed(0))}, hans ${hans.map((x) => x.toFixed(0))}, uden ${uden.map((x) => x.toFixed(0))}`); // prettier-ignore
  }
  await page.evaluate(() => window.game.setTime('formiddag'));

  // ---- garderobe og replay
  await page.evaluate(() => window.ui.open('tøj'));
  await page.waitForTimeout(900);
  const gard = await page.evaluate(() => window.game.mode);
  say(gard !== 'wardrobe' || !(await tegnet()).length, 'væk i garderoben', gard);
  await page.evaluate(() => window.ui.close());
  await page.waitForTimeout(900);
  say((await tegnet()).length === 1, 'tilbage på bakken');
  await page.evaluate(() => window.rui.open());
  await page.waitForTimeout(700);
  say(!(await tegnet()).length, 'væk i replay', await page.evaluate(() => window.game.mode));
  await page.evaluate(() => window.rui.close());
  await page.waitForTimeout(700);

  // ---- han klæder om, og hans kort kan mangle
  const kort = (look, g) =>
    page.evaluate(async ({ look, g }) => {
      const { mitKort, baneNr } = await import('/src/pakke.js'),
        { defaultRider } = await import('/src/core/sim.js'),
        q = window.N.L[0];
      window.N.ved.kort(q.id, mitKort(g ? defaultRider(g) : window.game.cfg.ski, window.data.OUTFITS[look], baneNr(window.game.map)));
    }, { look, g }); // prettier-ignore
  await kort('dyne');
  say(await vent(() => { const r = [...window.game.andre.L.values()][0]; return r.fig?.kort === r.kort && r.fig.vis === 1; }), 'han klæder om'); // prettier-ignore
  await page.evaluate(() => {
    const g = window.game.andre.net;
    window.flag = [];
    g.send = (id, b) => (window.flag.push(new DataView(b).getUint8(8)), true);
  });
  await page.waitForTimeout(500);
  say(await page.evaluate(() => window.flag.length > 3 && window.flag.every((x) => x === 1)), 'han får at vide, at jeg tegner ham'); // prettier-ignore

  // ---- siden har været gemt væk: kort tid ændrer intet, og efter længere tid ringes der op på ny
  const gem = (sek) =>
    page.evaluate(async (sek) => {
      const vis = (h) => {
        Object.defineProperty(document, 'hidden', { value: h, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      };
      const foer = window.N.gange;
      vis(true);
      window.game.andre.gemt -= sek * 1000;
      vis(false);
      delete document.hidden;
      return window.N.gange - foer;
    }, sek);
  say((await gem(3)) === 0, 'gemt væk i 3 sekunder');
  say((await gem(40)) === 1 && (await vent(() => window.N.klar() === 1)), 'gemt væk i 40 sekunder', 'ringer op på ny, og han kommer igen'); // prettier-ignore

  // ---- skrald og en, der sender alt for meget
  await page.evaluate(() => {
    const { ved, L } = window.N;
    ved.ny('skurk');
    for (let i = 0; i < 3000; i++)
      ved.stilling('skurk', crypto.getRandomValues(new Uint8Array(i % 2 ? 262 : i % 300)).buffer);
    for (const d of [null, 5, 'x', [], { look: { jacket: 7 }, cfg: { shape: { length: 1e9 } } }]) ved.kort('skurk', d);
    ved.stilling('ukendt', new ArrayBuffer(262));
    ved.kort('ukendt', {});
    ved.vaek('ukendt');
    const q = L[0],
      S = q.fast(window.game.S);
    window.over = setInterval(async () => {
      const { pak } = await import('/src/pakke.js');
      for (let i = 0; i < 200; i++) ved.stilling(q.id, pak(++q.nr, performance.now() * 10 + i, S));
    }, 20);
  });
  await page.waitForTimeout(2500);
  const m = await page.evaluate(() => {
    clearInterval(window.over);
    const r = [...window.game.andre.L.values()][0];
    return { P: r.P.length, ude: r.fig.ude, fps: window.fps, net: !!window.game.andre.net, flag: window.flag.at(-1) };
  });
  say(
    m.net && m.P <= 40 && m.ude <= 6,
    '10.000 pakker i sekundet',
    `${m.P} i kø, ${m.ude} hos tråden, ${m.fps.toFixed(0)} billeder/s`,
  );
  await page.evaluate(() => window.N.ved.vaek('skurk'));

  // ---- snowboard
  await page.evaluate(async () => {
    const { mitKort, baneNr } = await import('/src/pakke.js'),
      { Sim, defaultRider } = await import('/src/core/sim.js'),
      g = window.game,
      s = new Sim(g.sim.J, { map: g.map, rider: defaultRider('board') });
    s.respawn({ ...g.map.spawns.find((q) => q.navn === 'The Wall'), v: 0, x: 2.2 });
    for (let i = 0; i < 40; i++) s.advance(1 / 60);
    const S = Float32Array.from(s.snapshot());
    window.N.L[0].fast = () => S;
    window.N.ved.kort(window.N.L[0].id, mitKort(defaultRider('board'), window.data.OUTFITS.nordlys, baneNr(g.map)));
  });
  say(await vent(() => { const r = [...window.game.andre.L.values()][0]; return r.fig?.kort === r.kort && r.fig.vis === 1 && r.kort.gear === 'board'; }), 'en på snowboard'); // prettier-ignore
  if (mappe) await page.screenshot({ path: `${mappe}/board.png` });

  // ---- ind og ud mange gange: intet bliver liggende
  const hukommelse = () => page.evaluate(() => ({ ...window.game.renderer.info.memory, programmer: window.game.renderer.info.programs.length, boern: window.game.world.scene.children.length })); // prettier-ignore
  const tom = async () => {
    await page.evaluate(() => {
      while (window.N.L.length) window.N.ud();
    });
    await vent(() => !window.game.andre.L.size && !window.game.andre.bygger);
    await page.waitForTimeout(300);
    return hukommelse();
  };
  const foer = await tom();
  for (let i = 0; i < 6; i++) {
    await page.evaluate((i) => {
      const L = Object.keys(window.data.OUTFITS);
      window.staar(L[i], 2);
      window.staar(L[i + 6], -2);
    }, i);
    if (i % 2) await vent(() => window.N.klar() === 2);
    else await page.waitForTimeout(700); // går igen midt i det hele
    await tom();
  }
  const efter = await tom();
  say(efter.geometries <= foer.geometries && efter.textures <= foer.textures && efter.boern === foer.boern, 'intet bliver liggende', `${JSON.stringify(foer)} → ${JSON.stringify(efter)}`); // prettier-ignore

  // ---- en tråd, der går i stykker, og en fejl i tegningen
  await page.evaluate(() => {
    window.staar('steez', 2);
  });
  await vent(() => window.game.andre.bygger);
  await page.evaluate(() => window.game.andre.bygger.traad.onerror({ message: 'prøve' }));
  await page.waitForTimeout(600);
  say(await page.evaluate(() => !!window.game.andre.net && [...window.game.andre.L.values()][0].daarlig && !window.game.andre.bygger), 'en tråd, der dør'); // prettier-ignore
  const n0 = log.length;
  await page.evaluate(() => (window.game.andre.skygge.tegn = () => { delete window.game.andre.skygge.tegn; throw new Error('prøve'); })); // prettier-ignore
  await page.waitForTimeout(600);
  const [frem, net] = await page.evaluate(async () => {
    const n = window.game.frameN;
    await new Promise((r) => setTimeout(r, 500));
    return [window.game.frameN - n, !!window.game.andre.net];
  });
  say(
    frem > 5 && !net && log.length === n0 + 1,
    'en fejl hos de andre stopper ikke spillet',
    `${frem} billeder på et halvt sekund`,
  );
  log.splice(n0, 1);
} catch (e) {
  fejl++;
  console.log('FEJL', (e.stack ?? e).slice(0, 1500));
}
say(!log.length, 'ingen fejl i konsollen', [...new Set(log)].slice(0, 5).join('\n     '));
await close();
console.log(fejl ? `${fejl} fejlede` : 'alt i orden');
process.exitCode = fejl ? 1 : 0;
