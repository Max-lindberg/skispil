import {
  DynamicDrawUsage,
  BufferAttribute,
  Camera,
  Color,
  GLSL3,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  NoBlending,
  Quaternion,
  RawShaderMaterial,
  Scene,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import { clamp, smooth } from '../core/math.js';
import { FX } from './spray.js';

/**
 * Glasset foran de to kameraer, der sidder på kroppen. Sne, der rammer det, sætter sig som små krystaller. De smelter til dråber, og de store løber ned ad glasset og
 * efterlader et spor af små, til farten blæser dem ud over kanten. Hver af dem er en lille linse med en skarp kant: den viser billedet bagved, brudt i krystallens flader eller
 * vendt på hovedet i dråben.
 *
 * Formerne tegnes i et kort i halv størrelse (forskydning, lys, hvidt), og filmen (post.js) slår op i det. Er glasset rent, bliver intet af det tegnet, og filmen er den
 * samme som i de andre kameraer.
 */
const MAX = 56,
  TAL = 8; // [x, y, radius, smeltet, strakt, frø, fart, alder]. Sted og radius er målt i halve billedhøjder

/** De to linjer, filmen får. Forskydningen kommer, før der slås op, og lyset til sidst. */
export const GLAS = {
  ind: 'vec4 gs = texture(tGlas, uv); p += gs.xy;',
  ud: 'c = mix(c * (1.0 + gs.z), vec3(dot(c, vec3(0.3, 0.6, 0.1)) * 1.15 + 0.06), gs.w);',
};

const VS = `in vec3 position; in vec4 a, b; uniform float uAsp; out vec2 q; flat out vec4 A, B;
void main(){ q = position.xy * 1.05; A = a; B = b; gl_Position = vec4((a.x + q.x * a.z) / uAsp, a.y + q.y * a.z * b.x, 0.0, 1.0); }`,
  FS = `precision highp float; in vec2 q; flat in vec4 A, B; uniform float uAsp, uPx; out vec4 ud;
float h(float n){ return fract(sin(n * 91.7 + B.y * 311.7) * 43758.5453); }
void main(){
  float v = atan(q.y, q.x) + B.y * 6.283, l = length(q), m = A.w, vand = smoothstep(0.1, 0.65, m);
  // krystallen har seks arme, og et par af dem er knækket. Dråben er næsten rund
  float arm = floor(v * 0.95493 + 0.5), k = mix((0.34 + 0.6 * pow(abs(cos(3.0 * v)), 2.4)) * (0.62 + 0.4 * h(mod(arm, 6.0))), 0.88 + 0.07 * sin(2.0 * v + B.y * 30.0) + 0.04 * sin(3.0 * v + B.y * 70.0), smoothstep(0.0, 0.45, m)), e = l / k;
  if (e > 1.0) discard;
  float kant = min(1.0, (1.0 - e) * k * A.z / uPx); // skarp, men uden takker
  float f = floor(v * 1.90986) + 13.0 * floor(e * 2.2 + h(3.0)), r = 6.283 * h(f);
  vec2 is = vec2(cos(r), sin(r)) * (0.05 + 0.13 * h(f + 5.0)), dr = -q * (0.10 + 0.34 * e * e);
  float lys = mix(0.75 * h(f + 9.0) - 0.22, -0.5 * smoothstep(0.66, 1.0, e) + 0.9 * smoothstep(0.24, 0.08, length(q - vec2(-0.3, 0.4))), vand);
  vec2 d = mix(is, dr, vand);
  ud = kant * vec4(d.x / uAsp * 0.5, d.y * 0.5, lys, 0.5 * (1.0 - vand) * (0.55 + 0.45 * h(f + 2.0)));
}`;

export class Glas {
  constructor() {
    this.n = 0;
    this.D = new Float32Array(MAX * TAL);
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const k of ['a', 'b'])
      g.setAttribute(k, new InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(DynamicDrawUsage));
    this.geo = g;
    this.mat = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VS,
      fragmentShader: FS,
      uniforms: { uAsp: { value: 1.78 }, uPx: { value: 0.004 } },
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
    });
    const m = new Mesh(g, this.mat);
    m.frustumCulled = false;
    this.scene = new Scene();
    this.scene.add(m);
    this.kam = new Camera();
    this.rt = new WebGLRenderTarget(8, 8, {
      type: HalfFloatType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
    });
    this.toem();
  }
  toem() {
    this.n = 0;
    this.fr = 77;
    this.rest = 0;
    this.sne = null; // så meget sne sad der på ham i forrige billede
  }
  #t() {
    // egne tilfældige tal, så en video af den samme tur får de samme dråber
    this.fr = (Math.imul(this.fr, 1664525) + 1013904223) >>> 0;
    return this.fr / 4294967296;
  }
  #ny(x, y, r, smeltet = 0) {
    if (this.n >= MAX) return;
    const i = this.n++ * TAL,
      D = this.D;
    D[i] = x;
    D[i + 1] = y;
    D[i + 2] = r;
    D[i + 3] = smeltet;
    D[i + 4] = 1;
    D[i + 5] = this.#t();
    D[i + 6] = D[i + 7] = 0;
  }

  /** Et billede: hvor meget ny sne rammer glasset, og hvad gør det, der sidder der? Giver sig selv tilbage, så længe der er noget at tegne, ellers null. */
  trin(g, S, F, sdt) {
    const k = g.camera,
      asp = k.aspect,
      sp = F[FX.speed],
      krop = g.spray.sneIKlaeder()[1];
    if (sdt > 0) {
      // sneen, der ramte hans overkrop, ramte også glasset: skiernes sprøjt og nedslag. I pudder er der mere af den
      let ny = this.sne === null ? 0 : Math.max(0, krop - this.sne) * 60 * (1 + 4 * Math.min(0.5, F[FX.ski + 2]));
      this.sne = krop;
      const over = k.position.y - g.sim.terrain.visible(k.position.x, k.position.z);
      if (F[FX.phase] === 5 && over < 0.8) ny += sdt * 16 * clamp(sp / 9, 0, 1);
      if (g.world.T.snow) ny += sdt * 0.7;
      this.rest = Math.min(8, this.rest + ny);
      while (this.rest >= 1) {
        this.rest--;
        const s = this.#t();
        this.#ny((this.#t() * 2 - 1) * asp, 1 - 2 * this.#t() ** 0.8, 0.014 + 0.036 * s * s);
      }
    }
    if (!this.n) return null;
    // ned ad glasset er dér, tyngden trækker, og farten blæser det ud mod kanten
    const ned = _n.set(0, -1, 0).applyQuaternion(_r.copy(k.quaternion).invert()),
      blaes = (sp / 17) ** 2 * 0.5,
      D = this.D;
    for (let i = 0; i < this.n; i++) {
      const o = i * TAL,
        r = D[o + 2],
        t = (D[o + 7] += sdt);
      D[o + 3] = Math.min(1, D[o + 3] + sdt * (0.3 + 0.35 * D[o + 5]) * clamp(0.03 / r, 0.6, 1.8));
      const tungt = smooth(0.018, 0.04, r) * smooth(0.55, 0.9, D[o + 3]),
        ax = ned.x + D[o] * blaes,
        ay = ned.y + D[o + 1] * blaes,
        // den hænger fast, giver slip og hænger fast igen
        slip = Math.max(0, Math.sin(t * (1.7 + 2 * D[o + 5]) + D[o + 5] * 40) + 0.25);
      D[o + 6] += (tungt * slip * 0.75 - D[o + 6]) * (1 - Math.exp(-7 * sdt));
      const v = D[o + 6] * sdt;
      D[o] += ax * v;
      D[o + 1] += ay * v;
      D[o + 4] = 1 + Math.min(0.9, D[o + 6] * 1.6);
      if (v > 0 && this.#t() < v * 9) {
        this.#ny(D[o], D[o + 1] + r * 1.1, r * (0.26 + 0.2 * this.#t()), 1); // sporet efter den
        D[o + 2] *= 0.985;
      }
      if (D[o + 3] >= 1) D[o + 2] -= sdt * (0.0011 + 0.0012 * blaes); // farten tørrer glasset
      if (D[o + 2] < 0.0055 || Math.abs(D[o]) > asp + 0.05 || Math.abs(D[o + 1]) > 1.05) {
        this.n--;
        if (i < this.n) D.copyWithin(o, this.n * TAL, (this.n + 1) * TAL);
        i--;
      }
    }
    return this.n ? this : null;
  }

  /** Tegner kortet over det, der sidder på glasset. w, h = skærmens størrelse. Kaldes også i det første billede, så shaderen er oversat, før den første krystal lander. */
  tegn(r, w, h) {
    const { a, b } = this.geo.attributes,
      D = this.D;
    for (let i = 0; i < this.n; i++) {
      const o = i * TAL;
      a.array.set(D.subarray(o, o + 4), i * 4);
      b.array[i * 4] = D[o + 4];
      b.array[i * 4 + 1] = D[o + 5];
    }
    a.needsUpdate = b.needsUpdate = true;
    if (!this.n) a.array.fill(0); // en dråbe uden størrelse, så der er noget at oversætte shaderen til
    this.geo.instanceCount = Math.max(1, this.n);
    this.mat.uniforms.uAsp.value = w / h;
    this.mat.uniforms.uPx.value = 5 / h; // halvanden prik i kortet
    if (this.n && this.rt.width !== w >> 1) this.rt.setSize(w >> 1, h >> 1);
    r.getClearColor(_c);
    const alfa = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.rt);
    r.render(this.scene, this.kam);
    r.setClearColor(_c, alfa);
    return this.rt.texture;
  }
}
const _q = {},
  _n = new Vector3(),
  _r = new Quaternion(),
  _c = new Color();
