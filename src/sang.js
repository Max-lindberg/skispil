/**
 * Spillerens egen sang til Urban film (film.js): finder tempoet, slagene, et-slaget i takten og de steder, hvor sangen tager fat.
 * Filen bliver i browseren. Den sendes ingen steder hen og gemmes ikke.
 */
const HZ = 22050,
  HOP = 220, // ca. 100 målinger i sekundet
  N = 1024;

/** Styrken i hver frekvens for et stykke lyd på N punkter. */
function fft(re, im) {
  for (let i = 1, j = 0; i < N; i++) {
    let b = N >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  im.fill(0);
  for (let l = 2; l <= N; l <<= 1) {
    const a = (-2 * Math.PI) / l,
      wr = Math.cos(a),
      wi = Math.sin(a),
      h = l >> 1;
    for (let i = 0; i < N; i += l) {
      let cr = 1,
        ci = 0;
      for (let k = i; k < i + h; k++) {
        const xr = re[k + h] * cr - im[k + h] * ci,
          xi = re[k + h] * ci + im[k + h] * cr;
        re[k + h] = re[k] - xr;
        im[k + h] = im[k] - xi;
        re[k] += xr;
        im[k] += xi;
        const c = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = c;
      }
    }
  }
}

/**
 * d = lyden i én kanal ved 22050 Hz. Giver { slag, bpm, takter, stor }: slag = sekunder mellem to slag, takter = [tid, kraft, hvor meget den stiger] for hver takt,
 * og stor = [tid, styrke] for hvert slag på stortrommen. Null, hvis der ikke er noget slag at finde.
 */
export function findSlag(d) {
  const n = Math.max(0, Math.floor((d.length - N) / HOP)),
    F = HZ / HOP,
    // stortromme, lilletromme og hi-hat ligger hver sit sted
    B = [
      [35, 115],
      [1500, 5000],
      [6500, 10500],
    ].map((q) => q.map((f) => Math.round((f * N) / HZ))),
    E = B.map(() => new Float32Array(n)),
    kraft = new Float32Array(n),
    re = new Float64Array(N),
    im = new Float64Array(N),
    vindue = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)),
    foer = [new Float64Array(N / 2), new Float64Array(N / 2)];
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < N; j++) {
      const v = d[i * HOP + j];
      s += v * v;
      re[j] = v * vindue[j];
    }
    kraft[i] = Math.sqrt(s / N);
    fft(re, im);
    const gl = foer[i % 2]; // to målinger tilbage, så et anslag tæller helt med
    for (let j = 1; j < N / 2; j++) {
      const m = Math.log1p(40 * Math.hypot(re[j], im[j]));
      B.forEach(([a, b], q) => {
        if (j >= a && j <= b && m > gl[j]) E[q][i] += (m - gl[j]) / (b - a + 1);
      });
      gl[j] = m;
    }
  }
  // hvert bånd måles i forhold til sig selv lige omkring, så stille steder tæller lige så meget
  for (const e of E) {
    const r = Math.round(F * 1.5),
      sum = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + e[i];
    const alt = sum[n] / Math.max(1, n) || 1;
    const ud = e.map((v, i) => {
      const a = Math.max(0, i - r),
        b = Math.min(n, i + r);
      return Math.max(0, v - (sum[b] - sum[a]) / (b - a)) / alt;
    });
    e.set(ud);
  }
  const [K, L, H] = E,
    O = K.map((k, i) => Math.min(8, k) + Math.min(8, L[i]) + 0.4 * Math.min(8, H[i])),
    // et anslag må gerne ligge et par hundrededele ved siden af
    bl = O.map((_, i) => 0.25 * (O[i - 1] ?? 0) + 0.5 * O[i] + 0.25 * (O[i + 1] ?? 0)),
    ved = (A, x) => {
      const j = Math.floor(x),
        k = x - j;
      return j < 0 || j >= n - 1 ? 0 : A[j] * (1 - k) + A[j + 1] * k;
    };
  // ---- tempoet: hvor langt skal lyden skubbes, før den passer med sig selv?
  let bedst = 0,
    P = 0.6 * F;
  const ac = (l) => {
    let s = 0;
    for (let i = 0; i + l < n; i++) s += bl[i] * bl[i + l];
    return s / (n - l);
  };
  for (let l = Math.floor((60 / 175) * F); l <= (60 / 68) * F; l++) {
    const v = (ac(l) + 0.6 * ac(2 * l) + 0.5 * ac(4 * l)) * Math.exp(-0.5 * (Math.log2((60 * F) / l / 100) / 0.8) ** 2);
    if (v > bedst) {
      bedst = v;
      P = l;
    }
  }
  // ---- og så helt nøjagtigt: det net af slag, der rammer flest anslag gennem hele sangen
  const net = (q, f) => {
      let v = 0;
      for (let x = f; x < n; x += q) v += ved(bl, x);
      return (v * q) / n;
    },
    P0 = P;
  let fase = 0;
  bedst = 0;
  for (let r = -250; r <= 250; r++) {
    const q = P0 * (1 + r * 1e-4);
    for (let f = 0; f < q; f++) {
      const v = net(q, f);
      if (v > bedst) {
        bedst = v;
        fase = f;
        P = q;
      }
    }
  }
  if (!(bedst > 0)) return null;
  // ---- hvor i takten er ét? Stortromme på 1 og 3, lilletromme på 2 og 4, og det er på et-slaget, at noget nyt begynder
  const sum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + kraft[i];
  const mid = (x, y) => {
      const i = Math.max(0, Math.min(n, Math.round(x))),
        j = Math.max(0, Math.min(n, Math.round(y)));
      return j > i ? (sum[j] - sum[i]) / (j - i) : 0;
    },
    top = (A, x) => {
      let v = 0;
      for (let i = Math.round(x) - 2; i <= Math.round(x) + 2; i++) v = Math.max(v, A[i] ?? 0);
      return v;
    },
    takt = 4 * P,
    S = [0, 1, 2, 3].map((o) => {
      let par = 0,
        nyt = 0,
        c = 0;
      for (let x = fase + o * P; x + takt < n; x += takt, c++) {
        par += top(K, x) + 0.7 * top(K, x + 2 * P) + top(L, x + P) + top(L, x + 3 * P) - top(L, x) - top(L, x + 2 * P);
        nyt += Math.abs(mid(x, x + 2 * P) - mid(x - 2 * P, x));
      }
      return [par / Math.max(1, c), nyt / Math.max(1, c)];
    }),
    m = [0, 1].map((q) => Math.max(1e-9, ...S.map((s) => Math.abs(s[q])))),
    o = [0, 1, 2, 3].reduce((i, j) => (S[j][0] / m[0] + S[j][1] / m[1] > S[i][0] / m[0] + S[i][1] / m[1] ? j : i), 0),
    foerste = fase + o * P,
    takter = [],
    stor = [],
    alt = mid(0, n) || 1;
  for (let x = foerste; x + takt <= n; x += takt) {
    const v = mid(x, x + takt) / alt;
    takter.push([x / F, v, v - mid(x - 2 * takt, x) / alt]);
  }
  for (let x = foerste - takt; x < n; x += P / 4) {
    const v = top(K, x);
    if (x > 0 && v > 1.3) stor.push([x / F, Math.min(1, v / 4)]);
  }
  // en hurtig sang klippes på hvert andet slag, ellers når øjet ikke at følge med
  let slag = P / F;
  while (slag < 0.48) slag *= 2;
  return { slag, bpm: (60 * F) / P, takter, stor };
}

export class Sang {
  /** bytes = filen, som den ligger på disken. */
  static async aabn(bytes, navn = '') {
    const lyd = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes),
      en = new OfflineAudioContext(1, Math.ceil(lyd.duration * HZ), HZ),
      k = en.createBufferSource();
    k.buffer = lyd;
    k.connect(en.destination);
    k.start();
    const s = findSlag((await en.startRendering()).getChannelData(0));
    if (!s) throw new Error('Could not find a beat in that song');
    return Object.assign(new Sang(), s, { lyd, navn });
  }
  /**
   * Et stykke på len sekunder, hvor sangen tager fat ned sekunder inde. valg = 0 er det bedste sted, 1 det næstbedste. fra = et bestemt sted i stedet for.
   * Giver { buffer, stor }, og tiderne i stor er filmens.
   */
  til(len, ned, valg = 0, fra) {
    const { lyd } = this,
      hz = lyd.sampleRate,
      alle = this.takter.filter(([t]) => t >= ned - 0.05),
      hele = alle.filter(([t]) => t - ned + len <= lyd.duration),
      L = (hele.length ? hele : alle).sort((x, y) => y[2] + 0.5 * y[1] - x[2] - 0.5 * x[1]),
      start = fra ?? (L.length ? L[valg % Math.min(4, L.length)][0] - ned : 0),
      n = Math.ceil((len + 0.05) * hz),
      ud = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: hz }),
      o = Math.round(start * hz);
    let s = 0;
    for (let c = 0; c < 2; c++) {
      const A = lyd.getChannelData(Math.min(c, lyd.numberOfChannels - 1)),
        B = ud.getChannelData(c);
      for (let i = 0; i < n; i++) {
        B[i] = (A[i + o] ?? 0) * Math.min(1, i / 480) * Math.min(1, Math.max(0, (len - i / hz) / 1.4));
        s += B[i] * B[i];
      }
    }
    // stille og høje sange skal ligge lige højt i forhold til ski og vind
    const g = Math.max(0.3, Math.min(2.2, 0.3 / Math.sqrt(s / n / 2 + 1e-9)));
    for (let c = 0; c < 2; c++) {
      const B = ud.getChannelData(c);
      for (let i = 0; i < n; i++) B[i] *= g;
    }
    return { buffer: ud, start, stor: this.stor.map(([t, k]) => [t - start, k]).filter(([t]) => t > -0.5 && t < len) };
  }
}
