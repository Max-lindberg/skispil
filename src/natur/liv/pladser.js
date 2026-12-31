import { clamp, lerp, rng } from '../../core/math.js';
import { FOLK, maske, tilfaeldig } from './menneske.js';
import { KLIP } from './stillinger.js';
import { SPOR } from './spor.js';

/**
 * Hvor folk, redskaber og maskiner står. Intet sted er skrevet i hånden: alt regnes ud fra banens hop, rails, linjer, master og startsteder,
 * så det også passer på en bane, der bliver lavet om, og på dem, spilleren selv bygger. Samme bane giver altid de samme mennesker.
 * Intet må stå, hvor nogen kører: `fri` holder afstand til linjerne og til alt det, der ligger på dem.
 */
export class Pladser {
  /** vinduer = [{ x, y, z, b }]: midten af hver rude i husene og dens bredde (liv.js finder dem i den tegnede bane). Den største sidder i huset i dalen. */
  constructor(T, vinduer = []) {
    this.T = T;
    this.hus = vinduer.find((v) => v.b > 8) ?? null;
    this.hytter = vinduer.filter((v) => v.b < 4);
    this.dynger = [];
    this.vinduer = []; // lyset fra ruderne: [x, s, højde, retning x, retning s, rækkevidde, styrke]
    this.kanoner = []; // { x, y, z, yaw, lanse }
    this.spor = null; // pistemaskinens bane: { x(s), s0, s1 }
    this.roeg = []; // skorstene: [x, y, z]
    this.r = rng((T.map.seed ?? 11) * 131 + 17);
    this.folk = [];
    this.ting = []; // { slags, x, y, z, yaw, … }, se ting.js
    this.hop = this.#hop();
    this.#baner();
  }

  /** Hoppene, største afsæt først i hver klods: kanten, knækket og landingen, og hvor langt ud til siden klodsen når. */
  #hop() {
    const G = new Map();
    for (const k of this.T.kickers) {
      const n = k.gr ?? k;
      if (!G.has(n) || G.get(n).P.gap < k.P.gap) G.set(n, k);
    }
    return [...G.values()].map((k) => ({ k, gap: k.P.gap, L: k.L, kn: k.knuckle, end: k.knuckle + k.P.landLen }));
  }
  /** På en bane uden linjer er hvert hop, rail, knæk og startsted en bane for sig, som skal være fri: [x0, s0, c, n, længde, halv bredde]. */
  #baner() {
    const T = this.T,
      B = (this.B = []);
    for (const s of T.map.spawns) B.push([s.x, s.s - 2, 1, 0, 34, 3.4]);
    // på en bred linje er der plads ved siden af et hop, når man holder sig fra alt, hvad der bliver kørt på
    const alle = [...B];
    this.B2 = alle;
    for (const k of T.kickers)
      alle.push([
        k.x0 - k.n * 26,
        k.s0 - k.c * 26,
        k.c,
        k.n,
        k.knuckle + k.P.landLen + 52,
        Math.max(k.halfW + 2.2, (k.halfL ?? 0) + 2),
      ]);
    for (const k of T.knaek) alle.push([k.x0 - k.n * 8, k.s0 - k.c * 8, k.c, k.n, k.end + 24, k.halfW + 1]);
    for (const r of T.rails) alle.push([r.pts[0].x, -r.pts[0].z - 20, 1, 0, r.len + 34, 3 + (r.xmax - r.xmin)]);
    if (T.linjer) return;
    for (const k of T.kickers) B.push([k.x0 - k.n * 26, k.s0 - k.c * 26, k.c, k.n, k.end + 50, Math.max(k.fri ?? 0, k.halfW, k.halfL ?? 0) + 1.5]); // prettier-ignore
    for (const k of T.knaek) B.push([k.x0 - k.n * 12, k.s0 - k.c * 12, k.c, k.n, k.end + 40, k.halfW + 1]);
    for (const r of T.rails) B.push([r.pts[0].x, -r.pts[0].z - 22, 1, 0, r.len + 40, 3.5 + (r.xmax - r.xmin)]);
  }
  /** Kan man stå i (x, s) uden at være i vejen? m = så mange meter fra det nærmeste, og plads = så langt til træer og master, når det er noget stort. */
  fri(x, s, m = 1, plads = 0.5 + m * 0.4, inde = false) {
    const T = this.T;
    if (T.linjer && !inde && s > 60 && T.linjer.afstand(x, s) < m) return false;
    for (const [x0, s0, c, n, l, b] of inde ? this.B2 : this.B) {
      const u = (x - x0) * n + (s - s0) * c;
      if (u > 0 && u < l && Math.abs((x - x0) * c - (s - s0) * n) < b + m - 1) return false;
    }
    for (const o of T.obstacles) if ((o.x - x) ** 2 + (-o.z - s) ** 2 < (o.r + plads) ** 2) return false;
    return true;
  }
  /** Et sted til noget stort (m meter til hver side) mellem s0 og s1: midt imellem to linjer eller lige uden for den yderste. */
  plads(s0, s1, m, fra = 0) {
    const T = this.T,
      P = T.linjer;
    for (let s = s0; s < s1; s += 2.5) {
      const X = [];
      if (P) {
        for (let k = 0; k < P.L.length - 1; k++)
          X.push((P.midte(k, s) + P.bredde(k, s) + P.midte(k + 1, s) - P.bredde(k + 1, s)) / 2);
        const [v, h] = P.kanter(s);
        X.push(v - m - 3, h + m + 3);
      } else X.push(T.half + m + 2.2, -T.half - m - 2.2);
      for (let i = 0; i < X.length; i++) {
        const x = X[(i + fra) % X.length];
        if (this.fri(x, s, m, m)) return { x, s };
      }
    }
    return null;
  }
  /**
   * Et fladt sted på siden d (-1 eller 1) af hoppet, mellem u0 og u1 meter nede ad det, som højst ligger `ned` meter under det, der køres på.
   * De store hop er klodser på op til ni meter. Stod folk ved foden af dem, kunne ingen se noget, heller ikke dem. De står dér, hvor landingen når ned til bakken.
   */
  ved({ k }, u0, u1, d, ned = 1.3, m = 1) {
    const T = this.T,
      at = (u, v) => [k.x0 + k.n * u + k.c * v, k.s0 + k.c * u - k.n * v],
      h = (u, v) => {
        const [x, s] = at(u, v);
        return T.height(x, -s);
      };
    for (let u = u0; u <= u1; u += 1.5) {
      const top = h(u, 0);
      for (let v = Math.max(k.halfW, k.halfL ?? 0) + 1.2; v < 38; v += 0.5) {
        const y = h(u, d * v),
          [x, s] = at(u, d * v);
        if (top - y > ned) break;
        if (y - top < 2.5 && Math.abs(h(u, d * (v + 0.8)) - h(u, d * (v - 0.8))) < 0.62 && this.fri(x, s, m, undefined, true)) return { x, s, u, v }; // prettier-ignore
      }
    }
    return null;
  }
  y(x, s) {
    // sneen er trådt ned, hvor de står, så de synker kun lidt i
    return this.T.height(x, -s) + this.T.powder(x, -s) * 0.62;
  }

  /** Et menneske. mod = [x, s], han kigger imod, eller en vinkel. o = { klip, maske, saet, kig (hvor meget hovedet følger rytteren), jubel }. */
  stil(x, s, mod, o = {}) {
    const r = this.r,
      yaw = Array.isArray(mod) ? Math.atan2(-(mod[0] - x), mod[1] - s) : mod,
      p = {
        x,
        y: this.y(x, s),
        z: -s,
        yaw: yaw + (o.praecis ? 0 : (r() - 0.5) * 0.5),
        ...this.haeld(x, s),
        klip: KLIP[o.klip ?? 'lommer'],
        fart: (o.fart ?? 0.16) * (0.8 + r() * 0.45),
        fase: r(),
        maske: tilfaeldig(r, o.maske ?? 0, o.uden ?? 0),
        saet: o.saet ?? Math.floor(r() * FOLK),
        h: 0.93 + r() * 0.13,
        kig: o.kig ?? 0.9,
        jubel: o.jubel ?? 1,
        r: r(),
        // det, der ændrer sig undervejs
        hy: 0,
        hp: 0,
        glad: 0,
        til: 0,
        fra: 0,
        tal: new Float32Array(20),
      };
    p.tal.set([
      p.x,
      p.y,
      p.z,
      p.h,
      p.yaw,
      0,
      0,
      1,
      p.klip,
      p.fase,
      KLIP.jubel,
      0,
      0,
      0,
      0,
      p.saet,
      p.gx,
      p.gz,
      p.maske,
      p.r,
    ]);
    this.folk.push(p);
    return p;
  }
  saet(slags, x, s, yaw = 0, mere = {}) {
    const t = { slags, x, y: this.y(x, s), z: -s, yaw, ...mere };
    this.ting.push(t);
    return t;
  }
  /** Bakkens hældning målt over e meter til hver side. */
  haeld(x, s, e = 0.3) {
    return {
      gx: clamp((this.y(x + e, s) - this.y(x - e, s)) / (2 * e), -0.5, 0.5),
      gz: clamp((this.y(x, s - e) - this.y(x, s + e)) / (2 * e), -0.5, 0.5),
    };
  }
  dynge(x, s, r, h, mere = {}) {
    this.dynger.push({ x, s, r, h, ...mere });
  }
  /** Fodspor fra a til b i en let bue, med et skridt for hver 70 cm. */
  gaa(a, b) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      n = Math.floor(l / 0.7),
      bug = (this.r() - 0.5) * l * 0.2,
      nx = (b[1] - a[1]) / (l || 1),
      ns = -(b[0] - a[0]) / (l || 1);
    for (let i = 0; i <= n; i++) {
      const t = i / Math.max(1, n),
        w = Math.sin(t * Math.PI) * bug + (i % 2 ? 0.11 : -0.11);
      SPOR.push({
        x: lerp(a[0], b[0], t) + nx * w,
        z: -(lerp(a[1], b[1], t) + ns * w),
        yaw: Math.atan2(-(b[0] - a[0]), b[1] - a[1]) + (i % 2 ? -0.15 : 0.15),
      });
    }
  }

  // ------------------------------------------------------------------------------------------ hvem står hvor
  alt() {
    SPOR.length = 0;
    this.#start();
    const stor = [...this.hop].sort((a, b) => b.gap - a.gap).filter((h) => h.gap >= 7);
    this.hop.forEach((h) => this.#tilskuere(h, stor.indexOf(h)));
    this.#huse();
    this.#kanoner();
    this.#maskine();
    // vejen ind til de store hop. Til sidst, så alt andet står, hvor det stod
    const brugt = [];
    for (const h of stor) {
      if (brugt.some((s) => Math.abs(s - h.k.s0) < 60)) continue;
      brugt.push(h.k.s0);
      this.#tilloeb(h, brugt.length);
    }
    return this;
  }

  /** Tilløbet: pæle på begge sider, et skilt med størrelsen, og det, parkens folk har brugt og ladet stå. Hver ting kun én gang pr. hop. */
  #tilloeb(h, nr) {
    const { k } = h,
      r = this.r,
      d = nr % 2 ? 1 : -1,
      // det nærmeste frie sted uden for de spor, folk kører i, ind mod dette hop og dem ved siden af og ud fra det forrige
      naboer = this.hop.filter((q) => Math.abs(q.k.s0 - k.s0) < 45 && Math.abs(q.k.x0 - k.x0) < 14),
      ved = (u0, u1, e, m) => {
        const v0 = Math.max(...naboer.map((q) => (q.k.x0 - k.x0) * e + q.k.halfW)) + 2.6;
        for (let v = v0; v < v0 + 26; v += 0.5)
          for (let u = u0; u <= u1; u += 1.5) {
            const x = k.x0 + k.n * u + k.c * e * v,
              s = k.s0 + k.c * u - k.n * e * v;
            if (Math.abs(this.y(x + 0.8, s) - this.y(x - 0.8, s)) < 0.6 && this.fri(x, s, m, undefined, true))
              return { x, s };
          }
        return null;
      };
    for (const e of [-1, 1])
      for (let u = 2; u > -52; u -= 8 + r() * 3) {
        const q = ved(u - 1.4, u + 1.4, e, 0.5);
        if (q) this.saet('bambus', q.x, q.s, r() * 0.8, { h: 1.45 + r() * 0.4, flag: r() < 0.75 });
      }
    const a = ved(-14, 3, d, 1);
    if (a)
      this.saet('hopskilt', a.x, a.s, -d * 0.18, {
        str: h.gap >= 15 ? 'XL' : h.gap >= 11 ? 'L' : 'M',
        gab: Math.round(h.gap),
      });
    const b = ved(-25, -15, d, 1.2);
    if (b) {
      this.saet('bunke', b.x, b.s, 0.9 + r() * 0.5, this.haeld(b.x, b.s, 0.9));
      this.saet('skovl', b.x + d * 0.4, b.s + 1.4, r());
      this.dynge(b.x + d * 2.1, b.s + 0.5, 1.4, 0.6, { l: 1.4, klump: 0.8, yaw: k.yaw });
    }
    // to, der venter på tur
    const c = ved(-34, -22, -d, 1);
    if (c) {
      this.stil(c.x, c.s, [k.x0, k.s0 + h.L], { klip: 'stave', maske: maske('ski', 'stave'), jubel: 0.3 });
      this.stil(c.x - d * 1.1, c.s + 0.7, [c.x, c.s], { klip: 'snak', maske: maske('ski'), jubel: 0.3 });
    }
  }

  /** Ved starten: nogle snakker, en spænder støvlen, og en filmer den, der kører. */
  #start() {
    const T = this.T,
      sp = T.map.spawns[0],
      x = sp.x,
      s = sp.s,
      ned = Math.PI * 0, // kigger ned ad bakken
      P = (dx, ds, mod, o) => this.fri(x + dx, s + ds, 0.9) && this.stil(x + dx, s + ds, mod, { jubel: 0.4, ...o });
    P(-6.6, 7.4, [x - 5.2, s + 8.6], { klip: 'snak', maske: maske('ski') });
    P(-5.1, 9.0, [x - 6.6, s + 7.6], { klip: 'stave', maske: maske('ski', 'stave') });
    P(-7.3, 9.4, [x - 5.4, s + 8], { klip: 'hofte' });
    P(5.6, 8.2, 0.35, { klip: 'spaend', maske: maske('ski'), kig: 0.2 });
    P(7.6, 6.6, [x + 4, s + 12], { klip: 'stave', maske: maske('ski', 'stave') });
    P(6.9, 12.4, [x, s + 2], { klip: 'film', maske: maske('telefon'), jubel: 0 });
    P(-4.4, -1.8, ned, { klip: 'stave', maske: maske('ski', 'stave') });
    P(4.6, -2.6, ned + 0.3, { klip: 'lommer', maske: maske('ski') });
    P(-9.6, 13.2, [x - 2, s + 14], { klip: 'baer', maske: maske('skiSkulder') });
    const ting = (slags, dx, ds, yaw, mere) =>
      this.fri(x + dx, s + ds, 0.7) && this.saet(slags, x + dx, s + ds, yaw, mere);
    ting('stativ', -10.6, 5.5, 1.1, { l: 3 });
    ting('skipar', -8.6, 10.6, 0.5);
    ting('skipar', 8.9, 7.9, -0.4);
    ting('braet', 9.6, 8.3, -0.2);
    ting('rygsaek', 6.6, 7.2, 1.2);
    ting('hoejttaler', -8.7, 6.4, -0.9);
    ting('daase', -6.2, 6.5, 0.4);
    ting('luffe', 4.6, 9.4, 0.8);
    ting('skovl', 11.2, 5.2, 0.3);
    ting('rive', 11.7, 5.6, 0.2);
    // og imellem portalerne til linjerne
    if (T.linjer)
      for (let k = 0; k < T.linjer.L.length - 1; k++) {
        const m = (T.linjer.midte(k, 47) + T.linjer.midte(k + 1, 47)) / 2,
          q = this.r();
        if (!this.fri(m, 50, 0.9)) continue;
        this.stil(m - 0.6, 49.4, [m + 0.5, 50.6], {
          klip: q < 0.5 ? 'snak' : 'lommer',
          maske: maske('ski'),
          jubel: 0.3,
        });
        this.stil(m + 0.7, 50.3, [m - 0.6, 49.2], { klip: q < 0.5 ? 'stave' : 'hofte', maske: q < 0.5 ? maske('ski', 'stave') : 0, jubel: 0.3 }); // prettier-ignore
      }
  }

  /** Små flokke ved siden af knækket og landingen, og parkens egne folk ved kanten. nr = hoppets plads efter størrelse. */
  #tilskuere(h, nr) {
    const { k } = h,
      r = this.r,
      sted = (u, v) => [k.x0 + k.n * u + k.c * v, k.s0 + k.c * u - k.n * v],
      stort = h.gap >= 11.5,
      antal = stort ? [4 + Math.floor(r() * 4), 3 + Math.floor(r() * 3)] : h.gap >= 7 ? [2 + Math.floor(r() * 2), 0] : r() < 0.4 ? [2, 0] : [0, 0], // prettier-ignore
      foerst = r() < 0.5 ? 1 : -1;
    let u1 = h.kn + 6;
    antal.forEach((n, side) => {
      if (!n) return;
      const d = side ? -foerst : foerst,
        // den anden flok står længere nede, så der også er nogen foran ham, når han er landet
        a = this.ved(h, side ? u1 + 12 + r() * 7 : h.kn - 2 + r() * 3, h.kn + 66, d);
      if (!a) return;
      const u0 = a.u;
      if (!side) u1 = u0;
      let foer = null;
      for (let i = 0; i < n; i++) {
        // de står i en lille bue, to og to tæt sammen
        const u = u0 + i * 0.92 + (i >> 1) * 0.7 + (r() - 0.5) * 0.3,
          v = d * (a.v + 0.25 + (i % 2) * 0.55 + r() * 0.35),
          [x, s] = sted(u, v),
          kant = sted(h.L + h.gap * 0.45, 0),
          q = r();
        if (!this.fri(x, s, 0.9, undefined, true)) continue;
        if (foer && q < 0.3) {
          // vender sig om mod den ved siden af
          this.stil(x, s, [(foer.x + kant[0]) / 2, (-foer.z + kant[1]) / 2], { klip: 'snak' });
        } else if (q < 0.46) this.stil(x, s, kant, { klip: 'film', maske: maske('telefon'), jubel: 0.15 });
        else if (q < 0.62 && stort) {
          const p = this.stil(x, s, kant, { klip: 'sid', jubel: 0.6 });
          p.y += 0.05;
          p.tal[1] = p.y;
        } else if (q < 0.76) this.stil(x, s, kant, { klip: 'stave', maske: maske('ski', 'stave') });
        else this.stil(x, s, kant, { klip: q < 0.9 ? 'lommer' : 'hofte', maske: r() < 0.25 ? maske('ski') : 0 });
        foer = this.folk.at(-1);
        this.gaa([x, s], sted(u - 2 - r() * 4, v + d * (2 + r() * 2)));
      }
      // skiene står i sneen bag dem, og det, de har med, ligger omkring dem
      const bag = (slags, du, dv, mere) => {
        const [x, s] = sted(u0 + du, d * (a.v + dv));
        if (this.fri(x, s, 0.7, undefined, true)) this.saet(slags, x, s, r() * 6.28, mere);
      };
      for (let i = 0; i < n; i++) if (r() < 0.75) bag(r() < 0.78 ? 'skipar' : 'braet', -0.6 + i * 1.05 + r() * 0.4, 2.1 + r() * 0.9); // prettier-ignore
      if (r() < 0.7) bag('rygsaek', n * 0.5, 1.7);
      for (let i = r() * 3; i > 0; i--) bag('daase', r() * n, 0.2 + r() * 1.6);
      if (r() < 0.2) bag('luffe', -1.2, 0.5);
      if (r() < 0.25) bag('hjelm', n, 1.5);
      if (stort && r() < 0.35) bag('hoejttaler', -0.9, 1.3);
      // en snor med vimpler holder dem fri af landingen
      if (stort) {
        const L = [-3, 0.4, 3.8, 7.2].map((du) => sted(u0 + du, d * (a.v - 0.75))).filter(([x, s]) => this.fri(x, s, 0.45, undefined, true)), // prettier-ignore
          P = L.map(([x, s]) => this.saet('bambus', x, s, r() * 6, { h: 1.35, flag: false }));
        for (let i = 1; i < P.length; i++)
          if (Math.abs(P[i].z - P[i - 1].z) < 5)
            this.ting.push({ slags: 'reb', x: P[i - 1].x, y: P[i - 1].y + 1.02, z: P[i - 1].z, til: [P[i].x, P[i].y + 1.02, P[i].z] }); // prettier-ignore
        const [x, s] = sted(u0 + 2.2, d * (a.v + 1.25));
        if (this.fri(x, s, 1.2, undefined, true)) this.dynge(x, s, 1.5, 0.42, { l: 1.7, klump: 0.5, yaw: k.yaw });
      }
    });
    // redskaberne bliver stående i sneen bag de store hop
    if (h.gap >= 7) {
      const d = -foerst,
        a = this.ved(h, h.L - 7, h.L + 3, d, 2.4, 0.8);
      if (a) {
        const bag = (slags, du, dv, mere) => {
          const [x, s] = sted(a.u + du, d * (a.v + dv));
          if (this.fri(x, s, 0.6, undefined, true)) this.saet(slags, x, s, k.yaw + r() * 1.4 - 0.7, mere);
        };
        bag('skovl', 0, 0);
        bag('rive', 0.55, 0.25);
        if (stort) {
          bag('skovl', 0.95, -0.1);
          bag('spand', 1.5, 0.5);
          if (nr % 3 !== 1) bag('saekke', 3.2, 1.0);
          const [x, s] = sted(a.u - 1.9, d * (a.v + 0.5));
          this.dynge(x, s, 1.05, 0.5, { klump: 1 });
        }
      }
      // en vimpel på hver side af kanten, så man ser den langt væk
      for (const e of [-1, 1]) {
        const q = this.ved(h, h.L - 1.6, h.L, e, 2.4, 0.3);
        if (q) this.saet('bambus', q.x, q.s, 0.6 * e, { h: 2.1, farve: undefined });
      }
    }
    // to fra parken arbejder på siden af afsættet, ved hver anden af de store
    if (stort && nr % 2 === 0) {
      const d = -foerst,
        a = this.ved(h, h.L - 4.5, h.L, d, 2.4, 0.7),
        b = this.ved(h, h.kn - 4, h.kn + 46, d, 1.6, 0.7);
      if (a) {
        const vaeg = sted(a.u, d * (a.v - 3));
        this.stil(a.x, a.s, vaeg, { klip: 'skovl', maske: maske('skovl', 'vest'), saet: FOLK, kig: 0.25, jubel: 0.2, fart: 0.3 }); // prettier-ignore
      }
      if (b)
        this.stil(b.x, b.s, sted(b.u, d * (b.v - 4)), { klip: r() < 0.6 ? 'rive' : 'hvil', maske: maske(r() < 0.6 ? 'rive' : 'skovl', 'vest'), saet: FOLK + 1, kig: 0.35, jubel: 0.3, fart: 0.2 }); // prettier-ignore
    }
  }

  /** Snekanoner og lanser langs kanten af pisten, skiftevis til hver side. De peger ned ad bakken og en smule ud, så skyen aldrig ligger over en landing. */
  #kanoner() {
    const T = this.T,
      P = T.linjer,
      n = Math.max(3, Math.round(T.len / 135)),
      trin = (T.len - 150) / n;
    for (let i = 0; i < n; i++)
      soeg: for (let s = 46 + i * trin; s < 46 + (i + 0.85) * trin; s += 6)
        for (const e of [3, 5.5, 8]) {
          const d = i % 2 ? 1 : -1,
            [v, h] = P ? P.kanter(s) : [-T.half, T.half],
            x = d > 0 ? h + e : v - e,
            ud = 0.16 * d;
          if (![0, 6, 12, 17].every((l) => this.fri(x + Math.sin(ud) * l, s + Math.cos(ud) * l, 2.2, 1.6))) continue;
          const lanse = i % 3 === 1;
          this.kanoner.push({ ...this.saet(lanse ? 'lanse' : 'kanon', x, s, -ud), lanse });
          const l = lanse ? 9 : 12.5;
          this.dynge(x + Math.sin(ud) * l, s + Math.cos(ud) * l, lanse ? 3 : 4.2, lanse ? 0.75 : 1.25, { l: 1.7, klump: 0.22, yaw: -ud }); // prettier-ignore
          break soeg;
        }
  }
  /** Det længste frie stykke langs yderkanten, hvor pistemaskinen kan køre frem og tilbage. */
  #maskine() {
    const T = this.T,
      P = T.linjer;
    let bedst = 0;
    for (const d of [1, -1])
      for (const e of [7, 10, 14, 19]) {
        const x = (s) => (P ? (d > 0 ? P.kanter(s)[1] : P.kanter(s)[0]) : d * T.half) + d * e;
        let s0 = 70;
        for (let s = 70; s < T.len - 90; s += 3) {
          const fri = this.fri(x(s), s, 4.2, 3.4);
          if (fri && s - s0 < 130) {
            const v = s - s0 - (s0 / T.len) * 45; // helst oppe, hvor man møder den tidligt
            if (s - s0 > 34 && v > bedst) ((bedst = v), (this.spor = { x, s0, s1: s }));
          } else s0 = s + 3;
        }
      }
  }
  /** Huset i dalen, vagthytterne ved liften, parkens skur og en rail, der er taget ind til reparation. */
  #huse() {
    const T = this.T,
      r = this.r,
      H = this.hus;
    if (H) {
      // borde i sneen mellem terrassen og nettet, med folk om
      const s0 = -H.z - 8.4;
      for (let i = 0; i < 5; i++) {
        const x = H.x - H.b * 0.62 + i * H.b * 0.31 + r(),
          s = s0 - (i % 2) * 1.6,
          yaw = 0.1 * (r() - 0.5),
          y = this.y(x, s) + 0.47;
        this.saet('bord', x, s, yaw);
        for (const d of [-1, 1])
          for (const u of [-0.55, 0.05, 0.6]) {
            if (r() < 0.5) continue;
            const p = this.stil(x + u, s - d * 0.79, d > 0 ? 0 : Math.PI, { klip: 'stol', praecis: true, uden: maske('brillerOp'), jubel: 0, kig: 0.5 }); // prettier-ignore
            p.y = p.tal[1] = y;
            p.gx = p.gz = p.tal[16] = p.tal[17] = 0;
          }
      }
      for (const d of [-1, 1]) {
        this.saet('stativ', H.x + d * (H.b * 0.5 + 6), s0 + 3, 0, { l: 4.4 });
        this.saet('skipar', H.x + d * (H.b * 0.5 + 3), s0 + 1.4, d);
        this.saet('braet', H.x + d * (H.b * 0.5 + 2.4), s0 + 1.9, d);
      }
      this.stil(H.x - 9, s0 - 3.4, Math.PI * 0.9, { klip: 'snak', jubel: 0.4 });
      this.stil(H.x - 8, s0 - 3.9, Math.PI * 1.3, { klip: 'hofte', jubel: 0.4 });
      this.stil(H.x + H.b * 0.5 + 4.6, s0 + 1.6, 0.6, { klip: 'baer', maske: maske('skiSkulder'), jubel: 0 });
      this.gaa([H.x - 9, s0 - 3], [H.x - 4, s0 + 3]);
      this.gaa([H.x + H.b * 0.5 + 4, s0 + 1], [H.x + 4, s0 + 3]);
      this.roeg.push([H.x + H.b * 0.3, H.y + 7.7, H.z - 5]);
      for (const q of [-0.36, -0.12, 0.12, 0.36]) this.vinduer.push([H.x + H.b * q, -H.z - 0.6, 3, 0, -1, 18, 2.8]); // stuen lyser ud over terrassen
    }
    for (const { x, y, z } of this.hytter) {
      this.ting.push({ slags: 'skorsten', x: x + 1, y: y + 1.05, z: z - 1.9, yaw: 0 });
      this.roeg.push([x + 1, y + 2.4, z - 1.9]);
      const s = -z - 1.6;
      this.stil(x - 1.9, s, 1.2, { klip: 'lommer', saet: FOLK, maske: maske('vest'), jubel: 0 });
      this.saet('skovl', x + 1.4, s + 0.6, 0.4);
    }
    // parkens skur: ét pr. halve kilometer
    const n = Math.max(1, Math.round(T.len / 620));
    for (let i = 0; i < n; i++) {
      const p = this.plads(24 + (i / n) * T.len + (T.linjer ? 90 : 0), 24 + ((i + 1) / n) * T.len, 3.1, i);
      if (!p) continue;
      const mod = p.x > 0 ? 1.2 : -1.2; // vinduet vender ind mod midten og op ad bakken, så lyset kan ses, når man kommer
      this.saet('skur', p.x, p.s, Math.PI - mod);
      // sneen er skubbet op om det, og redskaberne læner sig op ad gavlen
      const ud = (u, v) => [p.x - Math.cos(mod) * u + Math.sin(mod) * v, p.s + Math.sin(mod) * u + Math.cos(mod) * v];
      this.saet('scooter', ...ud(-3.1, -1.4), Math.PI - mod + 0.5, this.haeld(...ud(-3.1, -1.4), 0.8));
      for (const [slags, u] of [['skovl', 1.95], ['rive', 2.25], ['skovl', 2.6]]) this.saet(slags, ...ud(u, -1.1), Math.PI - mod); // prettier-ignore
      // lyset fra ruden falder ud på sneen
      this.vinduer.push([...ud(-0.75, -1.6), 1.25, -Math.sin(mod), -Math.cos(mod)]);
      for (const [u, v, q, h] of [[-2.2, 0.9, 1.4, 0.62], [2.3, 0.8, 1.3, 0.5], [0.4, 1.9, 2.2, 0.7]]) this.dynge(...ud(u, v), q, h, { klump: 0.45 }); // prettier-ignore
      const y = this.y(p.x, p.s);
      this.roeg.push([p.x + Math.cos(Math.PI - mod) * 1.1 + Math.sin(Math.PI - mod) * 0.5, y + 3.9, -p.s - Math.sin(Math.PI - mod) * 1.1 + Math.cos(Math.PI - mod) * 0.5]); // prettier-ignore
      this.skur ??= p;
    }
    // en kasse på bukke med skilt og værktøj
    const q = this.plads(T.len * 0.2, T.len * 0.8, 2.3, 1);
    if (q) {
      this.saet('vaerksted', q.x, q.s, Math.PI / 2 + 0.2, this.haeld(q.x, q.s, 1.6));
      this.stil(q.x + 0.9, q.s - 0.7, [q.x, q.s], {
        klip: 'spaend',
        saet: FOLK + 1,
        maske: maske('vest'),
        kig: 0.4,
        jubel: 0.2,
      });
    }
  }
}
