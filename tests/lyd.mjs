// Virker lyden i det rigtige spil? Laver lyden af en railtur, et sving, pudder og stilstand uden højttalere, og en rigtig video med lyd.
// node tests/lyd.mjs          (hvordan en tur lyder, måles i lydlag.mjs, som ikke skal bruge en browser)
import { open } from './web.mjs';
const { page, log, close } = await open({ w: 640, h: 360 });
page.setDefaultTimeout(240000);
await page.evaluate(() => {
  window.manual = true;
  window.testing = true;
  window.ui.menu && window.ui.close();
});
const r = await page.evaluate(async () => {
  const g = window.game,
    R = window.replay,
    out = {},
    zero = { lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0 };
  g.input.read = () => window.inp ?? zero;
  const { Sound, FxSound } = window.lydklasser,
    { grundtone } = await import('/src/lyd/motor.js'),
    roer = g.sim.terrain.rails.find((q) => q.tube),
    a = roer.pts[0],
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
  spor('sving', { navn: 'c', x: -33, s: 172, v: 14 }, 150, (t) => ({ lean: Math.sin((t / 1.7) * Math.PI) }));
  spor(
    'pudder',
    g.map.spawns.find((s) => s.navn === 'Powder'),
    150,
    (t) => ({ lean: 0.7 * Math.sin((t / 1.5) * Math.PI) }),
  );
  spor('stille', { navn: 's', x: -33, s: 8, v: 0 }, 150, () => ({ brake: 1 }));
  spor('rail', { navn: 'r', x: a.x, s: -a.z - 12, v: 7 }, 200, () => ({}));
  const res = { rail: [], top: 0 },
    rms = (d, a, b) => {
      let s = 0;
      for (let i = a; i < b; i++) s += d[i] ** 2;
      return Math.sqrt(s / Math.max(1, b - a));
    },
    lav = async (F, blafrer) => {
      const c = new OfflineAudioContext(2, Math.ceil((F.length / 60) * 48000), 48000),
        s = new FxSound(new Sound(c, 0.8, blafrer));
      F.forEach(([fx, S], i) => s.step(fx, g.sim.terrain, S, i / 60, 1));
      return (await c.startRendering()).getChannelData(0);
    },
    // Slår styrken i fast takt som en rotor? Det største udslag mellem 5 og 30 gange i sekundet: 0 er helt jævnt
    takt = (d) => {
      const n = 240,
        E = Array.from({ length: Math.floor(d.length / n) }, (_, i) =>
          Math.sqrt(d.subarray(i * n, (i + 1) * n).reduce((a, x) => a + x * x, 0) / n),
        ),
        m = E.reduce((a, b) => a + b) / E.length;
      let top = 0;
      for (let f = 5; f <= 30; f += 0.25) {
        let x = 0,
          y = 0;
        E.forEach((e, i) => {
          const v = (e - m) * (1 - Math.cos((2 * Math.PI * i) / E.length)),
            p = (2 * Math.PI * f * i * n) / 48000;
          x += v * Math.cos(p);
          y += v * Math.sin(p);
        });
        top = Math.max(top, (2 * Math.hypot(x, y)) / E.length / m);
      }
      return top;
    };
  res.takt = takt(await lav(out.sving));
  res.taktTil = takt(await lav(out.sving, true));
  for (const [navn, F] of Object.entries(out)) {
    const d = await lav(F);
    for (const q of d) res.top = Math.max(res.top, Math.abs(q));
    if (navn !== 'rail') {
      res[navn] = rms(d, d.length * 0.4, d.length); // det første øjeblik falder han på plads
      continue;
    }
    // styrken ved en tone, målt over 0,1 s
    const styrke = (t, f) => {
      const n = 4800,
        o = Math.floor(t * 48000),
        k = 2 * Math.cos((2 * Math.PI * f) / 48000);
      let a = 0,
        b = 0;
      for (let i = 0; i < n; i++) {
        const q = (d[o + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)) + k * a - b;
        b = a;
        a = q;
      }
      return Math.sqrt(Math.max(0, a * a + b * b - k * a * b)) / n;
    };
    for (let t = 0; t + 0.1 < F.length / 60; t += 0.1) {
      const [fx, S] = F[Math.floor((t + 0.05) * 60)],
        sted = Math.max(0, Math.min(1, (-S[2] - roer.smin) / (roer.smax - roer.smin))),
        f = grundtone(false, roer.len, fx[4] ? sted : 0),
        // rørets toner mod det, der ligger imellem dem
        paa = [2.76, 5.4, 8.93].reduce((q, r) => q + styrke(t, f * r), 0),
        ved = [2.2, 4.1, 7.1].reduce((q, r) => q + styrke(t, f * r), 0);
      res.rail.push([fx[4], paa / Math.max(1e-9, ved)]);
    }
  }
  // en rigtig video af railturen: har den lyd?
  R.enter();
  R.in = R.t1 - 2;
  R.out = R.t1;
  const v = await R.video({ w: 320, h: 180, fps: 30 }),
    lyd = v && (await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(await v.blob.arrayBuffer()));
  res.video = lyd ? rms(lyd.getChannelData(0), 9600, lyd.length - 4800) : 0;
  R.leave();
  return res;
});
const snit = (L) => L.reduce((a, b) => a + b, 0) / Math.max(1, L.length),
  f = (x, d = 2) => x.toFixed(d).replace('.', ','),
  db = (x) => f(20 * Math.log10(Math.max(1e-6, x)), 0) + ' dB',
  paa = snit(r.rail.filter(([q]) => q).map(([, m]) => m)),
  ved = snit(r.rail.filter(([q]) => !q).map(([, m]) => m));
console.log(
  `rail: rørets egne toner er ${f(paa, 1)}x så stærke som dem imellem (før og efter ${f(ved, 1)}x). Sving ${db(r.sving)}, pudder ${db(r.pudder)}, står stille ${db(r.stille)}. Højeste top ${f(r.top)} (1 = overstyrer). Lyden i videoen ${db(r.video)}`,
);
// Tøjets blafren hakker vinden i takt og lyder som en helikopter. En ny spiller skal ikke høre den, og knappen i menuen slår den til
await page.mouse.click(320, 180); // vækker lyden, som et rigtigt klik
const knap = await page.evaluate(() => {
  const foer = window.snd.blafrer;
  window.ui.open('lyd');
  const b = [...document.querySelectorAll('.menu button')].find((q) => q.textContent.includes('Clothes flapping'));
  b?.click();
  window.store.write();
  return { foer, efter: window.snd.blafrer, gemt: JSON.parse(localStorage.getItem('tordenparken-1')).blafrer };
});
console.log(
  `helikopter: vinden slår ${f(r.takt)} i takt (0 = jævn) og ${f(r.taktTil)} med blafrende tøj. Fra start ${knap.foer ? 'TIL' : 'fra'}, efter et klik i menuen ${knap.efter && knap.gemt ? 'til og gemt' : 'IKKE TIL'}`,
);
const ok =
  r.takt < 0.15 &&
  r.taktTil < 0.15 && // tøjet i den nye motor slår aldrig i fast takt
  knap.foer === false &&
  knap.efter === true &&
  knap.gemt === true &&
  paa > 1.6 * ved &&
  r.sving > 3 * r.stille &&
  r.pudder > 2 * r.stille &&
  r.top < 1 &&
  r.video > 0.01 &&
  !log.length;
console.log(ok ? 'OK' : 'FEJL', log.slice(0, 3).join(' / '));
await close();
process.exitCode = ok ? 0 : 1;
