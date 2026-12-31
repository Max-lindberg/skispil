import { cone, ellipsoid, len, smaxf, smin, solid, stoej } from './sdf.js';

/**
 * Snit til streetwear: hoodie, T-shirt over langærmet, langærmet og seks slags brede bukser.
 * Den gamle jakke og de gamle bukser bliver i cloth.js, så gemte outfits ser ud som før.
 * Alle mål er i meter på en krop på 178 cm. fit 0 = tæt, 1 = stort, 1,4 = kæmpe.
 */
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  lerp = (a, b, t) => a + (b - a) * t,
  ss = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  },
  oval = (x, z, a, b) => (len(x / a, z / b) - 1) * Math.min(a, b);

/** Hvor bred overdelen er forneden, og hvor den slutter. Bukserne skal kunne være inde under den. */
export function kant(sk, j) {
  const f = sk.fat,
    fit = j.fit ?? 0.7,
    hem = -0.11 * sk.k - (j.length ?? 0.06);
  if (!TOPPE[j.type]) return { w: 0.15 * f + 0.034 + 0.05 * fit, hem };
  const T = TOPPE[j.type];
  return { w: (0.15 * f + T.w[0] + T.w[1] * fit) * (1 - T.rib * (j.hem ?? 1)), hem };
}

/**
 * Overdelene. w og d = kroppens halve bredde og dybde (tillæg, tillæg pr. fit), aerme = radius ved skulder, albue og lige over manchetten,
 * haand = manchettens radius, rib = hvor meget kanten forneden samler, slut = hvor langt ned ad armen ærmet går (1 = håndled).
 */
export const TOPPE = {
  hoodie: {
    w: [0.046, 0.054],
    d: [0.034, 0.04],
    aerme: [
      [0.026, 0.026],
      [0.022, 0.026],
      [0.024, 0.024],
    ],
    haand: 0.05,
    rib: 0.13,
    slut: 1,
    hals: 'krave',
    fald: 0.005,
  },
  tee: {
    w: [0.05, 0.056],
    d: [0.032, 0.038],
    aerme: [
      [0.024, 0.028],
      [0.024, 0.028],
      [0.026, 0.028],
    ],
    haand: 0,
    rib: 0,
    slut: 0.47,
    hals: 'rund',
    fald: 0,
  },
  langærmet: {
    w: [0.042, 0.05],
    d: [0.028, 0.036],
    aerme: [
      [0.018, 0.024],
      [0.016, 0.024],
      [0.016, 0.02],
    ],
    haand: 0.054,
    rib: 0,
    slut: 1,
    hals: 'rund',
    fald: 0.004,
  },
};

/** Halsåbningen på en rund hals: midten og de to halve akser. Shaderen tegner ribben efter samme mål. */
export const HALS = { z: -0.008, a: 0.081, b: 0.085 };
/** Åbningen på en hoodie og en jakke er større: hætten eller kraven sidder på kanten og fylder resten ud. */
export const HAETTEHUL = { z: 0.002, a: 0.1, b: 0.098 };

/** Akse med retning og længde. Arme og ben er helt strakte, når tøjet sys, så ét stykke er nok. */
const akse = (s, d, l) => ({ s, d, l });
/** Sted langs aksen (t, i meter) og afstand ud fra den (r). */
const langs = (x, y, z, A) => {
  const px = x - A.s[0],
    py = y - A.s[1],
    pz = z - A.s[2],
    t = px * A.d[0] + py * A.d[1] + pz * A.d[2],
    q = clamp(t, 0, A.l);
  return [t, len(px - A.d[0] * q, py - A.d[1] * q, pz - A.d[2] * q)];
};
/** Folder, der ligger på skrå rundt om et rør: der, hvor for langt stof samler sig over håndled og støvler. */
const folder = (t, x, z, n, l = 0.09) =>
  Math.sin((t * 6.2832) / l + 1.15 * Math.sin(Math.atan2(z, x) + n * 2.1) + n * 1.7);

/**
 * Hvor meget overdelens forkant følger lårene [venstre, højre]. Den ligger i skødet: når lårene løftes i et greb, tager de den med op.
 * Hang den fast på bækkenet, ville benene gå tværs gennem trøjen, og bagfra ville man se en ring under buksebagen.
 */
export const skoed = (x, y, z) => {
  const w = 0.88 * ss(0.12, -0.14, z) * ss(0.0, -0.17, y),
    h = ss(-0.075, 0.075, x);
  return [w * (1 - h), w * h];
};

/** Overdelens snit. P = kroppens stilling, når tøjet sys (canonical i cloth.js). */
export function overdel(type, sk, o, P, pt) {
  const T = TOPPE[type],
    f = sk.fat,
    k = sk.k,
    fit = o.fit ?? 0.7,
    off = sk.off,
    shY = P[2].p.y + off.shoulder[1].y,
    shW = sk.shoulderW,
    hem = -0.11 * k - (o.length ?? 0.06),
    cinch = o.hem ?? 1,
    rund = T.hals === 'rund',
    W = 0.15 * f + T.w[0] + T.w[1] * fit,
    D = 0.1 * f + T.d[0] + T.d[1] * fit,
    [ru, re, rm] = T.aerme.map(([a, b], i) => [0.054, 0.05, 0.044][i] * f + a + b * fit),
    tot = sk.upper + sk.grip - 0.075,
    ribH = T.rib ? 0.058 : 0,
    tynd = Math.min(D, 0.1 * f + 0.034), // under hætten ligger ryggen tæt, så hætten hviler uden på stoffet
    arme = [0, 1].map((i) => {
      const s = pt(4 + i * 2, off.upTop),
        e = pt(4 + i * 2, off.upBot),
        d = [e[0] - s[0], e[1] - s[1], e[2] - s[2]].map((q) => q / sk.upper);
      return { ...akse(s, d, tot + 0.12), i, slut: tot * T.slut, w: s.map((q, j) => q + d[j] * tot * T.slut) };
    }),
    // ærmets radius: bredt hele vejen, og så samlet i en manchet
    raer = (t, x, z, i) => {
      const a = t / tot,
        r = a < 0.5 ? lerp(ru, re, ss(0, 0.5, a)) : lerp(re, rm, ss(0.5, 0.88, a));
      if (!T.haand) return r;
      const buk = T.fald * fit * ss(0.5, 0.78, a) * ss(0.95, 0.86, a) * folder(t, x, z, i + 1, 0.11);
      return lerp(r + buk, T.haand + 0.004 * fit, ss(0.865, 0.925, a));
    },
    aerme = (x, y, z, A) => {
      const [t, r] = langs(x, y, z, A);
      // retningen rundt om armen: op ad skulderen og bagud
      const u = (x - A.s[0]) * -A.d[1] * (A.i ? 1 : -1) + (y - A.s[1]) * Math.abs(A.d[0]);
      return r - raer(clamp(t, 0, tot), u, z, A.i);
    };
  const fn = (x, y, z) => {
    const t = clamp((y - hem) / (shY - hem), 0, 1),
      over = y - hem;
    // lige ned fra brystet, lidt løft over ribben, og ribben strammer
    let b = 1 - 0.09 * ss(0.74, 1.05, t);
    if (T.rib)
      b *=
        (1 + 0.035 * ss(0.16, 0.09, over) * ss(ribH - 0.012, ribH + 0.03, over)) *
        (1 - T.rib * cinch * ss(ribH + 0.016, ribH - 0.012, over));
    else b *= 1 + 0.045 * fit * (1 - t) - cinch * 0.12 * ss(0.1, 0.0, over);
    let d = oval(x, z - 0.004, W * b, (z > 0 && !rund ? lerp(D, tynd, ss(shY - 0.34, shY - 0.14, y)) : D) * b);
    d = Math.max(d, y - shY - 0.012, hem - 0.05 - y);
    const rs = 0.07 * f + 0.014 * fit + 0.002;
    d = smin(d, cone(x, y, z, [-shW * 0.9, shY - 0.016, 0], [shW * 0.9, shY - 0.016, 0], rs, rs), 0.09);
    d = smin(d, aerme(x, y, z, arme[0]), 0.055);
    d = smin(d, aerme(x, y, z, arme[1]), 0.055);
    return smin(d, cone(x, y, z, [0, shY - 0.03, 0.012], [0, shY + 0.03, 0.01], 0.09, 0.062), 0.06);
  };
  // Halsen klippes lodret langs en oval. Blev den klippet vandret, gik snittet gennem den skrå skulder og blev hakket.
  const H = rund ? HALS : HAETTEHUL,
    iHals = (x, z) => len(x / H.a, (z - H.z) / H.b);
  const cutF = (x, y, z) => {
    if (y < hem) return true;
    if (y > shY - 0.06 && iHals(x, z) < 1) return true;
    for (const A of arme) {
      // Kun selve ærmet: siden af en stor trøje ligger også ud for albuen, og blev den klippet med, kom der et hul under armen
      if (langs(x, y, z, A)[0] > A.slut && aerme(x, y, z, A) < oval(x, z - 0.004, W, D)) return true;
    }
    return false;
  };
  const snap = (x, y, z) => {
    for (const A of arme) {
      const s = langs(x, y, z, A)[0] - A.slut;
      if (Math.abs(s) < 0.05 && len(x - A.w[0], y - A.w[1], z - A.w[2]) < 0.21)
        return [x - A.d[0] * s, y - A.d[1] * s, z - A.d[2] * s];
    }
    if (Math.abs(y - hem) < 0.05) return [x, hem, z];
    // ud til halslinningen, og så op eller ned på stoffet igen
    const q = iHals(x, z) || 1,
      X = x / q,
      Z = H.z + (z - H.z) / q;
    let Y = y;
    for (let i = 0; i < 6; i++) Y -= clamp(fn(X, Y, Z), -0.01, 0.01);
    return [X, Y, Z];
  };
  const info = (x, y, z) => {
    const dl = aerme(x, y, z, arme[0]),
      dr = aerme(x, y, z, arme[1]),
      i = dl < dr ? 0 : 1,
      s = Math.min(dl, dr),
      torso = Math.max(oval(x, z, W, D), y - shY - 0.02),
      al = clamp(langs(x, y, z, arme[i])[0] / tot, 0, 1),
      arm = ss(-0.03, 0.02, torso - s) * ss(0.02, 0.12, al),
      up = ss(shY - 0.1, shY + 0.035, y) * ss(0.21, 0.1, Math.abs(x)),
      low = clamp((shY - 0.16 - y) / (shY - 0.16 - hem), 0, 1),
      loes = T.rib ? 1 - 0.72 * cinch : 0.6 - 0.3 * cinch; // uden rib hænger kanten frit, men den må ikke stå ud som en kappe
    const krop = lerp(0.026 + 0.05 * fit * ss(0, 0.6, low) + (0.05 + 0.07 * fit) * low * low * loes, 0.007, up),
      a = al / T.slut,
      sl = T.haand
        ? lerp(0.035 + 0.045 * fit * Math.sin(Math.PI * clamp(al, 0, 1)), 0.005, ss(0.9, 0.99, al))
        : 0.024 + 0.034 * fit * ss(0.15, 1, a);
    // Halslinningen er syet til kroppen, så den hverken flagrer eller åbner sig
    let hals = ss(1.5, 1.12, iHals(x, z)) * ss(shY - 0.08, shY - 0.02, y);
    if (!rund)
      hals = Math.max(hals, 0.85 * ss(0.02, 0.07, z) * ss(0.19, 0.12, Math.abs(x)) * ss(shY - 0.3, shY - 0.2, y)); // ryggen under hætten
    return {
      zone: arm > 0.5 ? 1 + i : 0,
      along: arm > 0.5 ? al : 1 - low,
      d: lerp(lerp(krop, sl, arm), 0.004, hals),
      arm,
      i,
    };
  };
  const X = arme[1].w[0] + (T.slut < 1 ? 0.16 : 0.12),
    ud = {
      fn,
      cutF,
      snap,
      info,
      P,
      min: [-X, hem - 0.05, -0.34],
      max: [X, shY + 0.13, 0.34],
      bones: [0, 1, 2, 4, 5, 6, 7],
      slack: rund ? 1.008 + 0.014 * fit : 1.012 + 0.024 * fit, // ekstra længde i trådene: for meget, og kanterne krøller sammen
      // Hvor meget bækken (b 0), mave (1) og bryst (2) bestemmer. Foran hænger trøjen fra skuldrene, så den ikke folder sammen på maven; bagtil hviler den på hofterne
      haeng: (b, z) => (b > 1 ? 1 : lerp((rund ? [0.12, 0.35] : [0.45, 0.6])[b], [0.9, 1][b], ss(-0.08, 0.06, z))),
      gap: T.slut < 1 ? 0.017 : 0.012, // plads til trøjen indenunder
      skoed,
      laar: 0.054, // de brede bukser fylder uden på låret, og overdelen skal ligge oven på dem
      mave: 0.03, // når kroppen bøjer sig forover, skal det overskydende stof poste ud over linningen og ikke folde sig ind bag den
    };
  if (type === 'tee') ud.lag = [ud, ...arme.map((A) => under(sk, A, tot, fit))];
  return ud;
}

/**
 * Trøjen under T-shirten: ét rør pr. arm, som begynder et stykke oppe i det korte ærme. Dér folder det sig ud som en tragt og lukker ærmet,
 * for ellers kan man kigge op gennem det og se linningen inde i trøjen.
 */
function under(sk, A, tot, fit) {
  const f = sk.fat,
    fra = 0.33 * tot,
    r = (t, x, z) => {
      const a = t / tot;
      return (
        (0.014 * fit + 0.008) * ss(0.42, 0.335, a) +
        lerp(
          lerp(0.0575 * f, 0.056 * f + 0.014, ss(0.45, 0.58, a)) +
            0.0035 * ss(0.52, 0.66, a) * ss(0.93, 0.84, a) * folder(t, x, z, A.i + 3, 0.1),
          0.0565,
          ss(0.8, 0.93, a),
        )
      );
    },
    fn = (x, y, z) => {
      const [t, d] = langs(x, y, z, A),
        u = (x - A.s[0]) * -A.d[1] * (A.i ? 1 : -1) + (y - A.s[1]) * Math.abs(A.d[0]);
      return d - r(clamp(t, 0, tot), u, z);
    },
    ved = (t) => A.s.map((q, j) => q + A.d[j] * t),
    a = ved(fra - 0.05),
    b = ved(tot + 0.05);
  return {
    fn,
    under: true,
    cutF: (x, y, z) => {
      const [t] = langs(x, y, z, A);
      return t < fra || t > tot;
    },
    snap: (x, y, z) => {
      const [t] = langs(x, y, z, A),
        s = t - (t < (fra + tot) / 2 ? fra : tot);
      return Math.abs(s) < 0.05 ? [x - A.d[0] * s, y - A.d[1] * s, z - A.d[2] * s] : [x, y, z];
    },
    info: (x, y, z) => {
      const al = clamp(langs(x, y, z, A)[0] / tot, 0, 1);
      return {
        zone: 4 + A.i,
        along: al,
        d: lerp(0.004, 0.012 + 0.016 * fit, ss(0.5, 0.66, al)) * lerp(1, 0.18, ss(0.86, 0.95, al)),
        arm: 1,
        i: A.i,
      };
    },
    min: [Math.min(a[0], b[0]) - 0.12, Math.min(a[1], b[1]) - 0.12, -0.13],
    max: [Math.max(a[0], b[0]) + 0.12, Math.max(a[1], b[1]) + 0.12, 0.13],
  };
}

/**
 * Buksebenets egne folder, fra -1 til 1. x = hvor langt ude på siden af benets akse, ned = meter op fra kanten.
 * Kun lige over støvlen ligger stoffet i læg, og mest foran, hvor kanten hviler på vristen. Op ad læggen trækker knæ og hæl hver sin vej i stoffet, så dér løber få, lange folder på skrå.
 * Lå der også læg på tværs, lignede benet en stak bildæk.
 */
const bukseFolder = (t, x, z, i, ned) => {
  const v = Math.atan2(z, x),
    s = Math.sin(v * 2 + (i ? 0.5 : -0.4)) > 0 ? 1 : -1, // de krydser hinanden bag på benet
    laeg = ss(0.155, 0.095, ned) * ss(0.012, 0.045, ned) * (0.4 + 0.6 * ss(0.06, -0.05, z)),
    skraa = ss(0.1, 0.17, ned) * ss(0.52, 0.36, ned) * Math.abs(Math.sin(v * 2 + (i ? 0.5 : -0.4))) ** 0.6;
  return (
    laeg * Math.sin((t * 6.2832) / 0.072 + 1.4 * Math.sin(v + i * 2.1) + i * 1.7) +
    0.62 * skraa * Math.sin(((0.62 * t + s * 0.78 * 0.11 * v) * 6.2832) / 0.12 + i * 2.3)
  );
};

/**
 * Bukserne: brede og lige hele vejen ned. laar, knae og fod er benets radius (tal, tal pr. fit). stak = hvor meget stof der samler sig over støvlerne,
 * skraa = hvor meget højere kanten sidder foran end bagtil, så den ligger oven på støvlen, elastik = samlet forneden.
 */
export const BUKSER = {
  cargo: { laar: [0.08, 0.048], knae: [0.076, 0.048], fod: [0.076, 0.05], stak: 0.012, skraa: 0.24 },
  linje: { laar: [0.079, 0.048], knae: [0.074, 0.048], fod: [0.075, 0.05], stak: 0.011, skraa: 0.24 },
  panel: { laar: [0.08, 0.048], knae: [0.078, 0.048], fod: [0.076, 0.049], stak: 0.01, skraa: 0.24 },
  scoop: { laar: [0.079, 0.048], knae: [0.074, 0.048], fod: [0.077, 0.049], stak: 0.009, skraa: 0.24 },
  jeans: { laar: [0.077, 0.046], knae: [0.071, 0.048], fod: [0.074, 0.05], stak: 0.014, skraa: 0.26 },
  jogging: { laar: [0.08, 0.048], knae: [0.074, 0.048], fod: [0.074, 0.045], stak: 0.014, skraa: 0.18, elastik: 0.026 },
};

/**
 * Hvor langt under anklen kanten sidder, midt på benet. Skoens overside på skien er 11 cm under anklen. Kanten ligger på skrå (skraa): omkring 11 cm over skien foran, så tå og nederste spænde er fri, og et par fingre over den ved hælen.
 * Gik den helt ned, hvilede stoffet på skien, og så endte benene som lukkede sække uden fødder. laengde = den smag, der følger med hvert sæt (looks.js). Den må kun flytte kanten et par centimeter.
 */
export const forneden = (laengde = 0) => 0.3 * laengde - 0.002;

export function bukser(type, sk, o, P, pt) {
  const T = BUKSER[type],
    f = sk.fat,
    fit = o.fit ?? 0.7,
    off = sk.off,
    waist = sk.toSpine1 + 0.085,
    W = 0.13 * f + 0.02 + 0.028 * fit,
    D = 0.09 * f + 0.028 + 0.03 * fit,
    ex = forneden(o.length),
    tot = sk.thigh + sk.shin + ex,
    J = o.jakke ? kant(sk, o.jakke) : { w: 9, hem: 9 },
    [rl, rk, rf] = [T.laar, T.knae, T.fod].map(
      ([a, b], i) => a + (i === 0 ? 0.08 * (f - 1) : 0.03 * (f - 1)) + b * fit,
    ),
    smal = Math.max(0.08 * f + 0.016, J.w - sk.hipW - 0.026), // det, der er plads til under overdelen
    ben = [0, 1].map((i) => {
      const a = pt(8 + i * 3, off.thTop),
        b = pt(8 + i * 3, off.thBot),
        d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]].map((q) => q / sk.thigh),
        A = { ...akse(a, d, tot + 0.14), i };
      A.e = a.map((q, j) => q + d[j] * tot + (j === 2 ? 0.012 : 0));
      // kanten ligger på skrå: højest foran, hvor støvlen er i vejen
      const n = [d[0], d[1], d[2] - T.skraa];
      A.n = n.map((q) => q / len(...n));
      return A;
    }),
    foran = (z) => 0.012 * ss(-0.1, 0.1, z), // benet hænger lidt bagud mod hælen
    radius = (t, x, z, i, y) => {
      const a = t / tot,
        ned = tot - t;
      let r = a < 0.5 ? lerp(rl, rk, ss(0.05, 0.5, a)) : lerp(rk, rf, ss(0.5, 0.95, a));
      r = lerp(Math.min(r, smal), r, ss(J.hem + 0.02, J.hem - 0.11, y));
      if (T.elastik) r -= T.elastik * ss(0.075, 0.03, ned);
      return r + T.stak * (0.55 + 0.45 * fit) * bukseFolder(t, x - t * 0.149, z, i, ned) + foran(z) * ss(0.4, 0.1, ned);
    },
    et = (x, y, z, A) => {
      const [t, r] = langs(x, y, z, A);
      return r - radius(clamp(t, 0, tot + 0.14), (x - A.s[0]) * (A.i ? 1 : -1), z, A.i, y);
    };
  // linningen sidder ind til kroppen. Er den lige så vid som hoften, stikker den frem gennem overdelen, når kroppen bøjer sig
  const Wl = Math.min(W, 0.13 * f + 0.026),
    Dl = Math.min(D, 0.09 * f + 0.026);
  const fn = (x, y, z) => {
    const l = ss(-0.03, waist - 0.03, y),
      d = smin(
        Math.max(oval(x, z - 0.008, lerp(W, Wl, l), lerp(D, Dl, l)), y - waist - 0.06, -0.16 - y),
        et(x, y, z, ben[0]),
        0.035,
      );
    return smin(d, et(x, y, z, ben[1]), 0.035);
  };
  const ved = (x, y, z, A) => (x - A.e[0]) * A.n[0] + (y - A.e[1]) * A.n[1] + (z - A.e[2]) * A.n[2],
    cutF = (x, y, z) => {
      if (y > waist) return true;
      for (const A of ben) if (ved(x, y, z, A) > 0 && len(x - A.e[0], z - A.e[2]) < 0.26) return true;
      return false;
    },
    snap = (x, y, z) => {
      if (y > 0) return [x, waist, z];
      const A = ben[x < 0 ? 0 : 1],
        s = ved(x, y, z, A) / (A.n[0] * A.d[0] + A.n[1] * A.d[1] + A.n[2] * A.d[2]);
      return [x - A.d[0] * s, y - A.d[1] * s, z - A.d[2] * s];
    },
    info = (x, y, z) => {
      const i = x < 0 ? 0 : 1,
        al = clamp(langs(x, y, z, ben[i])[0] / tot, 0, 1),
        hofte = ss(-0.12, 0.02, y),
        el = T.elastik ? lerp(1, 0.45, ss(0.9, 0.98, al)) : 1;
      return {
        zone: al > 0.12 ? 1 + i : 0,
        along: al > 0.12 ? al : 0,
        d:
          lerp(
            0.022 + 0.045 * fit * ss(0.05, 0.4, al) + 0.045 * fit * ss(0.55, 1, al) * el,
            0.004,
            ss(waist - 0.09, waist - 0.015, y),
          ) *
          lerp(1, 0.6, hofte) *
          lerp(1, 0.4, ss(J.hem - 0.08, J.hem + 0.06, y)),
        arm: 0,
        i,
      };
    },
    bund = Math.min(ben[0].e[1], ben[1].e[1]) - 0.12;
  return {
    fn,
    cutF,
    snap,
    info,
    P,
    min: [ben[0].e[0] - 0.22, bund, -0.27],
    max: [ben[1].e[0] + 0.22, waist + 0.08, 0.29],
    bones: [0, 1, 8, 9, 11, 12],
    slack: 1.02 + 0.05 * fit,
    // Rundt om benet er der god plads, men på langs hænger stoffet i sin egen vægt og er næsten stramt, til det møder støvlen. For meget på langs bliver til ringe
    paaLangs: (x, y, z) =>
      lerp(0.12, 1, ss(0.2, 0.08, tot - langs(x, y, z, ben[x < 0 ? 0 : 1])[0])) * +(y < -0.1) + +(y >= -0.1),
    gap: 0.004,
    skaft: 0.055,
  };
}

/**
 * Kraven på en jakke uden hætte: to lag stof på højkant om halsen, lidt højere i nakken end foran. Den dækker hullet i stoffet ligesom hætten
 * og sidder stift på brystet (egne koordinater).
 */
export function krave(sk, o) {
  const y0 = sk.off.shoulder[1].y,
    tyk = o.fabric === 'puffer' ? 0.011 : 0.0045,
    midt = (x, y, z) => {
      const t = clamp((y - y0) / 0.09, 0, 1); // smallere opad
      return oval(x, z - lerp(0.002, -0.004, t), lerp(0.106, 0.094, t), lerp(0.105, 0.097, t));
    },
    fn = (x, y, z) => {
      const top = y0 + 0.088 + 0.12 * z - 0.006 * ss(0.012, 0.0, Math.abs(x)) * +(z < 0), // et lille hak ved lynlåsen
        n = stoej(x * 22 + 5, y * 22, z * 22) - 0.5;
      return smaxf(Math.abs(midt(x, y, z) + 0.004 * n) - tyk, Math.max(y - top, y0 - 0.035 - y), 0.006);
    };
  return solid(fn, [-0.13, y0 - 0.04, -0.13], [0.13, y0 + 0.12, 0.13], 0.0055, (x, y, z) =>
    clamp(0.5 - midt(x, y, z) / 0.006, 0, 1),
  );
}

/**
 * Hætten, når den er slået ned: en rullet kant, der starter ved lynlåsen, går op om halsen og bagud, en skål med foret indad, og en pose ned ad ryggen.
 * Kanten ligger oven på hullet i stoffet hele vejen rundt, så man aldrig ser, hvor trøjen er klippet.
 * Den er stiv og sidder på brystet (egne koordinater), og riderview.js lader den vippe. Så koster den ingenting i tøjets regnekerne.
 */
export function haette(sk, o, grov = false) {
  const f = sk.fat,
    fit = o.fit ?? 1,
    y0 = sk.off.shoulder[1].y,
    b = 1 + 0.05 * fit,
    HOEJ = 1.4, // rullen er højere, end den er bred, som to lag stof på højkant
    R = [];
  for (let i = 0; i <= 18; i++) {
    const a = lerp(0.1, Math.PI, i / 18), // 0 = foran, pi = bagtil
      s = Math.sin(a),
      c = -Math.cos(a),
      kanten = 0.037 + 0.05 * s ** 2.4 + 0.012 * (fit - 1.1) + 0.07 * (f - 1); // stoffets højde ved hullet, målt på snittet: lavest foran, højest over skuldrene
    R.push([
      0.102 * b * s ** 0.85,
      y0 + kanten + lerp(lerp(0.016, 0.01, ss(0.3, 1.3, a)), 0.032, ss(1.5, 2.9, a)),
      0.002 + (c > 0 ? 0.128 : 0.099) * c,
      lerp(0.016, 0.027, ss(0.05, 1.1, a)),
    ]);
  }
  const G = R.map((p) => [p[0], p[1] / HOEJ, p[2]]);
  /** Afstand til rullen og nærmeste stykke af den. Kun stykkerne ud for punktet regnes: resten er længere væk. */
  const rulle = (x, y, z) => {
    const v = Math.atan2(x / (0.102 * b), -(z - 0.002) / (z > 0.002 ? 0.128 : 0.099)),
      m = Math.round(((v - 0.1) / (Math.PI - 0.1)) * 18 - 0.5);
    let d = 1e9,
      n = 0;
    for (let i = clamp(m - 3, 0, 12), til = i + 6; i < til; i++) {
      const q = cone(x, y / HOEJ, z, G[i], G[i + 1], R[i][3], R[i + 1][3]);
      if (q < d) {
        d = q;
        n = i;
      }
    }
    return [d, n];
  };
  const zp = 0.1 * f + 0.052, // posens midte: ryggens stof ligger inden for den
    hul = (x, y, z) => ellipsoid(x, y, z, 0, y0 + 0.127, 0.03, 0.078 * b, 0.11, 0.102);
  const fn = (x, y, z) => {
    const ax = Math.abs(x);
    const [rd, rn] = rulle(ax, y, z);
    let d = rd;
    // posen: bredest foroven og samlet i en rund spids mellem skulderbladene
    const v = clamp((y0 + 0.05 - y) / 0.24, 0, 1);
    d = smin(d, ellipsoid(ax * (1 + 0.75 * v ** 1.6), y, z, 0, y0 - 0.045, zp, 0.118 * b, 0.135, 0.046), 0.05);
    // bunden mellem halsen og kanten
    d = smin(d, ellipsoid(x, y, z, 0, y0 + 0.045, 0.03, 0.095 * b, 0.055, 0.105), 0.03);
    d = Math.max(d, -hul(x, y, z));
    // folder på tværs af posen, hvor stoffet hænger i sin egen vægt
    d +=
      0.0036 *
      Math.sin((y - y0) * 92 + ax * 30 + 1.2 + 1.4 * Math.sin(x * 34 + 0.7)) *
      ss(0.08, 0.13, z) *
      ss(0.06, -0.02, y - y0);
    // og folder på tværs af rullen, hvor det dobbelte stof bliver bøjet rundt om halsen. Ikke ens på de to sider
    const w = Math.atan2(x, -z),
      n = stoej(x * 16 + 9, y * 16, z * 16),
      m = stoej(x * 9 + 31, y * 9, z * 9);
    d +=
      (0.0042 * (m - 0.15) * Math.sin(w * 11 + 7 * n + (y - y0) * 30) +
        0.0008 * Math.sin(w * 24 + 9 * m - (y - y0) * 60)) *
      ss(0.02, 0.05, y - y0) *
      // øverst sidder snoren i en syet kant, og den er for stiv til at folde
      (1 - 0.7 * ss(0.2, 0.9, (y - R[rn][1]) / (HOEJ * R[rn][3])));
    return Math.max(d, y0 - 0.2 - y);
  };
  // zone: 1 = foret, 0 = ydersiden. Værdien glider over to centimeter, så grænsen bliver en glat linje lidt inde på rullen
  return solid(
    fn,
    [-0.17, y0 - 0.2, -0.15],
    [0.17, y0 + 0.17, 0.1 * f + 0.125],
    grov ? 0.0125 : 0.007,
    (x, y, z) => {
      const ax = Math.abs(x),
        n = rulle(ax, y, z)[1],
        C = R[n],
        l = len(C[0], C[2] - 0.01) || 1,
        ind = ((ax - C[0]) * C[0] + (z - C[2]) * (C[2] - 0.01)) / l + 0.35 * C[3];
      return clamp(0.5 - Math.min(hul(x, y, z) - 0.004, Math.max(ind, C[1] - 0.4 * C[3] - y)) / 0.02, 0, 1);
    },
    true,
  );
}
