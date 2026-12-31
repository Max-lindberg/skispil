import { Vector3 } from 'three';
import { DEG, clamp, damp, lerp, smooth, wrapPi } from './math.js';

const Q = globalThis.process?.env ?? {},
  N = {
    vink: +(Q.KANT ?? 13) * DEG, // så meget lægger anklerne skiene på kant ved fuld pind, før kroppen er kommet med
    rul: +(Q.KRUL ?? -2), // anklen beder om det dobbelte, for den er en fjeder, og sneen vil lægge skien fladt igen
    hast: +(Q.KHAST ?? 30), // så hurtigt, 1/s
    mod: +(Q.KMOD ?? 0.05), // en flad ski vil blive liggende: så langt fra midten bærer dens kant, m
    slip: +(Q.KSLIP ?? 0.5), // så meget af hældningen beholder han, mens han rejser sig ud af svinget
    op: +(Q.KOP ?? 17), // så lidt skal han hælde, før skiene drejes på tværs, grader
    hold: +(Q.KHOLD ?? 10), // så meget bliver han ved med at hælde ind i svinget, grader
    frem: +(Q.KFREM ?? 0.31), // så lang tid er et menneske om at vælte, s
    flad: +(Q.KFLAD ?? 0), // så meget flades skiene ud, mens de drejes på tværs
    bid: +(Q.KBID ?? 12), // så hurtigt lægges kanten på imod farten, 1/s
    mere: +(Q.KMERE ?? 0.2), // og den må holde så meget mere, end han hælder
    dr0: +(Q.KDR0 ?? 6), // så hurtigt drejes de på tværs, når han står i lod, rad/s
    dr1: +(Q.KDR1 ?? 3), // og når han ligger i et sving
  };

/**
 * Skienes kanter: hvor hurtigt de svarer på pinden, og hvilken vej de drejer, når der bremses.
 * Et sving begynder i anklerne og knæene. De lægger skiene på kant på en tiendedel sekund, og kroppen følger efter.
 */
export class Kanter {
  constructor(c) {
    this.c = c;
    this.k = 0; // det, anklerne beder om lige nu, rad. + = højre
    this.t = 0; // så længe er der bremset, s
    this.l = new Vector3(); // fra fødderne til tyngdepunktet på langs af sneen, i forhold til højden
    this.vej = 1; // den vej, skiene drejes på tværs. + = højre
    this.igang = this.klar = false; // bremses der, og er han kommet op over skiene, så de kan drejes?
  }
  /**
   * Kaldes først i hvert tick og svarer med det input, kroppen skal følge. Midt i et sving kan man ikke smide skiene på tværs: slipper kanten, falder han indad.
   * Så han gør svinget færdigt. Han rejser sig roligt, til han kun hælder lidt, og drejer så skiene videre den samme vej.
   * Slap han svinget på én gang, ville han blive slynget over på den anden side.
   */
  tick(dt, input) {
    const c = this.c,
      brems = input.brake > 0.2;
    if (!brems) this.klar = this.igang = false;
    else if (!this.klar) {
      const h = this.haeld,
        x = this.maal;
      if (!this.igang) {
        this.igang = true;
        this.vent = 0;
        this.vej = this.#vaelg(input.lean);
      } else if (x * this.vej < -14 * DEG) this.vej = -this.vej; // han er på vej over i det næste sving
      this.vent += dt;
      const ind = h * this.vej,
        xi = x * this.vej;
      this.klar =
        c.r.gear === 'board' ||
        c.airT > 0.35 || // i et kantskift letter han et øjeblik. Det er ikke et hop
        c.onRail ||
        c.speed < 3 ||
        this.vent > 1.3 ||
        (c.grounded && Math.abs(ind) < N.op * DEG && xi > -3 * DEG && xi < 22 * DEG) ||
        (c.grounded && Math.abs(h) < 6 * DEG && Math.abs(x) < 6 * DEG);
      if (!this.klar)
        input = {
          ...input,
          lean: clamp((this.vej * (N.hold * DEG + N.slip * Math.max(0, ind - N.hold * DEG))) / (47 * DEG), -1, 1),
          brake: 0,
        };
    }
    this.#staa(brems && this.klar);
    this.#kant(dt, clamp(input.lean, -1, 1), input.brake);
    return input;
  }
  /**
   * En kraft fra sneen vælter ham ikke, når den går op gennem kroppen. Så i en opbremsning lægger han kun så meget kant på, som han hælder til at stå imod,
   * og bider mere, efterhånden som han læner sig tilbage i den. Hælder han den forkerte vej, glider skien, i stedet for at hugge fast og kaste ham over.
   */
  #staa(paa) {
    const { r, n, speed } = this.c;
    if (!paa || r.gear === 'board' || this.c.onRail || this.c.crashed) return void (r.staa = null);
    const l = (r.staa = this.l),
      h = Math.max(0.4, _a.copy(r.com).sub(r.feet).dot(n));
    l.copy(_a)
      .addScaledVector(n, -h)
      .addScaledVector(
        _a
          .copy(r.vcom)
          .sub(r.vfeet)
          .addScaledVector(n, r.vfeet.dot(n) - r.vcom.dot(n)),
        N.frem,
      )
      .divideScalar(h);
    l.m = N.mere + 0.7 * smooth(3, 1, speed); // står han næsten stille, holder kanten altid
  }
  #kant(dt, lean, brake) {
    const c = this.c,
      fri =
        c.r.gear !== 'board' &&
        c.grounded &&
        !c.onRail &&
        !c.throwing &&
        !c.crashed &&
        brake <= 0.2 &&
        c.lip?.k.kind !== 'kicker';
    // Hænger kroppen stadig i det forrige sving, venter anklerne på den
    this.k = damp(
      this.k,
      fri
        ? lean *
            N.vink *
            (1 - c.butter.s) *
            smooth(2, 5, c.speed) *
            smooth(-12 * DEG, -3 * DEG, this.krop * Math.sign(lean)) *
            smooth(0.3, 0.6, c.landT)
        : 0,
      N.hast,
      dt,
    );
    this.t = brake > 0.2 ? this.t + dt : 0;
  }
  /** Den hældning, skiene følger, når de er med kroppen. */
  get krop() {
    return lerp(this.c.phi ?? 0, this.c.phiB ?? 0, 0.6) * 1.12;
  }
  /** Kroppens hældning over begge fødder, rad. phiB måles fra den ski, der bærer, og i et kantskift er det den gamle yderski: den viser op til 17 grader den forkerte vej. */
  get haeld() {
    const { r, right, n } = this.c;
    _a.copy(r.com).sub(r.feet);
    return Math.atan2(_a.dot(right), Math.max(0.2, _a.dot(n)));
  }
  /** Så hurtigt vælter kroppen til siden over fødderne, m/s (ca. rad/s). */
  get fart() {
    const { r, right } = this.c;
    return r.vcom.dot(right) - r.vfeet.dot(right);
  }
  /** Dér skal fødderne hen, for at han står stille over dem: hældningen plus farten gange den tid, et menneske er om at vælte (roden af benets længde over g). */
  get maal() {
    return this.haeld + this.fart * N.frem;
  }
  /** Og set fra den vej, der bremses: + = han falder ind mod svinget. */
  get ind() {
    return this.maal * this.vej;
  }
  /** Så meget mere er skiene på kant, end kroppen hælder. */
  get ekstra() {
    const { k, krop: p } = this;
    return k * p > 0 ? Math.sign(k) * Math.max(0, Math.abs(k) - Math.abs(p)) : k;
  }
  /** Drejningen i anklen (om skiens længde), så støvlen er med på det. */
  get rul() {
    return N.rul * this.ekstra;
  }
  /**
   * Skiens kantvinkel ud fra kroppens. I en opbremsning er det kanten, der skubber fødderne ind under ham: falder han ind mod svinget, skal den bide,
   * og er han på vej ud over det, skal skien ligge fladt, til den er på tværs. Ellers hugger den fast og kaster ham over.
   */
  vinkel(ph) {
    if (this.t > 0)
      return ph * (1 - N.flad * smooth(10, -2, this.ind / DEG) * smooth(1.1, 0.7, Math.abs(this.c.beta ?? 0)));
    return ph + this.ekstra;
  }

  /** Så hurtigt må skiene drejes på tværs, rad/s. Ligger han ned i svinget, bærer kanten ham, og slipper den på én gang, falder han indad. Derfor strammes svinget først, og det rejser ham op. */
  get drej() {
    if (this.c.r.gear === 'board') return 6;
    return lerp(N.dr0, N.dr1, smooth(8, 24, this.ind / DEG));
  }

  /**
   * Hvilken vej drejer skiene i en opbremsning? Den vej, han ligger i svinget eller er ved at falde. Den anden vej skubber sneen fødderne væk under ham, så han kastes over.
   * Kører han rank, vælger pinden, og ellers drejer han op mod bakken.
   */
  #vaelg(lean) {
    const { n, travel: t, brakeSide: gl } = this.c,
      x = this.maal;
    if (Math.abs(x) > 5 * DEG) return Math.sign(x);
    if (Math.abs(lean) > 0.2) return Math.sign(lean);
    const sk = wrapPi(Math.atan2(t.x, -t.z) - Math.atan2(n.x, -n.z)); // så skråt kører han på faldlinjen, + = mod højre
    return n.y < 0.998 && Math.abs(sk) > 8 * DEG && Math.abs(sk) < 2.4 ? Math.sign(sk) : gl;
  }
  /** Så hurtigt kommer kanten på, når skiene er på tværs, 1/s. En flad ski på tværs hugger fast med den forreste kant. */
  get bid() {
    return N.bid;
  }
  /** Siden i den opbremsning, der er i gang. På et bræt vælger pinden hele tiden. */
  side(lean, gl) {
    if (this.c.r.gear === 'board') return Math.abs(lean) > 0.2 ? Math.sign(lean) : gl;
    return this.vej;
  }
}
const _a = new Vector3();
/** Så stor en gnidning må et punkt under skien give, når han hælder l: sneen skubber på tværs af skien (b), imod den vej den skrider (vs). */
export const staaImod = (l, bx, by, bz, vs) => Math.max(0.06, l.m - Math.sign(vs) * (l.x * bx + l.y * by + l.z * bz));
