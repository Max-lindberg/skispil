import { clamp } from './math.js';

/** Omrids: halv bredde ved z (snude = -z). */
export function outline(sh, z) {
  const L = sh.length,
    zt = 0.42 * L,
    a = Math.abs(z),
    end = z < 0 ? sh.tip : sh.tail,
    t = Math.min(1, a / zt),
    w = (sh.waist + (end - sh.waist) * t * t) / 2;
  if (a <= zt * 0.985) return w;
  const q = clamp((a - zt * 0.985) / (L / 2 - zt * 0.985), 0, 1),
    p = sh.pin ?? 2.1;
  return w * Math.max(0, 1 - q ** p) ** 0.5;
}

/** Samme opbøjning i den synlige kant og det punkt, hånden hæfter på. */
export function rise(L, board, z) {
  const start = 0.42 * L * (board ? 0.94 : 0.93),
    q = clamp((Math.abs(z) - start) / (L / 2 - start), 0, 1);
  return q * q * (board ? 0.075 : z < 0 ? 0.085 : 0.06);
}

// Der skal være plads til handsken på den runde ende, også i ældre gemte greb.
export const grabZ = (L, along) => -clamp(along, -0.97, 0.97) * L * 0.5;
