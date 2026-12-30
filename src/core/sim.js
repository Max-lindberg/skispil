import { Quaternion, Vector3 } from 'three';
import { BODY, BOARDS, GRABS, SKIS, STANCE, defaults } from './config.js';
import { Controller, emptyInput } from './controller.js';
import { LAYER, Physics } from './jolt.js';
import { railRamme } from './kerne.js';
import { AY, DEG, clamp } from './math.js';
import { Rider } from './rider.js';
import { rolig } from './rolig.js';
import { DEFAULT_MAP, Terrain, lige } from './terrain.js';
import { TrickTracker } from './tricks.js';

export const HZ = 480,
  DT = 1 / HZ,
  CTRL = 4;
const TILE = 128,
  CELL = 0.5,
  SPAN = (TILE - 1) * CELL,
  BLOK = 4, // felter pr. blok, når sneen ses efter for kanter: 2 m
  FIN = 16, // og så mange højder på hver led i en blok, der får sit eget fine net: 13 cm
  KNAEK = 0.12; // så meget må højden knække mellem tre punkter på række, m. En jævn overgang på 13 m radius knækker 2 cm, og en kant det hele

export const defaultRider = (gear = 'ski') => ({
  gear,
  body: { ...BODY },
  stance: structuredClone(STANCE),
  shape: { ...(gear === 'ski' ? SKIS.park : BOARDS.twin) },
  grabs: structuredClone(GRABS),
});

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
    this.paaVej = null; // den flise, der bygges på forhånd: { k, g }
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
    this.paaVej = null;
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
    const P = this.phys,
      q = new Quaternion(),
      m = new Vector3(),
      d = new Vector3();
    for (const r of this.terrain.rails) {
      // det, kroppen rammer: et rundt rør eller en kasse i netop den form, der er tegnet. Lige stykker lægges sammen, så der er så få samlinger som muligt at støde på
      const ned = r.tube ? r.hw : 0.08,
        L = [],
        U = [];
      for (const [i, j] of lige(r.pts)) {
        const a = r.pts[i],
          b = r.pts[j];
        d.set(b.x - a.x, b.y - a.y, b.z - a.z);
        const l = d.length();
        d.divideScalar(l);
        m.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2).addScaledVector(railRamme(d, r.tube, q), -ned);
        const s = r.tube ? P.cylinder(l / 2 + 0.01, r.hw) : P.box(r.hw, ned, l / 2 + 0.01, 0.02);
        L.push([s, m.clone(), q.clone()]);
      }
      // og det, der bærer det
      for (const p of r.stolper)
        if (p.h >= 0.05) U.push([P.box(p.w / 2, p.h / 2, p.d / 2, 0.01), { x: p.x, y: p.y + p.h / 2, z: p.z }]);
      for (const k of r.plader) U.push([P.klods(k)]);
      this.statics.push(P.samlet(L, 0.12, LAYER.RAIL));
      if (U.length) this.statics.push(P.samlet(U, 0.2, LAYER.PAEL));
    }
    for (const o of this.terrain.obstacles) {
      const b = P.static(P.capsule(o.h / 2, o.r), m.set(o.x, o.y + o.h / 2, o.z), q.set(0, 0, 0, 1), 0.4, LAYER.PAEL);
      this.statics.push(b);
    }
    for (let i = -1; i <= 0; i++) for (let j = -1; j < 4; j++) this.#tile(i, -j - 1); // resten bygges undervejs (#forud)
  }
  /** Den sne, kroppen falder på: 64 m ad gangen i felter på en halv meter. Hvor der er kanter og vægge, er det for groft, og så får den blok sit eget fine net. */
  #tile(i, j) {
    const k = i + ',' + j;
    if (this.tiles.has(k)) return;
    const g = this.paaVej?.k === k ? this.paaVej.g : this.#byg(i, j);
    while (!g.next().done);
    if (this.paaVej?.k === k) this.paaVej = null;
  }
  /** Bygger en flise lidt ad gangen: højst 256 højder pr. trin. Jolt får det hele til sidst, så en flise kan opgives halvvejs. */
  *#byg(i, j) {
    const N = TILE,
      x0 = i * SPAN,
      z0 = j * SPAN,
      h = (x, z) => this.terrain.height(x, z),
      H = new Float32Array(N * N),
      net = [];
    for (let b = 0; b < N; b++) {
      for (let a = 0; a < N; a++) H[b * N + a] = h(x0 + a * CELL, z0 + b * CELL);
      if (b & 1) yield;
    }
    // knækker sneen mere mellem tre punkter på række, end en jævn bakke gør?
    const knaek = new Uint8Array(N * N);
    for (let b = 0; b < N; b++)
      for (let a = 0; a < N; a++) {
        const n = b * N + a;
        if (
          (a > 0 && a < N - 1 && Math.abs(H[n - 1] - 2 * H[n] + H[n + 1]) > KNAEK) ||
          (b > 0 && b < N - 1 && Math.abs(H[n - N] - 2 * H[n] + H[n + N]) > KNAEK)
        )
          knaek[n] = 1;
      }
    const B = Math.ceil((N - 1) / BLOK),
      fin = new Uint8Array(B * B);
    for (let b = 0; b < B; b++)
      for (let a = 0; a < B; a++) {
        const p0 = a * BLOK,
          q0 = b * BLOK,
          p1 = Math.min(N - 1, p0 + BLOK),
          q1 = Math.min(N - 1, q0 + BLOK);
        let grov = 0;
        for (let q = q0; q <= q1; q++) for (let p = p0; p <= p1; p++) grov |= knaek[q * N + p];
        if (!grov) continue;
        fin[b * B + a] = 1;
        const F = new Float32Array(FIN * FIN),
          cx = ((p1 - p0) * CELL) / (FIN - 1),
          cz = ((q1 - q0) * CELL) / (FIN - 1),
          X = x0 + p0 * CELL,
          Z = z0 + q0 * CELL;
        for (let q = 0; q < FIN; q++) for (let p = 0; p < FIN; p++) F[q * FIN + p] = h(X + p * cx, Z + q * cz);
        net.push([X, Z, FIN, cx, cz, F]);
        yield;
      }
    // hul i det grove net, hvor der ligger fint hele vejen rundt om punktet
    const f = (p, q) => fin[Math.floor(q / BLOK) * B + Math.floor(p / BLOK)];
    for (let q = 1; q < N - 1; q++)
      for (let p = 1; p < N - 1; p++)
        if (f(p, q) && f(p - 1, q) && f(p, q - 1) && f(p - 1, q - 1)) H[q * N + p] = Infinity;
    net.push([x0, z0, N, CELL, CELL, H]);
    this.tiles.set(
      i + ',' + j,
      this.phys.samlet(
        net.map((q) => [this.phys.hoejder(...q)]),
        0.28,
      ),
    );
  }
  /** Bygger de næste fliser nedad, lidt i hvert skridt. Skulle en flise være der på én gang, varede det flere billeder, og så hakkede spillet midt i en tur. */
  #forud() {
    if (!this.paaVej) {
      const p = this.rider.com,
        i = Math.floor(p.x / SPAN),
        j = Math.floor(p.z / SPAN),
        side = p.x / SPAN - i < 0.5 ? i - 1 : i + 1;
      for (let n = 0; n < 5 && !this.paaVej; n++)
        for (const a of [i, side]) {
          const k = a + ',' + (j - n);
          if (this.tiles.has(k)) continue;
          this.paaVej = { k, g: this.#byg(a, j - n) };
          break;
        }
    }
    if (this.paaVej?.g.next().done) this.paaVej = null;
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

  /** Et startpunkt ud fra hvor rytteren er nu. `fart` er tallet på speedometeret i m/s, også når tyngden er ændret. `sw`: han kører switch, og starten gør det også. */
  marker() {
    const p = this.rider.feet,
      v = this.ctrl.travel;
    return {
      navn: 'Marker',
      x: p.x,
      s: -p.z,
      yaw: Math.atan2(v.x, -v.z) / DEG,
      fart: this.ctrl.speed,
      sw: this.ctrl.sw < 0,
    };
  }

  /** Et startsted inde i et rail rykkes ud ved siden af det. Railet er hårdt, så ellers begyndte han med et ben på hver side og blev kastet af. */
  #vedSiden(x, z, yaw) {
    for (const r of this.terrain.rails) {
      if (-z < r.smin - 1 || -z > r.smax + 1 || x < r.xmin - 2 || x > r.xmax + 2) continue;
      for (const [i, q] of r.seg.entries()) {
        const h = Math.hypot(q.dx, q.dz),
          t = ((x - q.ax) * q.dx + (z - q.az) * q.dz) / (h * h),
          top = q.ay + q.dy * clamp(t, 0, q.l) - this.terrain.height(x, z);
        // skiene når 0,95 m frem og tilbage. Øverst på en snerampe står han lige så højt som railet, og højt oppe går det hen over ham
        if (t < (i ? 0 : -0.95) || t > q.l + (i < r.seg.length - 1 ? 0 : 0.95) || top < 0.12 || top > 2.3) continue;
        const nx = -q.dz / h,
          nz = q.dx / h,
          lat = (x - q.ax) * nx + (z - q.az) * nz,
          fri = r.hw + 0.35 + 0.7 * Math.abs(Math.sin(yaw) * nx - Math.cos(yaw) * nz); // længere ud, når han står på tværs
        if (Math.abs(lat) >= fri) continue;
        const d = (lat < 0 ? -fri : fri) - lat;
        return { x: x + nx * d, z: z + nz * d };
      }
    }
    return { x, z };
  }

  respawn(sp = this.spawn) {
    this.tickN = 0; // styringen skal køre før første fysikskridt
    this.spawn = sp;
    const c = this.ctrl,
      r = this.rider,
      S = {},
      { x, z } = this.#vedSiden(sp.x, -sp.s, (sp.yaw || 0) * DEG);
    this.terrain.sample(x, z, S);
    const n = new Vector3(S.nx, S.ny, S.nz),
      yaw = -(sp.yaw || 0) * DEG,
      f = new Vector3(0, 0, -1).applyAxisAngle(AY, yaw);
    f.addScaledVector(n, -f.dot(n)).normalize();
    const rx = new Vector3().crossVectors(f, n),
      M = new Quaternion().setFromRotationMatrix(_m.makeBasis(rx, n, f.clone().negate()));
    // Switch: kroppen og skiene vendes om sneens akse, så halerne peger den vej, han kører. Farten, retningen og `right` følger stadig `f`
    if (sp.sw) M.premultiply(new Quaternion().setFromAxisAngle(n, Math.PI));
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
    if (sp.sw) {
      // under 1,2 m/s læser styringen ikke switch af farten, så det skal den vide fra begyndelsen
      c.sw = -1;
      c.dF = { x: -c.dF.x, f: -c.dF.f };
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
      this.#forud();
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
