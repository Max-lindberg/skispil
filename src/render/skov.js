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
  WebGLRenderTarget,
} from 'three';
import { clamp, lerp, smooth } from '../core/math.js';
import { HOEJDE, POLAR } from './fjeld.js';
import { LAG } from './skygge.js';

/**
 * Skoven. Tæt på er hver gran et par hundrede grene med nåle og sne på (tegnet nål for nål ved opstart).
 * Længere væk er den et billede af det samme træ, taget fra otte sider med farve, retning og skygge, så lyset stadig falder rigtigt på det.
 * Derfor kan der stå over 20.000 træer op ad fjeldsiderne. Træerne langs pisten står, hvor banen siger (terrain.js), for dem kan man køre ind i.
 */
const SLAGS = 3,
  SIDER = 8,
  BRED = 0.5, // billedets bredde i forhold til træets højde
  NAER = 44, // herfra og ind tegnes grenene. De sidste meter blandes de to udgaver
  BLAND = 8;

function mulberry(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** To grene som flade trekanter: til venstre set ovenfra, til højre fra siden med hængende kviste. R = tone, G = sne, B = bark. */
function grenGeometri() {
  const rng = mulberry(31),
    P = [],
    C = [];
  let ox = -1; // hvilken halvdel af billedet
  const tri = (a, b, c, f) => {
      for (const [x, y] of [a, b, c]) {
        P.push(ox + clamp(x, 0.002, 0.998), clamp(y, -0.495, 0.495) * 2, 0);
        C.push(...f);
      }
    },
    streg = (x, y, v, l, w, f) => {
      const c = Math.cos(v),
        s = Math.sin(v);
      tri([x - s * w, y + c * w], [x + s * w, y - c * w], [x + c * l, y + s * l], f);
    },
    naale = (x, y, v, l, tone) => {
      streg(x, y, v, l, 0.0035, [0.3, 0, 0.7]);
      for (let q = 0; q < l; q += 0.0042) {
        const px = x + Math.cos(v) * q,
          py = y + Math.sin(v) * q,
          k = 0.027 * (0.75 + rng() * 0.5) * (1 - 0.35 * (q / l));
        for (const d of [-1, 1])
          streg(px, py, v + d * (0.55 + rng() * 0.45), k, 0.0021, [clamp(tone + (rng() - 0.5) * 0.5, 0, 1), 0, 0]);
      }
    },
    sne = (x, y, r, fl = 1) => {
      const n = 9,
        f = [0.82 + rng() * 0.18, 1, 0],
        a0 = rng() * 6,
        k = Array.from({ length: n }, (_, i) => {
          const a = a0 + (i / n) * 6.2832,
            q = r * (0.7 + rng() * 0.45);
          return [x + Math.cos(a) * q, y + Math.sin(a) * q * fl];
        });
      for (let i = 0; i < n; i++) tri([x, y], k[i], k[(i + 1) % n], f);
    },
    G = [];
  // ovenfra: en vifte
  const bred = (u) => 0.45 * (1 - u) ** 0.62 * smooth(-0.06, 0.24, u) + 0.03;
  naale(0, 0, 0, 0.97, 0.5);
  for (let i = 0; i < 19; i++)
    for (const d of [-1, 1]) {
      const u = 0.03 + (i / 19) * 0.92 + rng() * 0.02,
        v = d * (0.72 + rng() * 0.28),
        l = Math.min(bred(u) / Math.sin(Math.abs(v)), 1.02 - u) * (0.75 + rng() * 0.32),
        tone = 0.25 + rng() * 0.5;
      for (let j = 1; j < 5; j++) {
        const q = (j / 5) * l;
        for (const e of [-1, 1])
          if (rng() < 0.85)
            naale(u + Math.cos(v) * q, Math.sin(v) * q, v + e * (0.55 + rng() * 0.3), (l - q) * 0.42 + 0.02, tone);
      }
      naale(u, 0, v, l, tone + 0.15);
      G.push([u, 0, v, l]);
    }
  for (const [u, y, v, l] of G)
    for (let q = 0.02; q < l; q += 0.03)
      if (rng() < 0.62) sne(u + Math.cos(v) * q, y + Math.sin(v) * q, 0.014 + rng() * 0.026 * (1 - (0.5 * q) / l));
  for (let q = 0.03; q < 0.95; q += 0.028) if (rng() < 0.8) sne(q, (rng() - 0.5) * 0.02, 0.022 + rng() * 0.024);
  // fra siden: kviste, der hænger
  ox = 0;
  const ryg = (u) => 0.3 - u * u * 0.12;
  for (let i = 0; i < 46; i++) {
    const u = 0.02 + (i / 46) * 0.94,
      l = (0.62 * (1 - u) ** 0.7 * smooth(-0.1, 0.3, u) + 0.05) * (0.5 + rng() * 0.6),
      v = -1.5 + (rng() - 0.35) * 0.55;
    naale(u, ryg(u), v, l, 0.2 + rng() * 0.45);
    for (let j = 1; j < 4; j++)
      naale(
        u + Math.cos(v) * l * j * 0.25,
        ryg(u) + Math.sin(v) * l * j * 0.25,
        v + (rng() < 0.5 ? 0.6 : -0.6),
        l * 0.24,
        0.2 + rng() * 0.4,
      );
  }
  for (let u = 0; u < 0.95; u += 0.05) naale(u, ryg(u), -0.24 * u, 0.06, 0.5);
  for (let u = 0.02; u < 0.96; u += 0.024) if (rng() < 0.86) sne(u, ryg(u) + 0.012, 0.024 + rng() * 0.02, 0.62);
  // et hjørne med ren bark til stammen
  tri([0.96, -0.5], [1, -0.5], [1, -0.44], [0.5, 0, 1]);
  tri([0.96, -0.5], [1, -0.44], [0.96, -0.44], [0.5, 0, 1]);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(P), 3));
  g.setAttribute('c', new BufferAttribute(Float32Array.from(C), 3));
  return g;
}

/** En gran med højden 1: stamme, grene i kranse og hængende kviste. `ao` = hvor meget lys der når derind. */
function traeGeometri(slags, kranse, tal) {
  const rng = mulberry(slags * 97 + 5),
    smal = [0.165, 0.195, 0.14][slags],
    P = [],
    N = [],
    U = [],
    A = [],
    I = [],
    v3 = (x, y, z, n, u, v, ao) => {
      const l = Math.hypot(...n) || 1;
      P.push(x, y, z);
      N.push(n[0] / l, n[1] / l, n[2] / l);
      U.push(u, v);
      A.push(ao);
      return P.length / 3 - 1;
    };
  // stammen
  for (let i = 0; i < 6; i++)
    for (const [y, r] of [
      [-0.04, 0.0135],
      [0.96, 0.002],
    ]) {
      const a = (i / 5) * 6.2832;
      v3(Math.sin(a) * r, y, Math.cos(a) * r, [Math.sin(a), 0.1, Math.cos(a)], 0.99, 0.02, y < 0 ? 0.55 : 0.4);
    }
  for (let i = 0; i < 5; i++) I.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  let az = rng() * 6;
  for (let i = 0; i < kranse; i++) {
    const t = 0.075 + 0.895 * (i / (kranse - 1)) ** 0.94,
      L = smal * (1 - t) ** 0.78 * (0.88 + rng() * 0.24) + 0.013,
      n = t > 0.93 ? 3 : t > 0.8 ? tal - 2 : tal;
    for (let b = 0; b < n; b++) {
      az += 6.2832 / n + (rng() - 0.5) * 0.7 + (b ? 0 : 1.1);
      const l = L * (0.58 + rng() * 0.66),
        op = lerp(-0.34, 0.95, t ** 2.1) + (rng() - 0.5) * 0.24,
        haeng = l * (0.34 * (1 - t) + 0.04),
        y0 = t + (rng() - 0.5) * 0.045 * (1 - t * 0.7),
        s = Math.sin(az),
        c = Math.cos(az),
        w = l * lerp(0.52, 0.42, t),
        k0 = P.length / 3,
        dyb = lerp(0.62, 1, t);
      for (let j = 0; j < 4; j++) {
        const q = j / 3,
          r = q * l * Math.cos(op) + 0.004,
          y = y0 + q * l * Math.sin(op) - haeng * q * q;
        for (const v of [-1, 0, 1])
          v3(
            s * r + c * v * w,
            y - Math.abs(v) * w * 0.3,
            c * r - s * v * w,
            [s * (0.35 + 0.5 * q) + c * v * 0.45, 0.85, c * (0.35 + 0.5 * q) - s * v * 0.45],
            q * 0.5,
            0.5 + v * 0.5,
            clamp(0.16 + 0.84 * q ** 0.8 + Math.abs(v) * 0.12, 0, 1) * dyb,
          );
      }
      for (let j = 0; j < 3; j++)
        for (let v = 0; v < 2; v++) {
          const q = k0 + j * 3 + v;
          I.push(q, q + 3, q + 1, q + 1, q + 3, q + 4);
        }
      // de hængende kviste under grenen
      if (t < 0.93) {
        const k1 = P.length / 3,
          hh = l * 0.62;
        for (let j = 0; j < 4; j++) {
          const q = j / 3,
            r = q * l * Math.cos(op) + 0.004,
            y = y0 + q * l * Math.sin(op) - haeng * q * q + hh * 0.2,
            d = b % 2 ? 1 : -1;
          for (const v of [0, 1])
            v3(
              s * r + c * d * v * hh * 0.12,
              y - v * hh,
              c * r - s * d * v * hh * 0.12,
              [s * 0.9 + c * d * 0.45, 0.25, c * 0.9 - s * d * 0.45],
              0.5 + q * 0.5,
              1 - v,
              clamp(0.12 + 0.7 * q, 0, 1) * dyb * (1 - v * 0.35),
            );
        }
        for (let j = 0; j < 3; j++) {
          const q = k1 + j * 2;
          I.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
        }
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(P), 3));
  g.setAttribute('normal', new BufferAttribute(Float32Array.from(N), 3));
  g.setAttribute('uv', new BufferAttribute(Float32Array.from(U), 2));
  g.setAttribute('ao', new BufferAttribute(Float32Array.from(A), 1));
  g.setIndex(I);
  return g;
}

const STOEJ = `float skNoise(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;
/** Nåle, bark og sne. tone, sne og bark fra billederne. fr = træets eget tal, så to graner aldrig er helt ens. */
const FARVE = `
vec3 granfarve(vec3 t, float fr, float op){
  vec3 n = mix(vec3(0.011, 0.024, 0.014), vec3(0.058, 0.090, 0.040), t.r * t.r); n *= mix(0.7, 1.3, fr); n = mix(n, vec3(0.115, 0.085, 0.062) * (0.4 + t.r), t.b);
  float s = clamp(t.g * mix(0.55, 1.2, fract(fr * 7.3)) * op, 0.0, 1.0); return mix(n, vec3(0.86, 0.885, 0.92) * (0.86 + 0.14 * t.r), s); }`;
/** Lyset i en krone: himlens lys når ikke ind til stammen, og sneen på grenene lyser igennem, når solen står bag træet. */
const KRONELYS = `
  reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO * gAO; reflectedLight.directSpecular *= 0.4;
  #if NUM_DIR_LIGHTS > 0
  { vec3 l = directionalLights[0].direction; float bag = clamp(dot(-geometryNormal, l) * 0.6 + 0.4, 0.0, 1.0); reflectedLight.directDiffuse += directionalLights[0].color * gSol * bag * gAO * diffuseColor.rgb * RECIPROCAL_PI * 0.42; reflectedLight.directDiffuse *= mix(0.35, 1.0, gAO); }
  #endif`;

export class Skov {
  constructor(renderer, fjeld, lille = false) {
    this.r = renderer;
    this.fjeld = fjeld;
    this.lille = lille;
    this.geo = [0, 1, 2].map((k) => traeGeometri(k, lille ? 17 : 23, lille ? 5 : 6));
    this.u = {
      uGren: { value: this.#gren() },
      uFoto: { value: null },
      uFotoN: { value: null },
      uNaer: { value: new Vector2(NAER - BLAND, NAER) },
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
      const m = new InstancedMesh(g, this.mNaer, 90);
      m.count = 0;
      m.frustumCulled = false;
      m.receiveShadow = true;
      this.gruppe.add(m);
      return m;
    });
    this.sidst = new Vector3(1e9, 0, 0);
  }
  #gren() {
    const s = new Scene(),
      c = new OrthographicCamera(-1, 1, 1, -1, -1, 1),
      g = grenGeometri(),
      t = new WebGLRenderTarget(1024, 512, {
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
    this.#tegn(t, s, c, new Color(0.4, 0.3, 0), 0);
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
  /** Billederne af hver slags gran fra otte sider. Tegnes i dobbelt størrelse og skaleres ned, så hver nål tæller med. */
  #fotos() {
    const w = this.lille ? 128 : 256,
      h = w * 2,
      W = w * SIDER,
      H = h * SLAGS,
      stor = new WebGLRenderTarget(W * 2, H * 2, {
        type: UnsignedByteType,
        format: RGBAFormat,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        generateMipmaps: false,
        count: 2,
      }),
      lille = new WebGLRenderTarget(W, H, {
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
        vertexShader: `in vec3 position, normal; in vec2 uv; in float ao; uniform mat4 projectionMatrix, viewMatrix; uniform float uV; out vec2 u; out vec3 n; out float a;
          void main(){ float c = cos(uV), s = sin(uV); mat3 R = mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c); u = uv; n = R * normal; a = ao; gl_Position = projectionMatrix * viewMatrix * vec4(R * position, 1.0); }`,
        fragmentShader: `precision highp float; uniform sampler2D uGren; in vec2 u; in vec3 n; in float a; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
          void main(){ vec4 t = texture(uGren, u); if (t.a < 0.4) discard; vec3 N = normalize(n); if (!gl_FrontFacing) t.g *= 0.25; o0 = vec4(t.rgb, 1.0); o1 = vec4(N * 0.5 + 0.5, a); }`,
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
      c = new OrthographicCamera(-BRED / 2, BRED / 2, 1.03, -0.03, 0.1, 10),
      r = this.r,
      gl = r.getRenderTarget(),
      auto = r.autoClear,
      f = r.getClearColor(new Color()),
      a = r.getClearAlpha();
    c.position.set(0, 0, 5);
    c.updateMatrixWorld();
    r.setRenderTarget(stor);
    r.setClearColor(0, 0);
    r.clear();
    r.autoClear = false;
    for (let k = 0; k < SLAGS; k++) {
      const q = new Mesh(this.geo[k], m);
      q.frustumCulled = false;
      s.add(q);
      for (let i = 0; i < SIDER; i++) {
        m.uniforms.uV.value = (i / SIDER) * Math.PI * 2;
        m.uniformsNeedUpdate = true;
        stor.viewport.set(i * w * 2, k * h * 2, w * 2, h * 2);
        r.setRenderTarget(stor);
        r.render(s, c);
      }
      s.remove(q);
    }
    r.autoClear = auto;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const q = new Mesh(g, ned);
    q.frustumCulled = false;
    s.add(q);
    r.setRenderTarget(lille);
    r.render(s, c);
    r.setClearColor(f, a);
    r.setRenderTarget(gl);
    for (const t of lille.textures) t.anisotropy = 2;
    this.u.uFoto.value = lille.textures[0];
    this.u.uFotoN.value = lille.textures[1];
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
      Object.assign(s.uniforms, { uGren: U.uGren, uNaer: U.uNaer });
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float ao; varying vec2 vU; varying float vA, vF; varying vec3 vW;',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvU = uv; vA = ao; vec4 w0 = instanceMatrix * vec4(position, 1.0); vW = w0.xyz; vF = fract(instanceMatrix[3].x * 3.17 + instanceMatrix[3].z * 1.31);',
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uGren; uniform vec2 uNaer; varying vec2 vU; varying float vA, vF; varying vec3 vW; float gAO;\n${STOEJ}\n${FARVE}`,
        )
        .replace(
          '#include <color_fragment>',
          `float st = skNoise(gl_FragCoord.xy + 17.0 * uSkDyb.w); vec4 t = texture2D(uGren, vU); float al = (t.a - 0.42) / max(fwidth(t.a), 0.001) + 0.5; if (al < 0.2 + 0.6 * st) discard;
          if (smoothstep(uNaer.x, uNaer.y, distance(cameraPosition.xz, vW.xz)) > skNoise(gl_FragCoord.yx + 5.0 + 31.0 * uSkDyb.w)) discard;
          gAO = vA; diffuseColor.rgb = granfarve(t.rgb, vF, gl_FrontFacing ? 1.0 : 0.22); gSol = solSkygge(vW + uSolD * 0.25, uSolD);`,
        )
        .replace(
          '#include <normal_fragment_begin>',
          'float faceDirection = 1.0; vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;',
        )
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${KRONELYS}`);
    };
    m.customProgramCacheKey = () => 'gran-naer';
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
          attribute vec4 iP, iV; uniform vec2 uNaer; uniform sampler2D uFjS; varying vec2 vQ; varying vec3 vR, vB, vW; varying float vH; flat varying float vS, vK, vF, vFj;\n${POLAR}\n${HOEJDE}`,
        )
        .replace(
          '#include <begin_vertex>',
          `// iP = sted og højde, iV = drejning, slags, eget tal, 1 = højden hentes i fjeldets kort
          vec3 c = iP.xyz; vec2 po = polar(c.xz); if (iV.w > 0.5) c.y = fjeldhoejde(po) - 0.5;
          vec2 ud = cameraPosition.xz - c.xz; float af = length(ud); ud /= max(af, 1e-3);
          vB = vec3(ud.x, 0.0, ud.y); vR = vec3(ud.y, 0.0, -ud.x); vQ = position.xy; vH = iP.w; vS = (atan(ud.x, ud.y) - iV.x) * ${(SIDER / (Math.PI * 2)).toFixed(6)}; vK = iV.y; vF = iV.z; vFj = textureLod(uFjS, vec2(po.x, max(po.y, 0.01)), 0.0).r;
          vec3 transformed = c + (vR * position.x * ${BRED.toFixed(2)} + vec3(0.0, position.y * 1.06 - 0.03, 0.0)) * iP.w; vW = transformed; if (af < uNaer.x) transformed = vec3(0.0, -1e5, 0.0);`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uFoto, uFotoN; uniform vec2 uNaer; varying vec2 vQ; varying vec3 vR, vB, vW; varying float vH; flat varying float vS, vK, vF, vFj; float gAO; vec3 gFN;\n${STOEJ}\n${FARVE}`,
        )
        .replace(
          '#include <color_fragment>',
          `float st = skNoise(gl_FragCoord.xy + 17.0 * uSkDyb.w), st2 = skNoise(gl_FragCoord.yx + 5.0 + 31.0 * uSkDyb.w);
          if (smoothstep(uNaer.x, uNaer.y, distance(cameraPosition.xz, vW.xz)) <= st2) discard;
          vec2 q0 = vec2(vQ.x + 0.5, vQ.y) / vec2(${SIDER}.0, ${SLAGS}.0), dx = dFdx(q0), dy = dFdy(q0); float side = mod(floor(vS) + step(st2, fract(vS)), ${SIDER}.0);
          vec2 q = q0 + vec2(side, vK) / vec2(${SIDER}.0, ${SLAGS}.0); vec4 t = textureGrad(uFoto, q, dx, dy), nn = textureGrad(uFotoN, q, dx, dy); float px = max(length(dFdx(vQ)), length(dFdy(vQ))) * 512.0;
          float al = mix((t.a - 0.42) * 3.0 + 0.5, t.a * 1.35, clamp((px - 1.5) / 4.0, 0.0, 1.0)); if (al < 0.06 + 0.9 * st) discard;
          t.rgb /= max(t.a, 0.02); nn /= max(t.a, 0.02); vec3 n3 = nn.rgb * 2.0 - 1.0; gFN = normalize(vR * n3.x + vec3(0.0, n3.y, 0.0) + vB * n3.z);
          gAO = clamp(nn.a, 0.0, 1.0) * mix(0.55, 1.0, smoothstep(0.0, 0.5, vQ.y)); diffuseColor.rgb = granfarve(t.rgb, vF, 1.0);
          gSol = vFj * skyggeEn(vW + uSolD * (0.2 * vH * (1.0 - vQ.y) + 0.8));`,
        )
        .replace(
          '#include <normal_fragment_begin>',
          'float faceDirection = 1.0; vec3 normal = normalize((viewMatrix * vec4(gFN, 0.0)).xyz), nonPerturbedNormal = normal;',
        )
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${KRONELYS}`);
    };
    m.customProgramCacheKey = () => 'gran-fjern';
    return m;
  }

  /** Ny bane: træerne langs pisten, de ekstra bag dem og skoven op ad fjeldsiderne. */
  plant(T, noise) {
    this.slip();
    const L = [], // [x, y, z, højde, drejning, slags]
      rng = mulberry(4242),
      y = (x, s, h) => T.base(x, s) + T.powder(x, -s) * 0.5 - 0.02 * h;
    for (const t of T.trees) L.push([t.x, y(t.x, t.s, t.h), -t.s, t.h * 1.08, t.rot, t.kind % SLAGS]);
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
      L.push([x, y(x, s, h), -s, h, rng() * 6.28, Math.floor(rng() * SLAGS)]);
      n++;
    }
    this.taet = L;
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
      F.push([x, 0, z, (7 + rng() * 8) * (R > 900 ? 1.25 : 1), rng() * 6.28, Math.floor(rng() * SLAGS)]);
    }
    const alle = [...L, ...F],
      g = new InstancedBufferGeometry(),
      p = new Float32Array(alle.length * 4),
      v = new Float32Array(alle.length * 4);
    alle.forEach(([x, yy, z, h, r, k], i) => {
      p.set([x, yy, z, h], i * 4);
      v.set([r, k, (x * 3.17 + z * 1.31 + 4000) % 1, i < L.length ? 0 : 1], i * 4);
    });
    g.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3),
    );
    g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('iP', new InstancedBufferAttribute(p, 4));
    g.setAttribute('iV', new InstancedBufferAttribute(v, 4));
    g.instanceCount = alle.length;
    this.fjern = new Mesh(g, this.mFjern);
    this.fjern.frustumCulled = false;
    this.gruppe.add(this.fjern);
    // usynlige i billedet: de her træer kaster kun skygge
    this.skygger = this.geo.map((geo, k) => {
      const l = L.filter((t) => t[5] === k && Math.abs(t[0]) < 150),
        m = new InstancedMesh(geo, this.dybde, l.length);
      l.forEach((t, i) => m.setMatrixAt(i, this.#matrix(t)));
      m.layers.set(LAG.fast);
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
    const n = [0, 0, 0],
      m2 = (NAER + 2) ** 2;
    for (const t of this.taet) {
      if ((t[0] - c.x) ** 2 + (t[2] - c.z) ** 2 > m2 || n[t[5]] >= 90) continue;
      this.naerMesh[t[5]].setMatrixAt(n[t[5]]++, this.#matrix(t));
    }
    this.naerMesh.forEach((m, k) => {
      m.count = n[k];
      m.visible = n[k] > 0;
      m.instanceMatrix.needsUpdate = true;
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
