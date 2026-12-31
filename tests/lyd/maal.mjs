// Måler på lyd: styrke i LUFS (BS.1770), hvor lys og hvor bred den er, og om den pulserer. Ingen pakker.
import { readFileSync, writeFileSync } from 'node:fs';
export const HZ = 48000;
const db = (x) => 20 * Math.log10(Math.max(1e-7, x));
export function laesWav(f) {
  const b = readFileSync(f);
  let o = 12,
    ch = 2,
    bit = 16;
  while (b.toString('latin1', o, o + 4) !== 'data') {
    if (b.toString('latin1', o, o + 4) === 'fmt ') ((ch = b.readUInt16LE(o + 10)), (bit = b.readUInt16LE(o + 22)));
    o += 8 + b.readUInt32LE(o + 4);
  }
  const n = Math.floor(Math.min(b.readUInt32LE(o + 4), b.length - o - 8) / (ch * 2)),
    V = new Float32Array(n),
    H = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    V[i] = b.readInt16LE(o + 8 + i * ch * 2) / 32768;
    H[i] = b.readInt16LE(o + 8 + i * ch * 2 + (ch > 1 ? 2 : 0)) / 32768;
  }
  return [V, H];
}
export function skrivWav(f, V, H) {
  const n = V.length,
    b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 4, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(HZ, 24);
  b.writeUInt32LE(HZ * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 4, 40);
  const k = (x) => Math.max(-32768, Math.min(32767, Math.round(x * 32767)));
  for (let i = 0; i < n; i++) (b.writeInt16LE(k(V[i]), 44 + i * 4), b.writeInt16LE(k(H[i]), 46 + i * 4));
  writeFileSync(f, b);
}
/** K-vægtning: ørets filter før styrken måles. */
function kvaegt(x) {
  const y = new Float32Array(x.length),
    A = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
    B = [1, -2, 1, -1.99004745483398, 0.99007225036621];
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, u1 = 0, u2 = 0, w1 = 0, w2 = 0; // prettier-ignore
  for (let i = 0; i < x.length; i++) {
    const a = A[0] * x[i] + A[1] * x1 + A[2] * x2 - A[3] * y1 - A[4] * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = a;
    const b = B[0] * a + B[1] * u1 + B[2] * u2 - B[3] * w1 - B[4] * w2;
    u2 = u1;
    u1 = a;
    w2 = w1;
    w1 = b;
    y[i] = b;
  }
  return y;
}
/** Styrken i vinduer på `sek` med skridt på `hop`. Giver LUFS for hvert. */
function styrke(V, H, sek = 0.4, hop = 0.1) {
  const a = kvaegt(V),
    b = kvaegt(H),
    n = Math.round(sek * HZ),
    h = Math.round(hop * HZ),
    L = [];
  const s = new Float64Array(V.length + 1);
  for (let i = 0; i < V.length; i++) s[i + 1] = s[i] + a[i] * a[i] + b[i] * b[i];
  for (let o = 0; o + n <= V.length; o += h) L.push(-0.691 + 10 * Math.log10((s[o + n] - s[o]) / n + 1e-12));
  return L;
}
export function samlet(V, H) {
  const L = styrke(V, H),
    e = (l) => 10 ** ((l + 0.691) / 10),
    mid = (M) => -0.691 + 10 * Math.log10(M.reduce((a, l) => a + e(l), 0) / Math.max(1, M.length)),
    M = L.filter((l) => l > -70);
  return mid(M.filter((l) => l > mid(M) - 10));
}
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) (([re[i], re[j]] = [re[j], re[i]]), ([im[i], im[j]] = [im[j], im[i]]));
  }
  for (let l = 2; l <= n; l <<= 1) {
    const w = (-2 * Math.PI) / l,
      h = l >> 1;
    for (let k = 0; k < h; k++) {
      const c = Math.cos(w * k),
        s = Math.sin(w * k);
      for (let i = k; i < n; i += l) {
        const a = re[i + h] * c - im[i + h] * s,
          b = re[i + h] * s + im[i + h] * c;
        re[i + h] = re[i] - a;
        im[i + h] = im[i] - b;
        re[i] += a;
        im[i] += b;
      }
    }
  }
}
/** Middelspektrum (effekt pr. bånd) af et stykke. */
function spektrum(x, a, b, N = 4096) {
  const P = new Float64Array(N / 2),
    w = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  let m = 0;
  for (let o = a; o + N <= b; o += N >> 1) {
    const re = new Float64Array(N),
      im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = x[o + i] * w[i];
    fft(re, im);
    for (let i = 0; i < N / 2; i++) P[i] += re[i] * re[i] + im[i] * im[i];
    m++;
  }
  for (let i = 0; i < N / 2; i++) P[i] /= Math.max(1, m) * N * N * 0.375 * 0.5;
  return P;
}
const BAAND = [[20, 60], [60, 125], [125, 250], [250, 500], [500, 1000], [1000, 2000], [2000, 4000], [4000, 8000], [8000, 16000]]; // prettier-ignore
/** Et stykke lyd fra a til b sekunder: styrke, tyngdepunkt (Hz), bredde (0 = mono, 1 = to uafhængige sider), top og bånd i dB. */
export function stykke(V, H, a, b) {
  const i = Math.max(0, Math.floor(a * HZ)),
    j = Math.min(V.length, Math.floor(b * HZ)),
    N = j - i > 8192 ? 4096 : 1024,
    P = spektrum(V, i, j, N),
    Q = spektrum(H, i, j, N);
  let e = 0, c = 0, vv = 0, hh = 0, vh = 0, top = 0; // prettier-ignore
  for (let k = 1; k < P.length; k++) {
    const p = P[k] + Q[k],
      f = (k * HZ) / N;
    if (f < 60) continue; // det helt dybe høres ikke som farve
    e += p;
    c += p * f;
  }
  for (let k = i; k < j; k++) {
    vv += V[k] * V[k];
    hh += H[k] * H[k];
    vh += V[k] * H[k];
    top = Math.max(top, Math.abs(V[k]), Math.abs(H[k]));
  }
  const kv = kvaegt(V.subarray(Math.max(0, i - 4800), j)).subarray(Math.min(i, 4800)),
    kh = kvaegt(H.subarray(Math.max(0, i - 4800), j)).subarray(Math.min(i, 4800));
  let z = 0;
  for (let k = 0; k < kv.length; k++) z += kv[k] ** 2 + kh[k] ** 2;
  return {
    lufs: -0.691 + 10 * Math.log10(z / Math.max(1, kv.length) + 1e-12),
    lys: c / Math.max(1e-20, e),
    bred: 1 - vh / Math.sqrt(vv * hh + 1e-20),
    skaev: db(Math.sqrt(hh / (vv + 1e-20))),
    top,
    crest: db(top) - db(Math.sqrt((vv + hh) / 2 / Math.max(1, j - i))),
    baand: BAAND.map(([f, g]) => {
      let s = 0;
      for (let k = Math.max(1, Math.ceil((f * N) / HZ)); k < (g * N) / HZ; k++) s += (P[k] + Q[k]) / 2;
      return 10 * Math.log10(s + 1e-12);
    }),
  };
}
/**
 * Pulserer lyden med hz gange i sekundet lige omkring t? Styrken i det lyse (over ca. 700 Hz) er selv en kurve, og her måles den kurves svingning ved hz og en
 * tiendedel til hver side. Giver dybden: 0 = slet ikke, 1 = helt til og fra.
 */
export function puls(x, t, hz, vindue = 0.25) {
  const fs = 4000,
    d = HZ / fs,
    n = Math.round(vindue * fs),
    o = Math.floor(t * HZ) - ((n * d) >> 1),
    e = new Float64Array(n);
  let p = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < d; j++) {
      const v = x[o + i * d + j] ?? 0,
        lys = v - p;
      p += lys * 0.09;
      s += lys * lys;
    }
    e[i] = Math.sqrt(s / d);
  }
  const m = e.reduce((a, b) => a + b, 0) / n;
  let bedst = 0;
  for (let f = hz * 0.9; f <= hz * 1.1; f += 1) {
    let c = 0,
      s = 0;
    for (let i = 0; i < n; i++) {
      const w = (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)) * (e[i] / m - 1);
      c += w * Math.cos((2 * Math.PI * f * i) / fs);
      s += w * Math.sin((2 * Math.PI * f * i) / fs);
    }
    bedst = Math.max(bedst, (4 * Math.hypot(c, s)) / n);
  }
  return bedst;
}
