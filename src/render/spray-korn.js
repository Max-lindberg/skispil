import {
  BufferAttribute,
  CustomBlending,
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector2,
  Vector3,
  ZeroFactor,
} from 'three';
import { FRI, FRI_U, JORDSOL, SNELYS_GLSL, SNELYS_U } from './spray-lys.js';

/**
 * Korn og klumper. Banen for et kast med luftmodstand kan regnes ud på én gang, så processoren skriver kun, hvor og hvordan et kast begynder, og
 * grafikkortet finder selv hvert korn. Ét kast er tolv korn, der følges ad i starten og spredes undervejs. Sådan hænger ægte snesprøjt sammen i trevler.
 *
 * De tegnes efter udjævningen over tid, i skærmens fulde skarphed. Et korn på ét punkt, der farer af sted, er væk i den: den stoler mest på det forrige
 * billede, og dér var der intet. Alfa i filmens billede er antallet af gamle billeder, og kornet skruer det ned dér, hvor det ligger. Så efterlader det intet spor.
 */
export const SKARPT = {
  transparent: true,
  depthTest: false,
  depthWrite: false,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
  blendSrcAlpha: ZeroFactor,
  blendDstAlpha: OneMinusSrcAlphaFactor,
};
/** Det, alle de skarpe ting har brug for at vide om billedet. */
export const SKARPT_U = {
  tD: { value: null }, // scenens dybde
  tA: { value: null }, // hjælpebilledet: g = er det rytteren?
  uD: { value: new Vector2(1, 1) }, // dens størrelse i punkter
  uJ: { value: new Vector2() }, // og hvor langt den er forskudt lige nu
  uNF: { value: new Vector2(0.1, 1000) },
  uPx: { value: 540 }, // den halve skærmhøjde i punkter
  uKV: { value: new Vector3() }, // kameraets fart
  uT: { value: 0 },
  uKlar: { value: 0.6 }, // så meget af sneen foran ham tages væk
  uFod: { value: new Vector3(-1, 0, 1) }, // hvor højt på skærmen hans støvler og knæ er, og hvor meget der ryddes om støvlerne: i et nedslag må sneen stå op om dem, men ikke foran kroppen
};
/** Er stedet (i klippekoordinater) skjult af noget? */
export const SKJULT = `uniform float uKlar; uniform vec3 uFod; uniform highp sampler2D tD; uniform sampler2D tA; uniform vec2 uD, uJ, uNF;
// foran rytteren er der færre, så han kan læses
float foranHam(vec4 g){ return 1.0 - uKlar * mix(uFod.z, 1.0, smoothstep(uFod.x, uFod.y, g.y / g.w)) * min(1.0, 2.0 * texelFetch(tA, ivec2((g.xy / g.w * 0.5 + 0.5) * uD + uJ), 0).g); }
bool skjult(vec4 g, float z, float luft){ vec2 p = g.xy / g.w * 0.5 + 0.5; if (p.x <= 0.0 || p.y <= 0.0 || p.x >= 1.0 || p.y >= 1.0) return true; float d = texelFetch(tD, ivec2(p * uD + uJ), 0).r; return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)) < z - luft; }`;

const DELT = 12,
  N = 12; // tal pr. kast
export class Korn {
  constructor(antal = 4096) {
    this.antal = antal;
    this.i = 0;
    this.brugt = 0;
    this.slut = -1;
    const g = new InstancedBufferGeometry(),
      p = new Float32Array(DELT * 12),
      idx = [];
    for (let k = 0; k < DELT; k++) {
      [-1, -1, 1, -1, 1, 1, -1, 1].forEach((v, j) => (p[k * 12 + (j >> 1) * 3 + (j & 1)] = v));
      for (let j = 0; j < 4; j++) p[k * 12 + j * 3 + 2] = k;
      idx.push(...[0, 1, 2, 0, 2, 3].map((q) => q + k * 4));
    }
    g.setAttribute('position', new BufferAttribute(p, 3));
    g.setIndex(idx);
    this.data = new Float32Array(antal * N);
    this.buf = new InstancedInterleavedBuffer(this.data, N).setUsage(DynamicDrawUsage);
    g.setAttribute('aP', new InterleavedBufferAttribute(this.buf, 4, 0)); // sted og fødselstid
    g.setAttribute('aV', new InterleavedBufferAttribute(this.buf, 4, 4)); // fart og levetid
    g.setAttribute('aS', new InterleavedBufferAttribute(this.buf, 4, 8)); // størrelse, spredning, frø, hvor meget lys der når ind
    g.instanceCount = 0;
    this.u = { ...SNELYS_U, ...SKARPT_U, ...FRI_U, uTid: { value: 0 }, uVind: { value: new Vector3() } };
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        ...SKARPT,
        uniforms: this.u,
        vertexShader: `attribute vec4 aP, aV, aS; uniform float uTid, uPx, uFri; uniform vec3 uVind, uKV, uRyt; varying vec2 q; varying vec3 vK; varying vec4 fa; varying vec3 ko, so, li;
${SNELYS_GLSL}
${JORDSOL}
${SKJULT}
${FRI}
void main(){
  float t = uTid - aP.w; gl_Position = vec4(0.0, 0.0, 2.0, 1.0); q = position.xy;
  vec4 r = fract(sin((aS.z * 61.7 + position.z * 7.13) * vec4(1.29898, 7.8233, 3.7719, 9.3989) + vec4(0.0, 1.3, 2.7, 4.1)) * 43758.5453), s = fract(r.yzwx * 17.31 + r.zwxy * 9.17);
  float liv = aV.w * (0.5 + 0.7 * r.w); if (t < 0.0 || t > liv) return;
  // Et kast er enten korn eller klumper, og der er mange små for hver stor: de fleste er under 4 mm, og kun hver tiende i et kast af klumper er over en centimeter. Små korn bremses på en halv meter og svæver ned, en klump flyver som en bold.
  // Der er millioner af korn i ægte snesprøjt, og her er der tusinder. Hvert tredje er derfor et slør: alt det, der er for fint eller for langt væk til at se enkeltvis. Det er tæt ved kanten, binder kornene sammen til et tæppe og er borte efter 0,3 sekund. I en landing er der så mange kast, at hvert sjette er nok: røgen bærer resten
  float klump = step(0.0035, aS.x), sloer = (1.0 - klump) * step(mod(position.z, uBred.z > 0.5 ? 6.0 : 3.0), 0.5), st = mix(0.0005 + 0.0022 * r.x * r.x * r.x, 0.0012 + 1.25 * aS.x * pow(r.x, 7.0), klump), kd = mix(0.7 + 7.8 * smoothstep(0.006, 0.0012, st), 6.5, sloer);
  if (sloer * t > 0.3) return;
  // De tolv korn i et kast er kommet op til 20 ms forskelligt ud ad den samme bane. Så ligger de som en streg og ikke som en tot
  float u = t + 0.02 * s.w * (1.0 - klump), e = exp(-kd * u);
  vec3 v0 = aV.xyz * (1.0 - 0.4 * s.x * (1.0 - klump)) + (r.xyz + s.xyz - 1.0) * aS.y, ve = uVind * (1.0 - 0.8 * klump) - vec3(0.0, 9.82 / kd, 0.0);
  vec3 P = aP.xyz + (r.zxy + s.yzx - 1.0) * vec3(0.05, 0.03, 0.05) * sloer + ve * u + (v0 - ve) * (1.0 - e) / kd, v = ve + (v0 - ve) * e; P += (1.0 - klump) * 0.05 * min(t * 3.0, 1.0) * sin(vec3(5.1, 6.3, 4.7) * t + r.xyz * 6.28 + P.zxy * 2.0);
  float al = fri(P, 0.45, 0.9, 1.6) * min(1.0, (1.0 - t / liv) * 4.0); vec3 d = normalize(P - cameraPosition);
  vec4 c = viewMatrix * vec4(P, 1.0); float z = -c.z; if (z < 0.1 || al <= 0.0) return;
  // I en landing kører kameraet igennem sneen. Et slør lige foran linsen fylder tusinder af punkter, og der er hundreder af dem, så de er væk, før de når derhen.
  // Sløret er brede, tynde drys, og mange af dem oven på hinanden bliver til tæppet. Er de alle smalle og tætte, ligner de popcorn, så det er kun nogle af dem, og kun på afstand. Inden for fire meter kan man se de enkelte korn i dem
  float naer = sloer * smoothstep(5.5, 3.5, z); if (sloer > 0.5) st = (0.020 + 0.085 * (1.0 - exp(-2.6 * t)) * (0.5 + r.x)) * mix(mix(1.0, 0.42, step(0.6, s.y)), 1.0, naer);
  vec4 G = projectionMatrix * c; if (skjult(G, z, 0.02 + st)) return; al *= foranHam(G) * mix(1.0, min(0.4, 0.0004 / (st * st)) * smoothstep(0.27, 0.05, t) * mix(1.0, smoothstep(2.2, 3.6, z), uBred.z), sloer); if (al < 0.004) return;
  // En streg i den retning, kornet farer hen over billedet, mens lukkeren er åben (1/450 sekund, sløret lidt længere). I en landing farer bakken forbi og er sløret af det, så dér er kornenes tre gange så lang. Den bliver aldrig smallere end et punkt, men så lader den mere af det bagved skinne igennem
  float m = projectionMatrix[1][1] * uPx / z, rp = st * m, hw = max(mix(rp, min(rp, uPx * 0.024), sloer), 0.62); vec3 vv = mat3(viewMatrix) * (v - uKV); vec2 w = (vv.xy + c.xy * vv.z / z) * m; float L = length(w), hl = hw * (1.0 + 0.3 * naer) + min(L * mix(0.0011 + 0.0022 * uBred.z, 0.002, sloer), uPx * 0.02); vec2 a = L > 1.0 ? w / L : vec2(0.0, 1.0), b = vec2(a.y, -a.x);
  al *= min(1.0, rp * rp / (hw * hw)) * hw / hl;
  c.xy += (a * position.y * hl + b * position.x * hw) / m; gl_Position = projectionMatrix * c; q *= vec2(hw, hl);
  // drysset: ét korn pr. felt på 3 mm, og aldrig finere, end skærmen kan vise. I fart er de streger
  float felt = max(0.003 * m, 1.35); vK = vec3(felt, felt * (1.0 + min(L * 0.0011 / felt, 4.0)), naer);
  float co = dot(d, uSun); vec2 sk = solTil(P) * jordSol(aP.xyz, P.y - aP.y);
  // Et korn er en flad krystal: et øjeblik ad gangen spejler den solen lige i øjet
  float gl = pow(0.5 + 0.5 * sin(t * (9.0 + 26.0 * s.y) + r.y * 40.0), 40.0);
  // Kernen af et tæt kast ligger i skygge af resten, og kanten gløder. Det er det, man ser hvid sne på over hvid sne. Mens kastet breder sig, slipper lyset ind.
  // Det, der er i hans skygge, hænger midt i en sky, der er lys af solen, og får lys fra den. Uden det var det mørk røg. Mørkere end sne i skygge (himlen) bliver det aldrig
  float ind = 1.0 - (1.0 - aS.w) * exp(-3.5 * t); vec3 sol = uE * sk.y; ko = uE * (sk.x - sk.y * (1.0 - klump)) * 0.15 + himlen(sk.x) * (1.05 + 0.25 * s.z) + uBund * 0.35 * sk.x + sol * mix(ind * (0.13 + 0.045 * (1.0 - co) + (fremad(co) + (1.0 - sloer) * gl * (0.5 + 2.5 * smoothstep(-0.2, 1.0, co))) * uSpids), 0.05 + 0.4 * fremad(co) * uSpids, klump);
  if (uLampN > 0) { vec2 u = lampelys(P, d); ko += vec3(1.0, 0.94, 0.84) * (u.x * (0.32 + gl * (1.0 - klump) * (1.0 - sloer)) + u.y); }
  vec3 S = mat3(viewMatrix) * uSun; so = sol * klump; li = vec3(dot(S.xy, b), dot(S.xy, a), S.z); fa = vec4(hw, hl, al, (r.w + s.z + 1.0) * (1.0 - 2.0 * sloer));
}`,
        fragmentShader: `varying vec2 q; varying vec3 vK; varying vec4 fa; varying vec3 ko, so, li;
// et lag af korn: sted, størrelse og lys er tilfældigt i hvert felt. A = hvor stor en del af felterne der er et korn i
vec2 korn(vec2 c, float A, float px){ vec2 i = floor(c); vec3 h = fract(sin(vec3(dot(i, vec2(127.1, 311.7)), dot(i, vec2(269.5, 183.3)), dot(i, vec2(419.2, 371.9)))) * 43758.5453); float r = 0.17 + 0.30 * h.z * h.z * h.z; return vec2(step(fract(h.z * 57.3 + h.x * 13.1), A) * clamp((r - length(fract(c) - r - (1.0 - 2.0 * r) * h.xy)) * px + 0.5, 0.0, 1.0), h.y); }
void main(){
  vec2 p = vec2(q.x, sign(q.y) * max(abs(q.y) - fa.y + fa.x, 0.0)) / fa.x; float d = length(p), stor = smoothstep(1.4, 3.0, fa.x);
  // en klump er skæv og blød i kanten, og solen rammer den ene side. ko er himlens lys på sne i skygge, så den bliver aldrig mørkere end sneen ved siden af
  float an = atan(p.y, p.x), kant = 1.0 - stor * (0.14 + 0.12 * sin(an * 3.0 + fa.w * 20.0) + 0.08 * sin(an * 5.0 + fa.w * 47.0));
  if (fa.w < 0.0) {
    float a = max(0.0, 1.0 - d * d / (kant * kant)), l = 1.0; a *= a * fa.z; if (a < 0.002) discard;
    if (vK.z > 0.0) { vec2 k = korn(q / vK.xy + fa.w * 17.0, a * 1.1, vK.x), n = korn(q / vK.xy * 0.61 + fa.w * 41.0, a * 0.5, vK.x * 1.64); k = k.x > n.x ? k : n; l = mix(1.0, 0.75 + 0.5 * k.y, k.x * vK.z); a = mix(a, max(k.x * 0.65, a * 0.38), vK.z); }
    gl_FragColor = vec4(ko * l * a, a); return;
  }
  float a = smoothstep(kant, kant * 0.35, d) * fa.z; if (a < 0.002) discard;
  gl_FragColor = vec4((ko + so * 0.27 * clamp(0.25 + 0.75 * dot(vec3(p, sqrt(max(0.0, 1.0 - d * d))), li), 0.0, 1.0)) * a, a);
}`,
      }),
    );
    this.mesh.frustumCulled = false;
  }
  toem() {
    this.i = this.brugt = 0;
    this.slut = -1;
    this.mesh.geometry.instanceCount = 0;
  }
  /** Et kast: sted, fart, hvornår det begyndte, levetid, størrelse (radius i m: over 3,5 mm er det klumper), spredning (m/s) og hvor meget lys der når ind til det (0-1). */
  kast(x, y, z, vx, vy, vz, foedt, liv, str, spred, lys) {
    const o = this.i * N,
      d = this.data;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = foedt;
    d[o + 4] = vx;
    d[o + 5] = vy;
    d[o + 6] = vz;
    d[o + 7] = liv;
    d[o + 8] = str;
    d[o + 9] = spred;
    d[o + 10] = Math.random();
    d[o + 11] = lys;
    this.fra ??= this.i;
    this.nye = (this.nye ?? 0) + 1;
    this.i = (this.i + 1) % this.antal;
    this.brugt = Math.max(this.brugt, this.i || this.antal);
    this.slut = Math.max(this.slut, foedt + liv * 1.2);
  }
  /** Kun de nye kast sendes til grafikkortet. */
  send(tid) {
    this.u.uTid.value = tid;
    const g = this.mesh.geometry;
    this.mesh.visible = tid < this.slut;
    g.instanceCount = this.brugt;
    if (!this.nye) return;
    const n = Math.min(this.nye, this.antal),
      a = Math.min(n, this.antal - this.fra);
    this.buf.addUpdateRange(this.fra * N, a * N);
    if (n > a) this.buf.addUpdateRange(0, (n - a) * N);
    this.buf.needsUpdate = true;
    this.fra = undefined;
    this.nye = 0;
  }
}
