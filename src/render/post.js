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
  Matrix4,
  Mesh,
  NearestFilter,
  NoBlending,
  NormalBlending,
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
import { BEV, BEV_LAES, KROP_GLSL, Krop } from './krop.js';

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
  HOVED = 'precision highp float; precision highp sampler2D; in vec2 uv; out vec4 ud;\n';

const pas = (fs, uniforms, defines = {}) =>
  new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: VS,
    fragmentShader: HOVED + fs,
    uniforms,
    defines,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
  });

// Kun det, der er lysere end hvid sne, får lov at gløde: sol, glimt, lamper og blanke kanter.
const NED = `uniform sampler2D tS; uniform vec2 uPx; uniform float uTr;
vec3 lys(vec3 c){ if (uTr <= 0.0) return c; float l = max(c.r, max(c.g, c.b)), k = max(l - uTr, 0.0); return min(c * (k / max(l, 1e-4)), vec3(24.0)); }
vec3 h(vec2 o){ return lys(texture(tS, uv + o * uPx).rgb); }
void main(){
  vec3 a = h(vec2(-2, 2)), b = h(vec2(0, 2)), c = h(vec2(2, 2)), d = h(vec2(-2, 0)), e = h(vec2(0)), f = h(vec2(2, 0)), g = h(vec2(-2, -2)), i = h(vec2(0, -2)), j = h(vec2(2, -2)),
    k = h(vec2(-1, 1)), l = h(vec2(1, 1)), m = h(vec2(-1, -1)), n = h(vec2(1, -1));
  ud = vec4(e * 0.125 + (a + c + g + j) * 0.03125 + (b + d + f + i) * 0.0625 + (k + l + m + n) * 0.125, 1.0);
}`;
const OP = `uniform sampler2D tS, tL; uniform vec2 uPx; uniform float uK;
void main(){
  vec3 s = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture(tS, uv + vec2(x, y) * uPx).rgb * float((2 - abs(x)) * (2 - abs(y)));
  ud = vec4(texture(tL, uv).rgb + s / 16.0 * uK, 1.0);
}`;
// Solstråler: kun himmel uden noget foran tæller, trukket ud fra solens sted på skærmen
const MASKE = `uniform sampler2D tS, tD; uniform vec2 uSun; uniform float uA;
void main(){ float d = texture(tD, uv).r; vec2 q = (uv - uSun) * vec2(uA, 1.0); float r = length(q); vec3 c = min(texture(tS, uv).rgb, vec3(6.0)); ud = vec4(d >= 0.99999 ? c * (0.12 * smoothstep(0.75, 0.0, r) + smoothstep(0.16, 0.0, r)) : vec3(0.0), 1.0); }`;
const STRAALE = `uniform sampler2D tS; uniform vec2 uSun; uniform float uL;
void main(){ vec2 s = (uSun - uv) * uL / 12.0, p = uv; vec3 c = vec3(0.0); float w = 1.0, W = 0.0; for (int i = 0; i < 12; i++) { c += texture(tS, clamp(p, 0.0, 1.0)).rgb * w; W += w; w *= 0.93; p += s; } ud = vec4(c / W, 1.0); }`;

const STED = `uniform highp sampler2D tD; uniform sampler2D tA; uniform mat4 uInv, uPrev;
vec3 sted(vec2 p, float z){ vec4 w = uInv * vec4(vec3(p, min(z, 0.999999)) * 2.0 - 1.0, 1.0); return w.xyz / w.w; } // stedet i verden set fra kameraet, i meter
vec3 sted(vec2 p){ return sted(p, texture(tD, p).r); }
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
vec3 tm(vec3 c){ return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 itm(vec3 c){ return c / max(1.0 - max(c.r, max(c.g, c.b)), 0.004); }
vec3 ycc(vec3 c){ return vec3(dot(c, vec3(0.25, 0.5, 0.25)), 0.5 * (c.r - c.b), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 rgb(vec3 c){ float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }
vec4 foer(vec2 q){ // skarp opslagning i det forrige billede (Catmull-Rom i fem opslag)
  vec2 p = q * uOz, c = floor(p - 0.5) + 0.5, f = p - c, g = f * f, h = g * f, w0 = -0.5 * h + g - 0.5 * f, w1 = 1.5 * h - 2.5 * g + 1.0, w2 = -1.5 * h + 2.0 * g + 0.5 * f, w3 = 0.5 * (h - g), w = w1 + w2, m = (c + w2 / w) / uOz, a = (c - 1.0) / uOz, b = (c + 2.0) / uOz;
  vec4 k = texture(tH, m); vec4 s = vec4(k.rgb, 1.0) * (w.x * w.y) + vec4(texture(tH, vec2(m.x, a.y)).rgb, 1.0) * (w.x * w0.y) + vec4(texture(tH, vec2(a.x, m.y)).rgb, 1.0) * (w0.x * w.y) + vec4(texture(tH, vec2(b.x, m.y)).rgb, 1.0) * (w3.x * w.y) + vec4(texture(tH, vec2(m.x, b.y)).rgb, 1.0) * (w.x * w3.y);
  return vec4(max(s.rgb / s.a, 0.0), k.a);
}
void main(){
  vec2 P = uv * uSz + uJ, i = floor(P), d0 = i + 0.5 - P, dp = i + 0.5; ivec2 mx = ivec2(uSz) - 1;
  vec3 s = vec3(0.0), m1 = s, m2 = s, lo = vec3(9.0), hi = -lo; float W = 0.0, z = 1.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = clamp(ivec2(i) + ivec2(x, y), ivec2(0), mx); vec3 c = ycc(tm(texelFetch(tS, q, 0).rgb)); vec2 d = d0 + vec2(x, y); float w = exp(-2.3 * dot(d, d));
    s += c * w; W += w; m1 += c; m2 += c * c; lo = min(lo, c); hi = max(hi, c); float e = texelFetch(tD, q, 0).r; if (e < z) { z = e; dp = vec2(q) + 0.5; }
  }
  s /= W; m1 /= 9.0; vec3 sg = sqrt(max(m2 / 9.0 - m1 * m1, 0.0)) * 1.3; lo = max(lo, m1 - sg); hi = min(hi, m1 + sg);
  vec2 p0 = (dp - uJ) / uSz, v; vec4 ax = texelFetch(tA, ivec2(dp), 0); float ry = step(0.5, ax.g);
  if (erStof(ax)) v = uv - stofBev(ax) / uSz; // stoffet har selv skrevet, hvor langt det har flyttet sig
  else { vec3 w = sted(p0, z); vec4 q = uPrev * vec4(ry > 0.5 ? foerPaaRytter(w) : w, 1.0); v = q.w > 0.0 ? uv - p0 + q.xy / q.w * 0.5 + 0.5 : vec2(-1.0); }
  float n = 0.0, conf = exp(-2.3 * dot(d0, d0)); vec3 h = s;
  if (uNul < 0.5 && v.x > 0.0 && v.y > 0.0 && v.x < 1.0 && v.y < 1.0) {
    vec4 f = foer(v); h = ycc(tm(f.rgb)); n = f.a; vec3 ce = 0.5 * (lo + hi), a = abs((h - ce) / (0.5 * (hi - lo) + 2e-4)); float k = max(a.x, max(a.y, a.z)); if (k > 1.0) { h = ce + (h - ce) / k; n /= 1.0 + 0.6 * (k - 1.0); }
  }
  float a = max(conf / (n + conf), mix(0.05, 0.11, ry)); ud = vec4(max(itm(rgb(mix(h, s, a))), 0.0), min(n + conf, 14.0));
}`;

const FILM =
  STED +
  `uniform sampler2D tS, tB, tR, tE; uniform vec3 uAgx; uniform vec3 uEks, uHvid; uniform float uGlimt;
 uniform vec2 uRes, uSun; uniform vec3 uSh, uHi, uSunC;
uniform float uSkarp, uMB, uExp, uSat, uKon, uKorn, uVig, uCA, uHalo, uGlow, uRay, uT, uFish, uLinse, uBlok, uVhs, uFart, uLuft, uFlare, uAsp;
uniform vec3 uRytS; uniform vec4 uLamp[8]; uniform float uLampN; uniform vec3 uCam;
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float hs(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// Rytteren med et punkts margen. Punkterne lige uden om ham er blandet af ham og sneen, og blev de sløret som resten af sneen, stod hans omrids takket.
float omRytter(vec2 p){ vec2 d = 0.75 / uRes, e = vec2(d.x, -d.y); return min(1.0, 3.0 * max(max(erRytter(p + d), erRytter(p - d)), max(erRytter(p + e), erRytter(p - e)))); }
vec3 scene(vec2 p, float j){
  vec3 a = texture(tS, p).rgb;
#ifdef SLOER
  if (uMB > 0.0) {
    // Hvor var dette punkt i forrige billede? Rytteren selv er altid skarp, for kameraet følger ham.
    vec3 w = sted(p); vec4 q = uPrev * vec4(w, 1.0); bool naer = length((p - uRytS.xy) * vec2(uAsp, 1.0)) < uRytS.z;
    vec2 v = q.w > 0.0 ? (p - (q.xy / q.w * 0.5 + 0.5)) * uMB : vec2(0.0); if (naer) v *= 1.0 - omRytter(p);
    float l = length(v * uRes);
    if (l > 1.5) {
      v *= min(1.0, 0.05 * uRes.x / l);
      vec3 s = a; float W = 1.0; int n = l > 8.0 ? 8 : 4;
      for (int i = 0; i < n; i++) { vec2 z = clamp(p + v * ((float(i) + j) / float(n) - 0.5), vec2(0.0), vec2(1.0)); float k = naer ? 1.0 - min(1.0, 2.5 * erRytter(z)) : 1.0; s += min(texture(tS, z).rgb, vec3(12.0)) * k; W += k; }
      return s / W;
    }
  }
#endif
  // lidt skarpere, uden at kanterne lyser. Mellem mørkt og lyst, som en sort handske mod sneen, skærpes der ikke: dér ville den bløde kant blive til en trappe igen
  vec2 x = 1.0 / uRes; vec3 b = texture(tS, p + vec2(x.x, 0.0)).rgb, c = texture(tS, p - vec2(x.x, 0.0)).rgb, d = texture(tS, p + vec2(0.0, x.y)).rgb, e = texture(tS, p - vec2(0.0, x.y)).rgb, lo = min(a, min(min(b, c), min(d, e))), hi = max(a, max(max(b, c), max(d, e)));
  float l0 = dot(lo, vec3(0.3, 0.6, 0.1)), l1 = dot(hi, vec3(0.3, 0.6, 0.1));
  return clamp(a + (a * 4.0 - b - c - d - e) * uSkarp * (1.0 - smoothstep(0.18, 0.55, (l1 - l0) / (l1 + l0 + 1e-3))), lo, hi);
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
vec3 eksp(){ return uHvid * uExp * exp2(clamp(uEks.x - texelFetch(tE, ivec2(0), 0).r, -uEks.y, uEks.z)); }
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
  float bue = max(0.62 * uFish, uLinse); if (bue > 0.0) p = 0.5 + m * (1.0 + bue * r2) / (1.0 + bue * rc);
  float j = ign(gl_FragCoord.xy + fract(uT) * 37.0);
  if (uVhs > 0.0) { float ln = floor(p.y * 240.0); p.x += (hs(vec2(ln, floor(uT * 24.0))) - 0.5) * 0.0016 + smoothstep(0.985, 1.0, sin(p.y * 7.0 + uT * 1.7)) * 0.006 * (hs(vec2(ln, uT)) - 0.3); }
  vec3 c = scene(p, j);
  vec2 ca = m * (uCA * (1.0 + 5.0 * r2) * 2.0);
  if (uCA > 0.0) { c.r = mix(c.r, texture(tS, p + ca).r, 0.85); c.b = mix(c.b, texture(tS, p - ca).b, 0.85); }
  { vec4 g = texture(tA, p); if (g.g < 0.01) c += g.b * uSunC * uGlimt; } // på tøjet betyder b noget andet
  // projektører i den kolde luft: lyset spreder sig i tågen mellem kameraet og det, man ser
  if (uLampN > 0.0) {
    vec3 ray = sted(p); float L = min(length(ray), 260.0); ray = normalize(ray); float s = 0.0;
    for (int i = 0; i < 8; i++) { if (float(i) >= uLampN) break; vec3 o = uLamp[i].xyz - uCam; float b = dot(o, ray), h = sqrt(max(dot(o, o) - b * b, 0.02)); vec3 q = ray * clamp(b, 0.0, L) - o; float ned = smoothstep(0.55, -0.75, q.y / max(length(q), 0.05)); s += (atan((L - b) / h) + atan(b / h)) / h * uLamp[i].w * (0.18 + 0.82 * ned); }
    c += vec3(1.0, 0.93, 0.80) * s * 0.020;
  }
  vec3 bl = texture(tB, p).rgb;
  c += bl * uGlow + bl * vec3(1.0, 0.36, 0.16) * uHalo * 0.10 + texture(tR, p).rgb * uSunC * uRay;
  if (uFlare > 0.0) { // linsen: små genskær på en linje gennem midten, kun når solen er fri
    vec2 s = uSun - 0.5; float f = 0.0; vec3 g = vec3(0.0);
    for (int i = 0; i < 5; i++) { float k = -0.35 - 0.42 * float(i), z = 0.035 + 0.030 * float((i * 3) % 4); vec2 q = (uv - 0.5 - s * k) * vec2(uAsp, 1.0); f = smoothstep(z, z * 0.72, length(q)) * 0.55 + smoothstep(z * 0.16, 0.0, abs(length(q) - z)) * 0.7; g += f * (0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + float(i) * 1.7)); }
    vec2 q = (uv - uSun) * vec2(uAsp, 1.0); g += vec3(0.55, 0.75, 1.0) * exp(-abs(q.y) * 260.0) * exp(-abs(q.x) * 3.2) * 1.6;
    c += g * uSunC * uFlare * 0.045;
  }
  c = toner(max(c * eksp(), 0.0));
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat) * mix(uSh, uHi, smoothstep(0.08, 0.85, l));
  c = mix(c, c * c * (3.0 - 2.0 * c), clamp((uKon - 1.0) * 2.2, -0.4, 1.0));
  c *= 1.0 - uVig * smoothstep(0.12, 0.95, r2);
  if (uFish > 0.0) c *= 1.0 - uFish * smoothstep(0.62, 1.0, r2 / rc) * 0.96;
  c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  if (uVhs > 0.0) { vec3 q = c; q.rb = mix(c.rb, pow(max(vec2(texture(tB, p + vec2(0.004, 0.0)).r, texture(tB, p - vec2(0.003, 0.0)).b) * 0.0 + c.rb, 0.0), vec2(0.96)), 0.5); c = mix(q, vec3(l), 0.04) * (0.94 + 0.06 * sin(p.y * uRes.y * 1.4)); c += vec3(0.02, 0.0, 0.028); }
  if (uBlok > 0.0) {
    // Pakket video: farven gemmes groft, og hvor der næsten intet sker, bliver billedet til små felter
    vec2 b = 8.0 * uRes.y / 1080.0 / uRes, o = (floor(p / b) + 0.5) * b, d = b * 0.25; vec3 q = 0.25 * (texture(tS, o + d).rgb + texture(tS, o - d).rgb + texture(tS, o + vec2(d.x, -d.y)).rgb + texture(tS, o + vec2(-d.x, d.y)).rgb);
    q = toner(max((q + bl * uGlow) * eksp(), 0.0)); float ql = dot(q, vec3(0.2126, 0.7152, 0.0722)); q = mix(vec3(ql), q, uSat) * mix(uSh, uHi, smoothstep(0.08, 0.85, ql)); q = mix(q, q * q * (3.0 - 2.0 * q), clamp((uKon - 1.0) * 2.2, -0.4, 1.0)) * (1.0 - uVig * smoothstep(0.12, 0.95, r2)); q = 1.055 * pow(max(q, 1e-5), vec3(1.0 / 2.4)) - 0.055;
    float a = dot(c, vec3(0.299, 0.587, 0.114)), e = dot(q, vec3(0.299, 0.587, 0.114)), f = a - e; vec3 fa = mix(c - a, (q - e) * min(a / max(e, 0.05), 1.0), 0.6 * uBlok); c = max(e + f * mix(1.0, smoothstep(0.0, 0.045, abs(f)), 0.75 * uBlok) + fa, 0.0);
  }
#ifdef EGEN
  c = clamp(look(c, uv, uT, uFart, uLuft), 0.0, 1.0);
#endif
  float k = hs(floor(gl_FragCoord.xy * mix(1.0, 760.0 / uRes.y, uBlok)) + floor(fract(uT * 7.13) * 911.0)) - 0.5;
  c += k * (uKorn * (1.0 - 0.6 * l) + 0.004);
  ud = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

// Lysmåleren: billedets middellys på en logaritmisk skala. Den følger langsomt med, som et øje eller et kamera.
const MAALER = `uniform sampler2D tS; uniform float uK, uFase;
void main(){ float s = 0.0, w = 0.0; for (int y = 0; y < 8; y++) for (int x = 0; x < 12; x++) { vec2 p = (vec2(x, y) + fract(vec2(0.754877, 0.56984) * uFase + vec2(y, x) * 0.37)) / vec2(12.0, 8.0); float k = 0.35 + exp(-dot(p - 0.5, p - 0.5) * 6.0); s += k * log2(max(dot(min(texture(tS, p).rgb, vec3(16.0)), vec3(0.2126, 0.7152, 0.0722)), 1e-3)); w += k; } ud = vec4(s / w, 0.0, 0.0, uK); }`;

export class Post {
  constructor(renderer) {
    this.r = renderer;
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
    this.info = { fart: 0, luft: 0 };
    const U = (o) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }]));
    this.mNed = pas(NED, U({ tS: null, uPx: new Vector2(), uTr: 0 }));
    this.mOp = pas(OP, U({ tS: null, tL: null, uPx: new Vector2(), uK: 1 }));
    this.mMaske = pas(MASKE, U({ tS: null, tD: null, uSun: new Vector2(), uA: 1 }));
    this.krop = new Krop();
    this.mTid = pas(TID, {
      ...U({
        tS: null,
        tD: null,
        tH: null,
        uInv: new Matrix4(),
        uPrev: new Matrix4(),
        uJ: new Vector2(),
        uSz: new Vector2(),
        uOz: new Vector2(),
        uNul: 1,
        tA: null,
      }),
      ...this.krop.uniforms,
    });
    // skygge i kroge
    this.ao = 1; // 0 = fra
    const P = { value: new Vector4(1, 1, 0.08, 14000) };
    this.mDyb = pas(AO_DYB, { ...U({ tD: null }), uP: P });
    this.mAo = pas(AO, { ...U({ tD: null, tL: null, uSz: new Vector2(), uFase: 0, uPix: 1, uR: 1.5 }), uP: P });
    this.mAoRens = pas(AO_RENS, U({ tS: null }));
    this.mAoPaa = pas(AO_PAA, { ...U({ tD: null, tO: null, tA: null, uK: 1 }), uP: P });
    Object.assign(this.mAoPaa, {
      blending: CustomBlending,
      blendSrc: ZeroFactor,
      blendDst: SrcColorFactor,
      transparent: true,
    });
    // lysmåleren: ét punkt, som blandes lidt op for hvert billede
    this.mMaaler = pas(MAALER, U({ tS: null, uK: 1, uFase: 0 }));
    Object.assign(this.mMaaler, { blending: NormalBlending, transparent: true });
    this.mStr = pas(STRAALE, U({ tS: null, uSun: new Vector2(), uL: 1 }));
    this.u = U({
      tS: null,
      tD: null,
      tB: null,
      tR: null,
      tA: null,
      tE: null,
      uAgx: new Vector3(1.32, 1.22, 1.17),
      uEks: new Vector3(-0.9, 0.5, 0.4),
      uHvid: new Vector3(1, 1, 1),
      uGlimt: 5,
      uInv: new Matrix4(),
      uPrev: new Matrix4(),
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
      uHalo: 0,
      uGlow: 0.08,
      uRay: 0,
      uT: 0,
      uFish: 0,
      uLinse: 0,
      uBlok: 0,
      uVhs: 0,
      uFart: 0,
      uLuft: 0,
      uFlare: 0,
      uAsp: 1.78,
      uLamp: Array.from({ length: 8 }, () => new Vector4()),
      uLampN: 0,
      uCam: new Vector3(),
      uRytS: new Vector3(0.5, 0.5, 0.2),
    });
    this.film = FILM;
    this.mFilm = pas(FILM, this.u, { SLOER: 1 });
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
      const tid = pas(medAndens(TID, 'foerPaaRytter(w) : w, 1.0)', 'foerPaaRytter(w) : w - andens(ax.g), 1.0)'), q);
      this.film = medAndens(
        FILM,
        'vec3 w = sted(p); vec4 q = uPrev',
        'vec3 w = sted(p) - andens(texelFetch(tA, ivec2(p * vec2(textureSize(tA, 0))), 0).g); vec4 q = uPrev',
      );
      // én ad gangen, så de ikke skal tages i brug i det samme billede
      const klar = async (m) => {
          this.q.material = m;
          await this.r.compileAsync(this.s, this.cam);
          return m;
        },
        gamle = [this.mTid, this.mFilm],
        egen = this.mEgen,
        nyEgen = egen && this.#egen();
      this.mTid = await klar(tid);
      this.mFilm = await klar(pas(this.film, this.u, { SLOER: 1 }));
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
    const T = (a, b, o = {}) =>
      new WebGLRenderTarget(Math.max(1, a), Math.max(1, b), {
        type: UnsignedInt101111Type,
        format: RGBFormat,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        depthBuffer: false,
        generateMipmaps: false,
        ...o,
      });
    const a0 = Math.round(w * this.skala),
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
    this.dyb = T(a0 >> 1, b0 >> 1, {
      type: HalfFloatType,
      format: RedFormat,
      minFilter: LinearMipmapNearestFilter,
      generateMipmaps: true,
    });
    this.maal ??= T(1, 1, {
      type: HalfFloatType,
      format: RGBAFormat,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    });
    this.brugt = this.skala;
    if (this.size.x === w && this.size.y === h && this.tid) return; // kun scenens størrelse er ændret
    this.tid?.forEach((t) => t.dispose());
    for (const t of [...(this.ned ?? []), ...(this.op ?? []), ...(this.ray ?? [])]) t.dispose();
    this.tid = [0, 1].map(() => T(w, h, { type: HalfFloatType, format: RGBAFormat }));
    this.nul = true;
    this.ned = [];
    this.op = [];
    for (let i = 0, a = w >> 1, b = h >> 1; i < 6 && Math.min(a, b) > 6; i++, a >>= 1, b >>= 1) {
      this.ned.push(T(a, b));
      this.op.push(T(a, b));
    }
    this.ray = [T(w >> 2, h >> 2), T(w >> 2, h >> 2)];
    this.size.set(w, h);
  }
  #slipScenen() {
    this.hdr?.depthTexture?.dispose();
    for (const t of [this.lag, this.hdr, this.dyb, ...(this.kroge ?? [])]) t?.dispose();
    this.hdr = this.lag = null;
  }
  free() {
    this.#slipScenen();
    for (const t of [this.maal, ...(this.tid ?? []), ...(this.ned ?? []), ...(this.op ?? []), ...(this.ray ?? [])])
      t?.dispose();
    this.maal = this.tid = null;
  }
  /**
   * Gør alt i scenen klar, også det, der ikke er i billedet endnu. Ellers bliver en shader først oversat, når tingen kommer til syne midt på turen, og så hakker det.
   * Kaldes under indlæsningen, når det første billede er tegnet, og når banen skiftes.
   */
  klar(scene, camera) {
    const r = this.r;
    if (!this.hdr) return;
    r.setRenderTarget(this.hdr); // en shader hører sammen med det, der tegnes til
    r.compile(scene, camera);
    r.setRenderTarget(null);
    for (const p of r.info.programs) p.getUniforms(); // alle er sat i gang på én gang, så her ventes der kun på den langsomste
  }
  #koer(m, til) {
    this.q.material = m;
    this.r.setRenderTarget(til);
    this.r.render(this.s, this.cam);
  }

  /** Tegner scenen gennem filmen. T = lysstemningen, sol = retning mod solen, dt = tid siden sidste billede (0 = stille), rytter = hans midte, krop, stave og former = hans dele (krop.js), roeg = snestænket (spray.js). */
  render(scene, camera, { T, sol, dt, t, lamper, rytter, krop, stave, former, roeg }) {
    const r = this.r,
      gl = r.getContext(),
      w = gl.drawingBufferWidth,
      h = gl.drawingBufferHeight,
      u = this.u;
    if (!this.hdr || this.size.x !== w || this.size.y !== h || this.brugt !== this.skala) this.#byg(w, h);
    camera.updateMatrixWorld();
    // En krum linse forstørrer midten. Synsvinklen gøres større, så rytteren fylder det samme
    const L = LOOKS[this.look] ?? LOOKS.rent,
      k = this.styrke,
      linse = Math.max((L.linse ?? 0) * k, this.linse ?? 0),
      fov = camera.fov;
    if (linse > 0) {
      const rc = 0.25 * ((w / h) ** 2 + 1);
      camera.fov = (360 / Math.PI) * Math.atan(Math.tan((fov * Math.PI) / 360) * (1 + linse * rc) ** 0.68);
      camera.updateProjectionMatrix();
    }
    // ---- bevægelse siden sidste billede, regnet i forhold til kameraet, så tallene holder langt nede ad bakken
    const vp = _n.multiplyMatrices(camera.projectionMatrix, _m.extractRotation(camera.matrixWorldInverse)),
      hop = this.prevPos.distanceTo(camera.position) > 4;
    u.uInv.value.copy(vp).invert();
    u.uPrev.value.copy(this.prev).multiply(_o.makeTranslation(_p.copy(camera.position).sub(this.prevPos)));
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
      S = this.mSkygge?.uniforms;
    if (S?.uSkAn.value > 0) {
      // ---- de andre spilleres skygger
      const auto = r.autoClear;
      r.autoClear = false;
      S.tD.value = this.hdr.depthTexture;
      S.tA.value = aux;
      S.uKam.value.copy(camera.position);
      this.#koer(this.mSkygge, this.lag);
      r.autoClear = auto;
    }
    if (this.ao > 0) {
      // ---- skygge i kroge
      const A = this.mAo.uniforms,
        B = this.mAoPaa.uniforms;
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
      const auto = r.autoClear;
      r.autoClear = false;
      this.#koer(this.mAoPaa, this.lag);
      r.autoClear = auto;
    }
    // Det allerførste billede tegnes under indlæsningen. Dér køres alle pas, også dem, der ikke skal bruges endnu. Ellers oversættes de midt i det første hop
    const foerste = !this.varm;
    this.varm = true;
    if (roeg && (roeg.alive || foerste)) {
      // ---- snerøg og stænk oven på den færdige scene, så de kan læse dybden og tone ud, hvor de møder noget
      const auto = r.autoClear;
      roeg.u.tD.value = this.hdr.depthTexture;
      roeg.u.uNF.value.set(camera.near, camera.far);
      roeg.u.uFri.value = rytter ? rytter.distanceTo(camera.position) : 0;
      roeg.u.uKV.value.copy(this.kamV);
      r.autoClear = false;
      r.setRenderTarget(this.lag);
      r.render(roeg.scene, camera);
      r.autoClear = auto;
    }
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
    q.uSz.value.set(a0, b0);
    q.uOz.value.set(w, h);
    q.uNul.value = hop || this.nul ? 1 : 0;
    // ---- lysmåleren
    const M = this.mMaaler.uniforms;
    M.tS.value = ny.texture;
    M.uFase.value = this.n;
    M.uK.value = hop || this.nul ? 1 : 1 - Math.exp(-Math.max(dt, 0.004) * (LOOKS[this.look]?.maaler?.[2] ?? 1.6));
    this.nul = false;
    this.#koer(this.mTid, ny);
    {
      const auto = r.autoClear;
      r.autoClear = false;
      this.#koer(this.mMaaler, this.maal);
      r.autoClear = auto;
    }
    // ---- glød
    let kilde = ny.texture,
      sw = w,
      sh = h;
    for (let i = 0; i < this.ned.length; i++) {
      const m = this.mNed.uniforms;
      m.tS.value = kilde;
      m.uPx.value.set(1 / sw, 1 / sh);
      m.uTr.value = i ? 0 : T.night ? 0.8 : 1.12;
      this.#koer(this.mNed, this.ned[i]);
      kilde = this.ned[i].texture;
      sw = this.ned[i].width;
      sh = this.ned[i].height;
    }
    let op = this.ned.at(-1);
    for (let i = this.ned.length - 2; i >= 0; i--) {
      const m = this.mOp.uniforms;
      m.tS.value = op.texture;
      m.tL.value = this.ned[i].texture;
      m.uPx.value.set(1 / op.width, 1 / op.height);
      m.uK.value = 0.92;
      this.#koer(this.mOp, this.op[i]);
      op = this.op[i];
    }
    // ---- solstråler
    const p = _p.copy(sol).multiplyScalar(5000).add(camera.position).project(camera),
      bag = _q.copy(sol).transformDirection(camera.matrixWorldInverse).z > 0,
      x = p.x * 0.5 + 0.5,
      y = p.y * 0.5 + 0.5,
      ude = Math.max(Math.abs(p.x), Math.abs(p.y)),
      straal = bag || T.night || T.snow ? 0 : Math.max(0, Math.min(1, (1.7 - ude) / 0.8));
    u.uRay.value = straal * (T.straal ?? 0.5);
    // begge pas køres også i det første billede, uden at de kan ses. Ellers bliver de oversat, første gang solen kommer frem
    if (straal > 0 || foerste) {
      const [a, b] = straal > 0 ? [x, y] : [0.5, 0.5];
      this.mMaske.uniforms.tS.value = ny.texture;
      this.mMaske.uniforms.tD.value = this.hdr.depthTexture;
      this.mMaske.uniforms.uSun.value.set(a, b);
      this.mMaske.uniforms.uA.value = w / h;
      this.#koer(this.mMaske, this.ray[0]);
      const s = this.mStr.uniforms;
      s.uSun.value.set(a, b);
      s.tS.value = this.ray[0].texture;
      s.uL.value = 0.72;
      this.#koer(this.mStr, this.ray[1]);
      s.tS.value = this.ray[1].texture;
      s.uL.value = 0.072;
      this.#koer(this.mStr, this.ray[0]);
    }
    u.uMB.value = hop || !(dt > 0) ? 0 : Math.min(1.6, (0.011 * this.sloer) / dt);
    // ---- film
    const mix = (a, b) => a + (b - a) * k;
    u.tS.value = ny.texture;
    u.tD.value = this.hdr.depthTexture;
    u.tA.value = aux;
    u.tE.value = this.maal.texture;
    u.tB.value = op.texture;
    u.tR.value = this.ray[0].texture;
    u.uRes.value.set(w, h);
    u.uAsp.value = w / h;
    u.uSun.value.set(x, y);
    u.uSunC.value.set(...T.sun);
    u.uExp.value = T.exp;
    // hvidbalancen: et kamera gør solens lys næsten hvidt, og så bliver skyggerne blå
    const hv = T.hvid ?? 0;
    u.uHvid.value.set(...T.sun.map((x) => x ** -hv));
    u.uGlow.value = (T.glow ?? 0.07) * (0.6 + 0.4 * k);
    u.uSat.value = mix(1, L.sat);
    u.uKon.value = mix(1, L.kon);
    u.uSh.value.set(mix(1, L.sh[0]), mix(1, L.sh[1]), mix(1, L.sh[2]));
    u.uHi.value.set(mix(1, L.hi[0]), mix(1, L.hi[1]), mix(1, L.hi[2]));
    u.uKorn.value = L.korn * k;
    u.uVig.value = L.vig * k;
    u.uCA.value = L.ca * k;
    u.uHalo.value = L.halo * k;
    u.uVhs.value = L.vhs ? k : 0;
    u.uFish.value = this.fish;
    u.uLinse.value = linse;
    u.uBlok.value = (L.blok ?? 0) * k;
    u.uSkarp.value = mix(0.22, L.skarp ?? 0.22);
    u.uAgx.value.z = 1.17 * mix(1, L.top ?? 1);
    u.uEks.value.set(
      mix(-0.9, L.eks ?? -0.9) + (T.lys ?? 0),
      mix(0.5, L.maaler?.[0] ?? 0.5),
      mix(0.4, L.maaler?.[1] ?? 0.4),
    );
    u.uT.value = t % 1000;
    u.uFart.value = this.info.fart;
    u.uLuft.value = this.info.luft;
    this.flare +=
      ((straal > 0 && ude < 1.05 && this.solFri !== false ? 1 : 0) - this.flare) * Math.min(1, (dt || 1) * 7);
    u.uFlare.value = this.flare * (T.flare ?? 1);
    u.uCam.value.copy(camera.position);
    const n = T.night && lamper ? Math.min(8, lamper.length) : 0;
    u.uLampN.value = n;
    for (let i = 0; i < n; i++) u.uLamp.value[i].set(...lamper[i]);
    this.#koer(this.look === 'egen' && this.mEgen ? this.mEgen : this.mFilm, null);
    if (linse > 0) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }
}
const halton = (i, b) => {
  let f = 1,
    r = 0;
  for (; i > 0; i = Math.floor(i / b)) r += (f /= b) * (i % b);
  return r;
};
const _p = new Vector3(),
  _q = new Vector3(),
  _m = new Matrix4(),
  _n = new Matrix4(),
  _o = new Matrix4();
