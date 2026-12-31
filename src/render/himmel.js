import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Camera,
  ClampToEdgeWrapping,
  Color,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NoBlending,
  RGBAFormat,
  RawShaderMaterial,
  RepeatWrapping,
  Scene,
  ShaderChunk,
  ShaderMaterial,
  SphereGeometry,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGL3DRenderTarget,
  WebGLRenderTarget,
} from 'three';
import { BEV_SKRIV } from './krop.js';
import {
  LAMPEFELT_GLSL,
  LAMPER,
  LAMPESKYGGE_GLSL,
  LAMPESNE_GLSL,
  LAMPE_GLSL,
  TYND_GLSL,
} from '../natur/luftrum-lamper.js';
import { SKYGGE, SKYGGE_GLSL } from './skygge.js';

/**
 * Himlen regnes ud fra, hvordan luft spreder lys: blå af luftens molekyler, hvid og lysende ind mod solen af dis, og ozonen holder den blå, når solen står lavt.
 * Solens farve, himlens farve og disen foran fjeldene kommer derfor af det samme regnestykke og passer altid sammen.
 * Skyerne er ægte rumfang: lyset følges ind gennem dem mod solen. Det hele er dyrt, så det regnes én gang pr. lysstemning og gemmes i kupler.
 * Nordlyset regnes i en lille kuppel for hvert billede, for det er blødt og koster næsten ingenting.
 */

const STOEJ = `
float h3(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }
float fb2(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n2(p); p = mat2(1.62, 1.18, -1.18, 1.62) * p + 11.3; a *= 0.5; } return s / 0.97; }
vec3 retning(vec2 uv){ float a = (uv.x - 0.5) * 6.2831853, e = uv.y * uv.y * 1.5707963; return vec3(sin(a) * cos(e), sin(e), cos(a) * cos(e)); }`;
/** Fra retning til sted i kuplerne. Halvdelen af højden bruges på den nederste fjerdedel af himlen, for det er den, man kigger på. */
export const KUPPEL = `vec2 kuppel(vec3 d){ return vec2(atan(d.x, d.z) * 0.15915494 + 0.5, sqrt(asin(clamp(d.y, 0.0, 1.0)) * 0.63661977)); }`;
const VS =
    'in vec3 position; out vec2 uv; void main(){ uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  HOVED = 'precision highp float; precision highp sampler2D; precision highp sampler3D; in vec2 uv; out vec4 ud;\n';

// ---- atmosfæren. Længder i kilometer. Pisten ligger i 2 km højde, hvor luften er tyndere og himlen mørkere blå
const ATMO = `
const float RJ = 6360.0, RA = 6460.0, HJEM = 2.0, PI = 3.14159265;
uniform float uMie;
vec4 luftart(float h){ return vec4(exp(-h / 8.0), exp(-h / 1.2) * uMie, max(0.0, 1.0 - abs(h - 25.0) / 15.0), 0.0); }
vec3 udsluk(vec4 a){ return vec3(5.802, 13.558, 33.1) * 1e-3 * a.x + vec3(8.4e-3) * a.y + vec3(0.650, 1.881, 0.085) * 1e-3 * a.z; }
float ud_af(vec3 p, vec3 d, float R){ float b = dot(p, d), q = b * b - dot(p, p) + R * R; return q < 0.0 ? -1.0 : -b + sqrt(q); }
float jord(vec3 p, vec3 d){ float b = dot(p, d), q = b * b - dot(p, p) + RJ * RJ; return b < 0.0 && q > 0.0 ? -b - sqrt(q) : -1.0; }`;
const LYSVEJ = `uniform sampler2D tT; vec3 gennem(vec3 p, vec3 d){ float r = length(p), m = dot(p, d) / r; return texture(tT, vec2((m + 0.25) / 1.25, sqrt(clamp((r - RJ) / (RA - RJ), 0.0, 1.0)))).rgb; }`;
const GENNEM = `${ATMO}
void main(){ float m = uv.x * 1.25 - 0.25, h = uv.y * uv.y * (RA - RJ); vec3 p = vec3(0.0, RJ + h, 0.0), d = vec3(sqrt(max(0.0, 1.0 - m * m)), m, 0.0), o = vec3(0.0); if (jord(p, d) > 0.0) { ud = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float t = ud_af(p, d, RA) / 40.0; for (int i = 0; i < 40; i++) o += udsluk(luftart(length(p + d * (float(i) + 0.5) * t) - RJ)) * t; ud = vec4(exp(-o), 1.0); }`;
// lys, der er spredt mange gange (Hillaire 2020): summen af alle runder som én brøk
const RUNDER = `${ATMO}${LYSVEJ}
void main(){ float m = uv.x * 2.0 - 1.0; vec3 p = vec3(0.0, RJ + max(uv.y * uv.y * (RA - RJ), 0.01), 0.0), s = vec3(sqrt(max(0.0, 1.0 - m * m)), m, 0.0), L = vec3(0.0), F = vec3(0.0);
  for (int i = 0; i < 8; i++) for (int j = 0; j < 8; j++) {
    float a = (float(i) + 0.5) / 8.0 * 6.2831853, c = 1.0 - 2.0 * (float(j) + 0.5) / 8.0, q = sqrt(1.0 - c * c); vec3 d = vec3(cos(a) * q, c, sin(a) * q), T = vec3(1.0); float g = jord(p, d), e = g > 0.0 ? g : ud_af(p, d, RA), t = e / 20.0;
    for (int k = 0; k < 20; k++) { vec3 x = p + d * (float(k) + 0.5) * t; vec4 l = luftart(length(x) - RJ); vec3 sp = vec3(5.802, 13.558, 33.1) * 1e-3 * l.x + 3.996e-3 * l.y, u = max(udsluk(l), 1e-7), tt = exp(-u * t), it = (1.0 - tt) / u; L += T * sp * gennem(x, s) * it / (4.0 * PI); F += T * sp * it; T *= tt; }
    if (g > 0.0) { vec3 x = p + d * g; L += T * gennem(x, s) * max(dot(normalize(x), s), 0.0) * 0.7 / PI; }
  }
  ud = vec4(L / 64.0 / (1.0 - min(F / 64.0, 0.99)), 1.0); }`;
const HIM = `${ATMO}${LYSVEJ}${STOEJ}
uniform sampler2D tM; uniform vec3 uSun, uTop, uHor, uBaelte, uSunC; uniform float uE, uFys, uDis, uMat;
void main(){
  vec3 d = retning(uv);
  if (uFys < 0.5) { // nat og snevejr: farverne er valgt i TIMES
    float y = max(d.y, 0.0), sd = max(dot(d, uSun), 0.0); vec3 c = mix(uHor, uTop, 1.0 - exp(-y * 4.2)); c = mix(c, uHor * 1.04, exp(-y * 16.0) * 0.6);
    c += uSunC * (pow(sd, 60.0) * 0.22 + pow(sd, 6.0) * 0.10 + pow(sd, 14.0) * exp(-y * 6.0) * uDis) * 0.2; ud = vec4(c, 1.0); return;
  }
  vec3 p = vec3(0.0, RJ + HJEM, 0.0), L = vec3(0.0), T = vec3(1.0); d.y = max(d.y, 0.0); d = normalize(d); float c = dot(d, uSun), t1 = ud_af(p, d, RA), t0 = 0.0;
  float fr = 0.0596831 * (1.0 + c * c), g = 0.80, fm = 0.119366 * (1.0 - g * g) * (1.0 + c * c) / ((2.0 + g * g) * pow(max(1.0 + g * g - 2.0 * g * c, 1e-4), 1.5));
  for (int i = 0; i < 48; i++) {
    float e = (float(i) + 1.0) / 48.0, tn = t1 * e * e, t = tn - t0; vec3 x = p + d * (t0 + t * 0.5); t0 = tn;
    float r = length(x); vec4 l = luftart(r - RJ); vec3 sr = vec3(5.802, 13.558, 33.1) * 1e-3 * l.x, sm = vec3(3.996e-3) * l.y, u = max(udsluk(l), 1e-7), tt = exp(-u * t), ms = texture(tM, vec2(dot(x, uSun) / r * 0.5 + 0.5, sqrt(clamp((r - RJ) / (RA - RJ), 0.0, 1.0)))).rgb;
    vec3 S = (sr * fr + sm * fm) * gennem(x, uSun) + (sr + sm) * ms; L += T * S * (1.0 - tt) / u; T *= tt;
  }
  // Venusbæltet: over for en lav sol ligger der et lyserødt bånd over jordens blå skygge
  L += uBaelte * smoothstep(0.25, -0.85, dot(normalize(d.xz), normalize(uSun.xz))) * exp(-pow((d.y - 0.24) / 0.17, 2.0));
  ud = vec4(mix(L, vec3(dot(L, vec3(0.25, 0.6, 0.15))), uMat) * uE, 1.0);
}`;

// ---- støj i tre led, der gentager sig uden søm: r = skyernes store form, gba = finere og finere buler
const RUM = `uniform float uZ; const float N = 1.0;
vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float buler(vec3 p, float f){ p *= f; vec3 i = floor(p), q = fract(p); float m = 1.0; for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 o = vec3(x, y, z), r = o + h33(mod(i + o, f) + f * 7.0) - q; m = min(m, dot(r, r)); } return 1.0 - sqrt(m); }
float gr(vec3 i, vec3 q, float f){ vec3 g = h33(mod(i, f) + f * 3.0) * 2.0 - 1.0; return dot(g, q); }
float perlin(vec3 p, float f){ p *= f; vec3 i = floor(p), q = fract(p), u = q * q * q * (q * (q * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(gr(i, q, f), gr(i + vec3(1,0,0), q - vec3(1,0,0), f), u.x), mix(gr(i + vec3(0,1,0), q - vec3(0,1,0), f), gr(i + vec3(1,1,0), q - vec3(1,1,0), f), u.x), u.y), mix(mix(gr(i + vec3(0,0,1), q - vec3(0,0,1), f), gr(i + vec3(1,0,1), q - vec3(1,0,1), f), u.x), mix(gr(i + vec3(0,1,1), q - vec3(0,1,1), f), gr(i + vec3(1,1,1), q - vec3(1,1,1), f), u.x), u.y), u.z); }
float bf(vec3 p, float f){ return buler(p, f) * 0.625 + buler(p, f * 2.0) * 0.25 + buler(p, f * 4.0) * 0.125; }
void main(){ vec3 p = vec3(uv, uZ); float a = 0.0, w = 1.0, f = 4.0; for (int i = 0; i < 5; i++) { a += perlin(p, f) * w; w *= 0.55; f *= 2.0; } a = clamp(a * 0.62 + 0.5, 0.0, 1.0); float b = bf(p, 4.0); ud = vec4(clamp((a - (b - 1.0)) / (2.0 - b), 0.0, 1.0), b, bf(p, 8.0), bf(p, 16.0)); }`;

// ---- skyerne: højder og afstande i kilometer over pisten
/** Skyernes form. Bruges både til himlen og til deres skygger på fjeldene (fjeld.js). */
export const SKYFORM = `uniform sampler3D tN; uniform sampler2D tH; uniform vec3 uSun, uSol, uTop, uHor; uniform float uDaek, uNight, uBase, uTyk, uSeed, uSloer, uNed, uFys, uAlto, uTaet;
${STOEJ}
${KUPPEL}
// afstanden ud til højden h over pisten
float til(vec3 d, float h){ float b = 6362.0 * d.y; return -b + sqrt(b * b + 12724.0 * h + h * h); }
float hoejde(float t, vec3 d){ return t * d.y + t * t / 12740.0 * (1.0 - d.y * d.y); }
float re(float v, float a, float b){ return clamp((v - a) / (b - a), 0.0, 1.0); }
float taet(vec3 p, float x, bool fin){
  if (x <= 0.0 || x >= 1.0) return 0.0;
  // vejrkortet: hvor står skyerne, og hvor høje bliver de
  vec2 w = p.xz * 0.036 + uSeed * 0.137; float a = textureLod(tN, vec3(w, 0.31 + uSeed * 0.01), 0.0).r, b = textureLod(tN, vec3(w.yx * 2.3 + 0.4, 0.77), 0.0).r, dk = clamp(uDaek + (a - 0.67) * 3.4 + (b - 0.67) * 1.4, 0.0, 1.0); dk = max(dk - 0.1, 0.0) / 0.9; if (dk <= 0.02) return 0.0;
  float form = smoothstep(0.0, 0.07, x) * smoothstep(0.28 + 0.72 * dk, 0.10 + 0.25 * dk, x);
  vec4 n = textureLod(tN, vec3(p.x, p.y * 1.1, p.z) * 0.21 + uSeed * 0.21, 0.0); float f = n.g * 0.6 + n.b * 0.27 + n.a * 0.13, k = re(re(n.r, f - 1.0, 1.0) * form, 1.0 - dk * 0.92, 1.0) * (0.35 + 0.65 * dk);
  if (k <= 0.0 || !fin) return k;
  vec4 m = textureLod(tN, p * 0.93 + vec3(0.0, uSeed, 0.3), 0.0), z = textureLod(tN, p * 3.7 + 0.17, 0.0); float q = m.g * 0.44 + m.b * 0.24 + m.a * 0.14 + z.g * 0.12 + z.b * 0.06; q = mix(1.0 - q, q, clamp(x * 7.0, 0.0, 1.0));
  return re(k, q * 0.62 * (1.0 - 0.6 * k), 1.0);
}
`;
const SKYER = `${SKYFORM}
float hg(float c, float g){ float a = 1.0 - g * g; return a / pow(1.0 + g * g - 2.0 * g * c, 1.5) * 0.0795775; }
// Makrelskyer: et tyndt lag delt i små puder og ribber på tværs af vinden. De ligger i felter med himmel imellem, og ude i kanten af et felt bliver puderne tyndere, til de er væk
const float ALTO = 4.1, ATYK = 0.24;
float makrel(vec2 q, float x){
  vec2 m = q * 0.015 + uSeed * 0.31; float felt = textureLod(tN, vec3(m, 0.55), 0.0).r + (textureLod(tN, vec3(m * 3.3 + 0.2, 0.15), 0.0).r - 0.66) * 0.7, F = smoothstep(0.86 - 0.36 * uAlto, 1.06 - 0.26 * uAlto, felt); if (F <= 0.0) return 0.0;
  vec2 v = vec2(textureLod(tN, vec3(q * 0.045, 0.35), 0.0).r, textureLod(tN, vec3(q * 0.045 + 0.4, 0.85), 0.0).r) - 0.66, w = mat2(0.80, 0.60, -0.60, 0.80) * q + v * 3.6;
  vec4 a = textureLod(tN, vec3(w * vec2(0.34, 0.62), 0.25), 0.0), b = textureLod(tN, vec3(w * 1.9 + 0.3, 0.6 + x * 0.1), 0.0); float ribbe = 0.5 + 0.5 * sin(w.y * 8.5 + v.x * 16.0), y = x * 2.0 - 1.0;
  // midt i feltet er puderne vokset sammen. De er tykkest på midten og runde for oven og for neden
  float p = a.g * 0.42 + a.b * 0.25 + b.g * 0.17 + b.b * 0.09 + ribbe * 0.12 - y * y * 0.16;
  return smoothstep(0.78 - 0.50 * F, 1.10 - 0.42 * F, p) * (0.25 + 0.75 * F) * smoothstep(0.32, 0.74, F); // yderst toner feltet ud. Ellers ligger der løse småstykker tilbage
}
// Skybanker ved solnedgang (uAlto > 0): to-tre store skyer fylder himlen ned over dalen i stedet for rækker af ens puder. Hver er tyk og mørk i midten og tynd og lysende i kanten. x, z og halve mål i km. Dalen er mod -z
const vec4 BANKE[6] = vec4[6](vec4(5.5, -11.0, 8.0, 3.0), vec4(-12.0, -13.5, 6.0, 2.6), vec4(3.0, -29.0, 17.0, 4.0), vec4(-4.0, 12.0, 8.0, 3.2), vec4(15.0, 3.0, 5.0, 2.6), vec4(-15.0, 2.0, 5.0, 2.2));
const mat2 LANGS = mat2(0.978, 0.208, -0.208, 0.978); // bankerne ligger på skrå af dalen, og trævlerne følger dem
// Formen er kun bløde bølger. Med fin støj i den faldt kanten fra hinanden i småstykker, der lignede revet papir
float bankform(vec2 q){
  vec2 w = q + (vec2(n2(q * 0.21 + 3.7), n2(q * 0.21 + 41.3)) - 0.5) * 7.5; float f = -1.0;
  for (int i = 0; i < 6; i++) { vec2 e = LANGS * (w - BANKE[i].xy) / BANKE[i].zw; f = max(f, 1.0 - dot(e, e)); }
  w = LANGS * w; return clamp(f + (n2(w * vec2(0.24, 0.62)) - 0.5) * 2.4 + (n2(w * vec2(0.62, 1.4) + 9.0) - 0.5) * 1.4, 0.0, 1.0) * smoothstep(-0.35, 0.25, f) * smoothstep(4.0, 7.5, length(q)); // aldrig en lige over hovedet: dér ses den nedefra som en klat
}
float banke(vec3 p, float x, bool fin){
  if (x <= 0.0 || x >= 1.0) return 0.0; float F = bankform(p.xz); if (F <= 0.0) return 0.0;
  vec4 n = textureLod(tN, vec3(p.x, p.y * 1.4, p.z) * 0.27 + 0.11, 0.0); float e = n.g * 0.48 + n.b * 0.32 + n.a * 0.20, inde = smoothstep(0.14, 0.58, F); x -= 0.30 * (1.0 - e) * (1.0 - x); // bunden hænger i buler
  float T = 0.16 + 0.84 * F, k = smoothstep(0.0, 0.10, x) * smoothstep(T, T * 0.30, x); if (k <= 0.0) return 0.0;
  // inde i banken buler. Ude i kanten bliver den tynd og trukket ud i trævler på langs: den toner ud og går ikke i stykker
  float krop = re(k * smoothstep(0.05, 0.55, F), (1.0 - e) * 1.2 * (1.0 - 0.45 * k), 1.0); vec2 l = LANGS * p.xz;
  float trevl = k * smoothstep(0.0, 0.42, F) * smoothstep(0.34, 0.74, n2(vec2(l.x * 0.55, l.y * 2.6 + p.y * 1.3)) * 0.62 + n2(vec2(l.x * 1.4, l.y * 6.1 + p.y * 3.0) + 5.0) * 0.38) * 0.5; if (!fin) return mix(trevl, krop, inde);
  vec4 m = textureLod(tN, vec3(p.x, p.y * 1.2, p.z) * 0.97 + 0.3, 0.0), z = textureLod(tN, p * 3.3 + 0.17, 0.0); float q = m.g * 0.40 + m.b * 0.22 + z.g * 0.24 + z.b * 0.14;
  return mix(trevl, re(krop, (1.0 - q) * 0.85 * (1.0 - 0.75 * krop), 1.0), inde);
}
void main(){
  vec3 d = retning(uv);
  vec3 L = vec3(0.0), hz = textureLod(tH, vec2(uv.x, 0.09), 0.0).rgb, zen = uFys > 0.5 ? textureLod(tH, vec2(0.2, 0.86), 0.0).rgb : uTop; float T = 1.0;
  // højt slør af iskrystaller, trukket ud af vinden
  if (uSloer > 0.0 && d.y > 0.01) {
    // slørskyer: bløde felter med trævler, der krummer med vinden. Klar himmel imellem
    vec2 q = d.xz / (d.y + 0.17) * 0.5; q = mat2(0.86, 0.51, -0.51, 0.86) * q; vec2 v = vec2(textureLod(tN, vec3(q * 0.055, 0.13 + uSeed * 0.07), 0.0).r, textureLod(tN, vec3(q * 0.055 + 0.5, 0.63), 0.0).r) - 0.66;
    q += v * 2.6; float dk = textureLod(tN, vec3(q * 0.075 + 0.2, 0.41 + uSeed * 0.03), 0.0).r, f = 0.0, a = 0.5; vec2 s = vec2(0.17, 0.40);
    for (int i = 0; i < 5; i++) { f += a * textureLod(tN, vec3(q * s, 0.2 + float(i) * 0.17), 0.0).r; q += v * 0.55; s *= vec2(1.75, 2.25); a *= 0.55; }
    float k = 0.85 * smoothstep(0.70, 0.95, f / 0.96 + clamp((dk - 0.70) * 1.9, -1.0, 0.085)) * smoothstep(0.01, 0.25, d.y) * uSloer, c = dot(d, uSun);
    L += (uSol * (0.13 + 0.30 * hg(c, 0.6)) + zen * 0.7) * k * (1.0 - uNight * 0.6); T *= 1.0 - k * 0.6;
  }
  if (uAlto > 0.0 && d.y > 0.01) {
    float t0 = til(d, ALTO), len = min(til(d, ALTO + ATYK) - t0, 5.0), st = len / 20.0, t = t0 + st * h2(gl_FragCoord.yx + 3.0), c = dot(d, uSun), Tr = 1.0, W = 0.0; vec3 S = vec3(0.0); vec2 mod = normalize(uSun.xz);
    // lyset til skyerne på den modsatte side af solen er gået længere gennem luften og er blevet rødt
    vec3 lys = uSol * mix(vec3(1.0), vec3(0.86, 0.56, 0.47), smoothstep(0.93, -0.3, c)); float f1 = mix(hg(c, 0.78), hg(c, -0.15), 0.45), f2 = mix(hg(c, 0.40), 0.0795775, 0.5);
    for (int i = 0; i < 20; i++) {
      if (Tr < 0.02) break; vec3 p = d * t; float x = (hoejde(t, d) - ALTO) / ATYK, k = x > 0.0 && x < 1.0 ? max(makrel(p.xz, x), 0.0) : 0.0;
      if (k > 0.003) {
        float od = 0.0, s = 0.07; vec2 q = p.xz; for (int j = 0; j < 5; j++) { q += mod * s; od += makrel(q, clamp(x + 0.2, 0.0, 1.0)) * s; s *= 1.7; }
        float o = od * 13.0; vec3 e = lys * (exp(-o) * f1 + 0.6 * exp(-o * 0.28) * f2 + 0.22 * exp(-o * 0.07) * 0.0795775) * 2.6 + zen * (0.65 + 0.45 * x) + lys * uNed * (1.0 - 0.6 * x);
        float a = exp(-k * 9.0 * st); S += Tr * e * (1.0 - a); W += Tr * (1.0 - a); Tr *= a;
      }
      t += st;
    }
    float dis = 1.0 - exp(-t0 * 0.017), kant = smoothstep(0.01, 0.06, d.y); S = mix(S, hz * W, dis) * kant; Tr = mix(1.0, Tr, kant); L = L * Tr + S; T *= Tr;
  }
  if (uDaek > 0.0 && d.y > 0.004) {
    bool aften = uAlto > 0.0; float B = aften ? 2.3 : uBase, Y = aften ? 1.25 : uTyk, t0 = til(d, B), len = min(til(d, B + Y) - t0, 18.0), st = len / 88.0, t = t0 + st * h2(gl_FragCoord.xy), c = dot(d, uSun), Tr = 1.0, W = 0.0, Z = 0.0; vec3 S = vec3(0.0);
    vec3 f1 = vec3(mix(hg(c, 0.80), hg(c, -0.22), 0.35), mix(hg(c, 0.45), hg(c, -0.12), 0.35), 0.0795775);
    for (int i = 0; i < 88; i++) {
      if (Tr < 0.015) break; vec3 p = d * t; float h = hoejde(t, d), x = (h - B) / Y; p.y = h; float k = max(aften ? banke(p, x, true) : taet(p, x, true), 0.0);
      if (k > 0.002) {
        float od = 0.0, s = aften ? 0.10 : 0.045; vec3 q = p; for (int j = 0; j < 6; j++) { q += uSun * s; od += (aften ? banke(q, (q.y - B) / Y, j < 2) : taet(q, (q.y - B) / Y, j < 3)) * s; s *= 1.75; }
        // lyset bliver spredt mange gange: hver runde er svagere, men når længere ind og går mere jævnt ud til alle sider
        float ex = uTaet, o = od * ex; vec3 e = uSol * (exp(-o) * f1.x + 0.55 * exp(-o * 0.30) * f1.y + 0.42 * exp(-o * 0.085) * f1.z) * 3.1 * (1.0 - 0.55 * exp(-k * 9.0));
        // om aftenen får kun kanterne solen. Lyset bliver rødere, jo længere det er gået, både gennem luften og ind i skyen, og midten har kun himlens lys og en rest: gråviolet
        if (aften) { vec3 l = uSol * mix(vec3(1.0), vec3(0.92, 0.56, 0.48), smoothstep(0.97, 0.2, c)); e = l * (exp(-o * 0.6) * f1.x + 0.42 * exp(-o * vec3(0.27, 0.31, 0.34)) * f1.y) * 3.1 + (dot(l, vec3(0.3, 0.6, 0.1)) * vec3(0.088, 0.074, 0.090) * exp(-o * 0.03) + zen * vec3(0.95, 0.78, 0.70)) * (0.40 + 0.60 * x) + l * vec3(0.022, 0.016, 0.020) * (1.0 - x); } else e += zen * (0.55 + 0.75 * x) + uSol * uNed * (1.0 - 0.75 * x); // himlen oppefra og sneens lys nedefra
        float a = exp(-k * ex * st); S += Tr * e * (1.0 - a); W += Tr * (1.0 - a); Z += Tr * (1.0 - a) * t; Tr *= a;
      }
      t += st;
    }
    // langt væk drukner skyerne i den samme dis som fjeldene
    float dis = 1.0 - exp(-(W > 0.0 ? Z / W : t0) * (aften ? 0.010 : 0.021)); S = mix(S, hz * W, dis);
    float kant = smoothstep(0.004, 0.04, d.y); S *= kant; Tr = mix(1.0, Tr, kant); L = L * Tr + S; T *= Tr;
  }
  if (uNight > 0.5) {
    // Mælkevejen: et skråt bånd med mørke støvskyer foran
    vec3 n = normalize(vec3(0.62, 0.42, 0.66)); float b = dot(d, n), f = fb2(d.xz * 5.0 + d.y * 3.0), g = fb2(d.xz * 13.0 + 4.0); float m = exp(-b * b * 22.0) * (0.45 + 0.75 * f) - 0.55 * exp(-b * b * 90.0) * smoothstep(0.42, 0.7, g);
    L += T * vec3(0.30, 0.34, 0.50) * max(m, 0.0) * 0.085 * smoothstep(0.0, 0.25, d.y);
  }
  ud = vec4(L, T);
}`;

/** Skyernes skygger på bakken, set fra solen: 1 = fri sol. Kortet gentager sig uden søm, for støjen slås kun op i hele gange. */
const SKYKORT = `uniform sampler3D tN; uniform float uDaek, uSeed;
void main(){ float z = fract(uSeed * 0.37), k = textureLod(tN, vec3(uv, z), 0.0).r * 0.60 + textureLod(tN, vec3(uv * 3.0 + 0.3, z + 0.4), 0.0).r * 0.28 + textureLod(tN, vec3(uv * 7.0, z + 0.7), 0.0).g * 0.12, g = mix(0.92, 0.56, uDaek); ud = vec4(1.0 - smoothstep(g - 0.05, g + 0.09, k)); }`;

// Nordlys: tynde forhæng langs kurver, der bugter sig. Grønt forneden, violet foroven, og lodrette stråler, der løber hen ad dem
const NORD = `uniform float uT, uK; ${STOEJ}
float forhaeng(vec2 q, float t){
  vec2 w = vec2(n2(q * 0.55 + vec2(t * 0.020, 3.1)), n2(q * 0.55 + vec2(8.3, -t * 0.017))) - 0.5; q += w * 1.7;
  float a = n2(vec2(q.x * 0.42 + t * 0.012, q.y * 1.15)) - 0.5, b = n2(vec2(q.x * 0.36 - t * 0.010 + 5.0, q.y * 0.95 + 9.0)) - 0.47;
  float s = 0.42 + 0.58 * n2(vec2(q.x * 7.5 + t * 0.22, q.y * 1.4));
  return (exp(-a * a * 520.0) + 0.7 * exp(-b * b * 620.0)) * s;
}
void main(){
  vec3 d = retning(uv), c = vec3(0.0); if (d.y < 0.015) { ud = vec4(0.0); return; }
  float liv = 0.55 + 0.45 * sin(uT * 0.11) * sin(uT * 0.047 + 1.0), j = h2(uv * 517.3 + fract(uT)) ;
  for (int i = 0; i < 34; i++) {
    float x = (float(i) + j) / 34.0, h = 1.0 + x * 0.85; vec2 q = d.xz / (d.y + 0.055) * h * 0.92;
    float k = forhaeng(q, uT) * smoothstep(0.0, 0.05, x) * exp(-x * 3.1);
    c += k * mix(vec3(0.10, 1.0, 0.42), mix(vec3(0.10, 0.62, 0.85), vec3(0.72, 0.16, 0.85), smoothstep(0.35, 0.95, x)), smoothstep(0.10, 0.55, x));
  }
  float nord = 0.30 + 0.70 * smoothstep(-0.4, 0.75, -d.z); // stærkest ned over dalen
  ud = vec4(c * (0.085 * uK * liv * nord * smoothstep(0.015, 0.14, d.y) * smoothstep(1.0, 0.55, d.y)), 1.0);
}`;

/** Solens lys, når det når ned til pisten: resten er spredt ud på himlen. Samme regnestykke som i GENNEM. */
export function solfarve(el, mie = 1) {
  const RJ = 6360,
    RA = 6460,
    m = Math.sin((el * Math.PI) / 180),
    r = RJ + 2,
    t = (-r * m + Math.sqrt(r * r * m * m - r * r + RA * RA)) / 200,
    o = [0, 0, 0];
  for (let i = 0; i < 200; i++) {
    const s = (i + 0.5) * t,
      h = Math.sqrt(r * r + s * s + 2 * r * s * m) - RJ,
      a = Math.exp(-h / 8),
      b = Math.exp(-h / 1.2) * mie,
      c = Math.max(0, 1 - Math.abs(h - 25) / 15);
    [5.802, 13.558, 33.1].forEach((R, k) => (o[k] += (R * a + 8.4 * b + [0.65, 1.881, 0.085][k] * c) * 1e-3 * t));
  }
  return o.map((x) => Math.exp(-x));
}

export class Himmel {
  /** lille = et mindre grafikkort (telefon): skyerne regnes i halv størrelse. */
  constructor(renderer, lille = false) {
    this.r = renderer;
    this.u = {
      uSunC: { value: new Color() },
      uSun: { value: new Vector3(0, 1, 0) },
      uTime: { value: 0 },
      uNight: { value: 0 },
      uSkive: { value: 1 },
      uDome: { value: null },
      uNord: { value: null },
      uHim: { value: null },
    };
    const T = (w, h, o = {}) => {
      const t = new WebGLRenderTarget(w, h, {
        type: HalfFloatType,
        format: RGBAFormat,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        depthBuffer: false,
        generateMipmaps: false,
        ...o,
      });
      t.texture.wrapS = RepeatWrapping;
      return t;
    };
    this.gennem = T(256, 64);
    this.runder = T(32, 32);
    this.gennem.texture.wrapS = this.runder.texture.wrapS = ClampToEdgeWrapping;
    this.him = T(512, 192);
    this.dome = lille ? T(1536, 640) : T(3072, 1280);
    this.nord = T(640, 256);
    this.skykort = T(256, 256, { type: UnsignedByteType });
    this.skykort.texture.wrapT = RepeatWrapping;
    this.u.uDome.value = this.dome.texture;
    this.u.uNord.value = this.nord.texture;
    this.u.uHim.value = this.him.texture;
    LUFT.uLHim.value = this.him.texture;
    KUPLER.uLDome.value = this.dome.texture;
    const v = (value) => ({ value });
    this.uA = { uMie: v(1), tT: v(this.gennem.texture) };
    this.uH = {
      ...this.uA,
      tM: v(this.runder.texture),
      uSun: this.u.uSun,
      uSunC: this.u.uSunC,
      uTop: v(new Color()),
      uHor: v(new Color()),
      uE: v(10),
      uFys: v(1),
      uDis: v(0.3),
      uBaelte: v(new Color()),
      uMat: v(0),
    };
    this.uS = {
      tN: v(null),
      tH: v(this.him.texture),
      uSun: this.u.uSun,
      uSol: v(new Color()),
      uTop: this.uH.uTop,
      uHor: this.uH.uHor,
      uFys: this.uH.uFys,
      uNight: this.u.uNight,
      uDaek: v(0.4),
      uBase: v(1.3),
      uTyk: v(1.5),
      uSeed: v(3),
      uSloer: v(0.6),
      uNed: v(0.2),
      uAlto: v(0),
      uTaet: v(34),
    };
    this.uN = { uT: this.u.uTime, uK: { value: 1 } };
    const pas = (fs, uniforms) =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VS,
        fragmentShader: HOVED + fs,
        uniforms,
        depthTest: false,
        depthWrite: false,
        blending: NoBlending,
      });
    this.mGennem = pas(GENNEM, { uMie: this.uA.uMie });
    this.mRunder = pas(RUNDER, this.uA);
    this.mHim = pas(HIM, this.uH);
    this.mSky = pas(SKYER, { ...this.uS });
    this.mNord = pas(NORD, this.uN);
    this.mSkykort = pas(SKYKORT, { tN: this.uS.tN, uDaek: this.uS.uDaek, uSeed: this.uS.uSeed });
    this.cam = new Camera();
    this.s = new Scene();
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.q = new Mesh(g);
    this.q.frustumCulled = false;
    this.s.add(this.q);
    this.#rum(pas, lille ? 64 : 96);
    this.mesh = new Mesh(
      new SphereGeometry(1, 48, 24),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false, // himlen ligger helt bagerst (p.xyww) og tegnes til sidst, så den kun bliver regnet ud dér, hvor der er himmel at se
        fog: false,
        uniforms: this.u,
        vertexShader:
          'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
        fragmentShader: `layout(location = 1) out highp vec4 gAux; varying vec3 vD; uniform vec3 uSunC, uSun; uniform float uTime, uNight, uSkive; uniform sampler2D uDome, uNord, uHim;
          ${KUPPEL}
          float h3(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
          vec3 stjerner(vec3 d, float n, float gr){ // små skiver i et net på himlen, med hver sin størrelse, farve og blinken
            vec3 q = d * n, i = floor(q), c = vec3(0.0); float r = h3(i); if (r < gr) return c; vec3 o = vec3(h3(i + 3.1), h3(i + 7.7), h3(i + 13.3)) * 0.6 + 0.2; float a = length(q - i - o), s = fract(r * 731.3);
            return mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.84, 0.66), step(0.72, fract(r * 91.7))) * smoothstep(0.16 + 0.12 * s, 0.0, a) * (0.25 + 1.9 * s * s * s) * (0.82 + 0.18 * sin(uTime * (2.0 + 5.0 * s) + s * 40.0)); }
          void main(){
            vec3 d = normalize(vD); vec2 q = kuppel(d); vec4 k = textureLod(uDome, q, 0.0);
            vec3 c = textureLod(uHim, q, 0.0).rgb, lys = vec3(0.0); float sd = max(dot(d, uSun), 0.0);
            if (uNight > 0.5) {
              lys += (stjerner(d, 210.0, 0.984) * 0.9 + stjerner(d.zxy, 330.0, 0.978) * 0.42 + stjerner(d.yzx, 90.0, 0.993) * 1.8) * smoothstep(0.02, 0.22, d.y);
              float m = smoothstep(0.99955, 0.99965, sd); vec3 u = normalize(cross(uSun, vec3(0.0, 1.0, 0.0))), v = cross(u, uSun); vec2 e = vec2(dot(d, u), dot(d, v)) * 34.0;
              lys = mix(lys, vec3(0.92, 0.96, 1.05) * (1.5 - 0.55 * smoothstep(0.35, 0.65, h3(floor(vec3(e * 3.0, 1.0))) * 0.35 + 0.5 * sin(e.x * 5.0 + 1.0) * sin(e.y * 6.0) + 0.3)), m) + vec3(0.5, 0.62, 0.9) * pow(sd, 1400.0) * 0.5;
              lys += texture2D(uNord, q).rgb;
            } else lys += uSunC * uSkive * (smoothstep(0.999975, 0.999992, sd) * 90.0 + pow(sd, 9000.0) * 5.0 + pow(sd, 900.0) * 0.5);
            c = (c + lys) * k.a + k.rgb;
            gl_FragColor = vec4(c, 1.0); gAux = vec4(0.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
  }
  #koer(m, til, lag = 0) {
    const r = this.r,
      gl = r.getRenderTarget();
    this.q.material = m;
    r.setRenderTarget(til, lag);
    r.render(this.s, this.cam);
    r.setRenderTarget(gl);
  }
  /** Støjen til skyerne: n x n x n punkter, regnet lag for lag. */
  #rum(pas, n) {
    const t = (this.rum = new WebGL3DRenderTarget(n, n, n, {
      type: UnsignedByteType,
      format: RGBAFormat,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
    }));
    t.texture.wrapS = t.texture.wrapT = t.texture.wrapR = RepeatWrapping;
    const m = pas(RUM, { uZ: { value: 0 } });
    for (let i = 0; i < n; i++) {
      m.uniforms.uZ.value = (i + 0.5) / n;
      this.#koer(m, t, i);
    }
    m.dispose();
    this.uS.tN.value = t.texture;
  }
  /** Ny lysstemning: himlen og skyerne regnes forfra. T.lys = solens farve ved pisten gange dens styrke. */
  setTime(T, dir) {
    const u = this.u,
      s = this.uS,
      h = this.uH;
    h.uTop.value.setRGB(...(T.top ?? [0, 0, 0]));
    h.uHor.value.setRGB(...(T.hor ?? [0, 0, 0]));
    h.uFys.value = T.E ? 1 : 0;
    h.uE.value = T.E ?? 1;
    h.uDis.value = T.dis ?? 0.3;
    this.uA.uMie.value = T.mie ?? 1;
    u.uSunC.value.setRGB(...T.sun);
    u.uSun.value.copy(dir);
    u.uNight.value = T.night && !T.lampe ? 1 : 0; // over byen er der skyer for stjerner og måne
    u.uSkive.value = T.snow || T.lampe ? 0 : 1;
    s.uSol.value.setRGB(...(T.skySol ?? T.sun)).multiplyScalar(T.skyLys ?? T.si ?? 1);
    s.uDaek.value = T.skyer ?? 0.4;
    s.uBase.value = T.skyBase ?? 1.3;
    s.uTyk.value = T.skyTyk ?? 1.4;
    s.uSeed.value = T.skySeed ?? 3;
    s.uSloer.value = T.slør ?? 0.5;
    s.uNed.value = T.skyNed ?? 0.06;
    s.uAlto.value = T.makrel ?? 0;
    s.uTaet.value = T.skyTæt ?? 34;
    h.uBaelte.value.setRGB(...(T.bælte ?? [0, 0, 0]));
    h.uMat.value = T.mat ?? 0;
    this.uN.uK.value = T.nord ?? 0;
    this.#koer(this.mGennem, this.gennem);
    this.#koer(this.mRunder, this.runder);
    this.#koer(this.mHim, this.him);
    this.#koer(this.mSky, this.dome);
    this.#koer(this.mNord, this.nord);
    this.#koer(this.mSkykort, this.skykort);
    SKYER_PAA.uSky.value = this.skykort.texture;
    SKYER_PAA.uSkyK.value = T.skySkygge ?? 0;
    SKYER_PAA.uSkyS.value.setRGB(...T.sun).multiplyScalar(T.si);
  }
  update(t) {
    this.u.uTime.value = t;
    SKYER_PAA.uSkyO.value.set((t * 0.0021) % 1, (t * 0.0009) % 1); // ca. 6 m i sekundet
    if (this.uN.uK.value > 0) this.#koer(this.mNord, this.nord);
  }
}

/**
 * Skyernes skygger, der driver hen over bakke, skov og rytter. De ganges på det færdige billede sammen med skyggen i krogene (ao.js), for dér er det kendt, hvor stor en del af lyset der kommer fra himlen.
 * Så koster de ét opslag pr. punkt og ingenting i materialerne. Luften (natur/luftrum.js) bruger det samme kort.
 */
export const SKYER_PAA = {
  uSky: { value: null },
  uSkyK: { value: 0 }, // så meget af solen tager en sky
  uSkyS: { value: new Color() }, // solens farve
  uSkyH: { value: new Color(0.32, 0.45, 0.72) }, // himlens
  uSkyO: { value: new Vector2() }, // så langt er de drevet
};
export const SKYER_GLSL = `uniform sampler2D uSky; uniform highp vec3 uSolR, uSolU; uniform highp vec2 uSkyO; uniform float uSkyK;
float skysol(highp vec3 p){ return 1.0 - uSkyK * (1.0 - textureLod(uSky, vec2(dot(p, uSolR), dot(p, uSolU)) * ${(1 / 2600).toFixed(8)} + uSkyO, 0.0).r); }`;

/** Himlens kuppel med skyer, til det, der spejler skarpt (glasset i briller.js). Resten af scenen nøjes med det slørede lys fra den. */
export const KUPLER = { uLDome: { value: null } };

/** Luften mellem kameraet og fjeldene: tættest i dalen, og varm og lysende ind mod solen. Deles af alle materialer i scenen. */
export const LUFT = {
  uLHim: { value: null }, // himlen uden skyer: disen har samme farve som himlen lige over fjeldene i den retning
  uLBeta: { value: new Vector3() }, // så meget af hver farve forsvinder pr. meter. Blåt spredes mest, så fjerne fjelde bliver blå
  uLB: { value: 0.0016 },
  uLH: { value: 0 },
  uLSol: { value: new Vector3(0, 1, 0) },
  uLSolC: { value: new Vector3(1, 1, 1) },
  uLGen: { value: new Vector3() }, // sneens genskin på rytteren, når bakken omkring ham er mere eller mindre solbeskinnet end bakken i snit
};
const LYS = ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= gSol;',
);
if (!LYS.includes('gSol'))
  throw new Error('three har ændret lights_fragment_begin: solens skygger skal sættes ind igen');
// Lysmasterne om natten (natur/luftrum-lamper.js). Rytteren får de to stærkeste hver for sig og resten som ét lys, og hans egne arme og ben skygger for ham selv
const LAMPER_RYTTER = `if (uLaT > 0.5) {
    vec3 lN = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz);
    for (int i = 0; i < 3; i++) {
      if (uLaP[i].w <= 0.0) continue; highp vec3 o = uLaP[i].xyz - gP;
      directLight.direction = normalize((viewMatrix * vec4(o, 0.0)).xyz); directLight.color = uLaF * (uLaP[i].w / dot(o, o) * (uLaV[i] < 0.0 ? 1.0 : laSkygge(int(uLaV[i] + 0.5), gP + lN * 0.018)));
      RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    }
    reflectedLight.indirectDiffuse += uLaOp * (0.5 - 0.5 * (vec4(normal, 0.0) * viewMatrix).y) * diffuseColor.rgb;
  }`,
  // alt andet slår lyset op i hjørnerne og regner med ét samlet lys
  LAMPER_TING = `{
    float lS = length(vLampe);
    if (lS > 1e-6) {
      directLight.direction = normalize((viewMatrix * vec4(vLampe, 0.0)).xyz); directLight.color = uLaF * lS;
      RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      reflectedLight.indirectDiffuse += uLaF * (max(vLampe.y, 0.0) * 0.27 * (0.5 - 0.5 * (vec4(normal, 0.0) * viewMatrix).y)) * diffuseColor.rgb;
    }
  }`;
/**
 * Alt, hvad materialerne i scenen har til fælles: solens skygger, luften foran og et ekstra billede til filmen (post.js):
 * gAux.r = hvor stor en del af lyset der kommer fra himlen (kun den del dæmpes i kroge), g = er det rytteren?, b = glimt i sneen, a = hvor lys er fladen?
 * På tøjet er g 0,55-0,95 og fortæller, hvor lyst stoffet er. b og a er så, hvor langt det har flyttet sig på skærmen siden forrige billede (krop.js).
 * rytter = true for ens egen, eller et udtryk i shaderen: de andre spillere har hver deres nummer i masken (anden.js).
 */
export function luft(m, rytter = false) {
  if (!m || m.userData.luft || !m.isMeshStandardMaterial) return m;
  m.userData.luft = true;
  const f = m.onBeforeCompile,
    egen = rytter === true,
    sne = !!m.defines?.SNELAMPE, // sneen har lampernes lys i et kort (snow.js)
    key = `luft ${rytter}|` + (Object.hasOwn(m, 'customProgramCacheKey') ? m.customProgramCacheKey() : f.toString());
  m.onBeforeCompile = function (s, r) {
    f.call(this, s, r);
    Object.assign(s.uniforms, LUFT, SKYGGE, LAMPER);
    const ting = !egen && !sne && !key.endsWith('|fjeld') && s.vertexShader.includes('#include <project_vertex>');
    if (ting) {
      const tynd = !!m.defines?.TYND;
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\n${LAMPEFELT_GLSL}\nvarying vec3 vLampe;${tynd ? ' attribute float aTynd; uniform float uLaPix; float gTynd = 1.0;' : ''}`,
        )
        .replace('#include <begin_vertex>', `#include <begin_vertex>${tynd ? TYND_GLSL : ''}`)
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>\n{ highp vec3 lP = cameraPosition + (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz; vLampe = lampefelt(lP${key.endsWith('|trae-naer') ? ', lP.y - instanceMatrix[3].y' : ''})${tynd ? ' * gTynd' : ''}; }`,
        );
    }
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `layout(location = 1) out highp vec4 gAux;
#include <common>
uniform sampler2D uLHim; uniform vec3 uLBeta, uLSol, uLSolC, uLGen; uniform float uLB, uLH; float gAmb = 0.0, gSol = 1.0, GLIMT = 0.0;
${KUPPEL}
${SKYGGE_GLSL}
${egen || sne ? LAMPESKYGGE_GLSL : ''}${sne ? LAMPE_GLSL + LAMPESNE_GLSL : ''}${egen ? 'uniform highp vec4 uLaP[3]; uniform float uLaV[3], uLaMaane; uniform vec3 uLaOp;' : ''}${ting ? 'uniform vec3 uLaF; varying vec3 vLampe;' : ''}`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        `vec3 gP = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
  #ifndef EGEN_SOL
  gSol = solSkygge(gP, normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz));
  ${egen ? 'if (uLaT > 0.5 && uLaMaane >= 0.0) gSol = min(gSol, laSkygge(int(uLaMaane + 0.5), gP + normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz) * 0.018)); // om natten ligger månens skygge ved siden af lampernes' : ''}
  #endif
  ${LYS}
  ${rytter ? 'reflectedLight.indirectDiffuse += uLGen * (0.5 - 0.5 * (vec4(normal, 0.0) * viewMatrix).y) * diffuseColor.rgb;' : ''}
  ${egen ? LAMPER_RYTTER : ting ? LAMPER_TING : ''}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `gAmb = dot(reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular, vec3(0.3, 0.6, 0.1));
  #include <opaque_fragment>`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
      { vec3 wd = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz; float fd = length(wd); wd /= max(fd, 1e-4);
        float a = clamp((cameraPosition.y - uLH) * uLB, -1.0, 6.0), k = clamp(wd.y * fd * uLB, -6.0, 12.0), od = fd * exp(-a) * (abs(k) < 1e-3 ? 1.0 : (1.0 - exp(-k)) / k); vec3 f = 1.0 - exp(-uLBeta * od);
        vec3 c = textureLod(uLHim, kuppel(normalize(vec3(wd.x, max(wd.y, 0.0) + 0.02, wd.z))), 0.0).rgb;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, c, f); gAmb *= 1.0 - f.g; }
      #endif
      `,
      )
      .replace(
        '#include <dithering_fragment>',
        `gAux = vec4(clamp(gAmb / max(dot(gl_FragColor.rgb, vec3(0.3, 0.6, 0.1)), 1e-4), 0.0, 1.0), ${rytter === true ? '1.0' : rytter || '0.0'}, clamp(GLIMT, 0.0, 1.0), ${m.transparent ? 'gl_FragColor.a' : 'dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))'});${BEV_SKRIV}`,
      );
  };
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
  return m;
}
