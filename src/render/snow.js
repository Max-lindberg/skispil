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
} from 'three';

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
  }
  clear() {
    if (!this.used) return;
    this.data.fill(TRACK.ZERO);
    this.tex.needsUpdate = true;
    this.dirty.length = 0;
    this.used = false;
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
    this.dirty.push(i0, j0, i1, j1);
  }
  /** Sender kun de ændrede felter til grafikkortet. */
  flush(renderer) {
    if (!this.dirty.length) return;
    const p = renderer.properties.get(this.tex);
    if (!p.__webglTexture) return;
    const { W, H } = TRACK,
      gl = renderer.getContext(),
      d = this.dirty;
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
    renderer.state.activeTexture(gl.TEXTURE0);
    renderer.state.bindTexture(gl.TEXTURE_2D, p.__webglTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, W);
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
}

/** Fælles for alt sne: farve, bølger, præparerede riller, spor og glimt. */
export class SnowLook {
  constructor(tracks) {
    this.uniforms = {
      uSnow: { value: snowTexture() },
      uTrack: { value: tracks.tex },
      uTrackSize: { value: new Vector2(TRACK.W * TRACK.CELL, TRACK.H * TRACK.CELL) },
      uHalf: { value: 44 },
      uSun: { value: new Vector3(0, 1, 0) },
      uGlint: { value: 1 },
      uTint: { value: new Vector3(1, 1, 1) },
      uDeep: { value: new Vector3(0.36, 0.56, 0.86) },
      uLamp: { value: 0 },
      uMast: { value: 7 }, // nummeret på det nederste par master
      uLampK: { value: 1 }, // dæmper lamperne på en smal piste
    };
  }
  /** ramp: hop og snekanter (egne mesh). dye: malede linjer i 'dye'-attributten. */
  material({ displace = false, dye = false } = {}) {
    const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0 });
    m.envMapIntensity = 1;
    const U = this.uniforms;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vW; varying vec3 vNW;
          ${dye ? 'attribute float dye; varying float vDye;' : ''}
          uniform sampler2D uTrack; uniform vec2 uTrackSize;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec4 wp0 = modelMatrix * vec4(transformed, 1.0);
          ${
            displace
              ? `vec2 tuv = wp0.xz / uTrackSize; vec2 o = vec2(0.09) / uTrackSize;
          float td = max(texture2D(uTrack, tuv).r, max(max(texture2D(uTrack, tuv + vec2(o.x, 0.)).r, texture2D(uTrack, tuv - vec2(o.x, 0.)).r), max(texture2D(uTrack, tuv + vec2(0., o.y)).r, texture2D(uTrack, tuv - vec2(0., o.y)).r)));
          transformed.y -= max(0.0, (td * 255.0 - 24.0) * 0.0018 - 0.03) * 0.92;`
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
          uniform sampler2D uSnow, uTrack; uniform vec2 uTrackSize; uniform float uHalf, uGlint, uLamp, uMast, uLampK; uniform vec3 uSun, uTint, uDeep;
          float trk(vec2 p){ return (texture2D(uTrack, p / uTrackSize).r * 255.0 - 24.0) * 0.0018; }
          float gTrack; float gSpark; float gPow;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float dist = length(cameraPosition - vW);
          vec4 sA = texture2D(uSnow, vW.xz * 0.021), sB = texture2D(uSnow, vW.xz * 0.23), sC = texture2D(uSnow, vW.xz * 1.9 + sB.rg * 0.3);
          float ax = abs(vW.x + (sA.b - 0.5) * 3.0);
          gPow = smoothstep(uHalf - 1.0, uHalf + 5.0, ax);
          float d0 = trk(vW.xz);
          gTrack = d0;
          vec3 alb = mix(vec3(0.905, 0.93, 0.965), vec3(0.945, 0.96, 0.985), gPow);
          alb *= 0.965 + 0.07 * (sA.b - 0.5) + 0.05 * (sB.b - 0.5);
          // dybe spor bliver blå, fordi lyset har rejst gennem sneen
          alb = mix(alb, alb * mix(vec3(1.0), uDeep, 0.6), clamp(d0 * 3.2, 0.0, 0.75));
          alb *= uTint;
          ${dye ? 'alb = mix(alb, vDye > 1.5 ? vec3(0.90, 0.16, 0.36) : vec3(0.05, 0.33, 0.80), clamp(vDye > 1.5 ? vDye - 1.0 : vDye, 0.0, 1.0) * 0.72);' : ''}
          diffuseColor.rgb = alb;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            vec3 nW = normalize(vNW);
            float px = max(length(dFdx(vW.xz)), length(dFdy(vW.xz)));
            vec2 g = (sA.rg - 0.5) * 0.35 * gPow + (sB.rg - 0.5) * mix(0.16, 0.34, gPow) + (sC.rg - 0.5) * 0.22 * exp(-dist * 0.07);
            // præpareret piste: fine riller i kørselsretningen
            float rl = 6.2831853 / 0.075, cord = (1.0 - gPow) * clamp(0.030 / max(px, 1e-4) - 0.55, 0.0, 1.0) * smoothstep(0.93, 0.985, nW.y + 0.055);
            g.x += cos(vW.x * rl) * 0.13 * cord * clamp(1.0 - d0 * 60.0, 0.0, 1.0);
            // spor
            float e = max(0.034, px), k = clamp(1.35 - px * 7.0, 0.0, 1.0);
            if (k > 0.0) {
              vec2 tg = vec2(trk(vW.xz + vec2(e, 0.)) - trk(vW.xz - vec2(e, 0.)), trk(vW.xz + vec2(0., e)) - trk(vW.xz - vec2(0., e))) / (2.0 * e);
              g -= clamp(tg, -1.6, 1.6) * -1.0 * k * 0.85 * -1.0;
            }
            vec3 n2 = normalize(nW + vec3(-g.x, 0.0, -g.y) * -1.0);
            normal = normalize((viewMatrix * vec4(n2, 0.0)).xyz);
            // glimt: enkelte krystaller spejler solen
            vec3 V = normalize(cameraPosition - vW), Hh = normalize(V + uSun);
            vec4 q1 = texture2D(uSnow, vW.xz * 3.1), q2 = texture2D(uSnow, vW.zx * 2.3 + 0.37);
            vec3 nn = normalize(n2 + (vec3(q1.a, q2.a, q1.g) - 0.5) * 1.15);
            float sp = pow(max(dot(nn, Hh), 0.0), 520.0);
            gSpark = sp * uGlint * exp(-dist * 0.035) * 7.0;
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          `,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          {
            // lys, der spreder sig inde i sneen: blødere overgang til skygge
            float w = dot(normal, normalize((viewMatrix * vec4(uSun, 0.0)).xyz));
            reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.10, 0.13, 0.17) * smoothstep(-0.5, 0.35, w);
            if (uLamp > 0.5) {
              // lyskegler fra masterne langs pisten (hver 60 m på begge sider)
              float s = -vW.z, k = clamp(floor((s - 20.0) / 60.0 + 0.5), 0.0, uMast), L = 0.0;
              for (int j = -1; j <= 1; j++) for (int q = 0; q < 2; q++) {
                vec2 lp = vec2((q == 0 ? -1.0 : 1.0) * (uHalf - 3.0), 20.0 + 60.0 * clamp(k + float(j), 0.0, uMast)), d = vec2(vW.x, s) - lp;
                d.x += (q == 0 ? -1.0 : 1.0) * 17.0; d.y -= 4.0; L += exp(-dot(d * vec2(0.034, 0.045), d * vec2(0.034, 0.045)));
              }
              float nl = 0.55 + 0.45 * clamp(dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.25, 0.0)).xyz)), 0.0, 1.0);
              reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.93, 0.80) * L * uLampK * 0.30 * nl;
            }
            reflectedLight.directSpecular += vec3(gSpark) * step(0.001, reflectedLight.directDiffuse.r);
          }`,
        );
    };
    m.customProgramCacheKey = () => `sne-${displace}-${dye}`;
    return m;
  }
}
export { ClampToEdgeWrapping };
