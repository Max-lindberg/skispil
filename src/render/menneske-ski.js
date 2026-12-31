import { MeshPhysicalMaterial, MeshStandardMaterial, Vector3 } from 'three';

/**
 * Skienes fire flader, som de ser ud efter en sæson i parken: overside, sidekant, sål og stålkant.
 * Oversiden er ridset af den anden skis stålkant og har skår langs kanten. Sålen har struktur efter stenslibningen, ridser på langs og tør, lys sål ude ved kanterne.
 * Sneen på oversiden bygger op om bindingen, mens han kører, og glider bagud og af i luften (uPud, riderview.js).
 */
const STOEJ = `
uniform vec3 uPud; varying vec3 vSt; float gSne = 0.0, gRu = 0.0, gHoej = 0.0;
float hP(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float nP(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hP(i), hP(i + vec2(1, 0)), f.x), mix(hP(i + vec2(0, 1)), hP(i + vec2(1, 1)), f.x), f.y); }`;

const FLADER = [
  // oversiden
  `float a = nP(vec2(p.x * 1500.0 + p.y * 26.0, p.y * 7.0)), b = nP(vec2((p.x + p.y * 0.30) * 1100.0, p.y * 11.0 + 40.0)), omr = smoothstep(0.42, 0.75, nP(p * vec2(28.0, 7.0) + 9.0)), ri = (smoothstep(0.78, 0.90, a) * 0.6 + smoothstep(0.84, 0.92, b)) * omr;
   float h = nP(vec2(p.y * 95.0, sign(p.x) * 7.0)), h2 = nP(vec2(p.y * 310.0, sign(p.x) * 3.0)), dyb = 0.0085 * smoothstep(0.58, 0.92, h) * (0.4 + 0.8 * h2) + 0.0010 * h2, hak = smoothstep(dyb + px * 0.7, dyb - px * 0.7, kd), ly = dot(c, vec3(0.3, 0.6, 0.1));
   c = mix(c, vec3(ly), 0.10) * (0.92 + 0.12 * omr); c = mix(c, ly > 0.35 ? c * 0.62 : c * 0.6 + 0.20, clamp(ri, 0.0, 1.0) * mix(0.35, 0.75, naer)); c = mix(c, vec3(0.40, 0.37, 0.31) * (0.7 + 0.5 * h2), hak * 0.85); gRu = max(ri * 0.35 + omr * 0.18, hak * 0.6);
   // sneen: tyk foran og bag bindingen, tynd resten af vejen, og med en rand langs kanten
   { vec2 s = vec2(p.x, p.y - uPud.y); float l = nP(s * vec2(24.0, 15.0)) * 0.44 + nP(s * 64.0) * 0.28 + nP(s * 210.0) * 0.17 + nP(s * 700.0) * 0.11, e = (abs(p.y) - 0.27) / 0.12, om = exp(-e * e), d = uPud.x * (0.40 + 0.46 * om + 0.10 * smoothstep(0.022, 0.004, kd)) + 0.10 * om + uPud.z * smoothstep(0.24, 0.16, abs(p.y)) * 0.5 - l + 0.06;
     gSne = smoothstep(-0.03, 0.12, d); gHoej = 0.011 * smoothstep(-0.03, 0.42, d) + 0.0012 * gSne * nP(s * 900.0); }`,
  // sidekanten
  `float y = vSt.y + sign(p.x) * 0.1, a = nP(vec2(p.y * 22.0, y * 420.0)), b = nP(vec2(p.y * 150.0, y * 1300.0)); c = mix(c, c * 0.7 + 0.075, smoothstep(0.40, 0.85, a * 0.6 + b * 0.4)); gRu = 0.25 * b; gSne = smoothstep(0.74, 0.86, nP(vec2(p.y * 46.0, y * 160.0)) * 0.6 + nP(vec2(p.y * 210.0, y * 420.0)) * 0.4 + 0.10 * uPud.x) * 0.85;`,
  // sålen
  `float a = nP(vec2(p.x * 1300.0 + p.y * 9.0, p.y * 4.0)), b = nP(vec2((p.x - p.y * 0.12) * 800.0, p.y * 6.0 + 20.0)), voks = nP(vec2(p.x * 130.0, p.y * 2.2)), omr = smoothstep(0.40, 0.72, nP(p * vec2(22.0, 4.0) + 3.0)), ri = smoothstep(0.76, 0.88, a) * 0.6 * omr + smoothstep(0.86, 0.93, b) * omr, toer = smoothstep(0.016, 0.002, kd + 0.010 * (nP(vec2(p.y * 22.0, sign(p.x))) - 0.5)) * 0.6, ly = dot(c, vec3(0.3, 0.6, 0.1));
   c *= 0.88 + 0.16 * voks; c = mix(c, ly > 0.35 ? c * 0.66 : c * 0.7 + 0.13, clamp(ri, 0.0, 1.0) * mix(0.35, 0.8, naer)); c = mix(c, c * 0.8 + 0.12, toer); gRu = ri * 0.3 + toer * 0.35 + 0.22 * (voks - 0.4);
   gHoej = (0.5 + 0.5 * sin(p.x * 6900.0 + 9.0 * nP(vec2(p.x * 140.0, p.y * 1.5)))) * 0.000012 * nP(vec2(p.x * 260.0, p.y * 3.0)) * smoothstep(0.0009, 0.0003, px) + ri * 0.00012 * naer; gSne = smoothstep(0.80, 0.90, nP(p * vec2(60.0, 34.0)) * 0.6 + nP(p * 230.0) * 0.4) * 0.7;`,
  // stålkanten: rust, hvor han ikke har slebet, og blankt på resten
  `float a = nP(vec2(p.y * 34.0, 2.0)), b = nP(vec2(p.y * 520.0, 6.0)); c = mix(c, vec3(0.30, 0.17, 0.10), smoothstep(0.62, 0.90, a * 0.75 + b * 0.25) * 0.5); gRu = -0.14 + 0.34 * b * a;`,
];

function brugt(m, i, sh, pud) {
  const f = (x) => x.toFixed(4),
    mx = Math.max(sh.tip, sh.tail);
  m.defines = { ...m.defines, USE_UV: '' };
  m.onBeforeCompile = (s) => {
    s.uniforms.uPud = pud;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSt = position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>${STOEJ}
        // halv bredde ved z, som outline() i riderview.js
        float halv(float z){ float a = abs(z), t = min(1.0, a / ${f(0.42 * sh.length)}), q = clamp((a - ${f(0.4137 * sh.length)}) / ${f(0.0863 * sh.length)}, 0.0, 1.0); return (${f(sh.waist)} + ((z < 0.0 ? ${f(sh.tip)} : ${f(sh.tail)}) - ${f(sh.waist)}) * t * t) * 0.5 * sqrt(max(0.0, 1.0 - pow(q, ${f(sh.pin ?? 2.1)}))); }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        { vec2 p = vec2((vUv.x - 0.5) * ${f(mx)}, (0.5 - vUv.y) * ${f(sh.length)}); float kd = halv(p.y) - abs(p.x), px = max(length(dFdx(p)), length(dFdy(p))), naer = smoothstep(0.004, 0.0008, px); vec3 c = diffuseColor.rgb;
          ${FLADER[i]}
          diffuseColor.rgb = mix(c, vec3(0.84, 0.88, 0.94), gSne); }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(clamp(roughnessFactor + gRu, 0.08, 1.0), 0.85, gSne);',
      )
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - gSne;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        { vec2 h = vec2(dFdx(gHoej), dFdy(gHoej)); vec3 P = -vViewPosition, dX = dFdx(P), dY = dFdy(P), r1 = cross(dY, normal), r2 = cross(normal, dX); float det = dot(dX, r1); normal = normalize(abs(det) * normal - sign(det) * (h.x * r1 + h.y * r2)); }`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= (1.0 - gSne) * (1.0 - 0.7 * clamp(gRu * 2.0, 0.0, 1.0));\n#endif',
      );
  };
  m.customProgramCacheKey = () => `ski ${i} ${sh.tip} ${sh.tail} ${sh.waist} ${sh.length}`;
  return m;
}

/** g = farverne, top og bund = tegningerne. Rækkefølgen er den samme som i skiMesh(): overside, sidekant, sål, stålkant. pud.value = [sne, hvor langt den er gledet, is under støvlen]. */
export function skiMaterialer(g, top, bund, sh) {
  const pud = { value: new Vector3(0.6, 0, 0.6) },
    mats = [
      new MeshPhysicalMaterial({ map: top, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.14 }),
      new MeshStandardMaterial({ color: g.c1, roughness: 0.5 }),
      new MeshStandardMaterial({ map: bund, roughness: 0.3 }),
      new MeshStandardMaterial({ color: 0x9aa2aa, metalness: 0.95, roughness: 0.3 }),
    ].map((m, i) => brugt(m, i, sh, pud));
  return { mats, pud };
}
