import { KICKERS, RAIL_SHAPES, Terrain } from '../core/terrain.js';
import { choice, download, h, nf, slider, slug, toggle } from './dom.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  num = (v, a, b, d) => (Number.isFinite(+v) ? clamp(+v, a, b) : d);

/** Læser en bane fra en fil. Alt tjekkes og klippes til, så en fremmed fil aldrig kan vælte spillet. */
export function checkMap(o) {
  if (!o || o.format !== 'skispil-bane' || !Array.isArray(o.objects) || !Array.isArray(o.profile))
    throw new Error('The file is not a Crab Park map.');
  const txt = (s, d) => (typeof s === 'string' && s.trim() ? s.trim().slice(0, 40) : d),
    profile = o.profile
      .filter((p) => Array.isArray(p))
      .slice(0, 80)
      .map((p) => [num(p[0], -120, 2000, 0), num(p[1], -20, 42, 10)]) // under 0 = op ad bakke, så man bliver bremset for enden
      .sort((a, b) => a[0] - b[0]);
  if (profile.length < 2) throw new Error('The map has no slope.');
  const objects = o.objects.slice(0, 400).flatMap((q) => {
    const b = { x: num(q.x, -160, 160, 0), s: num(q.s, 0, 2000, 50), yaw: num(q.yaw, -45, 45, 0) };
    if (FORMER[q.type]) {
      // skulpteret sne: kun de mål, formen kender, og kun inden for grænserne
      const p = { type: q.type, x: b.x, s: b.s, ...(b.yaw ? { yaw: b.yaw } : {}) };
      for (const [k, [a, c]] of Object.entries(FORMER[q.type])) if (q[k] !== undefined) p[k] = num(q[k], a, c, a);
      for (const k of ['navn', 'gr']) if (q[k] !== undefined) p[k] = txt(String(q[k]), q.type);
      if (q.huck === false) p.huck = false;
      if (q.klods === true) p.klods = true;
      if (q.midt === true) p.midt = true;
      return [p];
    }
    if (q.type === 'kicker') {
      const p = {};
      for (const [k, [a, c]] of Object.entries(KP))
        if (q.params?.[k] !== undefined) p[k] = num(q.params[k], a, c, KICKERS[q.size]?.[k] ?? a);
      return [
        { type: 'kicker', size: KICKERS[q.size] ? q.size : 'M', ...b, ...(Object.keys(p).length ? { params: p } : {}) },
      ];
    }
    if (q.type === 'rail')
      return [
        {
          type: 'rail',
          shape: RAIL_SHAPES[q.shape] ? q.shape : 'flat',
          profile: q.profile === 'box' ? 'box' : 'tube',
          w: num(q.w, 0.06, 1.6, 0.12),
          len: num(q.len, 2, 60, 8),
          ...(q.v ? { v: num(q.v, 5, 25, 12) } : {}),
          h: num(q.h, 0.15, 2.5, 0.5),
          h2: num(q.h2 ?? q.h, 0.15, 2.5, 0.5),
          arc: num(q.arc ?? 0.8, 0.1, 3, 0.8),
          bend: num(q.bend ?? (q.shape === 's' ? 10 : 35), -120, 120, 35),
          ramp: q.ramp !== false,
          ...(q.trappe && { trappe: num(q.trappe, 0, 20, 4.6) }),
          ...b,
        },
      ];
    return [];
  });
  const steder = (L, n) =>
      (Array.isArray(L) ? L : []).slice(0, n).map((s, i) => ({
        navn: txt(s.navn, `Start ${i + 1}`),
        x: num(s.x, -150, 150, 0),
        s: num(s.s, 0, 2000, 5),
        ...(s.v ? { v: num(s.v, 0, 30, 0) } : {}),
        ...(s.yaw ? { yaw: num(s.yaw, -180, 180, 0) } : {}),
        ...(Number.isInteger(s.linje) && s.linje >= 0 && s.linje < 9 ? { linje: s.linje } : {}),
        ...(s.tekst ? { tekst: String(s.tekst).slice(0, 90) } : {}),
      })),
    spawns = steder(o.spawns, 80),
    mere = {},
    linjer = laesLinjer(o.linjer, txt);
  if (linjer) {
    mere.linjer = linjer;
    if (Array.isArray(o.zoner))
      mere.zoner = o.zoner.slice(0, 4).map((z, i) => ({
        navn: txt(z?.navn, `Area ${i + 1}`),
        niveau: txt(z?.niveau, ''),
        farve: /^#[0-9a-f]{6}$/i.test(z?.farve) ? z.farve : '#7a3df0',
        s0: num(z?.s0, 0, 2000, 0),
        s1: num(z?.s1, 0, 2000, 100),
      }));
    if (Array.isArray(o.boelger)) mere.boelger = [num(o.boelger[0], 0, 2000, 40), num(o.boelger[1], 0, 2000, 900)];
  }
  for (const [k, a, c] of [
    ['len', 100, linjer ? 2000 : 960],
    ['glat', 0, 200],
    ['side', 0, 1.5],
    ['skov', 0, 1],
    ['sideTop', -0.6, 1.5],
    ['samles', 0, 2000],
    ['liftX', -160, 160],
  ])
    if (o[k] !== undefined) mere[k] = num(o[k], a, c, a);
  return {
    format: 'skispil-bane',
    version: linjer ? 3 : 2,
    name: txt(o.name, 'Untitled map'),
    seed: Math.round(num(o.seed, 0, 1e6, 11)),
    ...mere,
    pisteHalf: num(o.pisteHalf, 15, linjer ? 110 : 90, 44),
    powder: num(o.powder, 0, 0.8, 0.42),
    profile,
    spawns: spawns.length ? spawns : [{ navn: 'Top', x: 0, s: 5 }],
    objects,
  };
}
/** Linjerne i en stor park (linjer.js): hver sin midte, bredde og bølger. */
function laesLinjer(L, txt) {
  if (!Array.isArray(L) || !L.length) return null;
  const punkter = (P, a, b, d) => {
    const ud = (Array.isArray(P) ? P : [])
      .filter((p) => Array.isArray(p))
      .slice(0, 400)
      .map((p) => [num(p[0], -120, 2000, 0), num(p[1], a, b, d)])
      .sort((q, r) => q[0] - r[0]);
    return ud.length ? ud : [[0, d]];
  };
  return L.slice(0, 9)
    .filter((l) => l && typeof l === 'object')
    .map((l, i) => {
      const profil = punkter(l.profil, -20, 42, 10);
      if (profil.length < 2) throw new Error('A line on the map has no slope.');
      return {
        navn: txt(l.navn, `Line ${i + 1}`),
        farve: /^#[0-9a-f]{6}$/i.test(l.farve) ? l.farve : '#ff4d14',
        niveau: txt(l.niveau, ''),
        glid: num(l.glid, 0.3, 4, 1),
        midte: punkter(l.midte, -150, 150, 0),
        bred: punkter(l.bred, 5, 60, 14),
        ...(l.pipe &&
          typeof l.pipe === 'object' && {
            pipe: {
              s0: num(l.pipe.s0, 0, 2000, 0),
              s1: num(l.pipe.s1, 0, 2000, 100),
              h: num(l.pipe.h, 1, 7, 4),
              bund: num(l.pipe.bund, 1, 12, 3),
              r: num(l.pipe.r, 2, 12, 5.4),
              ud: num(l.pipe.ud ?? 9, 4, 60, 9),
            },
          }),
        profil,
      };
    })
    .sort((a, b) => a.midte[0][1] - b.midte[0][1]);
}
/** Skulpteret sne: hvilke mål har hver form, og hvor må de ligge? */
const BORD = {
    op: [0, 90],
    top: [2, 60],
    h: [0.5, 25],
    w: [4, 110],
    w2: [4, 110],
    deck: [0, 20],
    land: [15, 42],
    landLen: [8, 110],
    knaek: [1, 10],
    bue: [-60, 60],
    vaeg: [0.4, 6],
    vaegV: [0.4, 6],
    vaegH: [0.4, 6],
    kant: [0.1, 4],
    blod: [0.2, 5],
    slut: [0.3, 6],
    va: [-60, 60],
    vb: [-60, 60],
    va2: [-60, 60],
    vb2: [-60, 60],
    op0: [0, 80],
  },
  FORMER = {
    bord: BORD,
    laebe: {
      w: [3, 30],
      vinkel: [8, 50],
      over: [0, 8],
      lige: [0.5, 6],
      vaeg: [0.6, 8],
      vaegV: [0.6, 8],
      vaegH: [0.6, 8],
      kant: [0.05, 2],
      ud: [0, 8],
      efter: [0, 15],
    },
    kuppel: { r: [1.5, 15], h: [0.5, 20], blod: [0.2, 4], oeje: [0.3, 4] },
    tryk: { w: [1, 40], l: [1, 40], farve: [0, 1] }, // farve på sneen
    knaek: { w: [4, 180], landLen: [8, 110] },
    mast: {},
  };
/** Hopmål, man kan ændre: [min, max, navn, enhed] */
const KP = {
  angle: [8, 45, 'Lip angle', '°'],
  radius: [8, 60, 'Transition radius', ' m'],
  gap: [2, 45, 'Table length', ' m'],
  drop: [0, 4, 'Drop from lip to table', ' m'],
  land: [15, 42, 'Landing angle', '°'],
  landLen: [8, 80, 'Landing length', ' m'],
  width: [2.5, 16, 'Width', ' m'],
};

/** Banen set oppefra. Træk i hop og rails, og se den rigtige højde og hældning med det samme. */
export class Editor {
  constructor(game, el, cb) {
    this.g = game;
    this.cb = cb;
    this.m = structuredClone(game.map);
    this.T = new Terrain(this.m);
    this.sel = null;
    this.cam = { x: 0, s: 60, k: 7 };
    this.cv = h('canvas');
    this.pf = h('canvas.prof');
    this.side = h('aside');
    this.root = h(
      'div.ed',
      { role: 'dialog', 'aria-label': 'Map editor' },
      h('div.wrap', null, this.cv, this.pf),
      this.side,
    );
    el.append(this.root);
    this.#bind();
    this.relief();
    this.panel();
    this.ro = new ResizeObserver(() => this.draw());
    this.ro.observe(this.root);
    this.draw();
    this.key = (e) => {
      if (e.target.closest?.('input')) return;
      if ((e.code === 'Delete' || e.code === 'Backspace') && this.sel) this.del();
      if (e.code === 'Escape') {
        e.stopImmediatePropagation();
        this.close();
      }
    };
    addEventListener('keydown', this.key, true);
  }
  close() {
    removeEventListener('keydown', this.key, true);
    this.ro.disconnect();
    this.root.remove();
    this.cb.done();
  }
  rebuild() {
    this.T.load(this.m);
    clearTimeout(this.rt);
    this.rt = setTimeout(() => {
      this.relief();
      this.draw();
    }, 90);
    this.draw();
  }
  /** Skyggekort af bakken, 1 m pr. punkt og 2 m i en park med flere linjer, for den er ti gange så stor. */
  relief() {
    const M = (this.maal = this.m.linjer
        ? { b: 2 * Math.ceil(Math.max(100, this.m.pisteHalf + 28)), l: this.lang + 20, q: 2 }
        : { b: 200, l: 560, q: 1 }),
      W = M.b / M.q,
      H = Math.ceil(M.l / M.q),
      c = (this.map ??= document.createElement('canvas'));
    c.width = W;
    c.height = H;
    const g = c.getContext('2d'),
      I = g.createImageData(W, H),
      T = this.T;
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const x = (i - W / 2) * M.q,
          s = j * M.q - 10,
          e = T.height(x, -s),
          a = (T.height(x + M.q, -s) - e) / M.q,
          b = (T.height(x, -(s + M.q)) - e) / M.q,
          st = Math.atan(Math.hypot(a, b)) * 57.3,
          l = clamp(0.88 - a * 0.55 + (b + 0.3) * 0.35, 0.35, 1.08),
          p = (this.m.linjer ? T.powder(x, -s) > 0.05 : Math.abs(x) > this.m.pisteHalf) ? 0.93 : 1,
          k = (j * W + i) * 4,
          hot = clamp((st - 27) / 14, 0, 1);
        I.data[k] = 236 * l * p + hot * 26;
        I.data[k + 1] = 241 * l * p - hot * 40;
        I.data[k + 2] = 250 * l * (p === 1 ? 1 : 0.99) - hot * 70;
        I.data[k + 3] = 255;
      }
    g.putImageData(I, 0, 0);
  }
  px(x, s) {
    const c = this.cam;
    return [this.W / 2 + (x - c.x) * c.k, 60 + (s - c.s) * c.k + (this.H - 210) * 0.3];
  }
  un(px, py) {
    const c = this.cam;
    return [(px - this.W / 2) / c.k + c.x, (py - 60 - (this.H - 210) * 0.3) / c.k + c.s];
  }
  draw() {
    const cv = this.cv,
      d = devicePixelRatio,
      r = cv.parentElement.getBoundingClientRect();
    this.W = r.width;
    this.H = r.height;
    cv.width = r.width * d;
    cv.height = r.height * d;
    const g = cv.getContext('2d');
    g.scale(d, d);
    g.imageSmoothingEnabled = true;
    g.fillStyle = '#cfdbe8';
    g.fillRect(0, 0, this.W, this.H);
    const { b: br, l: la } = this.maal ?? { b: 200, l: 560 },
      [a, b] = this.px(-br / 2, -10),
      k = this.cam.k;
    g.drawImage(this.map, a, b, br * k, la * k);
    // meterlinjer
    g.font = '600 12px "Archivo Variable",sans-serif';
    for (let s = 0; s <= this.lang; s += 20) {
      const [x, y] = this.px(-this.m.pisteHalf, s);
      g.strokeStyle = 'rgba(18,22,28,.10)';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(this.px(this.m.pisteHalf, s)[0], y);
      g.stroke();
      if (s % 40 === 0) {
        g.fillStyle = '#4a5563';
        g.fillText(`${s} m`, x - 44, y + 4);
      }
    }
    for (const o of this.m.objects) this.#obj(g, o, o === this.sel);
    for (const s of this.m.spawns) {
      const [x, y] = this.px(s.x, s.s);
      g.fillStyle = s === this.sel ? '#ff5a1f' : '#12161c';
      g.beginPath();
      g.moveTo(x, y + 9);
      g.lineTo(x - 7, y - 6);
      g.lineTo(x + 7, y - 6);
      g.fill();
      g.fillText(s.navn, x + 11, y + 4);
    }
    this.#profile();
  }
  #obj(g, o, sel) {
    const k = this.cam.k,
      [x, y] = this.px(o.x, o.s);
    g.save();
    g.translate(x, y);
    g.rotate((-(o.yaw || 0) * Math.PI) / 180);
    g.lineWidth = sel ? 3 : 1.5;
    if (o.type === 'kicker') {
      const K = this.T.kickers.find((q) => q.o === o);
      if (K) {
        const L = K.L * k,
          w = K.halfW * k,
          kn = K.knuckle * k,
          e = (K.knuckle + K.P.landLen) * k,
          lw = K.halfL * k;
        g.fillStyle = sel ? 'rgba(255,90,31,.30)' : 'rgba(31,111,235,.16)';
        g.strokeStyle = sel ? '#ff5a1f' : '#1f6feb';
        g.fillRect(-w, 0, 2 * w, L);
        g.strokeRect(-w, 0, 2 * w, L);
        g.strokeStyle = sel ? '#ff5a1f' : '#d7365f';
        g.beginPath();
        g.moveTo(-lw, kn);
        g.lineTo(lw, kn);
        g.stroke();
        g.setLineDash([5, 5]);
        g.strokeRect(-lw, kn, 2 * lw, e - kn);
        g.setLineDash([]);
        g.fillStyle = '#12161c';
        g.font = '700 13px "Archivo Variable",sans-serif';
        g.textAlign = 'center';
        g.fillText(o.params ? 'Custom jump' : K.P.navn, 0, L / 2 + 5);
      }
    } else {
      const R = this.T.rails.find((q) => q.o === o);
      if (R) {
        g.restore();
        g.save();
        g.lineCap = 'round';
        g.lineWidth = Math.max(3, o.w * k) + (sel ? 2 : 0);
        g.strokeStyle = sel ? '#ff5a1f' : '#12161c';
        g.beginPath();
        for (const p of R.pts) g.lineTo(...this.px(p.x, -p.z));
        g.stroke();
        if (R.rampK) {
          const a = this.px(R.rampK.x0, R.rampK.s0),
            b = this.px(R.pts[0].x, -R.pts[0].z);
          g.strokeStyle = 'rgba(31,111,235,.45)';
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(...a);
          g.lineTo(...b);
          g.stroke();
        }
      }
    }
    g.restore();
  }
  /** Så langt ned kan man rulle og tegne: hele banen, også den store park. */
  get lang() {
    return Math.max(540, this.m.len ?? 540);
  }
  /** Bakkens hældning langs midten. Træk i punkterne. */
  #profile() {
    const c = this.pf,
      d = devicePixelRatio,
      W = this.W,
      H = 150;
    c.style.width = W + 'px';
    c.style.height = H + 'px';
    c.width = W * d;
    c.height = H * d;
    const g = c.getContext('2d');
    g.scale(d, d);
    g.fillStyle = 'rgba(18,22,28,.93)';
    g.fillRect(0, 0, W, H);
    const X = (s) => 46 + (s / this.lang) * (W - 70),
      Y = (a) => H - 20 - (a / 42) * (H - 44);
    this.PX = { X, Y, W, H };
    g.font = '600 12px "Archivo Variable",sans-serif';
    g.fillStyle = '#a3acb8';
    g.fillText('Slope. Drag the points. Double-click adds a new one.', 46, 17);
    for (const a of [0, 10, 20, 30, 40]) {
      g.strokeStyle = 'rgba(255,255,255,.08)';
      g.beginPath();
      g.moveTo(46, Y(a));
      g.lineTo(W - 24, Y(a));
      g.stroke();
      g.fillText(`${a}°`, 14, Y(a) + 4);
    }
    g.strokeStyle = '#8cc8ff';
    g.lineWidth = 2;
    g.beginPath();
    this.m.profile.forEach(([s, a]) => g.lineTo(X(Math.min(s, this.lang)), Y(a)));
    g.stroke();
    for (const p of this.m.profile) {
      g.fillStyle = p === this.pp ? '#ff5a1f' : '#f4f1ea';
      g.beginPath();
      g.arc(X(Math.min(p[0], this.lang)), Y(p[1]), 5, 0, 7);
      g.fill();
    }
  }
  #bind() {
    const cv = this.cv,
      at = (e) => {
        const r = cv.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      };
    let drag = null;
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      const [px, py] = at(e),
        [x, s] = this.un(px, py),
        hit = this.#hit(x, s);
      this.sel = hit;
      drag = hit ? { o: hit, dx: hit.x - x, ds: hit.s - s } : { pan: true, px, py, x: this.cam.x, s: this.cam.s };
      this.panel();
      this.draw();
    });
    cv.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const [px, py] = at(e);
      if (drag.pan) {
        this.cam.x = clamp(drag.x - (px - drag.px) / this.cam.k, -90, 90);
        this.cam.s = clamp(drag.s - (py - drag.py) / this.cam.k, -20, this.lang);
        this.draw();
      } else {
        const [x, s] = this.un(px, py);
        drag.o.x = Math.round(clamp(x + drag.dx, -150, 150) * 4) / 4;
        drag.o.s = Math.round(clamp(s + drag.ds, 0, 520) * 4) / 4;
        drag.moved = true;
        this.T.load(this.m);
        this.draw();
      }
    });
    cv.addEventListener('pointerup', () => {
      if (drag?.moved) this.rebuild();
      drag = null;
    });
    cv.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) {
          const [px, py] = at(e),
            [x, s] = this.un(px, py);
          this.cam.k = clamp(this.cam.k * Math.exp(-e.deltaY * 0.01), 1.6, 40);
          const [x2, s2] = this.un(px, py);
          this.cam.x += x - x2;
          this.cam.s += s - s2;
        } else {
          this.cam.s = clamp(this.cam.s + e.deltaY / this.cam.k, -20, this.lang);
          this.cam.x = clamp(this.cam.x + e.deltaX / this.cam.k, -90, 90);
        }
        this.draw();
      },
      { passive: false },
    );
    const pf = this.pf,
      near = (e) => {
        const r = pf.getBoundingClientRect(),
          x = e.clientX - r.left,
          y = e.clientY - r.top,
          { X, Y } = this.PX;
        return [
          this.m.profile.find((p) => Math.hypot(X(p[0]) - x, Y(p[1]) - y) < 13),
          ((x - 46) / (this.PX.W - 70)) * this.lang,
          clamp(((this.PX.H - 20 - y) / (this.PX.H - 44)) * 42, 0, 42),
        ];
      };
    pf.addEventListener('pointerdown', (e) => {
      const [p] = near(e);
      this.pp = p ?? null;
      if (p) pf.setPointerCapture(e.pointerId);
      this.draw();
    });
    pf.addEventListener('pointermove', (e) => {
      if (!this.pp || !e.buttons) return;
      const [, s, a] = near(e),
        P = this.m.profile,
        i = P.indexOf(this.pp);
      this.pp[0] = Math.round(clamp(s, (P[i - 1]?.[0] ?? -2) + 2, (P[i + 1]?.[0] ?? this.lang + 452) - 2));
      this.pp[1] = Math.round(a);
      this.rebuild();
    });
    pf.addEventListener('dblclick', (e) => {
      const [p, s, a] = near(e);
      if (p && this.m.profile.length > 2) this.m.profile.splice(this.m.profile.indexOf(p), 1);
      else {
        this.m.profile.push([Math.round(s), Math.round(a)]);
        this.m.profile.sort((q, r) => q[0] - r[0]);
      }
      this.rebuild();
    });
  }
  #hit(x, s) {
    for (const q of this.m.spawns) if (Math.hypot((q.x - x) * this.cam.k, (q.s - s) * this.cam.k) < 13) return q;
    for (const r of this.T.rails) {
      let d = 1e9;
      for (const p of r.pts) d = Math.min(d, Math.hypot(p.x - x, -p.z - s));
      if (d < Math.max(0.6, 9 / this.cam.k)) return r.o;
    }
    for (const k of this.T.kickers) {
      const dx = x - k.x0,
        ds = s - k.s0,
        u = dx * k.n + ds * k.c,
        v = dx * k.c - ds * k.n;
      if (
        u > 0 &&
        ((u < k.L && Math.abs(v) < k.halfW + 0.6) || (u < k.knuckle + k.P.landLen && u >= k.L && Math.abs(v) < k.halfL))
      )
        return k.o;
    }
    return null;
  }
  add(o) {
    const [x, s] = this.un(this.W / 2, (this.H - 150) / 2);
    const q = { ...o, x: Math.round(clamp(x, -40, 40)), s: Math.round(clamp(s, 5, 500)), yaw: 0 };
    this.m.objects.push(q);
    this.sel = q;
    this.rebuild();
    this.panel();
  }
  del() {
    const i = this.m.objects.indexOf(this.sel),
      j = this.m.spawns.indexOf(this.sel);
    if (i >= 0) this.m.objects.splice(i, 1);
    if (j >= 0 && this.m.spawns.length > 1) this.m.spawns.splice(j, 1);
    this.sel = null;
    this.rebuild();
    this.panel();
  }
  panel() {
    const o = this.sel,
      m = this.m,
      up = () => this.rebuild(),
      S = (n, k, a, b, st, u, def) =>
        slider(
          n,
          () => o[k] ?? def,
          (v) => ((o[k] = v), up()),
          { min: a, max: b, step: st, fmt: (v) => `${nf(v, st < 0.1 ? 2 : st < 1 ? 1 : 0)}${u}` },
        );
    const out = [
      h('h2', null, 'Edit'),
      h('input', {
        type: 'text',
        value: m.name,
        maxLength: 40,
        'aria-label': 'Map name',
        oninput: (e) => (m.name = e.target.value || 'Untitled map'),
      }),
      h(
        'div.row',
        { style: 'margin-top:12px' },
        h('button.hot', { onclick: () => this.ride() }, o ? 'Try selected' : 'Ride the map'),
        h('button', { onclick: () => (this.cb.save(checkMap(m)), this.cb.toast(`${m.name} is saved`)) }, 'Save'),
        h(
          'button',
          { onclick: () => download(`${slug(m.name)}.skibane.json`, JSON.stringify(checkMap(m), null, 1)) },
          'File',
        ),
        h('button', { onclick: () => this.close() }, 'Close'),
      ),
    ];
    if (!o) {
      out.push(
        h('h3', null, 'Jumps'),
        h(
          'div.row',
          null,
          Object.entries(KICKERS).map(([k, q]) =>
            h('button', { onclick: () => this.add({ type: 'kicker', size: k }) }, q.navn),
          ),
        ),
        h('h3', null, 'Rails'),
        h(
          'div.row',
          null,
          Object.entries(RAIL_SHAPES).map(([k, n]) =>
            h(
              'button',
              {
                onclick: () =>
                  this.add({
                    type: 'rail',
                    shape: k,
                    profile: k === 'rainbow' || k === 'curve' ? 'box' : 'tube',
                    w: k === 'rainbow' || k === 'curve' ? 0.36 : 0.12,
                    len: 10,
                    h: 0.6,
                    h2: k === 'down' || k === 'kink' ? 0.45 : 0.6,
                    arc: 0.85,
                    bend: 36,
                    ramp: true,
                  }),
              },
              n,
            ),
          ),
        ),
        h('h3', null, 'Other'),
        h(
          'div.row',
          null,
          h(
            'button',
            {
              onclick: () => (
                this.add({ navn: 'New start', v: 6 }),
                m.objects.pop(),
                delete this.sel.yaw,
                m.spawns.push(this.sel),
                this.rebuild(),
                this.panel()
              ),
            },
            'Start point',
          ),
        ),
        // i en park med flere linjer har hver linje sin egen bredde
        !m.linjer &&
          slider(
            'Slope width',
            () => m.pisteHalf * 2,
            (v) => ((m.pisteHalf = v / 2), up()),
            { min: 30, max: 160, step: 2, fmt: (v) => `${nf(v)} m` },
          ),
        slider(
          'Powder beside the slope',
          () => m.powder,
          (v) => ((m.powder = v), up()),
          { min: 0, max: 0.8, step: 0.02, fmt: (v) => `${nf(v * 100)} cm` },
        ),
        h(
          'p',
          { style: 'margin-top:14px' },
          'Drag things to move them. Scroll to move down the hill, and pinch or Cmd+scroll to zoom. Red areas are steeper than 30°.',
        ),
      );
    } else if (o.type === 'kicker') {
      const P = { ...KICKERS[o.size], ...(o.params ?? {}) };
      out.push(
        h('h3', null, 'Jumps'),
        choice(
          Object.fromEntries(Object.entries(KICKERS).map(([k, q]) => [k, q.navn])),
          () => o.size,
          (v) => ((o.size = v), delete o.params, up(), this.panel()),
        ),
        S('Rotate', 'yaw', -40, 40, 1, '°', 0),
        ...Object.entries(KP).map(([k, [a, b, n, u]]) =>
          slider(
            n,
            () => P[k],
            (v) => (((o.params ??= {})[k] = v), up()),
            {
              min: a,
              max: b,
              step: k === 'drop' || k === 'width' ? 0.1 : 1,
              std: KICKERS[o.size][k],
              fmt: (v) => `${nf(v, k === 'drop' || k === 'width' ? 1 : 0)}${u}`,
            },
          ),
        ),
      );
    } else if (o.type === 'rail') {
      out.push(
        h('h3', null, 'Rail'),
        choice(
          RAIL_SHAPES,
          () => o.shape,
          (v) => ((o.shape = v), up(), this.panel()),
        ),
        choice(
          { tube: 'Tube', box: 'Box' },
          () => o.profile,
          (v) => ((o.profile = v), (o.w = v === 'box' ? 0.4 : 0.12), up(), this.panel()),
        ),
        S('Length', 'len', 2, 60, 0.5, ' m'),
        S('Start height', 'h', 0.15, 2.5, 0.05, ' m'),
        (o.shape === 'down' || o.shape === 'kink') && S('End height', 'h2', 0.15, 2.5, 0.05, ' m', o.h),
        o.shape === 'rainbow' && S('Arc height', 'arc', 0.1, 3, 0.05, ' m', 0.8),
        (o.shape === 'curve' || o.shape === 's') && S('Curve', 'bend', -110, 110, 1, '°', o.shape === 's' ? 10 : 35),
        S('Width', 'w', 0.06, 1.2, 0.02, ' m'),
        S('Rotate', 'yaw', -40, 40, 1, '°', 0),
        h(
          'div.row',
          null,
          toggle(
            'Snow ramp in front',
            () => o.ramp !== false,
            (v) => ((o.ramp = v), up()),
          ),
        ),
      );
    } else
      out.push(
        h('h3', null, 'Start point'),
        h('input', {
          type: 'text',
          value: o.navn,
          maxLength: 24,
          'aria-label': 'Name',
          oninput: (e) => ((o.navn = e.target.value || 'Start'), this.draw()),
        }),
        h('div', { style: 'height:12px' }),
        S('Start speed', 'v', 0, 22, 0.5, ' m/s', 0),
        S('Direction', 'yaw', -180, 180, 5, '°', 0),
      );
    if (o)
      out.push(
        h(
          'div.row',
          { style: 'margin-top:14px' },
          o.type &&
            h(
              'button',
              {
                onclick: () => {
                  const q = structuredClone(o);
                  q.s += 14;
                  m.objects.push(q);
                  this.sel = q;
                  up();
                  this.panel();
                },
              },
              'Copy',
            ),
          h('button', { onclick: () => this.del() }, 'Remove'),
          h('button', { onclick: () => ((this.sel = null), this.panel(), this.draw()) }, 'Done'),
        ),
      );
    this.side.replaceChildren(...out.filter(Boolean));
  }
  ride() {
    const o = this.sel;
    let sp = null;
    const m = checkMap(this.m);
    if (o?.type) {
      const back = o.type === 'kicker' ? 26 : 14,
        s = Math.max(2, o.s - back),
        need = o.type === 'kicker' ? this.speedFor(o) : 6.5;
      sp = { navn: 'Try', x: o.x - Math.tan(((o.yaw || 0) * Math.PI) / 180) * back, s, v: need, yaw: o.yaw || 0 };
    } else if (o) sp = o;
    this.cb.save(m);
    removeEventListener('keydown', this.key, true);
    this.ro.disconnect();
    this.root.remove();
    this.cb.ride(m, sp);
  }
  /** Fart ud for starten, så man lander lige efter knækket. */
  speedFor(o) {
    const K = this.T.kickers.find((q) => q.o === o),
      th = (K.P.angle * Math.PI) / 180,
      d = K.P.gap + K.P.landLen * 0.18,
      y = K.lip.y - this.T.height(K.lip.x + K.n * d, K.lip.z - K.c * d),
      v = Math.sqrt((9.81 * d * d) / (2 * Math.cos(th) ** 2 * (d * Math.tan(th) + Math.max(0, y)))),
      s0 = o.s - 26,
      dh = this.T.base(o.x, s0) - K.lip.y;
    return clamp(Math.sqrt(Math.max(9, v * v * 1.07 - 2 * 9.81 * dh * 0.88)), 3, 22);
  }
}
