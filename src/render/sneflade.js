import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  CanvasTexture,
  GLSL3,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoBlending,
  RGBAFormat,
  RawShaderMaterial,
  RepeatWrapping,
  Scene,
  UnsignedByteType,
  WebGLRenderTarget,
} from 'three';

/**
 * Sneens overflade tæt på, regnet én gang ved opstart. Hvert kort gentager sig uden søm: RG = hældning, B = hvor højt punktet ligger, A = løse klumper.
 *   piste    2,4 m: riller fra maskinen med smuldrede kanter
 *   pudder   3 m: vindblæst, ujævn sne
 *   spor     32 m: andre skiløberes gamle spor
 */
export const FLADE = { piste: 2.4, pudder: 3, spor: 32 };

const STOEJ = `
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float n2(vec2 p, vec2 n){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(h2(mod(i, n)), h2(mod(i + vec2(1, 0), n)), f.x), mix(h2(mod(i + vec2(0, 1), n)), h2(mod(i + vec2(1, 1), n)), f.x), f.y); }
float fb(vec2 u, vec2 n){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n2(u * n + float(i) * 7.0, n); n *= 2.0; a *= 0.5; } return s / 0.97; }
// løse klumper: runde korn strøet ud i et net. Giver højden i meter
float klump(vec2 u, float n, float rmin, float rmax, float andel, float L){ vec2 p = u * n, i = floor(p), f = fract(p); float h = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y), c = mod(i + o, n), r = h22(c + n); if (h2(c + 3.7) > andel) continue; float R = mix(rmin, rmax, h2(c + 9.1)), d = length(o + r - f) / n * L * (1.0 + 0.35 * (h2(floor(u * n * 5.0)) - 0.5)); h = max(h, sqrt(max(R * R - d * d, 0.0))); } return h; }`;

const PISTE = `
float hoejde(vec2 u, out float kl){ // meter
  const float L = ${FLADE.piste.toFixed(1)}, R = 48.0;
  float vr = (fb(u, vec2(6.0, 4.0)) - 0.5) * 0.35 + (n2(u * vec2(48.0, 90.0), vec2(48.0, 90.0)) - 0.5) * 0.22, t = abs(fract(u.x * R + vr) - 0.5) * 2.0;
  float kam = 1.0 - pow(t, 2.4), slid = fb(u + 0.37, vec2(5.0, 3.0)), brud = smoothstep(0.50, 0.78, n2(u * vec2(48.0, 26.0) + 5.0, vec2(48.0, 26.0)) * 0.6 + fb(u, vec2(24.0, 24.0)) * 0.5);
  float h = kam * mix(0.0105, 0.0045, smoothstep(0.42, 0.72, slid)) * (1.0 - 0.55 * brud * kam);
  h += (fb(u, vec2(3.0, 2.0)) - 0.5) * 0.020 + (fb(u + 0.2, vec2(60.0, 60.0)) - 0.5) * 0.0042;
  kl = max(klump(u, 34.0, 0.004, 0.013, 0.16, L), klump(u + 0.43, 80.0, 0.002, 0.006, 0.30, L)); return h + kl;
}`;
const PUDDER = `
float hoejde(vec2 u, out float kl){
  const float L = ${FLADE.pudder.toFixed(1)}; vec2 v = vec2(fb(u, vec2(4.0)), fb(u + 0.5, vec2(4.0))) - 0.5;
  float a = fb(u + v * 0.10, vec2(4.0, 7.0)), b = fb(u + v * 0.05 + 0.3, vec2(11.0, 19.0)), rib = abs(fract(u.y * 9.0 + v.x * 3.2 + v.y * 1.6) - 0.5) * 2.0;
  float h = (a - 0.5) * 0.085 + (b - 0.5) * 0.026 + smoothstep(0.0, 1.0, rib) * 0.007 * smoothstep(0.40, 0.70, a) + (fb(u + 0.1, vec2(70.0)) - 0.5) * 0.0055;
  kl = max(klump(u, 13.0, 0.006, 0.024, 0.05, L), klump(u + 0.21, 70.0, 0.002, 0.006, 0.16, L)); return h + kl;
}`;
const SPOR = `uniform highp sampler2D tS; float hoejde(vec2 u, out float kl){ kl = 0.0; return (textureLod(tS, u, 0.0).r - 0.5) * 0.09 + (fb(u, vec2(300.0)) - 0.5) * 0.004; }`;
const UD = (L) => `void main(){
  float k0, k1, e = 1.0 / 1024.0, h = hoejde(uv, k0), x = hoejde(uv + vec2(e, 0.0), k1) - hoejde(uv - vec2(e, 0.0), k1), y = hoejde(uv + vec2(0.0, e), k1) - hoejde(uv - vec2(0.0, e), k1);
  vec2 g = vec2(x, y) / (2.0 * e * ${L.toFixed(2)}); ud = vec4(clamp(g * 0.5 + 0.5, 0.0, 1.0), clamp(0.5 + h * 18.0, 0.0, 1.0), clamp(k0 * 90.0, 0.0, 1.0)); }`;

/** Andre skiløberes spor: to smalle furer side om side, som svinger ned ad bakken. Lyse kanter er sne, der er skubbet op. */
function tegnSpor(N) {
  let a = 77;
  const r = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    c = Object.assign(document.createElement('canvas'), { width: N, height: N }),
    g = c.getContext('2d'),
    m = N / FLADE.spor;
  g.fillStyle = 'rgb(128,128,128)';
  g.fillRect(0, 0, N, N);
  g.lineCap = 'round';
  for (let i = 0; i < 64; i++) {
    const x0 = r() * N,
      A = (r() < 0.45 ? 0.15 + r() * 0.5 : 0.8 + r() * 2.6) * m,
      n = 1 + Math.floor(r() * 3), // hele sving pr. flise, så sporet passer med sig selv
      f = r() * 6.28,
      skub = Math.round((r() - 0.5) * 2.4), // så mange fliser til siden pr. flise ned: skrå linjer
      styrke = 0.12 + 0.5 * r() ** 2,
      bred = 0.24 + r() * 0.2;
    for (const [w, farve, al] of [
      [0.15, 160, 0.5],
      [0.075, 70, 1],
    ])
      for (const side of [-0.5, 0.5]) {
        g.strokeStyle = `rgba(${farve},${farve},${farve},${(styrke * al).toFixed(3)})`;
        g.lineWidth = w * m;
        for (let k = -3; k <= 3; k++) {
          g.beginPath();
          for (let j = -2; j <= 66; j++) {
            const t = j / 64,
              x = x0 + k * N + A * Math.sin(t * 6.2832 * n + f) + skub * t * N + side * bred * m,
              y = t * N;
            j === -2 ? g.moveTo(x, y) : g.lineTo(x, y);
          }
          g.stroke();
        }
      }
  }
  return c;
}

/** Bager de tre kort. lille = et mindre grafikkort (telefon). */
export function bagSne(renderer, lille = false) {
  const cam = new Camera(),
    s = new Scene(),
    g = new BufferGeometry(),
    aniso = Math.min(lille ? 2 : 4, renderer.capabilities.getMaxAnisotropy()),
    foer = renderer.getRenderTarget(),
    ud = {};
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const q = new Mesh(g);
  q.frustumCulled = false;
  s.add(q);
  const kilde = new CanvasTexture(tegnSpor(lille ? 1024 : 2048));
  kilde.wrapS = kilde.wrapT = RepeatWrapping;
  for (const [navn, fs, n] of [
    ['piste', PISTE, 1024],
    ['pudder', PUDDER, 1024],
    ['spor', SPOR, 2048],
  ]) {
    const N = lille ? n / 2 : n,
      t = new WebGLRenderTarget(N, N, {
        type: UnsignedByteType,
        format: RGBAFormat,
        minFilter: LinearMipmapLinearFilter,
        magFilter: LinearFilter,
        generateMipmaps: true,
        depthBuffer: false,
      });
    t.texture.wrapS = t.texture.wrapT = RepeatWrapping;
    t.texture.anisotropy = aniso;
    q.material = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader:
        'in vec3 position; out vec2 uv; void main(){ uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'precision highp float; in vec2 uv; out vec4 ud;\n' + STOEJ + fs + UD(FLADE[navn]),
      uniforms: { tS: { value: kilde } },
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
    });
    renderer.setRenderTarget(t);
    renderer.render(s, cam);
    q.material.dispose();
    ud[navn] = t.texture;
  }
  renderer.setRenderTarget(foer);
  kilde.dispose();
  g.dispose();
  return ud;
}
