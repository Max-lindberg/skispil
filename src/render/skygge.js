import {
  DepthTexture,
  DoubleSide,
  FloatType,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  MeshDepthMaterial,
  NearestFilter,
  OrthographicCamera,
  PerspectiveCamera,
  RGBAFormat,
  RGFormat,
  RedFormat,
  Scene,
  ShaderMaterial,
  UnsignedIntType,
  UnsignedShortType,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import { AABEN_GLSL, Aaben } from './aaben.js';

/**
 * Solens skygger. Tre kort, som alle materialer i scenen slår op i (luft() i himmel.js):
 *   fjern    hele banen med skov, master og hop. Tegnes kun, når solen eller banen ændrer sig
 *   nær      64 x 64 m omkring rytteren. Tegnes kun, når han har flyttet sig nogle meter
 *   rytter   4 x 4 m om ham selv. Tegnes for hvert billede, for han er det eneste, der bevæger sig. Om natten deles det i fire: han kaster skygge fra de tre stærkeste af lamperne og månen (natur/luftrum-lamper.js)
 * Før blev ét kort på 52 m tegnet forfra hvert billede, og skoven udenfor havde ingen skygger.
 * Kanten følger afstanden til det, der skygger: skarp ved skiene, blød under en trætop, som i virkeligheden.
 */
const NAER = 64,
  RYT = 4.2;
export const LAG = { fast: 1, rytter: 2, sne: 3 };

export const SKYGGE = {
  uSkN: { value: null },
  uSkF: { value: null },
  uSkR: { value: null },
  uSkMN: { value: new Matrix4() },
  uSkMF: { value: new Matrix4() },
  uSkMR: { value: new Matrix4() },
  uSkDyb: { value: new Vector4(1, 1, 1, 0) }, // kortenes dybde i meter: nær, fjern, rytter. w = støjens fase
  uSkMaal: { value: new Vector4(NAER, 1, 1, RYT) }, // bredder i meter: nær, fjern på de to led, rytter
  uSolR: { value: new Vector3(1, 0, 0) },
  uSolU: { value: new Vector3(0, 0, -1) },
  uSolD: { value: new Vector3(0, 1, 0) },
  uSkFast: { value: null }, // sneen set lige oppefra: R = hvor meget sol der når frem, G = er der en skyggekant i nærheden? B og A = himlen og genskinnet fra sneen i solen (aaben.js)
  uSkFastO: { value: new Vector4(0, 0, 1, 1) }, // hjørnet i meter og 1 / størrelsen
  uSkBlod: { value: 0.016 }, // så meget blødere bliver kanten pr. meter. Solen selv er 0,0093 bred
  uSkLampe: { value: new Vector4(0, 0, 0, 0) }, // Urban film: lyset kommer fra en lampe her i stedet for fra solen. w = afstanden i anden, hvor den er lige så stærk som solen. 0 = det er solen
};

export const SKYGGE_GLSL = `
uniform highp sampler2D uSkN, uSkF, uSkR; uniform highp mat4 uSkMN, uSkMF, uSkMR; uniform highp vec4 uSkDyb, uSkMaal; uniform highp vec3 uSolR, uSolU, uSolD; uniform float uSkBlod; uniform highp vec4 uSkLampe; uniform sampler2D uSkFast; uniform highp vec4 uSkFastO;
const vec2 SKP[8] = vec2[8](vec2(0.250, 0.0), vec2(-0.319, 0.292), vec2(0.049, -0.557), vec2(0.402, 0.525), vec2(-0.739, -0.131), vec2(0.700, -0.445), vec2(-0.234, 0.870), vec2(-0.446, -0.859));
float skStoej(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
// q = stedet i kortet, pm = kortets andel pr. meter, hael = så meget dybere ligger fladen selv pr. meter ud ad de to led
float skKort(highp sampler2D T, vec3 q, vec2 pm, float dyb, vec2 hael, mat2 R, float soeg, float mn, float mx, float bias){
  float zb = 0.0, nb = 0.0;
  for (int i = 0; i < 4; i++) { vec2 o = R * SKP[i * 2 + 1] * soeg; float d = textureLod(T, q.xy + o * pm, 0.0).r, z = q.z + (dot(o, hael) - bias) / dyb; if (d < min(z, 0.9999)) { zb += z - d; nb += 1.0; } }
  if (nb < 0.5) return 1.0;
  float w = clamp(zb / nb * dyb * uSkBlod, mn, mx), s = 0.0;
  for (int i = 0; i < 8; i++) { vec2 o = R * SKP[i] * w; s += step(min(q.z + (dot(o, hael) - bias) / dyb, 0.9999), textureLod(T, q.xy + o * pm, 0.0).r); }
  return s * 0.125;
}
mat2 skDrej(){ float a = 6.2831853 * fract(skStoej(gl_FragCoord.xy) + uSkDyb.w), c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
vec2 skHael(vec3 N){ return clamp(vec2(dot(N, uSolR), dot(N, uSolU)) / max(dot(N, uSolD), 0.12), -4.0, 4.0); }
float skRytter(vec3 P, vec3 N, float lys){
  vec3 r = (uSkMR * vec4(P + N * 0.011, 1.0)).xyz; vec2 e = abs(r.xy - 0.5); if (max(e.x, e.y) >= 0.5 || r.z <= 0.0 || lys <= 0.0) return lys;
  return min(lys, skKort(uSkR, r, vec2(1.0 / uSkMaal.w), uSkDyb.z, skHael(N), skDrej(), clamp((r.z - 0.5) * uSkDyb.z * 0.02, 0.025, 0.3), 0.009, 0.5, 0.008));
}
float skLampe(vec3 P){ if (uSkLampe.w <= 0.0) return 1.0; vec3 v = P - uSkLampe.xyz; float d = max(dot(v, v), 1.0); return min(uSkLampe.w / d, 7.0) * smoothstep(-0.05, 0.5, -dot(v, uSolD) / sqrt(d)); }
float solSkygge(vec3 P, vec3 N){
  if (dot(N, uSolD) < -0.3) return 0.0;
  vec2 hael = skHael(N); float lys = 1.0; mat2 R = skDrej();
  vec3 q = (uSkMN * vec4(P + N * 0.02, 1.0)).xyz; vec2 k = abs(q.xy - 0.5); float ud = max(k.x, k.y);
  if (ud < 0.49) lys = skKort(uSkN, q, vec2(1.0 / uSkMaal.x), uSkDyb.x, hael, R, 0.16, 0.018, 0.5, 0.025);
  float f = smoothstep(0.43, 0.485, ud);
  if (f > 0.0 && uSkLampe.w <= 0.0) {
    vec3 g = (uSkMF * vec4(P + N * 0.1, 1.0)).xyz; vec2 h = abs(g.xy - 0.5); float kant = max(h.x, h.y);
    lys = mix(lys, kant < 0.495 ? skKort(uSkF, g, 1.0 / uSkMaal.yz, uSkDyb.y, hael, R, 0.3, 0.09, 0.6, 0.12) : 1.0, f);
  }
  return skRytter(P, N, lys) * skLampe(P);
}
${AABEN_GLSL}
// Til sneen: det meste ligger helt i sol eller helt i skygge, og det står i det bagte kort. Kun ved en skyggekant tæt på skal de store kort slås op.
float sneSkygge(vec3 P, vec3 N, float afst){
  vec2 u = (P.xz - uSkFastO.xy) * uSkFastO.zw;
  if (u.x > 0.0 && u.y > 0.0 && u.x < 1.0 && u.y < 1.0) { vec4 m = textureLod(uSkFast, u, 0.0); gAaben = m.ba; if (N.y > 0.45 && (m.g < 0.02 || afst > 26.0)) return skRytter(P, N, m.r); }
  return solSkygge(P, N);
}
// Til ting langt væk: ét opslag. Udjævningen over tid gør kanten blød
float skyggeEn(vec3 P){ if (uSkLampe.w > 0.0) return skLampe(P); vec3 g = (uSkMF * vec4(P, 1.0)).xyz; vec2 h = abs(g.xy - 0.5); if (max(h.x, h.y) > 0.495) return 1.0; float a = 6.2831853 * fract(skStoej(gl_FragCoord.xy) + uSkDyb.w); return step(min(g.z, 0.9999), textureLod(uSkF, g.xy + vec2(cos(a), sin(a)) * 0.3 / uSkMaal.yz, 0.0).r); }
`;

// Bager sneens faste skygger: mange opslag pr. punkt, for det sker kun, når solen eller banen ændrer sig
const BAG = `${SKYGGE_GLSL} varying vec3 vP, vN;
vec2 vifte(float i, float n){ float a = i * 2.3999632, r = sqrt((i + 0.5) / n); return vec2(cos(a), sin(a)) * r; }
void main(){
  vec3 N = normalize(vN); vec2 hael = skHael(N), pm = 1.0 / uSkMaal.yz; vec3 g = (uSkMF * vec4(vP + N * 0.1, 1.0)).xyz; float zb = 0.0, nb = 0.0, mn = 1.0, mx = 0.0, s = 0.0;
  for (int i = 0; i < 40; i++) { vec2 o = vifte(float(i), 40.0) * 1.1; float z = g.z + (dot(o, hael) - 0.12) / uSkDyb.y, d = textureLod(uSkF, g.xy + o * pm, 0.0).r, l = step(min(z, 0.9999), d); mn = min(mn, l); mx = max(mx, l); if (l < 0.5 && dot(o, o) < 0.16) { zb += z - d; nb += 1.0; } }
  float w = nb > 0.0 ? clamp(zb / nb * uSkDyb.y * uSkBlod, 0.08, 0.6) : 0.1;
  for (int i = 0; i < 32; i++) { vec2 o = vifte(float(i), 32.0) * w; s += step(min(g.z + (dot(o, hael) - 0.12) / uSkDyb.y, 0.9999), textureLod(uSkF, g.xy + o * pm, 0.0).r); }
  gl_FragColor = vec4(dot(N, uSolD) < -0.1 ? 0.0 : s / 32.0, mx - mn, 0.0, 1.0);
}`;

const V = () => new Vector3(),
  INTET = new Matrix4().set(0, 0, 0, 5, 0, 0, 0, 5, 0, 0, 0, 0.5, 0, 0, 0, 1), // et sted uden for kortet
  HALV = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
export class Skygger {
  /** side = det nære korts side i punkter */
  constructor(renderer, scene, side = 4096) {
    this.r = renderer;
    this.scene = scene;
    this.lille = side < 4096;
    const T = (w, h, type) => {
      const d = new DepthTexture(w, h, type);
      d.minFilter = d.magFilter = NearestFilter;
      return new WebGLRenderTarget(w, h, {
        format: RedFormat,
        minFilter: NearestFilter,
        magFilter: NearestFilter,
        generateMipmaps: false,
        depthTexture: d,
      });
    };
    this.T = T;
    this.naer = T(side, side, UnsignedIntType);
    this.ryt = T(side / 2, side / 2, UnsignedShortType);
    this.cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mat = new MeshDepthMaterial({ side: DoubleSide });
    this.mat.colorWrite = false;
    this.lampe = new PerspectiveCamera();
    this.rytS = new Scene();
    this.rytS.overrideMaterial = this.mat;
    this.nat = null; // sættes af natur/luftrum-lamper.js: hvem kaster rytterens skygge lige nu?
    this.bag = new ShaderMaterial({
      uniforms: SKYGGE,
      vertexShader:
        'varying vec3 vP, vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: BAG,
      side: DoubleSide,
    });
    this.c = V().set(1e9, 0, 0); // midten af det nære kort
    this.fjernGammel = this.naerGammel = true;
    this.saer = []; // ting med et eget dybdemateriale (nåle med huller)
    this.n = 0;
    SKYGGE.uSkN.value = this.naer.depthTexture;
    SKYGGE.uSkR.value = this.ryt.depthTexture;
  }
  /** Ny retning mod solen. `U` peger ned ad bakken, set fra solen, så banens længde ligger langs kortets side. */
  sol(dir, lampe = false, nat = false) {
    this.erNat = nat;
    const D = SKYGGE.uSolD.value.copy(dir),
      U = SKYGGE.uSolU.value.set(0, 0, -1);
    U.addScaledVector(D, -U.dot(D)).normalize();
    SKYGGE.uSolR.value.crossVectors(U, D).normalize();
    this.naerGammel = true;
    // en lampe flytter sig hele tiden i forhold til rytteren og når kun de nærmeste meter, så dér bruges hverken det fjerne eller det bagte kort
    if (lampe) SKYGGE.uSkFastO.value.set(0, 0, 0, 0);
    else this.fjernGammel = true;
  }
  /** Ny bane. hjoerner = punkter, som det fjerne kort skal dække. sne = sneens materialer, felt = [x0, x1, z0, z1] med den sne, der får bagte skygger. */
  bane(course, hjoerner, sne, felt) {
    this.hj = hjoerner;
    this.felt = felt;
    this.saer = [];
    this.sneNet = [];
    course.traverse((o) => {
      this.med(o);
      if (!sne.includes(o.material)) return;
      o.layers.enable(LAG.sne);
      this.sneNet.push(o);
    });
    this.fjernGammel = this.naerGammel = true;
  }
  /** Skal denne ting kaste skygge fra de faste kort? */
  med(o, lag = LAG.fast) {
    if (!o.castShadow) return;
    o.layers.enable(lag);
    if (o.userData.dybde) this.saer.push(o);
  }
  /** En scene med rytteren alene. Ellers skal der ledes gennem hele banens ting for at finde ham, og det er det meste af, hvad hans skygge koster. */
  #kunRytter() {
    const s = this.scene,
      lod = s.userData.rytterLod;
    if (!lod || lod !== this.rLod) {
      this.rLod = lod;
      this.rytS.children = s.children.filter((o) => {
        let ja = false;
        o.traverse((q) => (ja ||= !!q.isMesh && q.layers.isEnabled(LAG.rytter)));
        return ja;
      });
    }
    return this.rytS;
  }
  /** Tegner dybden set fra kameraet c. Rytteren har grovere udgaver af sine dele til det, og nåle har huller. */
  #dybde(til, lag, c) {
    const r = this.r,
      ryt = lag === LAG.rytter,
      s = ryt ? this.#kunRytter() : this.scene,
      foer = r.getRenderTarget(),
      env = s.environment,
      saer = ryt ? (this.scene.userData.rytterLod ?? []) : this.saer;
    c.layers.set(lag);
    for (const o of saer) {
      const q = o.userData;
      q.lys = [o.material, o.geometry];
      if (q.dybde) o.material = q.dybde;
      if (q.fjern) o.geometry = q.fjern;
    }
    s.overrideMaterial = this.mat;
    s.environment = null;
    r.setRenderTarget(til);
    r.render(s, c);
    if (!ryt) s.overrideMaterial = null;
    s.environment = env;
    for (const o of saer) [o.material, o.geometry] = o.userData.lys;
    r.setRenderTarget(foer);
  }
  #tegn(til, lag, C, w, h, dyb, M) {
    const { uSolD, uSolU, uSolR } = SKYGGE,
      D = uSolD.value,
      U = uSolU.value,
      R = uSolR.value,
      c = this.cam;
    c.left = -w / 2;
    c.right = w / 2;
    c.top = h / 2;
    c.bottom = -h / 2;
    c.near = 0;
    c.far = dyb;
    c.updateProjectionMatrix();
    c.position.copy(C).addScaledVector(D, dyb / 2);
    c.up.copy(U);
    c.lookAt(C);
    c.updateMatrixWorld();
    // fra verden til kortet: 0-1 på alle tre led
    M.set(
      R.x / w,
      R.y / w,
      R.z / w,
      0.5 - R.dot(C) / w,
      U.x / h,
      U.y / h,
      U.z / h,
      0.5 - U.dot(C) / h,
      -D.x / dyb,
      -D.y / dyb,
      -D.z / dyb,
      0.5 + D.dot(C) / dyb,
      0,
      0,
      0,
      1,
    );
    this.#dybde(til, lag, c);
  }
  /** Rytterens skygger om natten, hver i sin fjerdedel af hans kort. En lampe står tæt på, så skyggen bliver større, jo længere væk den falder. */
  #natRytter(p, { uLaM, uLaS, uLaK }) {
    const r = this.r,
      t = this.ryt,
      side = t.width / 2,
      foer = r.getRenderTarget(),
      auto = r.autoClear,
      c = this.lampe;
    SKYGGE.uSkMR.value.copy(INTET);
    r.setRenderTarget(t);
    r.clear();
    r.autoClear = false;
    for (let i = 0; i < uLaK.value.length; i++) {
      if (!(uLaK.value[i].x > 0)) continue;
      const l = uLaS.value[i],
        M = uLaM.value[i];
      t.viewport.set((i & 1) * side, (i >> 1) * side, side, side);
      if (l.w) {
        const d = c.position.set(l.x, l.y, l.z).distanceTo(p);
        c.fov = (360 / Math.PI) * Math.atan(RYT / 2 / d);
        c.near = Math.max(0.3, d - 3);
        c.far = d + 3;
        c.up.set(0, 0, 1);
        c.lookAt(p);
        c.updateProjectionMatrix();
        c.updateMatrixWorld();
        M.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).premultiply(HALV);
        this.#dybde(t, LAG.rytter, c);
      } else this.#tegn(t, LAG.rytter, this.#hel(_p.copy(p), RYT / side, _q), RYT, RYT, 6, M);
    }
    t.viewport.set(0, 0, t.width, t.height);
    r.autoClear = auto;
    r.setRenderTarget(foer);
  }
  /** Skyder et punkt hen i hele billedpunkter, så kanterne ikke kravler, når kortet flytter sig. */
  #hel(p, tex, ud) {
    const { uSolD, uSolU, uSolR } = SKYGGE,
      a = Math.round(p.dot(uSolR.value) / tex) * tex,
      b = Math.round(p.dot(uSolU.value) / tex) * tex;
    return ud
      .copy(uSolR.value)
      .multiplyScalar(a)
      .addScaledVector(uSolU.value, b)
      .addScaledVector(uSolD.value, p.dot(uSolD.value));
  }
  #fjern() {
    const { uSolD, uSolU, uSolR, uSkMF, uSkMaal, uSkDyb, uSkF } = SKYGGE,
      mm = [uSolR, uSolU, uSolD].map(({ value }) => {
        const L = this.hj.map((p) => p.dot(value));
        return [Math.min(...L), Math.max(...L)];
      }),
      [w, h, d] = mm.map(([a, b]) => b - a + 4),
      C = V();
    mm.forEach(([a, b], i) => C.addScaledVector([uSolR, uSolU, uSolD][i].value, (a + b) / 2));
    // ca. 6 cm pr. punkt, men højst så stort, som kortet må være
    const loft = Math.min(this.r.capabilities.maxTextureSize, this.lille ? 4096 : 8192),
      tex = Math.max(0.06, w / (this.lille ? 2048 : 4096), h / loft),
      a = Math.ceil(w / tex / 64) * 64,
      b = Math.min(loft, Math.ceil(h / tex / 64) * 64);
    if (!this.fj || this.fj.width !== a || this.fj.height !== b) {
      this.fj?.depthTexture.dispose();
      this.fj?.dispose();
      this.fj = this.T(a, b, UnsignedShortType);
      uSkF.value = this.fj.depthTexture;
    }
    uSkMaal.value.y = w;
    uSkMaal.value.z = h;
    uSkDyb.value.y = d + 40;
    this.#tegn(this.fj, LAG.fast, C, w, h, d + 40, uSkMF.value);
  }
  /** Sneen set oppefra med solens faste skygger. */
  #bagSne() {
    const [x0, x1, z0, z1] = this.felt,
      punkt = this.lille ? 0.2 : 0.1,
      w = Math.min(4096, Math.ceil((x1 - x0) / punkt)),
      h = Math.min(this.lille ? 4096 : 8192, Math.ceil((z1 - z0) / punkt));
    if (!this.fa || this.fa.width !== w || this.fa.height !== h) {
      this.fa?.dispose();
      this.fa = new WebGLRenderTarget(w, h, { format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter });
      SKYGGE.uSkFast.value = this.fa.texture;
    }
    SKYGGE.uSkFastO.value.set(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0));
    this.#ovenfra(this.fa, this.bag);
    if (this.erNat) return; // om natten ligger lampernes kort her i stedet for
    this.aaben ??= new Aaben(this.r);
    this.aaben.bag(this.fa, this.felt, this.hj, SKYGGE.uSolD.value, (til, m) => this.#ovenfra(til, m), this.lille);
  }
  /** Sneens højde set oppefra, også hoppenes, målt fra en skrå plan (y = plan.x + plan.y * z), så tallene kan være i 16 bit. punkt = meter pr. punkt. R = sneen, G = sneen og det, der ligger i `over` (træer). */
  sneHoejde(plan, punkt = 0.5, over = null) {
    const [x0, x1, z0, z1] = this.felt,
      t = new WebGLRenderTarget(Math.ceil((x1 - x0) / punkt), Math.min(8192, Math.ceil((z1 - z0) / punkt)), {
        // 16 bit runder højden af til halvanden centimeter, og så bliver en skrå flade stribet af sin egen skygge
        type: ['OES_texture_float_linear', 'EXT_float_blend'].every((e) => this.r.extensions.has(e))
          ? FloatType
          : HalfFloatType,
        format: RGFormat,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
      }),
      m = new ShaderMaterial({
        uniforms: { uPlan: { value: plan } },
        vertexShader: this.bag.vertexShader,
        fragmentShader:
          'varying vec3 vP, vN; uniform vec2 uPlan; void main(){ gl_FragColor = vec4(vec2(vP.y - uPlan.x - uPlan.y * vP.z), 0.0, 1.0); }',
        side: DoubleSide,
      });
    this.#ovenfra(t, m);
    m.dispose();
    if (over) {
      const r = this.r,
        s = new Scene(),
        foer = r.getRenderTarget(),
        auto = r.autoClear;
      s.add(over);
      r.autoClear = false;
      r.setRenderTarget(t);
      r.render(s, this.cam);
      r.autoClear = auto;
      r.setRenderTarget(foer);
    }
    return [t, new Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0))];
  }
  /** Tegner sneen set lige oppefra med materialet m. u følger x, og v følger z. */
  #ovenfra(til, m) {
    const [x0, x1, z0, z1] = this.felt,
      c = this.cam,
      r = this.r,
      s = this.scene,
      foer = r.getRenderTarget(),
      env = s.environment;
    Object.assign(c, {
      left: -(x1 - x0) / 2,
      right: (x1 - x0) / 2,
      top: (z1 - z0) / 2,
      bottom: -(z1 - z0) / 2,
      near: 0,
      far: 3000,
    });
    c.updateProjectionMatrix();
    c.position.set((x0 + x1) / 2, 1500, (z0 + z1) / 2);
    c.up.set(0, 0, 1);
    c.lookAt((x0 + x1) / 2, 0, (z0 + z1) / 2);
    // set oppefra med +z opad er x spejlvendt. Vendes tilbage her, så kortets u følger x
    c.projectionMatrix.elements[0] *= -1;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.updateMatrixWorld();
    c.layers.set(LAG.sne);
    s.overrideMaterial = m;
    s.environment = null;
    // det grove net er skjult, hvor det fine er slået til. Her skal det hele med, ellers bliver der huller
    const set = this.sneNet.map((o) => o.visible);
    for (const o of this.sneNet) o.visible = true;
    r.setRenderTarget(til);
    r.render(s, c);
    this.sneNet.forEach((o, i) => (o.visible = set[i]));
    s.overrideMaterial = null;
    s.environment = env;
    r.setRenderTarget(foer);
  }
  /** Kaldes for hvert billede. p = rytterens midte. */
  foelg(p) {
    const { uSkMN, uSkMR, uSkDyb } = SKYGGE;
    this.n = (this.n + 1) % 64;
    uSkDyb.value.w = (this.n * 0.618034) % 1;
    if (this.fjernGammel && this.hj) {
      this.#fjern();
      this.#bagSne();
      this.fjernGammel = false;
    }
    _p.copy(p);
    _p.z -= 12; // mest foran ham, for det er den vej, kameraet kigger
    if (this.naerGammel || _p.distanceTo(this.c) > 6) {
      this.c.copy(_p);
      uSkDyb.value.x = 260;
      this.#tegn(this.naer, LAG.fast, this.#hel(_p, NAER / this.naer.width, _q), NAER, NAER, 260, uSkMN.value);
      this.naerGammel = false;
    }
    uSkDyb.value.z = 6;
    const nat = this.nat?.(p);
    if (nat) this.#natRytter(p, nat);
    else this.#tegn(this.ryt, LAG.rytter, this.#hel(_p.copy(p), RYT / this.ryt.width, _q), RYT, RYT, 6, uSkMR.value);
  }
}
const _p = V(),
  _q = V();
