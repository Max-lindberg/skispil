import {
  BoxGeometry,
  BufferAttribute,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry } from './traeer.js';

/**
 * Stolelift og lysmaster, bygget af rør og plader. Alt i én farvelagt klump pr. ting, så hver slags tegnes med ét kald.
 * Farvens fjerde tal siger, hvad det er: 1 = metal, 0,5 = beton, gummi og måtter, 0,25 = is og 0 = sne. Metallet får ridser, rust og rim i slidt().
 */
const V = (x, y, z) => new Vector3(x, y, z),
  stof = (r, g, b, slags = 1) => Object.assign(new Color(r, g, b), { slags }),
  GALV = stof(0.36, 0.38, 0.4),
  SORT = stof(0.02, 0.022, 0.025),
  PUDE = stof(0.035, 0.037, 0.042, 0.5),
  ORANGE = stof(0.9, 0.12, 0.012, 0.5),
  BETON = stof(0.3, 0.3, 0.295, 0.5),
  MAATTE = stof(0.62, 0.085, 0.012, 0.5),
  REM = stof(0.03, 0.032, 0.036, 0.5),
  IS = stof(0.62, 0.74, 0.82, 0.25),
  SNE = stof(0.9, 0.915, 0.94, 0);

const farv = (g, c) => {
    const n = g.attributes.position.count,
      a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b, c.slags ?? 1], i * 4);
    g.setAttribute('color', new BufferAttribute(a, 4));
    g.deleteAttribute('uv');
    return g; // hjørnerne deles stadig mellem trekanterne: der er 150 stole og over 100 master
  },
  kasse = (w, h, d, x, y, z, c) => farv(new BoxGeometry(w, h, d).translate(x, y, z), c),
  roer = (P, r, c, n = 14, k = 8) =>
    farv(new TubeGeometry(new CatmullRomCurve3(P, false, 'catmullrom', 0.25), n, r, k), c),
  hjul = (x, y, z, r, c) => farv(new CylinderGeometry(r, r, 0.09, 11).rotateZ(Math.PI / 2).translate(x, y, z), c),
  /** Sne på en vandret bjælke: klatter, der er vokset sammen. w x d = bjælkens overside med midten i (x, y, z) */
  bjaelkesne = (w, d, h, x, y, z, rng, fin = 7) => {
    const L = [],
      lang = Math.max(w, d),
      n = Math.max(1, Math.round(lang / (Math.min(w, d) * 1.1 + 0.12)));
    for (let i = 0; i < n; i++) {
      if (n > 3 && rng() < 0.16) continue; // vinden har taget et stykke
      const t = ((i + 0.5) / n - 0.5) * lang,
        r = (lang / n) * (0.62 + rng() * 0.3);
      L.push(
        farv(
          new SphereGeometry(1, fin, fin >> 1, rng() * 6, 6.2832, 0, 1.75)
            .scale(w > d ? r : w * 0.56, h * (0.6 + rng() * 0.6), w > d ? d * 0.56 : r)
            .translate(x + (w > d ? t : 0), y, z + (w > d ? 0 : t)),
          SNE,
        ),
      );
    }
    return L;
  },
  /** Istapper under en kant fra x0 til x1 */
  tapper = (n, lang, x0, x1, y, z, rng) =>
    Array.from({ length: n }, (_, i) => {
      const l = lang * (0.2 + rng() ** 2 * 0.9),
        x = x0 + ((i + rng() * 0.8) / n) * (x1 - x0);
      return farv(new ConeGeometry(0.006 + l * 0.035, l, 5, 1, true).rotateX(Math.PI).translate(x, y - l / 2, z), IS);
    });

/** Liftmasten: 10,2 m høj, wiren ligger 2,4 m ude til hver side i højden 10,4. Nul er ved sneen. */
export function liftmast() {
  const rng = mulberry(61),
    L = [
      farv(new CylinderGeometry(0.21, 0.34, 10.4, 16).translate(0, 4.9, 0), GALV),
      // betonfoden stikker lige op af driven, og flangen er boltet på
      farv(new CylinderGeometry(0.6, 0.7, 1.1, 18).translate(0, -0.42, 0), BETON),
      farv(new CylinderGeometry(0.47, 0.47, 0.05, 18).translate(0, 0.155, 0), GALV),
      kasse(5.0, 0.3, 0.34, 0, 9.86, 0, GALV),
      kasse(3.0, 0.16, 0.24, 0, 9.62, 0, GALV),
      // løfteåget øverst, som montørerne hænger wiren i
      roer([V(-1.1, 10, 0), V(-0.75, 11.1, 0), V(0.75, 11.1, 0), V(1.1, 10, 0)], 0.05, GALV, 12, 6),
      ...bjaelkesne(4.9, 0.34, 0.19, 0, 10.0, 0, rng),
      ...tapper(26, 0.5, -2.4, 2.4, 9.72, 0.16, rng),
      ...tapper(14, 0.34, -1.4, 1.4, 9.55, -0.11, rng),
    ];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 6.2832;
    L.push(
      farv(new CylinderGeometry(0.022, 0.022, 0.08, 5).translate(Math.sin(a) * 0.41, 0.2, Math.cos(a) * 0.41), GALV),
    );
  }
  // måtten rundt om foden, spændt fast med remme
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * 6.2832;
    L.push(farv(new BoxGeometry(0.31, 1.72, 0.13).translate(0, 1.12, 0.41).rotateY(a), MAATTE));
  }
  for (const y of [0.55, 1.7])
    L.push(farv(new CylinderGeometry(0.487, 0.487, 0.05, 20, 1, true).translate(0, y, 0), REM));
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * 6.2832;
    L.push(
      farv(
        new SphereGeometry(1, 6, 2, 0, 6.2832, 0, 1.7)
          .scale(0.16, 0.05 + rng() * 0.05, 0.075)
          .translate(0, 1.97, 0.41)
          .rotateY(a),
        SNE,
      ),
    );
  }
  for (const s of [-1, 1]) {
    const x = s * 2.4;
    L.push(kasse(0.07, 0.17, 2.9, x + 0.09, 10.14, 0, GALV), kasse(0.07, 0.4, 0.3, x + 0.09, 10.0, 0, GALV));
    for (let i = 0; i < 8; i++) L.push(hjul(x, 10.2, -1.3 + i * 0.371, 0.17, SORT));
    // gangbro med gelænder, og sneen, der bliver liggende på den
    L.push(kasse(0.5, 0.03, 3.0, x + s * 0.5, 9.72, 0, GALV), ...bjaelkesne(0.46, 2.9, 0.2, x + s * 0.5, 9.73, 0, rng));
    L.push(...tapper(9, 0.4, x + s * 0.27, x + s * 0.74, 9.7, 1.49, rng));
    for (const h of [0.55, 1.05])
      L.push(roer([V(x + s * 0.74, 9.72 + h, -1.5), V(x + s * 0.74, 9.72 + h, 1.5)], 0.016, GALV, 1, 5));
    for (const z of [-1.5, 0, 1.5])
      L.push(roer([V(x + s * 0.74, 9.72, z), V(x + s * 0.74, 10.77, z)], 0.016, GALV, 1, 5));
  }
  // stige
  for (const z of [-0.2, 0.2]) L.push(roer([V(0.44, 2.2, z), V(0.36, 9.8, z)], 0.018, GALV, 1, 5));
  for (let y = 2.4; y < 9.8; y += 0.32) L.push(kasse(0.02, 0.02, 0.4, 0.44 - (y - 1.8) * 0.01, y, 0, GALV));
  return mergeGeometries(L);
}

/** En stol til fire. Nul er på wiren, og den, der sidder i den, kigger mod -z. */
export function liftstol() {
  const b = 1.02,
    L = [
      kasse(0.12, 0.1, 0.36, 0, 0.0, 0, SORT),
      roer([V(0, -0.02, 0), V(0, -0.35, 0.1), V(0, -1.35, 0.5), V(0, -1.6, 0.52)], 0.032, GALV, 9, 5),
      roer(
        [V(-b, -2.52, 0.2), V(-b, -1.72, 0.4), V(-b * 0.8, -1.6, 0.46), V(b * 0.8, -1.6, 0.46), V(b, -1.72, 0.4), V(b, -2.52, 0.2)], // prettier-ignore
        0.026,
        GALV,
        20,
        5,
      ),
    ];
  for (let i = 0; i < 4; i++) {
    const x = -0.765 + i * 0.51,
      ryg = new BoxGeometry(0.46, 0.5, 0.06).rotateX(0.2).translate(x, -2.17, 0.31);
    L.push(kasse(0.48, 0.075, 0.47, x, -2.5, 0.02, PUDE), farv(ryg, i % 3 ? PUDE : ORANGE));
  }
  const rng = mulberry(17);
  L.push(kasse(2.06, 0.05, 0.05, 0, -2.57, -0.2, SORT), kasse(2.06, 0.05, 0.05, 0, -2.57, 0.2, SORT));
  // der hænger 150 stole på wiren, så hver trekant tæller
  L.push(...bjaelkesne(1.9, 0.34, 0.07, 0, -2.465, 0.06, rng, 6));
  for (const x of [-b, b])
    L.push(
      roer([V(x, -2.52, 0.2), V(x, -2.56, -0.24)], 0.022, GALV, 1, 6),
      // bøjlen og fodstøtten
      roer([V(x * 0.98, -1.95, 0.34), V(x * 0.98, -2.12, -0.2), V(x * 0.9, -2.2, -0.42)], 0.018, SORT, 5, 5),
      roer([V(x * 0.42, -2.2, -0.42), V(x * 0.42, -2.75, -0.52), V(x * 0.42, -3.0, -0.44)], 0.016, SORT, 5, 5),
    );
  L.push(
    roer([V(-b * 0.9, -2.2, -0.42), V(b * 0.9, -2.2, -0.42)], 0.024, SORT, 1, 7),
    roer([V(-b * 0.7, -3.0, -0.44), V(b * 0.7, -3.0, -0.44)], 0.016, SORT, 1, 6),
  );
  return mergeGeometries(L);
}

/** Lysmasten: 9 m stålrør med en bom og fire projektører. Selve glasset er en anden klump, for det lyser. */
export function lysmast() {
  const rng = mulberry(83),
    L = [
      farv(new CylinderGeometry(0.065, 0.115, 9.1, 12).translate(0, 4.5, 0), GALV),
      farv(new CylinderGeometry(0.2, 0.2, 0.05, 12).translate(0, 0.16, 0), GALV),
      farv(new CylinderGeometry(0.3, 0.36, 0.9, 12).translate(0, -0.32, 0), BETON),
      kasse(1.75, 0.08, 0.08, 0, 8.86, 0, GALV),
      kasse(0.22, 0.42, 0.14, 0, 1.6, 0.13, SORT),
      kasse(0.05, 1.3, 0.03, 0, 0.75, 0.115, SORT), // kabelrøret op til skabet
      ...bjaelkesne(0.24, 0.16, 0.09, 0, 1.81, 0.13, rng),
      ...tapper(9, 0.3, -0.85, 0.85, 8.83, 0.03, rng),
    ],
    G = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 6.2832 + 0.7;
    L.push(
      farv(new CylinderGeometry(0.016, 0.016, 0.07, 4).translate(Math.sin(a) * 0.165, 0.2, Math.cos(a) * 0.165), GALV),
    );
  }
  for (let i = 0; i < 4; i++) {
    const x = -0.66 + i * 0.44,
      hus = new BoxGeometry(0.36, 0.3, 0.13).rotateX(0.5).translate(x, 9.07, 0.02),
      glas = new BoxGeometry(0.31, 0.25, 0.012).rotateX(0.5).translate(x, 9.035, 0.084);
    L.push(farv(hus, SORT), farv(new TorusGeometry(0.05, 0.012, 4, 7).translate(x, 8.92, 0), GALV));
    if (i !== 2) L.push(...bjaelkesne(0.35, 0.2, 0.12, x, 9.2, -0.05, rng));
    G.push(farv(glas, new Color(1, 1, 1)));
  }
  return [mergeGeometries(L), mergeGeometries(G)];
}

/**
 * Brugt metal og maling: skiene har slidt lange, blanke striber i oversiden, malingen er afskallet i kanterne, rusten løber ned fra samlingerne, og fladerne har buler.
 * Rimen sidder, hvor vinden kommer fra, og på alt, der vender opad. rust, bule og frost = hvor meget. farver = klumpen har farver, og de siger også, hvad der er metal, og hvad der er sne.
 * stoej = det fælles støjbillede fra snow.js (B = groft mønster, A = støj).
 */
export function slidt(m, stoej, { slid = 1, rim = 0.5, farver = false, rust = 0.25, bule = 0.1, frost = 0 } = {}) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uMSt = { value: stoej };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMW, vMN; varying float vMH;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        { mat4 q = modelMatrix;
        #ifdef USE_INSTANCING
        q = modelMatrix * instanceMatrix;
        #endif
        vMH = position.y; vMW = ${farver ? 'position * 1.7' : '(q * vec4(position, 1.0)).xyz'}; vMN = mat3(q) * normal; }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vMW, vMN; varying float vMH; uniform sampler2D uMSt; float gSlid, gRim, gPlet, gRust, gSlags; vec2 gBule;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        { gSlags = 1.0;
          #ifdef USE_COLOR_ALPHA
          gSlags = vColor.a; diffuseColor.a = 1.0;
          #endif
          vec3 n = normalize(vMN); bool flad = abs(n.y) > 0.6; float op = smoothstep(0.25, 0.9, n.y), v = flad ? vMW.x : vMW.y, u = flad || abs(n.x) > 0.7 ? vMW.z : vMW.x, metal = step(0.75, gSlags);
          float a = texture2D(uMSt, vec2(v * 2.3, vMW.z * 0.045)).b, b = texture2D(uMSt, vec2(v * 7.9 + 0.3, vMW.z * 0.13)).b, d = texture2D(uMSt, vec2(v, u) * 3.7).b; vec4 c = texture2D(uMSt, vec2(v * 0.9, u * 0.9)); gBule = c.rg - 0.5;
          gSlid = metal * ${slid.toFixed(2)} * clamp(op * smoothstep(0.44, 0.66, a * 0.62 + b * 0.42) * 0.9 + smoothstep(0.70, 0.76, b * 0.6 + d * 0.45) * 0.8, 0.0, 1.0);
          gPlet = c.b * 0.6 + d * 0.4; diffuseColor.rgb *= 0.70 + 0.54 * gPlet;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.51, 0.53), gSlid * 0.85);
          // rusten løber: lange dråber ned ad en lodret flade, pletter på en vandret. rust bestemmer, hvor mange der er, ikke hvor tynde de er: en hinde over det hele gør sort stål brunt
          gRust = ${rust ? `metal * 0.85 * smoothstep(${(0.72 - rust * 0.17).toFixed(3)}, ${(0.79 - rust * 0.17).toFixed(3)}, texture2D(uMSt, vec2(u * 3.1 + 0.2, v * (flad ? 3.1 : 0.16))).b * 0.62 + c.b * 0.40) * (1.0 - gSlid)` : '0.0'}; diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.115, 0.040, 0.014), vec3(0.310, 0.125, 0.042), d), gRust);
          // rim: ovenpå, og som en skorpe på den side, vinden kommer fra. Tykkest højt oppe
          gRim = ${rim.toFixed(2)} * smoothstep(0.35, 0.95, n.y) * smoothstep(0.50, 0.66, gPlet) * (1.0 - gSlid);
          gRim = max(gRim, ${frost.toFixed(2)} * step(0.4, gSlags) * smoothstep(0.42, 0.72, dot(n, vec3(-0.78, 0.10, -0.60)) * 0.62 + (gPlet - 0.5) * 1.5 + 0.12 * smoothstep(2.0, 9.0, vMH)));
          if (gSlags < 0.1) { gRim = 1.0; diffuseColor.rgb = vec3(0.90, 0.915, 0.94) * (0.94 + 0.1 * gPlet); } else diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.93), gRim); }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = gSlags < 0.4 ? 0.12 : mix(clamp(roughnessFactor * (0.75 + 0.7 * gPlet), 0.05, 1.0), 0.30, gSlid); if (gSlags < 0.6 && gSlags > 0.4) roughnessFactor = 0.8; roughnessFactor = mix(roughnessFactor, 0.88, max(gRim, gRust));',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor * step(0.75, gSlags), 0.92, gSlid) * (1.0 - gRim) * (1.0 - gRust);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize(normal + (viewMatrix * vec4(gBule.x, gBule.y * 0.6, gBule.x - gBule.y, 0.0)).xyz * ${bule.toFixed(3)} * (1.0 + 2.0 * gRim));`,
      );
  };
  m.customProgramCacheKey = () => `slidt ${slid} ${rim} ${farver} ${rust} ${bule} ${frost}`;
  return m;
}
