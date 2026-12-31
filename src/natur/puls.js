/**
 * Rytterens puls og åndedræt, regnet ud fra det samme, som lyden og snerøgen får at vide (fx i spray.js). Ingen grafik og ingen lyd, så begge kan bruge den:
 * lyden ånder, og i kulden kan ånden ses. Hver bruger har sin egen, for et replay har sin egen tid.
 *
 *   anstr   0-1   hvor hårdt han arbejder. Stiger på få sekunder og falder på et halvt minut
 *   slag    pr. minut
 *   ud, ind 0-1   luft på vej ud og ind lige nu
 *   stoed   0-1   et kort stød luft: når han lander, eller når han slår sig
 */
const FART = 2,
  JORD = 3,
  LOAD = 6,
  LUFT = 7,
  SKI = 10,
  FASE = 1,
  STYRT = 5,
  clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export class Puls {
  constructor() {
    this.anstr = 0.25;
    this.slag = 92;
    this.fase = 0; // 0-0,42 ind, 0,42-1 ud
    this.ud = this.ind = this.stoed = 0;
    this.holdt = 0; // sekunder uden at trække vejret
    this.foer = null;
  }
  trin(dt, F) {
    if (!(dt > 0)) return this;
    dt = Math.min(dt, 0.1);
    const luft = !F[JORD],
      p = this.foer,
      skrid = Math.max(F[SKI] > 20 ? F[SKI + 1] : 0, F[SKI + 6] > 20 ? F[SKI + 7] : 0),
      // benenes arbejde: tryk ud over hans egen vægt, skrid på kanterne og lidt af farten
      arbejde = clamp(
        Math.max(0, F[LOAD] - 1.05) * 0.55 + skrid * 0.09 + F[FART] * 0.012 + (F[FASE] === STYRT ? 0.5 : 0),
        0,
        1,
      );
    this.anstr += (arbejde - this.anstr) * (1 - Math.exp(-dt * (arbejde > this.anstr ? 0.35 : 0.05)));
    this.slag = 72 + 104 * this.anstr;
    // Han holder vejret i luften og puster ud, når han lander
    const holder = luft && F[LUFT] > 0.25 && F[LUFT] < 4;
    if (p) {
      if (F[JORD] && !p.jord && p.luft > 0.35) ((this.stoed = clamp(0.35 + p.luft * 0.3, 0, 1)), (this.fase = 0.42));
      if (F[FASE] === STYRT && p.fase !== STYRT) ((this.stoed = 1), (this.fase = 0.42));
    }
    this.foer = { jord: F[JORD], luft: F[LUFT], fase: F[FASE] };
    this.stoed *= Math.exp(-dt * 3.2);
    if (holder) {
      this.holdt += dt;
      this.ud *= Math.exp(-dt * 14);
      this.ind *= Math.exp(-dt * 14);
      return this;
    }
    this.holdt = 0;
    const takt = (13 + 27 * this.anstr) / 60; // åndedrag i sekundet
    this.fase = (this.fase + dt * takt) % 1;
    const f = this.fase,
      styrke = 0.45 + 0.55 * this.anstr;
    this.ind = f < 0.42 ? Math.sin((f / 0.42) * Math.PI) ** 1.4 * styrke : 0;
    // ud: hurtigt i gang og langsomt ud i ingenting
    this.ud = f >= 0.42 ? Math.min(1, ((f - 0.42) / 0.09) ** 1.2) * Math.exp(-(f - 0.42) * 5.2) * styrke * 1.25 : 0;
    this.ud = Math.max(this.ud, this.stoed);
    return this;
  }
}
