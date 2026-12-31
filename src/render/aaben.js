import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  Camera,
  CustomBlending,
  DoubleSide,
  FloatType,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NoBlending,
  OneFactor,
  RawShaderMaterial,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector4,
  WebGLRenderTarget,
  ZeroFactor,
} from 'three';

/**
 * Sne i skygge er ikke lige lys over det hele. Kanten af et hop ligger åbent og får lys fra himlen, dalen og sneen i solen hele vejen rundt. Foden og hjørnerne ser mest på anden sne i skygge, så dér er lyset svagere og mere blåt.
 * Uden det er siden af et hop én flad, blå plade, og i tilløbet fylder den en tredjedel af billedet.
 * Det regnes ud, når banen eller solen er ny, set lige oppefra med en halv meter mellem punkterne, og lægges i de to farver, der er ledige i sneens bagte kort (uSkFast i skygge.js):
 *   B = hvor åbent stedet ligger: hvor højt det ligger over sneen omkring sig. 0,5 = som en jævn bakke, og derfor er lyset uændret på alt, der er fladt
 *   A = lyset fra den sne i solen, stedet kan se. Det er varmt, og det er stærkest på en væg med solbeskinnet sne foran sig
 * Om natten er kortet et andet (natur/luftrum-lamper.js), og så gælder ingen af dem.
 */
const BRED = 7, // meter omkring stedet, der tæller med. Så langt rækker overgangen ned ad en side
  SMAL = 2, // det samme for hjørner og trin
  GEN = 0.5; // så stor en del af solens lys svarer 1 i A til

/** Sættes af sneSkygge() i skygge.js. */
export const AABEN_GLSL = 'vec2 gAaben = vec2(0.5, 0.0);';
/** I sneens shader, når himlens lys er regnet. sol = solens farve gange styrken, a = sneens farve. Rødt svinger mest og blåt mindst: det åbne er lunt og foden er blå. I snit er farven den samme som før. */
export const AABEN_PAA = (sol, a) =>
  `reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * exp((gAaben.x * 2.0 - 0.99) * vec3(0.78, 0.67, 0.48)) + ${a} * RECIPROCAL_PI * ${sol} * (gAaben.y * ${(0.6 * GEN).toFixed(2)});`;

const VS =
    'in vec3 position; out vec2 uv; void main(){ uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  // tS = (højde over en skrå plan, solens lys på sneen, fladens retning x og z). Uden for sneen er alt 0
  HOVED = `precision highp float; precision highp sampler2D; in vec2 uv; out vec4 ud; uniform sampler2D tS, tV; uniform vec2 uStr; uniform float uFald;
vec3 norm(vec2 q){ return vec3(q.x, sqrt(max(1.0 - dot(q, q), 0.02)), q.y); }\n`;

// Lyset fra sneen i solen. I hver af 12 retninger følges sneen udad, og hver gang der dukker noget nyt op bag det forrige, fylder det et stykke af udsynet
const GENSKIN = (retn, skridt) => `${HOVED}
float del(float h, float nh, float ny){ return nh * (0.7853982 - 0.5 * h - 0.25 * sin(2.0 * h)) + ny * 0.5 * cos(h) * cos(h); }
void main(){
  vec4 a = textureLod(tS, uv, 0.0); vec3 n = norm(a.zw); float B = 0.0;
  for (int i = 0; i < ${retn}; i++) {
    float f = (float(i) + 0.5) * ${((2 * Math.PI) / retn).toFixed(7)}; vec2 r = vec2(cos(f), sin(f)); float nh = dot(n.xz, r), t = -nh / n.y, I = del(atan(t), nh, n.y), d = 0.7;
    for (int k = 0; k < ${skridt}; k++) {
      vec2 q = uv + r * d / uStr; if (min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0) break;
      vec4 s = textureLod(tS, q, 0.0); float h = (s.x - a.x + uFald * r.y * d) / d; if (h > t + 0.015) { float J = del(atan(h), nh, n.y); B += (I - J) * s.y; I = J; t = h; }
      d *= 1.5;
    }
  }
  ud = vec4(B * ${(2 / retn).toFixed(7)});
}`,
  // Højden over snittet omkring stedet. Der ses altid lige langt til begge sider, så en skrå, men plan flade giver præcis 0
  AABEN = `${HOVED}
float snit(float c, float R){
  float a = 0.0, w = 0.0;
  for (int i = 0; i < 32; i++) { float f = float(i) * 2.3999632, r = sqrt((float(i) + 0.5) / 32.0), k = 1.0 - r * r; vec2 o = vec2(cos(f), sin(f)) * r * R / uStr; vec2 h = vec2(textureLod(tS, uv + o, 0.0).x, textureLod(tS, uv - o, 0.0).x); if (h.x == 0.0 || h.y == 0.0) continue; a += k * (2.0 * c - h.x - h.y); w += 2.0 * k; }
  return a / max(w, 1.0);
}
void main(){
  float c = textureLod(tS, uv, 0.0).x, a = snit(c, ${BRED.toFixed(1)}), b = snit(c, ${SMAL.toFixed(1)}), g = 0.0;
  a = a > 0.0 ? a / (a + 0.70) : a / (0.20 - a); b = b / (abs(b) + 0.35);
  for (int i = 0; i < 16; i++) { float f = float(i) * 2.3999632; g += textureLod(tV, uv + vec2(cos(f), sin(f)) * sqrt((float(i) + 0.5) / 16.0) * 1.2 / uStr, 0.0).r; }
  ud = c == 0.0 ? vec4(0.0, 0.0, 0.5, 0.0) : vec4(0.0, 0.0, 0.5 + 0.5 * clamp(a + 0.25 * b, -1.0, 1.0), g / (16.0 * ${GEN.toFixed(2)}));
}`,
  LAEG = `${HOVED}void main(){ ud = textureLod(tV, uv, 0.0); }`;

export class Aaben {
  constructor(renderer) {
    this.r = renderer;
    this.u = {
      tS: { value: null },
      tV: { value: null },
      uStr: { value: new Vector2() }, // kortets bredde og længde i meter
      uFald: { value: 0 }, // bakkens fald, som er trukket fra højden, så tallene er små
    };
    this.cam = new Camera();
    this.s = new Scene();
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.q = new Mesh(g);
    this.q.frustumCulled = false;
    this.s.add(this.q);
  }
  #koer(fs, til, oveni = false) {
    const r = this.r,
      m = new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VS,
        fragmentShader: fs,
        uniforms: this.u,
        depthTest: false,
        depthWrite: false,
        transparent: oveni,
        // R og G er solens og bliver stående, B er 0 i forvejen, og A skrives oven i det, der stod
        blending: oveni ? CustomBlending : NoBlending,
        blendEquation: AddEquation,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        blendSrcAlpha: OneFactor,
        blendDstAlpha: ZeroFactor,
      }),
      foer = r.getRenderTarget(),
      auto = r.autoClear;
    this.q.material = m;
    r.autoClear = false;
    r.setRenderTarget(til);
    r.render(this.s, this.cam);
    r.autoClear = auto;
    r.setRenderTarget(foer);
    m.dispose();
  }
  /**
   * fa = sneens bagte kort. felt = [x0, x1, z0, z1]. punkter = steder på banen, som faldet regnes ud fra. sol = retningen mod solen.
   * oppefra(mål, materiale) tegner sneen set lige oppefra (skygge.js).
   */
  bag(fa, felt, punkter, sol, oppefra, lille) {
    const [x0, x1, z0, z1] = felt,
      p = lille ? 1 : 0.5,
      T = (type) =>
        new WebGLRenderTarget(Math.ceil((x1 - x0) / p), Math.ceil((z1 - z0) / p), {
          type,
          format: RGBAFormat,
          minFilter: LinearFilter,
          magFilter: LinearFilter,
          generateMipmaps: false,
        }),
      sne = T(this.r.extensions.has('OES_texture_float_linear') ? FloatType : HalfFloatType),
      gen = T(HalfFloatType),
      ud = T(HalfFloatType),
      // den rette linje gennem punkterne: højde = a + b * z
      n = punkter.length,
      mz = punkter.reduce((a, q) => a + q.z, 0) / n,
      my = punkter.reduce((a, q) => a + q.y, 0) / n,
      b =
        punkter.reduce((a, q) => a + (q.z - mz) * (q.y - my), 0) /
        Math.max(
          1,
          punkter.reduce((a, q) => a + (q.z - mz) ** 2, 0),
        ),
      m = new ShaderMaterial({
        uniforms: {
          tF: { value: fa.texture },
          uO: { value: new Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)) },
          uSol: { value: sol },
          uPlan: { value: new Vector2(my - b * mz, b) },
        },
        vertexShader:
          'varying vec3 vP, vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader:
          'varying vec3 vP, vN; uniform sampler2D tF; uniform vec4 uO; uniform vec3 uSol; uniform vec2 uPlan; void main(){ vec3 N = normalize(vN); if (N.y < 0.0) N = -N; gl_FragColor = vec4(vP.y - uPlan.x - uPlan.y * vP.z, textureLod(tF, (vP.xz - uO.xy) * uO.zw, 0.0).r * max(dot(N, uSol), 0.0), N.xz); }',
        side: DoubleSide,
      });
    this.u.uFald.value = b;
    this.u.uStr.value.set(x1 - x0, z1 - z0);
    oppefra(sne, m);
    m.dispose();
    this.u.tS.value = sne.texture;
    this.#koer(GENSKIN(lille ? 8 : 12, 11), gen);
    this.u.tV.value = gen.texture;
    this.#koer(AABEN, ud);
    this.u.tS.value = null;
    this.u.tV.value = ud.texture;
    this.#koer(LAEG, fa, true);
    this.u.tV.value = null;
    for (const t of [sne, gen, ud]) t.dispose();
  }
}
