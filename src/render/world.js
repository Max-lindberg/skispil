import {
  BackSide,
  BoxGeometry,
  CircleGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  FogExp2,
  SpotLight,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PMREMGenerator,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DU, SKRAENT, kantH, kantV, side, sted } from '../core/former.js';
import { clamp, fbm, lerp, makeNoise, smooth } from '../core/math.js';
import { Himmel, LUFT, luft } from './himmel.js';
import { krabbe } from './logo.js';

/**
 * Lysstemninger. az = solens retning (90 = lige frem ned ad bakken, 180 = til venstre), el = højde.
 * skyer/skyBase/skyTyk/skyLys/slør: skydækket. dis/luftG/luftD: hvor meget luften lyser og dækker. glow/straal/flare: filmen (post.js).
 */
export const TIMES = {
  formiddag: {
    navn: 'Morning',
    az: 147,
    el: 30,
    sun: [1.0, 0.9, 0.75],
    si: 4.4,
    top: [0.022, 0.125, 0.48],
    hor: [0.43, 0.65, 0.95],
    fog: [0.42, 0.62, 0.92],
    env: 0.58,
    exp: 0.9,
    glint: 1,
    skyer: 0.37,
    skyBase: 1.5,
    skyTyk: 1.7,
    skyLys: 1.15,
    skyNed: 0.2,
    skySeed: 3.7,
    slør: 0.4,
    dis: 0.3,
    luftG: 0.3,
    luftD: 0.00015,
    straal: 0.35,
    glow: 0.07,
  },
  middag: {
    navn: 'Midday sun',
    az: 150,
    el: 54,
    sun: [1.0, 0.96, 0.88],
    si: 3.9,
    top: [0.018, 0.115, 0.47],
    hor: [0.42, 0.66, 0.96],
    fog: [0.42, 0.64, 0.94],
    env: 0.58,
    exp: 0.86,
    glint: 1.2,
    skyer: 0.31,
    skyBase: 1.8,
    skyTyk: 1.3,
    skyLys: 1.15,
    skyNed: 0.24,
    skySeed: 11.2,
    slør: 0.25,
    dis: 0.2,
    luftG: 0.2,
    luftD: 0.00013,
    straal: 0.25,
    glow: 0.065,
  },
  solnedgang: {
    navn: 'Sunset',
    az: 122,
    el: 8.5,
    sun: [1.0, 0.65, 0.4],
    si: 5.4,
    top: [0.075, 0.17, 0.5],
    hor: [0.76, 0.47, 0.4],
    fog: [0.5, 0.38, 0.5],
    env: 0.72,
    exp: 0.95,
    glint: 0.8,
    skyer: 0.36,
    skyBase: 2.0,
    skyTyk: 1.2,
    skyLys: 1.0,
    skyNed: 0.1,
    skySeed: 6.1,
    slør: 0.6,
    dis: 0.85,
    baelte: [0.26, 0.1, 0.16],
    luftG: 0.6,
    luftD: 0.00018,
    straal: 0.7,
    glow: 0.09,
  },
  overskyet: {
    navn: 'Snowfall',
    az: 190,
    el: 44,
    sun: [0.86, 0.91, 1.0],
    si: 1.0,
    top: [0.56, 0.62, 0.7],
    hor: [0.74, 0.79, 0.85],
    fog: [0.74, 0.79, 0.85],
    env: 1.0,
    exp: 1.0,
    glint: 0.2,
    luftD: 0.0034,
    snow: 1,
    skyer: 0,
    slør: 0.5,
    dis: 0.05,
    luftG: 0.05,
    glow: 0.05,
  },
  nat: {
    navn: 'Northern lights',
    az: 118,
    el: 33,
    sun: [0.55, 0.7, 1.0],
    si: 0.5,
    top: [0.004, 0.009, 0.032],
    hor: [0.02, 0.036, 0.085],
    fog: [0.012, 0.022, 0.055],
    env: 0.55,
    exp: 1.25,
    glint: 1.2,
    night: 1,
    skyer: 0.34,
    skyBase: 1.9,
    skyTyk: 1.0,
    skyLys: 0.1,
    skySeed: 21.4,
    slør: 0,
    dis: 0.1,
    nord: 1,
    luftG: 0.05,
    luftD: 0.0002,
    glow: 0.11,
  },
};

const V = (x, y, z) => new Vector3(x, y, z);

export class World {
  /** skygge = skyggekortets side i punkter. */
  constructor(renderer, terrain, snow, skygge = 4096) {
    this.renderer = renderer;
    this.terrain = terrain;
    this.snow = snow;
    this.scene = new Scene();
    this.scene.fog = new FogExp2(0xffffff, 0.00024);
    this.sun = new DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const sh = this.sun.shadow;
    sh.mapSize.set(skygge, skygge);
    Object.assign(sh.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 190 });
    sh.bias = -0.00025;
    sh.normalBias = 0.03;
    sh.radius = 2.2;
    this.scene.add(this.sun, this.sun.target);
    this.himmel = new Himmel(renderer);
    this.sky = this.himmel.mesh;
    this.scene.add(this.sky);
    // projektører: de to nærmeste master lyser på rytteren, resten males på sneen i snow.js
    this.spots = [0, 1].map(() => {
      const s = new SpotLight(0xfff1d8, 0, 95, 1.05, 0.9, 1.6);
      s.visible = false;
      this.scene.add(s, s.target);
      return s;
    });
    this.course = new Group();
    this.scene.add(this.course);
    this.mSnow = snow.material({ displace: true });
    this.mFar = this.#farMaterial();
    this.mRamp = snow.material({ dye: true });
    this.mRamp.side = DoubleSide;
    this.mLine = snow.material({ dye: true });
    Object.assign(this.mLine, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -40 });
    this.setTime('formiddag');
    this.build();
  }

  setTime(id) {
    const T = (this.T = TIMES[id] ?? TIMES.formiddag);
    this.timeId = id;
    const a = (T.az * Math.PI) / 180,
      e = (T.el * Math.PI) / 180;
    this.dir = V(Math.cos(a) * Math.cos(e), Math.sin(e), -Math.sin(a) * Math.cos(e)).normalize();
    this.sun.color.setRGB(...T.sun);
    this.sun.intensity = T.si;
    this.himmel.setTime(T, this.dir);
    this.scene.fog.color.setRGB(...T.fog);
    this.scene.fog.density = T.luftD;
    LUFT.uLSol.value.copy(this.dir);
    LUFT.uLSolC.value.set(...T.sun);
    LUFT.uLTop.value.set(...T.top);
    LUFT.uLG.value = T.luftG;
    LUFT.uLH.value = this.terrain.base(0, 300);
    this.snow.uniforms.uSun.value.copy(this.dir);
    this.snow.uniforms.uGlint.value = T.glint;
    this.renderer.toneMappingExposure = T.exp;
    // omgivelseslys: himlen foroven, sneens lys forneden
    const s = new Scene(),
      sky = this.sky.clone(),
      gr = new Mesh(
        new SphereGeometry(0.9, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
        new ShaderMaterial({
          side: BackSide,
          depthTest: false,
          depthWrite: false,
          uniforms: {
            c: {
              value: new Color()
                .setRGB(...T.sun)
                .multiplyScalar(T.si * 0.16 * Math.max(0.3, Math.sin(e)))
                .add(new Color().setRGB(...T.hor).multiplyScalar(0.34)),
            },
          },
          vertexShader:
            'void main(){ vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position,1.); gl_Position = p.xyww; }',
          fragmentShader: 'uniform vec3 c; void main(){ gl_FragColor = vec4(c, 1.); }',
        }),
      );
    gr.frustumCulled = false;
    s.add(sky, gr);
    const pm = new PMREMGenerator(this.renderer),
      tm = this.renderer.toneMapping;
    this.renderer.toneMapping = 0;
    const rt = pm.fromScene(s, 0.02, 0.05, 10);
    this.renderer.toneMapping = tm;
    gr.geometry.dispose();
    this.env?.dispose();
    this.env = rt;
    this.scene.environment = rt.texture;
    this.scene.environmentIntensity = T.env;
    pm.dispose();
    if (this.mLamp) this.mLamp.emissiveIntensity = T.night ? 7 : 0;
    if (this.mOeje) this.mOeje.emissiveIntensity = T.night ? 1.6 : 0.28;
    this.#flagLys();
    this.#lampestyrke();
    this.snow.uniforms.uLamp.value = T.night ? 1 : 0;
  }

  /** På en smal piste står lamperne tættere på hinanden og på rytteren. De dæmpes, så sneen midt på er lige så lys som på den brede, de er stemt til. */
  #lampestyrke() {
    const half = this.terrain?.half ?? 44,
      m = (x) => Math.exp(-(((x - 20) * 0.034) ** 2));
    this.snow.uniforms.uLampK.value = Math.min(1, m(44) / m(half));
    for (const q of this.spots) {
      q.visible = !!this.T.night;
      q.intensity = this.T.night ? 900 * Math.min(1, half / 44) ** 1.6 : 0;
    }
  }

  // ------------------------------------------------------------------ bane
  build() {
    const T = this.terrain;
    this.course.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    this.course.clear();
    this.snow.uniforms.uHalf.value = T.half;
    this.snow.uniforms.uMast.value = T.map.len ? T.masts.length / 2 - 1 : 7;
    this.#lampestyrke();
    this.noise = makeNoise((T.map.seed ?? 11) + 5);
    this.chunks = new Map();
    this.queue = [];
    this.#far();
    for (const k of T.kickers) k.type ? this.#laebe(k) : this.#ramp(k, true);
    for (const f of T.former) if (f.type !== 'laebe') this.#bord(f);
    for (const o of T.map.objects) if (o.type === 'tryk') this.#sneTryk(o);
    for (const k of T.knaek) if (k.o?.type === 'knaek') this.#bakkeknaek(k);
    for (const r of T.rails) this.#rail(r);
    this.#trees();
    this.#forest();
    this.#props();
    this.#gridAll();
    this.scene.traverse((o) => [].concat(o.material ?? []).forEach(luft));
  }

  /** Synlig sne, inkl. pudder. Hoppenes ramper og de skulpterede former er egne mesh. */
  #h(x, z) {
    const T = this.terrain;
    return (T.spande ? T.base(x, -z) : T.height(x, z, true)) + T.powder(x, z);
  }

  #gridAll() {
    // hele banen i 32 m felter; tæt på rytteren skiftes til fint net
    const C = (this.CH = 32);
    this.xr = [-Math.ceil(168 / C), Math.ceil(168 / C) - 1];
    this.zr = [-Math.ceil((this.terrain.len + 80) / C), 1];
    for (let i = this.xr[0]; i <= this.xr[1]; i++)
      for (let j = this.zr[0]; j <= this.zr[1]; j++)
        this.#chunk(i, j, Math.abs((i + 0.5) * C) < this.terrain.half + 30 ? 1 : 2);
  }
  #chunk(i, j, lod) {
    const C = this.CH,
      n = lod === 0 ? 128 : lod === 1 ? 32 : 8,
      st = C / n,
      N = n + 1,
      vn = N * N + N * 4,
      p = new Float32Array(vn * 3),
      nr = new Float32Array(vn * 3),
      x0 = i * C,
      z0 = j * C,
      H = new Float32Array((n + 3) * (n + 3));
    for (let b = 0; b < n + 3; b++)
      for (let a = 0; a < n + 3; a++) H[b * (n + 3) + a] = this.#h(x0 + (a - 1) * st, z0 + (b - 1) * st);
    const at = (a, b) => H[(b + 1) * (n + 3) + a + 1];
    let k = 0;
    for (let b = 0; b < N; b++)
      for (let a = 0; a < N; a++, k += 3) {
        p[k] = a * st;
        p[k + 1] = at(a, b);
        p[k + 2] = b * st;
        const gx = (at(a + 1, b) - at(a - 1, b)) / (2 * st),
          gz = (at(a, b + 1) - at(a, b - 1)) / (2 * st),
          l = 1 / Math.hypot(gx, 1, gz);
        nr[k] = -gx * l;
        nr[k + 1] = l;
        nr[k + 2] = -gz * l;
      }
    const idx = [];
    for (let b = 0; b < n; b++)
      for (let a = 0; a < n; a++) {
        const q = b * N + a;
        idx.push(q, q + N, q + 1, q + 1, q + N, q + N + 1);
      }
    // skørt, så der aldrig er sprækker mellem felter med forskellig finhed
    let s = N * N;
    const edge = (f, flip) => {
      for (let a = 0; a < N; a++) {
        const v = f(a),
          o = (s + a) * 3;
        p[o] = p[v * 3];
        p[o + 1] = p[v * 3 + 1] - (lod === 2 ? 3 : 0.7);
        p[o + 2] = p[v * 3 + 2];
        nr.set(nr.subarray(v * 3, v * 3 + 3), o);
        if (a) {
          const w = f(a - 1);
          flip ? idx.push(w, v, s + a - 1, v, s + a, s + a - 1) : idx.push(w, s + a - 1, v, v, s + a - 1, s + a);
        }
      }
      s += N;
    };
    edge((a) => a, true);
    edge((a) => (N - 1) * N + a, false);
    edge((a) => a * N, false);
    edge((a) => a * N + N - 1, true);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(p, 3));
    g.setAttribute('normal', new BufferAttribute(nr, 3));
    g.setIndex(new BufferAttribute(vn > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), 1));
    const m = new Mesh(g, this.mSnow);
    m.position.set(x0, 0, z0);
    m.receiveShadow = true;
    m.castShadow = lod < 2;
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    this.course.add(m);
    const key = `${i},${j}`,
      old = this.chunks.get(key) ?? {};
    old[lod === 0 ? 'fine' : 'base'] = m;
    old.i = i;
    old.j = j;
    old.used = 0;
    this.chunks.set(key, old);
    return m;
  }

  /** Fint net omkring rytteren. Højst ét nyt felt pr. billede, så det aldrig hakker. */
  focus(p, frame) {
    const C = this.CH;
    let best = null,
      bd = 1e9;
    for (const c of this.chunks.values()) {
      const dx = Math.max(0, Math.abs((c.i + 0.5) * C - p.x) - C / 2),
        dz = Math.max(0, Math.abs((c.j + 0.5) * C - (p.z - 6)) - C / 2),
        d = Math.hypot(dx, dz),
        near = d < 20;
      if (near && !c.fine && d < bd) {
        bd = d;
        best = c;
      }
      if (c.fine) {
        c.fine.visible = d < 26;
        if (d < 26) c.used = frame;
        c.base.visible = !c.fine.visible;
      }
    }
    if (best && best.base) {
      this.#chunk(best.i, best.j, 0);
      best.base.visible = false;
    }
    const fine = [...this.chunks.values()].filter((c) => c.fine);
    if (fine.length > 26) {
      const o = fine.sort((a, b) => a.used - b.used)[0];
      if (!o.fine.visible) {
        this.course.remove(o.fine);
        o.fine.geometry.dispose();
        o.fine = null;
      }
    }
    if (this.T.night) {
      const k = Math.round((-p.z + 8 - 20) / 60) * 60 + 20;
      this.spots.forEach((q, i) => {
        const x = (i ? 1 : -1) * (this.terrain.half - 3),
          s = clamp(k, 20, 20 + 60 * this.snow.uniforms.uMast.value);
        q.position.set(x, this.terrain.base(x, s) + 9, -s);
        q.target.position.set(p.x * 0.6, p.y - 0.5, p.z - 3);
        q.target.updateMatrixWorld();
      });
    }
    // solen følger med, i hele skyggepunkter så skyggen ikke flimrer
    const s = this.sun,
      t = _t.copy(p);
    t.z -= 5;
    const tex = 52 / 4096,
      r = _r.set(0, 1, 0).cross(this.dir).normalize(),
      u = _u.copy(this.dir).cross(r).normalize();
    const a = Math.round(t.dot(r) / tex) * tex,
      b = Math.round(t.dot(u) / tex) * tex,
      c = t.dot(this.dir);
    t.copy(r).multiplyScalar(a).addScaledVector(u, b).addScaledVector(this.dir, c);
    s.target.position.copy(t);
    s.position.copy(t).addScaledVector(this.dir, 90);
    s.target.updateMatrixWorld();
  }

  #ramp(k, dye) {
    const T = this.terrain,
      st = k.kind === 'kicker' ? 0.2 : 0.14,
      W = k.halfW + k.lipRel / k.sideR + 1.1,
      nu = Math.max(6, Math.ceil(k.L / st)),
      nv = Math.ceil((2 * W) / st),
      p = [],
      nr = [],
      dy = [],
      idx = [],
      S = {},
      at = (u, v) => [k.x0 + k.n * u + k.c * v, -(k.s0 + k.c * u - k.n * v)];
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const u = Math.min(k.L - 1e-4, (i / nu) * k.L + 1e-4),
          v = (j / nv) * 2 * W - W,
          [x, z] = at(u, v),
          h0 = T.base(x, -z) + T.powder(x, z),
          ri = Math.min(k.nR, (u / k.L) * k.nR),
          r0 = Math.min(k.nR - 1, Math.floor(ri)),
          e0 = Math.max(0, Math.abs(v) - k.halfW),
          rel = k.ramp[r0] + (k.ramp[r0 + 1] - k.ramp[r0]) * (ri - r0) - (k.sideR * e0 * e0) / (e0 + 0.5);
        T.sample(x, z, S);
        // siderne fortsætter ned under pisten, så snittet mod sneen bliver en ren linje
        const on = rel > 0;
        p.push(x, h0 + Math.max(rel, -0.35) + 0.004, z);
        nr.push(S.nx, S.ny, S.nz);
        const e = k.L - u;
        // blå linje på kanten og i siderne, så man kan se hoppet i fart
        let d = 0;
        if (dye)
          d =
            k.kind === 'kicker'
              ? Math.max(
                  smooth(0.42, 0.3, e),
                  smooth(0.13, 0.05, Math.abs(Math.abs(v) - k.halfW + 0.14)) * 0.95,
                  smooth(0.16, 0.06, Math.abs(e - 2.2)) * 0.8,
                )
              : smooth(0.24, 0.12, e) * 0.9;
        dy.push(on && Math.abs(v) <= k.halfW + 0.05 ? d : 0);
      }
    const M = nv + 1;
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const a = i * M + j;
        idx.push(a, a + 1, a + M, a + 1, a + M + 1, a + M);
      }
    // forsiden (den lodrette væg under kanten)
    const b0 = p.length / 3,
      rows = 5;
    for (let r = 0; r <= rows; r++)
      for (let j = 0; j <= nv; j++) {
        const v = (j / nv) * 2 * W - W,
          [x, z] = at(k.L - 1e-4, v),
          e0 = Math.max(0, Math.abs(v) - k.halfW),
          h0 = T.base(x, -z) + T.powder(x, z),
          top = h0 + 0.004 + Math.max(-0.35, k.lipRel - (k.sideR * e0 * e0) / (e0 + 0.5)),
          bot = h0 - 0.4,
          t = r / rows,
          b = 0.16 * t * k.lipRel * 0.3,
          y = lerp(Math.max(top, bot), bot, t);
        p.push(x + k.n * b, y, z - k.c * b);
        nr.push(k.n * 0.96, 0.25, -k.c * 0.96);
        dy.push(0);
      }
    for (let r = 0; r < rows; r++)
      for (let j = 0; j < nv; j++) {
        const a = b0 + r * M + j;
        idx.push(a, a + 1, a + M, a + 1, a + M + 1, a + M);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
    g.setAttribute('normal', new BufferAttribute(Float32Array.from(nr), 3));
    g.setAttribute('dye', new BufferAttribute(Float32Array.from(dy), 1));
    g.setIndex(idx);
    const m = new Mesh(g, this.mRamp);
    m.castShadow = m.receiveShadow = true;
    this.course.add(m);
    if (k.kind === 'kicker') this.#landing(k);
  }

  /** Samler punkter, normaler og farve til et mesh af sne med malede linjer. */
  #sneMesh(p, nr, dy, idx, mat) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
    g.setAttribute('normal', new BufferAttribute(Float32Array.from(nr), 3));
    g.setAttribute('dye', new BufferAttribute(Float32Array.from(dy), 1));
    g.setIndex(idx);
    const m = new Mesh(g, mat);
    m.castShadow = mat === this.mRamp;
    m.receiveShadow = true;
    this.course.add(m);
    return m;
  }

  /**
   * Et afsæt med sine sider. Hver side går fra banens kant til dér, hvor den møder sneen ved siden af: op ad skrænten, hvis banen er skåret ned i bordet, ellers ned ad væggen.
   * Mødestedet findes for hver række, så kanten er en linje i nettet og står skarpt. Bagsiden under kanten er lodret.
   */
  #laebe(k) {
    const T = this.terrain,
      p = [],
      nr = [],
      dy = [],
      idx = [],
      o = {},
      SK = [0, 0.02, 0.05, 0.1, 0.17, 0.27, 0.4, 0.55, 0.72, 0.87, 1], // så langt ud ad siden, 1 = mødestedet
      EFTER = [0.12, 0.6, 1.25, 1.3], // og lidt ind over bordet, så dets egne kanter bliver dækket
      nm = Math.max(2, Math.round((k.b0 - k.a0 - 0.6) / 0.6)),
      midt = [
        k.a0 + 0.06,
        k.a0 + 0.14,
        ...Array.from({ length: nm + 1 }, (_, i) => lerp(k.a0 + 0.3, k.b0 - 0.3, i / nm)),
        k.b0 - 0.14,
        k.b0 - 0.06,
      ],
      nu = Math.ceil(k.L / 0.4),
      U = [...Array.from({ length: nu }, (_, i) => (i / nu) * k.L), k.L - 0.3, k.L - 0.14, k.L - 1e-3].sort(
        (a, b) => a - b,
      ),
      N = SK.length + EFTER.length,
      M = N * 2 + midt.length,
      Y = (u) => {
        const f = Math.min(k.Y.length - 1.001, u / DU),
          i = Math.floor(f);
        return [k.Y[i] + (k.Y[i + 1] - k.Y[i]) * (f - i), (k.Y[i + 1] - k.Y[i]) / DU];
      },
      put = (x, y, s, gx, gs, d) => {
        const l = 1 / Math.hypot(gx, 1, gs);
        p.push(x, y, -s);
        nr.push(-gx * l, l, gs * l);
        dy.push(d);
      };
    // siden ved u: d = -1 venstre, 1 højre. Giver retning (1 = op ad skrænten, -1 = ned ad væggen) og afstanden til mødestedet
    const moede = (u, d) => {
        const [y] = Y(u),
          kant = d < 0 ? k.a0 : k.b0,
          jord = (e) => {
            const [x, s] = sted(k, u, kant + d * e),
              h = T.bund(x, s);
            return T.gr === null || T.gr === k.gr ? h : T.base(x, s) - 0.3;
          },
          [nx, ns] = sted(k, u, kant + d * 0.3),
          nabo = T.nabobane(k, nx, ns);
        // ligger der en anden bane lige op ad denne, går siden kun ned til den. Er naboen højest, er det naboens side, man ser
        if (nabo !== null) {
          let e = 0;
          while (e < 8 && y - side(k, u, e, d > 0)[0] > nabo - 0.1) e += 0.02;
          return [0, e];
        }
        if (jord(0) > y) return [1, SKRAENT]; // op ad skrænten til bordet
        let a = 0;
        for (let e = 0.1; e < 26; e += 0.1) {
          const h = y - side(k, u, e, d > 0)[0];
          if (h <= jord(e)) {
            let b = e;
            for (let q = 0; q < 12; q++) {
              const m = (a + b) / 2;
              if (y - side(k, u, m, d > 0)[0] <= jord(m)) b = m;
              else a = m;
            }
            return [-1, b];
          }
          a = e;
        }
        return [-1, a];
      },
      R = U.map((u) => [moede(u, -1), moede(u, 1)]);
    k.moede = { U, R };
    U.forEach((u, q) => {
      const [y, gu] = Y(u),
        r = k.L - u,
        op = smooth(0.35, 0.6, (u - k.L + k.Lk) / k.Lk),
        kantside = (d) => {
          const [vej, E] = R[q][d < 0 ? 0 : 1],
            kant = d < 0 ? k.a0 : k.b0,
            put1 = [];
          for (const t of SK) {
            const e = t * E,
              [x, s] = sted(k, u, kant + d * e);
            if (vej > 0 && e > 0) {
              // skrænten er den samme flade, som skiene kører på
              T.sample(x, -s, o);
              put1.push([x, o.h + 0.006, s, -o.nx / o.ny, o.nz / o.ny, 0]);
              continue;
            }
            const [f, g] = side(k, u, e, d > 0);
            put1.push([x, y - f + 0.006, s, gu * k.n - g * d * k.c, gu * k.c + g * d * k.n, e < 0.05 ? op * 0.9 : 0]);
          }
          for (const e1 of EFTER) {
            const [x, s] = sted(k, u, kant + d * (E + e1));
            T.sample(x, -s, o);
            const jord = T.bund(x, s),
              egen = T.gr === null || T.gr === k.gr;
            put1.push([
              x,
              vej
                ? (egen ? jord : T.base(x, s) - 0.3) + (e1 > 1.28 ? -0.35 : 0.006)
                : Math.min(y - side(k, u, E, d > 0)[0], T.bund(x, s)) - 0.5,
              s,
              -o.nx / o.ny,
              o.nz / o.ny,
              0,
            ]);
          }
          return put1;
        };
      for (const v of kantside(-1).reverse()) put(...v);
      for (const v of midt) {
        const [x, s] = sted(k, u, v);
        // blå linje på kanten og langs siderne, så man kan se afsættet i fart
        put(
          x,
          y + 0.006,
          s,
          gu * k.n,
          gu * k.c,
          Math.max(
            smooth(0.44, 0.32, r),
            op * 0.9 * smooth(0.2, 0.11, Math.min(v - k.a0, k.b0 - v)),
            0.75 * smooth(0.16, 0.06, Math.abs(r - 2.6)),
          ),
        );
      }
      for (const v of kantside(1)) put(...v);
    });
    for (let i = 0; i < U.length - 1; i++)
      for (let j = 0; j < M - 1; j++) {
        const a = i * M + j;
        idx.push(a, a + 1, a + M, a + 1, a + M + 1, a + M);
      }
    // bagsiden: fra den øverste række lodret ned i bordet
    const sid = (U.length - 1) * M,
      b0 = p.length / 3,
      RK = 6;
    for (let r = 0; r <= RK; r++)
      for (let j = 0; j < M; j++) {
        const q = (sid + j) * 3,
          x = p[q],
          s = -p[q + 2],
          bot = Math.min(p[q + 1], T.bund(x + k.n * 0.8, s + k.c * 0.8) - 0.5),
          t = r / RK,
          b = 0.25 * t;
        p.push(x + k.n * b, lerp(p[q + 1], bot, t), -(s + k.c * b));
        nr.push(k.n * 0.97, 0.24, -k.c * 0.97);
        dy.push(0);
      }
    for (let r = 0; r < RK; r++)
      for (let j = 0; j < M - 1; j++) {
        const a = b0 + r * M + j;
        idx.push(a, a + 1, a + M, a + 1, a + M + 1, a + M);
      }
    this.#sneMesh(p, nr, dy, idx, this.mRamp);
  }

  /** Et bord eller en kuppel. Hvor et afsæt er skåret ned i bordet, dykker nettet ned under det, og uden for formen dykker det ned under bakken. */
  #bord(F) {
    const T = this.terrain,
      p = [],
      nr = [],
      dy = [],
      idx = [],
      o = {},
      rund = F.type === 'kuppel',
      ud = rund ? 0 : F.ud + 1,
      a = rund ? 0 : Math.min(F.a0, F.a1),
      b = rund ? 0 : Math.max(F.b0, F.b1);
    let U, V, at;
    if (rund) {
      U = Array.from({ length: 19 }, (_, i) => ((F.r + 0.5) * i) / 18);
      V = Array.from({ length: 49 }, (_, i) => (i / 48) * 2 * Math.PI);
      at = (r, w) => [F.x0 + Math.cos(w) * r, F.s0 + Math.sin(w) * r];
    } else {
      const E = [
          0, 0.06, 0.14, 0.26, 0.44, 0.7, 1.05, 1.5, 2.1, 2.8, 3.6, 4.5, 5.5, 6.7, 8, 9.6, 11.4, 13.5, 16, 19, 22,
        ].filter((e) => e < ud),
        smal = F.a0 !== F.a1 || F.b0 !== F.b1,
        n = Math.ceil((b - a) / 0.55),
        nu = Math.ceil(F.U / 0.55);
      U = Array.from({ length: nu + 1 }, (_, i) => (i / nu) * F.U);
      // tværs over: fra venstre til højre kant ved netop dette u, så kanten altid ligger på en linje i nettet
      V = [
        ...E.slice(1)
          .map((e) => -1e3 - e)
          .reverse(),
        ...Array.from({ length: n + 1 }, (_, i) => i / n),
        ...E.slice(1).map((e) => 1e3 + e),
      ];
      at = (u, q) => {
        const va = smal ? kantV(F, u) : F.a0,
          vb = smal ? kantH(F, u) : F.b0;
        return sted(F, u, q <= -1e3 ? va + (q + 1e3) : q >= 1e3 ? vb + (q - 1e3) : lerp(va, vb, q));
      };
    }
    const M = V.length;
    for (const u of U)
      for (const v of V) {
        const [x, s] = at(u, v),
          h = T.egen(F, x, s),
          y = T.udskaering(F.gr, x, s, h, 0.25),
          g = T.base(x, s) + T.powder(x, -s),
          D = 0.12,
          gx = (T.egen(F, x + D, s) - T.egen(F, x - D, s)) / (2 * D),
          gs = (T.egen(F, x, s + D) - T.egen(F, x, s - D)) / (2 * D),
          l = 1 / Math.hypot(gx, 1, gs);
        p.push(x, y !== null ? Math.min(h, y) - 0.45 : h - g < 0.012 ? g - 0.25 : h + 0.003, -s);
        nr.push(-gx * l, l, gs * l);
        dy.push(0);
      }
    for (let i = 0; i < U.length - 1; i++)
      for (let j = 0; j < M - 1; j++) {
        const q = i * M + j;
        rund ? idx.push(q, q + M, q + 1, q + 1, q + M, q + M + 1) : idx.push(q, q + 1, q + M, q + 1, q + M + 1, q + M);
      }
    this.#sneMesh(p, nr, dy, idx, this.mRamp);
    if (rund && F.o.oeje) this.#oeje(F);
    if (!rund) this.#knaeklinje(F); // også dér, hvor man kommer fra et hop: linjerne viser i luften, hvor landingen er
  }

  /** Rød linje på knækket og blå mærker ned langs landingen. */
  #knaeklinje(F) {
    const T = this.terrain,
      p = [],
      nr = [],
      dy = [],
      idx = [],
      S = {},
      strip = (u0, u1, v0, v1, nu, nv, col) => {
        const b = p.length / 3;
        for (let i = 0; i <= nu; i++)
          for (let j = 0; j <= nv; j++) {
            const u = lerp(u0, u1, i / nu),
              q = lerp(v0, v1, j / nv),
              va = kantV(F, u),
              vb = kantH(F, u),
              [x, s] = sted(F, u, q < 0 ? va - q : vb - q);
            T.sample(x, -s, S);
            p.push(x, S.h + 0.022, -s);
            nr.push(S.nx, S.ny, S.nz);
            dy.push(col);
          }
        for (let i = 0; i < nu; i++)
          for (let j = 0; j < nv; j++) {
            const a = b + i * (nv + 1) + j;
            idx.push(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1);
          }
      };
    // tværs over hele knækket
    const u = F.kn - (F.o.knaek ?? 3.2) / 2 + 0.3,
      n = Math.ceil((F.b0 - F.a0) / 0.5),
      b = p.length / 3;
    for (const du of [-0.15, 0.15])
      for (let j = 0; j <= n; j++) {
        const [x, s] = sted(F, u + du, lerp(kantV(F, u) + 0.4, kantH(F, u) - 0.4, j / n));
        T.sample(x, -s, S);
        p.push(x, S.h + 0.022, -s);
        nr.push(S.nx, S.ny, S.nz);
        dy.push(1.9);
      }
    for (let j = 0; j < n; j++) idx.push(b + j, b + j + 1, b + n + 1 + j, b + j + 1, b + n + 2 + j, b + n + 1 + j);
    for (let i = 1; i * 6 < F.landLen; i++)
      for (const s of [-1, 1]) strip(F.kn + i * 6 - 0.1, F.kn + i * 6 + 0.1, s * 0.4, s * 2.6, 2, 5, 0.85);
    this.#sneMesh(p, nr, dy, idx, this.mLine);
  }

  /** Et knæk i selve bakken får samme røde linje som bordene. */
  #bakkeknaek(k) {
    const T = this.terrain,
      p = [],
      nr = [],
      dy = [],
      idx = [],
      S = {},
      w = Math.min(k.halfW, T.half - 1),
      n = Math.ceil((w * 2) / 0.8);
    for (const du of [-0.15, 0.15])
      for (let j = 0; j <= n; j++) {
        const v = lerp(-w, w, j / n),
          x = k.lip.x + k.n * du + k.c * v,
          s = -k.lip.z + k.c * du - k.n * v;
        T.sample(x, -s, S);
        p.push(x, S.h + 0.022, -s);
        nr.push(S.nx, S.ny, S.nz);
        dy.push(1.9);
      }
    for (let j = 0; j < n; j++) idx.push(j, j + 1, n + 1 + j, j + 1, n + 2 + j, n + 1 + j);
    this.#sneMesh(p, nr, dy, idx, this.mLine);
  }

  /** Et stort tryk i farve lagt på selve sneen, som man gør ved konkurrencer. Det følger terrænet og kan køres hen over. navn: 'krabbe', 'logo' eller en tekst. w = bredde, l = længde ned ad bakken. */
  #sneTryk(o) {
    const T = this.terrain,
      p = [],
      nr = [],
      uv = [],
      idx = [],
      S = {},
      a = ((o.yaw || 0) * Math.PI) / 180,
      c = Math.cos(a),
      s0 = Math.sin(a),
      nu = Math.ceil(o.l / 0.5),
      nv = Math.ceil(o.w / 0.5);
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const u = (i / nu - 0.5) * o.l,
          v = (j / nv - 0.5) * o.w,
          x = o.x + s0 * u + c * v,
          s = o.s + c * u - s0 * v;
        T.sample(x, -s, S);
        p.push(x, S.h + 0.024, -s);
        nr.push(S.nx, S.ny, S.nz);
        uv.push(j / nv, i / nu);
      }
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const q = i * (nv + 1) + j;
        idx.push(q, q + 1, q + nv + 1, q + 1, q + nv + 2, q + nv + 1);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
    g.setAttribute('normal', new BufferAttribute(Float32Array.from(nr), 3));
    g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2));
    g.setIndex(idx);
    const m = new Mesh(g, this.#snetrykMat(o));
    m.receiveShadow = true;
    this.course.add(m);
  }
  #snetrykMat(o) {
    const W = 1024,
      H = Math.max(64, Math.round((W * o.l) / o.w)),
      farve = o.farve === 1 ? '#ff4d14' : '#10141b';
    return this.#tryk(
      `sne ${o.navn} ${H} ${farve}`,
      W,
      H,
      (g) => {
        if (o.navn === 'krabbe' || o.navn === 'logo') {
          const b = Math.min(W * 0.96, H * (o.navn === 'logo' ? 1.25 : 1.45));
          krabbe(g, W / 2, H / 2, b, farve, o.navn === 'logo' ? 'samlet' : 'krabbe');
        } else {
          g.fillStyle = farve;
          g.font = `900 ${H}px "Archivo Black", "Arial Black", sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          // bogstaverne strækkes, så de fylder hele fladen
          const t = o.navn.toUpperCase(),
            b = g.measureText(t).width;
          g.translate(W / 2, H * 0.54);
          g.scale((W * 0.96) / b, 1.22);
          g.fillText(t, 0, 0);
        }
        // farven er sprøjtet på sne: ujævn og lidt slidt
        g.globalCompositeOperation = 'destination-out';
        const n = this.noise,
          D = g.getImageData(0, 0, W, H);
        for (let i = 3; i < D.data.length; i += 4) {
          if (!D.data[i]) continue;
          const q = (i - 3) / 4,
            x = q % W,
            y = (q / W) | 0;
          D.data[i] *= clamp(0.86 + n(x * 0.02, y * 0.02) * 0.16 + n(x * 0.21, y * 0.21) * 0.14, 0, 1);
        }
        g.putImageData(D, 0, 0);
      },
      {
        transparent: true,
        depthWrite: false,
        roughness: 0.85,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -60,
      },
    );
  }

  /** Krabbens øje: et rundt vindue i en kuppel. Det vender op ad bakken mod rytteren og lyser om natten. */
  #oeje(F) {
    const r = F.o.oeje,
      ind = -Math.sign(F.x0) * 0.2,
      l = Math.hypot(ind, 1),
      t = 0.62, // så langt ude på kuplen sidder det, 0 = toppen
      d = V((ind / l) * t * F.r, F.h * Math.sqrt(1 - t * t), (t * F.r) / l),
      G = new Group(),
      ring = new Mesh(new TorusGeometry(r, r * 0.13, 14, 48), this.mDark),
      ror = new Mesh(
        new CylinderGeometry(r * 1.02, r * 1.1, r * 0.9, 48, 1, true),
        (this.mRamp0 ??= new MeshStandardMaterial({ color: 0x1a2130, roughness: 0.7, side: DoubleSide })),
      ),
      glas = new Mesh(new CircleGeometry(r * 0.99, 48), this.#oejeMat());
    ror.rotation.x = Math.PI / 2;
    ror.position.z = -r * 0.42;
    ring.castShadow = true;
    G.add(ring, ror, glas);
    G.position.set(F.x0 + d.x, F.yb + d.y + 0.15, -F.s0 + d.z);
    G.lookAt(F.x0 + d.x + ind * 10, F.yb + d.y + 0.15 + 2.6, -F.s0 + d.z + 10);
    G.translateZ(r * 0.2);
    this.course.add(G);
  }
  #oejeMat() {
    const m = this.#tryk(
      'oeje',
      512,
      512,
      (g) => {
        const q = g.createRadialGradient(256, 256, 20, 256, 256, 256);
        q.addColorStop(0, '#0b1c4a');
        q.addColorStop(0.42, '#0f4fd6');
        q.addColorStop(0.8, '#37b6ff');
        q.addColorStop(1, '#0a2a6b');
        g.fillStyle = q;
        g.fillRect(0, 0, 512, 512);
        // striber ud fra midten, og en smal pupil som en krabbes
        g.strokeStyle = 'rgba(255,255,255,.16)';
        g.lineWidth = 3;
        for (let i = 0; i < 40; i++) {
          const a = (i / 40) * 6.2832;
          g.beginPath();
          g.moveTo(256 + Math.cos(a) * 110, 256 + Math.sin(a) * 110);
          g.lineTo(256 + Math.cos(a) * (190 + (i % 3) * 18), 256 + Math.sin(a) * (190 + (i % 3) * 18));
          g.stroke();
        }
        g.fillStyle = '#05070c';
        g.beginPath();
        g.ellipse(256, 256, 62, 128, 0, 0, 6.2832);
        g.fill();
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(330, 172, 30, 0, 6.2832);
        g.fill();
      },
      { roughness: 0.18, metalness: 0.1 },
    );
    if (!m.emissiveMap) {
      m.emissiveMap = m.map;
      m.emissive.set(0xffffff);
    }
    this.mOeje = m;
    m.emissiveIntensity = this.T?.night ? 1.6 : 0.28;
    return m;
  }

  /** Malede linjer ved knækket og ned ad landingen. */
  #landing(k) {
    const T = this.terrain,
      p = [],
      nr = [],
      dy = [],
      idx = [],
      S = {};
    const strip = (u0, u1, v0, v1, nu, nv, col) => {
      const b = p.length / 3;
      for (let i = 0; i <= nu; i++)
        for (let j = 0; j <= nv; j++) {
          const u = lerp(u0, u1, i / nu),
            v = lerp(v0, v1, j / nv),
            x = k.x0 + k.n * u + k.c * v,
            z = -(k.s0 + k.c * u - k.n * v);
          T.sample(x, z, S);
          p.push(x, T.height(x, z, true) + 0.02, z);
          nr.push(S.nx, S.ny, S.nz);
          dy.push(col);
        }
      for (let i = 0; i < nu; i++)
        for (let j = 0; j < nv; j++) {
          const a = b + i * (nv + 1) + j;
          idx.push(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1);
        }
    };
    const w = k.halfL - 0.4,
      kn = k.knuckle;
    strip(kn - 0.15, kn + 0.15, -w, w, 2, 40, 1.9);
    for (let i = 1; i * 5 < k.P.landLen * 0.75; i++)
      for (const s of [-1, 1]) strip(kn + i * 5 - 0.1, kn + i * 5 + 0.1, s * w, s * (w - 1.6), 2, 6, 0.85);
    for (const s of [-1, 1])
      strip(kn, kn + k.P.landLen * 0.75, s * w - 0.06, s * w + 0.06, Math.ceil(k.P.landLen * 1.5), 1, 0.8);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
    g.setAttribute('normal', new BufferAttribute(Float32Array.from(nr), 3));
    g.setAttribute('dye', new BufferAttribute(Float32Array.from(dy), 1));
    g.setIndex(idx);
    const m = new Mesh(g, this.mLine);
    m.receiveShadow = true;
    this.course.add(m);
  }

  #rail(r) {
    if (r.rampK) this.#ramp(r.rampK, true);
    const steel = (this.mSteel ??= new MeshStandardMaterial({ color: 0xb9c2cc, metalness: 0.95, roughness: 0.26 })),
      paint = (this.mPaint ??= [0x111418, 0xd7263d, 0xf4a300, 0x1f6feb, 0x18a558].map(
        (c) => new MeshStandardMaterial({ color: c, metalness: 0.25, roughness: 0.42 }),
      )),
      col = paint[this.terrain.rails.indexOf(r) % paint.length],
      up = V(0, 1, 0),
      geoS = [],
      geoP = [],
      T = this.terrain,
      P = r.pts.map((p) => V(p.x, p.y, p.z)),
      sweep = (prof, list, closed = true) => {
        // trækker et tværsnit langs railet
        const N = prof.length,
          p = [],
          idx = [];
        P.forEach((c, i) => {
          const a = P[Math.max(0, i - 1)],
            b = P[Math.min(P.length - 1, i + 1)],
            f = b.clone().sub(a).normalize(),
            x = f.clone().cross(up).normalize(),
            y = x.clone().cross(f);
          for (const [u, v] of prof) p.push(c.x + x.x * u + y.x * v, c.y + x.y * u + y.y * v, c.z + x.z * u + y.z * v);
        });
        for (let i = 0; i < P.length - 1; i++)
          for (let j = 0; j < (closed ? N : N - 1); j++) {
            const a = i * N + j,
              b = i * N + ((j + 1) % N);
            idx.push(a, b, a + N, b, b + N, a + N);
          }
        if (closed)
          for (const [o, fl] of [
            [0, 1],
            [(P.length - 1) * N, 0],
          ])
            for (let j = 1; j < N - 1; j++) fl ? idx.push(o, o + j + 1, o + j) : idx.push(o, o + j, o + j + 1);
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
        g.setIndex(idx);
        const h = g.toNonIndexed();
        h.computeVertexNormals();
        list.push(h);
      },
      /** Et rundt rør fra punkt i0 til i1 med bløde normaler, så det også ser rundt ud tæt på. kv = antal kanter, r0 = radius. */
      roer = (i0, i1, r0, kv, list) => {
        const p = [],
          nr = [],
          idx = [],
          M = kv + 1;
        for (let i = i0; i <= i1; i++) {
          const f = P[Math.min(P.length - 1, i + 1)]
              .clone()
              .sub(P[Math.max(0, i - 1)])
              .normalize(),
            x = f.clone().cross(up).normalize(),
            y = x.clone().cross(f);
          for (let j = 0; j <= kv; j++) {
            const a = (j / kv) * 6.2832,
              n = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)),
              q = P[i].clone().addScaledVector(y, -r.hw).addScaledVector(n, r0);
            p.push(q.x, q.y, q.z);
            nr.push(n.x, n.y, n.z);
          }
        }
        for (let i = 0; i < i1 - i0; i++)
          for (let j = 0; j < kv; j++)
            idx.push(i * M + j, i * M + M + j, i * M + j + 1, i * M + j + 1, i * M + M + j, i * M + M + j + 1);
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
        g.setAttribute('normal', new BufferAttribute(Float32Array.from(nr), 3));
        g.setIndex(idx);
        list.push(g.toNonIndexed());
        // endestykkerne
        for (const [i, d] of [
          [i0, -1],
          [i1, 1],
        ]) {
          if (i !== 0 && i !== P.length - 1) continue;
          const f = P[Math.min(P.length - 1, i + 1)]
              .clone()
              .sub(P[Math.max(0, i - 1)])
              .normalize()
              .multiplyScalar(d),
            o = (i - i0) * M * 3,
            m = P[i].clone().addScaledVector(up, -r.hw),
            q = [];
          for (let j = 0; j < kv; j++) {
            const a = [p[o + j * 3], p[o + j * 3 + 1], p[o + j * 3 + 2]],
              b = [p[o + j * 3 + 3], p[o + j * 3 + 4], p[o + j * 3 + 5]];
            q.push(m.x, m.y, m.z, ...(d > 0 ? [...a, ...b] : [...b, ...a]));
          }
          const c = new BufferGeometry();
          c.setAttribute('position', new BufferAttribute(Float32Array.from(q), 3));
          c.setAttribute(
            'normal',
            new BufferAttribute(
              Float32Array.from({ length: q.length }, (_, k) => [f.x, f.y, f.z][k % 3]),
              3,
            ),
          );
          list.push(c);
        }
      };
    const post = (c, w, d, list) => {
      const y0 = T.height(c.x, c.z, true) - 0.25,
        h = c.y - y0 - (r.tube ? r.hw * 1.2 : 0.14);
      if (h < 0.05) return;
      const g = new BoxGeometry(w, h, d).toNonIndexed();
      g.deleteAttribute('uv');
      g.translate(c.x, y0 + h / 2, c.z);
      list.push(g);
    };
    if (r.tube) {
      const lang = r.o.shape === 'long',
        E = P.length - 1;
      if (lang) {
        // de lange rør i landingerne er malet orange, med sorte ringe hver 5. meter, så man kan se dem og længden på dem fra luften
        const st = r.len / E,
          br = Math.max(1, Math.round(0.35 / st)),
          hver = Math.max(br * 3, Math.round(5 / st));
        for (let i = 0; i < E; i += hver) {
          const a = Math.min(E, i + br),
            b = Math.min(E, i + hver);
          roer(i, a, r.hw * 1.012, 36, geoP);
          if (b > a) roer(a, b, r.hw, 36, geoS);
        }
      } else roer(0, E, r.hw, 18, geoS);
      const n = Math.max(2, Math.round(r.len / 3));
      for (let i = 0; i <= n; i++) {
        const c = P[Math.min(P.length - 1, Math.round((i / n) * (P.length - 1)))];
        post(c, 0.07, 0.07, geoP);
        const y0 = T.height(c.x, c.z, true);
        const g = new BoxGeometry(0.5, 0.05, 0.12).toNonIndexed();
        g.deleteAttribute('uv');
        g.translate(c.x, y0 + 0.02, c.z);
        geoP.push(g);
      }
      // malede bånd
    } else {
      const w = r.hw;
      sweep(
        [
          [-w + 0.03, -0.004],
          [w - 0.03, -0.004],
          [w - 0.03, -0.16],
          [-w + 0.03, -0.16],
        ].reverse(),
        geoP,
      );
      for (const s of [-1, 1])
        sweep(
          [
            [s * w - 0.028, 0],
            [s * w + 0.0, 0],
            [s * w + 0.0, -0.05],
            [s * w - 0.028, -0.05],
          ]
            .map(([a, b]) => [s > 0 ? a : a + 0.028, b])
            .reverse(),
          geoS,
        );
      const n = Math.max(2, Math.round(r.len / 2.2));
      for (let i = 0; i <= n; i++)
        post(P[Math.min(P.length - 1, Math.round((i / n) * (P.length - 1)))], r.hw * 1.5, 0.09, geoP);
    }
    const bue = r.o.shape === 'rainbow' && r.o.v; // parkens store regnbue er helt sort
    const lang = r.o.shape === 'long';
    if (bue || lang) this.mSort ??= new MeshStandardMaterial({ color: 0x090a0c, metalness: 0.35, roughness: 0.34 });
    if (lang) this.mOrange ??= new MeshStandardMaterial({ color: 0xff4412, metalness: 0.2, roughness: 0.36 });
    for (const [l, m] of [
      [geoS, bue ? this.mSort : lang ? this.mOrange : steel],
      [geoP, bue || lang ? this.mSort : col],
    ]) {
      if (!l.length) continue;
      const o = new Mesh(mergeGeometries(l), m);
      o.castShadow = o.receiveShadow = true;
      this.course.add(o);
    }
  }

  // ------------------------------------------------------------------ skov
  #trees() {
    const T = this.terrain,
      kinds = [0, 1, 2].map((i) => treeGeometry(i, 9, 9)),
      far = [0, 1, 2].map((i) => treeGeometry(i, 6, 5)),
      mat = (this.mTree ??= treeMaterial()),
      B = new Map();
    for (const t of T.trees) {
      const key = `${t.near ? 'n' : 'f'}${t.kind}|${Math.floor(t.s / 130)}|${t.x < 0 ? 0 : 1}`;
      if (!B.has(key)) B.set(key, []);
      B.get(key).push([t.x, t.s, t.h, t.rot]);
    }
    const M = new Matrix4(),
      q = new Quaternion(),
      e = V(0, 0, 0),
      sc = V(1, 1, 1);
    for (const [key, L] of B) {
      const near = key[0] === 'n',
        k = +key[1],
        im = new InstancedMesh((near ? kinds : far)[k], mat, L.length);
      L.forEach(([x, s, h, a], i) => {
        e.set(x, T.base(x, s) + T.powder(x, -s) * 0.5 - 0.15, -s);
        q.setFromAxisAngle(_u.set(0, 1, 0), a);
        sc.set(h * 0.95, h, h * 0.95);
        im.setMatrixAt(i, M.compose(e, q, sc));
      });
      im.castShadow = near;
      im.receiveShadow = false;
      im.computeBoundingSphere();
      this.course.add(im);
    }
  }

  /** Skoven fortsætter op ad fjeldsiderne: 3.500 enkle graner. */
  #forest() {
    const T = this.terrain,
      rng = mulberry(4242),
      g = treeGeometry(1, 3, 3),
      n = this.noise,
      L = [];
    for (let i = 0; i < 26000 && L.length < 3500; i++) {
      const a = rng() * 6.283,
        R = 175 + rng() ** 1.4 * 760,
        x = Math.sin(a) * R,
        z = -(T.len - 20) / 2 + (Math.cos(a) * R * 1.45 * T.len) / 540;
      if (Math.abs(x) < 172 && z > -(T.len + 75) && z < 45) continue;
      const y = this.farY(x, z),
        sl = Math.abs(this.farY(x + 6, z) - y) + Math.abs(this.farY(x, z + 6) - y);
      if (sl > 6.5 || y > 175) continue;
      if (n(x * 0.008, z * 0.008) * 0.7 + n(x * 0.03, z * 0.03) * 0.4 + 0.42 < rng() * 0.8) continue;
      L.push([x, y - 0.8, z, 8 + rng() * 8, rng() * 6]);
    }
    const im = new InstancedMesh(g, this.mTree, L.length),
      M = new Matrix4(),
      q = new Quaternion();
    L.forEach(([x, y, z, h, a], i) =>
      im.setMatrixAt(i, M.compose(V(x, y, z), q.setFromAxisAngle(_u.set(0, 1, 0), a), V(h * 1.05, h, h * 1.05))),
    );
    im.frustumCulled = false;
    this.course.add(im);
  }

  // ------------------------------------------------------------------ hegn, flag, skilte, lamper
  #props() {
    const T = this.terrain,
      G = new Group(),
      dark = (this.mDark ??= new MeshStandardMaterial({ color: 0x15181c, roughness: 0.6 })),
      or = (this.mOr ??= new MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.55 })),
      wood = (this.mWood ??= new MeshStandardMaterial({ color: 0x5a4030, roughness: 0.9 }));
    // pistepæle
    const pole = new CylinderGeometry(0.02, 0.02, 1.7, 6).translate(0, 0.85, 0),
      top = new CylinderGeometry(0.028, 0.028, 0.35, 6).translate(0, 1.55, 0),
      P = [];
    for (let s = 6; s < T.len - 40; s += 14) for (const d of [-1, 1]) P.push([d * (T.half + 0.6), s]);
    const a = new InstancedMesh(pole, dark, P.length),
      b = new InstancedMesh(top, or, P.length),
      M = new Matrix4();
    P.forEach(([x, s], i) => {
      M.makeTranslation(x, T.base(x, s), -s);
      a.setMatrixAt(i, M);
      b.setMatrixAt(i, M);
    });
    a.castShadow = b.castShadow = true;
    G.add(a, b);
    // banner ved hvert hop
    const names = { S: 'SMALL', M: 'MEDIUM', L: 'LARGE', XXL: 'XXL' };
    this.flags = [];
    for (const k of T.kickers) {
      if (k.type) continue;
      const size = k.o.size || 'M';
      for (const sd of [-1, 1]) {
        const u = k.L * 0.55,
          v = sd * (k.halfW + 2.3 + k.lipRel * 0.35),
          x = k.x0 + k.n * u + k.c * v,
          z = -(k.s0 + k.c * u - k.n * v),
          y = T.height(x, z, true),
          h = size === 'XXL' ? 5 : size === 'L' ? 4 : 3.2,
          g = new Group();
        const p = new Mesh(new CylinderGeometry(0.03, 0.04, h, 8), dark);
        p.position.y = h / 2;
        const f = new Mesh(new PlaneGeometry(0.85, h * 0.78, 6, 14), this.#flagMat(names[size], sd, (h * 0.78) / 0.85));
        f.position.set(0.45, h * 0.58, 0);
        f.castShadow = p.castShadow = true;
        this.flags.push(f);
        g.add(p, f);
        g.position.set(x, y - 0.1, z);
        g.rotation.y = 0.25 * sd;
        G.add(g);
      }
    }
    // start: rampe af træ og portal
    const sp = T.map.spawns[0],
      tops = T.map.spawns.filter((q) => q.s < sp.s + 12 && Math.abs(q.x - sp.x) < 16).map((q) => q.x),
      gx = (Math.min(...tops) + Math.max(...tops)) / 2,
      gw = (Math.max(...tops) - Math.min(...tops)) / 2 + 4.6,
      y = T.base(gx, sp.s - 3),
      gate = new Group();
    for (const d of [-1, 1]) {
      const l = new Mesh(new BoxGeometry(0.24, 5.4, 0.24), wood);
      l.position.set(d * gw, 2.7, 0);
      l.castShadow = true;
      gate.add(l);
    }
    const skilt = this.#signMat(T.map.name ?? 'Ski park', (gw * 2 + 0.6) / 1.5),
      sign = new Mesh(new BoxGeometry(gw * 2 + 0.6, 1.5, 0.16), [wood, wood, wood, wood, skilt, skilt]);
    sign.position.y = 5.2;
    sign.castShadow = true;
    gate.add(sign);
    // krabben sidder oven på portalen med benene ned over skiltet. Den er skåret ud i to plader, så den vender rigtigt fra begge sider
    for (const d of [-1, 1]) {
      const k = new Mesh(new PlaneGeometry(4.2, 4.2), this.#krabbeMat());
      k.position.set(0, 7.42, d * 0.1);
      if (d < 0) k.rotation.y = Math.PI;
      k.castShadow = true;
      gate.add(k);
    }
    gate.position.set(gx, y, -(sp.s - 3.5));
    G.add(gate);
    // skilift langs højre side
    const lx = T.half + 21,
      tw = [];
    for (let s = -20; s < T.len; s += 62) tw.push([lx, T.base(lx, s) + 0.4, -s]);
    const lift = [];
    for (const [x, y2, z] of tw) {
      const c = new CylinderGeometry(0.17, 0.26, 10.5, 10).translate(x, y2 + 5, z),
        t = new BoxGeometry(5.2, 0.26, 0.3).translate(x, y2 + 10.2, z);
      lift.push(c, t);
    }
    for (let i = 0; i < tw.length - 1; i++)
      for (const o of [-2.4, 2.4]) {
        const A = V(tw[i][0] + o, tw[i][1] + 10.4, tw[i][2]),
          C = V(tw[i + 1][0] + o, tw[i + 1][1] + 10.4, tw[i + 1][2]),
          l = A.distanceTo(C),
          g = new CylinderGeometry(0.022, 0.022, l, 5);
        g.applyQuaternion(new Quaternion().setFromUnitVectors(V(0, 1, 0), C.clone().sub(A).normalize()));
        g.translate((A.x + C.x) / 2, (A.y + C.y) / 2, (A.z + C.z) / 2);
        lift.push(g);
      }
    const lm = new Mesh(mergeGeometries(lift), dark);
    lm.castShadow = true;
    G.add(lm);
    // stole
    const seat = mergeGeometries([
      new BoxGeometry(1.9, 0.09, 0.5).translate(0, -2.5, 0),
      new BoxGeometry(1.9, 0.55, 0.07).translate(0, -2.2, 0.26),
      new BoxGeometry(0.06, 2.3, 0.06).translate(0, -1.15, 0.3),
      new BoxGeometry(1.9, 0.05, 0.05).translate(0, -2.05, -0.3),
    ]);
    this.chairs = new InstancedMesh(seat, or, 60);
    this.chairs.frustumCulled = false;
    this.liftLine = tw;
    G.add(this.chairs);
    // projektører til natkørsel
    this.lamps = new Group();
    const lampM = (this.mLamp = new MeshStandardMaterial({
      color: 0x2a2f36,
      emissive: 0xfff1d8,
      emissiveIntensity: this.T?.night ? 7 : 0,
    }));
    for (const { x, s, d } of T.masts) {
      const y3 = T.base(x, s),
        m1 = new Mesh(new CylinderGeometry(0.07, 0.11, 9, 8), dark);
      m1.position.set(x, y3 + 4.5, -s);
      m1.castShadow = true;
      const m2 = new Mesh(new BoxGeometry(1.2, 0.4, 0.2), lampM);
      m2.position.set(x, y3 + 9, -s);
      m2.rotation.y = d * 0.7;
      this.lamps.add(m1, m2);
    }

    G.add(this.lamps);
    this.course.add(G);
    this.props = G;
  }

  /** Et billede tegnet på et canvas, gemt efter navn, så en ny bane genbruger det i stedet for at lægge et til på grafikkortet. */
  #tryk(id, w, h, tegn, o) {
    this.trykt ??= new Map();
    if (!this.trykt.has(id)) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      tegn(c.getContext('2d'));
      const t = new CanvasTexture(c);
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = 8;
      this.trykt.set(id, new MeshStandardMaterial({ map: t, ...o }));
    }
    return this.trykt.get(id);
  }
  /** Tyndt flagstof lyser igennem. Solen står næsten altid foran rytteren, så uden det her ser man flagenes skyggeside og en mørk krabbe. Styrken følger solen, så intet lyser om natten. */
  #flagLys() {
    for (const [id, m] of this.trykt ?? []) {
      if (!id.startsWith('flag')) continue;
      m.emissiveMap = m.map;
      m.emissive.setRGB(...this.T.sun);
      m.emissiveIntensity = this.T.si * 0.1;
    }
  }
  /** Flaget ved et hop: krabben øverst, størrelsen ned ad dugen og skjoldets vinkler forneden. lh = dugens højde i forhold til bredden, så intet trækkes skævt. */
  #flagMat(txt, sd, lh) {
    const W = 256,
      H = Math.round(W * lh),
      orange = sd > 0,
      bund = orange ? '#ff5a1f' : '#12161c',
      saer = orange ? '#12161c' : '#ff5a1f';
    const m = this.#tryk(
      `flag ${txt} ${sd} ${H}`,
      W,
      H,
      (g) => {
        g.fillStyle = bund;
        g.fillRect(0, 0, W, H);
        krabbe(
          g,
          W / 2 + 2,
          128,
          226,
          orange ? { krop: '#f4f1ea', bag: '#12161c', oeje: '#ff5a1f' } : { krop: '#ff5a1f', oeje: '#f4f1ea' },
        );
        vinkler(g, W, H - 104, saer);
        g.translate(W / 2, (H + 128) / 2);
        g.rotate(-Math.PI / 2);
        g.fillStyle = '#f4f1ea';
        g.font = '900 176px "Archivo Black", "Arial Black", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(txt, 0, 12, H - 400);
      },
      { side: DoubleSide, roughness: 0.7 },
    );
    if (this.T) this.#flagLys();
    return m;
  }
  /** Skiltet på portalen. Spillets egen bane står med logoets bogstaver, og ens egne baner med almindelig skrift. */
  #signMat(txt, lb) {
    const W = 2048,
      H = Math.round(W / lb);
    return this.#tryk(
      `skilt ${txt} ${H}`,
      W,
      H,
      (g) => {
        g.fillStyle = '#12161c';
        g.fillRect(0, 0, W, H);
        g.fillStyle = '#ff5a1f';
        g.fillRect(0, H * 0.9, W, H * 0.1);
        if (/^crab park$/i.test(txt)) {
          const b = Math.min(W * 0.62, H * 3.05);
          krabbe(g, W / 2, H * 0.47, b, '#f4f1ea', 'ord');
          // tre klinger til hver side, tykkest inde ved ordet, som snittene i krabbens skjold
          g.fillStyle = '#ff5a1f';
          for (const s of [-1, 1])
            for (let i = 0; i < 3; i++) {
              const x0 = W / 2 + s * (b / 2 + H * (0.2 + i * 0.1)),
                x1 = W / 2 + s * W * (0.485 - i * 0.05),
                y = H * (0.2 + i * 0.21);
              g.beginPath();
              g.moveTo(x0, y);
              g.quadraticCurveTo((x0 + x1) / 2, y - H * 0.01, x1, y - H * 0.035);
              g.quadraticCurveTo((x0 + x1) / 2, y + H * 0.09, x0 + s * H * 0.05, y + H * 0.13);
              g.fill();
            }
        } else {
          g.fillStyle = '#f4f1ea';
          g.font = `900 ${H * 0.6}px "Archivo Black", "Arial Black", sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(txt.toUpperCase(), W / 2, H * 0.49, W * 0.92);
        }
      },
      { roughness: 0.6 },
    );
  }
  #krabbeMat() {
    return this.#tryk(
      'krabbe',
      1024,
      1024,
      (g) => krabbe(g, 512, 512, 980, { krop: '#ff5a1f', bag: '#12161c', oeje: '#f4f1ea' }),
      { alphaTest: 0.5, roughness: 0.6 },
    );
  }

  // ------------------------------------------------------------------ bjerge
  #farMaterial() {
    const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vNW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = transformed; vNW = normal;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vW; varying vec3 vNW;
          float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
          float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
          float fb(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = mat2(1.62, 1.18, -1.18, 1.62) * p + 11.3; a *= .5; } return s / 0.9375; }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float far = length(cameraPosition - vW);
          float a = fb(vW.xz * 0.0031), b = fb(vec2(dot(vW.xz, vec2(0.7, 0.71)) * 0.006 + a, vW.y * 0.021 + a * 2.0)), c = fb(vW.xz * 0.034 + a * 3.0);
          float up = normalize(vNW).y;
          float st = up + (a - 0.5) * 0.36 + (b - 0.5) * 0.34 + (c - 0.5) * 0.12;
          float snowK = smoothstep(0.66, 0.75, st);
          vec3 rock = mix(vec3(0.075, 0.08, 0.098), vec3(0.21, 0.20, 0.20), b);
          diffuseColor.rgb = mix(rock, vec3(0.93, 0.945, 0.97), snowK);
          float wood = smoothstep(140.0, 10.0, vW.y + (a - 0.5) * 260.0) * smoothstep(0.62, 0.8, up) * smoothstep(0.40, 0.56, a + (c - 0.5) * 0.55);
          float tr = far < 1500.0 ? smoothstep(0.35, 0.65, vn(vW.xz * 0.24)) : 0.5;
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.045, 0.08, 0.085), vec3(0.42, 0.48, 0.54), tr * 0.55), wood * 0.86);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          { float e = 9.0, q = fb(vW.xz * 0.011); vec2 gg = vec2(fb((vW.xz + vec2(e, 0.)) * 0.011) - q, fb((vW.xz + vec2(0., e)) * 0.011) - q); normal = normalize(normal - (viewMatrix * vec4(gg.x, 0., gg.y, 0.)).xyz * (4.5 - 2.5 * snowK)); }`,
        );
    };
    return m;
  }
  #far() {
    const T = this.terrain,
      n = makeNoise(77),
      rings = 120,
      sec = 300,
      len = T.len, // landskabet følger banens længde. Tallene herunder er fundet til 540 m
      cz = -(len - 20) / 2,
      ned = T.spande ? 16 : 0, // en park med terrasser svinger mere omkring bakken, så dér ligger det grove net længere nede
      p = new Float32Array(rings * sec * 3),
      ridged = (x, z) => {
        let a = 1,
          s = 0,
          f = 1,
          w = 1;
        for (let i = 0; i < 5; i++) {
          let v = 1 - Math.abs(n(x * f + i * 13.7, z * f - i * 7.1));
          v *= v * w;
          w = clamp(v * 1.7, 0, 1);
          s += v * a;
          a *= 0.5;
          f *= 2.07;
        }
        return s / 1.6;
      };
    const yEnd = T.base(0, len);
    const farY = (this.farY = (x, z) => {
      const s = -z,
        R = Math.hypot(x, z - cz),
        ex = Math.max(0, Math.abs(x) - 165),
        es = Math.max(0, s - len - 70, -s - 40),
        d = Math.hypot(ex, es),
        inner = T.base(clamp(x, -400, 400), clamp(s, -110, 900)) + T.powder(clamp(x, -400, 400), z),
        open = clamp((s - len + 240) / Math.max(1, R), 0, 1), // udsigten ned i dalen holdes fri
        amp =
          smooth(60, 2600, d) *
          lerp(1250, 620, smooth(0.35, 0.95, open)) *
          lerp(1, smooth(1800, 5200, R), smooth(0.4, 0.9, open)),
        base = lerp(
          inner,
          lerp(260, yEnd - 260, smooth(0.0, 0.75, open)) * smooth(0, 1400, d) + inner * (1 - smooth(0, 1400, d)),
          smooth(0, 500, d),
        );
      if (d < 1) return inner - 5 - ned;
      return (
        base +
        amp * (ridged(x / 2100, z / 2100) * 1.05 - 0.28) +
        smooth(40, 400, d) * n(x / 160, z / 160) * 16 -
        5 * (1 - smooth(0, 40, d)) -
        ned * (1 - smooth(0, 90, d))
      );
    });
    for (let r = 0; r < rings; r++)
      for (let a = 0; a < sec; a++) {
        const R = 90 * (9000 / 90) ** (r / (rings - 1)),
          an = (a / sec) * Math.PI * 2,
          i = (r * sec + a) * 3;
        p[i] = Math.sin(an) * R;
        p[i + 2] = cz + Math.cos(an) * R;
        p[i + 1] = farY(p[i], p[i + 2]);
      }
    const idx = [];
    for (let r = 0; r < rings - 1; r++)
      for (let a = 0; a < sec; a++) {
        const b = (a + 1) % sec,
          q = r * sec;
        idx.push(q + a, q + sec + a, q + b, q + b, q + sec + a, q + sec + b);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(p, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new Mesh(g, this.mFar);
    m.frustumCulled = false;
    this.course.add(m);
  }

  /** De otte projektører nærmest kameraet, til lyskeglerne i den kolde luft: [x, y, z, styrke]. */
  lamper(p) {
    const T = this.terrain;
    this.lp ??= T.masts.map(({ x, s }) => [x, T.base(x, s) + 8.8, -s, 1]);
    if (this.lpT !== T) {
      this.lpT = T;
      this.lp = T.masts.map(({ x, s }) => [x, T.base(x, s) + 8.8, -s, 1]);
    }
    const d = (q) => (q[0] - p.x) ** 2 + (q[2] - p.z + 14) ** 2;
    return [...this.lp].sort((a, b) => d(a) - d(b)).slice(0, 8);
  }

  /** Flag, liftstole og sky. */
  update(t, wind = 2) {
    this.himmel.update(t);
    if (this.flags)
      for (let k = 0; k < this.flags.length; k++) {
        const a = this.flags[k].geometry.attributes.position,
          w = 0.03 + wind * 0.012;
        for (let i = 0; i < a.count; i++) {
          const x = a.getX(i) + 0.425;
          a.setZ(i, Math.sin(x * 5 - t * (3 + wind) + k + a.getY(i) * 1.4) * w * x * 1.6);
        }
        a.needsUpdate = true;
        this.flags[k].geometry.computeVertexNormals();
      }
    const L = this.liftLine,
      n = 60,
      seg = L.length - 1,
      M = _m;
    for (let i = 0; i < n; i++) {
      const up = i % 2,
        f = ((i / n) * seg * 2 + t * 0.055) % seg,
        q = up ? seg - f : f,
        j = Math.min(seg - 1, Math.floor(q)),
        k = q - j,
        A = L[j],
        B = L[j + 1];
      M.makeTranslation(lerp(A[0], B[0], k) + (up ? 2.4 : -2.4), lerp(A[1], B[1], k) + 10.35, lerp(A[2], B[2], k));
      this.chairs.setMatrixAt(i, M);
    }
    this.chairs.instanceMatrix.needsUpdate = true;
  }
}
/** Tre vinkler som i krabbens skjold, tykkest i midten og smallere nedefter. */
function vinkler(g, w, y, farve) {
  g.fillStyle = farve;
  for (const [k, t] of [30, 23, 16].entries()) {
    const o = y + k * 40;
    g.beginPath();
    g.moveTo(0, o - 30);
    g.lineTo(w / 2, o + 8);
    g.lineTo(w, o - 30);
    g.lineTo(w, o - 24);
    g.lineTo(w / 2, o + 8 + t);
    g.lineTo(0, o - 24);
    g.fill();
  }
}
const _t = V(0, 0, 0),
  _r = V(0, 0, 0),
  _u = V(0, 0, 0),
  _m = new Matrix4();

function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gran: lag af skærme med ujævn kant. Højde 1. */
function treeGeometry(kind, layers, seg) {
  const rng = mulberry(kind * 97 + layers),
    parts = [new CylinderGeometry(0.008, 0.022, 0.3, 5).translate(0, 0.12, 0)];
  const trunk = parts[0];
  trunk.setAttribute('snow', new BufferAttribute(new Float32Array(trunk.attributes.position.count).fill(-1), 1));
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1),
      r = lerp(0.2, 0.028, t ** 0.85) * (0.9 + rng() * 0.2),
      h = lerp(0.2, 0.13, t),
      y = lerp(0.14, 0.93, t),
      c = new ConeGeometry(r, h, seg * 2, 2, true),
      p = c.attributes.position,
      sn = new Float32Array(p.count),
      a0 = rng() * 6;
    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j),
        z = p.getZ(j),
        yy = p.getY(j),
        a = Math.atan2(z, x),
        q = (h / 2 - yy) / h, // 0 top, 1 kant
        spike = Math.round((a / 6.2832) * seg * 2) % 2 ? 1 : 0.66,
        k = 1 + (spike * (0.92 + 0.16 * Math.sin(a * 3 + a0)) - 1) * q;
      p.setXYZ(j, x * k, yy + y - q * q * 0.045 * (spike > 0.8 ? 1.4 : 0.2), z * k);
      sn[j] = q < 0.1 ? 0.25 : q < 0.7 ? 0.8 : spike > 0.8 ? 1 : 0.35;
    }
    c.setAttribute('snow', new BufferAttribute(sn, 1));
    parts.push(c);
  }
  const g = mergeGeometries(parts.map((q) => (q.index ? q.toNonIndexed() : q)));
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}
function treeMaterial() {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, side: DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float snow; varying float vS; varying vec3 vL; varying float vN;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = snow; vL = position; vN = normal.y;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vS; varying vec3 vL; varying float vN;\nfloat hh(vec3 p){ return fract(sin(dot(floor(p), vec3(12.9898,78.233,37.719))) * 43758.5453); }',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float r = hh(vL * vec3(46.0, 60.0, 46.0));
        vec3 gr = mix(vec3(0.020, 0.052, 0.038), vec3(0.055, 0.105, 0.070), r);
        float sk = smoothstep(0.42, 0.72, vS * 0.85 + (r - 0.5) * 0.5) * (gl_FrontFacing ? 1.0 : 0.0);
        diffuseColor.rgb = vS < -0.5 ? vec3(0.09, 0.06, 0.045) : mix(gr, vec3(0.86, 0.90, 0.95), sk * 0.92);`,
      );
  };
  return m;
}
