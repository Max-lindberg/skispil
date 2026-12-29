import { FX } from './render/spray.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Al lyd laves af støj og toner i øjeblikket: vind, tøj der blafrer, sne, pudder, rails, landinger og styrt. */
export class Sound {
  constructor(ctx, vol = 0.8) {
    this.ctx = ctx;
    const g = (this.master = ctx.createGain()),
      c = ctx.createDynamicsCompressor();
    g.gain.value = vol;
    c.threshold.value = -16;
    c.ratio.value = 4;
    c.release.value = 0.18;
    g.connect(c).connect(ctx.destination);
    // lidt rum fra dalen
    const ir = ctx.createBuffer(2, ctx.sampleRate * 1.3, ctx.sampleRate),
      rnd = lcg(7);
    for (let k = 0; k < 2; k++) {
      const d = ir.getChannelData(k);
      for (let i = 0; i < d.length; i++)
        d[i] = (rnd() * 2 - 1) * Math.exp((-i / ctx.sampleRate) * 5.5) * (i < 900 ? i / 900 : 1);
    }
    this.verb = ctx.createConvolver();
    this.verb.buffer = ir;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.13;
    this.verb.connect(this.wet).connect(g);
    this.white = this.#noise(3, 0);
    this.pink = this.#noise(5, 1);
    this.brown = this.#noise(5, 2);
    // vedvarende lag
    this.wind = this.#layer(this.pink, [['bandpass', 260, 0.6]]);
    this.howl = this.#layer(this.white, [['bandpass', 900, 7]]);
    this.flap = this.#layer(this.pink, [
      ['lowpass', 1100, 0.5],
      ['highpass', 160, 0.5],
    ]);
    const lfo = (this.lfo = ctx.createOscillator()),
      sh = ctx.createWaveShaper(),
      lg = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 9;
    sh.curve = Float32Array.from({ length: 65 }, (_, i) => Math.max(0, i / 32 - 1) ** 2);
    this.flapMod = ctx.createGain();
    this.flapMod.gain.value = 0;
    lg.gain.value = 1;
    lfo.connect(sh).connect(lg).connect(this.flapMod.gain);
    this.flap.out.disconnect();
    this.flap.out.connect(this.flapMod).connect(g);
    lfo.start();
    this.glide = this.#layer(this.white, [['bandpass', 3000, 0.5]]);
    this.carve = this.#layer(this.white, [
      ['bandpass', 1300, 0.8],
      ['highpass', 380, 0.5],
    ]);
    this.scrape = this.#layer(this.white, [['highpass', 2600, 0.6]]);
    this.pow = this.#layer(this.brown, [['lowpass', 520, 0.6]]);
    this.body = this.#layer(this.brown, [['lowpass', 240, 0.8]]);
    // rail: støj gennem metallets egne toner
    this.railG = ctx.createGain();
    this.railG.gain.value = 0;
    this.railF = [];
    const src = this.#loop(this.white);
    for (const [f, q, a] of [
      [318, 24, 1],
      [702, 34, 0.8],
      [1187, 42, 0.7],
      [1893, 46, 0.5],
      [2904, 50, 0.4],
      [4310, 40, 0.3],
    ]) {
      const b = ctx.createBiquadFilter(),
        k = ctx.createGain();
      b.type = 'bandpass';
      b.frequency.value = f;
      b.Q.value = q;
      k.gain.value = a * 2.6;
      src.connect(b).connect(k).connect(this.railG);
      this.railF.push([b, f]);
    }
    const rh = ctx.createBiquadFilter();
    rh.type = 'highpass';
    rh.frequency.value = 2200;
    const rk = ctx.createGain();
    rk.gain.value = 0.16;
    src.connect(rh).connect(rk).connect(this.railG);
    this.railG.connect(g);
    this.railG.connect(this.verb);
    this.vol = vol;
    this.on = true;
  }
  #noise(sec, kind) {
    const { ctx } = this,
      n = Math.floor(sec * ctx.sampleRate),
      b = ctx.createBuffer(1, n, ctx.sampleRate),
      d = b.getChannelData(0),
      r = lcg(kind * 91 + 3);
    let a = 0,
      p = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const w = r() * 2 - 1;
      if (kind === 0) d[i] = w * 0.5;
      else if (kind === 1) {
        p[0] = 0.99765 * p[0] + w * 0.099046;
        p[1] = 0.963 * p[1] + w * 0.2965164;
        p[2] = 0.57 * p[2] + w * 1.0526913;
        d[i] = (p[0] + p[1] + p[2] + w * 0.1848) * 0.16;
      } else {
        a = (a + 0.02 * w) / 1.02;
        d[i] = a * 3.2;
      }
    }
    // blød søm
    const m = Math.floor(0.05 * ctx.sampleRate);
    for (let i = 0; i < m; i++) d[i] = d[i] * (i / m) + d[n - m + i] * (1 - i / m);
    return b;
  }
  #loop(buf) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.loopEnd = buf.duration - 0.05;
    s.start();
    return s;
  }
  #layer(buf, fs) {
    const { ctx } = this,
      s = this.#loop(buf),
      out = ctx.createGain(),
      f = fs.map(([t, fr, q]) => {
        const b = ctx.createBiquadFilter();
        b.type = t;
        b.frequency.value = fr;
        b.Q.value = q;
        return b;
      });
    out.gain.value = 0;
    let n = s;
    for (const b of f) n = n.connect(b);
    n.connect(out).connect(this.master);
    return { out, f, s };
  }
  volume(v) {
    this.vol = v;
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }
  quiet(t = this.ctx.currentTime) {
    for (const l of [this.wind, this.howl, this.flap, this.glide, this.carve, this.scrape, this.pow, this.body])
      l.out.gain.setTargetAtTime(0, t, 0.06);
    this.railG.gain.setTargetAtTime(0, t, 0.04);
  }
  /** Følger tilstanden. t = lydens tid (live: nu, eksport: planlagt). rate = afspilningshastighed i replay. */
  update(F, t = this.ctx.currentTime, rate = 1) {
    const set = (p, v, k = 0.04) => p.setTargetAtTime(v, t, k),
      sp = F[FX.speed],
      air = F[FX.ground] ? 0 : 1,
      v = Math.hypot(F[FX.vx], F[FX.vy], F[FX.vz]) + F[FX.wind] * 0.4,
      q = clamp(v / 24, 0, 1.4),
      pt = 0.55 + 0.45 * rate;
    set(this.wind.out.gain, (0.05 + q ** 1.6 * 0.95) * (1 + air * 0.35) * pt, 0.09);
    set(this.wind.f[0].frequency, (170 + v * 30) * pt, 0.09);
    set(this.howl.out.gain, q ** 3 * 0.11 * (1 + air * 0.6) * pt, 0.12);
    set(this.howl.f[0].frequency, (620 + v * 34) * pt, 0.2);
    set(this.flap.out.gain, q ** 2 * 1.25 * (1 + air * 0.3), 0.07);
    set(this.lfo.frequency, (6 + v * 0.62) * rate, 0.1);
    let load = 0,
      slip = 0,
      pow = 0,
      edge = 0;
    for (const k of [FX.ski, FX.ski + 6]) {
      load += F[k];
      slip = Math.max(slip, F[k] > 20 ? F[k + 1] : 0);
      pow = Math.max(pow, F[k + 2]);
      edge = Math.max(edge, F[k] > 20 ? F[k + 3] : 0);
    }
    const L = clamp(load / 900, 0, 2.2) * (F[FX.rail] ? 0 : 1),
      hard = clamp(1 - pow * 6, 0, 1),
      crash = F[FX.phase] === 5 ? 1 : 0;
    set(this.glide.out.gain, L * clamp(sp / 20, 0, 1.2) * 0.12 * hard * pt, 0.03);
    set(this.glide.f[0].frequency, (1900 + sp * 95) * pt, 0.05);
    set(
      this.carve.out.gain,
      L * (clamp(slip / 3.2, 0, 1.3) * 0.62 + edge * clamp(sp / 16, 0, 1) * 0.16) * hard * pt,
      0.03,
    );
    set(this.carve.f[0].frequency, (720 + slip * 230 + edge * 500) * pt, 0.05);
    set(this.scrape.out.gain, L * clamp((slip - 1.2) / 5, 0, 1) * 0.26 * hard * pt, 0.025);
    set(this.pow.out.gain, clamp(L, 0, 1.6) * clamp(pow * 5, 0, 1) * clamp(sp / 12, 0, 1.3) * 1.5 * pt, 0.05);
    set(this.body.out.gain, crash * clamp(sp / 9, 0, 1.2) * 1.3, 0.05);
    const rl = F[FX.rail] ? clamp(0.35 + F[FX.railN] / 1500, 0, 1.3) * clamp(sp / 7, 0.05, 1.3) : 0;
    set(this.railG.gain, rl * 0.85 * pt, rl ? 0.015 : 0.05);
    for (const [b, f] of this.railF) set(b.frequency, f * (0.94 + sp * 0.007) * pt, 0.05);
  }
  #burst(buf, t, dur, gain, type, f0, f1, q = 0.8, wet = 0.4) {
    const { ctx } = this,
      s = ctx.createBufferSource(),
      b = ctx.createBiquadFilter(),
      g = ctx.createGain();
    s.buffer = buf;
    b.type = type;
    b.Q.value = q;
    b.frequency.setValueAtTime(f0, t);
    b.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(b).connect(g).connect(this.master);
    if (wet) {
      const w = ctx.createGain();
      w.gain.value = wet;
      g.connect(w).connect(this.verb);
    }
    s.start(t, (t * 7.3) % (buf.duration - dur - 0.1 > 0 ? buf.duration - dur - 0.1 : 0.1), dur + 0.05);
  }
  #tone(t, f0, f1, dur, gain, type = 'sine', wet = 0) {
    const { ctx } = this,
      o = ctx.createOscillator(),
      g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.master);
    if (wet) g.connect(this.verb);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  /** Enkeltlyde. k = styrke 0-1. */
  hit(type, k = 0.5, t = this.ctx.currentTime) {
    k = clamp(k, 0, 1.2);
    if (type === 'land') {
      this.#tone(t, 105 - k * 25, 42, 0.2 + k * 0.12, 0.28 + k * 0.75);
      this.#burst(this.brown, t, 0.22 + k * 0.3, 0.5 + k * 1.3, 'lowpass', 900, 140);
      this.#burst(this.white, t, 0.1 + k * 0.28, 0.12 + k * 0.3, 'bandpass', 2600, 700);
      this.#burst(this.white, t + 0.012, 0.045, 0.14 + k * 0.2, 'bandpass', 1250, 900, 6);
    } else if (type === 'pop') {
      this.#burst(this.white, t, 0.09, 0.1 + k * 0.16, 'bandpass', 1500, 3200);
      this.#tone(t, 140, 72, 0.08, 0.12 + k * 0.15);
    } else if (type === 'grab') {
      this.#burst(this.brown, t, 0.07, 0.75, 'lowpass', 700, 200, 0.8, 0.1);
      this.#tone(t, 210, 120, 0.05, 0.18, 'triangle');
    } else if (type === 'railOn' || type === 'boxOn') {
      const m = type === 'railOn' ? 1 : 0.45;
      for (const [f, a, d] of [
        [331, 0.24, 0.5],
        [718, 0.2, 0.42],
        [1204, 0.15, 0.34],
        [1931, 0.1, 0.24],
        [3022, 0.07, 0.16],
      ])
        this.#tone(t, f * (0.98 + k * 0.03), f * 0.995, d * (0.6 + m * 0.6), a * (0.4 + k) * m, 'sine', 1);
      this.#burst(this.white, t, 0.05, 0.4 * (0.4 + k), 'bandpass', 2400, 1300, 2);
      this.#tone(t, 120, 64, 0.12, 0.35 * (0.4 + k));
    } else if (type === 'crash') {
      for (let i = 0; i < 4; i++) {
        const q = t + i * (0.07 + 0.05 * ((i * 37) % 3));
        this.#tone(q, 92 - i * 9, 38, 0.24, 0.6 * (1 - i * 0.18) * (0.5 + k));
        this.#burst(this.brown, q, 0.3, 1.2 * (1 - i * 0.2) * (0.5 + k), 'lowpass', 760, 120);
      }
      this.#burst(this.white, t, 0.55, 0.32 * (0.5 + k), 'bandpass', 2000, 500);
    } else if (type === 'release') {
      this.#burst(this.white, t, 0.04, 0.5, 'bandpass', 3100, 2100, 8);
      this.#tone(t, 1420, 960, 0.06, 0.12, 'square');
    } else if (type === 'ui') this.#tone(t, 520, 640, 0.05, 0.05, 'triangle');
  }
}
function lcg(s) {
  s = (s * 2654435761) >>> 0 || 1;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
