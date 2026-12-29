import { foldAf, lodret, pind } from './input.js';

/**
 * En tommelfinger på glasset som en pind på controlleren. Ren regning uden DOM, så prøverne kan køre den i Node.
 * Glas er ikke en pind, man kan mærke, og tre ting er derfor lavet om:
 * - Midten er dér, hvor fingeren lander, og den følger med, når fingeren når ud over kanten. Så virker et skift til den anden side med det samme.
 * - Et svirp slutter med, at fingeren forlader glasset. Pinden bliver stående, til kastet er færdigt, for ellers mister det halvdelen af kraften.
 * - En tommelfinger kører i en bue og aldrig helt vandret. Tæt på vandret og lodret rettes den op, så et spin ikke bliver til en cork ved et uheld.
 */
const HUSK = 0.04, // sekunder. Så langt tilbage måles fingerens fart
  SVIRP = 5, // radier i sekundet. Hurtigere end det er et svirp og ikke bare en finger, der løftes
  NYLIG = 0.2, // mange standser fingeren et øjeblik, før de løfter den. Så længe efter tæller det stadig som et svirp
  EFTER = 0.012, // et svirp er stadig på vej ud, når fingeren slipper: så mange sekunder af farten lægges til
  HOLD = 0.35, // så længe bliver pinden stående efter et svirp på flad sne
  LAENGST = 1.2, // og aldrig længere end det, heller ikke på vej op ad et hop
  UD = 0.08; // så hurtigt går den tilbage til midten

/** Retter op tæt på vandret og lodret: `g` grader skævt tæller som lige, og 45 grader er stadig 45. */
export function ret(x, y, g = 17) {
  const l = Math.hypot(x, y);
  if (l < 1e-6) return [0, 0];
  const K = Math.PI / 4,
    G = (g * Math.PI) / 180,
    a = Math.atan2(y, x),
    q = Math.round(a / (2 * K)) * 2 * K,
    d = a - q,
    e = q + (Math.sign(d) * Math.max(0, Math.abs(d) - G) * K) / (K - G);
  return [Math.cos(e) * l, Math.sin(e) * l];
}

export class Tommel {
  /** r = afstanden fra midten til fuldt udslag i skærmens punkter. svirp = bliver pinden stående efter et svirp? */
  constructor({ r = 54, svirp = false } = {}) {
    Object.assign(this, { r, svirp, paa: false, x: 0, y: 0, mx: 0, my: 0, hold: 0, siden: 9, spor: [], hurtig: -9 });
  }
  /** Fingeren lander. t er i sekunder. */
  ned(x, y, t) {
    Object.assign(this, { paa: true, x: 0, y: 0, mx: x, my: y, hold: 0, siden: 9, spor: [[t, x, y]], hurtig: -9 });
  }
  flyt(x, y, t) {
    if (!this.paa) return;
    this.#saet(x, y);
    this.spor.push([t, x, y]);
    while (this.spor.length > 2 && t - this.spor[0][0] > HUSK) this.spor.shift();
    this.#fart(t);
  }
  /** Fingerens fart lige nu. Husker også, hvornår den sidst var i et svirp. */
  #fart(t) {
    const S = this.spor.filter((q) => t - q[0] <= HUSK),
      b = S.at(-1);
    let a = S[0];
    // Hakker telefonen, kommer et helt svirp som én flytning. Indtil da lå fingeren stille, ellers var der kommet flere
    if (S.length === 1 && this.spor.length > 1) a = [b[0] - HUSK, ...this.spor.at(-2).slice(1)];
    const dt = a ? b[0] - a[0] : 0,
      v = dt > 0.004 ? [(b[1] - a[1]) / dt, (b[2] - a[2]) / dt] : [0, 0];
    if (Math.hypot(...v) >= SVIRP * this.r) this.hurtig = t;
    return v;
  }
  #saet(x, y) {
    let dx = x - this.mx,
      dy = y - this.my;
    const l = Math.hypot(dx, dy);
    if (l > this.r) {
      const k = (l - this.r) / l;
      this.mx += dx * k;
      this.my += dy * k;
      dx -= dx * k;
      dy -= dy * k;
    }
    this.x = dx / this.r;
    this.y = dy / this.r;
  }
  /** Fingeren slipper. Svarer ja, hvis det var et svirp. */
  op(t) {
    if (!this.paa) return false;
    this.paa = false;
    const [vx, vy] = this.#fart(t),
      b = this.spor.at(-1);
    if (!this.svirp || t - this.hurtig > NYLIG) {
      this.slip();
      return false;
    }
    this.#saet(b[1] + vx * EFTER, b[2] + vy * EFTER);
    this.hold = HOLD;
    this.siden = 0;
    return true;
  }
  /** Straks tilbage til midten, fx når menuen åbner. */
  slip() {
    Object.assign(this, { paa: false, x: 0, y: 0, hold: 0, siden: 9 });
  }
  /** Hvert billede. vent = pinden skal blive stående lidt endnu, se `paaVej`. */
  tick(dt, vent = false) {
    if (this.paa || this.siden >= 9) return;
    this.siden += dt;
    this.hold -= dt;
    if (this.hold > 0 || (vent && this.siden < LAENGST)) return;
    const k = Math.exp(-dt / (UD / 3));
    this.x *= k;
    this.y *= k;
    if (Math.hypot(this.x, this.y) < 0.02) this.slip();
  }
}

/** Er han på vej op mod kanten af et hop eller lige kommet ud over den? Slippes pinden før, tæller det som et kast den anden vej. */
export const paaVej = (c) => (c.grounded ? !!c.lip && c.lip.t < LAENGST : c.airT < 0.15);

/** To tomler og fire knapper til de samme felter som fra controlleren. vendt = overkroppens op og ned er byttet om i menuen. */
export function felter(v, h, knap, vendt = false) {
  const [ax, ay] = ret(v.x, v.y),
    [bx, by] = ret(h.x, h.y),
    [lx, ly] = pind(ax, ay, 1.3),
    [rx, ry] = pind(bx, by);
  return {
    lean: lx,
    fore: -ly,
    tx: rx,
    ty: ry * (vendt ? 1 : -1),
    fold: foldAf(lodret(-ay), lodret(-by)),
    crouch: knap.pop,
    handL: knap.handL,
    handR: knap.handR,
    brake: knap.brake,
  };
}
