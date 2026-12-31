import { DataTexture, FloatType, Matrix4, NearestFilter, Quaternion, RGBAFormat, Vector3 } from 'three';
import { lerp } from '../../core/math.js';

/**
 * Hvordan folk på bjerget står, sidder og bevæger sig. Hver bevægelse er skrevet som steder for hænder, fødder og hofte, og så finder regnestykket selv albuer og knæ.
 * Det regnes én gang, mens der indlæses, og gemmes i et lille billede: en række pr. øjeblik og tre punkter pr. knogle. Grafikkortet slår op i det og bøjer kroppene selv,
 * så hundrede mennesker koster processoren det samme som ti.
 *
 * Akser: fødderne står i (0, 0, 0), y er op, og han kigger mod -z. Venstre er -x.
 */
export const LED = 18, // 0 bækken, 1 bryst, 2 hoved, 3-5 venstre arm, 6-8 højre arm, 9-11 venstre ben, 12-14 højre ben, 15 det, han holder med to hænder, 16-17 stave
  BILLEDER = 32;
/** Kroppens led, når den er bygget (menneske.js). Venstre side er spejlvendt. */
export const HVIL = {
  hofte: [0.095, 0.9, 0],
  knae: [0.112, 0.495, -0.012],
  ankel: [0.122, 0.095, 0.02],
  skulder: [0.19, 1.41, 0.005],
  albue: [0.285, 1.125, 0.02],
  haand: [0.355, 0.872, -0.02],
  baekken: [0, 0.93, 0],
  talje: [0, 1.05, 0.01],
  nakke: [0, 1.5, 0.012],
};

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z),
  P2 = Math.PI * 2,
  sin = (t, n = 1, f = 0) => Math.sin((t * n + f) * P2),
  /** 0-1-0: op og ned igen, og stille resten af tiden. a = begyndelsen, b = længden. */
  puls = (t, a, b) => {
    const q = (((t - a) % 1) + 1) % 1;
    return q < b ? Math.sin((q / b) * Math.PI) ** 2 : 0;
  };

/** Almindelig stilling at begynde fra. p = hoftens flytning, pr, cr, hr = bækken, bryst og hoved (frem, drejet til venstre, hældning til højre), f = fødder [x, y, z, drejet udad, tåen op, kant], h = hænder, e = hvor albuen peger hen, k = knæet. */
const staa = (t, m = 1) => {
  const s = sin(t) * m,
    q = sin(t, 2, 0.13) * m;
  return {
    p: [0.03 * s, -0.014 - 0.006 * Math.abs(s), 0.012 * q],
    pr: [0.02, 0.03 * q, 0.035 * s],
    cr: [0.05 + 0.012 * q, 0.05 * sin(t, 1, 0.3) * m, -0.05 * s],
    hr: [0.06 + 0.05 * sin(t, 1, 0.6), 0.16 * sin(t, 1, 0.42) * m, 0.03 * q],
    f: [
      [-0.15, 0, 0.02, 0.22, 0, 0],
      [0.15, 0, -0.03, 0.26, 0, 0],
    ],
    h: [
      [-0.37, 0.87, -0.03],
      [0.37, 0.87, -0.03],
    ],
    e: [
      [-0.4, 0, 1],
      [0.4, 0, 1],
    ],
    k: [
      [-0.25, 0, -1],
      [0.25, 0, -1],
    ],
  };
};
const ski = (o, u = 0, bred = 0.17) => {
  o.f = [
    [-bred, 0, -0.03 * u, 0.02, 0, 0],
    [bred, 0, 0.03 * u, 0.02, 0, 0],
  ];
  return o;
};

/** Navn → [bevægelse, går den rundt?]. En, der ikke går rundt, styres udefra fra 0 til 1 (fx hvor hårdt han svinger). */
const KLIPPENE = {
  /** hænderne i jakkens lommer */
  lommer: [
    (t) => {
      const o = staa(t);
      o.h = [
        [-0.2 + o.p[0], 1.0, -0.125],
        [0.2 + o.p[0], 1.0, -0.125],
      ];
      o.e = [
        [-0.75, -0.1, 0.8],
        [0.75, -0.1, 0.8],
      ];
      o.cr[0] += 0.03 * puls(t, 0.55, 0.2);
      return o;
    },
    1,
  ],
  /** en hånd i siden og vægten på det ene ben */
  hofte: [
    (t) => {
      const o = staa(t, 0.7);
      o.p[0] += 0.045;
      o.pr[2] += 0.07;
      o.cr[2] -= 0.09;
      o.f[0] = [-0.19, 0, -0.1, 0.5, 0, 0];
      o.h = [
        [-0.35, 0.86, -0.06 + 0.02 * sin(t)],
        [0.225 + o.p[0], 1.035, 0.01],
      ];
      o.e[1] = [1, 0, 0.25];
      return o;
    },
    1,
  ],
  /** fortæller noget med den ene hånd */
  snak: [
    (t) => {
      const o = staa(t),
        a = 0.35 + 0.65 * puls(t, 0.05, 0.55),
        r = sin(t, 5);
      o.h = [
        [-0.2 + o.p[0], 1.0, -0.125],
        [0.27 + 0.07 * r * a, 0.98 + 0.27 * a + 0.05 * sin(t, 7), -0.24 - 0.12 * a],
      ];
      o.e = [
        [-0.75, -0.1, 0.8],
        [0.5, -0.8, 0.5],
      ];
      o.hr[0] += 0.09 * sin(t, 4) * a;
      o.cr[1] += 0.08 * r * a;
      return o;
    },
    1,
  ],
  /** hænger på stavene */
  stave: [
    (t) => {
      const o = ski(staa(t, 0.8));
      o.p = [0.03 * sin(t), -0.05, 0.13];
      o.pr[0] = 0.16;
      o.cr[0] = 0.34 + 0.02 * sin(t, 2);
      o.hr[0] = -0.3 + 0.06 * sin(t, 1, 0.2);
      o.h = [
        [-0.15, 1.05, -0.4],
        [0.17, 1.05, -0.38],
      ];
      o.e = [
        [-0.9, -0.3, 0.35],
        [0.9, -0.3, 0.35],
      ];
      o.st = [
        [-0.05, -1, -0.03],
        [0.05, -1, -0.05],
      ];
      return o;
    },
    1,
  ],
  /** filmer med telefonen holdt på tværs foran ansigtet */
  film: [
    (t) => {
      const o = staa(t, 0.5),
        x = 0.012 * sin(t, 2),
        y = 1.56 + 0.012 * sin(t, 3, 0.2);
      o.hr = [0.02, 0.02, 0];
      o.cr[0] = -0.03;
      o.h = [
        [-0.085 + x, y - 0.045, -0.37],
        [0.085 + x, y - 0.045, -0.37],
      ];
      o.e = [
        [-0.75, -1, 0.1],
        [0.75, -1, 0.1],
      ];
      o.g = { sted: [x, y, -0.415], op: [0, 1, 0.05], frem: [0, 0, -1] };
      return o;
    },
    1,
  ],
  /** sidder i sneen med benene foran sig */
  sid: [
    (t) => {
      const o = staa(t, 0.6);
      o.p = [0.01 * sin(t), -0.79, 0.02];
      o.pr = [-0.3, 0.04 * sin(t), 0.02 * sin(t)];
      o.cr[0] = 0.44 + 0.03 * sin(t, 2);
      o.hr[0] = -0.04 + 0.05 * sin(t, 1, 0.5);
      o.f = [
        [-0.17, 0.03, -0.62, 0.3, 0.35, 0],
        [0.15, 0.03, -0.5 - 0.02 * sin(t), 0.22, 0.2, 0],
      ];
      o.k = [
        [-0.35, 1, -0.2],
        [0.3, 1, -0.2],
      ];
      o.h = [
        [-0.19, 0.42, -0.36],
        [0.17, 0.5, -0.33],
      ];
      o.e = [
        [-0.9, -0.5, 0.2],
        [0.9, -0.5, 0.2],
      ];
      return o;
    },
    1,
  ],
  /** armene i vejret */
  jubel: [
    (t) => {
      const o = staa(t, 0.3),
        a = Math.max(0, sin(t, 2)),
        b = sin(t, 2, 0.12),
        c = sin(t, 1);
      o.p = [0.03 * c, 0.055 * a - 0.03, 0];
      o.cr = [-0.1, 0.12 * c, 0.05 * c];
      o.hr = [-0.1, 0.1 * c, 0];
      for (const f of o.f) f[1] = 0.05 * a;
      o.h = [
        [-0.33 - 0.03 * c, 1.83 + 0.09 * b, -0.12],
        [0.31 - 0.03 * c, 1.87 + 0.11 * sin(t, 2, 0.2), -0.16],
      ];
      o.e = [
        [-1, 0, -0.2],
        [1, 0, -0.2],
      ];
      return o;
    },
    1,
  ],
  /** klapper */
  klap: [
    (t) => {
      const o = staa(t, 0.5),
        a = 0.5 + 0.5 * sin(t, 4),
        l = 0.05 + 0.17 * a * a;
      o.h = [
        [-l, 1.27 + 0.02 * a, -0.35],
        [l, 1.29, -0.34],
      ];
      o.e = [
        [-0.8, -1, 0.3],
        [0.8, -1, 0.3],
      ];
      o.hr[0] = 0.02 + 0.04 * a;
      return o;
    },
    1,
  ],
  /** sidder i stoleliften. Nul er oven på sædet */
  stol: [
    (t) => {
      const o = staa(t, 0.5);
      o.p = [0, -0.82, 0.08];
      o.pr = [-0.12, 0, 0];
      o.cr[0] = 0.16 + 0.03 * sin(t, 1, 0.1);
      o.hr = [0.12 + 0.08 * sin(t, 1, 0.4), 0.3 * sin(t, 1, 0.7), 0.03 * sin(t)];
      o.f = [
        [
          -0.14 + 0.012 * sin(t, 2),
          -0.5 + 0.01 * sin(t, 2),
          -0.4 + 0.03 * sin(t, 2),
          0.2,
          0.1 + 0.05 * sin(t, 2),
          0.12,
        ],
        [0.13, -0.5, -0.4 - 0.035 * sin(t, 2, 0.1), 0.24, 0.12 + 0.05 * sin(t, 2, 0.3), 0.14],
      ];
      o.k = [
        [-0.2, 0.45, -1],
        [0.2, 0.45, -1],
      ];
      o.h = [
        [-0.17, 0.25, -0.33],
        [0.17, 0.25, -0.33],
      ];
      o.e = [
        [-0.9, -0.3, 0.4],
        [0.9, -0.3, 0.4],
      ];
      return o;
    },
    1,
  ],
  /** river sneen glat med lange, rolige tag */
  rive: [
    (t) => {
      const o = staa(t, 0.4),
        a = -Math.cos(t * P2 * 2),
        z = -1.42 + 0.27 * a,
        x = 0.16 * sin(t),
        d = V(0.1 - x * 0.6, 1.02 + 0.05 * a, 1.22 - 0.1 * a).normalize(),
        paa = (l) => [x + d.x * l, 0.02 + d.y * l, z + d.z * l];
      o.p = [0, -0.06, 0.05 * a + 0.04];
      o.pr[0] = 0.12;
      o.cr = [0.36 - 0.1 * a, -0.12, 0];
      o.hr = [0.1, 0.08, 0];
      o.f = [
        [-0.17, 0, -0.2, 0.2, 0, 0],
        [0.18, 0, 0.16, 0.5, 0, 0],
      ];
      o.h = [paa(0.98), paa(1.44)];
      o.e = [
        [-0.8, -0.7, 0.3],
        [0.9, -0.2, 0.8],
      ];
      o.g = { sted: [x, 0.02, z], op: d.toArray(), frem: [0, 0, -1] };
      return o;
    },
    1,
  ],
  /** graver op og klapper sneen fast på siden af hoppet */
  skovl: [
    (t) => {
      const o = staa(t, 0.4),
        ned = 1 - puls(t, 0.02, 0.62), // skovlen er nede i sneen, når den er 1
        klap = puls(t, 0.72, 0.09) + puls(t, 0.86, 0.09),
        y = lerp(0.62, 0.05, ned) + 0.2 * klap,
        z = lerp(-1.02, -0.86, ned) - 0.05 * klap,
        d = V(0.16, 0.86 - 0.35 * (1 - ned), 0.78).normalize(),
        paa = (l) => [-0.05 + d.x * l, y + d.y * l, z + d.z * l];
      o.p = [0, -0.07 - 0.1 * ned, 0.06];
      o.pr[0] = 0.16 + 0.12 * ned;
      o.cr = [0.26 + 0.24 * ned, -0.16, -0.05];
      o.hr = [0.02, 0.1, 0];
      o.f = [
        [-0.18, 0, -0.24, 0.15, 0, 0],
        [0.2, 0, 0.14, 0.55, 0, 0],
      ];
      o.h = [paa(0.5), paa(1.02)];
      o.e = [
        [-0.9, -0.6, 0.3],
        [0.9, -0.1, 0.8],
      ];
      o.g = { sted: [-0.05, y, z], op: d.toArray(), frem: [0, -0.3, -1] };
      return o;
    },
    1,
  ],
  /** holder pause og læner sig på skaftet */
  hvil: [
    (t) => {
      const o = staa(t, 0.6);
      o.p = [0.05 + 0.015 * sin(t), -0.03, 0.05];
      o.pr[2] = 0.07;
      o.cr = [0.2, 0.05 * sin(t), -0.05];
      o.hr[0] = -0.05;
      o.f[0] = [-0.12, 0, -0.14, 0.35, 0, 0];
      o.h = [
        [0.03, 1.15, -0.33],
        [0.08, 1.19, -0.31],
      ];
      o.e = [
        [-0.9, -0.5, 0.2],
        [0.9, -0.4, 0.2],
      ];
      o.g = { sted: [0.1, 0.0, -0.42], op: [-0.03, 1, 0.09], frem: [0, 0, -1] };
      return o;
    },
    1,
  ],
  /** bukker sig og spænder støvlen */
  spaend: [
    (t) => {
      const o = ski(staa(t, 0.4), 1, 0.16),
        a = puls(t, 0.1, 0.16) + puls(t, 0.36, 0.16) + puls(t, 0.62, 0.16);
      o.f[1][2] = -0.2;
      o.f[0][2] = 0.12;
      o.p = [0.03, -0.3 - 0.01 * a, 0.2];
      o.pr = [0.62, 0, 0];
      o.cr = [0.62 - 0.05 * a, -0.12, 0.05];
      o.hr = [-0.32, 0, 0];
      o.h = [
        [0.06, 0.26 + 0.05 * a, -0.31],
        [0.25, 0.27 + 0.06 * a, -0.28],
      ];
      o.e = [
        [-1, 0.3, 0.2],
        [1, 0.3, 0.2],
      ];
      return o;
    },
    1,
  ],
  /** går med skiene over skulderen */
  gaa: [
    (t) => {
      const o = staa(t, 0.2),
        s = sin(t, 2),
        loeft = (f) => Math.max(0, sin(t, 2, f)) ** 1.5 * 0.1;
      o.p = [0.025 * sin(t, 2, 0.25), -0.035 + 0.02 * sin(t, 4, 0.1), 0];
      o.pr = [0.06, 0.12 * s, 0.03 * sin(t, 2, 0.25)];
      o.cr = [0.08, -0.2 * s, -0.03 * sin(t, 2, 0.25)];
      o.hr = [0.05, 0.08 * s, 0];
      o.f = [
        [-0.11, loeft(0.25), -0.26 * s, 0.12, -0.25 * s, 0],
        [0.11, loeft(0.75), 0.26 * s, 0.12, 0.25 * s, 0],
      ];
      o.h = [
        [-0.36, 0.92, 0.2 * s - 0.05],
        [0.19, 1.4 + 0.01 * s, -0.36],
      ];
      o.e[1] = [0.4, -1, 0.1];
      o.g = { sted: [0.17, 1.545 + 0.012 * sin(t, 4, 0.1), 0.06], op: [0.05, 0.3, 0.95], frem: [0, 1, -0.3] };
      return o;
    },
    1,
  ],
  /** står med skiene over skulderen */
  baer: [
    (t) => {
      const o = staa(t);
      o.h[1] = [0.2 + o.p[0], 1.36, -0.33];
      o.e[1] = [0.4, -1, 0.1];
      o.g = { sted: [0.17 + o.p[0], 1.54, 0.05], op: [0.08, 0.36, 0.93], frem: [0, 1, -0.4] };
      return o;
    },
    1,
  ],
  /** et sving: 0 = hårdt til venstre, 0,5 = lige ud, 1 = hårdt til højre. Fødderne bliver på sneen, og hofterne går ind i svinget */
  carve: [
    (u) => {
      const c = u * 2 - 1,
        a = Math.abs(c),
        o = ski(staa(0, 0), 1, 0.17);
      o.p = [0.4 * c, -0.17 - 0.13 * a, 0.03];
      o.pr = [0.26, -0.12 * c, -0.36 * c];
      o.cr = [0.26, -0.2 * c, 0.3 * c];
      o.hr = [-0.26, -0.12 * c, 0.05 * c];
      for (const f of o.f) f[5] = -0.62 * c;
      o.f[0][2] -= 0.09 * Math.max(0, -c);
      o.f[1][2] -= 0.09 * Math.max(0, c);
      o.iBryst = true;
      o.h = [
        [-0.43, 1.08 - 0.1 * Math.max(0, -c), -0.34],
        [0.43, 1.08 - 0.1 * Math.max(0, c), -0.34],
      ];
      o.e = [
        [-0.9, -0.6, 0.4],
        [0.9, -0.6, 0.4],
      ];
      o.st = [
        [-0.25, -0.62, 0.75],
        [0.25, -0.62, 0.75],
      ];
      return o;
    },
    0,
  ],
  /** fra rank (0) til helt nede i knæene (1): opkørsel, afsæt og landing */
  tryk: [
    (u) => {
      const o = ski(staa(0, 0), 1, 0.18);
      o.p = [0, lerp(-0.05, -0.43, u), lerp(0.02, 0.12, u)];
      o.pr = [lerp(0.08, 0.5, u), 0, 0];
      o.cr = [lerp(0.12, 0.36, u), 0, 0];
      o.hr = [lerp(-0.08, -0.55, u), 0, 0];
      o.iBryst = true;
      o.h = [
        [lerp(-0.36, -0.48, u), lerp(0.93, 1.12, u), lerp(-0.14, -0.36, u)],
        [lerp(0.36, 0.5, u), lerp(0.93, 1.06, u), lerp(-0.14, -0.3, u)],
      ];
      o.e = [
        [-0.8, -0.3, 0.7],
        [0.8, -0.3, 0.7],
      ];
      o.st = [
        [-0.2, -0.5, 0.8],
        [0.2, -0.5, 0.8],
      ];
      return o;
    },
    0,
  ],
  /** i luften: 0 = åben, 1 = samlet med hånden på skien */
  luft: [
    (u) => {
      const o = ski(staa(0, 0), 1, 0.15);
      o.p = [0, lerp(-0.14, -0.5, u), lerp(0.03, 0.1, u)];
      o.pr = [lerp(0.16, 0.52, u), 0.1 * u, 0];
      o.cr = [lerp(0.14, 0.52, u), -0.25 * u, -0.12 * u];
      o.hr = [lerp(-0.1, -0.5, u), -0.15 * u, 0];
      o.f[0] = [-0.15, 0.02, -0.06, 0.06, 0.05, 0.06];
      o.f[1] = [0.14, 0.0, 0.08, -0.08 - 0.1 * u, -0.05, 0.05];
      o.h = [
        [lerp(-0.52, -0.6, u), lerp(1.12, 0.98, u), lerp(-0.2, 0.16, u)],
        [lerp(0.52, 0.2, u), lerp(1.15, 0.1, u), lerp(-0.18, -0.16, u)],
      ];
      o.e = [
        [-0.7, -0.6, 0.5],
        [0.9, -0.3, 0.4],
      ];
      o.st = [
        [-0.5, -0.4, 0.8],
        [0.5, -0.4, 0.8],
      ];
      return o;
    },
    0,
  ],
};
const NAVNE = Object.keys(KLIPPENE);
/** Navn → rækkens nummer, som grafikkortet kender bevægelsen ved. */
export const KLIP = Object.fromEntries(NAVNE.map((n, i) => [n, i]));

const _x = V(),
  _y = V(),
  _z = V(),
  _t = V(),
  /** Et led, der peger langs d, og hvor den store bøjning vender mod h. Samme regnestykke i hvile og i stilling, så forskellen er drejningen. */
  ramme = (d, h, ud) => {
    _y.copy(d).normalize().negate();
    _x.crossVectors(_y, h);
    if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0);
    _x.normalize();
    _z.crossVectors(_x, _y);
    return ud.makeBasis(_x, _y, _z);
  },
  drej = ([frem, venstre, haeld], ud = new Quaternion()) => {
    // frem er at læne sig mod -z, og haeld er at vippe mod +x
    ud.setFromAxisAngle(_t.set(0, 1, 0), venstre);
    ud.multiply(_q1.setFromAxisAngle(_t.set(1, 0, 0), -frem));
    return ud.multiply(_q1.setFromAxisAngle(_t.set(0, 0, 1), -haeld));
  },
  _q1 = new Quaternion(),
  en = V(1, 1, 1),
  om = (punkt, q, flyt = _nul) =>
    new Matrix4()
      .compose(_t.copy(punkt).add(flyt), q, en)
      .multiply(new Matrix4().makeTranslation(-punkt.x, -punkt.y, -punkt.z)),
  _nul = V();

/** Knæ eller albue: hvor ligger leddet mellem s og m, når de to knogler er a og b lange og bøjer mod h? m flyttes ind, hvis den er for langt væk. */
function led(s, m, a, b, h) {
  const d = m.clone().sub(s),
    L = Math.min(d.length(), (a + b) * 0.998);
  d.normalize();
  m.copy(s).addScaledVector(d, L);
  const x = (L * L + a * a - b * b) / (2 * L),
    y = Math.sqrt(Math.max(0, a * a - x * x)),
    n = h.clone().addScaledVector(d, -h.dot(d)).normalize();
  return s.clone().addScaledVector(d, x).addScaledVector(n, y);
}

/** Alle knoglernes flytning for én stilling, som 4 x 4-matricer fra hvile til stilling. */
function knogler(o) {
  const H = HVIL,
    v = (k, s) => V(H[k][0] * s, H[k][1], H[k][2]),
    M = Array.from({ length: LED }, () => new Matrix4()),
    A = new Matrix4(),
    B = new Matrix4();
  M[0] = om(v('baekken', 1), drej(o.pr), V(...o.p));
  M[1] = M[0].clone().multiply(om(v('talje', 1), drej(o.cr)));
  M[2] = M[1].clone().multiply(om(v('nakke', 1), drej(o.hr)));
  [-1, 1].forEach((s, i) => {
    // armen
    const S = v('skulder', s).applyMatrix4(M[1]),
      W = V(...o.h[i]),
      e = V(...o.e[i]),
      [S0, E0, W0] = [v('skulder', s), v('albue', s), v('haand', s)],
      e0 = V(s * 0.3, 0, 1);
    if (o.iBryst) {
      W.applyMatrix4(M[1]);
      e.transformDirection(M[1]);
    }
    const E = led(S, W, S0.distanceTo(E0), E0.distanceTo(W0), e),
      n = i ? 6 : 3;
    for (const [k, a, b, a0, b0] of [
      [n, S, E, S0, E0],
      [n + 1, E, W, E0, W0],
    ]) {
      ramme(b.clone().sub(a), e, A).setPosition(a);
      ramme(b0.clone().sub(a0), e0, B).setPosition(a0);
      M[k] = A.clone().multiply(B.clone().invert());
    }
    M[n + 2] = M[n + 1].clone();
    // benet
    const h0 = v('hofte', s).applyMatrix4(M[0]),
      f = o.f[i],
      T = V(f[0], f[1] + H.ankel[1], f[2] + H.ankel[2]),
      k = V(...o.k[i]),
      [a0, b0, c0] = [v('hofte', s), v('knae', s), v('ankel', s)],
      kn = led(h0, T, a0.distanceTo(b0), b0.distanceTo(c0), k),
      m = i ? 12 : 9;
    for (const [q, a, b, p0, p1] of [
      [m, h0, kn, a0, b0],
      [m + 1, kn, T, b0, c0],
    ]) {
      // et knæ bøjer fremad, så her peger den store bøjning den anden vej end på armen
      ramme(b.clone().sub(a), k.clone().negate(), A).setPosition(a);
      ramme(p1.clone().sub(p0), V(0, 0, 1), B).setPosition(p0);
      M[q] = A.clone().multiply(B.clone().invert());
    }
    M[m + 2] = new Matrix4()
      .compose(T, drej([-f[4], -s * f[3], f[5] * (o.iBryst ? -1 : s)]), en)
      .multiply(new Matrix4().makeTranslation(-c0.x, -c0.y, -c0.z));
    // staven hænger fra hånden
    const g = V(...(o.st?.[i] ?? [s * 0.05, -1, 0.25]));
    M[16 + i] = ramme(g, V(0, 0, 1), new Matrix4()).setPosition(o.stSted ? V(...o.stSted[i]) : W);
  });
  if (o.g) {
    _y.set(...o.g.op).normalize();
    _z.set(...o.g.frem).negate();
    _x.crossVectors(_y, _z).normalize();
    _z.crossVectors(_x, _y);
    M[15].makeBasis(_x, _y, _z).setPosition(...o.g.sted);
  }
  return M;
}

/** Billedet med alle stillinger. */
export function stillinger() {
  const W = LED * 3,
    H = NAVNE.length * BILLEDER,
    D = new Float32Array(W * H * 4);
  NAVNE.forEach((navn, k) => {
    const [f, rundt] = KLIPPENE[navn];
    for (let i = 0; i < BILLEDER; i++) {
      const M = knogler(f(rundt ? i / BILLEDER : i / (BILLEDER - 1)));
      M.forEach(({ elements: e }, b) => {
        const o = ((k * BILLEDER + i) * W + b * 3) * 4;
        for (let r = 0; r < 3; r++) D.set([e[r], e[4 + r], e[8 + r], e[12 + r]], o + r * 4);
      });
    }
  });
  const t = new DataTexture(D, W, H, RGBAFormat, FloatType);
  t.minFilter = t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
}
