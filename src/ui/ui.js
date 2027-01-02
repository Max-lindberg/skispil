import { BOARDS, BODY, GRABS, GRAB_SLOTS, SKIS, STANCE, TWEAKS, defaults } from '../core/config.js';
import { grabZ } from '../core/ski-shape.js';
import { GrabEditor } from './grab-editor.js';
import { CLASSIC, LILLE, PARK } from '../core/baner.js';
import { forklaret } from '../core/tricknavn.js';
import { FINGRE, TELEFON } from '../enhed.js';
import { PADS } from '../input.js';
import { VIEWS } from '../render/camera.js';
import { SKINS, TOPSHEETS } from '../render/looks.js';
import { logoSvg } from '../render/logo.js';
import { EGEN, EGNE, LOOKS } from '../render/post.js';
import { outline } from '../render/riderview.js';
import { FX } from '../render/spray.js';
import { TIMES } from '../render/world.js';
import { Chat } from './chat.js';
import { choice, color, download, h, hex, nf, pickFile, slider, slug, toggle } from './dom.js';
import { Editor, checkMap } from './editor.js';
import { toejmenu } from './toejmenu.js';

const PHYS = {
  ægte: { navn: 'Realistic', tw: {} },
  leg: {
    navn: 'Easy and fun',
    tw: { popPower: 1.15, balance: 1.8, crashTol: 2.2, reflex: 1, railLock: 1.4, gravity: 8.8 },
  },
  hård: { navn: 'No assists', tw: { balance: 0.55, steer: 0.8, reflex: 0.25, railLock: 0.35, crashTol: 0.8 } },
  måne: { navn: 'The Moon', tw: { gravity: 3.2, airDrag: 0, wind: 0, balance: 1.6, crashTol: 2 } },
  storm: { navn: 'Storm', tw: { wind: 13, airDrag: 1.4 } },
};

export class UI {
  constructor(game, el, store) {
    this.g = game;
    this.el = el;
    this.store = store;
    this.tab = 'kør';
    this.menu = null;
    this.hud = this.#hud();
    this.antalEl = h('div.antal', { hidden: true }); // ved siden af HUD'en, for den ses også, når menuen er åben
    this.chat = new Chat(this);
    el.append(this.hud, this.antalEl, this.chat.el);
    this.best = 0;
    // samme størrelse på alle skærme: 900 punkter høj er udgangspunktet
    const fit = () =>
      (el.style.zoom = FINGRE ? 1 : Math.max(0.72, Math.min(2, Math.min(innerHeight / 900, innerWidth / 1300)))); // til fingre står målene i touch.css
    addEventListener('resize', fit);
    fit();
    const night = () => this.hud.classList.toggle('night', !!TIMES[game.time0]?.night);
    game.on('time', night);
    night();
    game.on('events', (ev) => this.#events(ev));
    game.on('grab-preview', () => this.grabEditor?.drag.draw());
    game.on('tick', (t) => this.#tick(t));
    game.on('spawn', () => {
      this.call.classList.add('out');
      this.crashT = 0;
    });
  }

  // ================================================================= HUD
  #hud() {
    this.sp = h('b', null, '0');
    this.call = h('div.call.out');
    this.live = h('div.live', null, (this.rot = h('b')), (this.gr = h('span.grab')));
    this.hint = h('div.hint');
    this.coachEl = h('div.coach', { hidden: true });
    this.toastEl = h('div.toast', { role: 'status' });
    this.fpsEl = h('div.fps', { hidden: true });
    const tw = (this.twist = h('div.twist', {
      html: `<svg viewBox="-60 -60 120 120" fill="none" stroke-linecap="round"><circle r="50" stroke="rgba(18,22,28,.55)" stroke-width="3" fill="rgba(18,22,28,.28)"/>
      <g id="tw-hip"><line x1="-19" x2="19" stroke="#c9d3de" stroke-width="7"/></g><g id="tw-sh"><line x1="-33" x2="33" stroke="#ff5a1f" stroke-width="9"/><circle r="8.5" fill="#f4f1ea"/></g>
      <circle id="tw-dot" r="6" fill="#fff" stroke="#12161c" stroke-width="2"/><circle id="tw-l" cx="-47" cy="47" r="6.5" fill="#12161c"/><circle id="tw-r" cx="47" cy="47" r="6.5" fill="#12161c"/></svg>`,
    }));
    const q = (i) => tw.querySelector('#' + i);
    this.tw = { sh: q('tw-sh'), hip: q('tw-hip'), dot: q('tw-dot'), l: q('tw-l'), r: q('tw-r') };
    this.showHint();
    return h(
      'div.hud',
      null,
      h('div.speed', null, this.sp, h('i', null, 'km/h')),
      this.call,
      this.live,
      tw,
      this.hint,
      this.coachEl,
      this.toastEl,
      this.fpsEl,
    );
  }
  showHint() {
    const chat = this.chat?.til && this.chat.antal !== null ? ' &nbsp;<kbd>Enter</kbd> chat' : '';
    const pad = this.g.input?.last === 'pad',
      N = this.g.input?.navne,
      navn = this.g.map.name ?? 'Map',
      egen = navn !== PARK.name; // en bane, man selv har bygget, viser sit eget navn ved siden af krabben
    this.hint.replaceChildren(
      h(
        'div.maerke',
        {
          html:
            logoSvg({ ord: false, klasse: 'krab', titel: '' }) + (egen ? '' : logoSvg({ ord: 'kun', klasse: 'ord' })),
        },
        egen && h('strong', null, navn),
      ),
      h('span', {
        html: pad
          ? `<kbd>${N.touch}</kbd> map &nbsp;<kbd>${N.triangle}</kbd> retry &nbsp;<kbd>${N.create}</kbd> replay &nbsp;<kbd>${N.options}</kbd> menu${chat}`
          : `<kbd>Tab</kbd> map &nbsp;<kbd>R</kbd> retry &nbsp;<kbd>T</kbd> replay &nbsp;<kbd>Esc</kbd> menu${chat}`,
      }),
    );
    this.hint.style.opacity = 1;
    clearTimeout(this.ht);
    this.ht = setTimeout(() => (this.hint.style.opacity = 0.0), 9000);
    this.hint.style.transition = 'opacity .8s';
  }
  /** Hvor mange der spiller lige nu, en selv talt med. null = ikke på nettet. */
  antal(n) {
    const foer = this.chat.antal;
    this.antalEl.hidden = n === null;
    if (n !== null) this.antalEl.textContent = `${n} online`;
    this.chat.online(n);
    this.chat.vis();
    if ((foer === null) !== (n === null) && this.g.mode === 'play') this.showHint(); // chatten er kommet til eller væk
  }
  toast(t, ms = 2600) {
    this.toastEl.textContent = t;
    this.toastEl.classList.add('on');
    clearTimeout(this.tt);
    this.tt = setTimeout(() => this.toastEl.classList.remove('on'), ms);
  }
  /** Sætter et navn på et trick op én gang bag startbilledet. Første gang tager det 30 ms, og de faldt ellers midt i den første landing. */
  varm() {
    this.call.replaceChildren(h('h2', null, 'Cork 720 safety'), h('p', null, [h('em', null, '0'), ' s of air']));
    void this.call.offsetWidth;
    this.call.replaceChildren();
  }
  big(t, sub, cls = '') {
    this.call.className = `call ${cls}${t.length > 26 ? ' lang' : ''}`;
    this.callT = performance.now();
    this.call.replaceChildren(h('h2', null, t), h('p', null, sub)); // kun tekst: navne på grabs kan komme fra andres filer
    void this.call.offsetWidth;
    this.call.classList.add('in');
    clearTimeout(this.ct);
    this.ct = setTimeout(() => this.call.classList.add('out'), 2600);
  }
  #events(ev) {
    for (const e of ev) {
      if (e.type === 'trick' && e.trick.text) {
        const t = e.trick,
          rec = t.pts > this.best && this.best > 0;
        this.best = Math.max(this.best, t.pts);
        const how = t.rail
          ? forklaret(t.text) || `${nf(t.len, 1)} m${t.done > 0.93 ? ' all the way' : ''}`
          : t.butter
            ? `${nf(t.t, 1)} s on the ${t.butter > 0 ? 'nose' : 'tail'}`
            : t.quality > 0.93
              ? 'Stomped'
              : t.quality > 0.8
                ? 'Clean'
                : t.quality > 0.6
                  ? 'Sketchy'
                  : 'Saved it';
        this.big(t.text, [
          h('em', null, nf(t.pts)),
          `${how}${t.air ? ` · ${nf(t.air, 1)} s of air` : ''}${rec ? ' · best today' : ''}`,
        ]);
      } else if (e.type === 'crash') {
        const why =
          {
            krop: 'Your body hit the snow',
            balance: 'Lost your balance',
            hårdt: 'Landed too hard',
            numse: 'Landed on your butt',
            træ: 'Hit a tree',
            mast: 'Hit a pole',
          }[e.why] ?? 'Crash';
        const b = ev.find((x) => x.type === 'bail')?.trick?.text;
        this.big(
          'Ouch',
          [
            `${why}${b ? ` in ${b}` : ''} · `,
            this.g.input.last === 'touch'
              ? 'Tap to try again'
              : [h('kbd', null, this.g.input.last === 'pad' ? this.g.input.navne.triangle : 'R'), ' to try again'],
          ],
          'bail',
        );
      }
      this.#coachEv(e);
    }
  }
  #tick({ fx, dt }) {
    const c = this.g.sim.ctrl,
      T = this.g.sim.tricks,
      v = Math.round(Math.hypot(fx[FX.vx], fx[FX.vy], fx[FX.vz]) * 3.6);
    if (v !== this.v) this.sp.textContent = this.v = v;
    // kroppens vrid set oppefra: hofte (grå) og skuldre (orange)
    const D = 180 / Math.PI,
      i = this.g.sim.input;
    this.tw.sh.setAttribute(
      'transform',
      `translate(0 ${(-(c.fold ?? 0) * 15).toFixed(1)}) rotate(${(-(c.twist ?? 0) * D) | 0})`,
    );
    this.tw.hip.setAttribute('transform', `rotate(${(-(c.twist ?? 0) * 0.36 * D) | 0})`);
    this.tw.dot.setAttribute('cx', (i.tx * 50).toFixed(1));
    this.tw.dot.setAttribute('cy', (-i.ty * 50).toFixed(1));
    for (const [k, a, b] of [
      ['l', i.handL, fx[FX.grabL]],
      ['r', i.handR, fx[FX.grabR]],
    ])
      this.tw[k].setAttribute('fill', b ? '#53d88a' : a > 0.3 ? '#ff5a1f' : '#12161c');
    // tælleren: graderne i luften, navnet indtil nu på et rail, og grebet
    const n = T.nu,
      greb = n && !n.tekst ? (T.air?.grabs ?? []).filter((x) => x.t > 0.05).at(-1) : null,
      tal = n?.tekst ?? (n?.grader > 60 ? `${Math.floor(n.grader / 10) * 10}°` : '');
    // på et rail får navnet på det forrige trick lov at blive læst først
    if ((tal || greb) && !(n.tekst && performance.now() - (this.callT ?? 0) < 1200 && !this.call.matches('.out'))) {
      this.live.classList.add('on');
      this.call.classList.add('out', 'vig'); // navnet på det forrige trick viger, så de ikke ligger oven i hinanden
      if (this.rot.textContent !== tal) this.rot.textContent = tal;
      this.gr.textContent = greb ? `${greb.navn} ${nf(greb.t, 1)} s` : '';
      this.gr.style.opacity = fx[FX.grabL] || fx[FX.grabR] ? 1 : 0.65;
    } else this.live.classList.remove('on');
    this.#coachTick(dt);
  }

  // ---------------- træner: fem små trin første gang
  #coachTick(dt) {
    const st = this.store.data;
    st.coach ??= 0;
    if (st.coach > 4) {
      this.coachEl.hidden = true;
      return;
    }
    const pad = this.g.input.last === 'pad',
      to = this.g.input.last === 'touch',
      c = this.g.sim.ctrl,
      N = this.g.input.navne,
      sk = this.g.gear === 'board' ? 'the board' : 'the ski',
      ri = this.g.map.spawns.findIndex((s) => s.navn === 'Rails') + 1,
      // den store park har hele linjer med rails. De vælges på kortet
      paaKortet =
        this.g.map.linjer &&
        (to
          ? '. Pick a rail line on the map in the menu'
          : `. Press <b>${pad ? N.touch : 'Tab'}</b> and pick a rail line on the map`),
      T = to
        ? [
            'Before the jump: drag your <b>right thumb</b> to the side and hold it, so your body <b>winds up</b>',
            'Right before the lip: flick your right thumb to <b>the opposite side</b>',
            `In the air: hold one of the <b>mittens</b> to grab ${sk}`,
            'Turn with your <b>left thumb</b>',
            `Ride up onto a rail and <b>slide it all the way</b>${paaKortet || (ri ? '. You can start at Rails in the menu' : '')}`,
          ]
        : [
            `Before the jump: hold ${pad ? 'the <b>right stick</b>' : 'an <b>arrow key</b>'} to the side so your body <b>winds up</b>`,
            `Right before the lip: throw ${pad ? 'the stick to <b>the opposite side</b>' : 'the other way with <b>the opposite arrow key</b>'}`,
            `In the air: hold ${pad ? `<b>${N.l2} or ${N.r2}</b>` : '<b>Q or E</b>'} to grab ${sk}`,
            `Lean with ${pad ? 'the <b>left stick</b>' : '<b>A and D</b>'} to turn`,
            `Ride up onto a rail and <b>slide it all the way</b>${paaKortet || (ri ? (pad ? '. Press <b>→</b> until you are at Rails' : `. Press <b>${ri}</b> to start at the rails`) : '')}`,
          ],
      key = st.coach + this.g.input.last + this.g.gear;
    if (this.ck !== key) {
      this.ck = key;
      this.coachEl.innerHTML = T[st.coach];
    }
    this.coachEl.hidden = false;
    const adv = () => {
      st.coach++;
      this.store.save();
    };
    if (st.coach === 0 && Math.abs(c.twist ?? 0) + Math.abs(c.fold ?? 0) > 0.6 && c.grounded) adv();
    else if (st.coach === 1 && c.airT > 0.3 && c.throwT < 1.2) adv();
    else if (st.coach === 3 && Math.abs(this.g.sim.input.lean) > 0.35 && c.speed > 2 && c.grounded) {
      this.leanT = (this.leanT ?? 0) + dt;
      if (this.leanT > 0.8) adv();
    }
  }
  #coachEv(e) {
    const st = this.store.data;
    if (st.coach === 2 && e.type === 'grab') st.coach++;
    if (st.coach === 4 && e.type === 'rail') {
      st.coach++;
      this.toast('Now you know it all. The rest is practice.');
    }
  }

  // ================================================================= menu
  open(tab = this.tab) {
    if (this.g.mode === 'replay') return;
    if (this.menu) this.close(true);
    this.tab = tab;
    this.g.input.enabled = false;
    this.nav = h('nav', null, h('h1', { html: logoSvg({ farver: { krop: '#f4f1ea', oeje: '#ff5a1f' } }) }));
    this.sec = h('section');
    this.menu = h('div.menu', { role: 'dialog', 'aria-label': 'Menu' }, this.nav, this.sec);
    for (const [k, n] of Object.entries(TABS))
      this.nav.append(h('button', { 'data-t': k, onclick: () => this.show(k) }, n));
    this.nav.append(h('div.sp'), h('button', { onclick: () => this.close() }, 'Resume'));
    this.el.append(this.menu);
    this.hud.classList.add('off');
    this.show(tab);
  }
  close(quiet) {
    this.grabEditor?.destroy();
    this.grabEditor = null;
    this.editor?.close();
    this.menu?.remove();
    this.menu = null;
    this.g.stopGreb();
    if (quiet) return;
    this.g.mode = 'play';
    this.g.input.enabled = true;
    this.g.view.last = null;
    this.g.cam.reset();
    this.hud.classList.remove('off');
    this.showHint();
    this.store.save();
    this.started = true;
    this.g.tell('start'); // sker i selve trykket, så siden må gå i fuld skærm
  }
  show(k) {
    this.grabEditor?.destroy();
    this.grabEditor = null;
    this.tab = k;
    for (const b of this.nav.querySelectorAll('[data-t]')) b.classList.toggle('on', b.dataset.t === k);
    if (FINGRE) this.nav.querySelector('.on').scrollIntoView({ inline: 'center', block: 'nearest' });
    const ward = ['tøj', 'krop', 'ski', 'grabs'].includes(k),
      g = this.g,
      // På en telefon dækker menuen over halvdelen, så dér skal rytteren længere ud
      b = FINGRE ? this.menu.offsetWidth / 2 / innerWidth : 0;
    if (ward) {
      if (k !== 'grabs') g.stopGreb();
      if (!g.grebVis && (g.sim.ctrl.crashed || !g.sim.ctrl.grounded || g.sim.ctrl.onRail)) g.respawn();
      if (g.mode !== 'wardrobe' || (k === 'grabs' && !g.grebVis)) {
        g.orbit.yaw = k === 'ski' ? 0.9 : k === 'grabs' ? 2.15 : 2.6;
        g.orbit.pitch = k === 'grabs' ? 0.18 : 0.1;
        g.orbit.dist = k === 'grabs' ? 3.55 : 3.9;
      }
      g.mode = 'wardrobe';
      const v = g.fx;
      if (!g.grebVis) g.orbitBase = Math.atan2(-v[22], -v[24]);
      g.orbit.shift =
        k === 'grabs'
          ? (-0.344 * this.menu.getBoundingClientRect().width) / innerHeight
          : b
            ? (-Math.min(0.31, b) * 0.69 * innerWidth) / innerHeight
            : -Math.min(0.2, ((320 * (+this.el.style.zoom || 1)) / innerWidth) * 0.62);
    } else {
      g.stopGreb();
      g.mode = 'pause';
      g.menuShift = b ? Math.min(0.31, b) : Math.min(0.24, (320 * (+this.el.style.zoom || 1)) / innerWidth);
    }
    this.sec.replaceChildren(h('h2', null, TABS[k]), ...this.tabs(k).filter(Boolean));
    if (k === 'grabs') this.#visGreb();
    this.sec.scrollTop = 0;
    if (this.g.input.last !== 'touch') this.sec.querySelector('button,input,select')?.focus({ preventScroll: true });
    this.store.save();
  }
  /** bliv: bliv på den samme knap. Kun når siden har de samme knapper bagefter, for det er nummeret, der huskes. */
  again(bliv) {
    const y = this.sec.scrollTop,
      felter = () => [...this.sec.querySelectorAll('button,input,select')],
      i = bliv ? felter().indexOf(document.activeElement) : -1;
    this.show(this.tab);
    this.sec.scrollTop = y;
    felter()[i]?.focus({ preventScroll: true });
  }
  tabs(k) {
    return {
      kør: () => this.#kør(),
      tøj: () => this.#tøj(),
      krop: () => this.#krop(),
      ski: () => this.#ski(),
      grabs: () => this.#grabs(),
      fysik: () => this.#fysik(),
      bane: () => this.#bane(),
      styring: () => this.#styring(),
      lyd: () => this.#lyd(),
    }[k]();
  }

  #kør() {
    const g = this.g,
      go = (sp) => {
        g.respawn(sp);
        this.close();
      };
    return [
      h(
        'div.row',
        null,
        h(
          'button.hot',
          { onclick: () => this.close(), style: 'padding:13px 26px;font-size:17px' },
          this.started ? 'Resume' : 'Ride',
        ),
        h('button', { onclick: () => this.kort.aabn() }, 'Open the map'),
        h('button', { onclick: () => go(g.sim.spawn) }, 'From the start'),
        h('button', { onclick: () => (this.close(), g.tell('replay')) }, 'Watch replay'),
        this.touch.menu(),
      ),
      ...this.touch.hjem(),
      h('h3', null, 'Gear'),
      choice(
        { ski: 'Ski', board: 'Snowboard' },
        () => g.gear,
        (v) => (g.applyRider(v), this.store.save()),
      ),
      h('h3', null, 'Start from'),
      h(
        'div.row',
        null,
        // en park med flere linjer har for mange steder til en række knapper. Dem vælger man på kortet
        (g.map.linjer ? g.map.spawns.slice(0, 1) : g.map.spawns).map((s) =>
          h('button', { onclick: () => go(s) }, s.navn),
        ),
        g.map.linjer && h('button', { onclick: () => this.kort.aabn() }, 'Pick a spot on the map'),
      ),
      ...this.maerke.menu(go),
      h('h3', null, 'Light'),
      choice(
        Object.fromEntries(Object.entries(TIMES).map(([a, b]) => [a, b.navn])),
        () => g.time0,
        (v) => g.setTime(v),
      ),
      h('h3', null, 'Camera'),
      choice(
        VIEWS,
        () => g.cam.view,
        (v) => (g.cam.view = v),
      ),
      h(
        'div.row',
        null,
        toggle(
          'Steady camera',
          () => g.cam.op.rolig,
          (v) => ((g.cam.op.rolig = v), this.store.save()),
        ),
      ),
    ];
  }

  // ---------------- tøj
  #tøj() {
    return toejmenu(this);
  }

  // ---------------- krop
  #rider(ms = 160) {
    clearTimeout(this.gt);
    this.gt = setTimeout(() => {
      const m = this.g.mode;
      this.g.applyRider();
      this.g.mode = m;
      if (this.tab === 'grabs' && this.menu) this.#visGreb();
      this.store.save();
    }, ms);
  }
  #krop() {
    const g = this.g,
      B = g.cfg.ski.body,
      set = (k) => (v) => {
        g.cfg.ski.body[k] = v;
        g.cfg.board.body[k] = v;
        this.#rider();
      };
    return [
      h('p', null, 'Your body is physics. A heavy body rotates slower, and long arms reach further down to the ski.'),
      slider('Height', () => B.height, set('height'), {
        min: 1.5,
        max: 2.05,
        step: 0.01,
        std: BODY.height,
        fmt: (v) => `${nf(v * 100)} cm`,
      }),
      slider('Weight', () => B.weight, set('weight'), {
        min: 45,
        max: 115,
        step: 1,
        std: BODY.weight,
        fmt: (v) => `${nf(v)} kg`,
      }),
      slider('Arm length', () => B.arms, set('arms'), {
        min: 0.88,
        max: 1.18,
        step: 0.01,
        std: 1,
        fmt: (v) => `${nf(v * 100)} %`,
      }),
      slider('Leg length', () => B.legs, set('legs'), {
        min: 0.88,
        max: 1.14,
        step: 0.01,
        std: 1,
        fmt: (v) => `${nf(v * 100)} %`,
      }),
      h('h3', null, 'Skin'),
      h(
        'div.row',
        null,
        SKINS.map((c) =>
          h('button', {
            className: 'sw' + (g.look.skin === c ? ' sel' : ''),
            style: `background:${c}`,
            'aria-label': 'Skin color',
            onclick: () => ((g.look.skin = c), g.view.set(g.cfg[g.gear], g.look), this.again()),
          }),
        ),
      ),
      h(
        'div.row',
        null,
        h(
          'button',
          {
            onclick: () => (
              Object.assign(g.cfg.ski.body, BODY),
              Object.assign(g.cfg.board.body, BODY),
              this.#rider(),
              this.again()
            ),
          },
          'Reset body',
        ),
      ),
    ];
  }

  // ---------------- ski og bræt
  #ski() {
    const g = this.g,
      board = g.gear === 'board',
      P = board ? BOARDS : SKIS,
      S = g.cfg[g.gear].shape,
      G = g.look.gear,
      svg = h('div');
    const draw = () => {
      svg.innerHTML = shapeSvg(S, board, G);
    };
    draw();
    const set = (k) => (v) => {
        S[k] = v;
        S.navn = 'My own';
        draw();
        this.#rider(250);
      },
      mm = (v) => `${nf(v * 1000)} mm`,
      re = () => {
        draw();
        clearTimeout(this.rt);
        this.rt = setTimeout(() => (g.view.set(g.cfg[g.gear], g.look), this.store.save()), 80);
      },
      R = board
        ? { t: [0.24, 0.36], w: [0.2, 0.31], L: [1.3, 1.75], m: [2, 4] }
        : { t: [0.09, 0.17], w: [0.06, 0.14], L: [1.4, 2.05], m: [1.2, 3] },
      side = ((S.tip + S.tail) / 2 - S.waist) / (0.42 * S.length) ** 2;
    return [
      choice(
        { ski: 'Ski', board: 'Snowboard' },
        () => g.gear,
        (v) => (g.applyRider(v), (g.mode = 'wardrobe'), this.again()),
      ),
      svg,
      h(
        'div.row',
        null,
        Object.values(P).map((p) =>
          h(
            'button',
            {
              className: S.navn === p.navn ? 'sel' : '',
              onclick: () => (Object.assign(S, p), this.#rider(0), this.again()),
            },
            p.navn,
          ),
        ),
      ),
      h(
        'p',
        null,
        `Turn radius about ${nf(1 / Math.max(0.02, side))} m. A bigger difference between waist and tip gives sharper turns.`,
      ),
      slider('Length', () => S.length, set('length'), {
        min: R.L[0],
        max: R.L[1],
        step: 0.01,
        fmt: (v) => `${nf(v * 100)} cm`,
      }),
      slider('Tip width', () => S.tip, set('tip'), { min: R.t[0], max: R.t[1], step: 0.001, fmt: mm }),
      slider('Waist', () => S.waist, set('waist'), { min: R.w[0], max: R.w[1], step: 0.001, fmt: mm }),
      slider('Tail width', () => S.tail, set('tail'), { min: R.t[0], max: R.t[1], step: 0.001, fmt: mm }),
      slider('Tip shape', () => S.pin ?? 2.1, set('pin'), {
        min: 1.2,
        max: 5,
        step: 0.1,
        fmt: (v) => (v < 1.7 ? 'Pointed' : v < 2.8 ? 'Round' : 'Square'),
      }),
      slider('Stiffness', () => S.flex, set('flex'), {
        min: 0.35,
        max: 2.4,
        step: 0.05,
        fmt: (v) => (v < 0.65 ? 'Noodle' : v < 1.2 ? 'Park' : v < 1.7 ? 'Stiff' : 'Plank'),
      }),
      slider('Rocker', () => S.rocker, set('rocker'), { min: 0, max: 9, step: 0.5, fmt: (v) => `${nf(v, 1)}°` }),
      slider('Weight', () => S.mass, set('mass'), {
        min: R.m[0],
        max: R.m[1],
        step: 0.05,
        fmt: (v) => `${nf(v, 2)} kg`,
      }),
      h('h3', null, 'Graphics'),
      choice(
        TOPSHEETS,
        () => G.style,
        (v) => ((G.style = v), re()),
      ),
      h(
        'div.cols',
        null,
        color(
          'Base',
          () => G.c1,
          (v) => ((G.c1 = v), re()),
        ),
        color(
          'Pattern',
          () => G.c2,
          (v) => ((G.c2 = v), re()),
        ),
        color(
          'Text',
          () => G.c3,
          (v) => ((G.c3 = v), re()),
        ),
        color(
          'Binding',
          () => G.bind,
          (v) => ((G.bind = v), re()),
        ),
      ),
    ];
  }

  // ---------------- grabs og stance
  #grabs() {
    const g = this.g,
      board = g.gear === 'board',
      C = g.cfg[g.gear],
      S = C.stance[g.gear],
      D = STANCE[g.gear],
      st = (k) => (v) => {
        S[k] = v;
        this.#rider();
      };
    this.hand ??= 'front';
    this.slot ??= 'neutral';
    const set = board ? C.grabs.board[this.hand] : C.grabs.ski,
      std = board ? GRABS.board[this.hand] : GRABS.ski,
      G = set[this.slot],
      upd = () => {
        this.#visGreb();
        this.store.save();
      },
      pose = (this.grabEditor = new GrabEditor(
        g,
        this.del ?? 0,
        () => {
          g.grebDirty = true;
          this.store.save();
        },
        (id) => (this.del = id),
      )),
      directions = board ? BOARD_SLOTS[this.hand] : GRAB_SLOTS,
      title = h('strong', null, G.navn),
      toggleList = h(
        'button.grab-picker',
        {
          'aria-expanded': 'false',
          onclick: () => {
            list.hidden = !list.hidden;
            toggleList.setAttribute('aria-expanded', String(!list.hidden));
          },
        },
        title,
        h('span', null, directions[this.slot]),
      ),
      list = h(
        'div.grab-options',
        { hidden: true },
        h(
          'div.list',
          null,
          Object.keys(GRAB_SLOTS)
            .filter((k) => set[k])
            .map((k) =>
              h(
                'button.pick',
                {
                  onclick: () => {
                    this.slot = k;
                    this.again();
                  },
                  'aria-pressed': String(this.slot === k),
                },
                h('span', null, set[k].navn),
                h('span', null, directions[k]),
              ),
            ),
        ),
        h(
          'p',
          null,
          g.input.last === 'touch'
            ? 'Hold a mitten in the air and aim with your left thumb.'
            : g.input.last === 'pad'
              ? `Hold ${g.input.navne.l2} or ${g.input.navne.r2} in the air and aim with the left stick.`
              : 'Hold Q or E in the air and aim with A, D, W and S.',
        ),
      );
    return [
      choice(
        { ski: 'Ski', board: 'Snowboard' },
        () => g.gear,
        (v) => (g.applyRider(v), (g.mode = 'wardrobe'), this.again()),
      ),
      board &&
        choice(
          { front: 'Front hand', back: 'Back hand' },
          () => this.hand,
          (v) => ((this.hand = v), this.again()),
        ),
      toggleList,
      list,
      h('h3', null, 'Body'),
      pose.root,
      h('h3', null, 'Grip point'),
      this.#grabSvg(G, board, upd),
      !board &&
        choice(
          { same: 'Same ski', cross: 'The other ski' },
          () => G.ski,
          (v) => {
            G.ski = v;
            upd();
            g.forberedGreb();
          },
        ),
      h(
        'div.pair',
        null,
        h('input', {
          type: 'text',
          value: G.navn,
          maxLength: 20,
          'aria-label': 'Grab name',
          oninput: (e) => {
            G.navn = title.textContent = e.target.value || 'Grab';
            this.store.save();
          },
        }),
        h(
          'button',
          {
            onclick: () => {
              set[this.slot] = structuredClone(std[this.slot]);
              g.forberedGreb();
              this.again();
            },
          },
          'Reset grab',
        ),
      ),
      h('h3', null, 'Stance'),
      slider(board ? 'Distance between feet' : 'Ski spacing', () => S.width, st('width'), {
        min: board ? 0.4 : 0.2,
        max: board ? 0.68 : 0.5,
        step: 0.01,
        std: D.width,
        fmt: (v) => `${nf(v * 100)} cm`,
      }),
      slider('Loose style', () => S.loes ?? 1, st('loes'), {
        min: 0,
        max: 1,
        step: 0.05,
        std: 1,
        fmt: (v) => `${nf(v * 100)} %`,
      }),
      slider('Knee bend', () => S.crouch, st('crouch'), {
        min: 0.05,
        max: 0.75,
        step: 0.05,
        std: D.crouch,
        fmt: (v) => `${nf(v * 100)} %`,
      }),
      slider('Arms out to the side', () => S.arms, st('arms'), {
        min: 0,
        max: 1,
        step: 0.05,
        std: D.arms,
        fmt: (v) => `${nf(v * 100)} %`,
      }),
      slider('Binding forward/back', () => S.setback, st('setback'), {
        min: -0.06,
        max: 0.06,
        step: 0.005,
        std: 0,
        fmt: (v) => `${nf(v * 100, 1)} cm`,
      }),
      board &&
        slider('Front angle', () => S.front, st('front'), {
          min: -6,
          max: 30,
          step: 1,
          std: D.front,
          fmt: (v) => `${nf(v)}°`,
        }),
      board &&
        slider('Back angle', () => S.back, st('back'), {
          min: -24,
          max: 15,
          step: 1,
          std: D.back,
          fmt: (v) => `${nf(v)}°`,
        }),
      board &&
        h(
          'div.row',
          null,
          toggle(
            'Goofy',
            () => !!S.goofy,
            (v) => st('goofy')(v),
          ),
        ),
    ];
  }
  /** Hvilken hånd, ski og kant hører til det greb, menuen viser. */
  #visGreb() {
    const g = this.g,
      board = g.gear === 'board',
      C = g.cfg[g.gear],
      set = board ? C.grabs.board[this.hand] : C.grabs.ski,
      G = set[this.slot],
      goofy = !!C.stance[g.gear].goofy,
      i = board ? ((this.hand === 'front') !== goofy ? 0 : 1) : 1,
      si = board ? 0 : G.ski === 'same' ? i : 1 - i,
      side = board ? G.side * (goofy ? -1 : 1) : G.side * (si ? 1 : -1);
    const spec = { i, G, si, side, slot: this.slot, hand: this.hand };
    g.visGreb(spec);
    this.grabEditor?.refresh(spec);
  }
  /** Skien ovenfra med et punkt, man trækker hen, hvor hånden skal gribe. */
  #grabSvg(G, board, upd) {
    const S = this.g.cfg[this.g.gear].shape,
      w = h('div.grab-point'),
      L = S.length,
      sx = 360 / L,
      sy = board ? 320 : 420;
    const draw = () => {
      const pt = grabZ(L, G.along),
        y = outline(S, pt) * G.side;
      w.innerHTML = `<svg class="shape" viewBox="-205 -75 410 150"><path d="${shapePath(S, sx, sy)}" fill="${hex(this.g.look.gear.c1)}" stroke="#12161c" stroke-width="1.5"/>
        ${board ? [-1, 1].map((s) => `<rect x="${(s * this.g.cfg.board.stance.board.width * 0.5 - (this.g.cfg.board.stance.board.setback ?? 0)) * sx - 9}" y="-26" width="18" height="52" rx="7" fill="#3a4552"/>`).join('') : '<rect x="-34" y="-12" width="68" height="24" rx="9" fill="#3a4552"/>'}
        <circle cx="${-pt * sx}" cy="${y * sy}" r="11" fill="#ff5a1f" stroke="#fff" stroke-width="2.5"/><text x="196" y="66" text-anchor="end" fill="#12161c" font-size="12" font-weight="600">nose</text><text x="-196" y="66" fill="#12161c" font-size="12" font-weight="600">tail</text></svg>`;
    };
    draw();
    const mv = (e) => {
      const r = w.getBoundingClientRect(),
        x = ((e.clientX - r.left) / r.width) * 410 - 205,
        y = ((e.clientY - r.top) / r.height) * 150 - 75;
      G.along = Math.max(-0.97, Math.min(0.97, x / sx / (0.5 * L)));
      G.side = y < 0 ? -1 : 1;
      draw();
      upd();
    };
    w.addEventListener('pointerdown', (e) => {
      w.setPointerCapture(e.pointerId);
      mv(e);
      w.onpointermove = mv;
    });
    w.addEventListener('lostpointercapture', () => {
      w.onpointermove = null;
      this.g.forberedGreb();
    });
    return w;
  }

  // ---------------- fysik
  #fysik() {
    const tw = this.g.tw,
      gr = {},
      D = defaults();
    for (const [k, t] of Object.entries(TWEAKS)) (gr[t.g] ??= []).push([k, t]);
    return [
      h('p', null, `Everything takes effect right away.${FINGRE ? '' : ' Double-click a slider to reset it.'}`),
      h(
        'div.row',
        null,
        Object.values(PHYS).map((p) =>
          h('button', { onclick: () => (Object.assign(tw, D, p.tw), this.store.save(), this.again()) }, p.navn),
        ),
      ),
      ...Object.entries(gr).flatMap(([n, l]) => [
        h('h3', null, n),
        ...l.map(([k, t]) =>
          slider(
            t.navn,
            () => tw[k],
            (v) => ((tw[k] = v), this.store.save()),
            { min: t.min, max: t.max, step: t.step, std: t.v, hjælp: t.hjælp },
          ),
        ),
      ]),
    ];
  }

  // ---------------- bane
  #bane() {
    const g = this.g,
      maps = this.store.data.maps ?? (this.store.data.maps = {}),
      load = (m) => {
        g.setMap(m);
        this.store.save();
        this.again();
      };
    return [
      h('p', null, `You are riding ${g.map.name}. A map is one small file. Send it to a friend, who can open it here.`),
      h(
        'div.row',
        null,
        !TELEFON && h('button.hot', { onclick: () => this.edit() }, 'Edit the map'),
        h(
          'button',
          { onclick: () => download(`${slug(g.map.name)}.skibane.json`, JSON.stringify(g.map, null, 1)) },
          'Save as file',
        ),
        h('button', { onclick: () => pickFile('.json', (t) => this.importMap(t)) }, 'Open file'),
      ),
      !FINGRE && h('p', null, 'You can also just drag a map file into the window.'),
      h('h3', null, 'Your maps'),
      h(
        'div.list',
        null,
        [PARK, LILLE, CLASSIC].map((m) =>
          h('div', null, m.name, h('span'), h('button', { onclick: () => load(structuredClone(m)) }, 'Ride')),
        ),
        Object.entries(maps).map(([k, m]) =>
          h(
            'div',
            null,
            m.name,
            h('button', { onclick: () => (delete maps[k], this.store.save(), this.again()) }, 'Delete'),
            h('button', { onclick: () => load(structuredClone(m)) }, 'Ride'),
          ),
        ),
      ),
    ];
  }
  importMap(t) {
    try {
      const m = checkMap(JSON.parse(t));
      this.store.data.maps ??= {};
      this.store.data.maps[slug(m.name)] = m;
      this.g.setMap(structuredClone(m));
      this.store.save();
      this.toast(`${m.name} is ready`);
      if (this.menu) this.again();
      return true;
    } catch (e) {
      this.toast(e instanceof SyntaxError ? 'Could not read the file' : e.message, 5000);
      return false;
    }
  }
  edit() {
    this.menu.style.display = 'none';
    this.editor = new Editor(this.g, this.el, {
      save: (m) => {
        this.store.data.maps ??= {};
        this.store.data.maps[slug(m.name)] = structuredClone(m);
        this.store.save();
      },
      done: () => {
        this.editor = null;
        if (this.menu) {
          this.menu.style.display = '';
          this.again();
        }
      },
      ride: (m, sp) => {
        this.editor = null;
        this.g.setMap(m);
        if (sp) this.g.respawn(sp);
        this.close();
      },
      toast: (t) => this.toast(t),
    });
  }

  /** Styringen med fingrene. */
  #fingre() {
    const i = this.g.input,
      r = (n, v) => [h('span', null, n), h('b', null, v)];
    return [
      h(
        'p',
        null,
        'There are no trick buttons. Your right thumb is your upper body: drag it to the side before the lip, and flick it the other way as you take off.',
      ),
      h(
        'div.keys.to',
        null,
        ...r('Lean and turn. In the air: pick and tweak your grab', 'Left thumb'),
        ...r('Upper body: wind up and throw', 'Right thumb: drag, then flick'),
        ...r('Grab with your left or right hand', 'Hold a mitten in the air'),
        ...r('Jump straight up', 'Hold POP, let go at the lip'),
        ...r('Butters and presses: weight on the noses or the tails', 'Left thumb up or down'),
        ...r('Pop off the nose or tail', 'Load it up, then lift your left thumb'),
        ...r('In the air: tuck for flips', 'Left thumb down, right thumb up'),
        ...r('In the air: stretch for spins', 'Left thumb up, right thumb down'),
        ...r('Brake', 'Hold BRAKE'),
        ...r('Try again after a crash', 'Tap the screen'),
      ),
      h(
        'p',
        null,
        'A PS4, PS5 or Xbox controller works too. Pair it in the Bluetooth settings on your phone and press any button.',
      ),
      h('h3', null, 'Feel'),
      !!navigator.vibrate &&
        slider(
          'Vibration',
          () => i.ryst,
          (v) => ((i.ryst = v), i.rumble(0.7, 0.5, 160), this.store.save()),
          { min: 0, max: 1, step: 0.1, fmt: (v) => (v ? `${nf(v * 100)} %` : 'Off') },
        ),
      h(
        'div.row',
        null,
        toggle(
          'Invert upper body up/down',
          () => i.invertY,
          (v) => ((i.invertY = v), this.store.save()),
        ),
      ),
      h(
        'div.row',
        null,
        h(
          'button',
          { onclick: () => ((this.store.data.coach = 0), (this.leanT = 0), this.close()) },
          'Show the coach again',
        ),
      ),
    ];
  }
  #styring() {
    if (this.g.input.last === 'touch') return this.#fingre();
    const i = this.g.input,
      p = i.pad(),
      N = i.navne,
      K = (...a) => a.map((x) => h('kbd', null, x)),
      r = (n, p, k) => [h('span', null, n), h('b', null, K(...p)), h('b', null, K(...k))];
    return [
      h(
        'div.padstat' + (p ? '.on' : ''),
        null,
        h('b', null, p ? `${PADS[i.type].navn} is ready` : 'No controller found'),
        h(
          'span',
          null,
          p
            ? 'Press any button and the game follows it.'
            : 'With a cable: plug the controller into your Mac and press ✕. Wireless: turn the controller off, hold Share and the PS button together until the light flashes, and pick it under System Settings > Bluetooth. Then press ✕.',
        ),
      ),
      h(
        'p',
        null,
        'There are no trick buttons. The right stick is your upper body: wind it up before the lip, and throw it the other way as you take off.',
      ),
      h(
        'div.keys',
        null,
        h('b', null, ''),
        h('b', null, PADS[i.type].navn),
        h('b', null, 'Keyboard'),
        ...r('Lean and turn. In the air: pick and tweak your grab', ['L stick'], ['A', 'D', 'W', 'S']),
        ...r(
          'Butters and presses: weight forward on the noses or back on the tails',
          ['L stick forward', 'L stick back'],
          ['W', 'S'],
        ),
        ...r(
          'Spin on the nose or tail in a butter',
          ['R stick: wind up and throw', 'L stick to the side'],
          ['Arrow keys', 'A', 'D'],
        ),
        ...r(
          'Pop off the nose or tail. Let go as you throw to spin off it',
          ['L stick: load it up, let it snap back'],
          ['Let go of W', 'S'],
        ),
        ...r('Upper body: wind up and throw', ['R stick'], ['Arrow keys']),
        ...r(
          'In the air: tuck for flips, stretch for spins',
          ['L stick down + R stick up', 'L stick up + R stick down'],
          ['S + ↑', 'W + ↓'],
        ),
        ...r('Left hand', [N.l2], ['Q']),
        ...r('Right hand', [N.r2], ['E']),
        ...r('Compress your legs. Release to pop', [N.l1, N.cross], ['Space']),
        ...r('Brake', [N.circle, N.r1], ['Shift']),
        ...r('Try again', [N.triangle], ['R']),
        ...r('Set marker. It remembers if you ride switch', [N.down], ['M']),
        ...r('Go to marker', [N.up], ['B']),
        ...r('Adjust the speed from the marker', [`Hold ${N.down}`, N.left, N.right], ['Hold M', '←', '→']),
        ...r('Map: pick where to drop in', [N.touch], ['Tab']),
        ...r('Previous and next start on the line', [N.left, N.right], ['1-9']),
        ...r('Change camera', [N.r3], ['C']),
        ...r('Switch skis and board', [N.l3], ['G']),
        ...r('Change look', ['Menu'], ['F']),
        ...r('Chat with everyone online', ['Keyboard'], ['Enter']),
        ...r('Replay', [N.create], ['T']),
        ...r('Menu', [N.options], ['Esc']),
      ),
      h('h3', null, 'Feel'),
      slider(
        'Controller rumble',
        () => i.ryst,
        (v) => ((i.ryst = v), i.rumble(0.7, 0.5, 160), this.store.save()),
        { min: 0, max: 1, step: 0.1, fmt: (v) => (v ? `${nf(v * 100)} %` : 'Off') },
      ),
      h(
        'div.row',
        null,
        toggle(
          'Invert upper body up/down',
          () => i.invertY,
          (v) => ((i.invertY = v), this.store.save()),
        ),
      ),
      h(
        'div.row',
        null,
        h(
          'button',
          { onclick: () => ((this.store.data.coach = 0), (this.leanT = 0), this.close()) },
          'Show the coach again',
        ),
      ),
    ];
  }
  /** Skriv din egen shader. Den slår igennem, mens man skriver, og en fejl vises med linjenummer. */
  #shader() {
    const g = this.g,
      ud = h('p.shud', { role: 'status' }),
      felt = h('textarea.kode', {
        spellcheck: false,
        rows: 14,
        'aria-label': 'Your shader',
        oninput: () => (clearTimeout(this.shT), (this.shT = setTimeout(() => koer(felt.value), 250))),
      });
    felt.value = g.egen || EGEN;
    const koer = (kode) => {
        const fejl = g.post.setEgen(kode);
        ud.textContent = fejl || 'The shader is running.';
        ud.classList.toggle('fejl', !!fejl);
        if (!fejl) {
          g.egen = kode;
          this.store.save();
        }
      },
      tag = (kode) => ((felt.value = kode), koer(kode));
    koer(felt.value);
    return [
      h('h3', null, 'Your own shader'),
      h(
        'p',
        null,
        'Edit the code and see it right away. If it does not work, the error is shown below, and the game keeps the last one that worked.',
      ),
      h('div.row', null, ...Object.values(EGNE).map((e) => h('button', { onclick: () => tag(e.kode) }, e.navn))),
      felt,
      ud,
      h(
        'div.row',
        null,
        h('button', { onclick: () => download('my-shader.glsl', felt.value, 'text/plain') }, 'Save as file'),
        h('button', { onclick: () => pickFile('.glsl,.frag,.txt', tag) }, 'Open file'),
      ),
      h(
        'p.lille',
        null,
        'You can use: c (the color), uv (position 0-1), t (time), speed (km/h), air (seconds in the air), image(uv), depth(uv) in meters and rider(uv).',
      ),
    ];
  }
  #lyd() {
    const g = this.g;
    return [
      h('h3', null, 'Sound'),
      slider(
        'Volume',
        () => this.store.data.vol ?? 0.8,
        (v) => ((this.store.data.vol = v), g.tell('volume', v), this.store.save()),
        { min: 0, max: 1, step: 0.05, fmt: (v) => `${nf(v * 100)} %` },
      ),
      h(
        'div.row',
        null,
        toggle(
          'Clothes flapping in the wind',
          () => !!this.store.data.blafrer,
          (v) => ((this.store.data.blafrer = v), g.tell('blafrer', v), this.store.save()),
        ),
      ),
      h('h3', null, 'Look'),
      choice(
        Object.fromEntries(Object.entries(LOOKS).map(([k, v]) => [k, v.navn])),
        () => g.post.look,
        (v) => {
          if (v === 'egen' && !g.egen) g.post.setEgen((g.egen = EGEN));
          g.post.look = v;
          this.store.save();
          this.again();
        },
      ),
      slider(
        'Strength',
        () => g.post.styrke,
        (v) => ((g.post.styrke = v), this.store.save()),
        { min: 0, max: 1, step: 0.05, fmt: (v) => `${nf(v * 100)} %` },
      ),
      slider(
        'Motion blur',
        () => g.post.sloer,
        (v) => ((g.post.sloer = v), this.store.save()),
        { min: 0, max: 2, step: 0.1, fmt: (v) => (v ? `${nf(v * 100)} %` : 'Off') },
      ),
      ...(g.post.look === 'egen' ? this.#shader() : []),
      h('h3', null, 'Image'),
      ...this.touch.valg(),
      choice(
        FINGRE
          ? { 700000: 'Low', 1200000: 'Normal', 2200000: 'High' }
          : { 2073600: '1080p', 3686400: '1440p', 8294400: '4K' },
        () => g.maxPixels,
        (v) => ((g.maxPixels = +v), g.resize(), this.store.save()),
        'Resolution',
      ),
      h(
        'div.row',
        null,
        toggle(
          `Lower the resolution when the ${FINGRE ? 'phone' : 'computer'} is struggling`,
          () => g.autoSkarp,
          (v) => ((g.autoSkarp = v), this.store.save()),
        ),
      ),
      choice(
        { høj: 'Full', lav: 'Light' },
        () => g.quality ?? 'høj',
        (v) => ((g.quality = v), this.store.save()),
        'Cloth simulation',
      ),
      h(
        'div.row',
        null,
        toggle(
          'Show frames per second',
          () => !!this.store.data.fps,
          (v) => ((this.store.data.fps = v), (this.fpsEl.hidden = !v), this.store.save()),
        ),
        toggle(
          'Show HUD',
          () => !this.store.data.nohud,
          (v) => ((this.store.data.nohud = !v), this.store.save()),
        ),
      ),
      h('h3', null, 'Other players'),
      h(
        'p',
        null,
        'Everyone who plays is on the same hill. Your game talks directly to theirs, so they could find your IP address. Turn it off to ride alone.',
      ),
      h(
        'div.row',
        null,
        toggle(
          'See other players',
          () => !this.store.data.alene,
          (v) => ((this.store.data.alene = !v), v ? g.andre.start() : g.andre.stop(), this.store.save()),
        ),
      ),
      ...this.chat.menu(),
      h('h3', null, 'Start over'),
      h(
        'div.row',
        null,
        h(
          'button',
          {
            onclick: () =>
              confirm('Reset clothes, body, skis, grabs and physics? Your maps stay.') &&
              (this.store.reset(), location.reload()),
          },
          'Reset everything except maps',
        ),
      ),
    ];
  }

  // ================================================================= controller i menuen
  pad(n) {
    if (!this.menu || this.editor) return false;
    const T = Object.keys(TABS),
      ix = T.indexOf(this.tab);
    if (n === 'circle' || n === 'options') this.close();
    else if (n === 'r1') this.show(T[(ix + 1) % T.length]);
    else if (n === 'l1') this.show(T[(ix + T.length - 1) % T.length]);
    else if (['up', 'down', 'left', 'right'].includes(n)) {
      const a = document.activeElement;
      if (a?.type === 'range' && (n === 'left' || n === 'right')) {
        if (a.trin) return (a.trin(n === 'right' ? 1 : -1), true); // skyderen har sit eget trin
        a.value = +a.value + (n === 'right' ? 1 : -1) * Math.max(+a.step, (a.max - a.min) / 20);
        a.dispatchEvent(new Event('input'));
        return true;
      }
      if (a?.trin && (n === 'left' || n === 'right')) {
        a.trin(n === 'right' ? 1 : -1); // et valg på én linje (tøjmenuen)
        return true;
      }
      const f = [...this.sec.querySelectorAll('button,input,select')].filter((e) => e.offsetParent),
        r = a?.getBoundingClientRect?.() ?? { left: 0, top: 0, width: 0, height: 0 },
        cx = r.left + r.width / 2,
        cy = r.top + r.height / 2;
      let best = null,
        bd = 1e9;
      for (const e of f) {
        if (e === a) continue;
        const q = e.getBoundingClientRect(),
          dx = q.left + q.width / 2 - cx,
          dy = q.top + q.height / 2 - cy,
          [m, s] = n === 'up' ? [-dy, dx] : n === 'down' ? [dy, dx] : n === 'left' ? [-dx, dy] : [dx, dy];
        if (m < 6) continue;
        let d;
        if (n === 'up' || n === 'down')
          d = m + Math.max(0, Math.abs(s) - q.width / 2) * 0.35; // til siden måles til feltets nærmeste kant, for en bred skyder ligger lige under hele rækken
        else {
          // Til siden: kun felter, der virkelig ligger ved siden af. Ellers hopper krydset op til en bred skyder i rækken over.
          const gab = n === 'left' ? r.left - q.right : q.left - r.right,
            lod = Math.max(0, q.top - r.bottom, r.top - q.bottom);
          if (gab < -4 || lod > 40) continue;
          d = Math.max(0, gab) + lod * 3 + Math.abs(dy) * 0.1;
        }
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      best?.focus();
      best?.scrollIntoView({ block: 'nearest' });
    } else if (n === 'cross') document.activeElement?.click?.();
    return true;
  }
}
/** På bræt peger pinden mod den kant, hånden griber i. */
const BOARD_SLOTS = {
  front: {
    neutral: 'Stick centered',
    up: 'Stick forward',
    down: 'Stick back',
    cross: 'Toward the toe side',
    crossUp: 'Toe side + forward',
    crossDown: 'Toe side + back',
    away: 'Toward the heel side',
  },
  back: {
    neutral: 'Stick centered',
    up: 'Stick forward',
    down: 'Stick back',
    cross: 'Toward the heel side',
    crossUp: 'Heel side + forward',
    crossDown: 'Heel side + back',
    away: 'Toward the toe side',
  },
};
const TABS = {
  kør: 'Ride',
  tøj: 'Clothes',
  krop: 'Body',
  ski: 'Skis & board',
  grabs: 'Grabs & stance',
  fysik: 'Physics',
  bane: 'Map',
  styring: 'Controls',
  lyd: 'Sound & graphics',
};

export function shapePath(S, sx, sy) {
  const p = [],
    n = 60;
  for (let i = 0; i <= n; i++) {
    const z = (i / n - 0.5) * S.length * 0.9995;
    p.push([-z * sx, outline(S, z) * sy]);
  }
  return `M${p.map(([x, y]) => `${x.toFixed(1)} ${(-y).toFixed(1)}`).join('L')}L${p
    .reverse()
    .map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`)
    .join('L')}Z`;
}
const shapeSvg = (S, board, G) =>
  `<svg class="shape" viewBox="-205 -62 410 124"><path d="${shapePath(S, 360 / Math.max(S.length, board ? 1.75 : 2.05), board ? 290 : 430)}" fill="${hex(G.c1)}" stroke="${hex(G.c2)}" stroke-width="3"/></svg>`;
