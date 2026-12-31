/**
 * Lydens motor. Den regner selve lyden, 128 punkter ad gangen, i browserens lydtråd. Intet er optaget: sneen er tusindvis af små brud i sekundet, vinden er
 * hvirvler om to ører, og et nedslag er en håndfuld svingninger, der dør ud.
 *
 *   Rytter   alt, der kommer fra ham: sne, rail, vind, tøj, åndedræt og slag
 *   Sted     musikken i huset, liften, lamper, flag og fugle. Hver har sin egen udgang, så rum.js kan stille dem op på bjerget
 *   Dal      vægge af sne lige ved siden af, og ekkoet fra dalens sider
 *   Loft     holder toppen under 1, uden at det kan høres
 *
 * foeler.js måler på kroppen og bakken og sender tallene i P én gang pr. billede. Enkelte slag kommer som hændelser (H).
 * Filen har ingen imports, for vaert.js sender den som tekst ind i lydtråden.
 */

/** Tallene for et billede. Pr. ski ti felter: tryk (1 = det halve af hans vægt), skrid (m/s), kant (0-1), pudder (m), fart, fart på tværs af rillerne, side (-1 til 1), hårdhed, riller, opkørt (0-1). */
export const P = {
  rate: 0,
  tavs: 1,
  afst: 2, // meter fra øret til ham
  vind: 3, // luftens fart forbi hovedet, m/s
  vindSide: 4, // -1 = den kommer fra venstre
  vindFra: 5, // 1 = lige forfra
  vindK: 6, // hvor meget af den der høres: lidt ved toppen af et svæv, meget lige før landingen
  aaben: 7, // 0-1: i luften åbner verden sig
  ski: 8,
  rail: 28, // 0 intet, 1 stål, 2 kasse
  railV: 29,
  railN: 30,
  railFrem: 31, // meter til den ende, han kører mod
  railBag: 32,
  kulde: 33,
  toej: 34,
  armV: 35, // lemmernes fart i forhold til kroppen, m/s
  armH: 36,
  ben: 37,
  ud: 38,
  ind: 39,
  naer: 40, // hvor tæt øret er på ham: 1 = i hjelmen, 0,4 = kameraet bag ham
  skred: 41, // kroppens fart hen over sneen i et styrt
  skovV: 42,
  skovH: 43,
  blaest: 44, // vinden i skoven
  forbiV: 45, // noget, der farer forbi øret
  forbiH: 46,
  vaegV: 47, // en væg af sne til venstre: hvor meget den kaster tilbage, og hvor mange meter der er til den
  vaegH: 48,
  vaegVm: 49,
  vaegHm: 50,
  side: 51, // rytterens sted i billedet, -1 til 1
  N: 52,
};
/** Hændelser. Hver har styrke 0-1, side og to tal mere. */
export const H = {
  land: 1, // hvor fladt skiene rammer, pudder
  pop: 2,
  greb: 3,
  railPaa: 4,
  kassePaa: 5,
  railAf: 6,
  krop: 7, // hvilken slags: 0 = blød, 1 = tung, 2 = hjelm
  binding: 8,
  klap: 9, // skiene slår sammen
  spaende: 10,
  knirk: 11,
  dask: 12, // en ski, der har sluppet sneen, slår ned igen
  ned: 13, // én ski lander
  fugl: 20, // 0 = ravn, 1 = alpeallike
  ruller: 21, // en stol kører over liftmasten
};

let HZ = 48000,
  fr = 90210,
  q = new Float32Array(P.N), // tallene, som de er lige nu. Fælles for alle dele
  nedslag = 0; // og hvor meget et hårdt nedslag dækker for resten, 0-1
const TAU = Math.PI * 2,
  klem = (x, a, b) => (x < a ? a : x > b ? b : x),
  /** Blødt fra 0 ved a til 1 ved b. a må gerne være størst. */
  blidt = (a, b, x) => {
    const t = klem((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  },
  hvid = () => (fr = (Math.imul(fr, 1664525) + 1013904223) | 0) * 4.656612873077393e-10,
  slump = () => hvid() * 0.5 + 0.5,
  /** Det, der er tilbage efter ét punkt, når noget dør ud på s sekunder. */
  dael = (s) => Math.exp(-1 / (s * HZ));

/** Filter, der tåler, at tonen flyttes hele tiden (Zavalishin). */
class Filter {
  constructor(f = 1000, k = 0.7) {
    this.a = this.b = 0;
    this.saet(f, k);
  }
  saet(f, k) {
    f = klem(f, 15, HZ * 0.45);
    const g = Math.tan((Math.PI * f) / HZ);
    this.k = 1 / k;
    this.c1 = 1 / (1 + g * (g + this.k));
    this.c2 = g * this.c1;
    this.c3 = g * this.c2;
    this.n = Math.sqrt((k * HZ) / (Math.PI * f)); // gør støj lige kraftig, lige meget hvor smalt båndet er
    this.i = (k * HZ) / (TAU * f); // et enkelt stød på i giver et udslag på 1
    return this;
  }
  baand(x) {
    const d = x - this.b,
      u = this.c1 * this.a + this.c2 * d,
      w = this.b + this.c2 * this.a + this.c3 * d;
    this.a = 2 * u - this.a;
    this.b = 2 * w - this.b;
    return u * this.k;
  }
  lav(x) {
    const d = x - this.b,
      u = this.c1 * this.a + this.c2 * d,
      w = this.b + this.c2 * this.a + this.c3 * d;
    this.a = 2 * u - this.a;
    this.b = 2 * w - this.b;
    return w;
  }
  /** Det, der er over tonen. */
  hoej(x) {
    const d = x - this.b,
      u = this.c1 * this.a + this.c2 * d,
      w = this.b + this.c2 * this.a + this.c3 * d;
    this.a = 2 * u - this.a;
    this.b = 2 * w - this.b;
    return x - this.k * u - w;
  }
  /** Tal tæt på nul er langsomme at regne med. */
  ro() {
    if (Math.abs(this.a) + Math.abs(this.b) < 1e-12) this.a = this.b = 0;
  }
}

/** En tilfældig, blød vandring mellem -1 og 1. d = hvor stor en del af vejen til det næste punkt der gås. */
class Vandring {
  constructor() {
    this.f = slump();
    this.a = hvid();
    this.b = hvid();
  }
  trin(d) {
    this.f += d;
    if (this.f >= 1) {
      this.f -= Math.floor(this.f);
      this.a = this.b;
      this.b = hvid();
    }
    const u = this.f * this.f * (3 - 2 * this.f);
    return this.a + (this.b - this.a) * u;
  }
}

/** Et brud i sneen: de fleste er små, og nogle få er store. */
const brud = () => {
  const u = slump() + 0.004;
  return Math.min(3, u ** -0.3) * (fr & 64 ? 0.68 : -0.68);
};

/**
 * Én ski mod sneen. Hvor mange iskrystaller der knækker i sekundet, og hvor store de er, følger tryk, fart og skrid. Små brud hvisler, store knaser.
 *   En flad ski glider på de fine korn. En ren kant skærer og hvæser. En ski, der skrider, river klumper løs i ryk: den bider, slipper og bider igen.
 *   Rillerne efter pistemaskinen snurrer: der er 3 cm imellem dem, så tonen er farten på tværs delt med 3 cm. Lige ned ad bakken er det de små trin i dem, der høres.
 */
class Sne {
  constructor(side) {
    this.fin = new Filter(5000, 0.55);
    this.mel = new Filter(1800, 0.7);
    this.grov = new Filter(480, 0.8);
    this.dyb = new Filter(300, 0.7);
    this.krop = [new Filter(131 * side, 3), new Filter(287 * side, 4), new Filter(611 * side, 5)]; // skiens egne svingninger
    this.b1 = new Vandring();
    this.b2 = new Vandring();
    this.b3 = new Vandring();
    this.r1 = this.r2 = this.e1 = this.e2 = 0;
    this.vej = 0;
    this.bid = 0.05;
    this.ryk = 0;
    this.a = new Float64Array(5);
    this.m = new Float64Array(5);
    this.d = new Float64Array(5);
    this.stoev = 0; // sne i luften, der falder ned igen bag skien
    this.foer = 0;
    this.efter = 0;
  }
  blok(o, ud, n) {
    const tryk = 3 * Math.tanh(q[o] / 3), // sneen giver efter: ti gange så hårdt et tryk er ikke ti gange så meget lyd. Selve slaget kommer fra #land
      skrid = q[o + 1],
      kant = q[o + 2],
      pud = q[o + 3],
      v = q[o + 4],
      tvaers = q[o + 5],
      fast = q[o + 7],
      riller = q[o + 8],
      opkoert = q[o + 9],
      kulde = q[P.kulde],
      rate = q[P.rate],
      pt = 0.5 + 0.5 * rate;
    if (tryk > 0.004) this.efter = HZ * 0.6;
    else if ((this.efter -= n) < 0) return false;
    const { a, m, d } = this,
      V = v / 15,
      t5 = Math.sqrt(tryk),
      loes = Math.min(1, pud * 7),
      haard = 1 - 0.9 * loes,
      ren = Math.exp(-skrid * 1.1),
      riv = 0.75 * Math.tanh(skrid / 3.2) ** 0.8 * tryk ** 0.6 * haard * Math.min(1, (v + 0.4 * skrid) / 7),
      glid = 0.026 * V ** 1.5 * t5 * haard,
      skaer = 0.056 * kant * V ** 1.2 * t5 * ren * haard,
      // at stå og flytte vægten knaser også
      vrid = Math.min(1, Math.max(0, Math.abs(tryk - this.foer) * 9 - 0.05)) * Math.max(0, 1 - v / 4) * haard;
    this.foer = tryk;
    m[0] = glid * (0.8 + 0.8 * fast) + skaer + riv * 0.052 + vrid * 0.006;
    m[1] = glid * (0.55 + 0.5 * opkoert) + skaer * 0.45 + riv * 0.062 + vrid * 0.025;
    m[2] = glid * (0.24 + 0.7 * opkoert) + skaer * 0.2 + riv * 0.042 + vrid * 0.03;
    m[3] = loes * Math.min(1.5, t5) * V ** 1.5 * 0.2;
    this.stoev += ((riv * 0.9 + loes * V * t5 * 0.5) * 0.05 * V - this.stoev) * (1 - Math.exp(-n / (HZ * 0.22)));
    m[4] = this.stoev;
    for (let i = 0; i < 5; i++) d[i] = (m[i] - a[i]) / n;
    const pF = klem(((500 + 330 * v + 900 * skrid) * rate) / HZ, 1e-4, 0.4),
      pM = klem(((90 + 160 * v + 600 * skrid + vrid * 900) * rate) / HZ, 1e-4, 0.25),
      pG = klem(((30 + 85 * v * (1 + opkoert) + 380 * skrid + vrid * 400) * rate) / HZ, 1e-5, 0.1),
      dt = rate / HZ,
      s1 = (v / 0.031) * dt,
      s2 = (tvaers / 0.03) * dt,
      f1 = Math.exp(-3.4 * s1),
      f2 = Math.exp(-2.6 * s2),
      s3 = Math.min(0.45, (v / 0.07) * dt),
      s4 = Math.min(0.45, (v / 0.6) * dt),
      fr1 = riller * 0.8 * Math.min(1, v / 5),
      fr2 = riller * Math.min(1, tvaers / 1.5) * (0.35 + 0.65 * kant) * (0.2 + 0.8 * ren), // en ren kant læser rillerne, og en, der skrider, river dem i stykker
      doed = dael(0.0055 + 0.004 * (1 - fast)),
      buler = 0.3 + 0.55 * opkoert,
      [k0, k1, k2] = this.krop;
    this.fin.saet((3700 + 85 * v + 2300 * kant * ren + 1500 * fast - 1200 * loes) * pt, 0.55);
    this.mel.saet((1250 + 42 * v + 350 * fast + 500 * kant * ren - 260 * Math.min(1, skrid / 3)) * pt, 0.7);
    this.grov.saet((330 + 13 * v + 150 * fast) * pt, 0.8);
    this.dyb.saet((130 + 34 * v) * pt, 0.75);
    const nF = this.fin.n / Math.sqrt(pF),
      nM = this.mel.n / Math.sqrt(pM),
      nG = this.grov.n / Math.sqrt(pG),
      nD = this.dyb.n * 0.8,
      knirk = kulde * Math.max(0, 1 - v / 5) * Math.min(1, tryk) * (0.25 * Math.min(1, v) + vrid);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 5; j++) a[j] += d[j];
      // bakken under skien, læst med den fart, han kører
      const b = this.b1.trin(s3) * 0.5 + this.b2.trin(s4) * 0.6,
        ujaevn = 1 + buler * b;
      let stoed = 0;
      if ((this.r1 += s1) >= 1) {
        this.r1 -= 1 + 0.08 * hvid();
        this.e1 = fr1 * (0.45 + 0.55 * slump());
        stoed += this.e1 * a[1] * 2.2;
      }
      if ((this.r2 += s2) >= 1) {
        this.r2 -= 1 + 0.06 * hvid();
        this.e2 = fr2 * (0.6 + 0.4 * slump());
        stoed += this.e2 * (a[0] + a[1]) * 5;
      }
      this.e1 *= f1;
      this.e2 *= f2;
      // kanten bider, til den har samlet nok, og så slipper den i et ryk
      if ((this.vej += skrid * dt) > this.bid) {
        this.vej = 0;
        this.bid = 0.022 + 0.085 * slump() ** 1.6;
        this.ryk = 0.5 + 1.1 * slump();
        stoed += this.ryk * riv * 0.5;
      }
      this.ryk *= doed;
      const am = ujaevn * (0.54 + 0.95 * this.e1 + 4 * this.e2),
        hug = am * (ren + (1 - ren) * (0.45 + 1.2 * this.ryk)),
        u = slump();
      let x = hvid() * 0.45,
        y = 0,
        z = 0;
      if (u < pF) x += brud() * nF;
      else if (u < pF + pM) y = brud() * nM;
      else if (u < pF + pM + pG) z = brud() * nG;
      const g = z * a[2] * hug;
      let s =
        this.fin.baand(x * (0.55 * a[0] * hug + a[4])) +
        this.mel.baand(y * a[1] * hug) +
        this.grov.baand(g) +
        k0.baand(g * k0.n * 0.26 + stoed * k0.i * 0.1) +
        k1.baand(g * k1.n * 0.22 + stoed * k1.i * 0.12) +
        k2.baand(g * k2.n * 0.12 + stoed * k2.i * 0.14);
      if (a[3] > 1e-5) s += this.dyb.lav(hvid() * nD) * a[3] * (0.75 + 0.5 * this.b3.trin(7 * dt));
      ud[i] = s / (1 + 0.8 * Math.abs(s)); // sneen falder sammen under et stort brud, så det bliver ikke ved med at vokse
    }
    if (knirk > 0.01) this.#knirk(knirk, v, ud, n);
    return true;
  }
  /** Meget kold sne skriger, når den bliver trykket sammen langsomt: kornene hænger fast og slipper mange hundrede gange i sekundet. */
  #knirk(k, v, ud, n) {
    this.kf ??= [new Filter(760, 9), new Filter(1430, 11), new Filter(2350, 9)];
    this.kv ??= new Vandring();
    this.kp ??= 0;
    const [a, b, c] = this.kf,
      g = Math.max(0, this.kv.trin((9 * n) / HZ)) ** 2 * k * 0.12,
      f = (150 + 70 * v + 60 * this.kv.b) / HZ;
    for (let i = 0; i < n; i++) {
      let x = 0;
      if ((this.kp += f) >= 1) {
        this.kp -= 1 + 0.2 * hvid();
        x = g * (0.6 + 0.4 * slump());
      }
      ud[i] += a.baand(x * a.i) + b.baand(x * b.i * 0.7) + c.baand(x * c.i * 0.35);
    }
  }
}

/** Et frit rørs toner ligger ikke i hele tal, og derfor klinger det af metal. En kasse har få toner tæt på hinanden, og de dør med det samme. [forhold, styrke, hvor længe] */
const ROER = [[1, 0.5, 34], [2.76, 1, 70], [5.4, 0.8, 90], [8.93, 0.55, 90], [13.34, 0.35, 80], [18.6, 0.2, 70]], // prettier-ignore
  KASSE = [[1, 1, 5], [1.63, 0.8, 6], [2.41, 0.5, 6], [3.9, 0.3, 6]]; // prettier-ignore
/** Den dybeste tone i et rail på l meter. sted = hvor langt han er nået, 0-1: det stykke, der er tilbage foran ham, bliver kortere, og så stiger tonen. */
export const grundtone = (kasse, l, sted) =>
  236 * klem(Math.sqrt(9 / Math.max(2, l)), 0.75, 1.5) * (kasse ? 0.9 + 0.3 * sted : 1 + 0.75 * sted ** 1.4);

/** Skiene på et rail: et skarpt skrab mod stål eller et blødt sus mod plast, og det, de glider på, synger med. */
class Rail {
  constructor() {
    this.fin = new Filter(5200, 0.6);
    this.mel = new Filter(1500, 0.8);
    this.toner = Array.from({ length: 6 }, () => new Filter());
    this.rys = new Vandring();
    this.g = this.efter = 0;
    this.kasse = false;
  }
  blok(ud, n) {
    const paa = q[P.rail];
    if (paa > 0.5) this.efter = HZ;
    else if ((this.efter -= n) < 0) return false;
    if (paa > 0.5) this.kasse = paa > 1.5;
    const { kasse, fin, mel, toner } = this,
      v = q[P.railV],
      rate = q[P.rate],
      pt = 0.5 + 0.5 * rate,
      vil = paa > 0.5 ? klem(0.35 + q[P.railN] / 1100, 0.3, 1.5) ** 0.7 * klem(v / 14, 0.04, 1.2) : 0,
      dg = (vil - this.g) / n,
      l = q[P.railFrem] + q[P.railBag],
      f0 = grundtone(kasse, l, l > 0.5 ? q[P.railBag] / l : 0) * pt,
      T = kasse ? KASSE : ROER,
      p = klem(((900 + 420 * v) * rate) / HZ, 1e-4, 0.5),
      af = kasse ? 0.022 : 0.05,
      am = kasse ? 0.075 : 0.02,
      at = kasse ? 0.042 : 0.045;
    fin.saet((kasse ? 2600 + 50 * v : 5200 + 120 * v) * pt, 0.6);
    mel.saet((kasse ? 760 + 20 * v : 2100 + 40 * v) * pt, 0.7);
    for (let k = 0; k < T.length; k++) toner[k].saet(f0 * T[k][0], T[k][2]);
    const nF = fin.n / Math.sqrt(p);
    for (let i = 0; i < n; i++) {
      this.g += dg;
      const g = this.g * (0.8 + 0.4 * this.rys.trin((26 * rate) / HZ)),
        w = hvid() * g;
      let s = fin.baand((hvid() * fin.n * 0.6 + (slump() < p ? brud() * nF : 0)) * g) * af + mel.baand(w * mel.n) * am;
      for (let k = 0; k < T.length; k++) s += toner[k].baand(w * toner[k].n) * T[k][1] * at;
      ud[i] = s;
    }
    return true;
  }
}

/** Vinden om hovedet. Hvert øre har sine egne hvirvler, og et vindstød er både højere og lysere, for det er luft, der løber hurtigere. */
class Vind {
  constructor() {
    this.rod = [new Vandring(), new Vandring()];
    this.oer = [-1, 1].map((s) => ({
      s,
      bund: new Filter(90, 0.6),
      krop: new Filter(380, 0.5),
      top: new Filter(2600, 0.5),
      floejt: new Filter(1100, 9),
      t: [new Vandring(), new Vandring(), new Vandring()],
      a: new Float64Array(4),
      e: new Float64Array(4),
      dyb: 0,
    }));
    this.skov = [new Filter(620, 0.45), new Filter(620, 0.45)];
    this.naale = [new Filter(2100, 0.5), new Filter(2100, 0.5)];
    this.sus = [new Vandring(), new Vandring()];
    this.forbi = [new Filter(900, 0.6), new Filter(900, 0.6)];
    this.sa = new Float64Array(6);
  }
  blok(V, H, n, duk) {
    const rate = q[P.rate],
      pt = 0.45 + 0.55 * rate,
      b = (n / HZ) * rate,
      fart = q[P.vind],
      dyb = 1 - Math.exp((-TAU * 70) / HZ),
      f1 = this.rod[0].trin(0.55 * b),
      f2 = this.rod[1].trin((1.5 + fart * 0.09) * b);
    for (let k = 0; k < 2; k++) {
      const O = this.oer[k],
        ud = k ? H : V,
        t =
          f1 * 0.35 + f2 * 0.3 + O.t[0].trin((1 + fart * 0.1) * b) * 0.3 + O.t[1].trin((3.5 + fart * 0.32) * b) * 0.34,
        // øret, der vender ind i vinden, får mest
        u = Math.max(0, fart * (0.94 + 0.2 * O.s * q[P.vindSide] + 0.08 * q[P.vindFra]) * (1 + 0.42 * t)),
        U = u / 20,
        kk = q[P.vindK] * (1 - duk) * pt,
        { a, e } = O,
        m0 = 0.06 * U ** 1.9 * kk,
        m1 = 0.21 * U ** 1.8 * kk,
        m2 = 0.044 * U ** 2.8 * kk,
        m3 = 0.0042 * U ** 3 * kk;
      e[0] = (m0 - a[0]) / n;
      e[1] = (m1 - a[1]) / n;
      e[2] = (m2 - a[2]) / n;
      e[3] = (m3 - a[3]) / n;
      O.bund.saet((60 + 3 * u) * pt, 0.6);
      O.krop.saet((130 + 15 * u) * pt, 0.55);
      O.top.saet((800 + 80 * u) * pt, 0.5);
      O.floejt.saet((640 + 26 * u + 90 * O.t[2].trin(0.8 * b)) * pt, 7);
      const nb = O.bund.n * 0.8,
        nk = O.krop.n * 0.9,
        nt = O.top.n,
        nf = O.floejt.n;
      for (let i = 0; i < n; i++) {
        a[0] += e[0];
        a[1] += e[1];
        a[2] += e[2];
        a[3] += e[3];
        const w = hvid(),
          s =
            O.bund.lav(w * nb) * a[0] +
            O.krop.lav(w * nk) * a[1] +
            O.top.baand(hvid() * nt) * a[2] +
            O.floejt.baand(w * nf) * a[3];
        // det allerdybeste mærkes ikke i en høretelefon. Det tager bare pladsen fra et nedslag
        O.dyb += (s - O.dyb) * dyb;
        ud[i] += s - O.dyb;
      }
    }
    this.#skov(V, H, n, b, duk);
  }
  /** Suset i granerne, fra den side de står, og det, der farer forbi øret: stammer, master og vægge kaster vinden tilbage. */
  #skov(V, H, n, b, duk) {
    const sa = this.sa,
      bl = q[P.blaest],
      op = (1 + 0.9 * q[P.aaben]) * (1 - duk);
    for (let k = 0; k < 2; k++) {
      const ud = k ? H : V,
        s = this.sus[k].trin(0.35 * b),
        m = (k ? q[P.skovH] : q[P.skovV]) * (0.35 + 0.65 * bl) * (1 + 0.5 * s) * 0.017 * op,
        fb = k ? q[P.forbiH] : q[P.forbiV],
        mf = fb * 0.16 * Math.min(1.6, q[P.vind] / 16) ** 1.6 * (1 - duk),
        d0 = (m - sa[k]) / n,
        d1 = (mf - sa[2 + k]) / n,
        S = this.skov[k],
        N = this.naale[k],
        F = this.forbi[k];
      S.saet(420 + 260 * bl + 130 * s, 0.42);
      N.saet(1700 + 700 * bl + 300 * s, 0.5);
      F.saet(420 + 1300 * fb, 0.55);
      if (m + sa[k] + mf + sa[2 + k] < 2e-6) continue;
      const ns = S.n,
        nn = N.n * 0.34,
        nf = F.n;
      for (let i = 0; i < n; i++) {
        sa[k] += d0;
        sa[2 + k] += d1;
        const w = hvid();
        ud[i] += (S.baand(w * ns) + N.baand(hvid() * nn)) * sa[k] + F.baand(w * nf) * sa[2 + k];
      }
    }
  }
}

/** Jakken og bukserne. Stoffet slår i vinden som et flag: det fyldes, smælder og fyldes igen. Arme og ben gnider nylon mod nylon. */
class Toej {
  constructor() {
    this.p = [0, 1].map(() => ({
      f: slump(),
      e: 0,
      s: 0,
      krop: new Filter(700, 0.5),
      top: new Filter(2600, 0.5),
      gnid: new Filter(3600, 0.8),
      a: new Float64Array(2),
      w: new Vandring(),
    }));
  }
  blok(V, H, n, duk) {
    const rate = q[P.rate],
      pt = 0.5 + 0.5 * rate,
      u = q[P.vind] * (1 + 0.25 * this.p[0].w.b),
      styrke = q[P.toej] * (u / 18) ** 1.9 * 0.3 * (0.35 + 0.65 * q[P.vindK]) * (1 - duk * 0.6);
    for (let k = 0; k < 2; k++) {
      const O = this.p[k],
        ud = k ? H : V,
        w = O.w.trin((2.2 * n * rate) / HZ),
        hz = (4 + 0.62 * u) * (1 + 0.3 * w) * rate,
        arm = Math.min(9, (k ? q[P.armH] : q[P.armV]) + 0.6 * q[P.ben]),
        g = arm ** 1.3 * 0.0013 * (0.5 + q[P.naer]) * pt,
        d0 = (styrke - O.a[0]) / n,
        d1 = (g - O.a[1]) / n,
        doed = dael((0.02 + 0.09 / (1 + u * 0.3)) / Math.max(0.2, rate)),
        nk = O.krop.n,
        nt = O.top.n,
        ng = O.gnid.n;
      O.krop.saet((330 + 17 * u) * pt, 0.6);
      O.top.saet((1300 + 45 * u) * pt, 0.6);
      for (let i = 0; i < n; i++) {
        if ((O.f += hz / HZ) >= 1) {
          O.f -= 1 + 0.45 * hvid();
          O.s = 0.25 + 0.75 * slump() ** 1.5; // hvert smæld har sin egen styrke
        }
        O.e = O.e * doed + O.s * (1 - doed) * 6;
        O.s *= 0.996;
        O.a[0] += d0;
        O.a[1] += d1;
        const x = hvid(),
          e = Math.min(1.5, O.e) * O.a[0];
        ud[i] += O.krop.baand(x * nk) * e * 0.85 + O.top.baand(x * nt) * e * e * 0.55 + O.gnid.baand(x * ng) * O.a[1];
      }
    }
  }
}

/** Åndedrættet: luft gennem en åben mund. Kun luft, aldrig stemme. */
class Aande {
  constructor() {
    this.ud = [new Filter(560, 2.2), new Filter(1420, 3), new Filter(2700, 3)];
    this.ind = [new Filter(980, 2), new Filter(2100, 2.6), new Filter(4100, 2)];
    this.a = this.b = 0;
    this.w = new Vandring();
  }
  blok(V, H, n) {
    const k = 0.05 * (0.3 + q[P.naer]),
      mu = q[P.ud] ** 1.5 * k * 1.5,
      mi = q[P.ind] ** 1.5 * k * 0.8;
    if (mu + mi + this.a + this.b < 1e-5) return;
    const da = (mu - this.a) / n,
      db = (mi - this.b) / n,
      [u1, u2, u3] = this.ud,
      [i1, i2, i3] = this.ind;
    for (let i = 0; i < n; i++) {
      this.a += da;
      this.b += db;
      const x = hvid(),
        r = 1 + 0.35 * this.w.trin(30 / HZ),
        s =
          (u1.baand(x * u1.n) + u2.baand(x * u2.n) * 0.62 + u3.baand(x * u3.n) * 0.3) * this.a * r +
          (i1.baand(x * i1.n) * 0.6 + i2.baand(x * i2.n) * 0.7 + i3.baand(x * i3.n) * 0.4) * this.b;
      V[i] += s;
      H[i] += s;
    }
  }
}

/**
 * Et enkelt slag: en tone, der kan falde, og et støjstød gennem et filter, som begge dør ud. korn under 1 gør støjen til enkelte knas.
 * vent = sekunder, før det begynder. ekko = hvor meget der når ud til dalens sider.
 */
class Slag {
  constructor() {
    this.fil = new Filter();
    this.i = 1e9;
    this.til = 0;
  }
  saet({
    vent = 0,
    f = 0,
    f1 = f,
    glid = 0.05,
    a = 0,
    ta = 0.1,
    s = 0,
    ts = 0.05,
    fs = 1500,
    fs1 = fs,
    k = 0.8,
    korn = 1,
    op = 0.0015,
    side = 0,
    ekko = 0,
    hale = 7, // så mange gange skal den dø ud, før den ikke regnes mere
  }) {
    const pt = 0.5 + 0.5 * q[P.rate];
    this.i = -Math.round(vent * HZ);
    this.til = Math.round((Math.max(a ? ta : 0, s ? ts : 0) * hale * HZ) / pt);
    this.fas = 0;
    this.f = ((f * pt) / HZ) * TAU;
    this.f1 = ((f1 * pt) / HZ) * TAU;
    this.gl = 1 - dael(glid / pt);
    this.a = a;
    this.da = dael(ta / pt);
    this.s = s;
    this.ds = dael(ts / pt);
    this.fs = fs * pt;
    this.fs1 = fs1 * pt;
    this.ts = ts / pt;
    this.k = k;
    this.korn = korn;
    this.kg = 1 / Math.sqrt(korn);
    this.op = 0;
    this.dop = 1 / Math.max(1, op * HZ);
    this.v = Math.cos(((side + 1) * Math.PI) / 4);
    this.h = Math.sin(((side + 1) * Math.PI) / 4);
    this.ekko = ekko;
    this.fil.a = this.fil.b = 0;
    this.fil.saet(this.fs, k);
  }
  blok(V, H, E, n) {
    if (this.i >= this.til) return;
    const { fil } = this;
    if (this.s && this.i > 0) fil.saet(this.fs1 + (this.fs - this.fs1) * Math.exp(-this.i / (this.ts * HZ)), this.k);
    const nn = fil.n * this.kg;
    for (let i = 0; i < n; i++) {
      if (++this.i <= 0) continue;
      let y = 0;
      if (this.op < 1) this.op = Math.min(1, this.op + this.dop);
      if (this.a) {
        this.f += (this.f1 - this.f) * this.gl;
        this.fas += this.f;
        y = Math.sin(this.fas) * this.a;
        this.a *= this.da;
      }
      if (this.s) {
        const x = this.korn >= 1 || slump() < this.korn ? hvid() * 1.7 * nn : 0;
        y += fil.baand(x) * this.s;
        this.s *= this.ds;
      }
      y *= this.op;
      V[i] += y * this.v;
      H[i] += y * this.h;
      E[i] += y * this.ekko;
    }
  }
}

// bindingen klikker to gange, og to ski mod hinanden har hver deres egne toner. [sekunder, styrke] og [Hz, styrke]
const BINDING = [[0, 1], [0.021, 0.7]], // prettier-ignore
  TRAEK = [[318, 0.09], [742, 0.07], [1510, 0.045], [2870, 0.02]], // prettier-ignore
  KLASK = [[204, 0.24], [467, 0.17], [905, 0.08]]; // prettier-ignore

/** Alt, der kommer fra rytteren. */
class Rytter {
  constructor() {
    this.sne = [new Sne(0.97), new Sne(1.04)];
    this.rail = new Rail();
    this.vind = new Vind();
    this.toej = new Toej();
    this.aande = new Aande();
    this.slag = Array.from({ length: 72 }, () => new Slag()); // to ski og en krop på én gang
    this.nr = 0;
    this.m = new Float32Array(128);
    this.duk = 0; // et hårdt nedslag dækker alt andet et øjeblik
    this.sus = 1; // og bagefter bygger hvislen fra skiene sig op igen
    this.bred = [0.0067, 0.0083, 0.0059].map((s) => new Spreder(s, 0.55));
    this.lyd = 0;
    this.g = 1;
    this.lp = [0, 0];
  }
  spil(o) {
    this.slag[this.nr].saet(o);
    this.nr = (this.nr + 1) % this.slag.length;
  }
  blok(V, H, E, n) {
    const { m } = this,
      vil = q[P.tavs] ? 0 : 1;
    V.fill(0);
    H.fill(0);
    E.fill(0);
    if (!vil && this.lyd < 1e-4) {
      if (this.lyd) for (const s of this.slag) s.i = s.til; // et halvt slag skal ikke høres, når der bliver lukket op igen
      this.lyd = 0;
      return;
    }
    if (m.length < n) this.m = new Float32Array(n);
    nedslag = this.duk *= Math.exp(-n / (HZ * 0.28));
    const sus = this.sus;
    this.sus += (1 - sus) * (1 - Math.exp(-n / (HZ * 0.2)));
    for (let k = 0; k < 2; k++) {
      const o = P.ski + k * 10;
      if (this.sne[k].blok(o, m, n)) this.#panorer(m, V, H, E, n, q[o + 6], 0.05, this.bred[k], sus, this.sus);
    }
    if (this.rail.blok(m, n)) this.#panorer(m, V, H, E, n, q[P.side], 0.16, this.bred[2], 1, 1);
    this.toej.blok(V, H, n, this.duk);
    this.aande.blok(V, H, n);
    if (q[P.skred] > 0.05) this.#skred(q[P.skred], V, H, n);
    for (const s of this.slag) s.blok(V, H, E, n);
    this.#afstand(V, H, E, n);
    this.vind.blok(V, H, n, this.duk); // den er ved øret og ikke ved ham
    if (q[P.rate] < 0.95) this.#langsomt(V, H, E, n, 1 - q[P.rate]);
    const dl = 1 - Math.exp(-1 / (HZ * (vil ? 0.012 : 0.03)));
    for (let i = 0; i < n; i++) {
      this.lyd += (vil - this.lyd) * dl;
      V[i] *= this.lyd;
      H[i] *= this.lyd;
      E[i] *= this.lyd;
    }
  }
  /** I slowmotion bliver alt dybere, og rummet breder sig: forskellen mellem siderne vokser, og mere når ud i dalen. */
  #langsomt(V, H, E, n, k) {
    for (let i = 0; i < n; i++) {
      const m = (V[i] + H[i]) * 0.5,
        s = (V[i] - H[i]) * 0.5 * (1 + 1.5 * k);
      V[i] = (m + s) * (1 - 0.2 * k);
      H[i] = (m - s) * (1 - 0.2 * k);
      E[i] *= 1 + 1.2 * k;
    }
  }
  /** Står kameraet et andet sted end lige bag ham, hører man ham på afstand: svagere, og med mindre diskant. */
  #afstand(V, H, E, n) {
    const d = Math.max(0, q[P.afst] - 6),
      dg = (6 / (6 + d) - this.g) / n,
      k = 1 - Math.exp((-TAU * (20000 / (1 + d / 45))) / HZ),
      { lp } = this;
    for (let i = 0; i < n; i++) {
      this.g += dg;
      lp[0] += (V[i] * this.g - lp[0]) * k;
      lp[1] += (H[i] * this.g - lp[1]) * k;
      V[i] = lp[0];
      H[i] = lp[1];
      E[i] *= this.g;
    }
  }
  /** Lægger en lyd ud fra det sted, den står. bred spreder den: det samme lægges til i den ene side og trækkes fra i den anden, så den fylder uden at flytte sig. */
  #panorer(m, V, H, E, n, side, ekko, bred, fra, til) {
    const a = ((klem(side, -1, 1) + 1) * Math.PI) / 4,
      v = Math.cos(a) * 1.2,
      h = Math.sin(a) * 1.2,
      dg = (til - fra) / n;
    for (let i = 0; i < n; i++) {
      const x = m[i] * (fra += dg),
        b = bred.trin(x) * 0.4;
      V[i] += x * v + b;
      H[i] += x * h - b;
      E[i] += x * ekko;
    }
  }
  /** En krop, der glider på maven gennem sneen: dæmpet brus og klumper, der ruller med. */
  #skred(v, V, H, n) {
    this.sk ??= [new Filter(330, 0.6), new Filter(1300, 0.6), new Vandring()];
    const [a, b, w] = this.sk,
      U = Math.min(1.5, v / 10),
      g = 0.055 * U ** 1.2 * (0.7 + 0.5 * w.trin((9 * n) / HZ)),
      p = (300 + 90 * v) / HZ;
    a.saet(170 + 26 * v, 0.6);
    b.saet(800 + 60 * v, 0.6);
    for (let i = 0; i < n; i++) {
      const s =
        a.baand(hvid() * a.n) * g + (slump() < p ? b.baand((brud() * b.n) / Math.sqrt(p)) : b.baand(0)) * g * 0.5;
      V[i] += s;
      H[i] += s;
    }
  }

  haendelse(type, k, side, x, y, z = 0, w = 0.5) {
    const S = (o) => this.spil({ side, ...o }),
      r = slump;
    if (type === H.land) this.#land(k, side, x, y, z, w);
    else if (type === H.ned) this.#ned(k, side, x, y, z, w);
    else if (type === H.pop) {
      // skien retter sig ud og slipper sneen
      S({ f: 170, f1: 88, glid: 0.03, a: 0.09 + 0.12 * k, ta: 0.035 });
      S({ s: 0.05 + 0.08 * k, fs: 1300, fs1: 3400, ts: 0.03, op: 0.006 });
      for (const f of [243, 552]) S({ f, a: 0.03 + 0.03 * k, ta: 0.05 });
      S({ vent: 0.03, s: 0.03 + 0.05 * k, fs: 4200, ts: 0.12, korn: 0.12, op: 0.02 });
    } else if (type === H.greb) {
      // en handske mod en ski: dæmpet klap, og skien svarer
      S({ s: 0.26, fs: 850, fs1: 420, ts: 0.016, k: 0.7 });
      S({ f: 190, f1: 150, a: 0.12, ta: 0.03 });
      for (const f of [327, 713]) S({ f: f * (0.97 + 0.06 * r()), a: 0.045, ta: 0.06 });
      S({ vent: 0.02, s: 0.035, fs: 3800, ts: 0.05, op: 0.01 });
    } else if (type === H.railPaa || type === H.kassePaa) this.#paa(type === H.railPaa, k, side, x);
    else if (type === H.railAf) {
      // røret slipper og synger videre alene, og skiene smækker ud
      S({ s: 0.12 + 0.1 * k, fs: 2100, ts: 0.012, k: 1.2 });
      for (const f of [221, 498]) S({ f, a: 0.06 + 0.06 * k, ta: 0.05 });
      if (!this.rail.kasse)
        for (const [i, [r, g]] of ROER.entries())
          S({ f: grundtone(false, x, 1) * r, a: 0.05 * g, ta: 0.38 / (1 + i * 0.55), ekko: 0.5 });
    } else if (type === H.krop) this.#krop(k, side, x);
    else if (type === H.binding) {
      // en fjeder og en hæl af stål
      for (const [v, g] of BINDING) {
        S({ vent: v, s: 0.42 * g, fs: 2900, ts: 0.006, k: 2.5, ekko: 0.3 });
        for (const f of [1420, 2630, 3910]) S({ vent: v, f: f * (1 + 0.02 * r()), a: 0.07 * g, ta: 0.022 });
      }
      S({ f: 260, f1: 170, a: 0.2, ta: 0.03 });
    } else if (type === H.klap) {
      // to ski mod hinanden i luften: trækerne og stålkant
      S({ s: 0.11 * k, fs: 1900, ts: 0.007, k: 1.3, ekko: 0.2 });
      for (const [f, a] of TRAEK) S({ f: f * (0.96 + 0.08 * r()), a: a * k, ta: 0.045 - f * 8e-6, ekko: 0.2 });
    } else if (type === H.spaende) S({ s: 0.05 * k, fs: 4300 + 1500 * r(), ts: 0.005, k: 5 });
    else if (type === H.knirk) {
      // plast mod plast i støvlens led
      const f = 290 + 260 * r();
      for (let i = 0; i < 5; i++)
        S({ vent: i * (0.011 + 0.006 * r()), s: 0.035 * k, fs: f * (1 + i * 0.05), ts: 0.007, k: 7 });
    } else if (type === H.dask) {
      // snuden rammer først og klasker, og så knaser sneen under den
      S({ s: 0.24 * k, fs: 1050, fs1: 620, ts: 0.011, k: 0.8, ekko: 0.5 });
      for (const f of [204, 467, 905]) S({ f: f * (0.98 + 0.04 * r()), a: (22 * k) / f, ta: 0.032, ekko: 0.3 });
      S({ vent: 0.006, s: 0.16 * k, fs: 1500, fs1: 680, ts: 0.05, k: 0.6, korn: 0.3, op: 0.003 });
    }
  }

  /**
   * Én ski mod sneen. k = så meget sprang kraften under den lige nu, kant = står den på kanten, plet = hård sne (0) eller kørt op (1),
   * foerst = den rører kun lige. Så ingen landing er ens: skiene rammer hver for sig, i den takt kræfterne fortæller, og hver med sin egen klang.
   */
  #ned(k, side, kant, plet, pudder, foerst) {
    const S = (o) => this.spil({ side, ...o }),
      r = slump,
      k7 = k ** 0.8,
      bl = 1 - 0.75 * pudder,
      fs = (1.22 - 0.44 * plet + 0.16 * kant) * (1 - 0.2 * pudder) * (0.97 + 0.06 * r()), // hård sne er lys og kort. Kørt sne er dyb og lang
      fk = (1 + 0.25 * kant) * (1.12 - 0.24 * plet), // en ski på kant er stivere end en, der ligger fladt
      ts = 0.65 + 0.75 * plet;
    // sneen pakkes under den
    S({ s: (0.04 + 0.34 * k7) * (0.6 + 0.8 * plet), fs: 820 * fs, fs1: 360 * fs, ts: (0.05 + 0.09 * k) * ts, k: 0.6, korn: 0.2 + 0.2 * k, op: 0.003, ekko: 0.4 }); // prettier-ignore
    S({ vent: 0.004, s: (0.02 + 0.11 * k7) * (1.5 - plet), fs: 2500 * fs, fs1: 1200 * fs, ts: (0.05 + 0.13 * k) * ts, k: 0.5, korn: 0.4, op: 0.012 }); // prettier-ignore
    // ligger den fladt, klasker sålen. Står den på kanten, river den en rille op
    const kl = (1 - 0.9 * kant) * bl * (0.08 + 0.62 * k) * (foerst ? 0.5 : 1);
    S({ s: 0.34 * kl, fs: 1200 * fk, ts: 0.0085, k: 0.9, ekko: 1 });
    for (const [f, a] of KLASK) S({ f: f * fk * (0.99 + 0.02 * r()), a: a * kl, ta: 0.034 - 0.012 * kant, ekko: 0.4 });
    if (kant > 0.08) S({ vent: 0.003, s: 0.38 * kant * k7, fs: 3500 * fs, fs1: 1800 * fs, ts: 0.05 + 0.11 * kant, k: 0.7, korn: 0.22, op: 0.006, ekko: 0.2 }); // prettier-ignore
  }

  /**
   * Kroppen, der bliver bremset. k = farten vinkelret ind i sneen (1 = 8,5 m/s), fladt = hele skien på én gang, pudder = løs sne under ham,
   * laen = vægten frem (1) eller tilbage (-1), plet = hård (0) eller kørt sne (1).
   * Et godt: et dybt, blødt tryk og sne, der skubbes væk. Et hårdt: støvlerne bunder, og det hele rasler.
   */
  #land(k, side, fladt, pudder, laen, plet) {
    const S = (o) => this.spil({ side, ...o }),
      r = slump,
      bl = 1 - 0.75 * pudder,
      h = klem((k - 0.58) / 0.4, 0, 1), // hvor ondt det gør
      k7 = k ** 0.8,
      fb = (1 + 0.2 * laen) * (1.08 - 0.16 * plet), // står han frem i støvlerne, er han stiv og kort i klangen. Hænger han bagud, er den dyb og lang
      tb = (1 - 0.3 * laen) * (0.85 + 0.35 * plet);
    // trykket: en tung krop, der bliver bremset af benene
    S({ side: 0, f: 78 * fb, f1: 43 * fb, glid: 0.055, a: (0.07 + 0.5 * k7) * (1 - 0.3 * laen), ta: (0.08 + 0.1 * k) * tb, op: 0.005, ekko: 0.4 }); // prettier-ignore
    S({ side: 0, f: (172 - 24 * k) * fb, f1: 96 * fb, glid: 0.035, a: (0.06 + 0.36 * k7) * bl * (0.75 + 0.35 * fladt) * (1 + 0.4 * laen), ta: (0.05 + 0.04 * k) * tb, op: 0.003, ekko: 0.8 }); // prettier-ignore
    S({ side: 0, s: 0.04 + 0.27 * k7, fs: 290 * fb, fs1: 170 * fb, ts: (0.055 + 0.06 * k) * tb, k: 0.7, op: 0.004, ekko: 0.6 }); // prettier-ignore
    // hænger han bagud, sætter han sig ned på halerne lige efter
    if (laen < -0.15) S({ side: 0, vent: 0.075 - 0.03 * laen, f: 128, f1: 70, glid: 0.04, a: -0.34 * laen * k7, ta: 0.075, op: 0.006, ekko: 0.4 }); // prettier-ignore
    if (h > 0.02) {
      // for fladt: knæene bunder, støvlerne slår igennem, og det kommer lige efter
      S({ vent: 0.032, side: 0, f: 205, f1: 98, glid: 0.022, a: 0.5 * h, ta: 0.045, ekko: 0.8 });
      S({ vent: 0.034, s: 0.4 * h, fs: 620, fs1: 260, ts: 0.032, k: 0.8, ekko: 0.7 });
    }
    // bindinger, spænder og bremser rasler efter
    for (let i = 0; i < 2 + 5 * k; i++)
      S({ side: side + hvid() * 0.4, vent: 0.014 + 0.12 * r() ** 1.4, s: (0.006 + 0.034 * k * r()) * bl, fs: 2100 + 3600 * r(), ts: 0.004 + 0.007 * r(), k: 5 }); // prettier-ignore
    // og sneen, han smed op, falder ned igen
    for (const s of [-1, 1])
      S({
        side: s * 0.6,
        vent: 0.09 + 0.05 * r(),
        s: 0.008 + 0.03 * k,
        fs: 4600,
        fs1: 3200,
        ts: 0.16 + 0.2 * k,
        k: 0.5,
        korn: 0.08,
        op: 0.09,
      });
    this.duk = Math.max(this.duk, 0.75 * k7 * bl);
    this.sus = Math.min(this.sus, 1 - 0.8 * Math.min(1, k7));
  }
  /** Ned på et rail: stål klinger, en kasse siger et hult dunk. laengde (m) stemmer røret. */
  #paa(staal, k, side, laengde) {
    const S = (o) => this.spil({ side, ...o }),
      a = 0.35 + 0.65 * k;
    S({ s: 0.34 * a, fs: staal ? 2600 : 1200, ts: staal ? 0.007 : 0.012, k: 1, ekko: 0.6 });
    S({ side: 0, f: staal ? 128 : 112, f1: 66, a: 0.34 * a, ta: staal ? 0.05 : 0.075, ekko: 0.4 });
    const f = grundtone(!staal, laengde || 9, 0);
    for (const [i, [r, g]] of (staal ? ROER : KASSE).entries())
      S({
        f: f * r * (0.995 + 0.01 * slump()),
        a: g * a * 0.12,
        ta: (staal ? 0.42 : 0.085) / (1 + i * 0.55),
        ekko: staal ? 0.5 : 0.3,
      });
  }
  #krop(k, side, slags) {
    const S = (o) => this.spil({ side, ...o });
    if (slags === 2) {
      // hjelmen er en skal: kort og hul
      S({ s: 0.3 * k, fs: 1150, ts: 0.007, k: 1.2, ekko: 0.4 });
      for (const [f, a] of [[318, 0.3], [690, 0.18], [1240, 0.08]]) S({ f, a: a * k, ta: 0.022, ekko: 0.3 }); // prettier-ignore
    } else S({ side: side * 0.5, f: slags ? 104 : 150, f1: slags ? 46 : 84, glid: 0.04, a: (slags ? 0.62 : 0.2) * k, ta: slags ? 0.085 : 0.045, op: 0.003, ekko: 0.4 }); // prettier-ignore
    S({
      s: (slags ? 0.5 : 0.3) * k,
      fs: slags ? 620 : 980,
      fs1: 260,
      ts: 0.05 + 0.05 * k,
      k: 0.6,
      korn: 0.35,
      op: 0.003,
      ekko: 0.2,
    });
    S({ vent: 0.01, s: 0.12 * k, fs: 2700, fs1: 1500, ts: 0.09 + 0.08 * k, k: 0.5, korn: 0.4, op: 0.012 });
    this.duk = Math.max(this.duk, 0.45 * k);
  }
}

/** Et stykke forsinkelse med en længde, der står fast. */
class Linje {
  constructor(s) {
    this.d = Math.max(1, Math.round(s * HZ));
    this.b = new Float32Array(this.d);
    this.i = 0;
  }
  ud() {
    return this.b[this.i];
  }
  ind(x) {
    this.b[this.i] = x;
    if (++this.i >= this.d) this.i = 0;
  }
}
/** Spreder en lyd ud i tid uden at ændre dens klang. */
class Spreder extends Linje {
  constructor(s, g) {
    super(s);
    this.g = g;
  }
  trin(x) {
    const y = this.ud(),
      v = x - y * this.g;
    this.ind(v);
    return y + v * this.g;
  }
}

/**
 * Rummet. Sne suger lyd, så der er næsten intet lige omkring ham. Kun en høj væg af sne ved siden af kaster noget tilbage, og det er dybt og hult.
 * Langt væk svarer dalens sider: få ekkoer efter 0,4-2 s, hver mørkere og mere udvasket end den før, for lyden har været længere undervejs.
 */
class Dal {
  constructor() {
    this.led = [0.43, 0.29, 0.37, 0.41, 0.46].map((s, i) => ({
      l: new Linje(s),
      a: new Spreder(0.0113 + i * 0.0047, 0.6),
      b: new Spreder(0.0291 + i * 0.0089, 0.6),
      lp: new Filter([3200, 2500, 1900, 1500, 1200][i], 0.5),
      g: [0.6, 0.46, 0.36, 0.27, 0.2][i],
      side: [-0.75, 0.8, -0.35, 0.55, -0.6][i],
    }));
    this.top = new Filter(300, 0.6); // det dybeste kommer ikke tilbage
    this.naer = [new Float32Array(4096), new Float32Array(4096)];
    this.i = 0;
    this.dn = [900, 900];
    this.nl = [new Filter(900, 0.6), new Filter(900, 0.6)];
    this.ng = [0, 0];
    this.rum = [0.0311, 0.0373, 0.0437, 0.0529].map((s) => new Linje(s));
    this.rl = [0, 0, 0, 0];
    this.stille = 0;
  }
  /** ind = det, der sendes til rummet. V og H lægges oven i. */
  blok(ind, V, H, n) {
    let top = 0;
    for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(ind[i]));
    this.stille = top > 1e-5 ? 0 : this.stille + n;
    if (this.stille > HZ * 4) return;
    const { led, rum, rl, naer } = this,
      skov = klem((q[P.skovV] + q[P.skovH]) * 0.5, 0, 1),
      fb = 0.6 - 0.16 * skov, // skoven er tør
      vaad = 0.2 - 0.1 * skov,
      dm = [0, 0],
      dg = [0, 0];
    for (let k = 0; k < 2; k++) {
      // lyden går ud til væggen og hjem igen
      const m = klem((2 * q[P.vaegVm + k] * HZ) / 343, 60, 4000);
      dm[k] = (m - this.dn[k]) / n;
      dg[k] = (q[P.vaegV + k] * 1.5 - this.ng[k]) / n;
    }
    for (let i = 0; i < n; i++) {
      const x = ind[i];
      let v = 0,
        h = 0,
        y = x - this.top.lav(x);
      for (const L of led) {
        const s = L.l.ud();
        L.l.ind(y);
        y = L.b.trin(L.a.trin(L.lp.lav(s)));
        const u = y * L.g;
        v += u * (0.5 - 0.5 * L.side);
        h += u * (0.5 + 0.5 * L.side);
      }
      for (let k = 0; k < 2; k++) {
        this.dn[k] += dm[k];
        this.ng[k] += dg[k];
        const N = naer[k],
          e = this.i - this.dn[k] + 4096,
          j = Math.floor(e),
          u = e - j,
          s = this.nl[k].lav(N[j & 4095] * (1 - u) + N[(j + 1) & 4095] * u);
        N[this.i] = x + s * 0.42 * Math.min(1, this.ng[k]);
        if (k) h += s * this.ng[k];
        else v += s * this.ng[k];
      }
      this.i = (this.i + 1) & 4095;
      // lidt samlet rum, så slagene ikke står nøgne
      const a = rum[0].ud(),
        b = rum[1].ud(),
        c = rum[2].ud(),
        d = rum[3].ud(),
        t = (a + b + c + d) * 0.5;
      rl[0] += (a - t - rl[0]) * 0.32;
      rl[1] += (b - t - rl[1]) * 0.3;
      rl[2] += (c - t - rl[2]) * 0.28;
      rl[3] += (d - t - rl[3]) * 0.26;
      rum[0].ind(x + rl[0] * fb);
      rum[1].ind(x + rl[1] * fb);
      rum[2].ind(x + rl[2] * fb);
      rum[3].ind(x + rl[3] * fb);
      V[i] += v + (a + c) * vaad;
      H[i] += h + (b + d) * vaad;
    }
    for (const L of led) L.lp.ro();
    this.top.ro();
    for (let k = 0; k < 4; k++) if (Math.abs(rl[k]) < 1e-12) rl[k] = 0;
  }
}

/** Ser 3 ms frem og skruer ned i tide, så intet slag bliver klippet over. Mellem slagene rører den ingenting. */
class Loft {
  constructor() {
    this.loeft = 1.75; // hele blandingen løftes så meget, før toppen holdes
    const n = (this.n = Math.round(HZ * 0.003));
    this.b = [new Float32Array(n), new Float32Array(n)];
    this.i = 0;
    this.r = 1;
    this.op = 1 - Math.exp(-1 / (HZ * 0.16));
    // Det mindste tal i de seneste n punkter: en kø, hvor kun de tal står, der kan blive det mindste senere
    this.kt = new Float64Array(n + 1);
    this.kv = new Float64Array(n + 1);
    this.foerst = this.sidst = 0;
    this.nu = 0;
    // og gennemsnittet af dem, så styrken glider derhen i stedet for at hoppe
    this.g = new Float64Array(n).fill(1);
    this.sum = n;
  }
  blok(V, H, n) {
    const { b, kt, kv, g } = this,
      N = this.n,
      M = N + 1;
    for (let i = 0; i < n; i++) {
      V[i] *= this.loeft;
      H[i] *= this.loeft;
      const p = Math.max(Math.abs(V[i]), Math.abs(H[i])),
        vil = p > 0.89 ? 0.89 / p : 1;
      this.r = vil < this.r ? vil : this.r + (vil - this.r) * this.op;
      while (this.foerst !== this.sidst && kv[(this.sidst + M - 1) % M] >= this.r)
        this.sidst = (this.sidst + M - 1) % M;
      kt[this.sidst] = this.nu;
      kv[this.sidst] = this.r;
      this.sidst = (this.sidst + 1) % M;
      if (kt[this.foerst] <= this.nu - N) this.foerst = (this.foerst + 1) % M;
      this.nu++;
      const mindst = kv[this.foerst];
      this.sum += mindst - g[this.i];
      g[this.i] = mindst;
      const k = this.sum / N,
        v = b[0][this.i],
        h = b[1][this.i];
      b[0][this.i] = V[i];
      b[1][this.i] = H[i];
      if (++this.i >= N) this.i = 0;
      V[i] = v * k;
      H[i] = h * k;
    }
  }
}

/** Sinus slået op i en tabel. p tælles i hele svingninger. Musikken og motorerne har mange toner, og Math.sin er dyr. */
const BUE = Float32Array.from({ length: 4096 }, (_, i) => Math.sin((i / 4096) * TAU)),
  sinus = (p) => BUE[(p * 4096) & 4095],
  TONE = (m) => 440 * 2 ** ((m - 69) / 12);
/** Musikken i huset i dalen: et roligt beat med slæbende trommer, bas og støvede akkorder. Den spilles, mens man lytter. */
const NODER = {
  tempo: 84,
  //        1 . . . 2 . . . 3 . . . 4 . . .
  stor: ['x......x..x.....', 'x..x......x.....', 'x......x..x.....', 'x..x...x..x..x..'],
  lille: ['....x.......x...', '....x..-....x...', '....x.......x...', '....x..-....x..-'],
  hat: ['x-x.x-x.x-x.x-xx', 'x-x.x-x.x.x.x-x.', 'x-x.x-x.x-x.x-xx', 'x-x.x-x-x.x.x.x.'],
  akkord: [
    [50, 57, 60, 64, 65],
    [43, 59, 64, 65, 69],
    [48, 55, 59, 62, 64],
    [45, 55, 61, 65, 70],
  ],
  slaa: ['x.....x.........', 'x.....-...x.....', 'x.....x.........', 'x..x......-.....'],
  bas: [
    [38, 0, 0, 0, 0, 0, 0, 38, 0, 0, 41, 0, 0, 0, 45, 0],
    [31, 0, 0, 43, 0, 0, 0, 0, 0, 0, 35, 0, 0, 0, 38, 0],
    [36, 0, 0, 0, 0, 0, 0, 36, 0, 0, 40, 0, 0, 0, 43, 0],
    [33, 0, 0, 33, 0, 0, 0, 45, 0, 0, 43, 0, 0, 40, 0, 0],
  ],
};
class Musik {
  constructor() {
    this.tid = 0;
    this.trin = -1;
    this.sf = this.lt = 0;
    this.sa = this.la = this.ha = this.ba = 0;
    this.ta = Array.from({ length: 10 }, () => ({ f: 0, p: 0, a: 0 }));
    this.tn = 0;
    this.bp = this.bf = 0;
    this.sp = 0;
    this.lf = new Filter(1900, 0.7);
    this.hf = new Filter(7000, 0.8);
    this.ud = new Filter(700, 0.6);
    this.svaj = 0;
    this.d = [dael(0.13), dael(0.075), dael(0.022), dael(0.34), dael(0.85)];
  }
  blok(o, n, naer) {
    this.ud.saet(300 * 9 ** naer, 0.6); // gennem væggen kommer kun bassen. Tæt på døren kan man også høre akkorderne
    const T = 60 / NODER.tempo / 4;
    this.svaj += (n / HZ) * TAU * 0.42;
    const svaj = 1 + 0.0028 * Math.sin(this.svaj) + 0.0012 * Math.sin(this.svaj * 6.7); // en slidt plade drejer aldrig helt jævnt
    for (let i = 0; i < n; i++) {
      this.tid += 1 / HZ;
      const nr = this.trin + 1,
        slaeb = nr & 1 ? 0.19 : 0; // hver anden sekstendedel kommer sent
      if (this.tid >= (nr + slaeb) * T) this.#naeste(nr);
      let x = 0;
      if (this.sa > 1e-4) {
        this.sp += (47 + 95 * (this.sf *= this.d[2])) / HZ;
        x += sinus(this.sp) * this.sa * 0.95;
        this.sa *= this.d[0];
      }
      if (this.la > 1e-4) {
        x += (this.lf.baand(hvid() * 2.1) * 0.8 + sinus((186 * this.lt) / HZ) * 0.35) * this.la;
        this.la *= this.d[1];
        this.lt++;
      }
      if (this.ha > 1e-4) {
        x += this.hf.baand(hvid() * 1.6) * this.ha;
        this.ha *= this.d[2];
      }
      if (this.ba > 1e-4) {
        this.bp += (this.bf * svaj) / HZ;
        x += (sinus(this.bp) + 0.28 * sinus(this.bp * 2)) * this.ba * 0.5;
        this.ba *= this.d[3];
      }
      let a = 0;
      for (const t of this.ta) {
        if (t.a < 1e-4) continue;
        t.p += (t.f * svaj) / HZ;
        a += sinus(t.p + 0.14 * t.a * sinus(t.p * 2)) * t.a;
        t.a *= this.d[4];
      }
      x += a * (1 - 0.4 * Math.min(1, this.sa)); // stortrommen skubber akkorderne lidt væk
      if (slump() < 9 / HZ) x += hvid() * 0.5; // støv i rillen
      o[i] = Math.tanh(this.ud.lav(x) * 0.9);
    }
  }
  #naeste(nr) {
    this.trin = nr;
    const t = nr & 15,
      b = (nr >> 4) & 3,
      N = NODER,
      vaegt = { x: 1, '-': 0.38, '.': 0 },
      s = vaegt[N.stor[b][t]],
      l = vaegt[N.lille[b][t]],
      h = vaegt[N.hat[b][t]],
      a = vaegt[N.slaa[b][t]],
      c = N.bas[b][t];
    if (s) ((this.sa = 0.9), (this.sf = 1), (this.sp = 0));
    if (l) ((this.la = 0.95 * l), (this.lt = 0));
    if (h) this.ha = 0.4 * h * (0.7 + 0.3 * slump());
    if (c) ((this.ba = 0.85), (this.bf = TONE(c)));
    if (a) {
      const K = N.akkord[b];
      for (const [j, m] of K.entries()) {
        const v = this.ta[(this.tn + j) % 10];
        v.f = TONE(m) * (1 + 0.0012 * hvid());
        v.p = 0;
        v.a = (j ? 0.25 : 0.12) * a;
      }
      this.tn = (this.tn + 5) % 10;
    }
    if (nr >= 1024) ((this.tid -= 1024 * (60 / N.tempo / 4)), (this.trin -= 1024));
  }
}

/** Ting på bjerget, hver med sin egen udgang. `til` siger, hvilke der kan høres lige nu, så resten intet koster. */
export const STEDER = ['musik', 'motor', 'ruller', 'lampe', 'flag', 'fugl'];
class Sted {
  constructor() {
    this.til = new Float32Array(STEDER.length);
    this.g = 1;
    this.musik = new Musik();
    this.fas = this.gl = 0;
    this.sl = new Filter(170, 0.6);
    this.rf = [new Filter(310, 3), new Filter(870, 4), new Filter(2100, 3)];
    this.rul = { i: 1e9, a: 0 };
    this.fl = [new Filter(420, 0.6), new Filter(1700, 0.6)];
    this.ff = this.fe = this.fs = 0;
    this.gf = [new Filter(1180, 4), new Filter(2150, 5)];
    this.fugl = { i: 1e9, slags: 0, n: 0 };
    this.gp = 0;
    this.lv = new Vandring();
    this.mv = new Vandring();
  }
  blok(U, n) {
    // i menuen toner de ud. Blev de bare slukket, ville det klikke
    const vil = q[P.tavs] ? 0 : 1,
      g0 = this.g,
      dg = ((vil - g0) * (1 - Math.exp(-n / (HZ * 0.05)))) / n,
      stille = !vil && g0 < 1e-3;
    this.g = stille ? 0 : g0 + dg * n;
    for (let k = 0; k < STEDER.length; k++) {
      const o = U[k][0];
      if (stille || !this.til[k]) {
        o.fill(0);
        continue;
      }
      if (k === 0) this.musik.blok(o, n, this.til[0]);
      else if (k === 1) this.#motor(o, n);
      else if (k === 2) this.#ruller(o, n);
      else if (k === 3) this.#lampe(o, n);
      else if (k === 4) this.#flag(o, n);
      else this.#fugl(o, n);
      for (let i = 0; i < n; i++) o[i] *= g0 + dg * i;
    }
  }
  haendelse(type, k, x) {
    if (type === H.ruller) this.rul = { i: 0, a: k };
    else if (type === H.fugl)
      this.fugl = { i: 0, slags: x, n: x ? 1 + Math.floor(slump() * 2) : 2 + Math.floor(slump() * 2), a: k };
  }
  /** Liftens motor: en elektrisk brummen, tandhjul, og et stort hjul, der går rundt. */
  #motor(o, n) {
    const df = (49.5 * (1 + 0.004 * this.mv.trin((0.5 * n) / HZ))) / HZ;
    for (let i = 0; i < n; i++) {
      const f = (this.fas += df);
      o[i] =
        (sinus(f) * 0.3 +
          sinus(f * 2) * 0.34 +
          sinus(f * 3) * 0.12 +
          sinus(f * 4) * 0.13 +
          sinus(f * 6) * 0.06 +
          sinus(f * 11.7) * 0.05) *
          (0.43 + 0.08 * sinus(f * 0.033)) +
        this.sl.lav(hvid() * this.sl.n) * 0.11;
    }
    if (this.fas > 1e4) this.fas -= 1e4;
  }
  /** Wiren kører over hjulene i masten hele tiden. Når en stol kommer, dunker dens klemme hen over dem, ét ad gangen. */
  #ruller(o, n) {
    const [a, b, c] = this.rf,
      R = this.rul,
      T = Math.round(HZ * 0.109);
    for (let i = 0; i < n; i++, R.i++) {
      const j = R.i / T;
      let x = 0;
      if (j < 8 && R.i % T === 0) x = R.a * (0.6 + 0.4 * slump()) * (1 - 0.06 * Math.abs(j - 3.5));
      const s = hvid() * 0.012;
      o[i] =
        a.baand(x * a.i * 0.55 + s * a.n) +
        b.baand(x * b.i * 0.4 + s * b.n * 0.5) +
        c.baand(x * c.i * 0.16 + s * c.n * 0.2);
    }
  }
  /** Lamperne brummer i takt med strømmen, 100 gange i sekundet, og syder lidt i kulden. */
  #lampe(o, n) {
    for (let i = 0; i < n; i++) {
      const a = (this.gl = (this.gl + 100 / HZ) % 1),
        s = sinus(a);
      o[i] =
        s * 0.3 +
        sinus(a * 2) * 0.22 +
        sinus(a * 3) * 0.12 +
        sinus(a * 5) * 0.09 +
        sinus(a * 8) * 0.05 +
        hvid() * 0.02 * (1 + s);
    }
  }
  #flag(o, n) {
    const [a, b] = this.fl,
      u = 0.4 + q[P.blaest] * 1.1,
      hz = 2.4 + 3.4 * u,
      doed = dael(0.045);
    for (let i = 0; i < n; i++) {
      if ((this.ff += hz / HZ) >= 1) {
        this.ff -= 1 + 0.5 * hvid();
        this.fs = 0.3 + 0.7 * slump();
      }
      this.fe = this.fe * doed + this.fs * (1 - doed) * 5;
      this.fs *= 0.997;
      const x = hvid(),
        e = Math.min(1.4, this.fe) * u;
      o[i] = a.baand(x * a.n) * e * 0.4 + b.baand(x * b.n) * e * e * 0.3;
    }
  }
  /** Ravnen: ru stød gennem en hals. Alpealliken: et kort, rullende fløjt, der stiger og falder. */
  #fugl(o, n) {
    const F = this.fugl,
      [a, b] = this.gf,
      ravn = !F.slags,
      L = ravn ? 0.27 : 0.21,
      T = Math.round(HZ * (ravn ? 0.52 : 0.34));
    for (let i = 0; i < n; i++, F.i++) {
      const k = Math.floor(F.i / T),
        t = (F.i - k * T) / HZ;
      if (k >= F.n || t > L + 0.1) {
        o[i] = ravn ? a.baand(0) + b.baand(0) : 0;
        continue;
      }
      const u = t / L,
        e = (u < 1 ? Math.min(1, t / 0.018) * (1 - u ** 3) : 0) * F.a;
      if (ravn) {
        let x = 0;
        if ((this.gp += (148 - 42 * u + 9 * this.lv.trin(60 / HZ)) / HZ) >= 1) {
          this.gp -= 1 + 0.1 * hvid();
          x = e * (0.5 + 0.5 * slump());
        }
        o[i] = a.baand(x * a.i + hvid() * e * 0.9) * 0.8 + b.baand(x * b.i * 0.7 + hvid() * e * 0.7) * 0.6;
      } else {
        const f = 2350 + 1350 * Math.sin(Math.min(1, u) * Math.PI) ** 0.8 - 350 * u;
        this.gp += (TAU * f) / HZ;
        o[i] = (Math.sin(this.gp) + 0.25 * Math.sin(this.gp * 2)) * e * 0.5 * (0.62 + 0.38 * Math.sin(TAU * 46 * t));
      }
    }
  }
}

/** Køen af det, foeler.js har sendt. Live kommer det, mens der spilles. I en video ligger hele turen klar fra begyndelsen. */
class Koe {
  constructor() {
    this.L = [];
    this.i = 0;
    this.maal = new Float32Array(P.N);
    this.frisk = true;
    this.sidst = 0;
  }
  ind(d) {
    if (!Array.isArray(d)) this.L.push(d);
    else for (const x of d) this.L.push(x); // hele turen til en video på én gang
  }
  /** Alt, der er sendt til og med blokken, der begynder nu. slag(type, …) kaldes for hver hændelse. */
  toem(nu, n, slag) {
    const L = this.L;
    while (this.i < L.length && L[this.i][1] <= nu + n / HZ) {
      const d = L[this.i++];
      if (d[0] === 0) {
        this.maal.set(d.subarray(2));
        if (this.frisk) q.set(this.maal);
        this.frisk = false;
        this.sidst = nu;
      } else if (!this.maal[P.tavs]) slag(...d.subarray(2));
    }
    if (this.i > 256) {
      L.splice(0, this.i);
      this.i = 0;
    }
    const k = 1 - Math.exp(-n / (HZ * 0.007)),
      m = this.maal;
    for (let j = 0; j < P.N; j++) q[j] += (m[j] - q[j]) * k;
    // Kommer der ingen tal, står spillet stille, for eksempel i en fane, ingen ser på. Så skal vinden ikke blive ved med at blæse
    q[P.tavs] = m[P.tavs] || nu - this.sidst > 0.4 ? 1 : 0;
    q[P.rail] = m[P.rail];
  }
}

/** De fire dele, som lydtråden kender dem. besked = det, foeler.js og steder.js sender. trin = 128 punkter ind og ud. */
const TOM = new Float32Array(2048),
  DELE = {
    rytter: class {
      constructor() {
        this.koe = new Koe();
        this.r = new Rytter();
        this.slag = (...a) => this.r.haendelse(...a);
      }
      besked(d) {
        this.koe.ind(d);
      }
      trin(_, [[V, H], [E]], nu) {
        this.koe.toem(nu, V.length, this.slag);
        this.r.blok(V, H, E, V.length);
      }
    },
    sted: class {
      constructor() {
        this.s = new Sted();
        this.L = [];
      }
      besked(d) {
        this.L.push(...(Array.isArray(d) ? d : [d]));
      }
      trin(_, ud, nu) {
        const n = ud[0][0].length;
        while (this.L.length && this.L[0][1] <= nu + n / HZ) {
          const d = this.L.shift();
          if (d[0] === 0) this.s.til.set(d.subarray(2));
          else this.s.haendelse(d[2], d[3], d[4]);
        }
        this.s.blok(ud, n);
      }
    },
    dal: class {
      constructor() {
        this.d = new Dal();
      }
      trin([ind], [[V, H]]) {
        this.d.blok(ind[0] ?? TOM, V, H, V.length);
      }
    },
    loft: class {
      constructor() {
        this.l = new Loft();
      }
      trin([ind], [[V, H]]) {
        if (ind[0]) {
          V.set(ind[0]);
          H.set(ind[1] ?? ind[0]);
        }
        this.l.blok(V, H, V.length);
      }
    },
  };

/**
 * Browseren gør først koden hurtig, når den har været brugt en stund. Den allerførste blok tog 7 ms og det første nedslag 2, og en blok skal være færdig på 2,67.
 * Derfor kører motoren sig varm, mens der endnu er stille: et øjebliks tur med det hele, sne, rør, kasse, styrt, slowmotion og hvert eneste slag.
 */
function varm() {
  const n = 128,
    ny = (k) => Array.from({ length: k }, () => new Float32Array(n)),
    [rytter, sted, dal, loft] = ['rytter', 'sted', 'dal', 'loft'].map((k) => new DELE[k]()),
    U = [ny(2), ny(1)],
    ting = STEDER.map(() => ny(1)),
    ekko = [ny(2)],
    ud = [ny(2)];
  sted.besked(Float32Array.from([0, 0, ...STEDER.map(() => 1)]));
  for (let b = 0; b < 480; b++) {
    const del = b >> 7, // 0 sne, 1 rør, 2 kasse, 3 styrt i slowmotion
      nu = (b * n) / HZ;
    if (b % 6 === 0) {
      const d = new Float32Array(P.N + 2).fill(0.5),
        p = d.subarray(2);
      d[0] = 0;
      d[1] = nu;
      p[P.tavs] = 0;
      p[P.rate] = del === 3 ? 0.25 : 1;
      p[P.vind] = 18;
      p[P.rail] = del === 3 ? 0 : del;
      p[P.skred] = del === 3 ? 9 : 0;
      for (const o of [P.ski, P.ski + 10]) {
        p[o + 1] = b & 64 ? 3 : 0.1;
        p[o + 3] = b & 32 ? 0.1 : 0;
        p[o + 4] = del ? 2 : 15;
      }
      rytter.besked(d);
      rytter.besked(Float32Array.from([1, nu, 1 + ((b / 6) % 13), 0.8, 0, 0.7, 0, 0.5, 0.5]));
      sted.besked(Float32Array.from([1, nu, b % 12 ? H.ruller : H.fugl, 1, del & 1]));
    }
    rytter.trin([], U, nu);
    sted.trin([], ting, nu);
    dal.trin([U[1]], ekko);
    loft.trin(ekko, ud);
  }
  q.fill(0);
  fr = 90210;
}

if (globalThis.registerProcessor) {
  HZ = globalThis.sampleRate;
  varm();
  for (const [navn, Del] of Object.entries(DELE))
    globalThis.registerProcessor(
      navn,
      class extends globalThis.AudioWorkletProcessor {
        constructor() {
          super();
          this.d = new Del();
          this.port.onmessage = ({ data }) => {
            this.d.besked(data);
            if (Array.isArray(data)) this.port.postMessage(data.length); // kvittering, se vaert.js
          };
        }
        process(ind, ud) {
          this.d.trin(ind, ud, globalThis.currentTime);
          return true;
        }
      },
    );
}
