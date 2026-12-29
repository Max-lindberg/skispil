import { Quaternion, Vector3 } from 'three';
import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
} from 'mediabunny';
import { Sound } from './audio.js';
import { FX } from './render/spray.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  SEC = 80,
  FPS = 60;

/** Afledt lyd: vedvarende lag plus enkeltlyde fra overgange i tilstanden. Ens for spil, replay og videoeksport. */
export class FxSound {
  constructor(sound) {
    this.s = sound;
    this.reset();
  }
  reset() {
    this.p = null;
  }
  step(F, terrain, pos, t, rate = 1) {
    const s = this.s,
      p = this.p;
    s.update(F, t, rate);
    if (p) {
      if (F[FX.rail] && !p[FX.rail] && this.railT > 0.15)
        s.hit(F[FX.rail] > 1.5 ? 'boxOn' : 'railOn', 0.4 + clamp(F[FX.speed] / 20, 0, 0.6), t);
      if (F[FX.ground] && !p[FX.ground] && p[FX.airT] > 0.16 && !F[FX.rail]) {
        const n = terrain.sample(pos[0], pos[2], _s),
          vn = -(p[FX.vx] * n.nx + p[FX.vy] * n.ny + p[FX.vz] * n.nz);
        this.vn = vn;
        s.hit('land', clamp(vn / 8.5, 0.08, 1.1), t);
      }
      if (!F[FX.ground] && p[FX.ground] && p[FX.load] > 1.3) s.hit('pop', 0.6, t);
      for (const g of [FX.grabL, FX.grabR]) if (F[g] && !p[g]) s.hit('grab', 0.8, t);
      if (F[FX.phase] === 5 && p[FX.phase] !== 5) s.hit('crash', clamp(p[FX.speed] / 18, 0.3, 1), t);
    }
    this.railT = F[FX.rail] ? 0 : (this.railT ?? 1) + 1 / 60;
    (this.p ??= new Float32Array(F.length)).set(F);
  }
}
const _s = {};

/** Optager de seneste 80 sekunder, afspiller dem frit og laver video. */
export class Replay {
  constructor(game) {
    this.g = game;
    this.keys = [];
    this.mode = 'follow'; // follow | free | keys
    this.track = false;
    this.speed = 1;
    this.playing = false;
    this.free = { p: new Vector3(), yaw: 0, pitch: 0, fov: 45 };
    this.clear();
  }
  clear() {
    const ns = this.g.S.length;
    this.ns = ns;
    this.w = ns + FX.N;
    this.cap = SEC * FPS;
    this.data = new Float32Array(this.cap * this.w);
    this.n = this.start = 0;
    this.keys = [];
  }
  record(S, F) {
    if (S.length !== this.ns) this.clear();
    if (this.n && F[0] - this.data[this.#at(this.n - 1) + this.ns] < 1 / 75) return;
    const i = this.n < this.cap ? this.n++ : ((this.start = (this.start + 1) % this.cap), this.cap - 1),
      o = this.#at(i);
    this.data.set(S, o);
    this.data.set(F, o + this.ns);
  }
  #at(i) {
    return ((this.start + i) % this.cap) * this.w;
  }
  t(i) {
    return this.data[this.#at(clamp(i, 0, this.n - 1)) + this.ns];
  }
  get t0() {
    return this.n ? this.t(0) : 0;
  }
  get t1() {
    return this.n ? this.t(this.n - 1) : 0;
  }
  find(t) {
    let a = 0,
      b = this.n - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (this.t(m) <= t) a = m;
      else b = m;
    }
    return a;
  }
  /** Tilstanden til tiden t, blødt mellem to billeder. */
  sample(t, S, F) {
    const i = this.find(t),
      A = this.#at(i),
      B = this.#at(Math.min(this.n - 1, i + 1)),
      D = this.data,
      ta = D[A + this.ns],
      tb = D[B + this.ns],
      jump = Math.hypot(D[A] - D[B], D[A + 1] - D[B + 1], D[A + 2] - D[B + 2]) > 2.2,
      k = jump || tb - ta < 1e-5 ? 0 : clamp((t - ta) / (tb - ta), 0, 1);
    for (let j = 0; j < this.ns; j += 7) {
      const a = A + j,
        b = B + j;
      for (let q = 0; q < 3; q++) S[j + q] = D[a + q] + (D[b + q] - D[a + q]) * k;
      const s = D[a + 3] * D[b + 3] + D[a + 4] * D[b + 4] + D[a + 5] * D[b + 5] + D[a + 6] * D[b + 6] < 0 ? -1 : 1;
      let l = 0;
      for (let q = 3; q < 7; q++) {
        S[j + q] = D[a + q] + (D[b + q] * s - D[a + q]) * k;
        l += S[j + q] ** 2;
      }
      l = 1 / Math.sqrt(l);
      for (let q = 3; q < 7; q++) S[j + q] *= l;
    }
    for (let q = 0; q < FX.N; q++) {
      const a = D[A + this.ns + q];
      F[q] = [1, 3, 4, 8, 9].includes(q) ? a : a + (D[B + this.ns + q] - a) * k;
    }
    F[0] = t;
    return i;
  }

  enter() {
    if (this.n < 30) return false;
    const g = this.g;
    this.S = new Float32Array(this.ns);
    this.F = new Float32Array(FX.N);
    this.live = { S: Float32Array.from(g.S), F: Float32Array.from(g.fx) };
    g.mode = 'replay';
    // find starten på det seneste løb, højst 14 s tilbage
    let i = this.n - 1;
    while (
      i > 0 &&
      this.t1 - this.t(i) < 14 &&
      Math.hypot(...[0, 1, 2].map((q) => this.data[this.#at(i) + q] - this.data[this.#at(i - 1) + q])) < 2.2
    )
      i--;
    this.in = this.t(i);
    this.out = this.t1;
    this.seek(this.in);
    this.playing = true;
    return true;
  }
  leave() {
    const g = this.g;
    g.mode = 'play';
    g.view.last = null;
    g.cam.reset();
    g.spray.clear();
    this.#restamp(this.t1);
    this.playing = false;
  }
  #restamp(t) {
    const g = this.g,
      S = new Float32Array(this.ns),
      F = new Float32Array(FX.N),
      from = Math.max(0, this.find(Math.min(this.in ?? this.t0, t)) - 240);
    g.tracks.clear();
    for (let i = from; i < this.n && this.t(i) <= t; i++) {
      const o = this.#at(i);
      S.set(this.data.subarray(o, o + this.ns));
      F.set(this.data.subarray(o + this.ns, o + this.w));
      g.stamp(S);
    }
    g.tracks.tex.needsUpdate = true;
    g.tracks.dirty.length = 0;
  }
  seek(t, light = false) {
    const g = this.g;
    this.time = clamp(t, this.t0, this.t1);
    this.sample(this.time, this.S, this.F);
    if (!light) this.#restamp(this.time);
    g.spray.clear();
    g.view.last = null;
    g.cam.reset();
    this.sound?.reset();
    this.dirty = true;
  }

  // ------------------------------------------------------------------ kamera
  addKey(t = this.time) {
    const c = this.g.camera,
      k = { t, p: c.position.toArray(), q: c.quaternion.toArray(), fov: c.fov };
    this.keys = this.keys.filter((q) => Math.abs(q.t - t) > 0.04);
    this.keys.push(k);
    this.keys.sort((a, b) => a.t - b.t);
    return k;
  }
  removeKey(k) {
    this.keys = this.keys.filter((q) => q !== k);
  }
  /** Kurve gennem alle punkter, der tager hensyn til tiden imellem dem. */
  pathAt(t, cam) {
    const K = this.keys;
    if (!K.length) return false;
    let i = 0;
    while (i < K.length - 1 && K[i + 1].t <= t) i++;
    const a = K[i],
      b = K[Math.min(K.length - 1, i + 1)],
      d = b.t - a.t,
      u = d > 0 ? clamp((t - a.t) / d, 0, 1) : 0,
      u2 = u * u,
      u3 = u2 * u,
      tan = (j, q) => {
        const p = K[Math.max(0, j - 1)],
          n = K[Math.min(K.length - 1, j + 1)];
        return n.t > p.t && p !== K[j] && n !== K[j] ? (n.p[q] - p.p[q]) / (n.t - p.t) : 0;
      },
      P = [0, 1, 2].map(
        (q) =>
          (2 * u3 - 3 * u2 + 1) * a.p[q] +
          (u3 - 2 * u2 + u) * d * tan(i, q) +
          (3 * u2 - 2 * u3) * b.p[q] +
          (u3 - u2) * d * tan(Math.min(K.length - 1, i + 1), q),
      );
    cam.position.set(...P);
    const s = u2 * (3 - 2 * u);
    cam.quaternion.fromArray(a.q).slerp(_q.fromArray(b.q), s);
    cam.fov = a.fov + (b.fov - a.fov) * s;
    return true;
  }
  camera(sdt, first) {
    const g = this.g,
      vis = (x, z) => g.sim.terrain.visible(x, z);
    return (cam) => {
      if (this.mode === 'keys' && this.keys.length) {
        this.pathAt(this.time, cam);
        if (this.track) {
          cam.up.set(0, 1, 0);
          cam.lookAt(g.com);
        }
      } else if (this.mode === 'free') {
        const f = this.free;
        if (first && !f.set) this.toFree();
        cam.position.copy(f.p);
        const h = vis(f.p.x, f.p.z) + 0.12;
        if (cam.position.y < h) cam.position.y = f.p.y = h;
        if (this.track) {
          cam.up.set(0, 1, 0);
          cam.lookAt(g.com);
          _e.setFromQuaternion(cam.quaternion, 'YXZ');
          f.yaw = _e.y;
          f.pitch = _e.x;
        } else cam.quaternion.setFromEuler(_e.set(f.pitch, f.yaw, 0, 'YXZ'));
        cam.fov = f.fov;
      } else {
        const F = this.F;
        g.cam.update(Math.max(sdt, 1e-5), g.com, _v.set(F[22], F[23], F[24]), this.S, vis, F[3] ? 0 : F[7]);
        return;
      }
      cam.updateProjectionMatrix();
    };
  }
  toFree() {
    const c = this.g.camera,
      f = this.free;
    f.p.copy(c.position);
    _e.setFromQuaternion(c.quaternion, 'YXZ');
    f.yaw = _e.y;
    f.pitch = _e.x;
    f.fov = clamp(c.fov, 15, 80);
    f.set = true;
  }
  /** Flyver det frie kamera. m = {x,y,z} ønsket retning, dr = drejning. */
  fly(dt, m, dx = 0, dy = 0, sp = 6) {
    const f = this.free;
    f.yaw -= dx;
    f.pitch = clamp(f.pitch - dy, -1.5, 1.5);
    _v.set(m.x, 0, -m.z).applyEuler(_e.set(f.pitch, f.yaw, 0, 'YXZ'));
    _v.y += m.y;
    f.p.addScaledVector(_v, sp * dt);
  }

  frame(dt) {
    const g = this.g;
    let sdt = 0;
    if (this.playing) {
      const t = this.time + dt * this.speed;
      if (t >= this.out) {
        this.seek(this.in);
      } else {
        sdt = t - this.time;
        this.time = t;
        this.sample(t, this.S, this.F);
        g.stamp(this.S);
        this.sound?.step(this.F, g.sim.terrain, this.S, undefined, this.speed);
      }
    } else this.sound?.s.quiet();
    g.draw(this.S, this.F, sdt, dt, this.camera(sdt, true));
  }

  // ------------------------------------------------------------------ video
  /** Regner videoen billede for billede, så den altid er helt jævn. Lyden laves af samme tilstand. */
  async video({ w = 1920, h = 1080, fps = 60, onProgress = () => {}, stop = () => false } = {}) {
    const g = this.g,
      r = g.renderer,
      dur = (this.out - this.in) / this.speed,
      N = Math.max(2, Math.floor(dur * fps)),
      old = {
        ratio: r.getPixelRatio(),
        size: r.getSize(new Vector2()),
        aspect: g.camera.aspect,
        playing: this.playing,
        time: this.time,
      };
    this.playing = false;
    this.busy = true;
    try {
      const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1', 'vp8'], {
        width: w,
        height: h,
        bitrate: 24e6,
      });
      if (!codec) throw new Error('This browser cannot make videos. Use Chrome.');
      const mp4 = codec !== 'vp8',
        output = new Output({
          format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
          target: new BufferTarget(),
        });
      r.setPixelRatio(1);
      r.setSize(w, h, false);
      g.camera.aspect = w / h;
      const src = new CanvasSource(r.domElement, {
        codec,
        bitrate: Math.round((w * h * fps) / 5.2),
        keyFrameInterval: 2,
      });
      output.addVideoTrack(src, { frameRate: fps });
      // lyd
      const acodec = await getFirstEncodableAudioCodec(mp4 ? ['aac', 'opus'] : ['opus'], {
        numberOfChannels: 2,
        sampleRate: 48000,
        bitrate: 192000,
      });
      let asrc = null,
        fxs = null,
        actx = null;
      if (acodec) {
        actx = new OfflineAudioContext(2, Math.ceil((N / fps) * 48000), 48000);
        fxs = new FxSound(new Sound(actx, 0.85));
        asrc = new AudioBufferSource({ codec: acodec, bitrate: 192000 });
        output.addAudioTrack(asrc);
      }
      await output.start();
      this.seek(this.in);
      const sdt = this.speed / fps;
      let ok = true;
      for (let i = 0; i < N; i++) {
        if (stop()) {
          ok = false;
          break;
        }
        this.time = this.in + i * sdt;
        this.sample(this.time, this.S, this.F);
        g.stamp(this.S);
        fxs?.step(this.F, g.sim.terrain, this.S, i / fps, this.speed);
        g.draw(this.S, this.F, i ? sdt : 0, 1 / fps, this.camera(sdt, true));
        await src.add(i / fps, 1 / fps);
        if (i % 6 === 0) {
          onProgress(i / N);
          await new Promise((q) => setTimeout(q));
        }
      }
      if (!ok) {
        await output.cancel();
        return null;
      }
      src.close();
      if (asrc) {
        onProgress(0.98);
        await asrc.add(await actx.startRendering());
        asrc.close();
      }
      await output.finalize();
      onProgress(1);
      return {
        blob: new Blob([output.target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' }),
        ext: mp4 ? 'mp4' : 'webm',
        codec,
        acodec,
        frames: N,
        w,
        h,
        fps,
        sek: N / fps,
      };
    } finally {
      r.setPixelRatio(old.ratio);
      r.setSize(old.size.x, old.size.y, false);
      g.camera.aspect = old.aspect;
      g.camera.updateProjectionMatrix();
      this.busy = false;
      this.seek(old.time);
      this.playing = old.playing;
    }
  }

  // ------------------------------------------------------------------ fil
  toFile() {
    const a = this.find(this.in),
      b = this.find(this.out) + 1,
      out = new Float32Array((b - a) * this.w);
    for (let i = a; i < b; i++) out.set(this.data.subarray(this.#at(i), this.#at(i) + this.w), (i - a) * this.w);
    const u = new Uint8Array(out.buffer);
    let s = '';
    for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
    return JSON.stringify({
      format: 'skispil-replay',
      version: 1,
      gear: this.g.gear,
      rider: this.g.cfg[this.g.gear],
      look: this.g.look,
      map: this.g.map,
      ns: this.ns,
      keys: this.keys,
      data: btoa(s),
    });
  }
  fromFile(o) {
    if (o?.format !== 'skispil-replay') throw new Error('The file is not a replay.');
    const g = this.g;
    if (!(o.ns === 7 * 24 || o.ns === 7 * 19)) throw new Error('The file is damaged.');
    g.cfg[o.gear] = o.rider;
    g.look = o.look;
    g.applyRider(o.gear, false);
    g.setMap(o.map);
    this.clear();
    const b = atob(o.data),
      u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    const f = new Float32Array(u.buffer);
    this.n = Math.min(this.cap, Math.floor(f.length / this.w));
    this.data.set(f.subarray(0, this.n * this.w));
    this.keys = o.keys ?? [];
    this.enter();
    this.in = this.t0;
    this.seek(this.in);
  }
}
import { Euler, Vector2 } from 'three';
const _q = new Quaternion(),
  _v = new Vector3(),
  _e = new Euler();
