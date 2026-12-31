/**
 * Skygge i kroge (ambient occlusion): hvor meget af himlen kan hvert punkt se?
 * Himlens lys kan ikke nå ind under skiene, ned i folderne på bukserne eller ind mellem afsættene. Uden det ser alting ud, som om det svæver.
 * Regnes ud fra dybden i halv størrelse, renses for støj og ganges kun på den del af lyset, der kommer fra himlen (gAux.r fra luft() i himmel.js).
 */
const LIN = `uniform vec4 uP; float lin(float d){ return uP.z * uP.w / (uP.w - d * (uP.w - uP.z)); }`;

/** Afstanden i halv størrelse og endnu mindre. Kroge langt fra punktet slås op i de små udgaver, for det er spredte opslag, der koster. */
export const AO_DYB = `uniform highp sampler2D tD;
${LIN}
void main(){ ud = vec4(min(lin(textureLod(tD, uv, 0.0).r), 900.0), 0.0, 0.0, 1.0); }`;

export const AO = `uniform highp sampler2D tD, tL; uniform vec2 uSz; uniform float uFase, uPix, uR;
${LIN}
vec3 sted(vec2 p){ float z = lin(textureLod(tD, p, 0.0).r); return vec3((p * 2.0 - 1.0) * uP.xy * z, -z); }
vec3 groft(vec2 p, float l){ float z = textureLod(tL, p, l).r; return vec3((p * 2.0 - 1.0) * uP.xy * z, -z); }
void main(){
  float d = textureLod(tD, uv, 0.0).r, z = lin(d); if (d >= 0.99999 || z > 160.0) { ud = vec4(1.0, z, 0.0, 1.0); return; }
  vec2 px = 1.0 / uSz; vec3 P = sted(uv), l = P - sted(uv - vec2(px.x, 0.0)), r = sted(uv + vec2(px.x, 0.0)) - P, b = P - sted(uv - vec2(0.0, px.y)), t = sted(uv + vec2(0.0, px.y)) - P;
  vec3 N = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t)), V = normalize(-P);
  P += N * z * 0.0012;
  float rad = min(uPix * uR / z, uSz.y * 0.24); if (rad < 2.0) { ud = vec4(1.0, z, 0.0, 1.0); return; }
  float n1 = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uFase, vec2(0.06711056, 0.00583715)))), n2 = fract(sin(dot(gl_FragCoord.xy + uFase * 3.7, vec2(12.9898, 78.233))) * 43758.5453), vis = 0.0;
  { // én retning pr. punkt pr. billede. Rensningen og udjævningen over tid samler resten
    float phi = n1 * 3.1415927; vec2 om = vec2(cos(phi), sin(phi)); vec3 D = vec3(om, 0.0), O = D - dot(D, V) * V, A = normalize(cross(O, V)), Q = N - A * dot(N, A);
    float pl = max(length(Q), 1e-4), cn = clamp(dot(Q, V) / pl, 0.0, 1.0), n = sign(dot(O, Q)) * acos(cn), h0 = cos(n + 1.5707963), h1 = cos(n - 1.5707963), b0 = h0, b1 = h1;
    for (int j = 0; j < 5; j++) {
      float q = (float(j) + n2) / 5.0; q = q * q * rad + 1.6; float g = clamp(log2(q) - 4.0, 0.0, 4.0); vec2 o = om * q * px;
      vec3 a = groft(uv + o, g) - P, c = groft(uv - o, g) - P; float la = length(a), lc = length(c);
      h0 = max(h0, mix(b0, dot(a, V) / la, clamp(1.6 - la / uR * 1.6, 0.0, 1.0))); h1 = max(h1, mix(b1, dot(c, V) / lc, clamp(1.6 - lc / uR * 1.6, 0.0, 1.0)));
    }
    float H0 = -acos(clamp(h1, -1.0, 1.0)), H1 = acos(clamp(h0, -1.0, 1.0));
    vis += pl * ((cn + 2.0 * H0 * sin(n) - cos(2.0 * H0 - n)) + (cn + 2.0 * H1 * sin(n) - cos(2.0 * H1 - n))) * 0.25;
  }
  vis = clamp(vis, 0.0, 1.0);
  ud = vec4(mix(vis, 1.0, smoothstep(90.0, 160.0, z)), z, 0.0, 1.0);
}`;

export const AO_RENS = `uniform highp sampler2D tS;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy), mx = textureSize(tS, 0) - 1; vec2 m = texelFetch(tS, p, 0).rg; float s = m.r * 2.0, w = 2.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { if ((x == 0 && y == 0) || abs(x) + abs(y) > 2) continue; vec2 q = texelFetch(tS, clamp(p + ivec2(x, y), ivec2(0), mx), 0).rg; float k = exp(-float(x * x + y * y) * 0.22) * max(0.0, 1.0 - abs(q.g - m.g) / m.g * 30.0); s += q.r * k; w += k; }
  ud = vec4(s / w, m.g, 0.0, 1.0); }`;

/**
 * Ganges ind på scenen. Hvid sne kaster lys videre ind i sine egne kroge, så den bliver mindre mørk end sort stof.
 * Skyernes skygger kommer på samtidig: gAux.r siger, hvor meget af lyset der er himlens, og kun resten, solens, bliver dæmpet. Derfor bliver sneen blå under en sky og ikke bare mørk.
 */
export const AO_PAA = (
  skyer,
) => `uniform highp sampler2D tD, tO; uniform sampler2D tA; uniform float uK; uniform highp mat4 uInv; uniform highp vec3 uKam; uniform vec3 uSkyS, uSkyH;
${LIN}
${skyer}
void main(){
  float d = texelFetch(tD, ivec2(gl_FragCoord.xy), 0).r; if (d >= 0.99999) discard; vec4 a = texelFetch(tA, ivec2(gl_FragCoord.xy), 0); vec3 sky = vec3(1.0);
  if (uSkyK > 0.0) {
    highp vec4 w = uInv * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); vec3 P = w.xyz / w.w; float L = length(P), k = mix(1.0, skysol(uKam + P), mix(0.62, 1.0, smoothstep(60.0, 420.0, L)) * smoothstep(3200.0, 1300.0, L));
    vec3 h = uSkyH * (a.r / max(1.0 - a.r, 0.02) * dot(uSkyS, vec3(0.3, 0.6, 0.1)) / dot(uSkyH, vec3(0.3, 0.6, 0.1))); sky = (uSkyS * k + h) / (uSkyS + h);
  }
  float z = lin(d), s = 0.0, w = 0.0; ivec2 mx = textureSize(tO, 0) - 1; vec2 h = uv * vec2(textureSize(tO, 0)) - 0.5, f = fract(h); ivec2 i = ivec2(floor(h));
  for (int k = 0; k < 4; k++) { ivec2 o = ivec2(k & 1, k >> 1); vec2 q = texelFetch(tO, clamp(i + o, ivec2(0), mx), 0).rg, g = mix(1.0 - f, f, vec2(o)); float v = (g.x * g.y + 0.02) / (0.004 + abs(q.g - z) / z); s += q.r * v; w += v; }
  float o = mix(1.0, s / w, uK);
  // Yderst på rytteren ser den halve størrelse forkert, hvilken vej fladen vender. Så skyggede han for sig selv i en mørk streg hele vejen rundt om omridset
  if (a.g > 0.5) { ivec2 c = ivec2(gl_FragCoord.xy); if (min(min(texelFetch(tA, c + ivec2(2, 0), 0).g, texelFetch(tA, c - ivec2(2, 0), 0).g), min(texelFetch(tA, c + ivec2(0, 2), 0).g, texelFetch(tA, c - ivec2(0, 2), 0).g)) < 0.5) o = mix(o, 1.0, 0.45); }
  float b = (a.g > 0.5 && a.g < 0.97 ? (a.g - 0.55) * 2.5 : a.a) * 0.92, m = max(o, ((o * (2.0404 * b - 0.3324) + (-4.7951 * b + 0.6417)) * o + (2.7552 * b + 0.6903)) * o);
  ud = vec4((1.0 - a.r * (1.0 - pow(vec3(m), vec3(1.12, 1.03, 0.9)))) * sky, 1.0);
}`;
