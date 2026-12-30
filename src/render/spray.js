import {
  BufferAttribute,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';

/**
 * Det, øret og øjet skal bruge ud over kroppenes sted: tryk, sideglid, puddersne, rail og fart. Gemmes sammen med replay.
 * Felter: se FX. Pr. ski: tryk (N), sideglid (m/s), dybde (m), kant (0-1), glideretning x/z.
 */
export const FX = {
  t: 0,
  phase: 1,
  speed: 2,
  ground: 3,
  rail: 4,
  railN: 5,
  load: 6,
  airT: 7,
  grabL: 8,
  grabR: 9,
  ski: 10,
  vx: 22,
  vy: 23,
  vz: 24,
  wind: 25,
  throwX: 26,
  throwY: 27,
  N: 28,
};
const PH = { ride: 0, wind: 1, throw: 2, air: 3, rail: 4, crash: 5 };

export function readFx(sim, o = new Float32Array(FX.N)) {
  const r = sim.rider,
    c = sim.ctrl;
  o[0] = sim.time;
  o[1] = c.crashed ? 5 : c.onRail ? 4 : (PH[c.phase] ?? 0);
  o[2] = c.speed;
  o[3] = c.grounded ? 1 : 0;
  o[4] = c.onRail ? (c.rail?.rail?.tube === false ? 2 : 1) : 0;
  o[5] = r.railN;
  o[6] = c.load;
  o[7] = c.airT;
  o[8] = r.grab[0] ? 1 : 0;
  o[9] = r.grab[1] ? 1 : 0;
  for (let i = 0; i < 2; i++) {
    const s = r.skis[i],
      k = 10 + i * 6;
    if (!s) {
      o.fill(0, k, k + 6);
      continue;
    }
    const m = s.mid * 9,
      v = s.mid * 3,
      fx = -r.R[m + 2],
      fy = -r.R[m + 5],
      fz = -r.R[m + 8],
      a = r.vel[v] * fx + r.vel[v + 1] * fy + r.vel[v + 2] * fz;
    o[k] = s.load;
    o[k + 1] = s.slip;
    o[k + 2] = s.powder ?? 0;
    o[k + 3] = s.edge;
    o[k + 4] = r.vel[v] - a * fx;
    o[k + 5] = r.vel[v + 2] - a * fz;
  }
  o[22] = r.vcom.x;
  o[23] = r.vcom.y;
  o[24] = r.vcom.z;
  o[25] = sim.tw.wind;
  o[26] = sim.input.tx;
  o[27] = sim.input.ty;
  return o;
}

const MAX = 7000;
/**
 * Snestænk: lette korn med luftmodstand, der falder ned og lægger sig, og snerøg, der bliver hængende.
 * De tegnes for sig, når scenen er færdig (`roeg` i post.js). Så kan hver sky se, hvor langt der er til det, den møder, og tone ud dér. Tegnes de sammen
 * med scenen, er en sky et fladt billede, der skærer en hård kant gennem ben, ski og sne.
 */
export class Spray {
  /** stoej = det fælles støjbillede fra snow.js. Det river puffene op, så de bliver til snerøg i stedet for kugler. */
  constructor(stoej) {
    this.scene = new Scene();
    this.scene.matrixWorldAutoUpdate = false;
    this.n = 0;
    this.i = 0;
    this.p = new Float32Array(MAX * 3);
    this.v = new Float32Array(MAX * 3);
    this.a = new Float32Array(MAX * 4); // alder, levetid, størrelse, tæthed
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.ap = new InstancedBufferAttribute(this.p, 3).setUsage(DynamicDrawUsage);
    this.aa = new InstancedBufferAttribute(this.a, 4).setUsage(DynamicDrawUsage);
    this.av = new InstancedBufferAttribute(this.v, 3).setUsage(DynamicDrawUsage);
    g.setAttribute('ip', this.ap);
    g.setAttribute('ia', this.aa);
    g.setAttribute('iv', this.av);
    g.instanceCount = MAX;
    this.u = {
      uSun: { value: new Vector3(0, 1, 0) },
      uC: { value: new Vector3(1, 1, 1) },
      uA: { value: new Vector3(0.6, 0.7, 0.85) },
      uS: { value: new Vector3(1, 1, 1) },
      uN: { value: stoej },
      tD: { value: null }, // scenens dybde
      uNF: { value: new Vector2(0.1, 1000) }, // kameraets nærmeste og fjerneste afstand
      uFri: { value: 0 }, // hvor langt kameraet er fra rytteren
      uKV: { value: new Vector3() }, // kameraets fart
    };
    const m = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false, // dybden læses i stedet
      uniforms: this.u,
      vertexShader: `attribute vec3 ip, iv; attribute vec4 ia; uniform vec3 uSun, uKV; uniform float uFri; varying vec2 q; varying float al, sz; varying float sd, ph, ko, vz, vh;
        void main(){ float k = ia.x / max(ia.y, 1e-3); q = position.xy; sz = ia.z; ko = k;
          if (ia.y <= 0.0 || k >= 1.0) { gl_Position = vec4(0., 0., 2., 1.); al = 0.; return; }
          al = ia.w * smoothstep(0.0, 0.06, k) * pow(1.0 - k, 1.4); float afst = distance(ip, cameraPosition), sky = step(0.05, ia.z);
          al *= mix(smoothstep(max(0.4, uFri * 0.12), max(1.4, uFri * 0.5), afst), smoothstep(max(0.7, uFri * 0.35), max(2.6, uFri * 0.95), afst), sky); // røgen tynder ud på vej mod kameraet, så landingen kan ses
          sd = fract(ia.y * 91.7); float mod = max(dot(normalize(ip - cameraPosition), uSun), 0.0); ph = 0.9 * pow(mod, 8.0) + 0.35 * mod * mod; // modlys: sneen lyser op, når solen står bag den
          float s = ia.z * (1.0 + mix(0.5, 2.6, sky) * k); vec4 c = viewMatrix * vec4(ip, 1.0); vz = -c.z; s = mix(min(s, max(vz, 0.0) * 0.0032), s, sky); vh = s; // et korn fylder højst fire punkter til hver side, også helt tæt på kameraet. Ellers ligner det en kugle
          // Et korn bliver til en streg i den retning, det farer hen over billedet, mens lukkeren er åben (1/125 sekund). Kameraet kører lige så stærkt som rytteren, så kornene kommer imod det
          vec3 vv = mat3(viewMatrix) * (iv - uKV * (1.0 - sky)); vec2 w = vv.xy + (1.0 - sky) * c.xy * vv.z / max(0.3, vz); float sp = length(w);
          vec2 d = sp > 0.01 ? w / sp : vec2(0., 1.); float st = 1.0 + mix(min(sp * 0.004 / s, 6.0), min(sp * 0.10, 1.6) * step(s, 0.10), sky); al /= mix(sqrt(st), 1.0, sky);
          vec2 o = d * position.y * s * st + vec2(d.y, -d.x) * position.x * s; c.xy += o; gl_Position = projectionMatrix * c; }`,
      fragmentShader: `varying vec2 q; varying float al, sz, sd, ph, ko, vz, vh; uniform vec3 uC, uA, uS; uniform sampler2D uN; uniform highp sampler2D tD; uniform vec2 uNF;
        void main(){ float r = dot(q, q); if (r > 1.0) discard; float a = exp(-r * 2.6) - 0.074, z = texelFetch(tD, ivec2(gl_FragCoord.xy), 0).r;
          if (sz > 0.05) { // en sky er en kugle: så stor en del af den, som ligger foran det, man ser, dækker
            z = uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x)); float h = vh * sqrt(1.0 - r), f = clamp((z - vz + h) / (2.0 * h + 1e-3), 0.0, 1.0); a *= f * f * (3.0 - 2.0 * f); if (a < 0.002) discard;
          } else if (gl_FragCoord.z > z) discard;
          float g = 1.0; if (sz > 0.05) { float d = sd * 6.28 + ko * 0.6; vec2 w = mat2(cos(d), sin(d), -sin(d), cos(d)) * q; float n = texture2D(uN, w * 0.17 + sd * 7.3).b * 0.62 + texture2D(uN, w * 0.43 + sd * 3.1 + ko * 0.05).b * 0.38; g = 0.75 + 0.9 * (n - 0.35); a *= smoothstep(0.22 + 0.30 * ko, 0.62 + 0.25 * ko, n + 0.42 * (1.0 - r)) * 1.5; }
          vec3 c = sz > 0.05 ? mix(uA * 0.80, uC * 1.10, smoothstep(-0.95, 0.65, q.y + 0.35 * (g - 1.0))) : mix(uA, uC, 0.62 + 0.28 * q.y); c += uS * ph * (1.0 - 0.45 * r); gl_FragColor = vec4(c, clamp(a * al, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.carry = [0, 0];
    this.was = [0, 0];
    this.air = 1;
    this.alive = 0;
  }
  clear() {
    this.a.fill(0);
    this.alive = 0;
  }
  add(x, y, z, vx, vy, vz, life, size, dens) {
    const i = this.i,
      a = i * 3,
      b = i * 4;
    this.i = (i + 1) % MAX;
    this.p[a] = x;
    this.p[a + 1] = y;
    this.p[a + 2] = z;
    this.v[a] = vx;
    this.v[a + 1] = vy;
    this.v[a + 2] = vz;
    this.a[b] = 0;
    this.a[b + 1] = life;
    this.a[b + 2] = size;
    this.a[b + 3] = dens;
  }

  /** Udsender ud fra skiens tryk, sideglid og dybde. */
  emit(S, F, dt, L, board, half) {
    const n = board ? 1 : 2,
      R = Math.random;
    for (let i = 0; i < n; i++) {
      const k = FX.ski + i * 6,
        load = F[k],
        slip = F[k + 1],
        pow = F[k + 2],
        lx = F[k + 4],
        lz = F[k + 5],
        sp = F[2],
        staal = F[FX.rail] || F[FX.railN] > load * 0.5 ? 0.02 : 1, // et slag mod et rail ryster kun lidt sne af skiene
        hit = load > 1500 && this.was[i] < 200 ? Math.min(1, load / 5000) * staal : 0;
      this.was[i] = load;
      if (load < 25) continue;
      const kg = Math.min(2.6, load / 500),
        edge = F[k + 3],
        rate =
          kg *
            (Math.max(0, slip - 0.35) * 95 + pow * sp * 260 + sp * 3.2 + Math.max(0, edge - 0.12) * sp * 115) *
            (F[4] ? 0 : 1) +
          hit * 20000;
      this.carry[i] += Math.min(rate * dt, 340);
      let c = Math.floor(this.carry[i]);
      this.carry[i] -= c;
      const e = (14 + i * 5) * 7,
        m = e + 14, // skiens midte: sneen kastes ud til den side, bunden vender mod
        qx = S[m + 3],
        qy = S[m + 4],
        qz = S[m + 5],
        qw = S[m + 6],
        ox = -2 * (qx * qy - qz * qw) * edge * sp * 0.34,
        oz = -2 * (qy * qz + qx * qw) * edge * sp * 0.34;
      while (c-- > 0) {
        const j = Math.min(4, Math.floor(R() * 5)),
          q = e + j * 7,
          sx = lx + (R() - 0.5) * 1.6,
          sz = lz + (R() - 0.5) * 1.6,
          up = 0.5 + R() * (0.8 + slip * 0.42 + pow * sp * 0.55 + edge * sp * 0.13) + hit * 2.2 * R(),
          along = (R() - 0.5) * 0.4,
          carry = 0.25 + R() * 0.55,
          side = R() < 0.5 ? -1 : 1,
          ls = 1 / (Math.hypot(lx, lz) + 0.3),
          powd = pow > 0.05;
        const px = S[q] + lx * ls * half + (R() - 0.5) * 0.12 + F[22] * dt * R(),
          pz = S[q + 2] + lz * ls * half + (R() - 0.5) * 0.12 + F[24] * dt * R();
        const big = R() < (powd ? 0.55 : hit ? 0.42 : 0.3);
        this.add(
          px,
          S[q + 1] + 0.01 + R() * 0.03,
          pz,
          F[22] * carry +
            ox * R() +
            sx * (0.45 + R() * 0.7) +
            (powd || hit ? side * -F[24] * 0.05 + (R() - 0.5) * 2.2 * (hit + 0.5) : 0) +
            along,
          Math.max(F[23] * carry, -2.5) + up,
          F[24] * carry + oz * R() + sz * (0.45 + R() * 0.7) + (powd || hit ? (R() - 0.5) * 2.2 * (hit + 0.5) : 0),
          big ? 0.55 + R() * (powd ? 1.3 : 0.9) : 0.35 + R() * 0.6,
          big ? 0.09 + R() * (powd ? 0.27 : hit ? 0.24 : 0.16) : 0.006 + R() * 0.014,
          big ? (powd ? 0.28 : hit ? 0.28 : 0.17) : 0.95,
        );
      }
    }
  }
  step(dt, height, wx = 0, wz = 0) {
    if (dt <= 0) return;
    const { p, v, a } = this;
    let live = 0;
    for (let i = 0; i < MAX; i++) {
      const b = i * 4;
      if (a[b + 1] <= 0) continue;
      a[b] += dt;
      if (a[b] >= a[b + 1]) {
        a[b + 1] = 0;
        continue;
      }
      live++;
      const q = i * 3,
        big = a[b + 2] > 0.05,
        k = Math.exp(-(big ? 3.4 : 1.1) * dt),
        g = big ? 2.4 : 8.5;
      v[q] = wx + (v[q] - wx) * k;
      v[q + 2] = wz + (v[q + 2] - wz) * k;
      v[q + 1] = v[q + 1] * k - g * dt;
      p[q] += v[q] * dt;
      p[q + 1] += v[q + 1] * dt;
      p[q + 2] += v[q + 2] * dt;
      if (v[q + 1] < 0 && (i & 3) === (this.tick & 3)) {
        const h = height(p[q], p[q + 2]);
        if (p[q + 1] < h) {
          p[q + 1] = h + 0.005;
          v[q] *= 0.2;
          v[q + 1] = 0;
          v[q + 2] *= 0.2;
          if (!big) a[b + 1] = Math.min(a[b + 1], a[b] + 0.1);
        }
      }
    }
    this.tick = (this.tick ?? 0) + 1;
    this.alive = live;
    this.ap.needsUpdate = this.aa.needsUpdate = this.av.needsUpdate = true;
  }
}

/** Dalende sne og iskrystaller omkring kameraet. */
export class Snowfall {
  constructor(scene, n = 5200) {
    const g = new InstancedBufferGeometry(),
      s = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) s[i] = Math.random();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('s', new InstancedBufferAttribute(s, 4));
    g.instanceCount = n;
    this.n = n;
    this.u = {
      uT: { value: 0 },
      uP: { value: new Vector3() },
      uW: { value: new Vector3() },
      uK: { value: 0.2 },
      uC: { value: new Vector3(1, 1, 1) },
    };
    const m = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.u,
      vertexShader: `attribute vec4 s; uniform float uT, uK; uniform vec3 uP, uW; varying vec2 q; varying float al;
        void main(){ q = position.xy; vec3 B = vec3(26., 15., 26.); vec3 w = vec3(uW.x, 0., uW.z) * uT + vec3(sin(uT * .7 + s.w * 40.) * .5, -uT * (0.5 + s.w * 0.9), cos(uT * .6 + s.w * 30.) * .5);
          vec3 p = mod(s.xyz * B + w - uP, B) - B * .5 + uP; vec4 c = viewMatrix * vec4(p, 1.); float d = -c.z; al = step(s.w, uK) * smoothstep(.4, 1.6, d) * smoothstep(13., 8., d);
          c.xy += position.xy * (0.007 + 0.017 * fract(s.w * 17.)); gl_Position = al > 0. ? projectionMatrix * c : vec4(0., 0., 2., 1.); }`,
      fragmentShader:
        'layout(location = 1) out highp vec4 gAux; varying vec2 q; varying float al; uniform vec3 uC; void main(){ float r = dot(q, q); if (r > 1.) discard; gl_FragColor = vec4(uC, al * (1. - r) * .85); gAux = vec4(0.); }', // et fnug lader hjælpebilledet stå: stoffet under det gemmer sin bevægelse dér
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    scene.add(this.mesh);
  }
  update(t, cam, wind, amount) {
    this.u.uT.value = t;
    this.u.uP.value.copy(cam);
    this.u.uW.value.set(wind[0], 0, wind[2]);
    this.u.uK.value = amount;
    this.mesh.visible = amount > 0;
  }
}
