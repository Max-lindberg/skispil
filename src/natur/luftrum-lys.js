import { LAMPE_GLSL } from './luftrum-lamper.js';

/**
 * Shaderne til lyset i luften (luftrum.js). Synslinjen følges i skridt ud gennem dis og tåge, og i hvert skridt spørges solens skyggekort, om lyset når derhen.
 * Billedet regnes i en fjerdedel af scenens størrelse. Skridtene begynder et nyt tilfældigt sted i hvert billede, og det forrige billede blandes ind, så støjen bliver til en jævn overgang.
 *
 * Det, der gemmes, er ikke farver men mængder: r = lys fra solen (om natten fra lamperne), g = lys fra himlen (om natten fra månen), b = hvor meget der når igennem bagfra, a = afstanden i meter.
 * Farverne lægges først på til sidst i fuld størrelse. Så passer de altid med himlen, og de bliver aldrig trappede.
 */
const FAELLES = `
uniform highp sampler2D tD; uniform highp mat4 uInv, uPrev; uniform highp vec3 uKam, uSolD;
vec3 sted(vec2 p, float z){ vec4 w = uInv * vec4(vec3(p, min(z, 0.999999)) * 2.0 - 1.0, 1.0); return w.xyz / w.w; }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

/** Bakken set oppefra: r = sneens højde i forhold til en skrå plan, g = hvor meget kold luft der samler sig her (lavninger og mellem træerne). */
const FELT = `
uniform highp sampler2D tFelt; uniform highp vec4 uFeltO; uniform highp vec2 uPlan;
vec4 felt(vec2 p){ return textureLod(tFelt, (p - uFeltO.xy) * uFeltO.zw, 0.0); }
float plan(float z){ return uPlan.x + uPlan.y * z; }`;

const TAAGE = `${FELT}
uniform sampler3D tN; uniform vec3 uTaage, uDrift;
// p = stedet i verden. x = tæthed pr. meter, y = højden over sneen
vec2 taethed(vec3 p){
  vec4 F = felt(p.xz); float h = p.y - F.r - plan(p.z), o = max(h, 0.0), k = uTaage.x * exp(-o * 0.030);
  if (uTaage.y > 0.0 && F.g > 0.02 && o < 40.0) { // mellem træerne hænger kulden helt op i kronerne, og nede ved sneen ligger den i totter, der driver
    vec4 n = textureLod(tN, vec3(p.x, p.y * 1.6, p.z) * 0.0125 + uDrift, 0.0); float s = smoothstep(0.50, 0.80, n.r * 0.62 + n.g * 0.38);
    k += uTaage.y * F.g * (exp(-o * 0.09) * (0.16 + 0.34 * s) + exp(-o * 0.42) * s);
  }
  return vec2(k, h);
}`;

/** Så højt over sneen når lampernes rum, og så mange lag har det. */
export const RUMH = 16;
/**
 * Lampernes lys i luften over hele banen, regnet én gang: et rum, der følger bakken, med 1 m mellem lagene. Hoppene skygger, for hver linje til en lampe følges hen over sneen (uSneH).
 * rgb = retningen mod lyset gange styrken, a = hvor meget luften lyser op. Så ved luften, om den lyses op bagfra, og det koster det samme, uanset hvor mange lamper der er.
 */
export const LAMPERUM = `${FELT}${LAMPE_GLSL}
uniform highp sampler2D tMast, uSneH; uniform highp vec4 uSneHO, uRumO; uniform float uLag;
float sne(vec2 p){ return textureLod(uSneH, (p - uSneHO.xy) * uSneHO.zw, 0.0).r; }
void main(){
  vec2 g = uRumO.xy + uv * uRumO.zw; vec3 p = vec3(g.x, felt(g).r + plan(g.y) + uLag, g.y); vec4 s = vec4(0.0); int n = textureSize(tMast, 0).x; // øverst stedet og rækkevidden, nederst retningen og styrken
  for (int i = 0; i < n; i++) {
    vec4 m = texelFetch(tMast, ivec2(i, 0), 0); vec3 d = m.xyz - p; float r2 = dot(d, d); if (r2 > 13456.0) continue;
    vec4 A = texelFetch(tMast, ivec2(i, 1), 0); float r = sqrt(r2), I = lampeI(d / r, r2, m.w, A), fri = 1.0; if (I <= 0.0) continue;
    for (int k = 1; k < 14; k++) { vec3 q = p + d * (float(k) / 14.0); fri = min(fri, smoothstep(-0.5, 0.25, q.y - sne(q.xz) - plan(q.z))); }
    // en lampe, der skal lyse langt, er meget stærkere, men i luften skal den ikke blænde tilsvarende
    s += vec4(d / r, pow(A.w / 1100.0, 0.4) / A.w * 1.4) * I * fri;
  }
  ud = s;
}`;

/** n = skridt. nat = lamper og måne i stedet for sol. skyer = opslaget i skyernes skygger (himmel.js). */
export const GANG = (n, nat, skyer) => `${FAELLES}${TAAGE}${skyer}
uniform sampler2D tFoer; uniform highp sampler2D uSkF; uniform highp mat4 uSkMF; uniform float uFase, uNul, uLangt; uniform highp vec4 uDal, uLuft;
${nat ? 'uniform sampler3D tLamp; uniform highp vec4 uRumO, uNaer[8], uNaerA[8];' : ''}
float hg(float c, float g){ float a = 1.0 - g * g; return a / pow(1.0 + g * g - 2.0 * g * c, 1.5) * 0.0795775; }
// Når solen frem til dette sted i luften?
float sol(vec3 p){ vec3 g = (uSkMF * vec4(p, 1.0)).xyz; vec2 h = abs(g.xy - 0.5); if (max(h.x, h.y) > 0.495) return 1.0; return step(min(g.z, 0.9999), textureLod(uSkF, g.xy, 0.0).r); }
// Så stor en del forsvinder i den almindelige luft på vej hen til t. Samme regnestykke som i luft() (himmel.js)
float disHer(float y, float t){ float a = clamp((uKam.y - uLuft.x) * uLuft.y, -1.0, 6.0), k = clamp(y * t * uLuft.y, -6.0, 12.0); return 1.0 - exp(-uLuft.z * t * exp(-a) * (abs(k) < 1e-3 ? 1.0 : (1.0 - exp(-k)) / k)); }
// Overfladen af tågen i dalen: store, langsomme bølger og små totter
float dynge(vec2 p){ return (textureLod(tN, vec3(p * 0.00042, 0.2) + uDrift.xzy * 0.05, 0.0).r - 0.6) * 2.0 + (textureLod(tN, vec3(p * 0.0019, 0.6) - uDrift.xzy * 0.09, 0.0).g - 0.5) * 1.3 + (textureLod(tN, vec3(p * 0.0061, 0.1), 0.0).g - 0.5) * 0.8; }
void main(){
  float d = textureLod(tD, uv, 0.0).r; vec3 P = sted(uv, d); float L = length(P); vec3 D = P / L; if (d >= 0.99999) L = 20000.0;
  // hvor var det her i forrige billede?
  vec4 f = vec4(0.0); float gem = 0.0;
  { float r = min(L, 220.0); vec4 q = uPrev * vec4(D * r, 1.0); vec2 v = q.xy / q.w * 0.5 + 0.5; if (uNul < 0.5 && q.w > 0.0 && v.x > 0.0 && v.y > 0.0 && v.x < 1.0 && v.y < 1.0) { f = textureLod(tFoer, v, 0.0); gem = 1.0 - smoothstep(0.04, 0.14, abs(f.a - min(L, 9000.0)) / min(L, 9000.0)); } }
  float j = fract(ign(gl_FragCoord.xy) + uFase), c = dot(D, uSolD), fr = mix(hg(c, 0.84), hg(c, 0.30), 0.45);
  float R = min(L, uLangt), S = 0.0, A = 0.0, T = 1.0, t0 = 0.4;
  if (R > t0) for (int i = 0; i < ${n}; i++) {
    float e = (float(i) + 1.0) / ${n}.0, t1 = mix(t0, R, e * e), a0 = float(i) / ${n}.0, s0 = mix(t0, R, a0 * a0), dt = t1 - s0, t = s0 + dt * j;
    vec3 p = uKam + D * t; vec2 k = taethed(p); float a = 1.0 - exp(-k.x * dt);
    ${
      nat
        ? `vec4 E = textureLod(tLamp, vec3((p.xz - uRumO.xy) / uRumO.zw, k.y / ${RUMH}.0), 0.0); S += T * a * E.a * max(1.0 + 1.6 * dot(E.xyz, D) / max(length(E.xyz), 1e-6), 0.0) * 0.0796 * smoothstep(${RUMH}.0, ${RUMH - 5}.0, k.y);
    A += T * a * (sol(p) * fr + 0.012);`
        : 'S += T * a * sol(p) * skysol(p) * fr; A += T * a;'
    }
    T *= 1.0 - a;
  }
  ${
    nat
      ? `// Rimen i luften gløder om selve lampen. Lyset fra et punkt langs en lige linje kan regnes ud på én gang
  for (int i = 0; i < 8; i++) { vec3 o = uNaer[i].xyz - uKam; float b = dot(o, D), h = sqrt(max(dot(o, o) - b * b, 0.03)), l = min(L, 400.0); vec3 q = D * clamp(b, 0.0, l) - o; float s = length(uNaerA[i].xyz), ned = mix(0.5, smoothstep(0.25, 0.95, dot(q / max(length(q), 0.05), -uNaerA[i].xyz / max(s, 0.01))), s); S += (atan((l - b) / h) + atan(b / h)) / h * (0.015 + 0.985 * ned) * exp(-h * 0.06) * uLuft.w * uNaer[i].w; }`
      : ''
  }
  // Tågen nede i dalen. uDal = overfladens højde, tykkelse, tæthed, bølgernes størrelse
  if (uDal.z > 0.0 && D.y < 0.05) {
    float top = uDal.x + uDal.w, ta = D.y < -1e-4 ? max((top - uKam.y) / D.y, 0.0) : (uKam.y < top ? 0.0 : 1e9), tb = min(L, 9500.0);
    if (ta < tb) {
      float b = min(tb, ta + (uDal.y + uDal.w * 2.0) / max(-D.y, 0.02)), dt = (b - ta) / 8.0; vec2 mod = normalize(uSolD.xz) * 130.0;
      for (int i = 0; i < 8; i++) {
        if (T < 0.02) break;
        float t = ta + dt * (float(i) + j); vec3 p = uKam + D * t; float u = dynge(p.xz) * uDal.w, o = uDal.x + u - p.y, a = 1.0 - exp(-uDal.z * smoothstep(-8.0, 34.0, o) * dt); if (a < 1e-4) continue;
        // solen når frem, hvis den næste dynge ikke er højere, og kun de øverste meter lyses helt op
        float luft = disHer(D.y, t), dyb = exp(-max(o, 0.0) * 0.03), ls = dyb * smoothstep(30.0, -14.0, dynge(p.xz + mod) * uDal.w - u - 130.0 * uSolD.y);
        ${nat ? 'A' : 'S'} += T * a * (1.0 - luft) * (fr * 0.5 + 0.10) * (0.12 + 0.88 * ls); A += T * a * mix(0.5 + 0.5 * dyb, 1.0, luft)${nat ? ' * 0.012' : ''}; T *= 1.0 - a;
      }
    }
  }
  vec4 ny = vec4(S, A, T, min(L, 9000.0)); ud = vec4(mix(ny.rgb, f.rgb, gem * 0.92), ny.a);
}`;

/** Lægges oven på scenen. Fire punkter i det lille billede vejes efter, om de ligger lige så langt væk som dette, så luften bag rytteren ikke siver ind over kanten af ham. */
export const LUFT_PAA = (kuppel) => `${FAELLES}${kuppel}
uniform highp sampler2D tS; uniform sampler2D uLHim; uniform vec3 uFSol; uniform vec4 uFHim;
void main(){
  float d = texelFetch(tD, ivec2(gl_FragCoord.xy), 0).r; vec3 P = sted(uv, d); float L = length(P), l = d >= 0.99999 ? 9000.0 : min(L, 9000.0); vec3 D = P / L;
  ivec2 mx = textureSize(tS, 0) - 1; vec2 h = uv * vec2(mx + 1) - 0.5, f = fract(h); ivec2 i = ivec2(floor(h)); vec4 b = textureLod(tS, uv, 0.0); vec3 s = b.rgb; float w = 1.0;
  // De fleste steder ligger de fire lige så langt væk som punktet selv, og så er ét udjævnet opslag det samme
  if (abs(b.a - l) > 0.01 * l) { s = vec3(0.0); w = 0.0; for (int k = 0; k < 4; k++) {
    ivec2 o = ivec2(k & 1, k >> 1); vec4 q = texelFetch(tS, clamp(i + o, ivec2(0), mx), 0); vec2 g = mix(1.0 - f, f, vec2(o)); float v = (g.x * g.y + 0.01) / (0.01 + abs(q.a - l) / l);
    // en tynd mast eller stav rammes måske slet ikke af de fire. Så regnes luften foran den ud som sin del af vejen ud til det, der ligger bagved
    if (q.a > l * 1.04) { float e = pow(max(q.b, 1e-4), l / q.a); q.rg *= (1.0 - e) / max(1.0 - q.b, 1e-4); q.b = e; }
    s += q.rgb * v; w += v;
  } }
  s /= w; vec3 him = textureLod(uLHim, kuppel(normalize(vec3(D.x, max(D.y, 0.0) + 0.03, D.z))), 0.0).rgb;
  vec3 c = uFSol * s.r + mix(uFHim.rgb, him, uFHim.w) * s.g; ud = vec4(c * (1.0 + (ign(gl_FragCoord.xy) - 0.5) * 0.03), s.b);
}`;
