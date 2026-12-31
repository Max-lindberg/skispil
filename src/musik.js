/**
 * Musikken til Urban film: et langsomt hiphop-beat, der bliver lavet fra bunden af toner og støj, ligesom resten af lyden (audio.js). Der er ingen lydfiler.
 * Hele stykket regnes ud på én gang til den film, der er klippet: stille under titlen, trommerne falder ind på det første trick, og i slowmotion bliver det dæmpet som gennem en væg.
 */
const BPM = 88;
/** Et slag i sekunder. Klipperen lægger alle klip på hele slag (film.js). */
export const SLAG = 60 / BPM;

const HZ = 48000,
  tone = (n) => 440 * 2 ** ((n - 69) / 12),
  // fire takter i a-mol: Am9, Fmaj9, Dm9 og E7#9. Først bassen, så akkorden, som man griber den på et elklaver
  AKKORD = [
    [33, [55, 59, 60, 64]],
    [29, [57, 60, 64, 67]],
    [38, [53, 57, 60, 64]],
    [28, [56, 62, 67, 71]],
  ],
  // sekstendedele i to takter
  STOR = [0, 7, 10, 16, 19, 26, 27],
  LILLE = [4, 12, 20, 28],
  SVAG = [15, 23, 31],
  BAS = [
    [0, 3, 0],
    [7, 2, 0],
    [10, 4, 7],
  ],
  // motivet, der svarer på akkorderne: [sekstendedel, tone]
  MOTIV = [
    [6, 76],
    [8, 74],
    [11, 72],
    [14, 69],
    [38, 72],
    [40, 74],
    [43, 69],
  ];

const stoej = (ctx, sek, fro) => {
  const n = Math.floor(sek * HZ),
    b = ctx.createBuffer(1, n, HZ),
    d = b.getChannelData(0);
  let s = fro;
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    d[i] = s / 2147483648 - 1;
  }
  return b;
};

/** K = filmens klip, len = dens længde i sekunder. Giver { buffer, stor }: lyden i to kanaler, og [sekund, styrke] for hvert slag på stortrommen. */
export async function lavMusik(K, len) {
  const slag = [],
    ctx = new OfflineAudioContext(2, Math.ceil((len + 0.05) * HZ), HZ),
    N = (type, o = {}) => {
      const n = ctx[`create${type}`]();
      for (const k in o) n[k]?.setValueAtTime ? (n[k].value = o[k]) : (n[k] = o[k]);
      return n;
    },
    hvid = stoej(ctx, 2, 77),
    ned = K.find((k) => k.trick)?.f0 ?? 8 * SLAG, // her falder trommerne ind
    ud = K.find((k) => k.ud)?.f0 ?? len, // og her holder de op
    s16 = SLAG / 4,
    sving = (n) => n * s16 + (n % 2 ? s16 * 0.17 : 0); // hver anden sekstendedel hænger lidt

  // ---- mixeren: instrumenter -> dæmper -> blød kant -> kompressor
  const ud_ = N('DynamicsCompressor', { threshold: -14, ratio: 3.5, attack: 0.012, release: 0.16, knee: 8 }),
    top = N('BiquadFilter', { type: 'lowpass', frequency: 12500, Q: 0.4 }),
    daemp = N('BiquadFilter', { type: 'lowpass', frequency: 16000, Q: 0.7 }),
    varm = N('WaveShaper', {
      curve: Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 1.6) / Math.tanh(1.6)),
      oversample: '2x',
    }),
    ind = N('Gain', { gain: 0.8 }),
    faerdig = N('Gain', { gain: 0.92 });
  ind.connect(varm).connect(daemp).connect(top).connect(ud_).connect(faerdig).connect(ctx.destination);
  const trom = N('Gain', { gain: 0.9 }),
    klaver = N('Gain', { gain: 1 }),
    pumpe = N('Gain', { gain: 1 }); // akkorderne viger for stortrommen
  trom.connect(ind);
  klaver.connect(pumpe).connect(ind);
  // et lille, mørkt rum
  const rum = N('Convolver'),
    ir = ctx.createBuffer(2, HZ * 1.1, HZ),
    vaad = N('Gain', { gain: 0.2 });
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c),
      h = hvid.getChannelData(0);
    let l = 0;
    for (let i = 0; i < d.length; i++) {
      l += (h[(i * 3 + c * 9973) % h.length] - l) * 0.35;
      d[i] = l * Math.exp((-i / HZ) * 6.5) * Math.min(1, i / 400);
    }
  }
  rum.buffer = ir;
  rum.connect(vaad).connect(ind);
  klaver.connect(N('Gain', { gain: 0.6 })).connect(rum);

  // ---- slowmotion: dæmpes ned og åbner igen, når næste klip kommer
  const F = daemp.frequency;
  F.setValueAtTime(700, 0);
  F.setValueAtTime(700, Math.max(0, ned - 4 * SLAG));
  F.exponentialRampToValueAtTime(5200, Math.max(0.01, ned - 0.03));
  F.setValueAtTime(16000, ned);
  for (const k of K)
    if (k.langsom && k.f0 >= ned && !k.ud) {
      F.setValueAtTime(16000, k.f0);
      F.exponentialRampToValueAtTime(620, k.f0 + 0.1);
      F.setValueAtTime(620, k.f0 + (k.f1 - k.f0) * 0.55);
      F.exponentialRampToValueAtTime(16000, k.f1);
    }
  F.setValueAtTime(16000, ud);
  F.exponentialRampToValueAtTime(900, Math.min(len, ud + 4 * SLAG));

  const blip = (kilde, t, d, g, til, ...led) => {
      const v = ctx.createGain();
      v.gain.setValueAtTime(0.0001, t);
      v.gain.exponentialRampToValueAtTime(g, t + 0.0025);
      v.gain.exponentialRampToValueAtTime(0.0004, t + d);
      let n = kilde;
      for (const l of led) n = n.connect(l);
      n.connect(v).connect(til);
      kilde.start(t);
      kilde.stop(t + d + 0.03);
      return v;
    },
    hvis = (t) => {
      const s = N('BufferSource', { buffer: hvid, loop: true });
      s.loopStart = (t * 0.37) % 1.5;
      return s;
    },
    stor = (t, k = 1) => {
      slag.push([t, k]);
      const o = N('Oscillator');
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(50, t + 0.07);
      o.frequency.exponentialRampToValueAtTime(41, t + 0.3);
      blip(o, t, 0.34, 1.05 * k, trom);
      blip(hvis(t), t, 0.018, 0.3 * k, trom, N('BiquadFilter', { type: 'lowpass', frequency: 3200 }));
      pumpe.gain.setValueAtTime(0.5, t);
      pumpe.gain.linearRampToValueAtTime(1, t + 0.2);
    },
    lille = (t, k = 1) => {
      const o = N('Oscillator', { type: 'triangle' });
      o.frequency.setValueAtTime(235, t);
      o.frequency.exponentialRampToValueAtTime(168, t + 0.09);
      blip(o, t, 0.13, 0.42 * k, trom);
      const v = blip(
        hvis(t),
        t,
        0.2,
        0.62 * k,
        trom,
        N('BiquadFilter', { type: 'highpass', frequency: 900 }),
        N('BiquadFilter', { type: 'peaking', frequency: 2300, Q: 0.9, gain: 6 }),
        N('BiquadFilter', { type: 'lowpass', frequency: 8200 }),
      );
      v.connect(rum);
    },
    hat = (t, k, lang = 0.045) =>
      blip(
        hvis(t),
        t,
        lang,
        k,
        trom,
        N('BiquadFilter', { type: 'highpass', frequency: 7200 }),
        N('BiquadFilter', { type: 'peaking', frequency: 9800, Q: 1.5, gain: 5 }),
      ),
    // elklaver: en ren tone, der bliver rystet af en anden, så anslaget klinger af klokke. Pladen er skæv, så tonen vandrer en anelse
    tangent = (t, n, d, g, lys = 1) => {
      const f = tone(n),
        o = N('Oscillator', { frequency: f }),
        m = N('Oscillator', { frequency: f * 2 }),
        mg = ctx.createGain(),
        v = ctx.createGain(),
        lp = N('BiquadFilter', { type: 'lowpass', frequency: 1500 + 1300 * lys, Q: 0.3 });
      mg.gain.setValueAtTime(f * 1.5 * lys, t);
      mg.gain.exponentialRampToValueAtTime(f * 0.12, t + 0.35);
      m.connect(mg).connect(o.frequency);
      for (const p of [o.detune, m.detune])
        for (let q = 0; q < d; q += 0.12)
          p.linearRampToValueAtTime(9 * Math.sin((t + q) * 3.9) + 5 * Math.sin((t + q) * 11), t + q);
      v.gain.setValueAtTime(0.0001, t);
      v.gain.linearRampToValueAtTime(g, t + 0.006);
      v.gain.exponentialRampToValueAtTime(g * 0.34, t + d * 0.6);
      v.gain.exponentialRampToValueAtTime(0.0003, t + d);
      o.connect(lp).connect(v).connect(klaver);
      for (const q of [o, m]) {
        q.start(t);
        q.stop(t + d + 0.02);
      }
    },
    bas = (t, n, d) => {
      const o = N('Oscillator', { frequency: tone(n) }),
        h = N('Oscillator', { type: 'triangle', frequency: tone(n) }),
        hg = N('Gain', { gain: 0.35 }),
        v = ctx.createGain();
      v.gain.setValueAtTime(0.0001, t);
      v.gain.linearRampToValueAtTime(0.52, t + 0.012);
      v.gain.setValueAtTime(0.52, t + d * 0.7);
      v.gain.linearRampToValueAtTime(0.0001, t + d);
      o.connect(v);
      h.connect(N('BiquadFilter', { type: 'lowpass', frequency: 420 }))
        .connect(hg)
        .connect(v);
      v.connect(ind);
      for (const q of [o, h]) {
        q.start(t);
        q.stop(t + d + 0.02);
      }
    };

  // ---- nålen på pladen: sus og små knæk hele vejen
  const sus = hvis(0),
    sg = N('Gain', { gain: 0.012 });
  sus
    .connect(N('BiquadFilter', { type: 'bandpass', frequency: 2600, Q: 0.4 }))
    .connect(sg)
    .connect(top);
  sus.start(0);
  let r = 12345;
  const til = () => (r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 4294967296;
  for (let t = 0; t < len; t += 0.05 + til() * 0.32)
    blip(
      hvis(t),
      t,
      0.003 + til() * 0.004,
      0.02 + til() ** 4 * 0.16,
      top,
      N('BiquadFilter', { type: 'bandpass', frequency: 1800 + til() * 3600, Q: 1.2 }),
    );

  // ---- takterne tælles fra det sted, hvor trommerne falder ind, så det første trick altid er på et et-slag
  const takt = 4 * SLAG,
    fra = Math.ceil(ned / takt - 1e-6);
  for (let b = -fra; ned + b * takt < len; b++) {
    const t0 = ned + b * takt,
      [grund, akk] = AKKORD[((b % 4) + 4) % 4],
      spiller = t0 >= ned - 0.01 && t0 < ud - 0.01,
      sidste = t0 >= ud - 0.01;
    if (t0 < -0.01) continue;
    // akkorderne: et langt anslag på ét og et kort stød før tre
    akk.forEach((n, i) => {
      tangent(t0 + i * 0.011, n, sidste ? 3.6 : 1.5, 0.15, 0.7);
      if (!sidste && b % 2) tangent(t0 + sving(7) + i * 0.007, n, 0.5, 0.1, 1);
      if (!sidste) tangent(t0 + sving(10) + i * 0.008, n, 0.85, 0.11, 0.9);
    });
    if (sidste) continue;
    const u = (((b % 2) + 2) % 2) * 16; // første eller anden takt i mønstret
    if (spiller) {
      for (const n of STOR) if (n >= u && n < u + 16) stor(t0 + sving(n - u), n % 16 ? 0.86 : 1);
      for (const n of LILLE) if (n >= u && n < u + 16) lille(t0 + sving(n - u) + 0.006);
      for (const n of SVAG) if (n >= u && n < u + 16) lille(t0 + sving(n - u), 0.16);
      for (let n = 0; n < 16; n += 2) hat(t0 + sving(n), n % 4 ? 0.1 : 0.16);
      hat(t0 + sving(b % 2 ? 11 : 3), 0.06);
      if (b % 4 === 3) hat(t0 + sving(14), 0.14, 0.26);
      for (const [n, d, op] of BAS) bas(t0 + sving(n), grund + op, d * s16 * 1.05);
    } else if (t0 >= ned - takt - 0.01) {
      // optakten: to slag på lilletrommen lige før det falder
      lille(t0 + sving(12), 0.5);
      lille(t0 + sving(14), 0.7);
      lille(t0 + sving(15), 0.9);
    }
    if (b >= 0 && (b >> 2) % 2 === 1 - ((b >> 3) % 2))
      for (const [n, no] of MOTIV)
        if (Math.floor(n / 16) === ((b % 4) + 4) % 4) tangent(t0 + sving(n % 16), no, 0.7, 0.085, 1.5);
  }
  return { buffer: await ctx.startRendering(), stor: slag };
}

/**
 * Holder lyden under loftet (top) uden at skære toppene af: styrken går ned lige før et brag og stille op igen bagefter.
 * Et styrt eller en hård landing oven i musikken kan ellers komme flere gange højere op, end en lydfil kan rumme. Retter i bufferen og giver den tilbage.
 */
export function begraens(buf, top = 0.84) {
  const Q = 48, // ét millisekund ad gangen
    n = buf.length,
    C = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i)),
    N = Math.ceil(n / Q) + 1,
    krav = new Float32Array(N).fill(1),
    G = new Float32Array(N);
  let hoej = 0;
  for (const c of C)
    for (let i = 0; i < n; i++) {
      const v = Math.abs(c[i]);
      if (v > hoej) hoej = v;
      if (v * krav[(i / Q) | 0] > top) krav[(i / Q) | 0] = top / v;
    }
  if (hoej <= top) return buf;
  let g = 1;
  for (let j = 0; j < N; j++) {
    let k = 1;
    for (let q = Math.max(0, j - 3); q <= Math.min(N - 1, j + 3); q++) k = Math.min(k, krav[q]);
    g = Math.min(k, g + (1 - g) * 0.012);
    G[j] = g;
  }
  const jaevn = G.map((_, j) => {
    let s = 0;
    for (let q = -2; q <= 2; q++) s += G[Math.max(0, Math.min(N - 1, j + q))];
    return s / 5;
  });
  for (const c of C)
    for (let i = 0; i < n; i++) {
      const j = (i / Q) | 0,
        f = i / Q - j;
      c[i] = Math.max(-top, Math.min(top, c[i] * (jaevn[j] * (1 - f) + jaevn[Math.min(N - 1, j + 1)] * f)));
    }
  return buf;
}
