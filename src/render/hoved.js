import { BufferAttribute, Color } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cone, ellipsoid, len, smaxf, smin, solid } from './sdf.js';
import { FLISE_M, KROEL_M, brugVaev, vaevninger } from './vaev.js';

/**
 * Hovedet: ansigt, hals og ører med eller uden halsedisse, og huden på dem.
 * Alle mål er i meter i hovedets egne koordinater: y er op, og ansigtet vender mod -z.
 */
const ss = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
  g2 = (x, s) => Math.exp(-((x / s) ** 2));

/** Hvor læberne mødes, x meter fra midten. Det samme som i huden herunder. */
const MUND = [-0.0546, 0.0235]; // højde og halv bredde

/** Halsedissens overkant: under brillen foran og op over ørerne i siden og bagtil. */
const disse = (z) => -0.006 + 0.034 * ss(-0.056, -0.004, z);

/** Hovedet som afstandsfunktion. Brillens skum søger ind til den (briller.js). */
export const ansigt = (mask) => (x, y, z) => {
  const ax = Math.abs(x);
  let d = ellipsoid(x, y, z, 0, 0.012, 0.004, 0.077, 0.108, 0.094);
  d = smin(d, ellipsoid(x, y, z, 0, -0.058, -0.03, 0.054, 0.05, 0.057), 0.035);
  // kæben fra øret og frem til hagen
  d = smin(d, cone(ax, y, z, [0.05, -0.047, 0.006], [0.013, -0.087, -0.066], 0.0125, 0.012), 0.022);
  // næsen: ryg, spids og fløje
  d = smin(d, cone(x, y, z, [0, 0.022, -0.09], [0, -0.022, -0.106], 0.008, 0.0122), 0.014);
  if (z < -0.04 && y < 0 && y > -0.12) {
    d = smin(d, ellipsoid(ax, y, z, 0.0108, -0.0265, -0.0965, 0.0062, 0.0062, 0.0088), 0.005);
    d = smaxf(d, -ellipsoid(ax, y, z, 0.0058, -0.0345, -0.1045, 0.0029, 0.0036, 0.0056), 0.0022);
    // læberne følger tændernes bue
    const zb = z - 11 * ax * ax,
      lin = MUND[0] + 0.0012 * (ax / MUND[1]) ** 2;
    d = smin(d, ellipsoid(ax, y, zb, 0.0058, -0.0503, -0.0862, 0.0142, 0.0044, 0.0066), 0.005);
    d = smin(d, ellipsoid(x, y, zb, 0, -0.0597, -0.0852, 0.0172, 0.0049, 0.0066), 0.005);
    d += 0.0026 * g2(y - lin, 0.0013) * ss(0.0262, 0.0215, ax);
    d += 0.001 * g2(x, 0.0032) * ss(-0.0478, -0.0445, y) * ss(-0.0335, -0.0375, y); // rillen over munden
    d += 0.0016 * g2(y + 0.0708, 0.0042) * ss(0.022, 0.008, ax); // og fordybningen under den
  } else if (y <= -0.12 || z >= -0.04) d += 0;
  d = smin(d, ellipsoid(x, y, z, 0, -0.086, -0.0745, 0.0195, 0.0138, 0.0138), 0.017);
  // halsen med de to skrå muskler og strubehovedet
  d = smin(d, cone(x, y, z, [0, -0.05, 0.012], [0, -0.2, 0.014], 0.0495, 0.054), 0.025);
  d = smin(d, cone(ax, y, z, [0.049, -0.05, 0.026], [0.015, -0.192, -0.03], 0.0105, 0.0085), 0.016);
  d = smin(d, ellipsoid(x, y, z, 0, -0.124, -0.0325, 0.0085, 0.0125, 0.0095), 0.012);
  if (mask) {
    let m = smin(
      ellipsoid(x, y, z, 0, -0.045, -0.024, 0.071, 0.068, 0.084),
      ellipsoid(x, y, z, 0, -0.02, 0.0, 0.086, 0.06, 0.099),
      0.03,
    );
    m = smin(m, cone(x, y, z, [0, -0.02, -0.1], [0, -0.03, -0.108], 0.012, 0.014), 0.02);
    m = smin(m, cone(x, y, z, [0, -0.09, 0.0], [0, -0.21, 0.01], 0.066, 0.078), 0.03);
    m += 0.0022 * Math.sin(y * 120 + Math.cos(x * 40) * 1.4) * (y < -0.07 ? 1 : 0);
    m = Math.max(m, y - disse(z));
    d = Math.min(d, m);
  } else {
    // øret: det nederste af det stikker ud under huen
    const cz = 0.0165 - 0.22 * (y + 0.006);
    let o = ellipsoid(ax, y, z, 0.0785, -0.006, cz, 0.0072, 0.0305, 0.0165);
    if (ax > 0.074 && o < 0.012) {
      // skålen midt i, rillen inden for den rullede kant og knuden foran øregangen
      const r = len((y + 0.006) / 0.0305, (z - cz) / 0.0165);
      o = smaxf(o, -ellipsoid(ax, y, z, 0.0874, -0.006, cz - 0.0035, 0.0088, 0.0152, 0.0086), 0.004);
      o += 0.0021 * g2(r - 0.77, 0.1) * ss(-0.024, -0.008, y);
      o = smin(o, ellipsoid(ax, y, z, 0.0795, -0.0078, cz - 0.0148, 0.0046, 0.0056, 0.0036), 0.003);
    }
    d = smin(d, o, 0.006);
  }
  return Math.max(d, -0.205 - y);
};

const gemt = {};
/** Nettet: groft over det hele og fint omkring mund, næse og ører. grov = udgaven til afstand og skygger. zone 1 = halsedissen. Formen er ens for alle, så den laves kun én gang. */
export function hoved(mask, grov = false) {
  const k = `${+mask}${+grov}`;
  if (gemt[k]) return gemt[k].clone();
  const fn = ansigt(mask),
    zone = (x, y, z) => (mask && y < disse(z) + 0.0005 ? 1 : 0),
    H = grov ? 0.0125 : 0.0072,
    groft = solid(fn, [-0.105, -0.215, -0.135], [0.105, 0.135, 0.125], H, zone);
  if (mask || grov) return (gemt[k] = groft).clone();
  // Stykkerne ligger på samme flade som det grove net. De felter i det, som et fint stykke dækker helt, tages ud
  const lapper = [
      [[-0.038, -0.1, -0.13], [0.038, -0.012, -0.05], 0.0023],
      [[-0.092, -0.045, -0.008], [-0.066, 0.012, 0.042], 0.003],
      [[0.066, -0.045, -0.008], [0.092, 0.012, 0.042], 0.003],
    ],
    P = groft.attributes.position.array,
    I = groft.index.array,
    ny = [];
  for (let i = 0; i < I.length; i += 3) {
    const inde = lapper.some(([a, b, h]) =>
      [0, 1, 2].every((k) =>
        [0, 1, 2].every((c) => P[I[i + k] * 3 + c] > a[c] + 1.6 * h && P[I[i + k] * 3 + c] < b[c] - 1.6 * h),
      ),
    );
    if (!inde) ny.push(I[i], I[i + 1], I[i + 2]);
  }
  groft.setIndex(new BufferAttribute(new Uint32Array(ny), 1));
  return (gemt[k] = mergeGeometries([groft, ...lapper.map(([a, b, h]) => solid(fn, a, b, h, zone))])).clone();
}

/**
 * Hud: lyset trænger et stykke ind og kommer rødt ud igen, så skyggekanten bliver blød og varm. Kun der, hvor farven er hudens, for halsedisse og ansigt er ét net.
 * medAnsigt: læber, røde kinder og skægskygge, som ligger faste steder på hovedet.
 */
export function hud(m, farve, medAnsigt = false) {
  const c = new Color(farve),
    l = 0.3 * c.r + 0.6 * c.g + 0.1 * c.b,
    haar = new Color('#120e0b').lerp(new Color('#35281c'), Math.min(1, Math.max(0, (l - 0.3) / 0.45))); // lys hud får lysere hår
  brugVaev('bomuld', 'kroel');
  m.onBeforeCompile = (s) => {
    s.uniforms.uHud = { value: c };
    s.uniforms.uHaar = { value: haar };
    s.uniforms.uVaev = { value: vaevninger() };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vS, vNo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = position; vNo = normal;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uHud, uHaar; uniform mediump sampler2DArray uVaev; varying vec3 vS, vNo; float gHud, gLaebe; vec2 gH;
        float hH(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
        float nH(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(hH(i), hH(i + vec3(1, 0, 0)), f.x), mix(hH(i + vec3(0, 1, 0)), hH(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hH(i + vec3(0, 0, 1)), hH(i + vec3(1, 0, 1)), f.x), mix(hH(i + vec3(0, 1, 1)), hH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        gHud = smoothstep(0.20, 0.06, distance(diffuseColor.rgb, uHud)); gLaebe = 0.0; float pxH = max(length(dFdx(vS)), length(dFdy(vS))), hojde = 0.0;
        {
          float l = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)); vec3 h = mix(vec3(l), diffuseColor.rgb, 0.70) * vec3(1.04, 0.97, 0.98);
          // blodet ligger tættere på overfladen nogle steder end andre, og huden er aldrig helt ens
          float plet = nH(vS * 42.0) * 0.6 + nH(vS * 130.0) * 0.4 - 0.5, roed = 0.10 + 0.35 * plet;
          ${
            medAnsigt
              ? `float ax = abs(vS.x), front = smoothstep(-0.052, -0.066, vS.z);
          vec3 k = (vec3(ax, vS.yz) - vec3(0.044, -0.026, -0.062)) / vec3(0.024, 0.02, 0.034), t = (vS - vec3(0.0, -0.026, -0.113)) / vec3(0.014, 0.012, 0.016);
          roed += 0.42 * exp(-dot(k, k)) + 0.5 * exp(-dot(t, t)) + 0.3 * smoothstep(0.074, 0.082, ax); // kulden: kinder, næsetip og ører
          // læberne
          float u = ax / ${MUND[1].toFixed(4)}, lin = ${MUND[0].toFixed(4)} + 0.0012 * u * u, fyld = max(0.0, 1.0 - u * u * u);
          float op = lin + 0.0078 * fyld - 0.0014 * exp(-ax * ax / 0.0000085), ned = lin - 0.0092 * sqrt(fyld);
          float kant = 0.0006 + pxH; gLaebe = smoothstep(op + kant, op - kant, vS.y) * smoothstep(ned - kant * 1.6, ned + kant * 1.6, vS.y) * smoothstep(1.0, 0.86, u) * front;
          // skægskygge på kæbe, hage og overlæbe
          float skaeg = smoothstep(-0.026, -0.05, vS.y + 0.35 * max(0.0, vS.z + 0.02)) * smoothstep(-0.118, -0.098, vS.y) * (1.0 - gLaebe) * smoothstep(0.02, -0.01, vS.z);
          h *= mix(vec3(1.0), vec3(0.80, 0.83, 0.88), skaeg * mix(0.35, smoothstep(0.45, 0.75, nH(vS * 1500.0)) * 0.9, smoothstep(0.0009, 0.0003, pxH)));
          h = mix(h, h * vec3(0.93, 0.62, 0.62), gLaebe * 0.85);
          float mund = exp(-pow((vS.y - lin) / (0.0007 + pxH * 0.6), 2.0)) * smoothstep(1.08, 0.94, u) * front; h *= 1.0 - 0.72 * mund;
          hojde -= gLaebe * 0.00012 * sin(vS.x * 3300.0 + 4.0 * nH(vS * 300.0)) * smoothstep(0.0007, 0.0003, pxH);`
              : ''
          }
          h *= mix(vec3(1.0), vec3(1.07, 0.80, 0.76), clamp(roed, 0.0, 0.75)) * (1.0 + 0.08 * plet);
          ${
            medAnsigt
              ? `// kort klippet hår: bakkenbarter foran øret og ned i nakken, hvor det tones ud. Det kan ses under hjelmen og huen
          vec3 oe = (vec3(ax, vS.yz) - vec3(0.0805, -0.007, 0.0165)) / vec3(0.0125, 0.0345, 0.0205);
          float lav = mix(mix(-0.020, -0.034, smoothstep(0.004, 0.034, vS.z)), -0.062, smoothstep(0.036, 0.074, vS.z));
          float taet = smoothstep(lav - 0.021, lav + 0.017, vS.y) * smoothstep(-0.028, -0.014, vS.z) * smoothstep(0.96, 1.22, length(oe));
          float nt = smoothstep(0.0011, 0.0004, pxH); vec3 sq = vec3(vS.x, vS.y * 0.2 + vS.z * 0.06, vS.z) * 1700.0; float straa = mix(0.5, nH(sq) * 0.6 + nH(sq * 0.43 + 7.0) * 0.4, nt); // enkelte hår tæt på og ellers gennemsnittet
          float daek = clamp(taet * 1.1 + (straa - 0.5) * 3.2 * taet * (1.0 - taet) * nt, 0.0, 1.0); h = mix(h, uHaar * (0.5 + straa), daek * 0.93); gLaebe *= 1.0 - daek; hojde += daek * (straa - 0.5) * 0.0004;`
              : ''
          }
          // porer og fine linjer
          hojde += (nH(vS * 1250.0) - 0.5) * 0.00007 * smoothstep(0.0009, 0.0004, pxH) + (nH(vS * 420.0) - 0.5) * 0.00011 * smoothstep(0.0024, 0.001, pxH);
          gH = vec2(dFdx(hojde), dFdy(hojde)) * gHud;
          // halsedissen: strikket stof med små folder
          vec3 an = abs(vNo); vec2 q = an.x > max(an.y, an.z) ? vS.zy : vS.xy, X = dFdx(q), Y = dFdy(q); vec4 v = textureGrad(uVaev, vec3(q / ${FLISE_M}, 4.0), X / ${FLISE_M}, Y / ${FLISE_M}), w = textureGrad(uVaev, vec3(q / ${KROEL_M}, 5.0), X / ${KROEL_M}, Y / ${KROEL_M});
          vec2 e = ((v.xy + w.xy * 0.8) * 255.0 - 128.0 * 1.8) / 127.0; gH += vec2(dot(e, X), dot(e, Y)) * (1.0 - gHud);
          diffuseColor.rgb = mix(diffuseColor.rgb * (v.b * 1.7 + 0.15), h, gHud);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.95, mix(0.42 + 0.2 * nH(vS * 90.0), 0.34, gLaebe), gHud);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        { vec3 P = -vViewPosition, dX = dFdx(P), dY = dFdy(P), r1 = cross(dY, normal), r2 = cross(normal, dX); float det = dot(dX, r1);
          normal = normalize(abs(det) * normal - sign(det) * (gH.x * r1 + gH.y * r2)); }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        { float w = dot(geometryNormal, directionalLights[0].direction); vec3 k = vec3(0.42, 0.16, 0.09); vec3 om = clamp((w + k) / (1.0 + k), 0.0, 1.0) - clamp(w, 0.0, 1.0); reflectedLight.directDiffuse += directionalLights[0].color * gSol * om * diffuseColor.rgb * RECIPROCAL_PI * gHud; }
        #endif`,
      );
  };
  m.customProgramCacheKey = () => 'hud3' + medAnsigt;
  return m;
}
