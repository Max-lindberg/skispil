import { BufferAttribute, BufferGeometry, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { makeNoise, smooth } from '../../core/math.js';
import { slidt } from '../../render/lift.js';
import { Klump, stof as S, STOFFER } from './klump.js';
import { kanon, lanse, scooter } from './maskiner.js';

/**
 * Redskaber, borde, ski i sneen og alt det andet, der viser, at her er mennesker. Hver ting er bygget af rør, kasser og drejede former med hver sin farve, ruhed og metal,
 * og alt, hvad der står stille, lægges sammen i stykker ned ad bakken, så det hele kun koster et par tegnekald.
 */
const V = (x, y, z) => new Vector3(x, y, z),
  _o = V(0, 0, 0);

/** Materialet til alt i liv/, der ikke er mennesker. u = { uGloed: lampernes styrke, uBlink }. lokal = mønstret følger tingen, når den kører. */
export function tingMat(stoej, u, lokal = false) {
  const m = slidt(new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), stoej, {
      slid: 0.16,
      rim: lokal ? 0.55 : 0.8,
      farver: lokal,
    }),
    f = m.onBeforeCompile,
    k = m.customProgramCacheKey();
  m.onBeforeCompile = function (s, r) {
    f.call(this, s, r);
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aO; varying vec3 vO;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = aO;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vO; uniform vec4 uGloed;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vO.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vO.y;')
      .replace(
        '#include <emissivemap_fragment>',
        `if (vO.z > 0.5) totalEmissiveRadiance += vO.z < 1.5 ? vec3(1.0, 0.62, 0.28) * uGloed.x * (0.75 + 0.5 * gPlet) : vColor.rgb * (vO.z < 2.5 ? uGloed.y : uGloed.z);`,
      );
  };
  m.customProgramCacheKey = () => `${k} ting`;
  return m;
}

const sted = (t, hvor = 0) => {
    const m = new Matrix4().makeTranslation(t.x, t.y + hvor, t.z);
    // noget bredt ligger på bakken: skub i højden efter dens hældning, så intet svæver
    if (t.gx !== undefined) m.multiply(new Matrix4().set(1, 0, 0, 0, t.gx, 1, t.gz, 0, 0, 0, 1, 0, 0, 0, 0, 1));
    return m.multiply(new Matrix4().makeRotationY(t.yaw ?? 0));
  },
  haeld = (m, x, z) => m.multiply(new Matrix4().makeRotationX(x)).multiply(new Matrix4().makeRotationZ(z)),
  SKIFARVE = ['#d8d2c4', '#c84f28', '#23262c', '#e0b83a', '#3a5f94', '#d77aa0', '#6b8f8a', '#efece4'];

/** En ski på højkant: y er langs skien, og spidserne bøjer mod -z. */
function ski(K, x, y0, z, l, s, b = 0.05) {
  const n = 9,
    P = Array.from({ length: n + 1 }, (_, i) => {
      const q = (i / n) * 2 - 1,
        a = Math.abs(q);
      return [x, y0 + (i / n) * l, z - 0.1 * Math.max(0, (a - 0.74) / 0.26) ** 1.8, b * (0.82 + 0.4 * a * a) * (a > 0.97 ? 0.5 : 1)]; // prettier-ignore
    });
  for (let i = 0; i < n; i++) {
    const [a, b2] = [P[i], P[i + 1]],
      q = (p, d, e) => V(p[0] + d * p[3], p[1], p[2] + e);
    K.fir(q(a, 1, -0.006), q(a, -1, -0.006), q(b2, -1, -0.006), q(b2, 1, -0.006), s);
    K.fir(q(a, -1, 0.006), q(a, 1, 0.006), q(b2, 1, 0.006), q(b2, -1, 0.006), STOFFER.sort);
    for (const d of [-1, 1])
      d > 0
        ? K.fir(q(a, 1, 0.006), q(a, 1, -0.006), q(b2, 1, -0.006), q(b2, 1, 0.006), STOFFER.staal)
        : K.fir(q(a, -1, -0.006), q(a, -1, 0.006), q(b2, -1, 0.006), q(b2, -1, -0.006), STOFFER.staal);
  }
}

/** Slags → tegner tingen i klumpen K. t = { x, y, z, yaw, … }, r = tilfældige tal. */
export const TING = {
  /** et par ski stukket ned i sneen, let over kryds */
  skipar(K, t, r) {
    const s = S(SKIFARVE[Math.floor(r() * SKIFARVE.length)], 0.32),
      l = 1.66 + r() * 0.16;
    for (const d of [-1, 1]) {
      K.til(haeld(sted(t, -0.3), 0.06 + r() * 0.08, d * (0.05 + r() * 0.05)));
      ski(K, d * 0.07, 0, d * 0.02, l, s);
      for (const y of [0.62, 0.96]) K.kasse(d * 0.07, y, -0.035, 0.06, 0.12, 0.05, STOFFER.sort);
    }
    if (r() < 0.6)
      for (const d of [-1, 1]) {
        K.til(haeld(sted(t, -0.15), 0.12 * d, 0.1 + 0.06 * d));
        K.roer([V(0.28 + d * 0.03, 0, 0.1), V(0.28 + d * 0.03, 1.12, 0.1)], 0.008, STOFFER.galv, 5);
        K.roer([V(0.28 + d * 0.03, 1.1, 0.1), V(0.28 + d * 0.03, 1.26, 0.1)], 0.016, STOFFER.gummi, 6);
      }
  },
  braet(K, t, r) {
    K.til(haeld(sted(t, -0.28), 0.12 + r() * 0.1, (r() - 0.5) * 0.2));
    ski(K, 0, 0, 0, 1.52, S(SKIFARVE[Math.floor(r() * SKIFARVE.length)], 0.32), 0.125);
    for (const y of [0.52, 1.02]) {
      K.kasse(0, y, -0.03, 0.24, 0.13, 0.03, STOFFER.sort);
      K.kasse(0.1, y, -0.12, 0.03, 0.15, 0.17, STOFFER.sort, { drej: [0, 0.2, 0] });
    }
  },
  skovl(K, t, r) {
    K.til(haeld(sted(t, -0.2), 0.16 + r() * 0.12, (r() - 0.5) * 0.3));
    K.roer([V(0, 0.42, 0), V(0, 1.38, 0)], 0.017, STOFFER.trae, 7);
    K.kasse(0, 1.4, 0, 0.13, 0.03, 0.03, STOFFER.gummi);
    for (const d of [-1, 1]) K.fir(V(-0.15, 0, -0.02 * d), V(0.15 * 1, 0, -0.02 * d), V(0.14, 0.42, 0.02), V(-0.14, 0.42, 0.02), d > 0 ? STOFFER.staal : STOFFER.galv); // prettier-ignore
    K.fir(V(0.15, 0, -0.02), V(-0.15, 0, -0.02), V(-0.14, 0.42, 0.018), V(0.14, 0.42, 0.018), STOFFER.staal);
  },
  rive(K, t, r) {
    K.til(haeld(sted(t, -0.25), 0.1 + r() * 0.1, (r() - 0.5) * 0.24));
    K.roer([V(0, 0, 0), V(0, 1.85, 0)], 0.016, STOFFER.staal, 7);
    K.kasse(0, 1.86, 0, 0.84, 0.05, 0.03, STOFFER.trae);
    for (let i = 0; i < 15; i++) K.kasse(-0.39 + i * 0.0557, 1.91, 0, 0.013, 0.07, 0.013, STOFFER.trae, { f: 0 });
  },
  spand(K, t) {
    K.til(sted(t, -0.03));
    K.drejet([[0.12, 0], [0.155, 0.3], [0.163, 0.305], [0.163, 0.32], [0.15, 0.32]], STOFFER.orange, 14); // prettier-ignore
    K.drejet([[0.001, 0.26], [0.148, 0.262]], STOFFER.hvid, 14); // prettier-ignore
    K.roer(Array.from({ length: 9 }, (_, i) => V(Math.cos((i / 8) * Math.PI) * 0.16, 0.31 - Math.sin((i / 8) * Math.PI) * 0.12, 0.05)), 0.004, STOFFER.staal, 4); // prettier-ignore
  },
  /** bambus med en lille vimpel */
  bambus(K, t, r) {
    K.til(haeld(sted(t, -0.2), (r() - 0.5) * 0.12, (r() - 0.5) * 0.12));
    const h = t.h ?? 1.75;
    K.roer([V(0, 0, 0), V(0, h * 0.5, 0), V(0.01, h, 0)], [0.017, 0.015, 0.012], STOFFER.bambus, 6);
    for (let y = 0.35; y < h; y += 0.33) K.roer([V(0, y, 0), V(0, y + 0.012, 0)], 0.0185, STOFFER.graat, 6, false);
    if (t.flag !== false) {
      const s = t.farve ?? STOFFER.orange,
        A = V(0.01, h - 0.02, 0),
        B = V(0.01, h - 0.26, 0),
        C = V(0.17, h - 0.1 - r() * 0.03, 0.05),
        D = V(0.3, h - 0.16 - r() * 0.05, 0.02);
      for (const [a, b, c] of [[A, B, C], [C, B, D]]) (K.tri(a, b, c, s), K.tri(a, c, b, s)); // prettier-ignore
    }
  },
  /** en bunke pæle, der venter på at blive sat op */
  bunke(K, t, r) {
    K.til(sted(t));
    for (let i = 0; i < 11; i++) {
      const z = (i % 5) * 0.05 - 0.1 + (r() - 0.5) * 0.04,
        y = 0.03 + Math.floor(i / 5) * 0.038,
        a = (r() - 0.5) * 0.16,
        e = r() * 0.25;
      K.roer([V(-1.1 + e, y, z - a), V(1 + e, y + 0.015, z + a)], [0.017, 0.013], STOFFER.bambus, 5);
    }
    K.kasse(0.25, 0.06, 0, 0.05, 0.15, 0.36, STOFFER.orange);
  },
  /** skiltet før et stort hop: størrelsen, og hvor langt der er over. Det vender op ad bakken */
  hopskilt(K, t, r) {
    K.til(haeld(sted(t), (r() - 0.5) * 0.05, (r() - 0.5) * 0.07));
    for (const x of [-0.6, 0.6]) K.roer([V(x, -0.5, 0), V(x, 2.1, 0)], 0.034, STOFFER.trae, 6);
    K.kasse(0, 1.5, 0.045, 1.52, 1.1, 0.02, STOFFER.orange);
    K.kasse(0, 1.5, 0.055, 1.44, 1.02, 0.03, STOFFER.sort);
    skrift(K, t.str, 0, 1.73, 0.076, 0.36 * t.str.length + 0.12, 0.42, STOFFER.orange);
    skrift(K, `${t.gab}M`, 0, 1.2, 0.076, 0.92, 0.3, STOFFER.hvid);
    K.kasse(0.1, 2.07, 0.05, 1.1, 0.05, 0.1, STOFFER.hvid);
  },
  /** reb i en blød bue fra (x, y, z) til t.til, med små vimpler */
  reb(K, t) {
    K.til(new Matrix4());
    const n = 9,
      L = Array.from({ length: n + 1 }, (_, i) => {
        const q = i / n;
        return V(
          t.x + (t.til[0] - t.x) * q,
          t.y + (t.til[1] - t.y) * q - 0.5 * q * (1 - q),
          t.z + (t.til[2] - t.z) * q,
        );
      });
    K.roer(L, 0.0065, STOFFER.reb, 4, false);
    for (let i = 1; i < n; i++) {
      const p = L[i],
        d = L[i + 1].clone().sub(p).setLength(0.06),
        a = p.clone().sub(d),
        b = p.clone().add(d),
        c = p.clone().add(_o.set(0.01, -0.2, 0.012)),
        s = i % 2 ? STOFFER.orange : STOFFER.sort;
      K.tri(a, c, b, s);
      K.tri(a, b, c, s);
    }
  },
  /** en kasse, der er taget ind til reparation, på to bukke, med skilt og værktøj */
  vaerksted(K, t, r) {
    K.til(sted(t));
    for (const x of [-1.05, 1.05]) {
      for (const d of [-1, 1]) for (const e of [-1, 1]) K.roer([V(x + e * 0.05, 0.62, 0), V(x + e * 0.16, -0.12, d * 0.34)], 0.022, STOFFER.trae, 5); // prettier-ignore
      K.kasse(x, 0.65, 0, 0.09, 0.09, 0.8, STOFFER.trae);
    }
    K.kasse(0, 0.79, 0, 3.1, 0.16, 0.42, STOFFER.sort);
    for (const d of [-1, 1]) K.kasse(0, 0.87, d * 0.21, 3.1, 0.05, 0.03, STOFFER.staal);
    K.kasse(0.55, 0.9, 0.02, 0.34, 0.03, 0.05, STOFFER.gul, { drej: [0, 0.5, 0] });
    K.kasse(-0.5, 0.91, 0.05, 0.2, 0.07, 0.07, STOFFER.blaa, { drej: [0, 0.3, 0] });
    K.roer([V(-0.56, 0.9, 0.05), V(-0.6, 0.79 + 0.2, -0.1)], 0.02, STOFFER.gummi, 6);
    // værktøjskassen står i sneen
    K.kasse(1.9, 0.14, 0.5, 0.5, 0.24, 0.24, STOFFER.roed, { drej: [0, 0.4, 0] });
    K.roer(
      [V(1.75, 0.27, 0.55), V(1.78, 0.33, 0.54), V(2.02, 0.33, 0.45), V(2.05, 0.27, 0.44)],
      0.012,
      STOFFER.sort,
      5,
    );
    // skiltet på to pæle
    for (const x of [-0.42, 0.42]) K.roer([V(x - 0.2, -0.3, -1.15), V(x - 0.2, 1.42, -1.15)], 0.02, STOFFER.bambus, 6);
    K.kasse(-0.2, 1.16, -1.12, 1.04, 0.5, 0.025, STOFFER.gul);
    skrift(K, 'CLOSED', -0.2, 1.16, -1.104, 0.9, 0.2, STOFFER.sort);
    skrift(K, 'CLOSED', -0.2, 1.16, -1.136, 0.9, 0.2, STOFFER.sort, true);
  },
  /** stativ med ski */
  stativ(K, t, r) {
    const l = t.l ?? 3.4;
    K.til(sted(t));
    for (const x of [-l / 2, l / 2]) {
      K.roer([V(x, -0.2, 0.32), V(x, 1.12, -0.12), V(x, 1.12, -0.12)], 0.028, STOFFER.trae, 6);
      K.roer([V(x, -0.2, -0.5), V(x, 1.12, -0.12)], 0.028, STOFFER.trae, 6);
    }
    K.roer([V(-l / 2 - 0.1, 1.1, -0.12), V(l / 2 + 0.1, 1.1, -0.12)], 0.034, STOFFER.trae, 7);
    K.roer([V(-l / 2 - 0.1, 0.42, 0.12), V(l / 2 + 0.1, 0.42, 0.12)], 0.026, STOFFER.trae, 6);
    for (let x = -l / 2 + 0.18; x < l / 2 - 0.1; x += 0.27 + r() * 0.1) {
      if (r() < 0.2) continue;
      const s = S(SKIFARVE[Math.floor(r() * SKIFARVE.length)], 0.32),
        h = 1.62 + r() * 0.2;
      for (const d of [0, 1]) {
        K.til(haeld(sted(t).multiply(new Matrix4().makeTranslation(x + d * 0.115, -0.06, 0.36)), -0.36 - r() * 0.03, (r() - 0.5) * 0.05)); // prettier-ignore
        ski(K, 0, 0, 0, h, s);
        for (const y of [0.66, 0.98]) K.kasse(0, y, -0.04, 0.06, 0.12, 0.06, STOFFER.sort);
      }
    }
  },
  /** bord med bænke, krus og en flaske */
  bord(K, t, r) {
    K.til(sted(t));
    for (const z of [-0.29, -0.095, 0.1, 0.295]) K.kasse(0, 0.74, z, 1.85, 0.04, 0.18, STOFFER.trae);
    for (const d of [-1, 1]) for (const x of [-0.46, -0.32]) K.kasse(0, 0.45, d * (0.4 - x), 1.85, 0.04, 0.13, STOFFER.trae); // prettier-ignore
    for (const x of [-0.66, 0.66]) {
      for (const d of [-1, 1]) K.roer([V(x, 0.72, d * 0.18), V(x, -0.1, d * 0.62)], 0.035, STOFFER.graat, 5);
      K.kasse(x, 0.42, 0, 0.05, 0.08, 1.7, STOFFER.graat);
    }
    for (let i = 0, n = 4 + Math.floor(r() * 5); i < n; i++) {
      const x = -0.8 + r() * 1.6,
        z = -0.3 + r() * 0.6,
        s = [STOFFER.papir, STOFFER.orange, STOFFER.papir, STOFFER.sort][Math.floor(r() * 4)];
      K.drejet([[0.03, 0], [0.04, 0.1], [0.042, 0.102], [0.036, 0.1]], s, 8, V(x, 0.765, z)); // prettier-ignore
    }
    if (r() < 0.7) K.drejet([[0.034, 0], [0.036, 0.16], [0.014, 0.21], [0.014, 0.25]], STOFFER.groen, 8, V(0.2, 0.765, 0.1)); // prettier-ignore
    if (r() < 0.6) hjelm(K, V(-0.45 + r() * 0.3, 0.77, -0.1), S(SKIFARVE[Math.floor(r() * 4)], 0.4));
  },
  rygsaek(K, t, r) {
    K.til(haeld(sted(t, -0.05), -0.35, 0.1));
    const s = [STOFFER.groen, STOFFER.sort, STOFFER.blaa, STOFFER.orange][Math.floor(r() * 4)];
    K.drejet([[0.14, 0], [0.175, 0.06], [0.18, 0.28], [0.15, 0.42], [0.07, 0.48]], s, 10); // prettier-ignore
    K.kasse(0, 0.2, -0.17, 0.22, 0.2, 0.08, s, { f: 0.03 });
    for (const x of [-0.08, 0.08]) K.roer([V(x, 0.4, 0.14), V(x, 0.28, 0.22), V(x, 0.08, 0.17)], 0.018, STOFFER.sort, 4); // prettier-ignore
  },
  /** en tabt luffe */
  luffe(K, t) {
    K.til(haeld(sted(t, 0.02), 0, 0.2));
    K.roer([V(0, 0.02, 0.1), V(0, 0.035, 0.03), V(0, 0.04, -0.05), V(0, 0.028, -0.12), V(0, 0.02, -0.14)], [0.045, 0.042, 0.05, 0.036, 0.012], STOFFER.sort, 8); // prettier-ignore
    K.roer([V(0.03, 0.03, 0), V(0.075, 0.03, -0.045), V(0.08, 0.025, -0.075)], [0.02, 0.019, 0.01], STOFFER.sort, 6);
    K.roer([V(0, 0.02, 0.13), V(0, 0.021, 0.09)], 0.048, STOFFER.orange, 8);
  },
  hoejttaler(K, t) {
    K.til(haeld(sted(t, -0.02), -0.06, 0));
    K.kasse(0, 0.16, 0, 0.52, 0.28, 0.2, STOFFER.sort, { f: 0.03 });
    for (const x of [-0.14, 0.14]) {
      K.roer([V(x, 0.16, -0.1), V(x, 0.16, -0.112)], [0.1, 0.094], STOFFER.gummi, 14);
      K.roer([V(x, 0.16, -0.112), V(x, 0.16, -0.104)], [0.075, 0.02], STOFFER.galv, 12);
    }
    K.roer([V(-0.2, 0.3, 0), V(-0.19, 0.36, 0), V(0.19, 0.36, 0), V(0.2, 0.3, 0)], 0.014, STOFFER.gummi, 6);
  },
  daase(K, t, r) {
    const l = r() < 0.6;
    K.til(haeld(sted(t, l ? 0.03 : -0.02), l ? 1.5 : 0.1, r() * 0.3));
    K.drejet([[0.024, 0], [0.033, 0.008], [0.033, 0.112], [0.026, 0.12]], [STOFFER.roed, STOFFER.staal, STOFFER.blaa, STOFFER.staal][Math.floor(r() * 4)], 9); // prettier-ignore
  },
  /** salt og gødning til hårdere sne, stablet på en palle */
  saekke(K, t, r) {
    K.til(sted(t));
    for (const z of [-0.4, 0, 0.4]) K.kasse(0, 0.06, z, 1.15, 0.1, 0.1, STOFFER.graat);
    for (let i = 0; i < 6; i++) K.kasse(-0.5 + i * 0.2, 0.125, 0, 0.13, 0.025, 0.95, STOFFER.graat);
    for (let y = 0; y < 3; y++)
      for (let i = 0; i < 2 - (y === 2 ? 1 : 0); i++)
        K.kasse(-0.27 + i * 0.54 + (r() - 0.5) * 0.07, 0.22 + y * 0.145, (r() - 0.5) * 0.05, 0.5, 0.15, 0.78, STOFFER.saek, { f: 0.06, drej: [0, (r() - 0.5) * 0.16, 0] }); // prettier-ignore
    K.kasse(-0.2, 0.52, -0.05, 0.2, 0.012, 0.4, STOFFER.blaa, { drej: [0, 0.1, 0] });
  },
  scooter(K, t) {
    K.til(sted(t));
    scooter(K);
  },
  kanon(K, t) {
    K.til(sted(t));
    kanon(K);
  },
  lanse(K, t) {
    K.til(sted(t));
    lanse(K);
  },
  skorsten(K, t) {
    K.til(sted(t));
    K.roer([V(0, -0.2, 0), V(0, 1.15, 0)], 0.09, STOFFER.galv, 9);
    K.drejet([[0.16, 0], [0.03, 0.12]], STOFFER.galv, 9, V(0, 1.2, 0)); // prettier-ignore
  },
  hjelm(K, t, r) {
    K.til(sted(t));
    hjelm(K, V(0, 0, 0), S(SKIFARVE[Math.floor(r() * 8)], 0.4));
  },
  /** parkens lille skur: brædder, sne på taget, lys i vinduet og en skorsten */
  skur(K, t, r) {
    K.til(sted(t));
    const b = 3.6,
      d = 2.8,
      h = 2.3;
    for (let y = 0; y < 10; y++) {
      const s = [...STOFFER.trae];
      const l = 0.62 + 0.3 * r();
      for (let i = 0; i < 3; i++) s[i] = (s[i] * 0.55 + STOFFER.graat[i] * 0.45) * l;
      K.kasse(0, -0.45 + y * 0.28 + 0.14, 0, b + (y % 2) * 0.03, 0.276, d + (y % 2) * 0.03, s, { f: 0.02 });
    }
    for (const x of [-1, 1]) for (const z of [-1, 1]) K.kasse((x * b) / 2, h / 2 - 0.1, (z * d) / 2, 0.13, h + 0.3, 0.13, STOFFER.graat); // prettier-ignore
    // taget med gavle
    const T = (y, u, s, tyk) => {
      for (const e of [-1, 1]) {
        const a = V(-b / 2 - u, y, (e * d) / 2 + e * u),
          q = V(b / 2 + u, y, (e * d) / 2 + e * u),
          c = V(b / 2 + u, y + 0.85, 0),
          f = V(-b / 2 - u, y + 0.85, 0),
          op = V(0, tyk, 0),
          L = [a, q, c, f].map((p) => p.clone().add(op));
        const F = (A, B, C, D) => (e > 0 ? K.fir(A, B, C, D, s) : K.fir(A, D, C, B, s));
        F(L[0], L[1], L[2], L[3]);
        F(q, a, f, c);
        F(a, q, L[1], L[0]);
        F(q, c, L[2], L[1]);
        F(f, a, L[0], L[3]);
      }
    };
    for (const x of [-1, 1]) for (const e of [0]) K.tri(V((x * b) / 2, h, d / 2), V((x * b) / 2, h + 0.85, e), V((x * b) / 2, h, -d / 2), x > 0 ? STOFFER.trae : STOFFER.trae), K.tri(V((x * b) / 2, h, d / 2), V((x * b) / 2, h, -d / 2), V((x * b) / 2, h + 0.85, e), STOFFER.trae); // prettier-ignore
    T(h - 0.06, 0.32, STOFFER.graat, 0.07);
    T(h + 0.02, 0.3, S('#eef2f8', 0.9), 0.24);
    // vindue og dør mod det sted, t.yaw peger (-z)
    K.kasse(-0.75, 1.25, -d / 2 - 0.02, 1.2, 0.86, 0.06, STOFFER.graat);
    K.kasse(-0.75, 1.25, -d / 2 - 0.05, 1.04, 0.7, 0.03, STOFFER.rude, { f: 0 });
    K.kasse(-0.75, 1.25, -d / 2 - 0.07, 0.04, 0.7, 0.02, STOFFER.graat, { f: 0 });
    K.kasse(-0.75, 1.25, -d / 2 - 0.07, 1.04, 0.04, 0.02, STOFFER.graat, { f: 0 });
    K.kasse(0.85, 0.92, -d / 2 - 0.03, 0.95, 2.0, 0.06, STOFFER.graat);
    for (let i = 0; i < 5; i++)
      K.kasse(0.85 - 0.33 + i * 0.165, 0.92, -d / 2 - 0.06, 0.155, 1.86, 0.05, S('#6b3a2a', 0.8));
    K.roer([V(0.55, 0.95, -d / 2 - 0.08), V(0.55, 1.1, -d / 2 - 0.1), V(0.55, 1.1, -d / 2 - 0.1)], 0.015, STOFFER.staal, 5); // prettier-ignore
    K.kasse(0.85, -0.06, -d / 2 - 0.5, 1.1, 0.12, 0.8, STOFFER.trae);
    K.roer([V(1.1, h + 0.2, 0.5), V(1.1, h + 1.35, 0.5)], 0.085, STOFFER.galv, 9);
    K.drejet([[0.15, 0], [0.03, 0.11]], STOFFER.galv, 9, V(1.1, h + 1.42, 0.5)); // prettier-ignore
  },
};
function hjelm(K, o, s) {
  K.roer(
    [
      [0.115, 0.0],
      [0.128, 0.05],
      [0.12, 0.11],
      [0.09, 0.155],
      [0.045, 0.178],
      [0.004, 0.182],
    ].map(([, y]) => V(o.x, o.y + y, o.z)),
    [0.115, 0.128, 0.12, 0.09, 0.045, 0.004],
    s,
    12,
  );
  K.kasse(o.x, o.y + 0.055, o.z - 0.125, 0.17, 0.075, 0.03, STOFFER.glas, { f: 0.012 });
}

/** Store bogstaver af flade streger, så skilte kan læses uden billeder. */
const BOGSTAV = {
  0: 'M0 0L0 1L1 1L1 0L0 0',
  1: 'M.5 0L.5 1L.2 .75',
  2: 'M1 0L0 0L0 .5L1 .5L1 1L0 1',
  3: 'M0 0L1 0L1 1L0 1M1 .5L.2 .5',
  4: 'M1 0L1 1M1 .5L0 .5L0 1',
  5: 'M0 0L1 0L1 .5L0 .5L0 1L1 1',
  6: 'M1 1L0 1L0 0L1 0L1 .5L0 .5',
  7: 'M0 1L1 1L.4 0',
  8: 'M0 0L0 1L1 1L1 0L0 0M0 .5L1 .5',
  9: 'M0 0L1 0L1 1L0 1L0 .5L1 .5',
  M: 'M0 0L0 1L.5 .4L1 1L1 0',
  X: 'M0 0L1 1M0 1L1 0',
  C: 'M1 0L0 0L0 1L1 1',
  L: 'M0 1L0 0L1 0',
  O: 'M0 0L0 1L1 1L1 0L0 0',
  S: 'M0 0L1 0L1 .5L0 .5L0 1L1 1',
  E: 'M1 0L0 0L0 1L1 1M0 .5L.8 .5',
  D: 'M0 0L0 1L.7 1L1 .75L1 .25L.7 0L0 0', // prettier-ignore
};
function skrift(K, ord, x, y, z, b, h, s, bag = false) {
  const n = ord.length,
    w = (b / n) * 0.66,
    t = h * 0.13;
  [...ord].forEach((c, i) => {
    const x0 = x + (bag ? -1 : 1) * (-b / 2 + (i + 0.17) * (b / n)),
      L = BOGSTAV[c].split('M').slice(1);
    for (const l of L) {
      const P = l.split('L').map((q) => q.split(' ').map(Number));
      for (let j = 1; j < P.length; j++) {
        const [a, q] = [P[j - 1], P[j]].map(([u, v]) => V(x0 + (bag ? -1 : 1) * u * w, y - h / 2 + v * h, z)),
          d = q
            .clone()
            .sub(a)
            .setLength(t / 2),
          e = V(-d.y, d.x, 0);
        a.sub(d);
        q.add(d);
        const F = [a.clone().sub(e), q.clone().sub(e), q.clone().add(e), a.clone().add(e)];
        K.fir(...(bag ? [F[1], F[0], F[3], F[2]] : F), s);
        K.fir(...(bag ? F : [F[1], F[0], F[3], F[2]]), s);
      }
    }
  });
}

/** Det, der er for tungt til at blive revet med. */
const TUNGT = new Set(['skur', 'skorsten', 'scooter', 'kanon', 'lanse']);

/** Bygger alle de faste ting: ét net for hver 240 m ned ad bakken. */
export function bygTing(liste, r, mat) {
  const B = new Map();
  for (const t of liste) {
    const k = Math.floor(t.z / 240);
    if (!B.has(k)) B.set(k, new Klump());
    const K = B.get(k);
    TING[t.slags](K, t, r);
  }
  return [...B.values()].map((K) => {
    const m = new Mesh(K.geometri(), mat);
    m.castShadow = m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    return m;
  });
}

/**
 * Dynger af sne: det, der er skovlet op, en vold at sidde på og bakken foran en snekanon. L = [{ x, s, r, h, l (længere ned ad vinden), yaw, klump (0-1) }].
 * De tegnes med sneens eget materiale, så lys og skygge er det samme som på bakken.
 */
export function bygDynger(L, T, mat, seed) {
  const n = makeNoise(seed + 71),
    p = [],
    N = [],
    I = [];
  for (const { x, s, r, h, l = 1, yaw = 0, klump = 0.3 } of L) {
    const R = 11,
      K = 26,
      o = p.length / 3,
      c = Math.cos(yaw),
      q = Math.sin(yaw),
      hoej = (X, Z) => {
        const u = (X - x) * c - (Z + s) * q,
          w = ((X - x) * q + (Z + s) * c) / l,
          d = Math.hypot(u, w) / r,
          k = Math.max(0, 1 - d * d);
        return (
          h * (k ** 1.35 * (1 + klump * 0.55 * n((X * 1.7) / r ** 0.5, (Z * 1.7) / r ** 0.5)) + klump * 0.22 * k ** 0.5 * n(X * 5.1, Z * 5.1)) - // prettier-ignore
          0.12 * smooth(0.9, 1.06, d)
        );
      },
      y = (X, Z) => T.height(X, Z) + T.powder(X, Z) + hoej(X, Z);
    for (let i = 0; i <= R; i++)
      for (let j = 0; j <= K; j++) {
        const a = (j / K) * Math.PI * 2,
          e = (i / R) ** 0.85 * r * 1.06,
          u = Math.cos(a) * e,
          w = Math.sin(a) * e * l,
          X = x + u * c + w * q,
          Z = -s - u * q + w * c,
          D = 0.07,
          gx = (y(X + D, Z) - y(X - D, Z)) / (2 * D),
          gz = (y(X, Z + D) - y(X, Z - D)) / (2 * D),
          v = 1 / Math.hypot(gx, 1, gz);
        p.push(X, y(X, Z), Z);
        N.push(-gx * v, v, -gz * v);
      }
    const M = K + 1;
    for (let i = 0; i < R; i++)
      for (let j = 0; j < K; j++) {
        const a = o + i * M + j;
        I.push(a, a + 1, a + M, a + 1, a + M + 1, a + M);
      }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
  g.setAttribute('normal', new BufferAttribute(Float32Array.from(N), 3));
  g.setAttribute('dye', new BufferAttribute(new Float32Array(p.length / 3), 1));
  g.setIndex(I);
  const m = new Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  m.matrixAutoUpdate = false;
  return m;
}
