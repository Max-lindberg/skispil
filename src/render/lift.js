import {
  BoxGeometry,
  BufferAttribute,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Stolelift og lysmaster, bygget af rør og plader. Alt i én farvelagt klump pr. ting, så hver slags tegnes med ét kald.
 * Metallet får ridser, snavs og rim i slidt().
 */
const V = (x, y, z) => new Vector3(x, y, z),
  GALV = new Color(0.36, 0.38, 0.4),
  SORT = new Color(0.02, 0.022, 0.025),
  PUDE = new Color(0.035, 0.037, 0.042),
  ORANGE = new Color(0.9, 0.12, 0.012);

const farv = (g, c) => {
    const q = g.index ? g.toNonIndexed() : g,
      n = q.attributes.position.count,
      a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    q.setAttribute('color', new BufferAttribute(a, 3));
    q.deleteAttribute('uv');
    return q;
  },
  kasse = (w, h, d, x, y, z, c) => farv(new BoxGeometry(w, h, d).translate(x, y, z), c),
  roer = (P, r, c, n = 14, k = 8) =>
    farv(new TubeGeometry(new CatmullRomCurve3(P, false, 'catmullrom', 0.25), n, r, k), c),
  hjul = (x, y, z, r, c) => farv(new CylinderGeometry(r, r, 0.09, 14).rotateZ(Math.PI / 2).translate(x, y, z), c);

/** Liftmasten: 10,2 m høj, wiren ligger 2,4 m ude til hver side i højden 10,4. Nul er ved sneen. */
export function liftmast() {
  const L = [
    farv(new CylinderGeometry(0.21, 0.34, 10.4, 16).translate(0, 4.9, 0), GALV),
    farv(new CylinderGeometry(0.42, 0.42, 0.1, 16).translate(0, 0.12, 0), GALV),
    kasse(5.0, 0.3, 0.34, 0, 9.86, 0, GALV),
    kasse(3.0, 0.16, 0.24, 0, 9.62, 0, GALV),
    // løfteåget øverst, som montørerne hænger wiren i
    roer([V(-1.1, 10, 0), V(-0.75, 11.1, 0), V(0.75, 11.1, 0), V(1.1, 10, 0)], 0.05, GALV, 12, 6),
  ];
  for (const s of [-1, 1]) {
    const x = s * 2.4;
    L.push(kasse(0.07, 0.17, 2.9, x + 0.09, 10.14, 0, GALV), kasse(0.07, 0.4, 0.3, x + 0.09, 10.0, 0, GALV));
    for (let i = 0; i < 8; i++) L.push(hjul(x, 10.2, -1.3 + i * 0.371, 0.17, SORT));
    // gangbro med gelænder
    L.push(kasse(0.5, 0.03, 3.0, x + s * 0.5, 9.72, 0, GALV));
    for (const h of [0.55, 1.05])
      L.push(roer([V(x + s * 0.74, 9.72 + h, -1.5), V(x + s * 0.74, 9.72 + h, 1.5)], 0.016, GALV, 1, 5));
    for (const z of [-1.5, 0, 1.5])
      L.push(roer([V(x + s * 0.74, 9.72, z), V(x + s * 0.74, 10.77, z)], 0.016, GALV, 1, 5));
  }
  // stige
  for (const z of [-0.2, 0.2]) L.push(roer([V(0.44, 1.8, z), V(0.36, 9.8, z)], 0.018, GALV, 1, 5));
  for (let y = 2; y < 9.8; y += 0.32) L.push(kasse(0.02, 0.02, 0.4, 0.44 - (y - 1.8) * 0.01, y, 0, GALV));
  return mergeGeometries(L);
}

/** En stol til fire. Nul er på wiren, og den, der sidder i den, kigger mod -z. */
export function liftstol() {
  const b = 1.02,
    L = [
      kasse(0.12, 0.1, 0.36, 0, 0.0, 0, SORT),
      roer([V(0, -0.02, 0), V(0, -0.35, 0.1), V(0, -1.35, 0.5), V(0, -1.6, 0.52)], 0.032, GALV, 14, 7),
      roer(
        [V(-b, -2.52, 0.2), V(-b, -1.72, 0.4), V(-b * 0.8, -1.6, 0.46), V(b * 0.8, -1.6, 0.46), V(b, -1.72, 0.4), V(b, -2.52, 0.2)], // prettier-ignore
        0.026,
        GALV,
        26,
        7,
      ),
    ];
  for (let i = 0; i < 4; i++) {
    const x = -0.765 + i * 0.51,
      ryg = new BoxGeometry(0.46, 0.5, 0.06).rotateX(0.2).translate(x, -2.17, 0.31);
    L.push(kasse(0.48, 0.075, 0.47, x, -2.5, 0.02, PUDE), farv(ryg, i % 3 ? PUDE : ORANGE));
  }
  L.push(kasse(2.06, 0.05, 0.05, 0, -2.57, -0.2, SORT), kasse(2.06, 0.05, 0.05, 0, -2.57, 0.2, SORT));
  for (const x of [-b, b])
    L.push(
      roer([V(x, -2.52, 0.2), V(x, -2.56, -0.24)], 0.022, GALV, 1, 6),
      // bøjlen og fodstøtten
      roer([V(x * 0.98, -1.95, 0.34), V(x * 0.98, -2.12, -0.2), V(x * 0.9, -2.2, -0.42)], 0.018, SORT, 8, 6),
      roer([V(x * 0.42, -2.2, -0.42), V(x * 0.42, -2.75, -0.52), V(x * 0.42, -3.0, -0.44)], 0.016, SORT, 8, 6),
    );
  L.push(
    roer([V(-b * 0.9, -2.2, -0.42), V(b * 0.9, -2.2, -0.42)], 0.024, SORT, 1, 7),
    roer([V(-b * 0.7, -3.0, -0.44), V(b * 0.7, -3.0, -0.44)], 0.016, SORT, 1, 6),
  );
  return mergeGeometries(L);
}

/** Lysmasten: 9 m stålrør med en bom og fire projektører. Selve glasset er en anden klump, for det lyser. */
export function lysmast() {
  const L = [
      farv(new CylinderGeometry(0.065, 0.115, 9.1, 12).translate(0, 4.5, 0), GALV),
      farv(new CylinderGeometry(0.2, 0.2, 0.06, 12).translate(0, 0.1, 0), GALV),
      kasse(1.75, 0.08, 0.08, 0, 8.86, 0, GALV),
      kasse(0.22, 0.42, 0.14, 0, 1.6, 0.13, SORT),
    ],
    G = [];
  for (let i = 0; i < 4; i++) {
    const x = -0.66 + i * 0.44,
      hus = new BoxGeometry(0.36, 0.3, 0.13).rotateX(0.5).translate(x, 9.07, 0.02),
      glas = new BoxGeometry(0.31, 0.25, 0.012).rotateX(0.5).translate(x, 9.035, 0.084);
    L.push(farv(hus, SORT), farv(new TorusGeometry(0.05, 0.012, 5, 10).translate(x, 8.92, 0), GALV));
    G.push(farv(glas, new Color(1, 1, 1)));
  }
  return [mergeGeometries(L), mergeGeometries(G)];
}

/**
 * Brugt metal og maling: skiene har slidt lange, blanke striber i oversiden, malingen er afskallet i kanterne, og der ligger rim på alt, der vender opad.
 * stoej = det fælles støjbillede fra snow.js (B = groft mønster, A = støj).
 */
export function slidt(m, stoej, { slid = 1, rim = 0.5, farver = false } = {}) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uMSt = { value: stoej };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMW, vMN;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
        { mat4 q = modelMatrix;
        #ifdef USE_INSTANCING
        q = modelMatrix * instanceMatrix;
        #endif
        vMW = ${farver ? 'position * 1.7' : '(q * vec4(position, 1.0)).xyz'}; vMN = mat3(q) * normal; }`,
    );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vMW, vMN; uniform sampler2D uMSt; float gSlid, gRim, gPlet;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        { vec3 n = normalize(vMN); float op = smoothstep(0.25, 0.9, n.y), v = abs(n.y) > 0.6 ? vMW.x : vMW.y;
          float a = texture2D(uMSt, vec2(v * 2.3, vMW.z * 0.045)).b, b = texture2D(uMSt, vec2(v * 7.9 + 0.3, vMW.z * 0.13)).b, c = texture2D(uMSt, vec2(v * 0.9, vMW.z * 0.9)).b, d = texture2D(uMSt, vec2(v, vMW.z) * 3.7).b;
          gSlid = ${slid.toFixed(2)} * clamp(op * smoothstep(0.44, 0.66, a * 0.62 + b * 0.42) * 0.9 + smoothstep(0.70, 0.76, b * 0.6 + d * 0.45) * 0.8, 0.0, 1.0);
          gPlet = c * 0.6 + d * 0.4; diffuseColor.rgb *= 0.72 + 0.5 * gPlet;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.51, 0.53), gSlid * 0.85);
          gRim = ${rim.toFixed(2)} * smoothstep(0.35, 0.95, n.y) * smoothstep(0.50, 0.66, gPlet) * (1.0 - gSlid); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.93), gRim); }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(clamp(roughnessFactor * (0.75 + 0.7 * gPlet), 0.05, 1.0), 0.30, gSlid); roughnessFactor = mix(roughnessFactor, 0.85, gRim);',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.92, gSlid) * (1.0 - gRim);',
      );
  };
  m.customProgramCacheKey = () => `slidt ${slid} ${rim} ${farver}`;
  return m;
}
