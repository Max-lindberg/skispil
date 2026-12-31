import { HalfFloatType, RGBAFormat, Vector2, Vector3 } from 'three';
import { BEV_LAES, KROP_GLSL } from './krop.js';

/**
 * Rytterens egen bevægelsessløring.
 *
 * Filmen slører verden, fordi kameraet flytter sig, men aldrig ham: kameraet følger ham, og sløret af kameraets fart ville han være ulæselig.
 * Et rigtigt kamera slører dog også det på ham, der bevæger sig: en hånd, der pisker rundt, skiene i et spin og et buksebenen, der blafrer. Uden det stod han knivskarpt klippet ud på en sløret bakke.
 * Derfor regnes farten i forhold til brystet. Brystet, trykket på ryggen og alt andet, der følger det, bliver ved at være skarpt.
 *
 * Tre trin: hvert felt på 4 x 4 punkter finder sin egen fart, hvert felt på 16 x 16 finder den største omkring sig, og i filmen (post.js) kigger et punkt langs den og lægger det sammen, der når hen over det.
 */
const LUKKER = 1 / 250; // sekunder. En fotograf ville vælge det til ski i dagslys
const LANGT = 30; // så mange af scenens punkter må han højst sløres. Det skal være mindre end to felter, ellers kan et punkt ikke nå at se det, der kommer

/** Farten i hvert lille felt: xy = så mange af skærmens punkter det flytter sig, mens lukkeren er åben, z = hvor meget af feltet der er ham. Den hurtigste af fire prøver bestemmer, så en stav ikke falder imellem dem. */
export const FART = (sted) => `${sted}uniform vec2 uJ, uSz, uBryst; uniform float uLuk;
${KROP_GLSL}${BEV_LAES}
void main(){
  ivec2 o = ivec2(gl_FragCoord.xy) * 4, mx = ivec2(uSz) - 1; vec2 b = vec2(0.0); float m = 0.0, l = -1.0;
  for (int k = 0; k < 4; k++) {
    ivec2 q = min(o + ivec2(k & 1, k >> 1) * 2, mx); vec4 a = texelFetch(tA, q, 0); if (a.g < 0.5) continue;
    vec2 v = uBryst;
    if (erStof(a)) v = stofBev(a);
    else { vec2 p = (vec2(q) + 0.5 - uJ) / uSz; vec4 n = uPrev * vec4(foerPaaRytter(sted(p, texelFetch(tD, q, 0).r)), 1.0); if (n.w > 0.0) v = (p - (n.xy / n.w * 0.5 + 0.5)) * uSz; }
    v -= uBryst; m += 0.25; float e = dot(v, v); if (e > l) { l = e; b = v; }
  }
  b *= uLuk; ud = vec4(b * min(1.0, ${LANGT}.0 / max(length(b), 1e-3)), m, 1.0);
}`;

/** Den største fart i nærheden. */
export const FART_OM = `uniform highp sampler2D tF;
void main(){
  ivec2 o = ivec2(gl_FragCoord.xy) * 4 - 4, mx = textureSize(tF, 0) - 1; vec2 b = vec2(0.0); float l = 0.0;
  for (int y = 0; y < 12; y++) for (int x = 0; x < 12; x++) { vec2 v = texelFetch(tF, clamp(o + ivec2(x, y), ivec2(0), mx), 0).xy; float e = dot(v, v); if (e > l) { l = e; b = v; } }
  ud = vec4(b, 0.0, 1.0);
}`;

/** Til filmen. a = punktets farve uden hans egen bevægelse, V = den største fart i nærheden i skærmens punkter, j = støj mellem 0 og 1. */
export const HANS_SLOER = `uniform highp sampler2D tFart, tFartOm; uniform float uFartK;
vec3 hansSloer(vec2 p, vec3 a, float j){
  vec2 V = texture(tFartOm, p).xy * uFartK; float L = length(V); if (L < 1.5) return a;
  vec3 e = texture(tFart, p).xyz, s = vec3(0.0); float le = length(e.xy) * uFartK * step(0.01, e.z);
  for (int i = 0; i < 8; i++) {
    // et sted langs vejen tæller, når det selv når herhen, eller når punktet her selv er flyttet derhen, mens lukkeren var åben
    float t = (float(i) + j) / 8.0 - 0.5, d = abs(t) * 2.0 * L; vec2 z = clamp(p + V * t / uRes, vec2(0.0), vec2(1.0)); vec3 f = texture(tFart, z).xyz;
    s += mix(a, min(texture(tS, z).rgb, vec3(12.0)), smoothstep(-1.0, 1.0, max(length(f.xy) * uFartK * min(1.0, f.z * 2.0), le) - d));
  }
  return s / 8.0;
}
`;

const _a = new Vector3(),
  _b = new Vector3();

export class Sloer {
  /** pas = laver et materiale af en shader, sted = post.js' fælles hjælpere, tid = værdierne fra udjævningen over tid, og film = filmens egne. */
  constructor(pas, sted, tid, film) {
    this.uBryst = { value: new Vector2() };
    this.uLuk = { value: 0 };
    this.mFart = pas(FART(sted), { ...tid, uBryst: this.uBryst, uLuk: this.uLuk });
    this.mOm = pas(FART_OM, { tF: { value: null } });
    this.film = Object.assign(film, { tFart: { value: null }, tFartOm: { value: null }, uFartK: { value: 1 } });
  }
  /** T = laver et billede, a og b = scenens størrelse, w = skærmens bredde */
  byg(T, a, b, w) {
    const o = { type: HalfFloatType, format: RGBAFormat };
    this.fart = T((a + 3) >> 2, (b + 3) >> 2, o);
    this.om = T((a + 15) >> 4, (b + 15) >> 4, o);
    this.film.tFart.value = this.fart.texture;
    this.film.tFartOm.value = this.om.texture;
    this.mOm.uniforms.tF.value = this.fart.texture;
    this.film.uFartK.value = w / a;
    this.sidst = [0, 0, 1, 1]; // det felt, der blev regnet i forrige billede
  }
  slip() {
    this.fart?.dispose();
    this.om?.dispose();
    this.fart = this.om = null;
  }
  /** Brystets egen flytning på skærmen trækkes fra. krop = Krop (krop.js), vp = fra verden om kameraet til skærmen nu, og foer = det samme i forrige billede. felt = det af skærmen, han fylder. */
  regn(koer, krop, kam, vp, foer, dt, styrke, felt) {
    const S = krop.foer,
      F = krop.nu,
      sz = this.mFart.uniforms.uSz.value;
    _a.set(S[14] - kam.x, S[15] - kam.y, S[16] - kam.z).applyMatrix4(vp);
    _b.set(F[14] - kam.x, F[15] - kam.y, F[16] - kam.z).applyMatrix4(foer);
    this.uBryst.value.set((_a.x - _b.x) * 0.5 * sz.x, (_a.y - _b.y) * 0.5 * sz.y);
    const flyttet = Math.hypot(S[14] - F[14], S[15] - F[15], S[16] - F[16]) > 4; // han er sat et andet sted hen og har ikke bevæget sig
    this.uLuk.value = flyttet ? 0 : Math.min(1, LUKKER / dt) * styrke;
    // Kun hvor han er, og hvor han var sidst, så det gamle bliver slettet. Alle andre steder er farten nul
    const { x, y, z, w } = felt,
      [x0, y0, x1, y1] = this.sidst;
    for (const [m, til, luft] of [
      [this.mFart, this.fart, 2],
      [this.mOm, this.om, 3],
    ]) {
      const a = Math.max(0, Math.floor(Math.min(x, x0) * til.width) - luft),
        b = Math.max(0, Math.floor(Math.min(y, y0) * til.height) - luft);
      til.scissorTest = true;
      til.scissor.set(
        a,
        b,
        Math.min(til.width, Math.ceil(Math.max(z, x1) * til.width) + luft) - a,
        Math.min(til.height, Math.ceil(Math.max(w, y1) * til.height) + luft) - b,
      );
      koer(m, til);
    }
    this.sidst = [x, y, z, w];
  }
}
