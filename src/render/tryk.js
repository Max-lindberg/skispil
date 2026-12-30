import { CanvasTexture, NoColorSpace, SRGBColorSpace } from 'three';
import { krabbe as maerke } from './logo.js';
import { relief } from './vaev.js';

/**
 * Trykkene på bryst og ryg. Alt er parkens egne tegninger: krabben, bogstaverne, tuschen og lyset.
 * Hvert motiv tegnes to gange: farven for sig, og en maske med hvor det dækker (rød), hvor højt det står (grøn), og hvor lodden det er (blå).
 * Så kan frotté-bogstaver være tykke og bløde, mens et serigrafisk tryk ligger fladt i stoffet.
 */
export const MOTIVER = {
  ingen: 'None',
  lille: 'Small logo',
  bue: 'Arched terry',
  gotisk: 'Gothic',
  graffiti: 'Marker pen',
  billede: 'Picture letter',
  lys: 'Night light',
  krabbe: 'The crab',
  lyn: 'Vintage',
};
const N = 1024,
  PI = Math.PI;

const lum = (h) => {
  const n = parseInt(h.slice(1), 16),
    q = (v) => (v / 255) ** 2.2;
  return 0.21 * q(n >> 16) + 0.72 * q((n >> 8) & 255) + 0.07 * q(n & 255);
};
const tilfaeldig = (s) => () => ((s = (s * 16807) % 2147483647) & 0xffffff) / 16777216;

/** To lærreder, der tegnes på samtidig. Enheden er halv bredde: x fra -1 til 1, y fra -asp til asp nedad. */
class Flade {
  constructor(F, M, x0, asp) {
    this.F = F;
    this.M = M;
    this.asp = asp;
    for (const g of [F, M]) {
      g.restore();
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      g.beginPath();
      g.rect(x0, 0, N, N);
      g.clip();
      g.clearRect(x0, 0, N, N);
      g.setTransform(N / 2, 0, 0, N / 2 / asp, x0 + N / 2, N / 2);
      g.lineJoin = 'round';
      g.lineCap = 'butt';
    }
    M.fillStyle = '#000';
    M.fillRect(-1, -asp, 2, 2 * asp);
  }
  /** Farven uden om motivet. Den ses ikke, men grafikkortet blander den ind i kanten på afstand. */
  bund(farve) {
    this.F.fillStyle = farve;
    this.F.fillRect(-1, -this.asp, 2, 2 * this.asp);
    return this;
  }
  begge(fn) {
    for (const g of [this.F, this.M]) {
      g.save();
      fn(g);
    }
    return () => {
      this.F.restore();
      this.M.restore();
    };
  }
  #m(h, f, a) {
    this.M.globalAlpha = a;
    this.M.fillStyle = this.M.strokeStyle = `rgb(255,${Math.round(h * 255)},${Math.round(f * 255)})`;
  }
  fyld(p, farve, { h = 0.05, f = 0, a = 1, regel = 'nonzero' } = {}) {
    this.F.fillStyle = farve;
    this.F.fill(p, regel);
    this.#m(h, f, a);
    this.M.fill(p, regel);
    this.M.globalAlpha = 1;
  }
  streg(p, farve, b, { h = 0.05, f = 0, a = 1 } = {}) {
    this.F.strokeStyle = farve;
    this.#m(h, f, a);
    for (const g of [this.F, this.M]) {
      g.lineWidth = b;
      g.stroke(p);
    }
    this.M.globalAlpha = 1;
  }
  /** Et frotté-bogstav: to lag filt nederst og garnet ovenpå, højest på midten. */
  frotte(p, farve, kant, kant2, { filt = 0.034, yder = 0.034 } = {}) {
    if (yder) this.streg(p, kant2, (filt + yder) * 2, { h: 0.16 });
    this.streg(p, kant, filt * 2, { h: 0.3 });
    this.fyld(p, farve, { h: 1, f: 1, regel: 'evenodd' });
    const g = this.M;
    g.save();
    g.clip(p, 'evenodd');
    for (let i = 7; i > 0; i--) {
      g.strokeStyle = `rgb(255,${Math.round((0.4 + 0.6 * Math.sin((i / 7) * 1.5708)) * 255)},255)`;
      g.lineWidth = 0.0125 * i;
      g.stroke(p);
    }
    g.restore();
  }
}

/** Parkens krabbe fra logo.js på begge lærreder. s = halv bredde, h = hvor højt den står fra stoffet, udgave som i logo.js. */
function krabbe(T, x, y, s, farve, { kant = null, b = 0.02, h = 0.1, udgave = 'krabbe' } = {}) {
  const e = (b / s) * 580; // logoet er tegnet med 580 enheder til hver side
  maerke(T.F, x, y, s * 2, { krop: farve, bag: kant ?? undefined, kant: e }, udgave);
  if (T.M)
    maerke(
      T.M,
      x,
      y,
      s * 2,
      {
        krop: `rgb(255,${Math.round(h * 255)},0)`,
        bag: kant ? `rgb(255,${Math.round(h * 160)},0)` : undefined,
        kant: e,
      },
      udgave,
    );
}

// ------------------------------------------------------------------ bogstaver
/** Kraftige skolebogstaver med fødder, tegnet på et net på 10 × 14. Første omrids er yderkanten, resten er huller. */
const SKOLE = {
  C: [
    [
      2, 0, 8, 0, 10, 2, 10, 5.2, 6.8, 5.2, 6.8, 3.7, 6.2, 3.1, 3.9, 3.1, 3.2, 3.8, 3.2, 10.2, 3.9, 10.9, 6.2, 10.9,
      6.8, 10.3, 6.8, 8.8, 10, 8.8, 10, 12, 8, 14, 2, 14, 0, 12, 0, 2,
    ],
  ],
  R: [
    [
      0, 0, 7.8, 0, 9.9, 2.1, 9.9, 6, 8.3, 7.8, 9.9, 11, 10.7, 11, 10.7, 14, 7.3, 14, 5, 8.7, 4.3, 8.7, 4.3, 11, 5.2,
      11, 5.2, 14, 0, 14, 0, 11, 1.1, 11, 1.1, 3, 0, 3,
    ],
    [4.3, 3, 6.2, 3, 6.7, 3.5, 6.7, 5.2, 6.2, 5.7, 4.3, 5.7],
  ],
  A: [
    [
      3, 0, 7.4, 0, 9.7, 11, 10.6, 11, 10.6, 14, 6, 14, 6, 11, 6.7, 11, 6.45, 9.7, 3.95, 9.7, 3.7, 11, 4.4, 11, 4.4, 14,
      -0.2, 14, -0.2, 11, 0.7, 11,
    ],
    [5.2, 3.4, 5.95, 7.1, 4.45, 7.1],
  ],
  B: [
    [0, 0, 7.7, 0, 9.7, 2, 9.7, 5.2, 8.4, 6.8, 10, 8.4, 10, 12, 8, 14, 0, 14, 0, 11, 1.1, 11, 1.1, 3, 0, 3],
    [4.3, 2.9, 6.1, 2.9, 6.5, 3.3, 6.5, 5, 6.1, 5.4, 4.3, 5.4],
    [4.3, 8.2, 6.4, 8.2, 6.8, 8.6, 6.8, 10.7, 6.4, 11.1, 4.3, 11.1],
  ],
  P: [
    [
      0, 0, 7.8, 0, 10, 2.2, 10, 6.6, 7.8, 8.8, 4.3, 8.8, 4.3, 11, 5.4, 11, 5.4, 14, 0, 14, 0, 11, 1.1, 11, 1.1, 3, 0,
      3,
    ],
    [4.3, 3, 6.3, 3, 6.8, 3.5, 6.8, 5.3, 6.3, 5.8, 4.3, 5.8],
  ],
  K: [
    [
      0, 0, 5.2, 0, 5.2, 3, 4.3, 3, 4.3, 5.1, 6.4, 3, 5.8, 3, 5.8, 0, 10.5, 0, 10.5, 3, 9.8, 3, 7, 6.3, 9.7, 11, 10.7,
      11, 10.7, 14, 6.6, 14, 4.8, 9, 4.3, 9.6, 4.3, 11, 5.2, 11, 5.2, 14, 0, 14, 0, 11, 1.1, 11, 1.1, 3, 0, 3,
    ],
  ],
};
/** Et bogstav, hvor hvert punkt flyttes af en funktion. Lange kanter deles op, så de kan bue. */
function bogstav(c, flyt) {
  const p = new Path2D();
  for (const L of SKOLE[c]) {
    const n = L.length / 2;
    for (let i = 0; i < n; i++) {
      const [ax, ay, bx, by] = [L[i * 2], L[i * 2 + 1], L[((i + 1) % n) * 2], L[((i + 1) % n) * 2 + 1]],
        d = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 1.6));
      for (let j = 0; j < d; j++) {
        const q = flyt((ax + ((bx - ax) * j) / d) / 10, (ay + ((by - ay) * j) / d) / 14);
        if (i || j) p.lineTo(...q);
        else p.moveTo(...q);
      }
    }
    p.closePath();
  }
  return p;
}
/** Et ord i en bue. r = buens radius, midt = hvor langt oppe midten ligger, hoej = bogstavernes højde, og de vokser ud mod enderne. */
function iBue(ord, { r, y, b, h, luft = 0.1, voks = 0.12 }) {
  const n = ord.length,
    tot = n * b + (n - 1) * luft * b;
  return [...ord].map((c, i) => {
    const x0 = -tot / 2 + i * b * (1 + luft);
    return bogstav(c, (u, v) => {
      const x = x0 + u * b,
        a = x / r,
        H = h * (1 + voks * (Math.abs(x) / (tot / 2)) ** 2),
        R = r + (0.5 - v) * H;
      return [Math.sin(a) * R, y + r - Math.cos(a) * R];
    });
  });
}

/** Bred pen: en flad spids i fast vinkel, som i gotisk skrift. Strøget bliver tykt og tyndt af sig selv. */
function pen(P, bredde, vinkel, tyk = 0.012) {
  const q = new Path2D(),
    nx = Math.cos(vinkel) * bredde * 0.5,
    ny = -Math.sin(vinkel) * bredde * 0.5,
    e = tyk / 2;
  for (let i = 0; i < P.length - 1; i++) {
    const [ax, ay] = P[i],
      [bx, by] = P[i + 1],
      h = new Path2D(),
      Q = [
        [ax - nx, ay - ny - e],
        [ax + nx, ay + ny - e],
        [ax - nx, ay - ny + e],
        [ax + nx, ay + ny + e],
        [bx - nx, by - ny - e],
        [bx + nx, by + ny - e],
        [bx - nx, by - ny + e],
        [bx + nx, by + ny + e],
      ];
    // omridset om de to spidser
    Q.sort((p, r) => p[0] - r[0] || p[1] - r[1]);
    const kryds = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
      halv = (L) =>
        L.reduce((H, p) => {
          while (H.length > 1 && kryds(H.at(-2), H.at(-1), p) <= 0) H.pop();
          H.push(p);
          return H;
        }, []),
      H = [...halv(Q).slice(0, -1), ...halv(Q.slice().reverse()).slice(0, -1)];
    H.forEach((p, j) => (j ? h.lineTo(...p) : h.moveTo(...p)));
    h.closePath();
    q.addPath(h);
  }
  return q;
}
/** Tætte punkter på en blød kurve gennem nogle få. */
function glat(P, n = 14) {
  const ud = [];
  for (let i = 0; i < P.length - 1; i++) {
    const [a, b, c, d] = [P[Math.max(0, i - 1)], P[i], P[i + 1], P[Math.min(P.length - 1, i + 2)]];
    for (let j = 0; j < n; j++) {
      const t = j / n;
      ud.push(
        [0, 1].map(
          (k) =>
            0.5 *
            (2 * b[k] +
              (c[k] - a[k]) * t +
              (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
              (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3),
        ),
      );
    }
  }
  ud.push(P.at(-1));
  return ud;
}
const rude = (x, y, s) => {
  const p = new Path2D();
  p.moveTo(x, y - s);
  p.lineTo(x + s * 0.72, y);
  p.lineTo(x, y + s);
  p.lineTo(x - s * 0.72, y);
  p.closePath();
  return p;
};

// ------------------------------------------------------------------ motiver
/** plads(type, foran) = midte, bredde og højde i meter på kroppen. tegn(T, farver, foran). */
const TEGN = {
  bue: {
    plads: (t, foran) =>
      foran ? [0, 0.246, 0.36, 0.3] : t === 'hoodie' ? [0, 0.095, 0.38, 0.3167] : [0, 0.235, 0.38, 0.3167],
    tegn(T, { blaek, kant, kant2 }, foran, lynlaas) {
      T.bund(kant2);
      // midt for sidder lynlåsen, så der er lidt luft mellem de to midterste bogstaver
      const L = iBue('CRAB', { r: 1.75, y: -0.42, b: 0.37, h: 0.62, luft: lynlaas ? 0.16 : 0.1, voks: 0.16 });
      for (const p of L) T.streg(p, kant2, 0.13, { h: 0.16 });
      for (const p of L) T.frotte(p, blaek, kant, kant2, { filt: 0.032, yder: 0 });
      const U = iBue('PARK', { r: 9, y: 0.21, b: 0.17, h: 0.24, luft: lynlaas ? 0.42 : 0.36, voks: 0 });
      for (const p of U) {
        T.streg(p, kant2, 0.05, { h: 0.12 });
        T.fyld(p, blaek, { h: 0.3, regel: 'evenodd' });
      }
      for (const s of [-1, 1])
        krabbe(T, s * 0.68, 0.36, 0.125, blaek, { h: 0.3, kant: kant2, b: 0.028, udgave: 'lille' });
    },
  },
  gotisk: {
    plads: (t, foran) => (foran ? [-0.098, 0.27, 0.13, 0.15] : [0, t === 'hoodie' ? 0.1 : 0.235, 0.27, 0.3115]),
    tegn(T, { blaek }, foran) {
      T.bund(blaek);
      const a = 0.72,
        b = 0.27,
        s = (P, w = b, o = {}) => T.fyld(pen(glat(P), w, a), blaek, { h: 0.34, ...o });
      // et stort C med dobbelt ryg, som en skriver ville have tegnet det
      s([
        [0.1, -0.86],
        [-0.34, -0.72],
        [-0.6, -0.36],
        [-0.66, 0.06],
        [-0.56, 0.46],
        [-0.26, 0.76],
        [0.14, 0.84],
        [0.46, 0.68],
        [0.68, 0.42],
      ]);
      s(
        [
          [-0.14, -0.74],
          [0.12, -0.62],
          [0.36, -0.74],
          [0.62, -0.86],
        ],
        0.25,
      );
      s(
        [
          [0.56, -0.8],
          [0.6, -0.56],
          [0.54, -0.36],
        ],
        0.17,
      );
      s(
        [
          [-0.16, -0.52],
          [-0.12, -0.1],
          [-0.18, 0.44],
        ],
        0.12,
      );
      s(
        [
          [0.06, -0.46],
          [0.1, -0.1],
          [0.04, 0.5],
        ],
        0.035,
      );
      for (const [x, y, r] of [
        [-0.14, -0.02, 0.1],
        [0.07, 0.0, 0.055],
        [-0.93, -0.1, 0.075],
        [-0.91, 0.24, 0.06],
      ])
        T.fyld(rude(x, y, r), blaek, { h: 0.34 });
      s(
        [
          [-0.88, -0.42],
          [-0.76, -0.24],
          [-0.88, 0.04],
        ],
        0.05,
      );
      s(
        [
          [0.68, 0.42],
          [0.8, 0.2],
          [0.72, 0.06],
        ],
        0.04,
      );
      // kloen: C'ets ende bider sammen om en lille rude
      T.fyld(rude(0.52, 0.02, 0.1), blaek, { h: 0.34 });
    },
  },
  graffiti: {
    plads: (t, foran) =>
      foran
        ? t === 'hoodie'
          ? [0, 0.235, 0.34, 0.255]
          : [0, 0.215, 0.34, 0.255]
        : t === 'hoodie'
          ? [0, 0.1, 0.4, 0.3]
          : [0, 0.215, 0.41, 0.3075],
    tegn(T, { tusch }) {
      T.bund(tusch);
      const R = tilfaeldig(77),
        BOG = {
          C: [
            [
              [0.92, 0.2],
              [0.55, -0.02],
              [0.12, 0.34],
              [0.1, 0.78],
              [0.46, 1.02],
              [0.98, 0.78],
            ],
          ],
          R: [
            [
              [0.2, -0.04],
              [0.16, 0.5],
              [0.06, 1.08],
            ],
            [
              [-0.1, 0.14],
              [0.5, -0.06],
              [0.88, 0.16],
              [0.6, 0.44],
              [0.14, 0.54],
            ],
            [
              [0.3, 0.5],
              [0.62, 0.78],
              [1.06, 1.02],
            ],
          ],
          A: [
            [
              [-0.06, 1.06],
              [0.26, 0.48],
              [0.52, -0.08],
              [0.66, 0.46],
              [0.9, 1.1],
            ],
            [
              [0.04, 0.72],
              [0.5, 0.62],
              [1.06, 0.6],
            ],
          ],
          B: [
            [
              [0.18, -0.06],
              [0.12, 1.04],
            ],
            [
              [-0.08, 0.1],
              [0.5, -0.04],
              [0.8, 0.16],
              [0.56, 0.42],
              [0.16, 0.5],
              [0.72, 0.52],
              [0.94, 0.78],
              [0.56, 1.02],
              [-0.06, 1.04],
            ],
          ],
          P: [
            [
              [0.22, -0.06],
              [0.16, 0.6],
              [0.04, 1.2],
            ],
            [
              [-0.12, 0.16],
              [0.44, -0.06],
              [0.92, 0.12],
              [0.74, 0.46],
              [0.12, 0.62],
            ],
          ],
          K: [
            [
              [0.18, -0.12],
              [0.08, 1.06],
            ],
            [
              [0.98, -0.1],
              [0.5, 0.36],
              [0.14, 0.56],
              [0.6, 0.74],
              [1.16, 1.14],
            ],
          ],
        },
        slut = T.begge((g) => {
          g.rotate(-0.09);
          g.scale(0.86, 0.86);
          g.translate(-0.04, 0);
        }),
        drop = [];
      const ord = (o, x, y, b, h, luft) =>
        [...o].forEach((c, i) => {
          const X = x + i * (b + luft),
            Y = y + (R() - 0.5) * 0.05;
          for (const S of BOG[c]) {
            const P = glat(
              S.map(([u, v]) => [X + u * b + (1 - v) * 0.07, Y + v * h]),
              12,
            );
            T.fyld(pen(P, 0.105, 0.62, 0.05), tusch, { h: 0.03, a: 0.97 });
            const [ex, ey] = P.at(-1);
            if (R() < 0.42 && ey > Y + h * 0.7) drop.push([ex - 0.01, ey, 0.05 + R() * 0.2]);
          }
        });
      ord('CRAB', -0.84, -0.62, 0.36, 0.52, 0.09);
      ord('PARK', -0.72, 0.07, 0.36, 0.52, 0.09);
      // streg under og en lille krabbe tegnet i ét træk
      T.fyld(
        pen(
          glat([
            [-0.8, 0.74],
            [-0.2, 0.66],
            [0.5, 0.69],
            [0.92, 0.6],
            [0.55, 0.72],
          ]),
          0.07,
          0.7,
          0.03,
        ),
        tusch,
        { a: 0.95 },
      );
      for (const [x, y, l] of drop) {
        const p = new Path2D();
        p.roundRect(x - 0.011, y, 0.022, l, 0.011);
        p.arc(x, y + l, 0.016, 0, 7);
        T.fyld(p, tusch, { a: 0.95 });
      }
      for (let i = 0; i < 34; i++) {
        const p = new Path2D();
        p.arc((R() * 2 - 1) * 0.92, (R() * 2 - 1) * 0.66, 0.003 + R() ** 3 * 0.016, 0, 7);
        T.fyld(p, tusch, { a: 0.9 });
      }
      slut();
      // tør tusch: fine revner i farven på langs af strøget
      const g = T.M;
      g.save();
      g.globalCompositeOperation = 'multiply';
      for (let i = 0; i < 420; i++) {
        g.strokeStyle = `rgba(0,0,0,${0.06 + R() * 0.2})`;
        g.lineWidth = 0.001 + R() * 0.0028;
        const x = R() * 2 - 1,
          y = (R() * 2 - 1) * 0.75,
          l = 0.03 + R() * 0.12;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + l * 0.75, y - l * 0.62);
        g.stroke();
      }
      g.restore();
    },
  },
  billede: {
    plads: (t, foran) => (foran ? [0, 0.22, 0.27, 0.29] : [0, t === 'hoodie' ? 0.09 : 0.22, 0.31, 0.333]),
    tegn(T, { rand }) {
      T.bund(rand);
      const R = tilfaeldig(5),
        p = bogstav('P', (u, v) => [(u - 0.48) * 1.28 + (0.5 - v) * 0.42, (v - 0.5) * 1.78]);
      T.streg(p, rand, 0.075, { h: 0.08 });
      T.fyld(p, '#223', { h: 0.05, regel: 'evenodd' });
      const g = T.F;
      g.save();
      g.clip(p, 'evenodd');
      // morgen over parken: himmel, sol, tre fjelde, graner og et skred af sne
      let q = g.createLinearGradient(0, -1, 0, 0.75);
      for (const [a, c] of [
        [0, '#243a74'],
        [0.34, '#7a6fa8'],
        [0.55, '#f0a27c'],
        [0.68, '#ffd9a0'],
        [1, '#fff2dc'],
      ])
        q.addColorStop(a, c);
      g.fillStyle = q;
      g.fillRect(-1, -1, 2, 2);
      q = g.createRadialGradient(0.3, -0.08, 0, 0.3, -0.08, 0.5);
      q.addColorStop(0, 'rgba(255,250,225,1)');
      q.addColorStop(0.2, 'rgba(255,236,180,.85)');
      q.addColorStop(1, 'rgba(255,190,120,0)');
      g.fillStyle = q;
      g.fillRect(-1, -1, 2, 2);
      const ryg = (y, a, f, s, c) => {
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(-1, 1);
        for (let i = 0; i <= 60; i++) {
          const x = -1 + i / 30;
          g.lineTo(
            x,
            y - a * Math.abs(Math.sin(x * f + s)) - a * 0.35 * Math.abs(Math.sin(x * f * 2.7 + s * 2)) - R() * a * 0.06,
          );
        }
        g.lineTo(1, 1);
        g.fill();
      };
      ryg(0.12, 0.36, 2.3, 0.6, '#8d7fae');
      ryg(0.3, 0.42, 2.9, 2.1, '#dfe6f3');
      ryg(0.42, 0.34, 3.7, 1.2, '#4a5f92');
      ryg(0.62, 0.2, 2.1, 0.4, '#f4f7fc');
      for (let i = 0; i < 46; i++) {
        const x = R() * 2 - 1,
          y = 0.56 + R() * 0.3,
          h = 0.05 + R() * 0.08;
        g.fillStyle = R() < 0.5 ? '#1d2c3d' : '#2b3f52';
        g.beginPath();
        g.moveTo(x, y - h);
        g.lineTo(x + h * 0.32, y);
        g.lineTo(x - h * 0.32, y);
        g.fill();
      }
      for (let i = 0; i < 90; i++) {
        const a = R() * 6.28,
          d = R() ** 0.6 * 0.42,
          r = 0.03 + R() * 0.09;
        q = g.createRadialGradient(
          -0.22 + Math.cos(a) * d,
          0.5 + Math.sin(a) * d * 0.5,
          0,
          -0.22 + Math.cos(a) * d,
          0.5 + Math.sin(a) * d * 0.5,
          r,
        );
        q.addColorStop(0, 'rgba(255,255,255,.62)');
        q.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = q;
        g.fillRect(-1, -1, 2, 2);
      }
      g.restore();
      krabbe({ F: g, M: null }, -0.38, 0.8, 0.085, rand, { udgave: 'lille' });
    },
  },
  lys: {
    plads: (t, foran) => (foran ? [0, 0.105, 0.47, 0.61] : [0, 0.16, 0.44, 0.48]),
    tegn(T, _f, foran) {
      const A = T.asp,
        g = T.F,
        R = tilfaeldig(31),
        cy = -0.2;
      T.bund('#03060d');
      let q = g.createRadialGradient(0, cy, 0, 0, cy, 1.35);
      for (const [a, c] of [
        [0, '#e9fbff'],
        [0.1, '#a9e6ff'],
        [0.22, '#45b2ff'],
        [0.42, '#1163e0'],
        [0.66, '#07277c'],
        [0.88, '#030c2a'],
        [1, '#03060d'],
      ])
        q.addColorStop(a, c);
      g.fillStyle = q;
      g.fillRect(-1, -A, 2, 2 * A);
      // lysstråler ud fra midten og fra to projektører
      g.save();
      g.globalCompositeOperation = 'screen';
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * 6.283 + R() * 0.14,
          b = 0.02 + R() * 0.05;
        q = g.createRadialGradient(0, cy, 0.1, 0, cy, 1.2);
        q.addColorStop(0, `rgba(150,215,255,${0.1 + R() * 0.2})`);
        q.addColorStop(1, 'rgba(60,130,255,0)');
        g.fillStyle = q;
        g.beginPath();
        g.moveTo(0, cy);
        g.lineTo(Math.cos(a - b) * 1.7, cy + Math.sin(a - b) * 1.7);
        g.lineTo(Math.cos(a + b) * 1.7, cy + Math.sin(a + b) * 1.7);
        g.fill();
      }
      for (const s of [-1, 1]) {
        q = g.createRadialGradient(s * 0.74, -0.86, 0, s * 0.74, -0.86, 1.6);
        q.addColorStop(0, 'rgba(215,243,255,.95)');
        q.addColorStop(0.25, 'rgba(110,190,255,.42)');
        q.addColorStop(1, 'rgba(30,90,255,0)');
        g.fillStyle = q;
        g.beginPath();
        g.moveTo(s * 0.74, -0.86);
        g.lineTo(s * -0.2, 1.1);
        g.lineTo(s * 0.62, 1.2);
        g.fill();
      }
      g.restore();
      const mork = { F: g, M: null };
      // kæmpekrabben rejser sig bag bakken
      krabbe(mork, 0, 0.0, 0.8, '#020817', { kant: '#7fd6ff', b: 0.011 });
      // master
      g.strokeStyle = '#01040b';
      g.fillStyle = '#01040b';
      for (const s of [-1, 1]) {
        g.lineWidth = 0.026;
        g.beginPath();
        g.moveTo(s * 0.78, A);
        g.lineTo(s * 0.76, -0.9);
        g.stroke();
        g.fillRect(s * 0.74 - 0.1, -0.97, 0.2, 0.075);
        g.save();
        g.fillStyle = '#eafaff';
        for (const x of [-0.072, -0.024, 0.024, 0.072]) {
          g.beginPath();
          g.arc(s * 0.74 + x, -0.905, 0.02, 0, 7);
          g.fill();
        }
        g.restore();
      }
      // bakken med hoppet og kanten af lys
      const bakke = (P, c, k) => {
        g.beginPath();
        g.moveTo(-1, A);
        for (const [x, y] of glat(P, 10)) g.lineTo(x, y);
        g.lineTo(1, A);
        g.closePath();
        g.fillStyle = c;
        g.fill();
        g.strokeStyle = k;
        g.lineWidth = 0.013;
        g.beginPath();
        for (const [x, y] of glat(P, 10)) g.lineTo(x, y);
        g.stroke();
      };
      bakke(
        [
          [-1.05, 0.62],
          [-0.6, 0.66],
          [-0.1, 0.6],
          [0.4, 0.68],
          [1.05, 0.58],
        ],
        '#0a2f86',
        'rgba(150,215,255,.55)',
      );
      bakke(
        [
          [-1.05, 0.8],
          [-0.66, 0.86],
          [-0.4, 0.82],
          [-0.22, 0.68],
          [-0.13, 0.56],
          [-0.11, 0.6],
          [-0.1, 0.92],
          [0.3, 0.95],
          [1.05, 0.8],
        ],
        '#04102f',
        'rgba(170,228,255,.9)',
      );
      // skiløberen midt i et greb, foran lyset
      g.save();
      g.translate(0.05, -0.66);
      g.rotate(-0.42);
      g.scale(0.2, 0.2);
      g.fillStyle = g.strokeStyle = '#010511';
      g.lineCap = 'round';
      const lem = (b, ...P) => {
        g.lineWidth = b;
        g.beginPath();
        P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.stroke();
      };
      lem(0.3, [0, -0.35], [-0.08, 0.1]);
      lem(0.26, [-0.06, 0.12], [0.42, 0.22], [0.22, 0.66]);
      lem(0.26, [-0.1, 0.14], [0.2, 0.42], [-0.12, 0.74]);
      lem(0.13, [0.02, -0.36], [0.44, -0.02], [0.36, 0.62]);
      lem(0.13, [-0.02, -0.36], [-0.5, -0.5], [-0.86, -0.86]);
      lem(0.075, [-0.8, 0.5], [0.24, 0.78], [1.1, 0.86], [1.22, 0.78]);
      lem(0.075, [-1.02, 0.68], [-0.08, 0.92], [0.8, 1.02], [0.92, 0.94]);
      g.beginPath();
      g.arc(0.08, -0.68, 0.2, 0, 7);
      g.fill();
      g.restore();
      // sne i lyset
      for (let i = 0; i < 240; i++) {
        const r = 0.002 + R() ** 3 * 0.011;
        g.fillStyle = `rgba(214,242,255,${0.25 + R() * 0.7})`;
        g.beginPath();
        g.arc(R() * 2 - 1, (R() * 2 - 1) * A, r, 0, 7);
        g.fill();
      }
      // motivet dækker hele brystet og glider ud i det sorte stof i siderne og foroven
      const m = T.M,
        I = 40;
      m.save();
      for (let i = 0; i < I; i++) {
        const t = i / (I - 1);
        m.globalAlpha = 0.14;
        m.fillStyle = 'rgb(255,0,0)';
        m.beginPath();
        m.roundRect(
          -0.99 + t * 0.2,
          -A * (0.99 - t * 0.13),
          1.98 - t * 0.4,
          A * (1.98 - t * (foran ? 0.14 : 0.26)),
          0.16,
        );
        m.fill();
      }
      m.restore();
    },
  },
  krabbe: {
    plads: (t, foran) => (foran ? [0, 0.225, 0.26, 0.26] : [0, t === 'hoodie' ? 0.095 : 0.225, 0.33, 0.33]),
    tegn(T, { blaek }) {
      T.bund(blaek);
      krabbe(T, 0, 0, 0.9, blaek, { h: 0.12, udgave: 'samlet' });
    },
  },
  lille: {
    // ved halsen på en trøje, på venstre bryst når der er lynlås
    plads: (t, foran) =>
      foran
        ? t === 'hoodie'
          ? [-0.095, 0.275, 0.062, 0.062]
          : t === 'jakke'
            ? [0.092, 0.33, 0.06, 0.06]
            : [0, 0.372, 0.05, 0.05]
        : [0, t === 'hoodie' ? 0.19 : 0.355, 0.075, 0.075],
    tegn(T, { blaek }) {
      T.bund(blaek);
      krabbe(T, 0, -0.14, 0.8, blaek, { h: 0.5, udgave: 'lille' });
      krabbe(T, 0, 0.82, 0.8, blaek, { h: 0.4, udgave: 'ord' });
    },
  },
};

/** Farverne til et tryk ud fra stoffets farve: lyst på mørkt og mørkt på lyst. Spilleren kan vælge sin egen. */
export function trykFarver(o) {
  const lys = lum(o.c1) > 0.22;
  return {
    blaek: o.tryk ?? (lys ? '#17181c' : '#ece8de'),
    kant: o.trykKant ?? (lys ? '#f3f0e8' : '#1b1c20'),
    kant2: o.trykKant2 ?? (lys ? '#c98f98' : '#b9b4a8'),
    tusch: o.tryk ?? (lys ? '#2536a8' : '#dfe6ff'),
    rand: o.tryk ?? '#c4262c',
  };
}

const laerred = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.save();
  return g;
};
/** Trykkets relief ud fra tegningen M. En anden spillers tryk er tegnet i hans tråd, og skærmen regner relieffet (anden.js). */
export const trykRelief = (r, t, til) => relief(r, t, 1, 0.0046, til, true);
/** Bryst og ryg på ét ark. Kun den halvdel, der har ændret sig, tegnes om. */
export class Tryk {
  constructor() {
    this.F = laerred(N * 2, N);
    this.M = laerred(N * 2, N);
    this.tF = new CanvasTexture(this.F.canvas);
    this.tM = new CanvasTexture(this.M.canvas);
    this.tF.colorSpace = SRGBColorSpace;
    this.tM.colorSpace = NoColorSpace;
    for (const t of [this.tF, this.tM]) {
      t.flipY = false;
      t.anisotropy = 8;
    }
    this.nu = ['', ''];
  }
  saet(o, u, r) {
    u.uTrykF.value = this.tF;
    let ny = !this.rel;
    const f = trykFarver(o);
    [
      ['bryst', u.uBryst],
      ['ryg', u.uRyg],
    ].forEach(([sted, felt], i) => {
      const m = TEGN[o[sted]];
      if (!m) return void felt.value.set(0, 0, 0, 0);
      const [x, y, b, h] = m.plads(o.type, !i),
        noegle = [o[sted], o.type, ...Object.values(f)].join();
      felt.value.set(x, y, 1 / b, 1 / h);
      if (this.nu[i] === noegle) return;
      this.nu[i] = noegle;
      m.tegn(new Flade(this.F, this.M, i * N, h / b), f, !i, o.type === 'hoodie' && !i);
      this.tF.needsUpdate = this.tM.needsUpdate = ny = true;
    });
    if (ny && r) this.rel = trykRelief(r, this.tM, this.rel);
    u.uTrykN.value = this.rel?.texture ?? null;
  }
}

/** Til tests/toejark.mjs: hvert motiv på lyst og mørkt stof, foran og bagpå. */
export function ark(kun) {
  const ud = {};
  for (const n of Object.keys(TEGN)) {
    if (kun && !kun.includes(n)) continue;
    for (const [s, c1] of [
      ['lys', '#d8d5cd'],
      ['mørk', '#17181b'],
    ])
      ud[`${n} ${s}`] = () => {
        const F = laerred(N, N),
          M = laerred(N, N),
          f = trykFarver({ c1 }),
          [, , b, h] = TEGN[n].plads('hoodie', s === 'lys');
        TEGN[n].tegn(new Flade(F, M, 0, h / b), f, s === 'lys', false);
        const c = document.createElement('canvas');
        c.width = 512;
        c.height = Math.round((512 * h) / b);
        const g = c.getContext('2d'),
          I = F.getImageData(0, 0, N, N),
          m = M.getImageData(0, 0, N, N).data;
        for (let i = 0; i < m.length; i += 4) I.data[i + 3] = m[i];
        F.setTransform(1, 0, 0, 1, 0, 0);
        F.restore();
        const e = document.createElement('canvas');
        e.width = e.height = N;
        e.getContext('2d').putImageData(I, 0, 0);
        g.fillStyle = c1;
        g.fillRect(0, 0, c.width, c.height);
        g.drawImage(e, 0, 0, c.width, c.height);
        return c;
      };
  }
  return ud;
}
