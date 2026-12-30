import { Quaternion, Vector3 } from 'three';
import { BODY, BOARDS, GRABS, SKIS, STANCE, defaults } from './config.js';
import { Controller, emptyInput } from './controller.js';
import { LAYER, Physics } from './jolt.js';
import { AY, DEG, clamp } from './math.js';
import { Rider } from './rider.js';
import { rolig } from './rolig.js';
import { DEFAULT_MAP, Terrain } from './terrain.js';
import { TrickTracker } from './tricks.js';

export const HZ = 480,
  DT = 1 / HZ,
  CTRL = 4;
const TILE = 128,
  CELL = 0.5,
  SPAN = (TILE - 1) * CELL;

export const defaultRider = (gear = 'ski') => ({
  gear,
  body: { ...BODY },
  stance: structuredClone(STANCE),
  shape: { ...(gear === 'ski' ? SKIS.park : BOARDS.twin) },
  grabs: structuredClone(GRABS),
});

/** Ligger alle punkter fra i til j på en ret linje? Højst 4 mm ved siden af. */
function lige(P, i, j) {
  const a = P[i],
    b = P[j],
    d = [b.x - a.x, b.y - a.y, b.z - a.z],
    l = Math.hypot(...d);
  for (let k = i + 1; k < j; k++) {
    const e = [P[k].x - a.x, P[k].y - a.y, P[k].z - a.z],
      t = (e[0] * d[0] + e[1] * d[1] + e[2] * d[2]) / l;
    if (Math.hypot(...e.map((q, n) => q - (d[n] / l) * t)) > 0.004) return false;
  }
  return l < 14;
}

/** Hele simuleringen: bane, rytter, styring og hændelser. Ingen grafik; kører ens i Node og i browseren. */
export class Sim {
  constructor(J, { map = DEFAULT_MAP, rider = defaultRider(), tweaks = defaults() } = {}) {
    this.J = J;
    this.tw = tweaks;
    this.phys = new Physics(J);
    this.input = emptyInput();
    this.events = [];
    this.acc = 0;
    this.tickN = 0;
    this.time = 0;
    this.terrain = new Terrain(map);
    this.tiles = new Map();
    this.statics = [];
    this.#statics();
    this.setRider(rider, false);
    this.spawn = map.spawns[0];
    this.respawn();
  }
  setMap(map) {
    this.terrain.load(map);
    for (const b of this.tiles.values()) this.phys.remove(b);
    this.tiles.clear();
    for (const b of this.statics) this.phys.remove(b);
    this.statics = [];
    this.#statics();
    this.spawn = map.spawns[0];
    this.respawn();
  }
  setRider(cfg, keep = true) {
    const s = this.rider ? this.marker() : null;
    this.rider?.destroy();
    this.rider = new Rider(this.phys, this.terrain, cfg);
    this.ctrl = new Controller(this.rider, this.terrain, this.tw);
    this.ctrl.event = (type, d) => this.emit(type, d);
    this.tricks = new TrickTracker(this);
    if (keep && s) this.respawn(s);
  }
  emit(type, d = {}) {
    this.events.push({ type, t: this.time, ...d });
  }
  /** Henter og tømmer hændelser siden sidst. */
  drain() {
    const e = this.events;
    this.events = [];
    return e;
  }

  #statics() {
    const q = new Quaternion(),
      m = new Vector3(),
      d = new Vector3(),
      z = new Vector3(0, 0, 1);
    for (const r of this.terrain.rails)
      for (let i = 0, j; i < r.pts.length - 1; i = j) {
        j = i + 1;
        // en park med over hundrede rails: et lige stykke er én lang kasse
        if (this.terrain.linjer) while (j < r.pts.length - 1 && lige(r.pts, i, j + 1)) j++;
        const a = r.pts[i],
          b = r.pts[j];
        d.set(b.x - a.x, b.y - a.y, b.z - a.z);
        const l = d.length();
        d.divideScalar(l);
        q.setFromUnitVectors(z, d);
        m.set((a.x + b.x) / 2, (a.y + b.y) / 2 - (r.tube ? r.hw : 0.09) - 0.012, (a.z + b.z) / 2);
        const s = this.phys.box(r.hw, r.tube ? r.hw : 0.08, l / 2 + 0.02, 0.02);
        this.statics.push(this.phys.static(s, m, q, 0.12, LAYER.RAIL));
      }
    for (const o of this.terrain.obstacles) {
      const b = this.phys.static(
        this.phys.capsule(o.h / 2, o.r),
        m.set(o.x, o.y + o.h / 2, o.z),
        q.set(0, 0, 0, 1),
        0.4,
      );
      this.statics.push(b);
    }
    for (let i = -1; i <= 0; i++) for (let j = -1; j < 8; j++) this.#tile(i, -j - 1);
  }
  #tile(i, j) {
    const k = i + ',' + j;
    if (this.tiles.has(k)) return;
    this.tiles.set(
      k,
      this.phys.heightTile(i * SPAN, j * SPAN, TILE, CELL, (x, z) => this.terrain.height(x, z)),
    );
  }
  #ensureTiles() {
    const p = this.rider.com,
      i = Math.floor(p.x / SPAN),
      j = Math.floor(p.z / SPAN),
      fx = p.x / SPAN - i,
      fz = p.z / SPAN - j;
    this.#tile(i, j);
    if (fx < 0.12) this.#tile(i - 1, j);
    if (fx > 0.88) this.#tile(i + 1, j);
    if (fz < 0.2) this.#tile(i, j - 1);
    if (fz > 0.88) this.#tile(i, j + 1);
  }

  /** Et startpunkt ud fra hvor rytteren er nu. `fart` er tallet på speedometeret i m/s, også når tyngden er ændret. */
  marker() {
    const p = this.rider.feet,
      v = this.ctrl.travel;
    return { navn: 'Marker', x: p.x, s: -p.z, yaw: Math.atan2(v.x, -v.z) / DEG, fart: this.ctrl.speed };
  }

  respawn(sp = this.spawn) {
    this.tickN = 0; // styringen skal køre før første fysikskridt
    this.spawn = sp;
    const c = this.ctrl,
      r = this.rider,
      S = {},
      x = sp.x,
      z = -sp.s;
    this.terrain.sample(x, z, S);
    const n = new Vector3(S.nx, S.ny, S.nz),
      yaw = -(sp.yaw || 0) * DEG,
      f = new Vector3(0, 0, -1).applyAxisAngle(AY, yaw);
    f.addScaledVector(n, -f.dot(n)).normalize();
    const rx = new Vector3().crossVectors(f, n),
      M = new Quaternion().setFromRotationMatrix(_m.makeBasis(rx, n, f.clone().negate()));
    if (r.gear === 'board') M.multiply(new Quaternion().setFromAxisAngle(AY, -r.boardYaw));
    this.tw && this.phys.setGravity(this.tw.gravity);
    c.reset();
    c.n.copy(n);
    c.f.copy(f);
    c.travel.copy(f);
    c.right.copy(rx);
    c.aDes.copy(n);
    c.dc.copy(n);
    if (r.gear === 'board') {
      c.dF = { x: -Math.sin(r.boardYaw), f: 0 };
    }
    // Farten passer til hoppene ved jordens tyngde. Ved anden tyngde følger den med, så svævet får samme form, bare langsommere eller hurtigere.
    // Et mærke har i stedet sin egen `fart`, som gælder præcis.
    const v = f.clone().multiplyScalar(sp.fart ?? (sp.v || 0) * Math.sqrt(this.tw.gravity / 9.81));
    const inp = emptyInput();
    r.pose.P.set(0, 0.95, 0.05);
    for (const [i, fo] of c.p.foot.entries()) {
      fo.p.set(r.footLocal[i].x, 0, 0);
      fo.q.setFromAxisAngle(AY, r.footLocal[i].yaw);
    }
    c.p.pelvis.setFromAxisAngle(_x, -0.3);
    c.p.spine.setFromAxisAngle(_x, -0.28);
    c.p.hand[0].copy(c.handS[0]);
    c.p.hand[1].copy(c.handS[1]);
    r.pose.solve(c.p, 8);
    const pow = this.terrain.powder(x, z);
    const at = new Vector3(x, S.h + 0.004 + pow * 0.6, z);
    r.place(r.pose, at, M, v);
    // Lad styringen finde sin hvilestilling uden at tiden går, og sæt kroppen i netop den, så starten er i ro.
    const stil = (M, at) => {
      r.Fn = r.total * this.tw.gravity;
      r.Fc.copy(n).multiplyScalar(r.Fn);
      for (let q = 0; q < 60; q++) c.tick(1 / 120, inp);
      c.balI = c.phiI = c.errT = 0;
      r.place(r.pose, at, M, v);
    };
    if (sp.fart === undefined) for (let k = 0; k < 3; k++) stil(M, at);
    else rolig(this, stil, M, at.setY(S.h), v, n, f, rx);
    this.events = this.events.filter((e) => e.type === 'spawn');
    this.acc = 0;
    this.tricks.reset();
    this.input = inp;
    this.emit('spawn');
    this.#ensureTiles();
  }

  /** Ét fysikskridt. */
  step() {
    const r = this.rider,
      c = this.ctrl;
    r.read();
    r.momentum();
    r.contactForces(DT, this.tw);
    if (this.tickN++ % CTRL === 0) {
      c.tick(DT * CTRL, this.input);
      this.tricks.tick(DT * CTRL);
      if (!c.crashed) this.#obstacles();
      else this.#crashStep();
      if ((this.tickN & 63) === 1) {
        this.#ensureTiles();
        this.phys.setGravity(this.tw.gravity);
      }
    }
    c.assist(DT);
    this.phys.step(DT);
    this.time += DT;
  }
  /** Rammer kroppen et træ eller en mast med fart på, er turen slut. Selve sammenstødet klarer Jolt. */
  #obstacles() {
    const r = this.rider,
      c = this.ctrl,
      T = this.terrain;
    if (c.speed < 3 || (T.linjer ? !T.linjer.afstand(r.com.x, -r.com.z) : Math.abs(r.com.x) < T.half - 5)) return;
    for (const o of this.terrain.obstacles) {
      const dz = o.z - r.com.z;
      if (dz > 1 || dz < -1) continue;
      if (Math.hypot(o.x - r.com.x, dz) < o.r + 0.3 && r.com.y < o.y + o.h) return c.crash(o.navn);
    }
  }
  #crashStep() {
    const r = this.rider,
      c = this.ctrl;
    if (c.relChecked === c.crashT) return;
    if (c.crashT < 0.6 && c.crashT > 0.02)
      for (let i = 0; i < r.skis.length; i++) {
        const s = r.skis[i];
        if (s.released || r.gear === 'board') continue;
        const a = r.joints[i ? 'ankleR' : 'ankleL'].c,
          f = Math.hypot(a.GetTotalLambdaSwingY(), a.GetTotalLambdaSwingZ(), a.GetTotalLambdaTwist()) / DT;
        if (f > 260 && c.speed > 5) if (r.release(i)) this.emit('release', { ski: i });
      }
  }

  /** Kører `dt` sekunders virkelig tid i faste skridt. Returnerer antal skridt. */
  advance(dt, input) {
    if (input) this.input = input;
    this.acc += Math.min(dt, 0.1) * (this.tw.timeScale ?? 1);
    let n = 0;
    while (this.acc >= DT) {
      this.step();
      this.acc -= DT;
      n++;
    }
    return n;
  }
  /** Tilstand til replay/grafik: alle kroppe som [x,y,z,qx,qy,qz,qw]. */
  snapshot(out) {
    const r = this.rider;
    r.read();
    const o = out ?? new Float32Array(r.n * 7);
    for (let i = 0; i < r.n; i++) {
      o[i * 7] = r.pos[i * 3];
      o[i * 7 + 1] = r.pos[i * 3 + 1];
      o[i * 7 + 2] = r.pos[i * 3 + 2];
      o[i * 7 + 3] = r.rot[i * 4];
      o[i * 7 + 4] = r.rot[i * 4 + 1];
      o[i * 7 + 5] = r.rot[i * 4 + 2];
      o[i * 7 + 6] = r.rot[i * 4 + 3];
    }
    return o;
  }
}
import { Matrix4 } from 'three';
const _m = new Matrix4(),
  _x = new Vector3(1, 0, 0);
export { clamp };
