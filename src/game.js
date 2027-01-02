import { NeutralToneMapping, PerspectiveCamera, Quaternion, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
import { PARK } from './core/baner.js';
import { Sim, defaultRider } from './core/sim.js';
import { GRABS, defaults } from './core/config.js';
import { emptyInput } from './core/controller.js';
import { Input } from './input.js';
import { FollowCam, OrbitCam } from './render/camera.js';
import { linse } from './render/linse.js';
import { defaultLook } from './render/looks.js';
import { Glas } from './render/objektiv.js';
import { Operatoer } from './render/operatoer.js';
import GrebTraad from './core/greb-traad.js?worker&inline';
import { grabKrop, pakUd } from './core/reach.js';
import { Post } from './render/post.js';
import { RiderView } from './render/riderview.js';
import { SnowLook, TRACK, Tracks, smaaSpor } from './render/snow.js';
import { FX, Snowfall, Spray, readFx } from './render/spray.js';
import { SNELYS } from './render/spray-lys.js';
import { World } from './render/world.js';
import { Natur } from './natur/natur.js';

/** Hele spillet: simulering, billede, styring. Menuer, lyd og replay hægtes på udefra (se main.js). */
const SKALA = 0.75; // scenens størrelse i forhold til skærmen. Udjævningen over tid (post.js) bygger den fulde skarphed op igen
const NAT = 0.88; // om natten er lamper og nordlys dyrere, så scenen tegnes lidt mindre. Ellers falder de tungeste billeder under 60 i sekundet i 2560x1440
export class Game {
  /** mobil: et mindre grafikkort og en lille skærm (telefon eller tablet). */
  constructor(J, canvas, save = {}, { mobil = false } = {}) {
    this.canvas = canvas;
    this.save = save;
    const r = (this.renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    }));
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = NeutralToneMapping;
    r.info.autoReset = false;
    this.maxPixels = save.pixels ?? (mobil ? 1.2e6 : 2560 * 1440);
    this.autoSkarp = save.autoSkarp ?? true;
    this.skarp = { k: 1, L: [], t: 0, siden: 0, vent: 4, trin: 0, foer: 0, op: false, pause: 0, laenge: 15 };
    // På en computer er målet 80 billeder i sekundet. En telefon viser 60, og flere gør den kun varm. Til gengæld må scenen blive mindre dér.
    Object.assign(this.skarp, mobil ? { fart: 58, bund: 0.45 } : { fart: 80, bund: 0.6 });
    this.camera = new PerspectiveCamera(60, 1, 0.08, 14000);
    this.post = new Post(r);
    if (mobil) this.post.ao = 0; // på en telefon går skyggerne i kroge ud over skarpheden, og de kan ikke ses på så lille en skærm
    Object.assign(this.post, save.film ?? {});
    this.egen = save.egen ?? '';
    if (this.egen) this.post.setEgen(this.egen);
    this.cfg = save.rider ?? { ski: defaultRider('ski'), board: defaultRider('board') };
    this.gear = save.gear ?? 'ski';
    this.look = save.look ?? defaultLook();
    this.tw = { ...defaults(), ...(save.tw ?? {}) };
    this.map = save.map ?? PARK;
    this.sim = new Sim(J, { map: this.map, rider: this.cfg[this.gear], tweaks: this.tw });
    if (mobil || r.capabilities.maxTextureSize < TRACK.H) smaaSpor();
    this.tracks = new Tracks();
    this.snow = new SnowLook(this.tracks, r, mobil);
    this.world = new World(r, this.sim.terrain, this.snow, mobil ? 2048 : 4096);
    this.world.kamera = this.camera; // lampen på kameraet i Urban film (by.js)
    this.view = new RiderView(this.world.scene, this.cfg[this.gear], this.look, r);
    this.spray = new Spray(this.snow.uniforms.uSnow.value);
    this.flakes = new Snowfall(this.world.scene);
    this.cam = new FollowCam(this.camera);
    this.cam.view = save.view ?? 'follow';
    this.cam.op = new Operatoer(this);
    this.post.rude = new Glas();
    this.cam.op.rolig = !!save.steady;
    this.orbit = new OrbitCam(this.camera);
    this.input = new Input();
    this.S = this.sim.snapshot();
    this.fx = readFx(this.sim);
    this.com = new Vector3();
    this.mode = 'play'; // play | pause | wardrobe | replay
    this.frameN = 0;
    this.time = 0;
    this.hooks = [];
    this.listeners = {};
    this.natur = new Natur(this); // luften, folk og maskiner (natur/natur.js)
    this.natur.bane(this.sim.terrain);
    // `time` er fra dengang, formiddag var standard og blev gemt hos alle, også dem, der aldrig havde valgt den
    this.setTime(save.tid ?? (save.time === 'formiddag' ? null : save.time) ?? 'solnedgang');
    this.resize();
    addEventListener('resize', () => this.resize());
    this.forberedGreb();
    this.respawn(this.map.spawns[0]);
  }
  on(n, f) {
    (this.listeners[n] ??= []).push(f);
  }
  tell(n, d) {
    for (const f of this.listeners[n] ?? []) f(d);
  }

  resize(w = innerWidth, h = innerHeight, dpr = devicePixelRatio) {
    // skærpen begrænses til et fast antal billedpunkter, så store skærme også holder 60
    this.ratio = Math.min(dpr, Math.sqrt(this.maxPixels / (w * h)));
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  /**
   * Holder farten, når grafikkortet er presset (et svagere kort, eller andre programmer, der også bruger det): scenen tegnes lidt mindre.
   * Målet er 80 billeder i sekundet (58 på en telefon), eller det skærmen kan vise. Går det let igen, skrues der langsomt op.
   */
  tilpas(dt) {
    const q = this.skarp;
    if (!this.autoSkarp) {
      q.L.length = 0;
      if (q.k < 1) this.#skaler(1);
      return;
    }
    q.L.push(dt);
    q.t += dt;
    if (q.t < 0.5) return;
    // de to langsomste billeder tæller ikke med: et enkelt hak er ikke et presset grafikkort
    const L = q.L.sort((a, b) => a - b).slice(0, -2),
      snit = L.length ? L.reduce((a, b) => a + b, 0) / L.length : 0.1,
      skaerm = Math.min(L[0] ?? 1, 1 / 60), // det korteste mellemrum viser, hvor hurtig skærmen er
      maal = Math.max(skaerm * 1.08, 1 / q.fart);
    q.siden += q.t;
    q.pause -= q.t;
    q.t = 0;
    q.L = [];
    if (snit > maal) {
      if (q.pause > 0) return;
      if (q.op) q.vent = Math.min(60, q.vent * 2); // sidste skridt op var for meget
      q.op = false;
      if (!q.trin) q.foer = snit;
      if (q.trin >= 3 && snit > q.foer * 0.95) {
        // Det hjælper ikke, så det er ikke billedpunkterne, der bremser. Tilbage til fuld skarphed.
        q.pause = q.laenge = Math.min(240, q.laenge * 2);
        q.trin = 0;
        this.#skaler(1);
      } else if (q.k > q.bund) {
        q.trin++;
        this.#skaler(Math.max(q.bund, q.k * Math.max(0.85, Math.min(0.96, Math.sqrt(maal / snit) * 0.98))));
      }
    } else {
      q.trin = 0;
      if (q.op && q.siden > 3) {
        q.op = false;
        q.vent = 4;
      }
      if (q.k < 1 && q.siden > q.vent && snit < Math.max(skaerm * 1.03, maal * 0.8)) {
        this.#skaler(Math.min(1, q.k * 1.08));
        q.op = true;
      }
    }
  }
  #skaler(k) {
    this.skarp.k = k;
    this.skarp.siden = 0;
    this.post.skala = SKALA * k * (this.world.T?.night ? NAT : 1);
  }
  setTime(id) {
    this.time0 = id;
    this.lys(id);
    this.tell('time', id);
  }
  /** Sætter lyset uden at røre spillerens eget valg (Urban film). id = navnet i TIMES eller selve lyset. */
  lys(id) {
    this.world.setTime(id);
    this.#skaler(this.skarp.k);
    const T = this.world.T;
    this.spray.u.uSun.value.copy(this.world.dir);
    this.spray.u.uS.value.set(...T.sun).multiplyScalar(T.night ? 0.25 : T.snow ? 0.1 : Math.min(2.4, T.si * 0.42));
    // snerøg i solen er lige så lys som sneen under den, og på skyggesiden er den lidt mørkere og blå af himlen
    const him = T.E ? T.env * Math.min(1, Math.sin((T.el * Math.PI) / 180) * 1.6 + 0.3) : 0.6,
      A = (T.E ? [0.5, 0.62, 0.85] : T.hor).map((x) => x * him),
      { uC, uA } = this.spray.u;
    if (T.night) {
      uC.value.set(0.56, 0.57, 0.58);
      uA.value.set(0.3, 0.32, 0.36);
    } else {
      uC.value.set(...T.sun.map((x, i) => x * T.si * 0.155 + A[i]));
      uA.value.set(...T.sun.map((x, i) => x * T.si * 0.075 + A[i]));
    }
    this.natur.tid(T, this.world.dir);
    this.flakes.u.uC.value.copy(uC.value);
    this.stoevFoer = null; // farverne er lige sat, så dem fra før Urban film må ikke lægges tilbage oven i
  }

  /** Skift mellem ski og bræt eller nye mål. */
  /** Alle grebsstillinger findes i en baggrundstråd, så spillet aldrig står stille, når hånden rækker ud. */
  forberedGreb() {
    const r = this.sim.rider,
      nr = (this.grebNr = (this.grebNr ?? 0) + 1);
    r.grabCache = {};
    try {
      this.traad ??= new GrebTraad();
    } catch {
      return; // uden baggrundstråd findes stillingerne, når de skal bruges
    }
    r.paaVej = true;
    this.traad.onmessage = ({ data }) => {
      if (data.nr !== this.grebNr) return;
      for (const [k, P] of data.ud) r.grabCache[k] ??= pakUd(r, P);
      if (data.slut) r.paaVej = false;
    };
    this.traad.onerror = () => (r.paaVej = false);
    this.traad.postMessage({
      nr,
      gear: r.gear,
      body: r.cfg.body,
      shape: r.shape,
      grabs: r.cfg.grabs ?? GRABS,
      goofy: !!r.stance.goofy,
      footLocal: r.footLocal.map((f) => ({ ...f })),
      boardYaw: r.boardYaw,
      inertiK: r.inertiK,
      setback: r.stance.setback,
    });
  }
  applyRider(gear = this.gear, keep = true) {
    const sp = this.sim.spawn;
    this.gear = gear;
    this.sim.setRider(this.cfg[gear], false);
    this.view.set(this.cfg[gear], this.look);
    this.forberedGreb();
    this.respawn(keep ? sp : this.map.spawns[0]);
    this.tell('gear', gear);
  }
  /** Vis altid det færdige greb. Interpolation af de enkelte knogler slipper både hånd og bindinger. */
  visGreb(spec) {
    this.grebFocus = null;
    this.grebVis = spec;
    this.grebDirty = true;
  }
  stopGreb() {
    if (!this.grebVis) return;
    this.grebFocus = this.grebVis = null;
    this.grebDirty = false;
    this.respawn();
  }
  #grebTrin() {
    const { i, G, si, side, tx, ty } = this.grebVis,
      r = this.sim.rider,
      pose = grabKrop(r, i, G, si, side, tx, ty),
      at = this.sim.placeAt.clone();
    at.y += 1.18;
    r.place(pose, at, this.sim.placeQ, _nul);
    this.sim.snapshot(this.S);
    readFx(this.sim, this.fx);
    this.fx[FX.ground] = 0;
    this.fx[FX.airT] = 1;
    this.fx[FX.grabL] = i === 0 ? 1 : 0;
    this.fx[FX.grabR] = i === 1 ? 1 : 0;
    this.grebDirty = false;
  }
  setMap(map) {
    this.map = map;
    this.sim.setMap(map);
    this.tracks.clear();
    this.world.terrain = this.sim.terrain;
    this.world.build();
    this.natur.bane(this.sim.terrain);
    this.post.klar(this.world.scene, this.camera);
    this.respawn(map.spawns[0]);
    this.tell('map', map);
  }
  respawn(sp = this.sim.spawn) {
    this.sim.respawn(sp);
    this.sim.snapshot(this.S);
    readFx(this.sim, this.fx);
    this.view.last = null;
    this.cam.reset();
    this.post.rude.toem();
    this.spray.clear();
    this.natur.start(sp);
    if (this.grebVis) this.grebDirty = true;
    this.tell('spawn', sp);
  }

  /**
   * Opvarmning under indlæsningen: hop, kast, grab, landing, sving, opbremsning, rail, pudder og styrt køres igennem én gang uden at blive vist.
   * Så har browseren oversat koden, før det gælder, og det første hop hakker ikke.
   */
  async warmup() {
    const { sim } = this,
      T = sim.terrain,
      k = T.kickers.find((q) => q.P.navn === 'Medium') ?? T.kickers[0],
      rl = T.rails[0],
      tur = [];
    // et skulpteret afsæt er langt: begynd oppe på det med den fart, der bringer ham ud over kanten med 14 m/s
    const op = k?.type ? k.L - 20 : -7,
      fart = k?.type ? Math.sqrt(196 + 21 * (k.lipY - k.Y[Math.floor(op / 0.05)])) : k && 3.5 * Math.sqrt(k.P.gap);
    if (k)
      tur.push([
        { x: k.x0 + k.n * op, s: k.s0 + k.c * op, v: fart, yaw: k.o.yaw },
        2.6,
        (t, c, i) => {
          const op = c.grounded && c.lip?.k.kind === 'kicker' && c.lip.t > 0.3 ? -1 : t < 1.3 ? 1 : 0;
          i.tx = -0.7 * op;
          i.ty = -0.6 * op;
          i.crouch = op < 0 ? 1 : 0;
          if (!c.grounded) i[c.airT < 0.65 ? 'handR' : 'handL'] = c.airT > 0.12 ? 1 : 0;
        },
      ]);
    if (rl)
      tur.push([
        { x: rl.seg[0].ax, s: -rl.seg[0].az - 6, v: 7, yaw: rl.o?.yaw },
        1.3,
        (t, c, i) => (i.tx = c.onRail ? 0.8 : 0),
      ]);
    tur.push([
      { x: 0, s: 80, v: 9 },
      1,
      (t, c, i) => ((i.lean = t < 0.6 ? Math.sin(t * 6) : 0), (i.brake = t > 0.6 ? 1 : 0)),
    ]);
    tur.push([{ x: -T.half - 14, s: 80, v: 9, vælt: true }, 1, (t, c, i) => (i.lean = Math.sin(t * 6))]);
    let n = 0;
    for (const [sp, sek, styr] of tur) {
      sim.respawn({ navn: '', ...sp });
      for (let t = 0; t < sek; t += 1 / 60) {
        const i = emptyInput();
        styr(t, sim.ctrl, i);
        sim.advance(1 / 60, i);
        if (sp.vælt && t > 0.5 && !sim.ctrl.crashed) sim.ctrl.crash('opvarmning');
        sim.snapshot(this.S);
        readFx(sim, this.fx);
        this.stamp();
        this.spray.emit(this.S, this.fx, 1 / 60, 1.7, this.gear === 'board', 0.1);
        this.spray.step(1 / 60, (x, z) => T.visible(x, z), 0, 0);
        if (n++ % 8 === 0)
          this.view.update(this.S, 1 / 60, {
            wind: [0, 0, 0],
            g: this.tw.gravity,
            t: t,
            grab: [this.fx[FX.grabL], this.fx[FX.grabR]],
            sub: 5,
          });
      }
      await new Promise((r) => setTimeout(r, 0));
    }
    sim.drain();
    this.tracks.clear();
    this.respawn(this.map.spawns[0]);
  }

  /** Aftryk i sneen, regnet ud fra skienes sted. Virker derfor også i replay og for de andre spillere (sh = skiens mål, segs = dens stykker). */
  stamp(S = this.S, sh = this.cfg[this.gear].shape, segs = this.view.segs) {
    const T = this.sim.terrain,
      n = S.length > 19 * 7 ? 2 : 1;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 5; j++) {
        const e = (14 + i * 5 + j) * 7,
          x = S[e],
          y = S[e + 1],
          z = S[e + 2],
          qx = S[e + 3],
          qy = S[e + 4],
          qz = S[e + 5],
          qw = S[e + 6],
          ux = 2 * (qx * qy - qz * qw),
          uy = 1 - 2 * (qx * qx + qz * qz),
          uz = 2 * (qy * qz + qx * qw);
        if (uy < 0.25) continue;
        const sg = segs[j],
          w =
            (sh.waist +
              ((sg.zc < 0 ? sh.tip : sh.tail) - sh.waist) * Math.min(1, Math.abs(sg.zc) / (0.42 * sh.length)) ** 2) /
            2,
          bx = x - ux * 0.012,
          by = y - uy * 0.012,
          bz = z - uz * 0.012,
          rx = 1 - 2 * (qy * qy + qz * qz),
          ry = 2 * (qx * qy + qz * qw),
          rz = 2 * (qx * qz - qy * qw);
        const L = T.visible(bx - rx * w, bz - rz * w) - (by - ry * w),
          R = T.visible(bx + rx * w, bz + rz * w) - (by + ry * w);
        if (Math.max(L, R) < 0.0025) continue;
        let fx = -(2 * (qx * qz + qy * qw)),
          fz = -(1 - 2 * (qx * qx + qy * qy));
        const l = Math.hypot(fx, fz) || 1;
        fx /= l;
        fz /= l;
        // vinkelret i kortet: højre = (-fz, fx)
        const m = (L + R) / 2,
          roll = ((R - L) / (2 * w)) * Math.sign(rx * -fz + rz * fx || 1),
          pw = T.powder(bx, bz);
        this.tracks.stamp(
          bx,
          bz,
          fx,
          fz,
          sg.len / 2 + 0.05,
          w * Math.max(0.35, Math.hypot(rx, rz)),
          Math.min(0.4, Math.max(0.004, m) + 0.004),
          clampA(roll, 3),
          Math.abs(roll) > 0.12 && pw < 0.05 ? -Math.sign(roll) : 0,
          Math.min(0.022, Math.abs(roll) * 0.05),
        );
      }
  }

  /** I Urban film lyser arbejdslampen sneen i luften op (spray-lys.js). Bagfra gløder den, og forfra er den mat. */
  #stoevLys() {
    const { noegle: q } = this.world,
      { uSun, uE, uBund } = SNELYS,
      L = [uSun, uE, uBund];
    if (!q && !this.stoevFoer) return;
    if (!q) {
      L.forEach((u, i) => u.value.copy(this.stoevFoer[i]));
      this.stoevFoer = null;
      return;
    }
    this.stoevFoer ??= L.map((u) => u.value.clone());
    uSun.value.copy(q.dir);
    uE.value.set(...q.farve).multiplyScalar(q.k);
    uBund.value.copy(uE.value).multiplyScalar(0.08);
  }

  /** Et fiskeøje til skærmens form (linse.js). Det samme bruges igen, til navn, form eller styrke skifter. */
  #glas(navn, styrke) {
    const { width: w, height: h } = this.canvas,
      noegle = `${navn} ${styrke} ${w}x${h}`;
    if (this.glas?.noegle !== noegle) this.glas = Object.assign(linse(navn, w / h, styrke), { noegle });
    return this.glas;
  }

  wind(t) {
    const w = this.tw.wind,
      g = 0.6 + 0.4 * Math.sin(t * 0.31) + 0.35 * Math.sin(t * 0.83 + 2) * Math.sin(t * 0.21);
    return [w * 0.82 * g, 0, w * 0.35 * Math.sin(t * 0.13 + 1)];
  }

  /** Ét billede. dt = virkelig tid. */
  frame(dt) {
    this.frameN++;
    this.time += dt;
    for (const h of this.hooks) h(dt);
    let sdt = 0;
    if (this.mode === 'play') {
      const inp = this.input.read(dt);
      let n = 1,
        hel = false;
      try {
        n = this.sim.advance(dt, inp);
        if (n) this.sim.snapshot(this.S);
        hel = this.S.every(Number.isFinite);
      } catch (e) {
        console.error(e);
      }
      sdt = n / 480;
      if (n) {
        if (!hel) {
          // Sikkerhedsnet: går fysikken i stykker, bygges rytteren op på ny, og man starter forfra. Som regel når den at kaste en fejl, før tallene kan ses
          console.error('The physics broke and was restarted', JSON.stringify(inp));
          this.applyRider(this.gear, false);
          this.respawn();
          this.sim.snapshot(this.S);
        }
        readFx(this.sim, this.fx);
        this.stamp();
      }
      const ev = this.sim.drain();
      if (ev.length) this.tell('events', ev);
      this.tell('tick', { dt: sdt, S: this.S, fx: this.fx, ev });
    }
    this.clothDt = this.mode === 'wardrobe' ? dt : null; // tøjet lever videre i garderoben
    if (this.mode === 'wardrobe' && this.grebDirty) this.#grebTrin();
    this.draw(this.S, this.fx, sdt, dt, this.mode === 'kort' ? this.kortKam : null); // kortet ses fra luften (ui/kort.js)
    this.clothDt = null;
  }

  /** Tøjet regnes ca. 300 gange i sekundet: 5 trin pr. billede ved 60 Hz og 3 ved 120 Hz. Et enkelt langt billede ændrer ikke antallet. */
  #subs(dt) {
    this.dtAvg = (this.dtAvg ?? 1 / 60) + (Math.min(dt, 0.04) - (this.dtAvg ?? 1 / 60)) * 0.06;
    return this.quality === 'lav' ? 3 : Math.max(3, Math.min(5, Math.round(this.dtAvg * 300)));
  }

  /** Flytter krop, tøj og snerøg et skridt uden at tegne. Et replay løber op til et klip med den, så tøjet er faldet til ro, når billedet kommer. */
  flyt(S, F, sdt, dt) {
    const T = this.sim.terrain,
      w = this.wind(F[0]),
      vis = (x, z) => T.visible(x, z);
    vis.base = (x, z) => T.base(x, -z);
    vis.pudder = (x, z) => T.powder(x, z);
    this.com.set((S[0] + S[14]) / 2, (S[1] + S[15]) / 2, (S[2] + S[16]) / 2);
    this.view.update(S, this.clothDt ?? sdt, {
      wind: w,
      g: this.tw.gravity,
      t: this.clothDt ? this.time : F[0],
      grab: [F[FX.grabL], F[FX.grabR]],
      sub: this.#subs(dt),
      jord: vis,
      styrt: F[FX.phase] === 5,
      fx: F,
    });
    if (sdt > 0) {
      this.spray.emit(S, F, sdt, 1.7, this.gear === 'board', this.gear === 'board' ? 0.13 : 0.05);
      this.spray.step(sdt, vis, w[0], w[2]);
    }
    return { w, vis };
  }
  /** Tegner en tilstand. Bruges af både spil, replay og videoeksport. */
  draw(S, F, sdt, dt, camera = null) {
    const { w, vis } = this.flyt(S, F, sdt, dt);
    this.cam.F = F;
    // et replay har sit eget kamera og siger selv, hvilken linse der sidder på (replay.js)
    const syn = camera?.(this.camera) ?? {};
    if (!camera && this.mode === 'wardrobe') {
      // Når en del trækkes, må kameraet ikke flytte sig med den.
      const focus = this.grebVis ? (this.grebFocus ??= this.com.clone()) : (this.focusPoint ?? this.com);
      this.orbit.update(focus, vis, this.orbitBase ?? 0);
    } else if (!camera)
      this.cam.update(
        Math.max(dt, 1e-4) * (this.mode === 'play' ? 1 : 0.0001),
        this.com,
        _v.set(F[22], F[23], F[24]),
        S,
        vis,
        F[3] ? 0 : F[7],
        1,
        F[FX.grabL] || F[FX.grabR],
      );
    // med menuen åben flyttes billedet til siden, så rytteren ikke gemmer sig bag den
    const kort = this.mode === 'kort',
      sh = kort ? (this.kortSkub ?? 0) : this.mode === 'pause' && !camera ? (this.menuShift ?? 0) : 0;
    if (sh)
      this.camera.setViewOffset(
        this.canvas.width,
        this.canvas.height,
        -sh * this.canvas.width,
        0,
        this.canvas.width,
        this.canvas.height,
      );
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();
    const vist = camera || this.mode === 'wardrobe' ? null : this.cam.view; // det kamera, der ses igennem lige nu
    this.view.head.visible = !(syn.hjelm || vist === 'head');
    this.world.focus(kort ? this.kortFokus : this.com, this.frameN);
    this.andre?.tegn(dt, this.mode === 'play' || this.mode === 'pause'); // de andre spillere (andre.js)
    this.world.update(F[0] + this.time * 0, this.tw.wind);
    this.#stoevLys();
    this.world.skov.naer(this.camera.position);
    this.flakes.update(this.time, this.camera.position, w, this.world.T.flager ?? (this.world.T.snow ? 1 : 0.05));
    this.natur.trin(S, F, sdt, dt, this.time, this.com, w);
    this.tracks.foelg(this.com.x, this.com.z);
    this.tracks.flush(this.renderer);
    this.snow.klar(this.world, this.camera.position);
    this.renderer.info.reset();
    const P = this.post,
      still = this.mode === 'wardrobe' || !(sdt > 0);
    P.info.fart = Math.hypot(F[FX.vx], F[FX.vy], F[FX.vz]) * 3.6;
    P.info.luft = F[FX.ground] ? 0 : F[FX.airT];
    P.fish = vist === 'film' ? 1 : 0;
    P.linse = (syn.bue ?? 0) || (vist === 'krop' ? 0.5 : vist === 'head' ? 0.32 : 0);
    P.maaler = !camera && P.linse ? SELE : null;
    P.sidder = !camera && P.linse ? P.rude.trin(this, S, F, sdt) : null;
    P.glas = syn.glas ? this.#glas(...syn.glas) : null;
    if (syn.klip) P.klip = true;
    P.render(this.world.scene, this.camera, {
      T: this.world.T,
      sol: this.world.dir,
      noegle: this.world.noegle, // arbejdslampen i Urban film (by.js)
      lamper: this.world.byen?.gruppe.visible ? this.world.byen.naer(this.camera.position) : null, // og gadelygterne
      dt: still ? 0 : dt,
      t: this.time,
      rytter: kort ? this.kortFokus : this.com,
      krop: S,
      stave: this.view.stave?.led,
      former: this.view.former,
      roeg: this.spray,
      natur: this.natur,
    });
    if (this.mode === 'wardrobe' && this.grebVis) this.tell('grab-preview');
  }
}
const SELE = [0.85, 0.75, 1.2], // lysmåleren i et kamera på kroppen er bagud, når han kører fra skygge ud i solen
  _v = new Vector3(),
  _nul = new Vector3(),
  clampA = (x, m) => Math.max(-m, Math.min(m, x));
