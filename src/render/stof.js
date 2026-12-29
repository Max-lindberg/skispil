import { CanvasTexture, Color, DoubleSide, MeshStandardMaterial, Vector3, Vector4 } from 'three';
import { ARM, BEN, KROP, maal, tegnDetaljer, tekstur } from './detaljer.js';
import { FLISE, brugMoenster, moenstre } from './moenster.js';
import { krabbe } from './logo.js';
import { BUKSER, HALS, TOPPE, kant } from './snit.js';
import { Tryk } from './tryk.js';

/** Numrene, shaderen kender mønstre og stoffer på. 0-8 er de gamle. 9-12 er tegnede fliser (moenster.js) i samme rækkefølge som LAG. */
export const PAT = {
  ren: 0,
  blok: 1,
  striber: 2,
  flannel: 3,
  camo: 4,
  batik: 5,
  halv: 6,
  side: 7,
  zigzag: 8,
  woodland: 9,
  grunge: 10,
  oak: 11,
  sten: 12,
  vaffel: 13,
  meleret: 14,
  vask: 15,
};
export const FAB = { skal: 0, puffer: 1, fleece: 2, denim: 3, bomuld: 4 };

/** Mærkerne på de gamle outfits: krabben på bryst og ryg og nummer på benet. De sidder samme sted og er lige så store som før, men med spillets nye navn. */
let decalTex = null;
function decals() {
  if (decalTex) return decalTex;
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 1024, 512);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // ryg: stor krabbe + navn
  g.save();
  g.translate(256, 200);
  krabbe(g, 0, -10, 380);
  g.restore();
  g.font = '900 82px "Archivo Black","Arial Black",sans-serif';
  krabbe(g, 256, 440, 440, '#fff', 'ord');
  // bryst
  g.save();
  g.translate(640, 128);
  krabbe(g, 0, 0, 150);
  g.restore();
  g.font = '900 62px "Archivo Black","Arial Black",sans-serif';
  krabbe(g, 850, 130, 290, '#fff', 'ord');
  // ben
  g.save();
  g.translate(768, 384);
  g.font = '900 150px "Archivo Black","Arial Black",sans-serif';
  g.fillText('CP—97', 0, 0, 480);
  g.restore();
  decalTex = new CanvasTexture(c);
  decalTex.anisotropy = 8;
  return decalTex;
}

const HOVED = `
varying vec3 vR; varying vec2 vI; uniform vec3 c1, c2, c3, c4, cT, u1, u2; uniform vec3 uFor[4]; uniform int uPat, uFab, uPatU, uPatF, uSnit; uniform float uHem, uWet, uKantH; uniform sampler2D uDecal;
uniform vec3 uGl; uniform vec4 uMaal, uHals; uniform float uSkul, uSlut; uniform mediump sampler2DArray uMoen; uniform sampler2D uArk, uArk2, uTrykF, uTrykM; uniform vec4 uBryst, uRyg;
float h3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y), mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }
float seam(float d, float w){ return smoothstep(w, 0.0, abs(d)); }
float zoneS, armL, legL; vec2 legP;
// Nyt: sted på det flade stof (sM, i meter) og på tegningen af detaljerne (sD), begge med deres ændring pr. billedpunkt. Den regnes ud fra tøjets egen form
// og ikke ved at sammenligne nabopunkter: så er der ingen stribe af forkerte punkter dér, hvor to stykker stof mødes.
vec2 sM, sMx, sMy, sD, sDx, sDy; float pxS, dArm, dPe; bool under, haette; vec3 dDet, dTryk; float dDaek;
`;

/** Fælles for jakke og bukser: mønstre med egne farver, så foret og trøjen indenunder kan have hver sit. */
const NYE_MOENSTRE = `
vec3 nytMoenster(int pat, vec3 c1, vec3 c2, vec3 c3, vec3 c4){
  vec3 c = c1;
  if (pat < 13) {
    float st = pat == ${PAT.oak} ? ${(1.4 / FLISE).toFixed(4)} : ${(1 / FLISE).toFixed(4)}; // løv og grene er mindre på stoffet end pletterne
    vec2 dx = sMx * st, dy = sMy * st;
    vec4 m = textureGrad(uMoen, vec3(sM * st, float(pat - 9)), dx, dy);
    float tp = max(length(dx), length(dy)) * 1024.0; vec3 w = clamp((m.rgb - 0.5) * clamp(1.6 / max(tp, 0.01), 1.0, 3.2) + 0.5, 0.0, 1.0);
    float r = max(0.0, 1.0 - w.r - w.g - w.b); c = (c1 * r + c2 * w.r + c3 * w.g + c4 * w.b) / max(r + w.r + w.g + w.b, 0.001) * (2.0 * m.a);
  } else if (pat == 13) {
    vec2 f = abs(fract(sM / 0.0076) - 0.5) * 2.0; float k = smoothstep(0.0030, 0.0010, pxS); c = mix(c2, c1, mix(0.62, 0.25 + 0.75 * smoothstep(0.30, 0.90, max(f.x, f.y)), k));
    float s = n3(vec3(sM * 210.0, 2.0)); c *= 0.93 + 0.14 * s * smoothstep(0.006, 0.0015, pxS);
  } else if (pat == 14) {
    float k = smoothstep(0.0042, 0.0009, pxS), a = n3(vec3(sM * vec2(1150.0, 260.0), 1.0)), b = n3(vec3(sM * vec2(300.0, 900.0), 7.0)), s = n3(vec3(sM * vec2(70.0, 34.0), 3.0)) * 0.6 + n3(vec3(sM * vec2(190.0, 90.0), 5.0)) * 0.4 * smoothstep(0.02, 0.006, pxS);
    c = mix(c1, c2, clamp(mix(0.32, smoothstep(0.52, 0.78, a) * 0.62 + smoothstep(0.62, 0.84, b) * 0.4, k) + (s - 0.5) * 0.34, 0.0, 1.0));
  }
  return c;
}
float vaffelH(int pat){ if (pat != 13) return 0.0; vec2 f = abs(fract(sM / 0.0076) - 0.5) * 2.0; return smoothstep(0.25, 1.0, max(f.x, f.y)) * 0.0010 * smoothstep(0.0024, 0.0008, pxS); }
void laesArk(sampler2D t){ vec3 d = textureGrad(t, sD, sDx, sDy).rgb; dDet = vec3((d.r * 255.0 - 128.0) / 255.0 * 0.016, d.g, (d.b * 255.0 - 128.0) / 127.0); }
/** Kantfarve, tråd og mørke tænder oven på stoffet. */
vec3 paaSyet(vec3 c, vec3 k){ c = mix(c, k, dDet.y); return dDet.z > 0.0 ? mix(c, cT, dDet.z) : c * (1.0 + 0.93 * dDet.z); }
/** Trykket på bryst eller ryg. Frotté er små løkker af garn, som står op fra stoffet. */
void laesTryk(){
  dDaek = 0.0; dTryk = vec3(0.0); if (!gl_FrontFacing) return;
  bool bag = vR.z > 0.0; vec4 r = bag ? uRyg : uBryst; if (r.z == 0.0) return;
  float s = bag ? 1.0 : -1.0; vec2 q = vec2((vR.x - r.x) * s * r.z, (r.y - vR.y) * r.w) + 0.5; if (q.x <= 0.0 || q.x >= 1.0 || q.y <= 0.0 || q.y >= 1.0) return;
  vec2 k = vec2(0.5 * s * r.z, -r.w), uv = vec2((q.x + (bag ? 1.0 : 0.0)) * 0.5, q.y), dx = dFdx(vR).xy * k, dy = dFdy(vR).xy * k;
  vec3 m = textureGrad(uTrykM, uv, dx, dy).rgb; dDaek = m.r; if (dDaek < 0.004) return;
  dTryk = textureGrad(uTrykF, uv, dx, dy).rgb; float f = m.b * smoothstep(0.0030, 0.0008, pxS), l = n3(vR * vec3(430.0, 430.0, 200.0));
  dTryk *= 1.0 - m.b * 0.16 - f * 0.55 * (0.62 - l); trykH = m.g * 0.0046 + f * (l - 0.5) * 0.0024;
}
`;

/** Steder og ærmer for overdelen. */
const LOKAL_TOP = `
void locals(){
  legP = vec2(abs(vR.x), vR.z); vec2 pa = vec2(abs(vR.x) - 0.182, vR.y - 0.44); float al = dot(pa, vec2(0.757, -0.652)), pe = dot(pa, vec2(0.652, 0.757));
  dArm = al - (uSkul - pe * 0.12); dPe = pe;
  bool arm = dArm > 0.0 && pe > -0.125; armL = clamp(al / uLimb, 0.0, 1.0);
  zoneS = arm ? (vR.x < 0.0 ? 1.0 : 2.0) : (vR.z > 0.062 && vR.y > 0.405 + (vR.z - 0.062) * 0.2 && abs(vR.x) < 0.14) ? 3.0 : 0.0;
  under = vI.x > 3.5 && vI.x < 5.5; haette = vI.x > 5.5; dDet = vec3(0.0); trykH = 0.0; dDaek = 0.0;
  if (under) { arm = true; zoneS = vI.x - 3.0; } else if (haette) { arm = false; zoneS = 3.0; } else if (uSnit > 0 && zoneS > 2.5) zoneS = 0.0;
  vec3 X = dFdx(vR), Y = dFdy(vR); pxS = max(length(X), length(Y)); float sd = vR.x < 0.0 ? 0.0 : 1.0, sg = vR.x < 0.0 ? -1.0 : 1.0;
  if (haette) { sM = vec2(vR.x + vR.z * 0.35, -vR.y); sMx = vec2(X.x + X.z * 0.35, -X.y); sMy = vec2(Y.x + Y.z * 0.35, -Y.y); return; }
  if (arm) {
    float q = 1.0 / (pe * pe + vR.z * vR.z + 1e-6), ph = atan(vR.z, pe); vec2 px = vec2(sg * X.x, X.y), py = vec2(sg * Y.x, Y.y);
    float ax = (pe * X.z - vR.z * dot(px, vec2(0.652, 0.757))) * q, ay = (pe * Y.z - vR.z * dot(py, vec2(0.652, 0.757))) * q, lx = dot(px, vec2(0.757, -0.652)), ly = dot(py, vec2(0.757, -0.652));
    float r = under ? 0.0987 * 0.72 : 0.09868; sM = vec2(ph * r + sd * 0.23, al + sd * 0.31); sMx = vec2(ax * r, lx); sMy = vec2(ay * r, ly);
    sD = vec2((ph / 6.28319 + 0.5 + sd) * 0.5, al / uMaal.w); sDx = vec2(ax / 12.56637, lx / uMaal.w); sDy = vec2(ay / 12.56637, ly / uMaal.w);
  } else {
    float a = vR.x / uMaal.x, b = (0.004 - vR.z) / uMaal.y, q = 1.0 / (a * a + b * b + 1e-6), th = atan(a, b);
    float tx = (b * X.x / uMaal.x + a * X.z / uMaal.y) * q, ty = (b * Y.x / uMaal.x + a * Y.z / uMaal.y) * q;
    // q er 1 hele vejen op ad kroppen og falder ind mod halsen: så fortsætter mønstret hen over skulderen i stedet for at blive trukket ud
    float e = sqrt(a * a + b * b), ex = (a * X.x / uMaal.x - b * X.z / uMaal.y) / max(e, 0.05), ey = (a * Y.x / uMaal.x - b * Y.z / uMaal.y) / max(e, 0.05);
    sM = vec2(th * 0.19735, 0.2 * e - vR.y); sMx = vec2(tx * 0.19735, 0.2 * ex - X.y); sMy = vec2(ty * 0.19735, 0.2 * ey - Y.y);
    sD = vec2(th / 6.28319 + 0.5, (${KROP.y0.toFixed(3)} - vR.y) / ${KROP.l.toFixed(3)}); sDx = vec2(tx / 6.28319, -X.y / ${KROP.l.toFixed(3)}); sDy = vec2(ty / 6.28319, -Y.y / ${KROP.l.toFixed(3)});
  }
  if (uSnit > 0) { if (arm) laesArk(uArk2); else laesArk(uArk); }
  if (!arm) laesTryk();
}`;
const LOKAL_BEN = `
void locals(){
  float ax = 0.092 + max(0.0, -0.06 - vR.y) * 0.151; legP = vec2(abs(vR.x) - ax, vR.z);
  float al = dot(vec2(abs(vR.x) - 0.092, vR.y + 0.06), vec2(0.149, -0.989));
  armL = clamp(al / uLimb, 0.0, 1.0); zoneS = armL > 0.1 ? (vR.x < 0.0 ? 1.0 : 2.0) : 0.0; under = haette = false; dDet = vec3(0.0); trykH = 0.0; dDaek = 0.0;
  vec3 X = dFdx(vR), Y = dFdy(vR); pxS = max(length(X), length(Y)); float sd = vR.x < 0.0 ? 0.0 : 1.0, sg = vR.x < 0.0 ? -1.0 : 1.0, dax = vR.y < -0.06 ? 0.151 : 0.0;
  // vinkel om benets akse: 0 = ydersømmen, en kvart omgang = foran
  float u = legP.x, f = -vR.z, q = 1.0 / (u * u + f * f + 1e-6), ph = atan(f, u), ux = sg * X.x + dax * X.y, uy = sg * Y.x + dax * Y.y;
  float px = (u * -X.z - f * ux) * q, py = (u * -Y.z - f * uy) * q, lx = dot(vec2(sg * X.x, X.y), vec2(0.149, -0.989)), ly = dot(vec2(sg * Y.x, Y.y), vec2(0.149, -0.989));
  sM = vec2(ph * uMaal.z + sd * 0.27, al + sd * 0.21); sMx = vec2(px * uMaal.z, lx); sMy = vec2(py * uMaal.z, ly);
  sD = vec2((ph / 6.28319 + 0.5 + sd) * 0.5, (al - ${BEN.t0.toFixed(3)}) / ${BEN.l.toFixed(3)}); sDx = vec2(px / 12.56637, lx / ${BEN.l.toFixed(3)}); sDy = vec2(py / 12.56637, ly / ${BEN.l.toFixed(3)});
  if (uSnit > 0) laesArk(uArk);
}`;

/** Tøj, som det altid har været (uSnit 0): lommer og sømme regnet direkte. */
const HOEJDE = (jacket) => `
float hgt(){
  float h = 0.0;
  if (uSnit > 0) {
    // folderne ligger på tegningen, så her er kun det krøllede i selve stoffet
    float k = uFab == 2 ? 0.45 : uFab == 4 ? 0.6 : uFab == 1 ? 0.5 : 0.85;
    h = ((n3(vR * vec3(38.0, 16.0, 38.0)) - 0.5) * 0.0042 + (n3(vR * vec3(80.0, 44.0, 80.0) + 7.0) - 0.5) * 0.0019) * k + (n3(vR * vec3(13.0, 7.0, 13.0) + 3.0) - 0.5) * 0.006;
    h += dDet.x + trykH + vaffelH(under ? uPatU : haette ? (vI.x > 6.5 ? uPatF : uPat) : uPat);
    ${
      jacket
        ? `if (uFab == 1 && !under) { float q = fract((zoneS > 0.5 && zoneS < 2.5 ? armL * 0.56 : vR.y) / 0.078); h += (pow(abs(sin(3.14159 * q)), 0.5) - 1.0) * 0.013; }
    if (!under && !haette) { float s = uMaal.z * smoothstep(-0.135, -0.12, dPe); h -= (seam(dArm, 0.0042) * 0.0022 + seam(dArm + 0.0075, 0.0012) * 0.0007) * s; } // ærmesøm, kun ved ærmet
    if (uHals.x > 0.0 && !haette && !under) { float q = length(vec2(vR.x / uHals.y, (vR.z - uHals.w) / uHals.z)); if (q < 1.32 && vR.y > 0.34) h += smoothstep(1.27, 1.24, q) * 0.0018 - seam(q - 1.265, 0.02) * 0.0016 - (q < 1.25 ? (0.5 + 0.5 * cos(atan(vR.x, vR.z) * 96.0)) * 0.0011 : 0.0); }
    if (haette) h -= seam(vR.x, 0.0035) * 0.0026 * step(0.1, vR.z) + (seam(vI.x - 6.2, 0.045) + seam(vI.x - 6.0, 0.03) * 0.0) * 0.0012; // midtersøm og kantens stikning`
        : ''
    }
    return h;
  }
  // fine rynker, længst på langs
  h += (n3(vR * vec3(38.0, 16.0, 38.0)) - 0.5) * 0.0055 + (n3(vR * vec3(80.0, 44.0, 80.0) + 7.0) - 0.5) * 0.0022;
  ${
    jacket
      ? `float s = zoneS;
  bool arm = s > 0.5 && s < 2.5;
  float sl = arm ? armL * 0.56 : vR.y;
  if (uFab == 1) { float q = fract(sl / 0.078 + (arm ? 0.0 : 0.2)); h += (pow(abs(sin(3.14159 * q)), 0.5) - 1.0) * 0.013; }
  if (!arm) {
    if (vR.z < 0.0) {
      h += smoothstep(0.021, 0.017, abs(vR.x)) * 0.0028 - seam(vR.x, 0.0035) * 0.003;             // lynlås under stormflap
      float px = abs(vR.x) - 0.098, py = vR.y - 0.085;                                             // håndlommer
      float b = max(abs(px) - 0.045, abs(py) - 0.062); h += smoothstep(0.004, -0.002, b) * 0.0026 - seam(b, 0.003) * 0.002;
      float zp = (vR.x + 0.085) + (vR.y - 0.30) * 0.35; h -= (abs(vR.y - 0.30) < 0.06 && vR.x < 0.0) ? seam(zp, 0.004) * 0.003 : 0.0; // brystlomme
    } else { h -= seam(vR.y - 0.33 - abs(vR.x) * 0.12, 0.0035) * 0.0022; }
    h -= seam(vR.y - uHem - 0.03, 0.003) * 0.002;
  } else { h -= seam(armL - 0.90, 0.006) * 0.003 + seam(armL - 0.02, 0.012) * 0.002; h -= seam(armL - 0.52, 0.006) * 0.0012; }`
      : `if (zoneS > 0.5) {
    // cargolomme på ydersiden af låret
    float b = max(abs(legP.y - 0.005) - 0.066, abs(armL - 0.36) * 0.9 - 0.085);
    float o = smoothstep(0.03, 0.055, legP.x);
    h += (smoothstep(0.004, -0.003, b) * 0.0042 - seam(b, 0.003) * 0.002) * o;
    h -= seam(armL - 0.295, 0.004) * 0.0025 * o * step(b, 0.0);
    h -= seam(legP.y + 0.0 - 0.012, 0.0025) * 0.0016 * smoothstep(0.0, 0.05, abs(legP.x)); // sidesøm
    h -= (seam(armL - 0.50, 0.004) + seam(armL - 0.66, 0.004)) * 0.0018 * step(legP.y, 0.0); // knæ
    h -= seam(armL - 0.955, 0.004) * 0.0022;
    if (uFab == 1) { float q = fract(armL * 11.0); h += (pow(abs(sin(3.14159 * q)), 0.5) - 1.0) * 0.012; }
  } else if (vR.z < 0.0) h -= seam(vR.x, 0.003) * 0.002;`
  }
  return h + trykH + vaffelH(uPat);
}`;

const MOENSTER = (jacket) => `
vec3 pattern(){
  if (under) { vec3 c = uPatU > 8 ? nytMoenster(uPatU, u1, u2, u2 * 0.6, u1) : u1; c = mix(c, u2, dDet.y * 0.6) * (1.0 + 0.9 * min(dDet.z, 0.0)); return c * (1.0 - 0.62 * exp(-max(armL - uSlut, 0.0) * 26.0)); }
  if (haette) { if (vI.x > 6.5) return uPatF > 8 ? nytMoenster(uPatF, uFor[0], uFor[1], uFor[2], uFor[3]) : uFor[0]; }
  vec3 c = uPat > 8 ? nytMoenster(uPat, c1, c2, c3, c4) : c1; float s = zoneS; bool arm = ${jacket ? 's > 0.5 && s < 2.5' : 'false'};
  float y = ${jacket ? '(arm ? 0.44 - armL * 0.56 : vR.y)' : 'vR.y'};
  if (uPat == 1) { ${
    jacket
      ? 'float d = y - 0.245 + (arm ? 0.0 : vR.x * 0.0 + abs(vR.x) * 0.20); c = arm ? (armL < 0.36 ? c2 : armL < 0.42 ? c3 : c1) : (d > 0.0 ? c2 : d > -0.028 ? c3 : c1); if (s > 2.5) c = c2;'
      : 'c = armL > 0.52 ? c2 : armL > 0.49 ? c3 : c1;'
  } }
  else if (uPat == 2) { float q = fract(y / 0.105); c = q < 0.42 ? c1 : q < 0.5 ? c3 : q < 0.92 ? c2 : c3; }
  else if (uPat == 3) {
    vec2 p = ${jacket ? 'arm ? vec2(armL * 0.56, vR.z) : vec2(vR.x, vR.y)' : 'vec2(legP.x, vR.y)'};
    vec2 q = fract(p / 0.092); float a = step(q.x, 0.5), b = step(q.y, 0.5);
    c = mix(c1, c2, (a + b) * 0.46); vec2 t = abs(q - 0.25); c = mix(c, c3, max(step(t.x, 0.022), step(t.y, 0.022)) * 0.75);
    c *= 0.93 + 0.07 * step(0.5, fract((p.x + p.y) * 420.0)); }
  else if (uPat == 4) { float n = n3(vR * vec3(13.0, 17.0, 13.0)) * 0.65 + n3(vR * 31.0 + 4.0) * 0.35, k = n3(vR * vec3(15.0, 11.0, 15.0) + 21.0) * 0.7 + n3(vR * 34.0) * 0.3;
    c = n > 0.56 ? c2 : k > 0.57 ? c3 : c1; }
  else if (uPat == 5) { vec2 p = vec2(vR.x, vR.y - 0.2); float r = length(p) + abs(vR.z) * 0.3, a = atan(p.y, p.x) + r * 11.0; float q = 0.5 + 0.5 * sin(a * 3.0 + n3(vR * 22.0) * 3.2);
    c = mix(c1, c2, smoothstep(0.25, 0.75, q)); c = mix(c, c3, smoothstep(0.55, 0.95, 0.5 + 0.5 * sin(a * 3.0 + 2.2 + n3(vR * 15.0 + 9.0) * 3.0)) * 0.85); }
  else if (uPat == 6) { c = vR.x < 0.0 ? c1 : c2; if (s > 2.5) c = c3; }
  else if (uPat == 7) { ${jacket ? 'if (arm) c = c1; float q = arm ? abs(vR.z) : 1.0; if (arm && vR.y > 0.44 - abs(vR.x) * 0.8 && q < 0.022) c = c2; if (s > 2.5) c = c2;' : 'float o = smoothstep(0.02, 0.03, legP.x); float q = abs(legP.y - 0.012); if (s > 0.5 && o > 0.5) c = q < 0.018 ? c2 : q < 0.026 ? c3 : c1;'} }
  else if (uPat == 8) { float z = abs(fract(${jacket ? '(arm ? vR.z * 1.4 + 0.3 : vR.x)' : 'legP.y'} * 6.5) - 0.5) * 0.085; float q = y + z; ${jacket ? 'c = q > 0.285 ? c1 : q > 0.235 ? c3 : q > 0.115 ? c2 : q > 0.085 ? c3 : c1; if (arm) c = armL > 0.55 ? c2 : armL > 0.5 ? c3 : c1; if (s > 2.5) c = c2;' : 'float w = armL + z; c = w > 0.6 ? c2 : w > 0.55 ? c3 : c1;'} }
  else if (uPat == 15) {
    // vasket denim: lyst på lår, knæ og kanter, hvor stoffet slides
    ${
      jacket
        ? 'float v = arm ? smoothstep(0.10, 0.0, abs(armL - 0.52)) * 0.7 : smoothstep(0.25, 0.42, vR.y) * 0.5;'
        : 'float f = smoothstep(0.02, -0.09, legP.y) * smoothstep(0.15, 0.02, abs(legP.x + 0.02)), v = f * smoothstep(0.02, 0.18, armL) * smoothstep(0.86, 0.38, armL) * 0.95 + smoothstep(0.03, 0.1, legP.y) * smoothstep(0.35, 0.5, armL) * smoothstep(0.75, 0.55, armL) * 0.35 + smoothstep(0.93, 1.0, armL) * 0.35;'
    }
    v += (n3(vR * vec3(34.0, 9.0, 34.0)) - 0.5) * 0.55 + (n3(vR * vec3(11.0, 6.0, 11.0) + 5.0) - 0.5) * 0.5; c = mix(c1, c2, clamp(v, 0.0, 1.0)); }
  ${
    jacket
      ? `if (uSnit == 0) {
    if (arm && armL > 0.905) c = c3 * 0.9;
    if (!arm && vR.y < uHem + 0.028) c = mix(c, c3, 0.85);
    if (!arm && vR.z < 0.0) { float t = abs(vR.x); if (t < 0.0035) c = vec3(0.02); }
  } else if (!haette) {
    if (uHals.x > 0.0) { float q = length(vec2(vR.x / uHals.y, (vR.z - uHals.w) / uHals.z)); if (q < 1.265 && vR.y > 0.34) c = c3; }
  }
  c = mix(c, dTryk, dDaek);
  if (uSnit > 0) c = paaSyet(c, c3);
  // de gamle mærker
  if (!arm && s < 2.5 && gl_FrontFacing) {
    if (vR.z > 0.0) { if (uGl.y > 0.5) { vec2 q = vec2(vR.x / 0.23 + 0.5, (vR.y - 0.085) / 0.23); if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { float a = texture2D(uDecal, vec2(q.x * 0.5, q.y)).a; vec3 ink = dot(c, vec3(0.3, 0.6, 0.1)) > 0.32 ? min(c2, c3) * 0.6 : max(c3, vec3(0.72)); c = mix(c, ink, a * 0.95); } } }
    else if (uGl.x > 0.5) { vec2 q = vec2((0.150 - vR.x) / 0.115, (vR.y - 0.305) / 0.0575); if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { float a = texture2D(uDecal, vec2(0.5 + q.x * 0.5, 0.5 + q.y * 0.5)).a; vec3 ink = dot(c, vec3(0.3, 0.6, 0.1)) > 0.32 ? vec3(0.03) : vec3(0.85); c = mix(c, ink, a); } }
  }`
      : `if (uSnit == 0) {
    if (s > 0.5 && armL > 0.957) c = mix(c, c3, 0.9);
    if (vR.y > 0.045) c = mix(c, c3, 0.8);
  } else c = paaSyet(c, c3);
  if (uGl.z > 0.5 && s > 0.5 && s < 1.5 && vR.z < 0.02) { vec2 q = vec2(0.5 - (vR.x + 0.092 + max(0.0, -0.06 - vR.y) * 0.151) / 0.13, 1.0 - (armL - 0.17) / 0.075); if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { float a = texture2D(uDecal, vec2(0.5 + q.x * 0.5, q.y * 0.5)).a; c = mix(c, dot(c, vec3(0.3, 0.6, 0.1)) > 0.3 ? vec3(0.04) : vec3(0.8), a * 0.9); } }`
  }
  return c;
}`;

/** Stof: mønster, snit, sømme, lommer og fine rynker regnes i hvilestillingen, så de sidder fast på tøjet. */
export function stofMateriale(kind) {
  const farve = () => ({ value: new Color() }),
    u = {
      c1: farve(),
      c2: farve(),
      c3: farve(),
      c4: farve(),
      cT: farve(),
      u1: farve(),
      u2: farve(),
      uFor: { value: [new Color(), new Color(), new Color(), new Color()] },
      uPat: { value: 0 },
      uPatU: { value: 0 },
      uPatF: { value: 0 },
      uFab: { value: 0 },
      uSnit: { value: 0 },
      uHem: { value: -0.2 },
      uDecal: { value: decals() },
      uWet: { value: 0 },
      uLimb: { value: 0.545 },
      uGl: { value: new Vector3() },
      uMaal: { value: new Vector4(0.24, 0.17, 0.135, 0.545) },
      uHals: { value: new Vector4(0, HALS.a, HALS.b, HALS.z) },
      uSkul: { value: 0.018 },
      uSlut: { value: 1 },
      uKantH: { value: -0.17 }, // overdelens kant, både på overdelen selv og på bukserne
      uKam: { value: new Vector3(0, 0, 1) },
      uMoen: { value: moenstre() },
      uArk: { value: null },
      uArk2: { value: null },
      uTrykF: { value: null },
      uTrykM: { value: null },
      uBryst: { value: new Vector4() },
      uRyg: { value: new Vector4() },
    };
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: DoubleSide });
  m.userData.u = u;
  const jacket = kind === 'jacket';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 rest; attribute vec2 info; varying vec3 vR; varying vec2 vI; uniform float uSlut, uKantH; uniform vec3 uKam;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = rest; vI = info;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      { // Det inderste lag tegnes altid bag det yderste: trøjen bag T-shirtens ærme, bukserne 14 cm bag overdelen (22 foran ved hoften), kroppens fyld og støvlen bag bukserne (riderview.js).
        // Kigger man op under trøjen i et greb, ligger vrangen af den fjerne side længst inde. Ellers ses dens forkant foran buksebagen.
        // Vrangen på den nære side er en fold over bagdelen. Den bliver, hvor den er, ellers ligger trøjens kant som en ring under bukserne.
        // Bukserne skubbes fra lige over knæet (-0,49) og op: i en dyb stilling hænger trøjens kant længere nede på låret, end den gør, når tøjet sys.
        // Ved hoftefolden går forkanten ned i skødet, mens buksernes side står op til 16 cm nærmere kameraet. Derfor det ekstra dér.
        // Under -0,54 begynder støvlen, og den skal blive inde i buksebenet.
        // I et dybt greb ligger forkanten i skødet, og bagfra ville den ses under bukserne. uKam er retningen til kameraet i bækkenets egne koordinater (z = bagud):
        // står kameraet bag ham eller under ham, ligger forkanten bagest. (0.45: kroppen er oval, så maven vender mere fremad end stedet på den.)
        float kk = ${
          jacket
            ? `info.x > 3.5 && info.x < 5.5 ? smoothstep(uSlut + 0.012, uSlut - 0.05, info.y) * 0.09 : info.x < 0.5 ? 0.2 * max(
              smoothstep(0.05, -0.2, dot(normalize(transformedNormal), -normalize(mvPosition.xyz))) * smoothstep(0.03, -0.05, dot((modelViewMatrix * vec4(position, 0.0)).xyz, -normalize(mvPosition.xyz))),
              max(smoothstep(0.1, 0.35, uKam.z), smoothstep(-0.35, -0.6, uKam.y)) * smoothstep(-0.15, -0.4, dot(normalize(vec3(rest.x * 0.45, 0.0, rest.z)), uKam)) * smoothstep(0.02, -0.05, rest.z) * smoothstep(uKantH + 0.3, uKantH + 0.14, rest.y)) : 0.0`
            : '(smoothstep(-0.54, -0.34, rest.y) * 0.14 + smoothstep(-0.28, -0.18, rest.y) * smoothstep(0.05, -0.01, rest.z) * 0.08) * smoothstep(-0.8, -0.4, uKam.y)' // set nedefra kommer benene ud af trøjen mod kameraet, og så ligger de forrest
        }; vec4 q = projectionMatrix * vec4(mvPosition.xyz * (1.0 + kk / length(mvPosition.xyz)), 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>${HOVED}float trykH;\nuniform float uLimb;${NYE_MOENSTRE}${jacket ? LOKAL_TOP : LOKAL_BEN}${HOEJDE(jacket)}${MOENSTER(jacket)}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        locals();
        vec3 al = pattern();
        float H0 = hgt();
        // stoffets egen struktur
        if (uFab == 3) al *= 0.86 + 0.24 * n3(vR * vec3(60.0, 14.0, 60.0)) + 0.10 * (n3(vR * vec3(9.0, 5.0, 9.0)) - 0.4);
        else if (uFab == 2) al *= 0.90 + 0.2 * n3(vR * 260.0);
        else al *= 0.965 + 0.07 * n3(vR * 24.0);
        al *= 1.0 + clamp(H0, -0.012, 0.004) * 26.0; // sømme og folder samler skygge
        // Vrangen er kun mørk dér, hvor man virkelig ser ind i tøjet: under kanten og i det korte ærme. Alle andre steder er det en fold, og en mørk stribe ligner et hul.
        if (!gl_FrontFacing) al *= ${jacket ? 'mix(0.86, 0.5, zoneS < 0.5 ? smoothstep(uHem + 0.2, uHem + 0.08, vR.y) : uSlut < 0.9 ? smoothstep(uSlut - 0.22, uSlut - 0.1, armL) : 0.0)' : '0.86'};
        ${jacket ? '' : 'al *= mix(1.0, 0.4, smoothstep(uKantH + 0.1, uKantH + 0.22, vR.y)); // inde under trøjen er der mørkt, også når man kigger op gennem et kort ærme'}
        diffuseColor.rgb = al;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = uFab == 2 ? 0.97 : uFab == 3 ? 0.9 : uFab == 1 ? 0.42 : uFab == 4 ? 0.88 : 0.62;',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 P = -vViewPosition, dX = dFdx(P), dY = dFdy(P);
          float hx = dFdx(H0), hy = dFdy(H0);
          vec3 r1 = cross(dY, normal), r2 = cross(normal, dX);
          float det = dot(dX, r1);
          vec3 gr = sign(det) * (hx * r1 + hy * r2);
          float px = length(dX);
          normal = normalize(abs(det) * normal - gr * faceDirection * 1.15 * clamp(1.2 - px * 90.0, 0.0, 1.0));
        }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        { float f = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0); bool uld = uFab == 2 || uFab == 4; reflectedLight.indirectDiffuse += diffuseColor.rgb * f * (uld ? 0.55 : 0.22) + (uld ? 0.02 : 0.012) * f; }`,
      );
  };
  m.customProgramCacheKey = () => 'stof2-' + kind;
  return m;
}

/** Giver tøjet farver, mønster, detaljer og tryk. Det tunge (tegningerne) laves kun om, når noget af det, de viser, har ændret sig. */
export function klaed(m, kind, look, sk) {
  const o = look[kind],
    u = m.userData.u,
    gem = (m.userData.gem ??= {}),
    jacket = kind === 'jacket',
    ny = !!(jacket ? TOPPE : BUKSER)[o.type],
    k = sk.k;
  u.c1.value.set(o.c1);
  u.c2.value.set(o.c2);
  u.c3.value.set(o.c3);
  u.c4.value.set(o.c4 ?? o.c2);
  u.cT.value.set(o.traad ?? '#d9d6cf');
  u.uPat.value = PAT[o.pattern] ?? 0;
  u.uFab.value = FAB[o.fabric] ?? 0;
  u.uSnit.value = ny ? 1 : 0;
  u.uHem.value = -0.11 - (o.length ?? 0.06) / k;
  u.uLimb.value = (jacket ? sk.upper + sk.grip - 0.075 : sk.thigh + sk.shin + 0.055 + (o.length ?? 0)) / k;
  u.uKantH.value = kant(sk, look.jacket).hem / k;
  const fit = o.fit ?? 0.7,
    f = sk.fat,
    M = ny
      ? maal(kind, o, sk)
      : jacket
        ? { W: (0.15 * f + 0.034 + 0.05 * fit) / k, D: (0.1 * f + 0.03 + 0.038 * fit) / k, L: u.uLimb.value }
        : { r: (0.064 * f + 0.022 + 0.052 * fit) / k };
  if (jacket) u.uMaal.value.set(M.W, M.D, o.type === 'langærmet' ? 0 : 1, M.L);
  else u.uMaal.value.set(0.2, 0.15, M.r, 1);
  brugMoenster(o.pattern);
  if (jacket) {
    const T = TOPPE[o.type],
      U = o.under ?? {},
      F = o.foer ?? {};
    u.uSkul.value = T ? (o.type === 'langærmet' ? 0.03 : 0.052) : 0.018;
    u.uSlut.value = T?.slut ?? 1;
    u.uHals.value.x = T?.hals === 'rund' ? 1 : 0;
    u.u1.value.set(U.c1 ?? o.c2);
    u.u2.value.set(U.c2 ?? o.c3);
    u.uPatU.value = PAT[U.pattern] ?? 0;
    u.uPatF.value = PAT[F.pattern] ?? 0;
    [F.c1 ?? o.c2, F.c2 ?? o.c2, F.c3 ?? o.c3, F.c4 ?? o.c3].forEach((c, i) => u.uFor.value[i].set(c));
    brugMoenster(U.pattern, F.pattern);
    // de gamle mærker hører til outfits, som ikke siger noget om tryk
    u.uGl.value.set(+((o.bryst ?? 'lyn') === 'lyn'), +((o.ryg ?? 'lyn') === 'lyn'), 0);
    (m.userData.tryk ??= new Tryk()).saet(o, u);
  } else u.uGl.value.set(0, 0, +((o.ben ?? 'nr') === 'nr'));
  if (!ny) {
    u.uArk.value ??= tom();
    if (jacket) u.uArk2.value ??= tom();
    return;
  }
  const noegle = [o.type, fit, o.length, k, f, sk.upper, sk.grip, sk.thigh, sk.shin].join();
  if (gem.noegle === noegle) return;
  gem.noegle = noegle;
  const C = tegnDetaljer(kind, o, sk, gem.C);
  if (!gem.C) {
    gem.C = C;
    gem.T = Object.fromEntries(Object.entries(C).map(([n, c]) => [n, tekstur(c)]));
  }
  for (const t of Object.values(gem.T)) t.needsUpdate = true;
  u.uArk.value = gem.T.krop ?? gem.T.ben;
  if (jacket) u.uArk2.value = gem.T.arm;
}
let tomT = null;
/** Et tomt ark til tøj uden tegnede detaljer: grafikkortet vil have noget at slå op i. */
const tom = () => (tomT ??= tekstur(Object.assign(document.createElement('canvas'), { width: 4, height: 4 })));

/** Ribstrik på huen: masker regnet i huens egne koordinater, så de er skarpe tæt på og glider sammen på afstand i stedet for at flimre. */
export function strik(m) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vS;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vS;
        float maske(){
          float r = length(vS.xz - vec2(0.0, 0.008)), a = atan(vS.x, vS.z - 0.008), px = max(length(dFdx(vS)), length(dFdy(vS)));
          // op mod toppen tages der masker ind: hver anden ribbe forsvinder, når der ikke er plads
          float n = r > 0.062 ? 62.0 : r > 0.031 ? 31.0 : 15.5, b = 6.28319 * r / n, ribbe = 0.5 + 0.5 * cos(a * n);
          float v = abs(fract(a * n / 6.28319) - 0.5) * 2.0, m = 0.5 + 0.5 * sin((vS.y + v * 0.0035) * 1450.0);
          return (sqrt(ribbe) * 0.0026 * smoothstep(b * 0.55, b * 0.16, px) + m * 0.0005 * smoothstep(0.0022, 0.0008, px)) * smoothstep(0.006, 0.016, r);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nfloat H1 = maske(); diffuseColor.rgb *= 0.72 + H1 * 130.0;',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        { vec3 P = -vViewPosition, dX = dFdx(P), dY = dFdy(P), r1 = cross(dY, normal), r2 = cross(normal, dX); float det = dot(dX, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dFdx(H1) * r1 + dFdy(H1) * r2) * 0.9); }`,
      );
  };
  m.customProgramCacheKey = () => 'strik';
  return m;
}
