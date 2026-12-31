import { Quaternion, Vector3 } from 'three';
import { AX, DEG, clamp, damp, lerp, smooth } from './math.js';

const Q = globalThis.process?.env ?? {},
  V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const N = {
  // ---- sneen
  lag: +(Q.LAG ?? 0.1), // så meget presset sne knuses højst under skiene, m
  lagT: +(Q.LAGT ?? 0.02), // og pr. m/s ind mod sneen: et lille hop knuser kun lidt
  foed: +(Q.FOED ?? 26), // ski, støvler og skinneben: dem skal sneen standse, kg
  knus: +(Q.KNUS ?? 1), // sneens styrke i forhold til det, der skal til
  // ---- benene
  bund: +(Q.BUND ?? 0.46), // lavere kan tyngdepunktet ikke komme over støvlerne, m
  vej0: +(Q.VEJ0 ?? 0.05), // så langt folder han sig i en let landing, m
  vej1: +(Q.VEJ1 ?? 0.065), // og pr. m/s
  max: +(Q.MAX ?? 6.2), // mere kan benene ikke holde, gange kropsvægten
  knaek: +(Q.KNAEK ?? 5.5), // er farten større end det i bunden, knækker benene sammen, m/s
  forud: +(Q.FORUD ?? 0.03), // benene giver efter så lang tid i forvejen, s
  let: +(Q.LET ?? 0.3), // så meget af kraften holder benene, mens sneen standser fødderne
  fv: +(Q.FV ?? 2), // fødderne er standset under den fart, m/s
  K: +(Q.LK ?? 0.3), // fjederen i benene. Den må ikke sende ham op igen
  D: +(Q.LD ?? 4.2), // dæmpningen. Så hård, at det er loftet over kraften, der bestemmer
  op: +(Q.OP ?? 3), // så hurtigt må han højst rejse sig, crouch pr. sekund. Under pres venter han
  t0: +(Q.TID0 ?? 0.45), // så længe er han om at rejse sig efter et lille hop, s
  t1: +(Q.TID1 ?? 0.8), // og efter et stort
  br0: +(Q.BR0 ?? 0.8), // i en opbremsning holder han højden, til skiene er drejet så langt, rad
  br1: +(Q.BR1 ?? 5), // og synker så ned i benene, 1/s
  // ---- kroppen
  pel: +(Q.PEL ?? 22), // så meget mere lægges hoften frem, grader
  ryg: +(Q.RYG ?? 8), // og ryggen
  ank: +(Q.ANK ?? 0.3), // så meget må anklerne rette skiene, rad
  naa: +(Q.NAA ?? 0.88), // benene rækker ned mod sneen, andel af deres længde
};

/**
 * Landingen: vægt er den tid, det tager at standse.
 * Før han rammer, er vejen ned lagt fast. Benene rækker mod sneen, den øverste sne knuses under skiene og giver intet tilbage, og så holder knæ og hofter igen med
 * den samme kraft hele vejen ned: m·(g + v²/2d). De er bremser og ikke fjedre, så han bliver dernede. Jo hårdere det var, jo længere er han om at rejse sig.
 * Er kraften større, end ben kan holde, synker han igennem og falder.
 */
export class Landing {
  constructor(c) {
    this.c = c;
    this.t = 9; // sekunder siden han ramte
    this.v0 = 0; // farten ind mod sneen, m/s
    this.w = 0; // hvor meget landingen bestemmer over kroppen, 0-1
    this.F = 0; // den kraft, benene bremser med, N
    this.ned = false; // er han på vej ned?
    this.bund = 0; // så dybt nåede han, som crouch
    this.vej = 0.3; // vejen, der er tilbage, m
    this.oppe = true; // har han rejst sig efter landingen?
    this.bt = 0; // så længe er der bremset, s
    this.brC = null; // og så samlet var han, da bremsen tog fat i sneen
    this.ank = 0; // så meget drejer anklerne skiene for at ramme fladt, rad
  }

  /** Kaldes, når det er afgjort, om han rører sneen. */
  tick(dt, brems = 0) {
    this.bt = brems > 0.2 ? this.bt + dt : 0;
    if (!this.bt) this.brC = null;
    const c = this.c,
      r = c.r,
      g = c.tw.gravity;
    this.gl = r.gear === 'board' || c.onRail || (c.railS ?? 0) > 0.3 || c.pred?.rail; // på stål og på bræt bremser benene som før
    const vd = _a.copy(r.vfeet).sub(r.vcom).dot(c.n);
    this.vd = vd;
    if (!c.grounded) {
      this.ned = false;
      this.w = damp(this.w, 0, 20, dt);
      // Der ligger løs sne, som kan knuses, hvor han kommer ned
      const p = c.pred,
        v = p && !p.none && !p.rail ? Math.max(0, -p.vn) : 0;
      if (c.airT > 0.12 && r.Fn === 0 && !c.crashed) {
        this.v0 = v;
        r.lag = this.gl ? 0 : Math.min(N.lag, N.lagT * v);
        r.knus = N.knus * (r.totalNow * g + (N.foed * v * v) / (2 * Math.max(0.02, r.lag)));
        for (const k of r.contacts) k.lag = r.lag;
      }
      return;
    }
    if (c.landT < dt * 1.5 && c.landAir > 0.12 && this.t > 0.2) {
      this.t = 0;
      this.ned = c.landAir > 0.3;
      this.oppe = false;
      this.h0 = this.#hoejde();
    }
    this.t += dt;
    r.doed = this.gl ? 0 : smooth(0.7, 0.4, this.t);
    const h = this.#hoejde();
    this.h = h;
    // Er der stadig for meget fart på, når benene er foldet helt sammen, kan ingen ben holde ham. Det svarer til godt 4 meter lige ned på fladt
    if (
      this.ned &&
      !this.gl &&
      !c.crashed &&
      r.com.distanceTo(r.feet) < N.bund * r.sk.k + 0.03 &&
      -r.vcom.dot(c.n) > N.knaek
    )
      c.crash('hårdt');
    if (this.ned && (this.t > 0.7 || (this.t > 0.05 && r.vcom.dot(c.n) > -0.12))) this.ned = false;
    this.w =
      c.landAir > 0.3 && !this.gl && !c.crashed
        ? smooth(this.tid + 0.25, this.tid * 0.5, this.t)
        : damp(this.w, 0, 12, dt);
  }
  /** Så længe er han om at rejse sig igen, sekunder. */
  get tid() {
    return lerp(N.t0, N.t1, smooth(2, 7, this.v0));
  }
  /** Tyngdepunktets højde over støvlerne langs sneens normal. */
  #hoejde() {
    const { r, n } = this.c;
    return _a.copy(r.com).sub(r.feet).dot(n);
  }
  /** Så langt vil han synke ned i benene ved den fart. */
  #dyb(v) {
    return Math.min(0.8 - N.bund, N.vej0 + N.vej1 * v) * this.c.r.sk.k;
  }

  /** Hvor samlet er han, og hvor hurtigt følger kroppen? Svarer [mål, hastighed] til crouch. */
  ben(dt, maal, rate) {
    const c = this.c,
      r = c.r;
    // I en opbremsning synker han roligt ned i benene. Falder han ned i dem, er skiene uden tryk, mens de drejes på tværs, og så slår sneen ham op igen
    if (this.bt > 0 && r.gear !== 'board' && c.speed > 2) {
      const paa = smooth(N.br0, N.br0 + 0.35, Math.abs(c.beta ?? 0)); // er skiene kommet på tværs?
      this.brC ??= c.crouch; // man kan godt holde bremsen inde, fra før man lander
      maal = lerp(Math.min(maal, Math.max(this.brC, 0.2)), maal, paa);
      rate = lerp(6, N.br1, paa);
    }
    if (c.landAir <= 0.3 || c.crashed) return [maal, rate];
    if (this.gl) {
      if (c.landT >= 0.9) return [maal, rate];
      if (c.landT < 0.3) {
        // Benene følger kroppen ned og bremser den undervejs. Skubbede de imod som en fjeder, ville landingen kaste rytteren op igen.
        c.crouch = Math.min(0.97, c.crouch + Math.max(0, this.vd) * 2.2 * dt);
        return [Math.max(maal, c.crouch, lerp(0.62, 0.85, smooth(0.8, 2.5, c.landAir))), 6];
      }
      return [maal, lerp(1.5, 7, smooth(0.35, 0.9, c.landT))];
    }
    const T = this.tid;
    if (this.oppe) return [maal, rate];
    // hoftens højde over anklen lige nu, som andel af benets længde
    const s = r.sk,
      y = _a.set(r.pos[0], r.pos[1], r.pos[2]).sub(r.feet).dot(c.n) + 0.105 - s.ankleY - s.hipDrop,
      nu = (0.965 - y / (s.thigh + s.shin)) / 0.465; // det samme mål som crouch
    if (this.ned) {
      // Benene giver efter lige før kroppen, så det er bremsen og ikke fjederen, der bærer
      c.crouch = clamp(nu + (Math.max(0, this.vd) * N.forud) / (0.465 * (s.thigh + s.shin)), 0, 1.12);
      this.bund = c.crouch;
      return [c.crouch, 1];
    }
    // Nede: bliv der et øjeblik, og kom så op i ét roligt træk. Kommer der en dal, mens han rejser sig, tager benene imod den i stedet for at skubbe fra, ellers vipper den ham over
    const op = smooth(0.12, T, this.t),
      m = lerp(Math.max(this.bund, maal), maal, op);
    if (m >= c.crouch) return [m, 10];
    if (this.t > T && c.crouch < maal + 0.04) this.oppe = true;
    return [Math.max(m, c.crouch - N.op * dt * (1 - smooth(1.3, 1.9, c.loadF))), 200];
  }

  /** Kropsholdningen: brystet over knæene og hænderne foran. I luften gør han sig klar det sidste kvarte sekund. */
  krop(P) {
    const c = this.c;
    let w = this.w,
      naa = 0;
    if (!c.grounded && !this.gl && !c.crashed && c.fly) {
      naa = (c.near ?? 0) * smooth(0.5, 1, c.airT + (c.pred?.t ?? 0));
      w = Math.max(w, naa * 0.35);
      P.ext = lerp(P.ext, Math.max(P.ext, N.naa), naa);
    }
    if (w < 0.01) return;
    if (c.grounded && !this.gl) P.ext = 0.965 - 0.465 * Math.min(1.12, c.crouch);
    P.pelvis.premultiply(_q.setFromAxisAngle(AX, -N.pel * DEG * w));
    P.spine.premultiply(_q.setFromAxisAngle(AX, -N.ryg * DEG * w));
    const h = w * smooth(2, 6, this.v0) * 0.75;
    for (let i = 0; i < 2; i++) P.hand[i].lerp(_b.set(i ? 0.3 : -0.3, -0.26, -0.4), h);
  }

  /** Anklerne lægger skiene fladt mod landingen det sidste stykke, så hele skien rammer på én gang og ikke halerne først. + = tæerne op. */
  ankel(dt) {
    const c = this.c,
      r = c.r,
      p = c.pred;
    let maal = 0,
      k = 8;
    if (!c.grounded && !this.gl && !c.crashed && p && !p.none && p.t < 0.3) {
      _b.set(p.nx, p.ny, p.nz);
      const op = c.skiF.dot(_b), // peger snuderne op fra landingen?
        a = r.skis[0].mid * 3,
        b = r.skis[r.skis.length - 1].mid * 3,
        w = _u.set(r.ang[a] + r.ang[b], r.ang[a + 1] + r.ang[b + 1], r.ang[a + 2] + r.ang[b + 2]).multiplyScalar(0.5);
      _a.crossVectors(c.skiF, c.skiN);
      if (c.skiN.dot(_b) > 0.6)
        maal = clamp(this.ank - (Math.asin(clamp(op, -1, 1)) + w.dot(_a) * Math.min(p.t, 0.08)), -N.ank, N.ank);
      k = 14 * smooth(0.3, 0.2, p.t);
    }
    return (this.ank = damp(this.ank, maal, k, dt));
  }

  /** Den samme kraft hele vejen ned: hvert leds loft er kraften gange dets vægtstang lige nu. */
  styrke(mult, dt) {
    const c = this.c,
      r = c.r,
      g = c.tw.gravity;
    if (this.gl || c.landAir <= 0.3 || !c.grounded || c.crashed || c.popT > 0) return false;
    if (this.t > this.tid + 0.3) return false;
    if (this.ned) {
      const v = Math.max(0, this.vd, -r.vcom.dot(c.n)),
        vej = Math.max(
          0.05,
          Math.min(this.h - N.bund * r.sk.k, this.h - this.h0 + this.#dyb(this.v0)) + r.contacts[0].lag,
        );
      // Mens sneen standser fødderne, giver benene efter. Så tager de over
      this.F =
        Math.min(N.max * r.totalNow * g, r.totalNow * (g * 1.05 + (v * v) / (2 * vej))) *
        lerp(N.let, 1, smooth(N.fv, 0.3, -r.vfeet.dot(c.n)));
      let kn = 0,
        ho = 0;
      const u = _u.copy(r.com).sub(r.feet).normalize(); // kraften går fra fødderne op gennem tyngdepunktet
      for (let i = 0; i < 2; i++) {
        const l = 8 + i * 3;
        kn += arm(r.point(l, r.sk.off.thBot, _a), r.feet, u, c.skiF) / 2;
        ho -= arm(r.point(0, r.sk.off.hip[i], _a), r.feet, u, c.skiF) / 2;
      }
      this.arm = [kn, ho];
      mult.kneeNm = (this.F / 2) * Math.max(0.05, kn);
      mult.hipNm = (this.F / 2) * Math.max(0.06, ho);
    } else {
      const op = smooth(0, 0.3, this.t - 0.1);
      mult.kneeNm = lerp(Math.max(mult.kneeNm ?? 200, 200), 900, op);
      mult.hipNm = 900;
    }
    const s = smooth(0.3, 1, this.t / this.tid);
    mult.legK = lerp(N.K, 1, s);
    mult.legD = lerp(N.D, 1.9, s);
    return true;
  }
}
/** Hvor langt er p foran den linje, kraften går langs? */
const arm = (p, o, u, f) => {
  p.sub(o);
  p.addScaledVector(u, -p.dot(u));
  return p.dot(f);
};

/**
 * Kraften fra den løse sne i ét punkt under skien, der er `gab` meter over den faste sne og bevæger sig med `vn` langs normalen.
 * Sneen knuses: den holder igen på vej ned og er flad bagefter.
 */
export function knus(k, gab, vn, r) {
  k.lag = Math.max(0, gab);
  if (vn >= 0) return 0;
  const Y = r.knus * k.andel;
  return Y * Math.min(1, (-vn * k.c * 1.2) / Y);
}
const _a = V(),
  _b = V(),
  _u = V(),
  _q = new Quaternion();
