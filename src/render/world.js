import {
  BackSide,
  BoxGeometry,
  CircleGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DataTexture,
  DataUtils,
  DirectionalLight,
  DoubleSide,
  FogExp2,
  SpotLight,
  Group,
  HalfFloatType,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PMREMGenerator,
  PlaneGeometry,
  Quaternion,
  RGBAFormat,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DU, SKRAENT, kantH, kantV, murKant, side, sted } from '../core/former.js';
import { clamp, fbm, lerp, makeNoise, smooth } from '../core/math.js';
import { By } from './by.js';
import { Fjeld } from './fjeld.js';
import { Himmel, LUFT, luft, solfarve } from './himmel.js';
import { liftmast, liftstol, lysmast, slidt } from './lift.js';
import { krabbe } from './logo.js';
import { bygPark, samlSne } from './park.js';
import { Skov } from './skov.js';
import { LAG, SKYGGE, Skygger } from './skygge.js';

/**
 * Lysstemninger. az = solens retning (90 = lige frem ned ad bakken, 180 = til venstre), el = højde.
 * E = solens styrke uden for atmosfæren. Så regnes solens og himlens farver ud (himmel.js), og mie er, hvor diset luften er. Uden E er farverne valgt i hånden (nat og snevejr).
 * hvid = hvidbalance (0-1), lys = hvor lyst kameraet stiller sig ind (i blændetrin). skyer/skyBase/skyTyk/slør: skydækket. dis = hvor hurtigt fjeldene forsvinder i det fjerne, [blåt, hvidt]. glow/straal/flare/exp: filmen (post.js).
 */
export const TIMES = {
  formiddag: {
    navn: 'Morning',
    az: 142,
    el: 23,
    E: 11,
    mie: 0.7,
    env: 0.55,
    exp: 1.05,
    hvid: 0.85,
    glint: 1,
    skyer: 0.3,
    skyBase: 1.6,
    skyTyk: 2.2,
    skySeed: 3.7,
    slør: 0.6,
    luftD: [0.00009, 0.00004],
    straal: 0.3,
    glow: 0.05,
  },
  middag: {
    navn: 'Midday sun',
    az: 150,
    el: 50,
    E: 10,
    mie: 0.5,
    env: 0.55,
    exp: 0.8,
    hvid: 0.85,
    glint: 1.2,
    skyer: 0.05,
    skyBase: 2.0,
    skyTyk: 1.3,
    skySeed: 11.2,
    slør: 0.3,
    luftD: [0.00008, 0.00003],
    straal: 0.2,
    glow: 0.045,
  },
  solnedgang: {
    navn: 'Sunset',
    az: 110,
    el: 3.6,
    E: 22,
    mie: 1.8,
    env: 0.8,
    exp: 0.5,
    lys: -0.42,
    hvid: 0.3,
    glint: 0.8,
    skyer: 0.34,
    skyBase: 2.2,
    skyTyk: 1.2,
    skySeed: 17.9,
    slør: 0.35,
    luftD: [0.0001, 0.00007],
    straal: 0.6,
    glow: 0.08,
  },
  overskyet: {
    navn: 'Snowfall',
    az: 190,
    el: 44,
    sun: [0.86, 0.91, 1.0],
    si: 1.4,
    top: [0.42, 0.5, 0.62],
    hor: [0.62, 0.69, 0.78],
    env: 1.0,
    exp: 1.1,
    lys: -0.55,
    glint: 0.2,
    luftD: [0, 0.0027],
    snow: 1,
    skyer: 0,
    slør: 0,
    dis: 0.05,
    glow: 0.05,
  },
  nat: {
    navn: 'Northern lights',
    az: 118,
    el: 33,
    sun: [0.55, 0.7, 1.0],
    si: 1.0,
    top: [0.004, 0.009, 0.032],
    hor: [0.02, 0.036, 0.085],
    env: 1.05,
    exp: 0.85,
    lys: -2.1,
    glint: 1.2,
    night: 1,
    skyer: 0.1,
    skyBase: 1.9,
    skyTyk: 1.0,
    skyLys: 0.05,
    skyNed: 0.1,
    skySeed: 21.4,
    slør: 0,
    dis: 0.1,
    nord: 1,
    luftD: [0.0001, 0.0001],
    glow: 0.11,
  },
};
for (const T of Object.values(TIMES))
  if (T.E) {
    const c = solfarve(T.el, T.mie),
      m = Math.max(...c);
    T.sun = c.map((x) => x / m);
    T.si = T.E * m;
  }

const V = (x, y, z) => new Vector3(x, y, z);

/** Fra 0 til L i lige store skridt på højst st, mindst n af dem. */
const jaevnt = (L, st, n = 1) => {
  const m = Math.max(n, Math.ceil(L / st));
  return Array.from({ length: m + 1 }, (_, i) => (i / m) * L);
};

/** Hvor slutter afsættene ved siden af på samme klods? [u på det her afsæt, side: 0 = venstre, 1 = højre] */
const nabokanter = (k, L) =>
  !k.mur
    ? []
    : L.filter((q) => q !== k && q.gr === k.gr)
        .map((q) => [
          (q.o.x - k.x0) * k.n + (q.o.s - k.s0) * k.c,
          (q.o.x - k.x0) * k.c - (q.o.s - k.s0) * k.n < 0 ? 0 : 1,
        ])
        .filter(([u]) => u > 0.1 && u < k.L - 0.1);
/** Rækkerne ned ad et afsæt: en for hver 40 cm, et par ekstra ved kanten og en på hver side af det sted, hvor afsættet ved siden af slutter. */
const raekkerPaa = (k, L) => {
  const n = Math.ceil(k.L / 0.4),
    U = [...Array.from({ length: n }, (_, i) => (i / n) * k.L), k.L - 0.3, k.L - 0.14, k.L - 1e-3];
  for (const [u] of nabokanter(k, L)) U.push(u - 1e-3, u + 1e-3);
  return U.sort((a, b) => a - b);
};

/**
 * Tegnerækkefølgen: det, der står foran, tegnes først, så det bagved ikke bliver regnet ud forgæves. Billedet er det samme, for det er alt sammen tætte flader.
 * three går ellers efter materialernes nummer, og så bliver skov, fjelde og himmel regnet ud bag hop og rytter. Det kostede op til 1 ms pr. billede i 2560 x 1440.
 * Et materiale får sin plads i userData.plads. Rytteren kendes på sit skyggelag, og hop og ting er alt det, der ikke har en plads.
 */
const MASTELYS = [1.0, 0.955, 0.88];
const PLADS = { rytter: -2, ting: -1, sne: 0, skov: 1, fjeld: 2, himmel: 3 },
  plads = (e) => e.material.userData.plads ?? (e.object.layers.mask & (1 << LAG.rytter) ? PLADS.rytter : PLADS.ting),
  forfra = (a, b) =>
    a.groupOrder - b.groupOrder ||
    a.renderOrder - b.renderOrder ||
    plads(a) - plads(b) ||
    a.material.id - b.material.id ||
    a.materialVariant - b.materialVariant ||
    a.z - b.z ||
    a.id - b.id;

export class World {
  /** skygge = skyggekortets side i punkter. */
  constructor(renderer, terrain, snow, skygge = 4096) {
    this.renderer = renderer;
    renderer.setOpaqueSort(forfra);
    this.terrain = terrain;
    this.snow = snow;
    this.scene = new Scene();
    this.scene.fog = new FogExp2(0xffffff, 0.00024);
    this.sun = new DirectionalLight(0xffffff, 3);
    // Lamperne skal være med i alle lag. Manglede solen, når skyggekortet tegnes, troede three, at lyset var ændret, og slog alle materialer op igen to gange pr. billede
    this.sun.layers.enableAll();
    this.scene.add(this.sun, this.sun.target);
    this.skygger = new Skygger(renderer, this.scene, skygge);
    this.himmel = new Himmel(renderer, skygge < 4096);
    this.sky = this.himmel.mesh;
    this.scene.add(this.sky);
    // projektører: de to nærmeste master lyser på rytteren, resten males på sneen i snow.js
    this.spots = [0, 1].map(() => {
      const s = new SpotLight(0xfff6ea, 0, 95, 1.05, 0.9, 1.6);
      s.visible = false;
      s.layers.enableAll();
      this.scene.add(s, s.target);
      return s;
    });
    this.course = new Group();
    this.scene.add(this.course);
    this.mSnow = snow.material({ displace: true });
    this.fjeld = new Fjeld(renderer, this.himmel, snow.uniforms.uSnow.value, skygge < 4096);
    this.skov = new Skov(renderer, this.fjeld, skygge < 4096);
    this.scene.add(this.fjeld.net, this.skov.gruppe);
    this.mRamp = snow.material({ dye: true });
    this.mRamp.side = DoubleSide;
    this.mLine = snow.material({ dye: true });
    Object.assign(this.mLine, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -40 });
    for (const [m, n] of [
      [this.mSnow, PLADS.sne],
      [this.skov.mNaer, PLADS.skov],
      [this.skov.mFjern, PLADS.skov],
      [this.fjeld.mat, PLADS.fjeld],
      [this.sky.material, PLADS.himmel],
    ])
      m.userData.plads = n;
    this.setTime('formiddag');
    this.build();
  }

  setTime(id) {
    const T = (this.T = id?.navn ? id : (TIMES[id] ?? TIMES.formiddag)); // et navn fra TIMES eller selve lyset (by.js)
    this.timeId = id;
    const a = (T.az * Math.PI) / 180,
      e = (T.el * Math.PI) / 180;
    this.dir = V(Math.cos(a) * Math.cos(e), Math.sin(e), -Math.sin(a) * Math.cos(e)).normalize();
    this.sun.position.copy(this.dir);
    this.skygger.sol(this.dir);
    this.sun.color.setRGB(...T.sun);
    this.sun.intensity = T.si;
    this.himmel.setTime(T, this.dir);
    if (this.farY) this.fjeld.sol();
    LUFT.uLBeta.value.set(0.43, 1, 2.44).multiplyScalar(T.luftD[0]).addScalar(T.luftD[1]);
    LUFT.uLSol.value.copy(this.dir);
    LUFT.uLSolC.value.set(...T.sun).multiplyScalar(T.si);
    LUFT.uLH.value = this.terrain.base(0, 300);
    this.snow.uniforms.uSun.value.copy(this.dir);
    this.snow.uniforms.uLampF.value.set(...(T.lampe ?? MASTELYS));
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
                .multiplyScalar(T.si * (T.E ? 0.2 : 0.16) * Math.max(T.E ? 0.02 : 0.3, Math.sin(e)))
                .add(new Color().setRGB(...(T.hor ?? [0.12, 0.2, 0.36])).multiplyScalar(0.34)),
            },
          },
          vertexShader:
            'void main(){ vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position,1.); gl_Position = p.xyww; }',
          fragmentShader: 'uniform vec3 c; void main(){ gl_FragColor = vec4(c, 1.); }',
        }),
      );
    gr.frustumCulled = false;
    sky.renderOrder = -10; // her er der ingen dybde at gå efter, så himlen skal ligge under sneens lys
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
    if (this.mGlas) this.mGlas.emissiveIntensity = T.night ? 1.5 : 0.06; // vinduerne i huset
    this.#flagLys();
    this.#lampestyrke();
    this.snow.uniforms.uLamp.value = T.night ? 1 : 0;
  }

  /** På en smal piste står lamperne tættere på hinanden og på rytteren. De dæmpes, så sneen midt på er lige så lys som på den brede, de er stemt til. */
  #lampestyrke() {
    const half = this.terrain?.linjer ? 22 : (this.terrain?.half ?? 44),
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
    this.#linjekort();
    for (const k of T.kickers) k.type ? this.#laebe(k) : this.#ramp(k, true);
    for (const f of T.former) if (f.type !== 'laebe') f.klods ? this.#klods(f) : this.#bord(f);
    for (const o of T.map.objects) if (o.type === 'tryk') this.#sneTryk(o);
    for (const k of T.knaek) if (k.o?.type === 'knaek') this.#bakkeknaek(k);
    if (T.linjer) {
      bygPark(this, { tryk: (...a) => this.#tryk(...a), rampe: (k) => this.#ramp(k, true) });
      samlSne(this.course, [this.mRamp, this.mLine]);
    } else for (const r of T.rails) this.#rail(r);
    this.skov.plant(T, this.noise);
    this.#props();
    this.#gridAll();
    this.scene.traverse((o) => [].concat(o.material ?? []).forEach((m) => luft(m)));
    // skyggekortet over hele banen: pisten, skoven langs den og liften
    const P = [];
    for (let s = -20; s <= T.len + 30; s += 10)
      for (const x of [-1, -0.5, 0, 0.5, 1]) {
        const X = x * Math.max(T.half + 58, 128),
          y = T.base(X, s);
        P.push(V(X, y - 2, -s), V(X, y + 15, -s));
      }
    this.skygger.bane(this.course, P, [this.mSnow, this.mRamp], [-T.half - 22, T.half + 22, -(T.len + 70), 30]);
    for (const m of this.skov.skygger) this.skygger.med(m);
  }

  /** Linjerne set oppefra til sneens shader (snow.js): R = meter ud over linjens kant, G = linjens midte (rillerne følger den), B = lyset fra masterne om natten. */
  #linjekort() {
    const T = this.terrain,
      P = T.linjer,
      U = this.snow.uniforms;
    U.uFlere.value = P ? 1 : 0;
    this.kort?.dispose();
    this.kort = null;
    if (!P) return;
    const x0 = -180,
      z0 = -(T.len + 90),
      w = 360,
      h = Math.ceil(T.len + 90 + 70),
      D = new Uint16Array(w * h * 4),
      lys = new Float32Array(w * h),
      F = DataUtils.toHalfFloat;
    for (const m of T.masts) {
      const lx = m.x - m.d * 17,
        ls = m.s + 4,
        cx = Math.round(lx - x0),
        cz = Math.round(-ls - z0);
      for (let j = Math.max(0, cz - 60); j < Math.min(h, cz + 60); j++)
        for (let i = Math.max(0, cx - 75); i < Math.min(w, cx + 75); i++)
          lys[j * w + i] += Math.exp(-(((i - cx) * 0.034) ** 2) - ((j - cz) * 0.045) ** 2);
    }
    for (let j = 0; j < h; j++) {
      const s = -(z0 + j + 0.5),
        L = P.L.map((l, k) => [P.midte(k, s), P.bredde(k, s), l.o.midte.at(-3)?.[1] ?? 0]);
      for (let i = 0; i < w; i++) {
        const x = x0 + i + 0.5;
        let d = 1e9,
          m = 0;
        for (const [c, b, n] of L) {
          const e = Math.abs(x - c) - b;
          if (e < d) {
            d = e;
            m = c - n; // kun svinget, så tallet er lille og nøjagtigt
          }
        }
        const k = (j * w + i) * 4;
        D[k] = F(clamp(d, -20, 20));
        D[k + 1] = F(m);
        D[k + 2] = F(Math.min(3.2, lys[j * w + i]) * 0.62);
        D[k + 3] = F(1);
      }
    }
    const t = (this.kort = new DataTexture(D, w, h, RGBAFormat, HalfFloatType));
    t.minFilter = t.magFilter = LinearFilter;
    t.needsUpdate = true;
    U.uKort.value = t;
    U.uKortO.value.set(x0, z0, 1 / w, 1 / h);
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
        this.#chunk(i, j, Math.abs((i + 0.5) * C) < this.terrain.half + (this.terrain.linjer ? 12 : 30) ? 1 : 2);
    this.#saml();
  }
  /**
   * Fire gange fire felter kan tegnes som ét. Det sker overalt, hvor der ikke er noget fint net, så et helt bjerg set fra toppen koster 40 tegnekald og ikke 600.
   * Felterne deler hukommelse med det samlede: hvert felt er blot et udsnit af de samme punkter. Langt væk bruges kun hvert andet punkt.
   */
  #saml() {
    const G = new Map();
    for (const c of this.chunks.values()) {
      const k = `${Math.floor(c.i / 4)},${Math.floor(c.j / 4)}`;
      if (!G.has(k)) G.set(k, []);
      G.get(k).push(c);
    }
    this.flader = [];
    for (const L of G.values()) {
      const O = L[0].base.position.clone(),
        A = L.map((c) => c.base.geometry),
        n = A.reduce((s, g) => s + g.attributes.position.count, 0),
        P = new Float32Array(n * 3),
        N = new Float32Array(n * 3),
        alle = A.reduce((s, g) => s + g.index.count, 0), // først felterne, som de er, og så de samme med hvert andet punkt
        I = new (n > 65535 ? Uint32Array : Uint16Array)(alle * 2),
        pos = new BufferAttribute(P, 3),
        nor = new BufferAttribute(N, 3),
        ind = new BufferAttribute(I, 1),
        del = (fra, antal) => {
          const g = new BufferGeometry();
          g.setAttribute('position', pos);
          g.setAttribute('normal', nor);
          g.setIndex(ind);
          if (antal) g.setDrawRange(fra, antal);
          return g;
        };
      let v = 0,
        q = 0;
      L.forEach((c, k) => {
        const m = c.base,
          a = A[k],
          p = a.attributes.position.array,
          i = a.index.array,
          d = m.position.clone().sub(O);
        for (let e = 0; e < p.length; e += 3) {
          P[v * 3 + e] = p[e] + d.x;
          P[v * 3 + e + 1] = p[e + 1] + d.y;
          P[v * 3 + e + 2] = p[e + 2] + d.z;
        }
        N.set(a.attributes.normal.array, v * 3);
        for (let e = 0; e < i.length; e++) I[q + e] = i[e] + v;
        a.computeBoundingSphere();
        m.geometry = del(q, i.length);
        m.geometry.boundingSphere = a.boundingSphere;
        m.geometry.boundingSphere.center.add(d);
        a.dispose();
        m.position.copy(O);
        m.updateMatrix();
        m.visible = false;
        v += p.length / 3;
        q += i.length;
      });
      const taet = q;
      v = 0;
      L.forEach((c, k) => {
        const m = c.base.userData.n,
          i = A[k].index.array,
          M = m + 1;
        let e = 0;
        if (m === 32) {
          for (let b = 0; b < m; b += 2)
            for (let a = 0; a < m; a += 2) {
              const w = v + b * M + a;
              I.set([w, w + 2 * M, w + 2, w + 2, w + 2 * M, w + 2 * M + 2], q);
              q += 6;
            }
          e = m * m * 6; // skørtet er det samme
        }
        for (; e < i.length; e++) I[q++] = i[e] + v;
        v += A[k].attributes.position.count;
      });
      const hel = new Mesh(del(0, taet), this.mSnow);
      hel.position.copy(O);
      hel.receiveShadow = true;
      hel.castShadow = L.some((c) => c.base.castShadow);
      hel.updateMatrix();
      hel.matrixAutoUpdate = false;
      this.course.add(hel);
      const C = 4 * this.CH,
        f = { hel, L, fin: 0, x: O.x + C / 2, z: O.z + C / 2, taet, grov: q - taet };
      for (const c of L) c.flade = f;
      this.flader.push(f);
    }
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
    m.userData.n = n;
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
    if (lod === 0) {
      this.skygger.med(m);
      this.skygger.naerGammel = true;
    }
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
        if (d < 26) {
          c.used = frame;
          c.flade.fin++;
        }
      }
    }
    if (best && best.base) {
      this.#chunk(best.i, best.j, 0);
      best.flade.fin++;
    }
    for (const f of this.flader) {
      f.hel.visible = !f.fin;
      const naer = Math.max(Math.abs(f.x - p.x), Math.abs(f.z - p.z)) < 2 * C + 90;
      f.hel.geometry.setDrawRange(naer ? 0 : f.taet, naer ? f.taet : f.grov);
      for (const c of f.L) c.base.visible = !!f.fin && !c.fine?.visible;
      f.fin = 0;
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
    if (this.byen?.gruppe.visible) this.byen.lys(p, this.spots);
    else if (this.T.night && this.terrain.linjer) {
      // de to master, der står tættest på ham og lidt fremme
      const d = (m) => (m.x - p.x) ** 2 + (m.s + p.z - 8) ** 2,
        M = [...this.terrain.masts].sort((a, b) => d(a) - d(b));
      this.spots.forEach((q, i) => {
        const m = M[i];
        q.position.set(m.x, this.terrain.base(m.x, m.s) + 9, -m.s);
        q.target.position.set(p.x, p.y - 0.5, p.z - 3);
        q.target.updateMatrixWorld();
      });
    } else if (this.T.night) {
      const k = Math.round((-p.z + 8 - 20) / 60) * 60 + 20;
      this.spots.forEach((q, i) => {
        const x = (i ? 1 : -1) * (this.terrain.half - 3),
          s = clamp(k, 20, 20 + 60 * this.snow.uniforms.uMast.value);
        q.position.set(x, this.terrain.base(x, s) + 9, -s);
        q.target.position.set(p.x * 0.6, p.y - 0.5, p.z - 3);
        q.target.updateMatrixWorld();
      });
    }
    this.skygger.foelg(p);
  }

  #ramp(k, dye) {
    const T = this.terrain,
      st = k.kind === 'kicker' ? 0.2 : 0.14,
      W = k.halfW + k.lipRel / k.sideR + 1.1,
      nv = Math.ceil((2 * W) / (T.linjer && k.kind !== 'kicker' ? 0.18 : st)),
      // over hundrede rails: rampen op til hvert af dem får lange felter og kun fine rækker ved kanten, hvor den blå streg er
      U =
        T.linjer && k.kind !== 'kicker'
          ? [...jaevnt(k.L - 0.4, 0.38).slice(0, -1), ...[0.4, 0.26, 0.19, 0.12, 0.05, 0].map((e) => k.L - e)]
          : jaevnt(k.L, st, 6),
      nu = U.length - 1,
      p = [],
      nr = [],
      dy = [],
      idx = [],
      S = {},
      at = (u, v) => [k.x0 + k.n * u + k.c * v, -(k.s0 + k.c * u - k.n * v)];
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const u = Math.min(k.L - 1e-4, U[i] + 1e-4),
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
      U = raekkerPaa(k, T.laeber),
      slutter = nabokanter(k, T.laeber),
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
        if (k.mur?.[d < 0 ? 0 : 1]) return [0, 0]; // klodsens yderside tegnes for sig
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
        // på en klods hører skrænten ned til banen med til bordets overside
        if (k.mur && jord(0.2) > y) return [0, 0];
        // op ad skrænten til bordet, også når bordet først begynder et stykke ude
        for (let e = 0; e < SKRAENT; e += 0.5) if (jord(e) > y + (e ? 0.003 : 0)) return [1, SKRAENT];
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
    // Skifter siden form fra den ene række til den næste, får stykket imellem dem samme form i begge ender.
    // Ellers hænger der en flade i luften fra toppen af den ene række til foden af den anden
    const raekker = [];
    U.forEach((u, q) => {
      const r = R[q],
        n = R[q + 1],
        skift = [0, 1].map((i) => !!n && r[i][0] * n[i][0] === -1),
        ens = (p) => p.map((m, i) => (skift[i] ? [1, SKRAENT] : m)),
        brud = skift[0] || skift[1];
      // hvor naboen slutter, begynder siden forfra. Selve afsættet går ubrudt videre
      const ny = [0, 1].map((h) => slutter.some(([s, i]) => i === h && u < s && U[q + 1] > s));
      raekker.push({ u, r, brud, ny });
      if (brud) raekker.push({ u, r: ens(r) }, { u: U[q + 1], r: ens(n), brud });
    });
    raekker.forEach(({ u, r: moedested }) => {
      const [y, gu] = Y(u),
        r = k.L - u,
        op = smooth(0.35, 0.6, (u - k.L + k.Lk) / k.Lk),
        // på en klods når afsættet ud til væggen, og så følger den blå streg væggens kant
        bred = [0, 1].map((h) => (k.mur?.[h] ? murKant(k, h, u) : 0)),
        maling = (e) =>
          Math.max(
            smooth(0.44, 0.32, r),
            op * 0.9 * smooth(0.2, 0.11, e),
            0.75 * smooth(0.16, 0.06, Math.abs(r - 2.6)),
          ),
        kantside = (d) => {
          const [vej, E] = moedested[d < 0 ? 0 : 1],
            kant = d < 0 ? k.a0 : k.b0,
            put1 = [],
            B = bred[d < 0 ? 0 : 1];
          if (k.mur?.[d < 0 ? 0 : 1]) {
            for (let j = 0; j < N; j++) {
              const e = Math.max(0, j < N - 5 ? ((B - 0.3) * j) / (N - 6) : B - [0.22, 0.14, 0.09, 0.05, 0][j - N + 5]),
                [x, s] = sted(k, u, kant + d * e);
              put1.push([x, y + 0.006, s, gu * k.n, gu * k.c, maling(B - e)]);
            }
            return put1;
          }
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
        put(x, y + 0.006, s, gu * k.n, gu * k.c, maling(Math.min(v - k.a0 + bred[0], k.b0 - v + bred[1])));
      }
      for (const v of kantside(1)) put(...v);
    });
    for (let i = 0; i < raekker.length - 1; i++)
      for (let j = 0; j < M - 1 && !raekker[i].brud; j++) {
        const a = i * M + j;
        if (j < N - 1 ? raekker[i].ny?.[0] : j >= N + midt.length && raekker[i].ny?.[1]) continue;
        idx.push(a, a + 1, a + M, a + 1, a + M + 1, a + M);
      }
    // bagsiden: fra den øverste række lodret ned i bordet
    const sid = (raekker.length - 1) * M,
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

  /**
   * Et hop skåret i ét stykke: oversiden af bordet og landingen, og en væg i hver side, der går uden brud fra tilløbet til landingens fod.
   * Rækkerne følger hoppets længde, og søjlerne følger væggens øverste kant og dens fod. Så ligger alle skarpe kanter på linjer i nettet.
   */
  #klods(F) {
    const T = this.terrain,
      p = [],
      nr = [],
      dy = [],
      idx = [],
      o = {},
      LOFT = 0.004, // så meget ligger nettet over fysikkens sne
      jord = (x, s) => {
        const h = T.bund(x, s);
        return (T.kl === F ? T.h0 : h) + T.powder(x, -s);
      },
      put = (x, y, s, S) => {
        p.push(x, y, -s);
        nr.push(S.nx, S.ny, S.nz);
        dy.push(0);
      },
      baner = T.laeber
        .filter((k) => k.gr === F.gr)
        .map((k) => ({
          k,
          du: (k.x0 - F.x0) * F.n + (k.s0 - F.s0) * F.c,
          dv: (k.x0 - F.x0) * F.c - (k.s0 - F.s0) * F.n,
        })),
      vm = (F.a0 + F.b0) / 2;
    // landingen slutter, hvor den er gledet helt ned i bakken
    let slut = F.U;
    for (let a = F.kn, b = F.U, q = 0; q < 24; q++) {
      const m = (a + b) / 2,
        [x, s] = sted(F, m, vm);
      if (T.egen(F, x, s) - jord(x, s) > LOFT) a = m;
      else b = m;
      slut = b;
    }
    // en række lige før og lige efter kanten af hvert afsæt, og ellers en for hver halve meter
    const lod = baner.map(({ k, du }) => k.L + du).flatMap((u) => [u - 0.012, u + 0.012]),
      U = [...new Set([0, ...lod, ...jaevnt(slut, 0.5)])]
        .filter((u) => u >= 0 && u <= slut)
        .sort((a, b) => a - b)
        .filter((u, i, L) => !i || u - L[i - 1] > 0.02 || lod.includes(u)),
      // søjler på kanten af hver bane og ud over skrænten ned til den
      kanter = baner.flatMap(({ k, dv }) =>
        [-0.02, 0.005, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1.02].flatMap((e) => [k.a0 + dv - e, k.b0 + dv + e]),
      ),
      V = [...jaevnt(F.b0 - F.a0, 0.55).map((v) => F.a0 + v), ...kanter]
        .filter((v) => v >= F.a0 && v <= F.b0)
        .sort((a, b) => a - b)
        .filter((v, i, L) => !i || v - L[i - 1] > 1e-6),
      M = V.length,
      paaBane = (u, v) => baner.some(({ k, du, dv }) => u < k.L + du && v > k.a0 + dv && v < k.b0 + dv);
    // oversiden. Under et afsæt dykker den ned
    for (const u of [...U, slut + 0.35])
      for (const v of V) {
        const [x, s] = sted(F, u, v),
          h = T.egen(F, x, s),
          g = T.ground(x, s);
        T.sample(x, -s, o);
        if (g > h + 0.01) {
          // her står et afsæt op ad bordet. Så er det bordets egen hældning, der tæller
          const l = 1 / Math.hypot(1, F.fald);
          Object.assign(o, { nx: -F.fald * F.n * l, ny: l, nz: F.fald * F.c * l });
        }
        put(x, u > slut ? jord(x, s) - 0.3 : Math.min(h, g) + (paaBane(u, v) ? -0.45 : LOFT), s, o);
      }
    for (let i = 0; i < U.length; i++)
      for (let j = 0; j < M - 1; j++) {
        const a = i * M + j;
        idx.push(a, a + 1, a + M, a + 1, a + M + 1, a + M);
      }
    // væggene
    for (const [h, d] of [-1, 1].entries()) {
      const yderst = baner.find(({ k }) => k.mur?.[h]);
      if (!yderst) continue;
      const { k, du, dv } = yderst,
        kant = h ? F.b0 : F.a0,
        sd = h ? F.vr : F.vl,
        lip = k.L + du,
        R = [
          ...raekkerPaa(k, T.laeber).map((u) => ({ u: u + du, top: murKant(k, h, u) + k.mur[h].e0 })),
          { u: lip - 0.02, top: 0, ny: true }, // 2 cm ind over afsættets væg, så der ingen sprække er imellem dem
          ...U.filter((u) => u > lip + 0.02).map((u) => ({ u, top: 0 })),
          { u: slut + 0.35, top: 0, ned: true },
        ],
        b0 = p.length / 3,
        over = (u, e) => {
          const [x, s] = sted(F, u, kant + d * e);
          return T.ground(x, s) + T.powder(x, -s) - jord(x, s);
        };
      let W = 0;
      R.forEach(({ u, top, ned, ny }) => {
        // foden: dér, hvor væggen er gledet ned i bakken
        let a = top,
          b = top + 0.1;
        while (b < F.ud + 14 && over(u, b) > LOFT) ((a = b), (b += 0.35));
        for (let q = 0; q < 16; q++) {
          const m = (a + b) / 2;
          if (over(u, m) > LOFT) a = m;
          else b = m;
        }
        const rund = Math.min(b - top, lerp(F.er, 2.5, smooth(F.kn - 2, F.kn + 26, u))), // den runde kant øverst
          blod = Math.min(b - top - rund, (F.vl > 2 || F.vr > 2 ? 0.5 : 2.4) / sd), // og den bløde overgang ved foden
          E = [
            ...[0, 0.2, 0.4, 0.65, 1].map((q) => top + rund * q),
            ...[0.12, 0.28, 0.46, 0.64, 0.82, 1].map((q) => lerp(top + rund, b - blod, q)),
            ...[0.3, 0.55, 0.78, 1].map((q) => lerp(b - blod, b, q)),
          ];
        W = E.length + 1;
        for (const [j, e] of E.entries()) {
          // hjørnet ligger præcis på kanten, så der ingen sprække er. Hældningen måles en anelse længere ude, for på selve kanten er det oversidens
          const [x, s] = sted(F, u, kant + d * e),
            [xn, sn] = sted(F, ny ? lip + 0.012 : u, kant + d * (j ? e : e + 2e-4));
          T.sample(xn, -sn, o);
          put(x, ned ? jord(x, s) - 0.3 : (ny ? T.egen(F, x, s) : T.ground(x, s)) + T.powder(x, -s) + LOFT, s, o);
        }
        const [x, s] = sted(F, u, kant + d * (b + 0.2));
        put(x, jord(x, s) - 0.35, s, o);
      });
      const net = (a, b, n) => {
        for (let j = 0; j < n; j++)
          d > 0
            ? idx.push(a + j, a + j + 1, b + j, a + j + 1, b + j + 1, b + j)
            : idx.push(a + j + 1, a + j, b + j + 1, a + j, b + j, b + j + 1);
      };
      for (let i = 0; i < R.length - 1; i++) if (!R[i + 1].ny) net(b0 + i * W, b0 + (i + 1) * W, W - 1);
      // kanten på afsættet står højere end bordet. Luk enden af væggen dér
      const i0 = b0 + (R.findIndex((q) => q.ny) - 1) * W,
        c0 = p.length / 3;
      for (let r = 0; r < 2; r++)
        for (let j = 0; j < W - 1; j++) {
          const q = (i0 + j) * 3,
            x = p[q],
            s = -p[q + 2];
          put(
            x + F.n * 0.02 * r,
            r ? Math.min(p[q + 1], T.bund(x + F.n * 0.03, s + F.c * 0.03) - 0.2) : p[q + 1],
            s + F.c * 0.02 * r,
            {
              nx: F.n * 0.97,
              ny: 0.24,
              nz: -F.c * 0.97,
            },
          );
        }
      net(c0, c0 + W - 1, W - 2);
    }
    this.#sneMesh(p, nr, dy, idx, this.mRamp);
    this.#knaeklinje(F);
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
    const M = V.length,
      synlig = []; // så højt over bakken er punktet, 0 = under bakken, -1 = skåret væk af et afsæt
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
        synlig.push(y !== null ? -1 : h - g < 0.012 ? 0 : h - g);
        p.push(x, y !== null ? Math.min(h, y) - 0.45 : h - g < 0.012 ? g - 0.25 : h + 0.003, -s);
        nr.push(-gx * l, l, gs * l);
        dy.push(0);
      }
    // foden af en blød side: de skjulte punkter lige uden for den ligger kun et par centimeter nede, ellers bliver kanten til et lille trin. Ved en væg skal de blive nede
    for (let q = 0; q < synlig.length; q++) {
      if (synlig[q]) continue;
      const j = q % M,
        N = [];
      for (const a of [-1, 0, 1])
        for (const b of [-1, 0, 1]) if (j + b >= 0 && j + b < M) N.push(synlig[q + a * M + b] ?? 0);
      if (Math.max(...N) > 0 && Math.max(...N) < 0.15) p[q * 3 + 1] += 0.23;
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
    const st = this.snow.uniforms.uSnow.value,
      steel = (this.mSteel ??= slidt(
        new MeshStandardMaterial({ color: 0xa9b1ba, metalness: 0.95, roughness: 0.34 }),
        st,
        { slid: 0.7, rim: 0.25 },
      )),
      paint = (this.mPaint ??= [0x111418, 0xd7263d, 0xf4a300, 0x1f6feb, 0x18a558].map((c) =>
        slidt(new MeshStandardMaterial({ color: c, metalness: 0.15, roughness: 0.46 }), st, { slid: 0.55 }),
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
    for (const p of r.stolper) {
      if (p.h >= 0.05) {
        const g = new BoxGeometry(p.w, p.h, p.d).toNonIndexed();
        g.deleteAttribute('uv');
        g.translate(p.x, p.y + p.h / 2, p.z);
        geoP.push(g);
      }
      if (r.tube) {
        const g = new BoxGeometry(0.5, 0.05, 0.12).toNonIndexed();
        g.deleteAttribute('uv');
        g.translate(p.x, p.sne + 0.02, p.z);
        geoP.push(g);
      }
    }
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
    }
    const bue = r.o.shape === 'rainbow' && r.o.v; // parkens store regnbue er helt sort
    const lang = r.o.shape === 'long';
    if (bue || lang)
      this.mSort ??= slidt(new MeshStandardMaterial({ color: 0x0c0d10, metalness: 0.2, roughness: 0.42 }), st, {
        slid: 0.8,
        rim: 0.35,
      });
    if (lang)
      this.mOrange ??= slidt(new MeshStandardMaterial({ color: 0xf03c0c, metalness: 0.1, roughness: 0.4 }), st, {
        slid: 1,
        rim: 0.3,
      });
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
    if (!T.linjer) for (let s = 6; s < T.len - 40; s += 14) for (const d of [-1, 1]) P.push([d * (T.half + 0.6), s]); // den store park har sine egne pæle (park.js)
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
    const names = { S: 'SMALL', M: 'MEDIUM', L: 'LARGE', XXL: 'XXL', XXXL: 'XXXL' };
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
          h = size === 'XXXL' ? 6 : size === 'XXL' ? 5 : size === 'L' ? 4 : 3.2,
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
    const lx = T.liftX ?? T.half + 21,
      tw = [];
    for (let s = -20; s < T.len; s += 62) tw.push([lx, T.base(lx, s) + 0.4, -s]);
    const st = this.snow.uniforms.uSnow.value,
      metal = (this.mGalv ??= slidt(
        new MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.55 }),
        st,
        { slid: 0.12, rim: 0.7 },
      )),
      lift = [],
      M2 = new Matrix4(),
      ma = new InstancedMesh(liftmast(), metal, tw.length);
    tw.forEach(([x, y2, z], i) => ma.setMatrixAt(i, M2.makeTranslation(x, y2, z)));
    ma.castShadow = ma.receiveShadow = true;
    ma.computeBoundingSphere();
    G.add(ma);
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
    this.chairs = new InstancedMesh(
      liftstol(),
      (this.mStol ??= slidt(new MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.55 }), st, {
        slid: 0.06,
        rim: 0.9,
        farver: true,
      })),
      T.linjer ? 150 : 60,
    );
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
    const [stang, glas] = lysmast(),
      m1 = new InstancedMesh(stang, metal, T.masts.length),
      m2 = new InstancedMesh(glas, lampM, T.masts.length),
      Q2 = new Quaternion(),
      en = V(1, 1, 1);
    T.masts.forEach(({ x, s, d }, i) => {
      // projektørerne peger ind på pisten og lidt ned ad bakken
      M2.compose(V(x, T.base(x, s), -s), Q2.setFromAxisAngle(V(0, 1, 0), -d * 1.95), en);
      m1.setMatrixAt(i, M2);
      m2.setMatrixAt(i, M2);
    });
    m1.castShadow = m1.receiveShadow = true;
    m1.computeBoundingSphere();
    m2.computeBoundingSphere();
    this.lamps.add(m1, m2);
    G.add(this.lamps);
    this.parkting = [ma, lm, this.chairs, this.lamps]; // det, der ikke er med i byen (by.js)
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
  #far() {
    const T = this.terrain,
      n = makeNoise(77),
      len = T.len, // landskabet følger banens længde. Tallene herunder er fundet til 540 m
      cz = -(len - 20) / 2,
      ned = T.spande ? 16 : 0, // en park med terrasser svinger mere omkring bakken, så dér ligger det grove net længere nede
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
        inner = T.base(clamp(x, -400, 400), clamp(s, -110, T.s1 - 100)) + T.powder(clamp(x, -400, 400), z),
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
    this.fjeld.byg(farY, cz, len);
  }

  /** De otte projektører nærmest kameraet, til lyskeglerne i den kolde luft: [x, y, z, styrke]. */
  lamper(p) {
    if (this.byen?.gruppe.visible) return this.byen.naer(p);
    const T = this.terrain;
    this.lp ??= T.masts.map(({ x, s }) => [x, T.base(x, s) + 8.8, -s, 1]);
    if (this.lpT !== T) {
      this.lpT = T;
      this.lp = T.masts.map(({ x, s }) => [x, T.base(x, s) + 8.8, -s, 1]);
    }
    const d = (q) => (q[0] - p.x) ** 2 + (q[2] - p.z + 14) ** 2;
    return [...this.lp].sort((a, b) => d(a) - d(b)).slice(0, 8);
  }

  /** Urban film: byen langs turen fra a til b (by.js) i stedet for skov, fjelde, lift og master. Uden spor er det parken igen. Lyset skiftes for sig (setTime). */
  by(spor, a, b, steder = []) {
    if (!spor && !this.byen) return;
    const B = (this.byen ??= new By(this)),
      U = this.snow.uniforms;
    if (spor) B.byg(spor, a, b, steder);
    else this.lampe(null);
    B.gruppe.visible = !!spor;
    for (const o of [this.fjeld.net, this.skov.gruppe, ...this.parkting]) o.visible = !spor;
    U.uFlere.value = spor || this.terrain.linjer ? 1 : 0;
    U.uMaling.value = spor ? 0 : 1;
    U.uKort.value = spor ? B.kort : this.kort;
    if (spor) U.uKortO.value.set(...B.kortO);
    else if (this.kort)
      U.uKortO.value.set(-180, -(this.terrain.len + 90), 1 / this.kort.image.width, 1 / this.kort.image.height);
    if (spor) U.uLampK.value = 1;
    else this.#lampestyrke();
  }

  /** Urban film: det stærke lys, der giver skygger, kommer fra en lampe i L = [x, y, z] og peger på p. styrke = lyset 9 m fra den. Uden L er det måneskin igen. */
  lampe(L, p, farve, styrke) {
    const T = this.T,
      Q = SKYGGE.uSkLampe.value,
      U = this.snow.uniforms;
    if (!L) {
      if (!Q.w) return;
      Q.w = 0;
      this.noegle = null;
      this.sun.position.copy(this.dir);
      this.skygger.sol(this.dir);
      this.sun.color.setRGB(...T.sun);
      this.sun.intensity = T.si;
      U.uSun.value.copy(this.dir);
      return;
    }
    const d = _l.set(L[0] - p.x, L[1] - p.y, L[2] - p.z).normalize();
    Q.set(...L, 81);
    this.noegle = { p: L, farve, k: styrke, dir: SKYGGE.uSolD.value };
    // skyggerne tegnes kun om, når lampen har flyttet sig en halv grad set fra rytteren
    if (d.dot(SKYGGE.uSolD.value) < 0.99996) this.skygger.sol(d, true);
    this.sun.position.copy(SKYGGE.uSolD.value);
    this.sun.color.setRGB(...farve);
    this.sun.intensity = styrke;
    U.uSun.value.copy(SKYGGE.uSolD.value);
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
      n = this.chairs.count,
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
      const sv = Math.sin(t * 1.1 + i * 2.4) * 0.025; // de svinger lidt
      M.makeRotationY(up ? Math.PI : 0)
        .multiply(_m2.makeRotationZ(sv))
        .setPosition(lerp(A[0], B[0], k) + (up ? 2.4 : -2.4), lerp(A[1], B[1], k) + 10.35, lerp(A[2], B[2], k));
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
const _m = new Matrix4(),
  _m2 = new Matrix4(),
  _l = new Vector3();
