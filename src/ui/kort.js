import { ConeGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three';
import { FINGRE } from '../enhed.js';
import { luft } from '../render/himmel.js';
import { h, hex, nf } from './dom.js';

const TRAE = '#5d7466',
  BLAEK = '#12161c',
  HOLD = 0.32, // pinden holdt ude: så længe før den hopper videre ...
  GENTAG = 0.13; // ... og så tit derefter

/**
 * Kortet over parken: et pistekort til venstre med en nål for hvert startsted og et levende billede fra luften af det valgte sted til højre.
 * Kortet vender, som man kører: toppen af bjerget nederst og nedad bakke op ad skærmen. Så passer det med billedet ved siden af og med det, man ser i sporet.
 * Med toppen øverst og de samme sider ville det være et spejlbillede.
 * Virker på alle baner. Har banen flere linjer, får hver sin farve og sit navn.
 */
export class Kort {
  constructor(game, ui) {
    Object.assign(this, { g: game, ui, rod: null, valgt: 0 });
    game.on('map', () => ((this.billede = null), this.luk()));
    game.hooks.push((dt) => this.rod && this.#tick(dt));
    // en pil, der svæver over startstedet i det levende billede
    this.pil = new Group();
    const m = (this.pilMat = luft(
        new MeshStandardMaterial({ color: 0xff5a1f, emissive: 0xff5a1f, emissiveIntensity: 0.9, roughness: 0.6 }),
      )),
      k = new Mesh(new ConeGeometry(0.9, 2.2, 4), m),
      r = new Mesh(new TorusGeometry(1.5, 0.13, 8, 40), m);
    k.rotation.x = Math.PI;
    k.position.y = 4.2;
    r.rotation.x = Math.PI / 2;
    r.position.y = 0.25;
    this.pil.add(k, r);
    this.pil.visible = false;
    game.world.scene.add(this.pil);
    this.pos = new Vector3();
    this.mod = new Vector3();
    game.kortFokus = new Vector3();
  }
  get aaben() {
    return !!this.rod;
  }
  /** Alle steder, man kan starte. */
  get steder() {
    return this.g.map.spawns;
  }

  /** Linjerne og derefter de områder, der ikke er en linje. `linje` i et startsted er pladsen i den her liste. */
  get liste() {
    const P = this.g.sim.terrain.linjer;
    return P
      ? [...P.L.map((l) => ({ navn: l.navn, niveau: l.o.niveau, farve: l.o.farve })), ...(this.g.map.zoner ?? [])]
      : [];
  }
  /** Startstederne på den linje, rytteren er på: toppen og så oppefra og ned. Krydset på controlleren og talrækken følger den. */
  paaLinjen() {
    const g = this.g,
      P = g.sim.terrain.linjer,
      L = this.steder;
    if (!P) return L;
    const nu = g.sim.spawn,
      l = nu.linje ?? P.ved(g.com.x, Math.max(40, -g.com.z));
    return [L[0], ...L.filter((s) => s !== L[0] && s.linje === l).sort((a, b) => a.s - b.s)];
  }

  aabn() {
    const g = this.g;
    if (this.rod || g.mode === 'replay') return;
    if (this.ui.menu) this.ui.close(true);
    this.fra = g.sim.spawn;
    const L = this.steder,
      nu = L.findIndex((s) => s.navn === g.sim.spawn.navn);
    this.valgt = nu < 0 ? 0 : nu;
    g.input.enabled = false;
    g.mode = 'kort';
    this.ui.hud.classList.add('off');
    this.#byg();
    this.#vaelg(this.valgt, true);
  }
  luk() {
    if (!this.rod) return;
    this.rod.remove();
    this.rod = null;
    this.pil.visible = false;
    const g = this.g;
    g.mode = 'play';
    g.input.enabled = true;
    g.view.last = null;
    g.cam.reset();
    this.ui.hud.classList.remove('off');
    this.ui.showHint();
    this.ui.started = true;
    g.tell('start');
  }
  /** Tegner kortet forfra med det samme valg, fx når en controller tændes, og knapperne skifter navn. */
  igen() {
    const v = this.valgt;
    this.luk();
    this.aabn();
    this.#vaelg(v, true);
  }
  /** Start fra det valgte sted. */
  start(i = this.valgt) {
    const s = this.steder[i];
    this.luk();
    this.g.respawn(s);
    this.ui.toast(s.navn);
  }

  // ------------------------------------------------------------------ billedet
  #byg() {
    const g = this.g,
      T = g.sim.terrain,
      P = T.linjer,
      N = g.input.navne,
      pad = g.input.last === 'pad',
      liste = this.liste,
      kant = P
        ? Math.max(...[60, 400, 700, 1000].map((s) => Math.max(...P.kanter(Math.min(s, T.len)).map(Math.abs)))) + 34
        : T.half + 14;
    this.omr = { x0: -kant, x1: kant, s0: P ? -40 : -14, s1: T.len + (P ? 14 : 0) };
    this.laerred = h('canvas', { 'aria-hidden': 'true' });
    this.naale = this.steder.map((s, i) => {
      const [x, y] = this.#sted(s.x, s.s),
        farve = hex(liste[s.linje]?.farve ?? '#ff5a1f');
      return h(
        `button.naal${s.x < 0 || !i ? '.v' : ''}`, // navnet står ved siden af, så det ikke dækker hoppene
        {
          style: `left:${(x * 100).toFixed(2)}%;top:${(y * 100).toFixed(2)}%;--c:${farve}`,
          // første klik viser stedet, det næste starter. Knappen får fokus, før klikket tæller, så det, der var valgt, huskes her
          onpointerdown: () => (this.foer = this.valgt),
          onclick: () => (this.foer === i ? this.start(i) : this.#vaelg(i)),
          ondblclick: () => this.start(i),
          onfocus: () => this.valgt !== i && this.#vaelg(i),
        },
        h('i'),
        h('span', null, s.navn),
      );
    });
    this.kortEl = h('div.pistekort', null, this.laerred, h('span.nedad', null, '↑ Downhill'), this.naale);
    this.info = h('div.kortinfo');
    this.rod = h(
      'div.kort',
      { role: 'dialog', 'aria-label': 'Map' },
      h(
        'div.kortside',
        null,
        h(
          'header',
          null,
          h('h2', null, 'Where do you drop in?'),
          h('button', { onclick: () => this.luk(), 'aria-label': 'Close the map' }, 'Back'),
        ),
        P &&
          h(
            'div.linjer',
            null,
            liste.map((l, k) =>
              h(
                'button',
                { style: `--c:${hex(l.farve)}`, onclick: () => this.#vaelg(this.#foerste(k)) },
                h('b', null, l.navn.replace(/ Line$/, '')),
                h('small', null, l.niveau ?? ''),
              ),
            ),
          ),
        this.kortEl,
      ),
      this.info,
      !FINGRE &&
        h('p.kortknapper', {
          html: pad
            ? `<kbd>${N.cross}</kbd> drop in &nbsp;<kbd>↑↓←→</kbd> choose &nbsp;<kbd>${N.circle}</kbd> back`
            : '<kbd>Enter</kbd> drop in &nbsp;<kbd>↑↓←→</kbd> choose &nbsp;<kbd>Esc</kbd> back',
        }),
    );
    // tasterne går gennem tast(). Uden det her klikker Enter også på den nål, der er valgt
    this.rod.addEventListener('keydown', (e) => /^(Enter|Space|Tab|Arrow)/.test(e.code) && e.preventDefault());
    this.ui.el.append(this.rod);
    this.#tegn();
  }
  #foerste(linje) {
    return Math.max(
      0,
      this.steder.findIndex((s) => s.linje === linje),
    );
  }
  /** Fra banens meter til 0-1 på kortet, regnet fra øverste venstre hjørne. */
  #sted(x, s) {
    const { x0, x1, s0, s1 } = this.omr;
    return [(x - x0) / (x1 - x0), (s1 - s) / (s1 - s0)];
  }

  #tegn() {
    const T = this.g.sim.terrain,
      P = T.linjer,
      r = this.kortEl.getBoundingClientRect(),
      zoom = +this.ui.el.style.zoom || 1,
      q = Math.min(2, devicePixelRatio || 1),
      W = Math.max(200, Math.round(r.width * q)),
      H = Math.max(200, Math.round(r.height * q)),
      c = this.laerred,
      g = c.getContext('2d'),
      X = (x) => this.#sted(x, 0)[0] * W,
      Y = (s) => this.#sted(0, s)[1] * H,
      m = q * zoom;
    c.width = W;
    c.height = H;
    // bakken selv. Regnes én gang pr. bane
    this.billede ??= relief(T, this.omr);
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.billede, 0, 0, W, H);
    // skoven
    g.fillStyle = TRAE;
    for (const t of T.trees) {
      const x = X(t.x),
        y = Y(t.s),
        b = (1.6 + t.h * 0.16) * m;
      g.globalAlpha = 0.75;
      g.beginPath();
      g.moveTo(x, y - b * 1.5);
      g.lineTo(x + b * 0.7, y + b * 0.5);
      g.lineTo(x - b * 0.7, y + b * 0.5);
      g.fill();
    }
    g.globalAlpha = 1;
    // liften
    const lx = X(T.liftX ?? T.half + 21);
    g.strokeStyle = BLAEK;
    g.lineWidth = 1.6 * m;
    g.beginPath();
    g.moveTo(lx, Y(-20));
    g.lineTo(lx, Y(T.len - 36));
    g.stroke();
    g.fillStyle = BLAEK;
    for (const s of [-26, T.len - 34]) g.fillRect(lx - 6 * m, Y(s) - 4 * m, 12 * m, 8 * m);
    // linjerne
    if (P) {
      P.L.forEach((l, k) => {
        const slut = T.map.samles ?? T.len;
        for (const [d, al] of [
          [0, 0.2],
          [1, 1],
        ]) {
          g.beginPath();
          for (let s = 30; s <= slut + 26; s += 6) g.lineTo(X(P.midte(k, s) - P.bredde(k, s) + 1), Y(s));
          if (d) {
            g.moveTo(X(P.midte(k, 30) + P.bredde(k, 30) - 1), Y(30));
            for (let s = 30; s <= slut + 26; s += 6) g.lineTo(X(P.midte(k, s) + P.bredde(k, s) - 1), Y(s));
          } else for (let s = slut + 26; s >= 30; s -= 6) g.lineTo(X(P.midte(k, s) + P.bredde(k, s) - 1), Y(s));
          g.globalAlpha = al;
          if (d) {
            g.strokeStyle = l.o.farve;
            g.lineWidth = 1.7 * m;
            g.stroke();
          } else {
            g.fillStyle = l.o.farve;
            g.fill();
          }
        }
        g.globalAlpha = 1;
        if (l.pipe) {
          g.strokeStyle = BLAEK;
          g.lineWidth = 3.4 * m;
          for (const d of [-1, 1]) {
            g.beginPath();
            g.moveTo(X(P.midte(k, l.pipe.s0) + d * l.pipe.top), Y(l.pipe.s0));
            g.lineTo(X(P.midte(k, l.pipe.s1) + d * l.pipe.top), Y(l.pipe.s1));
            g.stroke();
          }
        }
      });
    }
    // områderne neden for linjerne
    for (const z of this.g.map.zoner ?? []) {
      const [a, b] = P ? P.kanter(z.s0) : [-T.half, T.half];
      g.fillStyle = g.strokeStyle = z.farve;
      g.lineWidth = 1.7 * m;
      g.globalAlpha = 0.16;
      const boks = [X(a), Y(z.s1), X(b) - X(a), Y(z.s0 + 26) - Y(z.s1)];
      g.fillRect(...boks);
      g.globalAlpha = 1;
      g.strokeRect(...boks);
    }
    // hop: afsæt og bord som en kile, bredest ved knækket
    for (const k of T.kickers) {
      const p = (u, v) => [X(k.x0 + k.n * u + k.c * v), Y(k.s0 + k.c * u - k.n * v)],
        a = k.L - Math.min(k.L, 12),
        w = k.halfW - 0.25,
        zone = (this.g.map.zoner ?? []).find((z) => k.o.s > z.s0 + 26 && k.o.s < z.s1),
        l = zone?.farve ?? (P ? P.L[P.ved(k.o.x, k.o.s)].o.farve : '#ff5a1f');
      g.fillStyle = BLAEK;
      g.beginPath();
      g.moveTo(...p(a, -w));
      g.lineTo(...p(k.L, -w));
      g.lineTo(...p(k.L, w));
      g.lineTo(...p(a, w));
      g.fill();
      g.fillStyle = l;
      g.beginPath();
      g.moveTo(...p(k.L, -w));
      g.lineTo(...p(k.knuckle, -w));
      g.lineTo(...p(k.knuckle, w));
      g.lineTo(...p(k.L, w));
      g.fill();
    }
    // rails
    g.lineCap = 'round';
    for (const rl of T.rails) {
      g.strokeStyle = BLAEK;
      g.lineWidth = (rl.hw > 0.3 ? 3.4 : 2.2) * m;
      g.beginPath();
      g.moveTo(X(rl.pts[0].x), Y(-rl.pts[0].z));
      g.lineTo(X(rl.pts.at(-1).x), Y(-rl.pts.at(-1).z));
      g.stroke();
    }
    // huset
    if (P) {
      g.fillStyle = BLAEK;
      g.fillRect(X(5), Y(T.len + 2), X(35) - X(5), Math.max(9 * m, Y(T.len - 12) - Y(T.len + 2)));
    }
  }

  // ------------------------------------------------------------------ valget
  #vaelg(i, med = false) {
    const L = this.steder,
      g = this.g,
      T = g.sim.terrain,
      P = T.linjer;
    this.valgt = Math.max(0, Math.min(L.length - 1, i));
    const s = L[this.valgt],
      l = this.liste[s.linje] ?? null,
      farve = hex(l?.farve ?? '#ff5a1f');
    this.naale.forEach((e, k) => {
      e.classList.toggle('on', k === this.valgt);
      e.classList.toggle('vis', !P || (s.linje !== undefined && L[k].linje === s.linje)); // kun navnene på den valgte linje
    });
    if (g.input.last !== 'touch') this.naale[this.valgt].focus({ preventScroll: true });
    this.rod.querySelectorAll('.linjer button').forEach((e, k) => e.classList.toggle('on', k === s.linje));
    this.info.style.setProperty('--c', farve);
    this.info.replaceChildren(
      h('small', null, l ? `${l.navn}${l.niveau ? ` · ${l.niveau}` : ''}` : (g.map.name ?? '')),
      h('h3', null, s.navn),
      h('p', null, this.#hvad(s)),
      h('button.hot', { onclick: () => this.start() }, 'Drop in'),
    );
    this.pilMat.color.set(farve);
    this.pilMat.emissive.set(farve);
    // hvor står kameraet?
    const y = T.base(s.x, s.s),
      a = ((s.yaw || 0) * Math.PI) / 180;
    this.pil.visible = true;
    this.pil.position.set(s.x, T.visible(s.x, -s.s), -s.s);
    this.maal = { x: s.x, y, s: s.s, a };
    this.t = 0;
    if (med) {
      this.#pose(this.pos, this.mod, 0);
      g.kortFokus.set(s.x, y, -s.s);
      this.ro = 1;
    } else this.ro = 0;
    this.sidst = this.valgt;
  }
  /** Hvad der ligger mellem det her sted og det næste på linjen. */
  #hvad(s) {
    const T = this.g.sim.terrain,
      P = T.linjer;
    if (!this.valgt && P)
      return `The top of the mountain. ${P.L.length} lines start here, and it is ${nf(T.len / 1000, 1)} km to the lodge.`;
    if (!this.valgt && !P) return 'From the top and all the way down.';
    const zone = P && s.linje >= P.L.length ? this.liste[s.linje] : null,
      naeste = this.steder
        .filter((q) => q !== s && q.linje === s.linje && q.s > s.s + 1)
        .reduce((a, q) => Math.min(a, q.s), Infinity),
      slut = naeste < Infinity ? naeste : zone ? zone.s1 : P ? T.map.samles + 40 : s.s + 90,
      paa = (x, q) => q > s.s && q < slut && (zone ? true : P ? P.ved(x, q) === s.linje : Math.abs(x - s.x) < 9),
      bord = new Map();
    for (const k of T.kickers)
      if (paa(k.o.x, k.o.s)) {
        const id = Math.round(k.o.s / 12);
        const n = [id - 1, id, id + 1].find((q) => bord.has(q)) ?? id;
        bord.set(n, Math.max(bord.get(n) ?? 0, k.P.gap));
      }
    const B = [...bord.values()].map(Math.round),
      R = T.rails.filter((r) => paa(r.o.x, r.o.s + 2)).length,
      pipe = P?.L[s.linje]?.pipe,
      ud = [];
    if (pipe && pipe.s0 > s.s - 5 && pipe.s0 < slut)
      ud.push(`Halfpipe, ${Math.round(pipe.s1 - pipe.s0)} m long with ${nf(pipe.h)} m walls`);
    if (B.length)
      ud.push(
        B.length === 1
          ? `1 jump with a ${B[0]} m table`
          : `${B.length} jumps with ${Math.min(...B)}${Math.min(...B) === Math.max(...B) ? '' : `-${Math.max(...B)}`} m tables`,
      );
    if (R) ud.push(R === 1 ? '1 rail' : `${R} rails and boxes`);
    if (s.tekst) ud.unshift(s.tekst);
    return ud.length ? `${ud.join('. ')}.` : 'Open snow.';
  }

  /** ↑ går ned ad bakken og ↓ op igen, som på kortet. ← og → skifter til linjen ved siden af. */
  gaa(n) {
    const L = this.steder,
      s = L[this.valgt],
      P = this.g.sim.terrain.linjer;
    let best = -1,
      bd = 1e9;
    L.forEach((q, i) => {
      if (i === this.valgt) return;
      const ds = q.s - s.s,
        dx = q.x - s.x,
        omr = P && Math.max(q.linje ?? 0, s.linje ?? 0) >= P.L.length, // alle linjer ender i Jib Park
        ens = !P || omr || q.linje === s.linje || s.linje === undefined || q.linje === undefined;
      let d;
      if (n === 'down' || n === 'up') {
        const f = n === 'up' ? ds : -ds;
        if (f <= 0.5 || !ens) return;
        d = f + Math.abs(dx) * 1.6 + (P && q.linje === undefined ? 400 : 0); // toppen kommer til sidst
      } else {
        const f = n === 'right' ? dx : -dx;
        if (f < 6) return;
        d = f * 3 + Math.abs(ds);
        if (P && s.linje !== undefined && q.linje !== undefined && Math.abs(q.linje - s.linje) > 1) d += 200;
      }
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    if (best >= 0) this.#vaelg(best);
  }
  pad(n) {
    if (n === 'cross') this.start();
    else if (n === 'circle' || n === 'touch' || n === 'options') this.luk();
    else if (['up', 'down', 'left', 'right'].includes(n)) this.gaa(n);
  }
  tast(k) {
    if (k === 'Enter' || k === 'Space') this.start();
    else if (k === 'Escape' || k === 'Tab') this.luk();
    else if (k.startsWith('Arrow')) this.gaa(k.slice(5).toLowerCase());
  }

  // ------------------------------------------------------------------ dronen
  #pose(p, m, t) {
    const { x, y, s, a } = this.maal,
      sv = a + Math.sin(t * 0.16) * 0.22,
      c = Math.cos(sv),
      n = Math.sin(sv);
    // set fra oven bag startstedet, ned ad linjen
    p.set(x - n * 34, y + 23 + Math.sin(t * 0.21) * 1.5, -(s - c * 34));
    m.set(x + Math.sin(a) * 34, y - 9, -(s + Math.cos(a) * 34));
  }
  #tick(dt) {
    const g = this.g,
      I = g.input.out;
    // venstre pind flytter også valget
    if (g.input.last === 'pad') {
      const n =
        Math.abs(I.lean) > Math.abs(I.fore)
          ? I.lean > 0.55
            ? 'right'
            : I.lean < -0.55
              ? 'left'
              : ''
          : I.fore > 0.55
            ? 'up'
            : I.fore < -0.55
              ? 'down'
              : '';
      if (n !== this.pind) {
        this.pind = n;
        this.pt = HOLD;
        if (n) this.gaa(n);
      } else if (n && (this.pt -= dt) < 0) {
        this.pt = GENTAG;
        this.gaa(n);
      }
    }
    this.t += dt;
    this.pil.rotation.y += dt * 1.4;
    this.pil.children[0].position.y = 4.2 + Math.sin(this.t * 3) * 0.35;
    this.#pose(_a, _b, this.t);
    const k = 1 - Math.exp(-dt * 3.6);
    this.pos.lerp(_a, k);
    this.mod.lerp(_b, k);
    // det fine net bygges først, når dronen er fremme. Ellers hakker flyveturen
    this.ro = this.pos.distanceTo(_a) < 9 ? this.ro + dt : 0;
    if (this.ro > 0.1) g.kortFokus.set(this.maal.x + Math.sin(this.maal.a) * 14, this.maal.y, -(this.maal.s + 14));
    g.kortKam ??= (cam) => {
      cam.position.copy(this.pos);
      cam.up.set(0, 1, 0);
      cam.lookAt(this.mod);
      if (cam.fov !== 52) {
        cam.fov = 52;
        cam.updateProjectionMatrix();
      }
    };
    g.kortSkub = FINGRE ? 0.2 : 0.2;
  }
}
const _a = new Vector3(),
  _b = new Vector3();

/** Bakken set oppefra med lys fra øverste venstre hjørne, som på et rigtigt pistekort. Øverste række er bunden af bjerget. */
function relief(T, { x0, x1, s0, s1 }) {
  const W = 220,
    H = 560,
    c = Object.assign(document.createElement('canvas'), { width: W, height: H }),
    g = c.getContext('2d'),
    D = g.createImageData(W, H),
    dx = (x1 - x0) / W,
    ds = (s1 - s0) / H,
    Y = new Float32Array((W + 1) * (H + 1));
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) Y[j * (W + 1) + i] = T.height(x0 + i * dx, -(s1 - j * ds));
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * (W + 1) + i,
        gx = (Y[k + 1] - Y[k]) / dx,
        gs = (Y[k + W + 1] - Y[k]) / ds - 0.19, // bjergets egen hældning tæller ikke med
        v = Math.max(0, Math.min(1, 0.8 + gx * 0.42 + gs * 0.5)),
        p = T.powder(x0 + i * dx, -(s1 - j * ds)) > 0.05,
        q = (j * W + i) * 4;
      D.data[q] = (p ? 176 : 206) + v * (p ? 50 : 46);
      D.data[q + 1] = (p ? 192 : 216) + v * (p ? 44 : 36);
      D.data[q + 2] = (p ? 212 : 230) + v * (p ? 34 : 24);
      D.data[q + 3] = 255;
    }
  g.putImageData(D, 0, 0);
  return c;
}
