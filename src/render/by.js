import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DataTexture,
  DataUtils,
  FloatType,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  RGBAFormat,
  SRGBColorSpace,
  Vector3,
  Vector4,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { luft } from './himmel.js';
import { krabbe } from './logo.js';

/**
 * Byen i Urban film (film.js). Banen er den samme, men skov og fjelde er væk, og der står huse tæt på begge sider af den vej, man selv kørte:
 * murstenshuse, betonblokke og pudsede huse med lys i nogle af vinduerne, gadelygter med varmt lys, og højhuse i disen bagved.
 * Husene er kasser. Vinduer, karme, mursten, trapper og tryk regnes ud i shaderen, og bag et oplyst vindue er der en stue, man kan se ind i.
 */

/** Nat i byen: skyerne er lyst op nedefra af gaderne, og disen er orange. Samme felter som TIMES i world.js. */
export const BYNAT = {
  navn: 'City night',
  az: 62,
  el: 38,
  sun: [0.62, 0.74, 1.0],
  si: 0.4,
  top: [0.002, 0.003, 0.007],
  hor: [0.05, 0.024, 0.011],
  env: 0.4,
  exp: 1.25,
  lys: -1.2,
  glint: 0.9,
  night: 1,
  skyer: 0.55,
  skyBase: 0.9,
  skyTyk: 1.0,
  skyLys: 0.035,
  skyNed: 0.5,
  skySol: [1.0, 0.56, 0.3],
  skySeed: 8.3,
  slør: 0,
  dis: 0.0,
  luftD: [0.0, 0.0021],
  glow: 0.12,
  flager: 0.35,
  lampe: [1.0, 0.62, 0.3],
};

/** Billedet fra et lille videokamera: hårde kanter, grov farve, kolde skygger, og lamper, der trækker streger. Samme felter som LOOKS i post.js. */
export const BAAND = {
  sat: 1.1,
  kon: 1.2,
  sh: [0.93, 1.0, 1.04],
  hi: [1.04, 1.0, 0.94],
  korn: 0.07,
  vig: 0.24,
  ca: 0.0011,
  halo: 0.55,
  blok: 0.45,
  skarp: 0.6,
  smear: 0.26,
};

const HVID = [0.8, 0.93, 1.0], // arbejdslampernes farve: kold mod gadelygternes orange
  ARBEJDSLYS = 5.2, // og så stærke er de 9 m væk
  ETAGE = 3.05,
  MIDT = 16.5, // så langt er der fra gadens midte til husene
  rng = (s) => () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

/** Tegninger på gavlene. Krabben og parkens egne ord, aldrig andres mærker. */
function gavltryk() {
  const c = document.createElement('canvas'),
    B = 1024;
  c.width = B * 2;
  c.height = B;
  const g = c.getContext('2d'),
    spray = (x, y, r, f) => {
      const q = g.createRadialGradient(x, y, 0, x, y, r);
      q.addColorStop(0, f);
      q.addColorStop(1, 'transparent');
      g.fillStyle = q;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    };
  // en krabbe over hele gavlen med løb i malingen
  spray(512, 560, 470, 'rgba(255,90,31,.35)');
  krabbe(g, 512, 520, 900, { krop: '#f4f1ea', bag: '#14181d', oeje: '#ff5a1f' });
  g.fillStyle = '#f4f1ea';
  const R = rng(5);
  for (let i = 0; i < 26; i++) {
    const x = 160 + R() * 700;
    g.fillRect(x, 620 + R() * 120, 3 + R() * 5, 60 + R() * 190);
  }
  // ordene malet i to linjer, skævt som med en bred pensel
  g.save();
  g.translate(B + 512, 520);
  g.rotate(-0.06);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const [t, y, s, f] of [
    ['CRAB', -170, 380, '#ff5a1f'],
    ['PARK', 170, 380, '#f4f1ea'],
  ]) {
    g.font = `900 ${s}px "Archivo Black", "Arial Black", sans-serif`;
    g.lineWidth = 34;
    g.lineJoin = 'round';
    g.strokeStyle = '#101418';
    g.strokeText(t, 0, y, 960);
    g.fillStyle = f;
    g.fillText(t, 0, y, 960);
  }
  g.restore();
  g.fillStyle = '#ff5a1f';
  for (let i = 0; i < 18; i++) g.fillRect(B + 120 + R() * 760, 470 + R() * 30, 3 + R() * 5, 40 + R() * 120);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const HUS_V = `attribute vec4 aDim, aStil; varying vec3 vBP, vBN, vBV, vBW, vBNW; flat varying vec4 vDim, vStil;`,
  HUS_F = `varying vec3 vBP, vBN, vBV, vBW, vBNW; flat varying vec4 vDim, vStil;
uniform sampler2D uSt, uTryk; uniform vec4 uGL[8]; uniform vec3 uGF;
float gGlas, gRu; vec3 gLy;
float ha(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float boks(vec2 p, vec2 b, vec2 px){ vec2 q = clamp((b - abs(p)) / px + 0.5, 0.0, 1.0); return q.x * q.y; }
/** Stuen bag ruden: hvor rammer blikket en væg, loftet eller gulvet? */
vec3 stue(vec2 o, vec3 v, float B, vec3 id){
  vec3 t = vec3(((v.x > 0.0 ? 0.5 : -0.5) * B - o.x) / (abs(v.x) < 1e-3 ? 1e-3 : v.x), ((v.y > 0.0 ? 1.30 : -1.45) - o.y) / (abs(v.y) < 1e-3 ? 1e-3 : v.y), 3.8 / max(v.z, 0.05)); float m = min(t.x, min(t.y, t.z)); vec3 h = vec3(o, 0.0) + v * m;
  float a = ha(id), b = ha(id + 7.1); vec3 væg = mix(vec3(0.80, 0.66, 0.48), mix(vec3(0.55, 0.62, 0.60), vec3(0.75, 0.50, 0.38), step(0.5, b)), step(0.45, a));
  vec3 c = m == t.y ? (v.y > 0.0 ? vec3(0.9) : vec3(0.32, 0.22, 0.14)) : væg;
  if (m == t.z) { // bagvæggen: et billede, en reol og en døråbning
    vec2 q = h.xy; float bi = step(abs(q.x - (b - 0.5) * 1.2), 0.42) * step(abs(q.y - 0.25), 0.3); c = mix(c, vec3(0.16, 0.13, 0.12) + 0.4 * vec3(b, a, 1.0 - b), bi * step(0.3, a)); c = mix(c, vec3(0.13, 0.09, 0.07), step(q.y, -0.55 + 0.5 * step(0.6, b)) * step(abs(q.x + (a - 0.5) * 1.6), 0.75)); }
  vec3 l = h - vec3(0.0, 0.95, 1.9); return c * (0.30 + 1.5 / (0.8 + dot(l, l) * 0.9));
}`.replaceAll('væg', 'vaeg');

/** Facaden: farve, glans og lys for ét punkt på huset. */
const FACADE = `
  gGlas = 0.0; gRu = 0.92; gLy = vec3(0.0);
  float se = vStil.x, slags = vStil.y, fj = length(vBV); vec3 Vb = normalize(vBV);
  if (vBN.y > 0.5) { diffuseColor.rgb = vec3(0.90, 0.92, 0.95); }
  else {
    bool gavl = abs(vBN.x) > 0.5; vec3 Tg = gavl ? vec3(0.0, 0.0, -sign(vBN.x)) : vec3(sign(vBN.z), 0.0, 0.0);
    float B = gavl ? vDim.z : vDim.x, H = vDim.y - vDim.w; vec2 p = vec2(dot(vBP, Tg) + 0.5 * B, vBP.y - vDim.w), px = max(fwidth(p), 1e-4); vec3 v = vec3(dot(Vb, Tg), Vb.y, max(-dot(Vb, vBN), 0.02));
    vec4 st1 = texture2D(uSt, p * vec2(0.33, 0.028) + se * 7.3), st2 = texture2D(uSt, p * 0.19 + se * 3.1), st3 = texture2D(uSt, p * 1.7 + se); float fin = smoothstep(0.03, 0.008, px.y), snavs = st1.b * 0.6 + st2.b * 0.4;
    // ---- muren
    vec3 c; float t = vStil.z;
    if (slags < 0.5) { // mursten
      c = mix(mix(vec3(0.33, 0.13, 0.085), vec3(0.42, 0.27, 0.15), step(0.45, t)), vec3(0.20, 0.11, 0.09), step(0.8, t));
      vec2 b = p / vec2(0.245, 0.078); float r = floor(b.y); b.x += 0.5 * mod(r, 2.0); vec2 bi = floor(b), bf = abs(fract(b) - 0.5); float fuge = max(smoothstep(0.455, 0.485, bf.x), smoothstep(0.36, 0.44, bf.y));
      c *= mix(1.0, 0.72 + 0.56 * ha(vec3(bi, se)), fin); c = mix(c, vec3(0.36, 0.34, 0.31), mix(0.22, fuge * 0.85, fin)); }
    else if (slags < 1.5) { // betonplader
      c = mix(vec3(0.36, 0.35, 0.335), vec3(0.42, 0.38, 0.33), t); vec2 f = vec2(abs(fract(p.x / 3.3) - 0.5) * 3.3, abs(fract(p.y / ${ETAGE}) - 0.5) * ${ETAGE}); float fu = max(smoothstep(1.65 - 0.03 - px.x, 1.65 - 0.012, f.x), smoothstep(${ETAGE / 2} - 0.03 - px.y, ${ETAGE / 2} - 0.012, f.y)); c *= 1.0 - 0.5 * fu;
      c *= 0.86 + 0.24 * ha(vec3(floor(p.x / 3.3), floor(p.y / ${ETAGE}), se)); }
    else { // puds
      c = t < 0.22 ? vec3(0.50, 0.33, 0.15) : t < 0.42 ? vec3(0.44, 0.19, 0.12) : t < 0.62 ? vec3(0.50, 0.46, 0.37) : t < 0.82 ? vec3(0.25, 0.33, 0.33) : vec3(0.46, 0.38, 0.32); float baand = boks(vec2(0.0, mod(p.y, ${ETAGE} * 2.0) - ${ETAGE}), vec2(9.0, 0.09), px); c = mix(c, vec3(0.55, 0.53, 0.49), baand * 0.7); }
    c *= 0.80 + 0.36 * smoothstep(0.25, 0.75, snavs); c *= 0.88 + 0.24 * st3.b;
    if (p.y < 0.75) c = mix(vec3(0.20, 0.19, 0.18), vec3(0.55, 0.57, 0.60), smoothstep(0.52, 0.66, st2.b * 0.6 + st3.b * 0.4) * smoothstep(0.75, 0.0, p.y)) * (0.8 + 0.4 * st3.b); // sokkel med sne, der er sprøjtet op
    // ---- vinduerne
    float cw = slags < 0.5 ? 2.75 : slags < 1.5 ? 3.3 : 2.35, n = max(1.0, floor((B - 0.7) / cw)), C = (B - 0.7) / n; vec2 g = vec2((p.x - 0.35) / C, p.y / ${ETAGE}), id = floor(g), q = (fract(g) - 0.5) * vec2(C, ${ETAGE}), h = slags < 0.5 ? vec2(0.62, 0.76) : slags < 1.5 ? vec2(1.12, 0.70) : vec2(0.50, 0.90); q.y -= 0.10;
    float blind = gavl ? step(0.35, ha(vec3(se, 3.0, 1.0))) : 0.0, r0 = ha(vec3(id, se)), r1 = ha(vec3(id.yx, se + 5.0)); bool stueetage = id.y < 0.5;
    float ok = step(0.0, id.x) * step(id.x, n - 0.5) * step(0.0, p.y) * step(p.y, H - 0.9) * (1.0 - blind);
    bool port = stueetage && r0 < 0.34; if (port) { h = vec2(min(1.25, C * 0.44), 1.2); q.y += 0.32; } else if (stueetage && slags > 1.5) h = vec2(C * 0.42, 1.0);
    if (ok > 0.5) {
      float aab = boks(q, h, px); vec2 d = q + v.xy / v.z * 0.17; float paa = boks(d, h, px);
      c = mix(c, vec3(0.93, 0.95, 0.97), boks(q + vec2(0.0, h.y + 0.02), vec2(h.x + 0.09, 0.045), px) * (port ? 0.0 : 1.0)); // sne på karmen
      if (slags > 1.5) c = mix(c, vec3(0.58, 0.56, 0.52), (boks(q, h + 0.13, px) - aab) * 0.8);
      if (aab > 0.0) {
        vec3 w; float gl = 0.0; vec3 ly = vec3(0.0);
        if (port) { // rulleport eller dør
          bool rul = r1 < 0.6; float ri = rul ? sin(d.y * 62.8) * fin : step(0.44, abs(fract(d.x * 1.7) - 0.5)); w = (rul ? vec3(0.24, 0.25, 0.26) : vec3(0.10, 0.07, 0.05)) * (1.0 + 0.25 * ri) * (0.6 + 0.8 * st2.b);
        } else {
          float sp = slags > 1.5 ? max(step(abs(d.x), 0.035), step(abs(d.y - h.y * 0.35), 0.03)) : slags > 0.5 ? step(abs(abs(d.x) - h.x * 0.34), 0.03) : step(abs(d.x), 0.03), ramme = max(1.0 - boks(d, h - 0.065, px), sp * step(px.x, 0.09)); vec3 rf = slags < 1.5 ? vec3(0.30, 0.29, 0.28) : vec3(0.52, 0.50, 0.46);
          float taendt = step(r1, vStil.w * (stueetage ? 0.6 : 1.0)), tv = step(0.93, r0) * taendt; vec3 fa = tv > 0.5 ? vec3(0.35, 0.55, 1.0) : mix(vec3(1.0, 0.50, 0.17), vec3(1.0, 0.72, 0.40), ha(vec3(id, se + 2.0))); float sty = (0.22 + 0.75 * pow(ha(vec3(id, se + 9.0)), 2.0)) * (tv > 0.5 ? 0.6 : 1.0);
          if (taendt > 0.5) {
            float fo = 0.5 + 0.5 * sin(d.x * 46.0 + 3.0 * sin(d.x * 7.0 + r0 * 9.0)), gar = r0 < 0.42 ? step(h.x * (0.30 + 0.5 * r0), abs(d.x)) : r0 < 0.62 ? step(h.y * (0.2 - r0), d.y) : r0 > 0.86 ? 1.0 : 0.0;
            vec3 i = fj < 90.0 ? stue(d, v, C, vec3(id, se)) : vec3(0.55); ly = fa * sty * mix(i, vec3(0.62, 0.55, 0.45) * (0.55 + 0.35 * fo), gar);
          } else { gl = 1.0; ly = fa * 0.0; }
          w = mix(vec3(0.012, 0.014, 0.018), rf, ramme); ly *= 1.0 - ramme; gl = max(gl, 0.6) * (1.0 - ramme);
        }
        w = mix(c * 0.45, w, paa); c = mix(c, w, aab); gGlas = gl * paa * aab; gLy = ly * paa * aab * 1.0;
      }
      // langt væk er vinduerne mindre end et billedpunkt
    }
    // ---- tegningen på gavlen
    if (gavl && blind > 0.5 && ha(vec3(se, 8.0, 2.0)) < 0.62 && B > 9.0) { float S = min(B * 0.86, H * 0.8); vec2 u = (p - vec2(B * 0.5, H * 0.52)) / S + 0.5; if (all(greaterThan(u, vec2(0.0))) && all(lessThan(u, vec2(1.0)))) { vec4 m = texture2D(uTryk, vec2((u.x + step(0.5, ha(vec3(se, 1.0, 4.0)))) * 0.5, u.y)); c = mix(c, m.rgb * (0.65 + 0.5 * snavs), m.a * smoothstep(0.16, 0.42, snavs + 0.12) * 0.9); } }
    gRu = mix(0.92, 0.07, gGlas); diffuseColor.rgb = c * (1.0 - 0.45 * smoothstep(0.7, 0.0, H - p.y - 0.25));
  }`;

/** Gadelygternes lys på alt, der står langs gaden. De otte nærmeste tæller. */
const LYGTELYS = `
  { vec3 L = vec3(0.0); for (int i = 0; i < 8; i++) { vec3 l = uGL[i].xyz - vBW; float d2 = dot(l, l), d = sqrt(d2), op = smoothstep(-0.12, 0.35, l.y / d); L += uGF * max(dot(normalize(vBNW), l) / d * 0.85 + 0.15, 0.0) * mix(0.10, 1.0, op) * uGL[i].w / (d2 + 3.0); } reflectedLight.directDiffuse += diffuseColor.rgb * L * 5.0; }`;

export class By {
  constructor(W) {
    this.W = W;
    this.u = {
      uSt: { value: W.snow.uniforms.uSnow.value },
      uTryk: { value: gavltryk() },
      uGL: { value: Array.from({ length: 8 }, () => new Vector4(0, -999, 0, 0)) },
      uGF: { value: new Vector3(...BYNAT.lampe) },
    };
    this.gruppe = new Group();
    this.gruppe.visible = false;
    W.scene.add(this.gruppe);
    this.lygter = [];
    this.kameralys = 11; // lampen på kameraet
    this.projektoerer = [];
    this.valgt = null; // den arbejdslampe, der er tændt
    this.blitz = 0; // en fotograf knipser: 1 lige i øjeblikket
  }
  /** Et materiale, der også får lys fra gadelygterne. facade = husenes egen shader. */
  #mat(o, facade = false) {
    const m = new MeshStandardMaterial(o),
      U = this.u;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HUS_V}`).replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
          { mat4 M = modelMatrix * instanceMatrix; mat3 R = mat3(normalize(M[0].xyz), normalize(M[1].xyz), normalize(M[2].xyz)); vec4 w = M * vec4(position, 1.0);
            vDim = aDim; vStil = aStil; vBP = position * aDim.xyz; vBN = normal; vBW = w.xyz; vBNW = R * normal; vBV = transpose(R) * (w.xyz - cameraPosition); }`,
      );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${HUS_F}`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${LYGTELYS}`);
      if (facade)
        s.fragmentShader = s.fragmentShader
          .replace('#include <color_fragment>', `#include <color_fragment>\n${FACADE}`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRu;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gLy;');
    };
    m.customProgramCacheKey = () => `by ${facade}`;
    m.userData.plads = 1;
    return luft(m);
  }
  #ryd() {
    for (const o of [...this.gruppe.children]) {
      this.gruppe.remove(o);
      o.geometry.dispose();
      o.dispose?.();
    }
    this.kort?.dispose();
    this.kort = null;
  }
  slip() {
    this.#ryd();
    this.noegle = null;
  }

  /** Bygger byen langs turen fra tiden a til b. Den samme tur giver altid den samme by. */
  byg(spor, a, b, steder = []) {
    const noegle = [spor.id, a.toFixed(2), b.toFixed(2), ...steder.map((q) => q.x.toFixed(1))].join();
    if (this.noegle === noegle) return;
    this.#ryd();
    this.noegle = noegle;
    const T = this.W.terrain,
      gader = gade(spor, a, b),
      vej = [];
    for (let i = 0; i < spor.n; i += 6) if (spor.t[i] >= a - 1 && spor.t[i] <= b + 1) vej.push([spor.x[i], spor.z[i]]);
    const fri = (x, z, d) => vej.every(([p, q]) => (p - x) ** 2 + (q - z) ** 2 > d * d),
      R = rng(Math.round(gader[0][0].x * 7 + gader[0][0].z * 13) | 1),
      huse = [],
      L = (this.lygter = []);
    for (const G of gader) {
      const l = G.at(-1).l;
      for (const side of [-1, 1]) {
        // ---- huse langs gaden
        let u = -2 + R() * 6;
        while (u < l) {
          const w = 9.5 + R() * 9,
            d = 11 + R() * 3,
            slags = [0, 0, 1, 2, 2][Math.floor(R() * 5)],
            p = paa(G, u + w / 2),
            af = MIDT + R() * 1.6 + d / 2,
            x = p.x + p.nx * side * af,
            z = p.z + p.nz * side * af;
          let top = -1e9,
            bund = 1e9;
          for (const i of [-0.5, 0, 0.5])
            for (const j of [-0.5, 0.5]) {
              const y = T.base(x + p.dx * w * i + p.nx * d * j, -(z + p.dz * w * i + p.nz * d * j));
              bund = Math.min(bund, y);
              if (j * side < 0) top = Math.max(top, y); // ud mod gaden
            }
          let ok = true;
          for (const i of [-0.5, -0.25, 0, 0.25, 0.5])
            for (const j of [-0.5, 0, 0.5])
              if (!fri(x + p.dx * w * i + p.nx * d * j, z + p.dz * w * i + p.nz * d * j, 12.5)) ok = false;
          if (ok)
            huse.push({
              x,
              z,
              yaw: Math.atan2(-p.dz, p.dx) + (side < 0 ? Math.PI : 0),
              w,
              d,
              y: bund - 1.5,
              sok: top - bund + 1.7,
              et: slags === 1 ? 5 + Math.floor(R() * 4) : 3 + Math.floor(R() * 3),
              slags,
              lys: 0.3,
            });
          u += w + (R() < 0.3 ? 2.5 + R() * 5 : 0.02);
        }
        // ---- lygter, skiftevis på hver side
        for (let q = side < 0 ? 6 : 17; q < l; q += 22) {
          const p = paa(G, q),
            af = 9.6,
            x = p.x + p.nx * side * af,
            z = p.z + p.nz * side * af;
          if (fri(x, z, 4.5))
            L.push({
              x,
              z,
              y: T.visible(x, z),
              yaw: Math.atan2(-p.nz * -side, p.nx * -side),
              nx: -p.nx * side,
              nz: -p.nz * side,
            });
        }
      }
      // ---- højhuse bagved, til begge sider og for enden af gaden
      for (let i = 0; i < 90; i++) {
        const ud = i > 58,
          p = ud ? G.at(-1) : paa(G, R() * l),
          s = R() < 0.5 ? -1 : 1,
          af = ud ? (R() - 0.5) * 300 : s * (46 + R() ** 1.6 * 190),
          frem = ud ? 30 + R() * 330 : 0,
          x = p.x + p.nx * af + p.dx * frem,
          z = p.z + p.nz * af + p.dz * frem,
          w = 14 + R() * 16,
          d = 12 + R() * 10;
        if (!fri(x, z, 34 + w * 0.6)) continue;
        const y = T.base(Math.max(-160, Math.min(160, x)), -z);
        huse.push({
          x,
          z,
          yaw: Math.atan2(-p.dz, p.dx) + (R() < 0.5 ? Math.PI / 2 : 0),
          w,
          d,
          y: y - 14,
          sok: 14,
          et: 7 + Math.floor(R() ** 2 * 13),
          slags: R() < 0.72 ? 1 : 0,
          lys: 0.24 + R() * 0.2,
          fjern: true,
        });
      }
    }
    this.huse = huse;
    this.#huse(huse, R);
    this.#lygter();
    this.#lyskort(T);
    this.#arbejdslamper(steder, fri, spor);
  }
  /**
   * Arbejdslamper på stativ, to foran og to bagved på hver side af det sted, hvor der sker noget. Filmen tænder én ad gangen, altid den, der står bag ham set fra kameraet (film.js).
   * De står højt nok til at ramme ham vandret, også når han er i luften.
   */
  #arbejdslamper(steder, fri, spor) {
    const T = this.W.terrain,
      P = (this.projektoerer = []);
    for (const { x, y, z, yaw } of steder)
      for (const side of [-1, 1])
        for (const l of [-9, 9])
          for (const af of [7.5, 9.5, 11.5]) {
            const px = x + Math.cos(yaw) * side * af + Math.sin(yaw) * l,
              pz = z + Math.sin(yaw) * side * af - Math.cos(yaw) * l,
              bund = T.visible(px, pz),
              top = Math.max(bund + 3.1, y + 1.2);
            if (
              !fri(px, pz, 5) ||
              spor.iKlods(px, bund + 0.3, pz, 1) ||
              P.some((q) => Math.hypot(q.x - px, q.z - pz) < 4)
            )
              continue;
            P.push({ x: px, z: pz, bund, h: top - bund, yaw: Math.atan2(x - px, z - pz), lys: [px, top + 0.1, pz] });
            break;
          }
    if (!P.length) return;
    const [ben, hoved] = stativ();
    this.mStaal ??= this.#mat({ color: 0x23272b, roughness: 0.5, metalness: 0.6 });
    this.#net(
      ben,
      this.mStaal,
      P.map((q) => ({ x: q.x, y: q.bund, z: q.z, yaw: q.yaw, s: [1, 1, 1] })),
    );
    this.#net(
      new CylinderGeometry(0.032, 0.04, 1, 10).translate(0, 0.5, 0),
      this.mStaal,
      P.map((q) => ({ x: q.x, y: q.bund, z: q.z, yaw: q.yaw, s: [1 + q.h * 0.12, q.h, 1 + q.h * 0.12] })),
    );
    this.#net(
      hoved,
      this.mStaal,
      P.map((q) => ({ x: q.x, y: q.bund + q.h, z: q.z, yaw: q.yaw, s: [1, 1, 1] })),
    );
    // glasset lyser kun på den, der er tændt
    this.taendt = new Mesh(
      glasset(),
      (this.mTaendt ??= luft(new MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveIntensity: 90 }))),
    );
    this.taendt.visible = false;
    this.gruppe.add(this.taendt);
  }

  /** Lægger kasser i et net: M = [x, y, z, yaw, sx, sy, sz], dim og stil til shaderen. */
  #net(geo, mat, L, skygge = false) {
    if (!L.length) return null;
    const m = new InstancedMesh(geo, mat, L.length),
      dim = new Float32Array(L.length * 4),
      stil = new Float32Array(L.length * 4);
    L.forEach((k, i) => {
      m.setMatrixAt(i, _m.compose(_p.set(k.x, k.y, k.z), _q.setFromAxisAngle(OP, k.yaw), _s.set(...k.s)));
      dim.set(k.dim ?? [...k.s, 0], i * 4);
      stil.set(k.stil ?? [0, 0, 0, 0], i * 4);
    });
    geo.setAttribute('aDim', new InstancedBufferAttribute(dim, 4));
    geo.setAttribute('aStil', new InstancedBufferAttribute(stil, 4));
    m.computeBoundingSphere();
    m.castShadow = skygge;
    this.gruppe.add(m);
    return m;
  }
  #huse(H, R) {
    const kasse = () => new BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      krop = [],
      sne = [],
      tage = [],
      alt = [],
      pynt = [];
    for (const h of H) {
      const hh = h.sok + h.et * ETAGE + 0.9,
        fr = R(),
        c = Math.cos(h.yaw),
        n = Math.sin(h.yaw),
        // fra husets egne mål til verden: u langs gaden, v ind mod gården
        ud = (u, v) => [h.x + c * u + n * v, h.z - n * u + c * v];
      krop.push({
        ...h,
        s: [h.w, hh, h.d],
        dim: [h.w, hh, h.d, h.sok],
        stil: [Math.floor(fr * 997) + 1, h.slags, R(), h.lys],
      });
      const top = h.y + hh;
      if (h.slags !== 1 && !h.fjern && R() < 0.75)
        tage.push({ x: h.x, y: top - 0.02, z: h.z, yaw: h.yaw, s: [h.w + 0.5, 2.6 + R() * 1.4, h.d + 0.9] });
      else {
        sne.push({ x: h.x, y: top - 0.05, z: h.z, yaw: h.yaw, s: [h.w + 0.36, 0.5, h.d + 0.36] });
        // trappehus og ventilation på taget
        if (R() < 0.7) {
          const [x, z] = ud((R() - 0.5) * h.w * 0.6, (R() - 0.5) * h.d * 0.4);
          pynt.push({ x, y: top, z, yaw: h.yaw, s: [2.6, 2.4 + R(), 3.2] });
          sne.push({ x, y: pynt.at(-1).y + pynt.at(-1).s[1] - 0.03, z, yaw: h.yaw, s: [2.85, 0.32, 3.45] });
        }
      }
      if (!h.fjern && h.slags !== 1)
        for (let i = 0; i < 2; i++) {
          const [x, z] = ud((R() - 0.5) * h.w * 0.7, (R() - 0.5) * 1.5);
          pynt.push({ x, y: top + 1.4, z, yaw: h.yaw, s: [0.75, 2.6 + R() * 0.7, 0.6] });
          sne.push({ x, y: pynt.at(-1).y + pynt.at(-1).s[1] - 0.02, z, yaw: h.yaw, s: [0.86, 0.2, 0.72] });
        }
      // altaner på betonblokkene: hver anden kolonne, fra første sal og op, ud mod gaden
      if (h.slags === 1 && !h.fjern) {
        const k = Math.max(1, Math.floor((h.w - 0.7) / 3.3)),
          C = (h.w - 0.7) / k,
          f = R() < 0.5 ? 0 : 1;
        for (let i = f; i < k; i += 2)
          for (let e = 1; e < h.et; e++) {
            const [x, z] = ud(-h.w / 2 + 0.35 + (i + 0.5) * C, -h.d / 2);
            alt.push({ x, y: h.y + h.sok + e * ETAGE + 0.02, z, yaw: h.yaw, s: [1, 1, 1] });
          }
      }
    }
    this.mHus ??= this.#mat({ color: 0xffffff }, true);
    this.mSne ??= this.#mat({ color: 0xe6eaf0, roughness: 0.85 });
    this.mGraa ??= this.#mat({ vertexColors: true, roughness: 0.85 });
    this.#net(kasse(), this.mHus, krop);
    this.#net(pude(), this.mSne, sne);
    this.#net(sadeltag(), this.mGraa, tage);
    this.#net(farvet(kasse(), 0.16), this.mGraa, pynt);
    this.#net(altan(), this.mGraa, alt);
  }
  #lygter() {
    const L = this.lygter;
    if (!L.length) return;
    const [stang, glas] = lygte(),
      P = L.map((q) => ({ ...q, s: [1, 1, 1] }));
    this.mStaal ??= this.#mat({ color: 0x23272b, roughness: 0.5, metalness: 0.6 });
    this.mGloed ??= luft(new MeshStandardMaterial({ color: 0x221a12, emissive: 0xffa54d, emissiveIntensity: 26 }));
    this.#net(stang, this.mStaal, P);
    this.#net(glas, this.mGloed, P);
    for (const q of L) q.lys = [q.x + q.nx * 2.1, q.y + 6.72, q.z + q.nz * 2.1, 1];
  }
  /** Lyset på sneen: samme kort som mastelyset i world.js (#linjekort), men med gadelygternes pletter i B. */
  #lyskort(T) {
    const gl = this.W.kort?.image,
      fin = gl?.data instanceof Float32Array, // 32 bit, hvor grafikkortet kan (world.js, #linjekort)
      F = fin ? (x) => x : DataUtils.toHalfFloat,
      w = gl?.width ?? 360,
      h = gl?.height ?? Math.ceil(T.len + 160),
      x0 = -180,
      z0 = -(T.len + 90),
      n = gl ? gl.data.length / (w * h) : 0, // så mange tal har parkens kort pr. punkt: først bredden og så midten
      D = new (fin ? Float32Array : Uint16Array)(w * h * 4);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = (j * w + i) * 4,
          fra = (j * w + i) * n;
        if (gl) {
          D[k] = gl.data[fra];
          D[k + 1] = gl.data[fra + 1];
        } else D[k] = F(Math.max(-20, Math.min(20, Math.abs(x0 + i + 0.5) - T.half)));
        D[k + 3] = F(1);
      }
    const lys = new Float32Array(w * h);
    for (const {
      lys: [x, , z],
    } of this.lygter) {
      const ci = Math.round(x - x0),
        cj = Math.round(z - z0);
      for (let j = Math.max(0, cj - 32); j < Math.min(h, cj + 32); j++)
        for (let i = Math.max(0, ci - 32); i < Math.min(w, ci + 32); i++) {
          const d2 = (x0 + i + 0.5 - x) ** 2 + (z0 + j + 0.5 - z) ** 2;
          lys[j * w + i] += (1 + d2 / 42) ** -1.7;
        }
    }
    for (let i = 0; i < lys.length; i++) D[i * 4 + 2] = F(Math.min(3, 0.05 + lys[i] * 1.75));
    const t = (this.kort = new DataTexture(D, w, h, RGBAFormat, fin ? FloatType : HalfFloatType));
    t.minFilter = t.magFilter = LinearFilter;
    t.needsUpdate = true;
    this.kortO = [x0, z0, 1 / w, 1 / h];
  }
  /** De to projektører, der lyser på rytteren og alt af metal: lampen på kameraet og den nærmeste gadelygte. */
  lys(p, spots) {
    const [K, G] = spots,
      c = this.W.kamera;
    if (!c) return;
    for (const q of spots) {
      q.decay = 2;
      q.penumbra = 1;
    }
    const V = this.valgt,
      F = this.farve ?? HVID,
      k = ARBEJDSLYS * (this.styrke ?? 1);
    this.W.lampe(V && k > 0 ? V.lys : null, p, F, k);
    if (this.taendt) {
      this.taendt.visible = !!V && k > 0;
      if (V) {
        this.taendt.position.set(V.x, V.bund + V.h, V.z);
        this.taendt.rotation.y = V.yaw;
        this.mTaendt.emissive.setRGB(...F);
        this.mTaendt.emissiveIntensity = 18 * k;
      }
    }
    K.color.setRGB(1, 0.97, 0.92);
    K.angle = 1.25;
    K.intensity = this.kameralys * ((this.kameraK ?? 1) + 9 * this.blitz);
    K.position
      .set(0.3, 0.4, 0.85) // lidt bag kameraet, ellers brænder skiene ud, når de kommer helt tæt på
      .applyQuaternion(c.quaternion)
      .add(c.position);
    K.target.position.set(0, 0, -6).applyQuaternion(c.quaternion).add(c.position);
    const d = (q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2,
      L = this.lygter.reduce((a, q) => (!a || d(q) < d(a) ? q : a), null);
    G.color.setRGB(...BYNAT.lampe);
    G.angle = 1.3;
    G.intensity = L ? 260 : 0;
    if (L) {
      G.position.set(...L.lys.slice(0, 3));
      G.target.position.set(p.x, p.y - 0.4, p.z);
    }
    for (const q of spots) q.target.updateMatrixWorld();
  }
  /** Står der et hus eller en stolpe mellem de to punkter? */
  iVejen(p, c) {
    const l = Math.hypot(c.x - p[0], c.z - p[2]),
      n = Math.ceil(l / 1.2),
      ux = (c.x - p[0]) / l,
      uz = (c.z - p[2]) / l;
    // en stolpe tæt på kameraet dækker mere end en langt væk
    for (const L of [this.lygter, this.projektoerer])
      for (const q of L) {
        const s = (q.x - p[0]) * ux + (q.z - p[2]) * uz;
        if (
          s > -0.6 &&
          s < l - 0.5 &&
          Math.abs((q.z - p[2]) * ux - (q.x - p[0]) * uz) < 0.25 + 0.035 * Math.max(0, l - s)
        )
          return true;
      }
    return this.huse.some((h) => {
      if ((h.x - p[0]) ** 2 + (h.z - p[2]) ** 2 > (l + 20) ** 2) return false;
      const co = Math.cos(h.yaw),
        si = Math.sin(h.yaw);
      for (let i = 0; i <= n; i++) {
        const x = p[0] + ((c.x - p[0]) * i) / n - h.x,
          z = p[2] + ((c.z - p[2]) * i) / n - h.z;
        if (Math.abs(co * x - si * z) < h.w / 2 + 0.4 && Math.abs(si * x + co * z) < h.d / 2 + 0.4) return true;
      }
      return false;
    });
  }
  /** De otte lygter, der er tættest på: [x, y, z, styrke]. Dem kaster husene og luften lys tilbage fra. */
  naer(p) {
    const d = (q) => (q.x - p.x) ** 2 + (q.z - p.z + 6) ** 2,
      L = [...this.lygter].sort((a, b) => d(a) - d(b)).slice(0, 8);
    this.u.uGL.value.forEach((v, i) => (L[i] ? v.set(...L[i].lys) : v.set(0, -999, 0, 0)));
    return L.map((q) => q.lys);
  }
}

/** Gadens midte: den kørte vej, glattet så meget, at små sving ikke kan ses, og forlænget i begge ender. Hvert løb i klippet får sin egen gade. */
function gade(S, a, b) {
  const ud = [];
  for (let i = S.find(a); i <= S.find(b);) {
    const e = S.til[i],
      P = [];
    for (let t = Math.max(a, S.t[i]); t <= Math.min(b, S.t[e]); t += 0.12) {
      const q = S.glat(t, 1.7);
      if (!P.length || Math.hypot(q.x - P.at(-1).x, q.z - P.at(-1).z) > 1.5) P.push({ x: q.x, z: q.z });
    }
    if (P.length === 1) P.push({ x: P[0].x, z: P[0].z - 2 });
    if (P.length > 1) {
      const for_ = (A, B, l) => {
        const d = Math.hypot(B.x - A.x, B.z - A.z);
        return { x: B.x + ((B.x - A.x) / d) * l, z: B.z + ((B.z - A.z) / d) * l };
      };
      const n = Math.min(4, P.length - 1),
        foer = for_(P[n], P[0], 75),
        efter = for_(P.at(-1 - n), P.at(-1), 120);
      P.unshift(foer);
      P.push(efter);
      let l = 0;
      P.forEach((p, k) => {
        if (k) l += Math.hypot(p.x - P[k - 1].x, p.z - P[k - 1].z);
        p.l = l;
      });
      P.forEach((p, k) => {
        const A = P[Math.max(0, k - 1)],
          B = P[Math.min(P.length - 1, k + 1)],
          d = Math.hypot(B.x - A.x, B.z - A.z);
        p.dx = (B.x - A.x) / d;
        p.dz = (B.z - A.z) / d;
        p.nx = -p.dz;
        p.nz = p.dx;
      });
      ud.push(P);
    }
    i = e + 1;
  }
  return ud;
}
/** Stedet u meter henne ad gaden, og retningen dér. */
function paa(G, u) {
  let i = 0;
  while (i < G.length - 2 && G[i + 1].l < u) i++;
  const A = G[i],
    B = G[i + 1],
    k = (u - A.l) / (B.l - A.l),
    r = {};
  for (const f of ['x', 'z', 'dx', 'dz', 'nx', 'nz'])
    r[f] = A[f] + (B[f] - A[f]) * (f.length > 1 ? Math.max(0, Math.min(1, k)) : k);
  return r;
}

/** Giver et net én farve i hvert punkt. */
function farvet(g, f) {
  g.setAttribute('color', new BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(f), 3));
  return g;
}
/** Sne på et fladt tag: en pude med runde kanter. */
function pude() {
  const g = new BoxGeometry(1, 1, 1, 10, 2, 10).translate(0, 0.5, 0),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 2,
      z = p.getZ(i) * 2,
      k = Math.max(Math.abs(x), Math.abs(z)) ** 14;
    p.setY(i, p.getY(i) * (1 - 0.5 * k));
  }
  g.computeVertexNormals();
  return g;
}
/** Et sadeltag med sne på. Trekanterne for enden er mørke. */
function sadeltag() {
  const P = [],
    N = [],
    F = [],
    fl = (pkt, n, f) => {
      for (const i of [0, 1, 2, ...(pkt.length > 3 ? [0, 2, 3] : [])]) {
        P.push(...pkt[i]);
        N.push(...n);
        F.push(f, f, f * 1.02);
      }
    },
    q = Math.SQRT1_2;
  for (const s of [-1, 1]) {
    const a = [-0.5, 0, 0.5 * s],
      b = [0.5, 0, 0.5 * s],
      c = [0.5, 1, 0],
      d = [-0.5, 1, 0];
    fl(s > 0 ? [a, b, c, d] : [b, a, d, c], [0, q, q * s], 0.88);
    // tagskægget
    const e = 0.09;
    fl(s > 0 ? [[-0.5, -e, 0.5], [0.5, -e, 0.5], b, a] : [[0.5, -e, -0.5], [-0.5, -e, -0.5], a, b], [0, 0, s], 0.8);
    fl(
      s > 0
        ? [
            [0.5, 0, 0.5],
            [0.5, 0, -0.5],
            [0.5, 1, 0],
          ]
        : [
            [-0.5, 0, -0.5],
            [-0.5, 0, 0.5],
            [-0.5, 1, 0],
          ],
      [s, 0, 0],
      0.13,
    );
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(F), 3));
  return g;
}
const klods = (w, h, d, x, y, z, f) => farvet(new BoxGeometry(w, h, d).translate(x, y, z), f).toNonIndexed();
/** En altan med plade foran og sne på kanten. -z er ud mod gaden. */
const altan = () =>
  mergeGeometries([
    klods(2.7, 0.16, 1.25, 0, -0.08, -0.62, 0.3),
    klods(2.7, 0.92, 0.06, 0, 0.5, -1.22, 0.24),
    klods(0.06, 0.92, 1.2, -1.32, 0.5, -0.62, 0.22),
    klods(0.06, 0.92, 1.2, 1.32, 0.5, -0.62, 0.22),
    klods(2.76, 0.09, 0.13, 0, 1.0, -1.22, 0.88),
    klods(2.5, 0.12, 1.05, 0, 0.06, -0.6, 0.85),
  ]);
/** Gadelygten: mast, bøjet arm (ud ad +x) og hoved. Glasset har sit eget materiale. */
function lygte() {
  const D = [
    new CylinderGeometry(0.055, 0.085, 6.4, 10).translate(0, 3.2, 0),
    new CylinderGeometry(0.12, 0.13, 0.9, 10).translate(0, 0.45, 0),
  ];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 1.35,
      b = ((i + 1) / 7) * 1.35,
      f = (t) => [1.7 * (1 - Math.cos(t)) * 1.28, 6.3 + Math.sin(t) * 0.55],
      [x0, y0] = f(a),
      [x1, y1] = f(b),
      l = Math.hypot(x1 - x0, y1 - y0);
    D.push(
      new CylinderGeometry(0.042, 0.042, l * 1.06, 8)
        .rotateZ(-Math.atan2(x1 - x0, y1 - y0))
        .translate((x0 + x1) / 2, (y0 + y1) / 2, 0),
    );
  }
  D.push(new BoxGeometry(0.72, 0.11, 0.26).translate(2.05, 6.84, 0));
  return [mergeGeometries(D.map((g) => g.toNonIndexed())), new BoxGeometry(0.6, 0.03, 0.2).translate(2.07, 6.775, 0)];
}

/** Stativet: tre ben, og et tværrør med to lamper, der peger ud ad +z og lidt nedad. */
function stativ() {
  const B = [];
  for (let i = 0; i < 3; i++) {
    const g = new CylinderGeometry(0.016, 0.016, 1.45, 6).translate(0, 0.725, 0);
    B.push(
      g
        .rotateX(0.52)
        .translate(0, 0, -0.72)
        .rotateY((i / 3) * 2 * Math.PI),
    );
  }
  const H = [new CylinderGeometry(0.02, 0.02, 0.95, 8).rotateZ(Math.PI / 2)];
  for (const x of [-0.3, 0.3]) {
    H.push(new BoxGeometry(0.4, 0.3, 0.09).rotateX(0.3).translate(x, 0.12, 0.04));
    for (let i = -2; i <= 2; i++)
      H.push(new BoxGeometry(0.015, 0.26, 0.07).rotateX(0.3).translate(x + i * 0.075, 0.1, -0.03)); // køleribber
  }
  return [mergeGeometries(B.map((g) => g.toNonIndexed())), mergeGeometries(H.map((g) => g.toNonIndexed()))];
}
const glasset = () =>
  mergeGeometries(
    [-0.3, 0.3].map((x) =>
      new BoxGeometry(0.34, 0.24, 0.012).translate(0, 0, 0.05).rotateX(0.3).translate(x, 0.12, 0.045),
    ),
  );

const OP = new Vector3(0, 1, 0),
  _m = new Matrix4(),
  _p = new Vector3(),
  _s = new Vector3(),
  _q = new Quaternion();
