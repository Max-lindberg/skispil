// En lille lydkontekst i Node: nok til, at spillets egen lydkode (src/audio.js og src/lyd) kan køre uden browser og give præcis de samme tal hver gang.
// Den kan Gain, filtre, StereoPanner, oscillatorer, støj i ring og motorens egne dele. Alt regnes 128 punkter ad gangen som i browseren.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

export const HZ = 48000;
const N = 128,
  DELE = {};
/** Et lag spiller alene, når de andres linje i motoren er pillet ud. */
const LAG = {
  sne: /if \(this\.sne\[k\]\.blok[^;]*;/,
  rail: /if \(this\.rail\.blok[^;]*;/,
  toej: /this\.toej\.blok[^;]*;/,
  aande: /this\.aande\.blok[^;]*;/,
  skred: /if \(q\[P\.skred\][^;]*;/,
  slag: /for \(const s of this\.slag\) s\.blok[^;]*;/,
  vind: /this\.vind\.blok[^;]*;/,
  sted: /this\.s\.blok\(ud, n\);/,
  loft: /this\.l\.blok\(V, H, V\.length\);/,
  dal: /this\.d\.blok\(ind\[0\] \?\? TOM, V, H, V\.length\);/,
};
export const LAGENE = Object.keys(LAG);
/** Kald den, før src/audio.js hentes. solo = navnene på de lag, der skal høres, eller ingenting for dem alle. */
export function goerKlar(solo = null) {
  globalThis.sampleRate = HZ;
  globalThis.currentTime = 0;
  globalThis.AudioWorkletProcessor = class {
    port = { postMessage: () => {} };
  };
  globalThis.registerProcessor = (navn, K) => (DELE[navn] = K);
  globalThis.AudioWorkletNode = class extends Knude {
    constructor(ctx, navn, o) {
      super(ctx);
      this.d = new DELE[navn]();
      this.mono = o.channelCount === 1;
      this.ud = o.outputChannelCount.map((k) => Array.from({ length: k }, () => new Float32Array(N)));
      const port = { onmessage: null, postMessage: (d) => (this.d.port.onmessage({ data: d }), port.onmessage?.({})) };
      this.port = port;
    }
    regn() {
      for (const u of this.ud) for (const k of u) k.fill(0);
      const ind = this.mono ? [[this.ind[0].map((x, i) => (x + this.ind[1][i]) / 2)]] : [this.ind];
      this.d.process(ind, this.ud);
    }
  };
  registerHooks({
    load(url, c, naeste) {
      if (!/\/lyd\/motor\.js/.test(url)) return naeste(url, c);
      let kode = readFileSync(fileURLToPath(url.replace('?raw', '')), 'utf8');
      if (url.endsWith('?raw')) return { format: 'module', source: 'export default ""', shortCircuit: true };
      for (const [navn, m] of Object.entries(LAG)) {
        if (!m.test(kode))
          throw new Error(`Laget ${navn} findes ikke længere i motor.js. Ret LAG i tests/lyd/kasse.mjs`);
        if (solo && !solo.includes(navn)) kode = kode.replace(m, ';');
      }
      return { format: 'module', source: kode, shortCircuit: true };
    },
  });
}

class Knap {
  constructor(v) {
    this.v = this.m = v;
    this.k = 1;
    this.L = [];
    this.i = 0;
  }
  get value() {
    return this.v;
  }
  set value(v) {
    this.v = this.m = v;
  }
  setTargetAtTime(v, t, k) {
    this.L.push([t, v, k]);
  }
  setValueAtTime(v, t) {
    this.L.push([t, v, 1e-5]);
  }
  /** En rampe begynder, hvor det sidste, der blev planlagt, begyndte: [fra, værdi, -, til, i lige store forhold] */
  linearRampToValueAtTime(v, t, forhold = false) {
    this.L.push([this.L.at(-1)?.[0] ?? 0, v, 0, t, forhold]);
  }
  exponentialRampToValueAtTime(v, t) {
    this.linearRampToValueAtTime(v, t, true);
  }
  trin(t) {
    while (this.i < this.L.length && this.L[this.i][0] <= t + N / HZ / 2) {
      const e = this.L[this.i++];
      this.rampe = e.length > 3 ? [this.v, ...e] : null;
      if (!this.rampe) [, this.m, this.k] = e;
    }
    if (this.rampe) {
      const [v0, fra, v, , til, forhold] = this.rampe,
        u = Math.max(0, Math.min(1, (t - fra) / (til - fra)));
      return (this.v = this.m = forhold ? v0 * (v / v0) ** u : v0 + (v - v0) * u);
    }
    return (this.v += (this.m - this.v) * (1 - Math.exp(-N / HZ / this.k)));
  }
}
class Knude {
  constructor(ctx) {
    this.ctx = ctx;
    this.fra = [];
    this.nr = -1;
    this.ind = [new Float32Array(N), new Float32Array(N)];
    this.ud = [this.ind];
  }
  connect(til, k = 0) {
    til.fra.push([this, k]);
    return til;
  }
  disconnect() {}
  /** Henter lyden i blok nr fra alt, der er koblet til, og regner sin egen. */
  hent(nr) {
    if (this.nr === nr) return this.ud;
    this.nr = nr;
    const [V, H] = this.ind;
    V.fill(0);
    H.fill(0);
    for (const [fra, k] of this.fra) {
      const u = fra.hent(nr)[k],
        a = u[0],
        b = u[1] ?? u[0];
      for (let i = 0; i < N; i++) ((V[i] += a[i]), (H[i] += b[i]));
    }
    this.regn((nr * N) / HZ);
    return this.ud;
  }
  regn() {}
}
class Styrke extends Knude {
  gain = new Knap(1);
  regn(t) {
    const a = this.gain.v,
      d = (this.gain.trin(t) - a) / N;
    for (const k of this.ind) for (let i = 0; i < N; i++) k[i] *= a + d * i;
  }
}
class Biquad extends Knude {
  type = 'lowpass';
  frequency = new Knap(350);
  Q = new Knap(1);
  s = [[0, 0, 0, 0], [0, 0, 0, 0]]; // prettier-ignore
  regn(t) {
    const w = (2 * Math.PI * Math.min(this.frequency.trin(t), HZ * 0.49)) / HZ,
      c = Math.cos(w),
      baand = this.type === 'bandpass',
      al = Math.sin(w) / (2 * (baand ? this.Q.v : 10 ** (this.Q.v / 20))),
      g = 1 / (1 + al),
      [b0, b1, b2] = baand ? [al, 0, -al] : this.type === 'highpass' ? [(1 + c) / 2, -1 - c, (1 + c) / 2] : [(1 - c) / 2, 1 - c, (1 - c) / 2]; // prettier-ignore
    this.ind.forEach((k, j) => {
      const s = this.s[j];
      for (let i = 0; i < N; i++) {
        const x = k[i],
          y = (b0 * x + b1 * s[0] + b2 * s[1] + 2 * c * s[2] - (1 - al) * s[3]) * g;
        s[1] = s[0];
        s[0] = x;
        s[3] = s[2];
        s[2] = y;
        k[i] = y;
      }
    });
  }
}
/** Det, der har en begyndelse og en slutning: støj i ring og en tone. */
class Kilden extends Knude {
  begynd = 1e9;
  slut = 1e9;
  start(t = 0, ved = 0) {
    this.begynd = t;
    this.p = ved * HZ;
  }
  stop(t) {
    this.slut = t;
  }
  regn(t) {
    if (t + N / HZ > this.begynd && t < this.slut) this.spil(t);
  }
}
class Stoej extends Kilden {
  spil() {
    const d = this.buffer?.d;
    for (let i = 0; d && i < N; i++) this.ind[0][i] = this.ind[1][i] = d[Math.floor(this.p++) % d.length];
  }
}
class Tone extends Kilden {
  type = 'sine';
  frequency = new Knap(440);
  detune = new Knap(0);
  spil(t) {
    const f = (this.frequency.trin(t) * 2 ** (this.detune.trin(t) / 1200)) / HZ;
    for (let i = 0; i < N; i++) {
      const u = (this.p = (this.p + f) % 1);
      this.ind[0][i] = this.ind[1][i] =
        this.type === 'sine' ? Math.sin(2 * Math.PI * u) : this.type === 'square' ? (u < 0.5 ? 1 : -1) : this.type === 'triangle' ? 1 - 4 * Math.abs(u - 0.5) : 2 * u - 1; // prettier-ignore
    }
  }
}
/** Kilderne er mono, så her er kun det halve af reglen for stereo. */
class Side extends Knude {
  pan = new Knap(0);
  regn(t) {
    const p = ((this.pan.trin(t) + 1) * Math.PI) / 4,
      [V, H] = this.ind,
      v = Math.cos(p),
      h = Math.sin(p);
    for (let i = 0; i < N; i++) {
      const x = V[i];
      V[i] = x * v;
      H[i] = x * h;
    }
  }
}

/** Som en OfflineAudioContext: byg, planlæg det hele, og kald regn(sek). */
export class Kasse {
  sampleRate = HZ;
  currentTime = 0;
  audioWorklet = { addModule: async () => {} };
  destination = new Knude(this);
  startRendering() {}
  createGain() {
    return new Styrke(this);
  }
  createBiquadFilter() {
    return new Biquad(this);
  }
  createBufferSource() {
    return new Stoej(this);
  }
  createOscillator() {
    return new Tone(this);
  }
  createBuffer(k, n) {
    const d = new Float32Array(n);
    return { d, getChannelData: () => d };
  }
  createStereoPanner() {
    return new Side(this);
  }
  /** Giver [venstre, højre]. */
  regn(sek) {
    const n = Math.floor((sek * HZ) / N),
      V = new Float32Array(n * N),
      H = new Float32Array(n * N);
    for (let nr = 0; nr < n; nr++) {
      globalThis.currentTime = (nr * N) / HZ;
      const [[v, h]] = this.destination.hent(nr);
      V.set(v, nr * N);
      H.set(h, nr * N);
    }
    return [V, H];
  }
}
