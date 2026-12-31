import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  CustomBlending,
  DepthTexture,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapNearestFilter,
  Matrix3,
  Matrix4,
  Mesh,
  NearestFilter,
  NoBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  RGBAFormat,
  RGBFormat,
  RGFormat,
  RawShaderMaterial,
  RedFormat,
  Scene,
  SrcColorFactor,
  UnsignedByteType,
  UnsignedInt101111Type,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  ZeroFactor,
} from 'three';
import { AO, AO_DYB, AO_PAA, AO_RENS } from './ao.js';
import { SKYER_GLSL, SKYER_PAA } from './himmel.js';
import { BEV, BEV_LAES, KROP_GLSL, Krop } from './krop.js';
import { LINSE_GLSL, paaSkaerm, stoerrelse } from './linse.js';
import { OMRIDS, udsnit } from './menneske-omrids.js';
import { HANS_SLOER, Sloer } from './menneske-sloer.js';
import { GLAS } from './objektiv.js';
import { fastePladser, samlet, tegnPas } from './pas.js';
import { SKYGGE } from './skygge.js';
import { TEKST } from './tekst.js';

/**
 * Filmen: scenen tegnes i HDR på et skjult billede, og så går den gennem spillets egne shaders:
 * glød, solstråler, bevægelsessløring, linse, farvetone og korn. Først til sidst rammer den skærmen.
 */

/** Filmlook. `sh` og `hi` er farven i skygger og lys, resten er styrker. */
export const LOOKS = {
  rent: {
    navn: 'Clean',
    sat: 1.05,
    kon: 1.04,
    sh: [0.985, 1.0, 1.03],
    hi: [1.01, 1.0, 0.985],
    korn: 0.012,
    vig: 0.16,
    ca: 0,
    halo: 0,
  },
  film: {
    navn: 'Film',
    sat: 0.98,
    kon: 1.12,
    sh: [0.93, 0.99, 1.08],
    hi: [1.05, 1.0, 0.92],
    korn: 0.045,
    vig: 0.3,
    ca: 0.0003,
    halo: 0.35,
  },
  kold: {
    navn: 'Ice',
    sat: 0.86,
    kon: 1.1,
    sh: [0.86, 0.98, 1.16],
    hi: [0.98, 1.0, 1.04],
    korn: 0.02,
    vig: 0.26,
    ca: 0.0003,
    halo: 0,
  },
  vhs: {
    navn: 'VHS',
    sat: 1.18,
    kon: 0.94,
    sh: [1.05, 0.98, 1.08],
    hi: [1.02, 1.0, 0.94],
    korn: 0.06,
    vig: 0.22,
    ca: 0.0009,
    halo: 0.2,
    vhs: 1,
  },
  // Et kamera på kroppen: vidvinkel, hårdt lys, lidt farve, og videoen er pakket hårdt sammen
  bodycam: {
    navn: 'Body cam',
    sat: 0.8,
    kon: 1.2,
    sh: [0.95, 1.0, 1.03],
    hi: [1.0, 1.0, 0.965],
    korn: 0.055,
    vig: 0.5,
    ca: 0.0013,
    halo: 0.12,
    linse: 0.3,
    blok: 1,
    top: 1.03,
    skarp: 0.45,
    maaler: [1.0, 1.1, 3.2],
    eks: -1.12,
  },
  sorthvid: {
    navn: 'Black and white',
    sat: 0,
    kon: 1.28,
    sh: [1, 1, 1],
    hi: [1, 1, 1],
    korn: 0.06,
    vig: 0.34,
    ca: 0,
    halo: 0.25,
  },
  egen: {
    navn: 'Custom shader',
    sat: 1.05,
    kon: 1.04,
    sh: [0.985, 1, 1.03],
    hi: [1.01, 1, 0.985],
    korn: 0.012,
    vig: 0.16,
    ca: 0,
    halo: 0,
  },
};

/**
 * Eksempler til spillerens egen shader. Den kører på hvert punkt på skærmen til sidst i filmen.
 * c = farven (0-1), uv = sted på skærmen (0-1), t = sekunder, fart = km/t, luft = sekunder i luften.
 * billede(uv) = farven et andet sted, dybde(uv) = afstand i meter, rytter(uv) = 1 hvor rytteren er.
 */
export const EGNE = {
  neon: {
    navn: 'Neon in the air',
    kode: `// c = the color, uv = position on the screen (0-1), t = time
// speed = km/h, air = seconds in the air
vec3 look(vec3 c, vec2 uv, float t, float speed, float air) {
  float light = dot(c, vec3(0.3, 0.6, 0.1));
  vec3 neon = 0.5 + 0.5 * cos(6.28 * (light + vec3(0.0, 0.33, 0.67)) + t);
  // the longer in the air, the more neon. The rider keeps the real colors
  float k = smoothstep(0.1, 1.0, air) * (1.0 - 0.8 * rider(uv));
  return mix(c, c * 0.35 + neon * 0.75, k);
}`,
  },
  blyant: {
    navn: 'Pencil',
    kode: `// Draws a line where the depth or the light changes fast
vec3 look(vec3 c, vec2 uv, float t, float speed, float air) {
  vec2 px = 1.6 / vec2(textureSize(tS, 0));
  float d = depth(uv), k = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i < 2 ? 1.0 : -1.0, i % 2 == 0 ? 1.0 : -1.0) * px;
    k += abs(depth(uv + o) - d) / d * 3.0 + length(image(uv + o) - c) * 0.7;
  }
  float light = dot(c, vec3(0.3, 0.6, 0.1));
  float hatch = 0.5 + 0.5 * sin((uv.x * 1.78 + uv.y) * 700.0);
  float paper = 0.97 - 0.30 * smoothstep(0.55, 0.15, light) * hatch;
  return vec3(1.0, 0.98, 0.93) * paper * (1.0 - 0.9 * clamp(k - 0.05, 0.0, 1.0));
}`,
  },
  varme: {
    navn: 'Thermal camera',
    kode: `// The rider is warm, the mountain is cold
vec3 look(vec3 c, vec2 uv, float t, float speed, float air) {
  float light = dot(c, vec3(0.3, 0.6, 0.1));
  float v = mix(light * 0.32, 0.62 + light * 0.38, rider(uv));
  return clamp(vec3(v * 2.6 - 0.45, v * 2.4 - 1.25, sin(v * 6.0) * 0.6 + max(v - 0.8, 0.0) * 4.0), 0.0, 1.0);
}`,
  },
  pixel: {
    navn: 'Pixels',
    kode: `// Big squares and few colors, like an old console
vec3 look(vec3 c, vec2 uv, float t, float speed, float air) {
  vec2 grid = vec2(384.0, 216.0);
  vec2 q = (floor(uv * grid) + 0.5) / grid;
  vec2 r = floor(uv * grid);
  float d = mod(r.x + r.y * 2.0, 4.0) / 4.0 - 0.375;
  return floor(image(q) * 7.0 + 0.5 + d) / 7.0;
}`,
  },
};
export const EGEN = EGNE.neon.kode;

const VS =
    'in vec3 position; out vec2 uv; void main(){ uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  HOVED = 'precision highp float; precision highp sampler2D; in vec2 uv; layout(location = 0) out vec4 ud;\n';

const pas = (fs, uniforms, defines = {}, vs = VS) =>
  new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: vs,
    fragmentShader: HOVED + fs,
    uniforms,
    defines,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
  });

/**
 * Glød, solstråler og lysmåler. Hvert skift af tegnemål koster det samme, uanset hvor lille billedet er, så kæden springer fire gange ned i størrelse ad gangen i stedet for to,
 * og det, der kan regnes sammen, deler pas. Seks pas gør det, femten gjorde før. Vægtene er fundet, så gløden om et lysende punkt har samme form som i den lange kæde.
 */
const NED16 = `vec3 ned(sampler2D T, vec2 p, vec2 px){ // seksten opslag, vægtet som en klokke
  vec3 s = vec3(0.0); for (int i = 0; i < 16; i++) { vec2 o = vec2(i & 1, (i >> 1) & 1) * 2.0 - 1.0, q = vec2((i >> 2) & 1, i >> 3); s += lys(texture(T, p + o * (0.9 + 1.8 * q) * px).rgb) * mix(0.36, 0.14, q.x) * mix(0.36, 0.14, q.y); } return s; }`;
// Kun det, der er lysere end hvid sne, får lov at gløde: sol, glimt, lamper og blanke kanter. Det andet billede er solstrålernes maske: kun himmel uden noget foran tæller
const NED = `uniform sampler2D tS, tD; uniform vec2 uPx, uSun; uniform float uTr, uA; layout(location = 1) out vec4 ud1;
vec3 lys(vec3 c){ float l = max(c.r, max(c.g, c.b)), k = max(l - uTr, 0.0); return min(c * (k / max(l, 1e-4)), vec3(24.0)); }
${NED16}
void main(){
  ud = vec4(ned(tS, uv, uPx), 1.0);
  float d = texture(tD, uv).r; vec2 q = (uv - uSun) * vec2(uA, 1.0); float r = length(q); ud1 = vec4(d >= 0.99999 ? min(texture(tS, uv).rgb, vec3(6.0)) * (0.12 * smoothstep(0.75, 0.0, r) + smoothstep(0.16, 0.0, r)) : vec3(0.0), 1.0);
}`;
const NED2 = `uniform sampler2D tS; uniform vec2 uPx; vec3 lys(vec3 c){ return c; }
${NED16}
void main(){ ud = vec4(ned(tS, uv, uPx), 1.0); }`;
// Det mindste billede og lysmåleren: billedets middellys på en logaritmisk skala. Den følger langsomt med, som et øje eller et kamera. Den regnes i hjørnerne og er den samme i hele billedet
const MAALER_VS = `precision highp float; precision highp sampler2D; in vec3 position; out vec2 uv; flat out float vM; uniform sampler2D tH, tE; uniform float uK, uFase;
void main(){
  uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); float s = 0.0, w = 0.0;
  for (int y = 0; y < 8; y++) for (int x = 0; x < 12; x++) { vec2 p = (vec2(x, y) + fract(vec2(0.754877, 0.56984) * uFase + vec2(y, x) * 0.37)) / vec2(12.0, 8.0); float k = 0.35 + exp(-dot(p - 0.5, p - 0.5) * 6.0); s += k * log2(max(dot(min(textureLod(tH, p, 0.0).rgb, vec3(16.0)), vec3(0.2126, 0.7152, 0.0722)), 1e-3)); w += k; }
  vM = uK >= 1.0 ? s / w : mix(texelFetch(tE, ivec2(0), 0).r, s / w, uK);
}`;
const NED3 = `uniform sampler2D tS; uniform vec2 uPx; flat in float vM; layout(location = 1) out vec4 ud1; vec3 lys(vec3 c){ return c; }
${NED16}
void main(){ ud = vec4(ned(tS, uv, uPx), 1.0); ud1 = vec4(vM, 0.0, 0.0, 1.0); }`;
// Urban film: summen af alt det meget lyse i hver lodret stribe af billedet
const SMEAR = `uniform sampler2D tS; void main(){ vec3 s = vec3(0.0); for (int i = 0; i < 48; i++) s += min(texture(tS, vec2(uv.x, (float(i) + 0.5) / 48.0)).rgb, vec3(4.0)); ud = vec4(s / 48.0, 1.0); }`;
const TELT = `vec3 telt(sampler2D T, vec2 p, vec2 px){ vec3 s = vec3(0.0); for (int i = 0; i < 9; i++) { ivec2 o = ivec2(i % 3, i / 3) - 1; s += texture(T, p + vec2(o) * px).rgb * float((2 - abs(o.x)) * (2 - abs(o.y))); } return s / 16.0; }`;
// De to brede lag lægges sammen i det næstmindste billede
const OP = `uniform sampler2D tS, tL; uniform vec2 uPx, uPxL;
${TELT}
void main(){ ud = vec4(texture(tS, uv).rgb * 0.5405 + telt(tS, uv, uPx * 1.3) * 1.0545 + telt(tL, uv, uPxL * 0.6) * 0.5823 + telt(tL, uv, uPxL * 1.4) * 0.6853, 1.0); }`;
const TRAEK = `vec3 traek(sampler2D T, vec2 p, vec2 s){ vec3 c = vec3(0.0); float w = 1.0, W = 0.0; for (int i = 0; i < 12; i++) { c += texture(T, clamp(p, 0.0, 1.0)).rgb * w; W += w; w *= 0.93; p += s; } return c / W; }`;
// Solstråler: masken trukket ud fra solens sted på skærmen, først langt og så kort
const STRAALE = `uniform sampler2D tS; uniform vec2 uSun; ${TRAEK}
void main(){ ud = vec4(traek(tS, uv, (uSun - uv) * 0.06), 1.0); }`;
// Alt lyset, der lægges oven på billedet, i ét: gløden, strålernes sidste træk og linsens runde genskær
const GLOED = `uniform sampler2D tS, tL, tR; uniform vec2 uPx, uSzL, uSun; uniform vec3 uGl, uStr, uGen; uniform float uAsp;
${TELT}
${TRAEK}
vec3 blod(sampler2D T, vec2 p){ // kubisk opslag i fire, så de store punkter ikke kan ses
  vec2 q = p * uSzL - 0.5, i = floor(q), f = q - i, g = 1.0 - f, a = g * g * g / 6.0, d = f * f * f / 6.0, b = (3.0 * f * f * f - 6.0 * f * f + 4.0) / 6.0, u = a + b, v = 1.0 - u; vec4 o = vec4(i - 0.5 + b / u, i + 1.5 + d / v) / uSzL.xyxy;
  return (texture(T, o.xy).rgb * u.x + texture(T, o.zy).rgb * v.x) * u.y + (texture(T, o.xw).rgb * u.x + texture(T, o.zw).rgb * v.x) * v.y; }
void main(){
  vec3 c = (texture(tS, uv).rgb * 1.0068 + telt(tS, uv, uPx * 1.6) * 0.9463 + blod(tL, uv)) * uGl;
  if (uStr.r + uStr.g + uStr.b > 0.0) c += traek(tR, uv, (uSun - uv) * 0.006) * uStr;
  if (uGen.r + uGen.g + uGen.b > 0.0) { // små genskær på en linje gennem midten, kun når solen er fri
    vec2 s = uSun - 0.5; vec3 g = vec3(0.0);
    for (int i = 0; i < 5; i++) { float k = -0.35 - 0.42 * float(i), z = 0.035 + 0.030 * float((i * 3) % 4), l = length((uv - 0.5 - s * k) * vec2(uAsp, 1.0)); if (l < z * 1.16) g += (smoothstep(z, z * 0.72, l) * 0.55 + smoothstep(z * 0.16, 0.0, abs(l - z)) * 0.7) * (0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + float(i) * 1.7)); }
    c += g * uGen;
  }
  ud = vec4(c, 1.0);
}`;

const STED = `uniform highp sampler2D tD; uniform sampler2D tA; uniform mat4 uInv, uPrev, uBev;
vec3 sted(vec2 p, float z){ vec4 w = uInv * vec4(vec3(p, min(z, 0.999999)) * 2.0 - 1.0, 1.0); return w.xyz / w.w; } // stedet i verden set fra kameraet, i meter
vec3 sted(vec2 p){ return sted(p, texture(tD, p).r); }
vec4 sidst(vec2 p, float z){ return uBev * vec4(vec3(p, min(z, 0.999999)) * 2.0 - 1.0, 1.0); } // hvor på skærmen stedet var i forrige billede, når det står stille i verden (uBev = uPrev * uInv)
float erRytter(vec2 p){ return min(1.0, 2.0 * texture(tA, p).g); }
`;

/** Så mange andre spillere kan tegnes på én gang. */
export const ANDRE = 8;
/**
 * De andre spillere har hver sit nummer i masken (gAux.g, himmel.js), og her slås det op, hvor langt netop han har flyttet sig siden forrige billede.
 * Det bliver først skrevet ind i shaderne, når der kommer nogen (medAndre()). Alene er filmen præcis, som den var, og koster det samme.
 */
const medAndens = (fs, a, b) => {
  if (!fs.includes(a)) throw new Error(`post.js: the shader has changed, and this is gone: ${a}`);
  return `uniform vec3 uAndV[${ANDRE + 1}];
vec3 andens(float g){ int i = int(g * 255.0 + 0.5); return i > 0 && i < ${ANDRE + 1} ? uAndV[i] : vec3(0.0); }
${fs.replace(a, b)}`;
};

/**
 * Udjævning over tid. Scenen tegnes lidt mindre end skærmen og forskydes en brøkdel af et punkt hvert billede. Her findes hvert punkt igen i det forrige billede,
 * og de to lægges sammen. Efter nogle billeder er der flere prøver pr. punkt, end grafikkortet kunne have tegnet på én gang.
 */
const TID =
  STED +
  `uniform sampler2D tS, tH; uniform vec2 uJ, uSz, uOz; uniform float uNul;
${KROP_GLSL}${BEV_LAES}
// Lyset presses sammen, så ét skarpt punkt ikke vejer mere end alle naboerne, og deles i lysstyrke og farve
vec3 tm(vec3 c){ return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 ycc(vec3 c){ float t = 0.25 * (c.r + c.b), h = 0.5 * c.g; return vec3(h + t, 0.5 * (c.r - c.b), h - t); }
vec3 ind(vec3 c){ return ycc(tm(c)); }
vec3 udad(vec3 c){ float t = c.x - c.z; c = vec3(t + c.y, c.x + c.z, t - c.y); return c / max(1.0 - max(c.r, max(c.g, c.b)), 0.004); }
vec4 foer(vec2 q){ // skarp opslagning i det forrige billede (Catmull-Rom i fem opslag)
  vec2 p = q * uOz, c = floor(p - 0.5) + 0.5, f = p - c, g = f * f, h = g * f, w0 = -0.5 * h + g - 0.5 * f, w1 = 1.5 * h - 2.5 * g + 1.0, w2 = -1.5 * h + 2.0 * g + 0.5 * f, w3 = 0.5 * (h - g), w = w1 + w2, m = (c + w2 / w) / uOz, a = (c - 1.0) / uOz, b = (c + 2.0) / uOz;
  vec4 k = texture(tH, m); vec4 s = vec4(k.rgb, 1.0) * (w.x * w.y) + vec4(texture(tH, vec2(m.x, a.y)).rgb, 1.0) * (w.x * w0.y) + vec4(texture(tH, vec2(a.x, m.y)).rgb, 1.0) * (w0.x * w.y) + vec4(texture(tH, vec2(b.x, m.y)).rgb, 1.0) * (w3.x * w.y) + vec4(texture(tH, vec2(m.x, b.y)).rgb, 1.0) * (w.x * w3.y);
  return vec4(max(s.rgb / s.a, 0.0), k.a);
}
#ifdef KANT
${OMRIDS}
#endif
void main(){
  // de ni nærmeste punkter i scenen: vægtet snit (s), udsving (m1, m2, lo, hi) og det nærmeste og fjerneste sted (z og zf). Vægten er en klokke, og den kan ganges sammen af en række og en søjle
  vec2 P = uv * uSz + uJ, i = floor(P), d0 = i + 0.5 - P, m0 = (i + 0.5) / uSz, dp = vec2(0.0); vec3 dx = d0.x + vec3(-1.0, 0.0, 1.0), dy = d0.y + vec3(-1.0, 0.0, 1.0), wx = exp(-2.3 * dx * dx), wy = exp(-2.3 * dy * dy);
  float z = textureLod(tD, m0, 0.0).r, zf = z;
#define NABO(x, y) { float e = textureLodOffset(tD, m0, 0.0, ivec2(x, y)).r; if (e < z) { z = e; dp = vec2(x, y); } zf = max(zf, e); }
  NABO(-1, -1) NABO(0, -1) NABO(1, -1) NABO(-1, 0) NABO(1, 0) NABO(-1, 1) NABO(0, 1) NABO(1, 1)
#ifdef KANT
  if (1.0 - z <= 1.02 * (1.0 - zf) || texelFetch(tA, ivec2(clamp(i + dp, vec2(0.0), uSz - 1.0)), 0).g < 0.5) discard; // kun hvor noget ligger mindst 2 % længere væk end ham, kan det være hans omrids. Resten af udsnittet skal ikke hente farver
#endif
#define PKT(x, y) ind(textureLodOffset(tS, m0, 0.0, ivec2(x, y)).rgb)
#define RAEKKE(j, k) { vec3 a = PKT(-1, j), b = PKT(0, j), c = PKT(1, j); s += (a * wx.x + b * wx.y + c * wx.z) * k; m1 += a + b + c; m2 += a * a + b * b + c * c; lo = min(lo, min(a, min(b, c))); hi = max(hi, max(a, max(b, c))); }
  vec3 s = vec3(0.0), m1 = s, m2 = s, lo = vec3(9.0), hi = -lo; RAEKKE(-1, wy.x) RAEKKE(0, wy.y) RAEKKE(1, wy.z)
  s /= (wx.x + wx.y + wx.z) * (wy.x + wy.y + wy.z); m1 /= 9.0; vec3 sg = sqrt(max(m2 / 9.0 - m1 * m1, 0.0)) * 1.3; lo = max(lo, m1 - sg); hi = min(hi, m1 + sg); dp = clamp(i + dp, vec2(0.0), uSz - 1.0) + 0.5;
  vec2 p0 = (dp - uJ) / uSz, v; vec4 ax = texelFetch(tA, ivec2(dp), 0); float ry = step(0.5, ax.g);
  if (erStof(ax)) v = uv - stofBev(ax) / uSz; // stoffet har selv skrevet, hvor langt det har flyttet sig
  else { vec4 q; if (ry > 0.5) q = uPrev * vec4(foerPaaRytter(sted(p0, z)), 1.0); else q = sidst(p0, z); v = q.w > 0.0 ? uv - p0 + q.xy / q.w * 0.5 + 0.5 : vec2(-1.0); }
  float n = 0.0, conf = wx.y * wy.y; vec3 h = s;
  if (uNul < 0.5 && v.x > 0.0 && v.y > 0.0 && v.x < 1.0 && v.y < 1.0) {
    vec4 f = foer(v); h = ind(f.rgb); n = f.a; vec3 ce = 0.5 * (lo + hi), a = abs((h - ce) / (0.5 * (hi - lo) + 2e-4)); float k = max(a.x, max(a.y, a.z)); if (k > 1.0) { h = ce + (h - ce) / k; n /= 1.0 + 0.6 * (k - 1.0); }
  }
  float a = max(conf / (n + conf), mix(0.05, 0.11, ry));
#ifdef KANT
  if (!kanten(P, ivec2(i), d0, ivec2(uSz) - 1, length((v - uv) * uSz), s, h, a)) discard;
#endif
  ud = vec4(max(udad(mix(h, s, a)), 0.0), min(n + conf, 14.0));
}`;

const FILM =
  STED +
  `uniform sampler2D tS, tB; uniform vec3 uAgx; uniform float uGlimt; flat in vec3 vEks;
uniform vec2 uRes, uSun; uniform vec3 uSh, uHi, uSunC;
uniform float uSkarp, uMB, uSat, uKon, uKorn, uVig, uCA, uT, uFish, uLinse, uBlok, uVhs, uFart, uLuft, uFlare, uAsp;
uniform vec3 uRytS; uniform vec4 uHan;
#ifdef GLAS
uniform sampler2D tGlas;
#endif
#ifdef BY
uniform float uRyk, uSmear, uZoom, uLampN; uniform vec4 uKey, uLamp[8]; uniform vec3 uKeyF, uKeyD, uCam, uLampF; uniform sampler2D tSm;
#define STREG (uKey.w > 0.0 ? vec2(5.5, 0.8) : vec2(3.2, 1.6))
#else
#define STREG vec2(3.2, 1.6)
#endif
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float hs(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// Rytteren med et punkts margen. Punkterne lige uden om ham er blandet af ham og sneen, og blev de sløret som resten af sneen, stod hans omrids takket.
float omRytter(vec2 p){ vec2 d = 0.75 / uRes, e = vec2(d.x, -d.y); return min(1.0, 3.0 * max(max(erRytter(p + d), erRytter(p - d)), max(erRytter(p + e), erRytter(p - e)))); }
${HANS_SLOER}vec3 scene(vec2 p, float j){
  vec3 a = texture(tS, p).rgb; bool naer = false;
#ifdef SLOER
  if (uMB > 0.0) {
    // Hvor var dette punkt i forrige billede? Kameraets fart slører aldrig rytteren, for kameraet følger ham. Han får kun sin egen (menneske-sloer.js).
    vec4 q = sidst(p, texture(tD, p).r); naer = length((p - uRytS.xy) * vec2(uAsp, 1.0)) < uRytS.z && p.x > uHan.x && p.y > uHan.y && p.x < uHan.z && p.y < uHan.w;
    vec2 v = q.w > 0.0 ? (p - (q.xy / q.w * 0.5 + 0.5)) * uMB : vec2(0.0); if (naer) v *= 1.0 - omRytter(p);
    float l = length(v * uRes);
    if (l > 1.5) {
      v *= min(1.0, 0.05 * uRes.x / l);
      vec3 s = a; float W = 1.0; int n = l > 8.0 ? 8 : 4;
      for (int i = 0; i < n; i++) { vec2 z = clamp(p + v * ((float(i) + j) / float(n) - 0.5), vec2(0.0), vec2(1.0)); float k = naer ? 1.0 - min(1.0, 2.5 * erRytter(z)) : 1.0; s += min(texture(tS, z).rgb, vec3(12.0)) * k; W += k; }
      s /= W; return naer ? hansSloer(p, s, j) : s;
    }
  }
#endif
  // lidt skarpere, uden at kanterne lyser. Mellem mørkt og lyst, som en sort handske mod sneen, skærpes der ikke: dér ville den bløde kant blive til en trappe igen
  vec2 x = 1.0 / uRes; vec3 b = texture(tS, p + vec2(x.x, 0.0)).rgb, c = texture(tS, p - vec2(x.x, 0.0)).rgb, d = texture(tS, p + vec2(0.0, x.y)).rgb, e = texture(tS, p - vec2(0.0, x.y)).rgb, lo = min(a, min(min(b, c), min(d, e))), hi = max(a, max(max(b, c), max(d, e)));
  float l0 = dot(lo, vec3(0.3, 0.6, 0.1)), l1 = dot(hi, vec3(0.3, 0.6, 0.1));
  a = clamp(a + (a * 4.0 - b - c - d - e) * uSkarp * (1.0 - smoothstep(0.18, 0.55, (l1 - l0) / (l1 + l0 + 1e-3))), lo, hi);
  return naer ? hansSloer(p, a, j) : a;
}
// Filmkurven (AgX): lyset ruller blødt af i toppen, som på en rigtig film. Sneen beholder sin form i solen i stedet for at blive et hvidt felt.
const mat3 AG1 = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956), AG2 = mat3(0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859),
  AG3 = mat3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405), AG4 = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
vec3 toner(vec3 c){
  c = AG2 * (AG1 * c); c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0); vec3 a = c * c, b = a * a;
  c = 15.5 * b * a - 40.14 * b * c + 31.96 * b - 6.868 * a * c + 0.4298 * a + 0.1191 * c - 0.00232;
  c = pow(max(c, 0.0), vec3(uAgx.x)); float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(l + (c - l) * uAgx.y, 0.0) * uAgx.z; // mere kontrast og farve, end kurven selv giver
  c = min(c, 0.82) + 0.22 * (1.0 - exp(-max(c - 0.82, 0.0) / 0.22)); // og toppen må brænde ud i hvidt som i et kamera
  return clamp(AG4 * pow(max(AG3 * c, 0.0), vec3(2.2)), 0.0, 1.0);
}
vec3 eksp(){ return vEks; }
vec3 billede(vec2 p){ return pow(toner(max(texture(tS, p).rgb * eksp(), 0.0)), vec3(0.4545)); }
float dybde(vec2 p){ return length(sted(p)); }
float rytter(vec2 p){ return erRytter(p); }
vec3 image(vec2 p){ return billede(p); }
float depth(vec2 p){ return dybde(p); }
float rider(vec2 p){ return rytter(p); }
//EGEN
void main(){
  vec2 p = uv, m = uv - 0.5; float r2 = dot(m * vec2(uAsp, 1.0), m * vec2(uAsp, 1.0));
  float rc = 0.25 * (uAsp * uAsp + 1.0);
#ifdef BY
  p = 0.5 + m * uZoom; float hak = 0.0;
#endif
  float bue = max(0.62 * uFish, uLinse); if (bue > 0.0) p = 0.5 + m * (1.0 + bue * r2) / (1.0 + bue * rc);
#ifdef GLAS
  ${GLAS.ind}
#endif
  float j = ign(gl_FragCoord.xy + fract(uT) * 37.0);
  if (uVhs > 0.0) { float ln = floor(p.y * 240.0); p.x += (hs(vec2(ln, floor(uT * 24.0))) - 0.5) * 0.0016 + smoothstep(0.985, 1.0, sin(p.y * 7.0 + uT * 1.7)) * 0.006 * (hs(vec2(ln, uT)) - 0.3); }
#ifdef BY
  if (uRyk > 0.0) { // båndet hopper: striber, der er skubbet til siden, og en støjbjælke
    float ln = floor(p.y * 110.0), f = floor(uT * 60.0); hak = smoothstep(0.35, 1.0, sin(p.y * 4.3 + f * 1.7) * 0.5 + 0.5) * uRyk; p.x += (hs(vec2(ln, f)) - 0.5) * 0.07 * hak + sin(p.y * 2.6 + f) * 0.012 * uRyk; p.y += (hs(vec2(f, 3.0)) - 0.5) * 0.03 * uRyk;
  }
#endif
  vec3 c = scene(p, j);
  vec2 ca = m * (uCA * (1.0 + 5.0 * r2) * 2.0);
  if (uCA > 0.0) { c.r = mix(c.r, texture(tS, p + ca).r, 0.85); c.b = mix(c.b, texture(tS, p - ca).b, 0.85); }
  { vec4 g = texture(tA, p); if (g.g < 0.01) c += g.b * uSunC * uGlimt; } // på tøjet betyder b noget andet
#ifdef BY
  if (uLampN > 0.0) {
    vec3 ray = sted(p); float L = min(length(ray), 260.0); ray = normalize(ray); float s = 0.0;
    for (int i = 0; i < 8; i++) { if (float(i) >= uLampN) break; vec3 o = uLamp[i].xyz - uCam; float b = dot(o, ray), h = sqrt(max(dot(o, o) - b * b, 0.02)); vec3 q = ray * clamp(b, 0.0, L) - o; float ned = smoothstep(0.55, -0.75, q.y / max(length(q), 0.05)); s += (atan((L - b) / h) + atan(b / h)) / h * uLamp[i].w * (0.18 + 0.82 * ned); }
    c += uLampF * s * 0.020;
    if (uKey.w > 0.0) { vec3 o = uKey.xyz - uCam; float b = dot(o, ray), h = sqrt(max(dot(o, o) - b * b, 0.03)); vec3 q = ray * clamp(b, 0.0, L) - o; float mod = max(dot(ray, uKeyD), 0.0); c += uKeyF * (atan((L - b) / h) + atan(b / h)) / h * uKey.w * smoothstep(-0.35, 0.6, -dot(q, uKeyD) / max(length(q), 0.05)) * (0.25 + 1.6 * mod * mod * mod); }
  }
  if (uSmear > 0.0) c += texture(tSm, vec2(p.x, 0.5)).rgb * uSmear; // lamper trækker en lodret stribe gennem billedet på et gammelt videokamera
#endif
  vec3 bl = texture(tB, p).rgb; c += bl; // glød, solstråler og genskær (GLOED)
  if (uFlare > 0.0) { vec2 q = abs((uv - uSun) * vec2(uAsp, 1.0)); if (q.y < 0.03) c += vec3(0.55, 0.75, 1.0) * exp(-q.y * 260.0 - q.x * STREG.x) * STREG.y * uSunC * uFlare * 0.045; } // linsens tynde streg gennem solen
  c = toner(max(c * eksp(), 0.0));
#ifdef GLAS
  ${GLAS.ud}
#endif
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat) * mix(uSh, uHi, smoothstep(0.08, 0.85, l));
  c = mix(c, c * c * (3.0 - 2.0 * c), clamp((uKon - 1.0) * 2.2, -0.4, 1.0));
  c *= 1.0 - uVig * smoothstep(0.12, 0.95, r2);
  if (uFish > 0.0) c *= 1.0 - uFish * smoothstep(0.62, 1.0, r2 / rc) * 0.96;
  c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  if (uVhs > 0.0) { vec3 q = c; q.rb = mix(c.rb, pow(max(c.rb, 0.0), vec2(0.96)), 0.5); c = mix(q, vec3(l), 0.04) * (0.94 + 0.06 * sin(p.y * uRes.y * 1.4)); c += vec3(0.02, 0.0, 0.028); }
  if (uBlok > 0.0) {
    // Pakket video: farven gemmes groft, og hvor der næsten intet sker, bliver billedet til små felter
    vec2 b = 8.0 * uRes.y / 1080.0 / uRes, o = (floor(p / b) + 0.5) * b, d = b * 0.25; vec3 q = 0.25 * (texture(tS, o + d).rgb + texture(tS, o - d).rgb + texture(tS, o + vec2(d.x, -d.y)).rgb + texture(tS, o + vec2(-d.x, d.y)).rgb);
    q = toner(max((q + bl) * eksp(), 0.0)); float ql = dot(q, vec3(0.2126, 0.7152, 0.0722)); q = mix(vec3(ql), q, uSat) * mix(uSh, uHi, smoothstep(0.08, 0.85, ql)); q = mix(q, q * q * (3.0 - 2.0 * q), clamp((uKon - 1.0) * 2.2, -0.4, 1.0)) * (1.0 - uVig * smoothstep(0.12, 0.95, r2)); q = 1.055 * pow(max(q, 1e-5), vec3(1.0 / 2.4)) - 0.055;
    float a = dot(c, vec3(0.299, 0.587, 0.114)), e = dot(q, vec3(0.299, 0.587, 0.114)), f = a - e; vec3 fa = mix(c - a, (q - e) * min(a / max(e, 0.05), 1.0), 0.6 * uBlok); c = max(e + f * mix(1.0, smoothstep(0.0, 0.045, abs(f)), 0.75 * uBlok) + fa, 0.0);
  }
#ifdef BY
  if (hak > 0.0) { float z = hs(vec2(floor(uv.x * 160.0) + floor(uT * 60.0) * 7.0, floor(uv.y * 240.0))); c = mix(c, vec3(z * z * 1.3), 0.55 * hak * step(0.62, hs(vec2(floor(uv.y * 240.0), floor(uT * 60.0))))); }
#endif
#ifdef EGEN
  c = clamp(look(c, uv, uT, uFart, uLuft), 0.0, 1.0);
#endif
  float k = hs(floor(gl_FragCoord.xy * mix(1.0, 760.0 / uRes.y, uBlok)) + floor(fract(uT * 7.13) * 911.0)) - 0.5;
  c += k * (uKorn * (1.0 - 0.6 * l) + 0.004);
  ud = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

/** Kameraets indstilling er den samme i hele billedet, så den regnes i hjørnerne. */
const FILM_VS = `in vec3 position; out vec2 uv; flat out vec3 vEks; uniform highp sampler2D tE; uniform vec3 uEks, uHvid; uniform float uExp;
void main(){ uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); vEks = uHvid * uExp * exp2(clamp(uEks.x - texelFetch(tE, ivec2(0), 0).r, -uEks.y, uEks.z)); }`;

/**
 * Fiskeøjet (linse.js): samler det skarpe billede af midten og det brede af resten til ét billede, bukket som gennem glasset. Alfa er afstanden i meter.
 * Tæt ved kanten af glasset er det brede billede meget finere end skærmen, så der tages fire prøver pr. punkt. I midten er det omvendt, og dér slås der skarpt op.
 */
const FISK = `layout(location = 1) out vec4 ud2;
uniform sampler2D tV, tM, tVA, tMA; uniform highp sampler2D tVD, tMD; uniform vec4 uVM; uniform vec2 uNF, uMOz;
${LINSE_GLSL}
vec3 skarpt(vec2 q){
  vec2 p = q * uMOz, c = floor(p - 0.5) + 0.5, f = p - c, g = f * f, h = g * f, w0 = -0.5 * h + g - 0.5 * f, w1 = 1.5 * h - 2.5 * g + 1.0, w2 = -1.5 * h + 2.0 * g + 0.5 * f, w3 = 0.5 * (h - g), w = w1 + w2, m = (c + w2 / w) / uMOz, a = (c - 1.0) / uMOz, b = (c + 2.0) / uMOz;
  vec4 s = vec4(texture(tM, m).rgb, 1.0) * (w.x * w.y) + vec4(texture(tM, vec2(m.x, a.y)).rgb, 1.0) * (w.x * w0.y) + vec4(texture(tM, vec2(a.x, m.y)).rgb, 1.0) * (w0.x * w.y) + vec4(texture(tM, vec2(b.x, m.y)).rgb, 1.0) * (w3.x * w.y) + vec4(texture(tM, vec2(m.x, b.y)).rgb, 1.0) * (w.x * w3.y);
  return max(s.rgb / s.a, 0.0);
}
void main(){
  vec2 m = liM(uv); float r = length(m), v = liV(r); ud2 = vec4(0.0);
  if (v > uLi.z + 0.03) { ud = vec4(0.0, 0.0, 0.0, 6.0e4); return; }
  vec2 s = m / max(r, 1e-5) * tan(min(v, 1.5)), a = s / uVM.zw, pm = a * 0.5 + 0.5, pv = s / uVM.xy * 0.5 + 0.5, dx = dFdx(pv), dy = dFdy(pv);
  float k = smoothstep(1.0, 0.84, max(abs(a.x), abs(a.y))); vec3 c = vec3(0.0);
  if (k < 1.0) c = 0.25 * (texture(tV, pv + 0.125 * dx + 0.375 * dy).rgb + texture(tV, pv - 0.125 * dx - 0.375 * dy).rgb + texture(tV, pv + 0.375 * dx - 0.125 * dy).rgb + texture(tV, pv - 0.375 * dx + 0.125 * dy).rgb);
  if (k > 0.0) c = mix(c, skarpt(pm), k);
  bool i = k > 0.5; float z = i ? texture(tMD, pm).r : texture(tVD, pv).r; ud2 = i ? texture(tMA, pm) : texture(tVA, pv);
  ud = vec4(c, z >= 0.99999 ? 6.0e4 : min(uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x)) / max(cos(v), 0.05), 5.0e4));
}`;
const byt = (fs, ...L) =>
  L.reduce((s, [a, b]) => {
    if (s.split(a).length !== 2) throw new Error(`post.js: the shader has changed, and this is gone: ${a}`);
    return s.replace(a, () => b);
  }, fs);
/** Filmen gennem fiskeøjet: stedet i verden, sløringen og kanten følger glasset. Alt andet er det samme. Rytterens egen sløring er regnet på et fladt billede og passer ikke her. */
const FISKFILM = byt(
  FILM,
  [
    'vec3 sted(vec2 p){ return sted(p, texture(tD, p).r); }',
    `uniform sampler2D tF; uniform mat3 uKR; uniform mat4 uFoer; uniform vec4 uKant;
${LINSE_GLSL}
vec3 sted(vec2 p){ vec2 m = liM(p); float r = length(m), v = liV(r); return uKR * vec3(m / max(r, 1e-5) * sin(v), -cos(v)) * texture(tF, p).a; }`,
  ],
  ['vec3 hansSloer(vec2 p, vec3 a, float j){\n', 'vec3 hansSloer(vec2 p, vec3 a, float j){ return a;\n'],
  ['vec4 q = sidst(p, texture(tD, p).r); naer', 'naer'],
  [
    'vec2 v = q.w > 0.0 ? (p - (q.xy / q.w * 0.5 + 0.5)) * uMB : vec2(0.0);',
    'vec2 v = (p - paaFisk((uFoer * vec4(sted(p), 1.0)).xyz)) * uMB;',
  ],
  [
    'if (uFish > 0.0) c *= 1.0 - uFish * smoothstep(0.62, 1.0, r2 / rc) * 0.96;',
    // glasset bliver mørkere mod kanten og går i sort, med en svag blå rand, hvor lyset brydes
    '{ float r = length(liM(uv)), d = uKant.y - uKant.x; c *= 1.0 - 0.34 * uKant.z * smoothstep(0.55 * uKant.y, uKant.y, r); c = mix(c, c * vec3(0.55, 0.7, 1.35), 0.7 * uKant.z * smoothstep(uKant.x - 0.6 * d, uKant.y, r)); c *= 1.0 - smoothstep(uKant.x, uKant.y, r); }',
  ],
);
const FISKNED = byt(NED, ['float d = texture(tD, uv).r;', 'float d = texture(tS, uv).a > 5.5e4 ? 1.0 : 0.0;']);

/** Et billede at tegne til. */
const maal = (a, b, o = {}) =>
  new WebGLRenderTarget(Math.max(1, a), Math.max(1, b), {
    type: UnsignedInt101111Type,
    format: RGBFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
    ...o,
  });

export class Post {
  /** side = 1 og 2: et af fiskeøjets to billeder, kun scenen og udjævningen over tid og ikke selve filmen. */
  constructor(renderer, side = 0) {
    this.r = renderer;
    this.side = side;
    this.cam = new Camera();
    this.s = new Scene();
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.q = new Mesh(g);
    this.q.frustumCulled = false;
    this.s.add(this.q);
    this.size = new Vector2(0, 0);
    this.look = 'rent';
    this.styrke = 1;
    this.sloer = 1; // bevægelsessløring: 0 = fra
    this.skala = 0.75; // scenen tegnes i denne størrelse, og udjævningen over tid bygger den fulde op
    this.n = 0;
    this.fish = 0;
    this.maaler = null; // et kamera på kroppen har sin egen, langsomme lysmåler: [så meget ned, så meget op, pr. sekund]
    this.rude = this.sidder = null; // glasset foran det, og det samme, når der sidder noget på det (objektiv.js)
    this.glas = null; // et rigtigt fiskeøje (linse.js), eller null
    this.glasSkala = 1; // hvor fint dets to billeder tegnes. Video kan gå højere op, for den har tid nok
    this.filmlook = null; // et look, der gælder i stedet for spillerens eget, mens en film kører (film.js)
    this.ryk = 0; // så meget hopper båndet lige nu, 0-1
    this.moerk = 0; // så meget er billedet tonet ned i sort
    this.zoom = 1; // under 1 = billedet er skubbet lidt frem (på slagene i musikken)
    this.tekst = null; // teksten oven på billedet (tekst.js)
    this.info = { fart: 0, luft: 0 };
    const U = (o) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }]));
    this.mNed = [
      pas(NED, U({ tS: null, tD: null, uPx: new Vector2(), uSun: new Vector2(), uTr: 0, uA: 1 })),
      pas(NED2, U({ tS: null, uPx: new Vector2() })),
      pas(NED3, U({ tS: null, tH: null, tE: null, uPx: new Vector2(), uK: 1, uFase: 0 }), {}, MAALER_VS),
    ];
    this.mOp = pas(OP, U({ tS: null, tL: null, uPx: new Vector2(), uPxL: new Vector2() }));
    this.krop = new Krop();
    this.mTid = pas(TID, {
      ...U({
        tS: null,
        tD: null,
        tH: null,
        uInv: new Matrix4(),
        uPrev: new Matrix4(),
        uBev: new Matrix4(),
        uJ: new Vector2(),
        uSz: new Vector2(),
        uOz: new Vector2(),
        uNul: 1,
        tA: null,
      }),
      ...this.krop.uniforms,
    });
    this.mKant = pas(TID, this.mTid.uniforms, { KANT: 1 }); // rytterens omrids (menneske-omrids.js)
    this.udsnit = new Vector4();
    // skygge i kroge
    this.ao = 1; // 0 = fra
    const P = { value: new Vector4(1, 1, 0.08, 14000) };
    this.mDyb = pas(AO_DYB, { ...U({ tD: null }), uP: P });
    this.mAo = pas(AO, { ...U({ tD: null, tL: null, uSz: new Vector2(), uFase: 0, uPix: 1, uR: 1.5 }), uP: P });
    this.mAoRens = pas(AO_RENS, U({ tS: null }));
    this.mAoPaa = pas(AO_PAA(SKYER_GLSL), {
      ...U({ tD: null, tO: null, tA: null, uK: 1, uInv: null, uKam: new Vector3() }),
      ...SKYER_PAA,
      uSolR: SKYGGE.uSolR,
      uSolU: SKYGGE.uSolU,
      uP: P,
    });
    Object.assign(this.mAoPaa, {
      blending: CustomBlending,
      blendSrc: ZeroFactor,
      blendDst: SrcColorFactor,
      transparent: true,
    });
    this.mTekst = pas(TEKST, U({ tT: null, uK: 0, uM: 0, uT: 0, uRes: new Vector2() }));
    Object.assign(this.mTekst, {
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      transparent: true,
    });
    this.mSmear = pas(SMEAR, U({ tS: null }));
    this.mStr = pas(STRAALE, U({ tS: null, uSun: new Vector2() }));
    this.mGloed = pas(
      GLOED,
      U({
        tS: null,
        tL: null,
        tR: null,
        uPx: new Vector2(),
        uSzL: new Vector2(),
        uSun: new Vector2(),
        uGl: new Vector3(),
        uStr: new Vector3(),
        uGen: new Vector3(),
        uAsp: 1.78,
      }),
    );
    this.u = U({
      tS: null,
      tD: null,
      tB: null,
      tA: null,
      tE: null,
      uAgx: new Vector3(1.32, 1.22, 1.17),
      uEks: new Vector3(-0.9, 0.5, 0.4),
      uHvid: new Vector3(1, 1, 1),
      uGlimt: 5,
      uInv: new Matrix4(),
      uPrev: new Matrix4(),
      uBev: new Matrix4(),
      uRes: new Vector2(),
      uSun: new Vector2(),
      uSh: new Vector3(1, 1, 1),
      uHi: new Vector3(1, 1, 1),
      uSunC: new Vector3(1, 1, 1),
      uSkarp: 0.22,
      uMB: 0,
      uExp: 1,
      uSat: 1,
      uKon: 1,
      uKorn: 0,
      uVig: 0,
      uCA: 0,
      uT: 0,
      uFish: 0,
      uLinse: 0,
      uBlok: 0,
      uVhs: 0,
      uFart: 0,
      uLuft: 0,
      uFlare: 0,
      uAsp: 1.78,
      uRytS: new Vector3(0.5, 0.5, 0.2),
      uHan: new Vector4(0, 0, 1, 1), // det felt af skærmen, hvor han eller hans slør kan nå hen
      tGlas: null,
      // kun i Urban film (BY i shaderen)
      uRyk: 0,
      uSmear: 0,
      uZoom: 1,
      tSm: null,
      uLamp: Array.from({ length: 8 }, () => new Vector4()),
      uLampN: 0,
      uLampF: new Vector3(1, 0.93, 0.8),
      uKey: new Vector4(),
      uKeyF: new Vector3(1, 1, 1),
      uKeyD: new Vector3(0, 1, 0),
      uCam: new Vector3(),
    });
    this.hans = new Sloer(pas, STED, this.mTid.uniforms, this.u);
    this.koer = (m, til) => this.#koer(m, til);
    this.film = FILM;
    this.mFilm = pas(FILM, this.u, { SLOER: 1 }, FILM_VS);
    this.mGlas = pas(FILM, this.u, { SLOER: 1, GLAS: 1 }, FILM_VS); // sne og dråber på glasset (objektiv.js). Kun i brug, mens der er nogen
    this.andV = Array.from({ length: ANDRE + 1 }, () => new Vector3()); // de andres bevægelse siden forrige billede, sat af andre.js
    this.prev = new Matrix4();
    this.prevPos = new Vector3(1e9, 0, 0);
    this.kamV = new Vector3(); // kameraets fart, til kornene i spray.js
    this.flare = 0;
  }

  /** Spillerens egen shader. Virker den ikke, siger den hvorfor, og billedet bliver ved det gamle. */
  setEgen(kode) {
    const gl = this.r.getContext(),
      fs = '#version 300 es\n#define SLOER 1\n#define EGEN 1\n' + HOVED + this.film.replace('//EGEN', () => kode),
      s = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(s, fs);
    gl.compileShader(s);
    const ok = gl.getShaderParameter(s, gl.COMPILE_STATUS),
      fejl = ok ? '' : (gl.getShaderInfoLog(s) ?? 'unknown error');
    gl.deleteShader(s);
    if (!ok) {
      // linjenumre regnes om, så de passer med det, spilleren har skrevet
      const foer = fs.slice(0, fs.indexOf(kode)).split('\n').length - 1;
      return fejl
        .replace(/\0/g, '')
        .trim()
        .split('\n')
        .slice(0, 3)
        .map((l) => l.replace(/ERROR: \d+:(\d+):/, (_, n) => `Line ${n - foer}:`))
        .join('\n');
    }
    this.mEgen?.dispose();
    this.egen = kode;
    this.mEgen = this.#egen();
    return '';
  }
  #egen() {
    return pas(
      this.film.replace('//EGEN', () => this.egen),
      this.u,
      { SLOER: 1, EGEN: 1 },
      FILM_VS,
    );
  }

  /** Den første af de andre spillere er på vej: filmen skal kende hans bevægelse, og hans skygge skal på (skygge = shaderen i andenskygge.js, med dens værdier). Løftet holder, når det hele er klar, og indtil da kører den gamle. */
  medAndre(skygge, vaerdier) {
    return (this.andre ??= (async () => {
      const q = this.mTid.uniforms,
        paa = (this.mSkygge = pas(skygge, {
          ...vaerdier,
          tD: { value: null },
          tA: { value: null },
          uInv: this.u.uInv,
          uKam: { value: new Vector3() },
        }));
      Object.assign(paa, {
        blending: CustomBlending,
        blendSrc: ZeroFactor,
        blendDst: SrcColorFactor,
        transparent: true,
      });
      q.uAndV = this.u.uAndV = { value: this.andV };
      const tid = pas(
        medAndens(TID, 'else q = sidst(p0, z);', 'else q = uPrev * vec4(sted(p0, z) - andens(ax.g), 1.0);'),
        q,
      );
      this.film = medAndens(
        FILM,
        'vec4 q = sidst(p, texture(tD, p).r);',
        'vec4 q = uPrev * vec4(sted(p) - andens(texelFetch(tA, ivec2(p * vec2(textureSize(tA, 0))), 0).g), 1.0);',
      );
      // én ad gangen, så de ikke skal tages i brug i det samme billede
      const klar = async (m) => {
          this.q.material = m;
          await this.r.compileAsync(this.s, this.cam);
          return m;
        },
        gamle = [this.mTid, this.mFilm, this.mGlas],
        egen = this.mEgen,
        nyEgen = egen && this.#egen();
      this.mTid = await klar(tid);
      this.mFilm = await klar(pas(this.film, this.u, { SLOER: 1 }, FILM_VS));
      this.mGlas = await klar(pas(this.film, this.u, { SLOER: 1, GLAS: 1 }, FILM_VS));
      this.mBy?.dispose(); // laves igen, når filmen skal bruge den
      this.mBy = null;
      if (nyEgen && (await klar(nyEgen)) && this.mEgen === egen) {
        gamle.push(egen);
        this.mEgen = nyEgen;
      }
      await klar(paa);
      for (const m of gamle) m.dispose();
    })());
  }

  #byg(w, h) {
    this.#slipScenen();
    const T = maal,
      a0 = Math.round(w * this.skala),
      b0 = Math.round(h * this.skala),
      d = new DepthTexture(a0, b0, UnsignedIntType);
    d.minFilter = d.magFilter = NearestFilter;
    this.hdr = T(a0, b0, { depthBuffer: true, depthTexture: d, count: 2 });
    Object.assign(this.hdr.textures[1], { type: UnsignedByteType, format: RGBAFormat });
    // samme billede uden dybde og ekstra lag, så skyggen i krogene kan ganges på bagefter
    this.r.initRenderTarget(this.hdr);
    this.lag = T(a0, b0);
    this.lag.texture = this.hdr.textures[0];
    this.r.initRenderTarget(this.lag);
    this.r.info.memory.textures--; // three tæller det delte billede to gange
    this.kroge = [0, 1].map(() =>
      T((a0 + 1) >> 1, (b0 + 1) >> 1, {
        type: HalfFloatType,
        format: RGFormat,
        minFilter: NearestFilter,
        magFilter: NearestFilter,
      }),
    );
    if (!this.side) this.hans.byg(T, a0, b0, w);
    this.dyb = T(a0 >> 1, b0 >> 1, {
      type: HalfFloatType,
      format: RedFormat,
      minFilter: LinearMipmapNearestFilter,
      generateMipmaps: true,
    });
    this.brugt = this.skala;
    if (this.size.x === w && this.size.y === h && this.tid) return; // kun scenens størrelse er ændret
    this.tid?.forEach((t) => t.dispose());
    this.tid = [0, 1].map(() => T(w, h, { type: HalfFloatType, format: RGBAFormat }));
    this.nul = true;
    this.size.set(w, h);
  }
  /** Gløden, solstrålerne og lysmåleren. De regnes på det færdige billede og har skærmens størrelse, også gennem fiskeøjet. */
  #bygFilm(w, h) {
    if (this.lys && this.fw === w && this.fh === h) return;
    this.fw = w;
    this.fh = h;
    for (const t of this.lys ?? []) t.dispose();
    const T = maal;
    this.a = T(w >> 2, h >> 2, { count: 2 }); // det lyse og solstrålernes maske
    this.b = T(w >> 4, h >> 4);
    // det mindste og lysmåleren. To af dem, for måleren blander sit forrige svar ind
    this.c = [0, 1].map(() => {
      const t = T(w >> 6, h >> 6, { count: 2 });
      Object.assign(t.textures[1], {
        type: HalfFloatType,
        format: RedFormat,
        minFilter: NearestFilter,
        magFilter: NearestFilter,
      });
      return t;
    });
    this.op = T(w >> 4, h >> 4);
    this.ray = T(w >> 2, h >> 2);
    this.gloed = T(w >> 2, h >> 2);
    this.lys = [this.a, this.b, ...this.c, this.op, this.ray, this.gloed];
    this.nyMaaler = true;
  }
  #slipScenen() {
    this.hdr?.depthTexture?.dispose();
    this.hans.slip();
    for (const t of [this.lag, this.hdr, this.dyb, ...(this.kroge ?? [])]) t?.dispose();
    this.hdr = this.lag = null;
  }
  free() {
    this.#slipScenen();
    for (const t of [...(this.tid ?? []), ...(this.lys ?? [])]) t.dispose();
    this.smear?.dispose();
    this.tid = this.lys = this.smear = null;
    this.slipGlasset();
  }
  /** Fiskeøjets billeder fylder ca. 150 MB på grafikkortet i 2560 x 1440, så de lægges væk, når replayet lukkes. */
  slipGlasset() {
    this.vid?.free();
    this.midt?.free();
    this.fiskB?.dispose();
    this.fiskB = this.vid = this.midt = null;
  }
  /**
   * Gør alt i scenen klar, også det, der ikke er i billedet endnu. Ellers bliver en shader først oversat, når tingen kommer til syne midt på turen, og så hakker det.
   * Kaldes under indlæsningen, når det første billede er tegnet, og når banen skiftes.
   */
  klar(scene, camera) {
    const r = this.r;
    if (!this.hdr) return;
    r.setRenderTarget(this.hdr); // en shader hører sammen med det, der tegnes til
    const M = r.compile(scene, camera);
    r.setRenderTarget(null);
    fastePladser(r, M); // alle er sat i gang på én gang, så her ventes der kun på den langsomste
  }
  /** Det, Urban film skal bruge, må ikke først oversættes midt i filmen. */
  klarTekst() {
    this.r.setRenderTarget(null);
    for (const m of [this.mTekst, this.#by()]) {
      this.q.material = m;
      this.r.compile(this.s, this.cam);
    }
  }
  /** Filmen med båndets hop, lamperne i den kolde luft og deres striber. Den laves først, når Urban film bruger den, så spillets egen film ikke bærer på det. */
  #by() {
    return (this.mBy ??= pas(this.film, this.u, { SLOER: 1, BY: 1 }, FILM_VS));
  }
  #koer(m, til) {
    tegnPas(this.r, m, til);
  }

  /** Tegner scenen og bygger den op over tid i w x h punkter. Giver det færdige billede uden film. */
  #scenen(scene, camera, w, h, { dt, rytter, krop, stave, former, roeg, natur }) {
    const r = this.r,
      u = this.u;
    if (!this.hdr || this.size.x !== w || this.size.y !== h || this.brugt !== this.skala) this.#byg(w, h);
    camera.updateMatrixWorld();
    // ---- bevægelse siden sidste billede, regnet i forhold til kameraet, så tallene holder langt nede ad bakken
    const vp = _n.multiplyMatrices(camera.projectionMatrix, _m.extractRotation(camera.matrixWorldInverse)),
      hop = this.klip || this.prevPos.distanceTo(camera.position) > 4;
    this.klip = false;
    u.uInv.value.copy(vp).invert();
    u.uPrev.value.copy(this.prev).multiply(_o.makeTranslation(_p.copy(camera.position).sub(this.prevPos)));
    u.uBev.value.multiplyMatrices(u.uPrev.value, u.uInv.value);
    this.prev.copy(vp);
    if (hop) this.kamV.set(0, 0, 0);
    else if (dt > 0) this.kamV.copy(camera.position).sub(this.prevPos).divideScalar(dt);
    this.prevPos.copy(camera.position);
    const q = this.mTid.uniforms;
    if (rytter) {
      // hvor rytteren er på skærmen, og hvor langt han har flyttet sig siden sidst
      const c = rytter,
        dist = c.distanceTo(camera.position);
      _q.copy(c).project(camera);
      u.uRytS.value.set(
        _q.x * 0.5 + 0.5,
        _q.y * 0.5 + 0.5,
        0.06 + 0.8 / Math.max(0.5, dist * Math.tan((camera.fov * Math.PI) / 360)),
      );
      if (dist < 1.3) u.uRytS.value.set(0.5, 0.5, 9); // kameraet sidder på ham selv
      this.krop.nyt(krop, stave ?? null, former, camera.position);
    }
    // ---- scenen, forskudt en brøkdel af et punkt
    const a0 = this.hdr.width,
      b0 = this.hdr.height,
      j = (this.n = (this.n + 1) % 16) + 1,
      E = camera.projectionMatrix.elements,
      e8 = E[8],
      e9 = E[9];
    q.uJ.value.set(halton(j, 2) - 0.5, halton(j, 3) - 0.5);
    BEV.uBevP.value.copy(u.uPrev.value);
    BEV.uBevJ.value.copy(q.uJ.value);
    BEV.uBevSz.value.set(a0, b0);
    E[8] -= (2 * q.uJ.value.x) / a0;
    E[9] -= (2 * q.uJ.value.y) / b0;
    r.setRenderTarget(this.hdr);
    r.render(scene, camera);
    const aux = this.hdr.textures[1],
      S = this.mSkygge?.uniforms,
      B = this.mAoPaa.uniforms,
      // Det allerførste billede tegnes under indlæsningen. Dér køres alle pas, også dem, der ikke skal bruges endnu. Ellers oversættes de midt i det første hop
      foerste = !this.varm,
      medRoeg = roeg && (roeg.alive || foerste);
    this.varm = true;
    // ---- det, der regnes i mindre billeder: skygge i kroge, luften og snerøgen
    if (this.ao > 0) {
      const A = this.mAo.uniforms;
      A.uP.value.set(1 / E[0], 1 / E[5], camera.near, camera.far);
      A.tD.value = B.tD.value = this.hdr.depthTexture;
      A.uSz.value.set(a0, b0);
      A.uPix.value = 0.5 * b0 * E[5];
      A.uFase.value = this.n;
      this.mDyb.uniforms.tD.value = this.hdr.depthTexture;
      this.#koer(this.mDyb, this.dyb);
      A.tL.value = this.dyb.texture;
      this.#koer(this.mAo, this.kroge[0]);
      this.mAoRens.uniforms.tS.value = this.kroge[0].texture;
      this.#koer(this.mAoRens, this.kroge[1]);
      B.tO.value = this.kroge[1].texture;
      B.tA.value = aux;
      B.uK.value = this.ao;
      B.uInv.value = u.uInv.value;
      B.uKam.value.copy(camera.position);
    }
    natur?.forud(r, camera, this.lag, this.hdr.depthTexture, aux, foerste && !this.side, this.side);
    if (medRoeg) roeg.forud(r, camera, this.lag, this.hdr.depthTexture, aux);
    // ---- og så lægges det hele oven på scenen i ét stræk
    const auto = r.autoClear;
    r.autoClear = false;
    if (S && (S.uSkAn.value > 0 || foerste)) {
      // de andre spilleres skygger
      S.tD.value = this.hdr.depthTexture;
      S.tA.value = aux;
      S.uKam.value.copy(camera.position);
      this.#koer(this.mSkygge, this.lag);
    }
    if (this.ao > 0) this.#koer(this.mAoPaa, this.lag);
    natur?.tegn(r); // luften og sneen i vinden (natur/natur.js)
    if (medRoeg) roeg.tegn(r, this.lag); // snerøg (spray.js)
    r.autoClear = auto;
    E[8] = e8;
    E[9] = e9;
    // ---- udjævning over tid
    const [ny, gl0] = (this.tid = [this.tid[1], this.tid[0]]);
    q.tS.value = this.hdr.texture;
    q.tD.value = this.hdr.depthTexture;
    q.tA.value = aux;
    q.tH.value = gl0.texture;
    q.uInv.value.copy(u.uInv.value);
    q.uPrev.value.copy(u.uPrev.value);
    q.uBev.value.copy(u.uBev.value);
    q.uSz.value.set(a0, b0);
    q.uOz.value.set(w, h);
    const frisk = hop || this.nul;
    q.uNul.value = frisk ? 1 : 0;
    this.nul = false;
    this.#koer(this.mTid, ny);
    // rytterens omrids, i sit eget lille udsnit (menneske-omrids.js)
    if (krop) {
      const { x, y, z, w: v } = udsnit(krop, stave, camera, this.udsnit),
        auto = r.autoClear;
      r.autoClear = false;
      ny.scissorTest = true;
      ny.scissor.set(x * w, y * h, (z - x) * w, (v - y) * h);
      this.#koer(this.mKant, ny);
      ny.scissorTest = false;
      r.autoClear = auto;
    }
    roeg?.skarpt(r, camera, ny, this.hdr.depthTexture, aux, q.uJ.value, this.kamV); // korn, krystaller og fnug: de er for små og hurtige til udjævningen
    return { billede: ny.texture, lys: ny.texture, dybde: this.hdr.depthTexture, aux, hop, frisk, foerste };
  }

  /** Et af fiskeøjets to billeder. Luften (natur/luftrum.js) læser, hvor kameraet er og var, i filmens egne tal, så dem deler de. */
  #del(side) {
    const d = new Post(this.r, side);
    Object.assign(d.u, { uInv: this.u.uInv, uPrev: this.u.uPrev });
    return d;
  }
  /** Scenen gennem fiskeøjet (linse.js): to billeder samlet til ét med skærmens størrelse. */
  #fiskeoejet(scene, camera, w, h, o) {
    const r = this.r,
      L = this.glas,
      u = this.u,
      foerste = !this.vid,
      dele = [(this.vid ??= this.#del(1)), (this.midt ??= this.#del(2))],
      maks = r.capabilities.maxTextureSize,
      // midten tegnes næsten så fint, som glasset forstørrer den. Det brede billede får knap så mange punkter, for det meste af det bliver trykket sammen
      f = (L.F * h) / 2,
      px = [
        [L.vid, Math.min(0.62, (0.95 * w) / (2 * L.vid[0] * f))],
        [L.midt, 0.8],
      ];
    if (this.fiskB?.width !== w || this.fiskB?.height !== h) {
      this.fiskB?.dispose();
      this.fiskB = maal(w, h, { type: HalfFloatType, format: RGBAFormat, count: 2 });
      Object.assign(this.fiskB.textures[1], { type: UnsignedByteType });
    }
    if (!this.mFisk) {
      const v = (value) => ({ value });
      this.uFisk = {
        ...{ tV: v(null), tM: v(null), tVA: v(null), tMA: v(null), tVD: v(null), tMD: v(null) },
        ...{ uVM: v(new Vector4()), uNF: v(new Vector2()), uMOz: v(new Vector2()), uLi: v(new Vector4()) },
      };
      this.mFisk = pas(FISK, this.uFisk);
      this.uLinse = {
        ...this.u,
        tF: v(null),
        uKR: v(new Matrix3()),
        uFoer: v(new Matrix4()),
        uKant: v(new Vector4()),
        uLi: this.uFisk.uLi,
      };
      this.mLinse = pas(FISKFILM, this.uLinse, { SLOER: 1, BY: 1 }, FILM_VS);
      this.mLinseNed = pas(FISKNED, this.mNed[0].uniforms);
      this.kamFoer = new Matrix4();
      this.stedFoer = new Vector3(1e9, 0, 0);
    }
    const hop = this.klip || this.stedFoer.distanceTo(camera.position) > 4;
    this.klip = false;
    const [V, M] = dele.map((d, i) => {
      const c = (_kam[i] ??= new PerspectiveCamera()),
        [[X, Y], fin] = px[i],
        s = 2 * f * fin * this.glasSkala,
        loft = Math.min(1, maks / (s * Math.max(X, Y)));
      c.position.copy(camera.position);
      c.quaternion.copy(camera.quaternion);
      c.near = camera.near;
      c.far = camera.far;
      c.layers.mask = camera.layers.mask;
      c.fov = (360 / Math.PI) * Math.atan(Y);
      c.aspect = X / Y;
      c.updateProjectionMatrix();
      d.ao = this.ao;
      d.skala = this.skala;
      if (hop) d.klip = true;
      return d.#scenen(scene, c, Math.round((X * s * loft) / 8) * 8, Math.round((Y * s * loft) / 8) * 8, o);
    });
    // ---- de to billeder samles
    const q = this.uFisk;
    q.tV.value = V.billede;
    q.tM.value = M.billede;
    q.tVA.value = V.aux;
    q.tMA.value = M.aux;
    q.tVD.value = V.dybde;
    q.tMD.value = M.dybde;
    q.uVM.value.set(...L.vid, ...L.midt);
    q.uNF.value.set(camera.near, camera.far);
    q.uMOz.value.set(dele[1].size.x, dele[1].size.y);
    q.uLi.value.set(L.F, L.k, L.graense, L.asp);
    this.#koer(this.mFisk, this.fiskB);
    // ---- det, filmen skal vide om glasset. Hvor var et punkt set fra forrige kamera?
    camera.updateMatrixWorld();
    const U = this.uLinse,
      ind = _m.copy(camera.matrixWorldInverse).setPosition(0, 0, 0);
    U.tF.value = this.fiskB.texture;
    U.uKR.value.setFromMatrix4(camera.matrixWorld);
    U.uFoer.value.copy(this.kamFoer).multiply(_o.makeTranslation(_p.copy(camera.position).sub(this.stedFoer)));
    this.kamFoer.copy(ind);
    this.stedFoer.copy(camera.position);
    U.uKant.value.set(...L.sort, L.rand, 0);
    if (o.rytter) {
      const d = o.rytter.distanceTo(camera.position),
        c = _q.copy(o.rytter).sub(camera.position).applyMatrix4(ind),
        s = paaSkaerm(L, c.x, c.y, c.z);
      u.uRytS.value.set(...(s && d > 0.6 ? [...s, 0.05 + 1.25 * stoerrelse(L, 1.1, d)] : [0.5, 0.5, 9]));
    }
    return {
      billede: this.fiskB.texture,
      lys: V.billede, // lysmåleren skal ikke se den sorte kant
      dybde: V.dybde,
      aux: this.fiskB.textures[1],
      hop,
      frisk: V.frisk,
      foerste,
    };
  }

  /**
   * Tegner scenen gennem filmen. T = lysstemningen, sol = retning mod solen, dt = tid siden sidste billede (0 = stille), rytter = hans midte, krop, stave og former = hans dele (krop.js), roeg = snestænket (spray.js),
   * noegle og lamper = arbejdslampen og gadelygterne i Urban film (by.js).
   */
  render(scene, camera, o) {
    samlet(this.r, () => this.#tegn(scene, camera, o));
  }
  #tegn(scene, camera, o) {
    const { T, dt, t, krop, natur, lamper, noegle } = o,
      sol = noegle
        ? _l
            .set(...noegle.p)
            .sub(camera.position)
            .normalize()
        : o.sol, // Urban film: lampen er solen
      r = this.r,
      gl = r.getContext(),
      w = gl.drawingBufferWidth,
      h = gl.drawingBufferHeight,
      u = this.u,
      glas = this.glas,
      // En krum linse forstørrer midten. Synsvinklen gøres større, så rytteren fylder det samme
      L = this.filmlook ?? LOOKS[this.look] ?? LOOKS.rent,
      k = this.filmlook ? 1 : this.styrke,
      linse = glas ? 0 : Math.max((L.linse ?? 0) * k, this.linse ?? 0),
      fov = camera.fov;
    camera.updateMatrixWorld();
    if (linse > 0) {
      const rc = 0.25 * ((w / h) ** 2 + 1);
      camera.fov = (360 / Math.PI) * Math.atan(Math.tan((fov * Math.PI) / 360) * (1 + linse * rc) ** 0.68);
      camera.updateProjectionMatrix();
    }
    const B = glas ? this.#fiskeoejet(scene, camera, w, h, o) : this.#scenen(scene, camera, w, h, o),
      { hop, foerste, aux } = B;
    this.#bygFilm(w, h);
    const maalK =
      B.frisk || this.nyMaaler ? 1 : 1 - Math.exp(-Math.max(dt, 0.004) * ((this.maaler ?? L.maaler)?.[2] ?? 1.6));
    this.nyMaaler = false;
    // ---- solen på skærmen
    const p = _p.copy(sol).multiplyScalar(5000).add(camera.position).project(camera),
      bag = _q.copy(sol).transformDirection(camera.matrixWorldInverse).z > 0;
    if (glas) {
      const s = paaSkaerm(glas, _q.x, _q.y, _q.z);
      p.set(...(s ? [s[0] * 2 - 1, s[1] * 2 - 1] : [9, 9]), 0);
    }
    const x = p.x * 0.5 + 0.5,
      y = p.y * 0.5 + 0.5,
      ude = Math.max(Math.abs(p.x), Math.abs(p.y)),
      straal = (bag && !glas) || T.night || T.snow ? 0 : Math.max(0, Math.min(1, (1.7 - ude) / 0.8));
    this.flare +=
      (((noegle ? !bag || glas : straal > 0) && ude < 1.05 && this.solFri !== false ? 1 : 0) - this.flare) *
      Math.min(1, (dt || 1) * (noegle ? 22 : 7));
    const flare = (u.uFlare.value = this.flare * (noegle ? 3.2 * Math.min(1.5, noegle.k * 0.3) : (T.flare ?? 1))),
      solC = noegle ? noegle.farve.map((x) => x * Math.min(1.6, noegle.k * 0.4)) : T.sun;
    // ---- glød, solstråler og lysmåler
    const [N1, N2, N3] = this.mNed.map((m) => m.uniforms),
      [C, C0] = (this.c = [this.c[1], this.c[0]]),
      { a: A1, b: B1 } = this,
      G = this.mGloed.uniforms;
    N1.tS.value = B.billede;
    N3.tH.value = B.lys;
    N1.tD.value = B.dybde;
    N1.uPx.value.set(1 / w, 1 / h);
    N1.uTr.value = T.night ? 0.8 : 1.12;
    N1.uSun.value.set(...(straal > 0 ? [x, y] : [-9, -9]));
    N1.uA.value = w / h;
    this.#koer(glas ? this.mLinseNed : this.mNed[0], A1);
    N2.tS.value = A1.texture;
    N2.uPx.value.set(1 / A1.width, 1 / A1.height);
    this.#koer(this.mNed[1], B1);
    N3.tS.value = B1.texture;
    N3.uPx.value.set(1 / B1.width, 1 / B1.height);
    N3.tE.value = C0.textures[1];
    N3.uK.value = maalK;
    N3.uFase.value = this.n;
    this.#koer(this.mNed[2], C);
    const O = this.mOp.uniforms;
    O.tS.value = B1.texture;
    O.tL.value = C.texture;
    O.uPx.value.copy(N3.uPx.value);
    O.uPxL.value.set(1 / C.width, 1 / C.height);
    this.#koer(this.mOp, this.op);
    // strålernes pas køres også i det første billede, uden at de kan ses. Ellers bliver det oversat, første gang solen kommer frem
    if (straal > 0 || foerste) {
      this.mStr.uniforms.tS.value = A1.textures[1];
      this.mStr.uniforms.uSun.value.set(x, y);
      this.#koer(this.mStr, this.ray);
    }
    if ((u.uSmear.value = L.smear ?? 0)) {
      this.smear ??= maal(320, 1);
      this.mSmear.uniforms.tS.value = B1.texture;
      this.#koer(this.mSmear, this.smear);
      u.tSm.value = this.smear.texture;
    }
    const glow = (T.glow ?? 0.07) * (0.6 + 0.4 * k),
      halo = L.halo * k * 0.1;
    G.tS.value = A1.texture;
    G.tL.value = this.op.texture;
    G.tR.value = this.ray.texture;
    G.uPx.value.copy(N2.uPx.value);
    G.uSzL.value.set(B1.width, B1.height);
    G.uSun.value.set(x, y);
    G.uAsp.value = w / h;
    G.uGl.value.set(glow + halo, glow + halo * 0.36, glow + halo * 0.16);
    G.uStr.value.set(...T.sun).multiplyScalar(straal * (T.straal ?? 0.5));
    G.uGen.value.set(...solC).multiplyScalar(flare > 0.002 ? flare * (noegle ? 0.0016 : 0.045) : 0); // en lampe tæt på giver næsten ingen runde genskær
    this.#koer(this.mGloed, this.gloed);
    u.uMB.value = hop || !(dt > 0) ? 0 : Math.min(1.6, (0.011 * this.sloer) / dt);
    // Uden for det felt, han fylder, er der intet af ham at tage hensyn til. Filmens slør når højst 2,5 % af bredden ud, og hans eget 48 af scenens punkter
    if (krop && !glas) {
      const { x, y, z, w: v } = this.udsnit,
        mx = 0.026 + 50 / this.hdr.width,
        my = (0.026 * w) / h + 50 / this.hdr.height;
      u.uHan.value.set(x - mx, y - my, z + mx, v + my);
    } else u.uHan.value.set(0, 0, 1, 1);
    if (krop && !glas && (u.uMB.value > 0 || foerste))
      this.hans.regn(this.koer, this.krop, camera.position, this.prev, u.uPrev.value, dt || 1, this.sloer, this.udsnit);
    // ---- film
    const mix = (a, b) => a + (b - a) * k;
    u.tS.value = B.billede;
    u.tD.value = B.dybde;
    u.tA.value = aux;
    u.tE.value = C.textures[1];
    u.tB.value = this.gloed.texture;
    u.uRes.value.set(w, h);
    u.uAsp.value = w / h;
    u.uSun.value.set(x, y);
    u.uSunC.value.set(...solC);
    u.uZoom.value = this.zoom;
    u.uRyk.value = this.ryk;
    u.uKey.value.set(...(noegle ? noegle.p : [0, 0, 0]), noegle ? 0.0042 * noegle.k : 0);
    if (noegle) {
      u.uKeyF.value.set(...noegle.farve);
      u.uKeyD.value.copy(noegle.dir);
    }
    u.uCam.value.copy(camera.position);
    u.uLampN.value = lamper ? Math.min(8, lamper.length) : 0;
    if (T.lampe) u.uLampF.value.set(...T.lampe);
    for (let i = 0; i < u.uLampN.value; i++) u.uLamp.value[i].set(...lamper[i]);
    u.uExp.value = T.exp;
    // hvidbalancen: et kamera gør solens lys næsten hvidt, og så bliver skyggerne blå
    const hv = T.hvid ?? 0;
    u.uHvid.value.set(...T.sun.map((x) => x ** -hv));
    u.uSat.value = mix(1, L.sat);
    u.uKon.value = mix(1, L.kon);
    u.uSh.value.set(mix(1, L.sh[0]), mix(1, L.sh[1]), mix(1, L.sh[2]));
    u.uHi.value.set(mix(1, L.hi[0]), mix(1, L.hi[1]), mix(1, L.hi[2]));
    u.uKorn.value = L.korn * k;
    u.uVig.value = L.vig * k;
    u.uCA.value = L.ca * k;
    u.uVhs.value = L.vhs ? k : 0;
    u.uFish.value = glas ? 0 : this.fish;
    u.uLinse.value = linse;
    u.uBlok.value = (L.blok ?? 0) * k;
    u.uSkarp.value = mix(0.22, L.skarp ?? 0.22);
    u.uAgx.value.z = 1.17 * mix(1, L.top ?? 1);
    u.uEks.value.set(
      mix(-0.9, L.eks ?? -0.9) + (T.lys ?? 0),
      mix(0.5, (this.maaler ?? L.maaler)?.[0] ?? 0.5),
      mix(0.4, (this.maaler ?? L.maaler)?.[1] ?? 0.4),
    );
    u.uT.value = t % 1000;
    u.uFart.value = this.info.fart;
    u.uLuft.value = this.info.luft;
    const rude = this.sidder ?? (foerste && !glas ? this.rude : null),
      egen = !this.filmlook && this.look === 'egen' && this.mEgen;
    if (rude) u.tGlas.value = rude.tegn(r, w, h);
    if (foerste && !glas) this.#koer(this.mGlas, null);
    if (glas) this.#koer(egen ? this.#egetGlas() : this.mLinse, null);
    else this.#koer(egen || (this.filmlook ? this.#by() : this.sidder ? this.mGlas : this.mFilm), null);
    if (linse > 0) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    const tk = this.tekst?.k ? this.tekst : null;
    if (tk || this.moerk > 0) {
      const q = this.mTekst.uniforms,
        auto = r.autoClear;
      q.tT.value = tk?.t ?? null;
      q.uK.value = tk?.k ?? 0;
      q.uM.value = this.moerk;
      q.uT.value = t % 100;
      q.uRes.value.set(w, h);
      r.autoClear = false;
      this.#koer(this.mTekst, null);
      r.autoClear = auto;
    }
  }
  /** Spillerens egen shader set gennem fiskeøjet. Den laves først, når den skal bruges. */
  #egetGlas() {
    if (this.egetGlas?.kode !== this.egen) {
      this.egetGlas?.m.dispose();
      const m = pas(
        FISKFILM.replace('//EGEN', () => this.egen),
        this.uLinse,
        { SLOER: 1, EGEN: 1 },
        FILM_VS,
      );
      this.egetGlas = { kode: this.egen, m };
    }
    return this.egetGlas.m;
  }
}
const halton = (i, b) => {
  let f = 1,
    r = 0;
  for (; i > 0; i = Math.floor(i / b)) r += (f /= b) * (i % b);
  return r;
};
const _kam = [], // fiskeøjets to kameraer
  _l = new Vector3(),
  _p = new Vector3(),
  _q = new Vector3(),
  _m = new Matrix4(),
  _n = new Matrix4(),
  _o = new Matrix4();
