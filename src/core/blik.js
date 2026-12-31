import { Matrix4, Quaternion, Vector3 } from 'three';
import { AX, AY, AZ, clamp, damp, smooth, wrapPi } from './math.js';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z),
  NAER = 15, // så langt fremme hviler blikket, m
  FJERN = 25,
  NAKKE = 1.33, // så langt drejes hovedet fra brystet, rad. Øjnene klarer resten
  BOEJ = 1.12; // og så langt bøjes det

/**
 * Blikket: hvor ser han hen?
 *
 * På sneen, og fra 0,3 s før han lander, hviler øjnene på det næste, der kommer, 15-25 m fremme den vej, han kører: en kant, et rail eller bare sneen dér. Kører han switch, er det over skulderen.
 *
 * Hoved og ryg får kun et mål. Det er musklerne, der drejer dem, som i resten af kroppen. Målet regnes i verden og ikke ud fra den bøjede ryg: ellers ser han ned i sneen, så snart brystet er foroverbøjet,
 * og drejer han hovedet, vælter det til siden. I resten af svævet og på rails bestemmer controller.js (#head).
 */
export class Blik {
  constructor(c) {
    this.c = c;
    this.side = 1; // over hvilken skulder. 1 = venstre
    this.w = 0; // hvor meget blikket bestemmer over hovedet
    this.y = this.yv = 0; // hovedets drejning fra brystet, rad, og dens fart
    this.r = this.rv = 0; // ryggens
    this.p = 0; // hvor højt han ser, rad
    this.fy = this.fp = 0; // det sted, han kører hen imod: retning og højde
    this.nakke = 1; // så meget spænder nakken
    this.n = 0;
    this.hoved = new Quaternion();
  }

  /** Lægger blikket oven i stillingen. Kaldes lige før den regnes ud, og tilbage() lige efter. */
  krop(P, dt, air) {
    const c = this.c,
      r = c.r,
      f = c.pred,
      lander = air && !!f && !f.none && !f.rail && f.t < 0.3,
      b = r.quat(2, _b),
      h = _x.copy(AX).applyQuaternion(b), // brystets højre side er vandret, uanset hvor langt han er bøjet frem
      paa = !c.crashed && !c.onRail && !c.railNear && (!air || lander) && Math.hypot(h.x, h.z) > 0.35;
    this.hoved.copy(P.head);
    this.w = damp(this.w, paa ? 1 : 0, paa ? 18 : 10, dt);
    // i nedslaget vejer hovedet det femdobbelte, og en slap nakke ville lade det falde ned på brystet
    this.nakke = damp(this.nakke, lander || (c.landT < 0.6 && c.landAir > 0.3) ? 3 : 1, 14, dt);
    if (this.n++ % 12 === 0) this.#frem();
    const yb = Math.atan2(-h.z, h.x),
      rel = wrapPi(this.fy - yb);
    if (Math.abs(rel) < 2.6) this.side = Math.sign(rel) || 1; // lige bagved: han bliver ved den skulder, han begyndte med
    // Efter en landing, der sad, ser han lidt til siden, som om det var ingenting
    const bang = air ? 0 : 0.3 * smooth(0.9, 1.2, c.landT) * (c.bang ?? 0) * c.hv,
      om = Math.abs(rel) > 1.5 ? 0.25 * (c.swL ?? 0) * c.ro * this.side : 0, // skuldrene går med, når hovedet ikke kan nå
      maal = clamp(this.side * Math.abs(rel) + bang, -NAKKE, NAKKE);
    this.yv += (225 * (maal - this.y) - 30 * this.yv) * dt;
    this.y += this.yv * dt;
    this.rv += (100 * (om * this.w - this.r) - 20 * this.rv) * dt;
    this.r += this.rv * dt;
    this.p = damp(this.p, this.fp, 10, dt);
    if (Math.abs(this.r) > 1e-3) P.spine.multiply(_q.setFromAxisAngle(AY, this.r));
    if (this.w < 0.01) return;
    // hovedet i vater, men i et sving læner det sig lidt med kroppen
    const a = yb + this.y,
      z = _z.set(Math.sin(a) * Math.cos(this.p), -Math.sin(this.p), Math.cos(a) * Math.cos(this.p));
    _x.copy(AY).multiplyScalar(0.65).addScaledVector(c.aDes, 0.35).cross(z).normalize();
    _q.setFromRotationMatrix(_m.makeBasis(_x, _y.crossVectors(z, _x), z)).premultiply(b.conjugate());
    _q.multiply(_t.setFromAxisAngle(AZ, 0.09 * c.hv * c.ro));
    // så langt kan nakken. Er brystet nede ved knæene, tager øjnene det sidste
    _y.copy(AY).applyQuaternion(_q);
    const boej = Math.acos(clamp(_y.y, -1, 1));
    if (boej > BOEJ) _q.premultiply(_t.setFromAxisAngle(_y.cross(AY).normalize(), boej - BOEJ));
    P.head.slerp(_q, this.w);
  }
  /** Controlleren bygger videre på sit eget mål i næste skridt. */
  tilbage(P) {
    P.head.copy(this.hoved);
  }

  /** Det næste, han kommer til: kanten af et hop eller et rail, eller sneen 15-25 m fremme. Ligger der noget højere imellem, er det dét, han kan se. */
  #frem() {
    const { r, terrain: T, travel: t, speed } = this.c,
      [x, y, z] = [r.pos[9], r.pos[10], r.pos[11]],
      l = Math.hypot(t.x, t.z) || 1,
      fx = t.x / l,
      fz = t.z / l,
      d = clamp(speed * 1.4, NAER, FJERN);
    let op = -1,
      til = 0;
    for (const q of [0.4, 0.7, 1]) op = Math.max(op, Math.atan2(T.height(x + fx * d * q, z + fz * d * q) - y, d * q));
    for (const k of this.#kanter()) {
      const a = (k.lip.x - x) * fx + (k.lip.z - z) * fz,
        s = (k.lip.z - z) * fx - (k.lip.x - x) * fz;
      if (a < 4 || a > FJERN || Math.abs(s) > k.halfW + 1) continue;
      op = Math.max(op, Math.atan2(k.lip.y - y, a));
      if (k.halfW < 1.5) til = -Math.atan2(s, Math.max(a, 8)); // et rail er smalt, så det ser han på og ikke kun hen imod
    }
    this.fy = Math.atan2(-fx, -fz) + til;
    this.fp = clamp(op, -0.6, 0.5);
  }
  #kanter() {
    const T = this.c.terrain;
    return (this.K ??= [...T.kickers, ...(T.knaek ?? []), ...T.rails.map((q) => q.rampK).filter(Boolean)]);
  }
}
const _b = new Quaternion(),
  _q = new Quaternion(),
  _t = new Quaternion(),
  _m = new Matrix4(),
  _x = V(),
  _y = V(),
  _z = V();
