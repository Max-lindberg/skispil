import {
  AddEquation,
  BufferAttribute,
  Camera,
  Color,
  CustomBlending,
  DoubleSide,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OneFactor,
  RGBAFormat,
  RawShaderMaterial,
  Scene,
  UnsignedByteType,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import { SPOR } from './liv/spor.js';

/**
 * Hvor der bliver kørt, landet og gået på bakken: et kort over hele banen, tegnet én gang, når den bygges. Sneens overflade (render/snow.js) blander sine slags sne efter det.
 *   R  slidt glat af ski: tilløb, afsæt og den linje, folk følger
 *   G  kørt i stykker: landinger, udløb fra rails og steder, hvor man bremser
 *   B  fodspor: op langs hop og rails og ved startstederne
 *   A  nåle og bark under træerne
 * Alt er regnet ud fra terrænet, så det passer på enhver bane. Hvad en del kan, står i natur.js.
 */
const PUNKT = 0.42, // meter pr. punkt. Finere koster 6 MB mere og kan ikke ses, for alle kanter er bløde
  SLAGS = { stribe: 0, landing: 1, gang: 2, naale: 3, flade: 4 };

const VS = `precision highp float; in vec3 position; in vec4 aSted, aForm; in float aFroe; uniform vec4 uO; out vec2 vL, vP; flat out vec4 vF; flat out float vFro;
void main(){ float c = cos(aSted.w), n = sin(aSted.w); vec2 q = position.xy * aForm.xy; // q.x = til højre, q.y = fremad ned ad bakken
  vec2 p = vec2(aSted.x + c * q.x + n * q.y, -(aSted.y - n * q.x + c * q.y)); vL = q; vP = p; vF = aForm; vFro = aFroe; gl_Position = vec4((p - uO.xy) * uO.zw * 2.0 - 1.0, 0.0, 1.0); }`,
  FS = `precision highp float; in vec2 vL, vP; flat in vec4 vF; flat in float vFro; out vec4 ud;
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
void main(){
  // ingen lige kanter: hver form er bulet efter støj, og den når nul, før firkanten slutter
  vec2 v = vec2(n2(vP * 0.33 + vFro), n2(vP * 0.33 + vFro + 51.0)) - 0.5 + 0.55 * (vec2(n2(vP * 1.1 + 9.0), n2(vP * 1.1 + 77.0)) - 0.5), a = abs(vL + v * min(vF.xy * 0.95, vec2(3.0, 9.0))) / vF.xy * 1.3; float t = vF.z, k = vF.w, fro = vFro, ende = smoothstep(1.0, 0.70, a.y) * smoothstep(1.0, 0.30, a.x); ud = vec4(0.0);
  if (t < 0.5) { // lange striber i køreretningen, tættest på midten
    float st = n2(vec2(vL.x * 3.1 + fro, vL.y * 0.10)) * 0.6 + n2(vec2(vL.x * 7.0 + fro * 3.0, vL.y * 0.22)) * 0.4; ud.r = k * ende * smoothstep(0.22, 0.62, st + 0.32 * (1.0 - a.x)); ud.g = k * 0.16 * ende * n2(vP * 0.8 + fro);
  } else if (t < 1.5) { // landing: hårdest ramt lige efter knækket
    float n = n2(vP * 0.45 + fro) * 0.55 + n2(vP * 1.4 + fro * 2.0) * 0.45; ud.g = k * ende * smoothstep(0.18, 0.60, n + 0.28 * (1.0 - a.x) + 0.12); ud.r = k * 0.3 * ende * smoothstep(0.55, 0.75, n2(vec2(vL.x * 2.2 + fro, vL.y * 0.12)));
  } else if (t < 2.5) { ud.b = k * smoothstep(1.0, 0.35, a.x) * smoothstep(1.0, 0.8, a.y) * smoothstep(0.18, 0.5, n2(vP * 0.7 + fro) + 0.15); ud.g = ud.b * 0.2; }
  else if (t < 3.5) ud.a = k * smoothstep(1.0, 0.15, length(a)) * (0.5 + n2(vP * 2.3 + fro));
  else ud.r = k * ende * (0.6 + 0.4 * n2(vec2(vL.x * 4.0 + fro, vL.y * 0.15))); // afsættets flade: skubbet glat
}`;

/** Et tal, der skifter, når fodsporene gør. */
const fodspor = () => SPOR.length + (SPOR[0]?.x ?? 0) + (SPOR[SPOR.length - 1]?.z ?? 0);

export class Brug {
  constructor(game) {
    this.game = game;
    this.u = game.snow.uniforms;
  }
  bane(T) {
    this.T = T;
    this.fod = fodspor();
    this.#kortet(T);
  }
  /** Livet på bjerget (liv.js) stiller først sine folk op, når kortet er tegnet. Er deres fodspor skiftet ud siden, tegnes det om i det første billede, og kun dér. */
  trin() {
    if (!this.T) return;
    if (this.fod !== fodspor()) this.#kortet(this.T);
    this.T = null;
  }
  #kortet(T) {
    const r = this.game.renderer,
      S = [], // [x, s, drejning, halv bredde, halv længde, slags, styrke]
      laeg = (slags, x, s, yaw, hb, hl, k = 1) => S.push([x, s, yaw, hb, hl, SLAGS[slags], k]),
      // langs en akse: u meter frem og v meter til højre
      paa = (k, u, v) => [k.x0 + k.n * u + k.c * v, k.s0 + k.c * u - k.n * v];
    for (const k of T.kickers) {
      const land = Math.min(k.end - k.knuckle, 26);
      laeg('flade', ...paa(k, k.L * 0.6, 0), k.yaw, k.halfW * 0.95, k.L * 0.42, 0.55);
      laeg('stribe', ...paa(k, k.L * 0.6, 0), k.yaw, k.halfW * 0.7, k.L * 0.44, 0.9);
      laeg('stribe', ...paa(k, -14, 0), k.yaw, 2.2, 18, 0.8);
      laeg('landing', ...paa(k, k.knuckle + land / 2 + 1, 0), k.yaw, k.halfL * 1.15, land / 2 + 6, 1);
      laeg('stribe', ...paa(k, k.end + 8, 0), k.yaw, 3.2, 16, 0.55);
      // op langs siden af hoppet går de, der vil prøve igen: i den flade sne lige uden for blokken
      for (const d of [-1, 1]) {
        let v = k.halfW + 0.8;
        const fri = (u) => {
          const [x, s] = paa(k, u, d * v);
          return Math.abs(T.height(x, -s) - T.base(x, s)) < 0.04;
        };
        while (v < 24 && !(fri(k.L * 0.5) && fri(k.L) && fri(k.knuckle) && fri(k.knuckle + 6))) v += 0.4;
        if (v > 23) continue;
        laeg('gang', ...paa(k, k.knuckle * 0.6, d * (v + 1.2)), k.yaw, 0.8, k.knuckle * 0.62, 0.8);
        // brokker, der er faldet ned langs foden af væggen
        for (let u = k.L * 0.35; u < k.knuckle; u += 5)
          laeg('landing', ...paa(k, u, d * (v - 0.1)), k.yaw, 0.9, 4.5, 0.75);
      }
    }
    for (const q of T.rails) {
      const a = q.pts[0],
        b = q.pts[q.pts.length - 1],
        yaw = ((q.o.yaw || 0) * Math.PI) / 180,
        c = Math.cos(yaw),
        n = Math.sin(yaw);
      for (const d of [-1, 1])
        laeg(
          'gang',
          (a.x + b.x) / 2 + c * d * (q.hw + 0.9),
          -(a.z + b.z) / 2 - n * d * (q.hw + 0.9),
          yaw,
          0.55,
          q.len / 2 + 3,
          0.75,
        );
      laeg('stribe', a.x - n * 9, -a.z - c * 9, yaw, 1.3, 9, 0.75);
      laeg('landing', b.x + n * 6, -b.z + c * 6, yaw, 3.2, 10, 0.85);
    }
    for (const sp of T.map.spawns) {
      laeg('landing', sp.x, sp.s + 2, 0, 4.5, 6, 0.6);
      laeg('gang', sp.x, sp.s - 1, 0, 3, 3.5, 0.7);
    }
    // foran huset er sneen trådt fast hele vejen fra bordene til trappen
    if (T.hus) for (const [slags, k] of [['gang', 1], ['landing', 0.5]]) laeg(slags, T.hus.x, T.hus.s - 9, 0, 14, 4.2, k); // prettier-ignore
    // folk følger midten af hver linje, men ingen kører præcis samme sted
    const linjer = T.linjer?.L ?? [null],
      midte = (k, s) => (T.linjer ? T.linjer.midte(k, s) : 0),
      vip = (i) => Math.abs(Math.sin(i * 127.1 + 11.7) * 43758.5453) % 1;
    linjer.forEach((_, k) => {
      const bred = T.linjer ? (s) => T.linjer.bredde(k, s) : () => T.half * 0.5;
      for (let j = 0; j < 4; j++) {
        // fire strømme, der bugter sig hver sin vej ned over linjen
        const f = vip(k * 13 + j) * 6.28,
          v = (s) => bred(s) * (0.1 + 0.19 * j) * Math.sin(s * (0.021 + 0.006 * j) + f + 0.7 * Math.sin(s * 0.013 + j));
        for (let s = 6; s < T.len - 14; s += 10) {
          const x0 = midte(k, s) + v(s),
            x1 = midte(k, s + 12) + v(s + 12);
          laeg('stribe', (x0 + x1) / 2, s + 6, Math.atan2(x1 - x0, 12), 2.3 + j * 0.4, 11, 0.62 - j * 0.09);
        }
      }
    });
    for (const t of T.trees ?? []) if (t.near) laeg('naale', t.x, t.s, 0, 1.4, 1.6, 0.7);
    for (const m of T.obstacles) if (m.navn === 'mast') laeg('gang', m.x, -m.z, 0, 0.9, 0.9, 0.5);
    for (const { x, z } of SPOR) laeg('gang', x, -z, 0, 0.6, 0.6, 0.8);

    const n = S.length,
      A = new Float32Array(n * 4),
      B = new Float32Array(n * 4),
      C = new Float32Array(n);
    S.forEach(([x, s, yaw, hb, hl, t, k], i) => {
      A.set([x, s, 0, yaw], i * 4);
      B.set([hb, hl, t, k], i * 4);
      C[i] = (i * 7.13) % 97;
    });
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    g.setAttribute('aSted', new InstancedBufferAttribute(A, 4));
    g.setAttribute('aForm', new InstancedBufferAttribute(B, 4));
    g.setAttribute('aFroe', new InstancedBufferAttribute(C, 1));
    g.instanceCount = n;
    const x0 = -T.half - 24,
      x1 = T.half + 24,
      z0 = -(T.len + 40),
      z1 = 30,
      O = new Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)),
      m = new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VS,
        fragmentShader: FS,
        uniforms: { uO: { value: O } },
        depthTest: false,
        depthWrite: false,
        blending: CustomBlending,
        blendEquation: AddEquation,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        blendSrcAlpha: OneFactor,
        blendDstAlpha: OneFactor,
        transparent: true,
        side: DoubleSide, // akserne er vendt i kortet, så firkanterne ligger med bagsiden opad
      }),
      q = new Mesh(g, m),
      s = new Scene(),
      foer = r.getRenderTarget(),
      farve = r.getClearColor(new Color()),
      alfa = r.getClearAlpha(),
      auto = r.autoClear;
    q.frustumCulled = false;
    s.add(q);
    this.kort?.dispose();
    this.kort = new WebGLRenderTarget(
      Math.min(4096, Math.ceil((x1 - x0) / PUNKT)),
      Math.min(8192, Math.ceil((z1 - z0) / PUNKT)),
      {
        type: UnsignedByteType,
        format: RGBAFormat,
        minFilter: LinearMipmapLinearFilter,
        magFilter: LinearFilter,
        generateMipmaps: true,
        depthBuffer: false,
      },
    );
    r.setRenderTarget(this.kort);
    r.setClearColor(0, 0);
    r.clear();
    r.autoClear = false;
    r.render(s, new Camera());
    r.autoClear = auto;
    r.setClearColor(farve, alfa);
    r.setRenderTarget(foer);
    g.dispose();
    m.dispose();
    this.u.uBrug.value = this.kort.texture;
    this.u.uBrugO.value.copy(O);
  }
}
