import { Vector3 } from 'three';
import { DEG, clamp, wrapPi } from './math.js';
import { ende, railnavn, rotation, swaps } from './tricknavn.js';

const V = () => new Vector3(),
  OM = 2 * Math.PI,
  HALV = Math.PI,
  STREJF = 0.2, // kortere tid på railet er kun et strejf, eller tilløbet til at springe op på det, sekunder
  SKAEV = 40, // står han skævere end det, afgør vejen, han ender med at køre, hvor mange grader det blev
  VENT = 0.55, // så længe skal han stå, før et trick tæller, sekunder
  _a = V(),
  _b = V(),
  _c = V(),
  _d = V(),
  _k = V(),
  _l = V(),
  _m = V();

/** Vinklen fra a til b set langs aksen n: + = med uret set oppefra, altså mod højre. */
const vinkel = (a, b, n) => Math.atan2(-_k.crossVectors(a, b).dot(n), a.dot(b) - a.dot(n) * b.dot(n));
/** Drejer v den korteste vej, der fører a over i b. */
const rejs = (v, a, b, ud) => {
  const c = a.dot(b);
  if (c < -0.9999) return ud.copy(v);
  _k.crossVectors(a, b);
  _l.crossVectors(_k, v);
  _m.crossVectors(_k, _l).multiplyScalar(1 / (1 + c));
  return ud.copy(v).add(_l).add(_m);
};
/** Det af v, der ligger på tværs af n. */
const tvaers = (v, n, ud) => ud.copy(v).addScaledVector(n, -v.dot(n));
const ulige = (n) => Math.abs(n % 2) === 1;
/** Kørte han baglæns? På tværs er hverken forlæns eller baglæns. */
const baglaens = (h) => Math.abs(Math.round((h / HALV) * 2) % 4) === 2;
/** Skienes stilling på railet i kvarte omgange: 0 = lige frem, 2 = baglæns, ulige = på tværs. p = den forrige, så den ikke blafrer på grænsen. */
const stilling = (h, p) => {
  const m = Math.round(h / 180);
  return Math.abs(h - m * 180) < (p === undefined ? 45 : p === 2 * m ? 50 : 40) ? 2 * m : 2 * Math.floor(h / 180) + 1;
};

/**
 * Måler, hvad kroppen og skiene faktisk gjorde i luften og på rails. Styrer intet. Navnene og reglerne for dem står i `tricknavn.js`.
 *
 * Alt bygger på ét tal, H: skienes vinkel mod køreretningen set oppefra, talt videre gennem hele turen, så to omgange er 720 grader og ikke 0.
 * På sne og rails måles det direkte. I luften deles drejningen i to om impulsmomentet, som ligger fast, til han lander:
 * flippet er kropslinjens vej rundt om det, og skruen er skienes vej rundt om kropslinjen.
 */
export class TrickTracker {
  constructor(sim) {
    this.sim = sim;
    this.score = 0;
    this.best = 0;
    this.log = [];
    this.b = V(); // kropslinjen: fra fødder til bryst. Den holder også, når ryggen er bukket ned om et grab
    this.reset();
  }
  reset() {
    this.air = null;
    this.tur = null; // turen over det rail, han er på
    this.but = null;
    this.last = null;
    this.pend = null; // landet, men ikke stået endnu
    this.sidst = null; // det seneste svæv, og så længe siden landede han
    this.nedT = 9;
    this.H = 0;
    this.k0 = null;
    this.base = 0; // sådan kørte han sidst roligt: 0 = forlæns, pi = switch
    this.roT = 0;
  }

  tick(dt) {
    const c = this.sim.ctrl,
      r = this.sim.rider;
    if (c.crashed) {
      if (this.air || this.tur || this.pend || this.but) this.#fail();
      return;
    }
    this.b
      .set(r.pos[6] - r.feet.x, r.pos[7] - r.feet.y, r.pos[8] - r.feet.z)
      .normalize()
      .addScaledVector(c.skiN, 0.6)
      .normalize();
    this.#kurs(dt);
    this.nedT += dt;
    if (c.onRail && c.rail) this.#paaRail(dt, c.rail);
    this.#butter(dt);
    if (!c.grounded) {
      this.air ??= this.#letter();
      this.#svaev(dt, this.air);
    } else if (this.air && c.groundT > 0) this.#land();
    const q = this.tur;
    if (q && !c.onRail) {
      if (c.grounded && !this.air && c.railT > 0.08) this.#slutTur(null);
      else if (!q.meldt && q.t >= STREJF && c.railT > 0.12 && c.railNear?.rail !== q.rail) this.#meldRail(q);
    }
    if (this.pend) this.#pend(dt);
  }

  /** Skienes vinkel mod køreretningen lige nu, som om han stod ret op på sneen. Så vender et flip, der ikke er helt rundt, dem ikke. */
  #vinkel() {
    const c = this.sim.ctrl;
    return vinkel(c.travel, rejs(c.skiF, this.b, c.n, _a), c.n);
  }
  #kurs(dt) {
    const c = this.sim.ctrl,
      k = this.#vinkel();
    if (this.k0 === null) {
      this.base = Math.abs(k) > HALV / 2 ? HALV : 0;
      this.H = this.base + wrapPi(k - this.base);
    } else if (!this.air?.ax) this.H += wrapPi(k - this.k0);
    this.k0 = k;
    // kører han roligt på sneen, er det den vej, det næste trick begynder fra
    const m = Math.round(this.H / HALV);
    if (!c.grounded || c.onRail || this.but || this.tur || Math.abs(this.H - m * HALV) > 40 * DEG) this.roT = 0;
    else if ((this.roT += dt) > 0.15) {
      this.base = m * HALV;
      if (this.pend) return;
      this.sidst = null;
      const hele = Math.floor(m / 2) * OM;
      this.H -= hele;
      this.base -= hele;
    }
  }

  // ---------------------------------------------------------------- i luften

  #letter() {
    const { ctrl: c, rider: r } = this.sim,
      s = this.sidst,
      q = this.tur,
      strejf = !!q && q.t < STREJF;
    if (strejf) {
      this.tur = null;
      if (q.gemt) this.pend = q.gemt;
    }
    // rørte han kun lige railet eller sneen og drejer videre, eller står han stadig på tværs, er det det samme svæv
    const drejer = !q && Math.abs(r.wb.dot(this.b)) > 2,
      uro =
        this.nedT < 0.3 &&
        this.pend?.a === s &&
        !this.pend?.sikker &&
        (drejer || Math.abs(this.H - Math.round(this.H / HALV) * HALV) > SKAEV * DEG);
    if (s && (uro || (strejf && q.paa) || (this.nedT < 0.17 && (strejf || q?.hop || (drejer && s.t > 0.28))))) {
      if (q?.hop) q.still.length = q.hop.n;
      if (this.pend?.a === s) {
        this.tur ??= this.pend.q ?? null;
        this.pend = null;
      }
      s.ax = null;
      s.free = 0;
      s.done = false;
      s.efter = 0;
      return s;
    }
    if (this.pend && !this.pend.sikker) this.#fast(this.pend);
    const but = this.but && this.but.ned < 0.15 && this.but.t > 0.14 && this.but.max > 0.1 ? this.but : null; // sendt af sted fra snuden eller halen
    const a = this.#nyt(this.tur ? this.#slut(this.tur) : but ? but.fra : this.base, but);
    if (strejf) a.railS = q.s0;
    return a;
  }
  /** Et svæv, der begynder her. fra = skienes vinkel, som drejningen tælles fra. */
  #nyt(fra, but = null) {
    const { ctrl: c, rider: r } = this.sim;
    return {
      t: 0,
      efter: 0, // sekunder siden sidst, noget rørte ham
      fra,
      but,
      ax: null, // aksen: impulsmomentet, vendt som kroppen
      free: 0,
      flip: 0, // målt på tværs af køreretningen og om kropslinjen, med fortegn
      spin: 0,
      flipSum: 0, // så langt om aksen er kropslinjen nået
      dyk: [], // så langt væltede kroppen, hver gang den var nede, grader
      nede: false,
      Lerr: 0,
      lat: _b.crossVectors(c.travel.clone().setY(0).normalize(), UP).normalize().clone(),
      p0: r.com.clone(),
      top: r.com.y,
      grabs: [],
      lang: 0, // så længe var kroppen strakt
      kval: 1, // landingen ganges på pointene: 0,6-1,2, og et kort svæv tæller 1
    };
  }

  #svaev(dt, a) {
    const { ctrl: c, rider: r } = this.sim,
      b = this.b,
      w = r.wb;
    a.t += dt;
    a.efter += dt;
    a.spin += w.dot(b) * dt;
    a.flip -= w.dot(a.lat) * dt;
    a.top = Math.max(a.top, r.com.y);
    a.free = r.Fn > 0 ? 0 : a.free + dt;
    if (a.ax && r.Fn > 0) {
      if (a.efter < 0.3) {
        // han var ikke helt fri af kanten endnu
        this.#saml(a);
        a.Lerr = 0;
      } else a.done = true;
    }
    if (a.free > 0.03 && !a.ax && !a.done) this.#akse(a);
    if (a.ax) this.#drej(dt, a);
    if (this.#strakt() > 0.955) a.lang += dt;
    for (let i = 0; i < 2; i++) {
      const g = r.grab[i];
      if (g) {
        let e = a.grabs.find((x) => x.navn === g.name && x.hand === i);
        if (!e) a.grabs.push((e = { navn: g.name, hand: i, t: 0 }));
        e.t += dt;
      }
    }
  }

  /** Han er fri af kanten: herfra ligger impulsmomentet fast, og det er aksen, resten af svævet måles om. */
  #akse(a) {
    const { ctrl: c, rider: r } = this.sim,
      b = this.b;
    a.Ls = r.L.clone();
    a.ax = a.Ls.lengthSq() > 1e-6 ? a.Ls.clone().normalize() : b.clone();
    if (a.ax.dot(b) < 0) a.ax.negate();
    a.H0 = this.H;
    a.n0 = c.n.clone();
    a.t0 = c.travel.clone();
    a.dyk0 = a.dyk.length;
    a.tid = a.N = a.phi = 0;
    a.s0 = rejs(c.skiF, b, a.ax, V());
    a.b0 = tvaers(b, a.ax, V());
    if (a.dyk.length) return;
    // falder hovedet forud eller bagud, set fra rytteren selv?
    const ned = tvaers(c.skiF, a.n0, _c).normalize();
    a.frem = _b.crossVectors(a.Ls, a.n0).normalize().dot(ned);
    a.tilt = Math.acos(Math.min(1, a.ax.dot(b))) / DEG;
    a.side = Math.asin(clamp(b.dot(a.lat), -1, 1)) / DEG;
    a.fwd = Math.asin(clamp(-_c.crossVectors(a.lat, UP).dot(b), -1, 1)) / DEG;
  }

  #drej(dt, a) {
    const { ctrl: c, rider: r } = this.sim,
      b = this.b;
    a.tid += dt;
    if (!a.done) {
      a.Lerr = Math.max(a.Lerr, _c.copy(r.L).sub(a.Ls).length());
      a.L = r.L.length();
    }
    const s = rejs(c.skiF, b, a.ax, _a);
    a.N += vinkel(a.s0, s, a.ax);
    a.s0.copy(s);
    const p = tvaers(b, a.ax, _b);
    if (p.lengthSq() > 1e-3) {
      a.phi += vinkel(a.b0, p, a.ax);
      a.b0.copy(p);
    }
    // hovedet nede? Målt mod en linje, der går jævnt fra kantens lodrette til landingens
    const v = Math.acos(clamp(b.dot(this.#lodret(a)), -1, 1)) / DEG;
    if (!a.nede && v > 75) {
      a.nede = true;
      a.dyk.push(v);
    } else if (a.nede) {
      a.dyk.push(Math.max(a.dyk.pop(), v));
      if (v < 60) a.nede = false;
    }
  }

  /** Vinkelret på sneen, sådan som den går jævnt fra kanten til dér, hvor han lander. */
  #lodret(a) {
    const p = this.sim.ctrl.pred,
      u = p ? a.tid / (a.tid + Math.max(0.001, p.t)) : 0;
    return _d
      .copy(a.n0)
      .multiplyScalar(1 - u)
      .add(_c.set(p?.nx ?? 0, p?.ny ?? 1, p?.nz ?? 0).multiplyScalar(u))
      .normalize();
  }

  /** Drejningen om aksen, set fra sneen: n = vinkelret på den, t = vejen, han kører. Både i alt og den del, der er flip. */
  #delt(a, n, t) {
    const f = rejs(a.t0, a.n0, a.ax, _a),
      N = a.N - vinkel(f, rejs(t, n, a.ax, _b), a.ax),
      flip = a.phi - vinkel(tvaers(a.n0, a.ax, _a), tvaers(n, a.ax, _b), a.ax);
    return { N, flip };
  }

  /** Skienes vinkel nu, når de k flip tælles som hele omgange. */
  #talt(a, { N, flip }, k) {
    return a.H0 + (k ? OM * k * Math.sign(flip) + N - flip : N);
  }

  /** Slut på et frit svæv: den målte vinkel er præcis, og optællingen vælger kun, hvilken omgang den hører til. */
  #saml(a) {
    const c = this.sim.ctrl,
      d = this.#delt(a, c.n, c.travel),
      k = Math.min(a.dyk.length - a.dyk0, Math.round(Math.abs(d.flip) / OM)); // lægger han sig bare ned og rejser sig igen samme vej, er det ikke et flip
    this.H = this.k0 + OM * Math.round((this.#talt(a, d, k) - this.k0) / OM);
    a.dyk.length = a.dyk0 + k;
    a.flipSum += d.flip;
    a.ax = null;
  }

  /** Tallene bag navnet, når han ender med skiene i vinklen H. */
  #maal(a, H) {
    const k = a.dyk.length,
      net = Math.round((H - a.fra) / DEG / 90) * 90;
    return {
      k,
      net,
      skrue: Math.abs(net - 360 * k * Math.sign(a.flipSum)),
      vend: a.dyk.filter((v) => v > 95).length,
      vaelt: k ? a.dyk.reduce((x, y) => x + y, 0) / k : 0,
      frem: Math.abs(a.frem ?? 1) < 0.35 ? 0 : Math.sign(a.frem ?? 1),
      lang: a.lang > a.t / 2 && !a.grabs.some((x) => x.t > 0.12), // et flip med strakt krop i mindst halvdelen af luften er et layout
    };
  }

  /** Navnet på et svæv, når han ender med skiene i vinklen H. */
  #navn(a, H) {
    const m = this.#maal(a, H),
      rot = rotation(m),
      switchet = baglaens(a.fra),
      g = a.grabs.filter((x) => x.t > 0.12).sort((x, y) => y.t - x.t);
    let greb = g[0]?.navn ?? '';
    if (g.length >= 2 && this.sim.rider.gear !== 'board' && g[0].navn === 'Nose' && g[1].navn === 'Nose')
      greb = 'Truckdriver';
    else if (g.length >= 2 && g[0].hand !== g[1].hand && g[0].navn === g[1].navn) greb = 'Double ' + g[0].navn;
    const ud = [rot, greb].filter(Boolean).join(' ');
    const vej = rot && !/flip$/.test(rot) ? Math.sign(m.net) : 0; // et rent flip drejer hverken til højre eller venstre
    let text = ud;
    if (a.but) text = `${ende(a.but.e)} butter ${ud}`.trim();
    if (text) text = (switchet ? 'Switch ' : '') + text;
    else if (a.t > 0.7) text = switchet ? 'Zero spin' : 'Straight air';
    return { ...m, text, tekst: ud, tal: rot ? 360 * m.k + m.skrue : 0, vej, grabs: g };
  }

  #trick(a, H) {
    const n = this.#navn(a, H),
      skaev = n.k && n.skrue >= 180 ? 1.25 : 1; // cork, bio, rodeo og misty er sværere end et flip og et spin hver for sig
    return {
      text: n.text,
      grader: n.tal,
      spin: n.skrue,
      flips: n.k,
      spinRaw: a.spin / DEG,
      flipRaw: a.flip / DEG,
      strakt: a.lang / a.t, // den del af luften, hvor kroppen var strakt
      grabs: n.grabs,
      tilt: a.tilt,
      side: a.side,
      fwd: a.fwd,
      air: a.t,
      Lerr: a.Lerr,
      pts:
        60 * a.t +
        (n.skrue * 1.1 + n.k * 420) * skaev +
        n.grabs.reduce((s, g) => s + Math.min(1.6, g.t) * 260, 0) +
        (a.but ? 150 + 70 * a.but.t + 200 * a.but.max + n.skrue * 0.4 : 0), // et trick fra en butter er sværere: ladet på enden tæller med, og spinnet giver mere
    };
  }

  #land() {
    const a = this.air,
      { ctrl: c, rider: r } = this.sim;
    if (a.ax) this.#saml(a);
    this.air = null;
    this.sidst = a;
    this.nedT = 0;
    const q = this.tur;
    if (q && c.onRail) {
      if (q.landet) q.hop = { a, n: q.still.length };
      else q.paa ??= a;
      q.H0 ??= q.anker = this.H / DEG;
      q.h = this.H / DEG;
    }
    const kv = c.hjaelp.nu / (Math.PI / 2),
      skaev = c.onRail ? (Math.abs(kv - Math.round(kv)) * Math.PI) / 2 : Math.abs(c.beta ?? 0), // på et rail er både lige og helt på tværs en ren landing
      quality = Math.max(0, 1 - (skaev / 0.9 + (c.err ?? 0) / 0.9) / 2),
      mere = {
        dist: Math.hypot(r.com.x - a.p0.x, r.com.z - a.p0.z),
        top: a.top - a.p0.y,
        L: Math.max(1, a.Ls?.length() ?? 1),
        quality,
        x: r.com.x,
        z: r.com.z,
      };
    a.mere = mere; // også et kort svæv kan ende som et trick, når det hænger sammen med et rail
    if (a.t < 0.28 && !(q && !c.onRail)) return;
    this.but = null;
    a.kval = 0.6 + 0.6 * quality;
    if (q && !c.onRail) return this.#slutTur(a, mere);
    const p = this.#venter({ a, mere });
    if (a.efter >= 0.28) this.sim.emit('land', { trick: p.trick });
    if (!c.onRail) this.#afvent(p);
  }

  /** Et landet trick, der endnu ikke er stået. Skævt landet er tallet foreløbigt, til man kan se, hvilken vej han kører videre. */
  #venter(p) {
    const rail = this.sim.ctrl.onRail && !p.q ? this.tur : null,
      m = rail ? stilling(this.H / DEG) * 90 * DEG : Math.round(this.H / HALV) * HALV;
    p.t = p.ro = 0;
    p.anker = this.H / DEG;
    p.sikker = !p.a;
    p.vent = VENT;
    p.trick = {};
    this.#saet(p, m);
    if (rail) p.trick.text = this.#railtekst(rail);
    return p;
  }
  #saet(p, m) {
    const { a, q } = p,
      t = q ? this.#railtrick(q, a, m) : this.#trick(a, m);
    if (!q) t.pts = Math.round(t.pts * a.kval);
    Object.assign(p.trick, t, p.mere ?? a?.mere);
    this.last = p.trick;
  }
  /** Står der allerede et og venter, tæller det nu. */
  #afvent(p) {
    if (!p.trick.text) return;
    if (this.pend) this.#award(this.pend);
    this.pend = p;
  }
  #pend(dt) {
    const p = this.pend,
      h = this.H / DEG;
    p.t += dt;
    if (!p.sikker) {
      // landet er han først, når skiene er holdt op med at dreje. De kan røre sneen midt i en omgang og fortsætte
      if (Math.abs(h - p.anker) > 10) {
        p.anker = h;
        p.ro = 0;
      } else p.ro += dt;
      if (p.ro > 0.1 && Math.abs(h - Math.round(h / 180) * 180) < SKAEV) this.#fast(p);
    }
    if (p.t < p.vent + (p.sikker ? 0 : 0.4)) return;
    if (!p.sikker) this.#fast(p);
    this.pend = null;
    this.#award(p);
  }
  /** Han kører videre den vej, skiene peger nu, så tallet ligger fast. */
  #fast(p) {
    p.sikker = true;
    this.base = Math.round(this.H / HALV) * HALV;
    this.#saet(p, this.base);
    const n = this.#maal(p.a, this.base);
    if (p.q && !n.k && n.skrue < 180) p.vent = 0.2; // bare gledet af railet
  }

  // ---------------------------------------------------------------- på rails

  #paaRail(dt, { rail, s }) {
    const c = this.sim.ctrl;
    if (this.tur && this.tur.rail !== rail) this.#slutTur(null, null, true);
    const foer = this.tur ? null : (this.pend?.q ?? this.pend?.strejf);
    if (foer?.rail === rail) {
      // han var kun lige nede på sneen ved siden af det
      this.tur = foer;
      foer.gemt = this.pend.strejf && this.pend.sikker ? this.pend : null; // et trick, han allerede var landet fra
      this.pend = null;
    } else if (!this.tur) {
      // et hårdt nedslag kan ramme railet, lige før skiene glider på det. Så er det svævet op på railet og ikke et hop for sig
      const l = this.nedT < 0.15 && !this.air && this.pend?.a === this.sidst && !this.pend?.q ? this.sidst : null,
        a = this.air ?? l;
      if (l) this.pend = null;
      else if (this.pend && !this.pend.sikker) this.#fast(this.pend);
      this.tur = {
        rail,
        fra: a?.fra ?? this.base,
        paa: l, // svævet op på det
        hop: null, // det seneste lille hop på det, og hvor mange stillinger der var før det
        landet: false,
        s0: Math.min(s, a?.railS ?? s),
        s1: s,
        t: 0,
        ang: 0,
        n: 0,
        pres: 0,
        still: [], // de stillinger, skiene har stået i: { q: kvarte omgange, t: sekunder, skaev: så tæt kom de på den, grader }
        paaTvaers: 0,
        ro: 0,
        v: 0,
        top: 0,
        meldt: false,
      };
    }
    const q = this.tur;
    q.s0 = Math.min(q.s0, s);
    q.s1 = Math.max(q.s1, s);
    q.t += dt;
    q.ang += c.railAng < 9 ? c.railAng : 0;
    q.n++;
    const l = this.#loeft(true);
    if (Math.abs(l) > 0.05 && c.butter.w > 0.15) q.pres += Math.sign(l) * dt;
    if (this.air) return;
    q.landet = true;
    // en stilling er dér, hvor skiene står stille mod railet eller vender om. Er de kun på vej igennem, tæller det ikke
    const h = this.H / DEG;
    q.H0 ??= q.anker = q.h = h;
    q.v += (Math.abs(h - q.h) / dt - q.v) * Math.min(1, dt / 0.03);
    q.h = h;
    q.top = Math.max(q.top, q.v); // så hurtigt drejede de højst siden den sidste stilling
    if (Math.abs(h - Math.round(h / 180) * 180) > 35) q.paaTvaers += dt; // peger de mere end 35 grader ud fra railet, er det ikke længere en 50-50
    if (Math.abs(h - q.anker) > 10) {
      q.anker = h;
      q.ro = 0;
    } else q.ro += dt;
    const sidst = q.still.at(-1),
      n = stilling(h, sidst?.q),
      skaev = Math.abs(h - n * 90);
    // under 200 grader i sekundet tæt på lige eller på tværs, og bremset ned til det. Eller helt i ro, ligegyldigt hvor
    if (q.ro < 0.15 && (q.ro < 0.05 || skaev > 35 || (sidst && sidst.q !== n && q.v > 0.6 * q.top))) return;
    if (sidst?.q === n) {
      sidst.t += dt;
      sidst.skaev = Math.min(sidst.skaev, skaev);
    } else q.still.push({ q: n, t: q.ro, skaev });
    q.top = q.v;
  }

  /** Stillingerne på railet efter hinanden i kvarte omgange. Den første er den, han lander i, eller den, han straks drejer færdig til. */
  #stillinger(q) {
    const S = q.still.map((p) => p.q);
    if (q.H0 === undefined) return [Math.round(q.fra / HALV) * 2];
    const land = stilling(q.H0),
      spin = q.H0 - q.fra / DEG; // så langt var han drejet, da han landede
    if (!S.length) return [land];
    // sætter han af fra et slide og kun lige når forbi lige frem, tælles drejningen af fra slidet
    if (S.length > 1 && !ulige(S.at(-1)) && ulige(S.at(-2)) && q.still.at(-1).t < 0.2) S.pop();
    // drejer han langt på railet, før han står stille, eller vender han om, så snart han er landet, var landingen også en stilling
    const mere = S[0] * 90 - q.H0,
      vendt = mere * spin < 0 && Math.abs(spin) > 135 && Math.abs(q.H0 - land * 90) < 25;
    if (Math.abs(mere) > 100 || (vendt && land !== S[0])) return [land, ...S];
    // en 270 kan lande på 180 eller lidt skævt og få det sidste skub på railet
    const paa = S[0] - Math.round((q.fra / HALV) * 2),
      foerst = q.still[0];
    if (Math.abs(paa) >= 2 && !ulige(S[0]) && (foerst.t < 0.3 || foerst.skaev > 25) && S[1] - S[0] === Math.sign(paa))
      S.shift();
    return S;
  }
  /** Vinklen på den sidste stilling på railet. Drejningen af det tælles herfra. */
  #slut(q) {
    return this.#stillinger(q).at(-1) * 90 * DEG;
  }

  /** Navnet på turen indtil nu. ud og H = svævet af railet, og hvor skiene pegede efter det. */
  #railtekst(q, ud, H) {
    const S = this.#stillinger(q),
      del = (a, h) => {
        const n = this.#navn(a, h);
        return { ...n, flip: n.k > 0 };
      },
      tekst = railnavn({
        paa: q.paa ? del(q.paa, S[0] * 90 * DEG) : null,
        S: swaps(S),
        slut: S.at(-1),
        ud: ud ? del(ud, H) : null,
        tryk: Math.abs(q.pres) > Math.max(0.25, 0.4 * q.t) ? Math.sign(q.pres) : 0,
        slide: q.paaTvaers > Math.min(0.3, 0.3 * q.t),
      });
    return (baglaens(q.fra) ? 'Switch ' : '') + tekst;
  }

  #railtrick(q, ud, H) {
    const len = q.s1 - q.s0,
      done = len / q.rail.len,
      S = this.#stillinger(q),
      luft = (a, h) => (a ? this.#trick(a, h).pts * a.kval : 0);
    return {
      text: this.#railtekst(q, ud, H),
      rail: true,
      len,
      done,
      ang: q.ang / Math.max(1, q.n) / DEG,
      t: q.t,
      pts: Math.round(
        len * 45 * (done > 0.8 ? 1.5 : 1) +
          luft(q.paa, S[0] * 90 * DEG) +
          luft(ud, H) +
          swaps(S).reduce((s, x) => s + x.n * 150, 0),
      ),
    };
  }

  #meldRail(q) {
    q.meldt = true;
    this.last = this.#railtrick(q);
    this.sim.emit('rail', { trick: this.last });
  }

  /** Han er af railet: ned på sneen med eller uden et svæv, eller direkte over på et andet rail. */
  #slutTur(ud, mere, videre) {
    const q = this.tur;
    this.tur = null;
    if (q.t < STREJF) {
      if (q.gemt && ud && ud !== q.paa) {
        // rørte han det kun lige igen på vej videre, står tricket fra før ved magt
        this.pend = q.gemt;
        this.#afvent(this.#venter({ a: ud, mere }));
        return;
      }
      // han strejfede det kun, så hoppet op på det er et almindeligt hop
      q.paa ??= ud;
      if (q.paa) this.#afvent(this.#venter({ a: ud ?? q.paa, mere, strejf: q }));
      return;
    }
    if (!q.meldt) this.#meldRail(q);
    if (!ud && q.hop && this.nedT < 0.2) {
      // han sprang af og ramte kun lige enden af det igen
      ud = q.hop.a;
      q.still.length = q.hop.n;
    }
    if (videre) this.base = this.#slut(q);
    else if (!ud) {
      // gledet af. Drejer skiene stadig, hører det med
      ud = this.sidst = this.#nyt(this.#slut(q));
      this.nedT = 0;
    }
    const p = this.#venter({ q, a: ud, mere });
    if (ud?.t >= 0.28) this.sim.emit('land', { trick: { ...p.trick, air: ud.t, spin: 0, flips: 0, spinRaw: ud.spin / DEG, flipRaw: ud.flip / DEG, grabs: ud.grabs } }); // prettier-ignore
    this.#afvent(p);
  }

  // ---------------------------------------------------------------- butters

  /** Hvor lang kroppen er lige nu: afstanden fra fødder til bryst i forhold til en helt rank krop. 1 = strakt som et bræt, 0,955 svarer til 35° i hoften med strakte knæ. */
  #strakt() {
    const r = this.sim.rider,
      s = r.sk;
    return (
      Math.hypot(r.pos[6] - r.feet.x, r.pos[7] - r.feet.y, r.pos[8] - r.feet.z) /
      (0.02 + s.shin + s.thigh + s.hipDrop + s.toSpine1 + s.abd + s.chest / 2)
    );
  }
  /** Højdeforskellen på skiernes ender i meter: + = halerne er løftet, og snuderne bærer. På sne måles hver ende mod sneen lige under den, for på et hop buer sneen. På et rail måles der mod railets egen linje. */
  #loeft(rail) {
    const { skis, pos: p } = this.sim.rider,
      T = this.sim.terrain,
      n = this.sim.ctrl.n;
    let l = 0,
      k = 0;
    for (const s of skis) {
      if (s.released) continue;
      const a = s.segs[0].idx * 3,
        b = s.segs[4].idx * 3;
      l += rail
        ? (p[a] - p[b]) * n.x + (p[a + 1] - p[b + 1]) * n.y + (p[a + 2] - p[b + 2]) * n.z
        : p[a + 1] - T.height(p[a], p[a + 2]) - p[b + 1] + T.height(p[b], p[b + 2]);
      k++;
    }
    return k ? l / k : 0;
  }
  /** En butter: den ene ende af skien er løftet, mens den anden bærer. Løftet måles på skiernes egne ender. */
  #butter(dt) {
    const c = this.sim.ctrl;
    if (c.onRail) this.but = null;
    const q = this.but;
    if (c.onRail || (!q && !c.grounded)) return;
    const l = this.#loeft(),
      h = c.butter.w > 0.15 && Math.sign(l) === c.butter.e ? Math.abs(l) : 0; // et kast kan også løfte en ende. Det tæller kun, når spilleren trykker, og enden faktisk er oppe
    if (!q) {
      if (h > 0.05 && (c.landT > 0.35 || c.landAir < 0.3))
        this.but = { e: Math.sign(l), t: 0, t8: 0, max: 0, ned: 0, fra: this.base, H: this.H };
      return;
    }
    const g = Math.abs(this.H - q.H);
    q.H = this.H;
    if (!c.grounded) return; // et lille hop undervejs hører med
    if (h > 0.05 && Math.sign(l) === q.e) {
      q.t += dt;
      if (h > 0.08) q.t8 += dt;
      q.max = Math.max(q.max, h);
      q.ned = 0;
    } else q.ned += dt;
    // midt i et spin må enden gerne snitte sneen kort
    if (q.ned < (g > 1.5 * dt ? 0.5 : 0.2)) return;
    this.but = null;
    const text = butterNavn(q),
      spin = drejet(q);
    if (text)
      this.#award({
        trick: { text, butter: q.e, t: q.t, max: q.max, spin, pts: Math.round(70 * q.t + 200 * q.max + spin * 0.8) },
      });
  }

  // ---------------------------------------------------------------- resultatet

  #award({ trick }) {
    this.score += trick.pts;
    this.best = Math.max(this.best, trick.pts);
    this.log.push(trick);
    this.sim.emit('trick', { trick });
  }
  #fail() {
    const a = this.air,
      q = this.tur;
    let trick = this.pend?.trick;
    if (a?.ax) {
      // så langt nåede han
      const d = this.#delt(a, this.#lodret(a).clone(), this.sim.ctrl.travel);
      this.H = this.#talt(a, d, a.dyk.length - a.dyk0);
      a.flipSum += d.flip;
    }
    const H = Math.round(this.H / HALV) * HALV;
    if (q?.landet && q.t >= STREJF) trick = this.#railtrick(q, a, H);
    else if (q?.paa) trick = this.#trick(q.paa, H);
    else if (a && a.t > 0.28) trick = { ...this.#trick(a, H), L: a.Ls?.length() ?? 0 };
    else if (this.but && butterNavn(this.but)) trick = { text: butterNavn(this.but), butter: this.but.e };
    this.but = this.air = this.tur = this.pend = this.sidst = null;
    if (trick) this.sim.emit('bail', { trick });
  }

  /** Det, tælleren på skærmen viser lige nu: { grader } i luften, { tekst, len } på et rail, og ellers intet. */
  get nu() {
    const c = this.sim.ctrl,
      a = this.air,
      q = this.tur;
    if (c.crashed) return null;
    if (a && !c.grounded) {
      if (a.t < 0.25) return null;
      if (!a.ax) return { grader: Math.abs(this.H - a.fra) / DEG };
      const n = this.#lodret(a).clone(),
        t = tvaers(this.sim.rider.vcom, n, V()).normalize();
      return { grader: Math.abs(a.H0 - a.fra + this.#delt(a, n, t).N) / DEG };
    }
    return q && q.t >= STREJF && c.onRail ? { tekst: this.#railtekst(q), len: q.s1 - q.s0 } : null;
  }
}
const UP = new Vector3(0, 1, 0),
  /** Så langt drejede han på enden, i hele halve omgange. */
  drejet = (q) => Math.abs(Math.round((q.H - q.fra) / HALV)) * 180,
  /** Navnet på en butter på sneen. En kort eller svag en har intet navn. */
  butterNavn = (q) =>
    q.t > 0.4 && q.t8 > 0.2
      ? `${ulige(Math.round(q.fra / HALV)) ? 'Switch ' : ''}${ende(q.e)} butter ${drejet(q) || ''}`.trim()
      : '';
