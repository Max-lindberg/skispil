import { CanvasTexture, Color, DoubleSide, MeshStandardMaterial, Vector2, Vector3, Vector4 } from 'three';
import { ARM, BEN, KROP, maal, tegnDetaljer, tekstur } from './detaljer.js';
import { FLISE, brugMoenster, moenstre } from './moenster.js';
import { krabbe } from './logo.js';
import { HENT, FLYTTET, finFelter } from './fin.js';
import { BEV } from './krop.js';
import { BUKSER, HALS, TOPPE, kant } from './snit.js';
import { Tryk } from './tryk.js';
import { FLISE_M, KROEL_M, MELERET, RELIEF, brugVaev, relief, vaevninger } from './vaev.js';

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
export const FAB = { skal: 0, puffer: 1, fleece: 2, denim: 3, bomuld: 4 }; // samme rækkefølge som lagene i vaev.js
/** [vævningens dybde, krøl, luv (lyset i de små fibre langs kanten), ruhed] pr. stof. */
const OVERFLADE = {
  skal: [1, 0.55, 0.12, 0.6],
  puffer: [1, 0.35, 0.05, 0.4],
  fleece: [1, 0, 1, 1],
  denim: [1, 0.5, 0.25, 0.86],
  bomuld: [1, 0.1, 0.7, 0.94],
};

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
varying vec3 vR; varying vec2 vI, vFold; uniform vec3 c1, c2, c3, c4, cT, u1, u2; uniform vec3 uFor[4]; uniform int uPat, uFab, uPatU, uPatF, uSnit; uniform float uHem, uKantH; uniform vec2 uSne; uniform vec4 uBrug; uniform sampler2D uDecal;
uniform vec3 uGl, uMid; uniform vec4 uMaal, uHals; uniform float uSkul, uSlut; uniform mediump sampler2DArray uMoen; uniform sampler2D uArk, uArkN, uTrykF, uTrykN; uniform mediump sampler2DArray uVaev; uniform vec4 uBryst, uRyg, uStof;
float h3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y), mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }
float seam(float d, float w){ return smoothstep(w, 0.0, abs(d)); }
float zoneS, armL, legL; vec2 legP;
// Nyt: sted på det flade stof (sM, i meter) og på tegningen af detaljerne (sD), begge med deres ændring pr. billedpunkt. Den regnes ud fra tøjets egen form
// og ikke ved at sammenligne nabopunkter: så er der ingen stribe af forkerte punkter dér, hvor to stykker stof mødes.
vec2 sM, sMx, sMy, sD, sDx, sDy; float pxS, dArm, dPe; bool under, haette; vec3 dDet, dTryk; float dDaek;
// gH = hvor meget overfladen stiger pr. billedpunkt til højre og op, lagt sammen af sømme, tryk og tråde. gHul = hvor dybt der er i en søm, gTraad = trådens lyshed
vec2 gH; float gHul, gTraad, gVaad = 0.0, gKrog = 1.0, dFelt = 0.0; vec3 gMid, gFold; int fab;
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
    // garnet er spundet af lyse og mørke fibre (vaev.js), og nogle steder er der lidt flere af de mørke
    float s = n3(vec3(sM * vec2(70.0, 34.0), 3.0)); c = mix(c1, c2, clamp(textureGrad(uVaev, vec3(sM / ${FLISE_M}, 8.0), sMx / ${FLISE_M}, sMy / ${FLISE_M}).b + (s - 0.5) * 0.14, 0.0, 1.0));
  }
  return c;
}
float vaffelH(int pat){ if (pat != 13) return 0.0; vec2 f = abs(fract(sM / 0.0076) - 0.5) * 2.0; return smoothstep(0.25, 1.0, max(f.x, f.y)) * 0.0010 * smoothstep(0.0024, 0.0008, pxS); }
void laesRelief(sampler2D n, vec2 uv, vec2 dx, vec2 dy, float k){ vec3 e = textureGrad(n, uv, dx, dy).rgb; vec2 s = (e.xy - 0.50196) * ${(2 * RELIEF).toFixed(5)} * vec2(textureSize(n, 0)) * k; gH += vec2(dot(s, dx), dot(s, dy)); gHul = max(gHul, clamp((e.z - 0.52) * 2.0, 0.0, 1.0) * k); }
void laesArk(sampler2D t, sampler2D n){ vec3 d = textureGrad(t, sD, sDx, sDy).rgb; dDet = vec3((d.r * 255.0 - 128.0) / 255.0 * 0.016, d.g, (d.b * 255.0 - 128.0) / 127.0); laesRelief(n, sD, sDx, sDy, 1.0); }
/** Trådene og krøllet. Under et tykt tryk kan man ikke se dem. */
void vaev(){
  vec4 v = textureGrad(uVaev, vec3(sM / ${FLISE_M}, float(fab)), sMx / ${FLISE_M}, sMy / ${FLISE_M}); vec2 s = (v.xy * 255.0 - 128.0) / 127.0 * uStof.x * (1.0 - 0.8 * dDaek);
  if (uStof.y > 0.0 && !under) { vec2 k = (textureGrad(uVaev, vec3(sM / ${KROEL_M}, 5.0), sMx / ${KROEL_M}, sMy / ${KROEL_M}).xy * 255.0 - 128.0) / 127.0; s += k * uStof.y * (0.4 + 0.6 * smoothstep(0.0, 3.0, abs(vFold.y) + 1.5 * abs(vFold.x))); }
  gH += vec2(dot(s, sMx), dot(s, sMy)); gTraad = mix(v.b * 2.0, 1.0, dDaek);
}
/** Kantfarve, tråd og mørke tænder oven på stoffet. */
vec3 paaSyet(vec3 c, vec3 k){ c = mix(c, k, dDet.y); return dDet.z > 0.0 ? mix(c, cT, dDet.z) : c * (1.0 + 0.93 * dDet.z); }
/** Trykket på bryst eller ryg. Frotté er små løkker af garn, som står op fra stoffet. dFelt = trykket og et par centimeter om det: dér er stoffet glat og tørt, og sneen bliver ikke siddende. Krabben på ryggen er det, man ser mest på i hele spillet, så den skal stå skarpt. */
void laesTryk(){
  dDaek = 0.0; dTryk = vec3(0.0); if (!gl_FrontFacing) return;
  bool bag = vR.z > 0.0; vec4 r = bag ? uRyg : uBryst; if (r.z == 0.0) return;
  float s = bag ? 1.0 : -1.0; vec2 q = vec2((vR.x - r.x) * s * r.z, (r.y - vR.y) * r.w) + 0.5; if (q.x <= 0.0 || q.x >= 1.0 || q.y <= 0.0 || q.y >= 1.0) return;
  vec2 k = vec2(0.5 * s * r.z, -r.w), uv = vec2((q.x + (bag ? 1.0 : 0.0)) * 0.5, q.y), dx = dFdx(vR).xy * k, dy = dFdy(vR).xy * k;
  vec4 m = textureGrad(uTrykN, uv, dx, dy); dDaek = m.a; dFelt = smoothstep(0.02, 0.22, textureLod(uTrykN, uv, 5.5).a); if (dDaek < 0.004) return;
  dTryk = textureGrad(uTrykF, uv, dx, dy).rgb; { vec2 s = (m.xy - 0.50196) * ${(2 * RELIEF).toFixed(5)} * vec2(textureSize(uTrykN, 0)); gH += vec2(dot(s, dx), dot(s, dy)); }
  // frotté: løkkerne hentes i fleecens flise
  if (m.b > 0.01) { vec4 l = textureGrad(uVaev, vec3(sM / ${FLISE_M}, 2.0), sMx / ${FLISE_M}, sMy / ${FLISE_M}); dTryk *= mix(1.0, 0.45 + 0.8 * l.a, m.b); vec2 s = (l.xy * 255.0 - 128.0) / 127.0 * 1.6 * m.b; gH += vec2(dot(s, sMx), dot(s, sMy)); }
}
`;

/** Kroppen og ærmerne ligger på samme ark: kroppen øverst og ærmerne under den. Så stort er kroppens stykke. */
const ARK_K = +(KROP.h / (KROP.h + ARM.h)).toFixed(6);
/** Steder og ærmer for overdelen. */
const LOKAL_TOP = `
void locals(){
  legP = vec2(abs(vR.x), vR.z); vec2 pa = vec2(abs(vR.x) - 0.182, vR.y - 0.44); float al = dot(pa, vec2(0.757, -0.652)), pe = dot(pa, vec2(0.652, 0.757));
  dArm = al - (uSkul - pe * 0.12); dPe = pe;
  bool arm = dArm > 0.0 && pe > -0.125; armL = clamp(al / uLimb, 0.0, 1.0);
  zoneS = arm ? (vR.x < 0.0 ? 1.0 : 2.0) : (vR.z > 0.062 && vR.y > 0.405 + (vR.z - 0.062) * 0.2 && abs(vR.x) < 0.14) ? 3.0 : 0.0;
  under = vI.x > 3.5 && vI.x < 5.5; haette = vI.x > 5.5; dDet = vec3(0.0); dDaek = 0.0; gH = vec2(0.0); gHul = 0.0; fab = under ? 4 : uFab;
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
  if (uSnit > 0) { vec2 k = vec2(1.0, ${ARK_K}), o = vec2(0.0); if (arm) { k = vec2(${(ARM.w / KROP.w).toFixed(4)}, ${(1 - ARK_K).toFixed(6)}); o.y = ${ARK_K}; } sD = sD * k + o; sDx *= k; sDy *= k; laesArk(uArk, uArkN); }
  if (!arm) laesTryk();
}`;
const LOKAL_BEN = `
void locals(){
  float ax = 0.092 + max(0.0, -0.06 - vR.y) * 0.151; legP = vec2(abs(vR.x) - ax, vR.z);
  float al = dot(vec2(abs(vR.x) - 0.092, vR.y + 0.06), vec2(0.149, -0.989));
  armL = clamp(al / uLimb, 0.0, 1.0); zoneS = armL > 0.1 ? (vR.x < 0.0 ? 1.0 : 2.0) : 0.0; under = haette = false; dDet = vec3(0.0); dDaek = 0.0; gH = vec2(0.0); gHul = 0.0; fab = uFab;
  vec3 X = dFdx(vR), Y = dFdy(vR); pxS = max(length(X), length(Y)); float sd = vR.x < 0.0 ? 0.0 : 1.0, sg = vR.x < 0.0 ? -1.0 : 1.0, dax = vR.y < -0.06 ? 0.151 : 0.0;
  // vinkel om benets akse: 0 = ydersømmen, en kvart omgang = foran
  float u = legP.x, f = -vR.z, q = 1.0 / (u * u + f * f + 1e-6), ph = atan(f, u), ux = sg * X.x + dax * X.y, uy = sg * Y.x + dax * Y.y;
  float px = (u * -X.z - f * ux) * q, py = (u * -Y.z - f * uy) * q, lx = dot(vec2(sg * X.x, X.y), vec2(0.149, -0.989)), ly = dot(vec2(sg * Y.x, Y.y), vec2(0.149, -0.989));
  sM = vec2(ph * uMaal.z + sd * 0.27, al + sd * 0.21); sMx = vec2(px * uMaal.z, lx); sMy = vec2(py * uMaal.z, ly);
  sD = vec2((ph / 6.28319 + 0.5 + sd) * 0.5, (al - ${BEN.t0.toFixed(3)}) / ${BEN.l.toFixed(3)}); sDx = vec2(px / 12.56637, lx / ${BEN.l.toFixed(3)}); sDy = vec2(py / 12.56637, ly / ${BEN.l.toFixed(3)});
  if (uSnit > 0) laesArk(uArk, uArkN);
}`;

/** Tøj, som det altid har været (uSnit 0): lommer og sømme regnet direkte. */
const HOEJDE = (jacket) => `
float hgt(){
  float h = 0.0;
  if (uSnit > 0) {
h = vaffelH(under ? uPatU : haette ? (vI.x > 6.5 ? uPatF : uPat) : uPat);
    ${
      jacket
        ? `if (uFab == 1 && !under) { float q = fract((zoneS > 0.5 && zoneS < 2.5 ? armL * 0.56 : vR.y) / 0.078); h += (pow(abs(sin(3.14159 * q)), 0.5) - 1.0) * 0.013; }
    if (!under && !haette) { float s = uMaal.z * smoothstep(-0.135, -0.12, dPe); h -= (seam(dArm, 0.0042) * 0.0022 + seam(dArm + 0.0075, 0.0012) * 0.0007) * s; } // ærmesøm, kun ved ærmet
    if (!under && !haette && pxS < 0.012 && abs(dArm) < 0.09) { float a = exp(-abs(dArm) * 70.0) * smoothstep(-0.135, -0.12, dPe) * smoothstep(0.09, 0.03, abs(dArm)); h += a * sin(atan(vR.z, dPe) * 34.0 + 5.0 * n3(vR * 22.0)) * 0.0011; } // tråden er kortere end stoffet, så det rynker langs sømmen
    if (uHals.x > 0.0 && !haette && !under) { float q = length(vec2(vR.x / uHals.y, (vR.z - uHals.w) / uHals.z)); if (q < 1.32 && vR.y > 0.34) h += smoothstep(1.27, 1.24, q) * 0.0018 - seam(q - 1.265, 0.02) * 0.0016 - (q < 1.25 ? (0.5 + 0.5 * cos(atan(vR.x, vR.z) * 96.0)) * 0.0011 : 0.0); }
    if (haette) h -= seam(vR.x, 0.0035) * 0.0026 * step(0.1, vR.z) + (seam(vI.x - 6.2, 0.045) + seam(vI.x - 6.0, 0.03) * 0.0) * 0.0012; // midtersøm og kantens stikning`
        : `if (zoneS > 0.5 && pxS < 0.012) { float o = smoothstep(0.0, 0.05, legP.x), d = legP.y - 0.012, e = armL - 0.955; h += (exp(-abs(d) * 75.0) * o * sin(armL * 190.0 + 5.0 * n3(vR * 20.0)) + exp(-abs(e) * 34.0) * sin(atan(legP.y, legP.x) * 30.0 + 5.0 * n3(vR * 26.0))) * 0.0009; } // tråden er kortere end stoffet, så det rynker langs sidesøm og opslag`
    }
    return h;
  }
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
  return h + vaffelH(uPat);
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

/**
 * Slid og vejr. Stoffet er vådt og mørkt dér, hvor han sidder, knæler og slæber det i sneen, og skiens stålkant har skåret i opslagets inderside.
 * Krogene mellem arme, krop og ben får kun en del af himlens lys. Hvor meget afhænger af, hvor tæt de ligger lige nu: uBrug = [drys fra skiene, fugt, venstre arm eller benene, højre arm].
 */
const BRUG = (jacket) => `
void brug(inout vec3 al){
  float n = n3(vR * 19.0 + 3.0) * 0.6 + n3(vR * 57.0 + 7.0) * 0.4, v = 0.0, k = 0.0;
  ${
    jacket
      ? `if (under || haette) return;
  float ved = vR.x < 0.0 ? uBrug.z : uBrug.w;
  if (zoneS > 0.5 && zoneS < 2.5) { v = smoothstep(0.80, 1.0, armL) * 0.80; k = smoothstep(0.03, -0.06, dPe) * smoothstep(0.90, 0.30, armL) * ved; }
  else { v = smoothstep(uHem + 0.11, uHem, vR.y) * 0.78 * smoothstep(-0.02, 0.06, vR.z); k = smoothstep(0.10, 0.20, abs(vR.x)) * smoothstep(0.43, 0.30, vR.y) * smoothstep(-0.18, 0.12, vR.y) * ved; }`
      : `float bag = smoothstep(-0.01, 0.06, vR.z);
  v = max(max(bag * smoothstep(0.03, -0.05, vR.y) * smoothstep(-0.32, -0.16, vR.y) * 0.84, smoothstep(0.01, -0.06, legP.y) * smoothstep(0.17, 0.05, abs(armL - 0.50)) * 0.80), smoothstep(0.78, 0.98, armL));
  k = smoothstep(0.03, -0.07, legP.x) * smoothstep(0.0, 0.10, armL) * smoothstep(1.02, 0.45, armL) * uBrug.z;
  float ind = smoothstep(0.01, -0.05, legP.x) * smoothstep(0.80, 0.90, armL);
  if (ind > 0.01 && pxS < 0.006) { // flængerne er for smalle til at ses på afstand
    vec2 q = vec2(legP.y, (1.0 - armL) * uLimb); float s = n3(vec3(q.x * 30.0 + q.y * 22.0, q.y * 200.0 - q.x * 60.0, 4.0)), f = n3(vec3(q * 900.0, 2.0)), snit = smoothstep(0.78, 0.82, s) * ind, trevl = (smoothstep(0.70, 0.78, s) - smoothstep(0.78, 0.82, s)) * ind;
    al = mix(al, al * 0.22, snit * 0.9); al = mix(al, al * 0.7 + 0.15, clamp(trevl * f * 1.7 + smoothstep(0.50, 0.80, n) * ind * 0.35, 0.0, 1.0));
  }`
  }
  gVaad = smoothstep(0.50, 0.70, n * 0.5 + v * 0.62) * uBrug.y * (fab < 2 ? 0.6 : 1.0) * (1.0 - dFelt); al *= 1.0 - 0.46 * gVaad; gKrog = 1.0 - 0.55 * k;
}`;

/** Lommer, klapper og lynlåse er lag på lag af stof. Det fine net løftes så meget, at de også kan ses i omridset og kaster skygge. */
const UD = (jacket) => `uniform sampler2D uArk; uniform vec4 uMaal; uniform int uSnit, uFab; uniform float uLimb;
float paaSyetUd(){
  float dun = 0.0; vec3 r = rest;
  // dunen ligger i kanaler på tværs, og de buler ud mellem syningerne. Samme mål som i hgt()
  if (uFab == 1) { ${
    jacket
      ? 'bool arm = info.x > 0.5; if (info.x < 3.5) dun = fract(arm ? clamp(dot(vec2(abs(r.x) - 0.182, r.y - 0.44), vec2(0.757, -0.652)) / uLimb, 0.0, 1.0) * 0.56 / 0.078 : r.y / 0.078 + (uSnit == 0 ? 0.2 : 0.0));'
      : 'if (uSnit == 0 && info.x > 0.5) dun = fract(clamp(dot(vec2(abs(r.x) - 0.092, r.y + 0.06), vec2(0.149, -0.989)) / uLimb, 0.0, 1.0) * 11.0);'
  } dun = pow(abs(sin(3.14159 * dun)), 0.5) * 0.013; }
  if (uSnit == 0) return dun; vec2 q;
  ${
    jacket
      ? `if (info.x > 0.5) return dun; q = vec2(atan(r.x / uMaal.x, (0.004 - r.z) / uMaal.y) / 6.28319 + 0.5, clamp((${KROP.y0.toFixed(3)} - r.y) / ${KROP.l.toFixed(3)}, 0.0, 0.99) * ${ARK_K});`
      : `float s = r.x < 0.0 ? 0.0 : 1.0; q = vec2((atan(-r.z, abs(r.x) - 0.092 - max(0.0, -0.06 - r.y) * 0.151) / 6.28319 + 0.5 + s) * 0.5, (dot(vec2(abs(r.x) - 0.092, r.y + 0.06), vec2(0.149, -0.989)) - ${BEN.t0.toFixed(3)}) / ${BEN.l.toFixed(3)});`
  }
  return dun + max(0.0, textureLod(uArk, q, 2.5).r * 255.0 - 128.0) / 255.0 * 0.016 * 1.6;
}`;

/** Stof: mønster, snit, sømme, lommer og fine rynker regnes i hvilestillingen, så de sidder fast på tøjet. */
export function stofMateriale(kind, fin = false, felter = null) {
  const farve = () => ({ value: new Color() }),
    u = felter ?? {
      ...finFelter(),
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
      uSne: { value: new Vector2() }, // sne på kroppen og nederst på benene, 0-1 (riderview.js)
      uBrug: { value: new Vector4(0.45, 0.65, 0.6, 0.6) }, // drys fra skiene, fugt, og hvor tæt arme og ben ligger (riderview.js)
      uLimb: { value: 0.545 },
      uGl: { value: new Vector3() },
      uMaal: { value: new Vector4(0.24, 0.17, 0.135, 0.545) },
      uHals: { value: new Vector4(0, HALS.a, HALS.b, HALS.z) },
      uSkul: { value: 0.018 },
      uSlut: { value: 1 },
      uMid: { value: new Color() }, // stoffets farve i snit
      uKantH: { value: -0.17 }, // overdelens kant, både på overdelen selv og på bukserne
      uKam: { value: new Vector3(0, 0, 1) },
      uMoen: { value: moenstre() },
      uArk: { value: null },
      uTrykF: { value: null },
      uArkN: { value: null },
      uTrykN: { value: null },
      uVaev: { value: vaevninger() },
      uStof: { value: new Vector4(1, 0, 0, 0.8) },
      uBryst: { value: new Vector4() },
      uRyg: { value: new Vector4() },
    };
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: DoubleSide });
  m.userData.u = u;
  m.userData.fin = fin;
  const jacket = kind === 'jacket';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, BEV);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nattribute vec3 rest; attribute vec2 info; varying vec3 vR; varying vec2 vI, vFold; uniform float uSlut, uKantH; uniform vec3 uKam;${fin ? `${HENT}${FLYTTET} varying highp vec4 vFoer; uniform highp mat4 uBevP;${UD(kind === 'jacket')}` : ''}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        fin
          ? 'hentFin(); vec3 objectNormal = finN; vFold = vec2(finK, finC);'
          : '#include <beginnormal_vertex>\nvFold = vec2(0.0);',
      )
      .replace(
        '#include <begin_vertex>',
        `${fin ? 'vec3 transformed = finX + (aF.y > 0.5 ? vec3(0.0) : finN * paaSyetUd());' : '#include <begin_vertex>'}\nvR = rest; vI = info;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      ${fin ? 'vFoer = uBevP * vec4((modelMatrix * vec4(transformed + flyttet(), 1.0)).xyz - cameraPosition, 1.0); // hvor punktet var på skærmen i forrige billede (krop.js)' : ''}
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
              smoothstep(0.05, -0.2, dot(normalize(transformedNormal), -normalize(mvPosition.xyz))) * smoothstep(0.03, -0.05, dot((modelViewMatrix * vec4(transformed, 0.0)).xyz, -normalize(mvPosition.xyz))),
              max(smoothstep(0.1, 0.35, uKam.z), smoothstep(-0.35, -0.6, uKam.y)) * smoothstep(-0.15, -0.4, dot(normalize(vec3(rest.x * 0.45, 0.0, rest.z)), uKam)) * smoothstep(0.02, -0.05, rest.z) * smoothstep(uKantH + 0.3, uKantH + 0.14, rest.y)) : 0.0`
            : '(smoothstep(-0.54, -0.34, rest.y) * 0.14 + smoothstep(-0.28, -0.18, rest.y) * smoothstep(0.05, -0.01, rest.z) * 0.08) * smoothstep(-0.8, -0.4, uKam.y)' // set nedefra kommer benene ud af trøjen mod kameraet, og så ligger de forrest
        };
        // Stoffet mærker ikke sig selv, så i en dyb fold kan vrangen ligge en smule foran retsiden. Den skubbes 5 cm bagud, og så ses den kun, når der virkelig er åbent.
        kk += 0.05 * smoothstep(0.02, -0.08, dot(normalize(transformedNormal), -normalize(mvPosition.xyz)));
        float d = -mvPosition.z, e = d * (1.0 + kk / length(mvPosition.xyz));
        ${
          jacket
            ? ''
            : `// Kameraet på brystet kommer helt ned til lårene, når han samler benene i luften. Alt nærmere end 8 cm bliver skåret væk, og så så man ned i et hult bukseben. Dybden skubbes ud på den anden side af snittet, så stoffet bliver tegnet
        e = max(e, 1.05 * projectionMatrix[3][2] / (projectionMatrix[2][2] - 1.0) + 0.2 * d);`
        }
        gl_Position.z = (projectionMatrix[3][2] / e - projectionMatrix[2][2]) * gl_Position.w; }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>${fin ? '\n#define BEV_STOF\nvarying highp vec4 vFoer; uniform highp vec2 uBevJ, uBevSz;' : ''}${HOVED}uniform float uLimb;${NYE_MOENSTRE}${jacket ? LOKAL_TOP : LOKAL_BEN}${HOEJDE(jacket)}${MOENSTER(jacket)}${BRUG(jacket)}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        locals();
        vaev();
        vec3 al = pattern();
        float H0 = hgt();
        gH += vec2(dFdx(H0), dFdy(H0)) * clamp(1.2 - pxS * 90.0, 0.0, 1.0);
        // Hvor meget himmel der kan ses nede i en fold. K er, hvor mange millimeter naboerne stikker højere op, på 12 og 25 mm afstand: med sider på 45 grader er de 6 og 12, og så er der godt en tredjedel tilbage.
        float aaben = 1.0 / (1.0 + max(vFold.x, 0.0) * 0.1 + max(vFold.y, 0.0) * 0.055) * (1.0 - 0.5 * gHul);
        // Lyset kastes frem og tilbage mellem foldens sider og tager stoffets farve hver gang. Derfor er folderne i lyst stof næsten lige så lyse som resten, og i mørkt stof er de mørke.
        gMid = under ? u1 : haette && vI.x > 6.5 ? uFor[0] : uMid; gFold = aaben / (1.0 - 0.85 * gMid * (1.0 - aaben));
        float ryg = smoothstep(0.5, 5.0, -vFold.y - vFold.x);
        // Trådenes farve. Denim slides lyst på folderne, og på alt andet fanger de lidt mere lys end dalene
        al *= gTraad * (0.965 + 0.07 * n3(vR * 24.0));
        if (fab == 3) al = mix(al, c2 * gTraad, ryg * 0.35) * (0.93 + 0.14 * n3(vR * vec3(60.0, 14.0, 60.0)));
        else al *= 1.0 + 0.05 * ryg;
        al *= (1.0 + clamp(H0 + dDet.x, -0.012, 0.004) * 26.0) * (1.0 - 0.35 * gHul) * (1.0 - 0.25 * (1.0 - aaben)); // støv samler sig i sømme og folder
        brug(al); gFold *= gKrog;
        // Vrangen er kun mørk dér, hvor man virkelig ser ind i tøjet: under kanten og i det korte ærme. Alle andre steder er det en fold, og en mørk stribe ligner et hul.
        if (!gl_FrontFacing) al *= ${jacket ? 'mix(0.86, 0.5, zoneS < 0.5 ? smoothstep(uHem + 0.2, uHem + 0.08, vR.y) : uSlut < 0.9 ? smoothstep(uSlut - 0.22, uSlut - 0.1, armL) : 0.0)' : '0.86'};
        ${jacket ? '' : 'al *= mix(1.0, 0.4, smoothstep(uKantH + 0.1, uKantH + 0.22, vR.y)); // inde under trøjen er der mørkt, også når man kigger op gennem et kort ærme'}
        // Farverne er valgt, som de ser ud på en skærm. Hvidt stof kaster i virkeligheden 60-70 % af lyset tilbage og sne 90 %, så uden det her brændte lyst stof ud i solen
        diffuseColor.rgb = al * (1.0 - 0.27 * smoothstep(0.2, 0.75, dot(gMid, vec3(0.3, 0.6, 0.1))));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = clamp(uStof.w + (1.0 - gTraad) * 0.25 - 0.25 * dDaek - 0.24 * gVaad, 0.2, 1.0);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 P = -vViewPosition, dX = dFdx(P), dY = dFdy(P), r1 = cross(dY, normal), r2 = cross(normal, dX);
          float det = dot(dX, r1);
          normal = normalize(abs(det) * normal - sign(det) * (gH.x * r1 + gH.y * r2) * faceDirection);
          // Sne i klumper: den bliver siddende oven på folderne og bedst i løst garn. Nylon ryster det meste af.
          // Skiene kaster også et fint drys op. Det sætter sig i folder, på det, der vender opad, nederst på benene og på skuldrene. Det ligger i pletter med bart stof imellem: et jævnt lag lignede tåge foran benene
          float glat = (fab < 2 ? 0.7 : 1.0) * (1.0 - dFelt), m = ${jacket ? 'uSne.x' : 'max(uSne.x, uSne.y * smoothstep(0.5, 0.98, armL))'} * glat, d = uBrug.x * glat * (${
            jacket
              ? 'haette ? 0.42 : under ? 0.0 : zoneS > 0.5 ? 0.30 * smoothstep(0.30, 0.0, armL) + 0.55 * smoothstep(0.70, 1.0, armL) : 0.45 * smoothstep(0.36, 0.46, vR.y) + 0.75 * smoothstep(uHem + 0.20, uHem, vR.y) * smoothstep(-0.03, 0.06, vR.z)'
              : 'pow(smoothstep(0.45, 1.06, armL + 0.30 * (n3(vR * vec3(15.0, 9.0, 15.0) + 11.0) - 0.5)), 1.35) * (0.62 + 0.38 * smoothstep(-0.05, 0.06, legP.y)) * 1.12'
          });
          if (m + d > 0.01 && gl_FrontFacing) {
            float op = (vec4(normal, 0.0) * viewMatrix).y, l = n3(vR * 38.0) * 0.5 + n3(vR * 120.0) * 0.3 + (pxS < 0.0025 ? n3(vR * 420.0) : 0.5) * 0.2, sne = smoothstep(0.0, 0.09, m * (0.45 + 0.55 * smoothstep(-0.2, 0.7, op)) - l + 0.12);
            float dal = clamp(max(vFold.x, 0.0) * 0.14 + max(vFold.y, 0.0) * 0.06 + gHul * 0.6, 0.0, 1.0), korn = pxS < 0.0010 ? mix(smoothstep(0.38, 0.80, n3(vR * 1100.0)), 0.52, smoothstep(0.0003, 0.0010, pxS)) : 0.52;
            float drys = clamp((0.16 * d + 0.74 * smoothstep(-0.12, 0.20, d * (0.34 + 0.42 * smoothstep(-0.35, 0.75, op) + dal) - 0.75 * l + 0.05)) * (0.45 + 1.1 * korn), 0.0, 0.92);
            sne = max(sne, drys);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.88, 0.94), sne); roughnessFactor = mix(roughnessFactor, 0.8, sne); gFold = mix(gFold, vec3(1.0), sne * 0.6);
          }
        }`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        '#include <lights_physical_fragment>\nmaterial.specularColor *= 1.0 - 0.7 * dDaek; material.specularF90 *= 1.0 - 0.7 * dDaek; // trykfarven er mat. Himlens genskin i den gjorde den sorte krabbe grå',
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          // Himlens lys når ikke ned i folderne, men det, der når derned, bliver kastet frem og tilbage og tager stoffets farve
          vec3 V = normalize(vViewPosition), glo = diffuseColor.rgb * 0.9 + 0.06; float nv = saturate(dot(normal, V)), f = pow(1.0 - nv, 2.6);
          reflectedLight.indirectDiffuse *= gFold; reflectedLight.indirectSpecular *= gFold;
          reflectedLight.directDiffuse *= mix(vec3(1.0), gFold, 0.35); reflectedLight.directSpecular *= gFold;
          // Luv: de løse fibre står ud fra stoffet og fanger lyset langs kanten
          reflectedLight.indirectDiffuse += irradiance * RECIPROCAL_PI * glo * f * uStof.z * 0.55 * gFold;
          #if NUM_DIR_LIGHTS > 0
          vec3 L = directionalLights[0].direction, Hv = normalize(V + L); float nl = saturate(dot(normal, L)), nh = saturate(dot(normal, Hv));
          reflectedLight.directDiffuse += directionalLights[0].color * gSol * nl * (4.0 * (1.0 - nh * nh) / 6.2831853) / (4.0 * (nl + nv - nl * nv) + 0.02) * glo * uStof.z * 0.8;
          // Modlys: fibrene står et par millimeter ud fra stoffet, så solen når dem, også hvor fladen selv vender væk. Derfor lyser trøjens kant, når han kører mod solen. Skyggen slås op lige uden for stoffet
          { float r = pow(1.0 - nv, 3.2) * uStof.z * smoothstep(-0.85, 0.05, dot(normal, L)) * 1.05 - 0.05; if (r > 0.0) { vec3 ud = (vec4(normal, 0.0) * viewMatrix).xyz; reflectedLight.directDiffuse += directionalLights[0].color * solSkygge(gP + ud * 0.022 + uSolD * 0.03, uSolD) * r * (0.30 + 0.70 * pow(saturate(-dot(V, L)), 2.0)) * (diffuseColor.rgb * 0.75 + 0.05) * 0.62; } }
          // løst garn lukker lyset et stykke ind, så kanten mellem sol og skygge bliver blød
          { float w = dot(normal, L), k = 0.16 * uStof.z; reflectedLight.directDiffuse += directionalLights[0].color * gSol * (saturate((w + k) / (1.0 + k)) - saturate(w)) * diffuseColor.rgb * RECIPROCAL_PI; }
          #endif
        }`,
      );
  };
  m.customProgramCacheKey = () => `stof12-${kind}-${fin}`;
  return m;
}

/** Sømmenes hældninger ud fra tegningen. En anden spillers tøj er tegnet i hans tråd, og skærmen regner relieffet (anden.js). */
export const arkRelief = (r, t, til) => relief(r, t, 0, 0.016, til);
/** Giver tøjet farver, mønster, detaljer og tryk. Det tunge (tegningerne) laves kun om, når noget af det, de viser, har ændret sig. r = null i en tråd uden grafikkort. */
export function klaed(m, kind, look, sk, r) {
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
  const pat = (u.uPat.value = PAT[o.pattern] ?? 0);
  u.uMid.value.copy(u.c1.value);
  if (pat === PAT.meleret) u.uMid.value.lerp(u.c2.value, MELERET);
  else if (pat >= PAT.woodland && pat <= PAT.sten)
    u.uMid.value.add(u.c2.value).add(u.c3.value).add(u.c4.value).multiplyScalar(0.25);
  else if (pat) u.uMid.value.lerp(u.c2.value, 0.5);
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
  u.uStof.value.set(...(OVERFLADE[o.fabric] ?? OVERFLADE.skal));
  brugVaev(o.fabric ?? 'skal', 'kroel');
  if (jacket) brugVaev('bomuld', 'fleece'); // trøjen indenunder og frottéen i trykket
  if ([o.pattern, o.under?.pattern, o.foer?.pattern].includes('meleret')) brugVaev('meleret');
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
    (m.userData.tryk ??= new Tryk()).saet(o, u, r);
  } else u.uGl.value.set(0, 0, +((o.ben ?? 'nr') === 'nr'));
  if (!ny) {
    for (const q of ['uArk', 'uArkN']) u[q].value ??= tom();
    return;
  }
  const noegle = [o.type, o.fabric, fit, o.length, k, f, sk.upper, sk.grip, sk.thigh, sk.shin].join();
  if (gem.noegle === noegle) return;
  gem.noegle = noegle;
  const C = tegnDetaljer(kind, o, sk, gem.C, !m.userData.fin);
  // kroppen og ærmerne lægges på ét ark, for et materiale må højst slå op i 16 billeder
  let ark = C.ben;
  if (jacket) {
    ark = gem.C?.ark ?? Object.assign(document.createElement('canvas'), { width: KROP.w, height: KROP.h + ARM.h });
    const g = ark.getContext('2d');
    g.fillStyle = 'rgb(128,0,128)';
    g.fillRect(0, KROP.h, KROP.w, ARM.h);
    g.drawImage(C.krop, 0, 0);
    g.drawImage(C.arm, 0, KROP.h);
  }
  gem.C = { ...C, ark };
  gem.T ??= tekstur(ark);
  gem.T.needsUpdate = true;
  u.uArk.value = gem.T;
  if (r) gem.N = arkRelief(r, gem.T, gem.N);
  u.uArkN.value = gem.N?.texture ?? null;
}
let tomT = null;
/** Et tomt ark til tøj uden tegnede detaljer: grafikkortet vil have noget at slå op i. */
const tom = () => (tomT ??= tekstur(Object.assign(document.createElement('canvas'), { width: 4, height: 4 })));

/** Ribstrik på huen: hver ribbe er to rækker masker, og de løse fibre fanger lyset i kanten. Regnet i huens egne koordinater, så det er skarpt tæt på og roligt på afstand. */
export function strik(m) {
  brugVaev('bomuld');
  m.userData.sne = { value: 0 };
  m.onBeforeCompile = (s) => {
    s.uniforms.uVaev = { value: vaevninger() };
    s.uniforms.uSne = m.userData.sne;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vS;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vS; uniform mediump sampler2DArray uVaev; uniform float uSne; vec2 gH; float gRib;
        float hS(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
        float nS(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(hS(i), hS(i + vec3(1, 0, 0)), f.x), mix(hS(i + vec3(0, 1, 0)), hS(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hS(i + vec3(0, 0, 1)), hS(i + vec3(1, 0, 1)), f.x), mix(hS(i + vec3(0, 1, 1)), hS(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
        void masker(inout vec3 c){
          vec2 q = vec2(vS.x, vS.z - 0.008), X = dFdx(vS).xz, Y = dFdy(vS).xz; float r = length(q), a = atan(q.x, q.y), px = max(length(dFdx(vS)), length(dFdy(vS)));
          // op mod toppen tages der masker ind: hver anden ribbe forsvinder, når der ikke er plads
          float n = r > 0.062 ? 62.0 : r > 0.031 ? 31.0 : 15.5, b = 6.28319 * r / n, fas = a * n, op = smoothstep(0.006, 0.016, r);
          // vinklens ændring pr. billedpunkt regnes ud fra formen, så der ikke er en stribe, hvor den springer fra pi til -pi
          vec2 da = vec2(q.y * X.x - q.x * X.y, q.y * Y.x - q.x * Y.y) / max(r * r, 1e-5), dr = vec2(dot(q, X), dot(q, Y)) / max(r, 1e-4);
          float dyb = 0.0016 * smoothstep(b * 0.75, b * 0.2, px) * op; gRib = 0.5 + 0.5 * cos(fas);
          gH = -0.5 * dyb * sin(fas) * n * da * (0.6 + 0.8 * gRib);
          // to rækker masker pr. ribbe
          float k = 2.0 * n / 36.0 / 6.28319; vec2 uv = vec2(a * k, (vS.y - r * 0.4) / (${FLISE_M} * 36.0 / 2.0 * 6.28319 / 62.0 * 0.094 / ${FLISE_M} * 0.9)), dx = vec2(da.x * k, dFdx(vS.y) / 0.0686), dy = vec2(da.y * k, dFdy(vS.y) / 0.0686);
          uv.y = vS.y / 0.0686; vec4 v = textureGrad(uVaev, vec3(uv, 4.0), dx, dy); vec2 s = (v.xy * 255.0 - 128.0) / 127.0 * 1.5 * op;
          gH += vec2(dot(s, dx), dot(s, dy)) * 0.0686;
          c *= (0.55 + 0.9 * v.b) * mix(1.0, 0.64 + 0.46 * gRib, smoothstep(b * 1.2, b * 0.3, px) * op);
        }`,
      )
      .replace('#include <color_fragment>', '#include <color_fragment>\nmasker(diffuseColor.rgb);')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        { vec3 P = -vViewPosition, dX = dFdx(P), dY = dFdy(P), r1 = cross(dY, normal), r2 = cross(normal, dX); float det = dot(dX, r1);
          normal = normalize(abs(det) * normal - sign(det) * (gH.x * r1 + gH.y * r2));
          if (uSne > 0.01) { float op = (vec4(normal, 0.0) * viewMatrix).y, sne = smoothstep(0.0, 0.09, uSne * (0.4 + 0.6 * smoothstep(-0.2, 0.7, op)) - nS(vS * 60.0) * 0.6 - nS(vS * 260.0) * 0.4 + 0.12); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.88, 0.94), sne); }
        }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        { vec3 V = normalize(vViewPosition), glo = diffuseColor.rgb + 0.05; float nv = saturate(dot(normal, V)); reflectedLight.indirectDiffuse *= mix(0.62, 1.0, gRib); reflectedLight.indirectDiffuse += irradiance * RECIPROCAL_PI * glo * pow(1.0 - nv, 2.4) * 0.6;
          #if NUM_DIR_LIGHTS > 0
          vec3 L = directionalLights[0].direction; float nl = saturate(dot(normal, L)), nh = saturate(dot(normal, normalize(V + L))); reflectedLight.directDiffuse += directionalLights[0].color * gSol * nl * (4.0 * (1.0 - nh * nh) / 6.2831853) / (4.0 * (nl + nv - nl * nv) + 0.02) * glo * 0.6;
          #endif
        }`,
      );
  };
  m.customProgramCacheKey = () => 'strik3';
  return m;
}
