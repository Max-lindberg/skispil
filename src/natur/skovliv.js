import { mulberry } from '../render/traeer.js';

/**
 * Skoven i vinden: toppene svajer roligt, og nu og da slipper en gren sin last, som falder ned gennem kronen i en lille sky.
 * Svajet regnes på grafikkortet (`svaj` i skov.js), og skyen er fnug fra det fælles stænk (spray.js), så her er kun et par tal pr. billede.
 */
export class Skovliv {
  constructor(game) {
    this.game = game;
    this.rng = mulberry(77); // egne tal: rytterens stænk skal ikke flytte sig, fordi en gren slipper sin sne
    this.vent = 2;
  }
  /** I snevejr er der lige faldet mere. */
  tid(T) {
    this.game.world.skov.u.uNysne.value = T.snow ? 0.2 : 0;
  }
  start() {
    this.vent = 1.5;
  }
  trin(c) {
    const S = this.game.world.skov,
      [x, , z] = c.vind,
      v = Math.hypot(x, z),
      r = this.rng;
    S.u.uVind.value.set(v > 0.01 ? x / v : 1, v > 0.01 ? z / v : 0, Math.min(v, 9), c.t);
    if (!(c.sdt > 0) || (this.vent -= c.sdt) > 0) return;
    this.vent = (1.6 + r() * 4) / (1 + v * 0.15);
    // et tungt træ foran ham, som er tæt nok på til, at man ser det
    const L = S.taetpaa;
    for (let i = 0; i < 8 && L.length; i++) {
      const t = L[Math.floor(r() * L.length)];
      if (t[3] < 5 || t[5] > 4 || t[6] < 0.35 || t[2] > c.com.z + 2) continue;
      const a = r() * 6.2832,
        h = 0.35 + r() * 0.45,
        R = t[3] * 0.15 * (1 - h) + 0.2,
        X = t[0] + Math.sin(a) * R,
        Z = t[2] + Math.cos(a) * R,
        Y = t[1] + t[3] * h,
        F = this.game.spray;
      for (let k = 0; k < 18; k++) {
        const e = r(); // det tunge er allerede længere nede, og støvet hænger i luften bag det
        F.taage.ny(
          X + (r() - 0.5) * 0.7,
          Y - e * 1.5,
          Z + (r() - 0.5) * 0.7,
          x * 0.25 + (r() - 0.5) * 0.5,
          -0.5 - e * 2.2,
          z * 0.25 + (r() - 0.5) * 0.5,
          1.6 + r() * 1.8,
          0.1 + r() * 0.12,
          0.45 + r() * 0.4,
          0.7 + r() * 0.8,
        );
      }
      for (let k = 0; k < 10; k++)
        F.korn.kast(
          X + (r() - 0.5) * 0.5,
          Y - r() * 0.8,
          Z + (r() - 0.5) * 0.5,
          0,
          -1.5 - r() * 2.5,
          0,
          F.tid,
          1 + r(),
          0.002 + r() * 0.006,
          0.5,
          0.8,
        );
      return;
    }
  }
}
