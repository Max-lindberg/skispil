import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  GLSL3,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  NoBlending,
  OrthographicCamera,
  Quaternion,
  RGBAFormat,
  RawShaderMaterial,
  Scene,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import { lerp, smooth } from '../core/math.js';
import { bevoks } from './bevoksning.js';
import { HOEJDE, POLAR } from './fjeld.js';
import { LAG } from './skygge.js';
import { ARTER, FJERNE, kvistark, mulberry, traeGeometri } from './traeer.js';

/**
 * Skoven. Tæt på er hvert træ et par hundrede grene med nåle og puder af sne (traeer.js). Hvilken art der står hvor, og hvor meget sne den bærer, står i bevoksning.js.
 * Længere væk er det et billede af det samme træ, taget fra otte sider med farve, retning, dybde og skygge, så lyset stadig falder rigtigt på det.
 * Derfor kan der stå over 20.000 træer op ad fjeldsiderne. Træerne langs pisten står, hvor banen siger (terrain.js), for dem kan man køre ind i.
 */
const SIDER = 8,
  BRED = 0.5625, // billedets bredde i forhold til træets højde
  DYB = 0.6, // så dybt er billedet
  NAER = 38, // herfra og ind tegnes grenene. De sidste meter blandes de to udgaver
  BLAND = 8,
  PLADSER = 90,
  SYN = 150, // så langt væk ses driverne om træer og ting
  /** Et tal mellem 0 og 1, som hører til stedet, så det samme træ er ens tæt på og langt væk */
  egetTal = (x, z) => Math.abs(Math.sin(x * 12.9898 + z * 4.1414) * 4375.85) % 1;

const STOEJ = `float skNoise(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;
/**
 * Nåle, bark og sne. Gran er næsten sort mod sneen, og kun spidserne er grønne. Cembra er blåligere, lærkens kviste er gulbrune og et dødt træ gråt.
 * tone og bark kommer fra billederne. fr = træets eget tal, så to af samme art aldrig er helt ens.
 */
const FARVE = `
const vec3 NM[10] = vec3[10](vec3(0.0065, 0.0125, 0.0075), vec3(0.0075, 0.0140, 0.0080), vec3(0.0085, 0.0125, 0.0070), vec3(0.0070, 0.0130, 0.0080), vec3(0.0065, 0.0130, 0.0100), vec3(0.050, 0.032, 0.018), vec3(0.060, 0.055, 0.050), vec3(0.0085, 0.0165, 0.0085), vec3(0.0070, 0.0130, 0.0085), vec3(0.05, 0.04, 0.03));
const vec3 NL[10] = vec3[10](vec3(0.046, 0.064, 0.026), vec3(0.050, 0.072, 0.029), vec3(0.056, 0.060, 0.026), vec3(0.046, 0.066, 0.028), vec3(0.030, 0.050, 0.033), vec3(0.175, 0.118, 0.066), vec3(0.23, 0.22, 0.205), vec3(0.056, 0.088, 0.032), vec3(0.046, 0.070, 0.036), vec3(0.2, 0.15, 0.1));
vec3 naalefarve(float tone, float bark, float fr, int art){
  vec3 n = mix(NM[art], NL[art], tone * tone) * mix(0.72, 1.28, fr); n = mix(n, n * vec3(1.22, 1.0, 0.80), fract(fr * 13.7) * 0.7);
  vec3 b = art == 5 || art == 6 ? n : art == 8 ? mix(vec3(0.030, 0.017, 0.012), vec3(0.135, 0.085, 0.060), tone) : mix(vec3(0.030, 0.023, 0.018), vec3(0.150, 0.130, 0.108), tone); // lav på barken giver de lyse pletter
  return mix(n, b, bark); }
const vec3 SNE = vec3(0.875, 0.895, 0.925);`;
/**
 * Lyset i en krone. Himlens lys når ikke ind til stammen. Nåle og sne er tynde: står solen bag træet, kommer en del af lyset igennem, varmest i spidserne.
 */
const KRONELYS = `
  reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO * gAO * 0.5; reflectedLight.directSpecular *= 0.05 + 0.15 * gSne;
  #if NUM_DIR_LIGHTS > 0
  { vec3 l = directionalLights[0].direction; float bag = clamp(dot(-geometryNormal, l) * 0.6 + 0.4, 0.0, 1.0), imod = clamp(dot(geometryViewDir, -l), 0.0, 1.0); imod *= imod; imod *= imod;
    reflectedLight.directDiffuse *= mix(0.30, 1.0, gAO);
    reflectedLight.directDiffuse += directionalLights[0].color * gSol * RECIPROCAL_PI * gAO * (diffuseColor.rgb * bag * 0.42 + mix(vec3(0.052, 0.045, 0.011), vec3(0.42, 0.41, 0.40), gSne) * gTynd * imod); }
  #endif`;
/** Hvor meget sne bærer denne side af træet? Solsiden har smidt sin, og vinden har pakket den fast i læ. uSolside = fra træet mod middagssolen */
const LAST = `uniform vec2 uSolside; uniform vec4 uVind; uniform float uNysne;
float lastHer(float last, vec2 ud){ return clamp(last + uNysne - 0.20 * dot(ud, uSolside), 0.0, 1.0); }
vec2 svaj(vec3 fod, float y, float h, float fr){ float a = uVind.w * (1.5 - 0.05 * h) + fod.x * 0.05 + fod.z * 0.031 + fr * 2.0; return uVind.xy * (y * y * h * 0.0042 * uVind.z) * (0.45 + 0.55 * sin(a) + 0.3 * sin(a * 2.3 + fr * 6.0)); }`;

export class Skov {
  constructor(renderer, fjeld, lille = false) {
    this.r = renderer;
    this.fjeld = fjeld;
    this.lille = lille;
    const former = ARTER.map((_, k) => traeGeometri(k, lille));
    this.geo = former.map((f) => f.g);
    this.kast = former.map((f) => f.skygge);
    this.antal = new Uint16Array(ARTER.length);
    this.u = {
      uGren: { value: this.#gren() },
      uFoto: { value: null },
      uFotoN: { value: null },
      uNaer: { value: new Vector2(NAER - BLAND, NAER) },
      uSolside: { value: new Vector2(-0.5, -0.86) },
      uVind: { value: new Vector4(1, 0, 0, 0) }, // retning, styrke i m/s og tid
      uNysne: { value: 0 },
      ...fjeld.u,
    };
    this.#fotos();
    this.mNaer = this.#naerMat();
    this.mFjern = this.#fjernMat();
    this.dybde = new MeshDepthMaterial({ map: this.u.uGren.value, alphaTest: 0.38, side: DoubleSide });
    this.dybde.allowOverride = false;
    this.dybde.colorWrite = false;
    this.gruppe = new Group();
    this.naerMesh = this.geo.map((g) => {
      const m = new InstancedMesh(g, this.mNaer, PLADSER);
      g.setAttribute('iL', (m.userData.last = new InstancedBufferAttribute(new Float32Array(PLADSER * 3), 3)));
      m.count = 0;
      m.frustumCulled = false;
      m.receiveShadow = true;
      this.gruppe.add(m);
      return m;
    });
    this.sidst = new Vector3(1e9, 0, 0);
    this.taetpaa = []; // de træer, der tegnes med grene lige nu
    this.naerved = []; // driverne om træer og ting (ting.js). De er så lave, at man kun ser dem på nært hold
  }
  #gren() {
    const s = new Scene(),
      c = new OrthographicCamera(-1, 1, 1, -1, -1, 1),
      g = kvistark(),
      t = new WebGLRenderTarget(this.lille ? 1024 : 2048, this.lille ? 512 : 1024, {
        type: UnsignedByteType,
        format: RGBAFormat,
        minFilter: LinearMipmapLinearFilter,
        magFilter: LinearFilter,
        generateMipmaps: true,
        depthBuffer: false,
      }),
      m = new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader:
          'in vec3 position; in vec3 c; out vec3 f; void main(){ f = c; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'precision highp float; in vec3 f; out vec4 ud; void main(){ ud = vec4(f, 1.0); }',
        side: DoubleSide,
        depthTest: false,
        depthWrite: false,
        blending: NoBlending,
      }),
      q = new Mesh(g, m);
    t.texture.anisotropy = 4;
    q.frustumCulled = false;
    s.add(q);
    this.#tegn(t, s, c, new Color(0, 0, 0), 0);
    g.dispose();
    m.dispose();
    return t.texture;
  }
  #tegn(til, s, c, farve, alfa) {
    const r = this.r,
      gl = r.getRenderTarget(),
      f = r.getClearColor(new Color()),
      a = r.getClearAlpha();
    r.setRenderTarget(til);
    r.setClearColor(farve, alfa);
    r.clear();
    r.render(s, c);
    r.setClearColor(f, a);
    r.setRenderTarget(gl);
  }
  /**
   * Billederne af hver art fra otte sider. Tegnes i dobbelt størrelse og skaleres ned, én art ad gangen, så hver nål tæller med.
   *   farve  R = tone (under 0,2 er det bark), G = sne på et træ med lidt på, B = sne på et tungt træ
   *   form   RG = fladens retning set fra kameraet, B = dybde, A = hvor meget himmel der når ind
   */
  #fotos() {
    const w = this.lille ? 126 : 234,
      h = this.lille ? 224 : 416,
      W = w * SIDER,
      stor = new WebGLRenderTarget(W * 2, h * 2, {
        type: UnsignedByteType,
        format: RGBAFormat,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        generateMipmaps: false,
        count: 2,
      }),
      ark = new WebGLRenderTarget(W, h * FJERNE, {
        type: UnsignedByteType,
        format: RGBAFormat,
        minFilter: LinearMipmapLinearFilter,
        magFilter: LinearFilter,
        generateMipmaps: true,
        depthBuffer: false,
        count: 2,
      }),
      m = new RawShaderMaterial({
        glslVersion: GLSL3,
        uniforms: { uGren: this.u.uGren, uV: { value: 0 } },
        vertexShader: `in vec3 position, normal; in vec2 uv; in vec3 a, pu; uniform mat4 projectionMatrix, viewMatrix; uniform float uV; out vec2 u; out vec3 n; out vec3 b; out float z;
          void main(){ float c = cos(uV), s = sin(uV); mat3 R = mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c); u = uv; n = R * normal; b = vec3(a.x, a.z, 0.0); vec3 p = R * (position - pu * (1.0 - smoothstep(a.z, a.z + 0.3, 0.75))); z = p.z; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
        fragmentShader: `precision highp float; uniform sampler2D uGren; in vec2 u; in vec3 n; in vec3 b; in float z; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
          void main(){ vec4 t = texture(uGren, u); if (t.a < 0.4) discard; t.rgb /= t.a; vec3 N = normalize(n); if (N.z < 0.0) N.z = -N.z * 0.5; bool klat = b.y > -0.5; if (klat) t = vec4(0.35, 1.0 - b.y - 0.1, 0.0, 1.0); else if (!gl_FrontFacing) t.g *= 0.2;
            o0 = vec4(mix(0.25 + 0.75 * t.r, 0.2 * t.r, step(0.5, t.b)), smoothstep(0.60, 0.72, t.g), smoothstep(0.14, 0.24, t.g), 1.0); o1 = vec4(normalize(N).xy * 0.5 + 0.5, z / ${DYB} + 0.5, b.x); }`,
        side: DoubleSide,
      }),
      ned = new RawShaderMaterial({
        glslVersion: GLSL3,
        uniforms: { tA: { value: stor.textures[0] }, tB: { value: stor.textures[1] } },
        vertexShader:
          'in vec3 position; out vec2 uv; void main(){ uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader:
          'precision highp float; uniform sampler2D tA, tB; in vec2 uv; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; void main(){ o0 = texture(tA, uv); o1 = texture(tB, uv); }',
        depthTest: false,
        depthWrite: false,
        blending: NoBlending,
      }),
      s = new Scene(),
      s2 = new Scene(),
      c = new OrthographicCamera(-BRED / 2, BRED / 2, 1.03, -0.03, 0.1, 10),
      r = this.r,
      gl = r.getRenderTarget(),
      auto = r.autoClear,
      f = r.getClearColor(new Color()),
      a = r.getClearAlpha(),
      g = new BufferGeometry();
    c.position.set(0, 0, 5);
    c.updateMatrixWorld();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const hel = new Mesh(g, ned);
    hel.frustumCulled = false;
    s2.add(hel);
    r.setClearColor(0, 0);
    r.autoClear = false;
    for (let k = 0; k < FJERNE; k++) {
      const q = new Mesh(this.geo[k], m);
      q.frustumCulled = false;
      s.add(q);
      stor.viewport.set(0, 0, W * 2, h * 2);
      r.setRenderTarget(stor);
      r.clear();
      for (let i = 0; i < SIDER; i++) {
        m.uniforms.uV.value = (i / SIDER) * Math.PI * 2;
        m.uniformsNeedUpdate = true;
        stor.viewport.set(i * w * 2, 0, w * 2, h * 2);
        r.setRenderTarget(stor);
        r.render(s, c);
      }
      s.remove(q);
      // three laver mindre udgaver af arket, hver gang der er tegnet i det. Det er kun nødvendigt efter den sidste
      ark.texture.generateMipmaps = ark.textures[1].generateMipmaps = k === FJERNE - 1;
      ark.viewport.set(0, k * h, W, h);
      r.setRenderTarget(ark);
      r.render(s2, c);
    }
    r.autoClear = auto;
    r.setClearColor(f, a);
    r.setRenderTarget(gl);
    for (const t of ark.textures) t.anisotropy = 2;
    this.u.uFoto.value = ark.textures[0];
    this.u.uFotoN.value = ark.textures[1];
    stor.dispose();
    m.dispose();
    ned.dispose();
    g.dispose();
  }
  #naerMat() {
    const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: DoubleSide }),
      U = this.u;
    m.defines = { ...m.defines, EGEN_SOL: 1 };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, {
        uGren: U.uGren,
        uNaer: U.uNaer,
        uSolside: U.uSolside,
        uVind: U.uVind,
        uNysne: U.uNysne,
      });
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nattribute vec3 a, pu, iL; varying vec2 vU; varying vec4 vA; varying vec3 vW; flat varying vec3 vL;\n${LAST}`,
        )
        .replace(
          '#include <beginnormal_vertex>',
          '#include <beginnormal_vertex>\nfloat spejl = fract(iL.y * 5.7) < 0.5 ? -1.0 : 1.0; objectNormal.x *= spejl;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          // iL = last af sne, træets eget tal, art. Hvert andet træ er spejlvendt
          transformed.x *= spejl; vec3 r0 = mat3(instanceMatrix) * vec3(transformed.x, 0.0, transformed.z); float rl = length(r0.xz), hh = length(instanceMatrix[1].xyz);
          float bz = lastHer(iL.x, r0.xz / max(rl, 1e-3) * smoothstep(0.1, 0.5, rl)); if (a.z > -0.5) transformed -= pu * vec3(spejl, 1.0, 1.0) * (1.0 - smoothstep(a.z, a.z + 0.3, bz));
          vec2 sv = svaj(instanceMatrix[3].xyz, position.y, hh, iL.y); sv += uVind.xy * a.y * sin(uVind.w * 2.6 + iL.y * 40.0 + a.x * 9.0 + position.y * 31.0) * 0.004 * uVind.z; transformed += (vec3(sv.x, 0.0, sv.y) * mat3(instanceMatrix)) / (hh * hh);
          vU = uv; vA = vec4(a, bz); vL = vec3(iL.y, iL.z, spejl); vW = (instanceMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uGren; uniform vec2 uNaer; varying vec2 vU; varying vec4 vA; varying vec3 vW; flat varying vec3 vL; float gAO, gTynd, gSne;\n${STOEJ}\n${FARVE}`,
        )
        .replace(
          '#include <color_fragment>',
          `float st = skNoise(gl_FragCoord.xy + 17.0 * uSkDyb.w); vec4 t = texture2D(uGren, vU); float al = (t.a - 0.42) / max(fwidth(t.a), 0.001) + 0.5; if (al < 0.2 + 0.6 * st) discard;
          if (smoothstep(uNaer.x, uNaer.y, distance(cameraPosition.xz, vW.xz)) > skNoise(gl_FragCoord.yx + 5.0 + 31.0 * uSkDyb.w)) discard;
          t.rgb /= max(t.a, 0.05); float gr = 1.0 - vA.w, op = (gl_FrontFacing == (vL.z > 0.0)) ? t.g : t.g * 0.2, br = max(0.05, fwidth(t.g));
          gSne = smoothstep(gr - br, gr + br, op); if (vA.z > -0.5) { if (dot(normalize(vNormal), normalize(vViewPosition)) < 0.34 * st) discard; t = vec4(0.9, 1.0, 0.0, 1.0); gSne = 1.0; } // kanten er løs sne og ikke en skåret form
          gAO = vA.x; gTynd = vA.y * vA.y * (abs(vL.y - 4.0) < 0.5 ? 0.35 : 1.0); diffuseColor.rgb = mix(naalefarve(t.r, clamp(t.b, 0.0, 1.0), vL.x, int(vL.y + 0.5)), SNE * (0.90 + 0.10 * t.r), gSne); gSol = solSkygge(vW + uSolD * 0.25, uSolD);`,
        )
        .replace(
          '#include <normal_fragment_begin>',
          'float faceDirection = 1.0; vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;',
        )
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${KRONELYS}`);
    };
    m.customProgramCacheKey = () => 'trae-naer';
    return m;
  }
  #fjernMat() {
    const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }),
      U = this.u;
    m.defines = { ...m.defines, EGEN_SOL: 1 };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec4 iP, iV; uniform vec2 uNaer; uniform sampler2D uFjS; varying vec2 vQ; varying vec3 vR, vB, vW; varying float vH; flat varying float vS, vFj; flat varying vec4 vT;\n${POLAR}\n${HOEJDE}\n${LAST}
          const float TOP[${FJERNE}] = float[${FJERNE}](0.36, 0.44, 0.56, 0.50, 0.86, 0.70, 0.60, 0.50);`,
        )
        .replace(
          '#include <begin_vertex>',
          `// iP = sted og højde, iV = drejning, art + last af sne, eget tal, 0 = højden er regnet ud, ellers hentes den i fjeldets kort, og resten er, hvor tæt skoven står
          vec3 c = iP.xyz; vec2 po = polar(c.xz); bool fjeldtrae = iV.w > 0.5; if (fjeldtrae) c.y = fjeldhoejde(po) - 0.5; float art = floor(iV.y), sp = fract(iV.z * 5.7) < 0.5 ? -1.0 : 1.0;
          vec2 ud = cameraPosition.xz - c.xz; float af = length(ud); ud /= max(af, 1e-3); vec2 p2 = position.xy; if (p2.y > 0.9) p2.x *= TOP[int(min(art, ${FJERNE - 1}.0))];
          vB = vec3(ud.x, 0.0, ud.y); vR = vec3(ud.y, 0.0, -ud.x) * sp; vQ = vec2(p2.x * sp, p2.y); vH = iP.w; vS = sp * (atan(ud.x, ud.y) - iV.x) * ${(SIDER / (Math.PI * 2)).toFixed(6)};
          vT = vec4(art, (iV.y - art) / 0.98, iV.z, fjeldtrae ? (iV.w - 1.0) / 0.9 : -1.0); vFj = textureLod(uFjS, vec2(po.x, max(po.y, 0.01)), 0.0).r;
          vec2 sv = svaj(c, p2.y, iP.w, iV.z); vec3 transformed = c + (vR * vQ.x * ${BRED} + vec3(0.0, p2.y * 1.06 - 0.03, 0.0)) * iP.w + vec3(sv.x, 0.0, sv.y); vW = transformed; if (af < uNaer.x || art > ${FJERNE - 1}.5) transformed = vec3(0.0, -1e5, 0.0);`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uFoto, uFotoN; uniform vec2 uNaer; varying vec2 vQ; varying vec3 vR, vB, vW; varying float vH; flat varying float vS, vFj; flat varying vec4 vT; float gAO, gTynd, gSne; vec3 gFN;\n${STOEJ}\n${FARVE}\n${LAST}`,
        )
        .replace(
          '#include <color_fragment>',
          `float st = skNoise(gl_FragCoord.xy + 17.0 * uSkDyb.w), st2 = skNoise(gl_FragCoord.yx + 5.0 + 31.0 * uSkDyb.w);
          if (smoothstep(uNaer.x, uNaer.y, distance(cameraPosition.xz, vW.xz)) <= st2) discard;
          // to billeder blandes kun midt imellem deres retninger, ellers bliver kronen dobbelt og sløret
          vec2 q0 = vec2(vQ.x + 0.5, vQ.y) / vec2(${SIDER}.0, ${FJERNE}.0), dx = dFdx(q0), dy = dFdy(q0); float side = mod(floor(vS) + step(st2, smoothstep(0.32, 0.68, fract(vS))), ${SIDER}.0);
          vec2 q = q0 + vec2(side, vT.x) / vec2(${SIDER}.0, ${FJERNE}.0); vec4 t = textureGrad(uFoto, q, dx, dy); float px = max(length(dFdx(vQ)), length(dFdy(vQ))) * 416.0;
          float al = mix((t.a - 0.42) * 3.0 + 0.5, t.a * 1.35, clamp((px - 1.5) / 4.0, 0.0, 1.0)); if (al < 0.06 + 0.9 * st) discard;
          vec4 nn = textureGrad(uFotoN, q, dx, dy); t.rgb /= max(t.a, 0.02); nn /= max(t.a, 0.02); vec2 nxy = nn.rg * 2.0 - 1.0; vec3 n3 = vec3(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.04))); gFN = normalize(vR * n3.x + vec3(0.0, n3.y, 0.0) + vB * n3.z);
          float dy2 = (nn.b - 0.5) * ${DYB}; vec2 ud = (vR.xz * vQ.x * ${BRED} + vB.xz * dy2) * vH; float bz = lastHer(vT.y, ud / max(length(ud), 0.5));
          gSne = mix(t.g * smoothstep(0.0, 0.33, bz), t.b, smoothstep(0.33, 0.86, bz)); gAO = clamp(nn.a, 0.0, 1.0); gTynd = gAO * gAO * (1.6 - t.a) * (vT.x == 4.0 ? 0.35 : 1.0); // cembraens nåle er tykke og slipper ikke meget lys igennem
          float bark = 1.0 - smoothstep(0.20, 0.25, t.r); diffuseColor.rgb = mix(naalefarve(mix((t.r - 0.25) / 0.75, t.r * 5.0, bark), bark, vT.z, int(vT.x + 0.5)), SNE * 0.96, gSne);
          vec3 P = vW + vB * dy2 * vH; gSol = vFj * skyggeEn(P + uSolD * 0.35);
          // oppe ad fjeldet er der intet skyggekort: træerne skygger for hinanden forneden og for sig selv på den side, der vender bort
          if (vT.w >= 0.0) { float ind = mix(1.0, smoothstep(0.05, 0.85, vQ.y + (vT.z - 0.5) * 0.35), vT.w); gAO *= mix(0.5, 1.0, ind); gSol *= ind * smoothstep(-0.35, 0.45, dot(normalize(vec3(ud.x, 0.12 * vH, ud.y)), uSolD)); }`,
        )
        .replace(
          '#include <normal_fragment_begin>',
          'float faceDirection = 1.0; vec3 normal = normalize((viewMatrix * vec4(gFN, 0.0)).xyz), nonPerturbedNormal = normal;',
        )
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${KRONELYS}`);
    };
    m.customProgramCacheKey = () => 'trae-fjern';
    return m;
  }

  /** Ny bane: træerne langs pisten, de ekstra bag dem og skoven op ad fjeldsiderne. */
  plant(T, noise) {
    this.slip();
    const L = [], // [x, y, z, højde, drejning, slags]
      rng = mulberry(4242),
      y = (x, s, h) => T.base(x, s) + T.powder(x, -s) * 0.5 - 0.02 * h;
    for (const t of T.trees) L.push([t.x, y(t.x, t.s, t.h), -t.s, t.h * 1.08, t.rot, 0]);
    // Længere ude end man kan køre, står skoven tættere, i klynger
    const skov = T.map.skov ?? 1,
      ekstra = (this.lille ? 500 : 1500) * lerp(0.6, 1, skov);
    for (let i = 0, n = 0; i < 30000 && n < ekstra; i++) {
      const sd = rng() < 0.5 ? -1 : 1,
        d = 61 + rng() * (166 - 61 - T.half),
        x = sd * (T.half + d),
        s = -34 + rng() * (T.len + 105),
        k = noise(x * 0.017, s * 0.017) * 0.75 + noise(x * 0.055 + 9, s * 0.055) * 0.4 + smooth(60, 120, d) * 0.45;
      if (k < rng() * 0.9 - 0.08) continue;
      const h = 5.5 + rng() ** 1.6 * 8.5;
      L.push([x, y(x, s, h), -s, h, rng() * 6.28, 0]);
      n++;
    }
    // op ad fjeldsiderne. Højden slås op på grafikkortet
    const F = [],
      cz = this.fjeld.u.uCz.value,
      antal = this.lille ? 5000 : 21000;
    for (let i = 0; i < 260000 && F.length < antal; i++) {
      const a = rng() * 6.2832,
        R = 172 + rng() ** 1.55 * 1900,
        x = Math.sin(a) * R,
        z = cz + Math.cos(a) * R;
      if (Math.abs(x) < 170 && z > -(T.len + 78) && z < 36) continue;
      const k = this.fjeld.taethed(x, z);
      if (k < 0.12 || k < rng() * 0.9) continue;
      F.push([x, 0, z, (7 + rng() * 8) * (R > 900 ? 1.25 : 1), rng() * 6.28, 0, 0, k]);
    }
    bevoks(L, F, T, noise, this.lille); // art, alder og last af sne
    this.taet = L;
    const alle = [...L, ...F],
      g = new InstancedBufferGeometry(),
      p = new Float32Array(alle.length * 4),
      v = new Float32Array(alle.length * 4);
    alle.forEach(([x, yy, z, h, r, k, last, taet], i) => {
      p.set([x, yy, z, h], i * 4);
      v.set([r, k + last * 0.98, egetTal(x, z), i < L.length ? 0 : 1 + taet * 0.9], i * 4);
    });
    g.setAttribute(
      'position',
      new BufferAttribute(
        new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, 1, 0, -0.5, 1, 0]),
        3,
      ),
    );
    g.setAttribute(
      'normal',
      new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3),
    );
    g.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4, 3, 4, 5]);
    g.setAttribute('iP', new InstancedBufferAttribute(p, 4));
    g.setAttribute('iV', new InstancedBufferAttribute(v, 4));
    g.instanceCount = alle.length;
    this.fjern = new Mesh(g, this.mFjern);
    this.fjern.frustumCulled = false;
    this.gruppe.add(this.fjern);
    // usynlige i billedet: de her træer kaster kun skygge. Delt i stykker ned ad banen, så det nære kort kun tegner dem omkring rytteren
    const S = new Map();
    for (const t of L) {
      if (Math.abs(t[0]) >= 150) continue;
      const k = `${t[5]} ${Math.floor(t[2] / 90)}`;
      if (!S.has(k)) S.set(k, []);
      S.get(k).push(t);
    }
    this.skygger = [...S.values()].map((l) => {
      const m = new InstancedMesh(this.kast[l[0][5]], this.dybde, l.length);
      l.forEach((t, i) => m.setMatrixAt(i, this.#matrix(t)));
      m.layers.set(LAG.fast);
      m.matrixAutoUpdate = false;
      m.castShadow = true;
      m.userData.dybde = this.dybde;
      m.computeBoundingSphere();
      this.gruppe.add(m);
      return m;
    });
    this.sidst.set(1e9, 0, 0);
  }
  #matrix([x, y, z, h, r]) {
    return _M.compose(_p.set(x, y, z), _q.setFromAxisAngle(_op, r), _s.set(h, h, h));
  }
  /** Hvilke træer er så tæt på kameraet, at grenene skal tegnes? */
  naer(c) {
    if (!this.taet || this.sidst.distanceToSquared(c) < 2) return;
    this.sidst.copy(c);
    this.taetpaa.length = 0;
    for (const [m, fra, til] of this.naerved) m.visible = c.z > fra - SYN && c.z < til + SYN;
    const n = this.antal.fill(0),
      m2 = (NAER + 2) ** 2;
    for (const t of this.taet) {
      const k = t[5];
      if ((t[0] - c.x) ** 2 + (t[2] - c.z) ** 2 > m2 || n[k] >= PLADSER) continue;
      this.taetpaa.push(t);
      this.naerMesh[k].setMatrixAt(n[k], this.#matrix(t));
      this.naerMesh[k].userData.last.setXYZ(n[k]++, t[6], egetTal(t[0], t[2]), k);
    }
    this.naerMesh.forEach((m, k) => {
      m.count = n[k];
      m.visible = n[k] > 0;
      m.instanceMatrix.needsUpdate = m.userData.last.needsUpdate = n[k] > 0;
    });
  }
  slip() {
    if (!this.fjern) return;
    this.gruppe.remove(this.fjern, ...this.skygger);
    this.fjern.geometry.dispose();
    for (const m of this.skygger) m.dispose();
    this.fjern = null;
  }
}
const _M = new Matrix4(),
  _p = new Vector3(),
  _s = new Vector3(),
  _q = new Quaternion(),
  _op = new Vector3(0, 1, 0);
