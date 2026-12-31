import {
  ClampToEdgeWrapping,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  RGBAFormat,
  RedFormat,
  RepeatWrapping,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { FLADE, bagSne } from './sneflade.js';

/** Jævn støj, der gentager sig uden søm. */
export function tileNoise(size, cells, seed = 1, oct = 4, gain = 0.5) {
  const out = new Float32Array(size * size);
  let amp = 1,
    tot = 0,
    s = seed * 7919 + 13;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
  for (let o = 0; o < oct; o++) {
    const n = cells << o,
      g = Float32Array.from({ length: n * n }, rnd);
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * n,
        y0 = Math.floor(fy),
        ty = fy - y0,
        sy = ty * ty * (3 - 2 * ty),
        r0 = (y0 % n) * n,
        r1 = ((y0 + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * n,
          x0 = Math.floor(fx),
          tx = fx - x0,
          sx = tx * tx * (3 - 2 * tx),
          a = x0 % n,
          b = (x0 + 1) % n;
        const u = g[r0 + a] + (g[r0 + b] - g[r0 + a]) * sx,
          v = g[r1 + a] + (g[r1 + b] - g[r1 + a]) * sx;
        out[y * size + x] += (u + (v - u) * sy) * amp;
      }
    }
    tot += amp;
    amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

/** RG = hældning af små snebølger, B = groft mønster, A = hvid støj til glimt. */
function snowTexture() {
  const N = 512,
    h = tileNoise(N, 16, 3, 5, 0.55),
    m = tileNoise(N, 5, 8, 4),
    d = new Uint8Array(N * N * 4);
  let s = 99;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x,
        gx = h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)],
        gy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x];
      s = (s * 1664525 + 1013904223) >>> 0;
      d[i * 4] = Math.max(0, Math.min(255, 128 + gx * 900));
      d[i * 4 + 1] = Math.max(0, Math.min(255, 128 + gy * 900));
      d[i * 4 + 2] = Math.max(0, Math.min(255, 128 + m[i] * 190));
      d[i * 4 + 3] = s >>> 24;
    }
  const t = new DataTexture(d, N, N, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/**
 * Sporkort: højden af alt, der er kørt ned i sneen (eller skubbet op), for hele banen. 8 bit pr. 3,2 cm.
 * Værdi 24 = urørt. Under = op til 4 cm vold, over = op til 41 cm dybt spor.
 */
export const TRACK = { W: 3840, H: 11520, CELL: 0.032, ZERO: 24, STEP: 0.0018 };
/** Det samme stykke bakke med færre punkter: 20 MB i stedet for 44, og under de 8192, som er det meste nogle telefoner kan have i ét billede. */
export const smaaSpor = () => Object.assign(TRACK, { W: 2560, H: 7680, CELL: 0.048 });
export class Tracks {
  constructor() {
    const { W, H, ZERO } = TRACK;
    this.data = new Uint8Array(W * H).fill(ZERO);
    this.tex = new DataTexture(this.data, W, H, RedFormat, UnsignedByteType);
    this.tex.wrapS = this.tex.wrapT = RepeatWrapping;
    this.tex.magFilter = this.tex.minFilter = LinearFilter;
    this.tex.unpackAlignment = 1;
    this.tex.needsUpdate = true;
    this.dirty = [];
    this.used = false;
    this.midt = new Vector2(); // kortets midte i meter. Det gentager sig, så kun det halve kort til hver side af midten gælder
    this.ci = this.cj = 0;
    this.raekker = new Uint8Array(H); // er der spor i rækken?
    this.soejler = new Uint8Array(W);
    this.ryd = []; // [søjle, række, bredde, højde], der skal sendes til grafikkortet som urørt sne
  }
  clear() {
    if (!this.used) return;
    this.data.fill(TRACK.ZERO);
    this.raekker.fill(0);
    this.soejler.fill(0);
    this.tex.needsUpdate = true;
    this.dirty.length = this.ryd.length = 0;
    this.used = false;
  }
  /** Flytter kortet med rytteren ned ad en lang bane. Det, der kommer ind i den ene ende, er urørt sne og ikke sporene fra den anden. */
  foelg(x, z) {
    const { W, H, CELL } = TRACK,
      i = Math.round(x / CELL / 16) * 16,
      j = Math.round(z / CELL / 16) * 16,
      di = i - this.ci,
      dj = j - this.cj;
    if (!di && !dj) return;
    if (this.used) {
      if (Math.abs(di) >= W || Math.abs(dj) >= H) this.clear();
      else {
        this.#ryd(this.raekker, dj > 0 ? this.cj + H / 2 : j - H / 2, Math.abs(dj), H, true);
        this.#ryd(this.soejler, di > 0 ? this.ci + W / 2 : i - W / 2, Math.abs(di), W, false);
      }
    }
    this.ci = i;
    this.cj = j;
    this.midt.set(i * CELL, j * CELL);
  }
  #ryd(brugt, fra, n, N, raekke) {
    const { W, H, ZERO } = TRACK,
      D = this.data;
    for (let q = 0; q < n; q++) {
      const k = (((fra + q) % N) + N) % N;
      if (!brugt[k]) continue;
      brugt[k] = 0;
      if (raekke) {
        D.fill(ZERO, k * W, (k + 1) * W);
        this.ryd.push(0, k, W, 1);
      } else {
        for (let r = k; r < W * H; r += W) D[r] = ZERO;
        this.ryd.push(k, 0, 1, H);
      }
    }
  }
  /**
   * Trykker et aflangt aftryk ned: midte (x,z), retning (dx,dz), halv længde/bredde, dybde i m,
   * roll = ekstra dybde pr. meter mod højre side (kantet ski), berm = vold på den side, sneen skubbes mod (-1/0/1).
   */
  stamp(x, z, dx, dz, hl, hw, depth, roll = 0, berm = 0, bh = 0.02) {
    const { W, H, CELL, ZERO, STEP } = TRACK,
      D = this.data,
      pad = berm ? 0.09 : 0.02,
      ex = Math.abs(dx) * hl + Math.abs(dz) * (hw + pad) + CELL,
      ez = Math.abs(dz) * hl + Math.abs(dx) * (hw + pad) + CELL,
      i0 = Math.floor((x - ex) / CELL),
      i1 = Math.ceil((x + ex) / CELL),
      j0 = Math.floor((z - ez) / CELL),
      j1 = Math.ceil((z + ez) / CELL);
    if ((i1 - i0) * (j1 - j0) > 40000) return;
    for (let j = j0; j <= j1; j++) {
      const row = (((j % H) + H) % H) * W,
        pz = j * CELL + CELL / 2 - z;
      for (let i = i0; i <= i1; i++) {
        const px = i * CELL + CELL / 2 - x,
          a = px * dx + pz * dz,
          b = px * -dz + pz * dx; // + = højre for retningen
        if (a > hl || a < -hl) continue;
        const ab = Math.abs(b),
          k = row + (((i % W) + W) % W);
        if (ab <= hw) {
          const e = Math.min(1, (hw - ab) / (CELL * 0.8) + 0.35),
            v = ZERO + ((depth + roll * b) * e) / STEP;
          if (v > D[k]) D[k] = v > 255 ? 255 : v;
        } else if (berm && b * berm > 0 && ab < hw + pad) {
          const e = 1 - (ab - hw) / pad,
            v = ZERO - (bh * e) / STEP;
          if (v < D[k] && D[k] <= ZERO + 6) D[k] = v < 0 ? 0 : v;
        }
      }
    }
    this.used = true;
    for (let j = j0; j <= j1; j++) this.raekker[((j % H) + H) % H] = 1;
    for (let i = i0; i <= i1; i++) this.soejler[((i % W) + W) % W] = 1;
    this.dirty.push(i0, j0, i1, j1);
  }
  /** Sender kun de ændrede felter til grafikkortet. */
  flush(renderer) {
    if (!this.dirty.length && !this.ryd.length) return;
    const p = renderer.properties.get(this.tex);
    if (!p.__webglTexture) return;
    const { W, H } = TRACK,
      gl = renderer.getContext(),
      d = this.dirty;
    if (this.ryd.length) {
      this.#bind(renderer, p);
      const R = this.ryd;
      for (let k = 0; k < R.length; k += 4)
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          R[k],
          R[k + 1],
          R[k + 2],
          R[k + 3],
          gl.RED,
          gl.UNSIGNED_BYTE,
          this.data,
          R[k + 1] * W + R[k],
        );
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      R.length = 0;
      if (!d.length) return;
    }
    let [i0, j0, i1, j1] = d;
    for (let k = 4; k < d.length; k += 4) {
      i0 = Math.min(i0, d[k]);
      j0 = Math.min(j0, d[k + 1]);
      i1 = Math.max(i1, d[k + 2]);
      j1 = Math.max(j1, d[k + 3]);
    }
    d.length = 0;
    const w = i1 - i0 + 1,
      h = j1 - j0 + 1;
    if (w > 600 || h > 600) {
      this.tex.needsUpdate = true;
      return;
    }
    this.#bind(renderer, p);
    const a = ((i0 % W) + W) % W,
      b = ((j0 % H) + H) % H;
    for (let y = 0; y < h;) {
      const ty = (b + y) % H,
        nh = Math.min(h - y, H - ty);
      for (let x = 0; x < w;) {
        const tx = (a + x) % W,
          nw = Math.min(w - x, W - tx);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, tx, ty, nw, nh, gl.RED, gl.UNSIGNED_BYTE, this.data, ty * W + tx);
        x += nw;
      }
      y += nh;
    }
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
  }
  #bind(renderer, p) {
    const gl = renderer.getContext();
    renderer.state.activeTexture(gl.TEXTURE0);
    renderer.state.bindTexture(gl.TEXTURE_2D, p.__webglTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, TRACK.W);
  }
}

/** Fælles for alt sne: overfladens form (sneflade.js), spor, lyset inde i sneen og glimt. */
export class SnowLook {
  constructor(tracks, renderer, lille = false) {
    const F = bagSne(renderer, lille);
    this.uniforms = {
      uSnow: { value: snowTexture() },
      uPiste: { value: F.piste },
      uPudder: { value: F.pudder },
      uSpor: { value: F.spor },
      uTrack: { value: tracks.tex },
      uTrackSize: { value: new Vector2(TRACK.W * TRACK.CELL, TRACK.H * TRACK.CELL) },
      uHalf: { value: 44 },
      uSun: { value: new Vector3(0, 1, 0) },
      uGlint: { value: 1 },
      uLamp: { value: 0 },
      uMast: { value: 7 }, // nummeret på det nederste par master
      uLampK: { value: 1 }, // dæmper lamperne på en smal piste
      uLampF: { value: new Vector3(1.0, 0.955, 0.88) }, // og deres farve
      uMaling: { value: 1 }, // de malede linjer. I byen er der ingen (by.js)
      uFlere: { value: 0 }, // 1 = flere linjer side om side. Så står bredde, midte og lys i `uKort` (world.js, #linjekort)
      uKort: { value: null },
      uKortO: { value: new Vector4(0, 0, 1, 1) }, // hjørnet i meter og 1 / størrelsen
      uTrackM: { value: tracks.midt }, // sporkortet gælder kun så langt omkring det her sted
    };
  }
  /** ramp: hop og snekanter (egne mesh). dye: malede linjer i 'dye'-attributten. */
  material({ displace = false, dye = false } = {}) {
    const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0 });
    m.defines = { ...m.defines, EGEN_SOL: 1 }; // sneen har sin egen vej til skyggerne: sneSkygge()
    const U = this.uniforms;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vW; varying vec3 vNW;
          ${dye ? 'attribute float dye; varying float vDye;' : ''}
          uniform sampler2D uTrack; uniform vec2 uTrackSize, uTrackM;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec4 wp0 = modelMatrix * vec4(transformed, 1.0);
          ${
            displace
              ? `vec2 tuv = wp0.xz / uTrackSize; vec2 o = vec2(0.09) / uTrackSize;
          float td = max(texture2D(uTrack, tuv).r, max(max(texture2D(uTrack, tuv + vec2(o.x, 0.)).r, texture2D(uTrack, tuv - vec2(o.x, 0.)).r), max(texture2D(uTrack, tuv + vec2(0., o.y)).r, texture2D(uTrack, tuv - vec2(0., o.y)).r)));
          vec2 tm = abs(wp0.xz - uTrackM) / uTrackSize; if (max(tm.x, tm.y) < 0.49) transformed.y -= max(0.0, (td * 255.0 - 24.0) * 0.0018 - 0.03) * 0.92;`
              : ''
          }
          vW = wp0.xyz; vNW = normalize(mat3(modelMatrix) * normal);
          ${dye ? 'vDye = dye;' : ''}`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vW; varying vec3 vNW;
          ${dye ? 'varying float vDye;' : ''}
          uniform sampler2D uSnow, uTrack, uPiste, uPudder, uSpor; uniform highp sampler2D uKort; uniform vec4 uKortO; uniform vec2 uTrackSize, uTrackM; uniform float uHalf, uGlint, uLamp, uMast, uLampK, uFlere, uMaling; uniform vec3 uSun, uLampF;
          // sporene gentager sig, så de gælder kun omkring rytteren (gInd). Den regnes én gang pr. punkt, for der er en procent luft ud til gentagelsen
          float gInd; float trk(vec2 p){ return (texture2D(uTrack, p / uTrackSize).r * 255.0 - 24.0) * 0.0018 * gInd; }
          vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
          float gTrack, gPow, gKorn, gLys, gPx, gHul; vec2 gH, gQ; vec3 gNs, gV;
          // Glimt: små krystalflader, der hver vender sin vej. En af dem spejler solen, når den står præcis rigtigt, og slukker igen, når man kører forbi.
          float glimt(vec2 p, vec3 n, vec3 H, float px){
            float l = log2(max(px * 1.5, 0.0024) / 0.0024), li = floor(l), f = l - li, s = 0.0;
            for (int k = 0; k < 2; k++) { float c = 0.0024 * exp2(li + float(k)); vec2 q = p / c, i = floor(q); vec3 r = h33(vec3(i, li + float(k) + 1.0)), o = h33(vec3(i.yx, li + float(k) + 9.0)); vec3 m = normalize(n * 0.55 + (r - 0.5) * 1.7); float a = dot(m, H);
              s += smoothstep(0.9955, 0.9995, a) * (0.15 + 1.6 * o.z * o.z * o.z) * smoothstep(0.42, 0.12, length(fract(q) - 0.3 - 0.4 * o.xy)) * (k == 0 ? 1.0 - f : f); }
            return s;
          }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float dist = length(cameraPosition - vW), px = max(length(dFdx(vW.xz)), length(dFdy(vW.xz)));
          vec2 P = vW.xz, tm = abs(P - uTrackM) / uTrackSize; gInd = max(tm.x, tm.y) < 0.49 ? 1.0 : 0.0; vec4 sA = texture2D(uSnow, P * 0.021), sB = texture2D(uSnow, P * 0.23);
          // På en stejl væg lægges mønsteret på fra siden. Set oppefra bliver det trukket ned ad væggen i lange striber. Væggen er skåret til med skovl: næsten glat, med små hak, der skygger for solen
          vec3 nF = normalize(vNW), Wx = dFdx(vW), Wy = dFdy(vW); float stejl = smoothstep(0.90, 0.74, nF.y), hul = 0.0; gHul = 0.0; gV = vec3(0.0); gQ = P; gPx = px;
          if (stejl > 0.003) {
            bool paaX = abs(nF.x) > abs(nF.z); vec2 Q = paaX ? vW.zy : vW.xy, Qx = paaX ? Wx.zy : Wx.xy, Qy = paaX ? Wy.zy : Wy.xy;
            vec4 v1 = textureGrad(uPudder, Q / ${FLADE.pudder.toFixed(1)}, Qx / ${FLADE.pudder.toFixed(1)}, Qy / ${FLADE.pudder.toFixed(1)}), v2 = textureGrad(uSnow, Q * 0.23, Qx * 0.23, Qy * 0.23), v3 = textureGrad(uSnow, Q * 0.021, Qx * 0.021, Qy * 0.021), v4 = textureGrad(uPudder, Q.yx / 1.15 + 0.37, Qx.yx / 1.15, Qy.yx / 1.15);
            vec2 q = (v1.rg * 2.0 - 1.0) * 0.42 + (v4.gr * 2.0 - 1.0) * 0.22 + (v2.rg - 0.5) * 0.20 + (v3.rg - 0.5) * 0.10;
            gV = (paaX ? vec3(0.0, q.y, q.x) : vec3(q.x, q.y, 0.0)) * stejl; hul = smoothstep(0.56, 0.36, v1.b) * stejl; gHul = smoothstep(0.55, 0.38, v4.b) * 0.7 * stejl + hul * 0.5;
            sA = mix(sA, v3, stejl); sB = mix(sB, v2, stejl); if (stejl > 0.5) { gQ = Q; gPx = max(length(Qx), length(Qy)); }
          }
          float midt = 0.0; gLys = 0.0;
          if (uFlere > 0.5) { vec3 K = texture2D(uKort, (P - uKortO.xy) * uKortO.zw).rgb; gPow = smoothstep(-1.0, 5.0, K.r + (sA.b - 0.5) * 3.0); midt = K.g; gLys = K.b; }
          else gPow = smoothstep(uHalf - 1.0, uHalf + 5.0, abs(P.x + (sA.b - 0.5) * 3.0));
          float flad = (1.0 - gPow) * (1.0 - stejl), d0 = trk(P) * (1.0 - stejl); gTrack = d0;
          // Pistemaskinen kører i baner på 5,2 m. Hver anden kører den anden vej, og der ligger en lille vold, hvor to baner mødes
          float X = P.x - midt, bane = (X + (sA.g - 0.5) * 0.35) / 5.2, nr = floor(bane), fb0 = fract(bane) - 0.5, vej = mod(nr, 2.0) * 2.0 - 1.0; vec2 q1 = vec2(X + nr * 0.37, P.y * vej + nr * 1.71) / ${FLADE.piste.toFixed(1)};
          vec2 Px = dFdx(P), Py = dFdy(P); vec4 d1 = vec4(0.5, 0.5, 0.62, 0.0), d2 = d1, d3 = texture2D(uSpor, vec2(P.x, P.y) / ${FLADE.spor.toFixed(1)}); float ko = 0.5 - abs(fb0), vold = exp(-ko * ko * 700.0) * flad, urort = clamp(1.0 - d0 * 45.0, 0.0, 1.0);
          if (flad > 0.003) { d1 = textureGrad(uPiste, q1, Px * vec2(1.0, vej) / ${FLADE.piste.toFixed(1)}, Py * vec2(1.0, vej) / ${FLADE.piste.toFixed(1)}); d1.g = (d1.g - 0.5) * vej + 0.5; }
          if (${dye ? 'true' : 'flad < 0.997 || urort < 0.99'}) d2 = textureGrad(uPudder, (P + (sA.rg - 0.5) * 1.5) / ${FLADE.pudder.toFixed(1)}, Px / ${FLADE.pudder.toFixed(1)}, Py / ${FLADE.pudder.toFixed(1)});
          gH = (d1.rg * 2.0 - 1.0) * flad * urort * 1.05 + (d2.rg * 2.0 - 1.0) * (gPow * 1.15 + (1.0 - urort) * 0.35) * (1.0 - stejl) + (d3.rg * 2.0 - 1.0) * mix(0.85, 1.25, gPow) * (1.0 - stejl) * urort;
          gH.x += sign(fb0) * ko * vold * 10.0 * urort; gH += ((sA.rg - 0.5) * mix(0.24, 0.42, gPow) + (sB.rg - 0.5) * mix(0.20, 0.36, gPow)) * (1.0 - stejl);
          float dyb = mix(d1.b * flad + 0.62 * (1.0 - flad), d2.b, gPow * (1.0 - stejl)); // riller og huller ligger lavere og får mindre lys
          vec3 alb = mix(vec3(0.915, 0.925, 0.94), vec3(0.94, 0.945, 0.955), gPow); alb *= 0.975 + 0.05 * (sA.b - 0.5) + 0.04 * (sB.b - 0.5) + flad * vej * 0.008;
          alb *= mix(vec3(1.0), vec3(0.78, 0.86, 0.95), smoothstep(0.60, 0.42, dyb) * 0.75);
          alb *= mix(vec3(1.0), vec3(0.86, 0.905, 0.955), hul * 0.3) * (1.0 - 0.025 * stejl); // små fordybninger efter skovlen
          alb = mix(alb, alb * vec3(0.72, 0.84, 0.97), clamp(d0 * 3.0, 0.0, 0.7)); // i dybe spor har lyset rejst gennem sneen og er blevet blåt
          ${
            dye
              ? `float mal = clamp(vDye > 1.5 ? vDye - 1.0 : vDye, 0.0, 1.0); mal = smoothstep(0.08, 0.62, mal - (1.0 - mal) * (d2.b - 0.35) * 1.4 - (sB.b - 0.5) * 0.35) * (0.72 + 0.28 * smoothstep(0.35, 0.65, dyb)) * smoothstep(0.04, 0.3, vDye) * uMaling;
          alb = mix(alb, vDye > 1.5 ? vec3(0.82, 0.10, 0.24) : vec3(0.03, 0.20, 0.62), mal * 0.80);`
              : ''
          }
          diffuseColor.rgb = alb;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.55, 0.72, gPow); roughnessFactor = mix(roughnessFactor, 0.42, clamp(gTrack * 30.0, 0.0, 1.0) * (1.0 - gPow));',
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            vec3 nW = normalize(vNW); float e = max(0.034, px), k = clamp(1.35 - px * 7.0, 0.0, 1.0) * (1.0 - stejl); vec2 g = gH;
            if (k > 0.0) { vec2 tg = vec2(trk(P + vec2(e, 0.)) - trk(P - vec2(e, 0.)), trk(P + vec2(0., e)) - trk(P - vec2(0., e))) / (2.0 * e); g -= clamp(tg, -1.8, 1.8) * k; }
            gNs = normalize(nW - (vec3(g.x, 0.0, g.y) + gV) * (faceDirection < 0.0 ? 0.0 : 1.0)); normal = normalize((viewMatrix * vec4(gNs, 0.0)).xyz) * faceDirection;
            gSol = sneSkygge(vW, nW, dist) * (1.0 - 0.12 * gHul);
            gKorn = dist < 48.0 && max(gSol, uLamp) > 0.02 ? glimt(gQ, gNs, normalize(normalize(cameraPosition - vW) + uSun), gPx) * uGlint * smoothstep(48.0, 20.0, dist) : 0.0;
          }`,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          {
            // Lys, der spreder sig inde i sneen: det siver rundt om små kanter og ind i skyggen, og det blå når længst
            float w = dot(gNs, uSun); vec3 om = clamp((w + vec3(0.18, 0.24, 0.34)) / (1.0 + vec3(0.18, 0.24, 0.34)), 0.0, 1.0) - clamp(w, 0.0, 1.0);
            #if NUM_DIR_LIGHTS > 0
            reflectedLight.directDiffuse += directionalLights[0].color * gSol * om * diffuseColor.rgb * RECIPROCAL_PI * 0.85;
            #endif
            if (uLamp > 0.5) {
              // lyskegler fra masterne langs pisten (hver 60 m på begge sider)
              float s = -vW.z, k = clamp(floor((s - 20.0) / 60.0 + 0.5), 0.0, uMast), L = gLys;
              if (uFlere < 0.5) for (int j = -1; j <= 1; j++) for (int q = 0; q < 2; q++) {
                vec2 lp = vec2((q == 0 ? -1.0 : 1.0) * (uHalf - 3.0), 20.0 + 60.0 * clamp(k + float(j), 0.0, uMast)), d = vec2(vW.x, s) - lp;
                d.x += (q == 0 ? -1.0 : 1.0) * 17.0; d.y -= 4.0; L += exp(-dot(d * vec2(0.034, 0.045), d * vec2(0.034, 0.045)));
              }
              float nl = 0.55 + 0.45 * clamp(dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.25, 0.0)).xyz)), 0.0, 1.0);
              reflectedLight.directDiffuse += diffuseColor.rgb * uLampF * L * uLampK * 0.30 * nl;
            }
          }`,
        )
        .replace('#include <fog_fragment>', '#include <fog_fragment>\nGLIMT = gKorn * max(gSol, uLamp);');
    };
    m.customProgramCacheKey = () => `sne-${displace}-${dye}`;
    return m;
  }
}
export { ClampToEdgeWrapping };
