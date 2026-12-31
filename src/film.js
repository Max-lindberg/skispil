import { BAAND, BYNAT } from './render/by.js';
import { KAMERA, blid, klem, saetKamera } from './render/filmhold.js';
import { FX } from './render/spray.js';
import { SLAG, begraens, lavMusik } from './musik.js';
import { Tekst } from './render/tekst.js';
import { Sang } from './sang.js';

/**
 * Urban film: klipper selv en skifilm af turen i et replay. Filmen har sin egen tid. Hvert klip viser et stykke af optagelsen fra ét kamera,
 * og optagelsen kan gå hurtigere og langsommere undervejs, så letning og landing rammer slagene i musikken.
 *
 *   åbning     det bedste trick lige i øjnene, og så titlen
 *   tricks     hvert trick vises helt og uden klip. De bedste kommer igen i slowmotion fra to nye steder, og imellem er der korte klip af ski og by
 *   slut       han kører væk, og så teksten
 *
 * Alt er regnet ud fra optagelsen og nummeret på klipningen (`snit`), så den samme film altid er ens. "New cut" lægger én til nummeret.
 */
const rng = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** En blød kurve gennem punkterne [sekunder i klippet, tid i optagelsen], som aldrig går baglæns (Fritsch-Carlson). Svaret er [tid, fart], så farten glider. */
function kurve(A) {
  const n = A.length,
    d = A.slice(1).map((q, i) => (q[1] - A[i][1]) / (q[0] - A[i][0])),
    m = A.map((_, i) =>
      !i ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]),
    );
  return (f) => {
    let i = 0;
    while (i < n - 2 && f >= A[i + 1][0]) i++;
    const h = A[i + 1][0] - A[i][0],
      x = klem((f - A[i][0]) / h, 0, 1),
      y = x * x,
      z = y * x,
      [, a] = A[i],
      [, b] = A[i + 1];
    return [
      (2 * z - 3 * y + 1) * a + (z - 2 * y + x) * h * m[i] + (3 * y - 2 * z) * b + (z - y) * h * m[i + 1],
      ((6 * y - 6 * x) * (a - b)) / h + (3 * y - 4 * x + 1) * m[i] + (3 * y - 2 * x) * m[i + 1],
    ];
  };
}

/** Finder hop, rails og styrt mellem a og b: { a, b, art, luft, rail, v }. Et hop op på et rail og ned igen er ét trick, og ind og af er, hvornår han er på railet. v = hvor godt det er. */
export function kunster(R, a, b) {
  const D = R.data,
    f = (i, q) => D[R.plads(i) + R.ns + q],
    stk = [];
  for (let i = R.find(a); i <= R.find(b); i++) {
    const art = f(i, FX.phase) === 5 ? 'styrt' : f(i, FX.rail) ? 'rail' : f(i, FX.ground) ? 'sne' : 'luft',
      t = f(i, 0);
    if (stk.at(-1)?.art === art) stk.at(-1).b = t;
    else stk.push({ art, a: stk.at(-1)?.b ?? t, b: t, i });
  }
  const L = [];
  let k = null;
  for (const s of stk) {
    const l = s.b - s.a;
    if (s.art === 'sne' && l > 0.16) k = null;
    else if (s.art !== 'sne' && !(s.art === 'luft' && l < 0.12)) {
      if (!k) L.push((k = { a: s.a, b: s.b, luft: 0, rail: 0, styrt: 0 }));
      k.b = s.b;
      if (s.art === 'styrt') k.styrt ||= s.a;
      else k[s.art] += l;
      if (s.art === 'rail') {
        k.ind ??= s.a;
        k.af = s.b;
      }
    }
  }
  return L.filter((q) => q.rail > 0.2 || q.luft > 0.45 || q.styrt).map((q) => {
    // hvor meget drejer han undervejs, og griber han fat?
    let rot = 0,
      greb = 0;
    for (let i = R.find(q.a); i < R.find(q.b) - 2; i += 2) {
      const A = R.plads(i),
        B = R.plads(i + 2),
        d = Math.abs(D[A + 3] * D[B + 3] + D[A + 4] * D[B + 4] + D[A + 5] * D[B + 5] + D[A + 6] * D[B + 6]);
      rot += 2 * Math.acos(Math.min(1, d));
      if (f(i, FX.grabL) || f(i, FX.grabR)) greb += 1 / 30;
    }
    if (q.styrt) q.b = Math.min(q.b, q.styrt + 1.6);
    return {
      ...q,
      art: q.styrt ? 'styrt' : q.rail > 0.2 ? 'rail' : 'hop',
      v: q.luft * 5 + q.rail * 4 + rot * 0.9 + greb * 3 + (q.styrt ? 4 : 0),
    };
  });
}

/** Kameraer, der kører med ham. V = de vinkler, de må være i (0 = lige bagved, 1,57 = ved siden af, 3,14 = foran). */
const MED = {
  hale: {
    V: [0.15, 0.45, 0.8, 1.15, 1.5],
    bedst: 0.85,
    afst: 1.15,
    fri: 0.52,
    hoejde: 0.28,
    fov: 92,
    glas: 'doed',
    skaev: 0.09,
  }, // fiskeøjet lige i hælene
  front: {
    V: [1.7, 2.05, 2.4, 2.75],
    bedst: 2.3,
    afst: 1.2,
    fri: 0.52,
    hoejde: 0.28,
    fov: 92,
    glas: 'doed',
    skaev: 0.05,
  }, // baglæns foran ham
  ben: { V: [0.15, 0.45, 0.8, 1.15, 1.5], bedst: 1.15, afst: 1.35, hoejde: 0.24, fov: 40, kam: 'ben' }, // kun ski og bukser
  side: { V: [1.2, 1.4, 1.6, 1.85], bedst: 1.55, afst: 3.6, hoejde: 0.42, fov: 44, frem: 0.35, op: -0.12, lys: 2.6 }, // ved siden af med en almindelig linse
};

export class Film {
  constructor(R) {
    this.R = R;
    this.g = R.g;
    this.snit = 0;
    this.lyd = true; // musikken
    this.sang = null; // spillerens egen sang (sang.js) i stedet for spillets beat
    this.slag = SLAG;
    this.by = true; // byen om natten. Ellers er det parken i spillerens eget lys
    this.tid = 0;
    this.klip = [];
  }
  get len() {
    return this.klip.at(-1)?.f1 ?? 0;
  }
  /** Turens tricks i den rækkefølge, de blev lavet. Højst syv, og de bedste vinder. Et trick, der er klippet over i enden, er ikke med. */
  get tricks() {
    const { R } = this,
      b = Math.max(R.in + 0.3, R.out),
      n = [R.spor.id, R.in, b].join();
    if (this._n !== n) {
      this._n = n;
      this._T = kunster(R, R.in, b)
        .filter((q) => q.a > R.in + 0.25 && (q.b < b - 0.1 || q.styrt))
        .sort((x, y) => y.v - x.v)
        .slice(0, 7)
        .sort((x, y) => x.a - y.a);
    }
    return this._T;
  }

  // ------------------------------------------------------------------ ind og ud
  /** Bygger byen, sætter lys og look og klipper filmen. */
  aabn() {
    const { g, R } = this,
      W = g.world;
    this.aaben = true;
    if (this.by) {
      // arbejdslamperne stilles, hvor det sker
      const S = R.spor,
        steder = this.tricks.map((q) => {
          const t = q.styrt || (q.art === 'rail' ? (q.ind + q.af) / 2 : (q.a + q.b) / 2),
            { x, y, z } = S.glat(t, 0.1);
          return { x, y, z, yaw: S.glat(t, 0.42).yaw };
        });
      W.by(S, R.in, R.out, steder);
      if (W.T !== BYNAT) g.lys(BYNAT);
    } else this.#park();
    g.post.filmlook = BAAND;
    this.tekst ??= new Tekst(g.renderer);
    this.lav();
    // Det, der kun skal laves én gang, laves nu, mens der står «Cutting your film …». Midt i filmen ville billedet stå stille imens: 0,9 s for det fine tøj og 0,3 s for slutteksten
    g.view.fint();
    this.tekst.klar(this.klip.map((k) => k.tekst).filter(Boolean));
    g.post.klarTekst();
    g.post.klar(g.world.scene, g.camera); // byen har to lamper mere end parken, så alle materialer skal oversættes igen, også tøjet, der først ses tæt på
    this.til(0);
  }
  #park() {
    const W = this.g.world;
    W.by(null);
    if (W.T === BYNAT) this.g.lys(this.g.time0);
  }
  luk() {
    if (!this.aaben) return;
    this.aaben = false;
    this.#park();
    const P = this.g.post;
    P.filmlook = null;
    P.solFri = undefined;
    this.tekst?.ryd();
    P.ryk = 0;
    P.zoom = 1;
    this.stop();
  }

  // ------------------------------------------------------------------ klipningen
  /** Et klip på n slag fra slaget f. A = [[slag, tid], ...]: hvor langt optagelsen er nået på bestemte slag i klippet. kam = fra kamera(). */
  skud(f, n, A, kam, o = {}) {
    const B = this.slag,
      k = { f0: f * B, f1: (f + n) * B, tid: kurve(this.#inde(A).map(([s, t]) => [s * B, t])), fase: 0, ...kam, ...o };
    [k.r0] = k.tid(0);
    [k.r1] = k.tid(n * B);
    k.rate = (k.r1 - k.r0) / (n * B);
    if (k.lampe === undefined) k.lampe = this.#lampe(k);
    return k;
  }
  /** Hele klippet skal ligge inden for ét løb. Ellers ville kameraet følge med ham op til næste start. */
  #inde(A) {
    const { R } = this,
      S = R.spor,
      i = S.find(klem(A[A.length >> 1][1], R.in, R.out)),
      lo = Math.max(R.in, S.t[S.fra[i]]),
      hi = Math.min(R.out, S.t[S.til[i]]);
    let foer = -1e9;
    return A.map(([s, t]) => [s, (foer = Math.max(foer + 1e-4, klem(t, lo, hi)))]);
  }

  lav() {
    const { R } = this,
      S = R.spor,
      B = (this.slag = this.sang?.slag ?? SLAG), // et slag i sekunder
      a = R.in,
      b = Math.max(R.in + 0.3, R.out),
      T = this.tricks,
      r = rng(this.snit * 7919 + Math.round(S.x[R.find(R.in)] * 31) + 1),
      bedst = new Set([...T].sort((x, y) => y.v - x.v).slice(0, klem(Math.ceil(T.length * 0.6), 1, 4))),
      K = (this.klip = []);
    let f = 0, // i slag
      side = r() < 0.5 ? 1 : -1;
    this.brugt = [];
    const ind = (n, A, navne, o = {}) => {
        const k = this.skud(f, n, A, this.#valg(navne, A[0][1], A.at(-1)[1], { side, r, ...o }), {
          fase: r() * 40,
          ...o,
        });
        f += n;
        K.push(k);
        return k;
      },
      // pynt: n slag i halv fart, mens han kører hen mod tiden t
      fyld = (n, t) => {
        for (let u = t - n * B * 0.5; n > 0;) {
          const l = Math.min(2, n);
          ind(
            l,
            [
              [0, u],
              [l, (u += l * B * 0.5)],
            ],
            ['snude', 'ben', 'fugl', 'side'],
            { langsom: true },
          );
          n -= l;
        }
      };

    // ---- åbningen: det bedste trick lige i øjnene på det første slag, titlen, og så hen til det første trick
    const top = [...T].sort((x, y) => y.v - x.v)[0];
    if (top) {
      const u = top.styrt ? top.styrt - 0.5 : top.a + (top.b - top.a) * 0.34;
      ind(
        2,
        [
          [0, u],
          [2, u + 2 * B * 0.45],
        ],
        ['front', 'hale', 'side'],
        { langsom: true, tone: 0, blitz: u },
      );
    }
    {
      const t = (T[0]?.a ?? b) - 0.7,
        plads = t - Math.max(a, S.t[S.fra[S.find(t)]]) > 1.1, // er der tilløb nok til at vise det?
        L = [
          [2, 0.5, ['lygte', 'tele', 'fugl'], { tekst: 'titel' }],
          ...(plads || !top
            ? [
                [2, 0.55, ['tele'], { tekst: 'firma', stor: 0.42 }],
                [1, 0.4, ['snude', 'side']],
                [1, 0.4, ['ben', 'hale']],
              ]
            : []),
          ...(top ? [] : [[2, 0.5, ['hale', 'front']]]),
        ],
        l = L.reduce((s, [n, v]) => s + n * v * B, 0);
      let u = Math.max(a, S.t[S.fra[S.find(t)]], t - l);
      for (const [n, v, navne, o] of L) {
        const e = u + n * v * B;
        ind(
          n,
          [
            [0, u],
            [n, e],
          ],
          navne,
          { langsom: true, ...o },
        );
        u = Math.max(a, Math.min(e, t - 0.4)); // er tilløbet kort, viser to klip det samme fra hver sit sted
      }
    }
    // ---- tricks
    let slut = -1e9;
    T.forEach((q, i) => {
      if (f % 4) fyld(4 - (f % 4), Math.max(slut + 0.6, q.a - 0.9)); // hvert trick begynder på ét i takten
      side = -side;
      // hele tricket uden klip, og landingen falder på et slag
      const lo = Math.max(a, S.t[S.fra[S.find(q.a)]]),
        l = q.b - q.a;
      let m = Math.ceil((l + 0.75) / B);
      while (m > 1 && q.b - m * B < Math.max(lo, slut - 0.3) && (m - 1) * B > l + 0.2) m--;
      const hale = q.styrt ? 2 : 1,
        L = [
          ['hale', 'front', 'side', 'tele'],
          ['front', 'hale', 'side', 'tele'],
          ['hale', 'side', 'front', 'tele'],
          ['side', 'hale', 'front', 'tele'],
        ][(i + this.snit) % 4];
      ind(
        m + hale,
        [
          [0, q.b - m * B],
          [m, q.b],
          [m + hale, q.b + hale * B],
        ],
        L,
        { trick: q },
      );
      slut = q.b + hale * B;
      if (!bedst.has(q)) return;
      // og de bedste en gang til: hurtigt ind, langsomt i det rette øjeblik, og landingen på et slag
      const s = { langsom: true, ryk: 1 },
        af = (x, y) => ((i + this.snit) % 2 ? [y, x] : [x, y]);
      if (q.styrt)
        ind(
          4,
          [
            [0, q.styrt - 0.45],
            [1, q.styrt],
            [3, q.styrt + 0.45],
            [4, q.styrt + 1.1],
          ],
          ['front', 'hale', 'tele', 'fugl'],
          { ...s, t: q.styrt, blitz: q.styrt },
        );
      else if (q.art === 'rail') {
        if (q.af - q.ind > 0.7)
          ind(
            2,
            [
              [0, q.ind - 0.4],
              [0.7, q.ind],
              [2, q.ind + 0.4],
            ],
            [...af('stik', 'ben'), 'snude', 'side'],
            { ...s, t: q.ind },
          );
        ind(
          3,
          [
            [0, q.af - 0.45],
            [1, q.af - 0.05],
            [2, q.b],
            [3, q.b + 0.6],
          ],
          [...af('tele', 'fugl'), 'front', 'ben'],
          { langsom: true, t: q.b, stor: 0.5 },
        );
      } else {
        ind(
          3,
          [
            [0, q.a - 0.25],
            [0.6, q.a + 0.05],
            [3, q.a + l * 0.68],
          ],
          [...af('side', 'snude'), 'front', 'tele'],
          { ...s, t: q.a + l * 0.4, stor: 0.5, snap: q.a, blitz: q.a + l * 0.45 },
        );
        if (l > 1)
          ind(
            2,
            [
              [0, q.a + l * 0.4],
              [2, q.a + l * 0.58],
            ],
            ['under', 'fugl', 'front'],
            { langsom: true, t: q.a + l * 0.5 },
          );
        else
          ind(
            2,
            [
              [0, q.b - 0.3],
              [1, q.b],
              [2, q.b + 0.3],
            ],
            [...af('stik', 'side'), 'ben', 'fugl'],
            { langsom: true, t: q.b },
          );
      }
    });
    if (!T.length) {
      // kun kørsel: et nyt kamera to gange i hver takt
      const L = [['hale'], ['ben'], ['front'], ['tele'], ['snude'], ['side'], ['fugl']];
      for (let t = a, i = this.snit; t < b - 1.2 && K.length < 20; t += 2 * B, i++) {
        side = -side;
        ind(
          2,
          [
            [0, t],
            [2, t + 2 * B],
          ],
          L[i % 7],
          { stor: 0.42 },
        );
      }
      slut = b;
    }
    // ---- han kører væk, og så teksten
    {
      const e = Math.min(b, S.t[S.til[S.find(klem(slut - 0.1, a, b))]]),
        u = Math.min(slut, e - 4 * B * 0.5),
        n = 4 + ((4 - (f % 4)) % 4);
      ind(
        n,
        [
          [0, u],
          [n, u + n * B * 0.5],
        ],
        ['tele'],
        { ud: true, langsom: true, bagved: true, stor: 0.36 },
      );
      K.push({
        ...K.at(-1),
        f0: f * B,
        f1: (f + 6) * B,
        sort: true,
        tekst: 'slut',
        ud: false,
        tid: () => [K.at(-2).r1, 0],
      });
    }
    this.lydspor();
    return K;
  }
  /** Lægger musik på det, der er klippet. */
  lydspor() {
    const K = this.klip,
      ned = K.find((k) => k.trick)?.f0 ?? 8 * this.slag;
    this.stop();
    this.musik = null;
    this.nu = -1;
    const klar = (this.musikKlar = this.sang
      ? Promise.resolve(this.sang.til(this.len, ned, this.snit))
      : lavMusik(K, this.len));
    klar.then((m) => {
      if (klar !== this.musikKlar) return; // der er klippet om imens
      begraens(m.buffer, 0.98);
      this.musik = m;
      this.spil();
    });
  }

  /** Spillerens egen sang i stedet for spillets beat. Filmen klippes om til dens tempo. Uden bytes er det spillets eget beat igen. */
  async vaelgSang(bytes, navn = '') {
    this.sang = bytes ? await Sang.aabn(bytes, navn) : null;
    this.snit = 0; // det bedste sted i sangen først. New cut tager det næste
    this.lyd = true;
    if (!this.aaben) return this.sang;
    this.lav();
    this.til(0);
    return this.sang;
  }

  // ------------------------------------------------------------------ kameraerne
  /** Det første kamera på listen, der kan se ham ordentligt. Et, der lige er brugt, må vente. */
  #valg(navne, a, b, o) {
    let v = null;
    navne.forEach((navn, i) => {
      if (v && v.pris + v.straf < 0.34) return;
      const k = this.kamera(navn, a, b, o);
      if (!k) return;
      k.straf = i * 0.05 + (this.brugt.includes(navn) ? 0.4 : 0);
      if (!v || k.pris + k.straf < v.pris + v.straf) v = k;
    });
    v ??= this.kamera('hale', a, b, o);
    this.brugt = [this.brugt.at(-1), v.navn];
    return v;
  }
  /**
   * Et kamera til tiden a til b i optagelsen. pris = hvor dårligt han kan ses, 0 er perfekt. side = 1 er højre. t = det øjeblik, det gælder.
   * hale, front, ben, side: kører med ham. snude: sidder på skien og kigger tilbage. fugl: oppefra. stik: fiskeøje helt tæt på det sted, hvor det sker.
   * under: fiskeøje i sneen midt under hoppet. tele: lang linse længere nede ad gaden. lygte: sneen under en gadelygte. egne = tal, der gælder i stedet for kameraets faste.
   */
  kamera(navn, a, b, { side = 1, t = (a + b) / 2, r = () => 0.5, stor = 0.4, bagved = false, egne = {} } = {}) {
    const S = this.R.spor;
    if (MED[navn]) {
      const { V, kam = 'foelg', fov, glas, skaev = 0, frem, op, lys, ...m } = { ...MED[navn], ...egne },
        vej = (s) => S.vej(a - 0.1, b + 0.1, { ...m, vinkler: V.map((v) => v * s) }),
        A = vej(side),
        C = A.pris < 0.35 ? A : vej(-side),
        v = A.pris < C.pris + 0.35 ? A : C;
      return { navn, kam, vej: v, pris: v.pris, fov, glas, frem, op, lys, skaev: skaev * -Math.sign(v.v((a + b) / 2)) };
    }
    if (navn === 'snude')
      return { navn, kam: 'snude', ski: side > 0 ? 1 : 0, pris: 0.08, fov: 92, glas: 'doed', uro: 0.25, ...egne };
    if (navn === 'fugl') return { navn, kam: 'fugl', drej: side * 0.5, pris: 0.1, fov: 46, uro: 0.5, ...egne };
    const c = S.glat(t, 0.1),
      y0 = S.glat(t, 0.6).yaw,
      B = this.by ? this.g.world.byen : null,
      L = [],
      sted = (l, s) => [c.x + Math.cos(y0) * s + Math.sin(y0) * l, c.z + Math.sin(y0) * s - Math.cos(y0) * l]; // l meter fremme og s til højre
    if (navn === 'lygte') {
      const q = B?.lygter.reduce((v, o) => {
        const d = Math.hypot(o.x - c.x, o.z - c.z);
        return d < (v?.d ?? 60) ? { d, o } : v;
      }, null)?.o;
      if (!q) return null;
      const [x, y, z] = q.lys;
      return {
        navn,
        kam: 'fast',
        p: [x + q.nx * 2.4 - q.nz * 3.2, y - 3.1, z + q.nz * 2.4 + q.nx * 3.2],
        maal: [x, y - 0.5, z],
        pris: 0,
        fov: 50,
        uro: 1.2,
      };
    }
    if (navn === 'under') {
      // midt under svævet, så han flyver lige hen over linsen
      for (const s of [-0.8, -0.45, 0.45, 0.8])
        for (const l of [-1.4, -0.5, 0.4, 1.3]) {
          const [x, z] = sted(l, s),
            p = [x, Math.max(S.sne(x, z) + 0.22, c.y - 1.5), z]; // er der langt ned, holder han kameraet op på en stang
          if (S.iKlods(x, p[1], z, 0.3)) continue;
          L.push([p, 1 - this.#syn(p, a, b, 2.4, 2.4) + S.daekket(p, [c.x, c.y, c.z]) * 0.6 + r() * 0.05]);
        }
      const v = L.sort((x, y) => x[1] - y[1])[0];
      return v && { navn, kam: 'fast', p: v[0], pris: v[1], fov: 92, glas: 'doed', traeg: 0.09, uro: 0.6, ...egne };
    }
    if (navn === 'stik') {
      for (const s of [-1, 1])
        for (const d of [1.25, 1.6, 2.1])
          for (const l of [-0.6, 0.6, 1.6, 2.8])
            for (const h of [0.3, 0.75, 1.3]) {
              const [x, z] = sted(l, s * d),
                p = [x, S.sne(x, z) + h, z],
                e = Math.hypot(c.x - x, c.y - p[1], c.z - z);
              if (S.iKlods(x, p[1] - 0.1, z, 0.25)) continue;
              L.push([
                p,
                1 -
                  this.#syn(p, a, b, 2, 2.4) +
                  S.daekket(p, [c.x, c.y, c.z]) * 0.9 +
                  Math.max(0, e - 2.3) * 0.5 +
                  r() * 0.06,
              ]);
            }
      const v = L.sort((x, y) => x[1] - y[1])[0];
      return v && { navn, kam: 'fast', p: v[0], pris: v[1], fov: 92, glas: 'doed', traeg: 0.07, uro: 0.5, ...egne };
    }
    // tele
    for (const l of bagved ? [-8, -12, -17] : [10, 15, 21, 27])
      for (const s of [-10, -6.5, -3.5, 3.5, 6.5, 10])
        for (const h of [0.7, 1.5, 5.5]) {
          const [x, z] = sted(l, s),
            p = [x, S.sne(x, z) + h, z];
          L.push([p, 1 - this.#syn(p, a, b, 15, 9) + r() * 0.3 + (h > 5 ? 0.08 : 0)]);
        }
    const [p, pris] = L.sort((x, y) => x[1] - y[1])[0],
      e = S.glat(a + (b - a) * 0.7, 0.1),
      d = Math.hypot(e.x - p[0], e.y - p[1], e.z - p[2]);
    return {
      navn,
      kam: 'fast',
      p,
      pris: pris - 0.1,
      fov: klem((360 / Math.PI) * Math.atan(0.95 / stor / d), 7, 40),
      traeg: 0.16,
      uro: 1.5,
      ...egne,
    };
  }
  /** Hvor godt kan han ses herfra mellem a og b? 1 = hele tiden og i den rigtige afstand. */
  #syn(p, a, b, afst, vidde) {
    const S = this.R.spor,
      B = this.by ? this.g.world.byen : null;
    let ok = 0,
      naer = 1e9;
    for (let i = 0; i <= 10; i++) {
      const c = S.glat(a + ((b - a) * i) / 10, 0.05, _a),
        d = Math.hypot(c.x - p[0], c.y - p[1], c.z - p[2]);
      naer = Math.min(naer, d);
      if (S.frit(...p, c.x, c.y + 0.2, c.z) && S.frit(...p, c.x, c.y - 0.6, c.z) && !(B && d > 9 && B.iVejen(p, c)))
        ok += 1 / (1 + Math.max(0, Math.abs(d - afst) - vidde) / vidde / 2);
    }
    return naer < 0.95 ? 0 : ok / 11;
  }
  /** Den arbejdslampe, der står bag ham set fra kameraet, så han får en lysende kant. */
  #lampe(k) {
    const S = this.R.spor,
      t = (k.r0 + k.r1) / 2,
      c = S.glat(t, 0.1),
      { p } = this.#stil(k, t),
      e = Math.hypot(c.x - p[0], c.z - p[2]) || 1;
    let v = null,
      bedst = -0.5;
    for (const q of (this.by && this.g.world.byen?.projektoerer) || []) {
      const d = Math.hypot(q.x - c.x, q.z - c.z),
        m = ((q.x - c.x) * (c.x - p[0]) + (q.z - c.z) * (c.z - p[2])) / d / e - d * 0.02;
      if (d < 17 && m > bedst) {
        bedst = m;
        v = q;
      }
    }
    return v;
  }
  #stil(k, t) {
    return KAMERA[k.kam](this.R.spor, t, k);
  }

  // ------------------------------------------------------------------ afspilning
  ved(f) {
    const K = this.klip;
    let i = 0;
    while (i < K.length - 1 && f >= K[i + 1].f0 - 1e-6) i++;
    return i;
  }
  /** Går til et sted i filmen. */
  til(f) {
    this.tid = klem(f, 0, Math.max(0, this.len - 0.001));
    this.nu = -1;
    this.hop = true; // næste billede er et klip
    this.spil();
  }
  /** Et kort skub i billedet på hvert slag på stortrommen, 0-1. */
  #puls(f) {
    let v = 0;
    if (this.lyd)
      for (const [t, k] of this.musik?.stor ?? [])
        if (f >= t && f - t < 0.4) v = Math.max(v, k * Math.exp((t - f) / 0.085));
    return v;
  }
  /** Ét billede: filmtiden f, og dt sekunder siden det forrige. fin = video, hvor der er tid til at gøre det pænere. */
  billede(f, dt, { fin = false, lyd, lydT } = {}) {
    const { R, g } = this,
      i = this.ved(f),
      k = this.klip[i],
      nyt = i !== this.nu,
      s = f - k.f0,
      [t, fart] = k.tid(s),
      hop = nyt && (this.hop || Math.abs(t - R.time) > 0.08);
    let sdt = klem(t - R.time, 0, 0.1);
    this.nu = i;
    this.hop = false;
    if (hop) {
      R.spring(t, fin ? 0.7 : 0.1); // 0,1 s tilløb er nok til tøjet, og mere kan ses som et hak
      lyd?.reset();
      sdt = 0;
    } else {
      R.time = t;
      R.sample(t, R.S, R.F);
      g.stamp(R.S);
    }
    if (!k.sort) lyd?.step(R.F, g.sim.terrain, R.S, lydT, Math.max(0.05, fart));
    else lyd?.s.quiet(lydT);
    const P = g.post,
      by = this.by && g.world.byen,
      l = k.f1 - k.f0;
    P.ryk = k.ryk ? Math.max(0, 1 - s / 0.13) : k.ud ? blid(0.16, 0, l - s) : 0; // båndet hopper, når der klippes til slowmotion, og lige før teksten til sidst
    const puls = k.sort ? 0 : this.#puls(f);
    P.zoom = 1 - 0.028 * (k.stoed ?? 1) * puls;
    P.moerk = k.sort ? 1 : k.ud ? blid(1.1, 0.12, l - s) : i === 0 && k.tone !== 0 ? blid(k.tone ?? 0.7, 0, s) : 0;
    if (by) {
      by.blitz = k.blitz && t >= k.blitz ? Math.exp(-(t - k.blitz) / Math.max(0.05, fart) / 0.05) : 0;
      by.valgt = k.lampe;
      by.farve = k.farve;
      by.kameraK = k.lys ?? 1;
      by.styrke = (k.styrke ?? 1) * (0.86 + 0.7 * puls * (k.puls ?? 1)); // lampen slår med stortrommen
    }
    this.tekst.vis(k.tekst ?? null, s, l, fin);
    P.tekst = this.tekst;
    const tegn = (d) => g.draw(R.S, R.F, d ? sdt : 0, d, (cam) => this.#kamera(cam, k, t, s, nyt && d === dt));
    tegn(dt);
    if (nyt && fin) for (let n = 0; n < 6; n++) tegn(0); // det første billede efter et klip bygges op, så det er lige så skarpt som resten
    P.tekst = null;
    P.moerk = 0;
  }
  #kamera(cam, k, t, s, klip) {
    let fov = k.fov;
    if (k.snap && k.navn === 'tele') fov *= 1 + 0.75 * (1 - blid(k.snap - 0.12, k.snap + 0.1, t)); // et hurtigt zoom, når han letter
    cam.fov = Math.min(100, fov * (k.glas || cam.aspect > 1 ? 1 : 1.15));
    saetKamera(cam, this.R.spor, t, this.#stil(k, t), { uro: k.uro ?? 1.15, fase: k.fase, skaev: k.skaev ?? 0 });
    // kameraet slynges væk til sidst i klippet og ind i det næste
    const l = k.f1 - k.f0,
      e = (k.ud_ ?? 0) * Math.max(0, 1 - (l - s) / 0.12) ** 2 - (k.ind_ ?? 0) * Math.max(0, 1 - s / 0.14) ** 2;
    if (e) cam.rotateY(e * 1.2);
    // står der noget mellem kameraet og lampen, er der intet genskær i linsen
    const L = this.by && k.lampe?.lys,
      B = this.g.world.byen,
      c = cam.position;
    if (L)
      this.g.post.solFri =
        this.R.spor.frit(c.x, c.y, c.z, ...L) &&
        !B.iVejen([c.x, c.y, c.z], { x: L[0], z: L[2] }) &&
        !this.#foran(c, L, t);
    cam.updateProjectionMatrix();
    return { glas: k.glas && [k.glas, 1], klip };
  }
  /** Kører han selv ind foran lampen? */
  #foran(c, L, t) {
    const q = this.R.spor.glat(t, 0.05, _a),
      v = [L[0] - c.x, L[1] - c.y, L[2] - c.z],
      l = Math.hypot(...v),
      s = klem(((q.x - c.x) * v[0] + (q.y - c.y) * v[1] + (q.z - c.z) * v[2]) / l / l, 0, 1);
    return Math.hypot(c.x + v[0] * s - q.x, (c.y + v[1] * s - q.y) * 0.45, c.z + v[2] * s - q.z) < 0.28;
  }
  frame(dt) {
    const { R } = this;
    if (R.playing) {
      this.tid = this.#ur(dt);
      if (this.tid >= this.len) this.til(0);
    }
    if (R.playing !== this.gik) {
      this.gik = R.playing;
      R.playing ? this.spil() : this.stop();
    }
    this.billede(this.tid, R.playing ? dt : 0, { lyd: R.playing ? R.sound : null });
    if (!R.playing) R.sound?.s.quiet();
  }

  /**
   * Filmens tid i det næste billede. Spiller musikken, er det den, der er uret: står billedet stille et øjeblik, springer filmen frem bagefter, så klippene bliver ved med at ligge på slagene.
   * Filmen går aldrig baglæns. Er den lidt foran, venter den. Er den langt foran, fordi lyden kom sent i gang, begynder musikken igen dér, hvor filmen er.
   */
  #ur(dt) {
    const t = this.tid + dt,
      c = this.kilde && this.R.sound.s.ctx;
    if (!c || c.state !== 'running') return t;
    this.stille = c.currentTime === this.slaget ? this.stille + dt : 0;
    this.slaget = c.currentTime;
    if (this.stille > 0.3) return t; // lydens ur går ikke, så det skal filmen ikke vente på
    const e = c.currentTime - this.nul - (c.outputLatency || 0) - t;
    if (e < -0.4) {
      this.tid = t;
      this.spil(true);
      return t;
    }
    return Math.max(this.tid, t + (Math.abs(e) > 0.12 ? e : e * 0.08));
  }

  // ------------------------------------------------------------------ musik
  stop() {
    try {
      this.kilde?.stop();
    } catch {
      // den er allerede færdig
    }
    this.kilde = null;
  }
  /**
   * Spiller musikken fra det sted, filmen er nået til. Lyden er lidt om at nå ud, især i trådløse høretelefoner. Fra begyndelsen venter filmen på den, så det første slag er med.
   * Midt i filmen begynder musikken i stedet lidt længere fremme.
   */
  spil(midt = this.tid > 0.5) {
    this.stop();
    const s = this.R.sound?.s;
    if (!this.aaben || !this.lyd || !this.musik || !s || !this.R.playing || this.R.busy) return;
    const k = (this.kilde = s.ctx.createBufferSource()),
      v = s.ctx.createGain(),
      fra = this.tid + (midt ? s.ctx.outputLatency || 0 : 0);
    k.buffer = this.musik.buffer;
    v.gain.value = MUSIK * s.vol;
    k.connect(v).connect(s.ctx.destination);
    k.start(0, fra);
    this.nul = s.ctx.currentTime - fra; // lydens ur, da filmen begyndte
    this.stille = 0;
  }
}
/** Så højt spiller musikken i forhold til ski og vind. */
export const MUSIK = 0.7;
const _a = {};
