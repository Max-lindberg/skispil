import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  ClampToEdgeWrapping,
  DataTexture,
  FloatType,
  GLSL3,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  NearestFilter,
  NoBlending,
  RGBAFormat,
  RawShaderMaterial,
  RedFormat,
  RepeatWrapping,
  Scene,
  Sphere,
  UnsignedByteType,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import { SKYFORM } from './himmel.js';

/**
 * Fjeldene omkring banen. Processoren regner kun de store former ud (world.js), og grafikkortet skærer kløfter i dem ved opstart:
 * vandet løber ned ad bakken, så hver rille følger faldet, og de små riller løber ned i de store. Derefter lægger sneen sig, hvor det ikke er for stejlt.
 * Alt gemmes i kort rundt om banen (vinkel hen ad, afstand opad), så der er lige mange detaljer pr. grad, uanset hvor langt væk fjeldet er.
 *   hoejde   højden i meter. Bruges af nettet, skyggerne og den fjerne skov
 *   flade    RG = fladens hældning, B = sne, A = skov
 *   sol      hvor meget sol der når frem: fjeldenes egne skygger og skyernes. Regnes om, når lyset skifter
 */
const R0 = 90,
  R1 = 9000,
  GA = 480, // det grove net fra processoren: vinkler og ringe
  GR = 160;

// Højden gemmes i tre bytes, for ikke alle telefoner kan tegne i billeder med kommatal
const BUND = 2000,
  SPAND = 6000;

/** Fra sted til kort og tilbage. Bruges også af skoven. */
export const POLAR = `uniform float uCz;
vec2 polar(vec2 p){ p.y -= uCz; return vec2(fract(atan(p.x, p.y) * 0.15915494 + 1.0), log(max(length(p), 1.0) / ${R0}.0) * ${(1 / Math.log(R1 / R0)).toFixed(8)}); }
vec2 fraPolar(vec2 u){ float a = u.x * 6.2831853, R = ${R0}.0 * exp(u.y * ${Math.log(R1 / R0).toFixed(8)}); return vec2(sin(a), cos(a)) * R + vec2(0.0, uCz); }`;
export const HOEJDE = `uniform highp sampler2D uFjH;
float fjeldhoejde(vec2 u){ ivec2 n = textureSize(uFjH, 0); vec2 p = u * vec2(n) - 0.5, i = floor(p), f = p - i; float s = 0.0; for (int k = 0; k < 4; k++) { ivec2 o = ivec2(k & 1, k >> 1), q = ivec2(i) + o; q.x = (q.x + n.x) % n.x; q.y = clamp(q.y, 0, n.y - 1); vec2 w = mix(1.0 - f, f, vec2(o)); s += dot(texelFetch(uFjH, q, 0).rgb, vec3(65280.0, 255.0, 255.0 / 256.0)) * w.x * w.y; } return s * ${(SPAND / 65536).toFixed(9)} - ${BUND}.0; }`;

const FORM = `
uniform highp sampler2D tG; uniform float uLen;
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fb(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = mat2(1.62, 1.18, -1.18, 1.62) * p + 11.3; a *= 0.5; } return s / 0.97; }
float grov(vec2 u){ // det grove net, udjævnet så knækkene ikke kan ses
  vec2 p = vec2(u.x * ${GA}.0, clamp(u.y, 0.0, 1.0) * ${GR - 1}.0), i = floor(p), f = p - i, g = 1.0 - f; vec4 X = vec4(g.x * g.x * g.x, 4.0 - 6.0 * f.x * f.x + 3.0 * f.x * f.x * f.x, 4.0 - 6.0 * g.x * g.x + 3.0 * g.x * g.x * g.x, f.x * f.x * f.x) / 6.0, Y = vec4(g.y * g.y * g.y, 4.0 - 6.0 * f.y * f.y + 3.0 * f.y * f.y * f.y, 4.0 - 6.0 * g.y * g.y + 3.0 * g.y * g.y * g.y, f.y * f.y * f.y) / 6.0; float s = 0.0;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) s += X[x] * Y[y] * texelFetch(tG, ivec2((int(i.x) + x - 1 + ${GA}) % ${GA}, clamp(int(i.y) + y - 1, 0, ${GR - 1})), 0).r; return s; }
// Riller på tværs af retningen d. Giver højden (-1 til 1) og dens hældning
vec3 riller(vec2 p, vec2 d){ vec2 i = floor(p), f = fract(p); vec3 s = vec3(0.0); float w = 0.0;
  for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) { vec2 o = vec2(x, y), q = f - o + (h22(i + o) - 0.5) * 0.9; float k = exp(-dot(q, q) * 2.1), a = dot(q, d) * 6.2831853; s += k * vec3(cos(a), -sin(a) * d * 6.2831853); w += k; } return s / w; }
float gDal = 0.0; // de store kløfter for sig: dér løber lavinerne, og dér står ingen skov
// x = højde, yz = hældning, w = hvor dybt nede i en kløft (-1) eller oppe på en ryg (1)
vec4 fjeld(vec2 u, int n){
  vec2 p = fraPolar(u); float R = length(p - vec2(0.0, uCz)), e = max(2.0, R * 0.012), h = grov(u); vec2 g = vec2(grov(polar(p + vec2(e, 0.0))) - grov(polar(p - vec2(e, 0.0))), grov(polar(p + vec2(0.0, e))) - grov(polar(p - vec2(0.0, e)))) / (2.0 * e);
  float s = -p.y, ud = length(vec2(max(0.0, abs(p.x) - 165.0), max(0.0, max(s - uLen - 70.0, -s - 40.0)))), ind = smoothstep(20.0, 480.0, ud), kav = 0.0, amp = 46.0, fr = 1.0 / 330.0;
  vec2 q = p + (vec2(fb(p * 0.0021), fb(p * 0.0021 + 7.3)) - 0.5) * 240.0;
  float b = fb(p * 0.0013 + 3.0), a0 = smoothstep(0.18, 0.75, length(g)) * ind;
  for (int i = 0; i < n; i++) {
    float l = length(g); vec2 d = vec2(-g.y, g.x) / max(l, 1e-3); vec3 r = riller(q * fr, d);
    float st = smoothstep(0.10, 0.85, l) * a0 * amp, v = r.x; // spidse rygge og runde bunde
    float f = i < 3 ? 0.55 + 0.45 * v : 1.0; h += st * (v * f - 0.12); g += st * r.yz * fr * (i < 3 ? 0.55 + 0.9 * v : 1.0); kav += v * (i < 2 ? 0.42 : 0.16); if (i < 2) gDal += v * 0.5; amp *= 0.47; fr *= 2.07;
  }
  // Kalk ligger i lag: stejle bånd med hylder imellem. Lagene hælder, bugter sig og er ikke lige tykke. Kløfterne skærer tværs igennem dem, og nogle vægge er i ét stykke
  float klippe = smoothstep(0.55, 1.05, length(g)) * ind * smoothstep(-0.34, 0.06, kav), b1 = fb(p * 0.0009 + 21.0), lag = h + dot(p, vec2(0.16, -0.09)) + (b1 - 0.5) * 190.0; lag += (vn(vec2(lag * 0.0125, b1 * 5.0)) - 0.5) * 74.0;
  if (klippe > 0.0) for (int i = 0; i < 2; i++) { float T = i == 0 ? 104.0 : 37.0, a = klippe * (i == 0 ? 0.88 * smoothstep(0.30, 0.62, vn(p * 0.0046)) : 0.66 * smoothstep(0.42, 0.74, vn(p * 0.0098 + 9.0))), t = lag / T * 6.2831853; h -= T * a * sin(t) * 0.1591549; g *= 1.0 - a * cos(t); }
  float m = 10.0; for (int i = 0; i < 2; i++) { float f = 1.0 / m, k = m * 0.055 * ind * (0.3 + a0); vec2 c = p * f + 3.0; float v0 = vn(c); h += (v0 - 0.5) * k; g += vec2(vn(c + vec2(0.1, 0.0)) - v0, vn(c + vec2(0.0, 0.1)) - v0) * 10.0 * f * k; m *= 0.37; }
  return vec4(h, g, kav);
}`;

const M_HOEJDE = `void main(){ float h = clamp((fjeld(uv, 5).x + ${BUND}.0) / ${SPAND}.0, 0.0, 0.99999) * 256.0; vec3 b; b.x = floor(h); h = fract(h) * 256.0; b.y = floor(h); b.z = floor(fract(h) * 256.0); ud = vec4(b / 255.0, 1.0); }`;
const M_FLADE = `void main(){
  vec4 f = fjeld(uv, 8); vec2 p = fraPolar(uv); vec3 N = normalize(vec3(-f.y, 1.0, -f.z)); float R = length(p - vec2(0.0, uCz));
  float a = fb(p * 0.0031), b = fb(p * 0.0075 + 9.0), c = fb(p * 0.05);
  // Vinden kommer fra vest: den blæser kammens ene side ned til klippen og bygger en hængende drive på den anden
  const vec2 V = vec2(0.80, 0.60); float d = 9.0 + R * 0.010, h0 = fjeldhoejde(uv), ned = (h0 - fjeldhoejde(polar(p + V * d))) / d, op = (h0 - fjeldhoejde(polar(p - V * d))) / d;
  float kam = smoothstep(0.55, 1.35, ned + op), lae = kam * smoothstep(0.15, 0.75, ned), luv = kam * smoothstep(0.15, 0.75, op);
  // Sneen bliver liggende i kløfterne, også hvor de er stejle, på hylderne og nedenfor væggene, og ryggene er blæst rene
  float st = N.y - f.w * 0.19 + (a - 0.5) * 0.16 + (c - 0.5) * 0.13, sne = smoothstep(0.595, 0.665, st);
  sne = max(sne, lae * 0.96) * (1.0 - 0.8 * luv * smoothstep(0.35, 0.6, c)); N = normalize(N + vec3(V.x, 0.0, V.y) * lae * 0.8);
  // Skoven når længst op på ryggene mellem kløfterne og bliver tyndere mod trægrænsen. Lavinerne holder deres spor åbne langt ned, og der er lysninger
  float hoej = f.x + (a - 0.5) * 230.0 + (fb(p * 0.0011 + 5.0) - 0.5) * 160.0 - gDal * 75.0 - 150.0 * smoothstep(2200.0, 4200.0, R), spor = smoothstep(-0.10, -0.34, gDal) * smoothstep(-210.0, -40.0, hoej) * smoothstep(0.955, 0.90, N.y);
  float skov = smoothstep(175.0, -20.0, hoej) * smoothstep(0.58, 0.76, N.y) * smoothstep(0.31, 0.55, a * 0.42 + b * 0.36 + c * 0.22 + smoothstep(70.0, -170.0, hoej) * 0.24) * (1.0 - spor);
  ud = vec4(N.xz * 0.5 + 0.5, sne, skov); }`;
const M_SOL = `
void main(){
  float f = fjeldhoejde(uv); vec2 p = fraPolar(uv); float R = length(p - vec2(0.0, uCz)), t = 14.0 + R * 0.012, y = f + 3.0 + R * 0.002, s = 1.0;
  for (int i = 0; i < 56; i++) { vec3 q = vec3(p.x, y, p.y) + uSun * t; vec2 u = polar(q.xz); if (u.y > 1.0 || s <= 0.0) break; s = min(s, 0.5 + (q.y - fjeldhoejde(u)) / t * 42.0); t *= 1.105; }
  s = clamp(s, 0.0, 1.0); s = s * s * (3.0 - 2.0 * s);
  // skyernes skygger: samme skyer som på himlen, set langs solens stråler. Banen selv ligger altid i sol
  if (uDaek > 0.0 && uSun.y > 0.05) { float od = 0.0; vec3 a = vec3(p.x, y, p.y) * 0.001; for (int i = 0; i < 14; i++) { float x = (float(i) + 0.5) / 14.0, h = uBase + uTyk * x; vec3 q = a + uSun * ((h - a.y) / uSun.y); q.y = h; od += taet(q, x, false); } s *= mix(1.0, 0.10 + 0.90 * exp(-od * 34.0 * uTyk / 14.0 / max(uSun.y, 0.3) * 0.5), smoothstep(650.0, 1500.0, R)); }
  ud = vec4(s, 0.0, 0.0, 1.0); }`;

export class Fjeld {
  /** himmel = skyerne, så deres skygger falder det rigtige sted. stoej = det fælles støjbillede fra snow.js. */
  constructor(renderer, himmel, stoej, lille = false) {
    this.r = renderer;
    const T = (w, h, o) => {
      const t = new WebGLRenderTarget(w, h, {
        type: UnsignedByteType,
        format: RGBAFormat,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        generateMipmaps: false,
        depthBuffer: false,
        ...o,
      });
      t.texture.wrapS = RepeatWrapping;
      t.texture.wrapT = ClampToEdgeWrapping;
      return t;
    };
    this.hoejde = T(lille ? 1024 : 2304, lille ? 256 : 576, {
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    });
    this.flade = T(lille ? 3072 : 6144, lille ? 768 : 1536, {
      minFilter: LinearMipmapLinearFilter,
      generateMipmaps: true,
    });
    this.flade.texture.anisotropy = lille ? 2 : 8;
    this.skygge = T(lille ? 1024 : 2048, lille ? 256 : 512, { format: RedFormat });
    this.lavt = T(1024, 256, { minFilter: NearestFilter, magFilter: NearestFilter }); // til at plante skoven efter
    this.grov = new DataTexture(new Float32Array(GA * GR), GA, GR, RedFormat, FloatType);
    this.u = {
      uCz: { value: 0 },
      uLen: { value: 0 },
      tG: { value: this.grov },
      uFjH: { value: this.hoejde.texture },
      uFjF: { value: this.flade.texture },
      uFjS: { value: this.skygge.texture },
      uFjN: { value: stoej },
    };
    const pas = (fs, u) =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader:
          'in vec3 position; out vec2 uv; void main(){ uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader:
          'precision highp float; precision highp sampler2D; precision highp sampler3D; in vec2 uv; out vec4 ud;\n' +
          POLAR +
          fs,
        uniforms: u,
        depthTest: false,
        depthWrite: false,
        blending: NoBlending,
      });
    this.mH = pas(FORM + M_HOEJDE, this.u);
    this.mF = pas(FORM + HOEJDE + M_FLADE, this.u);
    this.mS = pas(HOEJDE + SKYFORM + M_SOL, { ...this.u, ...himmel.uS });
    this.cam = new Camera();
    this.s = new Scene();
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.q = new Mesh(g);
    this.q.frustumCulled = false;
    this.s.add(this.q);
    this.mat = this.#materiale();
    this.net = this.#net(lille ? 576 : 1152, lille ? 110 : 190, 16);
  }
  #koer(m, til) {
    const foer = this.r.getRenderTarget();
    this.q.material = m;
    this.r.setRenderTarget(til);
    this.r.render(this.s, this.cam);
    this.r.setRenderTarget(foer);
  }
  /** Ny bane. farY = de store former, cz = midten af banen. */
  byg(farY, cz, len) {
    const d = this.grov.image.data;
    for (let r = 0; r < GR; r++) {
      const R = R0 * (R1 / R0) ** (r / (GR - 1));
      for (let a = 0; a < GA; a++) {
        const v = (a / GA) * Math.PI * 2;
        d[r * GA + a] = farY(Math.sin(v) * R, cz + Math.cos(v) * R);
      }
    }
    this.grov.needsUpdate = true;
    this.u.uCz.value = cz;
    this.u.uLen.value = len;
    this.#koer(this.mH, this.hoejde);
    this.#koer(this.mF, this.flade);
    this.#koer(this.mF, this.lavt);
    this.sol();
    this.skov = null;
  }
  /** Nyt lys: skyggerne regnes om. */
  sol() {
    this.#koer(this.mS, this.skygge);
  }
  /** Hvor tæt står skoven i dette punkt (0-1)? */
  taethed(x, z) {
    const W = 1024,
      H = 256;
    if (!this.skov) {
      this.skov = new Uint8Array(W * H * 4);
      this.r.readRenderTargetPixels(this.lavt, 0, 0, W, H, this.skov);
    }
    const q = z - this.u.uCz.value,
      u = (Math.atan2(x, q) / (Math.PI * 2) + 1) % 1,
      v = Math.log(Math.max(1, Math.hypot(x, q)) / R0) / Math.log(R1 / R0);
    if (v < 0 || v >= 1) return 0;
    return this.skov[(Math.floor(v * H) * W + Math.floor(u * W)) * 4 + 3] / 255;
  }
  /** Nettet: lodrette skiver som i en lagkage, så dem bag kameraet kan springes over. Højden hentes i kortet. */
  #net(sek, ringe, skiver) {
    const G = new Group(),
      n = sek / skiver,
      N = n + 1,
      idx = [];
    for (let r = 0; r < ringe - 1; r++)
      for (let a = 0; a < n; a++) {
        const q = r * N + a;
        idx.push(q, q + N, q + 1, q + 1, q + N, q + N + 1);
      }
    const I = new BufferAttribute(Uint16Array.from(idx), 1);
    for (let k = 0; k < skiver; k++) {
      const p = new Float32Array(N * ringe * 3);
      for (let r = 0, i = 0; r < ringe; r++)
        for (let a = 0; a < N; a++, i += 3) {
          p[i] = (k * n + a) / sek;
          p[i + 1] = r / (ringe - 1);
        }
      const g = new BufferGeometry(),
        v = ((k + 0.5) / skiver) * Math.PI * 2;
      g.setAttribute('position', new BufferAttribute(p, 3));
      g.setIndex(I);
      g.boundingSphere = new Sphere(new Vector3((Math.sin(v) * R1) / 2, 0, (Math.cos(v) * R1) / 2 - 200), R1 / 2 + 700);
      const m = new Mesh(g, this.mat);
      m.matrixAutoUpdate = false;
      G.add(m);
    }
    return G;
  }
  #materiale() {
    const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
    m.defines = { ...m.defines, EGEN_SOL: 1 };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vW; varying vec2 vPol;\n${POLAR}\n${HOEJDE}`)
        .replace(
          '#include <begin_vertex>',
          `vPol = position.xy; vec2 fp = fraPolar(vPol); vec3 transformed = vec3(fp.x, fjeldhoejde(vPol), fp.y); vW = transformed;`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vW; varying vec2 vPol; uniform sampler2D uFjF, uFjS, uFjN; vec3 gFN;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec4 fl = texture2D(uFjF, vPol); float afst = length(cameraPosition - vW), taet = smoothstep(2600.0, 300.0, afst), st = skStoej(gl_FragCoord.xy + 9.0 + 23.0 * uSkDyb.w);
          vec2 fn = fl.rg * 2.0 - 1.0; gFN = vec3(fn.x, sqrt(max(1.0 - dot(fn, fn), 0.01)), fn.y);
          // Klippens tegning lægges på fra den side, væggen vender: enten langs x eller langs z. Udjævningen over tid blander de to
          vec3 gx = dFdx(vW), gy = dFdy(vW); bool ax = st < fn.x * fn.x / max(dot(fn, fn), 1e-4); vec2 v = vec2(ax ? vW.z : vW.x, vW.y), vx = vec2(ax ? gx.z : gx.x, gx.y), vy = vec2(ax ? gy.z : gy.x, gy.y); v.y += v.x * 0.09;
          vec4 n1 = texture2D(uFjN, vW.xz * 0.0117), lag = vec4(0.5), rev = vec4(0.5); // ren sne og skov har ingen klippe at tegne
          // Nogle vægge er delt i lag og andre af revner, og ingen af dem er snorlige. Med begge dele overalt lignede klippen et vævet tæppe
          if (fl.b < 0.97) { const vec2 A = vec2(0.0042, 0.046), B = vec2(0.034, 0.0058); vec4 n0 = texture2D(uFjN, vW.xz * 0.0027 + 0.31); v += (n0.rg - 0.5) * vec2(70.0, 44.0); lag = textureGrad(uFjN, v * A, vx * A, vy * A); rev = textureGrad(uFjN, v * B + 0.37, vx * B, vy * B);
            lag = mix(vec4(0.5), lag, 0.30 + 0.85 * smoothstep(0.40, 0.56, n0.b)); rev = mix(vec4(0.5), rev, 1.10 - 0.85 * smoothstep(0.42, 0.60, n0.b)); }
          float sne = smoothstep(0.32, 0.68, fl.b + (lag.b - 0.5) * 0.55 * taet + (rev.b - 0.5) * 0.35 * taet + (n1.b - 0.5) * 0.2);
          // Kalk: varmt grå med mørke, våde striber ned langs revnerne
          vec3 sten = mix(vec3(0.070, 0.066, 0.064), vec3(0.330, 0.305, 0.270), clamp(0.5 + (lag.b - 0.5) * 1.15 + (rev.b - 0.5) * 0.95 + (n1.b - 0.5) * 0.4, 0.0, 1.0)); sten *= mix(1.0, 0.55, smoothstep(0.58, 0.72, rev.b) * smoothstep(0.45, 0.65, n1.b)); sten = mix(sten, sten * vec3(1.09, 1.0, 0.87), smoothstep(0.5, 0.75, n1.b));
          sten *= mix(1.0, 0.62, smoothstep(1800.0, 5000.0, afst)); // i det fjerne er det kun de store, mørke vægge, man kan skelne
          vec3 alb = mix(sten, vec3(0.90, 0.915, 0.935) * (0.95 + 0.08 * n1.b), sne);
          // Tæt på står træerne der selv, og jorden imellem dem er sne i skygge. Er de for langt væk til at blive tegnet, får fladen skovens egen farve
          float kr = afst < 2600.0 ? mix(0.5, smoothstep(0.30, 0.72, texture2D(uFjN, vW.xz * 0.055).b), smoothstep(2600.0, 900.0, afst)) : 0.5, sk = smoothstep(0.12, 0.55, fl.a + (n1.b - 0.5) * 0.4), fj = smoothstep(600.0, 1900.0, afst);
          alb = mix(alb * (1.0 - 0.38 * sk * (1.0 - fj)), mix(vec3(0.014, 0.022, 0.020), vec3(0.150, 0.170, 0.190), kr), sk * fj * 0.92);
          gFN = normalize(gFN + vec3(n1.r - 0.5, 0.0, n1.g - 0.5) * 0.3 * taet * sne + (vec3(ax ? 0.0 : rev.r - 0.5, 0.0, ax ? rev.r - 0.5 : 0.0) * 1.1 + vec3(0.0, lag.g - 0.5, 0.0) * 1.2) * (1.0 - sne) * taet);
          gFN = normalize(mix(gFN, vec3(0.0, 1.0, 0.0), sk * fj * 0.35));
          diffuseColor.rgb = alb; gSol = texture2D(uFjS, vPol).r * (1.0 - 0.72 * sk * (1.0 - fj));`,
        )
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gFN, 0.0)).xyz);');
    };
    m.customProgramCacheKey = () => 'fjeld';
    return m;
  }
}
