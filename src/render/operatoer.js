import { Euler, Quaternion, Vector3 } from 'three';
import { clamp, lerp, smooth } from '../core/math.js';
import { FX } from './spray.js';

/**
 * Filmeren. De udsnit, der er filmet af nogen, holdes af en, der selv står på ski: han har masse, et sted, han helst vil køre, og øjne.
 * «Behind the rider» og «Close-up» er ikke hans. De er spillerens eget blik og bliver i camera.js, altid lige bagved og lidt over ham. Her lå de 5 grader ude til siden i tilløbet,
 * 25 i luften og 48 i en butter, og en halv meter lavere, og så var det svært at se, hvor man kørte hen.
 *
 *   Stedet    Han kører i rytterens spor, en femtedel af et sekund bagefter. Går det op ad et hop, er han stadig nede, og rytteren stiger op i himlen. På vej ned er han
 *             stadig oppe, og så kan landingen ses under rytteren. Til siden ligger han på den åbne side: næsten lige bagved i tilløbet, længere ude i luften.
 *   Øjnene    Han ser alting lidt for sent, men regner selv videre på det, han har set. En jævn fart rammer han derfor præcist, og kun det pludselige kommer bag på ham.
 *             Kanter og landinger ser han længe før, og dem holder han inde i billedet.
 *   Forfra    Er der noget bag rytteren, der er værd at se, kører han baglæns foran ham, lavt og med en længere linse, og ser op ad bakken (#foran).
 *   Kroppen   Ben og arme er fjedre. Sneens ujævnheder, hans egen tur ud over kanten og trykket i landingen skubber til dem. Der er ingen rystelser, der bare er lagt oven på.
 *
 * Alt følger simuleringens tid og stedet på bakken, så en video af den samme tur bliver den samme.
 */
const G = 9.81,
  GRAD = Math.PI / 180,
  SEN = 0.06, // s, så længe er han om at opfatte noget uventet. Hænderne er lige så længe om at følge med (#foelg)
  HUSK = 128, // så mange billeder tilbage husker han, hvor rytteren var
  FELT = 8; // m, størrelsen af felterne i kortet over det, man kan ramme

/**
 * af = afstand, op = højde over rytterens midte, til/luft = grader ud til siden i tilløb og i luften, fov = synsvinkel, fart = så mange grader mere giver farten,
 * sted = hvor langt under midten rytteren står (del af den halve højde), frem = hvor meget kameraet peger ned ad banen i stedet for på ham, gulv = mindste højde over sneen
 */
const VALG = {
  low: { af: 3.6, op: -0.4, til: 8, luft: 22, fov: 60, fart: 11, sted: 0.3, frem: 0.75, gulv: 0.36 },
  side: { af: 5.3, op: 0.3, til: 72, luft: 64, fov: 48, fart: 3, sted: 0.08, frem: 0.12, gulv: 0.7 },
  // fiskeøjet: en ven lige bagved, som bliver på sneen og filmer opad, når rytteren letter
  film: { af: 2.75, op: 0, til: 27, luft: 30, fov: 92, fart: 0, sted: 0.06, frem: 0.1, gulv: 0.16, nede: true },
  front: { af: 9, til: 15, foran: true },
};

const LAAR = [8, 11]; // kropsdelene

const opad = (p, x, y, z) => Math.atan2(y - p.y, Math.hypot(x - p.x, z - p.z)), // så højt oppe ses et sted fra p (radianer)
  wrap = (a) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

/** En fjeder med dæmpning z: 1 svinger ikke over, mindre gør. Regnet eksakt, så den er ens ved alle billedhastigheder. */
class Fjeder {
  constructor(w, z = 1) {
    this.w = w;
    this.z = z;
    this.nul();
  }
  nul(x = null) {
    this.x = x;
    this.v = 0;
  }
  til(m, dt, w = this.w) {
    if (this.x === null) return (this.x = m);
    const z = this.z,
      d = this.x - m,
      e = Math.exp(-z * w * dt);
    if (z >= 1) {
      const q = (this.v + w * d) * dt;
      this.x = m + (d + q) * e;
      this.v = (this.v - w * q) * e;
    } else {
      const a = w * Math.sqrt(1 - z * z),
        b = (this.v + z * w * d) / a,
        c = Math.cos(a * dt),
        s = Math.sin(a * dt);
      this.x = m + e * (d * c + b * s);
      this.v = e * ((b * a - z * w * d) * c - (d * a + z * w * b) * s);
    }
    return this.x;
  }
}

export class Operatoer {
  constructor(game) {
    this.g = game;
    this.rolig = false; // «Steady camera»: samme udsnit, men uden kroppen bag kameraet
    this.H = new Float64Array(HUSK * 7); // [t, x, y, z, vx, vy, vz] for hvert billede
    this.set = new Float64Array(6); // det, #da fandt sidst
    this.sele = new Quaternion(); // kameraet i selen
    this.skub = new Vector3(); // linsens plads på brystet
    this.bryst = new Float64Array(9); // brystets sted, fart og sidste ryk
    const F = (w, z) => new Fjeder(w, z);
    this.f = {
      kurs: F(4.6), // den vej, det går
      ud: F(3), // vinklen ud til siden
      af: F(3.4, 0.85), // afstanden
      op: F(4.2),
      bag: F(2.5),
      fov: F(3),
      fald: F(16), // er rytteren sluppet af sneen?
      sted: F(4.6), // hvor i billedet rytteren står
      frem: F(3),
      hoejde: F(11), // højden over bakkens egen hældning
      over: F(3),
      gb: F(15), // hænderne: til siden og op og ned
      nb: F(15),
      rul: F(3.4, 0.8),
      ben: F(14, 0.38), // benene over ujævn sne
      arm: F(17, 0.3),
      haand: F(17, 0.3),
      dyk: F(9, 0.6), // knæene i landingen
      greb: F(2.4),
      vig: F(4.5), // hvor meget af vinklen der er plads til
      sx: F(14),
      sz: F(14),
      stor: F(3.2), // så høj er rytteren lige nu, m
      tredje: F(2.4), // så langt fra midten står han, set forfra
    };
    this.nulstil();
  }
  /** Han står der, hvor han skal, med det samme. Efter et klip husker han stadig turen, og hvilken side han lå på. */
  nulstil(klip = false) {
    for (const k in this.f) this.f[k].nul();
    for (const k of ['ben', 'arm', 'haand', 'dyk', 'sx', 'sz']) this.f[k].nul(0);
    this.nb = 0; // billeder i selen
    if (klip) return;
    this.n = 0; // så mange billeder husker han
    this.ur = 0;
    this.side = 0; // 1 = han ligger til venstre for rytteren
    this.kig = 0; // s til han ser op igen
    this.kant = null; // det næste, der kan springes fra
    this.kt = 9; // og så mange sekunder er der til den
    this.lt = 9; // s til landingen, når rytteren er i luften
    this.landing = _L.set(0, 0, 0);
    this.svaev = 0; // hele turen gennem luften, s
    this.luft = 0;
    this.siden = 9; // s siden landingen
    this.stort = 0; // hvor stor den var, 0-1
    this.plads = 1;
    this.paa = 1; // har han selv sne under skiene?
  }

  // ------------------------------------------------------------------ øjnene
  #gem(t, c, v) {
    const i = (this.n++ % HUSK) * 7,
      H = this.H;
    H[i] = t;
    H[i + 1] = c.x;
    H[i + 2] = c.y;
    H[i + 3] = c.z;
    H[i + 4] = v.x;
    H[i + 5] = v.y;
    H[i + 6] = v.z;
  }
  /** Rytteren til tiden t: [x, y, z, vx, vy, vz] i this.set. Før han blev set første gang, kørte han ligeud. */
  #da(t) {
    const { H, set } = this,
      foerst = Math.max(0, this.n - HUSK);
    let j = this.n - 1;
    while (j > foerst && H[(j % HUSK) * 7] > t) j--;
    const a = (j % HUSK) * 7,
      b = (Math.min(this.n - 1, j + 1) % HUSK) * 7,
      d = H[b] - H[a],
      u = t < H[a] ? 0 : d > 1e-6 ? clamp((t - H[a]) / d, 0, 1) : 0,
      foer = Math.min(0, t - H[a]);
    for (let q = 0; q < 6; q++) set[q] = H[a + 1 + q] + (H[b + 1 + q] - H[a + 1 + q]) * u;
    for (let q = 0; q < 3; q++) set[q] += set[q + 3] * foer;
    return set;
  }
  /** Der, hvor han tror, rytteren er nu: set for lidt siden, og så ført videre med den fart, han havde dér. Sneen kan han se, så en landing kommer ikke bag på ham. */
  #tror(T, t, falder, ud) {
    let x = 0,
      y = 0,
      z = 0;
    for (let q = -1; q < 2; q++) {
      const s = SEN + q * 0.035,
        p = this.#da(t - s);
      x += p[0] + p[3] * s;
      y += p[1] + p[4] * s - 0.5 * G * s * s * falder;
      z += p[2] + p[5] * s;
    }
    ud.set(x / 3, y / 3, z / 3);
    ud.y = Math.max(ud.y, T.visible(ud.x, ud.z) + 0.7);
    return ud;
  }
  /** Otte gange i sekundet ser han op: hvor er den næste kant, og hvor lander rytteren? */
  #seOp(T, c, v, sp, luft) {
    const x = c.x,
      s = -c.z,
      hx = v.x / Math.max(sp, 0.1),
      hs = -v.z / Math.max(sp, 0.1);
    this.kant = null;
    let naer = Math.min(70, sp * 4.5);
    for (const L of [T.kickers, T.knaek])
      if (L)
        for (const k of L) {
          const f = hx * k.n + hs * k.c;
          if (f < 0.5) continue;
          const u = (x - k.x0) * k.n + (s - k.s0) * k.c,
            q = (k.L - u) / f;
          if (q < 0.2 || q > naer) continue;
          if (Math.abs((x - k.x0) * k.c - (s - k.s0) * k.n + (hx * k.c - hs * k.n) * q) > k.halfW + 0.8) continue;
          naer = q;
          this.kant = k;
        }
    this.kt = this.kant ? naer / Math.max(sp, 1) : 9;
    this.lt = 9;
    if (!luft) return;
    // et kast med tyngden, i grove skridt
    let { y } = c,
      { x: px, z: pz } = c,
      vy = v.y;
    for (let t = 0.05; t < 4; t += 0.05) {
      vy -= G * 0.05;
      y += vy * 0.05;
      px += v.x * 0.05;
      pz += v.z * 0.05;
      const h = T.visible(px, pz);
      if (y - 0.85 <= h) {
        this.lt = t;
        this.landing.set(px, h, pz);
        return;
      }
    }
  }

  // ------------------------------------------------------------------ det, man kan ramme
  /** Træer, master, rails og folk i felter på 8 m, lavet første gang en bane bruges. */
  #kort(T) {
    this.bane = T.kickers;
    const felter = (this.felter = new Map()),
      ting = (x, z, r, top, skinne = 0) => {
        const k = Math.floor(x / FELT) * 4096 + Math.floor(z / FELT);
        let L = felter.get(k);
        if (!L) felter.set(k, (L = []));
        L.push(x, z, r, top, skinne);
      };
    for (const o of T.obstacles ?? [])
      ting(o.x, o.z, o.r + (o.navn === 'træ' ? 0.55 : 0.05), (o.y ?? T.visible(o.x, o.z)) + o.h);
    for (const [x, z, top] of T.portaler ?? []) ting(x, z, 0.3, top);
    for (const r of T.rails) for (const p of r.pts) ting(p.x, p.z, r.hw + 0.15, p.y, 1);
    for (const p of this.g.natur?.liv?.folk ?? []) ting(p.x, p.z, 0.35, p.y + 1.9);
  }
  /** Så langt er der fra (x, y, z) til det nærmeste, der rager op i kameraets højde. Et rail kan han løfte kameraet hen over, og this.skinne er toppen af det, han er lige ved. */
  #fri(x, y, z, rails = true) {
    const a = Math.floor(x / FELT),
      b = Math.floor(z / FELT);
    let d = 9;
    this.skinne = -1e9;
    for (let i = a - 1; i < a + 2; i++)
      for (let j = b - 1; j < b + 2; j++) {
        const L = this.felter.get(i * 4096 + j);
        if (!L) continue;
        for (let q = 0; q < L.length; q += 5) {
          const e = Math.hypot(L[q] - x, L[q + 1] - z) - L[q + 2];
          if (L[q + 4]) {
            if (e < 1.2) this.skinne = Math.max(this.skinne, L[q + 3] - smooth(0.25, 1.2, e));
            if (!rails) continue;
          }
          if (e >= d || L[q + 3] < y - 0.4) continue;
          d = e;
          this.tx = L[q];
          this.tz = L[q + 1];
        }
      }
    return d;
  }
  /** Er der plads til at ligge `a` radianer ude til siden det næste sekund, og kan han se rytteren derfra? 1 = helt frit. */
  #rum(T, c, v, sp, kurs, a, af) {
    let fri = 1;
    const sx = -Math.sin(kurs + a) * af,
      sz = Math.cos(kurs + a) * af;
    for (let q = 0; q < 4; q++) {
      const t = q * 0.28,
        x = c.x + v.x * t,
        z = c.z + v.z * t,
        y = c.y + 0.2;
      fri = Math.min(
        fri,
        smooth(0.1, 1, this.#fri(x + sx, y, z + sz)),
        smooth(0, 0.35, this.#fri(x + sx * 0.5, y, z + sz * 0.5)),
      );
      if (this.luft < 0.1)
        fri = Math.min(
          fri,
          1 - smooth(0.7, 1.7, T.visible(x + sx, z + sz) - T.visible(x - Math.sin(kurs) * af, z + Math.cos(kurs) * af)),
        );
      if (fri < 0.05) return 0;
    }
    return fri;
  }
  /** Den åbne side: ind mod midten af linjen, for dér er der plads, og dér ligger landingen. */
  #vaelg(T, c, v, sp, kurs, af, a) {
    const P = T.linjer,
      s = -c.z;
    let midt = 0;
    if (P) {
      let bedst = 1e9;
      for (let l = 0; l < P.L.length; l++) {
        const m = P.midte(l, s);
        if (Math.abs(m - c.x) < bedst) ((bedst = Math.abs(m - c.x)), (midt = m));
      }
    }
    const ud = c.x - midt, // står han til højre for midten, er der åbent til venstre
      pt = (d) =>
        1.2 * this.#rum(T, c, v, sp, kurs, a * d, af) + 0.12 * clamp(ud * d, -4, 4) + (this.side === d ? 0.35 : 0);
    this.side = pt(1) >= pt(-1) ? 1 : -1;
  }

  // ------------------------------------------------------------------ kameraet i selen
  /**
   * Kameraet sidder i en sele midt på brystet. Det hænger lidt i den, så det tipper mindre end brystet selv: læner han sig frem i tilløbet, er kanten stadig med, og sætter han sig
   * ned i en landing, ser det knæene og ikke kun himlen. Handsker og underarme kommer ind nedefra, når han samler sig og griber. Selen er elastik: hvert ryk i brystet får
   * kameraet til at nikke og vippe et øjeblik.
   */
  #bryst(k, dt, S, sp, air) {
    const { f, rolig } = this,
      t = (k.F ?? this.g.fx)[FX.t],
      sdt = this.nb ? clamp(t - this.tb, 0, 0.1) : 0;
    _q.set(S[17], S[18], S[19], S[20]);
    if (!this.nb++) this.sele.copy(_q);
    else this.sele.slerp(_q, 1 - Math.exp(-20 * dt));
    if (sdt > 0) {
      // brystets ryk i dets egne retninger, målt på stedet i de sidste tre billeder
      const B = this.bryst;
      for (let i = 0; i < 3; i++) {
        const fart = (S[14 + i] - B[i]) / sdt;
        B[6 + i] = this.nb > 3 ? clamp(fart - B[3 + i], -4, 4) : 0;
        B[3 + i] = fart;
      }
      const a = _p.set(B[6], B[7], B[8]).applyQuaternion(_r.copy(_q).invert()),
        ru = this.g.sim.terrain.noise,
        dirr = air ? 0 : clamp(sp / 17, 0, 1.3) * 0.05,
        h = rolig ? 0.25 : 1;
      f.arm.v +=
        h * (-0.42 * a.y + 0.2 * a.z + dirr * ru(S[14] * 0.7, S[16] * 0.7) + k.shake * 0.35 * Math.sin(t * 47));
      f.haand.v += h * (0.34 * a.x + dirr * ru(S[14] * 0.7 + 30, S[16] * 0.7) + k.shake * 0.3 * Math.sin(t * 39 + 2));
    }
    for (let i = 0; i < 3; i++) this.bryst[i] = S[14 + i];
    this.tb = t;
    const nik = clamp(f.arm.til(0, dt, 36), -0.09, 0.09),
      vip = clamp(f.haand.til(0, dt, 31), -0.09, 0.09),
      C = k.cam;
    // I et greb og en dyb landing kommer lårene helt op til brystet. Et rigtigt kamera ville støde mod dem, og her glider det op og ud, så det hverken ser ind i bukserne eller
    // bliver skubbet ind i trøjen. Alt er regnet i brystets egne retninger: y er op mod hagen, og -z er ud
    const p = _p.set(vip * 0.05, 0.06 + nik * 0.08, -0.2);
    _r.copy(_q).invert();
    for (const j of LAAR) {
      const o = j * 7,
        n = _n
          .set(0, 0.22, 0)
          .applyQuaternion(_l.set(S[o + 3], S[o + 4], S[o + 5], S[o + 6]))
          .applyQuaternion(_r),
        d = _d
          .set(S[14] - S[o], S[15] - S[o + 1], S[16] - S[o + 2])
          .applyQuaternion(_r)
          .add(p);
      d.addScaledVector(n, -clamp(d.dot(n) / n.lengthSq(), -1, 1));
      const l = d.lengthSq();
      if (l > 0.0676) continue;
      n.set(d.x * 0.5, Math.max(d.y, 0) + 0.05, Math.min(d.z, 0)).normalize();
      const e = d.dot(n);
      p.addScaledVector(n, Math.sqrt(e * e + 0.0676 - l) - e); // 0,26 m fra midten af låret
    }
    p.y = Math.min(p.y, 0.34);
    this.skub.lerp(p, this.nb > 1 ? 1 - Math.exp(-18 * dt) : 1);
    C.position.copy(this.skub).applyQuaternion(_q);
    C.position.x += S[14];
    C.position.y += S[15];
    C.position.z += S[16];
    k.pos.copy(C.position);
    const op = Math.asin(clamp(_n.set(0, 0, -1).applyQuaternion(this.sele).y, -1, 1));
    C.quaternion.copy(this.sele).multiply(_q.setFromEuler(_e.set(-0.14 - 0.2 * op + nik, vip * 0.4, vip, 'YXZ')));
    C.fov = 104;
    C.updateProjectionMatrix();
    k.shake *= Math.exp(-6 * dt);
    return true;
  }

  // ------------------------------------------------------------------ billedet
  /**
   * Noget med masse, der følger et mål: hænderne, der peger, og kroppen, der bærer kameraet op og ned. En jævn bevægelse lærer de farten på og følger næsten præcist, men
   * stopper eller vender den pludseligt, er de en tiendedel af et sekund om at komme med. Derfor svinger billedet blødt ind, også når rytteren rammer sneen.
   */
  #foelg(f, m, sdt, w = f.w) {
    const fart = sdt > 0 && f.x !== null ? clamp((m - f.maal) / sdt, -8, 8) : 0; // en kant i sneen er et spring og ikke en fart
    f.maal = m;
    if (f.x === null || (f.ny && sdt > 0)) {
      // lige efter et klip er han allerede i fart, og den ses først af det andet billede
      f.ny = f.x === null;
      f.fart = f.v = fart;
      return (f.x = m);
    }
    f.fart += (fart - f.fart) * (1 - Math.exp(-5 * sdt));
    return f.til(m + (f.fart * 1.3) / w, sdt, w);
  }
  /** Så langt nede i billedet er det nederste af ham, enden af en ski (radianer). */
  #bund(S, pos) {
    let a = 9;
    for (let j = 14 * 7; j < S.length; j += 7)
      a = Math.min(a, Math.atan2(S[j + 1] - 0.04 - pos.y, Math.hypot(S[j] - pos.x, S[j + 2] - pos.z)));
    return a;
  }
  /** Flytter kameraet. Falsk, hvis udsnittet hører til et af de andre kameraer (camera.js). */
  film(k, dt, c, v, S, height, air, zoom, grab) {
    const V = VALG[k.view];
    if (!V) return k.view === 'krop' && this.#bryst(k, dt, S, Math.hypot(v.x, v.z), air);
    const g = this.g,
      T = g.sim.terrain,
      F = k.F ?? g.fx,
      f = this.f,
      { rolig } = this,
      sp = Math.hypot(v.x, v.z),
      t = F[FX.t];
    if (this.bane !== T.kickers) this.#kort(T);
    if (V !== this.V) {
      if (this.V && (V.foran || this.V.foran)) this.nulstil(true); // han kører ikke igennem rytteren for at komme om foran ham
      this.V = V;
    }
    if (this.n && (t < this.t0 || Math.hypot(c.x - this.cx, c.y - this.cy, c.z - this.cz) > 2.5 + sp * 0.1))
      this.nulstil(); // flyttet, ikke kørt
    const ny = !this.n,
      sdt = ny ? 0 : Math.min(0.1, t - this.t0);
    if (ny || sdt > 0) this.#gem(t, c, v);
    this.t0 = t;
    this.cx = c.x;
    this.cy = c.y;
    this.cz = c.z;
    this.ur += dt;

    // ---- hvad sker der?
    const styrt = F[FX.phase] === 5,
      rail = F[FX.rail] > 0,
      luft = air > 0.08 && !rail;
    if (luft) {
      this.luft = air;
      this.siden = 0;
    } else {
      if (this.luft > 0) this.stort = smooth(0.25, 1.5, this.luft) * (styrt ? 0.4 : 1);
      this.luft = 0;
      this.siden += dt;
    }
    this.kt -= dt;
    this.lt -= dt;
    this.kig -= dt;
    if (this.kig <= 0 || ny || (luft && this.svaev === 0)) {
      this.kig = 0.125;
      this.#seOp(T, c, v, sp, luft);
      this.nyt = true;
    }
    this.svaev = luft ? (this.lt < 5 ? air + this.lt : this.svaev || 0.6) : 0;
    const op = this.kant && !luft ? smooth(2.6, 1.3, this.kt) : 0, // på vej mod en kant
      stor = smooth(0.5, 1.4, this.svaev), // et lille hop flytter ham ikke
      oppe = luft ? stor * smooth(0.05, 0.5, air) * lerp(0.55, 1, smooth(0.05, 0.5, this.lt)) : 0,
      land = this.stort * Math.exp(-this.siden * 1.9) * (luft ? 0 : 1), // tæt på og lavt lige efter landingen
      kast = luft ? stor * smooth(0.62, 0.3, air / Math.max(0.6, this.svaev)) : 0, // på vej op er han stadig nede, og rytteren står mod himlen
      greb = f.greb.til(grab ? 1 : 0, dt);

    // ---- den vej, det går
    if (sp > 0.8 || ny) {
      const y = sp > 0.8 ? Math.atan2(v.x, -v.z) : 0;
      this.km = f.kurs.x === null ? y : f.kurs.x + wrap(y - f.kurs.x);
    }
    const kurs = f.kurs.til(this.km, dt, luft ? 2.4 : styrt ? 1.6 : 4.6),
      fx = Math.sin(kurs),
      fz = -Math.cos(kurs);
    if (V.foran) return this.#foran(k, dt, sdt, T, F, S, c, v, sp, kurs, height, luft, zoom);

    // ---- vinklen ud til siden
    const linje = rolig ? 0 : 1.9 * Math.sin(this.ur * 0.83 + 0.6) + 1.1 * Math.sin(this.ur * 0.37 + 2), // hans egen linje slingrer lidt, når der ikke sker noget
      maal =
        lerp(V.til + linje * (1 - 0.6 * op) * (V.nede ? 2 : 1), rolig ? lerp(V.til, V.luft, 0.5) : V.luft, oppe) +
        (rail && V.til < 20 ? 10 : 0);
    if (this.nyt) {
      this.nyt = false;
      const a = maal * GRAD,
        af = V.af * zoom;
      // siden vælges, mens der er ro, så han er på plads før kanten
      if (!this.side || (!luft && !rail && this.siden > 0.7 && (this.kt > 1.5 || this.plads < 0.3)))
        this.#vaelg(T, c, v, sp, kurs, af, Math.max(a, 15 * GRAD));
      this.plads = this.#rum(T, c, v, sp, kurs, a * this.side, af);
    }
    const ud =
        f.ud.til(this.side * maal * GRAD, dt, luft ? 3.6 : 2.9) * f.vig.til(this.plads, dt, this.plads < 0.5 ? 9 : 2.5),
      afM = V.af * zoom * (1 - 0.1 * greb) * (1 - 0.24 * land - 0.05 * op) + 0.3 * oppe + (styrt ? 0.7 : 0);
    // han vejer noget: bremser rytteren, kommer han for tæt på, og sætter rytteren fart på, falder han lidt bagud
    if (sdt > 0) {
      const a = clamp((sp - this.sp) / sdt, -9, 9);
      if (!luft && !styrt && V.til < 40) f.af.v += a * 0.35 * sdt;
    }
    this.sp = sp;
    const af = clamp(f.af.til(afM, dt), 1.9, 9),
      hoej = f.op.til(
        V.op * lerp(1, zoom, 0.7) +
          0.16 * (1 - op) * (1 - oppe) * (V.til < 20 ? 1 : 0) -
          0.55 * kast -
          0.42 * land +
          0.12 * oppe,
        dt,
      );

    // ---- stedet: ved siden af rytterens spor, i den højde, sporet havde dér
    const tror = this.#tror(T, t, f.fald.til(luft ? 1 : 0, dt), _p),
      bag = f.bag.til(clamp((af * Math.cos(ud)) / Math.max(sp, 6), 0, 0.42), dt); // s bagefter
    let y = 0;
    for (let q = -1; q < 2; q++) y += this.#da(t - Math.max(0, bag + q * 0.05))[1] / 3;
    // et langt fald ville sende ham højt op over rytteren, og så er horisonten væk
    y -= c.y;
    y = c.y + (y > 0 ? y / (1 + y / 1.1) : y / (1 - y / 4));
    const vand = Math.sqrt(Math.max((0.72 * af) ** 2, af * af - (y + hoej - c.y) ** 2 * 0.8)), // er han højt over ham, er han tættere på hen ad jorden
      pos = k.pos.set(tror.x - Math.sin(kurs + ud) * vand, y + hoej, tror.z + Math.cos(kurs + ud) * vand);
    this.#ryst(T, k, F, dt, sdt, t, sp, pos, luft);

    // ---- op over sneen, og uden om det, der står i vejen
    const her = height(pos.x, pos.z),
      fri = this.#fri(pos.x, pos.y, pos.z, false);
    // Han vejer noget, så højden følger målet gennem en fjeder. Den er målt fra bakkens egen hældning, og derfor giver hverken et nedslag, en kant eller et stejlt stykke et ryk
    const b = height.base?.(pos.x, pos.z) ?? 0;
    let h = -1e9;
    if (V.nede) {
      for (let q = 0; q < 5; q++) h = Math.max(h, height(pos.x + fx * q * 1.2, pos.z + fz * q * 1.2));
      h += 0.55 - 0.14 * land + f.over.til(0.3 * Math.max(0, c.y - height(c.x, c.z) - 1), dt);
    } else {
      h =
        Math.max(her, height(pos.x + fx * 1.4, pos.z + fz * 1.4), height(pos.x + fx * 3, pos.z + fz * 3) - 0.25) +
        V.gulv;
      // er der en kant eller et knæk mellem dem, må han op, til han kan se rytteren igen
      for (let q = 0.25; q < 0.8; q += 0.25)
        h = Math.max(
          h,
          (height(pos.x + (c.x - pos.x) * q, pos.z + (c.z - pos.z) * q) + 0.12 - (c.y + 0.1) * q) / (1 - q),
        );
      h = Math.max(Math.min(h, y + 2.6), this.skinne + 0.45, pos.y);
    }
    pos.y =
      b + this.#foelg(f.hoejde, h - b, sdt, V.nede ? (h - b > f.hoejde.x ? 16 : 3.2) : h - b > f.hoejde.x ? 15 : 10);
    pos.y += this.f.ben.x + this.f.dyk.x * (V.nede ? 0.7 : 1);
    pos.y = Math.max(pos.y, her + Math.min(0.34, V.gulv));
    this.#udenom(fri, pos, dt);

    // ---- hvor han peger hen
    const fov = f.fov.til(V.fov + Math.min(V.fart, sp * 0.45) - 2.5 * land, dt),
      H = (fov * GRAD) / 2,
      dx = tror.x - pos.x,
      dz = tror.z - pos.z,
      gr = Math.atan2(dx, -dz),
      nr = Math.atan2(tror.y + 0.05 - pos.y, Math.hypot(dx, dz)),
      lavt = this.#bund(S, pos),
      frem = f.frem.til(oppe > 0.05 ? lerp(V.frem, V.frem * 0.5, oppe) : V.frem * (styrt ? 0.3 : 1), dt),
      grund = H * (V.sted - 0.03 * op - (V.nede ? 0 : 0.24) * oppe - 0.12 * land - (styrt ? 0.15 : 0));
    let med = 0; // så meget mere op eller ned skal der til for at få kanten med himlen over, eller landingen, med i billedet
    if (this.kant && op > 0) {
      const K = this.kant.lip;
      med = Math.atan2(K.y + 0.2 - pos.y, Math.hypot(K.x - pos.x, K.z - pos.z)) - 0.52 * H - nr - grund;
      med = clamp(med, 0, 0.14 * H) * op;
    } else if (luft && this.lt < 5) {
      const Q = this.landing;
      med = Math.atan2(Q.y - pos.y, Math.hypot(Q.x - pos.x, Q.z - pos.z)) + 0.84 * H - nr - grund;
      med = clamp(med, -0.3 * H, 0) * stor;
    }
    med = Math.max(med, -0.86 * H - nr - grund); // horisonten bliver i toppen af billedet, også når han ser ned på en landing
    const skier = styrt ? 9 : 0.86 * H - nr + lavt, // og skiene i bunden. De går forud for alt andet
      sted = f.sted.til(clamp(Math.min(grund + med, skier), -0.5 * H, 0.46 * H), dt, skier < grund + med ? 10 : 4.6);
    let gm = gr + wrap(kurs - gr) * frem,
      nm = nr + sted;
    // kameraet vejer noget
    gm = this.#foelg(f.gb, f.gb.x === null ? gm : f.gb.maal + wrap(gm - f.gb.maal), sdt);
    nm = this.#foelg(f.nb, nm, sdt);
    const lean = f.rul.til(luft || styrt ? 0 : clamp(-f.kurs.v * sp * 0.006, -0.065, 0.065), dt);

    return this.#billede(k, dt, pos, nm, gm, lean, fov);
  }
  #billede(k, dt, pos, nm, gm, lean, fov) {
    const C = k.cam;
    C.position.copy(pos);
    C.up.set(0, 1, 0);
    C.quaternion.setFromEuler(_e.set(clamp(nm + this.nik, -1.45, 1.45), -(gm + this.drej), lean + this.vip, 'YXZ'));
    C.fov = fov;
    C.updateProjectionMatrix();
    k.shake *= Math.exp(-6 * dt);
    return true;
  }
  /** Et træ, en mast eller en tilskuer lige ved siden af: han læner sig udenom. */
  #udenom(fri, pos, dt) {
    const { sx, sz } = this.f,
      l = fri < 0.6 ? (0.6 - fri) / Math.max(0.05, Math.hypot(pos.x - this.tx, pos.z - this.tz)) : 0;
    pos.x += sx.til(l ? (pos.x - this.tx) * l : 0, dt);
    pos.z += sz.til(l ? (pos.z - this.tz) * l : 0, dt);
  }

  /**
   * Foran rytteren, baglæns ned ad bakken og med blikket op ad den. Kameraet er lavt, i luften i højde med hans fødder, og linsen er længere, så det, der kommer bag ham, rejser sig
   * over ham mod himlen. Han står på en tredjedel og er mellem en femtedel og en fjerdedel af billedet høj, også når han er krøbet sammen i et greb. Kanten, han slap,
   * er med. Det hele passer fra det første billede efter et klip.
   */
  #foran(k, dt, sdt, T, F, S, c, v, sp, kurs, height, luft, zoom) {
    const f = this.f,
      C = k.cam,
      t = F[FX.t],
      fx = Math.sin(kurs),
      fz = -Math.cos(kurs);
    let lo = 1e9,
      hi = -1e9;
    for (let j = 1; j < S.length; j += 7) {
      lo = Math.min(lo, S[j]);
      hi = Math.max(hi, S[j]);
    }
    const stor = f.stor.til(clamp(hi - lo + 0.2, 1.0, 1.8), dt);

    const fov = f.fov.til(50, dt, 1.6),
      H = (fov * GRAD) / 2,
      af = f.af.til((stor / (0.475 * Math.tan(H))) * lerp(1, zoom, 0.5), dt, 7),
      tredje = Math.atan(0.34 * Math.tan(H) * C.aspect);
    if (this.nyt) {
      this.nyt = false;
      if (!this.side || (!luft && this.plads < 0.3)) this.#vaelg(T, c, v, sp, kurs, -af, -Math.max(tredje, 0.25));
      this.plads = this.#rum(T, c, v, sp, kurs, -tredje * this.side, -af);
    }
    // han er lige så langt ude til siden, som rytteren skal stå fra midten, og så peger kameraet lige op ad den linje, de kommer ad
    const ud = f.tredje.til(tredje * this.side, dt),
      a = kurs - ud * f.vig.til(this.plads, dt, this.plads < 0.5 ? 5 : 2.5),
      tror = this.#tror(T, t, f.fald.til(luft ? 1 : 0, dt), _p),
      pos = k.pos.set(tror.x + Math.sin(a) * af, 0, tror.z - Math.cos(a) * af),
      b = height.base?.(pos.x, pos.z) ?? 0,
      her = height(pos.x, pos.z);
    // knæhøjt over sneen, og lidt før tid op ad et hop, for det har han i ryggen
    const e = Math.max(1.5, sp * 0.18);
    let h = Math.max(her, height(pos.x + fx * e, pos.z + fz * e), height(pos.x - fx, pos.z - fz)) + 0.65;
    h = lerp(h, Math.max(h, c.y - 0.9), f.over.til(luft && this.svaev > 0.7 ? 1 : 0, dt, 4));
    // en kant mellem dem må ikke skjule ham
    for (let q = 0.14; q < 0.8; q += 0.13)
      h = Math.max(h, (height(pos.x + (c.x - pos.x) * q, pos.z + (c.z - pos.z) * q) + 0.1 - (c.y - 0.5) * q) / (1 - q));
    pos.y = Math.min(h, Math.max(c.y + 3, her + 0.65));
    const fri = this.#fri(pos.x, pos.y, pos.z, false);
    pos.y = Math.max(pos.y, this.skinne + 0.45);
    pos.y = b + this.#foelg(f.hoejde, pos.y - b, sdt, pos.y - b > f.hoejde.x ? 24 : 6);
    this.#ryst(T, k, F, dt, sdt, t, sp, pos, luft);
    pos.y = Math.max(pos.y + f.ben.x + f.dyk.x * 0.5, her + 0.34);
    this.#udenom(fri, pos, dt);

    // hvor højt han peger: rytteren lige under midten, og så meget op eller ned, at kanten er med
    const dx = tror.x - pos.x,
      dz = tror.z - pos.z,
      nr = opad(pos, tror.x, tror.y, tror.z);
    let nm = nr + 0.27 * H;
    if (luft && this.svaev > 0.7) {
      const u = F[FX.airT]; // et kast baglæns i tiden fører til kanten
      nm = Math.min(nm, opad(pos, c.x - v.x * u, c.y - v.y * u - 0.5 * G * u * u - 0.9, c.z - v.z * u) + 0.9 * H);
    }
    nm = this.#foelg(f.nb, nr + f.sted.til(clamp(nm - nr, -0.15 * H, 0.55 * H), dt, 3), sdt);
    let gm = Math.atan2(dx, -dz) + ud;
    gm = this.#foelg(f.gb, f.gb.x === null ? gm : f.gb.maal + wrap(gm - f.gb.maal), sdt);
    return this.#billede(k, dt, pos, nm, gm, 0, fov);
  }

  /** Hvad sneen og farten gør ved hans krop: benene fjedrer, armene bærer, og resten når kameraet. Sætter nik, drej og vip (radianer) og flytter benene og knæene. */
  #ryst(T, k, F, dt, sdt, t, sp, pos, luft) {
    const f = this.f,
      u = this.ur;
    if (this.rolig) {
      this.nik = this.drej = this.vip = 0;
      if (sdt > 0) this.#knae(F, sdt, t, luft, 0.3);
      f.dyk.til(0, dt);
      return;
    }
    // sneen under hans egne ski. Når kanten er passeret, er der ingen
    const over = pos.y - T.visible(pos.x, pos.z),
      foer = this.paa,
      fart = clamp(sp / 17, 0, 1.3);
    this.paa = smooth(2.6, 1.7, over);
    if (foer > 0.6 && this.paa <= 0.6 && sp > 7) {
      // han kører selv ud over kanten: benene slipper, og kameraet får et lille kast op
      f.ben.v += 0.35;
      f.arm.v += 0.14;
    }
    const s = -pos.z,
      pud = T.powder(pos.x, pos.z),
      groft = (0.022 + 0.11 * pud) * this.paa * fart,
      n = T.noise;
    f.ben.til(groft * (n(pos.x * 0.35, s * 0.35) + 0.5 * n(pos.x * 0.8 + 9, s * 0.8)), dt);
    // hårde slag kommer op gennem sneen
    const jord = k.shake * (0.35 + 0.65 * this.paa),
      j1 = jord * (Math.sin(u * 47) * 0.6 + Math.sin(u * 31 + 1) * 0.5),
      j2 = jord * (Math.sin(u * 39 + 2) * 0.6 + Math.sin(u * 26) * 0.5);
    f.arm.til(f.ben.v * 0.014 + j1 * 0.011, dt);
    f.haand.til(groft * 0.07 * n(s * 0.45, 40 + pos.x * 0.45) + j2 * 0.009, dt);
    // hånden selv: et langsomt sving, som ingen kan lade være med
    const h = 0.001 + 0.0011 * fart;
    this.nik =
      f.arm.x +
      f.dyk.x * 0.07 +
      h * (Math.sin(u * 1.07 + 1) + 0.55 * Math.sin(u * 2.63) + 0.25 * Math.sin(u * 5.3 + 2));
    this.drej = f.haand.x + h * (Math.sin(u * 0.89) + 0.5 * Math.sin(u * 2.21 + 2) + 0.2 * Math.sin(u * 4.7 + 1));
    this.vip = f.haand.x * 0.8 + h * 1.4 * (Math.sin(u * 0.61 + 3) + 0.4 * Math.sin(u * 1.93 + 1));
    if (sdt > 0) this.#knae(F, sdt, t, luft, 1);
    f.dyk.til(0, dt);
  }
  /** Knæene giver efter for det tryk, rytteren selv fik, et øjeblik efter ham. Trykket er målt på hans fart, så intet nedslag kan falde mellem to billeder. */
  #knae(F, sdt, t, luft, hvor) {
    const a = this.#da(t - 0.1)[4],
      b = this.#da(t - 0.1 - sdt)[4],
      tryk = (a - b) / sdt / G + 1;
    if (tryk > 1.35) this.f.dyk.v -= Math.min(tryk - 1.35, 12) * G * sdt * hvor;
    this.f.dyk.v = Math.max(this.f.dyk.v, -4.5);
  }
}
const _p = new Vector3(),
  _L = new Vector3(),
  _e = new Euler(),
  _n = new Vector3(),
  _d = new Vector3(),
  _q = new Quaternion(),
  _r = new Quaternion(),
  _l = new Quaternion();
