import { CanvasTexture, ClampToEdgeWrapping, NoColorSpace, RepeatWrapping } from 'three';
import { makeSkeleton } from '../core/pose.js';
import { BUKSER, TOPPE } from './snit.js';

/**
 * Det, der er syet på tøjet: lynlåse, lommer, rib, stropper, knapper, sømme og faste folder. Hvert stykke tøj er foldet ud som en skræddersnit
 * og tegnet i meter, så en lomme altid er lige stor, uanset hvor bredt tøjet er.
 * Rød = højde (128 er stoffets egen flade, 16 mm fra top til bund), grøn = kantfarve (c3), blå = mørkere under 128 og trådfarve over.
 */
const PI = Math.PI,
  DYB = 0.016;
/** Kroppen: bredden er hele vejen rundt (midt for i midten), højden er y fra 0,58 ned til -0,46. */
export const KROP = { w: 2048, h: 1024, y0: 0.58, l: 1.04 };
/** Ærmerne: venstre og højre halvdel er hver sin arm, midten af hver er ydersiden. Højden er skulder til håndled. */
export const ARM = { w: 1024, h: 512 };
/** Benene: venstre og højre halvdel. Midten er ydersømmen, foran er til højre for den. Højden er meter ned ad benet fra hofteleddet. */
export const BEN = { w: 2048, h: 1280, t0: -0.28, l: 1.36 };

let prik = null;
/** En blød klat til folder. Farven lægger højde til eller trækker fra. */
function klat(op) {
  if (!prik) {
    prik = [255, 0].map((r) => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d'),
        q = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      for (let i = 0; i <= 10; i++)
        q.addColorStop(i / 10, `rgba(${r},${255 - r},${255 - r},${(0.5 + 0.5 * Math.cos((PI * i) / 10)) ** 1.3})`);
      g.fillStyle = q;
      g.fillRect(0, 0, 64, 64);
      return c;
    });
  }
  return prik[op ? 0 : 1];
}

const SLUK = ['rgb(0,255,255)', 'rgb(255,0,255)', 'rgb(255,255,0)'];
class Ark {
  constructor(w, h, c = null) {
    this.c = c ?? document.createElement('canvas');
    this.c.width = w;
    this.c.height = h;
    this.g = this.c.getContext('2d');
    this.g.fillStyle = 'rgb(128,0,128)';
    this.g.fillRect(0, 0, w, h);
    this.g.lineJoin = 'round';
    this.folder = true; // tegnede folder. Slås fra, når det fine net (fin.js) laver rigtige
    this.stram = 1; // hvor meget syningen trækker stoffet sammen
    let s = 97;
    this.R = () => ((s = (s * 16807) % 2147483647) & 0xffff) / 65536;
  }
  /** Regn i meter: x0, y0 er arkets øverste venstre hjørne, sx, sy er punkter pr. meter. Med b tegnes der kun inden for et felt af arket. */
  rum(x0, sx, y0, sy, ox = 0, b = 0) {
    const g = this.g;
    g.restore();
    g.save();
    if (b) {
      g.beginPath();
      g.rect(ox, 0, b, this.c.height);
      g.clip();
    }
    g.setTransform(sx, 0, 0, sy, ox - x0 * sx, -y0 * sy);
  }
  #saet(k, v, tegn) {
    const g = this.g,
      f = ['rgb(', ')'],
      n = Math.round(Math.max(0, Math.min(1, v)) * 255);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = g.strokeStyle = SLUK[k];
    tegn(g);
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = g.strokeStyle = f[0] + [0, 1, 2].map((i) => (i === k ? n : 0)).join() + f[1];
    tegn(g);
    g.globalCompositeOperation = 'source-over';
  }
  /** p = {h: højde i mm, kant: 0-1, tone: -1 (sort) til 1 (trådfarve)}. b = stregens bredde i meter, ellers fyldes formen. */
  tegn(sti, p, b = 0, stiplet = null) {
    const t = (g) => {
      if (!b) return g.fill(sti);
      g.lineWidth = b;
      g.setLineDash(stiplet ?? []);
      g.stroke(sti);
    };
    if (p.h !== undefined) this.#saet(0, 0.502 + p.h / 1000 / DYB, t);
    if (p.kant !== undefined) this.#saet(1, p.kant, t);
    if (p.tone !== undefined) this.#saet(2, 0.502 + p.tone * 0.498, t);
    this.g.setLineDash([]);
  }
  /** En blød fold: l lang, b bred, h mm høj, med en fure ved siden af. Den lægges oven i det, der er der. */
  fold(x, y, a, l, b, h) {
    if (this.folder) this.#klat(x, y, a, l, b, h);
  }
  /** Tråden trækker stoffet sammen, så der står små rynker på tværs af en syning. Det ses på alt rigtigt tøj og næsten aldrig i spil. */
  rynk(P, h = 0.45, l = 0.015) {
    if (!P || !this.stram) return;
    let rest = 0.004;
    for (let i = 1; i < P.length; i++) {
      const [x, y] = P[i - 1],
        dx = P[i][0] - x,
        dy = P[i][1] - y,
        L = Math.hypot(dx, dy),
        a = Math.atan2(dy, dx) + PI / 2;
      for (; rest < L; rest += 0.0055 + this.R() * 0.007) {
        const s = (this.R() - 0.5) * l * 0.5;
        this.#klat(
          x + (dx * rest) / L + Math.cos(a) * s,
          y + (dy * rest) / L + Math.sin(a) * s,
          a + (this.R() - 0.5) * 0.7,
          l * (0.6 + 0.8 * this.R()),
          0.0055,
          h * this.stram * (0.4 + 0.9 * this.R()),
        );
      }
      rest -= L;
    }
  }
  #klat(x, y, a, l, b, h) {
    const g = this.g;
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = Math.min(1, h / 1000 / DYB);
    g.drawImage(klat(true), -l / 2, -b / 2, l, b);
    g.globalCompositeOperation = 'multiply';
    g.globalAlpha = Math.min(1, (h * 1.3) / 1000 / DYB);
    g.drawImage(klat(false), -l / 2, b * 0.12, l, b * 0.9);
    g.restore();
  }
  /** En dobbelt stikning: to rækker små sting med en lille rende i stoffet. */
  stik(sti, { to = 0, tone = 0.25, h = -0.5, rynk = true } = {}) {
    if (rynk) this.rynk(sti.P);
    this.tegn(sti, { h }, 0.0026);
    this.tegn(sti, { tone }, 0.0011, [0.0034, 0.0016]);
    if (to) {
      this.g.save();
      this.g.translate(...(Array.isArray(to) ? to : [to, 0]));
      this.stik(sti, { tone, h, rynk: false });
      this.g.restore();
    }
  }
  /** En søm: to stykker stof mødes. */
  soem(sti, b = 0.0032, h = -1.6) {
    this.rynk(sti.P, 0.6, 0.02);
    this.tegn(sti, { h: h * 0.45 }, b * 2.2);
    this.tegn(sti, { h, tone: -0.35 }, b * 0.5);
  }
}
const sti = (...p) => {
  const q = new Path2D();
  p.forEach(([x, y], i) => (i ? q.lineTo(x, y) : q.moveTo(x, y)));
  q.P = p; // punkterne skal bruges til rynkerne langs sømmen
  return q;
};
const form = (...p) => {
  const q = sti(...p);
  q.closePath();
  q.P = [...p, p[0]];
  return q;
};
/** Blød kurve gennem punkterne. */
const kurve = (P, luk = false) => {
  const q = new Path2D(),
    n = P.length,
    p = (i) => (luk ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
  q.moveTo(...P[0]);
  q.P = [P[0]];
  for (let i = 0; i < (luk ? n : n - 1); i++) {
    const a = p(i - 1),
      b = p(i),
      c = p(i + 1),
      d = p(i + 2);
    q.bezierCurveTo(
      b[0] + (c[0] - a[0]) / 6,
      b[1] + (c[1] - a[1]) / 6,
      c[0] - (d[0] - b[0]) / 6,
      c[1] - (d[1] - b[1]) / 6,
      c[0],
      c[1],
    );
    for (const t of [0.25, 0.5, 0.75, 1])
      q.P.push(
        [0, 1].map(
          (k) =>
            b[k] +
            0.5 *
              t *
              (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k]))),
        ),
      );
  }
  if (luk) q.closePath();
  return q;
};
const spejl = (P) => P.map(([x, y]) => [-x, y]);
/** Lodrette riller i en rib. */
const rib = (x0, x1, y0, y1, trin) => {
  const q = new Path2D();
  for (let x = x0; x < x1; x += trin) {
    q.moveTo(x, y0);
    q.lineTo(x, y1);
  }
  return q;
};

// ------------------------------------------------------------------ overdele
/** Lynlås midt for: bånd, tænder og en skyder. */
function lynlaas(A, y0, y1) {
  A.tegn(form([-0.0135, y0], [0.0135, y0], [0.0135, y1], [-0.0135, y1]), { h: 0.9, tone: -0.12 });
  for (const s of [-1, 1]) {
    A.soem(sti([s * 0.0142, y0], [s * 0.0142, y1]), 0.0028, -1.4);
    A.stik(sti([s * 0.019, y0], [s * 0.019, y1]));
  }
  A.tegn(form([-0.0045, y0], [0.0045, y0], [0.0045, y1], [-0.0045, y1]), { h: 0.2, tone: -0.86 });
  const t = new Path2D();
  for (let y = y0; y < y1; y += 0.0042) {
    t.rect(-0.0034, y, 0.0042, 0.0022);
    t.rect(-0.0008, y + 0.0021, 0.0042, 0.0022);
  }
  A.tegn(t, { h: 1.6, tone: 0.55 });
  // skyder med snor
  A.tegn(form([-0.006, y1 - 0.055], [0.006, y1 - 0.055], [0.0045, y1 - 0.073], [-0.0045, y1 - 0.073]), {
    h: 3.4,
    tone: 0.8,
  });
  A.tegn(form([-0.003, y1 - 0.073], [0.003, y1 - 0.073], [0.0036, y1 - 0.105], [-0.0036, y1 - 0.105]), {
    h: 3,
    tone: 0.55,
  });
}

const OVER = {
  hoodie(A, { yH, W }) {
    const R = A.R,
      side = (PI / 2) * W;
    // folder: ud fra armhulerne, i lænden og tæt i tæt over ribben
    for (const s of [-1, 1])
      for (let i = 0; i < 5; i++)
        A.fold(s * (side * 0.8 - i * 0.03), 0.29 - i * 0.035, s * (0.75 - i * 0.16), 0.17, 0.034, 2.4 - i * 0.2);
    for (const c of [0, PI * W, -PI * W])
      for (let i = 0; i < 6; i++)
        A.fold(c + (R() - 0.5) * 0.3, yH + 0.1 + i * 0.045, (R() - 0.5) * 0.5, 0.2 + R() * 0.16, 0.034, 1.7);
    for (let x = -PI * W; x < PI * W; x += 0.026 + R() * 0.02)
      A.fold(x, yH + 0.088 + R() * 0.02, PI / 2 + (R() - 0.5) * 0.35, 0.09 + R() * 0.05, 0.02, 1.9);
    for (const s of [-1, 1]) A.soem(sti([s * side, 0.3], [s * side, yH]));
    // kængurulomme på hver side af lynlåsen
    const y = yH + 0.064;
    for (const s of [-1, 1]) {
      const m = (P) => (s < 0 ? spejl(P) : P),
        L = m([
          [0.0142, y],
          [0.163, y],
          [0.172, y + 0.082],
          [0.122, y + 0.198],
          [0.0142, y + 0.198],
        ]);
      A.tegn(form(...L), { h: 2.6 });
      A.tegn(
        sti(
          ...m([
            [0.177, y + 0.082],
            [0.126, y + 0.202],
          ]),
        ),
        { h: -2.4, tone: -0.72 },
        0.0065,
      ); // åbningen
      A.tegn(
        sti(
          ...m([
            [0.166, y + 0.082],
            [0.1165, y + 0.196],
          ]),
        ),
        { h: 3.6 },
        0.011,
      );
      A.stik(
        sti(
          ...m([
            [0.156, y + 0.078],
            [0.107, y + 0.196],
          ]),
        ),
        { to: s * 0.006 },
      );
      A.soem(
        sti(
          ...m([
            [0.172, y + 0.084],
            [0.163, y],
            [0.0142, y],
          ]),
        ),
        0.003,
      );
      A.stik(
        sti(
          ...m([
            [0.1655, y + 0.08],
            [0.157, y + 0.006],
            [0.02, y + 0.006],
          ]),
        ),
      );
      A.soem(
        sti(
          ...m([
            [0.122, y + 0.199],
            [0.0142, y + 0.199],
          ]),
        ),
        0.003,
      );
      A.stik(
        sti(
          ...m([
            [0.119, y + 0.192],
            [0.02, y + 0.192],
          ]),
        ),
      );
      for (const [a, b] of [
        [0.12, y + 0.196],
        [0.169, y + 0.086],
      ])
        A.tegn(
          sti(
            ...m([
              [a - 0.005, b - 0.004],
              [a + 0.003, b + 0.002],
            ]),
          ),
          { tone: 0.5, h: 3 },
          0.003,
        ); // trense
      for (let i = 0; i < 3; i++) A.fold(s * (0.05 + i * 0.035), y + 0.05 + i * 0.03, s * 0.5, 0.1, 0.026, 1.2);
    }
    lynlaas(A, yH - 0.02, 0.56);
    // rib
    A.tegn(form([-PI * W, yH + 0.057], [PI * W, yH + 0.057], [PI * W, yH - 0.05], [-PI * W, yH - 0.05]), {
      h: -0.4,
      kant: 1,
      tone: 0,
    });
    A.tegn(rib(-PI * W, PI * W, yH - 0.05, yH + 0.056, 0.0074), { h: -2, tone: -0.2 }, 0.0026);
    A.soem(sti([-PI * W, yH + 0.057], [PI * W, yH + 0.057]), 0.004, -2.4);
    A.tegn(form([-0.0045, yH - 0.03], [0.0045, yH - 0.03], [0.0045, yH + 0.05], [-0.0045, yH + 0.05]), {
      tone: -0.8,
      kant: 0,
    });
    // snore fra hætten. Med det fine net er de rigtige (snore.js)
    for (const s of A.folder ? [-1, 1] : []) {
      const K = kurve([
        [s * 0.043, 0.5],
        [s * 0.05, 0.45],
        [s * 0.046, 0.39],
        [s * 0.053, s < 0 ? 0.325 : 0.31],
      ]);
      A.g.save();
      A.g.translate(0.004, -0.005);
      A.tegn(K, { tone: -0.5 }, 0.0078);
      A.g.restore();
      A.tegn(K, { h: 4.4, tone: 0.8 }, 0.0062);
      const e = [s * 0.053, s < 0 ? 0.325 : 0.31];
      A.tegn(sti(e, [e[0] + s * 0.001, e[1] - 0.02]), { h: 4.4, tone: -0.45 }, 0.0056);
    }
    // vævet mærke på ribben
    A.tegn(form([0.118, yH + 0.04], [0.15, yH + 0.04], [0.15, yH + 0.018], [0.118, yH + 0.018]), {
      h: 1,
      tone: 1,
      kant: 0,
    });
    A.tegn(sti([0.124, yH + 0.029], [0.144, yH + 0.029]), { tone: -0.7 }, 0.006, [0.005, 0.002]);
  },
  tee(A, { yH, W }) {
    const R = A.R,
      side = (PI / 2) * W;
    for (const s of [-1, 1])
      for (let i = 0; i < 6; i++)
        A.fold(s * (side * 0.82 - i * 0.035), 0.3 - i * 0.05, s * (0.95 - i * 0.12), 0.22, 0.04, 2.3 - i * 0.2);
    for (const c of [0, PI * W, -PI * W])
      for (let i = 0; i < 7; i++)
        A.fold(c + (R() - 0.5) * 0.36, yH + 0.08 + i * 0.055, PI / 2 + (R() - 0.5) * 1.1, 0.2 + R() * 0.16, 0.04, 1.5);
    const h = sti([-PI * W, yH + 0.022], [PI * W, yH + 0.022]);
    A.tegn(form([-PI * W, yH + 0.022], [PI * W, yH + 0.022], [PI * W, yH - 0.05], [-PI * W, yH - 0.05]), { h: 0.7 });
    A.stik(h, { to: [0, 0.0055], tone: 0.18 });
    A.tegn(
      form(
        [side + 0.004, yH + 0.05],
        [side + 0.004, yH + 0.026],
        [side + 0.018, yH + 0.026],
        [side + 0.018, yH + 0.05],
      ),
      { h: 1, tone: 0.9 },
    );
  },
  langærmet(A, { yH, W }) {
    const R = A.R,
      side = (PI / 2) * W,
      bag = PI * W;
    for (const s of [-1, 1])
      for (let i = 0; i < 5; i++)
        A.fold(s * (side * 0.72 - i * 0.035), 0.28 - i * 0.05, s * (0.9 - i * 0.12), 0.2, 0.034, 1.9 - i * 0.2);
    for (const c of [0, bag, -bag])
      for (let i = 0; i < 6; i++)
        A.fold(c + (R() - 0.5) * 0.3, yH + 0.08 + i * 0.05, (R() - 0.5) * 0.7, 0.2 + R() * 0.12, 0.034, 1.3);
    // Sidestykker i kantfarven med en lys fladsøm på hver side. De begynder som en spids i armhulen: begyndte de brede, sås det, hvor krop og ærme mødes
    for (const s of [-1, 1]) {
      const f = [
          [s * (side - 0.008), 0.29],
          [s * (side - 0.044), 0.2],
          [s * (side - 0.066), 0.06],
          [s * (side - 0.08), yH - 0.05],
        ],
        b = [
          [s * (side + 0.008), 0.29],
          [s * (side + 0.044), 0.2],
          [s * (side + 0.066), 0.06],
          [s * (side + 0.08), yH - 0.05],
        ],
        P = kurve(f);
      P.lineTo(...b[3]);
      P.bezierCurveTo(s * (side + 0.07), 0.02, s * (side + 0.05), 0.17, ...b[0]);
      P.closePath();
      A.tegn(P, { kant: 1 });
      // raglan: fra halsen ned under armen, foran og bagpå
      for (const L of [
        [[s * 0.098, 0.52], [s * 0.15, 0.44], [s * 0.225, 0.345], ...f],
        [[s * (bag - 0.1), 0.53], [s * (bag - 0.16), 0.44], [s * (bag - 0.235), 0.345], ...b],
      ]) {
        const K = kurve(L);
        A.tegn(K, { h: 0.9, tone: 0.92, kant: 0 }, 0.0052);
        A.tegn(K, { h: -0.2, tone: 0.35 }, 0.0014, [0.003, 0.002]);
      }
    }
    A.stik(sti([-bag, yH + 0.024], [bag, yH + 0.024]), { to: [0, 0.005], tone: 0.5 });
  },
};
/** Ærmer. x = meter rundt om armen (0 = ydersiden, minus = foran), y = 0 ved skulderen og 1 ved håndleddet. Hver tegnes for sig: i = 0 er venstre. */
const AERME = {
  hoodie(A, { L, r, i }) {
    const R = A.R,
      om = PI * r;
    for (let k = 0; k < 9; k++)
      for (const o of [0, 2 * om, -2 * om])
        A.fold(o + (R() - 0.5) * 2 * om, (0.62 + k * 0.03) * L, (R() - 0.5) * 0.5, 0.18 + R() * 0.14, 0.024, 2.7);
    for (let k = 0; k < 5; k++) A.fold(-om * 0.5, (0.42 + k * 0.045) * L, (k - 2) * 0.16, 0.16, 0.022, 2.6);
    for (let k = 0; k < 5; k++) A.fold(om * (R() - 0.5), (0.1 + k * 0.07) * L, 0.9 + (R() - 0.5), 0.14, 0.03, 1.8);
    A.soem(sti([om, 0], [om, L]));
    A.soem(sti([-om, 0], [-om, L]));
    A.tegn(form([-om, 0.905 * L], [om, 0.905 * L], [om, L * 1.1], [-om, L * 1.1]), { h: -0.4, kant: 1 });
    A.tegn(rib(-om, om, 0.907 * L, L * 1.1, 0.0112), { h: -2, tone: -0.2 }, 0.0042);
    A.soem(sti([-om, 0.905 * L], [om, 0.905 * L]), 0.004, -2.4);
    if (i === 0)
      A.tegn(form([-0.03, 0.93 * L], [0.012, 0.93 * L], [0.012, 0.975 * L], [-0.03, 0.975 * L]), {
        h: 1,
        tone: 1,
        kant: 0,
      });
  },
  tee(A, { L, r }) {
    const om = PI * r,
      slut = TOPPE.tee.slut * L;
    for (let k = 0; k < 6; k++) A.fold((k - 2.5) * 0.09, slut * 0.55, PI / 2 + (A.R() - 0.5) * 0.7, 0.16, 0.034, 1.8);
    A.tegn(form([-om, slut - 0.021], [om, slut - 0.021], [om, slut], [-om, slut]), { h: 0.8 });
    A.stik(sti([-om, slut - 0.021], [om, slut - 0.021]), { to: [0, -0.0055], tone: 0.18 });
    // trøjen indenunder: folder ved albuen og en rib ved hånden
    for (let k = 0; k < 9; k++)
      for (const o of [0, 2 * om, -2 * om])
        A.fold(o + (A.R() - 0.5) * 2 * om, (0.56 + k * 0.038) * L, (A.R() - 0.5) * 0.5, 0.2, 0.022, 2.2);
    A.tegn(form([-om, 0.925 * L], [om, 0.925 * L], [om, L * 1.1], [-om, L * 1.1]), { h: -0.3, kant: 1 });
    A.tegn(rib(-om, om, 0.927 * L, L * 1.1, 0.0112), { h: -1.6, tone: -0.15 }, 0.0042);
    A.soem(sti([-om, 0.925 * L], [om, 0.925 * L]), 0.0034, -2);
  },
  langærmet(A, { L, r }) {
    const om = PI * r;
    for (let k = 0; k < 9; k++)
      for (const o of [0, 2 * om, -2 * om])
        A.fold(o + (A.R() - 0.5) * 2 * om, (0.5 + k * 0.048) * L, (A.R() - 0.5) * 0.5, 0.18, 0.024, 2);
    for (const s of [-1, 1]) {
      // fra armhulen skråt frem til albuen og så lige ned til hånden
      const L4 = [
          [s * om, L * 0.16],
          [s * om * 0.86, L * 0.27],
          [s * om * 0.72, L * 0.42],
          [s * om * 0.7, L * 0.7],
          [s * om * 0.72, L * 1.1],
        ],
        K = kurve(L4),
        P = kurve(L4);
      P.lineTo(s * om, L * 1.1);
      P.closePath();
      A.tegn(P, { kant: 1 });
      A.tegn(K, { h: 0.9, tone: 0.92, kant: 0 }, 0.0056);
    }
    A.stik(sti([-om, 0.965 * L], [om, 0.965 * L]), { to: [0, -0.005], tone: 0.5 });
  },
};

// ------------------------------------------------------------------ bukser
/** En udvendig lynlås på skrå: smalt bånd, tænder og en trækker. */
function skraalyn(A, p, q, lys, b = 0.0085) {
  const d = Math.hypot(q[0] - p[0], q[1] - p[1]),
    u = [(q[0] - p[0]) / d, (q[1] - p[1]) / d],
    S = sti(p, q);
  A.tegn(S, { h: -1.8, tone: -0.45 }, b * 1.9);
  A.tegn(S, { h: 0.8, tone: lys }, b);
  A.tegn(S, { h: 1.6, tone: lys > 0 ? -0.2 : 0.25 }, b * 0.3, [0.0024, 0.0016]);
  for (const s of [-1, 1])
    A.stik(
      sti(
        [p[0] - u[1] * b * 1.3 * s, p[1] + u[0] * b * 1.3 * s],
        [q[0] - u[1] * b * 1.3 * s, q[1] + u[0] * b * 1.3 * s],
      ),
      { tone: 0.12 },
    );
  A.tegn(
    sti([p[0] + u[0] * 0.004, p[1] + u[1] * 0.004], [p[0] + u[0] * 0.03 + 0.003, p[1] + u[1] * 0.03]),
    { h: 4, tone: lys > 0 ? 0.9 : 0.35 },
    0.0055,
  );
}
/** Knæfolder, folder fra skridtet og stof, der samler sig over støvlen. Fælles for alle bukser. */
function benfolder(A, { om, tot, kant }, k = 1) {
  const R = A.R,
    foran = om * 0.5,
    bag = -om * 0.5;
  for (let i = 0; i < 7; i++)
    A.fold(foran + (R() - 0.5) * 0.16, 0.36 + i * 0.03, (R() - 0.5) * 0.7, 0.15 + R() * 0.08, 0.028, 1.8 * k);
  for (let i = 0; i < 9; i++)
    A.fold(bag + (R() - 0.5) * 0.12, 0.37 + i * 0.024, (R() - 0.5) * 0.5, 0.2 + R() * 0.08, 0.024, 2.5 * k);
  for (const s of [-1, 1])
    for (let i = 0; i < 5; i++)
      A.fold(s * (om * 0.8 - i * 0.03), 0.06 + i * 0.045, s * (0.7 - i * 0.12), 0.16, 0.03, 2.1 * k);
  for (let i = 0; i < 26; i++) {
    const x = (R() * 2 - 1) * om,
      l = 0.16 + R() * 0.16,
      y = kant(x) - 0.05 - R() * 0.21,
      a = (R() - 0.5) * 0.55;
    for (const o of [0, 2 * om, -2 * om]) A.fold(x + o, y, a, l, 0.024 + R() * 0.012, (1.9 + R() * 1.5) * k);
  }
  for (let i = 0; i < 6; i++)
    A.fold((R() * 2 - 1) * om * 0.8, 0.25 + R() * 0.45, PI / 2 + (R() - 0.5) * 0.5, 0.3, 0.05, 1.3 * k);
}
/** Linning med stropper, knap og gylp. hofte(vinkel fra midten foran, y) giver stedet på arket. */
function linning(A, { hofte, i, waist }, { stropper = true, gylp = true, h = 0.043, stram = 0 } = {}) {
  const rundt = (y, fra = -0.05, til = PI + 0.05) =>
      sti(...Array.from({ length: 25 }, (_, j) => hofte(fra + ((til - fra) * j) / 24, y))),
    lod = (v, y0, y1) => sti(hofte(v, y0), hofte(v, y1));
  A.soem(rundt(waist - h), 0.0034, -2);
  A.stik(rundt(waist - h + 0.005));
  A.stik(rundt(waist - 0.006));
  if (stropper)
    for (const v of [0.52, 1.35, 2.5]) {
      const S = lod(v, waist + 0.004, waist - h - 0.008);
      A.tegn(S, { h: -1.2, tone: -0.4 }, 0.018);
      A.tegn(S, { h: 3.4, tone: 0 }, 0.0125);
      for (const y of [waist - 0.004, waist - h - 0.004])
        A.tegn(sti(hofte(v - 0.045, y), hofte(v + 0.045, y)), { tone: 0.35 }, 0.0024);
    }
  if (stram) {
    // spænde i siden, som strammer linningen
    A.tegn(sti(hofte(1.12, waist - 0.02), hofte(1.62, waist - 0.02)), { h: 2.4, tone: -0.8 }, 0.024);
    A.tegn(sti(hofte(1.22, waist - 0.02), hofte(1.3, waist - 0.02)), { h: 4, tone: -0.35 }, 0.03);
  }
  if (gylp) {
    A.soem(sti(...[0, 0.35, 0.7, 1].map((q) => hofte(0.0, waist - q * 0.2))), 0.0035, -2);
    if (i === 1)
      A.stik(
        kurve([hofte(0.2, waist - h), hofte(0.2, waist - 0.1), hofte(0.17, waist - 0.15), hofte(0.02, waist - 0.18)]),
        { to: [0.0, 0.0] },
      );
    const m = hofte(0, waist - h / 2),
      K = new Path2D();
    K.arc(m[0], m[1], 0.0088, 0, 7);
    A.tegn(K, { h: 3.8, tone: 0.75 });
    const K2 = new Path2D();
    K2.arc(m[0], m[1], 0.0045, 0, 7);
    A.tegn(K2, { h: 2.4, tone: 0.1 });
  }
}
/** Yder- og indersøm og en opsmøget kant forneden, som følger skråningen. */
function langsoemme(A, { om, tot, kant }, tone = 0.2) {
  A.soem(sti([0.004, -0.2], [0.004, tot + 0.06]));
  A.stik(sti([-0.004, -0.2], [-0.004, tot + 0.06]), { tone });
  for (const s of [-1, 1]) A.soem(sti([s * om, 0], [s * om, tot + 0.06]));
  const K = Array.from({ length: 33 }, (_, j) => -om + (2 * om * j) / 32);
  A.stik(sti(...K.map((x) => [x, kant(x) - 0.026])), { to: [0, 0.006], tone });
}
const maerke = (A, x, y, b = 0.017, h = 0.02) => {
  A.tegn(form([x - b / 2, y - h / 2], [x + b / 2, y - h / 2], [x + b / 2, y + h / 2], [x - b / 2, y + h / 2]), {
    h: 1.2,
    tone: 1,
    kant: 0,
  });
  const K = new Path2D();
  K.arc(x, y + 0.001, b * 0.24, 0, 7);
  A.tegn(K, { tone: -0.75 });
};

const NEDE = {
  cargo(A, m) {
    benfolder(A, m);
    linning(A, m);
    langsoemme(A, m);
    A.soem(kurve([m.hofte(0.62, m.waist - 0.043), m.hofte(0.86, 0.06), m.hofte(1.32, 0.02)]), 0.003);
    // stor bælglomme på skrå: forreste hjørne sidder lavest
    const s = (x, y) => [x, y + x * 0.26],
      x0 = -0.03, // så langt fremme, at begge lommer kan ses forfra
      x1 = 0.182,
      y0 = 0.2,
      y1 = 0.45;
    A.tegn(
      form(s(x0 - 0.007, y0 + 0.02), s(x1 + 0.007, y0 + 0.02), s(x1 + 0.009, y1 + 0.01), s(x0 - 0.009, y1 + 0.01)),
      { h: -1.6, tone: -0.55 },
    ); // skygge om bælgen
    A.tegn(form(s(x0, y0), s(x1, y0), s(x1, y1), s(x0, y1)), { h: 4.6, tone: 0 });
    A.stik(sti(s(x0 + 0.006, y0), s(x0 + 0.006, y1 - 0.006), s(x1 - 0.006, y1 - 0.006), s(x1 - 0.006, y0)));
    A.tegn(sti(s((x0 + x1) / 2, y0 + 0.07), s((x0 + x1) / 2, y1)), { h: 2.4, tone: -0.35 }, 0.004); // læg på midten
    for (const q of [-1, 1])
      A.stik(sti(s((x0 + x1) / 2 + q * 0.008, y0 + 0.07), s((x0 + x1) / 2 + q * 0.008, y1)), { tone: 0.12 });
    // klap med afskårne hjørner
    const K = form(
      s(x0 - 0.007, y0 - 0.006),
      s(x1 + 0.007, y0 - 0.006),
      s(x1 + 0.007, y0 + 0.052),
      s(x1 - 0.022, y0 + 0.078),
      s(x0 + 0.022, y0 + 0.078),
      s(x0 - 0.007, y0 + 0.052),
    );
    A.g.save();
    A.g.translate(0.001, 0.0065);
    A.tegn(K, { h: 1.5, tone: -0.62 });
    A.g.restore();
    A.tegn(K, { h: 7, tone: 0 });
    A.stik(
      sti(
        s(x0 - 0.001, y0),
        s(x0 - 0.001, y0 + 0.05),
        s(x0 + 0.024, y0 + 0.071),
        s(x1 - 0.024, y0 + 0.071),
        s(x1 + 0.001, y0 + 0.05),
        s(x1 + 0.001, y0),
      ),
    );
    A.stik(sti(s(x0 - 0.005, y0 + 0.002), s(x1 + 0.005, y0 + 0.002)), { to: [0, 0.007] });
    for (const x of [x0 + 0.03, x1 - 0.03]) {
      const T = new Path2D();
      T.arc(...s(x, y0 + 0.055), 0.0062, 0, 7);
      A.tegn(T, { h: 7.6, tone: -0.55 });
    }
    if (m.i === 0) maerke(A, ...s(x0 + 0.05, y0 + 0.028));
    // forstærket knæ
    for (const y of [0.35, 0.6]) A.soem(sti([m.om * 0.24, y], [m.om * 0.78, y + 0.012]), 0.0028);
    // baglomme
    A.soem(form(m.hofte(2.1, 0.07), m.hofte(2.75, 0.07), m.hofte(2.75, -0.05), m.hofte(2.1, -0.05)), 0.003);
  },
  linje(A, m) {
    benfolder(A, m, 0.8);
    linning(A, m, { stram: 1 });
    langsoemme(A, m, 0.1);
    // tynde lyse lynlåse skråt ned over låret, lange og reflekterende
    skraalyn(A, m.hofte(0.72, 0.09), [m.om * 0.24, 0.13], 0.95, 0.0058);
    skraalyn(A, [m.om * 0.47, 0.115], [m.om * 0.13, 0.335], 0.95, 0.0058);
    A.soem(
      kurve([
        m.hofte(0.45, m.waist - 0.05),
        [m.om * 0.56, 0.05],
        [m.om * 0.42, 0.3],
        [m.om * 0.36, 0.62],
        [m.om * 0.42, m.tot],
      ]),
      0.0028,
    );
    A.soem(
      kurve([
        m.hofte(2.4, m.waist - 0.05),
        [-m.om * 0.5, 0.05],
        [-m.om * 0.4, 0.3],
        [-m.om * 0.36, 0.62],
        [-m.om * 0.42, m.tot],
      ]),
      0.0028,
    );
    if (m.i === 1) {
      const [x, y] = m.hofte(0.5, m.waist - 0.05),
        D = new Path2D();
      D.arc(x, y + 0.01, 0.011, 0, PI);
      D.closePath();
      A.tegn(D, { h: 3.5, tone: 0.7 }, 0.0035);
    } else maerke(A, m.om * 0.24, 0.365, 0.026, 0.011);
    skraalyn(A, m.hofte(2.05, 0.075), m.hofte(2.8, 0.06), -0.7, 0.007);
  },
  panel(A, m) {
    benfolder(A, m, 0.75);
    linning(A, m, { stram: 1 });
    langsoemme(A, m);
    const o = m.om;
    // buet knæstykke fra ydersømmen over låret og ind på indersiden
    const top = [
        [0, 0.3],
        [o * 0.14, 0.262],
        [o * 0.4, 0.24],
        [o * 0.66, 0.262],
        [o * 0.86, 0.33],
      ],
      bund = [
        [o * 0.9, 0.56],
        [o * 0.72, 0.655],
        [o * 0.45, 0.69],
        [o * 0.18, 0.66],
        [0, 0.6],
      ];
    A.tegn(kurve([...top, ...bund], true), { h: 1.5 });
    for (const K of [top, bund]) {
      A.soem(kurve(K), 0.0036, -1.8);
      A.stik(kurve(K.map(([x, y]) => [x, y + (K === top ? 0.007 : -0.007)])), { to: [0, K === top ? 0.006 : -0.006] });
    }
    for (const [y, l] of [
      [0.42, 0.1],
      [0.475, 0.12],
      [0.53, 0.1],
    ])
      for (const x of [o * 0.06 + l / 2, o * 0.86 - l / 2]) A.soem(sti([x - l / 2, y], [x + l / 2, y + 0.004]), 0.0026); // læg, så knæet kan bøje
    // buede lommer foran
    for (const d of [0, 0.016])
      A.stik(
        kurve([
          m.hofte(0.42, m.waist - 0.05),
          m.hofte(0.5, 0.05),
          [o * 0.52 - d, 0.09],
          [o * 0.3 - d, 0.17 + d],
          [0, 0.19 + d],
        ]),
      );
    A.soem(
      kurve([m.hofte(0.45, m.waist - 0.05), m.hofte(0.53, 0.05), [o * 0.51, 0.088], [o * 0.29, 0.168], [0, 0.187]]),
      0.0034,
      -2,
    );
    A.soem(kurve([m.hofte(3.1, 0.06), m.hofte(2.5, 0.03), m.hofte(1.8, 0.05)]), 0.003);
    A.soem(
      kurve([
        [-o * 0.98, 0.34],
        [-o * 0.5, 0.29],
        [0, 0.32],
      ]),
      0.003,
    );
    if (m.i === 0) maerke(A, o * 0.2, 0.225, 0.013, 0.016);
  },
  scoop(A, m) {
    benfolder(A, m, 0.7);
    linning(A, m);
    langsoemme(A, m, 0.08);
    const o = m.om,
      k = m.kant;
    // slidpaneler: en lav kant hele vejen rundt, som går op med et rundt hjørne på indersiden, hvor skiene og støvlerne slider
    const top = Array.from({ length: 121 }, (_, j) => {
      const x = -o + (2 * o * j) / 120,
        q = Math.abs(x) / o;
      return [x, k(x) - (0.095 + 0.135 * Math.sqrt(1 - (1 - Math.min(1, Math.max(0, (q - 0.55) / 0.17))) ** 2))];
    });
    A.tegn(form(...top, [o, m.tot + 0.1], [-o, m.tot + 0.1]), { kant: 1, h: 0.9 });
    A.soem(sti(...top), 0.0036, -2);
    A.stik(sti(...top.map(([x, y]) => [x, y + 0.008])), { to: [0, 0.006], tone: 0.14 });
    skraalyn(A, m.hofte(0.7, 0.085), [o * 0.33, 0.115], -0.92, 0.0095);
    if (m.i === 0) skraalyn(A, [o * 0.52, 0.245], [o * 0.04, 0.31], -0.92, 0.0125);
    skraalyn(A, m.hofte(2.05, 0.075), m.hofte(2.8, 0.055), -0.92, 0.008);
  },
  jeans(A, m) {
    benfolder(A, m, 1.1);
    linning(A, m, { h: 0.04 });
    const o = m.om,
      t = 0.95;
    A.soem(sti([0.005, -0.2], [0.005, m.tot + 0.06]), 0.0036, -1.8);
    A.stik(sti([-0.003, -0.2], [-0.003, 0.16]), { tone: t });
    for (const s of [-1, 1]) {
      A.soem(sti([s * o * 0.985, 0], [s * o * 0.985, m.tot + 0.06]), 0.0036, -1.8);
      A.stik(sti([s * o * 0.955, 0], [s * o * 0.955, m.tot]), { tone: t });
    }
    const K = Array.from({ length: 33 }, (_, j) => -o + (2 * o * j) / 32);
    A.stik(sti(...K.map((x) => [x, k(x) - 0.016])), { tone: t });
    function k(x) {
      return m.kant(x);
    }
    // forlommer med møntlomme og nitter
    const L = [m.hofte(0.6, m.waist - 0.04), m.hofte(0.66, 0.06), m.hofte(0.9, 0.022), m.hofte(1.5, 0.015)];
    A.soem(kurve(L), 0.004, -2.4);
    for (const d of [0.006, 0.0125]) A.stik(kurve(L.map(([x, y]) => [x + d * 0.7, y + d])), { tone: t });
    if (m.i === 1) A.stik(sti(m.hofte(0.88, 0.075), m.hofte(1.25, 0.07)), { tone: t });
    for (const [a, y] of [
      [0.62, m.waist - 0.052],
      [1.42, 0.022],
    ]) {
      const N = new Path2D();
      N.arc(...m.hofte(a, y), 0.0048, 0, 7);
      A.tegn(N, { h: 3, tone: 0.85 });
    }
    // sadel og baglommer med parkens egen klo syet i
    A.soem(sti(m.hofte(1.58, 0.075), m.hofte(PI, 0.045)), 0.0034);
    A.stik(sti(m.hofte(1.58, 0.081), m.hofte(PI, 0.051)), { tone: t });
    const b = (u, v) => m.hofte(2.0 + u * 0.72, 0.028 - v * 0.16);
    A.tegn(form(b(0, 0), b(1, 0), b(1, 0.82), b(0.5, 1), b(0, 0.82)), { h: 1.6 });
    A.stik(form(b(0, 0), b(1, 0), b(1, 0.82), b(0.5, 1), b(0, 0.82)), { tone: t });
    A.stik(kurve([b(0.08, 0.5), b(0.32, 0.3), b(0.5, 0.46), b(0.68, 0.3), b(0.92, 0.5)]), { to: [0, 0.007], tone: t });
  },
  jogging(A, m) {
    benfolder(A, m, 1.15);
    const o = m.om,
      R = A.R;
    // elastik i livet: tætte lodrette rynker, og en snor med blanke ender
    for (let v = 0; v < PI; v += 0.045) A.fold(...m.hofte(v, m.waist - 0.03), PI / 2, 0.07, 0.013, 2.4);
    linning(A, m, { stropper: false, gylp: false, h: 0.045 });
    A.soem(sti(...[0, 0.5, 1].map((q) => m.hofte(0.0, m.waist - 0.045 - q * 0.2))), 0.003);
    const s = kurve([
      m.hofte(0.1, m.waist - 0.024),
      m.hofte(0.13, m.waist - 0.08),
      m.hofte(0.1, m.waist - 0.13),
      m.hofte(0.15, m.waist - (m.i ? 0.2 : 0.175)),
    ]);
    A.tegn(s, { tone: -0.5 }, 0.011);
    A.tegn(s, { h: 4, tone: 0.85 }, 0.0072);
    // skrå lomme i siden
    A.tegn(sti(m.hofte(0.85, m.waist - 0.05), m.hofte(1.42, -0.04)), { h: -2, tone: -0.5 }, 0.0055);
    A.stik(sti(m.hofte(0.78, m.waist - 0.052), m.hofte(1.35, -0.046)), { to: [0, 0.006] });
    A.soem(sti([0.004, 0.02], [0.004, m.tot]));
    for (const q of [-1, 1]) A.soem(sti([q * o, 0], [q * o, m.tot + 0.05]));
    // elastik ved foden
    for (let x = -o; x < o; x += 0.022 + R() * 0.012) A.fold(x, m.kant(x) - 0.055, PI / 2, 0.085, 0.017, 2.6);
    const K = Array.from({ length: 33 }, (_, j) => -o + (2 * o * j) / 32);
    A.stik(sti(...K.map((x) => [x, m.kant(x) - 0.034])), { to: [0, 0.012] });
    if (m.i === 0) maerke(A, o * 0.4, 0.2, 0.022, 0.018);
  },
};

// ------------------------------------------------------------------ samling
/** Mål, som både tegningen og shaderen bruger. */
export function maal(kind, o, sk) {
  const f = sk.fat / 1,
    fit = o.fit ?? 0.7;
  if (kind === 'jacket') {
    const T = TOPPE[o.type];
    return {
      W: (0.15 * f + T.w[0] + T.w[1] * fit) / sk.k,
      D: (0.1 * f + T.d[0] + T.d[1] * fit) / sk.k,
      r: (0.054 * f + T.aerme[1][0] + T.aerme[1][1] * fit) / sk.k,
      L: (sk.upper + sk.grip - 0.075) / sk.k,
      yH: -0.11 - (o.length ?? 0.06) / sk.k,
    };
  }
  const T = BUKSER[o.type],
    r = (T.laar[0] + 0.08 * (f - 1) + T.laar[1] * fit) / sk.k,
    tot = (sk.thigh + sk.shin + 0.055 + (o.length ?? 0)) / sk.k,
    W = (0.13 * f + 0.02 + 0.028 * fit) / sk.k,
    D = (0.09 * f + 0.028 + 0.03 * fit) / sk.k,
    // linningen sidder ind til kroppen (snit.js), så knap og stropper skal regnes ud fra det smalle mål foroven
    Wl = Math.min(W, (0.13 * f + 0.026) / sk.k),
    Dl = Math.min(D, (0.09 * f + 0.026) / sk.k),
    liv = (sk.toSpine1 + 0.055) / sk.k,
    om = PI * r;
  return {
    r,
    tot,
    om,
    waist: (sk.toSpine1 + 0.085) / sk.k,
    kant: (x) => tot - T.skraa * (r * Math.sin(x / r) + 0.012),
    // et sted på hoften: v = vinkel fra midten foran og udad, y = højde
    hofte: (v, y) => {
      const t = Math.max(0, Math.min(1, (y + 0.03) / (liv + 0.03))),
        l = t * t * (3 - 2 * t),
        x = (W + (Wl - W) * l) * Math.sin(v),
        foran = (D + (Dl - D) * l) * Math.cos(v);
      return [Math.atan2(foran, x - 0.092) * r, (x - 0.092) * 0.149 - (y + 0.06) * 0.989];
    },
  };
}

/** Tegner et stykke tøjs detaljer. Giver ét eller to lærreder: {krop, arm} eller {ben}. gl = lærreder, der kan bruges igen. */
export function tegnDetaljer(kind, o, sk, gl = {}, folder = true) {
  const m = maal(kind, o, sk),
    stil = { folder, stram: { denim: 0.9, bomuld: 0.45, fleece: 0.2, puffer: 1.5 }[o.fabric] ?? 1 };
  if (kind === 'jacket') {
    const A = new Ark(KROP.w, KROP.h, gl.krop),
      B = new Ark(ARM.w, ARM.h, gl.arm);
    Object.assign(A, stil);
    Object.assign(B, stil);
    A.g.save();
    A.rum(-PI * m.W, KROP.w / (2 * PI * m.W), KROP.y0, -KROP.h / KROP.l);
    OVER[o.type](A, m);
    A.g.restore();
    B.g.save();
    for (const i of [0, 1]) {
      B.rum(-PI * m.r, ARM.w / 2 / (2 * PI * m.r), 0, ARM.h / m.L, (i * ARM.w) / 2, ARM.w / 2);
      AERME[o.type](B, { ...m, i });
    }
    B.g.restore();
    return { krop: A.c, arm: B.c };
  }
  const A = new Ark(BEN.w, BEN.h, gl.ben);
  Object.assign(A, stil);
  A.g.save();
  for (const i of [0, 1]) {
    A.rum(-m.om, BEN.w / 2 / (2 * m.om), BEN.t0, BEN.h / BEN.l, (i * BEN.w) / 2, BEN.w / 2);
    NEDE[o.type](A, { ...m, i });
  }
  A.g.restore();
  return { ben: A.c };
}
/** Lærred til tekstur: rene tal, gentages på tværs (hele vejen rundt), men ikke på langs. */
export function tekstur(c) {
  const t = new CanvasTexture(c);
  t.colorSpace = NoColorSpace;
  t.wrapS = RepeatWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.anisotropy = 8;
  t.flipY = false;
  return t;
}

/** Til tests/toejark.mjs. */
export function ark(kun) {
  const sk = makeSkeleton({ height: 1.78, weight: 75, arms: 1, legs: 1 }),
    ud = {};
  for (const t of Object.keys(TOPPE))
    if (!kun || kun.includes(t)) ud[t] = () => tegnDetaljer('jacket', { type: t, fit: 1.1, length: 0.08 }, sk);
  for (const t of Object.keys(BUKSER))
    if (!kun || kun.includes(t)) ud[t] = () => tegnDetaljer('pants', { type: t, fit: 1.1, length: 0.06 }, sk);
  return ud;
}
