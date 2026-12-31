import { Quaternion, Vector3 } from 'three';
import { DEG, clamp, damp, lerp, smooth } from './math.js';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

/**
 * Så langt svinger armen ud fra den hængende stilling, i grader: [ud til siden, frem]. Minus er ind over kroppen og bagud.
 * foerer = armen i den side, pinden peger mod: den åbner lavt og bagud. foelger = den anden: den svinger lavt ind foran hoften.
 * bag/op = pinden ned og op: armene bagud, når han folder sig frem, og helt åbne, når han lægger sig tilbage.
 */
const SVING = { foerer: [28, -40], foelger: [-42, 36], bag: [6, -44], op: [30, 26] },
  RO = { ud: 10, frem: -5, fri: 20 }, // ro: begge hænder lavt ved lommerne, og armen over det frie ben lidt foran
  RAIL = [62, 12], // på rails er armene ude og holder balancen
  INDE = [26, -22], // i et sving hænger den inderste hånd lavt og bagved
  YDRE = [44, 16], // og den yderste er ude og lidt fremme
  SNUDE = [56, -40], // nose butter: kroppen er ude over snuden, så armene er modvægt bagved
  HALE = [54, 40], // tail butter: omvendt
  // I luften styrer armene, hvor hurtigt han drejer: [helt ude, helt inde]. Helt inde er langs siden og ikke foran maven.
  SPIN = [62, 7],
  FLIP = [48, 9];

/**
 * Armene. Hver arm er lang og løs og hænger fra skulderen, og det eneste, den kan, er at svinge i en bue.
 * Hånden bliver aldrig sendt til et punkt foran brystet, for så bukker albuen, og det ligner en T-rex.
 * Højre pind svinger dem direkte. Den arm, der går forrest, er hurtigst, og den anden kommer lidt efter. De svinger lidt for langt og falder til ro igen, som løse arme gør.
 */
export class Arme {
  constructor(c) {
    this.c = c;
    this.a = [0, 1].map(() => ({ x: 0, y: 0, dx: 0, dy: 0, ud: RO.ud * DEG, frem: 0 }));
    this.ref = V(0, -1, 0); // den vej, armene hænger, set fra brystet
    this.hvil = V(0, -1, 0); // det samme, når de er i ro
    this.pen = V(0, -1, 0); // og når de svinger som penduler
    this.dpen = V(); // så hurtigt svinger de
    this.vb = V(); // brystets fart sidst
    this.ab = V(); // og hvor hårdt der bliver trukket i skuldrene, m/s²
    this.hjem = 0; // så længe er armene spændte endnu efter en tuck, sekunder
  }

  /** Pinden trækker i armene gennem en fjeder. Kaldes én gang pr. styringsskridt. */
  tick(dt, air) {
    const c = this.c,
      r = c.r,
      rs = c.rs;
    // På sneen hænger de lodret ned efter tyngden. I svævet kan han ikke mærke den, og så er det langs kroppen.
    c.luftA = damp(c.luftA ?? 0, air ? 1 : 0, 9, dt);
    this.hjem = c.folden.form0 ? 0.25 : Math.max(0, this.hjem - dt);
    // En arm er tung og kommer lidt bagefter, når ryggen vipper. Uden det følger hænderne hver lille bevægelse i kroppen og ser nervøse ud.
    _v.copy(UP).negate().applyQuaternion(r.quat(2, _q).conjugate()).lerp(NED, c.luftA);
    if (_v.lengthSq() < 1e-4) _v.copy(NED);
    this.hvil.lerp(_v.normalize(), 1 - Math.exp(-lerp(2.5, 40, c.luftA) * dt)).normalize();
    // Kører han bare, hænger de som penduler: de bliver også trukket i, når skuldrene skifter fart, og svinger et par gange, før de falder til ro.
    // De svinger frem og tilbage på 1,26 s. Skifter han kant hvert 0,6 s, er det næsten samme takt, og så byggede de sig op og væltede ham. Derfor er de kun løse, når han ikke arbejder.
    const loes = c.liv.m, // 0, når han vrider op, kaster, roterer eller lander
      fri = loes * (1 - Math.max(c.luftA, c.railS ?? 0, smooth(0.1, 0.35, c.liv.sving)));
    _f.set(r.vel[6], r.vel[7], r.vel[8]);
    if (this.vb.lengthSq())
      this.ab.lerp(_x.copy(_f).sub(this.vb).divideScalar(dt).clampLength(0, 25), 1 - Math.exp(-10 * dt));
    this.vb.copy(_f);
    _v.copy(UP)
      .multiplyScalar(-c.tw.gravity)
      .addScaledVector(this.ab, -0.6)
      .normalize()
      .applyQuaternion(r.quat(2, _q).conjugate());
    this.dpen.addScaledVector(_v.sub(this.pen), 25 * dt).multiplyScalar(Math.exp(-2 * lerp(1, 0.3, fri) * 5 * dt));
    this.pen.addScaledVector(this.dpen, dt).normalize();
    this.dpen.addScaledVector(this.pen, -this.dpen.dot(this.pen));
    this.ref
      .copy(this.hvil)
      .lerp(this.pen, fri * 0.5)
      .normalize(); // det halve er nok. Med det hele hænger de to hænder for ens
    for (let i = 0; i < 2; i++) {
      const a = this.a[i],
        sg = i ? 1 : -1,
        w = sg * (rs.x - a.x) > 0 ? 17 : 12;
      a.dx += (w * w * (rs.x - a.x) - 2 * lerp(0.55, 0.45, loes) * w * a.dx) * dt;
      a.x += a.dx * dt;
      a.dy += (14 * 14 * (rs.y - a.y) - 2 * lerp(0.6, 0.48, loes) * 14 * a.dy) * dt;
      a.y += a.dy * dt;
    }
  }

  /** Grundstillingen uden pind, i radianer. */
  #grund(i, sg, air, o) {
    const c = this.c;
    if (air) {
      const [u, n] = c.flipping ? FLIP : SPIN;
      o.set(lerp(u, n, c.armsIn), lerp(-6, 4, c.armsIn), 0);
      // I svævet er der tid til at være løs: hver arm tegner sin egen lille, rolige cirkel
      const k = c.liv.loes * lerp(1, 0.35, Math.min(1, Math.abs(c.wspin ?? 0) / 4)),
        t = c.time * 2.3 + i * 1.9;
      o.x += 7 * k * Math.sin(t);
      o.y += 11 * k * Math.cos(t * 0.93);
    } else {
      const t = c.time * 0.55 + i * 2.1, // lidt liv, så de to arme aldrig står helt ens
        fri = (0.5 - 0.5 * sg * c.hv) * c.ro, // 1 = armen over det frie ben
        up = c.r.stance.arms,
        bu = c.butter;
      const l = c.liv.m; // er han løs, rører de sig mere
      o.set(
        RO.ud + lerp(1.6, 2.4, l) * Math.sin(t),
        RO.frem + RO.fri * fri + lerp(2.6 * Math.sin(t * 0.83 + 1), 4.5 * Math.sin(t * 1.63 + 1), l),
        0,
      );
      o.lerp(_v.set(70, 22, 0), up); // «Arme ud til siden» i menuen
      o.lerp(
        sg * c.svS > 0 ? _v.set(INDE[0], INDE[1], 0) : _v.set(YDRE[0], YDRE[1], 0),
        Math.min(1, Math.abs(c.svS) * 1.5),
      );
      if (bu.s) {
        o.lerp(bu.e > 0 ? _v.set(SNUDE[0], SNUDE[1], 0) : _v.set(HALE[0], HALE[1], 0), bu.s);
        o.y -= bu.e * bu.s * clamp(bu.dw * 6, 0, 32); // de bliver kastet den modsatte vej, når han lægger sig ud
        o.x -= sg * bu.s * clamp(bu.vs * 45, -26, 26); // og de svinger til siden, når han vakler, som på en slap line
      }
      o.lerp(_v.set(RAIL[0], RAIL[1], 0), c.railS * 0.85);
    }
    return o.multiplyScalar(DEG);
  }

  /** Albuerne er løsere end skuldrene, så underarmen kommer lidt efter og pisker med rundt, når armen svinger. En hånd på vej mod skien eller hjem fra en tuck skal være fast. */
  albue(i) {
    return this.c.reach[i] > 0 || this.c.crashed || this.hjem ? 1 : 0.35;
  }

  /** Hvor hånden skal være, set fra brystet. */
  haand(i, dt, air, o) {
    const c = this.c,
      sk = c.r.sk,
      a = this.a[i],
      sg = i ? 1 : -1,
      g = this.#grund(i, sg, air, _g),
      fart = air ? 11 : c.butter.s > 0.1 ? 10 : c.landT < 0.5 ? 5 : 7;
    a.ud = damp(a.ud, g.x, fart, dt);
    a.frem = damp(a.frem, g.y, fart, dt);
    // I luften må pinden ikke tage magten fra armene, når de er helt ude for at bremse eller helt inde for at speede op.
    const fri = air ? 0.62 * (1 - 0.7 * Math.abs(2 * c.armsIn - 1)) : 1,
      k = sg * a.x * fri,
      y = clamp(a.y, -1.15, 1.15) * (air ? 0.5 : 1),
      S = k > 0 ? SVING.foerer : SVING.foelger,
      T = y > 0 ? SVING.bag : SVING.op,
      ud = a.ud + (S[0] * Math.abs(k) + T[0] * Math.abs(y)) * DEG,
      frem = a.frem + (S[1] * Math.abs(k) + T[1] * Math.abs(y)) * DEG,
      v = Math.hypot(ud, frem),
      n = this.ref,
      s = v > 1e-4 ? Math.sin(Math.min(v, 1.75)) / v : 1;
    // to retninger på tværs af den hængende arm: ud til siden og frem
    _x.set(sg, 0, 0)
      .addScaledVector(n, -sg * n.x)
      .normalize();
    _f.set(0, 0, -1).addScaledVector(n, n.z).addScaledVector(_x, _x.z).normalize();
    // Lang, men ikke stiv: 24-36° bøjet i albuen. Armen, der går ind over kroppen, bukker mest.
    const l = (sk.upper + sk.grip) * lerp(0.981, 0.956, smooth(0, 1, Math.max(-k, 0)));
    return o
      .copy(n)
      .multiplyScalar(Math.cos(Math.min(v, 1.75)))
      .addScaledVector(_x, s * ud)
      .addScaledVector(_f, s * frem)
      .multiplyScalar(l)
      .add(sk.off.shoulder[i]);
  }
}
const UP = V(0, 1, 0),
  NED = V(0, -1, 0),
  _x = V(),
  _f = V(),
  _g = V(),
  _v = V(),
  _q = new Quaternion();
