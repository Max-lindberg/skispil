import { BufferAttribute, Color, MeshStandardMaterial, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { box, cone, ellipsoid, len, smaxf, smin, solid } from './sdf.js';
import { FLISE_M, VAEV, brugVaev, vaevninger } from './vaev.js';

/**
 * Handsker, støvler og bindinger, og stoffet og shaderen til hjelmen (hjelm.js). Hver ting er samlet af dele med hver sit materiale, så der er skarpe grænser mellem plast, gummi, metal og læder.
 * Et punkt husker to materialer, hvor det ligger i forhold til grænsen mellem dem, og hvor skarp en kant det sidder på. Farverne kommer først på i shaderen.
 * Så kan formen genbruges, når tøjet skiftes, og kun farverne sættes om.
 */
/** Slags: hvilken flise i vaev.js, hvor ru, hvor meget metal, hvor dyb strukturen er, og hvor meget sne der bliver siddende. */
const SLAGS = {
  plast: ['ridser', 0.34, 0, 0.5, 0.5],
  mat: ['ridser', 0.55, 0, 0.8, 0.6],
  gummi: ['laeder', 0.86, 0, 0.35, 1],
  metal: ['ridser', 0.3, 1, 0.7, 0.4],
  laeder: ['laeder', 0.62, 0, 1, 0.35],
  stof: ['skal', 0.8, 0, 1.3, 0.6],
  neopren: ['bomuld', 0.9, 0, 0.7, 0.5],
};

const gemt = new Map();
let masker = 1; // hvor store masker nettet har i forhold til det fine
/** Formen laves kun første gang. Bagefter er det kun farverne, der skifter. grov = udgaven til afstand og skygger, med en femtedel af trekanterne. */
export const husk = (noegle, grov, lav) => {
  const k = noegle + (grov ? ' grov' : '');
  if (!gemt.has(k)) {
    masker = grov ? 2.3 : 1;
    gemt.set(k, lav());
    masker = 1;
  }
  return gemt.get(k);
};
/** En del: a og b er pladserne i paletten, og graense(x, y, z) er under 0 for a og over 0 for b (i meter). */
export function del(fn, min, max, h, a = 0, b = a, graense = null) {
  const luft = (masker - 1) * h * 1.5, // et groft net skal have mere plads om formen, ellers bliver den skåret af
    g = solid(
      fn,
      min.map((q) => q - luft),
      max.map((q) => q + luft),
      h * masker,
      null,
      true,
    ),
    P = g.attributes.position,
    m = new Float32Array(P.count * 4),
    r = 0.0026; // gange kvadratrod 3: 4,5 mm væk
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i),
      y = P.getY(i),
      z = P.getZ(i);
    m[i * 4] = a;
    m[i * 4 + 1] = b;
    m[i * 4 + 2] = graense ? Math.max(-1, Math.min(1, graense(x, y, z) / 0.012)) : -1;
    // Over 0 på en kant, som slides lys, og under 0 i en rille, hvor snavs samler sig: formens gennemsnit i fire retninger rundt om punktet
    m[i * 4 + 3] =
      (fn(x + r, y + r, z + r) + fn(x - r, y - r, z + r) + fn(x - r, y + r, z - r) + fn(x + r, y - r, z - r)) /
      (6.93 * r);
  }
  g.setAttribute('del', new BufferAttribute(m, 4));
  return g;
}
const samlet = (L) => mergeGeometries(L);
/** Punktet set fra en flade, der hælder a: [højde over fladen, vej hen ad den]. Under 0 stiger fladen bagud (mod plus z). */
const vip = (y, z, cy, cz, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [(y - cy) * c + (z - cz) * s, -(y - cy) * s + (z - cz) * c];
};

// ------------------------------------------------------------------ handsker
/** Fingrene: sted på tværs, hvor langt oppe de begynder, længden af det yderste stykke og tykkelsen. Alle bøjer i samme højde (LED). */
const LED = 0.0415,
  FINGRE = [
    [-0.0312, 0, 0.038, 0.0116],
    [-0.0104, -0.004, 0.044, 0.0119],
    [0.0104, -0.002, 0.041, 0.0114],
    [0.0302, 0.005, 0.031, 0.0102],
  ];
export const KNO = 0.09; // fra håndled til fingrenes rod
/**
 * En handske: [hånd med tommel, inderste fingerled, yderste fingerled] og leddets sted. s = 1 for højre.
 * Palet: 0 = håndryg, 1 = håndflade, 2 = manchet, 3 = rem.
 */
export function handske(sk, s, grov = false) {
  return husk(`handske ${s} ${sk.fore.toFixed(3)}`, grov, () => {
    const o = -sk.fore / 2, // håndleddet
      m = -s, // håndfladens side
      tommel = (x, y, z) => {
        const a = cone(x, y, z, [0.006, -0.02, -0.02], [0.019, -0.052, -0.05], 0.0175, 0.0142),
          b = cone(x, y, z, [0.019, -0.052, -0.05], [0.027, -0.084, -0.06], 0.0138, 0.0108);
        return smin(a, b, 0.004);
      },
      hoved = (X, Y, z) => {
        const x = X * m,
          y = Y - o;
        // håndleddet er ovalt, og de fire knogler i mellemhånden breder sig ud mod knoerne i en svag bue
        let d = cone(x, y, z * 0.84, [0.001, 0.014, 0], [0.001, -0.014, 0], 0.0235, 0.0215);
        for (const f of FINGRE) {
          const bue = 0.0032 * (1 - (f[0] / 0.022) ** 2); // de to midterste knoer sidder højest
          d = smin(
            d,
            cone(
              x,
              y,
              z,
              [0.0015, -0.012, f[0] * 0.5],
              [-bue + 0.001, -0.086 + f[1], f[0] * 0.99],
              0.0168,
              f[3] + 0.0016,
            ),
            0.0125,
          );
        }
        // puderne ved tommelen og lillefingeren, og hulningen imellem dem
        d = smin(d, ellipsoid(x, y, z, 0.0105, -0.036, -0.02, 0.0165, 0.033, 0.0185), 0.014);
        d = smin(d, ellipsoid(x, y, z, 0.0085, -0.034, 0.0215, 0.0145, 0.032, 0.0145), 0.014);
        d = smaxf(d, -ellipsoid(x, y, z, 0.0245, -0.05, 0.003, 0.0085, 0.024, 0.012), 0.01);
        d = smin(d, tommel(x, y, z), 0.013);
        // knoerne kan anes gennem stoffet
        for (const f of FINGRE)
          d = smin(
            d,
            ellipsoid(
              x,
              y,
              z,
              -0.0072 - 0.0025 * (1 - (f[0] / 0.022) ** 2),
              -0.088 + f[1],
              f[0],
              0.0082,
              0.0125,
              0.0088,
            ),
            0.009,
          );
        // folder, hvor håndleddet bøjer
        d += 0.0011 * Math.sin(y * 520 + z * 40) * Math.exp(-(((y + 0.006) / 0.012) ** 2));
        // syningen mellem håndflade og håndryg er en lille rille hele vejen rundt
        d += 0.0009 * Math.exp(-(((x - 0.0045) / 0.0013) ** 2)) * (y < -0.006 ? 1 : 0);
        return d;
      },
      manchet = (X, Y, z) => {
        const x = X * m,
          y = Y - o;
        let d = cone(x, y, z * 0.86, [0.001, 0.055, 0], [0.002, -0.008, 0], 0.0335, 0.0285);
        d = Math.max(d, y - 0.05, -0.012 - y);
        return d + 0.0007 * Math.cos(y * 900);
      },
      // remmen går rundt om håndleddet og ender på håndryggen
      rem = (X, Y, z) => {
        const x = X * m,
          y = Y - o - z * 0.12,
          r = cone(x, Y - o, z * 0.86, [0.001, 0.055, 0], [0.002, -0.008, 0], 0.0335, 0.0285);
        return smaxf(Math.abs(r - 0.0012) - 0.0021, Math.abs(y - 0.011) - 0.0105, 0.002);
      },
      A = [
        del(hoved, [-0.062, o - 0.125, -0.085], [0.062, o + 0.02, 0.062], 0.0029, 0, 1, (X) => X * m - 0.0045),
        del(manchet, [-0.05, o - 0.02, -0.055], [0.05, o + 0.062, 0.055], 0.0042, 2),
        del(rem, [-0.05, o - 0.01, -0.055], [0.05, o + 0.034, 0.055], 0.003, 3),
      ],
      led = (nr) =>
        del(
          (X, y, Z) => {
            const x = X * m;
            let d = 1;
            for (const [fz, op, l2, r] of FINGRE) {
              const z = Z - fz * (nr ? 1.09 : 1),
                l = nr ? l2 : LED,
                top = nr ? 0 : op + 0.004;
              let q = cone(
                x,
                y,
                z,
                [0, top, 0],
                [0.0015, -l + (nr ? r * 0.6 : 0), fz * 0.07],
                r * (nr ? 0.95 : 1),
                r * (nr ? 0.82 : 0.95),
              );
              // et ekstra stykke læder over leddet og en søm langs siden
              if (nr) q -= 0.0007 * Math.exp(-(((y + l * 0.72) / 0.012) ** 4));
              q += 0.0008 * Math.exp(-(((x - 0.001) / 0.0012) ** 2));
              q += 0.0009 * Math.exp(-(((y + 0.002) / 0.0022) ** 2)) * (x > 0 ? 1 : 0.2);
              d = Math.min(d, q);
            }
            return d;
          },
          [-0.02, -0.064, -0.052],
          [0.02, 0.02, 0.052],
          0.0026,
          0,
          1,
          (X) => X * m - 0.001,
        );
    return { haand: samlet(A), inder: led(0), yder: led(1), led: LED };
  });
}

// ------------------------------------------------------------------ skistøvler
/**
 * Et spænde, der følger skallen: grebet, stigen med hakker og bøjlen imellem. skal er skallens afstandsfunktion, og højden måles ud fra den.
 * (cy, cz) er midten, a er hældningen op ad vristen, og b er den halve bredde.
 */
function spaende(skal, cy, cz, a, b) {
  const fn = (x, y, z) => {
    const h = skal(x, y, z),
      w = vip(y, z, cy, cz, a)[1],
      flade = (h0, t, x0, bx, bw, r = 0.0016) => {
        const u = Math.abs(h - h0) - t + r,
          v = Math.abs(x - x0) - bx + r,
          q = Math.abs(w) - bw + r;
        return len(Math.max(u, 0), Math.max(v, 0), Math.max(q, 0)) + Math.min(Math.max(u, v, q), 0) - r;
      };
    let d = flade(0.0062, 0.0021, b * 0.3, b * 0.58, 0.0082);
    d = Math.min(d, flade(0.0072, 0.0034, b * 0.9, 0.0042, 0.0092, 0.002)); // enden, man tager fat i
    d = smaxf(d, -flade(0.0084, 0.0016, b * 0.34, b * 0.36, 0.0042, 0.001), 0.001);
    d = Math.min(d, flade(0.002, 0.0024, -b * 0.72, b * 0.3, 0.0066, 0.001) + 0.0008 * Math.cos(x * 900)); // stigen
    d = Math.min(d, flade(0.0025, 0.0032, b * 0.62, 0.0065, 0.0072, 0.001)); // foden, grebet drejer om
    for (const q of [-0.006, 0.006])
      d = Math.min(d, Math.max(len(h - 0.0062, w - q) - 0.0015, Math.abs(x + b * 0.32) - b * 0.42)); // bøjlen
    return d;
  };
  return del(fn, [-b * 1.25, cy - 0.034, cz - 0.034], [b * 1.25, cy + 0.034, cz + 0.034], 0.0025, 2);
}
/** Støvlens underdel i anklens egne koordinater: tåen peger mod minus z, sålen ligger ved y = -0,077. Palet: 0 = skal, 1 = sål og tåkappe, 2 = spænder, 3 = pløs. */
export function stoevle(grov = false) {
  return husk('stoevle', grov, () => {
    const krop = (x, y, z) => {
        // tåboksen er bred og flad, vristen stejl, og hælen smal
        const smal = 1 + 0.55 * Math.max(0, z - 0.02);
        let d = box(x * (1 + 0.5 * Math.max(0, -z - 0.09)), y, z, 0, -0.024, -0.072, 0.0455, 0.031, 0.069, 0.027);
        d = smin(d, cone(x, y, z, [0, -0.012, -0.052], [0, 0.07, 0.022], 0.0415, 0.0525), 0.026);
        d = smin(d, box(x * smal, y, z, 0, -0.012, 0.068, 0.0375, 0.045, 0.056, 0.028), 0.02);
        d = smin(d, cone(x, y, z, [0, 0.02, 0.03], [0, 0.11, 0.026], 0.054, 0.056), 0.02);
        d = smaxf(d, -0.0555 - y, 0.004);
        // støbte linjer: en kant over sålen, et overlæg hen over vristen og to ribber langs siden
        d -= 0.0016 * Math.exp(-(((y + 0.047) / 0.004) ** 4));
        const over = Math.min(1, Math.max(0, (x - 0.008 - (z + 0.06) * 0.12) / 0.0035 + 0.5));
        d -= 0.0019 * over * (z < 0.03 && y > -0.016 ? 1 : 0);
        d -=
          0.0013 *
          Math.exp(-(((y - 0.004 - (z + 0.02) * 0.32) / 0.0028) ** 2)) *
          (Math.abs(x) > 0.024 && z > -0.075 && z < 0.09 ? 1 : 0);
        return d;
      },
      saal = (x, y, z) => {
        // tå- og hælstykke efter normen for alpinstøvler: 69 mm brede, flade og runde i enderne
        let d = box(x, y, z, 0, -0.0665, -0.114, 0.0345, 0.0108, 0.043, 0.0035);
        d = smaxf(d, len(x, (z + 0.114) * 0.92) - 0.0475, 0.004);
        let h = box(x, y, z, 0, -0.0665, 0.104, 0.0345, 0.0108, 0.05, 0.0035);
        h = smaxf(h, len(x, (z - 0.108) * 0.9) - 0.049, 0.004);
        d = Math.min(d, h, box(x, y, z, 0, -0.0595, 0, 0.0305, 0.005, 0.1, 0.003));
        return d + 0.0012 * Math.max(0, Math.cos(z * 520)) * (y < -0.0735 ? 1 : 0);
      },
      kappe = (x, y, z) =>
        smaxf(smaxf(krop(x, y, z) - 0.0024, z + 0.108 + 0.25 * Math.max(0, y + 0.02), 0.004), -0.05 - y, 0.002);
    return samlet([
      del(krop, [-0.068, -0.062, -0.15], [0.068, 0.125, 0.135], 0.0044, 0),
      del(saal, [-0.045, -0.084, -0.168], [0.045, -0.05, 0.162], 0.0042, 1),
      del(kappe, [-0.06, -0.056, -0.152], [0.06, 0.02, -0.09], 0.0036, 1),
      spaende(krop, 0.0195, -0.074, -0.42, 0.045),
      spaende(krop, 0.05, -0.03, -0.85, 0.045),
    ]);
  });
}
/** Skaftet om læggen, i læggens egne koordinater. Det meste er skjult af buksebenet. */
export function skaft(sk, grov = false) {
  return husk('skaft ' + sk.shin.toFixed(3), grov, () => {
    const b = -sk.shin / 2,
      ydre = (x, y, z) => cone(x, y, z * 0.95, [0, b + 0.01, 0.004], [0, b + 0.24, 0.0], 0.0625, 0.0695),
      skal = (x, y, z) => {
        let d = Math.max(ydre(x, y, z), y - (b + 0.222 + z * 0.35));
        d = Math.max(d, -cone(x, y, z, [0, b + 0.05, 0], [0, b + 0.4, 0], 0.054, 0.06));
        d -= 0.0018 * Math.min(1, Math.max(0, (x - 0.006) / 0.003 + 0.5)) * (z < 0 ? 1 : 0);
        return d;
      },
      pude = (x, y, z) =>
        Math.max(
          cone(x, y, z * 0.95, [0, b + 0.18, 0.004], [0, b + 0.26, 0], 0.0585, 0.0635),
          y - (b + 0.243 + z * 0.35),
          b + 0.19 - y,
          -cone(x, y, z, [0, b + 0.05, 0], [0, b + 0.4, 0], 0.05, 0.053),
        ),
      F = (yy) => spaende(ydre, b + yy, -0.0655, 0.05 - Math.PI / 2, 0.043);
    return samlet([
      del(skal, [-0.09, b - 0.07, -0.1], [0.09, b + 0.27, 0.1], 0.0068, 0),
      del(pude, [-0.085, b + 0.17, -0.09], [0.085, b + 0.3, 0.09], 0.0068, 1),
      F(0.075),
      F(0.13),
      F(0.182),
    ]);
  });
}

// ------------------------------------------------------------------ bindinger
/** Tåstykke og hælstykke på skien (y = 0 er skiens overside, tåen mod minus z). Palet: 0 = hus, 1 = bundplade, 2 = metal, 3 = skala. */
export function binding(grov = false) {
  return husk('binding', grov, () => {
    const taa = (x, y, z) => {
        // huset smalner til fremad, og to vinger holder om støvlens tå
        const t = Math.min(1, Math.max(0, (-0.165 - z) / 0.06));
        let d = box(x * (1 + 0.35 * t), y + 0.011 * t, z, 0, 0.034, -0.193, 0.0245, 0.0165, 0.033, 0.0095);
        for (const s of [-1, 1])
          d = smin(d, box(x, y, z, s * 0.0335, 0.0365, -0.1565, 0.0078, 0.0125, 0.0165, 0.0045), 0.009);
        d = smin(d, box(x, y, z, 0, 0.0525, -0.158, 0.033, 0.0042, 0.0125, 0.0032), 0.005);
        d = smaxf(d, -box(x, y, z, 0, 0.034, -0.143, 0.0262, 0.0135, 0.014, 0.004), 0.002);
        d += 0.0011 * Math.exp(-(((z + 0.182) / 0.0014) ** 2)); // delelinje
        return d;
      },
      plade = (x, y, z) =>
        Math.min(
          box(x, y, z, 0, 0.0075, -0.172, 0.031, 0.0058, 0.06, 0.0028),
          box(x, y, z, 0, 0.0075, 0.183, 0.0265, 0.0058, 0.074, 0.0028),
          box(x, y, z, 0, 0.0135, 0.09, 0.034, 0.0035, 0.024, 0.002), // bremsens pedal
        ),
      hael = (x, y, z) => {
        let d = box(x, y, z, 0, 0.038, 0.196, 0.0235 - 0.12 * Math.max(0, y - 0.04), 0.0285, 0.0255, 0.0115);
        d = smin(d, box(x, y, z, 0, 0.0555, 0.165, 0.0275, 0.0068, 0.0145, 0.0045), 0.01); // klør over hælen
        const [v, w] = vip(y, z, 0.076, 0.214, -0.42);
        d = smin(d, box(x, v, w, 0, 0, 0.012, 0.0165 - 0.1 * Math.max(0, w), 0.0052, 0.045, 0.0038), 0.006); // grebet
        d = smaxf(d, -box(x, v, w, 0, 0.0055, 0.034, 0.0085, 0.0035, 0.011, 0.0025), 0.0015);
        return d;
      },
      metal = (x, y, z) => {
        let d = Math.max(len(x, y - 0.026) - 0.0068, Math.abs(z + 0.2245) - 0.0065); // skruen, der stiller hårdheden
        d = Math.max(d, -box(x, y, z, 0, 0.026, -0.2318, 0.0045, 0.0009, 0.002, 0));
        d = Math.min(d, box(x, y, z, 0, 0.0155, -0.122, 0.029, 0.0022, 0.021, 0.0015)); // glidepladen under tåen
        // skinner og bremsens arme
        for (const s of [-1, 1]) {
          d = Math.min(d, box(x, y, z, s * 0.0275, 0.026, 0.15, 0.0022, 0.0045, 0.05, 0.001));
          d = Math.min(d, cone(x, y, z, [s * 0.04, 0.0165, 0.082], [s * 0.052, 0.021, 0.188], 0.0032, 0.0032));
          d = Math.min(d, Math.max(len(y - 0.026, z - 0.198) - 0.0075, Math.abs(x - s * 0.0265) - 0.0022));
        }
        return d;
      },
      fod = (x, y, z) =>
        Math.min(...[-1, 1].map((s) => box(x, y, z, s * 0.054, 0.0205, 0.202, 0.0055, 0.0085, 0.021, 0.004))), // bremsens plastfødder
      skala = (x, y, z) =>
        Math.min(
          box(x, y, z, 0, 0.0475, -0.196, 0.0062, 0.0012, 0.0105, 0.0008),
          box(x, y, z, 0, 0.041, 0.2218, 0.0065, 0.011, 0.0012, 0.0008),
        );
    return samlet([
      del(taa, [-0.05, 0.004, -0.24], [0.05, 0.066, -0.13], 0.0032, 0),
      del(plade, [-0.042, -0.004, -0.24], [0.042, 0.024, 0.265], 0.0042, 1),
      del(hael, [-0.036, 0.004, 0.14], [0.036, 0.115, 0.275], 0.0034, 0),
      del(metal, [-0.062, 0.006, -0.238], [0.062, 0.04, 0.21], 0.0034, 2),
      del(fod, [-0.066, 0.006, 0.175], [0.066, 0.036, 0.23], 0.0034, 1),
      del(skala, [-0.012, 0.026, -0.212], [0.012, 0.056, 0.228], 0.0024, 3),
    ]);
  });
}

// ------------------------------------------------------------------ materiale
/** palet = [[farve, slags], ...], højst fire. Alle ting deler samme shader, og kun tallene er forskellige. */
export function delMateriale(palet) {
  brugVaev('laeder', 'ridser', 'skal', 'bomuld');
  const m = new MeshStandardMaterial({ color: 0xffffff }),
    u = {
      uPal: { value: [0, 1, 2, 3].map(() => new Color()) },
      uSl: { value: [0, 1, 2, 3].map(() => new Vector3()) },
      uDy: { value: [0, 1, 2, 3].map(() => new Vector3()) },
      uVaev: { value: vaevninger() },
      uSne: { value: 0 },
    };
  m.userData.u = u;
  m.userData.palet = (p) =>
    [0, 1, 2, 3].forEach((i) => {
      const [f, s] = p[Math.min(i, p.length - 1)],
        [lag, ru, me, dyb, sne] = SLAGS[s];
      u.uPal.value[i].set(f);
      u.uSl.value[i].set(VAEV[lag], ru, me);
      u.uDy.value[i].set(dyb, sne, s === 'metal' || s === 'plast' ? 1 : 0);
    });
  m.userData.palet(palet);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 del; varying vec4 vD; varying vec3 vS, vNo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvD = del; vS = position; vNo = normal;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vD; varying vec3 vS, vNo; uniform vec3 uPal[4], uSl[4], uDy[4]; uniform mediump sampler2DArray uVaev; uniform float uSne; vec2 gH; vec3 gSl, gDy; float gGr, gSkr = 0.0, gSlidt = 0.0;
        float hD(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
        float nD(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(hD(i), hD(i + vec3(1, 0, 0)), f.x), mix(hD(i + vec3(0, 1, 0)), hD(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hD(i + vec3(0, 0, 1)), hD(i + vec3(1, 0, 1)), f.x), mix(hD(i + vec3(0, 1, 1)), hD(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
        vec4 flade(float lag, vec2 q){ return textureGrad(uVaev, vec3(q, lag), dFdx(q), dFdy(q)); }
        #ifdef HJELM
          uniform sampler2D uMk; uniform vec3 uTryk, uLuft[8], uMrk[6]; float gTryk = 0.0;
          // afstanden til kanten af en luftåbning, som luft() i hjelm.js
          float luft(vec2 p, vec3 m){ vec2 d = abs(p) - vec2(mix(m.x, m.y, clamp(p.y / m.z * 0.5 + 0.5, 0.0, 1.0)), m.z) + 0.0032; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - 0.0032; }
        #endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          // grænsen mellem to materialer er skarp på alle afstande, med en lille rille, hvor de er syet sammen
          float w = max(fwidth(vD.z), 0.02), t = smoothstep(-w, w, vD.z); int a = int(vD.x + 0.5), b = int(vD.y + 0.5);
          gSl = t > 0.5 ? uSl[b] : uSl[a]; gDy = mix(uDy[a], uDy[b], t); vec3 c = mix(uPal[a], uPal[b], t); gGr = a == b ? 0.0 : exp(-pow(vD.z / max(0.10, w), 2.0));
          // strukturen lægges på fra den side, fladen vender mest imod
          vec3 n = abs(vNo); vec2 q = n.x > n.y && n.x > n.z ? vS.zy : n.y > n.z ? vS.xz : vS.xy; vec4 v = flade(gSl.x, q / ${FLISE_M}); vec2 s = (v.xy * 255.0 - 128.0) / 127.0 * gDy.x;
          gH = vec2(dot(s, dFdx(q)), dot(s, dFdy(q)));
          float slid = nD(vS * 46.0) * 0.6 + nD(vS * 130.0) * 0.4; c *= (0.72 + 0.56 * v.b) * (0.93 + 0.14 * slid) * (1.0 - 0.45 * gGr);
          float kant = smoothstep(0.06, 0.3, vD.w + 0.12 * (slid - 0.5)), rille = smoothstep(0.0, -0.22, vD.w);
          c = mix(c, c * 0.7 + vec3(0.10), gDy.z * (kant * 0.55 + smoothstep(0.62, 0.9, slid) * 0.25) * (1.0 - gSl.z)); // hvor plasten er skrabet mat
          // skrammer på skrå efter stålkanter og rails: hvide i mørk plast og sorte i lys. Læder og gummi er blankslidt på toppene i stedet
          float ly = dot(c, vec3(0.3, 0.6, 0.1)), plet = smoothstep(0.46, 0.74, nD(vS * vec3(17.0, 26.0, 12.0) + 5.0));
          gSkr = (smoothstep(0.74, 0.86, nD(vec3(dot(q, vec2(0.82, 0.57)) * 15.0, dot(q, vec2(-0.57, 0.82)) * 850.0, 3.0))) + 0.7 * smoothstep(0.80, 0.90, nD(vec3(dot(q, vec2(0.96, -0.28)) * 24.0, dot(q, vec2(0.28, 0.96)) * 520.0, 8.0)))) * plet * gDy.z;
          c = mix(c, ly > 0.35 ? c * 0.42 : c * 0.7 + 0.17, clamp(gSkr, 0.0, 1.0) * 0.7); c *= 1.0 - (ly > 0.35 ? 0.20 : 0.0) * plet * gDy.z * (1.0 - gSl.z); // sort gummi og snavs, som ikke går af
          // læder og gummi bliver blanke og lysere på knoerne og mørke i folderne, hvor hånden bøjer
          { float bloed = 1.0 - gDy.z; gSlidt = bloed * smoothstep(0.05, 0.30, vD.w + 0.16 * (slid - 0.5)); c = mix(c, c * 1.5 + 0.012, gSlidt * 0.7); }
          c *= 1.0 - 0.6 * rille;
          #ifdef HJELM
            // luftåbningerne skæres ud af skallen, og kanten om dem er slebet skrå
            float hul = 1.0;
            for (int i = 0; i < 8; i += 4) { vec3 r = vec3(abs(vS.x), vS.yz) - uLuft[i]; hul = min(hul, abs(dot(r, cross(uLuft[i + 1], uLuft[i + 2]))) < 0.02 ? luft(vec2(dot(r, uLuft[i + 1]), dot(r, uLuft[i + 2])), uLuft[i + 3]) : 1.0); }
            vec2 dh = vec2(dFdx(hul), dFdy(hul));
            if (a == 0 && b == 0) {
              if (hul < 0.0) discard;
              float sk = 1.0 - clamp(hul / 0.0026, 0.0, 1.0);
              if (sk > 0.0) gH += 1.15 * sk * dh;
              c *= 1.0 - 0.25 * sk;
              // ordet foran og krabben bagpå er trykt på skallen
              for (int i = 0; i < 6; i += 3) {
                vec3 r = vS - uMrk[i]; float br = i == 0 ? MB0 : MB1; vec2 e = vec2(dot(r, uMrk[i + 1]), dot(r, uMrk[i + 2])) / br;
                vec2 t2 = i == 0 ? vec2(0.5 + e.x, 0.75 + e.y) : vec2(0.25 + e.x * 0.5, 0.25 + e.y * 0.5);
                float paa = step(abs(e.x), 0.5) * step(abs(e.y), i == 0 ? 0.2 : 0.5) * step(abs(dot(r, cross(uMrk[i + 1], uMrk[i + 2]))), 0.02);
                gTryk = max(gTryk, texture2D(uMk, t2).a * paa);
              }
              c = mix(c, uTryk * (0.9 + 0.1 * slid), gTryk * smoothstep(0.93, 0.80, slid + 0.05));
            }
          #endif
          diffuseColor.rgb = c;
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(gSl.y + (nD(vS * 70.0) - 0.4) * 0.30 + gSkr * 0.3 - gSlidt * 0.22, 0.12, 1.0);
        #ifdef HJELM
          roughnessFactor = mix(roughnessFactor, 0.38, gTryk * 0.8);
        #endif`,
      )
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = gSl.z;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 P = -vViewPosition, dX = dFdx(P), dY = dFdy(P), r1 = cross(dY, normal), r2 = cross(normal, dX); float det = dot(dX, r1);
          normal = normalize(abs(det) * normal - sign(det) * (gH.x * r1 + gH.y * r2));
          // Sne, der er blevet liggende på det, der vender opad, og pakket ned i rillerne. Den har en tykkelse, så kanten af den kaster sin egen skygge, og ude omkring ligger der et fint drys
          vec3 op = (vec4(normal, 0.0) * viewMatrix).xyz; float rl = smoothstep(0.03, -0.16, vD.w), l = nD(vS * 52.0) * 0.42 + nD(vS * 150.0) * 0.30 + nD(vS * 480.0) * 0.18 + nD(vS * 1300.0) * 0.10, op1 = smoothstep(-0.15, 0.80, op.y), d = uSne * gDy.y * (op1 * 1.45 + rl * (0.35 + 0.75 * op1)) - l, sne = smoothstep(-0.05, 0.13, d);
          if (uSne > 0.01) {
            float H = 0.0045 * smoothstep(-0.05, 0.40, d) + 0.0004 * sne * nD(vS * 1500.0); vec2 h = vec2(dFdx(H), dFdy(H)); normal = normalize(abs(det) * normal - sign(det) * (h.x * r1 + h.y * r2));
            sne = max(sne, uSne * op1 * 0.45 * smoothstep(0.45, 0.85, nD(vS * 1000.0)) * smoothstep(0.2, 0.6, l));
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.96), sne); roughnessFactor = mix(roughnessFactor, 0.85, sne); metalnessFactor *= 1.0 - sne;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'udstyr2';
  return m;
}
