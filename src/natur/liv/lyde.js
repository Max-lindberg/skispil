import { clamp } from '../../core/math.js';

/**
 * Lyden af folk og maskiner. Alt er støj, der er filtreret: ingen optagelser og ingen ord.
 * Fire faste kilder flyttes rundt til det nærmeste af hver slags (en flok, en jublende flok, en snekanon) og til pistemaskinen, så prisen er den samme på hele bjerget.
 */
export function livLyd(liv) {
  return (rum) => {
    const ctx = rum.ctx,
      stoej = (farve, loop = true) => {
        const b = ctx.createBufferSource();
        b.buffer = rum.stoej(farve);
        b.loop = loop;
        b.start(0, (farve.length * 0.37) % 1);
        return b;
      },
      filter = (type, f, q = 0.7) => {
        const n = ctx.createBiquadFilter();
        n.type = type;
        n.frequency.value = f;
        n.Q.value = q;
        return n;
      },
      gain = (v) => {
        const g = ctx.createGain();
        g.gain.value = v;
        return g;
      },
      vej = (...L) => L.reduce((a, b) => (a.connect(b), b)),
      kilde = (o) => rum.kilde({ x: 0, y: -999, z: 0, ...o });

    // ---- mumlen: stemmebånd uden ord, som hæver og sænker sig i hver sin takt
    const flok = kilde({ naer: 5, fjern: 60, styrke: 0 }),
      stemmer = [
        [210, 5],
        [330, 6],
        [520, 5],
        [880, 4],
      ].map(([f, q], i) => {
        const g = gain(0);
        vej(stoej(i % 2 ? 'pink' : 'brown'), filter('bandpass', f, q), g, flok.ind);
        return g;
      });
    // ---- jubel: lyse råb, der glider opad og dør ud, og klap
    const raab = kilde({ naer: 8, fjern: 120, styrke: 0 }),
      hyl = [
        [620, 7],
        [840, 8],
        [1130, 7],
        [1700, 4],
      ].map(([f, q]) => {
        const b = filter('bandpass', f, q),
          g = gain(0);
        vej(stoej('pink'), b, g, raab.ind);
        return { b, g, f };
      }),
      klap = gain(0);
    vej(stoej('white'), filter('bandpass', 1500, 1.1), klap, raab.ind);
    // ---- snekanonen: et bredt brus med en blæser under
    const kanon = kilde({ naer: 7, fjern: 170, styrke: 0 });
    vej(stoej('white'), filter('lowpass', 3800), filter('highpass', 260), gain(0.34), kanon.ind);
    vej(stoej('pink'), filter('bandpass', 240, 3), gain(0.8), kanon.ind);
    // ---- pistemaskinen: en stor diesel, bælterne og en bipper, når den bakker eller vender
    const mask = kilde({ naer: 9, fjern: 220, styrke: 0 }),
      motor = [31, 62.4, 93.1, 124.9].map((f, i) => {
        const o = ctx.createOscillator();
        o.type = i ? 'triangle' : 'sawtooth';
        o.frequency.value = f;
        o.start();
        vej(o, filter('lowpass', 260 + i * 90), gain([0.34, 0.3, 0.14, 0.1][i]), mask.ind);
        return [o, f];
      }),
      rasl = gain(0.1);
    vej(stoej('brown'), filter('lowpass', 420), gain(0.8), mask.ind);
    vej(stoej('pink'), filter('bandpass', 1900, 1.4), rasl, mask.ind);
    const bip = ctx.createOscillator(),
      bipG = gain(0);
    bip.type = 'square';
    bip.frequency.value = 1180;
    bip.start();
    vej(bip, filter('lowpass', 2200), bipG, mask.ind);

    return (F, t, rate, c) => {
      const L = liv.hoer(c),
        til = (p, v, tid = 0.12) => p.setTargetAtTime(v, t, tid);
      flok.styrke(L.flok ? 1.3 : 0, 0.4);
      if (L.flok) flok.flyt(L.flok.x, L.flok.y + 1.5, L.flok.z);
      stemmer.forEach((g, i) => {
        const a =
          Math.sin(c.t * (2.1 + i * 0.83) + i * 2) * Math.sin(c.t * (5.3 + i * 1.7)) + 0.35 * Math.sin(c.t * 11 + i);
        til(g.gain, clamp(0.16 + a * 0.3, 0, 0.5) * [1.1, 0.9, 0.55, 0.3][i], 0.05);
      });
      const j = L.jubel;
      raab.styrke(j > 0.01 ? 2 : 0, 0.05);
      if (L.raab) raab.flyt(L.raab.x, L.raab.y + 1.7, L.raab.z);
      hyl.forEach(({ b, g, f }, i) => {
        const q = clamp(j * 1.25 - i * 0.12, 0, 1);
        til(g.gain, q * q * (0.75 + 0.25 * Math.sin(c.t * (9 + i * 2.3) + i)) * [0.9, 1, 0.8, 0.3][i], 0.07);
        til(b.frequency, f * (0.86 + 0.3 * j + 0.05 * Math.sin(c.t * 6 + i * 2)), 0.09);
      });
      til(klap.gain, j * 0.5 * (Math.sin(c.t * 43) > 0.55 ? 1 : 0.12), 0.012);
      kanon.styrke(L.kanon ? L.kan * 0.8 : 0, 0.5);
      if (L.kanon) kanon.flyt(L.kanon.x, L.kanon.y + 2, L.kanon.z);
      const m = L.maskine;
      mask.styrke(m ? 0.3 : 0, 0.4);
      if (m) {
        mask.flyt(m.x, m.y + 1.4, m.z);
        for (const [o, f] of motor) til(o.frequency, f * (0.92 + 0.2 * m.gas + 0.012 * Math.sin(c.t * 7)) * rate, 0.2);
        til(rasl.gain, 0.03 + 0.12 * m.gas * (0.6 + 0.4 * Math.sin(c.t * 24)), 0.02);
        til(bipG.gain, m.vender && c.t % 1.1 < 0.5 ? 0.05 : 0, 0.006);
      }
    };
  };
}
