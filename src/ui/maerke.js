import { LOFT, TRIN, find, gem, kmt, nyt, saetFart, skru } from '../core/maerke.js';
import { PAD } from '../input.js';
import { h, slider, toggle } from './dom.js';

const HOLD = 0.25, // sekunder. Slippes ↓ før, sættes et mærke. Holdes den længere, skrues der på farten
  VENT = 0.35, // holdes ← eller → også, løber tallet videre efter så lang tid ...
  GENTAG = 0.08, // ... og så tit
  EFTER = 0.9; // så længe bliver boksen, når ↓ er sluppet. ← → er farten, til den er væk, så tommelfingeren må gerne rulle af ↓ undervejs

/**
 * Mærket i spillet: et kort tryk på ↓ sætter det, ↑ hopper til det, og ↓ holdt nede sammen med ← → skruer på farten, uden at mærket flytter sig.
 * Det sidste virker overalt, også mens man ligger i sneen efter et for kort hop. Kører han switch, når det sættes, starter han også switch derfra. Det kan slås til og fra i menuen.
 */
export class Maerke {
  constructor(game, ui, store) {
    Object.assign(this, { g: game, ui, store, tryk: null, pil: null, luk: 0 });
    this.tal = h('b');
    this.op = h('kbd', null, '→');
    this.ned0 = h('kbd', null, '←');
    this.hj = h('p');
    this.boks = h(
      'div.fartboks',
      { role: 'status' },
      h('strong', null, 'Speed from your marker'),
      h('div', null, this.ned0, this.tal, h('i', null, 'km/h'), this.op),
      this.hj,
    );
    ui.hud.append(this.boks);
    game.on('map', () => this.hent());
    game.hooks.push((dt) => this.#tick(dt));
    addEventListener('keyup', (e) => e.code === this.pil?.kode && (this.pil = null));
    this.hent();
  }
  /** Finder mærket til den bane, der køres på nu. */
  hent() {
    this.g.mark = find(this.store.data.maerker, this.g.sim.terrain);
  }
  /** Knapperne, som de hedder på det, man har i hænderne. */
  get #N() {
    const I = this.g.input;
    return I.last === 'pad' ? I.navne : { down: 'M', up: 'B' };
  }

  // ---------------- knapperne
  /** ↓ eller M trykkes ned. Stedet huskes fra nu, for der køres flere meter, før knappen slippes. */
  ned() {
    const c = this.g.sim.ctrl,
      videre = !!this.pil || this.luk > EFTER - 0.25; // tommelfingeren gled kort af ↓, mens der blev skruet. Det må aldrig flytte mærket
    this.tryk = { t: 0, sat: videre, m: c.grounded && !c.crashed && !c.onRail ? nyt(this.g.sim) : null };
    if (videre) return;
    this.#skjul();
    if (!this.g.mark) this.#saet(); // uden et mærke er der ingen fart at skrue på, så vent ikke på, om knappen holdes
  }
  /** ↑ eller B. */
  til() {
    if (!this.g.mark) return this.ui.toast('You have not set a marker yet');
    this.g.respawn(this.g.mark);
    this.ui.toast(`Your marker: ${kmt(this.g.mark)} km/h${this.g.mark.sw ? ', switch' : ''}`);
  }
  /** ← eller →. Svarer nej, når trykket ikke hører til farten, og så betyder det det samme som altid. */
  side(d, kode) {
    if (!this.tryk && !this.luk) return false;
    this.pil = { d, kode, t: 0 };
    if (this.tryk) this.tryk.skruet = true;
    if (this.g.mark) this.#skru(d);
    return true;
  }
  #saet() {
    const m = this.tryk.m;
    this.tryk.sat = true;
    if (!m) return this.ui.toast('Stand on the snow to set a marker');
    gem(this.store.data.maerker, m, this.g.mark);
    this.g.mark = m;
    this.store.save();
    this.ui.toast(
      `Marker set: ${kmt(m)} km/h${m.sw ? ', switch' : ''}${this.g.input.last === 'touch' ? '' : `. Hold ${this.#N.down} and press ← → to change the speed`}`,
      5000,
    );
  }
  /** Fra menuen på en telefon, hvor der ikke er en knap til mærket: det sættes dér, hvor han holdt pause. */
  #her() {
    const c = this.g.sim.ctrl;
    this.tryk = { m: c.grounded && !c.crashed && !c.onRail ? nyt(this.g.sim) : null };
    this.#saet();
    this.tryk = null;
    this.ui.again();
  }
  #skru(d) {
    const m = this.g.mark,
      foer = kmt(m);
    skru(m, d);
    this.#vis();
    if (kmt(m) === foer) return;
    this.g.input.rumble(0, 0.3, 25);
    this.store.save();
  }
  #vis() {
    const m = this.g.mark,
      N = this.#N;
    this.luk = EFTER;
    this.ui.toastEl.classList.remove('on'); // boksen siger det samme og mere til
    this.tal.textContent = kmt(m);
    this.ned0.classList.toggle('slut', m.fart <= 0);
    this.op.classList.toggle('slut', kmt(m) >= LOFT);
    if (this.hjN !== N.down) {
      this.hjN = N.down;
      this.hj.replaceChildren(
        'Hold ',
        h('kbd', null, N.down),
        ', and press ',
        h('kbd', null, '←'),
        ' ',
        h('kbd', null, '→'),
        '. Ride from there with ',
        h('kbd', null, N.up),
      );
    }
    this.boks.classList.add('on');
  }
  /** Hvert billede under kørslen, før knapperne læses. */
  #tick(dt) {
    const I = this.g.input,
      q = this.tryk,
      p = this.pil;
    if (q) {
      q.t += dt;
      if (!(I.last === 'pad' ? I.prev[PAD.down] : I.keys.has('KeyM'))) {
        if (!q.sat && !this.luk) this.#saet();
        else if (!q.sat && !q.skruet)
          this.ui.toast(`The marker was not moved. A short press on ${this.#N.down} sets a new one here`, 3500); // han trykkede måske bare langsomt
        this.tryk = null;
      } else if (this.g.mark && q.t > HOLD) this.#vis();
    }
    if (p?.kode)
      I.keys.delete(p.kode); // piletasterne er også overkroppen, og den skal ikke vride sig imens
    else if (p && !I.prev[p.d > 0 ? PAD.right : PAD.left]) this.pil = null;
    if (this.pil && this.g.mark) for (p.t += dt; p.t > VENT; p.t -= GENTAG) this.#skru(p.d);
    if (this.luk && !this.tryk && !this.pil && (this.luk -= dt) <= 0) this.#skjul();
  }
  #skjul() {
    this.luk = 0;
    this.boks.classList.remove('on');
  }
  /** Hvert billede i menuer og replay: intet tryk må hænge fast, og holdes ← eller → på skyderen, løber den videre. */
  pause(dt) {
    this.tryk = this.pil = null;
    this.#skjul();
    const I = this.g.input,
      d = I.last === 'pad' && document.activeElement?.trin ? !!I.prev[PAD.right] - !!I.prev[PAD.left] : 0;
    this.mt = d ? (this.mt ?? 0) + dt : 0;
    for (; this.mt > VENT; this.mt -= GENTAG) document.activeElement.trin(d);
  }

  // ---------------- menuen
  /** «Dit mærke» under Kør. `koer(sted)` lukker menuen og starter dér. */
  menu(koer) {
    const g = this.g,
      m = g.mark,
      N = this.#N,
      her =
        g.input.last === 'touch' &&
        h('button', { onclick: () => this.#her() }, m ? 'Move it to where you are' : 'Set it where you are'),
      ud = [h('h3', null, 'Your marker')];
    if (!m && her)
      return [
        ...ud,
        h('p', null, 'A start point you set yourself: pause the game where you want it, and set it here.'),
        h('div.row', null, her),
      ];
    if (!m)
      return [
        ...ud,
        h(
          'p',
          null,
          `A start point you set yourself: ride there and press ${N.down}. Then you jump back with ${N.up} and pick the speed here.`,
        ),
      ];
    const gemt = () => {
        this.store.save();
        w.classList.toggle('ch', m.fart !== m.sat);
        igen.hidden = m.fart === m.sat;
      },
      w = slider(
        'Start speed',
        () => kmt(m),
        (v) => (saetFart(m, v), gemt()),
        { min: 0, max: LOFT, step: TRIN, fmt: () => `${kmt(m)} km/h` },
      ),
      igen = h(
        'button',
        { onclick: () => ((m.fart = m.sat), w.sync(), gemt(), i.focus()) },
        `Back to ${kmt({ fart: m.sat })} km/h`,
      ),
      i = w.querySelector('input');
    // ← og → går ét trin ad gangen, både på controlleren og på tastaturet
    i.trin = (d) => (skru(m, d), w.sync(), gemt());
    i.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.code];
      if (!d) return;
      e.preventDefault();
      i.trin(d);
    });
    gemt();
    return [
      ...ud,
      w,
      // sat han det, mens han kørte switch, står den allerede til
      h(
        'div.row',
        null,
        toggle(
          'Start switch',
          () => m.sw,
          (v) => ((m.sw = v), this.store.save()),
        ),
      ),
      h('div.row', null, h('button', { onclick: () => koer(m) }, 'Ride from the marker'), igen, her),
    ];
  }
}
