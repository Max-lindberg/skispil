// Hovedprøven: det rigtige spil i Chrome, 2560x1440, i realtid, styret gennem en simuleret PS4-controller.
// node tests/spil.mjs [--skaerm] [--gear=ski] [--lys=nat] [--kun=ski,board,rails,fps,...]    Billeder lægges i $TMPDIR/ski/spil
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { andele, gpuTid } from './gpubrug.mjs';
import { open } from './web.mjs';
const foer = new Set(gpuTid().keys()); // programmer, der brugte grafikkortet, før prøven begyndte
const udstyr = process.argv.find((a) => a.startsWith('--gear='))?.slice(7),
  med = (g) => !udstyr || g === udstyr; // --gear=ski springer snowboardet over
const kun = process.argv
    .find((a) => a.startsWith('--kun='))
    ?.slice(6)
    .split(','),
  W = 2560,
  H = 1440,
  dir = (process.env.TMPDIR ?? '/tmp') + '/ski/spil';
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const PADS = () => {
  const p = {
    id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)',
    index: 0,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 18 }, () => ({ value: 0, pressed: false })),
    vibrationActuator: {
      n: 0,
      playEffect() {
        this.n++;
        return Promise.resolve('complete');
      },
    },
  };
  window.__pad = p;
  navigator.getGamepads = () => [p, null, null, null];
  window.__press = async (i, ms = 90) => {
    p.buttons[i] = { value: 1, pressed: true };
    await new Promise((r) => setTimeout(r, ms));
    p.buttons[i] = { value: 0, pressed: false };
    await new Promise((r) => setTimeout(r, 60));
  };
};
const bygget = process.argv.includes('--bygget'); // prøv den færdige fil fra disken i stedet for kildekoden
const { page, log, close } = await open({
  w: W,
  h: H,
  head: process.argv.includes('--skaerm'),
  init: PADS,
  url: bygget ? new URL('../dist/index.html', import.meta.url).href : undefined,
});
const PLAYER =
  'data:text/javascript;base64,' + readFileSync(new URL('./sim/player.mjs', import.meta.url)).toString('base64');
let ok = 0,
  bad = 0;
const res = [],
  f = (x, d = 1) => (typeof x === 'number' && Number.isFinite(x) ? x.toFixed(d).replace('.', ',') : String(x));
const say = (navn, good, tekst) => {
    good ? ok++ : bad++;
    res.push({ navn, good, tekst });
    console.log(`${good ? 'OK  ' : 'FEJL'} ${navn.padEnd(30)} ${tekst}`);
  },
  on = (k) => !kun || kun.includes(k),
  snap = (n) => page.screenshot({ path: `${dir}/${n}.png` });
await page.mouse.click(1280, 700); // vækker lyden, som et rigtigt klik
await page.evaluate(async (PLAYER) => {
  window.testing = true;
  document.exitPointerLock?.();
  window.ui.menu && window.ui.close();
  const P = await import(PLAYER),
    g = window.game,
    p = window.__pad;
  window.store.data.coach = 9;
  const btn = (i, v) => (p.buttons[i] = { value: v, pressed: v > 0.5 }),
    inv = (x) => (x === 0 ? 0 : Math.sign(x) * (0.09 + Math.abs(x) * 0.87)); // modsat af spillets dødzone
  const put = (i = {}) => {
    const s = (x = 0, y = 0) => {
      const l = Math.hypot(x, y);
      return l < 1e-3 ? [0, 0] : [(x / l) * (0.09 + Math.min(1, l) * 0.87), (y / l) * (0.09 + Math.min(1, l) * 0.87)];
    };
    const [a, b] = s(i.lean, i.fore),
      [c, d] = s(i.tx, i.ty);
    p.axes[0] = a;
    p.axes[1] = -b;
    p.axes[2] = c;
    p.axes[3] = -d;
    btn(4, i.crouch ?? 0);
    btn(6, i.handL ?? 0);
    btn(7, i.handR ?? 0);
    btn(1, i.brake ?? 0);
  };
  window.T = { ev: [], ft: [], spil: null };
  g.on('events', (e) =>
    window.T.ev.push(
      ...e.map((x) => ({
        type: x.type,
        why: x.why,
        navn: x.navn,
        afstand: x.afstand,
        trick: x.trick && {
          text: x.trick.text,
          spin: x.trick.spinRaw,
          flip: x.trick.flipRaw,
          air: x.trick.air,
          quality: x.trick.quality,
          done: x.trick.done,
          len: x.trick.len,
          grabs: x.trick.grabs,
        },
      })),
    ),
  );
  let last = 0;
  const each = (t) => {
    requestAnimationFrame(each);
    if (last) window.T.ft.push(t - last);
    last = t;
    if (window.T.spil) put(window.T.spil(g.sim) ?? {});
  };
  requestAnimationFrame(each);
  /** Kør et forsøg i realtid. */
  window.go = (sp, spil, stop, T = 20) =>
    new Promise((done) => {
      const t0 = performance.now();
      g.respawn(sp);
      window.T.ev.length = 0;
      window.T.spil = spil;
      let max = {};
      const id = setInterval(() => {
        const c = g.sim.ctrl,
          r = g.sim.rider;
        if (c.onRail && c.rail) {
          max.s0 = Math.min(max.s0 ?? 1e9, c.rail.s);
          max.s1 = Math.max(max.s1 ?? 0, c.rail.s);
          max.rl = c.rail.rail.len;
        }
        for (const k of [0, 1]) if (r.grab[k]) max.grip = Math.max(max.grip ?? 0, r.gripLoad?.[k] ?? 0);
        if (stop(g.sim, window.T.ev) || performance.now() - t0 > T * 1000) {
          clearInterval(id);
          window.T.spil = null;
          put({});
          done({ ev: window.T.ev.slice(), max, v: c.speed, sek: (performance.now() - t0) / 1000 });
        }
      }, 8);
    });
  window.kast = (sted, dir, tau, amp, X = {}) =>
    window.go(
      g.map.spawns.find((s) => s.navn === sted),
      P.thrower(dir, tau, amp, X),
      (s, ev) =>
        ev.some((e) => e.type === 'crash') ||
        (ev.some((e) => e.type === 'land' && e.trick.air > 0.6) && s.ctrl.landT > 1.2),
    );
}, PLAYER);
const stat = async () =>
  page.evaluate(() => {
    const a = window.T.ft
      .splice(0)
      .slice(3)
      .sort((x, y) => x - y);
    return a.length
      ? { fps: 1000 / (a.reduce((x, y) => x + y) / a.length), p99: 1000 / a[Math.floor(a.length * 0.99)], n: a.length }
      : null;
  });
const info = await page.evaluate(() => {
  const g = window.game.renderer,
    v = g.getContext(),
    e = v.getExtension('WEBGL_debug_renderer_info');
  return {
    gpu: e ? v.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?',
    w: g.domElement.width,
    h: g.domElement.height,
    ua: navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0],
  };
});
console.log(`${info.ua} på ${info.gpu}, billede ${info.w}x${info.h}`);
say('opløsning', info.w === W && info.h === H, `${info.w}x${info.h}`);

// ---- 360 og backflip på alle tre hop, begge redskaber
// skiens kast ligger midt i det, der giver en hel omgang, også når billederne kommer ujævnt (målt på skiene selv)
const AMP = { ski: { Medium: 0.5, Large: 0.41, XXL: 0.36 }, board: { Medium: 0.55, Large: 0.43, XXL: 0.4 } };
for (const gear of ['ski', 'board'].filter(med)) {
  if (!on(gear)) continue;
  await page.evaluate((g) => window.game.applyRider(g, false), gear);
  for (const sted of ['Medium', 'Large', 'XXL'])
    for (const [navn, dir, tau, amp] of [
      ['360', 'spin', 0.3, AMP[gear][sted]],
      ['Backflip', 'back', 0.35, sted === 'XXL' ? 0.45 : sted === 'Large' ? 0.65 : gear === 'ski' ? 1 : 0.5],
    ]) {
      await stat();
      const shot = navn === 'Backflip' || sted === 'Large';
      const pr = page.evaluate(([s, d, t, a]) => window.kast(s, d, t, a), [sted, dir, tau, amp]);
      if (shot) {
        await page
          .waitForFunction(() => window.game.sim.ctrl.airT > 0.55, null, { timeout: 15000, polling: 8 })
          .catch(() => {});
        await snap(`${gear}-${sted}-${navn}`);
      }
      const r = await pr,
        L = r.ev.find((e) => e.type === 'land' && e.trick.air > 0.6),
        c = r.ev.find((e) => e.type === 'crash'),
        q = await stat();
      const T = L?.trick,
        rent =
          T &&
          T.text === navn &&
          (navn === '360' ? Math.abs(Math.abs(T.spin) - 360) < 70 : Math.abs(T.spin) < 60 && Math.abs(T.flip) > 230);
      say(
        `${gear} ${sted} ${navn}`,
        !!rent && !c,
        `${L ? `${L.trick.text}: spin ${f(L.trick.spin, 0)}°, flip ${f(L.trick.flip, 0)}°, ${f(L.trick.air, 2)} s i luften, landing ${f(L.trick.quality * 100, 0)} %` : 'ingen landing'}${c ? ` STYRT ${c.why}` : ''} | ${f(q?.fps, 0)} billeder/s`,
      );
    }
}
// ---- grabs
if (on('grabs'))
  for (const [gear, hand, lean, fore, navn] of [
    ['ski', 'handR', 0, 0, 'Safety'],
    ['ski', 'handL', 0, 0.9, 'Nose'],
    ['board', 'handR', 0, 0, 'Indy'],
    ['board', 'handL', 0, -0.9, 'Method'],
  ].filter((q) => med(q[0]))) {
    await page.evaluate((g) => window.game.gear !== g && window.game.applyRider(g, false), gear);
    const pr = page.evaluate((X) => window.kast('Large', 'pop', 0.3, 1, X), {
      grab: hand,
      lean,
      fore,
      ga: 0.12,
      gb: 0.42,
    });
    await page
      .waitForFunction(() => window.game.sim.ctrl.airT > 0.9, null, { timeout: 15000, polling: 8 })
      .catch(() => {});
    await snap(`grab-${navn}`);
    const r = await pr,
      L = r.ev.find((e) => e.type === 'land' && e.trick.air > 0.6),
      c = r.ev.find((e) => e.type === 'crash'),
      g = L?.trick.grabs?.[0],
      e = r.ev.find((x) => x.type === 'grab');
    say(
      `grab ${gear} ${navn}`,
      !!g && g.navn === navn && g.t > 0.5 && !c,
      `${g ? `${g.navn} holdt ${f(g.t, 2)} s, hånden greb fat ${f((e?.afstand ?? 0) * 100, 1)} cm fra skien` : 'intet grab'}${c ? ` STYRT ${c.why}` : ''}`,
    );
  }
// ---- rails
if (on('rails'))
  for (const gear of ['ski', 'board'].filter(med)) {
    await page.evaluate((g) => window.game.gear !== g && window.game.applyRider(g, false), gear);
    const n = await page.evaluate(() => window.game.sim.terrain.rails.length);
    let full = 0;
    const t = [];
    for (let i = 0; i < n; i++) {
      const pr = page.evaluate((i) => {
        const g = window.game,
          r = g.sim.terrain.rails[i],
          a = r.pts[0];
        return window
          .go(
            { navn: 'rail', x: a.x, s: -a.z - 12, v: 7 },
            () => ({}),
            (s, ev) => ev.some((e) => e.type === 'crash') || (ev.some((e) => e.type === 'rail') && s.ctrl.railT > 1.1),
            9,
          )
          .then((q) => ({ ...q, len: r.len, form: r.o.shape }));
      }, i);
      if (i === 4 || i === 1) {
        await page
          .waitForFunction(() => window.game.sim.ctrl.onRail && window.game.sim.ctrl.rail?.s > 4, null, {
            timeout: 8000,
            polling: 8,
          })
          .catch(() => {});
        await snap(`rail-${gear}-${i}`);
      }
      const r = await pr,
        R = r.ev.filter((e) => e.type === 'rail').at(-1),
        c = r.ev.find((e) => e.type === 'crash');
      const m = r.max,
        hel = R && !c && m.s1 > r.len - 0.8 && m.s0 < Math.max(2.6, 0.3 * r.len);
      if (hel) full++;
      t.push(
        `${r.form} ${R ? `${f(m.s0, 1)}-${f(m.s1, 1)} af ${f(r.len, 1)} m` : '-'}${hel ? '' : ' MANGLER'}${c ? ' STYRT' : ''}`,
      );
    }
    say(`rails ${gear}`, full === n, `${full}/${n} til enden (${t.join(', ')})`);
  }
// ---- styrt og genstart med trekant
if (on('styrt')) {
  await page.evaluate(() => window.game.applyRider('ski', false));
  // et ægte styrt: ryd et kast i sidste øjeblik og stræk kroppen midt i rotationen, uden landingsrefleks
  const pr = page.evaluate(() => {
    const g = window.game;
    g.tw.reflex = 0;
    return window
      .go(
        g.map.spawns.find((s) => s.navn === 'Large'),
        (s) => {
          const l = s.ctrl.lip;
          return s.ctrl.grounded
            ? l && l.k.kind === 'kicker'
              ? l.t > 0.3
                ? { ty: 0.55 }
                : { ty: -0.55 }
              : {}
            : { crouch: s.ctrl.airT < 0.8 ? 1 : 0, tx: s.ctrl.airT > 0.8 ? 1 : 0 };
        },
        (s, ev) => ev.some((e) => e.type === 'crash') && s.ctrl.crashT > 1.6,
      )
      .then((r) => ((g.tw.reflex = 0.8), r));
  });
  await page
    .waitForFunction(
      () => {
        const c = window.game.sim.ctrl;
        if (c.crashed && c.crashT > 0.5) window.manual = true;
        return window.manual;
      },
      null,
      { timeout: 15000, polling: 8 },
    )
    .catch(() => {}); // frys billedet midt i faldet
  await snap('styrt');
  const nede = await page.evaluate(() => window.game.sim.ctrl.crashed);
  await page.evaluate(() => (window.manual = false));
  const r = await pr,
    e = r.ev.find((x) => x.type === 'crash');
  await page.evaluate(() => window.__press(3));
  await page.waitForTimeout(1800);
  const s = await page.evaluate(() => ({
    cr: window.game.sim.ctrl.crashed,
    v: window.game.sim.ctrl.speed,
    g: window.game.sim.ctrl.grounded,
    nan: window.game.S.some((x) => !Number.isFinite(x)),
  }));
  say(
    'styrt og genstart',
    !!e && nede && !s.cr && s.g && s.v > 1 && !s.nan,
    `styrt (${e?.why}), trekant: ${s.cr ? 'stadig nede' : 'oppe'} og kører ${f(s.v * 3.6, 0)} km/t`,
  );
}
// ---- fps på hele løbet
if (on('fps'))
  for (const time of ['formiddag', 'solnedgang', 'nat', 'overskyet'].filter(
    (t) => !process.argv.some((a) => a.startsWith('--lys=')) || process.argv.includes('--lys=' + t),
  )) {
    await page.evaluate(() => {
      window.game.autoSkarp = false;
    }); // altid i fuld opløsning her. tests/presset.mjs prøver tilpasningen
    // Andre programmer på Mac'en kan stjæle tid. Mål op til tre gange, og skriv hvor mange det tog.
    let q,
      andre,
      n = 0;
    do {
      n++;
      const g0 = gpuTid(),
        t0 = performance.now();
      await page.evaluate((t) => {
        window.game.setTime(t);
        return window.game.applyRider('ski', false);
      }, time);
      await stat();
      await page.evaluate(() =>
        window.go(
          window.game.map.spawns[1],
          (s) => ({ crouch: s.ctrl.lip?.t > 0.3 ? 1 : 0 }),
          (s, ev) => ev.some((e) => e.type === 'crash') || s.rider.com.z < -400,
          26,
        ),
      );
      q = await stat();
      andre = andele(g0, gpuTid(), (performance.now() - t0) / 1000).filter((e) => foer.has(e.pid));
      if (n === 1) await snap('lys-' + time);
    } while (n < 3 && !(q.fps >= 60 && q.p99 >= 45));
    say(
      `fart ${time}`,
      q.fps >= 60 && q.p99 >= 45,
      `${f(q.fps, 0)} billeder/s i snit, 99 % over ${f(q.p99, 0)} (${q.n} billeder${n > 1 ? `, forsøg ${n}` : ''}). Andre programmer brugte imens ${f(andre.reduce((a, e) => a + e.andel, 0) * 100, 0)} % af grafikkortet${andre[0] ? `, mest ${andre[0].navn}` : ''}`,
    );
  }
// ---- tastatur alene. Musen må ikke styre noget under kørslen
if (on('tast')) {
  // Tasterne trykkes i rigtig tid. Er maskinen presset, kommer de op til 0,2 s for sent, og så bliver kastet for lille. Derfor op til fire forsøg
  let tw,
    L,
    n = 0;
  do {
    n++;
    await page.evaluate(() => {
      window.game.setTime('formiddag');
      window.game.applyRider('ski', false);
      window.game.input.last = 'tast';
      for (let i = 0; i < 4; i++) window.__pad.axes[i] = 0;
      window.game.respawn(window.game.map.spawns.find((s) => s.navn === 'Medium'));
      window.T.ev.length = 0;
    });
    const naar = (t, max) =>
      page.waitForFunction((t) => window.game.sim.ctrl.lip?.t < t, t, { timeout: max, polling: 4 }).catch(() => {});
    await naar(1.2, 15000);
    await page.keyboard.down('ArrowLeft');
    await page.mouse.move(900, 500);
    await page.mouse.down();
    await page.mouse.move(1500, 900, { steps: 6 });
    await page.mouse.up();
    await naar(0.35, 5000);
    tw = await page.evaluate(() => {
      const i = window.game.sim.input;
      return { x: i.tx, y: i.ty, h: i.handL + i.handR };
    });
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.down('ArrowRight');
    await page
      .waitForFunction(() => window.game.sim.ctrl.airT > 0.5 && !window.game.sim.ctrl.grounded, null, {
        timeout: 5000,
        polling: 4,
      })
      .catch(() => {});
    await page.keyboard.up('ArrowRight');
    await page
      .waitForFunction(
        () => window.T.ev.some((e) => e.type === 'crash' || (e.type === 'land' && e.trick.air > 0.6)),
        null,
        { timeout: 9000 },
      )
      .catch(() => {});
    await page.waitForTimeout(700);
    L = (await page.evaluate(() => window.T.ev)).find((e) => e.type === 'land' && e.trick.air > 0.6);
  } while (n < 4 && !(L && Math.abs(L.trick.spin) > 150));
  say(
    'piletaster: vrid op og kast',
    tw.x === -1 && tw.y === 0 && tw.h === 0 && !!L && Math.abs(L.trick.spin) > 150,
    `vredet til ${f(tw.x, 2)}, gav ${L?.trick.text} (${f(L?.trick.spin, 0)}°)${n > 1 ? ` i forsøg ${n}` : ''}, musen gjorde ingenting`,
  );
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(200);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(1500);
  const tr = await page.evaluate(() => ({
    l: window.game.sim.input.lean,
    x: window.game.sim.rider.com.x - window.game.sim.spawn.x,
  }));
  await page.keyboard.up('KeyD');
  say('tastatur: D svinger til højre', tr.l > 0.9 && tr.x > 0.5, `læn ${f(tr.l, 2)}, flyttede sig ${f(tr.x, 1)} m`);
}
// ---- replay, kamerapunkter og video
if (on('replay')) {
  await page.evaluate(() => {
    window.game.applyRider('ski', false);
    return window.kast('Large', 'cork', 0.3, 1, { grab: 'handR', ga: 0.3, gb: 0.5 });
  });
  await page.evaluate(() => window.__press(8));
  await page.waitForTimeout(400);
  const a = await page.evaluate(() => {
    const R = window.replay,
      u = window.rui,
      g = window.game;
    const n = R.n,
      t = R.time;
    u.mode('free');
    R.playing = false;
    const look = (T, d) => {
      R.seek(T);
      g.draw(R.S, R.F, 0, 0.016, null);
      const c = g.com;
      R.free.p.set(c.x + d[0], c.y + d[1], c.z + d[2]);
      R.track = true;
      window.step(0.016);
      u.key();
    };
    R.in = Math.max(R.t0, R.t1 - 5.2);
    R.out = R.t1;
    look(R.in + 0.4, [5, 0.6, -2]);
    look(R.in + 2.2, [4, -1, -5]);
    look(R.in + 4.4, [-4, 1.2, -4]);
    u.mode('keys');
    R.seek(R.in + 2.0);
    window.step(0.016);
    return { n, t, keys: R.keys.length, mode: g.mode };
  });
  await page.waitForTimeout(250);
  await snap('replay');
  say(
    'replay med kamerapunkter',
    a.mode === 'replay' && a.keys === 3 && a.n > 200,
    `${a.n} billeder optaget, ${a.keys} kamerapunkter`,
  );
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 240000 }),
    page.evaluate(() => {
      window.rui.video();
      return window.rui.runVideo();
    }),
  ]);
  const vf = `${dir}/video.${dl.suggestedFilename().split('.').pop()}`;
  await dl.saveAs(vf);
  const FF = process.env.FFMPEG ?? 'ffmpeg',
    o = spawnSync(FF, ['-hide_banner', '-i', vf, '-map', '0:v', '-f', 'null', '-']).stderr.toString(),
    v = o.match(/Video: (\w+).*?(\d{3,4})x(\d{3,4}).*?([\d.]+) fps/),
    au = o.match(/Audio: (\w+)/),
    fr = +(o.match(/frame=\s*(\d+)(?![\s\S]*frame=)/)?.[1] ?? 0);
  execFileSync(FF, ['-y', '-v', 'error', '-ss', '2', '-i', vf, '-frames:v', '1', `${dir}/video-billede.png`]);
  say(
    'videoeksport',
    v?.[2] === '1920' && fr > 200 && !!au,
    `${v?.[1]} ${v?.[2]}x${v?.[3]}, ${fr} billeder ved ${v?.[4]} i sekundet, lyd ${au?.[1] ?? 'mangler'}, ${f(statSync(vf).size / 1e6)} MB`,
  );
  await page.evaluate(() => window.rui.close());
}
// ---- baner som filer
if (on('bane')) {
  await page.evaluate(() => {
    const u = window.ui;
    u.open('bane');
    u.edit();
    const e = u.editor;
    e.m.name = 'Prøvebanen';
    e.add({ type: 'kicker', size: 'L' });
    e.sel.x = -30;
    e.sel.s = 60;
    e.sel.params = { angle: 33 };
    e.rebuild();
  });
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(() =>
      [...document.querySelectorAll('.ed aside button')].find((b) => b.textContent === 'File').click(),
    ),
  ]);
  const p = `${dir}/bane.json`;
  await dl.saveAs(p);
  await page.waitForTimeout(700);
  await snap('bane');
  const r = await page.evaluate(
    (t) => {
      window.ui.editor.close();
      const a = window.game.map.objects.length,
        k = window.ui.importMap(t);
      const bad = window.ui.importMap(
        '{"format":"skispil-bane","objects":[{"type":"kicker","x":"<img src=x>","s":1e9}],"profile":[]}',
      );
      return {
        a,
        k,
        bad,
        b: window.game.map.objects.length,
        navn: window.game.map.name,
        vinkel: window.game.sim.terrain.kickers.at(-1).P.angle,
      };
    },
    readFileSync(p, 'utf8'),
  );
  say(
    'bane som fil',
    r.k && r.b === r.a + 1 && r.vinkel === 33 && !r.bad,
    `gemt som ${dl.suggestedFilename()}, åbnet igen med ${r.b} ting, ødelagt fil afvist`,
  );
  await page
    .evaluate(() => {
      window.ui.close();
      return window.kast('Medium', 'back', 0.35, 1);
    })
    .then((q) =>
      say(
        'kør på åbnet bane',
        q.ev.some((e) => e.type === 'land'),
        'hop kørt på banen',
      ),
    );
}
// ---- tøj, krop og egne former
if (on('udstyr')) {
  const r = await page.evaluate(async () => {
    const g = window.game,
      u = window.ui,
      { OUTFITS, SKIS } = window.data;
    const out = [];
    for (const o of Object.values(OUTFITS)) {
      g.look = structuredClone(o);
      g.view.set(g.cfg[g.gear], g.look);
      window.step(1 / 60);
      out.push(o.navn);
    }
    g.cfg.ski.body.height = 1.95;
    g.cfg.ski.body.weight = 95;
    Object.assign(g.cfg.ski.shape, SKIS.pow, { pin: 4 });
    g.cfg.ski.grabs.ski.neutral = { ...g.cfg.ski.grabs.ski.neutral, navn: 'Min egen', along: 0.3 };
    g.applyRider('ski', false);
    return out;
  });
  const q = await page.evaluate(() => window.kast('Large', 'pop', 0.3, 1, { grab: 'handR', ga: 0.12, gb: 0.42 })),
    L = q.ev.find((e) => e.type === 'land'),
    g = L?.trick.grabs?.[0];
  await snap('egen');
  say('outfits', r.length >= 8, r.join(', '));
  say(
    'stor krop, egen ski, eget grab',
    g?.navn === 'Min egen' && g.t > 0.4 && !q.ev.some((e) => e.type === 'crash'),
    `195 cm, 95 kg, pudderski: ${g?.navn ?? 'intet grab'} holdt ${f(g?.t, 2)} s`,
  );
}
const lyd = await page.evaluate(() => ({ s: window.snd?.ctx.state, r: window.__pad.vibrationActuator.n }));
say(
  'lyd og rystelser',
  lyd.s === 'running' && (lyd.r > 0 || !!kun),
  `lyd ${lyd.s}, ${lyd.r} rystelser sendt til controlleren`,
);
const fejl = [...new Set(log)].filter((l) => !/getImageData|willReadFrequently|GPU stall/.test(l));
say('ingen fejl i konsollen', !fejl.length, fejl.slice(0, 4).join(' / ') || 'tom');
writeFileSync(`${dir}/resultat.json`, JSON.stringify(res, null, 1));
console.log(`\n${ok} af ${ok + bad} prøver bestået. Billeder: ${dir}`);
await close();
process.exitCode = bad ? 1 : 0;
