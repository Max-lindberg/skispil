// Hvor lang tid tager det at starte spillet, og hvor mange hak er der i de første 25 sekunder? node tests/start.mjs ski
import { open } from './web.mjs';
const gears = (process.argv[2] ?? 'ski,board').split(',');
for (const gear of gears) {
  const t0 = Date.now(),
    { page, log, close } = await open({
      w: 1512,
      h: 860,
      synk: true,
      args: process.env.JSF ? ['--no-sandbox', `--js-flags=${process.env.JSF}`] : [],
      url: new URL('../dist/index.html', import.meta.url).href,
    }),
    t1 = Date.now();
  const klar = await page.evaluate(() => performance.now());
  await page.mouse.click(900, 400);
  const r = await page.evaluate(
    (gear) =>
      new Promise((done) => {
        const g = window.game;
        window.testing = true;
        window.ui.menu && window.ui.close();
        window.store.data.coach = 9;
        if (gear !== g.gear) g.applyRider(gear, false);
        g.respawn(g.map.spawns[0]);
        // en spiller, der vrider op og kaster på hvert hop og griber fat undervejs
        const z = { lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0 };
        let thrown = 0,
          n = 0;
        g.input.read = () => {
          const c = g.sim.ctrl,
            l = c.lip,
            i = { ...z };
          if (c.grounded && l?.k.kind === 'kicker') {
            if (l.t > 0.3) {
              if (l.t < 1.2) {
                i.tx = -0.6;
              }
              i.crouch = 1;
            } else i.tx = 0.6;
          } else if (!c.grounded && c.airT > 0.2 && (c.pred?.t ?? 0) > 0.5) i[n % 2 ? 'handL' : 'handR'] = 1;
          if (c.grounded && c.landT < 0.02) n++;
          return i;
        };
        const F = [];
        let last = 0,
          t0 = performance.now(),
          run = 0;
        const each = (t) => {
          if (last && t - last > 25)
            console.warn(
              `HAK ${(t - last).toFixed(0)} ms ved s ${(-g.sim.rider.com.z).toFixed(0)} tid ${last.toFixed(0)}-${t.toFixed(0)}`,
            );
          if (last) F.push([t - last, -g.sim.rider.com.z, g.sim.ctrl.phase]);
          last = t;
          if (g.sim.ctrl.crashed && g.sim.ctrl.crashT > 1.2) {
            g.respawn(g.map.spawns[++run % 4]);
          }
          if (performance.now() - t0 > 25000 || g.sim.rider.com.z < -470) done(F);
          else requestAnimationFrame(each);
        };
        requestAnimationFrame(each);
      }),
    gear,
  );
  const f = (x, d = 1) => x.toFixed(d).replace('.', ','),
    a = r.map((x) => x[0]),
    hak = r.filter((x) => x[0] > 25);
  console.log(
    `${gear}: klar efter ${f((t1 - t0) / 1000)} s (siden selv ${f(klar / 1000)} s). ${a.length} billeder, ${f(1000 / (a.reduce((x, y) => x + y) / a.length), 0)}/s. Hak over 25 ms: ${hak.length}, værst ${f(Math.max(...a))} ms: ${hak
      .slice(0, 12)
      .map((x) => `${f(x[0], 0)} ms ved s ${f(x[1], 0)} (${x[2]})`)
      .join(', ')} `,
  );
  if (process.env.JSF) console.log(log.filter((l) => /HAK/.test(l)).join('\n'));
  await close();
}
