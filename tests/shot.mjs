// Billeder af et kast: node tests/shot.mjs '{"gear":"ski","spot":"Medium","dir":"back","tau":0.35,"at":[0,1,2]}' ud.png
// Pinden på sneen (butters): "dir":null, "pind":[[fra, til, {"fore":1,"tx":-1}], ...] med tider i sekunder fra start
// Tuck og strakt: "fold":-1 eller 1, "fra":0.3 sekunder efter kanten, og "omgange":2 (slipper, når resten passer) eller "hold":true
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { open } from './web.mjs';
const X = {
    gear: 'ski',
    spot: 'Medium',
    dir: 'back',
    tau: 0.35,
    amp: 1,
    w: 1280,
    h: 720,
    cols: 3,
    ...JSON.parse(process.argv[2] ?? '{}'),
  },
  out = process.argv[3] ?? 'ud.png';
const { page, log, close } = await open({ w: X.w, h: X.h, dpr: X.dpr ?? 1 });
await page.evaluate(() => (window.manual = true)).catch(() => {});
if (log.length) console.log(log.join('\n'));
const dir = (process.env.TMPDIR ?? '/tmp') + '/ski/shot' + process.pid;
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
try {
  await page.evaluate(async (X) => {
    const g = window.game,
      P = await import('/tests/sim/player.mjs');
    window.X = X;
    window.testing = true;
    window.ui?.menu && window.ui.close();
    window.store.data.coach = X.coach ?? 9;
    if (X.look) Object.assign(g.look, structuredClone((await import('/src/render/looks.js')).OUTFITS[X.look]));
    if (X.time) g.setTime(X.time);
    if (X.film) {
      const { EGNE } = await import('/src/render/post.js');
      if (EGNE[X.film]) {
        const fejl = g.post.setEgen(EGNE[X.film].kode);
        if (fejl) throw new Error('shader ' + X.film + ': ' + fejl);
        g.post.look = 'egen';
      } else g.post.look = X.film;
    }
    if (X.tw) Object.assign(g.tw, X.tw);
    g.applyRider(X.gear, false);
    const m = g.sim.terrain.map.spawns.find((s) => s.navn === X.spot) ?? {};
    g.respawn({ ...m, ...(X.sp ?? {}) });
    if (X.view) g.cam.view = X.view;
    if (X.orbit) {
      g.mode = 'play';
      const u = g.draw.bind(g);
      g.draw = (S, F, a, b) => {
        g.orbit.yaw = X.orbit[0];
        g.orbit.pitch = X.orbit[1];
        g.orbit.dist = X.orbit[2];
        return u(S, F, a, b, () => {
          g.focusPoint = null;
          const y = X.orbit[3] ? 0 : Math.atan2(-F[22], -F[24]);
          g.orbit.update(
            X.part !== undefined
              ? g.com
                  .clone()
                  .set(...(X.off ?? [0, 0, 0]))
                  .applyQuaternion(
                    g.camera.quaternion
                      .clone()
                      .set(S[X.part * 7 + 3], S[X.part * 7 + 4], S[X.part * 7 + 5], S[X.part * 7 + 6]),
                  )
                  .add({ x: S[X.part * 7], y: S[X.part * 7 + 1], z: S[X.part * 7 + 2] })
              : g.com,
            (x, z) => g.sim.terrain.visible(x, z),
            y,
          );
        });
      };
    }
    const spil = X.fold ? P.folder(X.dir, X.tau, X.amp, X.fold, X) : X.dir ? P.thrower(X.dir, X.tau, X.amp, X) : null,
      E = { lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0 };
    g.input.read = () => {
      const t = g.sim.time - window.t0;
      return {
        ...E,
        ...(X.inp ?? {}),
        ...(X.wave ? { lean: X.wave[0] * Math.sign(Math.sin((t / X.wave[1]) * Math.PI)) } : {}),
        ...(spil ? spil(g.sim) : {}),
        ...Object.assign({}, ...(X.pind ?? []).filter(([fra, til]) => t >= fra && t < til).map((q) => q[2])),
      };
    };
    window.t0 = g.sim.time;
    window.ev = [];
    g.on('events', (e) => window.ev.push(...e));
    window.air = null;
    window.land = null;
    window.fald = null;
    window.go = (T, ref) => {
      let n = 0;
      const c = () => g.sim.ctrl;
      while (n++ < 3000) {
        if (window.air === null && !c().grounded && c().airT > 0.05) window.air = g.sim.time - c().airT;
        if (
          window.air !== null &&
          window.land === null &&
          window.ev.some((e) => e.type === 'land' && e.trick.air > 0.5)
        )
          window.land = g.sim.time;
        if (!window.fald && c().crashed) window.fald = g.sim.time;
        const now =
          ref === 'air'
            ? window.air === null
              ? -99
              : g.sim.time - window.air
            : ref === 'fald'
              ? window.fald
                ? g.sim.time - window.fald
                : -99
              : ref === 'land'
                ? window.land === null
                  ? -99
                  : g.sim.time - window.land
                : g.sim.time - window.t0;
        if (now >= T) break;
        g.frame(1 / 60);
      }
      return { t: g.sim.time - window.t0, v: c().speed, ph: c().phase };
    };
  }, X);
  const L = [];
  let i = 0;
  for (const at of X.at ?? [0.5, 2, 3]) {
    const [T, ref] = Array.isArray(at) ? at : [at, X.ref ?? 't'];
    const r = await page.evaluate(([T, ref]) => window.go(T, ref), [T, ref]);
    const f = `${dir}/${String(i++).padStart(3, '0')}.png`;
    await page.screenshot({ path: f });
    L.push(f);
    console.log(`${f.split('/').pop()} t ${r.t.toFixed(2)} v ${r.v.toFixed(1)} ${r.ph}`);
  }
  console.log(
    JSON.stringify(
      await page.evaluate(() => ({
        ev: window.ev
          .filter((e) => ['land', 'crash', 'rail', 'bail'].includes(e.type))
          .map((e) => `${e.type} ${e.trick?.text ?? e.why ?? ''}`),
        tri: game.renderer.info.render.triangles,
        calls: game.renderer.info.render.calls,
        px: game.renderer.getDrawingBufferSize(new game.com.constructor()).toArray?.(),
      })),
    ),
  );
  if (L.length === 1) execFileSync('magick', [L[0], out]);
  else execFileSync('magick', ['montage', ...L, '-tile', `${X.cols}x`, '-geometry', X.geo ?? '640x360+4+4', out]);
  rmSync(dir, { recursive: true, force: true });
} catch (e) {
  console.log('FEJL', e.message.slice(0, 1500));
}
if (log.length) console.log([...new Set(log)].slice(0, 6).join('\n'));
await close();
