import { VIEWS } from '../render/camera.js';
import { download, h, nf, pickFile } from './dom.js';

/** Linjen i bunden, når man ser replay: tid, klip, kamerapunkter og video. */
export class ReplayUI {
  constructor(game, rp, el, ui) {
    this.g = game;
    this.rp = rp;
    this.el = el;
    this.ui = ui;
    this.keys = new Set();
    addEventListener('keydown', (e) => {
      // det tryk på T, der åbnede replay, må ikke lukke det igen
      if (this.root && e.timeStamp > this.aabnet && !e.target.closest?.('input,select')) {
        this.keys.add(e.code);
        this.#key(e);
      }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    game.canvas.addEventListener('pointermove', (e) => {
      if (this.root && e.buttons && rp.mode === 'free')
        rp.fly(0, { x: 0, y: 0, z: 0 }, e.movementX * 0.0035, e.movementY * 0.0035);
    });
    game.canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.root && rp.mode === 'free') rp.free.fov = Math.max(12, Math.min(95, rp.free.fov + e.deltaY * 0.04));
      },
      { passive: true },
    );
  }
  open() {
    if (this.root) return;
    if (!this.rp.enter()) {
      this.ui.toast('Ride a bit first, then there is something to watch');
      return;
    }
    document.exitPointerLock?.();
    this.aabnet = performance.now();
    this.g.input.enabled = false;
    this.ui.hud.classList.add('off');
    const R = this.rp,
      b = (t, f, o = {}) => h('button', { onclick: f, ...o }, t);
    this.bar = h(
      'div.bar',
      null,
      h('div.tr'),
      (this.rg = h('div.rg')),
      (this.kw = h('div')),
      (this.i1 = h('div.io', { title: 'Trim start' })),
      (this.i2 = h('div.io', { title: 'Trim end' })),
      (this.hd = h('div.hd')),
    );
    this.time = h('span.t');
    this.play = b('Pause', () => this.toggle(), { style: 'min-width:74px' });
    this.modes = h('div.g');
    this.views = h(
      'select',
      {
        'aria-label': 'Camera',
        style: 'width:auto',
        onchange: (e) => ((this.g.cam.view = e.target.value), this.g.cam.reset(), this.sync()),
      },
      Object.entries(VIEWS).map(([k, n]) => h('option', { value: k, selected: this.g.cam.view === k }, n)),
    );
    this.fov = h('input', {
      type: 'range',
      min: 12,
      max: 95,
      step: 1,
      'aria-label': 'Zoom',
      oninput: (e) => (
        (R.free.fov = +e.target.value),
        this.sel && ((this.sel.fov = +e.target.value), (R.dirty = true))
      ),
    });
    // hvor meget fiskeøje der er på: filmerens eget kamera eller det frie
    this.fisk = h('input', {
      type: 'range',
      min: 0,
      max: 1,
      step: 0.01,
      'aria-label': 'Fisheye',
      oninput: (e) => {
        const v = +e.target.value;
        if (R.mode === 'follow') R.fiske = v;
        else {
          R.glas = v;
          if (this.sel) this.sel.glas = v;
        }
        R.dirty = true;
      },
    });
    // Urban film: klip den om, og slå musik og by til og fra
    this.filmdel = h(
      'div.g',
      null,
      b('New cut', () => this.klipOm(), { className: 'hot' }),
      (this.musikB = b('Music', () => ((R.film.lyd = !R.film.lyd), R.film.spil(), this.sync()))),
      (this.sangB = b('Your song', () =>
        R.film.sang ? this.sang(null) : pickFile('audio/*', (f, n) => this.sang(f, n), true),
      )),
      (this.byB = b('City at night', () => {
        R.film.by = !R.film.by;
        R.film.aabn();
        this.#begynd();
      })),
    );
    this.trk = b('Look at the rider', () => ((R.track = !R.track), this.sync()));
    this.root = h(
      'div.rp',
      null,
      this.bar,
      h(
        'div.ctl',
        null,
        this.play,
        this.time,
        (this.farter = h(
          'div.g',
          null,
          [0.1, 0.25, 0.5, 1].map((s) =>
            b(`${nf(s, s < 1 ? (s === 0.25 ? 2 : 1) : 0)}×`, () => ((R.speed = s), this.sync()), { 'data-s': s }),
          ),
        )),
        this.modes,
        this.views,
        this.filmdel,
        this.trk,
        h('label', null, 'Zoom', this.fov),
        h('label', null, 'Fisheye', this.fisk),
        (this.kpB = b('+ Camera point', () => this.key(), { className: 'hot uden-tast', title: 'K' })),
        h('span.f'),
        b('Save', () => download('replay.skireplay.json', R.toFile()), { className: 'uden-tast' }),
        b('Open', () => pickFile('.json', (t) => this.load(t)), { className: 'uden-tast' }),
        b('Make video', () => this.video()),
        b('Close', () => this.close()),
      ),
    );
    this.fly = h(
      'div.fly',
      { hidden: true },
      'Drag to look around · WASD to fly · Q and E for down and up · Shift is fast · K sets a camera point',
    );
    this.el.append(this.root, this.fly);
    this.#drag();
    this.sync();
  }
  load(t) {
    try {
      this.rp.fromFile(JSON.parse(t));
      this.sync();
    } catch (e) {
      this.ui.toast(e instanceof SyntaxError ? 'Could not read the file' : e.message, 5000);
    }
  }
  close() {
    this.root?.remove();
    this.fly?.remove();
    this.root = null;
    this.rp.free.set = false;
    this.rp.leave();
    this.g.input.enabled = true;
    this.ui.hud.classList.remove('off');
  }
  toggle() {
    this.rp.playing = !this.rp.playing;
    this.sync();
  }
  mode(m) {
    const R = this.rp;
    if (m === 'film' && R.mode !== 'film') {
      // byen og lyset tager et øjeblik, så beskeden skal nå at blive tegnet først
      this.ui.toast('Cutting your film …', 20000);
      return new Promise((f) =>
        setTimeout(() => {
          try {
            if (this.root) R.saetMode('film');
            f(this.#begynd());
          } catch (e) {
            console.error(e);
            R.saetMode('follow');
            this.sync();
            this.ui.toast('Could not cut this film', 5000);
            f();
          }
        }, 60),
      );
    }
    R.saetMode(m);
    this.sync();
  }
  /**
   * Filmen begynder forfra, når musikken er klar. Ellers er de første sekunder uden lyd, og beatet kommer ind midt i et klip.
   * Efter 8 sekunder begynder den alligevel, og så kommer musikken til undervejs. bliv = så længe står beskeden, når filmen er i gang.
   */
  async #begynd(besked = 'Cutting your film …', bliv = 1) {
    const R = this.rp,
      F = R.film,
      klar = F.musikKlar;
    if (this.root && R.mode === 'film') {
      R.playing = false;
      F.til(0);
      this.sync();
      this.ui.toast(besked, 20000);
      if (F.lyd) await Promise.race([klar.catch(() => {}), new Promise((ok) => setTimeout(ok, 8000))]);
      if (F.musikKlar !== klar) return; // klippet om imens, og så er det den nye, der begynder
    }
    this.ui.toast(besked, bliv);
    if (!this.root || R.mode !== 'film') return;
    F.til(0);
    R.playing = true;
    this.sync();
  }
  /** Spillerens egen sang under filmen. Klippene følger dens slag. Uden fil er det spillets eget beat igen. */
  async sang(bytes, navn = '') {
    const F = this.rp.film;
    if (bytes) {
      this.ui.toast('Finding the beat …', 20000);
      await new Promise((f) => setTimeout(f, 60));
    }
    try {
      const s = await F.vaelgSang(bytes, navn.replace(/\.[^.]+$/, ''));
      await this.#begynd(
        s ? `${nf(s.bpm)} beats per minute. The cuts follow your song` : 'Back to the beat made by the game',
        2600,
      );
    } catch (e) {
      this.ui.toast(/beat/.test(e.message) ? e.message : 'Could not read that sound file', 5000);
      this.sync();
    }
  }
  /** Den samme tur klippet på en ny måde. */
  klipOm() {
    const F = this.rp.film;
    F.snit++;
    F.lav();
    return this.#begynd();
  }
  key() {
    const R = this.rp;
    if (R.mode === 'follow') this.mode('free');
    this.sel = R.addKey();
    this.ui.toast(
      `Camera point ${R.keys.length}. ${R.keys.length < 2 ? 'Skip ahead, move the camera and set another' : 'Choose Camera points to watch the ride'}`,
    );
    this.sync();
  }
  #key(e) {
    const R = this.rp;
    if (e.code === 'Space') {
      e.preventDefault();
      if (document.activeElement?.tagName === 'BUTTON') document.activeElement.blur();
      this.toggle();
    } else if (e.code === 'KeyK') R.mode === 'film' ? this.klipOm() : this.key();
    else if (e.code === 'Escape' || e.code === 'KeyT') {
      e.stopImmediatePropagation();
      this.close();
    } else if ((e.code === 'Delete' || e.code === 'Backspace') && this.sel) {
      R.removeKey(this.sel);
      this.sel = null;
      this.sync();
    } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      R.playing = false;
      const d = (e.code === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 0.25 : 1 / 60);
      R.mode === 'film' ? R.film.til(R.film.tid + d) : R.seek(R.time + d);
      this.sync();
    }
  }
  pad(n) {
    if (!this.root) return false;
    if (n === 'cross') this.toggle();
    else if (n === 'circle' || n === 'create' || n === 'options') this.close();
    else if (n === 'square') this.rp.mode === 'film' ? this.klipOm() : this.key();
    else if (n === 'triangle') this.mode({ follow: 'film', film: 'free', free: 'keys', keys: 'follow' }[this.rp.mode]);
    return true;
  }
  x(t) {
    const R = this.rp;
    return ((t - R.t0) / Math.max(0.01, R.t1 - R.t0)) * 100;
  }
  #drag() {
    const R = this.rp,
      at = (e) => {
        const r = this.bar.getBoundingClientRect();
        return R.t0 + Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (R.t1 - R.t0);
      };
    let what = null;
    this.bar.addEventListener('pointerdown', (e) => {
      this.bar.setPointerCapture(e.pointerId);
      if (R.mode === 'film') {
        what = 'film';
        this.was = R.playing;
        R.playing = false;
        return R.film.til(((at(e) - R.t0) / (R.t1 - R.t0)) * R.film.len);
      }
      const t = at(e),
        near = (q) => Math.abs(q - t) / (R.t1 - R.t0) < 0.009;
      const k = R.keys.find((q) => near(q.t));
      if (k && e.target.classList.contains('ky')) {
        what = k;
        this.sel = k;
        this.fov.value = k.fov;
      } else if (e.target === this.i1) what = 'in';
      else if (e.target === this.i2) what = 'out';
      else {
        what = 'seek';
        this.was = R.playing;
        R.playing = false;
        R.seek(t, true);
      }
      this.sync();
    });
    this.bar.addEventListener('pointermove', (e) => {
      if (!what) return;
      const t = at(e);
      if (what === 'film') return R.film.til(((t - R.t0) / (R.t1 - R.t0)) * R.film.len);
      if (what === 'seek') R.seek(t, true);
      else if (what === 'in') R.in = Math.min(t, R.out - 0.3);
      else if (what === 'out') R.out = Math.max(t, R.in + 0.3);
      else {
        what.t = t;
        R.keys.sort((a, b) => a.t - b.t);
      }
      this.sync();
    });
    this.bar.addEventListener('pointerup', () => {
      if (what === 'film') R.playing = this.was;
      else if (what === 'seek') {
        R.seek(R.time);
        R.playing = this.was;
      } else if (what && what !== 'in' && what !== 'out') R.seek(what.t);
      what = null;
      this.sync();
    });
  }
  sync() {
    if (!this.root) return;
    const R = this.rp;
    this.play.textContent = R.playing ? 'Pause' : 'Play';
    this.modes.replaceChildren(
      ...[
        ['follow', 'Follow'],
        ['film', 'Urban film'],
        ['free', 'Free'],
        ...(R.mode === 'film' && !R.keys.length ? [] : [['keys', 'Camera points']]),
      ].map(([k, n]) =>
        h(
          'button',
          {
            className: (R.mode === k ? 'sel' : '') + (k === 'free' || k === 'keys' ? ' uden-tast' : ''),
            disabled: k === 'keys' && !R.keys.length,
            onclick: () => this.mode(k),
          },
          n,
        ),
      ),
    );
    const film = R.mode === 'film',
      fri = R.mode === 'free' || R.mode === 'keys';
    this.views.hidden = R.mode !== 'follow';
    this.trk.hidden = this.fov.parentElement.hidden = !fri;
    this.trk.className = R.track ? 'sel' : '';
    this.fisk.parentElement.hidden = film || (!fri && this.g.cam.view !== 'film');
    this.fisk.value = fri ? (this.sel?.glas ?? R.glas) : R.fiske;
    this.fly.hidden = R.mode !== 'free';
    this.filmdel.hidden = !film;
    this.farter.hidden = this.kpB.hidden = this.i1.hidden = this.i2.hidden = film;
    this.musikB.className = R.film.lyd ? 'sel' : '';
    this.byB.className = R.film.by ? 'sel' : '';
    this.sangB.className = R.film.sang ? 'sel' : '';
    this.sangB.textContent = R.film.sang ? 'Remove song' : 'Your song';
    this.sangB.title = R.film.sang?.navn ?? '';
    if (this.sel) this.fov.value = this.sel.fov;
    else this.fov.value = R.free.fov;
    for (const b of this.root.querySelectorAll('[data-s]')) b.className = +b.dataset.s === R.speed ? 'sel' : '';
    if (film) {
      // filmens klip på linjen
      const { klip, len } = R.film;
      this.kw.replaceChildren(...klip.slice(1).map((k) => h('div.kl', { style: `left:${(k.f0 / len) * 100}%` })));
      this.rg.style.left = '0%';
      this.rg.style.width = '100%';
      return;
    }
    this.kw.replaceChildren(
      ...R.keys.map((k) => h('div.ky' + (k === this.sel ? '.sel' : ''), { style: `left:${this.x(k.t)}%` })),
    );
    this.i1.style.left = `calc(${this.x(R.in)}% - 9px)`;
    this.i2.style.left = `${this.x(R.out)}%`;
    this.rg.style.left = `${this.x(R.in)}%`;
    this.rg.style.width = `${this.x(R.out) - this.x(R.in)}%`;
  }
  /** Hvert billede: flyv med kameraet og flyt markøren. */
  tick(dt) {
    if (!this.root) return;
    const R = this.rp,
      K = this.keys,
      d = (c) => (K.has(c) ? 1 : 0);
    const F = R.mode === 'film' ? R.film : null;
    this.hd.style.left = `${F ? (F.tid / F.len) * 100 : this.x(R.time)}%`;
    this.time.textContent = F
      ? `${nf(F.tid, 1)} / ${nf(F.len, 1)} s`
      : `${nf(R.time - R.in, 2)} / ${nf(R.out - R.in, 1)} s`;
    if (R.mode === 'free') {
      const p = this.g.input.pad();
      let x = d('KeyD') - d('KeyA'),
        z = d('KeyW') - d('KeyS'),
        y = d('KeyE') - d('KeyQ'),
        dx = 0,
        dy = 0;
      if (p) {
        const a = (i) => (Math.abs(p.axes[i]) > 0.12 ? p.axes[i] : 0);
        x += a(0);
        z -= a(1);
        dx = a(2) * dt * 1.8;
        dy = a(3) * dt * 1.4;
        y += (p.buttons[7]?.value ?? 0) - (p.buttons[6]?.value ?? 0);
      }
      if (x || y || z || dx || dy) R.fly(dt, { x, y, z }, dx, dy, K.has('ShiftLeft') ? 22 : 6.5);
    }
  }
  async video() {
    const R = this.rp;
    let stop = false,
      size = '1920x1080';
    const p = h('i'),
      film = R.mode === 'film',
      st = h(
        'span',
        null,
        `${nf(R.laengde, 1)} seconds at 60 frames per second, with ${film && R.film.lyd ? 'music and sound' : 'sound'}`,
      ),
      go = h('button.hot', { onclick: () => run() }, 'Make video'),
      sz = h(
        'select',
        { onchange: (e) => (size = e.target.value) },
        [
          ['1920x1080', '1080p'],
          ['2560x1440', '1440p'],
          ['3840x2160', '4K'],
          ['1080x1920', 'Vertical for phones'],
          ...(film ? [['1440x1080', '4:3 like an old tape']] : []),
        ].map(([v, n]) => h('option', { value: v }, n)),
      ),
      box = h(
        'div.box',
        null,
        h(
          'div',
          null,
          h('h2', null, 'Make video'),
          st,
          sz,
          h('div.prog', null, p),
          h('div.row', null, go, h('button', { onclick: () => ((stop = true), R.busy || box.remove()) }, 'Close')),
        ),
      );
    this.el.append(box);
    const run = async () => {
      go.disabled = sz.disabled = true;
      const [w, hh] = size.split('x').map(Number);
      try {
        const v = await R.video({
          w,
          h: hh,
          stop: () => stop,
          onProgress: (k) => ((p.style.width = `${k * 100}%`), (st.textContent = `${nf(k * 100)} % done`)),
        });
        if (v) {
          this.lastVideo = v;
          download(
            `crab-park-${film ? 'film-' : ''}${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${v.ext}`,
            v.blob,
          );
          this.ui.toast(`The video is in Downloads (${nf(v.blob.size / 1e6, 1)} MB)`, 6000);
        }
        box.remove();
      } catch (e) {
        st.textContent = e.message;
        go.disabled = sz.disabled = false;
      }
      this.sync();
    };
    this.runVideo = run;
  }
}
