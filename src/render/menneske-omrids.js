import { Vector3 } from 'three';

/**
 * Rytterens omrids i udjævningen over tid (post.js, TID).
 *
 * Udjævningen samler et punkt af de sidste billeder, og det går godt, så længe punktet kan findes igen. Omridset kan det ikke: når buksebenet blafrer, er det hele tiden et nyt sted på stoffet, der ligger yderst,
 * så det gamle billede passer et halvt til et helt punkt forkert, netop hvor mørkt stof møder lys sne. Kanten blev til en mørk trappe, værst i fart og om natten.
 * Derfor regnes den ud af dette ene billede: masken følges til begge sider, til omridset rykker et trin, og kanten er den lige linje mellem trinnene. Farven på hver side er rytterens egne og sneens egne punkter.
 * Ét billede rammer dog kun kanten på en fjerdedel punkt nær. Når stoffet ikke flytter sig, passer de gamle, og så er det dem, der bestemmer. Ellers sitrer omridset, mens han står stille.
 * Målt mod det samme øjeblik tegnet 64 gange er fejlen i omridset halveret. Det er et pas for sig, og kun i det udsnit, han fylder. Lå det i selve udjævningen, blev den langsommere for hvert punkt på skærmen.
 */
const TRIN = 8; // så langt følges omridset til hver side

export const OMRIDS = `
float rytM(ivec2 q){ return step(0.5, texelFetch(tA, q, 0).g); }
/** Så langt inde i rytteren ligger P, i scenens punkter. -9: der er intet omrids her. */
float omrids(vec2 P, ivec2 i){
  float a = rytM(i + ivec2(-1, -1)), b = rytM(i + ivec2(0, -1)), c = rytM(i + ivec2(1, -1)), d = rytM(i + ivec2(-1, 0)), e = rytM(i), f = rytM(i + ivec2(1, 0)), g = rytM(i + ivec2(-1, 1)), h = rytM(i + ivec2(0, 1)), j = rytM(i + ivec2(1, 1)), alle = a + b + c + d + e + f + g + h + j;
  if (alle < 0.5 || alle > 8.5) return -9.0;
  vec2 G = vec2(c + 2.0 * f + j - a - 2.0 * d - g, g + 2.0 * h + j - a - 2.0 * b - c); bool lod = abs(G.x) >= abs(G.y);
  // T løber langs omridset, og N peger ind i rytteren. A er det yderste punkt sne, og A + N er rytteren
  ivec2 T = lod ? ivec2(0, 1) : ivec2(1, 0), N = lod ? ivec2(G.x < 0.0 ? -1 : 1, 0) : ivec2(0, G.y < 0.0 ? -1 : 1), A = i;
  if (e > 0.5) { A = i - N; if (rytM(A) > 0.5) A -= N; } else if (rytM(i + N) < 0.5) A += N;
  float op = ${TRIN}.0, ned = op, so = 0.0, sn = 0.0;
  for (int t = 1; t <= ${TRIN}; t++) { float u = rytM(A + t * T), v = rytM(A + N + t * T); if (u > 0.5 || v < 0.5) { op = float(t); so = u > 0.5 ? -0.5 : 0.5; break; } }
  for (int t = 1; t <= ${TRIN}; t++) { float u = rytM(A - t * T), v = rytM(A + N - t * T); if (u > 0.5 || v < 0.5) { ned = float(t); sn = u > 0.5 ? -0.5 : 0.5; break; } }
  vec2 q = P - (vec2(A) + 0.5); float halv = (op + ned - 1.0) * 0.5, x = (dot(q, vec2(T)) - (op - ned) * 0.5) / halv, o = x > 0.0 ? so : sn;
  return (dot(q, vec2(N)) - 0.5 - o * min(abs(x), 1.4)) / sqrt(1.0 + o * o / (halv * halv));
}
/** s = det nye billede, h = det gamle, og a = hvor meget det nye vejer. d0 = fra P til midten af punktet i, og fart = så mange punkter har stoffet flyttet sig. */
bool kanten(vec2 P, ivec2 i, vec2 d0, ivec2 mx, float fart, inout vec3 s, inout vec3 h, inout float a){
  if (min(i.x, i.y) < ${TRIN + 3} || min(mx.x - i.x, mx.y - i.y) < ${TRIN + 3}) return false;
  float D = omrids(P, i); if (D < -8.0) return false;
  vec4 r = vec4(0.0), b = r;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { ivec2 q = i + ivec2(x, y); vec2 d = d0 + vec2(x, y); vec4 c = vec4(ycc(tm(texelFetch(tS, q, 0).rgb)), 1.0) * exp(-0.6 * dot(d, d)); float m = rytM(q); r += c * m; b += c * (1.0 - m); }
  if (r.a <= 0.0 || b.a <= 0.0) return false;
  vec3 R = r.rgb / r.a, B = b.rgb / b.a, e = R - B; float k = smoothstep(0.0, 1.0, 0.5 + D * 0.57), g = clamp(dot(h - B, e) / max(dot(e, e), 1e-6), 0.0, 1.0);
  fart = smoothstep(0.08, 0.6, fart); s = mix(B, R, k); h = mix(h, mix(B, R, g), fart); a = mix(a, 0.9, smoothstep(mix(0.4, 0.06, fart), mix(0.8, 0.28, fart), abs(k - g)));
  return true;
}
`;

const _v = new Vector3();
/** Gør udsnittet ud større, så delene i L er med. L = syv tal pr. del, og luft = hvor mange meter der er fra midten af en del til det yderste af den. Falsk, når kameraet sidder på ham. */
function udvid(L, luft, kamera, ud) {
  const e = kamera.projectionMatrix.elements;
  for (let i = 0; i + 6 < L.length; i += 7) {
    _v.set(L[i], L[i + 1], L[i + 2]).applyMatrix4(kamera.matrixWorldInverse);
    const z = -_v.z;
    if (z < 0.6) return false;
    const x = 0.5 + (0.5 * e[0] * _v.x) / z,
      y = 0.5 + (0.5 * e[5] * _v.y) / z,
      a = (0.5 * e[0] * luft) / z,
      b = (0.5 * e[5] * luft) / z;
    ud.x = Math.min(ud.x, x - a);
    ud.y = Math.min(ud.y, y - b);
    ud.z = Math.max(ud.z, x + a);
    ud.w = Math.max(ud.w, y + b);
  }
  return true;
}
/** Det udsnit af skærmen, han fylder: ud = [x0, y0, x1, y1] fra 0 til 1. S og stave = stedet og drejningen af hans dele og af stavene. */
export function udsnit(S, stave, kamera, ud) {
  ud.set(1, 1, 0, 0);
  // 34 cm når ud til det yderste stof, tåen af støvlen og snuden af skien, og en stav er 1,2 meter lang
  if (!udvid(S, 0.34, kamera, ud) || (stave && !udvid(stave, 0.7, kamera, ud))) return ud.set(0, 0, 1, 1);
  ud.x = Math.max(0, ud.x);
  ud.y = Math.max(0, ud.y);
  ud.z = Math.max(ud.x, Math.min(1, ud.z));
  ud.w = Math.max(ud.y, Math.min(1, ud.w));
  return ud;
}
