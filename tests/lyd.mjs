// Kan man høre forskel? Laver lyden af en railtur og et sving uden højttalere, og måler styrken i hvert lag.
// node tests/lyd.mjs
import { open } from './web.mjs';
const { page, log, close } = await open({ w: 640, h: 360 });
await page.evaluate(() => {
  window.manual = true;
  window.testing = true;
  window.ui.menu && window.ui.close();
});
const r = await page.evaluate(async () => {
  const g = window.game,
    R = window.replay,
    out = {};
  g.input.read = () => window.inp ?? { lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0 };
  const zero = { lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0 };
  const { Sound, FxSound } = window.lydklasser,
    a = g.sim.terrain.rails[4].pts[0],
    spor = (navn, sp, n, f) => {
      R.clear();
      g.respawn(sp);
      const F = [];
      for (let i = 0; i < n; i++) {
        window.inp = { ...zero, ...f(i / 60) };
        g.frame(1 / 60);
        F.push([Float32Array.from(g.fx), Float32Array.from(g.S)]);
      }
      out[navn] = F;
    };
  spor('rail', { navn: 'r', x: a.x, s: -a.z - 12, v: 7 }, 200, () => ({}));
  spor('sving', { navn: 'c', x: -33, s: 172, v: 14 }, 150, (t) => ({ lean: Math.sin((t / 1.7) * Math.PI) }));
  spor(
    'pudder',
    g.map.spawns.find((s) => s.navn === 'Powder'),
    150,
    (t) => ({ lean: 0.7 * Math.sin((t / 1.5) * Math.PI) }),
  );
  spor('stille', { navn: 's', x: -33, s: 8, v: 0 }, 20, () => ({ brake: 1 }));
  const res = {};
  for (const [navn, F] of Object.entries(out)) {
    const c = new OfflineAudioContext(1, Math.ceil((F.length / 60) * 48000), 48000),
      s = new FxSound(new Sound(c, 0.8));
    F.forEach(([fx, S], i) => s.step(fx, g.sim.terrain, S, i / 60, 1));
    const d = (await c.startRendering()).getChannelData(0);
    // styrke i smalle bånd med Goertzel, målt hvert 0,1 s
    const band = (t, f) => {
        const n = 2400,
          o = Math.floor(t * 48000),
          w = (2 * Math.PI * f) / 48000,
          k = 2 * Math.cos(w);
        let a = 0,
          b = 0;
        for (let i = 0; i < n; i++) {
          const q = (d[o + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)) + k * a - b;
          b = a;
          a = q;
        }
        return Math.sqrt(Math.max(0, a * a + b * b - k * a * b)) / n;
      },
      rms = (t) => {
        let s = 0;
        const o = Math.floor(t * 48000);
        for (let i = 0; i < 4800; i++) s += (d[o + i] ?? 0) ** 2;
        return Math.sqrt(s / 4800);
      };
    res[navn] = [];
    for (let t = 0; t + 0.1 < F.length / 60; t += 0.1) {
      const fx = F[Math.floor((t + 0.05) * 60)][0];
      const m = [318, 702, 1187, 1893].map((q) => band(t, q * (0.94 + fx[2] * 0.007))).reduce((x, y) => x + y),
        u = [450, 930, 1530, 2350].map((q) => band(t, q)).reduce((x, y) => x + y);
      res[navn].push({ t, rail: fx[4], fart: fx[2], rms: rms(t), metal: m / Math.max(1e-9, u), klip: 0 });
    }
    let pk = 0;
    for (const q of d) pk = Math.max(pk, Math.abs(q));
    res[navn].top = pk;
    res[navn + '_top'] = pk;
  }
  return res;
});
const snit = (l, k) => l.reduce((a, b) => a + b[k], 0) / Math.max(1, l.length),
  f = (x, d = 2) => x.toFixed(d).replace('.', ','),
  db = (x) => f(20 * Math.log10(Math.max(1e-6, x)), 0) + ' dB',
  on = r.rail.filter((q) => q.rail),
  off = r.rail.filter((q) => !q.rail);
console.log(
  `rail: ${on.length / 10} s på railet, metaltoner ${f(snit(on, 'metal'), 1)}x så stærke som tonerne imellem (før og efter ${f(snit(off, 'metal'), 1)}x), styrke ${db(snit(on, 'rms'))} mod ${db(snit(off, 'rms'))}`,
);
console.log(
  `sving ${db(snit(r.sving, 'rms'))}, pudder ${db(snit(r.pudder, 'rms'))}, står stille ${db(snit(r.stille, 'rms'))}. Højeste top ${f(Math.max(r.rail_top, r.sving_top, r.pudder_top))} (1 = overstyrer)`,
);
const ok =
  snit(on, 'metal') > 1.6 * snit(off, 'metal') &&
  snit(r.sving, 'rms') > 3 * snit(r.stille, 'rms') &&
  Math.max(r.rail_top, r.sving_top, r.pudder_top) < 1;
console.log(ok ? 'OK' : 'FEJL', log.slice(0, 3).join(' / '));
await close();
process.exitCode = ok ? 0 : 1;
