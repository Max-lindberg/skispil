import {
  AddEquation,
  CustomBlending,
  DataTexture,
  DataUtils,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  NoBlending,
  OneFactor,
  RGBAFormat,
  RawShaderMaterial,
  SrcAlphaFactor,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import { KUPPEL, LUFT, SKYER_GLSL, SKYER_PAA } from '../render/himmel.js';
import { tegnPas } from '../render/pas.js';
import { SKYGGE } from '../render/skygge.js';
import { LAMPER, Lamper } from './luftrum-lamper.js';
import { GANG, LAMPERUM, LUFT_PAA, RUMH } from './luftrum-lys.js';

const VS =
    'in vec3 position; out vec2 uv; void main(){ uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  HOVED =
    'precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; in vec2 uv; out vec4 ud;\n',
  FELT = 4, // meter mellem punkterne i kortet over kold luft
  LAMPEDIS = [260, 247, 226], // så stærkt lyser disen om natten foran en lampe
  clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Middel af et kort over (2r+1) x (2r+1) punkter: først rækkerne, så søjlerne. */
function glat(A, w, h, r) {
  const en = (A, n, m, st, sp) => {
    const B = new Float32Array(A.length),
      S = new Float64Array(n + 1);
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < n; i++) S[i + 1] = S[i] + A[j * sp + i * st];
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - r),
          b = Math.min(n, i + r + 1);
        B[j * sp + i * st] = (S[b] - S[a]) / (b - a);
      }
    }
    return B;
  };
  return en(en(A, w, h, 1, w), h, w, w, 1);
}

/**
 * Lyset i luften: dis med solstriber og skygger, kold tåge i lavningerne og mellem træerne, og et tæppe af tåge nede i dalen.
 * Hvor meget der er af hver, står under `taage` i TIMES (world.js): [dis pr. meter, bundtåge pr. meter, dalens tåge 0-1].
 * Om natten er det lamperne og månen, der lyser i den (luftrum-lamper.js).
 */
export class Luftrum {
  constructor(game) {
    const P = game.post.u,
      v = (value) => ({ value });
    this.r = game.renderer;
    this.game = game;
    this.lille = game.world.skygger.lille;
    this.u = {
      tD: v(null),
      uInv: P.uInv,
      uPrev: P.uPrev,
      uKam: v(new Vector3()),
      uSolD: SKYGGE.uSolD,
      tFelt: v(null),
      tN: game.world.himmel.uS.tN,
      uFeltO: v(new Vector4(0, 0, 1, 1)),
      uPlan: v(new Vector2()),
      uTaage: v(new Vector3()),
      uDrift: v(new Vector3()),
      tFoer: v(null),
      uSkF: SKYGGE.uSkF,
      uSkMF: SKYGGE.uSkMF,
      uSolR: SKYGGE.uSolR,
      uSolU: SKYGGE.uSolU,
      ...SKYER_PAA,
      uFase: v(0),
      uNul: v(1),
      uLangt: v(1100),
      uDal: v(new Vector4()),
      uLuft: v(new Vector4()),
      tS: v(null),
      uLHim: LUFT.uLHim,
      uFSol: LUFT.uLSolC,
      uFHim: v(new Vector4()),
      tLamp: v(null),
      tMast: v(null),
      uSneH: v(null),
      uSneHO: v(new Vector4()),
      uRumO: v(new Vector4()),
      uLag: v(0),
      uNaer: v(Array.from({ length: 8 }, () => new Vector4())),
      uNaerA: v(Array.from({ length: 8 }, () => new Vector4())),
    };
    this.uNat = { ...this.u, uFSol: v(new Vector3(...LAMPEDIS)) };
    const pas = (fs, uniforms = this.u) =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VS,
        fragmentShader: HOVED + fs,
        uniforms,
        depthTest: false,
        depthWrite: false,
        blending: NoBlending,
      });
    const n = this.lille ? 10 : 12;
    this.mGang = [false, true].map((nat) => pas(GANG(n, nat, SKYER_GLSL)));
    this.mPaa = [this.u, this.uNat].map((u) =>
      Object.assign(pas(LUFT_PAA(KUPPEL), u), {
        transparent: true,
        blending: CustomBlending,
        blendEquation: AddEquation,
        blendSrc: OneFactor,
        blendDst: SrcAlphaFactor,
      }),
    );
    this.lamper = new Lamper(game, { pas, koer: (...a) => this.#koer(...a), rum: LAMPERUM, lag: RUMH, u: this.u });
    this.foer = new Vector3(1e9, 0, 0);
    this.n = 0;
  }

  /** Kortet over kold luft: den lægger sig i lavninger og bliver liggende mellem træerne. */
  bane(T) {
    const W = this.game.world,
      x0 = -256,
      z0 = -(T.len + 140),
      w = 512 / FELT,
      h = Math.ceil((T.len + 200) / FELT),
      Y = new Float32Array(w * h),
      K = new Float32Array(w * h),
      F = DataUtils.toHalfFloat,
      // højden gemmes i forhold til en skrå plan, så tallene er små og nøjagtige i 16 bit
      y0 = T.base(0, 0),
      k = (y0 - T.base(0, T.len)) / T.len;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = x0 + (i + 0.5) * FELT,
          z = z0 + (j + 0.5) * FELT,
          ude = Math.abs(x) > 164 || -z > T.len + 68 || z > 38;
        Y[j * w + i] = (ude ? W.farY(x, z) + 4 : T.base(x, -z) + T.powder(x, z)) - y0 - k * z;
      }
    for (const [x, , z, hoej] of W.skov.taet ?? []) {
      const i = Math.floor((x - x0) / FELT),
        j = Math.floor((z - z0) / FELT);
      if (i >= 0 && j >= 0 && i < w && j < h) K[j * w + i] += hoej * 0.12;
    }
    const M = glat(Y, w, h, 9),
      S = glat(glat(K, w, h, 2), w, h, 2),
      D = new Uint16Array(w * h * 4);
    for (let q = 0; q < w * h; q++) {
      D[q * 4] = F(Y[q]);
      // en lavning ligger lavere end middel af bakken omkring den
      D[q * 4 + 1] = F(clamp((M[q] - Y[q]) * 0.1, 0, 0.3) + clamp(S[q] * 2.2, 0, 1));
      D[q * 4 + 3] = F(1);
    }
    this.u.tFelt.value?.dispose();
    const t = (this.u.tFelt.value = new DataTexture(D, w, h, RGBAFormat, HalfFloatType));
    t.minFilter = t.magFilter = LinearFilter;
    t.needsUpdate = true;
    this.u.uFeltO.value.set(x0, z0, 1 / (w * FELT), 1 / (h * FELT));
    this.u.uPlan.value.set(y0, k);
    this.bund = T.base(0, T.len);
    this.lamper.bane(T);
    this.#dal();
    this.foer.set(1e9, 0, 0);
  }
  /** Alle lamper, de nærmeste ved kameraet først. */
  get master() {
    return this.lamper.master;
  }
  /** De otte lamper nærmest kameraet får et skær om sig. */
  #naermest(p) {
    this.lamper.naermest(p);
    const M = this.lamper.master;
    this.u.uNaer.value.forEach((v, i) => (M[i] ? v.copy(M[i].P) : v.set(0, -1e4, 0, 0)));
    this.u.uNaerA.value.forEach((v, i) => M[i] && v.copy(M[i].A));
  }
  #dal() {
    this.u.uDal.value.set(this.bund - 95, 130, 0.016 * (this.T?.taage?.[2] ?? 0), 42);
  }
  tid(T) {
    this.T = T;
    const g = T.taage;
    this.til = !!g;
    this.lamper.tid(T);
    if (!g) return;
    const b = LUFT.uLBeta.value,
      G = this.game.world.genskin.toArray();
    this.u.uTaage.value.set(...g);
    this.u.uLuft.value.set(LUFT.uLH.value, LUFT.uLB.value, b.y, 0.0012);
    if (T.night) this.u.uFHim.value.set(...T.sun.map((x) => x * T.si), 0);
    else this.u.uFHim.value.set(...[0.2, 0.27, 0.4].map((x, i) => x + G[i] * 0.5), 0.5);
    this.u.uLangt.value = T.night ? 500 : 1100;
    if (this.bund !== undefined) this.#dal();
    this.foer.set(1e9, 0, 0);
  }
  /**
   * Sneens genskin på rytteren: i solen lyser bakken op på ham nedefra, og i skyggen af et hop gør den ikke. For hvert billede ses der efter ét sted omkring ham, og de sidste seksten svar er resultatet.
   */
  trin(c) {
    this.lamper.trin();
    const D = c.sol,
      T = c.terrain,
      i = (this.gi = ((this.gi ?? 0) + 1) % 16),
      a = i * 2.4,
      r = 1 + (i % 4) * 1.6,
      x = c.com.x + Math.cos(a) * r,
      z = c.com.z + Math.sin(a) * r;
    if (c.T.night || c.T.snow || this.lille) return void LUFT.uLGen.value.set(0, 0, 0);
    let y = T.height(x, z) + 0.15,
      fri = 1;
    for (let t = 1.5, k = 0; k < 9 && fri; k++, t *= 1.5) if (T.height(x + D.x * t, z + D.z * t) > y + D.y * t) fri = 0;
    this.gs ??= new Float32Array(16).fill(1);
    this.gs[i] = fri;
    let n = 0;
    for (let k = 0; k < 16; k++) n += this.gs[k];
    LUFT.uLGen.value.copy(this.game.world.genskin).multiplyScalar((n / 16 - 1) * c.T.env);
  }
  egne() {
    return [this, 'rt', 'foer'];
  }
  stoerrelse(w, h) {
    LAMPER.uLaPix.value = h;
    this.rt?.forEach((t) => t.dispose());
    this.rt = [0, 1].map(
      () =>
        new WebGLRenderTarget(Math.ceil(w / 4), Math.ceil(h / 4), {
          type: HalfFloatType,
          format: RGBAFormat,
          minFilter: LinearFilter,
          magFilter: LinearFilter,
          depthBuffer: false,
          generateMipmaps: false,
        }),
    );
    this.foer.set(1e9, 0, 0);
  }
  #koer(m, til, lag = 0) {
    tegnPas(this.r, m, til, lag);
  }
  /** Går luften igennem i en fjerdedel af scenens størrelse. */
  forud(r, c) {
    if (!this.til && !c.foerste) return;
    const u = this.u,
      p = c.kam.position,
      nat = c.T.night ? 1 : 0;
    u.tD.value = c.dybde;
    u.uKam.value.copy(p);
    u.uNul.value = this.foer.distanceToSquared(p) > 16 ? 1 : 0;
    this.foer.copy(p);
    this.n = (this.n + 1) % 64;
    u.uFase.value = (this.n * 0.618034) % 1;
    u.uDrift.value.set(c.t * 0.006, -c.t * 0.0016, c.t * 0.0035);
    const [ny, gl] = (this.rt = [this.rt[1], this.rt[0]]);
    u.tFoer.value = gl.texture;
    u.tS.value = null; // samme billede må ikke læses, mens der tegnes i det
    if (nat) this.#naermest(p);
    if (c.foerste) this.#koer(this.mGang[1 - nat], ny); // begge slags skal være oversat, før der spilles
    this.#koer(this.mGang[nat], ny);
    u.tFoer.value = null;
    u.tS.value = ny.texture;
  }
  tegn(r, c) {
    if (this.til) this.#koer(this.mPaa[c.T.night ? 1 : 0], c.lag);
  }
}
