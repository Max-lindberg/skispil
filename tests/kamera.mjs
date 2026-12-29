// Hvor roligt er billedet? Kører samme tur og måler, hvor meget kameraet rykker (ændring i acceleration og drejning) i hvert kamera. node tests/kamera.mjs [index.html]
import { open } from './web.mjs';
import { readFileSync } from 'node:fs';
const fil = process.argv[2] ?? new URL('../dist/index.html', import.meta.url).href,
  f = (x, d = 2) => x.toFixed(d).replace('.', ','),
  PLAYER =
    'data:text/javascript;base64,' + readFileSync(new URL('./sim/player.mjs', import.meta.url)).toString('base64');
const { page, log, close } = await open({ w: 640, h: 360, url: fil.startsWith('/') ? 'file://' + fil : fil });
await page.mouse.click(400, 200);
await page.evaluate(async (P) => {
  window.testing = true;
  window.ui.menu && window.ui.close();
  window.store.data.coach = 9;
  window.manual = true;
  window.P = await import(P);
}, PLAYER);
for (const view of ['follow', 'close', 'film']) {
  const r = await page.evaluate((view) => {
    const g = window.game;
    if (view === 'film' && !/film/.test(g.cam.update.toString())) return null;
    g.cam.view = view;
    g.applyRider('ski', false);
    g.respawn(g.map.spawns.find((s) => s.navn === 'Large'));
    const spil = window.P.thrower('spin', 0.28, 0.45),
      E = { lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0 };
    const rd = g.input.read;
    g.input.read = () => ({ ...E, ...spil(g.sim) });
    const pos = [],
      dir = [],
      ryt = [],
      C = g.camera,
      v = g.com.clone();
    for (let i = 0; i < 60 * 9; i++) {
      g.frame(1 / 60);
      pos.push(C.position.toArray());
      dir.push(C.getWorldDirection(v).toArray());
      const q = g.com.clone().project(C);
      ryt.push([q.x, q.y]);
    }
    g.input.read = rd;
    const d = (A) => A.slice(1).map((a, i) => a.map((x, k) => (x - A[i][k]) * 60)),
      len = (a) => Math.hypot(...a),
      rms = (A) => Math.sqrt(A.reduce((s, a) => s + len(a) ** 2, 0) / A.length),
      n = 60;
    const a2 = d(d(pos.slice(n))),
      w = d(dir.slice(n));
    return { ryk: rms(d(a2)), max: Math.max(...a2.map(len)), drej: rms(d(w)) * 57.3, hop: rms(d(ryt.slice(n))) };
  }, view);
  if (r)
    console.log(
      `${view.padEnd(7)} kameraets ryk ${f(r.ryk, 0)} m/s³, største acceleration ${f(r.max, 0)} m/s², uro i drejningen ${f(r.drej, 0)}°/s², rytteren flytter sig ${f(r.hop)} skærme/s`,
    );
}
console.log(log.length ? log.slice(0, 2).join(' / ') : 'ingen fejl');
await close();
