import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  RGBAFormat,
  RedFormat,
  RepeatWrapping,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { LAMPER, mastehoejde } from '../natur/luftrum-lamper.js';
import { AABEN_PAA } from './aaben.js';
import { luft } from './himmel.js';
import { FLADE, HAELD, HOEJ, SneFlade } from './sneflade.js';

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
    this.froe = 7; // eget frø, så resten af spillets tilfældige tal er de samme
    this.midt = new Vector2(); // kortets midte i meter. Det gentager sig, så kun det halve kort til hver side af midten gælder
    this.ci = this.cj = 0;
    this.raekker = new Uint8Array(H); // er der spor i rækken?
    this.soejler = new Uint8Array(W);
    this.ryd = []; // [søjle, række, bredde, højde], der skal sendes til grafikkortet som urørt sne
    this.felt = new Vector4(1e6, 1e6, -1e6, -1e6); // her er der trykket noget (x0, z0, x1, z1 i meter). Uden for det er al sne urørt, og så slår shaderen ikke op
  }
  clear() {
    if (!this.used) return;
    this.felt.set(1e6, 1e6, -1e6, -1e6);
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
    if (berm) this.#kast(x, z, dx, dz, hl, hw, berm);
    this.used = true;
    for (let j = j0; j <= j1; j++) this.raekker[((j % H) + H) % H] = 1;
    for (let i = i0; i <= i1; i++) this.soejler[((i % W) + W) % W] = 1;
    this.dirty.push(i0, j0, i1, j1);
    // en brok bliver kastet 60 cm, og shaderen ser op til en meter til siden efter kanter og skygger
    const f = this.felt;
    f.set(
      Math.min(f.x, x - ex - 1.7),
      Math.min(f.y, z - ez - 1.7),
      Math.max(f.z, x + ex + 1.7),
      Math.max(f.w, z + ez + 1.7),
    );
  }
  /** Brokker, kanten kaster ud til siden i et sving: et par klumper på 3-6 cm, tættest ved sporet. */
  #kast(x, z, dx, dz, hl, hw, side) {
    const { W, H, CELL, ZERO, STEP } = TRACK,
      r = () => (this.froe = (this.froe * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let q = 0; q < 2; q++) {
      const a = (r() * 2 - 1) * hl,
        b = side * (hw + 0.06 + 0.5 * r() * r()),
        i = Math.floor((x + a * dx - b * dz) / CELL),
        j = Math.floor((z + a * dz + b * dx) / CELL),
        n = r() < 0.3 ? 2 : 1,
        v = ZERO - (0.005 + 0.014 * r()) / STEP;
      for (let k = 0; k < n * n; k++) {
        const y = ((((j + k / n) | 0) % H) + H) % H,
          e = y * W + ((((i + (k % n)) % W) + W) % W);
        if (this.data[e] <= ZERO && v < this.data[e]) this.data[e] = v;
        this.raekker[y] = 1;
      }
      for (let k = 0; k < n; k++) this.soejler[(((i + k) % W) + W) % W] = 1;
      this.dirty.push(i, j, i + n, j + n);
    }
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

/**
 * Det, der er sket på et hop i løbet af ugen (hopform.js giver hvert punkt sin plads: x = meter før læben eller efter knækket, y = meter fra midten, z = meter fra kanten, w = 1 på et afsæt, 2 på bordet og landingen, 3 på en væg, hvor x er højden over foden og y laget, og -1 på en brok).
 * Farven er sprøjtet i hånden: den bugter sig, løber ned ad bakken, tager med rundt om stregen og er slidt af, hvor der køres. Under den ses sidste uges streg.
 */
const HOP = `float blaa = 0.0, roed = 0.0, maling = 0.0; vec2 rille = vec2(0.0);
          if (vHop.w < -0.5) { kP = 0.0; kS = 0.0; }
          else if (vHop.w > 0.5 && vHop.w < 2.5 && plan > 0.02) {
            float hL = vHop.x, hV = vHop.y, hK = vHop.z, det = Px.x * Py.y - Px.y * Py.x; vec2 dV = vec2(dFdx(hV), dFdy(hV)), dL = vec2(dFdx(hL), dFdy(hL));
            vec2 paaV = vec2(dV.x * Py.y - dV.y * Px.y, dV.y * Px.x - dV.x * Py.x) / (abs(det) < 1e-9 ? 1e-9 : det); // den vej i verden, hV vokser
            vec4 s1 = texture2D(uSnow, vec2(hV * 0.11 + P.y * 0.001, 0.37)), s2 = texture2D(uSnow, vec2(hL * 0.083, hV > 0.0 ? 0.21 : 0.68)); float midte = smoothstep(2.3, 0.4, abs(hV + (s1.b - 0.5) * 1.2));
            if (vHop.w < 1.5) {
              // riller fra hundredvis af ture. De løber sammen op mod læben
              float sk = 0.36 + 0.005 * min(hL, 14.0), vd = hV + 0.10 * sin(hL * 0.33 + 5.0 * s1.b); vec4 r1 = textureGrad(uSnow, vec2(vd * sk, hL * 0.0021), vec2(dV.x * sk, dL.x * 0.0021), vec2(dV.y * sk, dL.y * 0.0021));
              float rk = smoothstep(0.05, 0.6, hK) * mix(0.25, 1.0, midte) * smoothstep(24.0, 12.0, hL) * plan * (0.35 + 0.65 * smoothstep(0.40, 0.60, texture2D(uSnow, vec2(hV * 0.31, hL * 0.047)).b)), rs = r1.r - 0.5, bund = smoothstep(0.56, 0.40, r1.b) * midte; rs = sign(rs) * max(abs(rs) - 0.05, 0.0);
              // ingen kører helt lige op: to hold spor på skrå af hinanden
              vec4 r2 = textureGrad(uSnow, vec2((hV + hL * 0.055) * 0.52, 0.13), vec2(dV.x + dL.x * 0.055, 0.0) * 0.52, vec2(dV.y + dL.y * 0.055, 0.0) * 0.52), r3 = textureGrad(uSnow, vec2((hV - hL * 0.038) * 0.47, 0.83), vec2(dV.x - dL.x * 0.038, 0.0) * 0.47, vec2(dV.y - dL.y * 0.038, 0.0) * 0.47);
              float r4 = smoothstep(0.62, 0.72, r2.g) * (r2.r - 0.5) + smoothstep(0.62, 0.72, r3.g) * (r3.r - 0.5); rille = paaV * (rs * 0.60 + r4 * 0.9) * rk; br.r = max(br.r, midte * 0.8 * smoothstep(0.4, 0.62, 0.6 * r1.b + 0.4 * sB.b + 0.15));
              // de øverste meter er trukket glat med en rive
              kP *= 1.0 - 0.92 * smoothstep(3.6, 2.0, hL + (sA.b - 0.5) * 2.4); kP *= 1.0 - 0.6 * rk * midte;
              // læbens streg: to strøg oven i hinanden, og nederst løber den
              float kant = 0.33 + 0.30 * (s1.b - 0.5) + 0.16 * (s1.r - 0.5), loeb = 0.8 * smoothstep(0.57, 0.80, texture2D(uSnow, vec2(hV * 0.9, 0.71)).g);
              float lille = step(1.15, vHop.w); kant *= 1.0 - 0.35 * lille; // sneen op til en rail har kun stregen på kanten
              blaa = max(smoothstep(kant + 0.06, kant - 0.12, hL), max(0.62 * smoothstep(kant + 0.05 + loeb, kant + 0.3 * loeb, hL) * step(0.02, loeb), 0.34 * exp(-max(hL - kant, 0.0) * 5.0))); blaa *= 1.0 - midte * (0.30 + 0.45 * bund);
              // siderne: en streg, der slingrer, med huller, hvor dåsen blev løftet
              float ks = hK - 0.19 - 0.20 * (s2.r - 0.5) - 0.10 * (s2.b - 0.5), side = exp(-ks * ks / 0.0045) * smoothstep(0.36, 0.46, s2.b + 0.10 * (sB.b - 0.5)) + 0.30 * exp(-ks * ks / 0.030); blaa = max(blaa, side * smoothstep(12.5, 9.0, hL) * 0.95 * (1.0 - lille));
              // og det samme fra sidste uge, falmet og et stykke ved siden af
              float g1 = hL - 0.86 + 0.4 * (s1.g - 0.5), g2 = hK - 0.42 + 0.2 * (s2.g - 0.5); blaa = max(blaa, 0.42 * max(exp(-g1 * g1 / 0.016), exp(-g2 * g2 / 0.010) * smoothstep(11.0, 7.0, hL)) * (1.0 - lille));
            } else {
              float kn = hL + 1.3 - 0.30 * (s1.b - 0.5) - 0.14 * (s1.r - 0.5); roed = exp(-kn * kn / 0.012) * (1.0 - 0.45 * midte) + 0.25 * exp(-kn * kn / 0.08); kn += 0.5 + 0.4 * (s1.g - 0.5); roed = max(roed, 0.30 * exp(-kn * kn / 0.02)); roed *= smoothstep(0.1, 0.5, hK);
              // de fleste lander 4-15 m nede: dér er sneen skrabet hård, med huller efter hæle og skridspor på skrå. Kun lyset ved det, fladen er stadig fysikkens
              float zone = smoothstep(1.5, 5.0, hL) * smoothstep(21.0, 12.0, hL) * smoothstep(3.6, 1.6, abs(hV + (s2.b - 0.5) * 2.0));
              if (zone > 0.01) {
                vec2 paaL = vec2(dL.x * Py.y - dL.y * Px.y, dL.y * Px.x - dL.x * Py.x) / (abs(det) < 1e-9 ? 1e-9 : det); float dyb = 0.0;
                for (int e = 0; e < 2; e++) {
                  vec2 g = vec2(hV, hL) / vec2(1.25, 2.3) + float(e) * vec2(0.53, 0.47), n = floor(g); vec3 t = h33(vec3(n, 17.0 + float(e))); if (t.z > 0.30 + 0.45 * zone) continue;
                  vec2 o = (g - n - 0.5 - (t.xy - 0.5) * 0.36) * vec2(1.25, 2.3) / vec2(0.20 + 0.12 * t.x, 0.36 + 0.34 * t.y); o += (sB.rg - 0.5) * 0.9; float w = exp(-dot(o, o) * 1.6) * zone; dyb += w; rille += (paaV * o.x * 1.5 + paaL * (o.y + 0.35) * 0.9) * w * 0.42;
                }
                float vr1 = hV + (hL - 9.0) * 0.45, sk1 = smoothstep(0.60, 0.70, texture2D(uSnow, vec2(vr1 * 0.19, hL * 0.05 + 0.4)).b); vec4 r5 = textureGrad(uSnow, vec2(vr1 * 0.9, 0.57), vec2(dV.x + dL.x * 0.45, 0.0) * 0.9, vec2(dV.y + dL.y * 0.45, 0.0) * 0.9);
                rille += paaV * (r5.r - 0.5) * 0.8 * sk1 * zone; br.r = max(br.r, zone * 0.9 * smoothstep(0.36, 0.60, sB.b * 0.6 + sA.b * 0.4)); kP *= 1.0 - 0.85 * zone; hul += dyb * 0.6;
              }
              // streger på tværs for hver 6 m, sprøjtet ind fra siderne
              float nr = floor(hL / 6.0 + 0.5), tv = hL - nr * 6.0 - 0.36 * (s1.b - 0.5) - 0.12 * (s1.r - 0.5); if (nr > 0.5 && nr < 4.5) blaa = (0.9 * exp(-tv * tv / 0.011) + 0.2 * exp(-tv * tv / 0.06)) * smoothstep(3.6, 2.2, hK + (s2.r - 0.5)) * smoothstep(0.15, 0.5, hK);
            }
            maling = max(blaa, roed) * plan; blaa *= plan; roed *= plan;
          }`;

/** Er der et sted i nettet, der er så stejlt, at sneens mønster lægges på fra siden? 0,895 er dér, hvor `stejl` i shaderen når 0,003. udsnit = kun de trekanter, der tegnes nu: felterne deler punkter (world.js). */
const harVaeg = (g, udsnit) => {
  const n = g.attributes.normal.array;
  if (!udsnit) {
    for (let k = 1; k < n.length; k += 3) if (n[k] < 0.895) return true;
    return false;
  }
  const I = g.index.array,
    { start, count } = g.drawRange;
  for (let k = start; k < start + count; k++) if (n[I[k] * 3 + 1] < 0.895) return true;
  return false;
};

/** Fælles for alt sne: overfladens form (sneflade.js), slid (natur/brug.js), spor, lyset inde i sneen og glimt. */
export class SnowLook {
  constructor(tracks, renderer, lille = false) {
    this.flade = new SneFlade(renderer, lille);
    this.gammel = true; // kortene skal regnes, før der tegnes: solen har flyttet sig
    const K = this.flade.kort;
    this.uniforms = {
      uSnow: { value: snowTexture() },
      uPiste: { value: K.piste.texture },
      uPudder: { value: K.pudder.texture },
      uSpor: { value: K.spor.texture },
      uHak: { value: K.hak.texture },
      uFod: { value: K.fod.texture },
      uBrug: { value: null }, // slid på bakken (natur/brug.js)
      uBrugO: { value: new Vector4(0, 0, 1, 1) }, // hjørnet i meter og 1 / størrelsen
      uKold: { value: new Vector3(1, 1, 1) }, // himlens lys i sneen: det røde bliver ædt på vejen, så skygger er blå
      uDis: { value: 0 }, // 1 = solen er så spredt, at små kanter ingen skygge kaster
      uTrack: { value: tracks.tex },
      uTrackSize: { value: new Vector2(TRACK.W * TRACK.CELL, TRACK.H * TRACK.CELL) },
      uHalf: { value: 44 },
      uSun: { value: new Vector3(0, 1, 0) },
      uGlint: { value: 1 },
      uFlere: { value: 0 }, // 1 = flere linjer side om side. Så står bredde og midte i `uKort` (world.js, #linjekort)
      uLampF: { value: new Vector3(1.0, 0.62, 0.3) }, // Urban film: gadelygternes farve. Deres pletter på sneen står i B i `uKort` (by.js). I parken er den 0
      uMaling: { value: 1 }, // de malede linjer. I byen er der ingen
      uKort: { value: null },
      uKortO: { value: new Vector4(0, 0, 1, 1) }, // hjørnet i meter og 1 / størrelsen
      uTrackM: { value: tracks.midt }, // sporkortet gælder kun så langt omkring det her sted
      uSporF: { value: tracks.felt }, // og kun her er der spor i det
      uLygter: { value: Array.from({ length: 8 }, () => new Vector4()) }, // projektørerne nærmest kameraet, til glimt om natten: sted og styrke. Alle er 0 om dagen
    };
    this.sted = new Vector3(1e9, 0, 0); // her stod kameraet, da projektørerne sidst blev valgt
  }
  /** Nyt lys. dir = mod solen, T = lysstemningen (TIMES i world.js). */
  sol(dir, T) {
    const u = this.uniforms;
    u.uSun.value.copy(dir);
    u.uGlint.value = T.glint * (T.night ? 1 : 1 + 0.72 * Math.max(0, 1 - 4 * dir.y)); // står solen lavt, er sneen mørkere, og glimtene ses tydeligere
    u.uKold.value.set(...(T.kold ?? [1, 1, 1]));
    u.uDis.value = T.snow ? 1 : 0;
    for (const v of u.uLygter.value) v.set(0, 0, 0, 0);
    this.sted.x = 1e9;
    this.gammel = true;
  }
  /** Kaldes, før der tegnes. Kortene over sneens relief følger solens retning og regnes derfor om, når den skifter. Om natten følger de nærmeste projektører med kameraet. */
  klar(verden, kam) {
    const B = verden.terrain;
    if (verden.T.night && B && (this.bane !== B || kam.distanceToSquared(this.sted) > 9)) {
      if (this.bane !== B) {
        this.bane = B;
        this.lygter = B.masts.map((m) => new Vector4(m.x, B.base(m.x, m.s) + mastehoejde(B, m), -m.s, 1));
      }
      this.sted.copy(kam);
      const d = (m) => (m.x - kam.x) ** 2 + (m.z - kam.z + 14) ** 2; // lidt nede ad bakken, hvor der bliver set hen
      this.lygter.sort((m, n) => d(m) - d(n));
      this.uniforms.uLygter.value.forEach((v, i) => (this.lygter[i] ? v.copy(this.lygter[i]) : v.set(0, 0, 0, 0)));
    }
    this.#vaelg(verden);
    if (!this.gammel) return;
    this.gammel = false;
    const { x, z } = this.uniforms.uSun.value;
    this.flade.bag(x, z);
  }
  /**
   * Hvert stykke sne får den korteste shader, der giver præcis det samme billede. Kode, der springes over, koster også: grafikkortet sætter plads af til den i hvert punkt.
   * Om dagen er der ingen lamper, og de fleste felter af bakken har ingen vægge. Hele shaderen bruges kun om natten.
   * Udgaverne hænger usynligt i scenen, så de bliver oversat sammen med alt andet under indlæsningen (Post.klar) og aldrig midt på turen.
   */
  #vaelg(verden) {
    const { mSnow, mRamp, mLine, flader, scene } = verden,
      nat = LAMPER.uLaT.value > 0.5 || this.uniforms.uLygter.value[0].w > 0;
    if (!this.bakke) {
      const ny = (m, valg) => {
        const { side, polygonOffset, polygonOffsetFactor, polygonOffsetUnits, userData } = m,
          q = this.material(valg);
        Object.assign(q, { side, polygonOffset, polygonOffsetFactor, polygonOffsetUnits });
        if ('plads' in userData) q.userData.plads = userData.plads;
        return luft(q);
      };
      this.bakke = [['VAEG', 'NAT'], ['NAT']].map((uden) => ny(mSnow, { displace: true, uden })); // uden og med en skrænt i feltet
      this.dag = new Map([mRamp, mLine].map((m) => [m, ny(m, { dye: true, uden: ['NAT'] })]));
      this.hele = new Map([...this.dag].map(([m, q]) => [q, m]));
      const g = new BufferGeometry(),
        o = new Mesh(g, [mSnow, mRamp, mLine, ...this.bakke, ...this.dag.values()]);
      for (const n of ['position', 'normal']) g.setAttribute(n, new BufferAttribute(new Float32Array(9), 3)); // three oversætter efter, hvad nettet har med
      o.visible = false;
      scene.add(o);
    }
    // hop, driver og streger skifter kun med lyset og banen
    const nyBane = this.flader !== flader;
    if (nyBane) {
      this.loese = [];
      scene.traverse((o) => {
        const m = this.hele.get(o.material) ?? o.material;
        if (this.dag.has(m)) this.loese.push([o, m]);
      });
    }
    if (nyBane || this.varNat !== nat) for (const [o, m] of this.loese) o.material = nat ? m : this.dag.get(m);
    this.flader = flader;
    this.varNat = nat;
    const saet = (o, udsnit) => {
      if (o?.visible) o.material = nat ? mSnow : this.bakke[+(o.userData.stejl ??= harVaeg(o.geometry, udsnit))];
    };
    for (const { hel, L } of flader) {
      saet(hel, false);
      if (!hel.visible)
        for (const { base, fine } of L) {
          saet(base, true);
          saet(fine, false);
        }
    }
  }
  /**
   * displace: bakken, der trykkes ned i sporene. dye: hop og snekanter (egne mesh) med malede linjer i 'dye'-attributten.
   * uden: det, shaderen kan undvære (`#vaelg`). VAEG = stejle vægge, NAT = lamperne.
   */
  material({ displace = false, dye = false, uden = [] } = {}) {
    const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0 });
    m.defines = { ...m.defines, EGEN_SOL: 1, SNELAMPE: 1, VAEG: 1, NAT: 1 }; // sneen har sin egen vej til skyggerne og til lamperne: sneSkygge() og sneNat()
    for (const d of uden) delete m.defines[d];
    const U = this.uniforms,
      M = Object.fromEntries(Object.entries(FLADE).map(([k, v]) => [k, v.toFixed(1)]));
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vW; varying vec3 vNW;
          ${dye ? 'attribute float dye; attribute vec4 hop; varying float vDye; varying vec4 vHop;' : ''}
          uniform sampler2D uTrack; uniform vec2 uTrackSize, uTrackM; uniform highp vec4 uSporF;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec4 wp0 = modelMatrix * vec4(transformed, 1.0);
          ${
            displace
              ? `vec2 tm = abs(wp0.xz - uTrackM) / uTrackSize;
          if (max(tm.x, tm.y) < 0.49 && all(greaterThan(wp0.xz, uSporF.xy)) && all(lessThan(wp0.xz, uSporF.zw))) {
            vec2 tuv = wp0.xz / uTrackSize, o = vec2(0.09) / uTrackSize;
            float td = max(texture2D(uTrack, tuv).r, max(max(texture2D(uTrack, tuv + vec2(o.x, 0.)).r, texture2D(uTrack, tuv - vec2(o.x, 0.)).r), max(texture2D(uTrack, tuv + vec2(0., o.y)).r, texture2D(uTrack, tuv - vec2(0., o.y)).r)));
            transformed.y -= max(0.0, (td * 255.0 - 24.0) * 0.0018 - 0.03) * 0.92;
          }`
              : ''
          }
          vW = wp0.xyz; vNW = normalize(mat3(modelMatrix) * normal);
          ${
            dye
              ? `vDye = dye; vHop = hop * 0.01;
          { // siderne er gravet i hånden og bølger nogle centimeter. Kun dem: det, man kører på, er præcis fysikkens sne. Hoppene har fået det med i nettet (hopform.js)
            float k = abs(vHop.w) > 0.5 ? 0.0 : smoothstep(0.80, 0.45, vNW.y) * 0.045; if (k > 0.0) { vec3 a = vW * vec3(1.9, 2.6, 1.7), b = vW.zxy * vec3(3.7, 4.1, 3.3); float h = 0.5 + 0.3 * sin(a.x + a.z + 1.3 * sin(a.y)) + 0.2 * sin(b.x + b.y + 0.9 * sin(b.z));
            transformed += normal * h * k; vec3 g = 0.3 * cos(a.x + a.z + 1.3 * sin(a.y)) * vec3(1.9, 1.3 * cos(a.y) * 2.6, 1.7) + 0.2 * cos(b.x + b.y + 0.9 * sin(b.z)) * vec3(4.1, 0.9 * cos(b.z) * 3.3, 3.7); vNW = normalize(vNW - (g - vNW * dot(g, vNW)) * k); }
          }`
              : ''
          }`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vW; varying vec3 vNW;
          ${dye ? 'varying float vDye; varying vec4 vHop;' : ''}
          uniform sampler2D uSnow, uTrack, uPiste, uPudder, uSpor, uHak, uFod, uBrug; uniform highp sampler2D uKort; uniform highp vec4 uKortO, uBrugO, uSporF; uniform vec2 uTrackSize, uTrackM; uniform float uHalf, uGlint, uFlere, uDis, uMaling; uniform vec3 uSun, uKold, uLampF; uniform highp vec4 uLygter[8];
          // sporene gentager sig, så de gælder kun omkring rytteren (gInd), og kun dér, hvor der er kørt, slås der op. Den regnes én gang pr. punkt, for der er luft ud til begge kanter
          float gInd; vec2 gRyst; float trk(vec2 p){ return gInd > 0.0 ? (textureLod(uTrack, (p + gRyst) / uTrackSize, 0.0).r * 255.0 - 24.0) * 0.0018 : 0.0; }
          vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
          float gTrack, gPow, gKorn, gLygt, gHul, gHor, gLit, gMak, gKrog, gGlat, gBy = 0.0; vec2 gH, gQ, gQx, gQy; vec3 gNs, gV;
          vec2 haeld(vec4 d){ return (d.rg * 2.0 - 1.0) * ${HAELD.toFixed(1)}; }
          float horis(float a){ return a / max(1.0 - a, 0.02); } // hvor stejlt nabosneen rager op ind mod solen
          // Glimt: små krystalflader, der hver vender sin vej. Kun det ene punkt på skærmen, krystallen ligger i, kan lyse, så et glimt aldrig vokser til en prik. xyz = krystallens retning, w = hvor klar den er: de fleste er svage, og få er stærke
          vec4 krystal(vec2 p, vec2 dx, vec2 dy, vec3 n, bool nat){
            float ar = max(abs(dx.x * dy.y - dx.y * dy.x), 1e-9), l = log2(max((nat ? 1.7 : 1.15) * sqrt(ar), 0.0024) / 0.0024), li = floor(l); if (fract(l) > fract(dot(gl_FragCoord.xy, vec2(0.754878, 0.569840)))) li += 1.0; // to størrelser glider over i hinanden, og hvert punkt regner kun den ene
            float c = 0.0024 * exp2(li); vec2 i = floor(p / c); vec3 o = h33(vec3(i.yx, li + 9.0)); vec2 d = (i + 0.1 + 0.8 * o.xy) * c - p; if (max(abs(d.x * dy.y - d.y * dy.x), abs(d.y * dx.x - d.x * dx.y)) > 0.5 * ar) return vec4(0.0);
            return vec4(normalize(n * (nat ? 1.5 : 0.55) + (h33(vec3(i, li + 1.0)) - 0.5) * 1.7), nat ? 1.6 * exp2(-6.5 * o.z) : 1.5 * exp2(-7.0 * o.z));
          }
          // Kaster krystallen m lyset fra retningen l ind i kameraet? Den skal ramme næsten præcist. saml = hvor tæt glimtene ligger om det sted, hvor en glat flade ville spejle lyset
          float spejl(vec3 m, vec3 n, vec3 V, vec3 l, float saml){ vec3 H = normalize(V + l); float a = dot(m, H), c = max(dot(n, H), 0.05); return a < 0.994 ? 0.0 : smoothstep(0.9940, 0.9993, a) * exp((1.0 - 1.0 / (c * c)) * saml); }
          // De samme hug må ikke kunne genkendes. Stedet vælger mellem udsnit af kortet, og hvert har sin forskydning (o.xy), størrelse (o.z), tæthed (o.w) og drejning. Hvert andet er spejlet om solens retning. De bagte skygger passer stadig: spejlingen ændrer dem ikke, og drejningen er lille
          mat2 udsnit(float k, out vec4 o){
            vec3 h = h33(vec3(k, 3.0, 17.0)), j = fract(h * 37.7); o = vec4(h.xy * 9.0, exp2((h.z - 0.5) * 1.2), 0.62 + 0.50 * j.y); float a = (j.x - 0.5) * 0.7, c = 1.0 - 0.5 * a * a; mat2 M = mat2(c, a, -a, c);
            if (mod(k, 2.0) > 0.5) { vec2 e = normalize(uSun.xz); M = M * mat2(2.0 * e.x * e.x - 1.0, 2.0 * e.x * e.y, 2.0 * e.x * e.y, 2.0 * e.y * e.y - 1.0); }
            return M;
          }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec2 P = vW.xz, Px = dFdx(P), Py = dFdy(P); float dist = length(cameraPosition - vW), px = max(length(Px), length(Py));
          vec2 tm = abs(P - uTrackM) / uTrackSize; gInd = max(tm.x, tm.y) < 0.49 && all(greaterThan(P, uSporF.xy)) && all(lessThan(P, uSporF.zw)) ? 1.0 : 0.0; gRyst = vec2(0.0); vec4 sA = texture2D(uSnow, P * 0.021), sB = texture2D(uSnow, P * 0.23);
          // På en stejl væg lægges mønsteret på fra siden. Set oppefra bliver det trukket ned ad væggen i lange striber. Væggen er skåret til med skovl: næsten glat, med små hak, der skygger for solen
          vec3 nF = normalize(vNW), Wx = dFdx(vW), Wy = dFdy(vW); float stejl = smoothstep(0.90, 0.74, nF.y), hul = 0.0, lag = 0.0, krog = 0.0; gHul = 0.0; gV = vec3(0.0); gQ = P; gQx = Px; gQy = Py;
          #ifdef VAEG
          if (stejl > 0.003) {
            bool paaX = abs(nF.x) > abs(nF.z); vec2 Q = paaX ? vW.zy : vW.xy, Qx = paaX ? Wx.zy : Wx.xy, Qy = paaX ? Wy.zy : Wy.xy;
            vec4 v1 = textureGrad(uPudder, Q / ${M.pudder}, Qx / ${M.pudder}, Qy / ${M.pudder}), v2 = textureGrad(uSnow, Q * 0.23, Qx * 0.23, Qy * 0.23), v3 = textureGrad(uSnow, Q * 0.021, Qx * 0.021, Qy * 0.021), v5 = textureGrad(uSnow, Q * vec2(0.012, 0.13) + 0.3, Qx * vec2(0.012, 0.13), Qy * vec2(0.012, 0.13));
            // lagene: maskinen har skubbet sneen op i lag på en god håndsbredde til en underarm. Hvert er lidt mere eller mindre gråt og groft, og fugen imellem er smuldret. På et hop er det de samme lag, som nettet er bygget af (hopform.js)
            float lg = ${dye ? 'vHop.w > 2.5 ? vHop.y : ' : ''}vW.y / 0.34 + 1.4 * (v3.r - 0.5), lb = length(vec2(dFdx(lg), dFdy(lg))), lf; lg += 0.5 * (v2.g - 0.5); float li = floor(lg); lf = lg - li; vec3 lr = h33(vec3(li, 3.0, 11.0)), lo = h33(vec3(li + 1.0, 3.0, 11.0));
            float tone = mix(lr.x, lo.x, smoothstep(0.90, 1.0, lf)), groft = mix(lr.y, lo.y, smoothstep(0.90, 1.0, lf)) * 0.7 + 0.6 * (v3.b - 0.5), ses = smoothstep(0.9, 0.25, lb), brud = smoothstep(0.36, 0.60, v3.g + 0.5 * (v2.b - 0.5));
            float fuge = max(smoothstep(0.13, 0.0, lf), smoothstep(0.93, 1.0, lf)) * brud * ses;
            // klumperne i laget: samme hug som i den kørte sne, bare set fra siden
            vec4 v4 = textureGrad(uHak, (Q + lr.xy * 3.0) / ${M.hak}, Qx / ${M.hak}, Qy / ${M.hak}); float kl = smoothstep(0.25, 0.75, groft);
            // hist og her er der skåret efter med en spade: lodrette spor på 17-37 cm, for bladet rammer skævt, og hvert har sin egen længde. De begynder og slutter blødt
            float sx = (Q.x + 0.20 * sin(Q.x * 1.9 + 3.0 * v3.r) + (v2.r - 0.5) * 0.10) / 0.23; vec3 h0 = h33(vec3(floor(sx), 2.0, 7.0)); vec2 c = vec2(sx, (Q.y + (v3.g - 0.5) * 0.5) / mix(0.55, 1.70, h0.y) + h0.x * 3.0), i = floor(c), f = fract(c); vec3 r = h33(vec3(i, 5.0)); float nt = smoothstep(0.09, 0.02, max(length(Qx), length(Qy)));
            float skaaret = smoothstep(0.50, 0.62, v3.b + 0.35 * (v2.b - 0.5)) * smoothstep(0.0, 0.35, f.y) * smoothstep(1.0, 0.65, f.y) * step(0.3, r.z) * nt, kanten = smoothstep(0.86, 0.98, f.x) - smoothstep(0.14, 0.02, f.x);
            vec2 q = vec2((r.x - 0.5) * 0.30 + kanten * 0.35, (r.y - 0.5) * 0.14) * skaaret + haeld(v4) * mix(0.10, 0.55, kl) * (1.0 - 0.8 * skaaret) + haeld(v1) * 0.22 + (v2.rg - 0.5) * 0.30 + (v3.rg - 0.5) * 0.26 + vec2(0.0, (v5.g - 0.5) * 0.35 + (smoothstep(0.20, 0.0, lf) - smoothstep(0.88, 1.0, lf)) * 0.55 * brud * ses);
            krog = (smoothstep(0.50, 0.22, v4.b) * kl * 0.8 + fuge * 0.75 + abs(kanten) * skaaret * 0.35) * stejl; lag = (tone - 0.5) * 0.28 * mix(0.35, 1.0, ses) + (v3.r - 0.5) * 0.10 - 0.16 * krog;
            gV = (paaX ? vec3(0.0, q.y, q.x) : vec3(q.x, q.y, 0.0)) * stejl; hul = krog; gHul = krog;
            sA = mix(sA, v3, stejl); sB = mix(sB, v2, stejl); if (stejl > 0.5) { gQ = Q; gQx = Qx; gQy = Qy; }
          }
          #endif
          float midt = 0.0, plan = 1.0 - stejl;
          if (uFlere > 0.5) { vec3 K = texture2D(uKort, (P - uKortO.xy) * uKortO.zw).rgb; gPow = smoothstep(-1.0, 5.0, K.r + (sA.b - 0.5) * 3.0); midt = K.g; gBy = K.b; }
          else gPow = smoothstep(uHalf - 1.0, uHalf + 5.0, abs(P.x + (sA.b - 0.5) * 3.0));
          // hvem har været her? R = slidt glat, G = kørt i stykker, B = fodspor, A = nåle fra træerne
          vec4 br = texture2D(uBrug, (P - uBrugO.xy) * uBrugO.zw) * plan; float flad = (1.0 - gPow) * plan, d0 = trk(P) * plan; if (abs(d0) > 0.0005 && dist < 8.0) { gRyst = (textureLod(uSnow, P * 1.7, 2.0).rg - 0.5) * 0.034; d0 = trk(P) * plan; } float urort = clamp(1.0 - d0 * 110.0, 0.0, 1.0); gTrack = d0;
          // Pistemaskinen kører i baner på 5,2 m, og der ligger en lille vold af brokker, hvor to baner mødes
          float X = P.x - midt, bane = (X + (sA.g - 0.5) * 0.35) / 5.2, nr = floor(bane), fb0 = fract(bane) - 0.5, ko = 0.5 - abs(fb0), vold = exp(-ko * ko * 900.0) * flad * (1.0 - br.r);
          float kH = clamp(smoothstep(0.03, 0.75, br.g) + vold * 0.6 + smoothstep(0.002, 0.012, -d0) + smoothstep(0.02, 0.25, stejl) * 0.9, 0.0, 1.0) * plan * mix(1.0, 0.25, clamp(d0 * 40.0, 0.0, 1.0)), kF = smoothstep(0.08, 0.6, br.b);
          ${dye ? 'if (vHop.w > 0.5 && vHop.w < 2.5) kH = max(kH, max(smoothstep(0.62, 0.10, vHop.z + (sB.b - 0.5) * 0.7 + (sA.b - 0.5) * 0.4) * 0.8, vHop.w > 1.5 ? 0.75 * smoothstep(2.0, 6.0, vHop.x) * smoothstep(26.0, 15.0, vHop.x) * smoothstep(1.3, 0.3, abs(abs(vHop.y) - 3.7 + (sA.b - 0.5) * 2.0)) * smoothstep(0.40, 0.58, sB.b + 0.3 * (sA.g - 0.5)) : 0.0) * plan);' : ''}
          mat2 hM = mat2(1.0); vec4 ho = vec4(0.0, 0.0, 1.0, 1.0);
          if (max(kH, kF) > 0.004) { float hv = sA.b * 15.0 + sB.b * 1.5, hk = floor(hv); hM = udsnit(hk + step(fract(dot(gl_FragCoord.xy, vec2(0.754878, 0.569840)) + uSkDyb.w), smoothstep(0.38, 0.62, hv - hk)), ho); kF *= ho.w; }
          float kU = gPow * plan * (1.0 - 0.7 * kH) * urort;
          float kP = flad * urort * (0.88 + 0.12 * smoothstep(0.62, 0.40, sA.b)) * (1.0 - 0.78 * smoothstep(0.20, 1.05, br.r * (0.80 + 0.40 * sB.b))) * (1.0 - smoothstep(0.20, 0.75, kH)) * (1.0 - 0.9 * kF), kS = mix(0.28, 0.75, max(br.r, gPow)) * plan * urort * (1.0 - 0.95 * smoothstep(0.3, 0.8, kH)); kH *= ho.w;
          ${dye ? HOP : ''}
          bool pud = kU > 0.004${dye ? ' || vDye > 0.02 || maling > 0.02' : ''}; vec2 vr = vec2(0.0), S = P; if (pud) vr = 0.32 * vec2(sin(P.y * 0.61 + 1.7 * sin(P.x * 0.23)), sin(P.x * 0.53 + 1.3 * sin(P.y * 0.19))); // vr skubber mønstret, så det ikke gentager sig i lige rækker
          vec2 q1 = vec2(X + nr * 0.37, P.y + nr * 1.71);
          // Relief tæt på: følg blikket ned i sneen, til det rammer. Så dækker kammene for bunden af rillerne, og klumper står op. S er det sted, man ser
          float rh = 0.011 * kP + 0.050 * kH + 0.055 * kF + 0.045 * kU + clamp(abs(d0), 0.0, 0.05);
          if (dist < 2.4 && rh > 0.002 && plan > 0.4) {
            vec3 V = normalize(cameraPosition - vW); float vn = dot(V, nF), t = 1.0, tp = 1.0, hp = 0.0; vec2 sk = (V - nF * vn).xz / max(vn, 0.11) * rh * smoothstep(2.4, 1.5, dist), l = vec2(log2(px * ${(2048 / FLADE.piste).toFixed(1)}), log2(px * ${(1024 / FLADE.hak).toFixed(1)})) - 0.5; bool spor = abs(d0) > 0.002 || abs(trk(P + sk)) > 0.002;
            for (int i = 0; i < 7; i++) {
              vec2 o = sk * t; float h = spor ? -trk(P + o) : 0.0;
              if (kP > 0.05) h += kP * (textureLod(uPiste, (q1 + o) / ${M.piste}, l.x).b - 0.5) * ${HOEJ.piste};
              if (kH > 0.05) h += kH * (textureLod(uHak, (hM * (P + o) * ho.z + ho.xy) / ${M.hak}, l.y).b - 0.5) * ${HOEJ.hak} / ho.z;
              if (kF > 0.05) h += kF * (textureLod(uFod, (hM * (P + o) + ho.yx) / ${M.fod}, l.y).b - 0.5) * ${HOEJ.fod}; else if (kU > 0.05) h += kU * 0.8 * (textureLod(uPudder, (P + vr + o) / ${M.pudder}, l.y).b - 0.5) * ${HOEJ.pudder};
              h /= rh; if (h > t) { float u = h - t, v = tp - hp; t = mix(t, tp, u / max(u + v, 1e-4)); break; }
              hp = h; tp = t; t -= 0.33;
            }
            S = P + sk * max(t, -1.0); d0 = trk(S) * plan; gTrack = d0; q1 += S - P;
          }
          vec4 d1 = vec4(0.5, 0.5, 0.5, 0.0), d2 = d1, d3 = d1, d4 = d1, d5 = d1;
          if (kS > 0.02) d3 = textureGrad(uSpor, S / ${M.spor}, Px / ${M.spor}, Py / ${M.spor});
          if (kP > 0.004) d1 = textureGrad(uPiste, q1 / ${M.piste}, Px / ${M.piste}, Py / ${M.piste});
          if (pud) d2 = textureGrad(uPudder, (S + vr) / ${M.pudder}, Px / ${M.pudder}, Py / ${M.pudder});
          if (kH > 0.004) d4 = textureGrad(uHak, (hM * S * ho.z + ho.xy) / ${M.hak}, hM * Px * ho.z / ${M.hak}, hM * Py * ho.z / ${M.hak});
          if (kF > 0.004) d5 = textureGrad(uFod, (hM * S + ho.yx) / ${M.fod}, hM * Px / ${M.fod}, hM * Py / ${M.fod});
          gH = haeld(d1) * kP + haeld(d2) * kU * 0.8 + haeld(d3) * kS + (haeld(d4) * kH + haeld(d5) * kF) * hM + ((sA.rg - 0.5) * mix(0.20, 0.42, gPow) + (sB.rg - 0.5) * mix(0.12, 0.34, gPow)) * plan;
          gH.x += sign(fb0) * ko * vold * 14.0 * urort;
          ${dye ? 'gH += rille;' : ''}
          gHor = max(max(horis(d1.a) * kP, horis(d4.a) * kH), max(horis(d2.a) * kU * 0.8, max(horis(d5.a) * kF, horis(d3.a) * kS)));
          ${dye ? 'gHor = max(gHor, dot(rille, normalize(uSun.xz)) * 0.5);' : ''}
          if (abs(d0) > 0.0015 && dist < 20.0) { vec2 ret = normalize(uSun.xz); float a = 0.03; for (int i = 0; i < 4; i++) { gHor = max(gHor, (d0 - trk(S + ret * a)) / a); a *= 2.0; } } // kanten af sporet skygger for bunden
          // riller, huller og fodspor ligger lavere og ser mindre af himlen
          gKrog = clamp(smoothstep(0.56, 0.38, d1.b) * kP * 0.9 + smoothstep(0.50, 0.20, d4.b) * kH * 0.75 + smoothstep(0.47, 0.16, d5.b) * kF * 0.85 + smoothstep(0.46, 0.24, d2.b) * kU * 0.7 + smoothstep(0.46, 0.28, d3.b) * kS + clamp(d0 * 9.0, 0.0, 0.5) + hul * 0.3, 0.0, 1.0);
          gKrog *= mix(1.0, 0.5, smoothstep(0.004, 0.022, px)); // langt væk ses bunden af rillerne ikke for sig
          gGlat = clamp(br.r * (0.55 + 0.9 * smoothstep(0.34, 0.70, sA.b * 0.55 + sB.b * 0.45)) * (1.0 - kH), 0.0, 1.0) * (1.0 - gPow);
          // Presset sne er lidt mørkere og gråere end løs sne, for den er fuld af is
          vec3 alb = mix(vec3(0.875, 0.892, 0.915), vec3(0.925, 0.935, 0.95), clamp(gPow + kH * 0.6, 0.0, 1.0)); alb *= mix(vec3(1.0), vec3(0.93, 0.95, 0.975), gGlat); alb *= 0.965 + 0.07 * (sA.b - 0.5) + 0.04 * (sB.b - 0.5);
          // en væg er gammel, presset og grov sne, der skygger for sig selv: gråere end den plane, med lag, og nederst er der kommet snavs på. Løse klodser er friskere
          if (stejl > 0.003) { float fod = ${dye ? 'smoothstep(2.4, 2.9, vHop.w) * smoothstep(0.85, 0.05, vHop.x + (sB.b - 0.5) * 0.7)' : '0.0'}, gl = ${dye ? 'vHop.w < -0.5 ? 0.45 : 1.0' : '1.0'}; alb = mix(alb, vec3(0.672, 0.684, 0.702) * (1.0 + lag), stejl * gl) * mix(vec3(1.0), vec3(0.84, 0.82, 0.785), fod * stejl * smoothstep(0.38, 0.62, sB.b)); }
          if (br.a > 0.01) alb = mix(alb, vec3(0.20, 0.16, 0.11), min(br.a, 1.0) * smoothstep(0.80, 0.97, textureGrad(uSnow, P * 1.9, Px * 1.9, Py * 1.9).a) * 0.8);
          alb = mix(alb, alb * vec3(0.72, 0.84, 0.97), clamp(d0 * 3.0, 0.0, 0.7)); // i dybe spor har lyset rejst gennem sneen og er blevet blåt
          ${
            dye
              ? `// farven er sprøjtet på og trukket ned i sneen: tynd farve er lys og klar, tyk er mørk, og hvor skiene skraber, er den slidt af
          vec2 mal = vec2(max(vDye > 1.5 ? 0.0 : vDye, blaa), max(vDye > 1.5 ? vDye - 1.0 : 0.0, roed)); mal = smoothstep(vec2(0.24), vec2(1.0), mal - (d2.b - 0.5) * 0.7 - (sB.b - 0.5) * 0.6) * (0.35 + 0.8 * smoothstep(0.34, 0.68, sB.b * 0.5 + sA.b * 0.5)) * (1.0 - 0.5 * min(br.r, 1.0) * smoothstep(0.40, 0.60, sB.r));
          mal *= uMaling; alb *= exp(-mal.x * vec3(2.9, 1.25, 0.20) - mal.y * vec3(0.16, 2.6, 1.7));`
              : ''
          }
          diffuseColor.rgb = alb;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.86, 0.95, gPow); roughnessFactor = mix(roughnessFactor, 0.60, gGlat); roughnessFactor = mix(roughnessFactor, 0.50, clamp(gTrack * 30.0, 0.0, 1.0) * (1.0 - gPow));',
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            float e = max(0.034, px), k = clamp(1.35 - px * 7.0, 0.0, 1.0) * plan; vec2 g = gH;
            if (k * gInd > 0.0) { vec2 tg = (vec2(trk(S + vec2(e, 0.)), trk(S + vec2(0., e))) * plan - gTrack) / e; g -= clamp(tg, -1.8, 1.8) * k; }
            gNs = normalize(nF - (vec3(g.x, 0.0, g.y) + gV) * (faceDirection < 0.0 ? 0.0 : 1.0)); normal = normalize((viewMatrix * vec4(gNs, 0.0)).xyz) * faceDirection;
            // solens højde over fladen mod den kant, der rager op imellem. Så ligger rillernes bund i skygge, når solen står lavt
            float se = clamp(dot(nF, uSun), -0.99, 0.99), te = se / sqrt(1.0 - se * se); float tp = max(te, 0.0), skarp = smoothstep(-0.5, 0.5, (te - gHor) / (0.28 * tp + 0.03));
            // langt væk fylder et punkt mange riller, og så er det en andel af dem, der ligger i sol
            gLit = mix(mix(skarp, tp / (tp + 0.7 * gHor + 1e-3), smoothstep(0.004, 0.022, px)), 1.0, uDis * 0.8);
            #ifdef NAT
            gMak = uLaT > 0.5 ? sneNat(vW, nF) : sneSkygge(vW, nF, dist); bool nat = uLygter[0].w > 0.0;
            #else
            gMak = sneSkygge(vW, nF, dist); const bool nat = false;
            #endif
            gMak *= 1.0 - 0.22 * gHul; gSol = gMak * gLit;
            // Glimt fra solen eller månen. Om natten også fra hver af de nærmeste projektører, dér hvor den kan spejle sig ind i kameraet
            gKorn = 0.0; gLygt = 0.0;
            if (dist < 34.0 && uGlint > 0.0) {
              vec4 K = krystal(gQ + S - P, gQx, gQy, gNs, nat);
              if (K.w > 0.0) {
                vec3 V = normalize(cameraPosition - vW); K.w *= uGlint * smoothstep(34.0, 14.0, dist); gKorn = K.w * gSol * (nat ? 0.4 * spejl(K.xyz, gNs, V, uSun, 12.0) : spejl(K.xyz, gNs, V, uSun, 2.2));
                if (nat) for (int i = 0; i < 8; i++) { vec3 l = uLygter[i].xyz - vW; float d2 = dot(l, l); if (d2 < 3600.0 && dot(l, nF) > 0.0) gLygt += K.w * uLygter[i].w * min(160.0 / d2, 1.6) * spejl(K.xyz, gNs, V, l * inversesqrt(d2), 14.0); }
              }
            }
          }`,
        )
        .replace(
          '#include <lights_physical_pars_fragment>',
          `#include <lights_physical_pars_fragment>
          // Sne er så ru, at three's fulde regnskab for spejling (et opslag og tre fordelinger pr. punkt) ikke kan ses. Her er den samme glans i kort form
          #undef RE_Direct
          #define RE_Direct RE_DirectSne
          #undef RE_IndirectDiffuse
          #define RE_IndirectDiffuse RE_IndirectDiffuseSne
          #undef RE_IndirectSpecular
          #define RE_IndirectSpecular RE_IndirectSpecularSne
          float spejlSne(vec3 n, vec3 v, float r){ vec4 q = r * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04); float a = min(q.x * q.x, exp2(-9.28 * clamp(dot(n, v), 0.0, 1.0))) * q.x + q.y; return (-1.04 * a + q.z) * 0.04 + 1.04 * a + q.w; }
          void RE_DirectSne(const in IncidentLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight ud){
            float nl = saturate(dot(n, l.direction)); vec3 H = normalize(l.direction + v), E = nl * l.color; float nh = saturate(dot(n, H)), nv = saturate(dot(n, v)), F = 0.04 + 0.96 * pow(1.0 - saturate(dot(v, H)), 5.0), a = pow2(pow2(m.roughness)), d = nh * nh * (a - 1.0) + 1.0;
            ud.directSpecular += E * F * a * RECIPROCAL_PI / (d * d) * 0.5 / max(nl * sqrt(a + (1.0 - a) * nv * nv) + nv * sqrt(a + (1.0 - a) * nl * nl), 1e-6); ud.directDiffuse += E * m.diffuseColor * RECIPROCAL_PI * (1.0 - F);
          }
          void RE_IndirectDiffuseSne(const in vec3 E, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight ud){ ud.indirectDiffuse += E * m.diffuseColor * RECIPROCAL_PI * (1.0 - spejlSne(n, v, m.roughness)); }
          void RE_IndirectSpecularSne(const in vec3 L, const in vec3 c, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight ud){ ud.indirectSpecular += L * spejlSne(n, v, m.roughness); }`,
        )
        .replace(
          '#include <lights_fragment_maps>',
          `#ifdef USE_ENVMAP
          irradiance += getIBLIrradiance(geometryNormal); radiance += irradiance * RECIPROCAL_PI; // sne er så ru, at spejlbilledet af himlen er det samme som himlens lys
          #endif`,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          {
            // Himlens lys når ikke helt ned i rillerne. Det, der gør, er kastet frem og tilbage mellem siderne, og hver gang bliver det mere blåt
            reflectedLight.indirectDiffuse *= (1.0 - vec3(0.615, 0.52, 0.384) * gKrog) * mix(uKold, uKold * uKold, gMak * (1.0 - gLit));
            #if NUM_DIR_LIGHTS > 0
            ${AABEN_PAA('directionalLights[0].color', 'diffuseColor.rgb')} // kanten af et hop er lys, og foden er mørk og blå (aaben.js)
            // Solens lys spreder sig inde i sneen: det siver rundt om små kanter og gennem tynde kamme, og det blå når længst. Set ind mod solen lyser sneen op, for den spreder mest fremad
            vec3 V = normalize(cameraPosition - vW); const vec3 VB = vec3(0.10, 0.17, 0.30); float w = dot(gNs, uSun), fr = max(dot(-V, uSun), 0.0), gr = 1.0 - max(dot(gNs, V), 0.0);
            vec3 ind = mix(vec3(gLit), vec3(1.0), vec3(0.16, 0.21, 0.31)), om = max((w + VB) / ((1.0 + VB) * (1.0 + VB)), 0.0) * ind - max(w, 0.0) * gLit + mix(vec3(gLit), vec3(1.0), 0.25) * fr * fr * fr * fr * gr * gr * 0.85;
            reflectedLight.directDiffuse += directionalLights[0].color * gMak * om * diffuseColor.rgb * RECIPROCAL_PI;
            #endif
            // Lysmasterne om natten. Styrke, retning og hoppenes skygger står i kortet (natur/luftrum-lamper.js). Lyset kommer skråt ind, så riller og spor har en lys og en mørk side
            #ifdef NAT
            float la = length(gLampe);
            if (la > 1e-6) { const vec3 LB = vec3(0.10, 0.14, 0.20); reflectedLight.directDiffuse += diffuseColor.rgb * RECIPROCAL_PI * uLaF * la * max((dot(gNs, gLampe / la) + LB) / ((1.0 + LB) * (1.0 + LB)), 0.0) * (1.0 - 0.45 * gKrog); }
            #endif
            if (gBy > 0.0) reflectedLight.directDiffuse += diffuseColor.rgb * uLampF * gBy * 0.30 * (0.55 + 0.45 * clamp(dot(gNs, vec3(0.0, 0.970, 0.243)), 0.0, 1.0)); // gadelygterne i Urban film
          }`,
        )
        .replace(
          '#include <fog_fragment>',
          '#include <fog_fragment>\nGLIMT = gKorn + gLygt * smoothstep(0.10, 0.70, length(gLampe)); // kun hvor der falder lys fra masterne: mellem pølerne og i skyggen af et hop er der ingen glimt',
        );
    };
    m.customProgramCacheKey = () => `sne-${displace}-${dye}-uden-${uden}`;
    return m;
  }
}
export { ClampToEdgeWrapping };
