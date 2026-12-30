// PS4-controlleren i det rigtige spil: både når browseren kender den, og når den kun sender controllerens egne rå knapper.
// node tests/ps4.mjs [--bygget]
import { mkdirSync, readFileSync } from 'node:fs';
import { open } from './web.mjs';
const dir = (process.env.TMPDIR ?? '/tmp') + '/ski/ps4';
mkdirSync(dir, { recursive: true });
const PLAYER =
  'data:text/javascript;base64,' + readFileSync(new URL('./sim/player.mjs', import.meta.url)).toString('base64');
const PADS = () => {
  const knap = () => ({ value: 0, pressed: false }),
    STD = [
      'cross',
      'circle',
      'square',
      'triangle',
      'l1',
      'r1',
      'l2',
      'r2',
      'share',
      'options',
      'l3',
      'r3',
      'up',
      'down',
      'left',
      'right',
      'ps',
      'touch',
    ],
    RAA = [
      'square',
      'cross',
      'circle',
      'triangle',
      'l1',
      'r1',
      'l2',
      'r2',
      'share',
      'options',
      'l3',
      'r3',
      'ps',
      'touch',
    ],
    HAT = { up: -1, right: -0.42857, down: 0.14286, left: 0.71429 };
  window.pads = [null, null, null, null];
  navigator.getGamepads = () => window.pads;
  let raa = false;
  const sig = (n, p) => {
    const e = new Event(n);
    e.gamepad = p;
    dispatchEvent(e);
  };
  window.taend = (r) => {
    raa = r;
    const p = (window.pads[0] = r
      ? {
          id: 'Wireless Controller (Vendor: 054c Product: 09cc)',
          index: 0,
          connected: true,
          mapping: '',
          axes: [0, 0, 0, -1, -1, 0, 0, 0, 0, 3.28571],
          buttons: RAA.map(knap),
        }
      : {
          id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)',
          index: 0,
          connected: true,
          mapping: 'standard',
          axes: [0, 0, 0, 0],
          buttons: STD.map(knap),
          vibrationActuator: {
            n: 0,
            playEffect() {
              this.n++;
              return Promise.resolve('complete');
            },
          },
        });
    sig('gamepadconnected', p);
  };
  window.sluk = () => {
    const p = window.pads[0];
    window.pads[0] = null;
    sig('gamepaddisconnected', p);
  };
  window.knap = (n, v) => {
    const p = window.pads[0];
    if (raa && n in HAT) return void (p.axes[9] = v ? HAT[n] : 3.28571);
    const i = (raa ? RAA : STD).indexOf(n);
    p.buttons[i] = { value: v, pressed: v > 0.5 };
  };
  window.pinde = (lx, ly, rx, ry) => {
    const a = window.pads[0].axes;
    a[0] = lx;
    a[1] = ly;
    a[2] = rx;
    a[raa ? 5 : 3] = ry;
  };
  window.tryk = async (n) => {
    window.knap(n, 1);
    await new Promise((r) => setTimeout(r, 110));
    window.knap(n, 0);
    await new Promise((r) => setTimeout(r, 110));
  };
  // Krydset med flere retninger på én gang. De rå knapper sender det som ét tal, hvor de skrå ligger imellem
  window.kryds = (...L) => {
    const K = ['up', 'right', 'down', 'left'];
    if (!raa) return K.forEach((n) => window.knap(n, L.includes(n) ? 1 : 0));
    const [a, b = a] = L.map((n) => K.indexOf(n) * 2);
    window.pads[0].axes[9] = L.length ? (Math.abs(a - b) === 6 ? 7 : (a + b) / 2) / 3.5 - 1 : 3.28571;
  };
};
const { page, log, close } = await open({
  w: 1440,
  h: 860,
  init: PADS,
  url: process.argv.includes('--bygget') ? new URL('../dist/index.html', import.meta.url).href : undefined,
});
let bad = 0;
const say = (n, ok, t) => {
    if (!ok) bad++;
    console.log(`${ok ? 'OK  ' : 'FEJL'} ${n.padEnd(34)} ${t}`);
  },
  ev = (fn, a) => page.evaluate(fn, a),
  snap = (n) => page.screenshot({ path: `${dir}/${n}.png` });
await page.mouse.click(1300, 800);
await ev(async (P) => {
  window.testing = true;
  window.store.data.coach = 9;
  window.P = await import(P);
}, PLAYER);
await ev(() => window.ui.open('styring'));
say(
  'uden controller',
  (await ev(() => document.querySelector('.menu').textContent)).includes('No controller found'),
  'menuen siger, hvordan den tilsluttes',
);
await snap('0-ingen');
for (const raa of [false, true]) {
  const n = raa ? 'rå knapper' : 'kendt af browseren';
  await ev(() => window.ui.open('styring'));
  await ev((r) => window.taend(r), raa);
  await page.waitForTimeout(150);
  const m = await ev(() => ({
    t: document.querySelector('.menu').textContent,
    k: [...document.querySelectorAll('.menu kbd')].map((e) => e.textContent),
    toast: document.querySelector('.toast')?.textContent,
  }));
  say(
    `${n}: menuen`,
    m.t.includes('PS4-controller is ready') &&
      m.k.includes('Share') &&
      m.k.includes('Options') &&
      !/Create|DualSense/.test(m.t),
    `"${m.toast}", knapper ${m.k.slice(0, 9).join(' ')}`,
  );
  if (!raa) await snap('1-klar');
  await ev(() => window.tryk('circle'));
  say(`${n}: ○ lukker menuen`, await ev(() => !window.ui.menu && window.game.mode === 'play'), 'spillet kører');
  // et 360 med højre pind og et greb med L2
  const r = await ev(
    () =>
      new Promise((klar) => {
        const g = window.game,
          spil = window.P.thrower('spin', 0.28, 0.45),
          E = [],
          inv = (x, y) => {
            const l = Math.hypot(x, y);
            return l < 1e-3
              ? [0, 0]
              : [(x / l) * (0.1 + Math.min(1, l) * 0.85), (y / l) * (0.1 + Math.min(1, l) * 0.85)];
          };
        let greb = null,
          holdt = 0,
          sidst = performance.now();
        g.applyRider('ski', false);
        g.respawn(g.map.spawns.find((s) => s.navn === 'Large'));
        const on = (e) => E.push(...e);
        g.on('events', on);
        const t0 = performance.now();
        const hook = (dt) => {
          const c = g.sim.ctrl,
            i = spil(g.sim, g.sim.time) ?? {},
            luft = !c.grounded && spil.state() === 'throw',
            [rx, ry] = inv(i.tx ?? 0, i.ty ?? 0);
          window.pinde(0, 0, rx, -ry);
          window.knap('l1', i.crouch ?? 0);
          window.knap('l2', luft && c.airT > 0.2 && c.airT < 1.2 ? 1 : 0);
          const G = g.sim.rider.grab[0] ?? g.sim.rider.grab[1];
          if (G) {
            greb = G.name;
            holdt += dt;
          }
          const L = E.find((e) => e.type === 'land' && e.trick.air > 0.6),
            X = E.find((e) => e.type === 'crash');
          if (L || X || performance.now() - t0 > 20000) {
            g.hooks.splice(g.hooks.indexOf(hook), 1);
            window.pinde(0, 0, 0, 0);
            window.knap('l1', 0);
            window.knap('l2', 0);
            klar({
              txt: L?.trick.text,
              spin: L?.trick.spinRaw ?? L?.trick.spin ?? 0,
              greb,
              holdt,
              why: X?.why,
              last: g.input.last,
              type: g.input.type,
              ryst: window.pads[0].vibrationActuator?.n,
            });
          }
        };
        g.hooks.push(hook);
      }),
  );
  say(
    `${n}: 360 med greb`,
    !!r.txt && /360/.test(r.txt) && r.holdt > 0.4 && r.last === 'pad' && r.type === 'ps4',
    `${r.txt ?? 'styrt ' + r.why}, ${r.greb} holdt ${r.holdt.toFixed(2).replace('.', ',')} s${raa ? '' : `, ${r.ryst} rystelser`}`,
  );
  const s = await ev(async () => {
    const g = window.game,
      o = {},
      z1 = g.sim.rider.com.z;
    await window.tryk('triangle');
    const z2 = g.sim.rider.com.z;
    g.respawn(g.sim.spawn);
    o.igen = Math.abs(z2 - g.sim.rider.com.z) < 6 && Math.abs(z1 - z2) > 25;
    const a = g.sim.spawn?.navn ?? g.sim.spawn?.z;
    await window.tryk('right');
    o.næste = (g.sim.spawn?.navn ?? g.sim.spawn?.z) !== a;
    const v = g.cam.view;
    await window.tryk('r3');
    o.kamera = g.cam.view !== v;
    g.cam.view = v;
    const k = g.gear;
    await window.tryk('l3');
    await new Promise((r) => setTimeout(r, 300));
    o.udstyr = g.gear !== k;
    await window.tryk('down');
    o.mærke = !!g.mark;
    window.pinde(0.9, 0, 0, 0);
    await new Promise((r) => setTimeout(r, 200));
    o.læn = g.sim.input.lean > 0.7;
    window.pinde(0, 0, 0, 0);
    for (let i = 0; i < 200 && window.replay.n < 40; i++) await new Promise((r) => setTimeout(r, 50));
    await window.tryk('share');
    o.replay = g.mode === 'replay';
    await window.tryk('circle');
    await new Promise((r) => setTimeout(r, 200));
    o.tilbage = g.mode === 'play';
    await window.tryk('options');
    o.menu = !!window.ui.menu;
    await window.tryk('circle');
    return o;
  });
  say(
    `${n}: alle knapper`,
    Object.values(s).every(Boolean),
    Object.entries(s)
      .map(([k, v]) => `${k} ${v ? 'ja' : 'NEJ'}`)
      .join(', '),
  );
  await maerket(n, raa);
  await ev(() => {
    window.testing = false;
    window.sluk();
  });
  await page.waitForTimeout(120);
  say(
    `${n}: slukket midt i en tur`,
    await ev(() => !!window.ui.menu && window.game.input.last === 'tast'),
    await ev(() => document.querySelector('.toast')?.textContent),
  );
  await ev(() => {
    window.testing = true;
  });
}
await maerketTast();
// Musen må ikke styre rytteren
await ev(() => {
  window.ui.menu && window.ui.close();
  window.game.respawn(window.game.map.spawns[0]);
});
await page.mouse.move(300, 300);
await page.mouse.down();
await page.mouse.move(1200, 700, { steps: 12 });
await page.waitForTimeout(150);
const mus = await ev(() => {
  const { lean, fore, tx, ty, crouch, handL, handR, brake } = window.game.sim.input;
  return {
    sum: [lean, fore, tx, ty, crouch, handL, handR, brake].reduce((a, b) => a + Math.abs(b), 0),
    laast: !!document.pointerLockElement,
  };
});
await page.mouse.up();
say(
  'musen styrer ikke rytteren',
  mus.sum === 0 && !mus.laast,
  `samlet udslag ${mus.sum}, markøren er ${mus.laast ? 'låst' : 'fri'}`,
);
// Tuck og strakt: samme backflip på Large med pindene i midten, i tuck og strakt. Det er controllerens egne akser, hvor op er minus, også når højre pind er vendt i menuen.
// Spillet føres frem billede for billede, så tallene er de samme på en travl maskine. Derfor kommer de til sidst: imens tilpasser spillet ikke skarpheden, og det ville gå ud over prøverne, der kører i rigtig tid
for (const raa of [false, true]) {
  const n = raa ? 'rå knapper' : 'kendt af browseren',
    tal = (x, d = 0) => x.toFixed(d).replace('.', ',');
  await ev((r) => {
    window.taend(r);
    window.ui.menu && window.ui.close();
    const g = window.game;
    if (g.gear !== 'ski') g.applyRider('ski', false);
  }, raa);
  const flip = (hvad, vendt) =>
    ev(
      async ({ hvad, vendt }) => {
        const g = window.game,
          spil = window.P.thrower('back', 0.3, 0.65),
          W = [],
          I = [],
          F = [],
          inv = (y) => (Math.abs(y) < 1e-3 ? 0 : Math.sign(y) * (0.1 + Math.min(1, Math.abs(y)) * 0.85)),
          snit = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length),
          tegn = g.draw;
        let k = 0;
        window.manual = true;
        g.input.invertY = vendt;
        g.draw = function (...a) {
          if (k % 4 === 0) tegn.apply(this, a);
        };
        g.respawn(g.map.spawns.find((s) => s.navn === 'Large')); // hvert fjerde billede tegnes
        for (; k < 900 && spil.state() !== 'done' && !g.sim.ctrl.crashed; k++) {
          const c = g.sim.ctrl,
            r = g.sim.rider,
            i = spil(g.sim) ?? {},
            T = c.pred?.t ?? 0,
            luft = !c.grounded && spil.state() === 'throw';
          if (hvad && luft && c.airT > 0.3 && T > 0.45) window.pinde(0.12, -hvad, -0.1, hvad);
          else window.pinde(0, 0, 0, -inv(i.ty ?? 0) * (vendt ? -1 : 1));
          window.step(1 / 60);
          if (luft && c.airT > 0.65 && T > 0.5) {
            const L = r.L.length(),
              w = r.wb.dot(r.L) / L;
            W.push(w);
            I.push(L / w);
            F.push(g.sim.input.fold);
          }
          if (k % 20 === 0) await new Promise((r) => setTimeout(r));
        }
        window.pinde(0, 0, 0, 0);
        g.input.invertY = false;
        delete g.draw;
        window.manual = false;
        return { w: snit(W) * 57.3, I: snit(I), fold: snit(F), n: W.length };
      },
      { hvad, vendt },
    );
  const midt = await flip(0, false);
  for (const vendt of [false, true])
    for (const hvad of [-1, 1]) {
      const q = await flip(hvad, vendt),
        k = q.w / midt.w;
      say(
        `${n}: ${hvad < 0 ? 'tuck' : 'strakt'}${vendt ? ', højre pind vendt' : ''}`,
        q.n > 3 && q.fold === hvad && (hvad < 0 ? k >= 1.4 : k <= 0.8),
        `flip ${tal(q.w)}°/s mod ${tal(midt.w)} i midten = ${tal(k, 2)} gange, inerti ${tal(q.I, 1)} mod ${tal(midt.I, 1)}`,
      );
    }
  const dele = await ev(async () => {
    const g = window.game,
      o = [];
    window.manual = true;
    for (const q of [
      [0, 0.5, 0, -0.5],
      [0, -0.5, 0, 0.5],
      [0, -1, 0, 0],
      [0, 0, 0, 1],
      [0, 1, 0, 1],
      [0.9, 0.05, 0, -1],
    ]) {
      window.pinde(...q);
      window.step(1 / 60);
      o.push(g.sim.input.fold);
    }
    window.pinde(0, 0, 0, 0);
    window.step(1 / 60);
    window.manual = false;
    return o;
  });
  say(
    `${n}: halve pinde og én pind`,
    Math.abs(dele[0] + 0.5) < 0.06 && Math.abs(dele[1] - 0.5) < 0.06 && dele.slice(2).every((x) => !x),
    `halv tuck ${tal(dele[0], 2)}, halv strakt ${tal(dele[1], 2)}, én pind eller samme vej ${dele.slice(2).join(' ')}`,
  );
  await ev(() => {
    window.sluk();
    window.ui.menu && window.ui.close();
  });
}
// Tastaturet: S og pil op er en tuck, W og pil ned er strakt, og én tast alene er ingen af delene
await ev(() => {
  window.ui.menu && window.ui.close();
  window.game.respawn(window.game.map.spawns[0]);
});
const tast = async (...k) => {
    for (const x of k) await page.keyboard.down(x);
    await page.waitForTimeout(400);
    const v = await ev(() => window.game.sim.input.fold);
    for (const x of k) await page.keyboard.up(x);
    await page.waitForTimeout(300);
    return v;
  },
  tf = [
    await tast('KeyS', 'ArrowUp'),
    await tast('KeyW', 'ArrowDown'),
    await tast('KeyW'),
    await tast('ArrowUp'),
    await tast('KeyW', 'ArrowUp'),
  ];
say(
  'tastatur: tuck og strakt',
  tf[0] === -1 && tf[1] === 1 && !tf[2] && !tf[3] && !tf[4],
  `S + pil op ${tf[0]}, W + pil ned ${tf[1]}, W alene ${tf[2]}, pil op alene ${tf[3]}, W + pil op ${tf[4]}`,
);
say('ingen fejl i konsollen', !log.length, log[0] ?? 'tom');
await close();
console.log(bad ? `${bad} fejl` : 'PS4-controlleren virker i alle prøver');
process.exitCode = bad ? 1 : 0;

// ------------------------------------------------------------------ mærket og farten derfra
/** Spillet køres her billede for billede, så tiderne måles i spillets egen tid og er ens på en travl maskine. */
function hjaelp() {
  const g = window.game,
    trin = (n) => {
      for (let i = 0; i < n; i++) window.step(1 / 60);
    };
  window.manual = true;
  window.mk = {
    trin,
    kmt: () => Math.round(g.mark.fart * 3.6),
    maaler: () => +document.querySelector('.speed b').textContent, // tallet på skærmen
    boks: () => document.querySelector('.fartboks').classList.contains('on'),
    tal: () => +document.querySelector('.fartboks b').textContent,
    toast: () => document.querySelector('.toast').textContent,
    fra: (m) => Math.hypot(g.sim.rider.feet.x - m.x, -g.sim.rider.feet.z - m.s), // meter
    vent: (f, maks = 90) => {
      for (let i = 1; i <= maks; i++) {
        trin(1);
        if (f()) return i / 60;
      }
      return Infinity;
    }, // sekunder, til det sker
    start: (navn) => g.respawn(g.map.spawns.find((s) => s.navn === navn)),
  };
}
/** Genindlæser siden, tænder controlleren igen og hopper til mærket. */
async function igenEfter(raa) {
  await page.reload();
  await page.waitForFunction(() => window.ready, null, { timeout: 120000 });
  await ev(async (P) => {
    window.testing = true;
    window.store.data.coach = 9;
    window.P = await import(P);
  }, PLAYER);
  await ev((r) => window.taend(r), raa);
  await ev(hjaelp);
  return ev(() => {
    const { trin, maaler, kmt, fra } = window.mk,
      g = window.game;
    window.knap('circle', 1);
    trin(2);
    window.knap('circle', 0);
    trin(2);
    const m = g.mark;
    if (!m) return { m };
    window.kryds('up');
    trin(1);
    window.kryds();
    const o = { m, maaler: maaler(), kmt: kmt(), fra: fra(m) };
    trin(30);
    o.sw = g.sim.ctrl.sw; // -1: han kører switch
    return o;
  });
}
async function maerket(n, raa) {
  await ev(hjaelp);
  const s = await ev(() => {
    const { trin, kmt, maaler, boks, tal, toast, fra, vent, start } = window.mk,
      g = window.game,
      { kryds, knap } = window,
      o = {},
      tryk = (...L) => {
        kryds(...L);
        trin(4);
      };
    g.applyRider('ski', false);
    window.store.data.maerker.length = 0;
    g.mark = null;
    // uden et mærke: det sættes i samme øjeblik, og holdes ↓ videre, kan man skrue med det samme
    start('Large');
    trin(20);
    kryds('down');
    o.straks = vent(() => g.mark, 5);
    o.besked = toast();
    o.sat = kmt();
    o.stedSat = fra(g.mark);
    let m = g.mark;
    o.boksUden = vent(boks);
    kryds();
    trin(2);
    o.blev = g.mark === m;
    vent(() => !boks());
    trin(20);
    // et kort tryk flytter det til dér, hvor ↓ blev trykket ned. 0,1 s og det længste korte tryk
    for (const [k, b] of [
      ['kort', 6],
      ['langt', 14],
    ]) {
      m = g.mark;
      kryds('down');
      trin(1);
      const p = { x: g.sim.rider.feet.x, s: -g.sim.rider.feet.z };
      trin(b - 1);
      kryds();
      const t = b / 60 + vent(() => g.mark !== m, 30);
      o[k] = t;
      o[k + 'Fra'] = Math.hypot(p.x - g.mark.x, p.s - g.mark.s);
      trin(30);
    }
    // holdt uden at skrue: mærket bliver, og det siges
    m = g.mark;
    kryds('down');
    trin(30);
    kryds();
    trin(3);
    o.holdt = g.mark === m && /not moved/.test(toast());
    vent(() => !boks());
    trin(5);
    // ← og → alene skifter startsted som altid og rører ikke farten
    const a = g.sim.spawn.navn,
      f0 = kmt();
    tryk('right');
    tryk();
    const b = g.sim.spawn.navn;
    tryk('left');
    tryk();
    o.skift = b !== a && g.sim.spawn.navn === a && kmt() === f0 && !boks();
    o.skiftTxt = `${a} → ${b} → ${g.sim.spawn.navn}`;
    // skru: tre op, én ned, og hold → nede
    const sp = g.sim.spawn,
      x = m.x,
      s0 = m.s;
    kryds('down');
    o.boks = vent(boks);
    const f1 = kmt();
    for (let i = 0; i < 3; i++) {
      tryk('down', 'right');
      tryk('down');
    }
    o.op = kmt();
    o.opSkal = (Math.floor(f1 / 2) + 3) * 2;
    tryk('down', 'left');
    tryk('down');
    o.ned = kmt();
    kryds('down', 'right');
    trin(60);
    o.loeb = kmt() - o.ned;
    tryk('down');
    for (let i = 0; i < 60 && kmt() !== 64; i++) {
      tryk('down', kmt() < 64 ? 'right' : 'left');
      tryk('down');
    }
    o.fra = f1;
    o.tal = tal();
    o.roligt = g.sim.spawn === sp && g.mark === m && m.x === x && m.s === s0 && g.sim.input.tx === 0;
    o.hjaelp = document.querySelector('.fartboks').textContent;
    kryds();
    trin(2);
    o.vaek = vent(() => !boks());
    // hop til mærket, prøv igen med △, og ved anden tyngde
    kryds('up');
    trin(1);
    o.maaler = maaler();
    o.hopFra = fra(m);
    o.hopBesked = toast();
    kryds();
    trin(90);
    o.koert = fra(m);
    knap('triangle', 1);
    trin(1);
    knap('triangle', 0);
    o.igen = maaler();
    o.igenFra = fra(m);
    trin(10);
    o.tyngde = [4, 15].map((q) => {
      g.tw.gravity = q;
      kryds('up');
      trin(1);
      const v = maaler();
      kryds();
      trin(4);
      return v;
    });
    g.tw.gravity = 9.81;
    // i luften uden et mærke sker der ikke andet end en besked
    g.mark = null;
    start('Large');
    vent(() => !g.sim.ctrl.grounded && g.sim.ctrl.airT > 0.2, 500);
    const luft = !g.sim.ctrl.grounded,
      sp2 = g.sim.spawn;
    kryds('down');
    trin(24);
    tryk('down', 'right');
    o.luft = luft && !g.mark && !boks() && g.sim.spawn === sp2 && /Stand on the snow/.test(toast());
    kryds();
    trin(4);
    g.mark = m;
    return o;
  });
  const km = (x) => x.toFixed(2).replace('.', ',');
  say(
    `${n}: ↓ sætter mærket`,
    s.straks <= 0.02 &&
      s.kort <= 0.3 &&
      s.langt <= 0.3 &&
      s.stedSat < 1 &&
      s.kortFra < 0.5 &&
      s.langtFra < 0.5 &&
      s.blev &&
      s.holdt,
    `efter ${km(s.straks)} s første gang, ellers når knappen slippes (${km(s.kort)} og ${km(s.langt)} s)`,
  );
  say(
    `${n}: beskeden`,
    s.besked.includes(`${s.sat} km/h`) && s.besked.includes('↓') && s.besked.includes('← →') && s.luft,
    `"${s.besked}"`,
  );
  say(`${n}: ← → alene skifter start`, s.skift, s.skiftTxt);
  say(
    `${n}: hold ↓, og skru med ← →`,
    s.boks <= 0.3 &&
      s.boksUden <= 0.3 &&
      s.op === s.opSkal &&
      s.ned === s.op - 2 &&
      s.loeb >= 12 &&
      s.tal === 64 &&
      s.roligt &&
      s.hjaelp.includes('Hold ↓') &&
      s.vaek <= 1,
    `boksen efter ${km(s.boks)} s, ${s.fra} → ${s.op} → ${s.ned} → (holdt nede) ${s.ned + s.loeb} → ${s.tal} km/h`,
  );
  say(
    `${n}: ↑ og △ giver samme fart`,
    s.maaler === 64 &&
      s.igen === 64 &&
      s.hopFra < 1 &&
      s.igenFra < 1 &&
      s.koert > 15 &&
      s.hopBesked.includes('64 km/h') &&
      s.tyngde.every((v) => v === 64),
    `speedometeret viser ${s.maaler}, efter △ ${s.igen}, ved tyngde 4 og 15: ${s.tyngde.join(' og ')}`,
  );
  const m = await ev(() => {
    const { trin, kmt, maaler } = window.mk,
      g = window.game,
      { kryds, knap } = window,
      o = {},
      D = () => document.activeElement,
      tryk = (k) => {
        kryds(k);
        trin(2);
        kryds();
        trin(2);
      },
      ok = () => {
        knap('cross', 1);
        trin(2);
        knap('cross', 0);
        trin(2);
      },
      find = (f, ...L) => {
        for (const k of L) {
          if (f()) return true;
          tryk(k);
        }
        return f();
      };
    knap('options', 1);
    trin(2);
    knap('options', 0);
    trin(2);
    const slid = () => D()?.getAttribute('aria-label') === 'Start speed',
      tekst = (t) => () => D()?.textContent.startsWith(t);
    for (let i = 0; i < 12 && window.ui.tab !== 'kør'; i++) {
      knap('r1', 1);
      trin(2);
      knap('r1', 0);
      trin(2);
    } // menuen åbner på den fane, man sidst brugte
    o.skyder = find(slid, ...Array(12).fill('down'));
    tryk('right');
    tryk('right');
    o.op = kmt();
    o.tekst = D().parentElement.querySelector('output')?.textContent;
    tryk('left');
    o.ned = kmt();
    kryds('right');
    trin(60);
    kryds();
    trin(2);
    o.loeb = kmt();
    o.knap = find(tekst('Back to'), 'down', 'down', 'right', 'right', 'left');
    o.knapTxt = D().textContent;
    ok();
    o.sat = kmt() === Math.round(g.mark.sat * 3.6);
    o.skjult = [...document.querySelectorAll('.menu button')].find((e) => e.textContent.startsWith('Back to'))?.hidden;
    find(slid, 'up', 'up', 'up');
    for (let i = 0; i < 60 && kmt() !== 64; i++) tryk(kmt() < 64 ? 'right' : 'left');
    o.igen64 = kmt();
    // under farten: Start switch. ✕ slår det til, og så starter han med halerne forrest
    o.swKnap = find(tekst('Start switch'), 'down');
    o.swFoer = D().textContent;
    ok();
    o.swEfter = D().textContent;
    o.swMaerke = g.mark.sw;
    o.koer = find(tekst('Ride from the marker'), 'down', 'left', 'left');
    knap('cross', 1);
    trin(1);
    knap('cross', 0);
    trin(1);
    o.lukket = !window.ui.menu;
    o.maaler = maaler();
    trin(30);
    const c = g.sim.ctrl;
    o.retning = c.skiF.clone().addScaledVector(c.n, -c.skiF.dot(c.n)).normalize().dot(c.travel); // -1: halerne forrest
    o.koererSw = c.sw;
    return o;
  });
  say(
    `${n}: skyderen i menuen`,
    m.skyder &&
      m.op === 68 &&
      m.tekst === '68 km/h' &&
      m.ned === 66 &&
      m.loeb >= 78 &&
      m.knap &&
      m.sat &&
      m.skjult &&
      m.igen64 === 64 &&
      m.koer &&
      m.lukket &&
      Math.abs(m.maaler - 64) <= 1,
    `64 → ${m.tekst} → ${m.ned} → (holdt nede) ${m.loeb}, "${m.knapTxt}" virker, og "Kør fra mærket" starter med ${m.maaler}`,
  );
  say(
    `${n}: Start switch i menuen`,
    m.swKnap &&
      m.swFoer === 'Start switch: off' &&
      m.swEfter === 'Start switch: on' &&
      m.swMaerke === true &&
      m.koererSw === -1 &&
      m.retning < -0.9,
    `"${m.swFoer}" → ✕ → "${m.swEfter}", og fra mærket kører han ${m.koererSw === -1 ? 'switch' : 'forlæns'} (skiene mod farten ${m.retning?.toFixed(2)})`,
  );
  await page.waitForTimeout(400);
  const foer = await ev(() => ({
      ...window.game.mark,
      gemt: JSON.parse(localStorage['tordenparken-1']).maerker[0].fart * 3.6,
      gemtSw: JSON.parse(localStorage['tordenparken-1']).maerker[0].sw,
    })),
    e = await igenEfter(raa);
  say(
    `${n}: der igen efter genindlæsning`,
    Math.abs(foer.gemt - 64) < 0.01 &&
      e.maaler === 64 &&
      e.fra < 1 &&
      Math.abs(e.m.x - foer.x) < 0.01 &&
      Math.abs(e.m.s - foer.s) < 0.01 &&
      foer.gemtSw === true &&
      e.m.sw === true &&
      e.sw === -1,
    e.m ? `↑ giver ${e.maaler} km/h ${e.sw === -1 ? 'switch' : 'forlæns'}, ${km(e.fra)} m fra stedet` : 'mærket er væk',
  );
  if (raa) {
    // ødelagte mærker i browseren må ikke vælte spillet. Det sidste har kun en vild fart, og den klippes til loftet
    await ev(() => {
      const S = window.store,
        k = 'tordenparken-1';
      S.write = () => {};
      const d = JSON.parse(localStorage[k]),
        m = d.maerker[0];
      d.maerker = [
        null,
        5,
        { x: 'a' },
        { ...m, x: 1e9 },
        { ...m, fart: 'hurtigt' },
        { ...m, s: null },
        { ...m, fart: 1e9 },
      ];
      localStorage[k] = JSON.stringify(d);
    });
    const q = await igenEfter(raa);
    say(
      `${n}: ødelagte tal`,
      q.maaler >= 118 && q.maaler <= 120,
      `spillet starter, de seks ubrugelige er væk, og den vilde fart blev til ${q.maaler} km/h`,
    );
  } else {
    // kører han switch, når ↓ trykkes, starter ↑ ham også switch derfra, og beskederne siger det
    const q = await ev(() => {
      const { trin, vent, toast } = window.mk,
        g = window.game,
        { kryds } = window,
        L = g.map.spawns.find((s) => s.navn === 'Large'),
        retning = () => {
          const c = g.sim.ctrl;
          return c.skiF.clone().addScaledVector(c.n, -c.skiF.dot(c.n)).normalize().dot(c.travel);
        },
        o = {};
      g.respawn({ ...L, navn: 'baglæns', yaw: (L.yaw ?? 0) + 180, v: -L.v }); // vendt op ad bakken med farten nedad
      trin(40);
      o.koerte = g.sim.ctrl.sw;
      const m = g.mark;
      kryds('down');
      trin(6);
      kryds();
      o.sat = vent(() => g.mark !== m, 30) < 1;
      o.sw = g.mark?.sw;
      o.besked = toast();
      trin(60);
      kryds('up');
      trin(1);
      kryds();
      o.hop = toast();
      trin(30);
      o.efter = g.sim.ctrl.sw;
      o.retning = retning();
      return o;
    });
    say(
      `${n}: ↓ i switch, og ↑ starter switch`,
      q.koerte === -1 &&
        q.sat &&
        q.sw === true &&
        /km\/h, switch\. Hold/.test(q.besked) &&
        /km\/h, switch$/.test(q.hop) &&
        q.efter === -1 &&
        q.retning < -0.9,
      `\"${q.besked}\", \"${q.hop}\", og derfra kører han ${q.efter === -1 ? 'switch' : 'forlæns'} (skiene mod farten ${q.retning.toFixed(2)})`,
    );
  }
  await ev(() => {
    window.manual = false;
  });
}
/** Det samme på tastaturet: M, B og piletasterne. */
async function maerketTast() {
  await ev(hjaelp);
  const trin = (k) => ev((k) => window.mk.trin(k), k),
    tast = async (k, b = 3) => {
      await page.keyboard.down(k);
      await trin(b);
      await page.keyboard.up(k);
      await trin(3);
    },
    se = () =>
      ev(() => ({
        kmt: window.mk.kmt(),
        boks: window.mk.boks(),
        toast: window.mk.toast(),
        maaler: window.mk.maaler(),
        tx: window.game.sim.input.tx,
        start: window.game.sim.spawn.navn,
      }));
  await ev(() => {
    window.ui.menu && window.ui.close();
    window.mk.start('Large');
    window.mk.trin(20);
  });
  await tast('KeyM', 5);
  const a = await se();
  await page.keyboard.down('KeyM');
  await trin(20);
  const b = await se();
  await page.keyboard.down('ArrowRight');
  await trin(3);
  const c = await se();
  await page.keyboard.up('ArrowRight');
  await trin(3);
  await tast('ArrowRight');
  await tast('ArrowLeft');
  const d = await se();
  await page.keyboard.up('KeyM');
  await trin(75);
  await page.keyboard.down('ArrowRight');
  await trin(3);
  const e = await se();
  await page.keyboard.up('ArrowRight');
  await trin(3);
  await page.keyboard.down('KeyB');
  await trin(1);
  const f = await se();
  await page.keyboard.up('KeyB');
  const skal = (Math.floor(a.kmt / 2) + 1) * 2;
  say(
    'tastatur: M, B og ← →',
    a.toast.includes(`Marker set: ${a.kmt} km/h. Hold M`) &&
      !a.boks &&
      b.boks &&
      b.kmt === a.kmt &&
      c.kmt === skal &&
      c.tx === 0 &&
      d.kmt === skal &&
      !e.boks &&
      e.tx === 1 &&
      e.kmt === skal &&
      e.start === a.start &&
      f.maaler === skal,
    `sat ved ${a.kmt}, hold M og → giver ${d.kmt}, B starter med ${f.maaler}, og → alene drejer stadig overkroppen`,
  );
  await ev(() => {
    window.manual = false;
  });
}
