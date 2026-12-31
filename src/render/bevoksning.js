import { clamp, lerp, smooth } from '../core/math.js';
import { mulberry } from './traeer.js';

/**
 * Hvilke træer står hvor. `plant` i skov.js finder stederne, og her får hvert sted sin art, sin alder og sin last af sne:
 * cembra og lærk op mod trægrænsen, gran nedefter, døde stammer hist og her, unge træer i læ af de gamle, krat i kanten og stubbe.
 * Et træ er [x, y, z, højde, drejning, art, last (0-1), tæthed (kun oppe ad fjeldet)].
 */
export function bevoks(L, F, T, noise, lille) {
  const rng = mulberry(7177),
    fri = (x, s) => (T.linjer ? T.linjer.afstand(x, s) : Math.abs(x) - T.half), // meter ud til den nærmeste piste
    y = (x, s) => T.base(x, s) + T.powder(x, -s),
    /** Lærken står i grupper, cembra højt oppe og enkeltvis, og resten er gran i den alder, højden siger. */
    art = (x, s, h, oppe) => {
      const larkeskov = smooth(0.12, 0.42, noise(x * 0.012 + 40, s * 0.012 - 11)),
        r = rng();
      if (r < 0.022 + 0.03 * oppe) return 6;
      if (r < 0.08 + 0.24 * oppe) return 4;
      if (r < 0.12 + 0.24 * oppe + 0.42 * larkeskov) return 5;
      const g = rng();
      if (h < 5.4) return g < 0.55 ? 7 : g < 0.8 ? 1 : 0;
      if (h > 10) return g < 0.42 ? 0 : g < 0.68 ? 2 : g < 0.84 ? 3 : 1;
      return g < 0.4 ? 0 : g < 0.7 ? 1 : g < 0.86 ? 3 : 2;
    },
    /** Vinden har blæst de frie træer næsten rene, og inde i skoven ligger sneen endnu */
    last = (x, s, a) => {
      const v = 0.44 + noise(x * 0.02 - 5, s * 0.02 + 23) * 0.46 + (rng() - 0.5) * 0.4 + (a === 7 ? 0.2 : 0);
      return clamp(v, 0.2, 0.94);
    },
    N = L.length;
  for (let i = 0; i < N; i++) {
    const t = L[i],
      s = -t[2],
      oppe = 1 - smooth(0, T.len * 0.5, s);
    t[3] *= 0.86 + rng() ** 2 * 0.62; // aldrene er mere forskellige, end stedet selv ved
    t[5] = art(t[0], s, t[3], oppe);
    if (t[5] === 4) t[3] *= 0.84;
    if (t[5] === 7) t[3] = 1.6 + rng() * 3;
    t[6] = last(t[0], s, t[5]);
    t[1] = y(t[0], s) - 0.012 * t[3];
    if (lille || fri(t[0], s) < 5) continue;
    // de unge vokser op i læ af de gamle, og krat stikker op i kanten af klyngen
    for (let k = rng() < 0.42 ? 1 + Math.floor(rng() * 2.6) : 0; k > 0; k--) {
      const v = rng() * 6.2832,
        a = 1.1 + rng() * 2.4,
        x = t[0] + Math.sin(v) * a,
        s1 = s + Math.cos(v) * a,
        krat = rng() < 0.3,
        h = krat ? 0.7 + rng() * 0.8 : 0.9 + rng() ** 1.5 * 3.4;
      if (fri(x, s1) < (krat ? 7 : 6)) continue;
      const b = krat ? (rng() < 0.16 ? 9 : 8) : rng() < 0.8 ? 7 : 0;
      L.push([x, y(x, s1) - 0.1 * h * (krat ? 1 : 0.6), -s1, h, rng() * 6.28, b, last(x, s1, b)]);
    }
  }
  for (const t of F) {
    const k = clamp(t[7] ?? 0.6, 0, 1),
      kant = 1 - smooth(0.2, 0.62, k); // tynd skov er kant: mod trægrænsen, langs lavinespor og i lysninger
    t[3] *= lerp(1.12, 0.62, kant) * (0.8 + rng() ** 2 * 0.62);
    t[5] = art(t[0], -t[2], t[3], kant * 0.8);
    if (t[5] === 7) t[3] = Math.max(3, t[3]);
    t[6] = last(t[0], -t[2], t[5]) * 0.78;
    t[7] = k;
  }
}
