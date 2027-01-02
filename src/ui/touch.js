import './touch.css';
import { APPLE, FINGRE, HJEMME, KAN_FULD } from '../enhed.js';
import { FX } from '../render/spray.js';
import { Tommel, felter, paaVej } from '../tommel.js';
import { h, toggle } from './dom.js';

const ikon = (d) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`,
  IKON = {
    menu: ikon('<path d="M4 6.500h16M4 12h16M4 17.500h16"/>'),
    igen: ikon('<path d="M19.600 12.500A7.600 7.600 0 1 1 17.300 6.600"/><path d="M19.300 2.800V7.600H14.500"/>'),
    ind: ikon('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
    chat: ikon('<path d="M4.500 5h15v11H11l-4.500 4v-4h-2Z"/>'),
    ud: ikon('<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>'),
  },
  /** En skiluffe set fra oversiden. Tommelfingeren peger ind mod kroppen, så man kan se, hvilken hånd det er. */
  luffe = (hoejre) =>
    `<svg viewBox="0 0 44 46" fill="currentColor" aria-hidden="true"><g${hoejre ? ' transform="matrix(-1 0 0 1 44 0)"' : ''}><path d="M9 33V16.500C9 8.500 13 4 19 4s10 4.500 10 12.500v5l3.200-4.300c1.700-2.300 4.300-2.700 6.200-1.200 1.900 1.500 2.100 4 .5 6.300L30.500 33Z"/><rect x="8" y="35.500" width="23.500" height="6.500" rx="2.200"/></g></svg>`;

/**
 * Styringen på en telefon, som holdes vandret. Venstre tommel er venstre pind, højre tommel er højre pind, og knapperne sidder over dem.
 * Alt bliver til de samme felter som fra controlleren, så fysikken ikke ved, hvad man sidder med.
 */
export class Touch {
  /** goer: { menu, igen, chat } er det, ikonerne øverst gør. */
  constructor(game, ui, store, goer) {
    const I = game.input;
    Object.assign(this, {
      g: game,
      ui,
      store,
      I,
      goer: { ...goer, fuld: () => this.fuld() },
      fingre: new Map(),
      vist: false,
    });
    this.v = new Tommel();
    this.h = new Tommel({ svirp: true });
    this.knap = { pop: 0, brake: 0, handL: 0, handR: 0 };
    I.touch = (dt) => this.laes(dt);
    if (FINGRE) document.documentElement.classList.add('touch');
    // Til hjemmeskærmen. De to filer ligger ved siden af siden på nettet, men ikke, når spillet er åbnet som én fil
    if (FINGRE && location.protocol.startsWith('http'))
      document.head.append(
        h('link', { rel: 'apple-touch-icon', href: 'ikon.png' }),
        h('link', { rel: 'manifest', href: 'manifest.webmanifest' }),
      );

    const k = (id, indhold, navn) =>
      h('button.kn.k-' + id, { 'data-k': id, 'aria-label': navn, tabIndex: -1, html: indhold });
    this.kn = {
      pop: k('pop', '<b>POP</b>', 'Pop'),
      brake: k('brake', '<b>BRAKE</b>', 'Brake'),
      handL: k('handL', luffe(false), 'Grab with the left hand'),
      handR: k('handR', luffe(true), 'Grab with the right hand'),
    };
    this.ring = h('div.pind.v', null, (this.prik = h('i')), h('span', null, 'Turn'));
    this.ringH = h('div.pind.h', null, h('span', null, 'Wind up and throw'));
    this.fuldKn = KAN_FULD && k('fuld', IKON.ind, 'Full screen');
    this.chatKn = k('chat', IKON.chat + '<em></em>', 'Chat');
    this.chatKn.hidden = true;
    this.lag = h(
      'div.lag',
      { hidden: true },
      this.ring,
      this.ringH,
      h('div.klynge.v', null, this.kn.pop, this.kn.brake),
      h('div.klynge.h', null, this.kn.handL, this.kn.handR),
      h('div.top.v', null, k('menu', IKON.menu, 'Menu')),
      h('div.top.h', null, this.chatKn, this.fuldKn, k('igen', IKON.igen, 'Try again')),
    );
    this.vend = h(
      'div.vend',
      { role: 'status' },
      h('div', {
        html: '<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round" aria-hidden="true"><rect x="38" y="16" width="44" height="88" rx="9"/><path d="M53 94h14" stroke-linecap="round"/></svg>',
      }),
      h('strong', null, 'Turn your phone sideways'),
      KAN_FULD
        ? h('button.hot', { onclick: () => this.fuld(true) }, 'Full screen')
        : h('p', null, 'Nothing happens? Turn off the rotation lock in Control Center.'),
    );
    document.body.append(this.lag, this.vend);

    const L = this.lag;
    L.addEventListener('pointerdown', (e) => this.#ned(e));
    addEventListener('pointermove', (e) => this.#flyt(e));
    addEventListener('pointerup', (e) => this.#op(e, true));
    addEventListener('pointercancel', (e) => this.#op(e, false));
    // Uden den her kan Safari finde på at gå en side tilbage ved kanten, eller vise forstørrelsesglasset, når en finger bliver holdt nede
    L.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    L.addEventListener('contextmenu', (e) => e.preventDefault());
    // Har man lagt telefonens styring fra sig til fordel for en controller, kommer den frem igen, når skærmen røres
    addEventListener('pointerdown', (e) => e.pointerType === 'touch' && (this.I.last = 'touch'), true);
    this.#billede();
    this.#garderobe();

    // ---- det, der sker omkring spillet
    this.hoejkant = matchMedia('(orientation: portrait)');
    this.hoejkant.addEventListener('change', () => this.#pause(this.hoejkant.matches));
    addEventListener('orientationchange', () =>
      [80, 350, 900].forEach((ms) => setTimeout(() => dispatchEvent(new Event('resize')), ms)),
    ); // Safari kender først den nye størrelse lidt efter
    document.addEventListener('visibilitychange', () => {
      this.#pause(document.hidden);
      if (FINGRE) document.hidden ? window.snd?.ctx.suspend() : window.snd?.ctx.resume();
      this.#vaagen();
    });
    document.addEventListener('fullscreenchange', () => {
      const f = !!document.fullscreenElement;
      if (this.fuldKn) this.fuldKn.innerHTML = f ? IKON.ud : IKON.ind;
      // Browseren lukkede den selv. På en telefon var det tilbage-knappen, og så er fingrene væk fra pindene.
      // På en computer var det Esc, som i spillet åbner menuen, men som Safari ikke giver videre i fuld skærm
      if (!f && !this.selv) this.#pause(true, true);
      this.selv = false;
      if (ui.menu) ui.again(true);
    });
    game.on(
      'start',
      () => FINGRE && KAN_FULD && store.data.fuld !== false && !document.fullscreenElement && this.fuld(true, true),
    );
  }

  // ---------------- fuldskærm
  /** Skal kaldes fra et tryk, ellers siger browseren nej. */
  async fuld(til = !document.fullscreenElement, auto = false) {
    if (!KAN_FULD) return;
    if (!auto) {
      this.store.data.fuld = til;
      this.store.save();
    }
    this.selv = true;
    try {
      if (!til) return await document.exitFullscreen();
      // Browseren tager selv Esc i fuld skærm, og så kan menuen ikke åbnes. Firefox slipper tasten med keyboardLock og Chrome med keyboard.lock.
      // Holdes den nede, lukker den stadig fuld skærm
      await document.documentElement.requestFullscreen({ navigationUI: 'hide', keyboardLock: 'browser' });
      if (FINGRE) await screen.orientation?.lock?.('landscape');
      else await navigator.keyboard?.lock?.(['Escape']);
    } catch {
      // Nogle browsere siger nej til fuldskærm eller til at låse retningen. Spillet kører videre uden.
      // Safari siger nej til et tryk på en controller, og så skal der ikke bare ske ingenting
      if (til && !auto && !FINGRE && !document.fullscreenElement)
        this.menuKn?.replaceChildren('Full screen: click here with the mouse');
    }
  }
  /** Det, menuen viser om fuldskærm. På iPhone er det en vejledning, for dér kan siden ikke gøre det selv. */
  menu() {
    if (!KAN_FULD) return [];
    this.menuKn = h(
      'button',
      { onclick: () => this.fuld() },
      document.fullscreenElement ? 'Exit full screen' : 'Full screen',
    );
    return [this.menuKn];
  }
  /** Det samme som en indstilling under Image. Teksten skifter først, når browseren har gjort det (fullscreenchange). */
  valg() {
    if (!KAN_FULD) return this.hjem();
    this.menuKn = toggle(
      'Full screen',
      () => !!document.fullscreenElement,
      (v) => this.fuld(v),
    );
    return [h('div.row', null, this.menuKn)];
  }
  hjem() {
    if (!APPLE || HJEMME) return [];
    return [
      h(
        'div.hjem',
        null,
        h('b', null, 'Play in full screen'),
        h('span', null, 'Tap Share, then Add to Home Screen. Open Crab Park from there.'),
      ),
    ];
  }

  // ---------------- fingrene
  /** Hvornår skete det? Fingerens eget ur er bedst, men i Safari kan det stå stille, og så bruges sidens. */
  #tid(e, f) {
    const t = e.timeStamp / 1000;
    return (f.t = t > f.t ? t : performance.now() / 1000);
  }
  #ned(e) {
    if (e.pointerType === 'mouse') return; // musen styrer kun menuerne
    const k = e.target.closest?.('[data-k]')?.dataset.k,
      t = e.timeStamp / 1000,
      c = this.g.sim.ctrl,
      f = { x: e.clientX, y: e.clientY, t, fra: t, k };
    if (k in this.knap) this.knap[k] = 1;
    else if (!k) {
      f.s = e.clientX < innerWidth / 2 ? 'v' : 'h';
      for (const q of this.fingre.values()) if (q.s === f.s) return; // der er allerede en finger på den pind
      f.nede = c.crashed && c.crashT > 0.5;
      this[f.s].ned(e.clientX, e.clientY, t);
    }
    this.fingre.set(e.pointerId, f);
  }
  #flyt(e) {
    const f = this.fingre.get(e.pointerId);
    if (f?.s) this[f.s].flyt(e.clientX, e.clientY, this.#tid(e, f));
  }
  #op(e, sluppet) {
    const f = this.fingre.get(e.pointerId);
    if (!f) return;
    const t = this.#tid(e, f);
    this.fingre.delete(e.pointerId);
    if (f.k in this.knap) this.knap[f.k] = 0;
    else if (f.s) {
      if (sluppet) this[f.s].flyt(e.clientX, e.clientY, t); // den sidste flytning kan være med her og ingen andre steder
      sluppet ? this[f.s].op(t) : this[f.s].slip();
      // Efter et styrt er et kort tryk hvor som helst nok. Fingre, der allerede lå på glasset, tæller ikke
      if (
        sluppet &&
        f.nede &&
        this.g.sim.ctrl.crashed &&
        t - f.fra < 0.6 &&
        Math.hypot(e.clientX - f.x, e.clientY - f.y) < 14
      )
        this.#kald('igen');
    } else if (sluppet && document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-k]')?.dataset.k === f.k)
      this.#kald(f.k);
  }
  #kald(k) {
    this.slip();
    this.goer[k]();
  }
  slip() {
    this.fingre.clear();
    this.v.slip();
    this.h.slip();
    for (const k in this.knap) this.knap[k] = 0;
  }
  /** Det, Input.read henter hvert billede. */
  laes(dt) {
    this.h.tick(dt, paaVej(this.g.sim.ctrl));
    return felter(this.v, this.h, this.knap, this.I.invertY);
  }

  /** I garderoben: én finger drejer rytteren rundt, og to fingre zoomer. */
  #garderobe() {
    const F = new Map(),
      afstand = () => {
        const [a, b] = [...F.values()];
        return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));
      };
    this.g.canvas.addEventListener(
      'pointerdown',
      (e) => e.pointerType === 'touch' && F.set(e.pointerId, [e.clientX, e.clientY]),
    );
    addEventListener('pointermove', (e) => {
      const p = F.get(e.pointerId);
      if (!p || this.g.mode !== 'wardrobe') return;
      const foer = F.size === 2 ? afstand() : 0,
        [x, y] = p;
      F.set(e.pointerId, [e.clientX, e.clientY]);
      if (e.defaultPrevented) return; // fingeren flytter et led i grebseditoren
      if (foer) this.g.orbit.zoom(Math.log(foer / afstand()) / 0.0012);
      else if (F.size === 1) this.g.orbit.drag(e.clientX - x, e.clientY - y);
    });
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => F.delete(e.pointerId));
  }

  // ---------------- skærmen
  /** Knappen til chatten viser også, hvor mange der er på. null = væk. */
  chat(n) {
    this.chatKn.hidden = n === null;
    this.chatKn.lastChild.textContent = n ?? '';
  }
  /** Hvert billede: er styringen fremme, og hvor er pindene? */
  tick() {
    const g = this.g,
      vis = this.I.last === 'touch' && g.mode === 'play' && !this.ui.chat.aaben && !(FINGRE && this.hoejkant.matches),
      spiller = g.mode === 'play' || g.mode === 'replay';
    if (vis !== this.vist) this.#vis(vis);
    if (spiller !== this.spiller) {
      this.spiller = spiller;
      this.#vaagen();
    }
    if (!vis) return;
    const c = g.sim.ctrl,
      F = g.fx;
    this.lag.classList.toggle('luft', !c.grounded && c.airT > 0.1);
    this.lag.classList.toggle('laer', (this.store.data.coach ?? 0) < 5);
    for (const k in this.knap) this.kn[k].classList.toggle('paa', !!this.knap[k]);
    this.kn.handL.classList.toggle('fat', !!F[FX.grabL]);
    this.kn.handR.classList.toggle('fat', !!F[FX.grabR]);
    for (const [s, e] of [
      ['v', this.ring],
      ['h', this.ringH],
    ]) {
      const T = this[s],
        fri = !T.paa && T.siden >= 9,
        [x, y] = fri ? this.plads[s] : [T.mx, T.my];
      e.classList.toggle('paa', !fri);
      e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    }
    this.prik.style.transform = `translate(${(this.v.x * this.v.r).toFixed(1)}px,${(this.v.y * this.v.r).toFixed(1)}px)`;
  }
  #vis(vis) {
    this.vist = vis;
    this.slip();
    if (!FINGRE) document.documentElement.classList.toggle('touch', vis); // en bærbar med touchskærm: menuen er til musen igen, når fingrene er væk
    this.lag.hidden = !vis;
    // viseren for overkroppen er samtidig ringen om højre tommel
    const tw = this.ui.twist;
    vis ? this.ringH.prepend(tw) : this.ui.hud.append(tw);
    if (vis) this.#billede();
  }
  /** Hvor pindene hviler, og hvor store de er. Målene står i touch.css. */
  #billede() {
    const maal = () => {
      if (this.lag.hidden) return;
      const s = getComputedStyle(this.lag),
        p = (n) => parseFloat(s.getPropertyValue(n)) || 0,
        r = this.ring.offsetWidth / 2,
        d = r * 1.62;
      this.v.r = this.h.r = r;
      this.plads = {
        v: [p('padding-left') + d + 8, innerHeight - p('padding-bottom') - d],
        h: [innerWidth - p('padding-right') - d - 8, innerHeight - p('padding-bottom') - d],
      };
    };
    if (!this.plads) addEventListener('resize', () => (this.slip(), maal()));
    this.plads ??= { v: [0, 0], h: [0, 0] };
    maal();
  }
  /** Kun på en telefon, medmindre altid er sat: på en computer må spillet gerne køre videre, mens man ser på et andet vindue. */
  #pause(ja, altid = FINGRE) {
    if (ja && altid && this.g.mode === 'play' && !window.testing) this.ui.open('kør');
  }
  /** Skærmen må ikke slukke midt i en tur, heller ikke når man spiller med controller og aldrig rører glasset. */
  async #vaagen() {
    const vil = FINGRE && this.spiller && !document.hidden;
    if (!vil) {
      this.laas?.release();
      this.laas = null;
    } else if (!this.laas) {
      try {
        const l = (this.laas = await navigator.wakeLock?.request('screen'));
        l?.addEventListener('release', () => this.laas === l && (this.laas = null));
      } catch {
        this.laas = null; // fx når batteriet er lavt
      }
    }
  }
}
