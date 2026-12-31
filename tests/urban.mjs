// Urban film i replay, i det rigtige spil: klippes turen, kan han ses i alle klip, går noget gennem linsen, følger klippene spillerens egen sang, kan videoen laves,
// og er alt, som det var, når filmen lukkes?
// node tests/urban.mjs [--bygget]
import { newSim, run, thrower } from './sim/lib.mjs';
import { BANER } from '../src/core/baner.js';
import { FX, readFx } from '../src/render/spray.js';
import { defaultRider } from '../src/core/sim.js';
import { open } from './web.mjs';

let bad = 0;
const say = (n, ok, t = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'FEJL'} ${n.padEnd(34)} ${t}`);
};

// ---- en tur med to hop lige efter hinanden
const map = BANER.bjerg,
  sim = newSim({ map }),
  L = [];
let hop = 0;
for (const [sted, dir] of [
  ['Middle Jumps', 'spin'],
  ['Last Tables', 'back'],
]) {
  sim.respawn(map.spawns.find((s) => s.navn === sted) ?? map.spawns[1]);
  let ned = null;
  const ev = run(sim, 9, thrower(dir, 0.3, 0.6, { grab: 'handR' }), {
    each: (s) => L.push(Float32Array.from(s.snapshot()), readFx(s, new Float32Array(FX.N))),
    stop: (s, t, e) => {
      if (ned === null && e.some((q) => q.type === 'land' && q.trick.air > 0.6)) ned = t;
      return ned !== null && t > ned + 1.6;
    },
  });
  hop += ev.filter((e) => e.type === 'land' && e.trick.air > 0.6).length;
}
const ns = L[0].length,
  W = ns + FX.N,
  D = new Float32Array((L.length / 2) * W);
L.forEach((a, i) => {
  if (i % 2) a[0] = 50 + (i >> 1) / 60; // ét ur gennem begge løb
  D.set(a, (i >> 1) * W + (i % 2 ? ns : 0));
});
const tur = JSON.stringify({
  format: 'skispil-replay',
  version: 1,
  gear: 'ski',
  rider: defaultRider('ski'),
  look: null,
  map,
  ns,
  keys: [],
  data: Buffer.from(D.buffer).toString('base64'),
});
say('turen', hop === 2, `${(L.length / 120).toFixed(1)} s med ${hop} hop`);

// ---- en sang, vi kender: 101 slag i minuttet, stortromme på 1 og 3, lilletromme på 2 og 4, og efter otte takter kommer bassen
const BPM = 101,
  HZ = 44100,
  sek = 60,
  wav = Buffer.alloc(44 + sek * HZ * 2);
{
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + sek * HZ * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(HZ, 24);
  wav.writeUInt32LE(HZ * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(sek * HZ * 2, 40);
  let sd = 5;
  const stoej = () => (sd = (sd * 16807) % 2147483647) / 1073741823.5 - 1,
    slag = 60 / BPM;
  for (let i = 0; i < sek * HZ; i++) {
    const t = i / HZ - 0.31,
      n = Math.floor(t / slag),
      u = t - n * slag,
      h = (t / slag) * 2,
      hu = ((h - Math.floor(h)) * slag) / 2;
    let v = 0;
    if (t >= 0) {
      if (n % 2 === 0) v += Math.sin(2 * Math.PI * (52 * u + 5 * (1 - Math.exp(-u * 40)))) * Math.exp(-u * 9) * 0.6;
      else v += stoej() * Math.exp(-u * 22) * 0.4;
      v += stoej() * Math.exp(-hu * 90) * 0.12;
      if (n >= 32) v += Math.sin(2 * Math.PI * 46 * t) * 0.28;
    }
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32000), 44 + i * 2);
  }
}

const { page, log, close } = await open({
  w: 960,
  h: 540,
  bane: 'egen',
  url: process.argv.includes('--bygget') ? new URL('../dist/index.html', import.meta.url).href : undefined,
});
page.setDefaultTimeout(600000);
try {
  await page.evaluate(() => {
    window.manual = true;
    window.testing = true;
    window.ui.menu && window.ui.close();
    window.store.data.coach = 9;
    window.game.autoSkarp = false;
    for (let i = 0; i < 30; i++) window.step(1 / 60);
  });
  /** Det, der skal være ens før og efter. */
  const spor = () =>
    page.evaluate(() => {
      const g = window.game,
        w = g.world;
      return {
        lys: g.time0,
        sol: w.sun.color.toArray().map((x) => +x.toFixed(4)),
        si: +w.sun.intensity.toFixed(4),
        skov: w.skov.gruppe.visible,
        fjeld: w.fjeld.net.visible,
        maling: w.snow.uniforms.uMaling.value,
        noegle: !!w.noegle,
        film: !!g.post.filmlook,
        stoev: [...g.spray.korn.u.uE.value, ...g.spray.korn.u.uSun.value].map((x) => +x.toFixed(4)), // lyset på sneen i luften (spray-lys.js)
        by: !!w.byen?.gruppe.visible,
      };
    });
  await page.evaluate((t) => {
    window.rui.open();
    const o = JSON.parse(t);
    o.look = window.game.look;
    window.replay.fromFile(o);
    window.rui.sync();
    for (let i = 0; i < 5; i++) window.step(1 / 60);
  }, tur);
  const foer = await spor();

  // ---- klipningen
  const klip = () =>
    page.evaluate(() =>
      window.replay.film.klip.map((k) => [k.f0, k.f1, k.r0, k.navn ?? '', k.pris ?? 0, k.trick ? 1 : 0, k.tekst ?? '']),
    );
  await page.evaluate(() => window.rui.mode('film'));
  const K = await klip(),
    start = await page.evaluate(() => {
      const F = window.replay.film,
        ud = {
          musik: !!F.musik,
          spiller: window.replay.playing,
          tid: F.tid,
          toej: !!window.game.view.fin.geo,
          tekster: F.tekst.L?.size,
        };
      window.step(1 / 60);
      return { ...ud, shadere: window.game.renderer.info.programs.length };
    });
  say('begynder med musikken', start.musik && start.spiller && start.tid === 0);
  say(
    'tøj og tekster lavet på forhånd',
    start.toej && start.tekster === new Set(K.map((k) => k[6]).filter(Boolean)).size,
    `${start.tekster} tekster`,
  );
  say(
    'filmen er klippet',
    K.length >= 8 && K.filter((k) => k[5]).length === 2,
    `${K.length} klip, ${K.at(-1)[1].toFixed(1)} s, ${K.filter((k) => k[5]).length} tricks`,
  );
  say('uden huller', K.every((k, i) => !i || Math.abs(k[0] - K[i - 1][1]) < 1e-6) && K[0][0] === 0);
  say(
    'klip på slagene',
    K.every((k) => Math.abs(k[0] / (60 / 88) - Math.round(k[0] / (60 / 88))) < 1e-3),
    '88 slag i minuttet',
  );
  say('titel og slutning', K.some((k) => k[6] === 'titel') && K.at(-1)[6] === 'slut');
  const knapper = await page.evaluate(() =>
    [...document.querySelectorAll('.rp .ctl button, .rp .ctl select, .rp .ctl label')]
      .filter((b) => b.offsetParent)
      .map((b) => b.textContent.trim()),
  );
  say(
    'kun de knapper, der virker',
    ['New cut', 'Music', 'Your song', 'City at night', 'Make video'].every((k) => knapper.includes(k)) &&
      !['1×', 'Zoom', 'Fisheye', 'Look at the rider'].some((k) => knapper.includes(k)),
    knapper.join(', '),
  );
  say(
    'klippene på tidslinjen',
    (await page.evaluate(
      () => [...document.querySelectorAll('.rp .bar .kl')].filter((k) => k.getBoundingClientRect().height > 5).length,
    )) ===
      K.length - 1,
  );
  const inde = await spor();
  say('by og nat', inde.by && inde.film && !inde.skov && !inde.fjeld);

  // ---- hele filmen, fem billeder i sekundet: hvor er han på skærmen, og hvor tæt kommer ski og krop på linsen?
  const gaa = () =>
    page.evaluate(() => {
      const g = window.game,
        R = window.replay,
        F = R.film,
        S = R.spor,
        ud = { naer: 9, under: 0, vaek: [], nan: 0, n: 0, sort: 0 },
        c = document.createElement('canvas'),
        x = c.getContext('2d', { willReadFrequently: true });
      c.width = 48;
      c.height = 27;
      R.playing = false;
      F.til(0);
      for (let f = 0; f < F.len; f += 0.1) {
        F.billede(f, 0.1, {});
        const k = F.klip[F.ved(f)];
        if (k.sort) break;
        const p = g.camera.position,
          t = R.time;
        ud.n++;
        if (!Number.isFinite(p.x + p.y + p.z + g.camera.quaternion.x)) ud.nan++;
        for (let q = 0; q < 24; q++) {
          const b = S.krop(t, q);
          ud.naer = Math.min(ud.naer, Math.hypot(b[0] - p.x, b[1] - p.y, b[2] - p.z));
        }
        if (p.y < S.sne(p.x, p.z)) ud.under++;
        if (k.navn !== 'lygte') {
          const m = S.glat(t, 0.05),
            v = p.clone().set(m.x, m.y, m.z).sub(p),
            l = v.length(),
            u = p.clone().set(0, 0, -1).applyQuaternion(g.camera.quaternion);
          const w = (Math.acos(Math.min(1, v.dot(u) / l)) * 180) / Math.PI;
          if (w > (k.glas ? 50 : g.camera.fov * 0.6)) ud.vaek.push(`${k.navn} ${f.toFixed(1)}`);
        }
        x.drawImage(g.canvas, 0, 0, 48, 27);
        const d = x.getImageData(0, 0, 48, 27).data;
        let s = 0;
        for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
        if (s / (d.length * 0.75) < 6 && !k.ud) ud.sort++;
      }
      return ud;
    });
  const v = await gaa();
  say('kameraet har altid et sted at være', !v.nan && !v.under, `${v.n} billeder`);
  say('intet går gennem linsen', v.naer > 0.3, `nærmest ${v.naer.toFixed(2)} m`);
  say('han er i billedet', v.vaek.length === 0, v.vaek.slice(0, 4).join(', '));
  say('ingen sorte billeder', v.sort === 0, `${v.sort}`);
  const shadere = await page.evaluate(() => window.game.renderer.info.programs.length);
  say('intet oversættes midt i filmen', shadere === start.shadere, `${start.shadere} og ${shadere} shadere`);

  // ---- en ny klipning er anderledes, og den samme er altid ens
  const noegle = (A) => A.map((k) => [k[2].toFixed(3), k[3]].join()).join('|'),
    igen = await page.evaluate(() => window.replay.film.lav()).then(klip);
  say('samme klipning to gange', noegle(igen) === noegle(K));
  await page.evaluate(() => window.rui.klipOm());
  const ny = await klip();
  say('New cut er en ny film', noegle(ny) !== noegle(K), `${ny.length} klip`);

  // ---- spillerens egen sang
  const s = await page.evaluate(async (b64) => {
    const t0 = performance.now();
    await window.rui.sang(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer, 'my song.wav');
    const F = window.replay.film,
      m = await F.musikKlar;
    return {
      ms: performance.now() - t0,
      bpm: F.sang?.bpm,
      et: F.sang?.takter[0][0],
      start: m.start,
      trick: F.klip.find((k) => k.trick).f0,
      sek: m.buffer.duration,
      len: F.len,
      knap: window.rui.sangB.textContent,
    };
  }, wav.toString('base64'));
  const S = await klip(),
    b = 60 / BPM;
  say('tempoet i en sang', Math.abs(s.bpm - BPM) < 0.15, `${s.bpm?.toFixed(2)} mod ${BPM}, ${s.ms.toFixed(0)} ms`);
  const ud = (((s.et - 0.31) % (4 * b)) + 4 * b) % (4 * b);
  say('et-slaget', Math.min(ud, 4 * b - ud) < 0.045, `${(Math.min(ud, 4 * b - ud) * 1000).toFixed(0)} ms fra`);
  say(
    'klippene følger sangen',
    S.every((k) => Math.abs(k[0] / b - Math.round(k[0] / b)) < 0.02),
    `${S.length} klip`,
  );
  const drop = s.start + s.trick - (0.31 + 32 * b);
  say('første trick, hvor bassen kommer', Math.abs(drop) < 0.08, `${(drop * 1000).toFixed(0)} ms fra`);
  say('knappen', s.knap === 'Remove song', s.knap);
  await page.evaluate(() => window.rui.sang(null));
  say('og spillets eget beat igen', Math.abs((await page.evaluate(() => window.replay.film.slag)) - 60 / 88) < 1e-9);
  const daarlig = await page.evaluate(async () => {
    await window.rui.sang(new ArrayBuffer(64), 'broken.mp3');
    return [
      window.replay.film.sang === null,
      document.querySelector('#ui').textContent.includes('Could not read that sound file'),
    ];
  });
  say('en fil, der ikke er lyd', daarlig[0] && daarlig[1]);

  // ---- går noget galt, skal der stadig være et replay at se
  const noed = await page.evaluate(async () => {
    const R = window.replay,
      F = R.film,
      P = OfflineAudioContext.prototype,
      tegn = P.startRendering,
      ud = {};
    P.startRendering = () => new Promise(() => {}); // musikken bliver aldrig færdig
    const t0 = performance.now();
    await window.rui.klipOm();
    Object.assign(ud, { ventet: performance.now() - t0, begyndt: R.playing });
    P.startRendering = tegn;
    window.rui.mode('follow');
    F.lav = () => {
      throw new Error('klipningen fejler med vilje');
    };
    await window.rui.mode('film');
    Object.assign(ud, {
      mode: R.mode,
      by: window.game.world.byen.gruppe.visible,
      besked: document.querySelector('#ui').textContent.includes('Could not cut this film'),
    });
    delete F.lav;
    await window.rui.mode('film');
    return { ...ud, igen: R.mode, klip: F.klip.length };
  });
  say(
    'uden musik begynder filmen alligevel',
    noed.begyndt && noed.ventet < 12000,
    `efter ${(noed.ventet / 1000).toFixed(1)} s`,
  );
  say(
    'fejler klipningen, er replayet der',
    noed.mode === 'follow' && !noed.by && noed.besked && noed.igen === 'film' && noed.klip > 7,
  );

  // ---- i rigtig tid med lyd: står billedet stille i 0,9 s, skal klippene stadig ligge på slagene bagefter
  await page.mouse.click(480, 60); // lyden vågner først ved et tryk
  const synk = await page.evaluate(async () => {
    const R = window.replay,
      F = R.film,
      vent = (ms) => new Promise((ok) => setTimeout(ok, ms)),
      { ctx } = R.sound.s;
    for (let i = 0; i < 40 && ctx.state !== 'running'; i++) await vent(50);
    window.manual = false;
    R.playing = true;
    F.til(0);
    const c0 = ctx.currentTime,
      bag = () => ctx.currentTime - c0 - F.tid;
    for (let i = 0; i < 160 && ctx.currentTime - c0 < 1; i++) await vent(50); // på en travl maskine kommer lydens ur sent i gang
    await vent(300);
    const foer = bag();
    for (const t = performance.now(); performance.now() - t < 900;);
    await vent(900);
    const ud = {
      skred: bag() - foer,
      nu: ctx.currentTime - F.nul - (ctx.outputLatency || 0) - F.tid,
      ur: ctx.currentTime - c0,
    };
    window.manual = true;
    R.playing = false;
    window.step(1 / 60);
    return ud;
  });
  say(
    'klippene følger musikken efter et hak',
    synk.ur > 2.5 && Math.abs(synk.skred) < 0.13 && Math.abs(synk.nu) < 0.13,
    `skred ${(synk.skred * 1000).toFixed(0)} ms under hakket, og er nu ${(synk.nu * 1000).toFixed(0)} ms bagud`,
  );

  // ---- videoen
  const f = await page.evaluate(async () => {
    const F = window.replay.film,
      len = F.klip.at(-1).f1;
    const v = await window.replay.video({ w: 360, h: 640, fps: 30 }),
      a = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await v.blob.arrayBuffer());
    let top = 0,
      s = 0;
    for (let c = 0; c < 2; c++) for (const x of a.getChannelData(c)) ((top = Math.max(top, Math.abs(x))), (s += x * x));
    return {
      mb: v.blob.size / 1e6,
      frames: v.frames,
      len,
      lyd: a.duration,
      top,
      rms: Math.sqrt(s / a.length / 2),
      codec: `${v.codec}/${v.acodec}`,
    };
  });
  say(
    'lodret video',
    f.frames >= Math.floor(f.len * 30) - 1 && f.mb > 0.3,
    `${f.frames} billeder, ${f.mb.toFixed(1)} MB, ${f.codec}`,
  );
  say('lyden i videoen', f.rms > 0.03 && f.top < 1, `højeste ${f.top.toFixed(2)}, i snit ${f.rms.toFixed(2)}`);

  // ---- lukket igen: alt er, som det var
  const net = () => page.evaluate(() => ({ ...window.game.renderer.info.memory }));
  // luk midt i et trick, hvor arbejdslampen er tændt. Lukkes der i et mørkt klip, kan snerøgens farve hænge ved, uden at det ses her
  const taendt = await page.evaluate(() => {
    const F = window.replay.film,
      k = F.klip.find((q) => q.trick && q.lampe);
    F.til(k.f0 + 0.3);
    window.replay.playing = true;
    for (let i = 0; i < 3; i++) window.step(1 / 60);
    return !!window.game.world.noegle;
  });
  say('lukkes med lampen tændt', taendt);
  await page.evaluate(() => (window.rui.mode('follow'), window.step(1 / 60), window.step(1 / 60)));
  const efter = await spor();
  say(
    'lyset og parken er tilbage',
    JSON.stringify(efter) === JSON.stringify(foer),
    JSON.stringify(efter) === JSON.stringify(foer) ? '' : `${JSON.stringify(foer)} blev ${JSON.stringify(efter)}`,
  );
  const m0 = await net();
  for (let i = 0; i < 3; i++)
    await page.evaluate(async () => {
      await window.rui.mode('film');
      for (let i = 0; i < 4; i++) window.step(1 / 60);
      window.rui.mode('follow');
      window.step(1 / 60);
    });
  const m1 = await net();
  say(
    'ingen læk',
    m1.geometries <= m0.geometries + 2 && m1.textures <= m0.textures + 2,
    `${m0.geometries} til ${m1.geometries} net, ${m0.textures} til ${m1.textures} billeder`,
  );
  const spil = await page.evaluate(() => {
    window.rui.close();
    for (let i = 0; i < 30; i++) window.step(1 / 60);
    return [window.game.mode, window.game.post.glas ?? null];
  });
  say('og man kan køre videre', spil[0] === 'play' && !spil[1], spil[0]);
} catch (e) {
  say('prøven løb igennem', false, e.message.slice(0, 1500));
}
const fejl = log.filter((l) => !/GPU stall|AudioContext|med vilje/.test(l));
say('ingen fejl i konsollen', fejl.length === 0, fejl.slice(0, 3).join('\n').slice(0, 1500));
await close();
console.log(bad ? `\n${bad} fejl` : '\nUrban film: alt i orden');
process.exitCode = bad ? 1 : 0;
