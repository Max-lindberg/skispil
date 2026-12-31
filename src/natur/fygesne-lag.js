import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { SKYGGE } from '../render/skygge.js';
import { SNELYS_GLSL, SNELYS_U } from '../render/spray-lys.js';

/**
 * Fygesne: tynde slanger af sne, der løber hen over bakken med vinden. Det tegnes i ét pas oven på scenen. For hvert punkt af sneen spørges der i tre højder
 * over den, hvor tæt der fyger lige dér, set langs øjets egen linje. Så ligger slangerne et stykke oppe, glider forbi hinanden, når man kører, og er tættest,
 * når man ser hen ad bakken. Prisen er den samme, uanset hvor meget det fyger, og i vindstille er passet slået fra.
 *
 * Langt væk står der faner af sne fra kammene. De er billeder på stedet med den samme støj, der strømmer væk fra spidsen.
 */
const NAER = 150;
/** Vindens retning i mønstret ligger fast. Drejede mønstret med vinden om banens midte, ville slangerne fare til siden en kilometer nede ad bakken. */
export const RETNING = new Vector2(Math.cos(0.18), Math.sin(0.18));

const BLAND = {
  transparent: true,
  depthTest: false,
  depthWrite: false,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
};

export class Fygelag {
  /** stoej = skyernes støj i tre led (himmel.js), til fanerne. flad = sneens støj (snow.js), til slangerne: den er udjævnet på afstand. */
  constructor(stoej, flad) {
    this.u = {
      ...SNELYS_U,
      uSkFast: SKYGGE.uSkFast,
      uSkFastO: SKYGGE.uSkFastO,
      tN: { value: stoej },
      tS: { value: flad },
      tD: { value: null },
      tA: { value: null },
      uNF: { value: new Vector2(0.1, 1000) },
      uRet: { value: RETNING }, // den vej, sneen løber
      uRetF: { value: RETNING }, // fanerne fra kammene står i bjergets egen vind
      uLoeb: { value: new Vector3() }, // så langt er slangerne løbet, og så langt er vindstødene drevet (x, z)
      uStyrke: { value: 0 },
      uTid: { value: 0 },
      tFs: { value: null },
    };
    this.scene = new Scene();
    this.scene.matrixWorldAutoUpdate = false;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.lag = new Mesh(
      g,
      new ShaderMaterial({
        ...BLAND,
        uniforms: this.u,
        vertexShader:
          'uniform highp sampler2D tD; varying vec3 vR; varying float vP; void main(){ vR = vec3((position.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (position.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0) * mat3(viewMatrix); vP = 2.0 / (projectionMatrix[1][1] * float(textureSize(tD, 0).y)); gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `varying vec3 vR; varying float vP; uniform highp sampler2D tD; uniform sampler2D tS, tA, uSkFast; uniform highp vec4 uSkFastO; uniform vec2 uNF, uRet; uniform vec3 uLoeb; uniform float uStyrke;
${SNELYS_GLSL}
void main(){
  float z = texelFetch(tD, ivec2(gl_FragCoord.xy), 0).r; vec3 W = vR * (uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x))), n = cross(dFdx(W), dFdy(W)); float L = length(W);
  if (L > ${NAER}.0 || texelFetch(tA, ivec2(gl_FragCoord.xy), 0).g > 0.0) discard;
  vec3 V = -W / L; n = normalize(n); if (dot(n, V) < 0.0) n = -n; float flad = smoothstep(0.45, 0.8, n.y) * smoothstep(${NAER}.0, ${NAER / 2}.0, L) * smoothstep(0.8, 3.0, L); if (flad <= 0.0) discard;
  vec3 P = W + cameraPosition; float c = max(dot(n, V), 0.07);
  // Sneens støj er slebet til at ses skråt fra, og det koster op til otte opslag for hvert. Her er ét nok: hvor grov den skal være, regnes ud af afstanden
  // Et punkt på skærmen er langt på bakken i den retning, man ser, og det er bredden på tværs af vinden, der tæller
  float nv = dot(normalize(V.xz + 1e-4), vec2(-uRet.y, uRet.x)), fod = L * vP * sqrt(nv * nv / (c * c) + 1.0 - nv * nv) * float(textureSize(tS, 0).x);
  // Vindstødene er felter på 20-50 m, der driver hen over bakken. Imellem dem er der stille
  vec2 g = textureLod(tS, (P.xz - uLoeb.yz) * 0.004, 3.0).rb; float byge = smoothstep(0.44, 0.66, g.y + (uStyrke - 0.5) * 0.20); if (byge <= 0.0) discard;
  // Slangerne er lange, smalle striber i to lag, 3 og 15 cm oppe. En grovere støj (m) skubber lagene hver sin vej, så striberne løber sammen og skilles igen, og den bestemmer, hvor de er kraftige, og hvor de dør ud.
  // Opslagene er lagt lidt skråt (y * 0.02), ellers gentager mønstret sig som lige brede bånd på tværs af vinden
  vec2 N1 = vec2(-uRet.y, uRet.x), A = P.xz + V.xz * min(0.03 / c, 0.4), B = P.xz + V.xz * min(0.15 / c, 2.0); float a = dot(A, uRet), y = dot(A, N1), b = dot(B, uRet), w = dot(B, N1), ls = log2(max(1.0, fod * 0.083)) - 0.9;
  float m = textureLod(tS, vec2(a * 0.007 - uLoeb.x * 2.5 + y * 0.017, y * 0.041 + 0.37), max(0.0, ls - 1.0)).b - 0.47, bu = 1.8 * sin(a * 0.041 + g.y * 6.0), pa = smoothstep(-0.17, 0.25, m);
  float s = textureLod(tS, vec2(a * 0.002 - uLoeb.x + y * 0.021, (y + bu + 4.0 * m) * 0.083), max(0.0, ls)).b + 0.45 * m, t = textureLod(tS, vec2(b * 0.004 - uLoeb.x * 1.5 + w * 0.027, (w + bu * 0.7 - 3.0 * m) * 0.19 + 0.61), max(0.0, ls + 1.2)).b + 0.45 * m;
  // Langt ude og hen ad bakken er de smallere end et punkt. Dér ses kun det, de fylder tilsammen: et lavt slør
  float od = pa * mix(1.6 * smoothstep(0.56, 0.82, s) + 0.8 * smoothstep(0.56, 0.84, t) + 0.04, 0.30 * pa, smoothstep(1.5, 4.0, ls)); od *= 0.55 * min(1.0 / c, 7.0) * byge * flad * min(1.0, uStyrke * 1.4) * (1.0 + 0.5 * max(0.0, uStyrke - 1.0));
  float al = 0.7 * (1.0 - exp(-od)); if (al < 0.004) discard;
  // Sneen ligger få centimeter over bakken og er i den samme skygge som den. Det bagte kort svarer for det meste af banen. Tæt på en skyggekant spørges det nære kort i slangernes egen højde, så kun det, der er kommet op over
  // kanten af et hop, får sol. En flade, der vender væk fra solen, har altid sin egen sne i skygge
  vec2 u = (P.xz - uSkFastO.xy) * uSkFastO.zw, fa = u.x > 0.0 && u.y > 0.0 && u.x < 1.0 && u.y < 1.0 ? textureLod(uSkFast, u, 0.0).rg : vec2(1.0, 0.0); float sk = fa.r;
  if (fa.g > 0.02) { vec3 q = (uSkMN * vec4(P + n * 0.12, 1.0)).xyz; if (max(abs(q.x - 0.5), abs(q.y - 0.5)) < 0.49) sk = step(min(q.z - 0.0002, 0.9999), textureLod(uSkN, q.xy, 0.0).r); }
  sk *= smoothstep(-0.05, 0.03, dot(n, uSun));
  // I skygge har den farve som sneen under den, og uden solen er der næsten intet at se
  vec3 k = uE * sk * (0.13 + fremad(dot(-V, uSun)) * uSpids) + himlen(sk) + uBund * 0.3 * sk; float lyst = sk; if (uLampN > 0) { vec2 l = lampelys(P, -V); k += vec3(1.0, 0.94, 0.84) * (l.x * 0.22 + l.y); lyst = max(lyst, min(1.0, l.x)); }
  al *= mix(0.2, 1.0, lyst); gl_FragColor = vec4(k * al, al);
}`,
      }),
    );
    this.lag.frustumCulled = false;
    this.scene.add(this.lag);
    this.faner = null;
  }
  /** Finder de kamme, der står højest på himlen set fra banen, i fjeldenes eget kort over højden (fjeld.js), og sætter en fane på hver. */
  kamme(r, fjeld, terrain) {
    if (this.faner) {
      this.scene.remove(this.faner);
      this.faner.geometry.dispose();
    }
    const t = fjeld.hoejde,
      W = t.width,
      H = t.height,
      b = new Uint8Array(W * H * 4),
      cz = fjeld.u.uCz.value,
      h0 = terrain.base(0, terrain.len * 0.4),
      R = (j) => 90 * 100 ** ((j + 0.5) / H),
      top = [];
    r.readRenderTargetPixels(t, 0, 0, W, H, b);
    for (let i = 0; i < W; i += 4) {
      let bedst = 0,
        q = null;
      for (let j = Math.floor(H * 0.42); j < H * 0.96; j++) {
        const o = (j * W + i) * 4,
          h = (b[o] * 256 + b[o + 1] + b[o + 2] / 256) * (6000 / 65536) - 2000,
          v = (h - h0) / R(j);
        if (v > bedst) {
          bedst = v;
          q = [(i + 0.5) / W, (j + 0.5) / H, h, R(j), v];
        }
      }
      top.push(q);
    }
    // den højeste kam i hvert udsnit af horisonten, så der altid er en at se, uanset hvilken vej han kigger
    const n = top.length,
      UD = 26,
      valgt = Array.from({ length: UD }, (_, k) => {
        let i = Math.floor((k * n) / UD);
        for (let j = i; j < ((k + 1) * n) / UD; j++) if (top[j] && (!top[i] || top[j][4] > top[i][4])) i = j;
        return i;
      });
    const sted = [],
      kort = [];
    for (const i of valgt)
      for (const k of [-4, 0, 4]) {
        const q = top[(i + k + n) % n];
        if (!q) continue;
        const v = q[0] * Math.PI * 2;
        sted.push(Math.sin(v) * q[3], q[2], cz + Math.cos(v) * q[3], q[3] * (k ? 0.75 : 1));
        kort.push(q[0], q[1]);
      }
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aS', new InstancedBufferAttribute(new Float32Array(sted), 4));
    g.setAttribute('aK', new InstancedBufferAttribute(new Float32Array(kort), 2));
    g.instanceCount = sted.length / 4;
    this.u.tFs.value = fjeld.skygge.texture;
    this.mFane ??= new ShaderMaterial({
      ...BLAND,
      uniforms: this.u,
      vertexShader: `attribute vec4 aS; attribute vec2 aK; uniform vec2 uRetF; uniform sampler2D tFs; varying vec2 q; varying vec3 ko; varying float z, fr;
${SNELYS_GLSL}
void main(){
  q = position.xy; fr = fract(aK.x * 91.7); float l = aS.w * (0.13 + 0.10 * fr), h = aS.w * (0.010 + 0.022 * position.x); vec3 P = aS.xyz + vec3(uRetF.x, 0.0, uRetF.y) * (position.x - 0.05) * l + vec3(0.0, h * (position.y + 0.55) + position.x * l * 0.05, 0.0), d = normalize(P - cameraPosition);
  vec4 c = viewMatrix * vec4(P, 1.0); z = -c.z; gl_Position = projectionMatrix * c; float sk = textureLod(tFs, aK, 0.0).r; ko = (uE * sk * (0.20 + 1.4 * fremad(dot(d, uSun)) * uSpids) + himlen(sk) * 1.1) * exp(-aS.w * 0.00006); }`,
      fragmentShader: `varying vec2 q; varying vec3 ko; varying float z, fr; uniform highp sampler3D tN; uniform highp sampler2D tD; uniform vec2 uNF; uniform float uTid, uStyrke;
void main(){
  float d = texelFetch(tD, ivec2(gl_FragCoord.xy), 0).r; if (d < 0.99999 && uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)) < z * 0.985) discard;
  vec4 a = textureLod(tN, vec3(q.x * 0.55 - uTid * 0.020, q.y * (0.10 + 0.16 * q.x) + fr * 7.0, fr * 3.0 + uTid * 0.004), 0.0), b = textureLod(tN, vec3(q.x * 1.7 - uTid * 0.055, q.y * 0.35 + fr * 3.0, fr), 0.0);
  float f = a.g * 0.6 + b.g * 0.25 + b.b * 0.15, k = smoothstep(0.26 + 0.20 * q.x, 0.58, f) * smoothstep(1.0, 0.15, abs(q.y)) * smoothstep(0.0, 0.05, q.x) * pow(1.0 - q.x, 1.3) * min(1.0, 0.5 + uStyrke) * 1.5; k = 1.0 - exp(-k); if (k < 0.004) discard;
  gl_FragColor = vec4(ko * k, k);
}`,
    });
    this.faner = new Mesh(g, this.mFane);
    this.faner.frustumCulled = false;
    this.scene.add(this.faner);
  }
  /** c = natur.js' billede. Tegnemålet er allerede sat. */
  tegn(r, c) {
    const u = this.u,
      k = c.kam;
    u.tD.value = c.dybde;
    u.tA.value = c.aux;
    u.uNF.value.set(k.near, k.far);
    this.lag.visible = u.uStyrke.value > 0.02 || c.foerste;
    if (this.faner) this.faner.visible = this.lag.visible;
    if (this.lag.visible) r.render(this.scene, k);
  }
}
