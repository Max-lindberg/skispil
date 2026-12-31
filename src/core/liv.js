import { DEG, clamp, damp, lerp, smooth } from './math.js';

const _s = {};
/** Kommer der en rampe inden for T sekunder, den vej han kører? */
export function rampeForan(c, T) {
  const { r, terrain } = c;
  for (let t = 0; t < T; t += 0.1)
    if (terrain.sample(r.feet.x + r.vcom.x * t, r.feet.z + r.vcom.z * t, _s).ramp) return true;
  return false;
}

/** En fjeder med for lidt dæmpning: den kommer bagefter, svinger en enkelt gang for langt og falder så til ro. w = hvor hurtig (rad/s), z = dæmpningen. */
class Fjeder {
  constructor(w, z) {
    this.w = w;
    this.z = z;
    this.x = 0;
    this.v = 0;
  }
  til(maal, dt) {
    this.v += (this.w * this.w * (maal - this.x) - 2 * this.z * this.w * this.v) * dt;
    return (this.x += this.v * dt);
  }
}

/** Så meget giver kroppen efter, og så meget rører den sig af sig selv. Vinkler i grader. */
const NIK = 9, // ryggen synker så meget sammen pr. g for meget, og retter sig op, når han bliver let
  KNAE = 0.1, // og knæene så meget (andel af fuldt sammenkrøbet)
  RUL = 26, // skuldrene bliver hængende, når skiene trækker til siden, pr. g
  VRID = 5.5, // og når de drejer, pr. rad/s
  SVAJ = { rul: 3.4, vrid: 5, nik: 2.2, knae: 0.035 }, // det rolige svaj, når han bare kører
  FART = 0.08, // så meget lavere står han, når det går stærkt
  SAMLER = 1; // så mange sekunder før en rampe samler han sig

/**
 * Det løse i kroppen. En løs krop gør to ting, som en stiv ikke gør: den er aldrig helt stille, og overkroppen kommer lidt bagefter, når sneen skubber til benene.
 * Her regnes begge dele ud som små ekstra vinkler til den stilling, controller.js vil have. Selve bevægelsen laver leddene. Når han arbejder (kaster, sætter af, griber skien), er han fast.
 */
export class Liv {
  constructor(c) {
    this.c = c;
    this.nik = 0; // ryggen forover, rad
    this.rul = 0; // skuldrene til siden, rad
    this.vrid = 0; // skuldrene rundt, rad
    this.knae = 0; // ekstra bøjede ben, 0-1
    this.m = 0; // har han fri fra arbejde? 0-1
    this.loes = 0; // så løs er han lige nu, 0-1
    this.fn = new Fjeder(8.5, 0.34);
    this.fr = new Fjeder(7, 0.36);
    this.fv = new Fjeder(6.5, 0.36);
    this.fk = new Fjeder(9.5, 0.5);
    this.sving = 0; // så meget har han hældet for nylig, rad
    this.hop = false; // kommer der et hop om lidt?
    this.ur = 0;
    this.side = 0; // sideskubbet og drejningen, udjævnet: kroppen vænner sig til et sving
    this.drej = 0;
  }

  tick(dt) {
    // Op mod et hop samler han sig. Var han løs, helt til han vred op, kom det an på, hvor i svajet han var, og det samme kast blev godt den ene gang og et styrt den næste.
    if ((this.ur -= dt) <= 0) {
      this.ur = 0.1;
      this.hop = this.c.grounded && rampeForan(this.c, SAMLER);
    }
    const c = this.c,
      t = c.time,
      air = c.fly,
      travl =
        c.crashed ||
        c.throwing ||
        c.popT > 0 ||
        c.popQ > 0 ||
        c.throwT < 0.4 ||
        c.reach[0] > 0 ||
        c.reach[1] > 0 ||
        c.onRail ||
        Math.hypot(c.wind.x, c.wind.y) > 0.2 ||
        (c.landT < 2.5 && c.landAir > 0.3) ||
        this.hop,
      // Efter en landing skal han stå roligt, så dér venter den i to et halvt sekund.
      // Vrider han op, kaster, roterer eller lander han, skal kroppen være fast. Gav den efter dér, blev kastet upræcist: en cork med fuld kraft styrtede 5 af 9 gange mod 2.
      fri = travl ? 0 : air ? 1 - smooth(0.8, 1.8, c.r.wb.length()) : 1 - smooth(0.25, 0.7, c.loadF - 1); // han giver efter på små buler og spænder op, når sneen trykker hårdt, som i overgangen op ad et hop. Ellers svinger hånden frem, og staven sætter sig på den forkerte side af låret
    this.m = damp(this.m, fri, fri < this.m ? 12 : 1.8, dt);
    // I et hårdt sving arbejder hele kroppen. Hang overkroppen bagefter dér, ville den trække ham ud af svinget, og så vælter han.
    // Skifter han hurtigt kant, står han lodret et øjeblik midt imellem. Dér må han ikke slappe af, så det går først over, når han har kørt lige ud lidt.
    this.sving = Math.max(Math.abs(c.phi), Math.abs(c.phiB ?? 0), this.sving - 0.4 * dt);
    const m = this.m * (c.r.stance.loes ?? 1) * (1 - smooth(0.1, 0.35, this.sving)),
      paa = c.grounded ? 1 : 0,
      last = paa * clamp(c.loadF - 1, -0.8, 1.6),
      side = paa * clamp(c.dc.dot(c.right) / Math.max(0.3, c.dc.dot(c.n)), -0.8, 0.8),
      drej = paa * clamp(c.r.wb.dot(c.n), -4, 4);
    this.loes = m;
    this.side = damp(this.side, side, 2.5, dt);
    this.drej = damp(this.drej, drej, 2.5, dt);
    // Det rolige svaj. To takter oven i hinanden, så det aldrig gentager sig, som man kan se. Vrider han op, står han i en butter eller er i luften, er der mindre af det.
    const s =
        m *
        lerp(1, 0.5, Math.max(smooth(0.1, 0.5, Math.hypot(c.rs.x, c.rs.y)), c.butter.s, air ? 1 : 0)) *
        smooth(0.5, 3, c.speed),
      to = (a, fa, b, fb) => Math.sin(t * a + fa) + 0.5 * Math.sin(t * b + fb);
    const f = this.m * DEG; // går han i gang med at arbejde, er svajet væk med det samme
    this.nik = (this.fn.til(m * NIK * last, dt) + s * SVAJ.nik * to(1.4, 0, 2.3, 1)) * f;
    this.rul = (this.fr.til(m * RUL * (this.side - side), dt) + s * SVAJ.rul * to(0.83, 0.4, 1.9, 2)) * f;
    this.vrid = (this.fv.til(m * VRID * (this.drej - drej), dt) + s * SVAJ.vrid * to(0.61, 2, 1.47, 0)) * f;
    this.knae =
      this.m * this.fk.til(m * KNAE * Math.max(0, last), dt) +
      (air ? 0 : s * SVAJ.knae * (1 + Math.sin(t * 0.97))) +
      m * paa * FART * smooth(7, 15, c.speed);
  }
}
