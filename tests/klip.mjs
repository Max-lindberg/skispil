// Laver en video af en tur med fast styring, billede for billede, så den er jævn uanset hvor travl maskinen er.
// node tests/klip.mjs '{"gear":"ski","look":"steez","time":"solnedgang","view":"follow","plan":[[0,{}],[2,{"lean":0.5}]],"sek":10}' ud.mp4 [index.html]
// plan = [tid, styring] i sekunder. "kast" = {"dir":"spin","tau":0.3,"amp":0.4,"grab":"handL","ga":0.12,"gb":0.42,"lean":0,"fore":0} bruges, når næste kicker nærmer sig.
// Tuck og strakt: "kast" med "fold":-1 eller 1, "fra":0.3 sekunder efter kanten, og "omgange":2 (slipper, når resten passer) eller "hold":true
// "kast" må også være en liste. Så bruges de ét for ét, efterhånden som han kommer til hoppene.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { open } from './web.mjs';
const X = {
    gear: 'ski',
    look: 'steez',
    time: 'formiddag',
    view: 'follow',
    spot: 'Large',
    sp: {},
    plan: [[0, {}]],
    kast: null,
    sek: 10,
    w: 1280,
    h: 720,
    fps: 60,
    ...JSON.parse(process.argv[2] ?? '{}'),
  },
  ud = process.argv[3] ?? 'klip.mp4',
  fil = process.argv[4];
const PLAYER =
  'data:text/javascript;base64,' + readFileSync(new URL('./sim/player.mjs', import.meta.url)).toString('base64');
const { page, log, close } = await open({
  w: X.w,
  h: X.h,
  url: fil ? (fil.startsWith('/') ? 'file://' + fil : fil) : undefined,
});
await page.evaluate(
  async ({ X, P }) => {
    window.testing = true;
    window.ui.menu && window.ui.close();
    window.store.data.coach = 9;
    window.manual = true;
    window.P = await import(P);
    const g = window.game,
      { OUTFITS } = await import('/src/render/looks.js').catch(() => ({}));
    if (OUTFITS?.[X.look]) g.look = structuredClone(OUTFITS[X.look]);
    g.setTime(X.time);
    g.applyRider(X.gear, false);
    while (g.sim.rider.paaVej) await new Promise((r) => setTimeout(r, 30));
    g.cam.view = X.view;
    g.respawn({ ...(g.map.spawns.find((s) => s.navn === X.spot) ?? {}), ...X.sp });
    document.querySelector('.hud')?.remove();
    const E = { lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0 },
      KK = [].concat(X.kast ?? []),
      lav = (K) =>
        K.fold
          ? window.P.folder(K.dir, K.tau ?? 0.3, K.amp ?? 0.4, K.fold, K)
          : window.P.thrower(K.dir, K.tau ?? 0.3, K.amp ?? 0.4);
    let K = KK.shift(),
      spil = K ? lav(K) : null;
    window.logK = [];
    const t0 = g.sim.time;
    g.input.read = () => {
      const s = g.sim,
        c = s.ctrl,
        t = s.time - t0,
        p = X.plan.filter((q) => q[0] <= t).at(-1)?.[1] ?? {};
      let i = { ...E, ...p };
      if (spil?.state() === 'done' && KK.length) ((K = KK.shift()), (spil = lav(K)));
      if (spil) {
        const q = spil(s, t),
          st = spil.state();
        if (st !== 'wait' && st !== 'done') i = { ...E, ...q };
        else if (c.lip?.t < 1.4) i = { ...E, ...q, lean: 0 };
        if (st === 'throw' && !c.grounded && K.grab && c.airT > (K.ga ?? 0.12) && (c.pred?.t ?? 9) > (K.gb ?? 0.42)) {
          i[K.grab] = 1;
          i.lean = K.lean ?? 0;
          i.fore = K.fore ?? 0;
        }
      }
      return i;
    };
    g.on?.('events', (e) => {
      for (const z of e)
        if (['land', 'crash', 'grab'].includes(z.type))
          window.logK.push([+(g.sim.time - t0).toFixed(2), z.type, z.why ?? z.trick?.text ?? z.name ?? '']);
    });
    for (let i = 0; i < 6; i++) g.frame(1 / 60);
  },
  { X, P: PLAYER },
);
const ff = spawn(
    process.env.FFMPEG ?? 'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-framerate',
      String(X.fps),
      '-c:v',
      'mjpeg',
      '-i',
      '-',
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '19',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      ud,
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  ),
  slut = new Promise((r) => ff.on('close', r)),
  N = Math.round(X.sek * X.fps);
for (let i = 0; i < N;) {
  const n = Math.min(12, N - i),
    B = await page.evaluate(
      async ({ n, fps }) => {
        const O = [];
        for (let i = 0; i < n; i++) {
          window.game.frame(1 / fps);
          O.push(window.game.canvas.toDataURL('image/jpeg', 0.93).slice(23));
        }
        return O;
      },
      { n, fps: X.fps },
    );
  for (const b of B) if (!ff.stdin.write(Buffer.from(b, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
  i += n;
}
ff.stdin.end();
const kode = await slut;
console.log(
  ud,
  kode
    ? 'FFMPEG FEJL ' + kode
    : log.includes('blev aldrig klar')
      ? 'FEJL: siden blev aldrig klar, så videoen viser intet'
      : 'ok',
  JSON.stringify(await page.evaluate(() => window.logK)),
  log.slice(0, 2).join(' / '),
);
await close();
process.exitCode = kode ? 1 : 0;
