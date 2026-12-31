import { BufferAttribute, Color } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cone, ellipsoid, len, smaxf, smin, solid } from './sdf.js';
import { FLISE_M, KROEL_M, brugVaev, vaevninger } from './vaev.js';

/**
 * Hovedet: ansigt, hals og ører med eller uden halsedisse, og huden på dem.
 * Alle mål er i meter i hovedets egne koordinater: y er op, og ansigtet vender mod -z.
 * Målene er en voksen mands: 14 cm mellem kindbenene, 11,5 mellem kæbevinklerne, næsespidsen 13 cm foran øregangen og 45 mm fra mund til hage.
 */
const ss = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
  g2 = (x, s) => Math.exp(-((x / s) ** 2)),
  g3 = (x, y, z, a, b, c) => Math.exp(-((x / a) ** 2) - (y / b) ** 2 - (z / c) ** 2);

/** Hvor læberne mødes, x meter fra midten. Det samme som i huden herunder. */
const MUND = [-0.0556, 0.0252]; // højde og halv bredde
/** Mundens linje er svagt buet og falder en anelse ud mod vigene. */
const linje = (ax) => MUND[0] + 0.0011 * (ax / 0.008) ** 2 * g2(ax, 0.009) - 0.0012 * (ax / MUND[1]) ** 2;

/** Halsedissens overkant: under brillen foran og op over ørerne i siden og bagtil. */
const disse = (z) => -0.006 + 0.034 * ss(-0.056, -0.004, z);

/** Hovedet som afstandsfunktion. Brillens skum søger ind til den (briller.js). */
export const ansigt = (mask) => (x, y, z) => {
  const ax = Math.abs(x),
    foran = z < -0.03 && y < 0.035 && y > -0.125;
  // kraniet, overkæben og partiet om tænderne
  let d = ellipsoid(x, y, z, 0, 0.0145, 0.005, 0.0768, 0.1065, 0.0945);
  d = smin(d, ellipsoid(x, y, z, 0, -0.036, -0.034, 0.0535, 0.048, 0.0525), 0.032);
  if (foran) d = smin(d, ellipsoid(x, y, z, 0, -0.057, -0.05, 0.0335, 0.0335, 0.0425), 0.02);
  // kindbenet, kæbens gren op mod øret og kæbens krop fra vinklen frem til hagen
  d = smin(d, ellipsoid(ax, y, z, 0.0485, -0.0125, -0.0535, 0.0205, 0.0125, 0.021), 0.022);
  d = smin(d, cone(ax, y, z, [0.0585, -0.02, 0.0125], [0.0475, -0.064, 0.0015], 0.0105, 0.0112), 0.02);
  d = smin(d, cone(ax, y, z, [0.0475, -0.064, 0.0015], [0.0165, -0.094, -0.0665], 0.0112, 0.0108), 0.014);
  // hagen med sine to knuder, og det bløde under den
  d = smin(d, ellipsoid(x, y, z, 0, -0.0895, -0.0795, 0.0195, 0.0142, 0.0165), 0.013);
  d = smin(d, ellipsoid(ax, y, z, 0.0105, -0.0945, -0.0785, 0.0105, 0.0088, 0.013), 0.008);
  d = smin(d, ellipsoid(x, y, z, 0, -0.088, -0.042, 0.034, 0.0125, 0.036), 0.016);
  if (foran) {
    // kinden er hul mellem kindben og kæbe, og tyggemusklen står frem bag ved hulningen
    d += 0.0032 * g3(ax - 0.05, y + 0.05, z + 0.041, 0.013, 0.017, 0.021);
    // næsen: sider, ryg, spids, skillevæg og fløje
    d = smin(d, ellipsoid(ax, y, z, 0.004, -0.009, -0.0855, 0.0128, 0.0255, 0.0165), 0.012);
    d = smin(d, cone(x, y, z, [0, 0.022, -0.0895], [0, -0.0165, -0.1075], 0.0068, 0.0079), 0.009);
    d = smin(d, ellipsoid(x, y, z, 0, -0.0222, -0.1085, 0.0098, 0.0088, 0.0108), 0.0075);
    d = smin(d, cone(x, y, z, [0, -0.0282, -0.1105], [0, -0.0345, -0.0985], 0.0034, 0.0044), 0.0042);
    d = smin(d, ellipsoid(ax, y, z, 0.0121, -0.0272, -0.0985, 0.0054, 0.0071, 0.0098), 0.0036);
    d = smaxf(d, -ellipsoid(ax, y, z, 0.0069, -0.0342, -0.1035, 0.0032, 0.0046, 0.0066), 0.0022);
    // læberne følger tændernes bue. Overlæben har en amorbue og en lille tap på midten, og underlæben er fyldigst
    const zb = z - 11 * ax * ax,
      lin = linje(ax);
    d = smin(d, ellipsoid(ax, y, zb, 0.0068, -0.0502, -0.0905, 0.0152, 0.0048, 0.0072), 0.005);
    d = smin(d, ellipsoid(x, y, zb, 0, -0.0524, -0.0922, 0.0048, 0.0036, 0.006), 0.004);
    d = smin(d, ellipsoid(ax, y, zb, 0.0055, -0.0612, -0.0892, 0.0142, 0.0056, 0.0072), 0.005);
    d += 0.0034 * g2(y - lin, 0.0013) * ss(0.0285, 0.0225, ax);
    d += 0.0021 * g3(ax - 0.0268, y - lin, z + 0.081, 0.0036, 0.0042, 0.012); // mundvigen
    // rillen over munden med en kant på hver side, og fordybningen mellem underlæbe og hage
    d += (0.0011 * g2(x, 0.0028) - 0.0005 * g2(ax - 0.0052, 0.0022)) * ss(-0.0478, -0.0452, y) * ss(-0.0345, -0.038, y);
    d += 0.0024 * g2(y + 0.0732, 0.005) * ss(0.024, 0.008, ax);
    // furen fra næsefløjen ned forbi mundvigen, med kinden som en blød vold udenfor
    const t = Math.min(1, Math.max(0, ((ax - 0.0185) * 0.0135 - (y + 0.0285) * 0.0285) / 0.000995)),
      s = (ax - 0.0185) * 0.9037 + (y + 0.0285) * 0.4281;
    if (t > 0 && t < 1) d += (0.0012 * g2(s, 0.0022) - 0.0011 * g2(s - 0.0062, 0.005)) * ss(0, 0.2, t) * ss(1, 0.7, t);
  }
  // halsen: en rund søjle, de to skrå muskler fra bag øret ned til brystbenet, strubehovedet og nakkens muskler ud mod skuldrene
  d = smin(d, cone(x, y, z, [0, -0.055, 0.0205], [0, -0.205, 0.0215], 0.0495, 0.0535), 0.016);
  d = smin(d, cone(ax, y, z, [0.0495, -0.043, 0.027], [0.0125, -0.196, -0.0335], 0.0112, 0.0082), 0.012);
  d = smin(d, ellipsoid(x, y, z, 0, -0.1255, -0.0312, 0.0078, 0.0128, 0.0098), 0.011);
  d = smin(d, cone(x, y, z, [0, -0.142, -0.0262], [0, -0.2, -0.0235], 0.0098, 0.0105), 0.012);
  d = smin(d, cone(ax, y, z, [0.019, -0.03, 0.0615], [0.066, -0.205, 0.05], 0.018, 0.027), 0.026);
  if (mask) {
    let m = smin(
      ellipsoid(x, y, z, 0, -0.045, -0.026, 0.0715, 0.0685, 0.086),
      ellipsoid(x, y, z, 0, -0.02, 0.0, 0.086, 0.06, 0.099),
      0.03,
    );
    m = smin(m, cone(x, y, z, [0, -0.02, -0.102], [0, -0.03, -0.11], 0.012, 0.014), 0.02);
    m = smin(m, ellipsoid(x, y, z, 0, -0.088, -0.082, 0.024, 0.019, 0.0205), 0.02);
    m = smin(m, cone(x, y, z, [0, -0.09, 0.0], [0, -0.21, 0.01], 0.066, 0.078), 0.03);
    m += 0.0022 * Math.sin(y * 120 + Math.cos(x * 40) * 1.4) * (y < -0.07 ? 1 : 0);
    m = Math.max(m, y - disse(z));
    d = Math.min(d, m);
  } else if (ax > 0.06 && y > -0.055 && y < 0.045) {
    // øret: det nederste af det stikker ud under huen
    const cz = 0.0165 - 0.22 * (y + 0.006);
    let o = ellipsoid(ax, y, z, 0.0785, -0.006, cz, 0.0072, 0.0305, 0.0165);
    if (ax > 0.074 && o < 0.012) {
      // skålen midt i, rillen inden for den rullede kant og knuden foran øregangen
      const r = len((y + 0.006) / 0.0305, (z - cz) / 0.0165);
      o = smaxf(o, -ellipsoid(ax, y, z, 0.0874, -0.0065, cz - 0.0035, 0.0092, 0.0148, 0.0082), 0.003);
      o += 0.0026 * g2(r - 0.76, 0.09) * ss(-0.026, -0.012, y);
      o = smin(o, ellipsoid(ax, y, z, 0.0795, -0.0088, cz - 0.0148, 0.0048, 0.0056, 0.0036), 0.003);
      o = smin(o, ellipsoid(ax, y, z, 0.0805, -0.0215, cz - 0.0065, 0.0042, 0.0034, 0.0042), 0.003); // og knuden over for den
    }
    o = smin(o, ellipsoid(ax, y, z, 0.0795, -0.0335, 0.0135, 0.0042, 0.0078, 0.0072), 0.005); // flippen
    d = smin(d, o, 0.005);
  }
  return Math.max(d, -0.205 - y);
};

/**
 * Lyset i huden afhænger af formen: hud = [krumning i 1/m, hvor meget af himlen punktet ser forbi hovedet selv].
 * På næse og ører er vejen gennem huden kort, så de lyser rødt i skyggekanten, og næsebor, mundviger og halsen under hagen er mørke.
 */
function lysform(g, fn) {
  const P = g.attributes.position,
    N = g.attributes.normal,
    ud = new Float32Array(P.count * 2),
    r = 0.0035;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i),
      y = P.getY(i),
      z = P.getZ(i),
      nx = N.getX(i),
      ny = N.getY(i),
      nz = N.getZ(i),
      m =
        fn(x + r, y + r, z + r) +
        fn(x - r, y - r, z + r) +
        fn(x - r, y + r, z - r) +
        fn(x + r, y - r, z - r) -
        4 * fn(x, y, z);
    ud[i * 2] = m / (4 * r * r); // middelværdien rundt om punktet: 1/r på en kugle med radius r
    let s = 0;
    for (const [a, w] of [
      [0.004, 0.3],
      [0.012, 0.35],
      [0.032, 0.35],
    ])
      s += w * Math.max(0, 1 - fn(x + nx * a, y + ny * a, z + nz * a) / a);
    ud[i * 2 + 1] = Math.max(0.12, 1 - s * 1.15);
  }
  g.setAttribute('hud', new BufferAttribute(ud, 2));
  return g;
}

const gemt = {};
/** Nettet: groft over det hele og fint omkring mund, næse og ører. grov = udgaven til afstand og skygger. zone 1 = halsedissen. Formen er ens for alle, så den laves kun én gang. */
export function hoved(mask, grov = false) {
  const k = `${+mask}${+grov}`;
  if (gemt[k]) return gemt[k].clone();
  const fn = ansigt(mask),
    zone = (x, y, z) => (mask && y < disse(z) + 0.0005 ? 1 : 0),
    H = grov ? 0.0112 : 0.0058,
    groft = lysform(solid(fn, [-0.105, -0.215, -0.135], [0.105, 0.135, 0.125], H, zone, true), fn);
  if (mask || grov) return (gemt[k] = groft).clone();
  // Stykkerne ligger på samme flade som det grove net. De felter i det, som et fint stykke dækker helt, tages ud
  const lapper = [
      [[-0.038, -0.108, -0.13], [0.038, -0.012, -0.05], 0.0018],
      [[-0.092, -0.048, -0.008], [-0.066, 0.012, 0.042], 0.0023],
      [[0.066, -0.048, -0.008], [0.092, 0.012, 0.042], 0.0023],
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
  return (gemt[k] = mergeGeometries([
    groft,
    ...lapper.map(([a, b, h]) => lysform(solid(fn, a, b, h, zone, true), fn)),
  ])).clone();
}

/** Hårets farve til en hudfarve: lys hud får lysere hår. */
export function haarfarve(farve) {
  const c = new Color(farve),
    l = 0.3 * c.r + 0.6 * c.g + 0.1 * c.b;
  return new Color('#120e0b').lerp(new Color('#4a3622'), Math.min(1, Math.max(0, (l - 0.3) / 0.4)));
}

/**
 * Hud. Lyset trænger et stykke ind og kommer ud igen ved siden af, rødt længst: lysets kant bliver sløret, og den slørede kant minus den skarpe er lagt til her.
 * Så er en kind i fuld sol hudfarvet og kun overgangen til skyggen rød. Kun der, hvor farven er hudens, for halsedisse og ansigt er ét net.
 * medAnsigt: læber, kulde, skæg og hår, som ligger faste steder på hovedet.
 */
export function hud(m, farve, medAnsigt = false) {
  const c = new Color(farve);
  brugVaev('bomuld', 'kroel');
  m.userData.frost = { value: 0 };
  m.onBeforeCompile = (s) => {
    s.uniforms.uHud = { value: c };
    s.uniforms.uHaar = { value: haarfarve(farve) };
    s.uniforms.uVaev = { value: vaevninger() };
    s.uniforms.uFrost = m.userData.frost;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vS, vNo; varying vec2 vHu;${medAnsigt ? ' attribute vec2 hud;' : ''}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvS = position; vNo = normal; vHu = ${medAnsigt ? 'hud' : 'vec2(18.0, 1.0)'};`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uHud, uHaar; uniform float uFrost; uniform mediump sampler2DArray uVaev; varying vec3 vS, vNo; varying vec2 vHu; float gHud, gLaebe, gFedt, gHaar, gRim; vec2 gH;
        float hH(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
        float nH(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(hH(i), hH(i + vec3(1, 0, 0)), f.x), mix(hH(i + vec3(0, 1, 0)), hH(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hH(i + vec3(0, 0, 1)), hH(i + vec3(1, 0, 1)), f.x), mix(hH(i + vec3(0, 1, 1)), hH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
        // skægstubbe: ét kort hår i hvert felt, skråt nedad. x = hårets skygge, y = hvor lys spidsen er
        float stub(vec2 p, float n){ p *= n; vec2 i = floor(p), f = fract(p) - 0.5; float a = hH(vec3(i, 3.0)), b = hH(vec3(i, 7.0)); f -= (vec2(a, b) - 0.5) * 0.5; f = mat2(0.96, 0.28, -0.28, 0.96) * f; return smoothstep(0.17, 0.05, abs(f.x + (a - 0.5) * f.y)) * smoothstep(0.42, 0.3, abs(f.y)) * step(0.22, b); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        gHud = smoothstep(0.20, 0.06, distance(diffuseColor.rgb, uHud)); gLaebe = gFedt = gHaar = gRim = 0.0; float pxH = max(length(dFdx(vS)), length(dFdy(vS))), hojde = 0.0, ao = vHu.y;
        {
          float l = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)); vec3 h = mix(vec3(l), diffuseColor.rgb, 0.62) * vec3(1.03, 0.985, 0.98);
          // blodet ligger tættere på overfladen nogle steder end andre, og huden er aldrig helt ens
          float plet = nH(vS * 38.0) * 0.5 + nH(vS * 95.0) * 0.3 + nH(vS * 260.0) * 0.2 - 0.5, roed = 0.08 + 0.30 * plet, skaeg = 0.0;
          ${
            medAnsigt
              ? `float ax = abs(vS.x), front = smoothstep(-0.052, -0.066, vS.z);
          // kulden: øverst på kinderne, næsens spids og fløje, ørernes kant og en anelse på hagen
          vec3 k = (vec3(ax, vS.yz) - vec3(0.041, -0.024, -0.066)) / vec3(0.021, 0.019, 0.030), t = (vS - vec3(0.0, -0.024, -0.112)) / vec3(0.015, 0.0115, 0.017), q3 = (vS - vec3(0.0, -0.092, -0.094)) / vec3(0.016, 0.012, 0.014);
          float oere = smoothstep(0.0735, 0.0815, ax); roed += 0.38 * exp(-dot(k, k)) * (0.8 + 0.8 * plet) + 0.52 * exp(-dot(t, t)) + 0.14 * exp(-dot(q3, q3)) + 0.42 * oere;
          // næse, pande og hage er federe end kinderne
          gFedt = exp(-dot(t, t) * 0.6) + 0.5 * exp(-dot(q3, q3)) + 0.35 * front * smoothstep(0.02, 0.008, ax);
          // læberne: samme linje som i ansigt()
          float u = ax / ${MUND[1].toFixed(4)}, lin = ${MUND[0].toFixed(4)} + 0.0011 * (ax * ax / 0.000064) * exp(-ax * ax / 0.000081) - 0.0012 * u * u, fyld = max(0.0, 1.0 - u * u * u);
          float op = lin + 0.0074 * fyld + 0.0012 * exp(-pow((ax - 0.0055) / 0.0035, 2.0)) - 0.0010 * exp(-ax * ax / 0.0000065), ned = lin - 0.0094 * sqrt(fyld);
          float kant = 0.0009 + pxH; gLaebe = smoothstep(op + kant, op - kant, vS.y) * smoothstep(ned - kant * 1.8, ned + kant * 1.8, vS.y) * smoothstep(1.0, 0.84, u) * front;
          // tre dage gammelt skæg: tættest på overlæbe og hage, tyndt på kinden og væk under kæben. Kanten er ujævn
          float vaekst = nH(vS * 150.0) * 0.6 + nH(vS * 420.0) * 0.4, kaeb = smoothstep(-0.030, -0.056, vS.y + 0.42 * max(0.0, vS.z + 0.022) - 0.10 * max(0.0, -0.05 - vS.z));
          skaeg = max(kaeb, 0.9 * front * smoothstep(-0.0345, -0.0385, vS.y) * smoothstep(0.034, 0.026, ax)) * smoothstep(-0.128, -0.100, vS.y - 0.25 * max(0.0, vS.z + 0.03)) * (1.0 - gLaebe) * smoothstep(0.022, 0.004, vS.z);
          skaeg *= smoothstep(0.12, 0.62, vaekst + skaeg * 0.55 - 0.18) * (1.0 - 0.6 * exp(-pow((ax - 0.018) / 0.006, 2.0)) * smoothstep(-0.062, -0.068, vS.y) * smoothstep(-0.084, -0.076, vS.y));
          float taetS = smoothstep(0.0008, 0.00028, pxH); vec2 sp = vec2(atan(vS.x, -vS.z - 0.012) * 0.085, vS.y);
          float haarS = max(stub(sp, 1050.0), stub(sp + 0.0137, 860.0)) * taetS;
          h = mix(h, h * vec3(0.76, 0.80, 0.86), skaeg * 0.62); h = mix(h, uHaar * 0.9, skaeg * mix(0.17, haarS * 0.86, taetS));
          hojde += haarS * skaeg * 0.00011;
          h = mix(h, h * vec3(0.92, 0.64, 0.63), gLaebe * 0.78);
          float mund = exp(-pow((vS.y - lin) / (0.0008 + pxH * 0.6), 2.0)) * smoothstep(1.10, 0.96, u) * front; h *= 1.0 - 0.78 * mund;
          hojde -= gLaebe * 0.00016 * (sin(vS.x * 3300.0 + 4.0 * nH(vS * 300.0)) + 0.6 * sin(vS.x * 5100.0 + 3.0 * nH(vS * 210.0))) * smoothstep(0.0007, 0.0003, pxH);
          // et par modermærker, for ingen har helt ren hud
          h *= 1.0 - 0.55 * (smoothstep(0.0013, 0.0007, distance(vS, vec3(0.0385, -0.0535, -0.0745)) - 0.0006) + smoothstep(0.0010, 0.0005, distance(vS.yz, vec2(-0.088, -0.012))) * step(vS.x, -0.03) + 0.8 * smoothstep(0.0011, 0.0005, distance(vS.xy, vec2(-0.0215, -0.0795))) * front);`
              : ''
          }
          h *= mix(vec3(1.0), vec3(1.05, 0.73, 0.68), clamp(roed, 0.0, 0.85)) * (1.0 + 0.10 * plet);
          ${
            medAnsigt
              ? `// kort klippet hår: bakkenbarter foran øret og ned i nakken, hvor det tones ud. Det kan ses under hjelmen og huen
          vec3 oe = (vec3(ax, vS.yz) - vec3(0.0805, -0.007, 0.0165)) / vec3(0.0125, 0.0345, 0.0205);
          float lav = mix(mix(-0.020, -0.034, smoothstep(0.004, 0.034, vS.z)), -0.062, smoothstep(0.036, 0.074, vS.z));
          float taet = smoothstep(lav - 0.021, lav + 0.017, vS.y) * smoothstep(-0.028, -0.014, vS.z) * smoothstep(0.96, 1.22, length(oe));
          float nt = smoothstep(0.0011, 0.0004, pxH); vec3 sq = vec3(vS.x, vS.y * 0.2 + vS.z * 0.06, vS.z) * 1700.0; float straa = mix(0.5, nH(sq) * 0.6 + nH(sq * 0.43 + 7.0) * 0.4, nt); // enkelte hår tæt på og ellers gennemsnittet
          gHaar = clamp(taet * 1.1 + (straa - 0.5) * 3.2 * taet * (1.0 - taet) * nt, 0.0, 1.0); h = mix(h, uHaar * (0.5 + straa), gHaar * 0.93); gLaebe *= 1.0 - gHaar; hojde += gHaar * (straa - 0.5) * 0.0004;
          // rim fra ånden sætter sig i stubbene om munden
          gRim = uFrost * smoothstep(0.55, 0.85, nH(vS * 700.0) * 0.6 + nH(vS * 190.0) * 0.4 + 0.25 * skaeg * smoothstep(-0.095, -0.05, vS.y) * front) * max(skaeg, gHaar * 0.5); h = mix(h, vec3(0.80, 0.84, 0.90), gRim * 0.8);`
              : ''
          }
          // porer og fine linjer: størst på næse og kinder
          float por = smoothstep(0.0010, 0.0004, pxH), p1 = nH(vS * 1250.0), p2 = nH(vS * 420.0);
          hojde += (min(p1, 0.55) - 0.5) * 0.00013 * por + (p2 - 0.5) * 0.00016 * smoothstep(0.0026, 0.001, pxH) + (nH(vS * 130.0) - 0.5) * 0.00030;
          h *= 1.0 - 0.10 * por * smoothstep(0.35, 0.12, p1);
          gH = vec2(dFdx(hojde), dFdy(hojde)) * gHud;
          // halsedissen: strikket stof med små folder
          vec3 an = abs(vNo); vec2 q = an.x > max(an.y, an.z) ? vS.zy : vS.xy, X = dFdx(q), Y = dFdy(q); vec4 v = textureGrad(uVaev, vec3(q / ${FLISE_M}, 4.0), X / ${FLISE_M}, Y / ${FLISE_M}), w = textureGrad(uVaev, vec3(q / ${KROEL_M}, 5.0), X / ${KROEL_M}, Y / ${KROEL_M});
          vec2 e = ((v.xy + w.xy * 0.8) * 255.0 - 128.0 * 1.8) / 127.0; gH += vec2(dot(e, X), dot(e, Y)) * (1.0 - gHud);
          diffuseColor.rgb = mix(diffuseColor.rgb * (v.b * 1.7 + 0.15), h, gHud);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.95, mix(mix(0.56 + 0.16 * (nH(vS * 90.0) - 0.5) + 0.10 * (nH(vS * 600.0) - 0.5), 0.38, clamp(gFedt, 0.0, 1.0)), 0.36, gLaebe), gHud); roughnessFactor = mix(roughnessFactor, 0.8, max(gHaar * 0.7, gRim));',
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
        // Himlen kan ikke ses nede i næsebor og mundviger. Det lys, der når derned, er kastet frem og tilbage af huden og er rødt
        { vec3 a = ao / (1.0 - 0.9 * diffuseColor.rgb * (1.0 - ao)); reflectedLight.indirectDiffuse *= mix(vec3(1.0), a, gHud); reflectedLight.indirectSpecular *= mix(1.0, ao * ao, gHud); reflectedLight.directSpecular *= mix(1.0, smoothstep(0.2, 0.7, ao), gHud); }
        #if NUM_DIR_LIGHTS > 0
        if (gHud > 0.0) {
          vec3 L = directionalLights[0].direction, N = geometryNormal, V = geometryViewDir; float w = dot(N, L), kr = clamp(vHu.x, 6.0, 130.0), fri = 1.0 - gHaar * 0.9;
          // hvor meget kanten er sløret, som vinkel: vejen gennem huden (4,2, 1,7 og 0,9 mm) gange krumningen
          vec3 sl = 0.03 + vec3(0.0042, 0.0017, 0.0009) * kr, e = abs(w) / sl, om = 0.4 * sl * exp(-1.25 * e - 0.35 * e * e);
          // Skyggen slås op lige uden for huden på solens side. Ellers skygger hovedet for sit eget lys i overgangen, og øret kan aldrig lyse op
          float ude = solSkygge(gP + uSolD * 0.013 + normalize((vec4(N, 0.0) * viewMatrix).xyz) * 0.005, uSolD); vec3 sc = directionalLights[0].color * RECIPROCAL_PI * diffuseColor.rgb * gHud * fri;
          reflectedLight.directDiffuse += sc * om * ude;
          // blødt og rødt i kanten af en slagskygge
          reflectedLight.directDiffuse += sc * clamp(w, 0.0, 1.0) * vec3(0.30, 0.05, 0.0) * gSol * (1.0 - gSol) * 1.6;
          ${medAnsigt ? 'float tyndt = smoothstep(0.076, 0.082, abs(vS.x)) + 0.35 * smoothstep(0.0095, 0.013, abs(vS.x)) * smoothstep(-0.092, -0.1, vS.z) * step(-0.036, vS.y); reflectedLight.directDiffuse += sc * vec3(1.0, 0.20, 0.07) * tyndt * ude * (0.55 * clamp(-w, 0.0, 1.0) + 0.5 * pow(clamp(dot(V, -L), 0.0, 1.0), 3.0));' : ''}
          // hudens fedt giver et bredt, svagt skær ud over det skarpe
          float nh = clamp(dot(normal, normalize(V + L)), 0.0, 1.0); reflectedLight.directSpecular += directionalLights[0].color * gSol * clamp(w, 0.0, 1.0) * pow(nh, 9.0) * 0.022 * gHud * fri;
        }
        #endif`,
      );
  };
  m.customProgramCacheKey = () => 'hud4' + medAnsigt;
  return m;
}
