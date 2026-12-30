import { DEG, clamp, lerp } from './math.js';
import { Terrain } from './terrain.js';

/**
 * Den store park: et helt bjerg med flere linjer side om side, bygget efter de store alpeparker. 1,5 km fra toppen til huset i dalen.
 *
 *   Medium Rail Line   kasser og brede rør på rad og række, længst til venstre
 *   Pro Rail Line      lange rør, knæk og buer, og en halfpipe til sidst
 *   Pro Line           de store hop. Den går lige ned fra toppen
 *   Medium Line        mellemstore hop og jibs i bløde sving
 *   Easy Line          bittesmå hop, brede kasser og en slalom med hældning
 *   Jib Park           alle linjer løber sammen foran huset: trapper, kasser og buer
 *
 * Hver linje skrives herunder som en række ting oppefra og ned. Byggeren finder selv stederne og regner bordenes højde ud, så afsættene får den radius, farten passer til.
 * Efter en ændring: node tools/linjer.mjs (hurtigt overslag over fart og svæv) og tests/sim/linjetur.mjs (den rigtige fysik).
 */
const LEN = 1495,
  SAML = 1110, // her løber linjerne sammen
  M = 11.3, // bjergets hældning, grader
  TRAPPE = 1178, // de to terrasser i Jib Park
  TERRASSE = 1262,
  TOP = [
    [-120, -15],
    [-62, -9],
    [-24, 0],
    [0, 3],
    [6, 10],
    [12, 25],
    [25, 25],
    [40, 11.5],
    [56, M],
  ],
  BUND = [
    [SAML - 30, M],
    [SAML, 7.4],
    [TRAPPE - 1.4, 7.2],
    [TRAPPE + 0.2, 20],
    [TRAPPE + 9, 20],
    [TRAPPE + 15, 15],
    [TRAPPE + 28, 7],
    [TERRASSE - 1.4, 7],
    [TERRASSE + 0.2, 18],
    [TERRASSE + 7, 18],
    [TERRASSE + 12, 14],
    [TERRASSE + 24, 7],
    [LEN - 145, 6.5],
    [LEN - 100, 1],
    [LEN - 80, -5],
    [LEN - 54, -11],
    [LEN - 28, -7],
    [LEN, 0],
  ];

const r2 = (x) => Math.round(x * 100) / 100;

/** En linje under opbygning. `s` er det sted, vi er nået til. */
class Byg {
  constructor(navn, o) {
    this.o = { navn, ...o };
    this.s = o.fra ?? 60;
    this.P = [...TOP];
    this.F = []; // det, der står på linjen. Regnes om til objekter, når bakken er kendt
    this.start = []; // startsteder til kortet
  }
  #p(s, g) {
    const P = this.P;
    while (P.length && P[P.length - 1][0] >= s - 0.4) P.pop();
    P.push([s, g]);
  }
  /** Bakken holder sin normale hældning m meter mere. */
  frem(m) {
    this.s += m;
    return this;
  }
  /** Tom sne frem til s. Bruges i svingene, for et afsæt skal stå på et lige stykke. */
  til(s) {
    if (s < this.s) throw new Error(`${this.o.navn} er allerede nået til s ${this.s.toFixed(0)}, og det er forbi ${s}`);
    this.s = s;
    return this;
  }
  /** Et sted på kortet, man kan starte fra. foer = så langt før det næste. */
  her(navn, foer = 0, tekst) {
    this.start.push({ navn, s: this.s - foer, tekst });
    return this;
  }
  /**
   * Et hop. G = bordets længde fra kanten til knækket, vinkel og R = afsættets, land = landingens hældning.
   * spor: afsættene side om side: { x, w, dv (ændring i vinkel), ds (så meget tættere på knækket), over (kanten over bordet), navn }
   */
  hop({
    G,
    R = 42,
    vinkel = 27,
    over = 1.5,
    land = 34,
    deck = 5,
    flad = 6,
    under = 15,
    ud = 20,
    lige = 2.4,
    efter = 4.5,
    spor,
    navn,
    X = {},
  }) {
    const anl = R * (vinkel + flad) * DEG + lige + 2,
      kant = this.s + anl,
      kn = kant + G,
      ned = 9 + G * 0.62;
    this.#p(this.s - 7, M);
    this.#p(this.s + 1, flad);
    this.#p(kant + 0.5, flad);
    this.#p(kant + 5, under);
    this.#p(kn + ned, under);
    this.#p(kn + ned + ud, M - 1.5);
    if (svinger(this.o.midte, this.s, kn + 4))
      throw new Error(`${this.o.navn}: hoppet ved s ${kant.toFixed(0)} står i et sving`);
    this.F.push({ slags: 'hop', kant, kn, G, R, vinkel, over, land, deck, lige, efter, spor, navn, X });
    this.s = kn + ned + ud;
    return this;
  }
  /** Rails side om side. Den første række tal er x. */
  rails(liste, { v = this.o.v ?? 13, efter = 9 } = {}) {
    let slut = this.s;
    for (const q of liste) {
      const r = { ...q },
        h = r.h ?? 0.6,
        rampe = Math.max(3.2 + h * 6.2, 1.12 * v * Math.sqrt(h)) + 0.3,
        s = this.s + rampe + (r.ds ?? 0);
      // en bue må ikke krumme så meget, at han letter fra den: højst 0,7 g i den fart, han kommer med
      if (r.form === 'rainbow') r.arc = r2(Math.min(r.arc, (6.9 * (r.len / Math.PI) ** 2) / (v * v)));
      if (r.form === 'hus') r.arc = r2(Math.min(r.arc, (0.44 * r.len * r.len) / (v * v)));
      this.F.push({ slags: 'rail', s, v, ...r, h });
      slut = Math.max(slut, s + r.len);
    }
    this.s = slut + efter;
    return this;
  }
  /** Et lille knæk i selve bakken, til knuckle hucks. */
  knaek(navn = 'Knuckle', stejl = 21, lang = 9) {
    this.#p(this.s - 4, M);
    this.#p(this.s + 4, 5);
    this.#p(this.s + 13, 5);
    this.#p(this.s + 15.4, stejl);
    this.#p(this.s + 15.4 + lang, stejl);
    this.#p(this.s + 31 + lang, M - 2);
    this.F.push({ slags: 'knaek', s: this.s + 13.6, navn, landLen: lang + 6 });
    this.s += 31 + lang;
    return this;
  }
  /** En halfpipe, m meter lang. */
  pipe(m, o = {}) {
    const s0 = this.s + 6,
      s1 = s0 + m;
    this.#p(s0 - 10, M);
    this.#p(s0 + 4, 14);
    this.#p(s1 - 24, 14);
    this.#p(s1 + 8, M - 1);
    this.o.pipe = { s0, s1, h: 4, bund: 3, r: 5.4, ud: 26, ...o };
    this.s = s1 + 8;
    return this;
  }
  /** Linjens del af kortet. */
  faerdig() {
    const { fra, v, ...o } = this.o,
      P = this.P.filter(([s]) => s < SAML - 34);
    return { ...o, profil: [...P, ...BUND] };
  }
}

/** Svinger linjen et sted mellem a og b? */
function svinger(midte, a, b) {
  for (let i = 1; i < midte.length; i++)
    if (midte[i][1] !== midte[i - 1][1] && midte[i - 1][0] < b && midte[i][0] > a) return true;
  return false;
}

/** Så højt skal bordet være ved knækket, for at afsættet får radius R. */
function bordhoejde(P, { kant, kn, deck, vinkel, over, R, lige }) {
  const th = vinkel * DEG,
    a0 = (L) => Math.atan((P(kant - L + 0.4) - P(kant - L - 0.4)) / 0.8),
    rad = (L) => (L - lige) / (th - a0(L));
  let L = 5;
  while (rad(L) < R && L < 70) L += 0.1;
  const E1 = 0.42,
    E2 = 0.14,
    ar = 1 - E1 / 2 - E2 / 2,
    del = (t) => {
      const w = 1 - t;
      return clamp((t < E1 ? (t * t) / (2 * E1) : t < 1 - E2 ? t - E1 / 2 : ar - (w * w) / (2 * E2)) / ar, 0, 1);
    },
    n = Math.ceil(L / 0.05),
    Lt = L - lige,
    a = a0(L);
  let y = P(kant - L);
  for (let i = 1; i <= n; i++) {
    const u = ((i - 0.5) * L) / n;
    y += (Math.tan(u >= Lt ? th : lerp(a, th, del(u / Lt))) * L) / n;
  }
  return y - over - Math.tan(deck * DEG) * (kn - kant) - P(kn);
}

/**
 * Bordets venstre og højre kant, så væggen går lige op i hjørnet på det yderste afsæt. Kanten på et afsæt står højere end bordet, så bordet skal være lidt bredere.
 * S = afsættene, f = hoppets mål, X = klodsens vægge
 */
function klodsKant(S, f, X) {
  const ud = (q, vaeg) => ((q.over ?? f.over) - 0.4 * Math.tan(f.deck * DEG)) / vaeg - X.kant / 2,
    v = S.reduce((a, q) => (q.x - q.w / 2 < a.x - a.w / 2 ? q : a)),
    h = S.reduce((a, q) => (q.x + q.w / 2 > a.x + a.w / 2 ? q : a));
  return [v.x - v.w / 2 - ud(v, X.vaegV ?? X.vaeg), h.x + h.w / 2 + ud(h, X.vaegH ?? X.vaeg)];
}

/** Farten forbi hvert startsted i m/s, når man kommer kørende oppefra. Målt med tests/sim/startfart.mjs; kør den igen, når en linje er ændret. */
const FART = {
  'Top Boxes': 12.2,
  'Middle Boxes': 11,
  'Lower Boxes': 11.5,
  'Top Rails': 12.6,
  'Middle Rails': 12.2,
  'Lower Pro Rails': 12.9,
  Halfpipe: 13,
  'Top Jumps': 14.7,
  'Pro Rails': 18.6,
  'The Wall': 18.9,
  'Jump 4': 19.6,
  'Jump 5': 19.8,
  'Lower Rails': 19.8,
  'Jump 6': 19.6,
  'Big Air': 20.4,
  'Last Rails': 20.5,
  'Last Jumps': 20,
  'Top Jibs': 13.8,
  'Medium Jumps': 14.7,
  'Middle Jumps': 15.5,
  'Bottom Jibs': 16.1,
  'Last Tables': 15.7,
  'First Jumps': 11.6,
  'More Jumps': 10,
  'Banked Slalom': 10.9,
  'Easy Boxes': 8.9,
};

/** Fra linjer til en bane med tal i: finder højderne på den færdige bakke. */
function saml(map, linjer, jib, hjoerner = []) {
  const m = { ...map, linjer: linjer.map((l) => l.faerdig()), objects: [], spawns: [] },
    T = new Terrain(m),
    O = [],
    kort = [];
  linjer.forEach((l, nr) => {
    const L = T.linjer,
      sted = (s, x = 0) => {
        const yaw = L.retning(nr, s),
          c = Math.cos(yaw * DEG),
          n = Math.sin(yaw * DEG);
        return { x: r2(L.midte(nr, s) + c * x), s: r2(s - n * x), yaw: Math.abs(yaw) < 0.3 ? 0 : r2(yaw) };
      };
    for (const f of l.F) {
      if (f.slags === 'knaek') {
        O.push({ type: 'knaek', navn: f.navn, ...sted(f.s), w: r2(L.bredde(nr, f.s) * 2 - 1), landLen: f.landLen });
        continue;
      }
      if (f.slags === 'rail') {
        const { slags, x = 0, s, ds, form, profil, ...o } = f,
          // begge ender ligger lige langt fra linjens midte, også i et sving. Ellers stikker enden ind over kørelinjen
          a = sted(s, x),
          b = sted(s + o.len, x),
          drej = (Math.atan2(b.x - a.x, b.s - a.s) * 180) / Math.PI;
        O.push({
          type: 'rail',
          shape: form,
          profile: profil ?? 'tube',
          w: profil === 'box' ? 0.42 : 0.12,
          ...a,
          yaw: Math.abs(drej) < 0.3 ? 0 : r2(drej),
          ramp: true,
          ...o,
        });
        continue;
      }
      const x0 = L.midte(nr, f.kant),
        h = bordhoejde((s) => T.base(x0, s), f),
        S = f.spor ?? [{ x: 0, w: 7.4 }],
        X = { vaeg: 3, kant: 0.25, ...f.X }, // stejle sider, så der er en fri bane udenom
        [v, r] = klodsKant(S, f, X),
        gr = `${l.o.navn} ${r2(f.kant)}`,
        top = f.G + 0.05; // bordet begynder lige under kanten. Foran den er der kun afsæt
      O.push({
        type: 'bord',
        navn: f.navn ?? 'Table',
        gr,
        klods: true,
        ...sted(f.kn - top, (v + r) / 2),
        op: 0,
        top: r2(top),
        w: r2(r - v),
        h: r2(h),
        land: f.land,
        deck: f.deck,
        landLen: r2(8 + f.G * 0.5),
        blod: 3.5,
        huck: false,
        slut: 1.2,
        ...X,
      });
      for (const q of S) {
        const s = f.kant + (q.ds ?? 0);
        O.push({
          type: 'laebe',
          navn: q.navn ?? (f.G >= 17 ? 'XXL' : f.G >= 13 ? 'XL' : f.G >= 9.5 ? 'Large' : f.G >= 6 ? 'Medium' : 'Small'),
          ...sted(s, q.x),
          w: q.w,
          vinkel: f.vinkel + (q.dv ?? 0),
          over: q.over ?? f.over,
          efter: f.efter,
          ...(f.lige !== 2.4 && { lige: f.lige }),
        });
      }
    }
    for (const q of l.start) {
      const p = sted(q.s, q.x ?? 0);
      kort.push({ navn: q.navn, linje: nr, ...p, v: FART[q.navn] ?? 11, ...(q.tekst && { tekst: q.tekst }) });
    }
  });
  O.push(...jib);
  // Et hjørne: en klods med ét bredt afsæt og en blød yderside at lande på. Kører man lige på, flyver man over knækket, og kører man skråt, ryger man ud over siden.
  // To afsæt ved siden af hinanden, et lige og et drejet, gav et trin på op til 33 cm i samlingen
  for (const { x, s, d } of hjoerner) {
    const f = { kant: s, kn: s + 6, deck: 4, vinkel: 21, over: 0.8, R: 21, lige: 1.8 },
      X = { vaeg: 1.9, kant: 0.6, ...(d > 0 ? { vaegH: 0.55 } : { vaegV: 0.55 }) },
      [v, r] = klodsKant([{ x: 0, w: 9 }], f, X);
    O.push(
      {
        type: 'bord',
        navn: 'Corner',
        gr: `Corner ${x}`,
        klods: true,
        x: r2(x + (v + r) / 2),
        s: r2(s - 0.05),
        op: 0,
        top: 6.05,
        w: r2(r - v),
        h: r2(bordhoejde((q) => T.base(x, q), f)),
        land: 27,
        deck: f.deck,
        landLen: 11,
        blod: 3,
        huck: false,
        slut: 0.45,
        ...X,
      },
      { type: 'laebe', navn: 'Corner', x, s, w: 9, vinkel: f.vinkel, over: f.over, lige: f.lige, efter: 3 },
    );
  }
  return { ...m, objects: O, spawns: [{ navn: 'Top', x: 0, s: 3, v: 5.56 }, ...kort] }; // Top er standard, 20 km/t fra start
}

// ---------------------------------------------------------------------------------------------- linjerne
const ror = (x, len, h = 0.6, X = {}) => ({ x, form: 'flat', len, h, ...X }),
  ned = (x, len, h = 1, h2 = 0.5, X = {}) => ({ x, form: 'down', len, h, h2, ...X }),
  knk = (x, len, h = 1.1, h2 = 0.5, X = {}) => ({ x, form: 'kink', len, h, h2, ...X }),
  dfd = (x, len, h = 1.2, h2 = 0.5, X = {}) => ({ x, form: 'dfd', len, h, h2, ...X }),
  zig = (x, len, h = 1, h2 = 0.5, X = {}) => ({ x, form: 'zigzag', len, h, h2, ...X }),
  bue = (x, len, arc = 1.6, h = 0.5, X = {}) => ({ x, form: 'rainbow', profil: 'box', len, arc, h, ...X }),
  hus = (x, len, arc = 1.1, X = {}) => ({ x, form: 'hus', profil: 'box', w: 1.2, len, arc, h: 0.5, ...X }),
  gel = (x, len, h = 0.6, X = {}) => ({ x, form: 'gelaender', len, h, ...X }),
  es = (x, len, bend = 10, h = 0.5, X = {}) => ({ x, form: 's', len, bend, h, ...X }),
  kasse = (x, len, h = 0.45, X = {}) => ({ x, form: 'flat', profil: 'box', len, h, ...X }),
  bred = (x, len, h = 0.3, X = {}) => ({ x, form: 'flat', profil: 'box', w: 0.9, len, h, ...X }),
  kasned = (x, len, h = 0.8, h2 = 0.4, X = {}) => ({ x, form: 'down', profil: 'box', len, h, h2, ...X });

const stor = (d) => [
    { x: 0, w: 7.6 },
    { x: 6.9 * d, w: 6, dv: -4, ds: 3, over: 0.8, navn: 'Large' },
  ],
  mur = [
    { x: 0, w: 7.6 },
    { x: -6.9, w: 6, dv: -4, ds: 3, over: 0.8, navn: 'Large' },
    { x: 6.9, w: 6, dv: -4, ds: 3, over: 0.8, navn: 'Large' },
  ],
  // Alle tre kanter på linje. Kommer han med over 70 km/t til et bord på 15 m, sender et sideafsæt 3 m længere nede ham for langt ned ad landingen
  raekke = mur.map((q) => ({ ...q, ds: 0 })),
  mellem = (d) => [
    { x: 0, w: 6.8 },
    { x: 6 * d, w: 5, dv: -4, ds: 2.4, over: 0.4, navn: 'Small' },
  ],
  lille = [{ x: 0, w: 6 }];

// svingene ligger de samme to steder på alle linjer, så der altid er lige langt imellem dem
const SV = [
    [318, 376],
    [700, 758],
  ],
  midte = (top, a, b, bund) => [
    [0, top],
    [34, top],
    [116, a],
    [SV[0][0], a],
    [SV[0][1], b],
    [SV[1][0], b],
    [SV[1][1], a],
    [SAML - 80, a],
    [SAML, bund],
  ],
  bredde = (w) => [
    [28, 15],
    [112, w],
    [SAML - 60, w],
    [SAML, 17],
  ];

const pro = new Byg('Pro Line', {
  farve: '#ff4d14',
  niveau: 'Expert',
  glid: 0.7,
  v: 17.5,
  fra: 64,
  midte: [[0, 0]],
  bred: bredde(16.5),
})
  .her('Top Jumps', 22)
  .hop({ G: 12, R: 32, vinkel: 24, over: 1.1, spor: stor(1), navn: 'Top Jump' })
  .hop({ G: 13, R: 34, vinkel: 25, over: 1.2, spor: stor(-1), navn: 'Top Jump' })
  .her('Pro Rails')
  .rails([knk(-7.4, 26, 1, 0.5), bue(0, 28, 2.4, 0.5), ned(7.4, 26, 1.1, 0.55)], { efter: 12 })
  .her('The Wall', 14)
  .hop({ G: 15, R: 37, vinkel: 26, over: 1.4, spor: mur, navn: 'The Wall' })
  .her('Jump 4', 14)
  .hop({ G: 16, R: 39, vinkel: 26, over: 1.5, spor: stor(1), navn: 'Jump 4' })
  .her('Jump 5', 14)
  .hop({ G: 17, R: 40, vinkel: 27, over: 1.6, spor: stor(-1), navn: 'Jump 5' })
  .her('Lower Rails')
  .rails([bue(-7.4, 26, 2.2, 0.5), ned(0, 30, 1.2, 0.6), ror(7.4, 26, 0.7)], { efter: 12 })
  .her('Jump 6', 14)
  .hop({ G: 17, R: 40, vinkel: 27, over: 1.6, spor: stor(1), navn: 'Jump 6' })
  .her('Big Air', 14)
  .hop({ G: 19, R: 41, vinkel: 28, over: 1.7, spor: mur, navn: 'Big Air' })
  .her('Last Rails')
  .rails([ror(-7.4, 28, 0.7), knk(0, 30, 1.2, 0.5), bue(7.4, 26, 2.2, 0.5)], { efter: 12 })
  .knaek('Knuckle', 24, 11)
  .her('Last Jumps', 14)
  .hop({ G: 15, R: 37, vinkel: 26, over: 1.4, spor: raekke, navn: 'Last Jump' })
  .hop({ G: 16, R: 39, vinkel: 26, over: 1.5, spor: stor(-1), navn: 'Last Jump' });

const medium = new Byg('Medium Line', {
  farve: '#1f6feb',
  niveau: 'Intermediate',
  glid: 1.3,
  v: 14.5,
  fra: 60,
  midte: midte(28, 43, 53, 30),
  bred: bredde(14),
});
{
  const M1 = { over: 0.9, land: 30, ud: 14, efter: 4.5 },
    hop = (G, d, X = {}) =>
      medium.hop({
        G,
        R: 22 + G * 0.6,
        vinkel: 19 + G * 0.35,
        ...M1,
        over: 0.6 + G * 0.04,
        land: 29 + G * 0.25,
        spor: mellem(d),
        ...X,
      });
  medium.her('Top Jibs', 12);
  medium.rails([kasse(-3.4, 9, 0.5), ror(3.4, 10, 0.6)]);
  medium.rails([bue(-4, 16, 1.2, 0.45), kasse(4, 12, 0.5)], { efter: 14 }); // midten er fri, for her slutter svinget
  medium.her('Medium Jumps');
  hop(9, 1);
  hop(8, -1);
  medium.rails([kasned(-3.6, 13), ned(3.6, 13, 0.9)], { efter: 12 });
  medium.knaek();
  medium.til(SV[0][1] + 14).her('Middle Jumps');
  hop(10, 1);
  hop(11, -1);
  medium.rails([knk(-3.6, 15, 0.9), zig(3.6, 14, 0.8)], { efter: 12 });
  hop(10, 1);
  medium.her('Bottom Jibs');
  medium.rails([hus(0, 18, 1)], { efter: 12 });
  medium.rails([bue(-3.6, 18, 1.4), kasse(3.6, 14)], { efter: 8 });
  medium.til(SV[1][1] + 14).her('Last Tables');
  hop(11, -1);
  hop(12, 1);
  medium.rails([knk(-3.6, 18, 0.9), ror(3.6, 14, 0.6)], { efter: 12 });
  medium.knaek();
  hop(10, -1);
  medium.rails([bue(0, 18, 1.4, 0.45)], { efter: 8 });
}

const proRail = new Byg('Pro Rail Line', {
  farve: '#d7263d',
  niveau: 'Advanced',
  glid: 1.9,
  v: 12.3,
  fra: 58,
  midte: midte(-28, -41, -46, -30),
  bred: bredde(11.5),
})
  .her('Top Rails', 12)
  .rails([ned(-6.2, 14, 0.9), ror(0, 14, 0.7), kasse(6.2, 12, 0.5)], { efter: 12 })
  .rails([knk(-6.2, 18), bue(0, 18, 1.7), ned(6.2, 18, 1.1)], { efter: 12 })
  .rails([dfd(-3.8, 21), zig(3.8, 18)], { efter: 12 })
  .rails([ned(-6.2, 22, 1.2, 0.6), ned(0, 14, 0.55, 1.3), kasned(6.2, 16)], { efter: 13 })
  .knaek('Knuckle', 23, 10)
  .til(SV[0][1] + 12)
  .her('Middle Rails')
  .rails([bue(-3.8, 20, 2), knk(3.8, 20)], { efter: 12 })
  .rails([ror(-6.2, 24, 0.7), dfd(0, 24, 1.3), zig(6.2, 20, 1.1)], { efter: 12 })
  .rails([knk(-3.8, 22, 1.2), ned(3.8, 22, 1.2)], { efter: 12 })
  .rails([bue(-6.2, 16, 1.4), ned(0, 26, 1.3, 0.6), kasse(6.2, 16, 0.55)], { efter: 13 })
  .knaek('Knuckle', 23, 10)
  .rails([zig(-3.8, 20, 1.1), dfd(3.8, 24, 1.3)], { efter: 12 })
  .til(SV[1][1] + 12)
  .her('Lower Pro Rails')
  .rails([ned(-6.2, 20, 1.2), bue(0, 24, 2.4, 0.55), knk(6.2, 20)], { efter: 12 })
  .rails([es(-4.6, 26, 11, 0.6), ned(3.8, 16, 0.55, 1.4)], { efter: 13 })
  .rails([dfd(0, 28, 1.4, 0.6)], { efter: 14 })
  .her('Halfpipe', 8)
  .pipe(104);

const mediumRail = new Byg('Medium Rail Line', {
  farve: '#18a558',
  niveau: 'Intermediate',
  glid: 2.1,
  v: 11,
  fra: 58,
  midte: midte(-56, -77, -82, -58),
  bred: bredde(10.5),
})
  .her('Top Boxes', 12)
  .rails([bred(-3.4, 7), kasse(3.4, 8, 0.4)], { efter: 14 })
  .rails([kasse(-3.4, 9, 0.45), ror(3.4, 9, 0.5)], { efter: 14 })
  .rails([bue(0, 11, 0.8, 0.4)], { efter: 14 })
  .rails([kasned(-3.4, 10, 0.7), ned(3.4, 10, 0.7, 0.4)], { efter: 14 })
  .knaek()
  .rails([ror(-3.4, 12, 0.5), bred(3.4, 9)], { efter: 12 })
  .til(SV[0][1] + 12)
  .her('Middle Boxes')
  .rails([hus(0, 14, 0.9)], { efter: 14 })
  .rails([knk(-3.4, 13, 0.8, 0.4), kasse(3.4, 12, 0.45)], { efter: 14 })
  .rails([ned(-3.4, 13, 0.8, 0.4), bue(3.4, 12, 1, 0.4)], { efter: 14 })
  .knaek()
  .rails([es(-4.2, 20, 10, 0.45, { profil: 'box' }), ror(3.4, 14, 0.55)], { efter: 14 })
  .rails([zig(0, 13, 0.75, 0.4)], { efter: 14 })
  .rails([dfd(-3.4, 15, 0.85, 0.4), kasned(3.4, 12, 0.75)], { efter: 14 })
  .til(SV[1][1] + 12)
  .her('Lower Boxes')
  .rails([bue(-3.4, 14, 1.2, 0.45), ned(3.4, 14, 0.9, 0.45)], { efter: 14 })
  .knaek()
  .rails([ror(-3.4, 16, 0.55), knk(3.4, 15, 0.9, 0.4)], { efter: 14 })
  .rails([hus(0, 15, 1)], { efter: 14 })
  .rails([kasse(-3.4, 14, 0.5), dfd(3.4, 16, 0.9, 0.45)], { efter: 14 })
  .rails([bue(0, 15, 1.3, 0.45)], { efter: 14 })
  .rails([kasned(-3.4, 14, 0.8), ror(3.4, 14, 0.55)], { efter: 14 })
  .rails([zig(0, 14, 0.8, 0.4)], { efter: 10 });

const easy = new Byg('Easy Line', {
  farve: '#f4a300',
  niveau: 'Beginner',
  glid: 2.3,
  v: 10.5,
  fra: 74,
  midte: [
    [0, 56],
    [34, 56],
    [116, 79],
    [SV[0][0], 79],
    [SV[0][1], 89],
    // slalom med hældning
    [560, 89],
    [592, 83],
    [624, 92],
    [656, 82],
    [688, 91],
    [720, 80],
    [SV[1][1], 77],
    [SAML - 80, 77],
    [SAML, 58],
  ],
  bred: [
    [28, 15],
    [112, 10],
    [550, 10],
    [590, 8],
    [730, 8],
    [770, 10],
    [SAML - 60, 10],
    [SAML, 17],
  ],
});
{
  const hop = (G = 3.5) =>
    easy.hop({
      G,
      R: 16,
      vinkel: 13,
      over: 0.45,
      land: 23,
      deck: 5,
      flad: 5,
      under: 12.5,
      ud: 10,
      lige: 1.5,
      efter: 2.5,
      spor: lille,
      X: { vaeg: 2.2, blod: 2.4 },
    });
  easy
    .her('First Jumps', 14)
    .rails([bred(-3, 6, 0.25), bred(3, 6, 0.25)], { efter: 10 })
    .til(128);
  hop(3.5);
  hop(3.5);
  easy.rails([bred(-3, 7), bred(3, 6, 0.25)], { efter: 12 });
  hop(4);
  easy.knaek('Knuckle', 17, 7);
  easy.rails([bue(0, 9, 0.5, 0.3, { w: 0.9 })], { efter: 12 });
  easy.til(SV[0][1] + 14).her('More Jumps');
  hop(4);
  hop(4);
  easy.rails([bred(-3, 8), kasse(3, 7, 0.35)], { efter: 12 });
  hop(4);
  easy.her('Banked Slalom', 0, 'Banked turns from side to side').til(772);
  easy.her('Easy Boxes').rails([bred(0, 8)], { efter: 12 });
  hop(4);
  easy.rails([bred(-3, 9), ror(3, 8, 0.35)], { efter: 12 });
  hop(4.5);
  easy.knaek('Knuckle', 17, 7);
  easy.rails([hus(0, 13, 0.7)], { efter: 12 });
  hop(4.5);
  easy.rails([kasse(0, 9, 0.35)], { efter: 10 });
}

// ---------------------------------------------------------------------------------------------- Jib Park
const jibrail = (f, s, v = 13) => {
    const { x, form, profil, h = 0.5, ...o } = f;
    return {
      type: 'rail',
      shape: form,
      profile: profil ?? 'tube',
      w: profil === 'box' ? 0.42 : 0.12,
      x,
      s,
      yaw: 0,
      ramp: true,
      v,
      h,
      ...o,
    };
  },
  JIB = [
    // første række: én ting til hver linje, der kommer ind
    jibrail(bred(-58, 10, 0.35), 1128, 11),
    jibrail(knk(-30, 16, 0.9), 1130),
    jibrail(bue(-14, 18, 1.2), 1129),
    jibrail(ned(14, 16, 1), 1130),
    jibrail(kasse(30, 13, 0.5), 1130),
    jibrail(bred(58, 8, 0.3), 1128, 10),
    // trappen: fire gelændere, der begynder før det første trin og følger trinene ned
    ...[
      [-8.4, 'tube', 0.12],
      [-2.8, 'tube', 0.12],
      [2.8, 'tube', 0.12],
      [8.4, 'box', 0.5],
    ].map(([x, profile, w]) => ({
      type: 'rail',
      shape: 'gelaender',
      profile,
      w,
      len: 15,
      h: 0.7,
      x,
      s: TRAPPE - 4.6,
      yaw: 0,
      ramp: true,
      v: 11.5,
      trappe: 4.6, // så langt nede ad gelænderet begynder trinene
    })),
    jibrail(gel(-28, 15), TRAPPE - 4.6),
    jibrail(gel(28, 15, 0.55, { profil: 'box' }), TRAPPE - 4.6),
    jibrail(gel(-50, 13, 0.4, { profil: 'box', w: 0.9 }), TRAPPE - 4, 11),
    jibrail(gel(50, 13, 0.4, { profil: 'box', w: 0.9 }), TRAPPE - 4, 11),
    // midten
    jibrail(hus(0, 18, 0.8, { w: 1.4 }), 1212),
    jibrail(es(-17, 22, 11, 0.55), 1212),
    jibrail(dfd(16, 18, 1), 1214),
    jibrail(bue(-34, 16, 1.1, 0.4), 1213, 12),
    jibrail(ror(34, 14, 0.5), 1214, 12),
    jibrail(bred(-52, 9, 0.3), 1216, 10),
    jibrail(hus(52, 13, 0.6), 1214, 11),
    // den nederste terrasse
    jibrail(gel(-9, 17, 0.7), TERRASSE - 4.6),
    jibrail(gel(9, 17, 0.6, { profil: 'box' }), TERRASSE - 4.6),
    jibrail(gel(-26, 15, 0.5, { profil: 'box' }), TERRASSE - 4.4, 12),
    jibrail(gel(26, 15, 0.6), TERRASSE - 4.4, 12),
    // til sidst den store sorte bue lige foran huset
    jibrail(bue(0, 24, 2, 0.55), 1302),
    jibrail(ror(-17, 18, 0.6), 1304),
    jibrail(kasned(17, 16, 0.8), 1304),
    jibrail(bred(-29, 9, 0.3), 1304, 10),
    jibrail(bred(29, 9, 0.3), 1304, 10),
  ];

export const BJERG = saml(
  {
    format: 'skispil-bane',
    version: 3,
    name: 'Crab Park',
    seed: 29,
    len: LEN,
    glat: 60,
    side: 0.7,
    sideTop: -0.1,
    skov: 0.8,
    pisteHalf: 92,
    powder: 0.42,
    boelger: [46, SAML - 6],
    samles: SAML - 40, // herfra er sneen ens for alle
    profile: [...TOP, ...BUND],
  },
  [mediumRail, proRail, pro, medium, easy],
  JIB,
  [
    { x: -43.5, s: 1306, d: -1 },
    { x: 43.5, s: 1306, d: 1 },
  ],
);
// Jib Park er ikke en linje, men et område, som alle linjer ender i. På kortet står det som den sidste
BJERG.zoner = [{ navn: 'Jib Park', niveau: 'All levels', farve: '#7a3df0', s0: SAML, s1: LEN - 78 }];
BJERG.spawns.push(
  { navn: 'Jib Park', linje: 5, x: 0, s: SAML - 6, v: 13 },
  { navn: 'The Stairs', linje: 5, x: 0, s: TRAPPE - 28, v: 11.5 },
  { navn: 'Doghouse', linje: 5, x: 0, s: 1190, v: 12.5 },
  { navn: 'Last Rainbow', linje: 5, x: 0, s: 1280, v: 13 },
  { navn: 'Left Corner', linje: 5, x: -43.5, s: 1272, v: 12, tekst: 'A hip: straight over, or out over the side' },
  { navn: 'Right Corner', linje: 5, x: 43.5, s: 1272, v: 12, tekst: 'A hip: straight over, or out over the side' },
);
if (globalThis.process?.env.VIS)
  for (const l of [mediumRail, proRail, pro, medium, easy]) console.log(l.o.navn, 'slutter ved s', l.s.toFixed(0));
