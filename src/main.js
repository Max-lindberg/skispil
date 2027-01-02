import { BOARDS, SKIS, defaults } from './core/config.js';
import { loadJolt } from './core/jolt.js';
import { defaultRider } from './core/sim.js';
import { laes } from './core/maerke.js';
import { CLASSIC, PARK } from './core/baner.js';
import { Andre } from './andre.js';
import { DEFAULT_MAP } from './core/terrain.js';
import { Sound } from './audio.js';
import { Game } from './game.js';
import { PADS } from './input.js';
import { RUM } from './pakke.js';
import { VIEWS } from './render/camera.js';
import { LOOKS } from './render/post.js';
import { FINGRE } from './enhed.js';
import { FxSound, Replay } from './replay.js';
import { FX } from './render/spray.js';
import { OUTFITS, defaultLook, foerSyv, fuld, nyBrille } from './render/looks.js';
import { h } from './ui/dom.js';
import { checkMap } from './ui/editor.js';
import { Kort } from './ui/kort.js';
import { Maerke } from './ui/maerke.js';
import { ReplayUI } from './ui/replayui.js';
import { startHtml } from './ui/start.js';
import { Touch } from './ui/touch.js';
import { UI } from './ui/ui.js';

const KEY = 'tordenparken-1',
  STD = JSON.stringify(PARK);
/** Gemmer dine valg i browseren. */
const store = {
  data: {},
  load() {
    try {
      this.data = JSON.parse(localStorage.getItem(KEY)) ?? {};
    } catch {
      this.data = {};
    }
    const d = this.data,
      // nye felter kan komme til i senere udgaver: læg det gemte oven på standarden
      mix = (a, b) => {
        if (!b || typeof b !== 'object' || Array.isArray(a)) return b ?? a;
        const o = { ...a };
        for (const k of Object.keys(b))
          o[k] = a?.[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) ? mix(a[k], b[k]) : b[k];
        return o;
      };
    d.rider = { ski: mix(defaultRider('ski'), d.rider?.ski), board: mix(defaultRider('board'), d.rider?.board) };
    if ((d.v ?? 1) < 2) {
      // Udgave 2 står mere oprejst og afslappet. Har man aldrig selv rørt stillingen, følger den med.
      for (const [g, gl] of [
        ['ski', { width: 0.34, crouch: 0.3, arms: 0.45 }],
        ['board', { crouch: 0.34, arms: 0.4 }],
      ]) {
        const S = d.rider[g].stance[g],
          ny = defaultRider(g).stance[g];
        for (const k in gl) if (S[k] === gl[k]) S[k] = ny[k];
      }
      if (
        d.look &&
        JSON.stringify({ ...d.look, goggles: 0 }) === JSON.stringify({ ...OUTFITS.torden, goggles: 0, navn: 'Torden' })
      )
        d.look = defaultLook(); // sættet hed Torden dengang
      d.v = 2;
    }
    if (d.v < 3) {
      // Udgave 3: Steez-sættet har fået en smallere jakke og bredere bukser. Har man ikke selv rettet i det, får man det nye.
      const j = d.look?.jacket;
      if (j?.c1 === '#b9bcc0' && j.fit === 1.15 && j.length === 0.19) d.look = structuredClone(OUTFITS.steez);
      if (j?.c1 === '#efe9dc' && j.fit === 1.2 && j.length === 0.3 && j.hem === 0)
        d.look = structuredClone(OUTFITS.tall);
      d.v = 3;
    }
    if (d.v < 4) {
      // Udgave 4: tøjet har fået snit, tryk og nye goggles. Et outfit fra før siger intet om dem, og uden denne linje ville det arve hoodien fra det nye standardsæt.
      if (d.look) d.look = fuld(d.look);
      d.v = 4;
    }
    // Udgave 6: hjelmene er runde og matte og har et stort glas uden stel. Det kommer før udgave 5, som sammenligner med sættet, som det ser ud nu.
    if (d.v < 6 && d.look?.goggles) d.look.goggles = nyBrille(d.look);
    // Er alt i sættet a også i b? Huden er ens egen, og navnet kan være dansk
    const ens = (a, b) =>
      a && typeof a === 'object'
        ? Object.keys(a).every((k) => k === 'skin' || k === 'navn' || ens(a[k], b?.[k]))
        : a === b;
    if (d.v < 5) {
      // Udgave 5: Havregryn er standard for alle. Går man stadig i Steez fra før uden selv at have rettet i det, skifter man med.
      if (d.look && ens(fuld(OUTFITS.steez), fuld(d.look)))
        d.look = { ...defaultLook(), ...(d.look.skin && { skin: d.look.skin }) };
      d.v = 5;
    }
    if (d.v < 7) {
      // Udgave 7: standardsættet har fået mørke ski med en lys kant. Har man rettet det mindste i sættet, beholder man sine
      if (d.look && ens(foerSyv(), d.look)) d.look.gear = defaultLook().gear;
      d.v = 7;
    }
    d.look = mix(defaultLook(), d.look);
    // gemte navne fra den danske udgave bliver til de engelske
    const EN = {
        Havregryn: 'Oatmeal',
        Natskift: 'Night shift',
        Skolegård: 'Schoolyard',
        Skovbund: 'Forest floor',
        Hvidvask: 'Whitewash',
        Projektør: 'Spotlight',
        Penalhus: 'Pencil case',
        Postkort: 'Postcard',
        Stenbrud: 'Quarry',
        Drivtømmer: 'Driftwood',
        'Kogt krabbe': 'Boiled crab',
        Halvfems: 'Nineties',
        Dynejakken: 'The puffer',
        Skovhuggeren: 'The lumberjack',
        Skjult: 'Hidden',
        Nordlys: 'Northern lights',
        'Sort på sort': 'Black on black',
        Skolefoto: 'School photo',
        Tilfældigt: 'Random',
        Parkski: 'Park skis',
        Pudderski: 'Powder skis',
        Carveski: 'Carving skis',
        Nudelski: 'Noodle skis',
        Pudderbræt: 'Powder board',
        'Min egen': 'My own',
        Toppen: 'Top',
        Pudder: 'Powder',
        Mærke: 'Marker',
        Startsted: 'Start point',
      },
      omdoeb = (o) => {
        if (o && typeof o === 'object') for (const k in o) k === 'navn' ? (o[k] = EN[o[k]] ?? o[k]) : omdoeb(o[k]);
      };
    [d.look, d.rider, d.map, d.maerker, d.maps].forEach(omdoeb);
    d.tw = { ...defaults(), ...d.tw };
    d.maerker = laes(d.maerker);
    try {
      d.map = d.map ? checkMap(d.map) : structuredClone(PARK);
      // Den første park har fået XXXL. En bane, der er gemt fra før, sammenlignes også med udgaven uden hoppet
      const udenXXXL = (m) => ({
          ...m,
          spawns: m.spawns.filter((q) => q.navn !== 'XXXL'),
          objects: m.objects.filter((o) => o.size !== 'XXXL'),
        }),
        som = (a, ...B) => B.some((b) => JSON.stringify(a) === JSON.stringify(checkMap(b)));
      // Standardbanen hed før det samme som gemmenøglen. Er den gemt uden ændringer, følger den med til det nye navn. En ombygget bane beholder sit.
      if (
        d.map.name.toLowerCase() === KEY.slice(0, -2) &&
        som({ ...d.map, name: DEFAULT_MAP.name }, DEFAULT_MAP, udenXXXL(DEFAULT_MAP))
      )
        d.map = structuredClone(PARK);
      // Er Crab Park Classic gemt, som den var før, kommer hoppet med
      else if (som(d.map, udenXXXL(CLASSIC))) d.map = structuredClone(CLASSIC);
    } catch {
      d.map = structuredClone(PARK);
    }
  },
  save() {
    clearTimeout(this.t);
    this.t = setTimeout(() => this.write(), 250);
  },
  write() {
    const g = game;
    if (!g) return;
    Object.assign(this.data, {
      film: { look: g.post.look, styrke: g.post.styrke, sloer: g.post.sloer },
      egen: g.egen || undefined,
      autoSkarp: g.autoSkarp,
      rider: g.cfg,
      look: g.look,
      tw: g.tw,
      map:
        JSON.stringify(g.map) === STD
          ? undefined
          : g.map /* standardbanen gemmes ikke, så rettelser i den altid slår igennem */,
      gear: g.gear,
      tid: g.time0,
      view: g.cam.view,
      steady: g.cam.op.rolig || undefined,
      pixels: g.maxPixels,
      quality: g.quality,
      invertY: g.input.invertY,
      ryst: g.input.ryst,
    });
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      ui.toast('There is no room to save more maps in the browser', 5000);
    }
  },
  reset() {
    const { maps, alene, snak } = this.data;
    localStorage.setItem(KEY, JSON.stringify({ maps, alene, snak })); // har man sagt nej til de andre eller chatten, bliver det ved det
    this.write = () => {};
  },
};

let game = null,
  ui = null;
const el = document.getElementById('ui'),
  // startbilledet står allerede i index.html, så det kan ses, før koden er læst
  load = document.querySelector('.load') ?? document.body.appendChild(h('div.load'));
if (!load.firstElementChild) load.innerHTML = startHtml();

async function start() {
  // Lad startbilledet blive tegnet én gang, før det tunge begynder. Fanen kan være skjult, og så kommer der intet billede at vente på.
  await new Promise((r) => (requestAnimationFrame(() => setTimeout(r)), setTimeout(r, 150)));
  store.load();
  // Browserens lydtjeneste kan være flere sekunder om at vågne, og den første AudioContext står stille og venter på den. Et spørgsmål til den vækker den, mens alt det andet bliver hentet
  navigator.mediaDevices?.enumerateDevices?.().catch(() => {});
  // skrifterne bruges også på flag, tøj og ski
  await Promise.all([
    document.fonts.load('400 40px "Archivo Black"'),
    document.fonts.load('600 16px "Archivo Variable"'),
  ]).catch(() => {});
  const J = await loadJolt();
  await new Promise((r) => setTimeout(r, 30));
  game = new Game(J, document.getElementById('c'), store.data, { mobil: FINGRE });
  game.quality = store.data.quality ?? (FINGRE ? 'lav' : 'høj');
  game.input.ryst = store.data.ryst ?? 1;
  game.input.invertY = !!store.data.invertY;
  ui = new UI(game, el, store);
  const rp = new Replay(game),
    rui = new ReplayUI(game, rp, el, ui),
    M = (ui.maerke = new Maerke(game, ui, store)),
    K = (ui.kort = new Kort(game, ui)),
    I = game.input;
  Object.assign(window, {
    game,
    ui,
    replay: rp,
    rui,
    store,
    data: { OUTFITS, SKIS, BOARDS },
    lydklasser: { Sound, FxSound },
  }); // til prøverne

  // ---- lyd (må først starte efter et klik eller tast)
  let snd = null,
    sover = null; // hele motoren, bygget bag startbilledet
  Sound.sted = game.natur;
  const lyd = () =>
    new Sound(new AudioContext({ latencyHint: 'interactive' }), store.data.vol ?? 0.8, !!store.data.blafrer);
  const wake = (e) => {
    if (e?.type === 'pointerdown' && e.pointerType === 'touch') return; // en finger tæller først som et tryk, når den slipper glasset
    if (!snd) {
      snd = sover ?? lyd();
      game.fxs = new FxSound(snd);
      rp.sound = new FxSound(snd);
      window.snd = snd;
    }
    if (snd.ctx.state !== 'running') snd.ctx.resume(); // 'suspended', eller 'interrupted' på en iPhone efter et opkald
  };
  for (const e of ['pointerdown', 'pointerup', 'click', 'keydown']) addEventListener(e, wake, { passive: true });
  game.on('volume', (v) => snd?.volume(v));
  game.on('blafrer', (v) => snd && (snd.blafrer = v));

  let wasRail = 0,
    wasG = 1;
  game.on('tick', ({ dt, S, fx, ev }) => {
    if (dt > 0) rp.record(S, fx);
    game.fxs?.step(fx, game.sim.terrain, S);
    for (const e of ev) if (e.type === 'release') snd?.hit('release', 1);
    // rystelser og kameraryk ved landing, rail og styrt
    if (fx[FX.ground] && !wasG && game.fxs?.vn > 1.5 && !fx[FX.rail]) {
      const k = Math.min(1, game.fxs.vn / 9);
      I.rumble(k, k * 0.6, 90 + k * 160);
      game.cam.bump(k * 0.9);
    }
    if (fx[FX.rail] && !wasRail) I.rumble(0.45, 0.9, 120);
    else if (fx[FX.rail] && game.frameN % 6 === 0) I.rumble(0.04, 0.3, 110);
    if (ev.some((e) => e.type === 'crash')) {
      I.rumble(1, 1, 350);
      game.cam.bump(1.2);
    }
    if (ev.some((e) => e.type === 'grab')) I.rumble(0.15, 0.5, 60);
    // I en butter kan man mærke skien blive ladt op, og det giver et dunk, når den smider ham op
    const lad = game.sim.ctrl.butter.lad;
    if (lad > 0.05 && game.frameN % 6 === 0) I.rumble(0, 0.35 * lad * lad, 110);
    for (const e of ev)
      if (e.type === 'pop') {
        I.rumble(0.3 + 0.6 * e.lad, 0.5, 130);
        snd?.hit('pop', 0.5 + 0.6 * e.lad);
      }
    wasRail = fx[FX.rail];
    wasG = fx[FX.ground];
  });
  for (const n of ['gear', 'map']) game.on(n, () => rp.clear());
  game.on('replay', () => rui.open());

  // ---- knapper
  const spawnBy = (d) => {
      const L = K.paaLinjen(),
        i = Math.max(
          0,
          L.findIndex((s) => s.navn === game.sim.spawn.navn),
        );
      const s = L[(i + d + L.length) % L.length];
      game.respawn(s);
      ui.toast(s.navn);
    },
    A = {
      igen: () => game.respawn(),
      mærke: () => M.ned(),
      til: () => M.til(),
      kamera: () => {
        const V = Object.keys(VIEWS);
        game.cam.view = V[(V.indexOf(game.cam.view) + 1) % V.length];
        game.cam.reset();
        ui.toast(VIEWS[game.cam.view]);
        store.save();
      },
      film: () => {
        const K = Object.keys(LOOKS).filter((k) => k !== 'egen' || game.egen);
        game.post.look = K[(K.indexOf(game.post.look) + 1) % K.length];
        ui.toast(`Look: ${LOOKS[game.post.look].navn}`);
        store.save();
      },
      gear: () => {
        game.applyRider(game.gear === 'ski' ? 'board' : 'ski');
        ui.toast(game.gear === 'ski' ? 'Ski' : 'Snowboard');
        store.save();
      },
    };
  const fingre = (ui.touch = new Touch(game, ui, store, {
    menu: () => ui.open(),
    igen: A.igen,
    chat: () => ui.chat.aabn(),
  }));
  I.on.any = (n, e) => {
    const [src, k] = n.split(':');
    if (n === 'klar' || n === 'væk') {
      // en controller blev tændt eller slukket
      if (K.aaben) K.igen();
      else if (ui.menu) ui.again();
      else if (n === 'væk' && game.mode === 'play' && !window.testing) ui.open('kør');
      ui.toast(n === 'klar' ? `${PADS[I.type].navn} ready` : 'The controller is off');
      ui.showHint();
      return;
    }
    if (src === 'pad') {
      wake();
      if (rui.root) return rui.pad(k);
      if (K.aaben) return K.pad(k);
      if (ui.menu) return k === 'touch' && !ui.editor ? K.aabn() : ui.pad(k);
      ({
        triangle: A.igen,
        down: A.mærke,
        up: A.til,
        left: () => M.side(-1) || spawnBy(-1),
        right: () => M.side(1) || spawnBy(1),
        r3: A.kamera,
        l3: A.gear,
        touch: () => K.aabn(),
        create: () => rui.open(),
        options: () => ui.open(),
      })[k]?.();
      return;
    }
    if (rui.root) return;
    if (K.aaben) return K.tast(k);
    if (k === 'Tab' && !ui.editor) return K.aabn();
    if (k === 'Escape') return ui.menu ? ui.editor || ui.close() : ui.open();
    if (ui.menu) return;
    if (k === 'Enter' || k === 'NumpadEnter') {
      e.preventDefault();
      return ui.chat.aabn();
    }
    if (/^Digit[1-9]$/.test(k)) {
      const s = K.paaLinjen()[+k[5] - 1];
      if (s) {
        game.respawn(s);
        ui.toast(s.navn);
      }
    }
    ({
      KeyR: A.igen,
      KeyM: A.mærke,
      KeyB: A.til,
      ArrowLeft: () => M.side(-1, k),
      ArrowRight: () => M.side(1, k),
      KeyC: A.kamera,
      KeyF: A.film,
      KeyG: A.gear,
      KeyT: () => rui.open(),
      KeyH: () => ui.hud.classList.toggle('off'),
    })[k]?.();
  };
  // garderoben: træk for at dreje, rul for at zoome
  game.canvas.addEventListener(
    'pointermove',
    (e) =>
      game.mode === 'wardrobe' &&
      !e.defaultPrevented &&
      e.buttons &&
      e.pointerType !== 'touch' &&
      game.orbit.drag(e.movementX, e.movementY),
  ); // fingre: se touch.js
  game.canvas.addEventListener('wheel', (e) => game.mode === 'wardrobe' && game.orbit.zoom(e.deltaY), {
    passive: true,
  });
  // træk en fil ind i vinduet
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', async (e) => {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (!f) return;
    const t = await f.text();
    if (t.includes('"skispil-replay"')) {
      if (ui.menu) ui.close();
      if (!rui.root && rp.n < 30) for (let i = 0; i < 40; i++) game.frame(1 / 60);
      rui.open();
      rui.load(t);
    } else ui.importMap(t);
  });
  addEventListener('beforeunload', () => store.write());

  // ---- de andre spillere. Prøver og robotter kommer aldrig ind i det rigtige rum: ?rum=navn giver et andet, og et tomt navn er alene
  const andre = (game.andre = new Andre(game, {
    rum: new URLSearchParams(location.search).get('rum') ?? (navigator.webdriver ? '' : RUM),
    mobil: FINGRE,
    vedAntal: (n) => ui.antal(n),
    vedBesked: (b) => ui.chat.ind(b),
    vedNummer: (id, p) => ui.chat.nummer(id, p),
  }));

  // ---- billeder i sekundet
  let last = performance.now(),
    n = 0,
    t0 = last;
  ui.fpsEl.hidden = !store.data.fps;
  const step = (dt) => {
    if (rp.busy) return;
    if (game.mode !== 'play') {
      I.read(dt); // så controlleren virker i menuer
      M.pause(dt);
      snd && game.mode !== 'replay' && snd.quiet();
    }
    if (game.mode === 'replay') {
      rui.tick(dt);
      rp.frame(dt);
      if (rp.wasPlaying !== rp.playing) rui.sync();
      rp.wasPlaying = rp.playing;
    } else game.frame(dt);
  };
  window.step = step;
  const loop = (t) => {
    requestAnimationFrame(loop);
    // Det første billede kan være bestilt, før `last` blev sat. Baglæns tid ville få tastaturets bløde start til at løbe løbsk (input.js)
    const dt = Math.max(0, Math.min(0.1, (t - last) / 1000));
    last = t;
    if (window.manual) return;
    if (!rp.busy) game.tilpas(dt); // ikke under videoeksport
    if (game.mode !== 'play') ui.chat.luk(); // fx menuen, kortet eller et replay fra controlleren
    fingre.tick();
    step(dt);
    n++;
    if (t - t0 > 500) {
      window.fps = (n * 1000) / (t - t0);
      if (store.data.fps)
        ui.fpsEl.textContent = `${Math.round(window.fps)} fps${game.skarp.k < 0.995 ? `, resolution ${Math.round(game.skarp.k * 100)} %` : ''}`;
      n = 0;
      t0 = t;
    }
    ui.hud.style.visibility =
      ui.antalEl.style.visibility =
      ui.chat.el.style.visibility =
        store.data.nohud ? 'hidden' : '';
  };
  if (!store.data.alene) andre.opvarm();
  if (!location.search.includes('kold')) await game.warmup();
  // Lyden bygges her og sover, til man rører noget. I klikket på Ride stod billedet stille imens. Vil browseren ikke være med til det, bygges den i klikket
  try {
    sover = lyd();
    sover.ctx.suspend().catch(() => {});
    sover.rum.byg();
  } catch {
    sover = null;
  }
  last = performance.now();
  step(0.016);
  game.post.klar(game.world.scene, game.camera);
  ui.varm();
  if (!location.search.includes('direkte')) ui.open('kør');
  requestAnimationFrame(loop);
  load.classList.add('aaben'); // kæberne åbner sig, og bakken kommer til syne
  setTimeout(() => load.remove(), 620);
  window.ready = true;
  setTimeout(() => store.data.alene || andre.start(), 1500); // ens eget spil skal køre først
}
start().catch((e) => {
  console.error(e);
  load.classList.add('fejl');
  load.querySelector('span').textContent = /webgl/i.test(e.message)
    ? 'The game needs a browser with 3D graphics. Try Chrome.'
    : `Something went wrong: ${e.message}`;
});
