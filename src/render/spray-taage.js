import {
  BufferAttribute,
  Color,
  CustomBlending,
  DynamicDrawUsage,
  GLSL3,
  HalfFloatType,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NearestFilter,
  NoBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RGBAFormat,
  RawShaderMaterial,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  WebGLRenderTarget,
} from 'three';
import { tegnPas } from './pas.js';
import { FRI, FRI_U, JORDSOL, SNELYS, SNELYS_GLSL, SNELYS_U } from './spray-lys.js';

/**
 * Snerøg: det fine støv, der bliver hængende, når kornene er faldet ned. Hver sky er et billede af et rigtigt rumfang, regnet én gang under indlæsningen:
 * hvor tyk den er, og hvor meget lys der når igennem fra hver af de seks sider. Så har den en lys og en mørk side og en gylden kant i modlys, uanset hvor solen står.
 *
 * Skyerne er store og ligger oven på hinanden, så de tegnes i halv størrelse og lægges på scenen bagefter. Dér får hvert punkt kun røg fra de naboer, der
 * ligger lige så langt væk som det selv, ellers får rytteren en lys kant. Er der ingen røg, koster det ingenting.
 */
const FLISER = 4,
  PUNKT = 192,
  N = 16;

const VS =
    'in vec3 position; out vec2 uv; void main(){ uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  HOVED = 'precision highp float; precision highp sampler2D; precision highp sampler3D; in vec2 uv;\n';

// 16 skyer på ét ark. Formen er skyernes støj fra himmel.js, skåret ud af en kugle
const BAG = `uniform sampler3D tN; layout(location = 0) out vec4 A; layout(location = 1) out vec4 B;
float nr; vec4 K[7]; float taet(vec3 p){
  float r = length(p), f = 0.0; if (r > 1.0) return 0.0;
  // Omridset er syv klatter af forskellig størrelse, der er skubbet ud fra midten, og støjen æder af det. Ingen af dem er runde
  for (int k = 0; k < 7; k++) f += exp(-6.0 * length(p - K[k].xyz) / K[k].w);
  // trevler på langs (y), for skyen lægges langs sin egen fart
  vec3 o = vec3(nr * 0.37, nr * 0.61, nr * 0.13), q = p * vec3(1.0, 0.55, 1.0); vec4 a = textureLod(tN, q * 0.15 + o, 0.0); q += (a.gba - 0.45) * vec3(0.9, 0.5, 0.9); vec4 b = textureLod(tN, q * 0.34 + o.zxy, 0.0), c = textureLod(tN, q * 0.95 + o.yzx, 0.0);
  float n = a.b * 0.26 + b.g * 0.34 + b.a * 0.16 + c.g * 0.14 + c.a * 0.10, u = max(0.0, -log(f) / 6.0) + (b.g - 0.45) * 2.0 + (c.g - 0.45) * 1.4; return clamp((n - 0.08 - 0.12 * u * u) * 4.2, 0.0, 1.0) * smoothstep(1.25, 0.1, u) * smoothstep(1.0, 0.78, r);
}
float lys(vec3 p, vec3 d){ float s = 0.0; for (int i = 0; i < 4; i++) { p += d * (0.10 + 0.07 * float(i)); s += taet(p) * (0.10 + 0.07 * float(i)); } return exp(-s * 2.4); }
void main(){
  vec2 f = uv * ${FLISER}.0, i = floor(f), q = (fract(f) * 2.0 - 1.0) * 1.04; nr = i.x + i.y * ${FLISER}.0 + 1.0;
  for (int k = 0; k < 7; k++) { vec4 h = fract(sin(vec4(12.9898, 39.346, 73.156, 51.713) * (nr + float(k) * 17.3)) * 43758.5453); float R = 0.30 + 0.26 * h.w * h.w; K[k] = vec4((h.xyz * 2.0 - 1.0) * vec3(0.80, 0.80, 0.55) * (0.95 - R), R); }
  float T = 1.0, D = 0.0, W = 0.0; vec4 a = vec4(0.0); vec2 b = vec2(0.0);
  for (int k = 0; k < 20; k++) {
    vec3 p = vec3(q, 1.0 - (float(k) + 0.5) * 0.1); float d = taet(p); if (d < 0.004) continue;
    float e = 1.0 - exp(-d * 0.42), w = T * e; T *= 1.0 - e; D += d * 0.1; W += w;
    a += w * vec4(lys(p, vec3(1,0,0)), lys(p, vec3(-1,0,0)), lys(p, vec3(0,1,0)), lys(p, vec3(0,-1,0))); b += w * vec2(lys(p, vec3(0,0,1)), lys(p, vec3(0,0,-1)));
  }
  A = W > 0.0 ? a / W : vec4(1.0); B = vec4(W > 0.0 ? b / W : vec2(1.0), D, 1.0);
}`;

const PAA = `uniform float uKlar; uniform vec3 uFod; uniform sampler2D tR; uniform highp sampler2D tD, tA; uniform vec2 uNF; out vec4 ud;
float af(float z){ return uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x)); }
void main(){
  ivec2 q = ivec2(gl_FragCoord.xy), mx = textureSize(tR, 0) - 1; float z = af(texelFetch(tD, q, 0).r); vec2 p = gl_FragCoord.xy * 0.5 - 0.5, i = floor(p), f = p - i; vec4 s = vec4(0.0); float W = 1e-5;
  for (int k = 0; k < 4; k++) { ivec2 o = ivec2(k & 1, k >> 1), c = clamp(ivec2(i) + o, ivec2(0), mx); float e = af(texelFetch(tD, c * 2, 0).r), w = (o.x == 1 ? f.x : 1.0 - f.x) * (o.y == 1 ? f.y : 1.0 - f.y) * (1.0 / (0.02 + abs(e - z) / z)) + 1e-5; s += texelFetch(tR, c, 0) * w; W += w; }
  s /= W; if (s.a < 0.002) discard;
  // rytteren skal altid kunne læses: over kroppen er røgen tynd, og nede om støvlerne må den stå
  float y = gl_FragCoord.y / float(textureSize(tD, 0).y) * 2.0 - 1.0;
  ud = s * (1.0 - uKlar * mix(uFod.z, 1.0, smoothstep(uFod.x, uFod.y, y)) * min(1.0, 2.0 * texelFetch(tA, q, 0).g));
}`;

export class Taage {
  constructor(antal = 640) {
    this.antal = antal;
    this.p = new Float32Array(antal * 3);
    this.v = new Float32Array(antal * 3);
    this.a = new Float32Array(antal * 10); // alder, liv, radius fra, radius til, masse, drejning, flise, sol, ånde (1) eller sne (0), modstand
    this.e = new Float32Array(antal * 3); // stræk: det halve af det stykke vej, skyen blev lagt ud over
    this.jord = new Float32Array(antal); // sneens højde under den
    this.rad = new Float32Array(antal); // radius og tykkelse lige nu
    this.tyk = new Float32Array(antal);
    this.op = new Float32Array(antal); // hvor hurtigt den stiger af sig selv (en ånde er varm)
    this.i = 0;
    this.n = 0; // levende
    this.dybde = new Float32Array(antal);
    this.orden = [];
    this.medSkygge = true;
    this.trin0 = 0;
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.data = new Float32Array(antal * N);
    this.buf = new InstancedInterleavedBuffer(this.data, N).setUsage(DynamicDrawUsage);
    ['aP', 'aB', 'aC', 'aD'].forEach((n, i) => g.setAttribute(n, new InterleavedBufferAttribute(this.buf, 4, i * 4)));
    g.instanceCount = 0;
    this.u = {
      ...SNELYS_U,
      tA: { value: null },
      tB: { value: null },
      tD: { value: null },
      tH: { value: null }, // hvor rytteren er
      uNF: { value: new Vector2(0.1, 1000) },
      ...FRI_U,
    };
    this.mat = new ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      uniforms: this.u,
      // aP = sted og radius, aB = drejning, flise, tykkelse, sol, aC = stræk (retning gange længde) og alder 0-1, aD = sneens højde, ånde
      vertexShader: `attribute vec4 aP, aB, aC, aD; uniform float uFri; uniform vec3 uRyt; varying vec3 vN, vB, vH; varying vec2 q, vU; varying vec4 vT; varying vec3 vS, vL, vA, vSk;
${SNELYS_GLSL}
${JORDSOL}
${FRI}
void main(){
  // helt tæt på linsen er en sky tyndet ud til ingenting, men den fylder hele skærmen. Så den tegnes slet ikke. Efter en landing kører kameraet igennem den, så dér begynder det længere ude
  float tyk = aB.z * fri(aP.xyz, 0.35, 0.95, 1.7 + 2.0 * uBred.z); gl_Position = vec4(0.0, 0.0, 2.0, 1.0); if (tyk < 0.012) return;
  vec4 c = viewMatrix * vec4(aP.xyz, 1.0); vec3 st = mat3(viewMatrix) * aC.xyz; float s = sin(aB.x), k = cos(aB.x), r = aP.w;
  vec2 a = vec2(-s, k) * r * 0.25 + st.xy; float l = length(a); a /= max(l, 1e-4); l = length(st.xy); vec2 b = vec2(a.y, -a.x);
  q = position.xy; vec2 o = a * q.y * (r + l) + b * q.x * r; c.xy += o; gl_Position = projectionMatrix * c;
  vU = (vec2(mod(aB.y, ${FLISER}.0), floor(aB.y / ${FLISER}.0)) + 0.5 + q * 0.48) / ${FLISER}.0;
  float n2 = mod(aB.y + 7.0, 16.0); vN = vec3((vec2(mod(n2, 4.0), floor(n2 * 0.25)) + 0.5 + q.yx * 0.27 + 0.08 * sin(aB.x * vec2(3.0, 5.0) + aC.w * 2.0)) * 0.25, aD.y);
  vec3 P = aP.xyz + (vec4(o, 0.0, 0.0) * viewMatrix).xyz, d = P - cameraPosition; float afst = length(d); d /= afst;
  float co = dot(d, uSun);
  vT = vec4(tyk, -c.z, r, aC.w);
  // i skyggen af et hop kaster bakken heller ikke lys op (vB)
  float sk = solTil(P).x * jordSol(aP.xyz, P.y - aD.x); vSk = (uSkMR * vec4(P, 1.0)).xyz; vS = uE * sk * aB.w; vB = uBund * 0.5 * sk; vH = himlen(sk); vA = vec3(fremad(co) * uSpids, 0.0, 0.0); if (uLampN > 0) vA.yz = lampelys(P, d);
  vec3 S = mat3(viewMatrix) * uSun; vL = normalize(vec3(dot(S.xy, b), dot(S.xy, a), S.z));
}`,
      fragmentShader: `varying vec3 vN, vB, vH; varying vec2 q, vU; varying vec4 vT; varying vec3 vS, vL, vA, vSk; uniform highp sampler2D uSkR; uniform sampler2D tA, tB, tH; uniform highp sampler2D tD; uniform vec2 uNF;
void main(){
  vec4 A = texture2D(tA, vU), B = texture2D(tB, vU); float e = 0.05 + 0.20 * vT.w, D = max(B.b - e, 0.0) / (1.0 - e);
  // En støj til, fra en anden sky, æder af kanten på dem alle, og mere jo ældre de er. Kernen bliver stående, og kanten er blød, også når skyen er tyk
  float N = 1.0 - texture2D(tB, vN.xy).b; D *= D / (D + N * (0.10 + 0.4 * vT.w) + 1e-4);
  // En ånde er lille og ses tæt på, så den skal rives helt i laser. Foran ham er der kun en fjerdedel tilbage (halvdelen her og halvdelen, når røgen lægges på)
  if (vN.z > 0.5) D *= smoothstep(0.75 - 0.25 * vT.w, 0.15, N) * (1.0 - 0.5 * min(1.0, 2.0 * texelFetch(tH, ivec2(gl_FragCoord.xy) * 2, 0).g));
  if (D <= 0.0) discard;
  float z = texelFetch(tD, ivec2(gl_FragCoord.xy) * 2, 0).r; z = uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x)); float h = vT.z * (0.25 + D), f = clamp((z - vT.y + h) / (2.0 * h), 0.0, 1.0);
  float a = 1.0 - exp(-vT.x * D * f * f * (3.0 - 2.0 * f)); if (a < 0.002) discard;
  vec3 w = vL * vL; float six = w.x * (vL.x > 0.0 ? A.r : A.g) + w.y * (vL.y > 0.0 ? A.b : A.a) + w.z * (vL.z > 0.0 ? B.r : B.g);
  // Hans egen skygge går gennem røgen ned til sneen. Der spørges i hvert punkt, for den er smallere end skyerne: spurgte man i hjørnerne, lå den som en løs plet på den anden side
  float egen = 1.0; vec2 ks = abs(vSk.xy - 0.5);
  if (max(ks.x, ks.y) < 0.48 && vSk.z > 0.0) { egen = 0.0; for (int i = 0; i < 4; i++) egen += 0.25 * step(min(vSk.z, 0.9999), textureLod(uSkR, vSk.xy + vec2(i & 1, i >> 1) * 0.024 - 0.012, 0.0).r); }
  // sne sluger næsten intet lys: det, der ikke kommer lige igennem, bliver kastet rundt og kommer ud alligevel. Derfor bliver skyggesiden aldrig sort
  vec3 c = vS * (0.2 + 0.8 * egen) * (0.07 + 0.26 * six + vA.x * (0.3 + 0.7 * B.g)) + vH * (0.95 + 0.25 * A.b) + vB * A.a + vec3(1.0, 0.94, 0.84) * (vA.y * 0.34 * (0.4 + 0.6 * A.b) + vA.z);
  gl_FragColor = vec4(c * a, a);
}`,
    });
    this.mesh = new Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    // Røgens skygge på sneen. Hvid røg over hvid sne ses kun på den. For hvert punkt af sneen regnes der på, hvor tæt på skyen solens stråle er gået, så den passer på al slags bakke.
    // Farven er sne i skygge, og den lægges på, dér hvor solen er dækket. Står solen helt lavt, er skyggen så lang og tynd, at den er væk. Hver anden sky kaster for to: felterne er store
    this.uS = {
      uSun: SNELYS.uSun,
      uHimS: SNELYS.uHimS,
      uBund: SNELYS.uBund,
      uNF: this.u.uNF,
      tD: this.u.tD,
      tH: this.u.tH,
      uHaeld: { value: new Vector2() }, // bakkens hældning, hvor han er
    };
    this.skygge = new Mesh(
      g,
      new ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        uniforms: this.uS,
        vertexShader: `attribute vec4 aP, aB, aC, aD; uniform vec3 uSun; uniform vec2 uHaeld; varying vec3 vC, vR; varying vec3 vT;
void main(){
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); if (mod(aB.y, 2.0) > 0.5) return;
  float r = aP.w + 0.5 * length(aC.xyz), t = max(aP.y - aD.x, 0.0) / max(uSun.y - dot(uSun.xz, uHaeld), 0.08); vec2 s = normalize(uSun.xz);
  vec3 Q = aP.xyz - uSun * t; Q.xz += (s * position.y * 1.25 / uSun.y + vec2(-s.y, s.x) * position.x * 1.05) * r; Q.y = aD.x + dot(Q.xz - aP.xz, uHaeld);
  vC = aP.xyz; vR = Q - cameraPosition; vec4 c = viewMatrix * vec4(Q, 1.0); vT = vec3(r, aB.z, -c.z); gl_Position = projectionMatrix * c;
}`,
        fragmentShader: `varying vec3 vC, vR; varying vec3 vT; uniform highp sampler2D tD; uniform sampler2D tH; uniform vec2 uNF; uniform vec3 uSun, uHimS, uBund;
void main(){
  ivec2 q = ivec2(gl_FragCoord.xy) * 2; if (texelFetch(tH, q, 0).g > 0.0) discard;
  float z = texelFetch(tD, q, 0).r; z = uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x)); vec3 W = cameraPosition + vR / vT.z * z - vC, k = cross(W, uSun); float d = 1.0 - dot(k, k) / (vT.x * vT.x);
  if (d <= 0.0 || dot(W, uSun) > 0.0) discard;
  float a = 0.75 * (1.0 - exp(-vT.y * 1.2 * d * d)); gl_FragColor = vec4((uHimS + uBund * 0.15) * a, a);
}`,
      }),
    );
    this.skygge.frustumCulled = false;
    this.skygge.renderOrder = -1;
    this.scene = new Scene();
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.add(this.skygge, this.mesh);
    const pas = (fs, uniforms, o = {}) =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VS,
        fragmentShader: HOVED + fs,
        uniforms,
        depthTest: false,
        depthWrite: false,
        blending: NoBlending,
        ...o,
      });
    this.mBag = pas(BAG, { tN: { value: null } });
    this.mPaa = pas(
      PAA,
      {
        tR: { value: null },
        tD: this.u.tD,
        tA: { value: null },
        uNF: this.u.uNF,
        uKlar: { value: 0.5 },
        uFod: { value: null },
      },
      { transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor },
    );
  }
  toem() {
    for (let i = 0; i < this.antal; i++) this.a[i * 10 + 1] = 0;
    this.n = this.orden.length = this.i = this.trin0 = 0;
  }
  /**
   * En ny sky. r0 og r1 = radius i starten og til sidst, masse = tykkelse ved r0, (ex, ey, ez) = det halve af det stykke, den er trukket ud over,
   * k = luftmodstand, op = den fart, den selv stiger med (under 0: den synker), alder = så længe siden er den født. aande = 1: rytterens ånde. Vinden trækker den ud til en trevl.
   * skygge = så stor en del af dem der kaster skygge. Står solen lavt, er hver skygge mange meter lang, så i en landing er det kun nogle få, der gør det for alle.
   */
  ny(
    x,
    y,
    z,
    vx,
    vy,
    vz,
    liv,
    r0,
    r1,
    masse,
    ex = 0,
    ey = 0,
    ez = 0,
    k = 2.6,
    op = -0.12,
    alder = 0,
    aande = 0,
    skygge = 0.5,
  ) {
    const i = this.i,
      { a, p, v, e } = this,
      o = i * 10,
      q = i * 3;
    this.i = (i + 1) % this.antal;
    p[q] = x;
    p[q + 1] = y;
    p[q + 2] = z;
    v[q] = vx;
    v[q + 1] = vy;
    v[q + 2] = vz;
    e[q] = ex;
    e[q + 1] = ey;
    e[q + 2] = ez;
    a[o] = alder;
    a[o + 1] = liv;
    a[o + 2] = r0;
    a[o + 3] = r1;
    a[o + 4] = masse;
    a[o + 5] = Math.random() * 6.283;
    a[o + 6] = Math.floor(Math.random() * 8) * 2 + (Math.random() < skygge ? 0 : 1); // flisen: de lige numre kaster skygge
    a[o + 7] = 0.8;
    a[o + 8] = aande;
    a[o + 9] = k;
    this.op[i] = op;
    this.jord[i] = -1e9;
    this.rad[i] = r0;
    this.tyk[i] = 0;
  }
  trin(dt, hoejde, wx, wz) {
    const { p, v, a, e: E, jord, rad, tyk, orden: L } = this,
      { x: sx, y: sy, z: sz } = SNELYS.uSun.value,
      fase = this.trin0++;
    let n = 0;
    for (let i = 0; i < this.antal; i++) {
      const o = i * 10,
        liv = a[o + 1];
      if (liv <= 0) continue;
      const t = (a[o] += dt),
        k = t / liv;
      if (k >= 1) {
        a[o + 1] = 0;
        continue;
      }
      L[n++] = i;
      const q = i * 3,
        e = Math.exp(-a[o + 9] * dt),
        // hvirvler: skyen driver i luftens egen uro, stærkest når den er faldet til ro
        u = Math.min(1, t * 1.4) * dt,
        h1 = p[q] * 1.1 + p[q + 1] * 0.7,
        h2 = p[q + 2] * 1.1 - p[q + 1] * 0.9;
      if (a[o + 8]) {
        // forenden bremses før bagenden, så ånden bliver smurt ud langs den vej, luften river den
        E[q] += (v[q] - wx) * dt * 0.5;
        E[q + 1] += v[q + 1] * dt * 0.5;
        E[q + 2] += (v[q + 2] - wz) * dt * 0.5;
      }
      v[q] = wx + (v[q] - wx) * e + Math.sin(h2 + t * 1.7) * u * 0.75;
      v[q + 2] = wz + (v[q + 2] - wz) * e + Math.sin(h1 * 1.3 - t * 1.4) * u * 0.75;
      v[q + 1] = this.op[i] + (v[q + 1] - this.op[i]) * e + Math.sin(h1 + h2 + t * 1.2) * u * 0.4;
      p[q] += v[q] * dt;
      p[q + 1] += v[q + 1] * dt;
      p[q + 2] += v[q + 2] * dt;
      // radius: hurtigt ud i starten og så langsommere. Tykkelsen er den samme sne fordelt over et større areal
      const r = (rad[i] = a[o + 2] + (a[o + 3] - a[o + 2]) * Math.sqrt(k) * (1 - 0.15 * k)),
        s = a[o + 2] / r;
      tyk[i] = a[o + 4] * s * Math.sqrt(s) * Math.min(1, 0.3 + t * 30) * (1 - k * k);
      if (a[o + 8]) tyk[i] *= r / (r + 0.15 * Math.sqrt(E[q] * E[q] + E[q + 1] * E[q + 1] + E[q + 2] * E[q + 2]));
      // bakken under den: et opslag i terrænet er dyrt, så hver sky spørger kun i hvert 16. billede
      if (((i ^ fase) & 15) === 0 || jord[i] === -1e9) jord[i] = hoejde(p[q], p[q + 2]);
      if (p[q + 1] < jord[i] + 0.35 * r) {
        p[q + 1] = jord[i] + 0.35 * r;
        if (v[q + 1] < 0) v[q + 1] = 0;
      }
    }
    this.n = L.length = n;
    if (n) {
      const q = L[fase % n] * 3,
        h = this.uS.uHaeld.value;
      h.x += ((hoejde(p[q] + 0.7, p[q + 2]) - hoejde(p[q] - 0.7, p[q + 2])) / 1.4 - h.x) * 0.2;
      h.y += ((hoejde(p[q], p[q + 2] + 0.7) - hoejde(p[q], p[q + 2] - 0.7)) / 1.4 - h.y) * 0.2;
    }
    // Hvor meget røg er der imellem skyen og solen? Få skyer spørger i hvert billede, og de ser kun på hver anden af de andre
    for (let m = fase % 20; m < n; m += 20) {
      const i = L[m],
        x = p[i * 3],
        y = p[i * 3 + 1],
        z = p[i * 3 + 2];
      let s = 0;
      for (let j = fase & 1; j < n; j += 2) {
        const g = L[j],
          dx = p[g * 3] - x,
          dy = p[g * 3 + 1] - y,
          dz = p[g * 3 + 2] - z,
          f = dx * sx + dy * sy + dz * sz;
        if (f < 0.03 || f > 5) continue;
        const d = (dx * dx + dy * dy + dz * dz - f * f) / (rad[g] * rad[g]);
        if (d < 1) s += tyk[g] * (1 - d);
      }
      a[i * 10 + 7] += (0.3 + 0.7 * Math.exp(-s * 0.32) - a[i * 10 + 7]) * 0.8;
    }
  }

  /** Bager arket med skyer. Kaldes i det første billede. */
  #bag(r) {
    const t = (this.ark = new WebGLRenderTarget(FLISER * PUNKT, FLISER * PUNKT, {
      count: 2,
      type: UnsignedByteType,
      format: RGBAFormat,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: true,
      depthBuffer: false,
    }));
    this.mBag.uniforms.tN.value = this.stoej;
    tegnPas(r, this.mBag, t);
    this.u.tA.value = t.textures[0];
    this.u.tB.value = t.textures[1];
  }
  /** Tegner røgen i halv størrelse. lag = scenens billede, dybde = dens dybde, aux = hvor rytteren er. */
  forud(r, camera, lag, dybde, aux) {
    this.klar = false;
    if (!this.ark) this.#bag(r);
    const w = (lag.width + 1) >> 1,
      h = (lag.height + 1) >> 1;
    // fiskeøjet tegner scenen i to størrelser i hvert billede (post.js), så der er et lille billede til hver
    const H = (this.halve ??= new Map()),
      navn = `${w} ${h}`;
    this.halv = H.get(navn);
    if (!this.halv) {
      if (H.size > 2) {
        for (const t of H.values()) t.dispose();
        H.clear();
      }
      this.halv = new WebGLRenderTarget(w, h, {
        type: HalfFloatType,
        format: RGBAFormat,
        minFilter: NearestFilter,
        magFilter: NearestFilter,
        generateMipmaps: false,
        depthBuffer: false,
      });
      H.set(navn, this.halv);
    }
    const { p, a, e: E, data, orden, rad, tyk, jord, dybde: Z } = this,
      M = camera.matrixWorldInverse.elements,
      fy = camera.projectionMatrix.elements[5],
      fx = camera.projectionMatrix.elements[0];
    let x0 = 1,
      x1 = -1,
      y0 = 1,
      y1 = -1,
      n = 0;
    // hvor skyggerne falder (som i skyggens shader)
    const sol = SNELYS.uSun.value,
      hx = this.uS.uHaeld.value.x,
      hz = this.uS.uHaeld.value.y,
      vand = Math.hypot(sol.x, sol.z) + 1e-6,
      lav = 1 / Math.max(sol.y - sol.x * hx - sol.z * hz, 0.08);
    this.skygge.visible = !this.varm || (this.medSkygge && sol.y > 0.12 && SNELYS.uSpids.value > 0.5);
    const felt = (X, Y, z, ex, ey) => {
      x0 = Math.min(x0, X / z - ex);
      x1 = Math.max(x1, X / z + ex);
      y0 = Math.min(y0, Y / z - ey);
      y1 = Math.max(y1, Y / z + ey);
    };
    for (const i of orden) Z[i] = M[2] * p[i * 3] + M[6] * p[i * 3 + 1] + M[10] * p[i * 3 + 2] + M[14];
    orden.sort((i, j) => Z[i] - Z[j]); // de fjerneste først
    for (const i of orden) {
      const o = i * 10,
        q = i * 3,
        z = -Z[i],
        R = rad[i],
        T = tyk[i];
      if (z < 0.5 || T < 0.012) continue;
      const d = n++ * N;
      data[d] = p[q];
      data[d + 1] = p[q + 1];
      data[d + 2] = p[q + 2];
      data[d + 3] = R;
      data[d + 4] = a[o + 5] + a[o] * 0.25 * (i & 1 ? 1 : -1);
      data[d + 5] = a[o + 6];
      data[d + 6] = T;
      data[d + 7] = a[o + 7];
      data[d + 8] = E[q];
      data[d + 9] = E[q + 1];
      data[d + 10] = E[q + 2];
      data[d + 11] = a[o] / a[o + 1];
      data[d + 12] = jord[i];
      data[d + 13] = a[o + 8];
      // det felt på skærmen, der er røg i
      const le = Math.sqrt(E[q] * E[q] + E[q + 1] * E[q + 1] + E[q + 2] * E[q + 2]);
      felt(
        (M[0] * p[q] + M[4] * p[q + 1] + M[8] * p[q + 2] + M[12]) * fx,
        (M[1] * p[q] + M[5] * p[q + 1] + M[9] * p[q + 2] + M[13]) * fy,
        z,
        ((R + le) / z) * fx,
        ((R + le) / z) * fy,
      );
      // og det, dens skygge falder i. Den ligger et andet sted end skyen selv, og uden den her blev den klippet over med en lige kant
      if (!this.skygge.visible || a[o + 6] % 2 > 0.5) continue;
      const rs = R + 0.5 * le,
        t = Math.max(p[q + 1] - jord[i], 0) * lav;
      for (let h = 0; h < 4; h++) {
        const u = ((h & 1 ? 1.25 : -1.25) * rs) / sol.y / vand,
          v = ((h & 2 ? 1.05 : -1.05) * rs) / vand,
          dx = -sol.x * t + sol.x * u - sol.z * v,
          dz = -sol.z * t + sol.z * u + sol.x * v,
          sx = p[q] + dx,
          sy = jord[i] + dx * hx + dz * hz,
          sz = p[q + 2] + dz,
          zs = -(M[2] * sx + M[6] * sy + M[10] * sz + M[14]);
        if (zs < 0.3) [x0, x1, y0, y1] = [-1, 1, -1, 1];
        else
          felt(
            (M[0] * sx + M[4] * sy + M[8] * sz + M[12]) * fx,
            (M[1] * sx + M[5] * sy + M[9] * sz + M[13]) * fy,
            zs,
            0,
            0,
          );
      }
    }
    const foerste = !this.varm;
    this.varm = true;
    if (!foerste && (!n || x1 <= -1 || x0 >= 1 || y1 <= -1 || y0 >= 1)) return;
    if (foerste) [x0, x1, y0, y1] = [-1, 1, -1, 1];
    const klip = (t, W, H) => {
      const a = Math.max(0, Math.floor((x0 * 0.5 + 0.5) * W) - 2),
        b = Math.max(0, Math.floor((y0 * 0.5 + 0.5) * H) - 2);
      t.scissor.set(
        a,
        b,
        Math.min(W, Math.ceil((x1 * 0.5 + 0.5) * W) + 2) - a,
        Math.min(H, Math.ceil((y1 * 0.5 + 0.5) * H) + 2) - b,
      );
      t.scissorTest = true;
    };
    this.mesh.geometry.instanceCount = Math.max(n, foerste ? 1 : 0);
    if (n) {
      this.buf.clearUpdateRanges();
      this.buf.addUpdateRange(0, n * N);
      this.buf.needsUpdate = true;
    }
    this.u.tD.value = dybde;
    this.u.tH.value = aux;
    this.u.uNF.value.set(camera.near, camera.far);
    klip(this.halv, w, h);
    r.setRenderTarget(this.halv);
    r.getClearColor(_f);
    const fa = r.getClearAlpha();
    r.setClearColor(0, 0);
    r.clear(true, false, false);
    r.setClearColor(_f, fa);
    r.render(this.scene, camera);
    this.mPaa.uniforms.tR.value = this.halv.texture;
    this.mPaa.uniforms.tA.value = aux;
    klip(lag, lag.width, lag.height);
    lag.scissorTest = false;
    this.klar = true;
  }
  /** Lægger den på scenen, kun i det felt, der er røg i. */
  tegn(r, lag) {
    if (!this.klar) return;
    lag.scissorTest = true;
    tegnPas(r, this.mPaa, lag);
    lag.scissorTest = false;
  }
}
const _f = new Color();
