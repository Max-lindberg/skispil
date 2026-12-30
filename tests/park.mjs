// Den lille park i det rigtige spil: hele linjen uden styring, knuckle hucks, muren, de lange rør og det store hop, og farten i alle fire slags lys.
// node tests/park.mjs [--bygget] [--kun=linje,huck,mur,roer,big,fps] [--ud=mappe]
import { mkdirSync, readFileSync } from 'node:fs';
import { open } from './web.mjs';
const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3),
  ud = arg('ud') ?? (process.env.TMPDIR ?? '/tmp') + '/ski/park',
  kun = arg('kun')?.split(','),
  med = (n) => !kun || kun.includes(n);
mkdirSync(ud, { recursive: true });
const { page, log, close } = await open({
  w: 2560,
  h: 1440,
  bane: 'claw',
  url: process.argv.includes('--bygget') ? new URL('../dist/index.html', import.meta.url).href : undefined,
});
page.setDefaultTimeout(300000);
let fejl = 0;
const f = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',') : '-'),
  say = (n, ok, t = '') => {
    if (!ok) fejl++;
    console.log(`${ok ? 'OK  ' : 'FEJL'} ${n.padEnd(30)} ${t}`);
  },
  snap = (n) => page.screenshot({ path: `${ud}/${n}.png` });
const PLAYER =
  'data:text/javascript;base64,' + readFileSync(new URL('./sim/player.mjs', import.meta.url)).toString('base64');
await page.evaluate(async (P) => {
  const g = window.game,
    E = { lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0 };
  window.P = await import(P);
  window.testing = true;
  window.manual = true;
  window.store.data.coach = 9;
  window.ui.menu && window.ui.close();
  g.autoSkarp = false;
  // kører fra et startsted med en simuleret spiller, til slut() siger stop. `tegn` = tegn hvert så mange billeder
  window.koer = (sted, spil, slut, sek = 40, tegn = 6) => {
    const ev = [],
      tag = g.sim.drain ? null : null;
    g.respawn(typeof sted === 'string' ? g.map.spawns.find((s) => s.navn === sted) : sted);
    const draw = g.draw,
      on = (n) => (d) => ev.push({ type: n, ...d });
    let k = 0;
    if (!window.lytter) {
      window.lytter = [];
      for (const n of ['land', 'crash', 'bail', 'rail', 'trick'])
        g.on(n, (d) => window.lytter.push({ type: n, trick: d?.trick ?? d, why: d?.why }));
    }
    window.lytter.length = 0;
    g.draw = function (...a) {
      if (k++ % tegn === 0) draw.apply(this, a);
    };
    g.input.read = () => ({ ...E, ...spil(g.sim) });
    const o = { luft: [], rail: 0, styrt: '' };
    let l = null;
    for (let i = 0; i < sek * 60; i++) {
      g.frame(1 / 60);
      const c = g.sim.ctrl,
        s = -g.sim.rider.com.z;
      if (c.onRail && c.rail) o.rail = Math.max(o.rail, c.rail.s / c.rail.rail.len);
      if (c.onRail) o.form = c.rail?.rail.o.shape;
      if (!c.grounded && !l) l = [s, c.speed];
      if (c.grounded && l) {
        if (s - l[0] > 4) o.luft.push([l[0], s - l[0], l[1]]);
        l = null;
      }
      if (c.crashed) {
        o.styrt = `styrt ved s ${s.toFixed(0)}`;
        break;
      }
      if (slut(g.sim, o)) break;
    }
    g.draw = draw;
    g.draw(g.S, g.fx, 0, 1 / 60);
    o.s = -g.sim.rider.com.z;
    o.trick = g.sim.tricks.last?.text ?? '';
    return o;
  };
}, PLAYER);
const land = `(sim, o) => o.luft.some((q) => q[1] > MIN) && sim.ctrl.landT > 1.1 && sim.ctrl.grounded && !sim.ctrl.onRail`;
const hop = async (navn, sted, kast, min, billede, sek = 12) => {
  const o = await page.evaluate(
    ([sted, kast, land, sek]) => window.koer(sted, kast ? window.P.thrower(...kast) : () => ({}), (0, eval)(land), sek),
    [sted, kast, land.replace('MIN', min), sek],
  );
  say(
    navn,
    !o.styrt && o.luft.some((q) => q[1] > min),
    `${o.trick || '-'}, ${o.luft.map((q) => `${f(q[1], 0)} m`).join(' + ')} i luften${o.styrt ? ', ' + o.styrt : ''}`,
  );
  if (billede) await snap(billede);
  return o;
};
if (med('linje')) {
  const len = await page.evaluate(() => window.game.map.len);
  for (const x of [0, -7.4, 7.4, 14.3, 27, -27]) {
    const o = await page.evaluate(
      ([x, len]) =>
        window.koer(
          { navn: '', x, s: 3 },
          () => ({}),
          (sim) => -sim.rider.com.z > len - 16,
          60,
          30,
        ),
      [x, len],
    );
    say(
      `fra toppen, x ${x}`,
      !o.styrt && o.s > len - 17,
      `${o.luft.length} gange i luften: ${o.luft.map((q) => f(q[1], 0) + ' m').join(', ')}${o.styrt ? ', ' + o.styrt : ''}`,
    );
  }
}
if (med('huck')) {
  await hop('knuckle huck ligeud', 'Knuckle', null, 5);
  await hop('knuckle huck 180', 'Knuckle', ['spin', 0.3, 0.45], 5);
  await hop('knuckle huck 360', 'Knuckle', ['spin', 0.3, 0.7], 6, 'huck360');
}
if (med('mur')) {
  await hop('muren: 360', 'Wall', ['spin', 0.3, 0.45], 10, 'mur360');
  await hop('muren: backflip', 'Wall', ['back', 0.35, 0.55], 10);
  await hop('muren: safety', 'Wall', ['none', 0.2, 0, { grab: 'handR' }], 10);
}
if (med('roer'))
  for (const [navn, n] of [
    ['Medium tube', 'medium'],
    ['Large tube', 'large'],
  ]) {
    const o = await page.evaluate(
      (navn) =>
        window.koer(
          navn,
          () => ({}),
          (sim, o) => o.rail > 0.5 && !sim.ctrl.onRail && sim.ctrl.railT > 1.2 && sim.ctrl.grounded,
          14,
        ),
      navn,
    );
    say(
      `${n} hop til langt rør`,
      !o.styrt && o.form === 'long' && o.rail > 0.93,
      `${o.luft.map((q) => f(q[1], 0) + ' m').join(' + ')} i luften, glidet til ${f(o.rail * 100, 0)} % af røret${o.styrt ? ', ' + o.styrt : ''}`,
    );
    await page.evaluate(
      (navn) =>
        window.koer(
          navn,
          () => ({}),
          (sim, o) => sim.ctrl.onRail && o.rail > 0.45,
          14,
        ),
      navn,
    );
    await snap(`roer_${n}`);
  }
if (med('big')) {
  await hop('det store: 360 safety', 'Big Air', ['spin', 0.3, 0.55, { grab: 'handR' }], 12, 'big360');
  await hop('det store: dobbelt backflip', 'Big Air', ['back', 0.35, 1], 12);
}
if (med('fps'))
  for (const lys of ['formiddag', 'solnedgang', 'nat', 'overskyet']) {
    const r = await page.evaluate(async (lys) => {
      const g = window.game;
      window.manual = false;
      g.input.read = () => ({ lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0 });
      g.setTime(lys);
      g.respawn(g.map.spawns.find((s) => s.navn === 'Knuckle'));
      const D = [];
      let l = performance.now(),
        t0 = l;
      while (performance.now() - t0 < 19000) {
        await new Promise((r) => requestAnimationFrame(r));
        const n = performance.now();
        if (n - t0 > 1000) D.push(n - l);
        l = n;
      }
      D.sort((a, b) => a - b);
      window.manual = true;
      return {
        snit: 1000 / (D.reduce((a, b) => a + b, 0) / D.length),
        p99: 1000 / D[Math.floor(D.length * 0.99)],
        s: -g.sim.rider.com.z,
        styrt: g.sim.ctrl.crashed,
      };
    }, lys);
    say(
      `fart 2560x1440, ${lys}`,
      r.p99 >= 60,
      `${f(r.snit, 0)} billeder/s i snit, 99 % over ${f(r.p99, 0)}, kørt til s ${f(r.s, 0)}`,
    );
    await snap(`lys_${lys}`);
  }
say('ingen fejl i konsollen', !log.length, log.join(' | ').slice(0, 300));
await close();
console.log(fejl ? `${fejl} fejl` : 'parken er i orden');
process.exitCode = fejl ? 1 : 0;
