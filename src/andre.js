import { Quaternion, Vector3 } from 'three';
import { Net } from './net.js';
import { baneNr, hilsen, laesBesked, laesKort, mellem, mitKort, pak, pakUd } from './pakke.js';
import AndenTraad from './render/anden-traad.js?worker&inline';
import { Anden } from './render/anden.js';
import { ANDSKYGGE, ANDSKYGGE_PAA, AndenSkygge } from './render/andenskygge.js';
import { ANDRE } from './render/post.js';
import { SKYGGE } from './render/skygge.js';
import { vaevede } from './render/vaev.js';

/**
 * De andre spillere på bakken. Alle er i det samme rum og ser hinanden køre. Der er ingen sammenstød: med forsinkelsen over nettet ville to maskiner aldrig være enige om, hvem der ramte hvem.
 *
 * Ens eget spil kommer først:
 *   - Der bliver først ringet op, når spillet kører (main.js).
 *   - Hver anden spiller bygges og får regnet sit tøj i sin egen tråd. Skærmen får ham i små bidder, ét trin pr. billede.
 *   - Kun de nærmeste tegnes. Resten tæller med, men de koster næsten ingenting.
 *   - Er man alene, er alle spillets shadere præcis, som de var. Det, der hører de andre til, bliver først lavet, når den første af dem bygges.
 *   - Er grafikkortet presset, tegnes der færre af de andre, så ens eget billede kan blive ved med at være skarpt.
 *   - Går noget galt her, kører man videre alene.
 */
const HZ = 30, // stillinger i sekundet til dem, der tegner mig
  ROLIGT = 0.25, // sekunder mellem dem til alle andre: nok til at vide, hvem der er tæt på
  VENT = 0.1, // så meget bagud vises de andre, så en sen pakke kan nå frem
  STILLE = 4, // sekunder uden nyt, før han bliver skjult
  VAEK = 60, // sekunder med fanen gemt væk, før man går ud af rummet
  SNAK = { max: 5, sek: 2 }, // fem beskeder i træk, og derefter én hvert andet sekund
  klem = (x, a, b) => Math.max(a, Math.min(b, x)),
  blød = (a, b, x) => {
    const t = klem((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  },
  nu = () => performance.now() / 1000,
  /** Skærmens ur: det samme gennem hele billedet, og det går i takt med det, man ser. */
  billedtid = () => (document.timeline?.currentTime ?? performance.now()) / 1000;

/** Er der plads til én besked mere? q = {n, t} huskes pr. spiller. Den samme grænse gælder for mig selv, så ingen af mine bliver smidt væk hos de andre. */
const plads = (q) => {
  const t = nu();
  q.n = Math.min(SNAK.max, q.n + (t - q.t) / SNAK.sek);
  q.t = t;
  if (q.n < 1) return false;
  q.n--;
  return true;
};

/** En tråd, der bygger en rytter og regner hans tøj (anden-traad.js). Hver spiller har sin egen, og den lukkes, når figuren er væk. */
class Toejtraad {
  constructor() {
    this.F = new Map(); // figurens nummer → det, der skal kaldes med dens svar. null = tråden er gået i stykker
    this.nr = 0;
    this.traad = new AndenTraad();
    this.traad.onmessage = ({ data }) => this.F.get(data.id)?.(data);
    this.traad.onerror = (e) => this.onerror(e);
  }
  /** Tråden er gået i stykker, og det får alle dens figurer at vide. */
  onerror(e) {
    e.preventDefault?.();
    for (const f of [...this.F.values()]) f(null);
  }
  send(d, flyt) {
    this.traad.postMessage(d, flyt);
  }
  ny(f) {
    this.F.set(++this.nr, f);
    return this.nr;
  }
  slip(id) {
    if (!this.F.delete(id)) return;
    if (this.F.size) this.send({ id, slip: true });
    else {
      this.traad.terminate();
      this.lukket = true;
    }
  }
}

const _p = new Vector3(),
  _q = new Quaternion(),
  _r = new Quaternion(),
  _fra = new Vector3(),
  _til = new Vector3(),
  SKI = 16 * 7; // midten af hans venstre ski
/**
 * Tøjet regnes i tråden, og lige efter et klip er det nogle billeder bagud. Fik kroppen den nye stilling med det gamle tøj, hang hænder og støvler løse i luften uden for ærmer og bukseben.
 * Så længe står han, som han stod, da tøjet blev regnet, men på skiene, hvor de er nu. A = den gamle stilling, S = den nye, som får den gamle krop. Svaret flytter også stavene med.
 */
function somSyet(A, S) {
  _r.fromArray(S, SKI + 3).multiply(_q.fromArray(A, SKI + 3).conjugate());
  _fra.fromArray(A, SKI);
  _til.fromArray(S, SKI);
  const flyt = (X, ud = X) => {
    for (let j = 0; j < X.length; j += 7) {
      _p.fromArray(X, j).sub(_fra).applyQuaternion(_r).add(_til).toArray(ud, j);
      _q.fromArray(X, j + 3)
        .premultiply(_r)
        .toArray(ud, j + 3);
    }
  };
  flyt(A, S);
  return flyt;
}

/** Én spiller, som han er på vej til at blive tegnet: hans tråd, hans figur og hans tøj i de seneste stillinger. sidste = der kommer ikke flere figurer i den tråd. */
class Figur {
  constructor(kort, S, skala, traad, sidste, { klar, doed }) {
    this.kort = kort;
    this.T = new Map(); // stillingens nummer → tøjets punkter i den
    this.tomme = [];
    this.ude = 0; // stillinger, tråden ikke har svaret på endnu
    this.vis = 0;
    this.traad = traad;
    const ur = setTimeout(doed, 30000);
    this.id = traad.ny((data) => {
      if (!data) {
        clearTimeout(ur);
        return doed();
      }
      if (!data.klar) {
        this.ude--;
        this.T.set(data.nr, data.b);
        return;
      }
      clearTimeout(ur);
      this.segs = data.klar.segs;
      klar(data.klar);
    });
    this.stop = () => (clearTimeout(ur), traad.slip(this.id));
    if (sidste) traad.fuld = true;
    traad.send({ id: this.id, byg: { cfg: kort.cfg, look: kort.look, S, skala, vaevet: vaevede(), sidste } });
  }
  /** En ny stilling er kommet: få tøjet regnet derhen. Er tråden bagud, springes den over. klip = han er sat ned et nyt sted, så tøjet skal falde på plads forfra og ikke rives med derhen. */
  skridt(p, vind, klip = false) {
    this.klip ||= klip;
    if (!this.segs || this.ude > 4) return;
    const dt = this.t ? klem(p.t - this.t, 0.004, 0.1) : 1 / HZ,
      tom = this.tomme.pop();
    this.t = p.t;
    this.ude++;
    this.traad.send({ id: this.id, nr: p.nr, S: p.S, dt, vind, tom, klip: this.klip }, tom ? [tom] : []);
    this.klip = false;
  }
  /** Lægger tøjet til stillingerne a og b på figuren. Svaret er den stilling, det er syet til, hvis det ikke er de to, og ellers null. Falsk, hvis tråden ikke har svaret endnu. */
  toej(a, b) {
    const A = this.T.has(a.nr) ? a : this.T.has(b.nr) ? b : this.A,
      B = this.T.has(b.nr) ? b : A;
    if (!A || !this.T.has(A.nr)) return false;
    this.anden.toej({ nr: A.nr, lager: this.T.get(A.nr) }, { nr: B.nr, lager: this.T.get(B.nr) });
    this.A = A;
    for (const [n, l] of this.T)
      if (n < A.nr) {
        this.T.delete(n);
        if (this.tomme.length < 3) this.tomme.push(l);
      }
    return A === a && B === b ? null : A;
  }
  fjern() {
    this.stop();
    this.anden?.fjern();
  }
}

export class Andre {
  /** rum = navnet på rummet, tomt = alene. vedAntal(n) kaldes, når antallet af spillere ændrer sig, mig selv talt med. null = ikke på nettet. vedBesked({id, p, t}) kaldes, når en anden skriver, og vedNummer(id, p), når en spiller får et nummer. id er tomt for mig selv. */
  constructor(game, { rum, mobil = false, vedAntal = () => {}, vedBesked = () => {}, vedNummer = () => {} }) {
    this.g = game;
    this.rum = rum;
    this.vedAntal = vedAntal;
    this.vedBesked = vedBesked;
    this.vedNummer = vedNummer;
    this.p = 0; // mit nummer i chatten, 0 = ikke valgt endnu
    this.tavse = new Set(); // dem, jeg ikke vil høre fra
    this.snak = { n: SNAK.max, t: 0 };
    this.Net = Net; // prøverne sætter en anden ind, så de kan køre uden net
    this.max = mobil ? 3 : klem((navigator.hardwareConcurrency ?? 4) - 2, 2, ANDRE);
    this.loft = this.max; // så mange tegnes der lige nu
    this.presset = -99;
    this.mobil = mobil;
    this.skala = mobil ? 0.25 : 0.5; // de andres tegninger på tøjet. I fuld størrelse fylder de 50 MB pr. spiller på grafikkortet
    this.L = new Map(); // id → spiller
    this.koe = []; // det, der skal gøres klar: ét trin pr. billede
    this.nr = 0;
    this.sendt = 0;
    this.fase = 0;
    this.S = {}; // stillingen, der tegnes lige nu, efter antal dele
    game.on('tick', () => this.#send());
    document.addEventListener('visibilitychange', () => {
      clearTimeout(this.vaekUr);
      if (document.hidden) {
        this.gemt = Date.now();
        this.vaekUr = setTimeout(() => this.#luk(), VAEK * 1000);
      } else if (this.til) this.#forfra(Date.now() - this.gemt > 15000);
    });
    addEventListener('online', () => this.til && this.#forfra(true)); // et andet net, fx fra wifi til mobil
    // lukkes fanen, ser de andre det med det samme. Uden et farvel går der op til et halvt minut
    addEventListener('pagehide', () => this.#luk());
    addEventListener('pageshow', (e) => e.persisted && this.til && this.start());
  }
  /** Kaldes under indlæsningen (main.js). */
  opvarm() {
    if (this.rum) Net.opvarm();
  }
  start() {
    this.til = true;
    if (this.net || !this.rum || document.hidden) return;
    try {
      this.net = new this.Net(this.rum, {
        ny: (id) => this.#ny(id),
        vaek: (id) => {
          const r = this.L.get(id);
          if (r) r.gaaet = true; // han toner ud, før han bliver fjernet
        },
        kort: (id, d) => this.#kort(id, d),
        besked: (id, d) => this.#besked(id, d),
        stilling: (id, b) => this.#stilling(id, b),
      });
    } catch (e) {
      console.warn('Could not go online', e); // fx en gammel browser. Så kører man alene
      return;
    }
    this.ringet = nu();
    this.ur = setInterval(() => this.#sikkert(() => this.#rund()), 500);
    this.#rund();
  }
  /** En telefon standser siden helt, mens man er væk, og så kan alle linjer være døde, uden at nogen har fået det at vide. Derfor ringes der op på ny. */
  #forfra(ny) {
    if (ny) this.#luk();
    this.start();
  }
  stop() {
    this.til = false;
    this.#luk();
  }
  #luk() {
    clearInterval(this.ur);
    this.net?.luk();
    this.net = null;
    this.foerP = this.p || this.foerP; // det beder jeg om igen
    this.p = 0;
    this.koe.length = 0;
    this.bygger?.fjern();
    this.bygger = null;
    for (const r of this.L.values()) r.fig?.fjern();
    this.L.clear();
    this.mit = this.foer = '';
    for (const v of this.g.post.andV) v.set(0, 0, 0);
    this.skygge?.tegn([]);
    this.#tael(null);
  }
  /** Fejl her må aldrig stoppe ens eget spil. */
  #sikkert(f) {
    try {
      f();
    } catch (e) {
      this.#fejl(e);
    }
  }
  #fejl(e) {
    console.error('Other players were turned off', e);
    this.stop();
  }
  #tael(n) {
    if (n === this.antal) return;
    this.antal = n;
    this.vedAntal(n);
  }

  // ---------------- ind fra nettet
  #ny(id) {
    this.L.get(id)?.fig?.fjern();
    this.L.set(id, {
      id,
      P: [], // de seneste stillinger
      nr: 0,
      off: Infinity, // mit ur minus hans, med den korteste rejse over nettet
      sen: 0, // hvor meget de langsomste pakker er bagefter
      vent: VENT,
      hoert: nu(),
      kvote: 30,
      kom: nu(),
      p: 0, // hans nummer
      snak: { n: SNAK.max, t: nu() },
      numre: { n: SNAK.max, t: nu() },
      sendt: 0,
      kortSendt: -9,
      bygget: -9,
      gaaet: false,
    });
    if (this.mit) this.net?.sendKort(JSON.parse(this.mit), id);
    if (this.p) this.net?.sendBesked({ p: this.p, k: this.k }, id);
  }
  #kort(id, d) {
    const r = this.L.get(id);
    if (!r) return;
    const k = laesKort(d),
      j = JSON.stringify(k);
    if (j === r.j) return;
    Object.assign(r, { j, kort: k, daarlig: false });
  }
  #besked(id, d) {
    const r = this.L.get(id);
    if (!r || !plads(d?.t === undefined ? r.numre : r.snak)) return;
    const b = laesBesked(d);
    if (!b) return;
    if (b.p) {
      if (b.p !== r.p) this.vedNummer(id, (r.p = b.p));
      // vi har taget det samme. Den, der tog det først, beholder det
      if (b.p === this.p) {
        if (b.k < this.k) this.#vaelg();
        else this.net?.sendBesked({ p: this.p, k: this.k }, id);
      }
    }
    if (b.t && !this.tavse.has(id)) this.vedBesked({ id, p: r.p, t: b.t });
  }
  /** Tager det laveste nummer, ingen har, og siger det til alle. Der er ingen server til at dele dem ud. */
  #vaelg() {
    const brugt = new Set([...this.L.values()].filter((r) => !r.gaaet).map((r) => r.p));
    let p = this.foerP;
    if (!p || brugt.has(p)) for (p = 1; brugt.has(p);) p++;
    this.p = p;
    this.k = Date.now() + Math.random();
    this.net.sendBesked({ p, k: this.k });
    this.vedNummer('', p);
  }
  /** Skriver til alle. Giver beskeden, som de andre ser den, eller null, hvis man ikke er på nettet eller skriver for hurtigt. */
  sig(tekst) {
    const t = laesBesked({ t: tekst })?.t;
    if (!t || !this.net || !plads(this.snak)) return null;
    if (!this.p) this.#vaelg();
    this.net.sendBesked({ n: `Player ${this.p}`, t, p: this.p, k: this.k }); // n er til faner med den første udgave af chatten
    return { p: this.p, t };
  }
  #stilling(id, b) {
    const r = this.L.get(id),
      t = nu();
    if (!r || r.gaaet) return;
    // en, der sender alt for tit, må ikke kunne bremse spillet
    r.kvote = Math.min(60, r.kvote + (t - r.hoert) * HZ * 1.5);
    r.hoert = t;
    if (r.kvote < 1) return;
    r.kvote--;
    const p = pakUd(b);
    if (!p || p.nr <= r.nr) return; // kom for sent
    r.nr = p.nr;
    r.ser = p.ser;
    if (p.mangler && this.mit && t - r.kortSendt > 2) {
      // et kort kan gå tabt, mens et stort rum lægger forbindelserne om
      r.kortSendt = t;
      this.net.sendKort(JSON.parse(this.mit), id);
    }
    // hans ur og mit er ikke ens. Den hurtigste pakke viser forskellen, og de andre viser, hvor ujævnt de kommer frem
    const x = t - p.t;
    if (!(Math.abs(x - r.off) < 1) || p.t <= r.P.at(-1)?.t) {
      r.off = x;
      r.sen = 0;
      r.P.length = 0;
    }
    r.off = Math.min(r.off + 0.0005, x);
    r.sen = Math.max(r.sen - 0.002, x - r.off);
    r.P.push(p);
    if (r.P.length > 40) r.P.shift();
    if (document.hidden) return;
    const vind = this.g.wind(p.t);
    r.fig?.skridt(p, vind);
    r.ny?.skridt(p, vind);
  }

  // ---------------- ud på nettet
  #send(ro = false) {
    const g = this.g,
      t = billedtid();
    if (!this.net || t <= this.sendt || (!ro && t - this.sendt < 1 / HZ - 0.004)) return;
    this.sendt = t;
    // fysikken går i faste skridt, så stillingen er op til 2 ms ældre end billedet
    const b = pak(++this.nr, Math.round((t - g.sim.acc / (g.tw.timeScale || 1)) * 1e4), g.S);
    for (const [id, r] of this.L) {
      if (r.gaaet || (!r.ser && t - r.sendt < ROLIGT)) continue;
      hilsen(b, r.oensket, !r.kort);
      if (this.net.send(id, b)) r.sendt = t;
    }
  }

  /** To gange i sekundet: er jeg klædt om, hvem skal tegnes, og hvor mange er vi? */
  #rund() {
    const g = this.g,
      t = nu();
    if (this.net) this.#kortUd();

    const K = [];
    for (const [id, r] of this.L) {
      const S = r.P.at(-1)?.S;
      if (r.gaaet && !r.fig) this.L.delete(id);
      r.oensket = false;
      if (r.gaaet || !S || r.kort?.bane !== this.bane || r.kort.n * 7 !== S.length || t - r.hoert > STILLE) continue;
      // den, der allerede er tegnet, skal være noget længere væk, før en anden får hans plads
      r.afst = Math.hypot(S[0] - g.com.x, S[1] - g.com.y, S[2] - g.com.z) * (r.fig ? 0.7 : 1);
      if (!r.daarlig) K.push(r);
    }
    const tegnet = [...this.L.values()].filter((r) => r.fig).length;
    // game.tilpas() gør scenen mindre skarp, når det går for langsomt. Så ryger den fjerneste af de andre, og først efter et minut prøves der med én mere
    if (window.manual)
      this.loft = this.max; // en optager har tid nok, og her siger farten intet om grafikkortet
    else if (g.skarp.k < 0.9 && tegnet && t - this.presset > 3) {
      this.loft = Math.max(1, Math.min(this.loft, tegnet) - 1);
      this.presset = t;
    } else if (g.skarp.k > 0.98 && t - this.presset > 60 && this.loft < this.max) {
      this.loft++;
      this.presset = t;
    }
    K.sort((a, b) => a.afst - b.afst)
      .slice(0, this.loft)
      .forEach((r) => (r.oensket = true));
    if (!this.bygger) {
      const r = K.find((r) => r.oensket && r.fig?.kort !== r.kort && (r.fig || tegnet < this.loft) && t - r.bygget > 3);
      if (r) this.#byg(r);
    }
    // de andre skal have haft tid til at sige deres numre først
    if (
      !this.p &&
      this.net?.online &&
      t - this.ringet > 4 &&
      [...this.L.values()].every((r) => r.p || r.gaaet || t - r.kom > 3)
    )
      this.#vaelg();
    this.#tael(this.net?.online ? this.net.antal + 1 : null);
  }
  /** Er jeg klædt om eller på en ny bane, får de andre et nyt kort. */
  #kortUd() {
    const g = this.g;
    if (this.kortBane !== g.map) {
      this.kortBane = g.map;
      this.bane = baneNr(g.map);
    }
    // kortet sendes først, når det har stået stille en runde, så en skyder, der trækkes i, ikke sender hundrede
    const j = JSON.stringify(mitKort(g.cfg[g.gear], g.look, this.bane));
    if (j !== this.mit && (j === this.foer || !this.mit)) {
      this.mit = j;
      this.net.sendKort(JSON.parse(j));
    }
    this.foer = j;
    if (billedtid() - this.sendt > 0.4) this.#send(true); // man står i menuen eller ser replay
  }
  #byg(r) {
    r.bygget = nu();
    const slut = () => {
        if (r.ny === fig) r.ny = null;
        if (this.bygger === fig) this.bygger = null;
      },
      fig = new Figur(r.kort, r.P.at(-1).S, this.skala, new Toejtraad(), true, {
        doed: () => {
          r.daarlig = true; // indtil han tager noget andet på
          fig.fjern();
          slut();
        },
        klar: (P) => this.#klargoer(fig, P, r, slut),
      });
    this.bygger = r.ny = fig;
  }
  /**
   * Plads til de andres skygger, og filmen skal kende deres bevægelse. Det giver nye shadere til de to største pas (post.js), og første gang de bruges, må billedet vente på grafikkortet.
   * Derfor sker det først, når den første af de andre bliver gjort klar.
   */
  film() {
    const { renderer, post } = this.g;
    this.skygge ??= new AndenSkygge(renderer, this.mobil ? 256 : 512);
    return post.medAndre(ANDSKYGGE_PAA, { ...SKYGGE, ...ANDSKYGGE });
  }
  /** Lægger ham på grafikkortet i små bidder, så intet billede bliver længere af det. */
  #klargoer(fig, P, r, slut) {
    const { renderer: gl, world, camera, post } = this.g,
      T = [],
      vent = (f) => this.koe.push(() => this.bygger === fig && f());
    vent(() => T.push(this.film())); // den første af alle
    vent(() => {
      const a = (fig.anden = new Anden(P));
      for (const t of a.teksturer) vent(() => gl.initTexture(t));
      for (const f of a.trin.splice(0)) vent(() => f(gl)); // de holder på mønstre på 4 MB stykket
      for (const m of a.alle)
        vent(() => {
          // shaderen skal være til filmens billede og ikke til skærmen, ellers bliver den lavet om
          const foer = gl.getRenderTarget();
          gl.setRenderTarget(post.hdr);
          T.push(gl.compileAsync(m, camera, world.scene));
          gl.setRenderTarget(foer);
        });
      vent(() => T.push(this.skygge.klar(a.rod)));
      const faerdig = () => {
        slut();
        if (this.L.get(r.id) !== r || !r.oensket) return fig.fjern(); // han gik imens
        const brugt = new Set([...this.L.values()].map((q) => q.fig?.plads));
        fig.plads = r.fig?.plads ?? [...Array(ANDRE).keys()].find((i) => !brugt.has(i));
        fig.vis = r.fig?.vis ?? 0;
        r.fig?.fjern(); // han har klædt om
        r.fig = fig;
        a.u.uNr.value = fig.plads + 1;
      };
      vent(() =>
        Promise.all(T).then(
          () => {
            if (this.bygger !== fig) return;
            world.scene.add(a.rod);
            // første gang en shader bruges, må spillet vente på grafikkortet. Først i billedet har det ikke travlt, så dér er det overstået med det samme
            for (const m of a.alle) vent(() => gl.properties.get(m.material).currentProgram.getUniforms());
            for (const m of a.alle) vent(() => a.varm(m));
            vent(() => (a.varm(), this.skygge.varm(a.rod)));
            vent(faerdig);
          },
          (e) => this.#fejl(e),
        ),
      );
    });
  }

  /** Kaldes for hvert billede, når kameraet er på plads (game.js). synlig: ikke i replay og garderobe, for dér er man et andet sted end de andre. */
  tegn(dt, synlig) {
    if (this.net) this.#sikkert(() => this.#tegn(dt, synlig));
  }
  #tegn(dt, synlig) {
    this.koe.shift()?.();
    const g = this.g,
      { andV } = g.post,
      t0 = billedtid(),
      oeje = g.camera.position,
      skygge = [];
    this.fase++;
    for (const v of andV) v.set(0, 0, 0);
    for (const r of this.L.values()) {
      const f = r.fig,
        P = r.P;
      if (!f) continue;
      const skal = synlig && r.oensket && !r.gaaet && nu() - r.hoert < STILLE;
      f.vis = klem(f.vis + klem((skal ? 1 : 0) - f.vis, -dt * 3, dt * 3), 0, 1);
      if (!f.vis && (r.gaaet || !r.oensket)) {
        f.fjern();
        r.fig = null;
        continue;
      }
      if (!f.vis || !synlig || !P.length) {
        f.anden.skjul();
        continue;
      }
      // kommer pakkerne ujævnt, vises han lidt længere bagud, så han ikke hakker
      r.vent += klem(klem(r.sen + 0.07, VENT, 0.4) - r.vent, -dt * 0.05, dt * 0.2);
      const t = t0 - r.off - r.vent;
      let i = P.length - 1;
      while (i > 0 && P[i].t > t) i--;
      if (i > 1) {
        P.splice(0, i - 1);
        i = 1;
      }
      const a = P[i],
        b = P[i + 1] ?? a,
        S = (this.S[a.S.length] ??= new Float32Array(a.S.length));
      const syet = f.toej(a, b);
      if (syet === false) {
        f.anden.skjul();
        continue;
      }
      const k = mellem(a.S, b.S, b === a ? 0 : klem((t - a.t) / (b.t - a.t), 0, 1), S),
        flyt = syet && somSyet(syet.S, S),
        tilMig = Math.hypot((S[0] + S[14]) / 2 - g.com.x, (S[1] + S[15]) / 2 - g.com.y, (S[2] + S[16]) / 2 - g.com.z),
        // er han der, hvor jeg selv står, eller lige foran kameraet, toner han væk. Alle begynder det samme sted
        naer = Math.min(
          blød(0.4, 0.9, tilMig),
          blød(0.5, 1.3, Math.hypot(S[0] - oeje.x, S[1] - oeje.y, S[2] - oeje.z)),
        ),
        vis = f.vis * naer;
      if (vis < 0.02) {
        f.anden.skjul();
        continue;
      }
      f.anden.tegn(S, k, vis, oeje, this.fase, flyt);
      andV[f.plads + 1].copy(f.anden.v);
      const afst = f.anden.midte.distanceTo(oeje);
      if (afst < 160) skygge.push({ plads: f.plads, midte: f.anden.midte, rod: f.anden.rod, vis });
      if (afst < 60 && f.spor !== a.nr) {
        // hans spor i sneen. De lægges op for sig: ét felt om os begge ville være hele bakken
        f.spor = a.nr;
        g.tracks.flush(g.renderer);
        g.stamp(a.S, f.kort.cfg.shape, f.segs);
        g.tracks.flush(g.renderer);
      }
    }
    this.skygge?.tegn(skygge, g.world.timeId);
  }
}
